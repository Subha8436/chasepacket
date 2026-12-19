function esc(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const state = {
  csrfToken: '',
  user: null,
  workspace: null,
  usage: null,
  templates: [],
  packets: [],
  clients: []
};

const alertEl = document.getElementById('app-alert');
function showAlert(msg, type = 'error') {
  alertEl.className = `alert alert-${type}`;
  alertEl.textContent = msg;
  alertEl.classList.remove('hidden');
}
function clearAlert() {
  alertEl.classList.add('hidden');
}

async function apiFetch(url, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (options.body && typeof options.body === 'string' && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.method && !['GET', 'HEAD'].includes(options.method.toUpperCase()) && state.csrfToken) {
    headers['X-CSRF-Token'] = state.csrfToken;
  }
  const resp = await fetch(url, { ...options, headers });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(data.error || `Request failed (${resp.status})`);
  }
  return data;
}

function setAuthTab(mode) {
  const isReg = mode === 'register';
  document.getElementById('tab-login').classList.toggle('active', !isReg);
  document.getElementById('tab-register').classList.toggle('active', isReg);
  document.getElementById('login-form').classList.toggle('hidden', isReg);
  document.getElementById('register-form').classList.toggle('hidden', !isReg);
}

document.getElementById('tab-login').addEventListener('click', () => setAuthTab('login'));
document.getElementById('tab-register').addEventListener('click', () => setAuthTab('register'));

document.getElementById('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  clearAlert();
  try {
    await apiFetch('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: document.getElementById('login-email').value,
        password: document.getElementById('login-password').value
      })
    });
    await bootstrap();
  } catch (err) {
    showAlert(err.message);
  }
});

document.getElementById('register-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  clearAlert();
  try {
    await apiFetch('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        full_name: document.getElementById('reg-name').value,
        workspace_name: document.getElementById('reg-ws').value,
        email: document.getElementById('reg-email').value,
        password: document.getElementById('reg-password').value
      })
    });
    showAlert('Workspace created! Welcome to ChasePacket.', 'success');
    await bootstrap();
  } catch (err) {
    showAlert(err.message);
  }
});

document.getElementById('btn-logout').addEventListener('click', async () => {
  try {
    await apiFetch('/api/auth/logout', { method: 'POST', body: '{}' });
  } catch {}
  state.user = null;
  state.csrfToken = '';
  renderUnauthed();
});

function renderUnauthed() {
  document.getElementById('auth-view').classList.remove('hidden');
  document.getElementById('dashboard-view').classList.add('hidden');
  document.getElementById('nav-authed').classList.add('hidden');
  document.getElementById('nav-unauthed').classList.remove('hidden');
  document.getElementById('nav-ws-name').textContent = 'ChasePacket';
  const params = new URLSearchParams(window.location.search);
  setAuthTab(params.get('mode') === 'register' ? 'register' : 'login');
}

function switchTab(tabName) {
  document.querySelectorAll('#dashboard-view .tab-btn[data-tab]').forEach((btn) => {
    btn.classList.toggle('active', btn.getAttribute('data-tab') === tabName);
  });
  ['packets', 'templates', 'clients', 'reminders', 'analytics', 'settings'].forEach((name) => {
    document.getElementById(`panel-${name}`).classList.toggle('hidden', name !== tabName);
  });
  if (tabName === 'reminders') loadReminders();
  if (tabName === 'analytics') loadAnalytics();
  if (tabName === 'settings') loadBillingStatus();
}

document.querySelectorAll('#dashboard-view .tab-btn[data-tab]').forEach((btn) => {
  btn.addEventListener('click', () => switchTab(btn.getAttribute('data-tab')));
});

