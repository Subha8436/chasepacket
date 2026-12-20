import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from './config.js';
import { initDatabase } from './db/database.js';
import { applySecurityHeaders, sendError, sendJson } from './lib/http.js';
import { createApiHandler } from './routes/api.js';
import { processDueReminders } from './services/reminders.js';
import { getActiveEmailProvider } from './services/mailer.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(__dirname, '../public');

const MIME_MAP = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8'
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

const ROUTE_MAP = {
  '/': 'landing.html',
  '/app': 'app.html',
  '/docs': 'docs.html',
  '/privacy': 'privacy.html',
  '/terms': 'terms.html',
  '/for/bookkeepers': 'seo-bookkeepers.html',
  '/for/agencies': 'seo-agencies.html',
  '/compare/content-snare-alternative': 'seo-compare-content-snare.html'
};

export async function createAppServer(overrides = {}) {
  const config = {
    ...loadConfig(overrides),
    allowDirectPlanSwitch: Boolean(overrides.allowDirectPlanSwitch),
    ...(overrides.fetchImpl ? { fetchImpl: overrides.fetchImpl } : {})
  };
  const db = await initDatabase(config);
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
        await db.get('SELECT 1 as ok');
        return sendJson(res, 200, {
          ok: true,
          service: 'chasepacket',
          db: db.driver,
          storage: config.storageDriver,
          emailProvider: getActiveEmailProvider(config),
          billingMode: config.billingMode,
          uptimeSec: Math.round((Date.now() - startedAt) / 1000)
        });
      } catch (err) {
        return sendJson(res, 500, { ok: false, error: err.message });
      }
    }

    if (pathname === '/sitemap.xml') {
      const urls = ['/', '/docs', '/for/bookkeepers', '/for/agencies', '/compare/content-snare-alternative', '/privacy', '/terms'];
      const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
        .map((u) => `  <url><loc>${config.appBaseUrl}${u}</loc></url>`)
        .join('\n')}\n</urlset>`;
      res.writeHead(200, { 'Content-Type': 'application/xml; charset=utf-8' });
      res.end(xml);
      return;
    }

    if (pathname === '/robots.txt') {
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(`User-agent: *\nAllow: /\nDisallow: /app\nDisallow: /p/\nDisallow: /api/\nSitemap: ${config.appBaseUrl}/sitemap.xml\n`);
      return;
    }

    if (pathname.startsWith('/api/')) {
      return handleApi(req, res, urlObj);
    }

    if (ROUTE_MAP[pathname]) {
      const targetHtml = path.join(PUBLIC_DIR, ROUTE_MAP[pathname]);
      if (pathname === '/privacy') {
        const raw = fs.readFileSync(targetHtml, 'utf8');
        const configuredSupport = config.supportEmail && !config.supportEmail.toLowerCase().endsWith('.local')
          ? config.supportEmail
          : 'Not configured yet (pending owner SUPPORT_EMAIL)';
        const escapedSupport = configuredSupport.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
        applySecurityHeaders(res, { isHtml: true });
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
        res.end(raw.replace('__SUPPORT_EMAIL_PLACEHOLDER__', escapedSupport));
        return;
      }
      return serveStaticFile(res, targetHtml, 'text/html; charset=utf-8', true);
    }
    if (pathname.startsWith('/app/')) {
      return serveStaticFile(res, path.join(PUBLIC_DIR, 'app.html'), 'text/html; charset=utf-8', true);
    }
    if (pathname.startsWith('/p/')) {
      return serveStaticFile(res, path.join(PUBLIC_DIR, 'portal.html'), 'text/html; charset=utf-8', true);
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
  const app = await createAppServer();
  app.server.listen(app.config.port, app.config.host, () => {
    console.log(`ChasePacket listening on http://${app.config.host}:${app.config.port} (db=${app.db.driver}, storage=${app.config.storageDriver})`);
  });
}
