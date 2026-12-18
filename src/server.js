import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from './config.js';
import { initDatabase } from './db/database.js';
import { applySecurityHeaders, sendError, sendJson } from './lib/http.js';
import { createApiHandler } from './routes/api.js';
import { processDueReminders } from './services/reminders.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(__dirname, '../public');

const MIME_MAP = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8'
};

function serveStaticFile(res, filePath, contentType, isHtml = false) {
  if (!fs.existsSync(filePath)) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
    return;
  }
  applySecurityHeaders(res, { isHtml });
  res.writeHead(200, {
    'Content-Type': contentType,
    'Cache-Control': isHtml ? 'no-cache' : 'public, max-age=300'
  });
  const stream = fs.createReadStream(filePath);
  stream.on('error', () => {
    if (!res.headersSent) res.writeHead(500);
    res.end();
  });
  stream.pipe(res);
}

export function createAppServer(overrides = {}) {
  const config = { ...loadConfig(overrides), allowDirectPlanSwitch: Boolean(overrides.allowDirectPlanSwitch) };
  const db = initDatabase(config);
  const handleApi = createApiHandler({ db, config });
  const startedAt = Date.now();

  const server = http.createServer(async (req, res) => {
    let urlObj;
    try {
      urlObj = new URL(req.url || '/', 'http://localhost');
    } catch {
      return sendError(res, 400, 'Malformed request URL.');
    }

    let pathname;
    try {
      pathname = decodeURIComponent(urlObj.pathname);
    } catch {
      return sendError(res, 400, 'Malformed URL encoding.');
    }

    if (pathname === '/health') {
      try {
        db.prepare('SELECT 1 as ok').get();
        return sendJson(res, 200, {
          ok: true,
          service: 'chasepacket',
          db: 'connected',
          emailProvider: config.resendApiKey ? 'resend' : 'outbox_audit_mode',
          uptimeSec: Math.round((Date.now() - startedAt) / 1000)
        });
      } catch (err) {
        return sendJson(res, 500, { ok: false, error: err.message });
      }
    }

    if (pathname.startsWith('/api/')) {
      return handleApi(req, res, urlObj);
    }

    if (pathname === '/') {
      return serveStaticFile(res, path.join(PUBLIC_DIR, 'landing.html'), 'text/html; charset=utf-8', true);
    }
    if (pathname === '/app' || pathname.startsWith('/app/')) {
      return serveStaticFile(res, path.join(PUBLIC_DIR, 'app.html'), 'text/html; charset=utf-8', true);
    }
    if (pathname.startsWith('/p/')) {
      return serveStaticFile(res, path.join(PUBLIC_DIR, 'portal.html'), 'text/html; charset=utf-8', true);
    }
    if (pathname === '/docs') {
      return serveStaticFile(res, path.join(PUBLIC_DIR, 'docs.html'), 'text/html; charset=utf-8', true);
    }
    if (pathname === '/privacy') {
      return serveStaticFile(res, path.join(PUBLIC_DIR, 'privacy.html'), 'text/html; charset=utf-8', true);
    }
    if (pathname === '/terms') {
      return serveStaticFile(res, path.join(PUBLIC_DIR, 'terms.html'), 'text/html; charset=utf-8', true);
    }

    const safeStaticRel = path.normalize(pathname).replace(/^([/\\]*\.\.[/\\])+/, '').replace(/^[/\\]+/, '');
    const targetPath = path.resolve(PUBLIC_DIR, safeStaticRel);
    if (targetPath.startsWith(PUBLIC_DIR + path.sep) && fs.existsSync(targetPath) && fs.statSync(targetPath).isFile()) {
      const ext = path.extname(targetPath).toLowerCase();
      return serveStaticFile(res, targetPath, MIME_MAP[ext] || 'application/octet-stream', ext === '.html');
    }

    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Page not found');
  });

  let reminderTimer = null;
  if (config.reminderPollMs > 0) {
    reminderTimer = setInterval(() => {
      processDueReminders(db, config).catch((err) => console.error('[Scheduler Error]', err));
    }, config.reminderPollMs);
    reminderTimer.unref();
  }

  return {
    server,
    db,
    config,
    close() {
      if (reminderTimer) clearInterval(reminderTimer);
      server.close(() => {
        try {
          db.close();
        } catch {}
      });
    }
  };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const { server, config } = createAppServer();
  server.listen(config.port, config.host, () => {
    console.log(`ChasePacket listening on http://${config.host}:${config.port}`);
  });
}
