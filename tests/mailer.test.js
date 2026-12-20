import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { getActiveEmailProvider, resolveReplyToAddress, sendTransactionalEmail } from '../src/services/mailer.js';
import { initDatabase, newId } from '../src/db/database.js';
import { loadConfig } from '../src/config.js';
import { dispatchPacketReminder } from '../src/services/reminders.js';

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
