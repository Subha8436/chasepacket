import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createAppServer } from '../src/server.js';

test('Portal token rotation: atomic 48-hex rotation, invalidates old link & PIN cookie, preserves history, blocks cross-tenant/CSRF/archived, rate-limits, sends zero emails', async () => {
  let emailCalls = 0;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cp-rotate-'));
  const app = await createAppServer({
    dbPath: path.join(tmpDir, 'rot.sqlite'),
    uploadDir: path.join(tmpDir, 'uploads'),
    emailEnabled: true,
    brevoApiKey: 'xkeysib-rotate-test-key',
    fromEmail: 'chasepacket@notify.kiranabook.online',
    supportEmail: 'info@kiranabook.online',
    allowDirectPlanSwitch: true,
    reminderPollMs: 0,
    port: 0,
    fetchImpl: async () => {
      emailCalls += 1;
      return new Response(JSON.stringify({ messageId: '<msg-should-not-send>' }), { status: 201 });
    }
  });
  await new Promise((resolve) => app.server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${app.server.address().port}`;

  try {
    // Register Workspace A (upgrade to Solo so PIN lock is allowed)
    const regA = await fetch(`${base}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ full_name: 'Owner A', workspace_name: 'Firm A', email: 'a@example.com', password: 'strongpassword123' })
    });
    const cookieA = (regA.headers.get('set-cookie') || '').split(';')[0];
    const regAJson = await regA.json();
    const csrfA = regAJson.csrfToken;
    const wsA = regAJson.workspace.id;
    await fetch(`${base}/api/workspace/plan`, {
      method: 'POST',
      headers: { Cookie: cookieA, 'X-CSRF-Token': csrfA, 'Content-Type': 'application/json' },
      body: JSON.stringify({ plan: 'solo' })
    });

    // Register Workspace B (for cross-tenant check)
    const regB = await fetch(`${base}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ full_name: 'Owner B', workspace_name: 'Firm B', email: 'b@example.com', password: 'strongpassword123' })
    });
    const cookieB = (regB.headers.get('set-cookie') || '').split(';')[0];
    const csrfB = (await regB.json()).csrfToken;

    // Create PIN-protected packet in Workspace A without sending initial email
    const pktRes = await fetch(`${base}/api/packets`, {
      method: 'POST',
      headers: { Cookie: cookieA, 'X-CSRF-Token': csrfA, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'PIN Protected Packet',
        client_name: 'Client A',
        client_email: 'clienta@example.com',
        pin: '246810',
        send_initial_reminder: false,
        items: [
          { title: 'Signed Form', item_type: 'text', required: true },
          { title: 'Bank PDF', item_type: 'file', required: true }
        ]
      })
    });
    assert.equal(pktRes.status, 201);
    const pkt = (await pktRes.json()).packet;
    const oldToken = pkt.portal_token;
    assert.match(oldToken, /^[a-f0-9]{48}$/);

    // Unlock portal with PIN, submit & approve item #1, upload a PDF on item #2
    const unlockRes = await fetch(`${base}/api/portal/${oldToken}/unlock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: '246810' })
    });
    assert.equal(unlockRes.status, 200);
    const oldPinCookie = (unlockRes.headers.get('set-cookie') || '').split(';')[0];

    const subText = await fetch(`${base}/api/portal/${oldToken}/items/${pkt.items[0].id}/submit`, {
      method: 'POST',
      headers: { Cookie: oldPinCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ response_text: 'Confirmed Answer' })
    });
    assert.equal(subText.status, 200);

    const pdfBuf = Buffer.from('%PDF-1.4\n%test-rotate\n%%EOF\n');
    const fd = new FormData();
    fd.append('file', new Blob([pdfBuf], { type: 'application/pdf' }), 'bank.pdf');
    const subFile = await fetch(`${base}/api/portal/${oldToken}/items/${pkt.items[1].id}/submit`, {
      method: 'POST',
      headers: { Cookie: oldPinCookie },
      body: fd
    });
    assert.equal(subFile.status, 200);

    const approveRes = await fetch(`${base}/api/packets/${pkt.id}/items/${pkt.items[0].id}/review`, {
      method: 'POST',
      headers: { Cookie: cookieA, 'X-CSRF-Token': csrfA, 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision: 'approved' })
    });
    assert.equal(approveRes.status, 200);

    // Record 1 manual reminder history row directly (no email sent)
    await app.db.run(
      `INSERT INTO reminder_logs (id, workspace_id, packet_id, channel, recipient_email, subject, body_preview, delivery_status, triggered_by, created_at)
       VALUES ('rem_hist_1', ?, ?, 'outbox_log', 'clienta@example.com', 'Hist', 'Body', 'logged_no_provider', 'manual', ?)`,
      [wsA, pkt.id, new Date().toISOString()]
    );

    // Security rejections BEFORE rotation
    assert.equal((await fetch(`${base}/api/packets/${pkt.id}/rotate-token`, { method: 'POST', body: '{}' })).status, 401);
    const noCsrf = await fetch(`${base}/api/packets/${pkt.id}/rotate-token`, {
      method: 'POST',
      headers: { Cookie: cookieA, 'Content-Type': 'application/json' },
      body: '{}'
    });
    assert.equal(noCsrf.status, 403);
    assert.equal((await noCsrf.json()).code, 'CSRF_FAILED');

    const crossTenant = await fetch(`${base}/api/packets/${pkt.id}/rotate-token`, {
      method: 'POST',
      headers: { Cookie: cookieB, 'X-CSRF-Token': csrfB, 'Content-Type': 'application/json' },
      body: '{}'
    });
    assert.equal(crossTenant.status, 404);

    // Rotate token #1 (succeeds, zero emails sent)
    const rot1 = await fetch(`${base}/api/packets/${pkt.id}/rotate-token`, {
      method: 'POST',
      headers: { Cookie: cookieA, 'X-CSRF-Token': csrfA, 'Content-Type': 'application/json' },
      body: '{}'
    });
    assert.equal(rot1.status, 200);
    const rot1Packet = (await rot1.json()).packet;
    const newToken = rot1Packet.portal_token;
    assert.match(newToken, /^[a-f0-9]{48}$/);
    assert.notEqual(newToken, oldToken);
    assert.equal(emailCalls, 0, 'Token rotation must NEVER send emails');

    // Old token immediately returns 404
    const oldPortal = await fetch(`${base}/api/portal/${oldToken}`, { headers: { Cookie: oldPinCookie } });
    assert.equal(oldPortal.status, 404);

    // New token works, BUT old PIN cookie no longer unlocks it (must report locked: true)
    const newWithOldPin = await fetch(`${base}/api/portal/${newToken}`, { headers: { Cookie: oldPinCookie } });
    assert.equal(newWithOldPin.status, 200);
    assert.equal((await newWithOldPin.json()).locked, true);

    // Fresh PIN unlock on new token works & proves item approvals/documents preserved
    const unlockNew = await fetch(`${base}/api/portal/${newToken}/unlock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: '246810' })
    });
    assert.equal(unlockNew.status, 200);
    const newPinCookie = (unlockNew.headers.get('set-cookie') || '').split(';')[0];
    const unlockedView = await (await fetch(`${base}/api/portal/${newToken}`, { headers: { Cookie: newPinCookie } })).json();
    assert.equal(unlockedView.locked, false);
    assert.equal(unlockedView.items[0].status, 'approved');
    assert.equal(unlockedView.items[0].response_text, 'Confirmed Answer');
    assert.equal(unlockedView.items[1].file_name, 'bank.pdf');

    // Reminder history untouched
    const remRow = await app.db.get(`SELECT COUNT(*) as c FROM reminder_logs WHERE packet_id = ?`, [pkt.id]);
    assert.equal(Number(remRow.c), 1);

    // Audit event recorded WITHOUT exposing old or new token
    const auditRow = await app.db.get(
      `SELECT metadata_json FROM analytics_events WHERE packet_id = ? AND event_name = 'portal_token_rotated'`,
      [pkt.id]
    );
    assert.ok(auditRow, 'Expected portal_token_rotated audit event');
    assert.doesNotMatch(auditRow.metadata_json, new RegExp(oldToken));
    assert.doesNotMatch(auditRow.metadata_json, new RegExp(newToken));

    // Rate limit kicks in on 6th rotation inside 15 minutes (rot #2..#5 pass, rot #6 -> 429)
    for (let i = 0; i < 4; i++) {
      const r = await fetch(`${base}/api/packets/${pkt.id}/rotate-token`, {
        method: 'POST',
        headers: { Cookie: cookieA, 'X-CSRF-Token': csrfA, 'Content-Type': 'application/json' },
        body: '{}'
      });
      assert.equal(r.status, 200);
    }
    const r6 = await fetch(`${base}/api/packets/${pkt.id}/rotate-token`, {
      method: 'POST',
      headers: { Cookie: cookieA, 'X-CSRF-Token': csrfA, 'Content-Type': 'application/json' },
      body: '{}'
    });
    assert.equal(r6.status, 429);
    assert.equal((await r6.json()).code, 'RATE_LIMITED');

    // Archived packet cannot be rotated or reactivated (test on a fresh archived packet)
    const pkt2Res = await fetch(`${base}/api/packets`, {
      method: 'POST',
      headers: { Cookie: cookieA, 'X-CSRF-Token': csrfA, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Archived QA Packet',
        client_name: 'QA',
        client_email: 'qa@example.com',
        send_initial_reminder: false,
        items: [{ title: 'Doc', item_type: 'file', required: true }]
      })
    });
    const pkt2 = (await pkt2Res.json()).packet;
    await fetch(`${base}/api/packets/${pkt2.id}`, {
      method: 'PATCH',
      headers: { Cookie: cookieA, 'X-CSRF-Token': csrfA, 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'archived' })
    });
    const archRot = await fetch(`${base}/api/packets/${pkt2.id}/rotate-token`, {
      method: 'POST',
      headers: { Cookie: cookieA, 'X-CSRF-Token': csrfA, 'Content-Type': 'application/json' },
      body: '{}'
    });
    assert.equal(archRot.status, 409);
    assert.equal((await archRot.json()).code, 'PACKET_ARCHIVED');
    const stillArchived = await app.db.get(`SELECT status, portal_token FROM packets WHERE id = ?`, [pkt2.id]);
    assert.equal(stillArchived.status, 'archived');
    assert.equal(stillArchived.portal_token, pkt2.portal_token);
  } finally {
    app.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
