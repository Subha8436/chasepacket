import { newId } from '../db/database.js';
import { PLAN_LIMITS } from '../config.js';
import { trackEvent } from './analytics.js';
import { sendTransactionalEmail } from './mailer.js';

let isProcessingQueue = false;
export const MAX_CONSECUTIVE_FAILURES = 3;
export const MAX_REMINDERS_PER_RUN = 5;
export const MANUAL_REMINDER_COOLDOWN_MS = 10 * 60 * 1000;
export const REVISION_DEDUPE_MS = 2 * 60 * 1000;

export async function getCooldownRemainingSec(db, { workspaceId, packetId, triggeredBy, subject = '', cooldownMs }) {
  const latest = subject
    ? await db.get(
        `SELECT created_at FROM reminder_logs
         WHERE workspace_id = ? AND packet_id = ? AND triggered_by = ? AND subject = ? AND delivery_status != 'failed'
         ORDER BY created_at DESC LIMIT 1`,
        [workspaceId, packetId, triggeredBy, subject]
      )
    : await db.get(
        `SELECT created_at FROM reminder_logs
         WHERE workspace_id = ? AND packet_id = ? AND triggered_by = ? AND delivery_status != 'failed'
         ORDER BY created_at DESC LIMIT 1`,
        [workspaceId, packetId, triggeredBy]
      );
  if (!latest?.created_at) return 0;
  const elapsedMs = Date.now() - Date.parse(latest.created_at);
  if (Number.isNaN(elapsedMs) || elapsedMs >= cooldownMs) return 0;
  return Math.max(1, Math.ceil((cooldownMs - elapsedMs) / 1000));
}

export function computeNextReminderAt(dueDateStr, cadenceDays = [3, 0, -3, -7], now = new Date()) {
  if (!dueDateStr) return null;
  const dueMs = Date.parse(`${dueDateStr}T14:00:00.000Z`);
  if (Number.isNaN(dueMs)) return null;

  const sortedOffsets = [...cadenceDays]
    .map((n) => Number(n))
    .filter((n) => Number.isFinite(n))
    .sort((a, b) => b - a);

  for (const daysBeforeDue of sortedOffsets) {
    const candidateMs = dueMs - daysBeforeDue * 24 * 60 * 60 * 1000;
    if (candidateMs > now.getTime() + 60_000) {
      return new Date(candidateMs).toISOString();
    }
  }
  return null;
}

export function buildReminderContent({ workspace, client, packet, pendingItems, appBaseUrl }) {
  const portalUrl = `${appBaseUrl}/p/${packet.portal_token}`;
  const remainingCount = pendingItems.length;
  const itemsList = pendingItems
    .slice(0, 8)
    .map((it) => `- ${it.title}${it.status === 'needs_revision' ? ` (Update needed: ${it.reviewer_note || 'see portal'})` : ''}`)
    .join('\n');

  const subject = remainingCount > 0
    ? `Reminder: ${remainingCount} item(s) left for "${packet.title}"`
    : `Update on your packet "${packet.title}"`;

  const bodyPreview = [
    `Hi ${client.name},`,
    ``,
    `${workspace.name} is waiting on ${remainingCount} item(s) to finish "${packet.title}"${packet.due_date ? ` (due ${packet.due_date})` : ''}:`,
    itemsList || '- All items awaiting review',
    ``,
    `Open your password-free portal here: ${portalUrl}`,
    packet.pin_hash ? `Note: Enter the 6-digit access PIN shared by ${workspace.name}.` : `No account or password needed.`
  ].join('\n');

  return { subject, bodyPreview, portalUrl };
}

