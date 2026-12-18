import fs from 'node:fs';
import path from 'node:path';

function safeUploadPath(uploadsDir, workspaceId, storedName = '') {
  const baseRoot = path.resolve(uploadsDir);
  const cleanWs = String(workspaceId || '');
  const cleanFile = String(storedName || '');
  if (!cleanWs || cleanWs.includes('..') || cleanWs.includes('/') || cleanWs.includes('\\')) {
    throw new Error('Unsafe workspace storage path.');
  }
  if (cleanFile && (cleanFile.includes('..') || cleanFile.includes('/') || cleanFile.includes('\\'))) {
    throw new Error('Unsafe stored filename.');
  }
  const target = cleanFile
    ? path.resolve(baseRoot, cleanWs, cleanFile)
    : path.resolve(baseRoot, cleanWs);
  if (!target.startsWith(baseRoot + path.sep)) {
    throw new Error('Storage path traversal blocked.');
  }
  return target;
}

/**
 * Persistent file storage supporting both:
 * - 'local': filesystem under uploadsDir (for VPS / Docker persistent volumes)
 * - 'db_blob': base64 binary storage in file_blobs table (for Turso/SQLite on ephemeral free PaaS)
 */
export async function saveUploadedBlob({ db, config, fileId, workspaceId, storedName, buffer }) {
  if (config.storageDriver === 'db_blob') {
    await db.run(
      `INSERT INTO file_blobs (file_id, workspace_id, data_base64, created_at) VALUES (?, ?, ?, ?)`,
      [fileId, workspaceId, buffer.toString('base64'), new Date().toISOString()]
    );
    return 'db_blob';
  }

  const wsUploadDir = safeUploadPath(config.uploadsDir, workspaceId);
  const targetFile = safeUploadPath(config.uploadsDir, workspaceId, storedName);
  fs.mkdirSync(wsUploadDir, { recursive: true });
  fs.writeFileSync(targetFile, buffer);
  return 'local';
}

export async function readUploadedBlob({ db, config, fileRow }) {
  if (fileRow.storage_driver === 'db_blob') {
    const blob = await db.get(`SELECT data_base64 FROM file_blobs WHERE file_id = ?`, [fileRow.id]);
    if (!blob) return null;
    return Buffer.from(blob.data_base64, 'base64');
  }

  const filePath = safeUploadPath(config.uploadsDir, fileRow.workspace_id, fileRow.stored_name);
  if (!fs.existsSync(filePath)) return null;
  return fs.readFileSync(filePath);
}

export async function removeUploadedBlob({ db, config, fileRow }) {
  if (!fileRow) return;
  if (fileRow.storage_driver === 'db_blob') {
    await db.run(`DELETE FROM file_blobs WHERE file_id = ?`, [fileRow.id]);
    return;
  }
  const filePath = safeUploadPath(config.uploadsDir, fileRow.workspace_id, fileRow.stored_name);
  if (fs.existsSync(filePath)) {
    fs.rmSync(filePath, { force: true });
  }
}

export function deleteWorkspaceLocalFiles(config, workspaceId) {
  const dir = safeUploadPath(config.uploadsDir, workspaceId);
  if (fs.existsSync(dir)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
