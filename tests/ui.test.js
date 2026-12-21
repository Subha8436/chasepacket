import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { createAppServer } from '../src/server.js';
import { resolveReplyToAddress } from '../src/services/mailer.js';

const PUBLIC_DIR = path.resolve(import.meta.dirname, '../public');
const HTML_FILES = fs.readdirSync(PUBLIC_DIR).filter((f) => f.endsWith('.html'));

test('UI/UX: all public HTML pages satisfy CSP, viewport, and skip-link landmarks', () => {
  assert.ok(HTML_FILES.length >= 9, `Expected >=9 HTML files, found ${HTML_FILES.length}`);
  for (const file of HTML_FILES) {
    const html = fs.readFileSync(path.join(PUBLIC_DIR, file), 'utf8');
    assert.match(html, /<meta\s+name="viewport"\s+content="width=device-width,\s*initial-scale=1"/i, `${file}: missing viewport meta`);
    assert.match(html, /class="skip-link"\s+href="#main-content"/i, `${file}: missing skip-link`);
    assert.match(html, /id="main-content"/i, `${file}: missing #main-content landmark`);
    assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)[^>]*>/i, `${file}: inline <script> violates CSP script-src 'self'`);
    assert.doesNotMatch(html, /\son(?:click|change|submit|input|load|error|keydown)=/i, `${file}: inline event handler violates CSP`);
  }
});

test('UI/UX: app.html and portal.html wire ui.js, novalidate forms, ARIA tabs, and labeled modals', () => {
  const appHtml = fs.readFileSync(path.join(PUBLIC_DIR, 'app.html'), 'utf8');
  assert.ok(appHtml.indexOf('src="/ui.js"') > -1 && appHtml.indexOf('src="/ui.js"') < appHtml.indexOf('src="/app.js"'), 'app.html must load /ui.js before /app.js');
  for (const match of appHtml.matchAll(/<form\b[^>]*>/gi)) {
    assert.match(match[0], /\bnovalidate\b/i, `app.html form missing novalidate: ${match[0]}`);
  }
  assert.match(appHtml, /id="create-modal"[^>]*role="dialog"[^>]*aria-modal="true"[^>]*aria-labelledby="create-modal-title"/i);
  assert.match(appHtml, /id="detail-modal"[^>]*role="dialog"[^>]*aria-modal="true"[^>]*aria-labelledby="dm-title"/i);
  assert.match(appHtml, /id="load-error-view"[^>]*btn-retry-bootstrap|btn-retry-bootstrap/i);
  assert.match(appHtml, /data-tab="packets"[^>]*role="tab"[^>]*aria-selected="true"/i);
  assert.match(appHtml, /id="app-alert"[^>]*aria-live="polite"/i);

  const portalHtml = fs.readFileSync(path.join(PUBLIC_DIR, 'portal.html'), 'utf8');
  assert.ok(portalHtml.indexOf('src="/ui.js"') > -1 && portalHtml.indexOf('src="/ui.js"') < portalHtml.indexOf('src="/portal.js"'), 'portal.html must load /ui.js before /portal.js');
  assert.match(portalHtml, /id="pin-form"[^>]*novalidate/i);
  assert.match(portalHtml, /id="portal-loading"/i);
  assert.match(portalHtml, /id="portal-error"/i);
  assert.match(portalHtml, /id="btn-retry-portal"/i);
  assert.match(portalHtml, /id="portal-alert"[^>]*aria-live="polite"/i);
});

test('UI/UX: styles.css defines tokens, 8-state button motion, toast layer, and reduced motion', () => {
  const css = fs.readFileSync(path.join(PUBLIC_DIR, 'styles.css'), 'utf8');
  for (const token of [
    '--space-4:', '--radius-md:', '--shadow-modal:', '--motion-fast:', '--ease-out:',
    ':focus-visible', '@media (hover: hover)', '.btn-spinner', '.btn.is-loading',
    '.btn.is-success', '.btn.is-error', '.field.has-error', '.field-error',
    '.upload-progress', '.toast-root', 'z-index: 100', '.modal-backdrop.is-closing',
    'body.modal-open', '@media (max-width: 640px)', '@media (prefers-reduced-motion: reduce)'
  ]) {
    assert.ok(css.includes(token), `styles.css missing expected token/rule: ${token}`);
  }
});