function renderHeaderAndOnboarding() {
  document.getElementById('auth-view').classList.add('hidden');
  document.getElementById('dashboard-view').classList.remove('hidden');
  document.getElementById('nav-authed').classList.remove('hidden');
  document.getElementById('nav-unauthed').classList.add('hidden');

  document.getElementById('nav-ws-name').textContent = state.workspace.name;
  document.getElementById('nav-plan-badge').textContent = state.workspace.plan;
  const maxP = state.usage.maxActivePackets;
  document.getElementById('nav-usage').textContent = maxP
    ? `${state.usage.activePackets}/${maxP} active packets`
    : `${state.usage.activePackets} active (Unlimited)`;

  document.getElementById('set-ws-name').value = state.workspace.name;
  document.getElementById('set-ws-color').value = state.workspace.brand_color || '#0D9488';
  document.getElementById('plan-summary').textContent = `Current Plan: ${state.usage.planLimits.name} ($${state.usage.planLimits.monthlyPriceUsd}/mo). Active packets: ${state.usage.activePackets}${maxP ? ` of ${maxP}` : ' (unlimited)'}.`;

  const banner = document.getElementById('onboarding-banner');
  if (state.packets.length === 0) {
    banner.classList.remove('hidden');
    document.getElementById('onboarding-steps-text').textContent = '1. Create your first packet from a template  2. Copy its password-free magic link  3. Watch client items arrive for 1-click review.';
  } else {
    banner.classList.add('hidden');
  }

  const emailBanner = document.getElementById('email-mode-banner');
  const sendNowLabel = document.getElementById('cp-send-now-label');
  const isManualEmail = !state.system || state.system.emailProvider === 'outbox_audit_mode';
  if (emailBanner) emailBanner.classList.toggle('hidden', !isManualEmail);
  if (sendNowLabel) {
    sendNowLabel.textContent = isManualEmail
      ? 'Log initial invite message in Reminder Outbox (manual sharing — automated email is currently off)'
      : 'Send initial invite email immediately';
  }
}

function buildShareText(packet, portalUrl) {
  const pending = (packet.items || []).filter((i) => i.status === 'pending' || i.status === 'needs_revision');
  const listLine = pending.length ? `\nRemaining items (${pending.length}): ${pending.slice(0, 5).map((i) => i.title).join(', ')}` : '';
  return `Hi ${packet.client?.name || 'there'},\n\nPlease upload the requested details for "${packet.title}"${packet.due_date ? ` (due ${packet.due_date})` : ''} using this secure, password-free link:\n${portalUrl}${listLine}\n\nNo account or password required.`;
}

async function copyTextReliable(text) {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {}
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;left:-9999px;top:0;';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

function renderPackets() {
  const listEl = document.getElementById('packets-list');
  if (state.packets.length === 0) {
    listEl.innerHTML = `<div class="card muted">No packets matching this filter. Click <strong>+ Create Packet</strong> to send a zero-login client checklist.</div>`;
    return;
  }
  listEl.innerHTML = state.packets.map((p) => {
    const portalUrl = `${window.location.origin}/p/${p.portal_token}`;
    return `
      <div class="card">
        <div class="flex-between" style="margin-bottom: 8px;">
          <div>
            <strong>${esc(p.title)}</strong>
            <div class="small muted">${esc(p.client?.name || '')} (${esc(p.client?.email || '')})${p.due_date ? ` &bull; Due ${esc(p.due_date)}` : ''}${p.has_pin ? ' &bull; PIN Locked' : ''}</div>
          </div>
          <div class="flex-gap">
            <span class="badge badge-${esc(p.status)}">${esc(p.status.replace('_', ' '))}</span>
            <button type="button" class="btn btn-secondary btn-sm copy-link-btn" data-url="${esc(portalUrl)}">Copy Portal Link</button>
            <button type="button" class="btn btn-primary btn-sm open-detail-btn" data-id="${esc(p.id)}">Review (${p.progress.submittedOrApproved}/${p.progress.total})</button>
          </div>
        </div>
        <div class="progress-track"><div class="progress-fill" style="width:${p.progress.pct}%;"></div></div>
      </div>
    `;
  }).join('');

  listEl.querySelectorAll('.copy-link-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const url = btn.getAttribute('data-url');
      const ok = await copyTextReliable(url);
      showAlert(ok ? `Copied portal link: ${url}` : `Copy manually: ${url}`, ok ? 'success' : 'info');
    });
  });

  listEl.querySelectorAll('.open-detail-btn').forEach((btn) => {
    btn.addEventListener('click', () => openPacketDetail(btn.getAttribute('data-id')));
  });
}

