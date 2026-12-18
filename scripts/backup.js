import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from '../src/config.js';
import { initDatabase } from '../src/db/database.js';
import { readUploadedBlob } from '../src/services/storage.js';

const TABLES = [
  'workspaces',
  'users',
  'templates',
  'clients',
  'packets',
  'uploaded_files',
  'packet_items',
  'reminder_logs',
  'billing_transactions',
  'webhook_events',
  'analytics_events'
];

export async function exportFullBackup({ db, config, outPath }) {
  const snapshot = {
    version: 1,
    created_at: new Date().toISOString(),
    db_driver: db.driver,
    storage_driver: config.storageDriver,
    tables: {},
    blobs: []
  };

  for (const table of TABLES) {
    snapshot.tables[table] = await db.all(`SELECT * FROM ${table}`);
  }

  for (const fileRow of snapshot.tables.uploaded_files) {
    const buf = await readUploadedBlob({ db, config, fileRow });
    if (!buf) {
      throw new Error(`Cannot export backup: missing stored file content for uploaded_files.id=${fileRow.id}`);
    }
    snapshot.blobs.push({
      file_id: fileRow.id,
      workspace_id: fileRow.workspace_id,
      stored_name: fileRow.stored_name,
      sha256: fileRow.sha256,
      data_base64: buf.toString('base64')
    });
  }

  const bodyJson = JSON.stringify(snapshot);
  const checksum = crypto.createHash('sha256').update(bodyJson).digest('hex');
  const envelope = JSON.stringify({ checksum_sha256: checksum, snapshot }, null, 2);

  if (outPath) {
    fs.mkdirSync(path.dirname(path.resolve(outPath)), { recursive: true });
    fs.writeFileSync(outPath, envelope, 'utf8');
  }
  return { checksum, counts: Object.fromEntries(TABLES.map((t) => [t, snapshot.tables[t].length])), blobCount: snapshot.blobs.length };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const outPath = process.argv[2] || path.join('./backups', `chasepacket-backup-${Date.now()}.json`);
  const config = loadConfig();
  const db = await initDatabase(config);
  try {
    const res = await exportFullBackup({ db, config, outPath });
    console.log(JSON.stringify({ ok: true, outPath, ...res }, null, 2));
  } finally {
    db.close();
  }
}