export async function dispatchPacketReminder({ db, config, packetId, triggeredBy = 'manual', customSubject = '', customBody = '' }) {
  const packet = await db.get(`SELECT * FROM packets WHERE id = ?`, [packetId]);
  if (!packet) throw Object.assign(new Error('Packet not found.'), { statusCode: 404 });

  const workspace = await db.get(`SELECT * FROM workspaces WHERE id = ?`, [packet.workspace_id]);
  const client = await db.get(`SELECT * FROM clients WHERE id = ?`, [packet.client_id]);
  const pendingItems = await db.all(
    `SELECT * FROM packet_items WHERE packet_id = ? AND status IN ('pending', 'needs_revision') ORDER BY sort_order ASC`,
    [packet.id]
  );

  const built = buildReminderContent({
    workspace,
    client,
    packet,
    pendingItems,
    appBaseUrl: config.appBaseUrl
  });
  const subject = customSubject || built.subject;
  const bodyPreview = customBody || built.bodyPreview;

  const mailRes = await sendTransactionalEmail({
    config,
    to: client.email,
    subject,
    text: bodyPreview,
    replyTo: config.supportEmail,
    fetchImpl: config.fetchImpl || globalThis.fetch
  });

  const nowIso = new Date().toISOString();
  const logId = newId('rem');
  await db.run(
    `INSERT INTO reminder_logs (
      id, workspace_id, packet_id, channel, recipient_email, subject, body_preview, delivery_status, triggered_by, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [logId, packet.workspace_id, packet.id, mailRes.channel, client.email, subject, bodyPreview, mailRes.deliveryStatus, triggeredBy, nowIso]
  );

  const planRules = PLAN_LIMITS[workspace.plan] || PLAN_LIMITS.free;
  let nextReminderAt = null;
  if (planRules.allowAutoReminders) {
    if (mailRes.deliveryStatus === 'failed') {
      const recent = await db.all(
        `SELECT delivery_status FROM reminder_logs WHERE packet_id = ? ORDER BY created_at DESC LIMIT ?`,
        [packet.id, MAX_CONSECUTIVE_FAILURES]
      );
      if (recent.length >= MAX_CONSECUTIVE_FAILURES && recent.every((r) => r.delivery_status === 'failed')) {
        nextReminderAt = null;
        console.warn(`[Reminders] Halted auto-retries for packet ${packet.id} after ${MAX_CONSECUTIVE_FAILURES} consecutive failures`);
      } else {
        nextReminderAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();
      }
    } else {
      let cadence = [3, 0, -3, -7];
      try {
        cadence = JSON.parse(packet.reminder_cadence_json || '[3,0,-3,-7]');
      } catch {
        cadence = [3, 0, -3, -7];
      }
      nextReminderAt = computeNextReminderAt(packet.due_date, cadence);
    }
  }
  await db.run(`UPDATE packets SET next_reminder_at = ?, updated_at = ? WHERE id = ?`, [nextReminderAt, nowIso, packet.id]);

  await trackEvent(db, {
    workspaceId: packet.workspace_id,
    packetId: packet.id,
    eventName: 'reminder_dispatched',
    metadata: {
      triggeredBy,
      deliveryStatus: mailRes.deliveryStatus,
      provider: mailRes.provider,
      ...(mailRes.messageId ? { messageId: mailRes.messageId } : {})
    }
  });

  return db.get(`SELECT * FROM reminder_logs WHERE id = ?`, [logId]);
}

export async function processDueReminders(db, config, { workspaceId = null, batchLimit = MAX_REMINDERS_PER_RUN } = {}) {
  if (isProcessingQueue) return [];
  isProcessingQueue = true;
  try {
    const safeLimit = Math.max(1, Math.min(Math.floor(Number(batchLimit) || MAX_REMINDERS_PER_RUN), MAX_REMINDERS_PER_RUN));
    const nowIso = new Date().toISOString();
    const baseQuery = `
      SELECT p.id, w.plan
      FROM packets p
      JOIN workspaces w ON w.id = p.workspace_id
      WHERE ${workspaceId ? 'p.workspace_id = ? AND ' : ''}
        p.status IN ('sent', 'in_progress')
        AND p.next_reminder_at IS NOT NULL
        AND p.next_reminder_at <= ?
        AND EXISTS (
          SELECT 1 FROM packet_items pi
          WHERE pi.packet_id = p.id AND pi.status IN ('pending', 'needs_revision')
        )
      ORDER BY p.next_reminder_at ASC, p.created_at ASC
    `;
    const duePackets = workspaceId
      ? await db.all(baseQuery, [workspaceId, nowIso])
      : await db.all(baseQuery, [nowIso]);

    const results = [];
    for (const row of duePackets) {
      const planRules = PLAN_LIMITS[row.plan] || PLAN_LIMITS.free;
      if (!planRules.allowAutoReminders) {
        await db.run(`UPDATE packets SET next_reminder_at = NULL WHERE id = ?`, [row.id]);
        continue;
      }
      if (results.length >= safeLimit) {
        // Leave remaining eligible packets scheduled (next_reminder_at untouched) for subsequent runs
        break;
      }
      const log = await dispatchPacketReminder({ db, config, packetId: row.id, triggeredBy: 'scheduler' });
      results.push(log);
    }
    return results;
  } finally {
    isProcessingQueue = false;
  }
}

export function scheduleInitialReminder(dueDateStr, cadenceDays, plan) {
  const planRules = PLAN_LIMITS[plan] || PLAN_LIMITS.free;
  if (!planRules.allowAutoReminders) return null;
  return computeNextReminderAt(dueDateStr, cadenceDays);
}