function renderTemplates() {
  const tplSelect = document.getElementById('cp-template');
  tplSelect.innerHTML = `<option value="">Custom checklist</option>` +
    state.templates.map((t) => `<option value="${esc(t.id)}">${esc(t.name)} (${esc(t.category)})</option>`).join('');

  const listEl = document.getElementById('templates-list');
  listEl.innerHTML = state.templates.map((t) => `
    <div class="card">
      <div class="flex-between" style="margin-bottom: 6px;">
        <span class="badge badge-teal">${esc(t.category)}</span>
        <span class="small muted">${t.items.length} items</span>
      </div>
      <h3 style="margin: 6px 0;">${esc(t.name)}</h3>
      <p class="small muted">${esc(t.description || 'Reusable checklist template')}</p>
      <div class="flex-gap">
        <button type="button" class="btn btn-secondary btn-sm use-tpl-btn" data-id="${esc(t.id)}">Use Template</button>
        ${!t.is_preset ? `<button type="button" class="btn btn-danger-outline btn-sm del-tpl-btn" data-id="${esc(t.id)}">Delete</button>` : ''}
      </div>
    </div>
  `).join('');

  listEl.querySelectorAll('.use-tpl-btn').forEach((btn) => {
    btn.addEventListener('click', () => openCreateModal(btn.getAttribute('data-id')));
  });
  listEl.querySelectorAll('.del-tpl-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        await apiFetch(`/api/templates/${btn.getAttribute('data-id')}`, { method: 'DELETE', body: '{}' });
        showAlert('Custom template deleted.', 'info');
        await refreshDashboardData();
      } catch (err) {
        showAlert(err.message);
      }
    });
  });
}

function renderClients() {
  const cliSelect = document.getElementById('cp-client-select');
  if (cliSelect) {
    cliSelect.innerHTML = `<option value="">New client (enter details below)</option>` +
      state.clients.map((c) => `<option value="${esc(c.id)}">${esc(c.name)} (${esc(c.email)})</option>`).join('');
  }

  const el = document.getElementById('clients-list');
  if (state.clients.length === 0) {
    el.innerHTML = `<div class="small muted">No clients added yet.</div>`;
    return;
  }
  el.innerHTML = state.clients.map((c) => `
    <div style="padding: 8px 10px; border: 1px solid var(--border); border-radius: 8px;" class="flex-between">
      <div>
        <div style="font-weight: 600;">${esc(c.name)}</div>
        <div class="small muted">${esc(c.email)}${c.company ? ` &bull; ${esc(c.company)}` : ''}</div>
      </div>
      <span class="badge badge-pending">${c.packet_count} packets</span>
    </div>
  `).join('');
}

async function loadReminders() {
  try {
    const data = await apiFetch('/api/reminders');
    const wrap = document.getElementById('reminders-list');
    if (data.reminders.length === 0) {
      wrap.innerHTML = `<div class="muted small">No reminders dispatched yet.</div>`;
      return;
    }
    wrap.innerHTML = `
      <table>
        <thead><tr><th>Time</th><th>Packet</th><th>Recipient</th><th>Trigger</th><th>Status</th></tr></thead>
        <tbody>
          ${data.reminders.map((r) => `
            <tr>
              <td class="small">${esc(r.created_at.slice(0, 16).replace('T', ' '))}</td>
              <td>${esc(r.packet_title)}</td>
              <td class="small">${esc(r.recipient_email)}</td>
              <td class="small">${esc(r.triggered_by)}</td>
              <td><span class="badge ${r.delivery_status === 'sent' ? 'badge-approved' : 'badge-pending'}">${esc(r.delivery_status)}</span></td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;
  } catch (err) {
    showAlert(err.message);
  }
}