test('UI/UX: ui.js escapes HTML and maps HTTP/network errors safely without leaks', () => {
  const uiCode = fs.readFileSync(path.join(PUBLIC_DIR, 'ui.js'), 'utf8');
  const sandbox = {
    window: {},
    document: { addEventListener() {}, querySelectorAll() { return []; }, querySelector() { return null; } },
    navigator: { onLine: true },
    setTimeout,
    clearTimeout,
    AbortController,
    XMLHttpRequest: class {},
    WeakMap
  };
  vm.runInNewContext(uiCode, sandbox);
  const UI = sandbox.window.ChaseUI;
  assert.ok(UI, 'window.ChaseUI should initialize');
  assert.equal(UI.esc(`<script>"x'&</script>`), '&lt;script&gt;&quot;x&#39;&amp;&lt;/script&gt;');
  assert.match(UI.friendlyHttpError(0, '', true, false), /offline/i);
  assert.match(UI.friendlyHttpError(0, '', false, true), /too long/i);
  assert.match(UI.friendlyHttpError(400, ''), /highlighted fields/i);
  assert.match(UI.friendlyHttpError(401, ''), /expired/i);
  assert.match(UI.friendlyHttpError(403, ''), /permission/i);
  assert.match(UI.friendlyHttpError(404, ''), /not be found/i);
  assert.match(UI.friendlyHttpError(409, ''), /conflicts/i);
  assert.match(UI.friendlyHttpError(429, ''), /too many/i);
  assert.doesNotMatch(UI.friendlyHttpError(500, 'SQLITE_ERROR: secret stack trace'), /SQLITE_ERROR|secret/);
});

