import fs from 'node:fs';
import { newId } from '../db/database.js';
import { PLAN_LIMITS } from '../config.js';
import {
  buildCookie,
  getClientIp,
  readJsonBody,
  readMultipartBody,
  readRawBody,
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
  deleteWorkspaceFiles,
  formatPacketDetail,
  getActivePacketCount,
  recomputePacketStatus
} from '../services/packets.js';
import {
  dispatchPacketReminder,
  getCooldownRemainingSec,
  MANUAL_REMINDER_COOLDOWN_MS,
  MAX_REMINDERS_PER_RUN,
  processDueReminders,
  REVISION_DEDUPE_MS
} from '../services/reminders.js';
import { ALLOWED_PUBLIC_EVENTS, getWorkspaceAnalytics, sanitizeRefTag, trackEvent } from '../services/analytics.js';
import { readUploadedBlob, removeUploadedBlob, saveUploadedBlob } from '../services/storage.js';
import { createCheckoutSession, processBillingWebhook } from '../services/billing.js';
import { getActiveEmailProvider, sendControlledTestEmail } from '../services/mailer.js';

const SESSION_COOKIE = '__cp_session';

export function createApiHandler({ db, config }) {
  const authLimiter = new SlidingRateLimiter({ windowMs: 15 * 60 * 1000, maxRequests: 25 });
  const pinLimiter = new SlidingRateLimiter({ windowMs: 15 * 60 * 1000, maxRequests: 5 });
  const pinGlobalLimiter = new SlidingRateLimiter({ windowMs: 15 * 60 * 1000, maxRequests: 20 });
  const portalSubmitLimiter = new SlidingRateLimiter({ windowMs: 5 * 60 * 1000, maxRequests: 60 });
  const publicTrackLimiter = new SlidingRateLimiter({ windowMs: 60 * 1000, maxRequests: 120 });
  const adminEmailTestLimiter = new SlidingRateLimiter({ windowMs: 15 * 60 * 1000, maxRequests: 3 });
  const manualRemindLimiter = new SlidingRateLimiter({ windowMs: 15 * 60 * 1000, maxRequests: 15 });
  const tokenRotateLimiter = new SlidingRateLimiter({ windowMs: 15 * 60 * 1000, maxRequests: 5 });

  async function getAuthContext(req) {
    const cookies = parseCookies(req.headers.cookie || '');
    const rawToken = cookies[SESSION_COOKIE];
    if (!rawToken) return null;

    const tokenHash = sha256Hex(rawToken);
    const row = await db.get(
      `SELECT s.id as session_id, s.csrf_token, s.expires_at,
              u.id as user_id, u.email, u.full_name, u.role,
              w.id as workspace_id, w.name as workspace_name, w.slug as workspace_slug,
              w.plan, w.brand_color, w.subscription_status, w.subscription_provider, w.current_period_end
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       JOIN workspaces w ON w.id = s.workspace_id
       WHERE s.token_hash = ?`,
      [tokenHash]
    );

    if (!row) return null;
    if (Date.parse(row.expires_at) <= Date.now()) {
      await db.run(`DELETE FROM sessions WHERE id = ?`, [row.session_id]);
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
        brand_color: row.brand_color,
        subscription_status: row.subscription_status,
        subscription_provider: row.subscription_provider,
        current_period_end: row.current_period_end
      }
    };
  }

  async function requireAuth(req, res) {
    const auth = await getAuthContext(req);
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

  async function issueSession(res, { userId, workspaceId }) {
    const rawToken = randomHex(32);
    const tokenHash = sha256Hex(rawToken);
    const csrfToken = randomHex(24);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + config.sessionTtlMs).toISOString();
    const sessionId = newId('ses');

    await db.run(
      `INSERT INTO sessions (id, user_id, workspace_id, token_hash, csrf_token, expires_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [sessionId, userId, workspaceId, tokenHash, csrfToken, expiresAt, now.toISOString()]
    );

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
      // --- Billing Webhooks (Authenticated via HMAC signature, NOT user session) ---
      const webhookMatch = pathname.match(/^\/api\/billing\/webhooks\/(sandbox|dodo|razorpay)$/);
      if (method === 'POST' && webhookMatch) {
        const provider = webhookMatch[1];
        if (provider === 'sandbox' && config.billingMode !== 'sandbox') {
          return sendError(res, 404, 'Webhook route not available.');
        }
        const rawBuf = await readRawBody(req, config.maxJsonBytes);
        const result = await processBillingWebhook({
          db,
          provider,
          rawBody: rawBuf.toString('utf8'),
          headers: req.headers,
          config
        });
        return sendJson(res, 200, result);
      }

      // --- Public Analytics ---
      if (method === 'POST' && pathname === '/api/analytics/track') {
        const rate = publicTrackLimiter.check(`trk:${ip}`);
        if (!rate.allowed) return sendError(res, 429, 'Too many requests.', 'RATE_LIMITED');
        const body = await readJsonBody(req, 8192);
        const eventName = String(body.event_name || '');
        if (!ALLOWED_PUBLIC_EVENTS.has(eventName)) {
          return sendError(res, 400, 'Unsupported event name.');
        }
        const rawMeta = typeof body.metadata === 'object' && body.metadata ? body.metadata : {};
        const cleanMeta = { ...rawMeta };
        if ('ref' in cleanMeta) cleanMeta.ref = sanitizeRefTag(cleanMeta.ref);
        if ('path' in cleanMeta) cleanMeta.path = String(cleanMeta.path || '').slice(0, 120);
        if ('cta' in cleanMeta) cleanMeta.cta = String(cleanMeta.cta || '').slice(0, 80);
        await trackEvent(db, { eventName, metadata: cleanMeta });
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

        const existing = await db.get(`SELECT id FROM users WHERE email = ?`, [email]);
        if (existing) {
          return sendError(res, 409, 'An account with this email already exists.', 'EMAIL_EXISTS');
        }

        const nowIso = new Date().toISOString();
        const workspaceId = newId('ws');
        const userId = newId('usr');
        const slug = `${slugify(workspaceName)}-${randomHex(2)}`;

        await db.transaction(async (tx) => {
          await tx.run(
            `INSERT INTO workspaces (id, name, slug, plan, brand_color, created_at) VALUES (?, ?, ?, 'free', '#0D9488', ?)`,
            [workspaceId, workspaceName.slice(0, 120), slug, nowIso]
          );
          await tx.run(
            `INSERT INTO users (id, workspace_id, email, full_name, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?, 'owner', ?)`,
            [userId, workspaceId, email, fullName, hashSecret(password), nowIso]
          );
        });

        const signupRef = sanitizeRefTag(body.ref || '');
        await trackEvent(db, { workspaceId, eventName: 'signup', metadata: { plan: 'free', ref: signupRef } });
        const { cookie, csrfToken } = await issueSession(res, { userId, workspaceId });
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

        const user = await db.get(`SELECT * FROM users WHERE email = ?`, [email]);
        if (!user || !verifySecret(password, user.password_hash)) {
          return sendError(res, 401, 'Invalid email or password.', 'INVALID_CREDENTIALS');
        }

        const workspace = await db.get(`SELECT * FROM workspaces WHERE id = ?`, [user.workspace_id]);
        const { cookie, csrfToken } = await issueSession(res, { userId: user.id, workspaceId: workspace.id });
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
              brand_color: workspace.brand_color,
              subscription_status: workspace.subscription_status
            }
          },
          { 'Set-Cookie': cookie }
        );
      }

      if (method === 'POST' && pathname === '/api/auth/logout') {
        const auth = await requireAuth(req, res);
        if (!auth) return;
        await db.run(`DELETE FROM sessions WHERE id = ?`, [auth.sessionId]);
        const clearCookie = buildCookie(SESSION_COOKIE, '', { maxAgeSec: 0, httpOnly: true, sameSite: 'Lax', secure: config.secureCookies });
        return sendJson(res, 200, { ok: true }, { 'Set-Cookie': clearCookie });
      }

      if (method === 'GET' && pathname === '/api/auth/me') {
        const auth = await getAuthContext(req);
        if (!auth) return sendError(res, 401, 'Not authenticated.', 'UNAUTHORIZED');
        const activePackets = await getActivePacketCount(db, auth.workspace.id);
        const planRules = PLAN_LIMITS[auth.workspace.plan] || PLAN_LIMITS.free;
        return sendJson(res, 200, {
          ok: true,
          csrfToken: auth.csrfToken,
          user: auth.user,
          workspace: auth.workspace,
          system: {
            emailProvider: getActiveEmailProvider(config),
            billingMode: config.billingMode,
            storageDriver: config.storageDriver,
            dbDriver: db.driver,
            isPlatformAdmin: Boolean(
              config.adminEmail && auth.user.email && auth.user.email.toLowerCase() === config.adminEmail.toLowerCase()
            )
          },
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

      // --- Zero-Login Client Portal ---
      const portalMatch = pathname.match(/^\/api\/portal\/([a-f0-9]{24,64})(\/.*)?$/);
      if (portalMatch) {
        const portalToken = portalMatch[1];
        const subPath = portalMatch[2] || '';
        const packet = await db.get(`SELECT * FROM packets WHERE portal_token = ?`, [portalToken]);
        if (!packet || packet.status === 'archived' || packet.status === 'draft') {
          return sendError(res, 404, 'This request packet is unavailable.', 'PORTAL_NOT_FOUND');
        }
        const workspace = await db.get(`SELECT id, name, plan, brand_color FROM workspaces WHERE id = ?`, [packet.workspace_id]);
        const client = await db.get(`SELECT name, company FROM clients WHERE id = ?`, [packet.client_id]);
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
          await trackEvent(db, { workspaceId: workspace.id, packetId: packet.id, eventName: 'portal_opened' });
          const items = await db.all(
            `SELECT pi.id, pi.sort_order, pi.title, pi.instructions, pi.item_type, pi.required,
                    pi.status, pi.response_text, pi.expires_on, pi.reviewer_note, pi.submitted_at,
                    uf.original_name as file_name, uf.size_bytes as file_size
             FROM packet_items pi
             LEFT JOIN uploaded_files uf ON uf.id = pi.file_id
             WHERE pi.packet_id = ?
             ORDER BY pi.sort_order ASC`,
            [packet.id]
          );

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
          const item = await db.get(`SELECT * FROM packet_items WHERE id = ? AND packet_id = ?`, [itemId, packet.id]);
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

              newFileId = newId('fil');
              replacedFile = true;
              const storedName = `${randomHex(16)}${check.ext}`;
              const usedDriver = config.storageDriver === 'db_blob' ? 'db_blob' : 'local';

              await db.run(
                `INSERT INTO uploaded_files (
                  id, workspace_id, packet_id, item_id, original_name, stored_name, storage_driver, mime_type, size_bytes, sha256, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                  newFileId,
                  workspace.id,
                  packet.id,
                  item.id,
                  check.safeName,
                  storedName,
                  usedDriver,
                  check.mimeType,
                  uploaded.buffer.length,
                  sha256Hex(uploaded.buffer),
                  new Date().toISOString()
                ]
              );

              try {
                await saveUploadedBlob({
                  db,
                  config,
                  fileId: newFileId,
                  workspaceId: workspace.id,
                  storedName,
                  buffer: uploaded.buffer
                });
              } catch (blobErr) {
                await db.run(`DELETE FROM uploaded_files WHERE id = ?`, [newFileId]);
                throw blobErr;
              }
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
          await db.run(
            `UPDATE packet_items
             SET status = 'submitted', response_text = ?, file_id = ?, expires_on = ?, reviewer_note = '', submitted_ip = ?, submitted_at = ?
             WHERE id = ?`,
            [responseText, newFileId, expiresOn || null, ip.slice(0, 64), nowIso, item.id]
          );

          if (replacedFile && oldFileId && oldFileId !== newFileId) {
            const oldFileRow = await db.get(`SELECT * FROM uploaded_files WHERE id = ? AND workspace_id = ?`, [oldFileId, workspace.id]);
            if (oldFileRow) {
              await removeUploadedBlob({ db, config, fileRow: oldFileRow });
              await db.run(`DELETE FROM uploaded_files WHERE id = ?`, [oldFileId]);
            }
          }

          await recomputePacketStatus(db, packet.id);
          await trackEvent(db, {
            workspaceId: workspace.id,
            packetId: packet.id,
            eventName: 'item_submitted',
            metadata: { itemType: item.item_type }
          });

          const updatedItem = await db.get(
            `SELECT pi.*, uf.original_name as file_name, uf.size_bytes as file_size
             FROM packet_items pi
             LEFT JOIN uploaded_files uf ON uf.id = pi.file_id
             WHERE pi.id = ?`,
            [item.id]
          );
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
          await db.run(
            `UPDATE packets SET payment_status = 'paid', payment_reference = ?, updated_at = ? WHERE id = ?`,
            [ref, new Date().toISOString(), packet.id]
          );
          await trackEvent(db, { workspaceId: workspace.id, packetId: packet.id, eventName: 'payment_reference_submitted' });
          return sendJson(res, 200, { ok: true, payment_status: 'paid', payment_reference: ref });
        }

        return sendError(res, 404, 'Portal endpoint not found.');
      }

      // --- Authenticated Workspace Routes ---
      const auth = await requireAuth(req, res);
      if (!auth) return;
      const wsId = auth.workspace.id;

      // Templates
      if (method === 'GET' && pathname === '/api/templates') {
        const rows = await db.all(
          `SELECT * FROM templates WHERE workspace_id IS NULL OR workspace_id = ? ORDER BY workspace_id IS NULL DESC, created_at DESC`,
          [wsId]
        );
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
        await db.run(
          `INSERT INTO templates (id, workspace_id, name, category, description, items_json, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [id, wsId, name.slice(0, 120), category.slice(0, 60), String(body.description || '').slice(0, 400), JSON.stringify(cleanItems), new Date().toISOString()]
        );
        return sendJson(res, 201, { ok: true, id });
      }

      const tplDelMatch = pathname.match(/^\/api\/templates\/([a-zA-Z0-9_]+)$/);
      if (method === 'DELETE' && tplDelMatch) {
        const resDel = await db.run(`DELETE FROM templates WHERE id = ? AND workspace_id = ?`, [tplDelMatch[1], wsId]);
        if (resDel.changes === 0) return sendError(res, 404, 'Custom template not found.');
        return sendJson(res, 200, { ok: true });
      }

      // Clients
      if (method === 'GET' && pathname === '/api/clients') {
        const clients = await db.all(
          `SELECT c.*, COUNT(p.id) as packet_count
           FROM clients c
           LEFT JOIN packets p ON p.client_id = c.id AND p.status != 'archived'
           WHERE c.workspace_id = ?
           GROUP BY c.id
           ORDER BY c.created_at DESC`,
          [wsId]
        );
        return sendJson(res, 200, { ok: true, clients });
      }

      if (method === 'POST' && pathname === '/api/clients') {
        const body = await readJsonBody(req, config.maxJsonBytes);
        const name = String(body.name || '').trim();
        const email = String(body.email || '').trim().toLowerCase();
        if (!name || !isValidEmail(email)) return sendError(res, 400, 'Client name and valid email are required.');
        const id = newId('cli');
        await db.run(
          `INSERT INTO clients (id, workspace_id, name, email, company, phone, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [id, wsId, name.slice(0, 120), email, String(body.company || '').slice(0, 120), String(body.phone || '').slice(0, 40), new Date().toISOString()]
        );
        return sendJson(res, 201, { ok: true, client: await db.get(`SELECT * FROM clients WHERE id = ?`, [id]) });
      }

      // Packets
      if (method === 'GET' && pathname === '/api/packets') {
        const statusFilter = urlObj.searchParams.get('status') || '';
        const rows = statusFilter
          ? await db.all(`SELECT * FROM packets WHERE workspace_id = ? AND status = ? ORDER BY updated_at DESC`, [wsId, statusFilter])
          : await db.all(`SELECT * FROM packets WHERE workspace_id = ? AND status != 'archived' ORDER BY updated_at DESC`, [wsId]);
        const packets = [];
        for (const r of rows) {
          packets.push(await formatPacketDetail(db, r));
        }
        return sendJson(res, 200, { ok: true, packets });
      }

      if (method === 'POST' && pathname === '/api/packets') {
        const body = await readJsonBody(req, config.maxJsonBytes);
        const packet = await createPacket({ db, workspace: auth.workspace, payload: body });
        if (body.send_initial_reminder && packet.status !== 'draft') {
          await dispatchPacketReminder({ db, config, packetId: packet.id, triggeredBy: 'initial_invite' });
        }
        const refreshed = await db.get(`SELECT * FROM packets WHERE id = ?`, [packet.id]);
        return sendJson(res, 201, { ok: true, packet: await formatPacketDetail(db, refreshed) });
      }

      if (method === 'POST' && pathname === '/api/packets/demo') {
        const samplePayload = {
          title: 'Sample Onboarding — Demo Client Co (Test)',
          client_name: 'Sample Client (Demo)',
          client_email: auth.user.email,
          due_date: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
          scope_summary: 'Sample demo packet to test the zero-login client portal flow.',
          send_initial_reminder: false,
          items: [
            { title: 'Sample W-9 / Tax Document', instructions: 'Upload any PDF or image to test.', item_type: 'file', required: true },
            { title: 'Business Entity Details', instructions: 'Enter legal business name.', item_type: 'text', required: true },
            { title: 'Scope Sign-Off', instructions: 'Type your name to approve.', item_type: 'signoff', required: true }
          ]
        };
        const packet = await createPacket({ db, workspace: auth.workspace, payload: samplePayload });
        return sendJson(res, 201, { ok: true, packet });
      }

      const packetIdMatch = pathname.match(/^\/api\/packets\/([a-zA-Z0-9_]+)$/);
      if (packetIdMatch) {
        const packet = await db.get(`SELECT * FROM packets WHERE id = ? AND workspace_id = ?`, [packetIdMatch[1], wsId]);
        if (!packet) return sendError(res, 404, 'Packet not found.');

        if (method === 'GET') {
          return sendJson(res, 200, { ok: true, packet: await formatPacketDetail(db, packet) });
        }
        if (method === 'PATCH') {
          const body = await readJsonBody(req, config.maxJsonBytes);
          const allowedStatus = new Set(['draft', 'sent', 'in_progress', 'completed', 'archived']);
          const nextStatus = body.status && allowedStatus.has(body.status) ? body.status : packet.status;

          const activeStatuses = new Set(['draft', 'sent', 'in_progress']);
          if (!activeStatuses.has(packet.status) && activeStatuses.has(nextStatus)) {
            const planRules = PLAN_LIMITS[auth.workspace.plan] || PLAN_LIMITS.free;
            if ((await getActivePacketCount(db, wsId)) >= planRules.maxActivePackets) {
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

          await db.run(
            `UPDATE packets
             SET title = ?, status = ?, due_date = ?, payment_url = ?, payment_status = ?, scope_summary = ?, updated_at = ?
             WHERE id = ? AND workspace_id = ?`,
            [nextTitle, nextStatus, nextDueDate, nextPaymentUrl, nextPaymentStatus, nextScope, new Date().toISOString(), packet.id, wsId]
          );
          return sendJson(res, 200, { ok: true, packet: await formatPacketDetail(db, await db.get(`SELECT * FROM packets WHERE id = ?`, [packet.id])) });
        }
        if (method === 'DELETE') {
          await deletePacketFiles(db, config, wsId, packet.id);
          await db.run(`DELETE FROM packets WHERE id = ? AND workspace_id = ?`, [packet.id, wsId]);
          return sendJson(res, 200, { ok: true });
        }
      }

      // Item review
      const reviewMatch = pathname.match(/^\/api\/packets\/([a-zA-Z0-9_]+)\/items\/([a-zA-Z0-9_]+)\/review$/);
      if (method === 'POST' && reviewMatch) {
        const [, packetId, itemId] = reviewMatch;
        const item = await db.get(`SELECT * FROM packet_items WHERE id = ? AND packet_id = ? AND workspace_id = ?`, [itemId, packetId, wsId]);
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

        await db.run(
          `UPDATE packet_items SET status = ?, reviewer_note = ?, reviewed_at = ? WHERE id = ? AND workspace_id = ?`,
          [decision, note, new Date().toISOString(), item.id, wsId]
        );

        const updatedPacket = await recomputePacketStatus(db, packetId);
        let revisionNoticeSkipped = false;
        if (decision === 'needs_revision') {
          const pktFull = await formatPacketDetail(db, updatedPacket);
          const portalUrl = `${config.appBaseUrl}/p/${updatedPacket.portal_token}`;
          const revSubject = `Action needed: Please update "${item.title}" for ${updatedPacket.title}`;
          const dedupeWaitSec = await getCooldownRemainingSec(db, {
            workspaceId: wsId,
            packetId,
            triggeredBy: 'revision_notice',
            subject: revSubject,
            cooldownMs: REVISION_DEDUPE_MS
          });
          if (dedupeWaitSec > 0) {
            revisionNoticeSkipped = true;
          } else {
            await dispatchPacketReminder({
              db,
              config,
              packetId,
              triggeredBy: 'revision_notice',
              customSubject: revSubject,
              customBody: `Hi ${pktFull.client?.name || 'there'},\n\n${auth.workspace.name} reviewed "${item.title}" and requested an update:\n"${note}"\n\nRe-submit directly here (no login required): ${portalUrl}`
            });
          }
        }

        return sendJson(res, 200, {
          ok: true,
          packet: await formatPacketDetail(db, updatedPacket),
          ...(revisionNoticeSkipped ? { revisionNoticeSkipped: true } : {})
        });
      }

      // Rotate portal access token (atomic, tenant-scoped, zero email, preserves all history)
      const rotateMatch = pathname.match(/^\/api\/packets\/([a-zA-Z0-9_]+)\/rotate-token$/);
      if (method === 'POST' && rotateMatch) {
        const packet = await db.get(`SELECT * FROM packets WHERE id = ? AND workspace_id = ?`, [rotateMatch[1], wsId]);
        if (!packet) return sendError(res, 404, 'Packet not found.');
        if (packet.status === 'archived') {
          return sendError(res, 409, 'Archived packets cannot be rotated or reactivated.', 'PACKET_ARCHIVED');
        }

        const pktRate = tokenRotateLimiter.check(`rot:p:${packet.id}`);
        const wsRate = tokenRotateLimiter.check(`rot:w:${wsId}`);
        if (!pktRate.allowed || !wsRate.allowed) {
          const retry = Math.max(pktRate.retryAfterSec || 0, wsRate.retryAfterSec || 0);
          return sendError(res, 429, `Too many link rotations. Retry in ${retry}s.`, 'RATE_LIMITED');
        }

        const nowIso = new Date().toISOString();
        let rotated = false;
        for (let attempt = 0; attempt < 3; attempt++) {
          const nextToken = randomHex(24); // crypto.randomBytes(24) -> 48 lowercase hex chars
          try {
            const updateRes = await db.run(
              `UPDATE packets
               SET portal_token = ?, updated_at = ?
               WHERE id = ? AND workspace_id = ? AND portal_token = ? AND status != 'archived'`,
              [nextToken, nowIso, packet.id, wsId, packet.portal_token]
            );
            if (Number(updateRes?.changes || 0) === 0) {
              return sendError(res, 409, 'Packet state changed during rotation. Refresh and retry.', 'ROTATION_CONFLICT');
            }
            rotated = true;
            break;
          } catch (err) {
            if (!String(err?.message || '').toLowerCase().includes('unique')) throw err;
          }
        }
        if (!rotated) {
          return sendError(res, 500, 'Could not generate a unique portal token. Please retry.');
        }

        await trackEvent(db, {
          workspaceId: wsId,
          packetId: packet.id,
          eventName: 'portal_token_rotated',
          metadata: { reason: 'manual_rotation', status: packet.status }
        });

        const refreshed = await db.get(`SELECT * FROM packets WHERE id = ? AND workspace_id = ?`, [packet.id, wsId]);
        return sendJson(res, 200, { ok: true, packet: await formatPacketDetail(db, refreshed) });
      }

      // Manual reminder & reminder log
      const remindMatch = pathname.match(/^\/api\/packets\/([a-zA-Z0-9_]+)\/remind$/);
      if (method === 'POST' && remindMatch) {
        const packet = await db.get(`SELECT id FROM packets WHERE id = ? AND workspace_id = ?`, [remindMatch[1], wsId]);
        if (!packet) return sendError(res, 404, 'Packet not found.');
        const wsRate = manualRemindLimiter.check(`mr:${wsId}`);
        if (!wsRate.allowed) {
          return sendError(res, 429, `Workspace reminder limit reached. Retry in ${wsRate.retryAfterSec}s.`, 'RATE_LIMITED');
        }
        const waitSec = await getCooldownRemainingSec(db, {
          workspaceId: wsId,
          packetId: packet.id,
          triggeredBy: 'manual',
          cooldownMs: MANUAL_REMINDER_COOLDOWN_MS
        });
        if (waitSec > 0) {
          const waitMin = Math.ceil(waitSec / 60);
          return sendError(
            res,
            429,
            `A reminder was sent recently for this packet. Please wait ~${waitMin} minute(s) before nudging again.`,
            'REMINDER_COOLDOWN'
          );
        }
        const log = await dispatchPacketReminder({ db, config, packetId: packet.id, triggeredBy: 'manual' });
        return sendJson(res, 200, { ok: true, reminder: log });
      }

      if (method === 'GET' && pathname === '/api/reminders') {
        const logs = await db.all(
          `SELECT rl.*, p.title as packet_title
           FROM reminder_logs rl
           JOIN packets p ON p.id = rl.packet_id
           WHERE rl.workspace_id = ?
           ORDER BY rl.created_at DESC
           LIMIT 50`,
          [wsId]
        );
        return sendJson(res, 200, { ok: true, reminders: logs });
      }

      if (method === 'POST' && pathname === '/api/reminders/run') {
        const dispatched = await processDueReminders(db, config, { workspaceId: wsId });
        return sendJson(res, 200, { ok: true, processedCount: dispatched.length, batchLimit: MAX_REMINDERS_PER_RUN, reminders: dispatched });
      }

      // Secure file download
      const fileMatch = pathname.match(/^\/api\/files\/([a-zA-Z0-9_]+)\/download$/);
      if (method === 'GET' && fileMatch) {
        const fileRow = await db.get(`SELECT * FROM uploaded_files WHERE id = ? AND workspace_id = ?`, [fileMatch[1], wsId]);
        if (!fileRow) return sendError(res, 404, 'File not found.');
        const buf = await readUploadedBlob({ db, config, fileRow });
        if (!buf) return sendError(res, 404, 'File missing from storage.');

        res.writeHead(200, {
          'Content-Type': fileRow.mime_type || 'application/octet-stream',
          'Content-Disposition': `attachment; filename="${fileRow.original_name.replace(/"/g, '')}"`,
          'X-Content-Type-Options': 'nosniff',
          'Cache-Control': 'private, no-store'
        });
        res.end(buf);
        return;
      }

      // Analytics summary
      if (method === 'GET' && pathname === '/api/analytics/summary') {
        const isPlatformAdmin = Boolean(
          config.adminEmail && auth.user.email && auth.user.email.toLowerCase() === config.adminEmail
        );
        return sendJson(res, 200, {
          ok: true,
          analytics: await getWorkspaceAnalytics(db, wsId, { includePlatformMetrics: isPlatformAdmin })
        });
      }

      // Admin-only single controlled email verification (keeps global EMAIL_ENABLED=false untouched)
      if (method === 'POST' && pathname === '/api/admin/email-test') {
        const isPlatformAdmin = Boolean(
          config.adminEmail && auth.user.email && auth.user.email.toLowerCase() === config.adminEmail.toLowerCase()
        );
        if (!isPlatformAdmin) {
          return sendError(res, 403, 'Admin access required.', 'FORBIDDEN');
        }

        const userRate = adminEmailTestLimiter.check(`amt:${auth.user.id}`);
        const globalRate = adminEmailTestLimiter.check('amt:global');
        if (!userRate.allowed || !globalRate.allowed) {
          const retry = Math.max(userRate.retryAfterSec || 0, globalRate.retryAfterSec || 0);
          return sendError(res, 429, `Too many test emails. Retry in ${retry}s.`, 'RATE_LIMITED');
        }

        // Reject any caller-supplied recipient field; target is hardcoded to config.adminEmail
        let body = {};
        try {
          body = await readJsonBody(req, 4096);
        } catch (parseErr) {
          if (parseErr?.statusCode && parseErr.statusCode !== 400) throw parseErr;
          body = {};
        }
        if (body && typeof body === 'object' && ('to' in body || 'recipient' in body || 'email' in body)) {
          return sendError(res, 400, 'Recipient cannot be supplied; test emails are strictly locked to ADMIN_EMAIL.', 'RECIPIENT_LOCKED');
        }

        const mailRes = await sendControlledTestEmail({
          config,
          fetchImpl: config.fetchImpl || globalThis.fetch
        });

        await trackEvent(db, {
          workspaceId: wsId,
          eventName: 'admin_email_test',
          metadata: {
            provider: mailRes.provider,
            deliveryStatus: mailRes.deliveryStatus,
            recipient: mailRes.recipient,
            ...(mailRes.messageId ? { messageId: mailRes.messageId } : {})
          }
        });

        const sentOk = mailRes.deliveryStatus === 'sent';
        return sendJson(res, sentOk ? 200 : 502, {
          ok: sentOk,
          provider: mailRes.provider,
          deliveryStatus: mailRes.deliveryStatus,
          recipient: mailRes.recipient,
          globalEmailEnabled: config.emailEnabled !== false,
          messageId: mailRes.messageId || '',
          detail: sentOk ? 'Controlled test email accepted by provider.' : mailRes.detail
        });
      }

      // Billing Checkout & History
      if (method === 'GET' && pathname === '/api/billing/status') {
        const txs = await db.all(
          `SELECT id, provider, plan, amount_cents, currency, status, is_sandbox, created_at
           FROM billing_transactions WHERE workspace_id = ? ORDER BY created_at DESC LIMIT 20`,
          [wsId]
        );
        return sendJson(res, 200, {
          ok: true,
          billingMode: config.billingMode,
          plan: auth.workspace.plan,
          subscription_status: auth.workspace.subscription_status,
          current_period_end: auth.workspace.current_period_end,
          transactions: txs
        });
      }

      if (method === 'POST' && pathname === '/api/billing/checkout') {
        const body = await readJsonBody(req, 4096);
        await trackEvent(db, { workspaceId: wsId, eventName: 'checkout_started', metadata: { plan: body.plan } });
        const session = await createCheckoutSession({
          config,
          workspace: auth.workspace,
          user: auth.user,
          targetPlan: String(body.plan || ''),
          currency: String(body.currency || 'USD')
        });
        return sendJson(res, 200, { ok: true, ...session });
      }

      // Workspace settings, export, deletion, and plan control
      if (method === 'PATCH' && pathname === '/api/workspace') {
        const body = await readJsonBody(req, config.maxJsonBytes);
        const name = body.name ? String(body.name).trim().slice(0, 120) : auth.workspace.name;
        const brandColor = /^#[0-9a-fA-F]{6}$/.test(String(body.brand_color || ''))
          ? String(body.brand_color)
          : auth.workspace.brand_color;

        await db.run(`UPDATE workspaces SET name = ?, brand_color = ? WHERE id = ?`, [name, brandColor, wsId]);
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
            'Paid plan checkout requires live payment provider configuration (Dodo Payments / Razorpay) authorized by the business owner.',
            'BILLING_PROVIDER_REQUIRED'
          );
        }
        await db.run(`UPDATE workspaces SET plan = ? WHERE id = ?`, [targetPlan, wsId]);
        return sendJson(res, 200, { ok: true, plan: targetPlan });
      }

      if (method === 'GET' && pathname === '/api/workspace/export') {
        const exportPayload = {
          exported_at: new Date().toISOString(),
          workspace: await db.get(`SELECT id, name, slug, plan, brand_color, subscription_status, created_at FROM workspaces WHERE id = ?`, [wsId]),
          clients: await db.all(`SELECT * FROM clients WHERE workspace_id = ?`, [wsId]),
          templates: await db.all(`SELECT * FROM templates WHERE workspace_id = ?`, [wsId]),
          packets: await db.all(`SELECT * FROM packets WHERE workspace_id = ?`, [wsId]),
          items: await db.all(`SELECT * FROM packet_items WHERE workspace_id = ?`, [wsId]),
          reminders: await db.all(`SELECT * FROM reminder_logs WHERE workspace_id = ?`, [wsId]),
          billing_transactions: await db.all(`SELECT * FROM billing_transactions WHERE workspace_id = ?`, [wsId])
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
        await db.run(`DELETE FROM workspaces WHERE id = ?`, [wsId]);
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