async function loadAnalytics() {
  try {
    const { analytics } = await apiFetch('/api/analytics/summary');
    const p = analytics.packets;
    document.getElementById('analytics-grid').innerHTML = `
      <div class="card"><div class="small muted">Total Packets</div><div style="font-size:1.75rem;font-weight:800;">${p.total}</div></div>
      <div class="card"><div class="small muted">Completion Rate</div><div style="font-size:1.75rem;font-weight:800;">${p.completionRatePct}%</div></div>
      <div class="card"><div class="small muted">Reminders Logged</div><div style="font-size:1.75rem;font-weight:800;">${analytics.remindersSentOrLogged}</div></div>
      <div class="card"><div class="small muted">Tracked Paid Deposits</div><div style="font-size:1.75rem;font-weight:800;">$${(p.trackedPaidCents / 100).toFixed(0)}</div></div>
    `;

    const expEl = document.getElementById('expiring-list');
    expEl.innerHTML = analytics.expiringDocuments.length
      ? analytics.expiringDocuments.map((d) => `<div><strong>${esc(d.expires_on)}</strong> — ${esc(d.title)} (${esc(d.client_name)})</div>`).join('')
      : 'No expiring documents tracked yet.';

    const evEntries = Object.entries(analytics.events || {});
    document.getElementById('events-list').innerHTML = evEntries.length
      ? evEntries.map(([k, v]) => `<div><strong>${esc(k)}:</strong> ${v}</div>`).join('')
      : 'No workspace events yet.';

    const pubEntries = Object.entries(analytics.publicFunnel || {});
    const liveMrr = analytics.businessActuals?.actualLiveMrrUsd || 0;
    const liveTx = analytics.businessActuals?.liveSucceededTransactions || 0;
    document.getElementById('public-funnel-list').innerHTML =
      `<div><strong>Actual Live MRR:</strong> $${liveMrr} (${liveTx} live tx)</div>` +
      (pubEntries.length ? pubEntries.map(([k, v]) => `<div><strong>${esc(k)}:</strong> ${v}</div>`).join('') : '<div>No public visits yet.</div>');
  } catch (err) {
    showAlert(err.message);
  }
}

async function loadBillingStatus() {
  try {
    const data = await apiFetch('/api/billing/status');
    const el = document.getElementById('billing-tx-list');
    const header = `<div>Mode: <strong>${esc(data.billingMode)}</strong> &bull; Status: <strong>${esc(data.subscription_status || 'free')}</strong></div>`;
    if (!data.transactions || data.transactions.length === 0) {
      el.innerHTML = `${header}<div>No subscription transactions recorded yet.</div>`;
      return;
    }
    el.innerHTML = header + data.transactions.map((t) =>
      `<div>${esc(t.created_at.slice(0, 10))} &bull; ${esc(t.plan)} &bull; ${esc(t.status)} (${(t.amount_cents / 100).toFixed(2)} ${esc(t.currency)})${t.is_sandbox ? ' [SANDBOX]' : ''}</div>`
    ).join('');
  } catch (err) {
    showAlert(err.message);
  }
}

document.querySelectorAll('.checkout-btn').forEach((btn) => {
  btn.addEventListener('click', async () => {
    try {
      const plan = btn.getAttribute('data-plan');
      const res = await apiFetch('/api/billing/checkout', {
        method: 'POST',
        body: JSON.stringify({ plan })
      });
      if (res.checkoutUrl) {
        window.location.href = res.checkoutUrl;
      }
    } catch (err) {
      showAlert(err.message);
    }
  });
});

document.getElementById('btn-load-demo').addEventListener('click', async () => {
  try {
    await apiFetch('/api/packets/demo', { method: 'POST', body: '{}' });
    showAlert('Sample demo packet loaded! Click Review or Copy Portal Link to test.', 'success');
    await refreshDashboardData();
  } catch (err) {
    showAlert(err.message);
  }
});

function addChecklistRow(item = { title: '', instructions: '', item_type: 'file', required: true }) {
  const container = document.getElementById('cp-items-container');
  const row = document.createElement('div');
  row.style.cssText = 'border:1px solid var(--border); padding:10px; border-radius:8px; display:grid; gap:8px;';
  row.innerHTML = `
    <div class="flex-gap">
      <input type="text" class="item-title" placeholder="Item title (e.g. Signed W-9)" value="${esc(item.title)}" required style="flex:2; min-width:160px; padding:7px 10px; border:1px solid #cbd5e1; border-radius:7px;" />
      <select class="item-type" style="flex:1; min-width:130px; padding:7px 10px; border:1px solid #cbd5e1; border-radius:7px;">
        <option value="file" ${item.item_type === 'file' ? 'selected' : ''}>File Upload</option>
        <option value="expiring_doc" ${item.item_type === 'expiring_doc' ? 'selected' : ''}>Expiring Doc + Date</option>
        <option value="text" ${item.item_type === 'text' ? 'selected' : ''}>Text Answer</option>
        <option value="signoff" ${item.item_type === 'signoff' ? 'selected' : ''}>Typed Sign-Off</option>
      </select>
      <label class="small flex-gap"><input type="checkbox" class="item-required" ${item.required === false ? '' : 'checked'} />Req</label>
      <button type="button" class="btn btn-danger-outline btn-sm remove-item-btn">Remove</button>
    </div>
    <input type="text" class="item-inst" placeholder="Instructions for client (optional)" value="${esc(item.instructions || '')}" style="padding:7px 10px; border:1px solid #cbd5e1; border-radius:7px;" />
  `;
  row.querySelector('.remove-item-btn').addEventListener('click', () => {
    if (container.children.length > 1) row.remove();
  });
  container.appendChild(row);
}

