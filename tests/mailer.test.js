import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { getActiveEmailProvider, resolveReplyToAddress, sendControlledTestEmail, sendTransactionalEmail } from '../src/services/mailer.js';
import { initDatabase, newId } from '../src/db/database.js';
import { loadConfig } from '../src/config.js';
import { dispatchPacketReminder, MAX_REMINDERS_PER_RUN, processDueReminders } from '../src/services/reminders.js';
import { createAppServer } from '../src/server.js';

const FAKE_KEY = 'xkeysib-test-secret-do-not-leak-9999';

test('Mailer: Brevo successful delivery sends sender, replyTo, sanitized subject, and returns messageId', async () => {
  let captured = null;
  const mockFetch = async (url, init) => {
    captured = { url, init, body: JSON.parse(init.body) };
    return new Response(JSON.stringify({ messageId: '<msg-brevo-123@notify.kiranabook.online>' }), {
      status: 201,
      headers: { 'Content-Type': 'application/json' }
    });
  };

  const config = {
    emailEnabled: true,
    brevoApiKey: FAKE_KEY,
    fromEmail: 'chasepacket@notify.kiranabook.online',
    supportEmail: 'info@kiranabook.online'
  };

  assert.equal(getActiveEmailProvider(config), 'brevo');
  const res = await sendTransactionalEmail({
    config,
    to: 'tester@example.com',
    subject: 'Hello\r\nBcc:evil@example.com',
    text: 'Test packet notification.',
    fetchImpl: mockFetch
  });

  assert.equal(res.channel, 'email');
  assert.equal(res.provider, 'brevo');
  assert.equal(res.deliveryStatus, 'sent');
  assert.equal(res.messageId, '<msg-brevo-123@notify.kiranabook.online>');
  assert.equal(captured.url, 'https://api.brevo.com/v3/smtp/email');
  assert.equal(captured.init.headers['api-key'], FAKE_KEY);
  assert.equal(captured.init.headers.Accept, 'application/json');
  assert.deepEqual(captured.body.sender, { email: 'chasepacket@notify.kiranabook.online', name: 'ChasePacket' });
  assert.deepEqual(captured.body.replyTo, { email: 'info@kiranabook.online', name: 'ChasePacket Support' });
  assert.deepEqual(captured.body.to, [{ email: 'tester@example.com' }]);
  assert.doesNotMatch(captured.body.subject, /[\r\n]/);
});

test('Mailer: Brevo rejects invalid/.local FROM_EMAIL without calling network', async () => {
  let called = false;
  const mockFetch = async () => { called = true; throw new Error('Should not be called'); };
  const res = await sendTransactionalEmail({
    config: { emailEnabled: true, brevoApiKey: FAKE_KEY, fromEmail: 'onboarding@chasepacket.local' },
    to: 'tester@example.com',
    subject: 'Test',
    text: 'Body',
    fetchImpl: mockFetch
  });
  assert.equal(called, false);
  assert.equal(res.deliveryStatus, 'failed');
  assert.match(res.detail, /FROM_EMAIL/i);
});

test('Mailer: Brevo API failures (401/429/500) and thrown errors fail safely and redact secrets', async () => {
  for (const status of [401, 429, 500]) {
    const res = await sendTransactionalEmail({
      config: { emailEnabled: true, brevoApiKey: FAKE_KEY, fromEmail: 'chasepacket@notify.kiranabook.online' },
      to: 'tester@example.com',
      subject: 'Test',
      text: 'Body',
      fetchImpl: async () => new Response(`upstream error echoing ${FAKE_KEY}`, { status })
    });
    assert.equal(res.provider, 'brevo');
    assert.equal(res.deliveryStatus, 'failed');
    assert.match(res.detail, new RegExp(`HTTP ${status}`));
    assert.doesNotMatch(res.detail, new RegExp(FAKE_KEY));
    assert.match(res.detail, /\[REDACTED\]/);
  }

  const netErr = await sendTransactionalEmail({
    config: { emailEnabled: true, brevoApiKey: FAKE_KEY, fromEmail: 'chasepacket@notify.kiranabook.online' },
    to: 'tester@example.com',
    subject: 'Test',
    text: 'Body',
    fetchImpl: async () => { throw new Error(`socket timeout with ${FAKE_KEY}`); }
  });
  assert.equal(netErr.deliveryStatus, 'failed');
  assert.doesNotMatch(netErr.detail, new RegExp(FAKE_KEY));
  assert.match(netErr.detail, /\[REDACTED\]/);
});

