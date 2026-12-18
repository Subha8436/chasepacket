import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createAppServer } from '../src/server.js';
import { exportFullBackup } from '../scripts/backup.js';
import { restoreFullBackup } from '../scripts/restore.js';

function createMultipartPayload(fields = {}, file = null) {
  const boundary = '----ChasePacketTestBoundary7e12';
  const chunks = [];
  for (const [k, v] of Object.entries(fields)) {
    chunks.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`));
  }
  if (file) {
    chunks.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="${file.fieldName || 'file'}"; filename="${file.filename}"\r\nContent-Type: ${file.mimeType}\r\n\r\n`
      )
    );
    chunks.push(file.buffer);
    chunks.push(Buffer.from('\r\n'));
  }
  chunks.push(Buffer.from(`--${boundary}--\r\n`));
  return {
    body: Buffer.concat(chunks),
    contentType: `multipart/form-data; boundary=${boundary}`
  };
}

function extractCookie(setCookieHeader, name) {
  if (!setCookieHeader) return '';
  const list = Array.isArray(setCookieHeader) ? setCookieHeader : [setCookieHeader];
  for (const item of list) {
    const first = item.split(';')[0];
    if (first.startsWith(`${name}=`)) return first;
  }
  return '';
}

async function startTestServer(extra = {}) {
  const tmpDir = extra.dataDir || fs.mkdtempSync(path.join(os.tmpdir(), 'chasepacket-test-'));
  const app = await createAppServer({
    port: 0,
    host: '127.0.0.1',
    dataDir: tmpDir,
    reminderPollMs: 0,
    ...extra
  });
  await new Promise((resolve) => app.server.listen(0, '127.0.0.1', resolve));
  const addr = app.server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  return {
    baseUrl,
    tmpDir,
    app,
    cleanup({ keepDir = false } = {}) {
      app.close();
      if (!keepDir) fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  };
}

test('End-to-end SaaS flows, security isolation, portal uploads, PIN lock, and cleanup', async (t) => {
  const ctx = await startTestServer({ allowDirectPlanSwitch: true });
  t.after(() => ctx.cleanup());

  // 1. Public pages & health
  const healthRes = await fetch(`${ctx.baseUrl}/health`);
  assert.equal(healthRes.status, 200);
  const health = await healthRes.json();
  assert.equal(health.ok, true);
  assert.equal(health.db, 'sqlite_local');

  const landingRes = await fetch(`${ctx.baseUrl}/`);
  assert.equal(landingRes.status, 200);
  assert.match(await landingRes.text(), /ChasePacket/);
  assert.equal(landingRes.headers.get('x-frame-options'), 'DENY');

  // 2. Register User A
  const regA = await fetch(`${ctx.baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'alice@books.test',
      password: 'StrongPassword123!',
      full_name: 'Alice Bookkeeper',
      workspace_name: 'Alice Books LLC'
    })
  });
  assert.equal(regA.status, 201);
  const cookieA = extractCookie(regA.headers.getSetCookie(), '__cp_session');
  assert.ok(cookieA);
  const dataA = await regA.json();
  const csrfA = dataA.csrfToken;

  // Duplicate email rejected
  const dupReg = await fetch(`${ctx.baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'alice@books.test',
      password: 'StrongPassword123!',
      full_name: 'Alice 2'
    })
  });
  assert.equal(dupReg.status, 409);

  // 3. CSRF protection on state-changing routes
  const noCsrfRes = await fetch(`${ctx.baseUrl}/api/clients`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookieA },
    body: JSON.stringify({ name: 'Bob', email: 'bob@client.test' })
  });
  assert.equal(noCsrfRes.status, 403);

  // 4. Create 3 packets (Free Starter limit), verify 4th is blocked
  const createPacketPayload = (i) => ({
    title: `Onboarding Packet #${i}`,
    client_name: `Client ${i}`,
    client_email: `client${i}@example.com`,
    due_date: '2026-12-25',
    payment_url: 'https://pay.example.com/deposit',
    payment_amount_cents: 50000,
    scope_summary: 'Monthly bookkeeping setup',
    send_initial_reminder: i === 1,
    items: [
      { title: 'Signed W-9', item_type: 'file', required: true },
      { title: 'Certificate of Insurance', item_type: 'expiring_doc', required: true },
      { title: 'EIN Number', item_type: 'text', required: true },
      { title: 'Scope Sign-Off', item_type: 'signoff', required: true }
    ]
  });

  const pkt1Res = await fetch(`${ctx.baseUrl}/api/packets`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookieA, 'X-CSRF-Token': csrfA },
    body: JSON.stringify(createPacketPayload(1))
  });
  assert.equal(pkt1Res.status, 201);
  const pkt1 = (await pkt1Res.json()).packet;
  assert.equal(pkt1.items.length, 4);
  assert.equal(pkt1.reminders.length, 1);

  for (const idx of [2, 3]) {
    const r = await fetch(`${ctx.baseUrl}/api/packets`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieA, 'X-CSRF-Token': csrfA },
      body: JSON.stringify(createPacketPayload(idx))
    });
    assert.equal(r.status, 201);
  }

  const pkt4Blocked = await fetch(`${ctx.baseUrl}/api/packets`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookieA, 'X-CSRF-Token': csrfA },
    body: JSON.stringify(createPacketPayload(4))
  });
  assert.equal(pkt4Blocked.status, 402);

  // Upgrade workspace (test mode) -> create 4th packet WITH 6-digit PIN
  const upgradeRes = await fetch(`${ctx.baseUrl}/api/workspace/plan`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookieA, 'X-CSRF-Token': csrfA },
    body: JSON.stringify({ plan: 'solo' })
  });
  assert.equal(upgradeRes.status, 200);

  const pkt4Res = await fetch(`${ctx.baseUrl}/api/packets`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookieA, 'X-CSRF-Token': csrfA },
    body: JSON.stringify({ ...createPacketPayload(4), pin: '482910' })
  });
  assert.equal(pkt4Res.status, 201);
  const pkt4 = (await pkt4Res.json()).packet;
  assert.equal(pkt4.has_pin, true);

  // 5. Cross-tenant isolation check (User B cannot access User A's packet)
  const regB = await fetch(`${ctx.baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'mallory@other.test',
      password: 'OtherPassword123!',
      full_name: 'Mallory Other'
    })
  });
  const cookieB = extractCookie(regB.headers.getSetCookie(), '__cp_session');
  const dataB = await regB.json();

  const idorGet = await fetch(`${ctx.baseUrl}/api/packets/${pkt1.id}`, {
    headers: { Cookie: cookieB }
  });
  assert.equal(idorGet.status, 404);

  const idorRemind = await fetch(`${ctx.baseUrl}/api/packets/${pkt1.id}/remind`, {
    method: 'POST',
    headers: { Cookie: cookieB, 'X-CSRF-Token': dataB.csrfToken, 'Content-Type': 'application/json' },
    body: '{}'
  });
  assert.equal(idorRemind.status, 404);

  // 6. Zero-login Client Portal workflow on pkt1
  const portalGet = await fetch(`${ctx.baseUrl}/api/portal/${pkt1.portal_token}`);
  assert.equal(portalGet.status, 200);
  const portalData = await portalGet.json();
  assert.equal(portalData.locked, false);
  assert.equal(portalData.items.length, 4);

  const [itemFile, itemExp, itemText, itemSign] = portalData.items;

  // Reject unsafe executable upload (.js)
  const badUpload = createMultipartPayload({}, { fieldName: 'file', filename: 'evil.js', mimeType: 'application/javascript', buffer: Buffer.from('alert(1)') });
  const badRes = await fetch(`${ctx.baseUrl}/api/portal/${pkt1.portal_token}/items/${itemFile.id}/submit`, {
    method: 'POST',
    headers: { 'Content-Type': badUpload.contentType },
    body: badUpload.body
  });
  assert.equal(badRes.status, 400);

  // Valid PDF binary upload
  const fakePdfBytes = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n');
  const goodUpload = createMultipartPayload({}, { fieldName: 'file', filename: 'w9_signed.pdf', mimeType: 'application/pdf', buffer: fakePdfBytes });
  const upRes = await fetch(`${ctx.baseUrl}/api/portal/${pkt1.portal_token}/items/${itemFile.id}/submit`, {
    method: 'POST',
    headers: { 'Content-Type': goodUpload.contentType },
    body: goodUpload.body
  });
  assert.equal(upRes.status, 200);

  // Expiring doc requires valid date
  const expUploadMissingDate = createMultipartPayload({ expires_on: '' }, { fieldName: 'file', filename: 'coi.pdf', mimeType: 'application/pdf', buffer: fakePdfBytes });
  const expBadRes = await fetch(`${ctx.baseUrl}/api/portal/${pkt1.portal_token}/items/${itemExp.id}/submit`, {
    method: 'POST',
    headers: { 'Content-Type': expUploadMissingDate.contentType },
    body: expUploadMissingDate.body
  });
  assert.equal(expBadRes.status, 400);

  const expUploadOk = createMultipartPayload({ expires_on: '2027-06-30' }, { fieldName: 'file', filename: 'coi.pdf', mimeType: 'application/pdf', buffer: fakePdfBytes });
  const expOkRes = await fetch(`${ctx.baseUrl}/api/portal/${pkt1.portal_token}/items/${itemExp.id}/submit`, {
    method: 'POST',
    headers: { 'Content-Type': expUploadOk.contentType },
    body: expUploadOk.body
  });
  assert.equal(expOkRes.status, 200);

  // Text & Signoff submissions
  const txtRes = await fetch(`${ctx.baseUrl}/api/portal/${pkt1.portal_token}/items/${itemText.id}/submit`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ response_text: '98-7654321' })
  });
  assert.equal(txtRes.status, 200);

  const sigRes = await fetch(`${ctx.baseUrl}/api/portal/${pkt1.portal_token}/items/${itemSign.id}/submit`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ response_text: 'Client One' })
  });
  assert.equal(sigRes.status, 200);

  // Payment confirmation
  const payConfirm = await fetch(`${ctx.baseUrl}/api/portal/${pkt1.portal_token}/payment-confirm`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ payment_reference: 'ch_test_12345' })
  });
  assert.equal(payConfirm.status, 200);

  // 7. Operator reviews, downloads binary file, requests revision, then approves all -> completed
  const pktDetail = await (await fetch(`${ctx.baseUrl}/api/packets/${pkt1.id}`, { headers: { Cookie: cookieA } })).json();
  const uploadedFileId = pktDetail.packet.items[0].file_id;
  assert.ok(uploadedFileId);

  // User B cannot download User A's file
  const idorDownload = await fetch(`${ctx.baseUrl}/api/files/${uploadedFileId}/download`, { headers: { Cookie: cookieB } });
  assert.equal(idorDownload.status, 404);

  // User A downloads exact bytes
  const dlRes = await fetch(`${ctx.baseUrl}/api/files/${uploadedFileId}/download`, { headers: { Cookie: cookieA } });
  assert.equal(dlRes.status, 200);
  const dlBuf = Buffer.from(await dlRes.arrayBuffer());
  assert.deepEqual(dlBuf, fakePdfBytes);

  // Request revision without note fails
  const revFail = await fetch(`${ctx.baseUrl}/api/packets/${pkt1.id}/items/${itemFile.id}/review`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookieA, 'X-CSRF-Token': csrfA },
    body: JSON.stringify({ decision: 'needs_revision', note: '' })
  });
  assert.equal(revFail.status, 400);

  // Request revision with note succeeds
  const revOk = await fetch(`${ctx.baseUrl}/api/packets/${pkt1.id}/items/${itemFile.id}/review`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookieA, 'X-CSRF-Token': csrfA },
    body: JSON.stringify({ decision: 'needs_revision', note: 'Missing signature on page 1' })
  });
  assert.equal(revOk.status, 200);
  assert.equal((await revOk.json()).packet.status, 'in_progress');

  // Approve all 4 items -> packet becomes completed
  for (const it of pktDetail.packet.items) {
    const appRes = await fetch(`${ctx.baseUrl}/api/packets/${pkt1.id}/items/${it.id}/review`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieA, 'X-CSRF-Token': csrfA },
      body: JSON.stringify({ decision: 'approved' })
    });
    assert.equal(appRes.status, 200);
  }
  const completedPkt = (await (await fetch(`${ctx.baseUrl}/api/packets/${pkt1.id}`, { headers: { Cookie: cookieA } })).json()).packet;
  assert.equal(completedPkt.status, 'completed');

  // 8. PIN-locked portal gate & brute-force rate limit on pkt4
  const lockedGet = await fetch(`${ctx.baseUrl}/api/portal/${pkt4.portal_token}`);
  assert.equal((await lockedGet.json()).locked, true);

  const blockedSubmit = await fetch(`${ctx.baseUrl}/api/portal/${pkt4.portal_token}/items/${pkt4.items[2].id}/submit`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ response_text: 'bypass attempt' })
  });
  assert.equal(blockedSubmit.status, 403);

  const wrongPin = await fetch(`${ctx.baseUrl}/api/portal/${pkt4.portal_token}/unlock`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pin: '000000' })
  });
  assert.equal(wrongPin.status, 401);

  const rightPin = await fetch(`${ctx.baseUrl}/api/portal/${pkt4.portal_token}/unlock`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pin: '482910' })
  });
  assert.equal(rightPin.status, 200);
  const pinCookie = extractCookie(rightPin.headers.getSetCookie(), `__cp_pin_${pkt4.id}`);
  assert.ok(pinCookie);

  const unlockedGet = await fetch(`${ctx.baseUrl}/api/portal/${pkt4.portal_token}`, { headers: { Cookie: pinCookie } });
  assert.equal((await unlockedGet.json()).locked, false);

  // 9. Analytics & JSON Export & Workspace Deletion
  const analyticsRes = await fetch(`${ctx.baseUrl}/api/analytics/summary`, { headers: { Cookie: cookieA } });
  const analyticsJson = await analyticsRes.json();
  assert.equal(analyticsJson.analytics.packets.completed, 1);
  assert.equal(analyticsJson.analytics.packets.trackedPaidCents, 50000);
  assert.equal(analyticsJson.analytics.expiringDocuments.length >= 1, true);

  const exportRes = await fetch(`${ctx.baseUrl}/api/workspace/export`, { headers: { Cookie: cookieA } });
  assert.equal(exportRes.status, 200);
  const exportJson = await exportRes.json();
  assert.equal(exportJson.packets.length, 4);

  const delWsRes = await fetch(`${ctx.baseUrl}/api/workspace`, {
    method: 'DELETE',
    headers: { Cookie: cookieA, 'X-CSRF-Token': csrfA }
  });
  assert.equal(delWsRes.status, 200);
  assert.equal(fs.existsSync(path.join(ctx.tmpDir, 'uploads', dataA.workspace.id)), false);
});

test('Rate limiting, automated due-reminder scheduler, static routes, and traversal protection', async (t) => {
  const ctx = await startTestServer({ allowDirectPlanSwitch: true });
  t.after(() => ctx.cleanup());

  // Static routes & path traversal check
  for (const route of ['/', '/app', '/docs', '/privacy', '/terms', '/styles.css', '/landing.js', '/app.js', '/portal.js']) {
    const res = await fetch(`${ctx.baseUrl}${route}`);
    assert.equal(res.status, 200, `Expected 200 for ${route}`);
  }
  const traversal = await fetch(`${ctx.baseUrl}/..%2Fpackage.json`);
  assert.equal(traversal.status, 404);

  // Register and upgrade to Solo for auto-reminders + PIN
  const reg = await fetch(`${ctx.baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'sched@firm.test',
      password: 'StrongPassword123!',
      full_name: 'Sched User',
      workspace_name: 'Sched Firm'
    })
  });
  const cookie = extractCookie(reg.headers.getSetCookie(), '__cp_session');
  const regJson = await reg.json();
  const csrf = regJson.csrfToken;

  await fetch(`${ctx.baseUrl}/api/workspace/plan`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrf },
    body: JSON.stringify({ plan: 'solo' })
  });

  const pktRes = await fetch(`${ctx.baseUrl}/api/packets`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrf },
    body: JSON.stringify({
      title: 'Scheduled Chase',
      client_name: 'Late Client',
      client_email: 'late@client.test',
      pin: '112233',
      due_date: '2026-12-30',
      items: [{ title: 'Tax Return', item_type: 'file', required: true }]
    })
  });
  const pkt = (await pktRes.json()).packet;

  // Force next_reminder_at into the past and run scheduler endpoint
  await ctx.app.db.run(`UPDATE packets SET next_reminder_at = '2020-01-01T00:00:00.000Z' WHERE id = ?`, [pkt.id]);
  const runRes = await fetch(`${ctx.baseUrl}/api/reminders/run`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrf },
    body: '{}'
  });
  assert.equal(runRes.status, 200);
  const runJson = await runRes.json();
  assert.equal(runJson.processedCount, 1);
  assert.equal(runJson.reminders[0].triggered_by, 'scheduler');

  // PIN brute-force protection: 5 wrong attempts even with spoofed X-Forwarded-For -> 6th returns 429
  for (let i = 0; i < 5; i++) {
    const bad = await fetch(`${ctx.baseUrl}/api/portal/${pkt.portal_token}/unlock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': `10.0.0.${i + 1}` },
      body: JSON.stringify({ pin: '999999' })
    });
    assert.equal(bad.status, 401);
  }
  const throttled = await fetch(`${ctx.baseUrl}/api/portal/${pkt.portal_token}/unlock`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '10.0.0.99' },
    body: JSON.stringify({ pin: '112233' })
  });
  assert.equal(throttled.status, 429);
});

test('Regression suite: magic bytes, empty file update on expiring_doc, completed lock, input validation, and disk cleanup', async (t) => {
  const ctx = await startTestServer({ allowDirectPlanSwitch: true });
  t.after(() => ctx.cleanup());

  const reg = await fetch(`${ctx.baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'sec@firm.test',
      password: 'StrongPassword123!',
      full_name: 'Sec User',
      workspace_name: 'Sec Firm'
    })
  });
  const cookie = extractCookie(reg.headers.getSetCookie(), '__cp_session');
  const csrf = (await reg.json()).csrfToken;

  // Invalid due_date & NaN payment_amount_cents return 400 (never 500)
  const badDate = await fetch(`${ctx.baseUrl}/api/packets`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrf },
    body: JSON.stringify({
      title: 'Bad Date',
      client_name: 'C',
      client_email: 'c@test.com',
      due_date: '2026-02-31',
      items: [{ title: 'Doc', item_type: 'file' }]
    })
  });
  assert.equal(badDate.status, 400);

  const badAmt = await fetch(`${ctx.baseUrl}/api/packets`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrf },
    body: JSON.stringify({
      title: 'Bad Amount',
      client_name: 'C',
      client_email: 'c@test.com',
      payment_amount_cents: 'abc',
      items: [{ title: 'Doc', item_type: 'file' }]
    })
  });
  assert.equal(badAmt.status, 400);

  // Create valid packet with expiring_doc & no payment step
  const pktRes = await fetch(`${ctx.baseUrl}/api/packets`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrf },
    body: JSON.stringify({
      title: 'COI Check',
      client_name: 'Sub One',
      client_email: 'sub@test.com',
      due_date: '2026-12-30',
      items: [{ title: 'COI', item_type: 'expiring_doc', required: true }]
    })
  });
  assert.equal(pktRes.status, 201);
  const pkt = (await pktRes.json()).packet;
  const item = pkt.items[0];

  // payment-confirm rejected when payment_status === 'none'
  const noPayRes = await fetch(`${ctx.baseUrl}/api/portal/${pkt.portal_token}/payment-confirm`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ payment_reference: 'fake' })
  });
  assert.equal(noPayRes.status, 400);

  // Disguised HTML/script inside .pdf with application/octet-stream rejected by magic-byte check
  const disguised = createMultipartPayload(
    { expires_on: '2027-01-01' },
    { fieldName: 'file', filename: 'evil.pdf', mimeType: 'application/octet-stream', buffer: Buffer.from('<script>alert(1)</script>') }
  );
  const disguisedRes = await fetch(`${ctx.baseUrl}/api/portal/${pkt.portal_token}/items/${item.id}/submit`, {
    method: 'POST',
    headers: { 'Content-Type': disguised.contentType },
    body: disguised.body
  });
  assert.equal(disguisedRes.status, 400);

  // Upload real PDF + expiry date
  const validPdf = Buffer.from('%PDF-1.4\n%%EOF\n');
  const firstUp = createMultipartPayload(
    { expires_on: '2027-01-01' },
    { fieldName: 'file', filename: 'coi.pdf', mimeType: 'application/pdf', buffer: validPdf }
  );
  const firstRes = await fetch(`${ctx.baseUrl}/api/portal/${pkt.portal_token}/items/${item.id}/submit`, {
    method: 'POST',
    headers: { 'Content-Type': firstUp.contentType },
    body: firstUp.body
  });
  assert.equal(firstRes.status, 200);

  // Update only expires_on via FormData with empty file input (simulates browser FormData)
  const updateDateOnly = createMultipartPayload(
    { expires_on: '2028-05-15' },
    { fieldName: 'file', filename: '', mimeType: 'application/octet-stream', buffer: Buffer.alloc(0) }
  );
  const updateDateRes = await fetch(`${ctx.baseUrl}/api/portal/${pkt.portal_token}/items/${item.id}/submit`, {
    method: 'POST',
    headers: { 'Content-Type': updateDateOnly.contentType },
    body: updateDateOnly.body
  });
  assert.equal(updateDateRes.status, 200);
  const updatedItemJson = await updateDateRes.json();
  assert.equal(updatedItemJson.item.expires_on, '2028-05-15');

  // Approve item -> packet becomes completed; subsequent client overwrite fails with 409
  await fetch(`${ctx.baseUrl}/api/packets/${pkt.id}/items/${item.id}/review`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrf },
    body: JSON.stringify({ decision: 'approved' })
  });
  const overwriteRes = await fetch(`${ctx.baseUrl}/api/portal/${pkt.portal_token}/items/${item.id}/submit`, {
    method: 'POST',
    headers: { 'Content-Type': firstUp.contentType },
    body: firstUp.body
  });
  assert.equal(overwriteRes.status, 409);

  // Custom template create & delete
  const tplCreate = await fetch(`${ctx.baseUrl}/api/templates`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrf },
    body: JSON.stringify({ name: 'My Custom Kit', category: 'Legal', items: [{ title: 'ID', item_type: 'file' }] })
  });
  assert.equal(tplCreate.status, 201);
  const { id: tplId } = await tplCreate.json();
  const tplDel = await fetch(`${ctx.baseUrl}/api/templates/${tplId}`, {
    method: 'DELETE',
    headers: { Cookie: cookie, 'X-CSRF-Token': csrf }
  });
  assert.equal(tplDel.status, 200);

  // Delete packet removes uploaded file from disk
  const pktRow = await ctx.app.db.get(`SELECT workspace_id FROM packets WHERE id = ?`, [pkt.id]);
  const wsId = pktRow.workspace_id;
  const uploadDir = path.join(ctx.tmpDir, 'uploads', wsId);
  assert.equal(fs.readdirSync(uploadDir).length, 1);
  const delPkt = await fetch(`${ctx.baseUrl}/api/packets/${pkt.id}`, {
    method: 'DELETE',
    headers: { Cookie: cookie, 'X-CSRF-Token': csrf }
  });
  assert.equal(delPkt.status, 200);
  assert.equal(fs.readdirSync(uploadDir).length, 0);
});