function resetCreateModalFields() {
  document.getElementById('cp-title').value = '';
  document.getElementById('cp-due').value = '';
  document.getElementById('cp-client-select').value = '';
  document.getElementById('cp-client-name').value = '';
  document.getElementById('cp-client-email').value = '';
  document.getElementById('cp-pin').value = '';
  document.getElementById('cp-pay-url').value = '';
  document.getElementById('cp-pay-amount').value = '';
  document.getElementById('cp-scope').value = '';
  document.getElementById('cp-send-now').checked = true;
}

function openCreateModal(templateId = '') {
  clearAlert();
  resetCreateModalFields();
  document.getElementById('cp-items-container').innerHTML = '';
  document.getElementById('cp-template').value = templateId;
  if (templateId) {
    const tpl = state.templates.find((t) => t.id === templateId);
    if (tpl) {
      document.getElementById('cp-title').value = tpl.name;
      tpl.items.forEach((it) => addChecklistRow(it));
    }
  } else {
    addChecklistRow({ title: 'Required Document / File', item_type: 'file', required: true });
  }
  document.getElementById('create-modal').classList.remove('hidden');
}

document.getElementById('cp-client-select').addEventListener('change', (e) => {
  const cli = state.clients.find((c) => c.id === e.target.value);
  if (cli) {
    document.getElementById('cp-client-name').value = cli.name;
    document.getElementById('cp-client-email').value = cli.email;
  }
});

document.getElementById('cp-template').addEventListener('change', (e) => {
  const tpl = state.templates.find((t) => t.id === e.target.value);
  document.getElementById('cp-items-container').innerHTML = '';
  if (tpl) {
    if (!document.getElementById('cp-title').value) document.getElementById('cp-title').value = tpl.name;
    tpl.items.forEach((it) => addChecklistRow(it));
  } else {
    addChecklistRow({ title: 'Required Document / File', item_type: 'file', required: true });
  }
});

document.getElementById('btn-add-item').addEventListener('click', () => addChecklistRow());
document.getElementById('btn-new-packet-top').addEventListener('click', () => openCreateModal());
document.getElementById('btn-new-packet-main').addEventListener('click', () => openCreateModal());
document.getElementById('btn-onboarding-create').addEventListener('click', () => openCreateModal('tpl_bookkeeping_monthly'));
document.getElementById('close-create-modal').addEventListener('click', () => document.getElementById('create-modal').classList.add('hidden'));

document.getElementById('create-packet-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  clearAlert();
  const items = [...document.getElementById('cp-items-container').children].map((row) => ({
    title: row.querySelector('.item-title').value.trim(),
    item_type: row.querySelector('.item-type').value,
    instructions: row.querySelector('.item-inst').value.trim(),
    required: row.querySelector('.item-required').checked
  }));
  const dollars = parseFloat(document.getElementById('cp-pay-amount').value || '0');
  const paymentAmountCents = Number.isFinite(dollars) && dollars > 0 ? Math.round(dollars * 100) : 0;

  try {
    const res = await apiFetch('/api/packets', {
      method: 'POST',
      body: JSON.stringify({
        title: document.getElementById('cp-title').value,
        client_id: document.getElementById('cp-client-select').value || undefined,
        client_name: document.getElementById('cp-client-name').value,
        client_email: document.getElementById('cp-client-email').value,
        due_date: document.getElementById('cp-due').value || null,
        pin: document.getElementById('cp-pin').value.trim() || undefined,
        payment_url: document.getElementById('cp-pay-url').value.trim() || '',
        payment_amount_cents: paymentAmountCents,
        scope_summary: document.getElementById('cp-scope').value.trim(),
        send_initial_reminder: document.getElementById('cp-send-now').checked,
        items
      })
    });
    document.getElementById('create-modal').classList.add('hidden');
    showAlert(`Packet created! Portal URL: ${window.location.origin}/p/${res.packet.portal_token}`, 'success');
    await refreshDashboardData();
  } catch (err) {
    showAlert(err.message);
  }
});