test('Mailer: EMAIL_ENABLED=false kill-switch and unconfigured mode stay in outbox_audit_mode', async () => {
  let called = false;
  const mockFetch = async () => { called = true; throw new Error('Should not be called'); };

  const disabledCfg = {
    emailEnabled: false,
    brevoApiKey: FAKE_KEY,
    fromEmail: 'chasepacket@notify.kiranabook.online',
    supportEmail: 'info@kiranabook.online'
  };
  assert.equal(getActiveEmailProvider(disabledCfg), 'outbox_audit_mode');
  const res1 = await sendTransactionalEmail({
    config: disabledCfg,
    to: 'tester@example.com',
    subject: 'Test',
    text: 'Body',
    fetchImpl: mockFetch
  });
  assert.equal(called, false);
  assert.equal(res1.channel, 'outbox_log');
  assert.equal(res1.provider, 'outbox_audit_mode');
  assert.equal(res1.deliveryStatus, 'logged_no_provider');
  assert.match(res1.detail, /EMAIL_ENABLED=false/);

  assert.equal(resolveReplyToAddress({ supportEmail: 'support@chasepacket.local' }), '');
  assert.equal(resolveReplyToAddress({ supportEmail: 'info@kiranabook.online' }), 'info@kiranabook.online');
});

test('Reminders: dispatchPacketReminder logs cleanly under EMAIL_ENABLED=false kill-switch', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cp-mail-rem-'));
  const cfg = loadConfig({
    dataDir: tmpDir,
    dbPath: path.join(tmpDir, 'rem.sqlite'),
    emailEnabled: false,
    brevoApiKey: FAKE_KEY,
    fromEmail: 'chasepacket@notify.kiranabook.online',
    supportEmail: 'info@kiranabook.online',
    reminderPollMs: 0
  });
  const db = await initDatabase(cfg);
  try {
    const now = new Date().toISOString();
    const wsId = newId('ws');
    const cliId = newId('cli');
    const pktId = newId('pkt');
    await db.run(`INSERT INTO workspaces (id, name, slug, plan, created_at) VALUES (?, 'Test Firm', 'test-firm', 'free', ?)`, [wsId, now]);
    await db.run(`INSERT INTO clients (id, workspace_id, name, email, created_at) VALUES (?, ?, 'Client', 'client@example.com', ?)`, [cliId, wsId, now]);
    await db.run(
      `INSERT INTO packets (id, workspace_id, client_id, title, portal_token, status, created_at, updated_at) VALUES (?, ?, ?, 'Q1 Docs', '00112233445566778899aabbccddeeff', 'sent', ?, ?)`,
      [pktId, wsId, cliId, now, now]
    );
    await db.run(
      `INSERT INTO packet_items (id, packet_id, workspace_id, title, item_type, status, sort_order) VALUES (?, ?, ?, 'Bank PDF', 'file', 'pending', 0)`,
      [newId('itm'), pktId, wsId]
    );

    const log = await dispatchPacketReminder({ db, config: cfg, packetId: pktId, triggeredBy: 'manual' });
    assert.equal(log.channel, 'outbox_log');
    assert.equal(log.delivery_status, 'logged_no_provider');
  } finally {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Admin email-test endpoint: enforces auth, CSRF, admin role, recipient lock, rate limits, and keeps EMAIL_ENABLED=false', async () => {
  const missingAdmin = await sendControlledTestEmail({
    config: { emailEnabled: false, brevoApiKey: FAKE_KEY, fromEmail: 'chasepacket@notify.kiranabook.online', adminEmail: '' },
    fetchImpl: async () => { throw new Error('Should not be called'); }
  });
  assert.equal(missingAdmin.deliveryStatus, 'failed');
  assert.match(missingAdmin.detail, /ADMIN_EMAIL/i);

  const noCreds = await sendControlledTestEmail({
    config: { emailEnabled: false, fromEmail: 'chasepacket@notify.kiranabook.online', adminEmail: 'subhasish@kiranabook.online' },
    fetchImpl: async () => { throw new Error('Should not be called'); }
  });
  assert.equal(noCreds.deliveryStatus, 'failed');
  assert.match(noCreds.detail, /No email provider/i);

  let mode = 'success';
  const sentPayloads = [];
  const mockFetch = async (url, init) => {
    sentPayloads.push({ url, body: JSON.parse(init.body) });
    if (mode === 'fail') {
      return new Response(`bad key ${FAKE_KEY}`, { status: 401 });
    }
    return new Response(JSON.stringify({ messageId: `<ctrl-${sentPayloads.length}@notify.kiranabook.online>` }), {
      status: 201,
      headers: { 'Content-Type': 'application/json' }
    });
  };

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cp-admin-mail-'));
  const app = await createAppServer({
    dbPath: path.join(tmpDir, 'admin.sqlite'),
    uploadDir: path.join(tmpDir, 'uploads'),
    emailEnabled: false,
    brevoApiKey: FAKE_KEY,
    fromEmail: 'chasepacket@notify.kiranabook.online',
    supportEmail: 'info@kiranabook.online',
    adminEmail: 'subhasish@kiranabook.online',
    reminderPollMs: 0,
    port: 0,
    fetchImpl: mockFetch
  });
  await new Promise((resolve) => app.server.listen(0, '127.0.0.1', resolve));
  const { port } = app.server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    // 1. Unauthenticated -> 401
    const unauth = await fetch(`${base}/api/admin/email-test`, { method: 'POST', body: '{}' });
    assert.equal(unauth.status, 401);

    // Register non-admin user
    const userReg = await fetch(`${base}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ full_name: 'Regular User', workspace_name: 'User Co', email: 'other@example.com', password: 'strongpassword123' })
    });
    const userCookie = (userReg.headers.get('set-cookie') || '').split(';')[0];
    const userCsrf = (await userReg.json()).csrfToken;

    // 2. Non-admin with valid CSRF -> 403 FORBIDDEN & isPlatformAdmin === false
    const userMe = await (await fetch(`${base}/api/auth/me`, { headers: { Cookie: userCookie } })).json();
    assert.equal(userMe.system.isPlatformAdmin, false);
    const nonAdmin = await fetch(`${base}/api/admin/email-test`, {
      method: 'POST',
      headers: { Cookie: userCookie, 'X-CSRF-Token': userCsrf, 'Content-Type': 'application/json' },
      body: '{}'
    });
    assert.equal(nonAdmin.status, 403);
    assert.equal((await nonAdmin.json()).code, 'FORBIDDEN');

    // Register admin user
    const adminReg = await fetch(`${base}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ full_name: 'Admin User', workspace_name: 'ChasePacket HQ', email: 'subhasish@kiranabook.online', password: 'strongpassword123' })
    });
    const adminCookie = (adminReg.headers.get('set-cookie') || '').split(';')[0];
    const adminCsrf = (await adminReg.json()).csrfToken;
    const adminMe = await (await fetch(`${base}/api/auth/me`, { headers: { Cookie: adminCookie } })).json();
    assert.equal(adminMe.system.isPlatformAdmin, true);

    // 3. Missing CSRF token -> 403 CSRF_FAILED
    const noCsrf = await fetch(`${base}/api/admin/email-test`, {
      method: 'POST',
      headers: { Cookie: adminCookie, 'Content-Type': 'application/json' },
      body: '{}'
    });
    assert.equal(noCsrf.status, 403);
    assert.equal((await noCsrf.json()).code, 'CSRF_FAILED');

    // 4. Caller-supplied recipient -> 400 RECIPIENT_LOCKED (attempt #1 of 3)
    const badRecipient = await fetch(`${base}/api/admin/email-test`, {
      method: 'POST',
      headers: { Cookie: adminCookie, 'X-CSRF-Token': adminCsrf, 'Content-Type': 'application/json' },
      body: JSON.stringify({ to: 'attacker@evil.example' })
    });
    assert.equal(badRecipient.status, 400);
    assert.equal((await badRecipient.json()).code, 'RECIPIENT_LOCKED');
    assert.equal(sentPayloads.length, 0);

    // 5. Successful delivery locked to ADMIN_EMAIL (attempt #2 of 3)
    const okRes = await fetch(`${base}/api/admin/email-test`, {
      method: 'POST',
      headers: { Cookie: adminCookie, 'X-CSRF-Token': adminCsrf, 'Content-Type': 'application/json' },
      body: '{}'
    });
    assert.equal(okRes.status, 200);
    const okJson = await okRes.json();
    assert.equal(okJson.ok, true);
    assert.equal(okJson.provider, 'brevo');
    assert.equal(okJson.recipient, 'subhasish@kiranabook.online');
    assert.equal(okJson.globalEmailEnabled, false);
    assert.deepEqual(sentPayloads[0].body.to, [{ email: 'subhasish@kiranabook.online' }]);
    assert.deepEqual(sentPayloads[0].body.replyTo, { email: 'info@kiranabook.online', name: 'ChasePacket Support' });

    // Confirm global /health remains outbox_audit_mode
    const health = await (await fetch(`${base}/health`)).json();
    assert.equal(health.emailProvider, 'outbox_audit_mode');

    // 6. Upstream provider failure -> 502 with redacted secret (attempt #3 of 3)
    mode = 'fail';
    const failRes = await fetch(`${base}/api/admin/email-test`, {
      method: 'POST',
      headers: { Cookie: adminCookie, 'X-CSRF-Token': adminCsrf, 'Content-Type': 'application/json' },
      body: '{}'
    });
    assert.equal(failRes.status, 502);
    const failJson = await failRes.json();
    assert.equal(failJson.ok, false);
    assert.doesNotMatch(failJson.detail, new RegExp(FAKE_KEY));
    assert.match(failJson.detail, /\[REDACTED\]/);

    // 7. Rate limited on 4th attempt inside 15-minute window -> 429 RATE_LIMITED
    const rlRes = await fetch(`${base}/api/admin/email-test`, {
      method: 'POST',
      headers: { Cookie: adminCookie, 'X-CSRF-Token': adminCsrf, 'Content-Type': 'application/json' },
      body: '{}'
    });
    assert.equal(rlRes.status, 429);
    assert.equal((await rlRes.json()).code, 'RATE_LIMITED');
  } finally {
    app.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Phase A hardening: manual cooldown, revision-notice dedupe, initial_invite tag, and max 3 retry cap', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cp-hardening-'));
  const app = await createAppServer({
    dbPath: path.join(tmpDir, 'harden.sqlite'),
    uploadDir: path.join(tmpDir, 'uploads'),
    emailEnabled: true,
    brevoApiKey: FAKE_KEY,
    fromEmail: 'chasepacket@notify.kiranabook.online',
    supportEmail: 'info@kiranabook.online',
    reminderPollMs: 0,
    port: 0,
    fetchImpl: async () => new Response('upstream failure', { status: 500 })
  });
  await new Promise((resolve) => app.server.listen(0, '127.0.0.1', resolve));
  const { port } = app.server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    // Test retry cap on Solo plan (3 consecutive failures -> next_reminder_at becomes NULL)
    const now = new Date().toISOString();
    const soloWs = newId('ws');
    const soloCli = newId('cli');
    const soloPkt = newId('pkt');
    await app.db.run(`INSERT INTO workspaces (id, name, slug, plan, created_at) VALUES (?, 'Solo Firm', 'solo-firm', 'solo', ?)`, [soloWs, now]);
    await app.db.run(`INSERT INTO clients (id, workspace_id, name, email, created_at) VALUES (?, ?, 'Bad Email', 'bad@example.com', ?)`, [soloCli, soloWs, now]);
    await app.db.run(
      `INSERT INTO packets (id, workspace_id, client_id, title, portal_token, status, next_reminder_at, created_at, updated_at) VALUES (?, ?, ?, 'Retry Test', 'aabbccddeeff00112233445566778899', 'sent', ?, ?, ?)`,
      [soloPkt, soloWs, soloCli, now, now, now]
    );
    await dispatchPacketReminder({ db: app.db, config: app.config, packetId: soloPkt, triggeredBy: 'scheduler' });
    let pktRow = await app.db.get(`SELECT next_reminder_at FROM packets WHERE id = ?`, [soloPkt]);
    assert.ok(pktRow.next_reminder_at, 'Failure #1 should schedule retry');
    await dispatchPacketReminder({ db: app.db, config: app.config, packetId: soloPkt, triggeredBy: 'scheduler' });
    pktRow = await app.db.get(`SELECT next_reminder_at FROM packets WHERE id = ?`, [soloPkt]);
    assert.ok(pktRow.next_reminder_at, 'Failure #2 should schedule retry');
    await dispatchPacketReminder({ db: app.db, config: app.config, packetId: soloPkt, triggeredBy: 'scheduler' });
    pktRow = await app.db.get(`SELECT next_reminder_at FROM packets WHERE id = ?`, [soloPkt]);
    assert.equal(pktRow.next_reminder_at, null, 'Failure #3 must halt auto-retries');
  } finally {
    app.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  // Test HTTP cooldown & revision dedupe in disabled-email mode (logged_no_provider counts as non-failed)
  const tmpDir2 = fs.mkdtempSync(path.join(os.tmpdir(), 'cp-cooldown-'));
  const app2 = await createAppServer({
    dbPath: path.join(tmpDir2, 'cool.sqlite'),
    uploadDir: path.join(tmpDir2, 'uploads'),
    emailEnabled: false,
    reminderPollMs: 0,
    port: 0
  });
  await new Promise((resolve) => app2.server.listen(0, '127.0.0.1', resolve));
  const base2 = `http://127.0.0.1:${app2.server.address().port}`;
  try {
    const reg = await fetch(`${base2}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ full_name: 'Owner', workspace_name: 'Firm', email: 'cool@example.com', password: 'strongpassword123' })
    });
    const cookie = (reg.headers.get('set-cookie') || '').split(';')[0];
    const csrf = (await reg.json()).csrfToken;

    const pktRes = await fetch(`${base2}/api/packets`, {
      method: 'POST',
      headers: { Cookie: cookie, 'X-CSRF-Token': csrf, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Cooldown Packet',
        client_name: 'Client',
        client_email: 'client@example.com',
        send_initial_reminder: true,
        items: [{ title: 'Bank PDF', item_type: 'file', required: true }]
      })
    });
    assert.equal(pktRes.status, 201);
    const pkt = (await pktRes.json()).packet;
    const initLog = await app2.db.get(`SELECT triggered_by FROM reminder_logs WHERE packet_id = ?`, [pkt.id]);
    assert.equal(initLog.triggered_by, 'initial_invite');

    // Manual nudge #1 succeeds, nudge #2 immediately hits 429 REMINDER_COOLDOWN
    const n1 = await fetch(`${base2}/api/packets/${pkt.id}/remind`, {
      method: 'POST',
      headers: { Cookie: cookie, 'X-CSRF-Token': csrf, 'Content-Type': 'application/json' },
      body: '{}'
    });
    assert.equal(n1.status, 200);
    const n2 = await fetch(`${base2}/api/packets/${pkt.id}/remind`, {
      method: 'POST',
      headers: { Cookie: cookie, 'X-CSRF-Token': csrf, 'Content-Type': 'application/json' },
      body: '{}'
    });
    assert.equal(n2.status, 429);
    assert.equal((await n2.json()).code, 'REMINDER_COOLDOWN');

    // Revision notice #1 logs once, duplicate #2 inside 2m sets revisionNoticeSkipped: true
    const itemId = pkt.items[0].id;
    const r1 = await fetch(`${base2}/api/packets/${pkt.id}/items/${itemId}/review`, {
      method: 'POST',
      headers: { Cookie: cookie, 'X-CSRF-Token': csrf, 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision: 'needs_revision', note: 'Missing page 2' })
    });
    assert.equal(r1.status, 200);
    assert.equal(Boolean((await r1.json()).revisionNoticeSkipped), false);

    const r2 = await fetch(`${base2}/api/packets/${pkt.id}/items/${itemId}/review`, {
      method: 'POST',
      headers: { Cookie: cookie, 'X-CSRF-Token': csrf, 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision: 'needs_revision', note: 'Missing page 2' })
    });
    assert.equal(r2.status, 200);
    assert.equal((await r2.json()).revisionNoticeSkipped, true);

    const revCount = await app2.db.get(`SELECT COUNT(*) as c FROM reminder_logs WHERE packet_id = ? AND triggered_by = 'revision_notice'`, [pkt.id]);
    assert.equal(Number(revCount.c), 1);
  } finally {
    app2.close();
    fs.rmSync(tmpDir2, { recursive: true, force: true });
  }
});

test('Scheduler batch cap: limits to 5 FIFO reminders per run and preserves deferred packets for next run', async () => {
  assert.equal(MAX_REMINDERS_PER_RUN, 5);
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cp-batch-cap-'));
  const sentOrder = [];
  const cfg = {
    ...loadConfig({
      dataDir: tmpDir,
      dbPath: path.join(tmpDir, 'batch.sqlite'),
      emailEnabled: true,
      brevoApiKey: FAKE_KEY,
      fromEmail: 'chasepacket@notify.kiranabook.online',
      supportEmail: 'info@kiranabook.online',
      reminderPollMs: 0
    }),
    fetchImpl: async (_url, init) => {
      const parsed = JSON.parse(init.body);
      sentOrder.push(parsed.to[0].email);
      return new Response(JSON.stringify({ messageId: `<batch-${sentOrder.length}@notify.kiranabook.online>` }), {
        status: 201,
        headers: { 'Content-Type': 'application/json' }
      });
    }
  };
  const db = await initDatabase(cfg);
  try {
    const nowIso = new Date().toISOString();
    const soloWs = newId('ws');
    const otherWs = newId('ws');
    const freeWs = newId('ws');
    await db.run(`INSERT INTO workspaces (id, name, slug, plan, created_at) VALUES (?, 'Solo A', 'solo-a', 'solo', ?)`, [soloWs, nowIso]);
    await db.run(`INSERT INTO workspaces (id, name, slug, plan, created_at) VALUES (?, 'Solo B', 'solo-b', 'solo', ?)`, [otherWs, nowIso]);
    await db.run(`INSERT INTO workspaces (id, name, slug, plan, created_at) VALUES (?, 'Free C', 'free-c', 'free', ?)`, [freeWs, nowIso]);

    // Seed 1 overdue free packet (should be cleared without sending and must not starve solo packets)
    const freeCli = newId('cli');
    const freePkt = newId('pkt');
    await db.run(`INSERT INTO clients (id, workspace_id, name, email, created_at) VALUES (?, ?, 'Free User', 'free@example.com', ?)`, [freeCli, freeWs, nowIso]);
    await db.run(
      `INSERT INTO packets (id, workspace_id, client_id, title, portal_token, status, due_date, next_reminder_at, created_at, updated_at) VALUES (?, ?, ?, 'Free Packet', 'ff000000000000000000000000000001', 'sent', '2099-01-01', '2020-01-01T00:00:00.000Z', ?, ?)`,
      [freePkt, freeWs, freeCli, nowIso, nowIso]
    );
    await db.run(`INSERT INTO packet_items (id, packet_id, workspace_id, title, item_type, status, sort_order) VALUES (?, ?, ?, 'Doc', 'file', 'pending', 0)`, [newId('itm'), freePkt, freeWs]);

    // Seed 8 overdue solo packets in Solo A with ascending due timestamps (FIFO order)
    const pktIds = [];
    for (let i = 1; i <= 8; i++) {
      const cliId = newId('cli');
      const pktId = newId('pkt');
      pktIds.push(pktId);
      const dueTs = `2020-01-0${i}T10:00:00.000Z`;
      const tok = `1000000000000000000000000000000${i}`;
      await db.run(`INSERT INTO clients (id, workspace_id, name, email, created_at) VALUES (?, ?, ?, ?, ?)`, [cliId, soloWs, `Client ${i}`, `c${i}@example.com`, nowIso]);
      await db.run(
        `INSERT INTO packets (id, workspace_id, client_id, title, portal_token, status, due_date, next_reminder_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'sent', '2099-01-01', ?, ?, ?)`,
        [pktId, soloWs, cliId, `Packet ${i}`, tok, dueTs, nowIso, nowIso]
      );
      await db.run(`INSERT INTO packet_items (id, packet_id, workspace_id, title, item_type, status, sort_order) VALUES (?, ?, ?, 'Doc', 'file', 'pending', 0)`, [newId('itm'), pktId, soloWs]);
    }

    // Seed 1 overdue packet in Solo B (verify workspaceId isolation)
    const bCli = newId('cli');
    const bPkt = newId('pkt');
    await db.run(`INSERT INTO clients (id, workspace_id, name, email, created_at) VALUES (?, ?, 'Other Ws', 'other@example.com', ?)`, [bCli, otherWs, nowIso]);
    await db.run(
      `INSERT INTO packets (id, workspace_id, client_id, title, portal_token, status, due_date, next_reminder_at, created_at, updated_at) VALUES (?, ?, ?, 'Other Packet', '20000000000000000000000000000001', 'sent', '2099-01-01', '2020-01-01T01:00:00.000Z', ?, ?)`,
      [bPkt, otherWs, bCli, nowIso, nowIso]
    );
    await db.run(`INSERT INTO packet_items (id, packet_id, workspace_id, title, item_type, status, sort_order) VALUES (?, ?, ?, 'Doc', 'file', 'pending', 0)`, [newId('itm'), bPkt, otherWs]);

    // Run #1 scoped to Solo A with oversized batchLimit (must clamp to 5, FIFO c1..c5)
    const run1 = await processDueReminders(db, cfg, { workspaceId: soloWs, batchLimit: 99 });
    assert.equal(run1.length, 5);
    assert.deepEqual(sentOrder, ['c1@example.com', 'c2@example.com', 'c3@example.com', 'c4@example.com', 'c5@example.com']);

    // Packets 6..8 must keep their original due timestamps (still eligible for next run)
    const pkt6 = await db.get(`SELECT next_reminder_at FROM packets WHERE id = ?`, [pktIds[5]]);
    assert.equal(pkt6.next_reminder_at, '2020-01-06T10:00:00.000Z');
    // Solo B packet must be untouched by Solo A scoped run
    const bRow = await db.get(`SELECT next_reminder_at FROM packets WHERE id = ?`, [bPkt]);
    assert.equal(bRow.next_reminder_at, '2020-01-01T01:00:00.000Z');

    // Run #2 (global) clears Free C without sending and dispatches remaining 4 due solo packets (Solo B + c6..c8)
    const run2 = await processDueReminders(db, cfg);
    assert.equal(run2.length, 4);
    assert.deepEqual(sentOrder.slice(5), ['other@example.com', 'c6@example.com', 'c7@example.com', 'c8@example.com']);
    const freeRow = await db.get(`SELECT next_reminder_at FROM packets WHERE id = ?`, [freePkt]);
    assert.equal(freeRow.next_reminder_at, null, 'Free plan packet must clear next_reminder_at without emailing');

    // Run #3 dispatches nothing
    const run3 = await processDueReminders(db, cfg);
    assert.equal(run3.length, 0);

    // Audit log count matches exact 9 dispatched emails
    const logCnt = await db.get(`SELECT COUNT(*) as c FROM reminder_logs WHERE triggered_by = 'scheduler'`);
    assert.equal(Number(logCnt.c), 9);
  } finally {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