test('UI/UX: server serves /ui.js and updated static assets with CSP headers', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cp-ui-test-'));
  const app = await createAppServer({
    dbPath: path.join(tmpDir, 'ui.sqlite'),
    uploadDir: path.join(tmpDir, 'uploads'),
    reminderPollMs: 0,
    port: 0
  });
  await new Promise((resolve) => app.server.listen(0, '127.0.0.1', resolve));
  const { port } = app.server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    const uiResp = await fetch(`${base}/ui.js`);
    assert.equal(uiResp.status, 200);
    assert.match(uiResp.headers.get('content-type') || '', /application\/javascript/i);

    const appResp = await fetch(`${base}/app`);
    assert.equal(appResp.status, 200);
    assert.match(appResp.headers.get('content-security-policy') || '', /script-src 'self'/i);

    for (const p of ['/', '/styles.css', '/app.js', '/portal.js', '/p/00000000000000000000000000000000']) {
      const r = await fetch(`${base}${p}`);
      assert.equal(r.status, 200, `Expected 200 for ${p}, got ${r.status}`);
    }

    const badPortal = await fetch(`${base}/api/portal/not-a-valid-token`);
    assert.ok(badPortal.status >= 400 && badPortal.status < 500);
    const errBody = await badPortal.json();
    assert.equal(typeof errBody.error, 'string');
    assert.doesNotMatch(errBody.error, /at\s+\w+\s*\(/);
  } finally {
    app.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Growth/SEO: OG + canonical meta tags present, India GST template seeded, and ref attribution tracked', async () => {
  for (const file of ['landing.html', 'seo-bookkeepers.html', 'seo-agencies.html', 'seo-compare-content-snare.html']) {
    const html = fs.readFileSync(path.join(PUBLIC_DIR, file), 'utf8');
    assert.match(html, /<link\s+rel="canonical"\s+href="https:\/\/chasepacket\.onrender\.com/i, `${file}: missing canonical`);
    assert.match(html, /property="og:title"/i, `${file}: missing og:title`);
    assert.match(html, /property="og:description"/i, `${file}: missing og:description`);
  }
  const landingHtml = fs.readFileSync(path.join(PUBLIC_DIR, 'landing.html'), 'utf8');
  assert.doesNotMatch(landingHtml, /Zero Client Passwords &bull; Unlimited Active Packets/i, 'landing badge must reflect Free Starter cap accurately');

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cp-ref-test-'));
  const app = await createAppServer({
    dbPath: path.join(tmpDir, 'ref.sqlite'),
    uploadDir: path.join(tmpDir, 'uploads'),
    adminEmail: 'owner@chasepacket.test',
    reminderPollMs: 0,
    port: 0
  });
  await new Promise((resolve) => app.server.listen(0, '127.0.0.1', resolve));
  const { port } = app.server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    const trk = await fetch(`${base}/api/analytics/track`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event_name: 'seo_page_view', metadata: { ref: 'BETA_SIDHI!<script>', path: '/for/bookkeepers' } })
    });
    assert.equal(trk.status, 200);

    // Regular tenant must NOT see platform-wide referralSources or publicFunnel
    const reg = await fetch(`${base}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        full_name: 'Ref Tester',
        workspace_name: 'Ref Co',
        email: 'ref@example.com',
        password: 'strongpassword123',
        ref: 'beta_sidhi'
      })
    });
    assert.equal(reg.status, 201);
    const cookie = (reg.headers.get('set-cookie') || '').split(';')[0];

    const tplRes = await fetch(`${base}/api/templates`, { headers: { Cookie: cookie } });
    const tplJson = await tplRes.json();
    assert.ok(tplJson.templates.some((t) => t.id === 'tpl_india_gst_monthly'), 'Expected India GST preset template');

    const tenantAnalytics = await (await fetch(`${base}/api/analytics/summary`, { headers: { Cookie: cookie } })).json();
    assert.deepEqual(tenantAnalytics.analytics.referralSources, {}, 'Regular tenant must not see prospect referralSources');
    assert.deepEqual(tenantAnalytics.analytics.publicFunnel, {}, 'Regular tenant must not see global publicFunnel');

    // Configured ADMIN_EMAIL sees platform-wide attribution
    const adminReg = await fetch(`${base}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        full_name: 'Platform Owner',
        workspace_name: 'ChasePacket HQ',
        email: 'owner@chasepacket.test',
        password: 'strongpassword123'
      })
    });
    assert.equal(adminReg.status, 201);
    const adminCookie = (adminReg.headers.get('set-cookie') || '').split(';')[0];
    const adminAnalytics = await (await fetch(`${base}/api/analytics/summary`, { headers: { Cookie: adminCookie } })).json();
    assert.equal(adminAnalytics.analytics.referralSources.beta_sidhi, 1, 'Expected exact sanitized ref match from signup');
    assert.equal(adminAnalytics.analytics.referralSources.beta_sidhiscript, 1, 'Expected sanitized tracking ref tag');
  } finally {
    app.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Mailer: resolveReplyToAddress skips .local defaults and strips header characters', () => {
  assert.equal(resolveReplyToAddress({ supportEmail: 'support@chasepacket.local' }), '');
  assert.equal(resolveReplyToAddress({ supportEmail: 'info@kiranabook.online' }), 'info@kiranabook.online');
  assert.equal(resolveReplyToAddress({ supportEmail: 'info@kiranabook.online' }, 'Help <help@example.com>\r\nBcc:evil@x.com'), 'help@example.com');
});