async function openPacketDetail(packetId) {
  try {
    const { packet } = await apiFetch(`/api/packets/${packetId}`);
    const portalUrl = `${window.location.origin}/p/${packet.portal_token}`;
    document.getElementById('dm-title').textContent = packet.title;

    const paymentLine = packet.payment_status !== 'none'
      ? `<div>Payment: <strong>${esc(packet.payment_status)}</strong>${packet.payment_amount_cents ? ` ($${(packet.payment_amount_cents / 100).toFixed(2)})` : ''}${packet.payment_reference ? ` &bull; Ref: ${esc(packet.payment_reference)}` : ''}</div>`
      : '';

    const shareMsg = buildShareText(packet, portalUrl);
    const waHref = `https://wa.me/?text=${encodeURIComponent(shareMsg)}`;
    const mailHref = `mailto:${encodeURIComponent(packet.client?.email || '')}?subject=${encodeURIComponent(`Documents needed: ${packet.title}`)}&body=${encodeURIComponent(shareMsg)}`;
    const isManualEmail = !state.system || state.system.emailProvider === 'outbox_audit_mode';

    const bodyEl = document.getElementById('dm-body');
    bodyEl.innerHTML = `
      <div class="alert alert-info">
        <div><strong>Password-Free Client Link:</strong> <a href="${esc(portalUrl)}" target="_blank" rel="noopener">${esc(portalUrl)}</a></div>
        <div class="small">Client: ${esc(packet.client?.name)} (${esc(packet.client?.email)}) &bull; Progress: ${packet.progress.approved}/${packet.progress.total} approved</div>
        ${packet.due_date ? `<div class="small">Due: <strong>${esc(packet.due_date)}</strong>${packet.next_reminder_at ? ` &bull; Next auto-nudge: ${esc(packet.next_reminder_at.slice(0, 10))}` : ''}</div>` : ''}
        ${paymentLine}
      </div>
      ${isManualEmail ? `<div class="alert alert-warn small"><strong>Manual Sharing Required:</strong> Automated email delivery is off during beta. Copy the link or message below to share via WhatsApp or your own email.</div>` : ''}
      ${packet.scope_summary ? `<div class="small muted" style="margin-bottom:12px; padding:10px; background:#f8fafc; border-radius:8px;"><strong>Scope:</strong> ${esc(packet.scope_summary)}</div>` : ''}
      <div class="flex-gap" style="margin-bottom: 14px;">
        <button type="button" class="btn btn-primary btn-sm" id="dm-copy-link-btn">Copy Portal Link</button>
        <button type="button" class="btn btn-secondary btn-sm" id="dm-copy-msg-btn">Copy Share Message</button>
        <a class="btn btn-secondary btn-sm" href="${esc(waHref)}" target="_blank" rel="noopener">Share on WhatsApp</a>
        <a class="btn btn-secondary btn-sm" href="${esc(mailHref)}">Open in Email</a>
        <button type="button" class="btn btn-secondary btn-sm" id="dm-nudge-btn">${isManualEmail ? 'Log Reminder' : 'Send Nudge Now'}</button>
        ${packet.status !== 'archived' ? `<button type="button" class="btn btn-danger-outline btn-sm" id="dm-archive-btn">Archive Packet</button>` : ''}
      </div>
      <div id="dm-feedback" class="alert alert-success small hidden" role="status"></div>
      <div style="display: grid; gap: 10px;">
        ${packet.items.map((it) => `
          <div style="border:1px solid var(--border); border-radius:9px; padding:12px;">
            <div class="flex-between" style="margin-bottom: 6px;">
              <strong>${esc(it.title)}</strong>
              <span class="badge badge-${esc(it.status)}">${esc(it.status.replace('_', ' '))}</span>
            </div>
            ${it.response_text ? `<div class="small" style="margin-bottom:6px;">Response: <strong>${esc(it.response_text)}</strong></div>` : ''}
            ${it.expires_on ? `<div class="small muted">Expires on: <strong>${esc(it.expires_on)}</strong></div>` : ''}
            ${it.file_id ? `<div class="small" style="margin-bottom:8px;"><a href="/api/files/${esc(it.file_id)}/download">Download ${esc(it.file_name)}</a></div>` : ''}
            ${it.reviewer_note ? `<div class="small" style="color:var(--amber);">Note: ${esc(it.reviewer_note)}</div>` : ''}
            <div class="flex-gap" style="margin-top: 8px;">
              ${it.status !== 'approved' ? `<button type="button" class="btn btn-primary btn-sm dm-approve-btn" data-item="${esc(it.id)}">Approve</button>` : ''}
              <button type="button" class="btn btn-secondary btn-sm dm-revise-toggle" data-item="${esc(it.id)}">Request Revision</button>
            </div>
            <form class="dm-revise-form hidden" data-item="${esc(it.id)}" style="margin-top:8px;">
              <div class="flex-gap">
                <input type="text" class="dm-revise-note" placeholder="Explain what the client should update..." required style="flex:1; min-width:180px; padding:6px 10px; border:1px solid #cbd5e1; border-radius:7px;" />
                <button type="submit" class="btn btn-secondary btn-sm">Send Revision Note</button>
              </div>
            </form>
          </div>
        `).join('')}
      </div>
      ${packet.reminders && packet.reminders.length ? `
        <div style="margin-top: 16px;">
          <strong class="small">Recent Packet Reminders (${packet.reminders.length})</strong>
          <div class="small muted">${packet.reminders.slice(0, 5).map((r) => `<div>${esc(r.created_at.slice(0, 16).replace('T', ' '))} &bull; ${esc(r.triggered_by)} &bull; ${esc(r.delivery_status)}</div>`).join('')}</div>
        </div>
      ` : ''}
    `;

    const showModalFeedback = (msg, type = 'success') => {
      const fb = document.getElementById('dm-feedback');
      if (!fb) return showAlert(msg, type);
      fb.className = `alert alert-${type} small`;
      fb.textContent = msg;
      fb.classList.remove('hidden');
    };

    document.getElementById('dm-copy-link-btn').addEventListener('click', async () => {
      const ok = await copyTextReliable(portalUrl);
      showModalFeedback(ok ? 'Portal link copied! Paste it in WhatsApp, SMS, or email.' : `Copy manually: ${portalUrl}`, ok ? 'success' : 'info');
    });

    document.getElementById('dm-copy-msg-btn').addEventListener('click', async () => {
      const ok = await copyTextReliable(shareMsg);
      showModalFeedback(ok ? 'Ready-to-send client message copied (includes portal link).' : 'Could not auto-copy; please tap and hold the link above.', ok ? 'success' : 'info');
    });

    document.getElementById('dm-nudge-btn').addEventListener('click', async () => {
      try {
        const res = await apiFetch(`/api/packets/${packet.id}/remind`, { method: 'POST', body: '{}' });
        await openPacketDetail(packet.id);
        showModalFeedback(`Reminder logged (${res.reminder.delivery_status}) for ${res.reminder.recipient_email}.`, 'success');
      } catch (err) {
        showModalFeedback(err.message, 'error');
      }
    });

    const archBtn = document.getElementById('dm-archive-btn');
    if (archBtn) {
      archBtn.addEventListener('click', async () => {
        try {
          await apiFetch(`/api/packets/${packet.id}`, { method: 'PATCH', body: JSON.stringify({ status: 'archived' }) });
          document.getElementById('detail-modal').classList.add('hidden');
          await refreshDashboardData();
        } catch (err) {
          showAlert(err.message);
        }
      });
    }

    bodyEl.querySelectorAll('.dm-approve-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await apiFetch(`/api/packets/${packet.id}/items/${btn.getAttribute('data-item')}/review`, {
            method: 'POST',
            body: JSON.stringify({ decision: 'approved' })
          });
          await openPacketDetail(packet.id);
          await refreshDashboardData();
        } catch (err) {
          showAlert(err.message);
        }
      });
    });

    bodyEl.querySelectorAll('.dm-revise-toggle').forEach((btn) => {
      btn.addEventListener('click', () => {
        const itemId = btn.getAttribute('data-item');
        const form = bodyEl.querySelector(`.dm-revise-form[data-item="${itemId}"]`);
        if (form) form.classList.toggle('hidden');
      });
    });

    bodyEl.querySelectorAll('.dm-revise-form').forEach((form) => {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
          const itemId = form.getAttribute('data-item');
          const note = form.querySelector('.dm-revise-note').value.trim();
          await apiFetch(`/api/packets/${packet.id}/items/${itemId}/review`, {
            method: 'POST',
            body: JSON.stringify({ decision: 'needs_revision', note })
          });
          await openPacketDetail(packet.id);
          await refreshDashboardData();
        } catch (err) {
          showAlert(err.message);
        }
      });
    });

    document.getElementById('detail-modal').classList.remove('hidden');
  } catch (err) {
    showAlert(err.message);
  }
}

