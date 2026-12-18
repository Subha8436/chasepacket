import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from '../src/config.js';
import { initDatabase } from '../src/db/database.js';
import { saveUploadedBlob } from '../src/services/storage.js';

const TABLE_COLUMNS = {
  workspaces: ['id', 'name', 'slug', 'plan', 'brand_color', 'subscription_status', 'subscription_provider', 'subscription_id', 'current_period_end', 'created_at'],
  users: ['id', 'workspace_id', 'email', 'full_name', 'password_hash', 'role', 'created_at'],
  templates: ['id', 'workspace_id', 'name', 'category', 'description', 'items_json', 'created_at'],
  clients: ['id', 'workspace_id', 'name', 'email', 'company', 'phone', 'created_at'],
  packets: ['id', 'workspace_id', 'client_id', 'title', 'description', 'portal_token', 'pin_hash', 'status', 'due_date', 'reminder_cadence_json', 'next_reminder_at', 'payment_url', 'payment_amount_cents', 'payment_status', 'payment_reference', 'scope_summary', 'created_at', 'updated_at', 'completed_at'],
  uploaded_files: ['id', 'workspace_id', 'packet_id', 'item_id', 'original_name', 'stored_name', 'storage_driver', 'mime_type', 'size_bytes', 'sha256', 'created_at'],
  packet_items: ['id', 'packet_id', 'workspace_id', 'sort_order', 'title', 'instructions', 'item_type', 'required', 'status', 'response_text', 'file_id', 'expires_on', 'reviewer_note', 'submitted_ip', 'submitted_at', 'reviewed_at'],
  reminder_logs: ['id', 'workspace_id', 'packet_id', 'channel', 'recipient_email', 'subject', 'body_preview', 'delivery_status', 'triggered_by', 'created_at'],
  billing_transactions: ['id', 'workspace_id', 'provider', 'external_event_id', 'external_subscription_id', 'plan', 'amount_cents', 'currency', 'status', 'is_sandbox', 'metadata_json', 'created_at'],
  webhook_events: ['id', 'provider', 'external_event_id', 'event_type', 'processed_at'],
  analytics_events: ['id', 'workspace_id', 'packet_id', 'event_name', 'metadata_json', 'created_at']
};

export async function restoreFullBackup({ db, config, backupPath }) {
  const raw = fs.readFileSync(backupPath, 'utf8');
  const parsed = JSON.parse(raw);
  const { checksum_sha256, snapshot } = parsed;
  if (!checksum_sha256 || !snapshot || !snapshot.tables) {
    throw new Error('Invalid backup archive structure.');
  }

  const actualChecksum = crypto.createHash('sha256').update(JSON.stringify(snapshot)).digest('hex');
  if (actualChecksum !== checksum_sha256) {
    throw new Error(`Backup checksum mismatch: expected ${checksum_sha256}, got ${actualChecksum}`);
  }

  // Validate all blobs & SHA-256 hashes BEFORE mutating DB
  const validatedBlobs = [];
  for (const blob of snapshot.blobs || []) {
    if (!blob.file_id || !blob.workspace_id || !blob.stored_name || !blob.sha256 || !blob.data_base64) {
      throw new Error('Backup blob entry is missing required fields or sha256.');
    }
    const buf = Buffer.from(blob.data_base64, 'base64');
    const actualBlobSha = crypto.createHash('sha256').update(buf).digest('hex');
    if (actualBlobSha !== blob.sha256) {
      throw new Error(`Blob SHA-256 mismatch for file ${blob.file_id}`);
    }
    validatedBlobs.push({ ...blob, buf });
  }

  const orderedTables = Object.keys(TABLE_COLUMNS);
  const targetDriver = config.storageDriver === 'db_blob' ? 'db_blob' : 'local';

  await db.transaction(async (tx) => {
    for (const table of orderedTables) {
      const rows = snapshot.tables[table] || [];
      if (rows.length === 0) continue;
      const allowedCols = TABLE_COLUMNS[table];
      const placeholders = allowedCols.map(() => '?').join(', ');
      const sql = `INSERT INTO ${table} (${allowedCols.join(', ')}) VALUES (${placeholders}) ON CONFLICT(id) DO UPDATE SET ${allowedCols.filter((c) => c !== 'id').map((c) => `${c}=excluded.${c}`).join(', ')}`;
      for (const row of rows) {
        const normalizedRow = table === 'uploaded_files' ? { ...row, storage_driver: targetDriver } : row;
        await tx.run(sql, allowedCols.map((c) => (normalizedRow[c] === undefined ? null : normalizedRow[c])));
      }
    }

    if (targetDriver === 'db_blob') {
      for (const blob of validatedBlobs) {
        await tx.run(
          `INSERT OR REPLACE INTO file_blobs (file_id, workspace_id, data_base64, created_at) VALUES (?, ?, ?, ?)`,
          [blob.file_id, blob.workspace_id, blob.data_base64, new Date().toISOString()]
        );
      }
    }
  });

  if (targetDriver === 'local') {
    for (const blob of validatedBlobs) {
      await saveUploadedBlob({
        db,
        config,
        fileId: blob.file_id,
        workspaceId: blob.workspace_id,
        storedName: blob.stored_name,
        buffer: blob.buf
      });
    }
  }

  return { ok: true, restoredBlobs: validatedBlobs.length, tablesRestored: orderedTables.length };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const backupPath = process.argv[2];
  if (!backupPath) {
    console.error('Usage: node scripts/restore.js <backup-file.json>');
    process.exit(1);
  }
  const config = loadConfig();
  const db = await initDatabase(config);
  try {
    const res = await restoreFullBackup({ db, config, backupPath: path.resolve(backupPath) });
    console.log(JSON.stringify(res, null, 2));
  } finally {
    db.close();
  }
}