test('Phase 2-9: db_blob restart persistence, backup/restore checksums, billing webhooks, and SEO routes', async (t) => {
  const sharedDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chasepacket-persist-'));
  const backupFile = path.join(sharedDir, 'backup.json');
  t.after(() => fs.rmSync(sharedDir, { recursive: true, force: true }));

  const webhookSecret = 'whsec_test_secret_123';
  const ctx1 = await startTestServer({
    dataDir: sharedDir,
    storageDriver: 'db_blob',
    billingMode: 'sandbox',
    billingWebhookSecret: webhookSecret
  });
  let ctx1Closed = false;
  t.after(() => { if (!ctx1Closed) ctx1.cleanup({ keepDir: true }); });

  // SEO pages, sitemap, robots
  for (const r of ['/for/bookkeepers', '/for/agencies', '/compare/content-snare-alternative', '/sitemap.xml', '/robots.txt']) {
    const res = await fetch(`${ctx1.baseUrl}${r}`);
    assert.equal(res.status, 200, `Expected 200 for ${r}`);
  }

  const reg = await fetch(`${ctx1.baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'persist@firm.test',
      password: 'StrongPassword123!',
      full_name: 'Persist User',
      workspace_name: 'Persist Firm'
    })
  });
  const cookie = extractCookie(reg.headers.getSetCookie(), '__cp_session');
  const regData = await reg.json();
  const csrf = regData.csrfToken;
  const wsId = regData.workspace.id;

  // Demo packet creation
  const demoRes = await fetch(`${ctx1.baseUrl}/api/packets/demo`, {
    method: 'POST',
    headers: { Cookie: cookie, 'X-CSRF-Token': csrf, 'Content-Type': 'application/json' },
    body: '{}'
  });
  assert.equal(demoRes.status, 201);
  const demoPkt = (await demoRes.json()).packet;

  // Upload binary PDF stored in db_blob (not local disk)
  const pdfBuf = Buffer.from('%PDF-1.4\npersistent-blob-content\n%%EOF\n');
  const upPayload = createMultipartPayload({}, { fieldName: 'file', filename: 'persist.pdf', mimeType: 'application/pdf', buffer: pdfBuf });
  const upRes = await fetch(`${ctx1.baseUrl}/api/portal/${demoPkt.portal_token}/items/${demoPkt.items[0].id}/submit`, {
    method: 'POST',
    headers: { 'Content-Type': upPayload.contentType },
    body: upPayload.body
  });
  assert.equal(upRes.status, 200);
  const fileId = (await upRes.json()).item.file_id;
  assert.equal(fs.existsSync(path.join(sharedDir, 'uploads')), false);

  // Billing webhook lifecycle (sandbox HMAC)
  const sendSignedWebhook = async (payloadObj) => {
    const raw = JSON.stringify(payloadObj);
    const sig = crypto.createHmac('sha256', webhookSecret).update(raw).digest('hex');
    return fetch(`${ctx1.baseUrl}/api/billing/webhooks/sandbox`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-ChasePacket-Signature': sig },
      body: raw
    });
  };

  // Invalid signature rejected
  const badSigRes = await fetch(`${ctx1.baseUrl}/api/billing/webhooks/sandbox`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-ChasePacket-Signature': 'bad' },
    body: '{}'
  });
  assert.equal(badSigRes.status, 401);

  // Subscription active -> upgrades to solo
  const actRes = await sendSignedWebhook({
    id: 'evt_act_1',
    type: 'subscription.active',
    workspace_id: wsId,
    plan: 'solo',
    subscription_id: 'sub_1',
    amount_cents: 2900,
    currency: 'USD'
  });
  assert.equal(actRes.status, 200);
  assert.equal((await actRes.json()).plan, 'solo');

  // Duplicate webhook idempotency
  const dupRes = await sendSignedWebhook({
    id: 'evt_act_1',
    type: 'subscription.active',
    workspace_id: wsId,
    plan: 'solo',
    subscription_id: 'sub_1',
    amount_cents: 2900,
    currency: 'USD'
  });
  assert.equal((await dupRes.json()).duplicate, true);

  // Payment failed -> past_due
  const failRes = await sendSignedWebhook({
    id: 'evt_fail_1',
    type: 'payment.failed',
    workspace_id: wsId,
    plan: 'solo',
    amount_cents: 2900
  });
  assert.equal(failRes.status, 200);

  // Cancelled then Expired -> reverts to free
  const canRes = await sendSignedWebhook({ id: 'evt_can_1', type: 'subscription.cancelled', workspace_id: wsId });
  assert.equal(canRes.status, 200);
  const expRes = await sendSignedWebhook({ id: 'evt_exp_1', type: 'subscription.expired', workspace_id: wsId });
  assert.equal((await expRes.json()).plan, 'free');

  // Verify sandbox transactions do NOT inflate actualLiveMrrUsd
  const analyticsJson = await (await fetch(`${ctx1.baseUrl}/api/analytics/summary`, { headers: { Cookie: cookie } })).json();
  assert.equal(analyticsJson.analytics.businessActuals.actualLiveMrrUsd, 0);

  // Export verified backup before shutdown
  const bkpMeta = await exportFullBackup({ db: ctx1.app.db, config: ctx1.app.config, outPath: backupFile });
  assert.equal(bkpMeta.blobCount, 1);
  ctx1Closed = true;
  ctx1.cleanup({ keepDir: true });

  // Restart server against same DB and verify uploaded blob persists
  const ctx2 = await startTestServer({ dataDir: sharedDir, storageDriver: 'db_blob' });
  let ctx2Closed = false;
  t.after(() => { if (!ctx2Closed) ctx2.cleanup({ keepDir: true }); });
  const dlAfterRestart = await fetch(`${ctx2.baseUrl}/api/files/${fileId}/download`, { headers: { Cookie: cookie } });
  assert.equal(dlAfterRestart.status, 200);
  assert.deepEqual(Buffer.from(await dlAfterRestart.arrayBuffer()), pdfBuf);
  ctx2Closed = true;
  ctx2.cleanup({ keepDir: true });

  // Restore backup into completely fresh database directory & verify exact binary recovery
  const restoreDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chasepacket-restore-'));
  t.after(() => fs.rmSync(restoreDir, { recursive: true, force: true }));
  const ctx3 = await startTestServer({ dataDir: restoreDir, storageDriver: 'db_blob' });
  t.after(() => ctx3.cleanup());
  const restoreOut = await restoreFullBackup({ db: ctx3.app.db, config: ctx3.app.config, backupPath: backupFile });
  assert.equal(restoreOut.restoredBlobs, 1);

  // Sessions are intentionally excluded from backups; user authenticates against restored DB
  const loginRestored = await fetch(`${ctx3.baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'persist@firm.test', password: 'StrongPassword123!' })
  });
  assert.equal(loginRestored.status, 200);
  const restoredCookie = extractCookie(loginRestored.headers.getSetCookie(), '__cp_session');

  const dlRestored = await fetch(`${ctx3.baseUrl}/api/files/${fileId}/download`, { headers: { Cookie: restoredCookie } });
  assert.equal(dlRestored.status, 200);
  assert.deepEqual(Buffer.from(await dlRestored.arrayBuffer()), pdfBuf);

  // Cross-driver restore: restore db_blob backup onto a local-disk server and verify file download
  const localRestoreDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chasepacket-local-restore-'));
  t.after(() => fs.rmSync(localRestoreDir, { recursive: true, force: true }));
  const ctxLocal = await startTestServer({ dataDir: localRestoreDir, storageDriver: 'local' });
  t.after(() => ctxLocal.cleanup());
  const localOut = await restoreFullBackup({ db: ctxLocal.app.db, config: ctxLocal.app.config, backupPath: backupFile });
  assert.equal(localOut.restoredBlobs, 1);

  const loginLocal = await fetch(`${ctxLocal.baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'persist@firm.test', password: 'StrongPassword123!' })
  });
  const localCookie = extractCookie(loginLocal.headers.getSetCookie(), '__cp_session');
  const dlCrossDriver = await fetch(`${ctxLocal.baseUrl}/api/files/${fileId}/download`, { headers: { Cookie: localCookie } });
  assert.equal(dlCrossDriver.status, 200);
  assert.deepEqual(Buffer.from(await dlCrossDriver.arrayBuffer()), pdfBuf);

  // Sandbox webhook must return 404 when billingMode !== 'sandbox'
  const disabledWebhook = await fetch(`${ctxLocal.baseUrl}/api/billing/webhooks/sandbox`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{}'
  });
  assert.equal(disabledWebhook.status, 404);
});