document.getElementById('close-detail-modal').addEventListener('click', () => document.getElementById('detail-modal').classList.add('hidden'));

document.getElementById('filter-status').addEventListener('change', async (e) => {
  try {
    const status = e.target.value;
    const data = await apiFetch(`/api/packets${status ? `?status=${encodeURIComponent(status)}` : ''}`);
    state.packets = data.packets;
    renderPackets();
  } catch (err) {
    showAlert(err.message);
  }
});

document.getElementById('custom-template-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    await apiFetch('/api/templates', {
      method: 'POST',
      body: JSON.stringify({
        name: document.getElementById('tpl-name').value.trim(),
        category: document.getElementById('tpl-category').value.trim(),
        items: [{ title: document.getElementById('tpl-item-title').value.trim(), item_type: 'file', required: true }]
      })
    });
    e.target.reset();
    showAlert('Custom template saved.', 'success');
    await refreshDashboardData();
  } catch (err) {
    showAlert(err.message);
  }
});

document.getElementById('client-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    await apiFetch('/api/clients', {
      method: 'POST',
      body: JSON.stringify({
        name: document.getElementById('cli-name').value,
        email: document.getElementById('cli-email').value,
        company: document.getElementById('cli-company').value
      })
    });
    e.target.reset();
    showAlert('Client saved.', 'success');
    await refreshDashboardData();
  } catch (err) {
    showAlert(err.message);
  }
});

