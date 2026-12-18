import fs from 'node:fs';
import path from 'node:path';
import { newId } from '../db/database.js';
import { PLAN_LIMITS } from '../config.js';
import { hashSecret, isValidCalendarDate, isValidEmail, isValidHttpUrl, randomHex } from '../lib/security.js';
import { scheduleInitialReminder } from './reminders.js';
import { trackEvent } from './analytics.js';

export function getActivePacketCount(db, workspaceId) {
  const row = db.prepare(`
    SELECT COUNT(*) as cnt
    FROM packets
    WHERE workspace_id = ? AND status IN ('draft', 'sent', 'in_progress')
  `).get(workspaceId);
  return Number(row?.cnt || 0);
}

export function recomputePacketStatus(db, packetId) {
  const items = db.prepare(`SELECT status, required FROM packet_items WHERE packet_id = ?`).all(packetId);
  const packet = db.prepare(`SELECT * FROM packets WHERE id = ?`).get(packetId);
  if (!packet || packet.status === 'archived') return packet;

  const requiredItems = items.filter((i) => Number(i.required) === 1);
  const targetItems = requiredItems.length > 0 ? requiredItems : items;

  let newStatus = packet.status;
  let completedAt = packet.completed_at;

  const anyRevisionRequested = items.some((i) => i.status === 'needs_revision');
  const anySubmittedOrApproved = items.some((i) => i.status === 'submitted' || i.status === 'approved' || i.status === 'needs_revision');
  const allTargetApproved = targetItems.length > 0 && targetItems.every((i) => i.status === 'approved');

  if (allTargetApproved && !anyRevisionRequested) {
    newStatus = 'completed';
    completedAt = completedAt || new Date().toISOString();
  } else if (anySubmittedOrApproved && (packet.status === 'sent' || packet.status === 'draft' || packet.status === 'completed')) {
    newStatus = 'in_progress';
    completedAt = null;
  }

  const nowIso = new Date().toISOString();
  db.prepare(`
    UPDATE packets
    SET status = ?, completed_at = ?, updated_at = ?, next_reminder_at = CASE WHEN ? = 'completed' THEN NULL ELSE next_reminder_at END
    WHERE id = ?
  `).run(newStatus, completedAt, nowIso, newStatus, packetId);

  if (newStatus === 'completed' && packet.status !== 'completed') {
    trackEvent(db, {
      workspaceId: packet.workspace_id,
      packetId: packet.id,
      eventName: 'packet_completed'
    });
  }

  return db.prepare(`SELECT * FROM packets WHERE id = ?`).get(packetId);
}

export function formatPacketDetail(db, packetRow) {
  if (!packetRow) return null;
  const client = db.prepare(`SELECT id, name, email, company, phone FROM clients WHERE id = ?`).get(packetRow.client_id);
  const items = db.prepare(`
    SELECT pi.*, uf.original_name as file_name, uf.size_bytes as file_size, uf.mime_type as file_mime
    FROM packet_items pi
    LEFT JOIN uploaded_files uf ON uf.id = pi.file_id
    WHERE pi.packet_id = ?
    ORDER BY pi.sort_order ASC
  `).all(packetRow.id);

  const reminders = db.prepare(`
    SELECT id, channel, recipient_email, subject, delivery_status, triggered_by, created_at
    FROM reminder_logs
    WHERE packet_id = ?
    ORDER BY created_at DESC
    LIMIT 20
  `).all(packetRow.id);

  const totalCount = items.length;
  const approvedCount = items.filter((i) => i.status === 'approved').length;
  const submittedCount = items.filter((i) => i.status === 'submitted' || i.status === 'approved').length;

  return {
    id: packetRow.id,
    title: packetRow.title,
    description: packetRow.description,
    status: packetRow.status,
    due_date: packetRow.due_date,
    portal_token: packetRow.portal_token,
    has_pin: Boolean(packetRow.pin_hash),
    next_reminder_at: packetRow.next_reminder_at,
    payment_url: packetRow.payment_url,
    payment_amount_cents: packetRow.payment_amount_cents,
    payment_status: packetRow.payment_status,
    payment_reference: packetRow.payment_reference,
    scope_summary: packetRow.scope_summary,
    created_at: packetRow.created_at,
    updated_at: packetRow.updated_at,
    completed_at: packetRow.completed_at,
    client,
    items,
    reminders,
    progress: {
      total: totalCount,
      approved: approvedCount,
      submittedOrApproved: submittedCount,
      pct: totalCount > 0 ? Math.round((submittedCount / totalCount) * 100) : 0,
      approvedPct: totalCount > 0 ? Math.round((approvedCount / totalCount) * 100) : 0
    }
  };
}

