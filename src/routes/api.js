import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { newId } from '../db/database.js';
import { PLAN_LIMITS } from '../config.js';
import {
  buildCookie,
  getClientIp,
  readJsonBody,
  readMultipartBody,
  sendError,
  sendJson
} from '../lib/http.js';
import {
  hashSecret,
  isValidCalendarDate,
  isValidEmail,
  isValidHttpUrl,
  parseCookies,
  randomHex,
  sha256Hex,
  SlidingRateLimiter,
  slugify,
  timingSafeStringEqual,
  validateFileUpload,
  verifySecret
} from '../lib/security.js';
import {
  createPacket,
  deletePacketFiles,
  deleteStoredFileIfExists,
  deleteWorkspaceFiles,
  formatPacketDetail,
  getActivePacketCount,
  recomputePacketStatus
} from '../services/packets.js';
import { dispatchPacketReminder, processDueReminders } from '../services/reminders.js';
import { ALLOWED_PUBLIC_EVENTS, getWorkspaceAnalytics, trackEvent } from '../services/analytics.js';

const SESSION_COOKIE = '__cp_session';

export function createApiHandler({ db, config }) {
  const authLimiter = new SlidingRateLimiter({ windowMs: 15 * 60 * 1000, maxRequests: 25 });
  const pinLimiter = new SlidingRateLimiter({ windowMs: 15 * 60 * 1000, maxRequests: 5 });
  const pinGlobalLimiter = new SlidingRateLimiter({ windowMs: 15 * 60 * 1000, maxRequests: 20 });
  const portalSubmitLimiter = new SlidingRateLimiter({ windowMs: 5 * 60 * 1000, maxRequests: 60 });
  const publicTrackLimiter = new SlidingRateLimiter({ windowMs: 60 * 1000, maxRequests: 120 });

  function getAuthContext(req) {
    const cookies = parseCookies(req.headers.cookie || '');
    const rawToken = cookies[SESSION_COOKIE];
    if (!rawToken) return null;

    const tokenHash = sha256Hex(rawToken);
    const row = db.prepare(`
      SELECT s.id as session_id, s.csrf_token, s.expires_at,
             u.id as user_id, u.email, u.full_name, u.role,
             w.id as workspace_id, w.name as workspace_name, w.slug as workspace_slug,
             w.plan, w.brand_color
      FROM sessions s
      JOIN users u ON u.id = s.user_id
      JOIN workspaces w ON w.id = s.workspace_id
      WHERE s.token_hash = ?
    `).get(tokenHash);

    if (!row) return null;
    if (Date.parse(row.expires_at) <= Date.now()) {
      db.prepare(`DELETE FROM sessions WHERE id = ?`).run(row.session_id);
      return null;
    }

    return {
      sessionId: row.session_id,
      csrfToken: row.csrf_token,
      user: {
        id: row.user_id,
        email: row.email,
        full_name: row.full_name,
        role: row.role
      },
      workspace: {
        id: row.workspace_id,
        name: row.workspace_name,
        slug: row.workspace_slug,
        plan: row.plan,
        brand_color: row.brand_color
      }
    };
  }

  function requireAuth(req, res) {
    const auth = getAuthContext(req);
    if (!auth) {
      sendError(res, 401, 'Authentication required.', 'UNAUTHORIZED');
      return null;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      const providedCsrf = req.headers['x-csrf-token'];
      if (!timingSafeStringEqual(String(providedCsrf || ''), auth.csrfToken)) {
        sendError(res, 403, 'Invalid or missing CSRF token.', 'CSRF_FAILED');
        return null;
      }
    }
    return auth;
  }

  function issueSession(res, { userId, workspaceId }) {
    const rawToken = randomHex(32);
    const tokenHash = sha256Hex(rawToken);
    const csrfToken = randomHex(24);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + config.sessionTtlMs).toISOString();
    const sessionId = newId('ses');

    db.prepare(`
      INSERT INTO sessions (id, user_id, workspace_id, token_hash, csrf_token, expires_at, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(sessionId, userId, workspaceId, tokenHash, csrfToken, expiresAt, now.toISOString());

    const cookie = buildCookie(SESSION_COOKIE, rawToken, {
      maxAgeSec: Math.floor(config.sessionTtlMs / 1000),
      httpOnly: true,
      sameSite: 'Lax',
      secure: config.secureCookies
    });
    return { cookie, csrfToken };
  }

  function portalUnlockCookieName(packetId) {
    return `__cp_pin_${packetId}`;
  }

  function computePinProof(packet) {
    return sha256Hex(`${packet.portal_token}:${packet.pin_hash}`);
  }

  function isPortalUnlocked(req, packet) {
    if (!packet.pin_hash) return true;
    const cookies = parseCookies(req.headers.cookie || '');
    const provided = cookies[portalUnlockCookieName(packet.id)] || '';
    const expected = computePinProof(packet);
    return timingSafeStringEqual(provided, expected);
  }

  return async function handleApi(req, res, urlObj) {
    const pathname = urlObj.pathname;
    const method = req.method.toUpperCase();
    const ip = getClientIp(req, { trustProxy: config.trustProxy });

    try {
      // --- Public Analytics ---
      if (method === 'POST' && pathname === '/api/analytics/track') {
        const rate = publicTrackLimiter.check(`trk:${ip}`);
        if (!rate.allowed) return sendError(res, 429, 'Too many requests.', 'RATE_LIMITED');
        const body = await readJsonBody(req, 8192);
        const eventName = String(body.event_name || '');
        if (!ALLOWED_PUBLIC_EVENTS.has(eventName)) {
          return sendError(res, 400, 'Unsupported event name.');
        }
        trackEvent(db, { eventName, metadata: typeof body.metadata === 'object' && body.metadata ? body.metadata : {} });
        return sendJson(res, 200, { ok: true });
      }

      // --- Auth ---
      if (method === 'POST' && pathname === '/api/auth/register') {
        const rate = authLimiter.check(`reg:${ip}`);
        if (!rate.allowed) return sendError(res, 429, `Too many attempts. Retry in ${rate.retryAfterSec}s.`, 'RATE_LIMITED');

        const body = await readJsonBody(req, config.maxJsonBytes);
        const email = String(body.email || '').trim().toLowerCase();
        const password = String(body.password || '');
        const fullName = String(body.full_name || '').trim();
        const workspaceName = String(body.workspace_name || '').trim() || `${fullName || 'My'} Workspace`;

        if (!isValidEmail(email)) return sendError(res, 400, 'Please enter a valid email address.');
        if (password.length < 8 || password.length > 128) {
          return sendError(res, 400, 'Password must be between 8 and 128 characters.');
        }
        if (!fullName || fullName.length > 100) {
          return sendError(res, 400, 'Full name is required (max 100 chars).');
        }

        const existing = db.prepare(`SELECT id FROM users WHERE email = ?`).get(email);
        if (existing) {
          return sendError(res, 409, 'An account with this email already exists.', 'EMAIL_EXISTS');
        }

        const nowIso = new Date().toISOString();
        const workspaceId = newId('ws');
        const userId = newId('usr');
        const slug = `${slugify(workspaceName)}-${randomHex(2)}`;

        db.exec('BEGIN');
        try {
          db.prepare(`
            INSERT INTO workspaces (id, name, slug, plan, brand_color, created_at)
            VALUES (?, ?, ?, 'free', '#0D9488', ?)
          `).run(workspaceId, workspaceName.slice(0, 120), slug, nowIso);

          db.prepare(`
            INSERT INTO users (id, workspace_id, email, full_name, password_hash, role, created_at)
            VALUES (?, ?, ?, ?, ?, 'owner', ?)
          `).run(userId, workspaceId, email, fullName, hashSecret(password), nowIso);

          db.exec('COMMIT');
        } catch (err) {
          db.exec('ROLLBACK');
          throw err;
        }

        trackEvent(db, { workspaceId, eventName: 'signup', metadata: { plan: 'free' } });
        const { cookie, csrfToken } = issueSession(res, { userId, workspaceId });
        return sendJson(
          res,
          201,
          {
            ok: true,
            csrfToken,
            user: { id: userId, email, full_name: fullName, role: 'owner' },
            workspace: { id: workspaceId, name: workspaceName.slice(0, 120), slug, plan: 'free', brand_color: '#0D9488' }
          },
          { 'Set-Cookie': cookie }
        );
      }

      if (method === 'POST' && pathname === '/api/auth/login') {
        const rate = authLimiter.check(`log:${ip}`);
        if (!rate.allowed) return sendError(res, 429, `Too many login attempts. Retry in ${rate.retryAfterSec}s.`, 'RATE_LIMITED');

        const body = await readJsonBody(req, config.maxJsonBytes);
        const email = String(body.email || '').trim().toLowerCase();
        const password = String(body.password || '');

        const user = db.prepare(`SELECT * FROM users WHERE email = ?`).get(email);
        if (!user || !verifySecret(password, user.password_hash)) {
          return sendError(res, 401, 'Invalid email or password.', 'INVALID_CREDENTIALS');
        }

        const workspace = db.prepare(`SELECT * FROM workspaces WHERE id = ?`).get(user.workspace_id);
        const { cookie, csrfToken } = issueSession(res, { userId: user.id, workspaceId: workspace.id });
        return sendJson(
          res,
          200,
          {
            ok: true,
            csrfToken,
            user: { id: user.id, email: user.email, full_name: user.full_name, role: user.role },
            workspace: {
              id: workspace.id,
              name: workspace.name,
              slug: workspace.slug,
              plan: workspace.plan,
              brand_color: workspace.brand_color
            }
          },
          { 'Set-Cookie': cookie }
        );
      }

      if (method === 'POST' && pathname === '/api/auth/logout') {
        const auth = requireAuth(req, res);
        if (!auth) return;
        db.prepare(`DELETE FROM sessions WHERE id = ?`).run(auth.sessionId);
        const clearCookie = buildCookie(SESSION_COOKIE, '', { maxAgeSec: 0, httpOnly: true, sameSite: 'Lax', secure: config.secureCookies });
        return sendJson(res, 200, { ok: true }, { 'Set-Cookie': clearCookie });
      }

      if (method === 'GET' && pathname === '/api/auth/me') {
        const auth = getAuthContext(req);
        if (!auth) return sendError(res, 401, 'Not authenticated.', 'UNAUTHORIZED');
        const activePackets = getActivePacketCount(db, auth.workspace.id);
        const planRules = PLAN_LIMITS[auth.workspace.plan] || PLAN_LIMITS.free;
        return sendJson(res, 200, {
          ok: true,
          csrfToken: auth.csrfToken,
          user: auth.user,
          workspace: auth.workspace,
          usage: {
            activePackets,
            maxActivePackets: Number.isFinite(planRules.maxActivePackets) ? planRules.maxActivePackets : null,
            planLimits: {
              ...planRules,
              maxActivePackets: Number.isFinite(planRules.maxActivePackets) ? planRules.maxActivePackets : null
            }
          }
        });
      }

      // --- Zero-Login Client Portal (Public via unguessable token + optional PIN) ---
      const portalMatch = pathname.match(/^\/api\/portal\/([a-f0-9]{24,64})(\/.*)?$/);
      if (portalMatch) {
        const portalToken = portalMatch[1];
        const subPath = portalMatch[2] || '';
        const packet = db.prepare(`SELECT * FROM packets WHERE portal_token = ?`).get(portalToken);
        if (!packet || packet.status === 'archived' || packet.status === 'draft') {
          return sendError(res, 404, 'This request packet is unavailable.', 'PORTAL_NOT_FOUND');
        }
        const workspace = db.prepare(`SELECT id, name, plan, brand_color FROM workspaces WHERE id = ?`).get(packet.workspace_id);
        const client = db.prepare(`SELECT name, company FROM clients WHERE id = ?`).get(packet.client_id);
        const wsPlanRules = PLAN_LIMITS[workspace.plan] || PLAN_LIMITS.free;

        if (method === 'POST' && subPath === '/unlock') {
          const rateIp = pinLimiter.check(`pin:${ip}:${packet.id}`);
          const rateGlobal = pinGlobalLimiter.check(`pin_global:${packet.id}`);
          if (!rateIp.allowed || !rateGlobal.allowed) {
            const wait = Math.max(rateIp.retryAfterSec || 0, rateGlobal.retryAfterSec || 0);
            return sendError(res, 429, `Too many PIN attempts. Wait ${wait}s.`, 'RATE_LIMITED');
          }
          const body = await readJsonBody(req, 4096);
          const pin = String(body.pin || '').trim();
          if (!packet.pin_hash || !verifySecret(pin, packet.pin_hash)) {
            return sendError(res, 401, 'Incorrect 6-digit access PIN.', 'INVALID_PIN');
          }
          const pinCookie = buildCookie(portalUnlockCookieName(packet.id), computePinProof(packet), {
            maxAgeSec: 12 * 60 * 60,
            httpOnly: true,
            sameSite: 'Lax',
            secure: config.secureCookies
          });
          return sendJson(res, 200, { ok: true }, { 'Set-Cookie': pinCookie });
        }

        const unlocked = isPortalUnlocked(req, packet);
        if (method === 'GET' && subPath === '') {
          if (!unlocked) {
            return sendJson(res, 200, {
              ok: true,
              locked: true,
              workspace: { name: workspace.name, brand_color: workspace.brand_color },
              packet: { title: packet.title, client_name: client.name }
            });
          }
          trackEvent(db, { workspaceId: workspace.id, packetId: packet.id, eventName: 'portal_opened' });
          const items = db.prepare(`
            SELECT pi.id, pi.sort_order, pi.title, pi.instructions, pi.item_type, pi.required,
                   pi.status, pi.response_text, pi.expires_on, pi.reviewer_note, pi.submitted_at,
                   uf.original_name as file_name, uf.size_bytes as file_size
            FROM packet_items pi
            LEFT JOIN uploaded_files uf ON uf.id = pi.file_id
            WHERE pi.packet_id = ?
            ORDER BY pi.sort_order ASC
          `).all(packet.id);

          return sendJson(res, 200, {
            ok: true,
            locked: false,
            workspace: {
              name: workspace.name,
              brand_color: workspace.brand_color,
              max_file_mb: Math.round(wsPlanRules.maxFileBytes / (1024 * 1024))
            },
            packet: {
              id: packet.id,
              title: packet.title,
              description: packet.description,
              status: packet.status,
              due_date: packet.due_date,
              scope_summary: packet.scope_summary,
              payment_url: packet.payment_url,
              payment_amount_cents: packet.payment_amount_cents,
              payment_status: packet.payment_status,
              payment_reference: packet.payment_reference,
              client_name: client.name,
              client_company: client.company
            },
            items
          });
        }

        if (!unlocked) {
          return sendError(res, 403, 'Enter the 6-digit PIN to unlock this packet.', 'PIN_REQUIRED');
        }

        const itemSubmitMatch = subPath.match(/^\/items\/([a-zA-Z0-9_]+)\/submit$/);
        if (method === 'POST' && itemSubmitMatch) {
          const rate = portalSubmitLimiter.check(`psub:${ip}:${packet.id}`);
          if (!rate.allowed) return sendError(res, 429, 'Too many submissions. Please wait a moment.', 'RATE_LIMITED');

          if (packet.status === 'completed') {
            return sendError(res, 409, 'This packet is already completed and locked.', 'PACKET_COMPLETED');
          }

          const itemId = itemSubmitMatch[1];
          const item = db.prepare(`SELECT * FROM packet_items WHERE id = ? AND packet_id = ?`).get(itemId, packet.id);
          if (!item) return sendError(res, 404, 'Checklist item not found.');
          if (item.status === 'approved') {
            return sendError(res, 409, 'This item has already been approved and cannot be modified.', 'ITEM_APPROVED');
          }

          const contentType = req.headers['content-type'] || '';
          let responseText = '';
          let expiresOn = item.expires_on || '';
          let newFileId = item.file_id || null;
          const oldFileId = item.file_id || null;
          let replacedFile = false;

          if (contentType.includes('multipart/form-data')) {
            const { fields, files } = await readMultipartBody(req, config.maxMultipartBytes);
            responseText = String(fields.response_text || '').trim().slice(0, 4000);
            if (fields.expires_on !== undefined) {
              expiresOn = String(fields.expires_on || '').trim().slice(0, 10);
            }

            if (files.length > 0) {
              const uploaded = files[0];
              const check = validateFileUpload(uploaded.filename, uploaded.mimeType, uploaded.buffer, wsPlanRules.maxFileBytes);
              if (!check.ok) return sendError(res, 400, check.error);

              const wsUploadDir = path.join(config.uploadsDir, workspace.id);
              fs.mkdirSync(wsUploadDir, { recursive: true });
              const storedName = `${randomHex(16)}${check.ext}`;
              fs.writeFileSync(path.join(wsUploadDir, storedName), uploaded.buffer);

              newFileId = newId('fil');
              replacedFile = true;
              db.prepare(`
                INSERT INTO uploaded_files (
                  id, workspace_id, packet_id, item_id, original_name, stored_name, mime_type, size_bytes, sha256, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
              `).run(
                newFileId,
                workspace.id,
                packet.id,
                item.id,
                check.safeName,
                storedName,
                check.mimeType,
                uploaded.buffer.length,
                sha256Hex(uploaded.buffer),
                new Date().toISOString()
              );
            }
          } else {
            const body = await readJsonBody(req, config.maxJsonBytes);
            responseText = String(body.response_text || '').trim().slice(0, 4000);
            if (body.expires_on !== undefined) {
              expiresOn = String(body.expires_on || '').trim().slice(0, 10);
            }
          }

          if (item.item_type === 'file' && !newFileId) {
            return sendError(res, 400, 'Please attach a file for this item.');
          }
          if (item.item_type === 'expiring_doc') {
            if (!newFileId) return sendError(res, 400, 'Please upload the document file.');
            if (!isValidCalendarDate(expiresOn)) {
              return sendError(res, 400, 'Please enter a valid expiration date (YYYY-MM-DD).');
            }
          }
          if ((item.item_type === 'text' || item.item_type === 'signoff') && !responseText) {
            return sendError(res, 400, item.item_type === 'signoff' ? 'Please type your full name to sign off.' : 'Please enter your response.');
          }

          const nowIso = new Date().toISOString();
          db.prepare(`
            UPDATE packet_items
            SET status = 'submitted', response_text = ?, file_id = ?, expires_on = ?, reviewer_note = '', submitted_at = ?
            WHERE id = ?
          `).run(responseText, newFileId, expiresOn || null, nowIso, item.id);

          if (replacedFile && oldFileId && oldFileId !== newFileId) {
            const oldFileRow = db.prepare(`SELECT stored_name FROM uploaded_files WHERE id = ? AND workspace_id = ?`).get(oldFileId, workspace.id);
            if (oldFileRow) {
              deleteStoredFileIfExists(config, workspace.id, oldFileRow.stored_name);
              db.prepare(`DELETE FROM uploaded_files WHERE id = ?`).run(oldFileId);
            }
          }

          recomputePacketStatus(db, packet.id);
          trackEvent(db, {
            workspaceId: workspace.id,
            packetId: packet.id,
            eventName: 'item_submitted',
            metadata: { itemType: item.item_type }
          });

          const updatedItem = db.prepare(`
            SELECT pi.*, uf.original_name as file_name, uf.size_bytes as file_size
            FROM packet_items pi
            LEFT JOIN uploaded_files uf ON uf.id = pi.file_id
            WHERE pi.id = ?
          `).get(item.id);
          return sendJson(res, 200, { ok: true, item: updatedItem });
        }

        if (method === 'POST' && subPath === '/payment-confirm') {
          const rate = portalSubmitLimiter.check(`ppay:${ip}:${packet.id}`);
          if (!rate.allowed) return sendError(res, 429, 'Too many attempts. Please wait a moment.', 'RATE_LIMITED');
          if (packet.payment_status === 'none') {
            return sendError(res, 400, 'This packet does not have a payment step configured.');
          }
          if (packet.payment_status === 'paid') {
            return sendError(res, 409, 'Payment has already been recorded for this packet.');
          }
          const body = await readJsonBody(req, 8192);
          const ref = String(body.payment_reference || '').trim().slice(0, 120);
          if (!ref) return sendError(res, 400, 'Please enter a payment confirmation or transaction reference.');
          db.prepare(`
            UPDATE packets SET payment_status = 'paid', payment_reference = ?, updated_at = ? WHERE id = ?
          `).run(ref, new Date().toISOString(), packet.id);
          trackEvent(db, { workspaceId: workspace.id, packetId: packet.id, eventName: 'payment_reference_submitted' });
          return sendJson(res, 200, { ok: true, payment_status: 'paid', payment_reference: ref });
        }

        return sendError(res, 404, 'Portal endpoint not found.');
      }

      // --- Authenticated Workspace Routes ---
      const auth = requireAuth(req, res);
      if (!auth) return;
      const wsId = auth.workspace.id;

      // Templates
      if (method === 'GET' && pathname === '/api/templates') {
        const rows = db.prepare(`
          SELECT * FROM templates WHERE workspace_id IS NULL OR workspace_id = ? ORDER BY workspace_id IS NULL DESC, created_at DESC
        `).all(wsId);
        return sendJson(res, 200, {
          ok: true,
          templates: rows.map((r) => ({ ...r, items: JSON.parse(r.items_json), is_preset: !r.workspace_id }))
        });
      }

      if (method === 'POST' && pathname === '/api/templates') {
        const body = await readJsonBody(req, config.maxJsonBytes);
        const name = String(body.name || '').trim();
        const category = String(body.category || 'Custom').trim();
        const items = Array.isArray(body.items) ? body.items : [];
        if (!name || items.length === 0) return sendError(res, 400, 'Template name and at least 1 item are required.');
        const validTypes = new Set(['file', 'text', 'signoff', 'expiring_doc']);
        const cleanItems = items.map((it) => ({
          title: String(it.title || '').trim().slice(0, 160),
          instructions: String(it.instructions || '').trim().slice(0, 600),
          item_type: validTypes.has(it.item_type) ? it.item_type : 'file',
          required: it.required === false ? false : true
        })).filter((it) => it.title);
        if (cleanItems.length === 0) return sendError(res, 400, 'At least one template item must have a title.');

        const id = newId('tpl');
        db.prepare(`
          INSERT INTO templates (id, workspace_id, name, category, description, items_json, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `).run(id, wsId, name.slice(0, 120), category.slice(0, 60), String(body.description || '').slice(0, 400), JSON.stringify(cleanItems), new Date().toISOString());
        return sendJson(res, 201, { ok: true, id });
      }

      const tplDelMatch = pathname.match(/^\/api\/templates\/([a-zA-Z0-9_]+)$/);
      if (method === 'DELETE' && tplDelMatch) {
        const resDel = db.prepare(`DELETE FROM templates WHERE id = ? AND workspace_id = ?`).run(tplDelMatch[1], wsId);
        if (resDel.changes === 0) return sendError(res, 404, 'Custom template not found.');
        return sendJson(res, 200, { ok: true });
      }

      // Clients
      if (method === 'GET' && pathname === '/api/clients') {
        const clients = db.prepare(`
          SELECT c.*, COUNT(p.id) as packet_count
          FROM clients c
          LEFT JOIN packets p ON p.client_id = c.id AND p.status != 'archived'
          WHERE c.workspace_id = ?
          GROUP BY c.id
          ORDER BY c.created_at DESC
        `).all(wsId);
        return sendJson(res, 200, { ok: true, clients });
      }

      if (method === 'POST' && pathname === '/api/clients') {
        const body = await readJsonBody(req, config.maxJsonBytes);
        const name = String(body.name || '').trim();
        const email = String(body.email || '').trim().toLowerCase();
        if (!name || !isValidEmail(email)) return sendError(res, 400, 'Client name and valid email are required.');
        const id = newId('cli');
        db.prepare(`
          INSERT INTO clients (id, workspace_id, name, email, company, phone, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `).run(id, wsId, name.slice(0, 120), email, String(body.company || '').slice(0, 120), String(body.phone || '').slice(0, 40), new Date().toISOString());
        return sendJson(res, 201, { ok: true, client: db.prepare(`SELECT * FROM clients WHERE id = ?`).get(id) });
      }

      // Packets
      if (method === 'GET' && pathname === '/api/packets') {
        const statusFilter = urlObj.searchParams.get('status') || '';
        const rows = statusFilter
          ? db.prepare(`SELECT * FROM packets WHERE workspace_id = ? AND status = ? ORDER BY updated_at DESC`).all(wsId, statusFilter)
          : db.prepare(`SELECT * FROM packets WHERE workspace_id = ? AND status != 'archived' ORDER BY updated_at DESC`).all(wsId);
        return sendJson(res, 200, {
          ok: true,
          packets: rows.map((r) => formatPacketDetail(db, r))
        });
      }

      if (method === 'POST' && pathname === '/api/packets') {
        const body = await readJsonBody(req, config.maxJsonBytes);
        const packet = createPacket({ db, workspace: auth.workspace, payload: body });
        if (body.send_initial_reminder && packet.status !== 'draft') {
          await dispatchPacketReminder({ db, config, packetId: packet.id, triggeredBy: 'manual' });
        }
        const refreshed = db.prepare(`SELECT * FROM packets WHERE id = ?`).get(packet.id);
        return sendJson(res, 201, { ok: true, packet: formatPacketDetail(db, refreshed) });
      }

      const packetIdMatch = pathname.match(/^\/api\/packets\/([a-zA-Z0-9_]+)$/);
      if (packetIdMatch) {
        const packet = db.prepare(`SELECT * FROM packets WHERE id = ? AND workspace_id = ?`).get(packetIdMatch[1], wsId);
        if (!packet) return sendError(res, 404, 'Packet not found.');

        if (method === 'GET') {
          return sendJson(res, 200, { ok: true, packet: formatPacketDetail(db, packet) });
        }
        if (method === 'PATCH') {
          const body = await readJsonBody(req, config.maxJsonBytes);
          const allowedStatus = new Set(['draft', 'sent', 'in_progress', 'completed', 'archived']);
          const nextStatus = body.status && allowedStatus.has(body.status) ? body.status : packet.status;

          const activeStatuses = new Set(['draft', 'sent', 'in_progress']);
          if (!activeStatuses.has(packet.status) && activeStatuses.has(nextStatus)) {
            const planRules = PLAN_LIMITS[auth.workspace.plan] || PLAN_LIMITS.free;
            if (getActivePacketCount(db, wsId) >= planRules.maxActivePackets) {
              return sendError(res, 402, `Free Starter plan allows up to ${planRules.maxActivePackets} active packets.`, 'PLAN_LIMIT_REACHED');
            }
          }

          let nextTitle = packet.title;
          if (body.title !== undefined) {
            const trimmed = String(body.title).trim().slice(0, 160);
            if (!trimmed) return sendError(res, 400, 'Packet title cannot be empty.');
            nextTitle = trimmed;
          }

          let nextDueDate = packet.due_date;
          if (body.due_date !== undefined) {
            if (!body.due_date) {
              nextDueDate = null;
            } else {
              const dueStr = String(body.due_date).trim();
              if (!isValidCalendarDate(dueStr)) return sendError(res, 400, 'Invalid due date (YYYY-MM-DD).');
              nextDueDate = dueStr;
            }
          }

          const nextPaymentUrl = body.payment_url !== undefined ? String(body.payment_url).trim() : packet.payment_url;
          if (!isValidHttpUrl(nextPaymentUrl)) return sendError(res, 400, 'Invalid payment URL.');
          const nextPaymentStatus = ['none', 'pending', 'paid'].includes(body.payment_status)
            ? body.payment_status
            : packet.payment_status;
          const nextScope = body.scope_summary !== undefined
            ? String(body.scope_summary).trim().slice(0, 4000)
            : packet.scope_summary;

          db.prepare(`
            UPDATE packets
            SET title = ?, status = ?, due_date = ?, payment_url = ?, payment_status = ?, scope_summary = ?, updated_at = ?
            WHERE id = ? AND workspace_id = ?
          `).run(nextTitle, nextStatus, nextDueDate, nextPaymentUrl, nextPaymentStatus, nextScope, new Date().toISOString(), packet.id, wsId);
          return sendJson(res, 200, { ok: true, packet: formatPacketDetail(db, db.prepare(`SELECT * FROM packets WHERE id = ?`).get(packet.id)) });
        }
        if (method === 'DELETE') {
          deletePacketFiles(db, config, wsId, packet.id);
          db.prepare(`DELETE FROM packets WHERE id = ? AND workspace_id = ?`).run(packet.id, wsId);
          return sendJson(res, 200, { ok: true });
        }
      }

      // Item review
      const reviewMatch = pathname.match(/^\/api\/packets\/([a-zA-Z0-9_]+)\/items\/([a-zA-Z0-9_]+)\/review$/);
      if (method === 'POST' && reviewMatch) {
        const [, packetId, itemId] = reviewMatch;
        const item = db.prepare(`SELECT * FROM packet_items WHERE id = ? AND packet_id = ? AND workspace_id = ?`).get(itemId, packetId, wsId);
        if (!item) return sendError(res, 404, 'Packet item not found.');

        const body = await readJsonBody(req, 16384);
        const decision = body.decision;
        if (!['approved', 'needs_revision'].includes(decision)) {
          return sendError(res, 400, 'Decision must be "approved" or "needs_revision".');
        }
        const note = String(body.note || '').trim().slice(0, 600);
        if (decision === 'needs_revision' && !note) {
          return sendError(res, 400, 'Please include a short note explaining what the client should update.');
        }

        db.prepare(`
          UPDATE packet_items
          SET status = ?, reviewer_note = ?, reviewed_at = ?
          WHERE id = ? AND workspace_id = ?
        `).run(decision, note, new Date().toISOString(), item.id, wsId);

        const updatedPacket = recomputePacketStatus(db, packetId);
        return sendJson(res, 200, { ok: true, packet: formatPacketDetail(db, updatedPacket) });
      }

      // Manual reminder & reminder log
      const remindMatch = pathname.match(/^\/api\/packets\/([a-zA-Z0-9_]+)\/remind$/);
      if (method === 'POST' && remindMatch) {
        const packet = db.prepare(`SELECT id FROM packets WHERE id = ? AND workspace_id = ?`).get(remindMatch[1], wsId);
        if (!packet) return sendError(res, 404, 'Packet not found.');
        const log = await dispatchPacketReminder({ db, config, packetId: packet.id, triggeredBy: 'manual' });
        return sendJson(res, 200, { ok: true, reminder: log });
      }

      if (method === 'GET' && pathname === '/api/reminders') {
        const logs = db.prepare(`
          SELECT rl.*, p.title as packet_title
          FROM reminder_logs rl
          JOIN packets p ON p.id = rl.packet_id
          WHERE rl.workspace_id = ?
          ORDER BY rl.created_at DESC
          LIMIT 50
        `).all(wsId);
        return sendJson(res, 200, { ok: true, reminders: logs });
      }

      if (method === 'POST' && pathname === '/api/reminders/run') {
        const dispatched = await processDueReminders(db, config, { workspaceId: wsId });
        return sendJson(res, 200, { ok: true, processedCount: dispatched.length, reminders: dispatched });
      }

      // Secure file download
      const fileMatch = pathname.match(/^\/api\/files\/([a-zA-Z0-9_]+)\/download$/);
      if (method === 'GET' && fileMatch) {
        const fileRow = db.prepare(`SELECT * FROM uploaded_files WHERE id = ? AND workspace_id = ?`).get(fileMatch[1], wsId);
        if (!fileRow) return sendError(res, 404, 'File not found.');
        const filePath = path.join(config.uploadsDir, wsId, fileRow.stored_name);
        if (!fs.existsSync(filePath)) return sendError(res, 404, 'File missing from storage.');

        res.writeHead(200, {
          'Content-Type': fileRow.mime_type || 'application/octet-stream',
          'Content-Disposition': `attachment; filename="${fileRow.original_name.replace(/"/g, '')}"`,
          'X-Content-Type-Options': 'nosniff',
          'Cache-Control': 'private, no-store'
        });
        const stream = fs.createReadStream(filePath);
        stream.on('error', () => {
          if (!res.headersSent) res.writeHead(500);
          res.end();
        });
        stream.pipe(res);
        return;
      }

      // Analytics summary
      if (method === 'GET' && pathname === '/api/analytics/summary') {
        return sendJson(res, 200, { ok: true, analytics: getWorkspaceAnalytics(db, wsId) });
      }

      // Workspace settings, export, deletion, and plan control
      if (method === 'PATCH' && pathname === '/api/workspace') {
        const body = await readJsonBody(req, config.maxJsonBytes);
        const name = body.name ? String(body.name).trim().slice(0, 120) : auth.workspace.name;
        const brandColor = /^#[0-9a-fA-F]{6}$/.test(String(body.brand_color || ''))
          ? String(body.brand_color)
          : auth.workspace.brand_color;

        db.prepare(`UPDATE workspaces SET name = ?, brand_color = ? WHERE id = ?`).run(name, brandColor, wsId);
        return sendJson(res, 200, {
          ok: true,
          workspace: { ...auth.workspace, name, brand_color: brandColor }
        });
      }

      if (method === 'POST' && pathname === '/api/workspace/plan') {
        const body = await readJsonBody(req, 4096);
        const targetPlan = String(body.plan || '');
        if (!PLAN_LIMITS[targetPlan]) return sendError(res, 400, 'Invalid plan tier.');
        if (targetPlan !== 'free' && !config.allowDirectPlanSwitch) {
          return sendError(
            res,
            402,
            'Paid plan checkout requires live payment provider configuration (Stripe/Razorpay) authorized by the business owner.',
            'BILLING_PROVIDER_REQUIRED'
          );
        }
        db.prepare(`UPDATE workspaces SET plan = ? WHERE id = ?`).run(targetPlan, wsId);
        return sendJson(res, 200, { ok: true, plan: targetPlan });
      }

      if (method === 'GET' && pathname === '/api/workspace/export') {
        const exportPayload = {
          exported_at: new Date().toISOString(),
          workspace: db.prepare(`SELECT id, name, slug, plan, brand_color, created_at FROM workspaces WHERE id = ?`).get(wsId),
          clients: db.prepare(`SELECT * FROM clients WHERE workspace_id = ?`).all(wsId),
          templates: db.prepare(`SELECT * FROM templates WHERE workspace_id = ?`).all(wsId),
          packets: db.prepare(`SELECT * FROM packets WHERE workspace_id = ?`).all(wsId),
          items: db.prepare(`SELECT * FROM packet_items WHERE workspace_id = ?`).all(wsId),
          reminders: db.prepare(`SELECT * FROM reminder_logs WHERE workspace_id = ?`).all(wsId)
        };
        res.writeHead(200, {
          'Content-Type': 'application/json; charset=utf-8',
          'Content-Disposition': `attachment; filename="chasepacket-export-${auth.workspace.slug}.json"`,
          'X-Content-Type-Options': 'nosniff'
        });
        res.end(JSON.stringify(exportPayload, null, 2));
        return;
      }

      if (method === 'DELETE' && pathname === '/api/workspace') {
        deleteWorkspaceFiles(config, wsId);
        db.prepare(`DELETE FROM workspaces WHERE id = ?`).run(wsId);
        const clearCookie = buildCookie(SESSION_COOKIE, '', { maxAgeSec: 0, httpOnly: true, sameSite: 'Lax', secure: config.secureCookies });
        return sendJson(res, 200, { ok: true }, { 'Set-Cookie': clearCookie });
      }

      return sendError(res, 404, 'API route not found.');
    } catch (err) {
      const status = err.statusCode || 500;
      if (status >= 500) {
        console.error('[API Error]', pathname, err);
      }
      return sendError(res, status, status >= 500 ? 'Internal server error.' : err.message, err.code || 'ERROR');
    }
  };
}
