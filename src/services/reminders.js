import { newId } from '../db/database.js';
import { PLAN_LIMITS } from '../config.js';
import { trackEvent } from './analytics.js';

let isProcessingQueue = false;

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

export async function dispatchPacketReminder({ db, config, packetId, triggeredBy = 'manual' }) {
  const packet = db.prepare(`SELECT * FROM packets WHERE id = ?`).get(packetId);
  if (!packet) throw Object.assign(new Error('Packet not found.'), { statusCode: 404 });

  const workspace = db.prepare(`SELECT * FROM workspaces WHERE id = ?`).get(packet.workspace_id);
  const client = db.prepare(`SELECT * FROM clients WHERE id = ?`).get(packet.client_id);
  const pendingItems = db.prepare(`
    SELECT * FROM packet_items
    WHERE packet_id = ? AND status IN ('pending', 'needs_revision')
    ORDER BY sort_order ASC
  `).all(packet.id);

  const { subject, bodyPreview } = buildReminderContent({
    workspace,
    client,
    packet,
    pendingItems,
    appBaseUrl: config.appBaseUrl
  });

  let deliveryStatus = 'logged_no_provider';
  let channel = 'outbox_log';

  if (config.resendApiKey) {
    channel = 'email';
    try {
      const resp = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${config.resendApiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          from: config.fromEmail,
          to: [client.email],
          subject,
          text: bodyPreview
        })
      });
      deliveryStatus = resp.ok ? 'sent' : 'failed';
    } catch {
      deliveryStatus = 'failed';
    }
  }

  const nowIso = new Date().toISOString();
  const logId = newId('rem');
  db.prepare(`
    INSERT INTO reminder_logs (
      id, workspace_id, packet_id, channel, recipient_email, subject, body_preview, delivery_status, triggered_by, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(logId, packet.workspace_id, packet.id, channel, client.email, subject, bodyPreview, deliveryStatus, triggeredBy, nowIso);

  const planRules = PLAN_LIMITS[workspace.plan] || PLAN_LIMITS.free;
  let nextReminderAt = null;
  if (planRules.allowAutoReminders) {
    if (deliveryStatus === 'failed') {
      // Retry in 1 hour on transient provider error instead of skipping cadence slot
      nextReminderAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();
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
  db.prepare(`UPDATE packets SET next_reminder_at = ?, updated_at = ? WHERE id = ?`).run(nextReminderAt, nowIso, packet.id);

  trackEvent(db, {
    workspaceId: packet.workspace_id,
    packetId: packet.id,
    eventName: 'reminder_dispatched',
    metadata: { triggeredBy, deliveryStatus }
  });

  return db.prepare(`SELECT * FROM reminder_logs WHERE id = ?`).get(logId);
}

export async function processDueReminders(db, config, { workspaceId = null } = {}) {
  if (isProcessingQueue) return [];
  isProcessingQueue = true;
  try {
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
    `;
    const duePackets = workspaceId
      ? db.prepare(baseQuery).all(workspaceId, nowIso)
      : db.prepare(baseQuery).all(nowIso);

    const results = [];
    for (const row of duePackets) {
      const planRules = PLAN_LIMITS[row.plan] || PLAN_LIMITS.free;
      if (!planRules.allowAutoReminders) {
        db.prepare(`UPDATE packets SET next_reminder_at = NULL WHERE id = ?`).run(row.id);
        continue;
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