document.getElementById('btn-run-reminders').addEventListener('click', async () => {
  try {
    const res = await apiFetch('/api/reminders/run', { method: 'POST', body: '{}' });
    showAlert(`Processed ${res.processedCount} due reminder(s).`, 'success');
    await loadReminders();
  } catch (err) {
    showAlert(err.message);
  }
});

document.getElementById('ws-settings-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    const res = await apiFetch('/api/workspace', {
      method: 'PATCH',
      body: JSON.stringify({
        name: document.getElementById('set-ws-name').value,
        brand_color: document.getElementById('set-ws-color').value
      })
    });
    state.workspace = res.workspace;
    renderHeaderAndOnboarding();
    showAlert('Workspace settings saved.', 'success');
  } catch (err) {
    showAlert(err.message);
  }
});

document.getElementById('btn-delete-ws').addEventListener('click', async () => {
  if (!window.confirm('Permanently delete your workspace, all packets, and all uploaded files? This cannot be undone.')) return;
  try {
    await apiFetch('/api/workspace', { method: 'DELETE', body: '{}' });
    renderUnauthed();
    showAlert('Workspace permanently deleted.', 'info');
  } catch (err) {
    showAlert(err.message);
  }
});

async function refreshDashboardData() {
  const [meData, pktData, tplData, cliData] = await Promise.all([
    apiFetch('/api/auth/me'),
    apiFetch('/api/packets'),
    apiFetch('/api/templates'),
    apiFetch('/api/clients')
  ]);
  state.csrfToken = meData.csrfToken;
  state.user = meData.user;
  state.workspace = meData.workspace;
  state.usage = meData.usage;
  state.system = meData.system || null;
  state.packets = pktData.packets;
  state.templates = tplData.templates;
  state.clients = cliData.clients;

  renderHeaderAndOnboarding();
  renderPackets();
  renderTemplates();
  renderClients();
}

async function bootstrap() {
  try {
    await refreshDashboardData();
  } catch {
    renderUnauthed();
  }
}

bootstrap();