export function createPacket({ db, workspace, payload }) {
  const planRules = PLAN_LIMITS[workspace.plan] || PLAN_LIMITS.free;
  const activeCount = getActivePacketCount(db, workspace.id);
  if (activeCount >= planRules.maxActivePackets) {
    throw Object.assign(
      new Error(`Free Starter plan allows up to ${planRules.maxActivePackets} active packets. Upgrade to Solo ($29/mo) for unlimited active packets.`),
      { statusCode: 402, code: 'PLAN_LIMIT_REACHED' }
    );
  }

  const title = String(payload.title || '').trim();
  if (!title || title.length > 160) {
    throw Object.assign(new Error('Packet title is required (max 160 characters).'), { statusCode: 400 });
  }

  let dueDate = null;
  if (payload.due_date !== undefined && payload.due_date !== null && String(payload.due_date).trim() !== '') {
    const rawDue = String(payload.due_date).trim();
    if (!isValidCalendarDate(rawDue)) {
      throw Object.assign(new Error('Due date must be a valid calendar date (YYYY-MM-DD).'), { statusCode: 400 });
    }
    dueDate = rawDue;
  }

  let paymentAmountCents = 0;
  if (payload.payment_amount_cents !== undefined && payload.payment_amount_cents !== null && payload.payment_amount_cents !== '') {
    const parsed = Number(payload.payment_amount_cents);
    if (!Number.isFinite(parsed) || parsed < 0) {
      throw Object.assign(new Error('Payment amount must be a valid non-negative number.'), { statusCode: 400 });
    }
    paymentAmountCents = Math.round(parsed);
  }

  const paymentUrl = String(payload.payment_url || '').trim();
  if (!isValidHttpUrl(paymentUrl)) {
    throw Object.assign(new Error('Payment URL must start with http:// or https://.'), { statusCode: 400 });
  }

  const rawPin = String(payload.pin || '').trim();
  if (rawPin) {
    if (!planRules.allowPinLock) {
      throw Object.assign(new Error('6-digit portal PIN lock requires Solo plan or higher.'), { statusCode: 402, code: 'PLAN_FEATURE_LOCKED' });
    }
    if (!/^\d{6}$/.test(rawPin)) {
      throw Object.assign(new Error('Access PIN must be exactly 6 digits.'), { statusCode: 400 });
    }
  }

  const itemsInput = Array.isArray(payload.items) ? payload.items : [];
  if (itemsInput.length === 0 || itemsInput.length > 40) {
    throw Object.assign(new Error('Packet must include between 1 and 40 checklist items.'), { statusCode: 400 });
  }

  const validTypes = new Set(['file', 'text', 'signoff', 'expiring_doc']);
  const normalizedItems = itemsInput.map((item, idx) => {
    const itemTitle = String(item.title || '').trim();
    if (!itemTitle) {
      throw Object.assign(new Error(`Checklist item #${idx + 1} requires a title.`), { statusCode: 400 });
    }
    return {
      sortOrder: idx,
      title: itemTitle.slice(0, 160),
      instructions: String(item.instructions || '').trim().slice(0, 600),
      itemType: validTypes.has(item.item_type) ? item.item_type : 'file',
      required: item.required === false ? 0 : 1
    };
  });

  let clientId = payload.client_id;
  if (!clientId) {
    const clientName = String(payload.client_name || '').trim();
    const clientEmail = String(payload.client_email || '').trim().toLowerCase();
    const clientCompany = String(payload.client_company || '').trim();
    if (!clientName || !isValidEmail(clientEmail)) {
      throw Object.assign(new Error('Valid client name and email are required.'), { statusCode: 400 });
    }
    const existingClient = db.prepare(`SELECT id FROM clients WHERE workspace_id = ? AND email = ?`).get(workspace.id, clientEmail);
    if (existingClient) {
      clientId = existingClient.id;
    } else {
      clientId = newId('cli');
      db.prepare(`
        INSERT INTO clients (id, workspace_id, name, email, company, phone, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(clientId, workspace.id, clientName, clientEmail, clientCompany, '', new Date().toISOString());
    }
  } else {
    const ownedClient = db.prepare(`SELECT id FROM clients WHERE id = ? AND workspace_id = ?`).get(clientId, workspace.id);
    if (!ownedClient) {
      throw Object.assign(new Error('Selected client was not found in your workspace.'), { statusCode: 404 });
    }
  }

  const cadence = Array.isArray(payload.reminder_cadence) ? payload.reminder_cadence : [3, 0, -3, -7];
  const nextReminderAt = scheduleInitialReminder(dueDate, cadence, workspace.plan);
  const paymentStatus = paymentUrl || paymentAmountCents > 0 ? 'pending' : 'none';

  const nowIso = new Date().toISOString();
  const packetId = newId('pkt');
  const portalToken = randomHex(24);

  db.exec('BEGIN');
  try {
    db.prepare(`
      INSERT INTO packets (
        id, workspace_id, client_id, title, description, portal_token, pin_hash,
        status, due_date, reminder_cadence_json, next_reminder_at,
        payment_url, payment_amount_cents, payment_status, scope_summary,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      packetId,
      workspace.id,
      clientId,
      title,
      String(payload.description || '').trim().slice(0, 2000),
      portalToken,
      rawPin ? hashSecret(rawPin) : null,
      payload.status === 'draft' ? 'draft' : 'sent',
      dueDate,
      JSON.stringify(cadence),
      nextReminderAt,
      paymentUrl,
      paymentAmountCents,
      paymentStatus,
      String(payload.scope_summary || '').trim().slice(0, 4000),
      nowIso,
      nowIso
    );

    const insertItem = db.prepare(`
      INSERT INTO packet_items (
        id, packet_id, workspace_id, sort_order, title, instructions, item_type, required, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending')
    `);

    for (const item of normalizedItems) {
      insertItem.run(
        newId('itm'),
        packetId,
        workspace.id,
        item.sortOrder,
        item.title,
        item.instructions,
        item.itemType,
        item.required
      );
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  trackEvent(db, {
    workspaceId: workspace.id,
    packetId,
    eventName: 'packet_created',
    metadata: { itemCount: itemsInput.length }
  });

  const created = db.prepare(`SELECT * FROM packets WHERE id = ?`).get(packetId);
  return formatPacketDetail(db, created);
}

export function deleteStoredFileIfExists(config, workspaceId, storedName) {
  if (!storedName) return;
  const filePath = path.join(config.uploadsDir, workspaceId, storedName);
  if (fs.existsSync(filePath)) {
    fs.rmSync(filePath, { force: true });
  }
}

export function deletePacketFiles(db, config, workspaceId, packetId) {
  const rows = db.prepare(`SELECT stored_name FROM uploaded_files WHERE packet_id = ? AND workspace_id = ?`).all(packetId, workspaceId);
  for (const row of rows) {
    deleteStoredFileIfExists(config, workspaceId, row.stored_name);
  }
}

export function deleteWorkspaceFiles(config, workspaceId) {
  const dir = path.join(config.uploadsDir, workspaceId);
  if (fs.existsSync(dir)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