test('Pre-outreach readiness v1.2.4: legal accuracy, India positioning, Free Starter limits, and email/billing UI guards', async () => {
  // Check static pages removed US W-9 & undated competitor prices
  for (const file of ['landing.html', 'seo-bookkeepers.html', 'seo-compare-content-snare.html']) {
    const html = fs.readFileSync(path.join(PUBLIC_DIR, file), 'utf8');
    assert.doesNotMatch(html, /\bW-9\b/i, `${file}: should not reference US W-9 on India-focused pages`);
    assert.doesNotMatch(html, /\$35\/mo|\$9,900\/yr|Clinked/i, `${file}: should not cite undated competitor pricing`);
  }

  // Check app.js hides admin email test card when live & disables paid checkout when billingMode === 'disabled'
  const appJs = fs.readFileSync(path.join(PUBLIC_DIR, 'app.js'), 'utf8');
  assert.match(appJs, /adminTestCard\.classList\.toggle\('hidden',\s*!\(state\.system\?\.isPlatformAdmin\s*&&\s*isManualEmail\)\)/);
  assert.match(appJs, /const isManualEmail = !state\.system \|\| state\.system\.emailProvider === 'outbox_audit_mode'/);
  assert.match(appJs, /state\.system\.billingMode === 'disabled'/);
  assert.match(appJs, /btn\.disabled = true/);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cp-readiness-'));
  const app = await createAppServer({
    dbPath: path.join(tmpDir, 'ready.sqlite'),
    uploadDir: path.join(tmpDir, 'uploads'),
    supportEmail: 'desk@example.org',
    reminderPollMs: 0,
    port: 0
  });
  await new Promise((resolve) => app.server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${app.server.address().port}`;

  try {
    // /privacy injects SUPPORT_EMAIL dynamically, lists actual providers, retains Draft & synthetic notice
    const privHtml = await (await fetch(`${base}/privacy`)).text();
    assert.match(privHtml, /desk@example\.org/);
    assert.doesNotMatch(privHtml, /__SUPPORT_EMAIL_PLACEHOLDER__|OWNER_SUPPORT_EMAIL/);
    assert.match(privHtml, /Render/);
    assert.match(privHtml, /Turso/);
    assert.match(privHtml, /Brevo/);
    assert.match(privHtml, /Draft for Qualified Legal Review/i);
    assert.match(privHtml, /synthetic\/test data only/i);

    // /terms explicitly states billing disabled & retains Draft warning
    const termsHtml = await (await fetch(`${base}/terms`)).text();
    assert.match(termsHtml, /billingMode:\s*disabled/i);
    assert.match(termsHtml, /Draft for Qualified Legal/i);
    assert.match(termsHtml, /synthetic\/test data only/i);

    // Register synthetic user and confirm exact Free Starter limits & India GST template order
    const reg = await fetch(`${base}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ full_name: 'Synth', workspace_name: 'Synth Co', email: 'synth@example.com', password: 'strongpassword123' })
    });
    const cookie = (reg.headers.get('set-cookie') || '').split(';')[0];
    const meJson = await (await fetch(`${base}/api/auth/me`, { headers: { Cookie: cookie } })).json();
    assert.equal(meJson.usage.planLimits.maxActivePackets, 3);
    assert.equal(meJson.usage.planLimits.maxFileBytes, 5 * 1024 * 1024);
    assert.equal(meJson.usage.planLimits.allowPinLock, false);
    assert.equal(meJson.usage.planLimits.allowAutoReminders, false);
    assert.equal(meJson.system.billingMode, 'disabled');

    const tplJson = await (await fetch(`${base}/api/templates`, { headers: { Cookie: cookie } })).json();
    assert.equal(tplJson.templates[0].id, 'tpl_india_gst_monthly', 'India GST template must be primary first preset');
  } finally {
    app.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Production copy consistency v1.2.7: /for/bookkeepers limits, no paid offer, synthetic notice before CTA', () => {
  const bkHtml = fs.readFileSync(path.join(PUBLIC_DIR, 'seo-bookkeepers.html'), 'utf8');
  assert.doesNotMatch(bkHtml, /Zero Seasonal Lockouts|emergency upgrade|\$29\/mo|unlimited active client packets/i);
  assert.match(bkHtml, /3 active packets/i);
  assert.match(bkHtml, /5 MB/i);
  assert.match(bkHtml, /planned and unavailable during beta/i);
  const noticeIdx = bkHtml.search(/synthetic\/test data only/i);
  const ctaIdx = bkHtml.indexOf('data-cta="bk_hero_start"');
  assert.ok(noticeIdx > -1 && ctaIdx > -1 && noticeIdx < ctaIdx, 'Synthetic/test data notice must appear before bk_hero_start CTA');
});
