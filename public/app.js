const UI = window.ChaseUI;
const esc = UI.esc;

const state = {
  csrfToken: '',
  user: null,
  workspace: null,
  usage: null,
  system: null,
  templates: [],
  packets: [],
  clients: [],
  highlightPacketId: ''
};

const alertEl = document.getElementById('app-alert');
function showAlert(msg, type = 'error', opts = {}) {
  const prefix = { success: '✓', error: '✕', warn: '!', info: 'i' }[type] || 'i';
  alertEl.className = `alert alert-${type}`;
  alertEl.setAttribute('role', type === 'error' ? 'alert' : 'status');
  alertEl.textContent = `${prefix} ${msg}`;
  alertEl.classList.remove('hidden');
  if (opts.toast !== false) {
    UI.toast(msg, type, { actionLabel: opts.actionLabel || '', onAction: opts.onAction || null });
  }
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
  try {
    return await UI.httpRequest(url, { ...options, headers });
  } catch (err) {
    if (err.status === 401 && !url.includes('/api/auth/login') && !url.includes('/api/auth/register') && state.user) {
      state.user = null;
      state.csrfToken = '';
      renderUnauthed();
      UI.toast('Your session expired. Please sign in again.', 'warn', { durationMs: 6000 });
    }
    throw err;
  }
}

function setAuthTab(mode) {
  const isReg = mode === 'register';
  const loginTab = document.getElementById('tab-login');
  const regTab = document.getElementById('tab-register');
  loginTab.classList.toggle('active', !isReg);
  loginTab.setAttribute('aria-selected', String(!isReg));
  regTab.classList.toggle('active', isReg);
  regTab.setAttribute('aria-selected', String(isReg));
  document.getElementById('login-form').classList.toggle('hidden', isReg);
  document.getElementById('register-form').classList.toggle('hidden', !isReg);
  UI.clearFormErrors(document.getElementById('login-form'));
  UI.clearFormErrors(document.getElementById('register-form'));
  clearAlert();
}

document.getElementById('tab-login').addEventListener('click', () => setAuthTab('login'));
document.getElementById('tab-register').addEventListener('click', () => setAuthTab('register'));

document.getElementById('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  clearAlert();
  const form = e.currentTarget;
  if (!UI.validateForm(form)) return;
  const btn = form.querySelector('button[type="submit"]');
  UI.setButtonState(btn, 'loading', 'Signing in...');
  try {
    await apiFetch('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: document.getElementById('login-email').value.trim(),
        password: document.getElementById('login-password').value
      })
    });
    UI.setButtonState(btn, 'idle');
    UI.toast('Signed in cleanly.', 'success');
    await bootstrap();
  } catch (err) {
    UI.setButtonState(btn, 'error', 'Sign in failed');
    showAlert(err.message, 'error', { toast: false });
    UI.toast(err.message, 'error');
  }
});

document.getElementById('register-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  clearAlert();
  const form = e.currentTarget;
  if (!UI.validateForm(form)) return;
  const btn = form.querySelector('button[type="submit"]');
  UI.setButtonState(btn, 'loading', 'Creating workspace...');
  try {
    const regParams = new URLSearchParams(window.location.search);
    let refTag = (regParams.get('ref') || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 40);
    if (!refTag) {
      try { refTag = (sessionStorage.getItem('cp_ref') || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 40); } catch {}
    }
    await apiFetch('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        full_name: document.getElementById('reg-name').value.trim(),
        workspace_name: document.getElementById('reg-ws').value.trim(),
        email: document.getElementById('reg-email').value.trim(),
        password: document.getElementById('reg-password').value,
        ref: refTag || undefined
      })
    });
    UI.setButtonState(btn, 'idle');
    UI.toast('Workspace created! Welcome to ChasePacket.', 'success');
    await bootstrap();
  } catch (err) {
    UI.setButtonState(btn, 'error', 'Could not register');
    if (err.code === 'EMAIL_EXISTS') {
      UI.setFieldError(document.getElementById('reg-email'), err.message);
    }
    showAlert(err.message, 'error', { toast: false });
    UI.toast(err.message, 'error');
  }
});

document.getElementById('btn-logout').addEventListener('click', async (e) => {
  const btn = e.currentTarget;
  UI.setButtonState(btn, 'loading', 'Signing out...');
  try {
    await apiFetch('/api/auth/logout', { method: 'POST', body: '{}' });
  } catch {}
  UI.setButtonState(btn, 'idle');
  state.user = null;
  state.csrfToken = '';
  renderUnauthed();
  UI.toast('Signed out.', 'info');
});

function renderUnauthed() {
  document.getElementById('load-error-view').classList.add('hidden');
  document.getElementById('auth-view').classList.remove('hidden');
  document.getElementById('dashboard-view').classList.add('hidden');
  document.getElementById('nav-authed').classList.add('hidden');
  document.getElementById('nav-unauthed').classList.remove('hidden');
  document.getElementById('nav-ws-name').textContent = 'ChasePacket';
  const params = new URLSearchParams(window.location.search);
  setAuthTab(params.get('mode') === 'register' ? 'register' : 'login');
}

function renderLoadError(message) {
  document.getElementById('auth-view').classList.add('hidden');
  document.getElementById('dashboard-view').classList.add('hidden');
  document.getElementById('load-error-view').classList.remove('hidden');
  document.getElementById('load-error-text').textContent = message;
}

document.getElementById('btn-retry-bootstrap').addEventListener('click', async (e) => {
  const btn = e.currentTarget;
  UI.setButtonState(btn, 'loading', 'Retrying...');
  await bootstrap();
  UI.setButtonState(btn, 'idle');
});

function switchTab(tabName) {
  document.querySelectorAll('#dashboard-view .tab-btn[data-tab]').forEach((btn) => {
    const active = btn.getAttribute('data-tab') === tabName;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', String(active));
  });
  ['packets', 'templates', 'clients', 'reminders', 'analytics', 'settings'].forEach((name) => {
    const panel = document.getElementById(`panel-${name}`);
    const isTarget = name === tabName;
    panel.classList.toggle('hidden', !isTarget);
    if (isTarget) {
      panel.classList.remove('panel-enter');
      void panel.offsetWidth;
      panel.classList.add('panel-enter');
    }
  });
  if (tabName === 'reminders') loadReminders();
  if (tabName === 'analytics') loadAnalytics();
  if (tabName === 'settings') loadBillingStatus();
}

document.querySelectorAll('#dashboard-view .tab-btn[data-tab]').forEach((btn) => {
  btn.addEventListener('click', () => switchTab(btn.getAttribute('data-tab')));
});

function renderHeaderAndOnboarding() {
  document.getElementById('load-error-view').classList.add('hidden');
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
  document.getElementById('plan-summary').textContent = `Current Plan: ${state.usage.planLimits.name} ($${state.usage.planLimits.monthlyPriceUsd}/mo). Active packets: ${state.usage.activePackets}${maxP ? ` of ${maxP}` : ' (unlimited)'}. Max file: ${Math.round((state.usage.planLimits.maxFileBytes || 5242880) / (1024 * 1024))} MB. PIN lock: ${state.usage.planLimits.allowPinLock ? 'Yes' : 'No (Free)'}. Auto-reminders: ${state.usage.planLimits.allowAutoReminders ? 'Yes' : 'No (Free)'}.`;

  const runRemBtn = document.getElementById('btn-run-reminders');
  if (runRemBtn) {
    const canAutoRemind = Boolean(state.usage.planLimits.allowAutoReminders);
    runRemBtn.disabled = !canAutoRemind;
    runRemBtn.textContent = canAutoRemind ? 'Run Due Auto-Reminders' : 'Auto-Reminders Unavailable on Free';
  }

  const billingDisabled = !state.system || state.system.billingMode === 'disabled';
  const billingNote = document.getElementById('billing-disabled-note');
  if (billingNote) billingNote.classList.toggle('hidden', !billingDisabled);
  document.querySelectorAll('.checkout-btn').forEach((btn) => {
    const planLabel = btn.getAttribute('data-plan');
    if (billingDisabled) {
      btn.disabled = true;
      btn.setAttribute('aria-disabled', 'true');
      btn.textContent = `${planLabel ? planLabel.charAt(0).toUpperCase() + planLabel.slice(1) : 'Plan'} (Unavailable in Beta)`;
    } else {
      btn.disabled = false;
      btn.removeAttribute('aria-disabled');
    }
  });

  const banner = document.getElementById('onboarding-banner');
  if (state.packets.length === 0) {
    banner.classList.remove('hidden');
    document.getElementById('onboarding-steps-text').textContent = '1. Tap Create First Packet (India GST, US Bookkeeping, or Custom)  2. Share via Email or WhatsApp  3. Approve or Request Revision in one tap.';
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
      : 'Send initial invite email immediately (you can also copy or share via WhatsApp)';
  }
  const adminTestCard = document.getElementById('admin-email-test-card');
  if (adminTestCard) {
    // Only show controlled test card when global email is OFF (outbox_audit_mode) to prevent accidental live sends
    adminTestCard.classList.toggle('hidden', !(state.system?.isPlatformAdmin && isManualEmail));
  }
}

function buildShareText(packet, portalUrl) {
  const pending = (packet.items || []).filter((i) => i.status === 'pending' || i.status === 'needs_revision');
  const listLine = pending.length ? `\nRemaining items (${pending.length}): ${pending.slice(0, 5).map((i) => i.title).join(', ')}` : '';
  return `Hi ${packet.client?.name || 'there'},\n\nPlease upload the requested details for "${packet.title}"${packet.due_date ? ` (due ${packet.due_date})` : ''} using this secure, password-free link:\n${portalUrl}${listLine}\n\nNo account or password required.`;
}

function renderPackets() {
  const listEl = document.getElementById('packets-list');
  if (state.packets.length === 0) {
    listEl.innerHTML = `<div class="card empty-state"><strong>No packets matching this filter</strong><p class="small muted" style="margin:6px 0 0;">Click <strong>+ Create Packet</strong> to share a password-free client checklist.</p></div>`;
    return;
  }
  listEl.innerHTML = state.packets.map((p) => {
    const portalUrl = `${window.location.origin}/p/${p.portal_token}`;
    const isHighlight = state.highlightPacketId === p.id;
    return `
      <div class="card card-interactive ${isHighlight ? 'card-highlight' : ''}">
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
        <div class="progress-track" aria-label="Packet progress ${p.progress.pct}%"><div class="progress-fill" style="width:${p.progress.pct}%;"></div></div>
      </div>
    `;
  }).join('');
  state.highlightPacketId = '';

  listEl.querySelectorAll('.copy-link-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const url = btn.getAttribute('data-url');
      const ok = await UI.copyTextReliable(url);
      if (ok) {
        UI.setButtonState(btn, 'success', 'Copied');
        UI.toast('Portal link copied to clipboard.', 'success');
      } else {
        UI.toast(`Copy manually: ${url}`, 'info', { durationMs: 7000 });
      }
    });
  });

  listEl.querySelectorAll('.open-detail-btn').forEach((btn) => {
    btn.addEventListener('click', () => openPacketDetail(btn.getAttribute('data-id'), btn));
  });
}

function renderTemplates() {
  const tplSelect = document.getElementById('cp-template');
  tplSelect.innerHTML = `<option value="">Custom checklist</option>` +
    state.templates.map((t) => `<option value="${esc(t.id)}">${esc(t.name)} (${esc(t.category)})</option>`).join('');

  const listEl = document.getElementById('templates-list');
  listEl.innerHTML = state.templates.map((t) => `
    <div class="card card-interactive">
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
    btn.addEventListener('click', () => openCreateModal(btn.getAttribute('data-id'), btn));
  });
  listEl.querySelectorAll('.del-tpl-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!window.confirm('Delete this custom template?')) return;
      UI.setButtonState(btn, 'loading', 'Deleting...');
      try {
        await apiFetch(`/api/templates/${btn.getAttribute('data-id')}`, { method: 'DELETE', body: '{}' });
        UI.toast('Custom template deleted.', 'success');
        await refreshDashboardData();
      } catch (err) {
        UI.setButtonState(btn, 'error', 'Failed');
        UI.toast(err.message, 'error');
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
    <div style="padding: 10px 12px; border: 1px solid var(--border); border-radius: 8px;" class="flex-between">
      <div>
        <div style="font-weight: 600;">${esc(c.name)}</div>
        <div class="small muted">${esc(c.email)}${c.company ? ` &bull; ${esc(c.company)}` : ''}</div>
      </div>
      <span class="badge badge-pending">${c.packet_count} packets</span>
    </div>
  `).join('');
}

async function loadReminders() {
  const wrap = document.getElementById('reminders-list');
  wrap.innerHTML = `<div class="skeleton"></div>`;
  try {
    const data = await apiFetch('/api/reminders');
    if (data.reminders.length === 0) {
      wrap.innerHTML = `<div class="muted small">No reminders logged yet.</div>`;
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
    wrap.innerHTML = `<div class="alert alert-error" style="margin:0;">${esc(err.message)}</div>`;
    UI.toast(err.message, 'error', { actionLabel: 'Retry', onAction: loadReminders });
  }
}

async function loadAnalytics() {
  const grid = document.getElementById('analytics-grid');
  grid.innerHTML = `<div class="skeleton"></div><div class="skeleton"></div><div class="skeleton"></div><div class="skeleton"></div>`;
  try {
    const { analytics } = await apiFetch('/api/analytics/summary');
    const p = analytics.packets;
    grid.innerHTML = `
      <div class="card"><div class="small muted">Total Packets</div><div style="font-size:1.75rem;font-weight:800;">${p.total}</div></div>
      <div class="card"><div class="small muted">Completion Rate</div><div style="font-size:1.75rem;font-weight:800;">${p.completionRatePct}%</div></div>
      <div class="card"><div class="small muted">Reminders Logged</div><div style="font-size:1.75rem;font-weight:800;">${analytics.remindersSentOrLogged}</div></div>
      <div class="card"><div class="small muted">Client-Reported Payment Refs (Unverified)</div><div style="font-size:1.75rem;font-weight:800;">$${(p.trackedPaidCents / 100).toFixed(0)}</div></div>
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
    const refEntries = Object.entries(analytics.referralSources || {});
    const liveMrr = analytics.businessActuals?.actualLiveMrrUsd || 0;
    const liveTx = analytics.businessActuals?.liveSucceededTransactions || 0;
    const pubCardEl = document.getElementById('public-funnel-list');
    if (pubEntries.length === 0 && refEntries.length === 0 && liveMrr === 0 && liveTx === 0) {
      pubCardEl.innerHTML = `<div class="muted">Platform funnel metrics are restricted to the workspace operator.</div>`;
    } else {
      pubCardEl.innerHTML =
        `<div><strong>Actual Live MRR:</strong> $${liveMrr} (${liveTx} live tx)</div>` +
        (pubEntries.length ? pubEntries.map(([k, v]) => `<div><strong>${esc(k)}:</strong> ${v}</div>`).join('') : '') +
        (refEntries.length ? `<div style="margin-top:8px;"><strong>Referral Sources:</strong></div>` + refEntries.map(([k, v]) => `<div>${esc(k)}: ${v}</div>`).join('') : '');
    }
  } catch (err) {
    grid.innerHTML = `<div class="alert alert-error" style="grid-column:1/-1;margin:0;">${esc(err.message)}</div>`;
    UI.toast(err.message, 'error', { actionLabel: 'Retry', onAction: loadAnalytics });
  }
}

async function loadBillingStatus() {
  const el = document.getElementById('billing-tx-list');
  try {
    const data = await apiFetch('/api/billing/status');
    const header = `<div>Mode: <strong>${esc(data.billingMode)}</strong> &bull; Status: <strong>${esc(data.subscription_status || 'free')}</strong></div>`;
    if (!data.transactions || data.transactions.length === 0) {
      el.innerHTML = `${header}<div>No subscription transactions recorded yet.</div>`;
      return;
    }
    el.innerHTML = header + data.transactions.map((t) =>
      `<div>${esc(t.created_at.slice(0, 10))} &bull; ${esc(t.plan)} &bull; ${esc(t.status)} (${(t.amount_cents / 100).toFixed(2)} ${esc(t.currency)})${t.is_sandbox ? ' [SANDBOX]' : ''}</div>`
    ).join('');
  } catch (err) {
    el.textContent = err.message;
  }
}

document.querySelectorAll('.checkout-btn').forEach((btn) => {
  btn.addEventListener('click', async () => {
    UI.setButtonState(btn, 'loading', 'Opening...');
    try {
      const plan = btn.getAttribute('data-plan');
      const res = await apiFetch('/api/billing/checkout', {
        method: 'POST',
        body: JSON.stringify({ plan })
      });
      if (res.checkoutUrl) {
        window.location.href = res.checkoutUrl;
      } else {
        UI.setButtonState(btn, 'idle');
      }
    } catch (err) {
      UI.setButtonState(btn, 'idle');
      UI.toast(err.message, 'warn', { durationMs: 6000 });
    }
  });
});

document.getElementById('btn-load-demo').addEventListener('click', async (e) => {
  const btn = e.currentTarget;
  UI.setButtonState(btn, 'loading', 'Loading demo...');
  try {
    const res = await apiFetch('/api/packets/demo', { method: 'POST', body: '{}' });
    state.highlightPacketId = res.packet.id;
    UI.setButtonState(btn, 'success', 'Loaded');
    UI.toast('Sample demo packet loaded! Tap Review or Copy Portal Link.', 'success');
    await refreshDashboardData();
  } catch (err) {
    UI.setButtonState(btn, 'error', 'Failed');
    UI.toast(err.message, 'error');
  }
});

function addChecklistRow(item = { title: '', instructions: '', item_type: 'file', required: true }) {
  const container = document.getElementById('cp-items-container');
  const row = document.createElement('div');
  row.style.cssText = 'border:1px solid var(--border); padding:10px; border-radius:8px; display:grid; gap:8px;';
  row.innerHTML = `
    <div class="flex-gap">
      <input type="text" class="item-title" placeholder="Item title (e.g. Monthly Bank Statement PDF)" value="${esc(item.title)}" required style="flex:2; min-width:160px; min-height:42px; padding:8px 10px; border:1px solid #cbd5e1; border-radius:7px;" />
      <select class="item-type" style="flex:1; min-width:130px; min-height:42px; padding:8px 10px; border:1px solid #cbd5e1; border-radius:7px;">
        <option value="file" ${item.item_type === 'file' ? 'selected' : ''}>File Upload</option>
        <option value="expiring_doc" ${item.item_type === 'expiring_doc' ? 'selected' : ''}>Expiring Doc + Date</option>
        <option value="text" ${item.item_type === 'text' ? 'selected' : ''}>Text Answer</option>
        <option value="signoff" ${item.item_type === 'signoff' ? 'selected' : ''}>Typed Sign-Off</option>
      </select>
      <label class="small flex-gap"><input type="checkbox" class="item-required" ${item.required === false ? '' : 'checked'} />Req</label>
      <button type="button" class="btn btn-danger-outline btn-sm remove-item-btn">Remove</button>
    </div>
    <input type="text" class="item-inst" placeholder="Instructions for client (optional)" value="${esc(item.instructions || '')}" style="min-height:40px; padding:8px 10px; border:1px solid #cbd5e1; border-radius:7px;" />
  `;
  row.querySelector('.remove-item-btn').addEventListener('click', () => {
    if (container.children.length > 1) row.remove();
    else UI.toast('A packet needs at least one checklist item.', 'warn');
  });
  container.appendChild(row);
}

function resetCreateModalFields() {
  UI.clearFormErrors(document.getElementById('create-packet-form'));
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

function openCreateModal(templateId = '', triggerEl = null) {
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
  UI.openModal(document.getElementById('create-modal'), triggerEl);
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
document.getElementById('btn-new-packet-top').addEventListener('click', (e) => openCreateModal('', e.currentTarget));
document.getElementById('btn-new-packet-main').addEventListener('click', (e) => openCreateModal('', e.currentTarget));
document.getElementById('btn-onboarding-create').addEventListener('click', (e) => openCreateModal('tpl_india_gst_monthly', e.currentTarget));
document.getElementById('close-create-modal').addEventListener('click', () => UI.closeModal(document.getElementById('create-modal')));

document.getElementById('create-packet-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.currentTarget;
  if (!UI.validateForm(form)) {
    UI.toast('Please fix the highlighted fields.', 'warn');
    return;
  }
  const btn = form.querySelector('button[type="submit"]');
  const items = [...document.getElementById('cp-items-container').children].map((row) => ({
    title: row.querySelector('.item-title').value.trim(),
    item_type: row.querySelector('.item-type').value,
    instructions: row.querySelector('.item-inst').value.trim(),
    required: row.querySelector('.item-required').checked
  }));
  const dollars = parseFloat(document.getElementById('cp-pay-amount').value || '0');
  const paymentAmountCents = Number.isFinite(dollars) && dollars > 0 ? Math.round(dollars * 100) : 0;

  UI.setButtonState(btn, 'loading', 'Creating packet...');
  try {
    const res = await apiFetch('/api/packets', {
      method: 'POST',
      body: JSON.stringify({
        title: document.getElementById('cp-title').value.trim(),
        client_id: document.getElementById('cp-client-select').value || undefined,
        client_name: document.getElementById('cp-client-name').value.trim(),
        client_email: document.getElementById('cp-client-email').value.trim(),
        due_date: document.getElementById('cp-due').value || null,
        pin: document.getElementById('cp-pin').value.trim() || undefined,
        payment_url: document.getElementById('cp-pay-url').value.trim() || '',
        payment_amount_cents: paymentAmountCents,
        scope_summary: document.getElementById('cp-scope').value.trim(),
        send_initial_reminder: document.getElementById('cp-send-now').checked,
        items
      })
    });
    UI.setButtonState(btn, 'idle');
    state.highlightPacketId = res.packet.id;
    UI.closeModal(document.getElementById('create-modal'));
    UI.toast('Packet created! Opening sharing & review panel.', 'success');
    await refreshDashboardData();
    await openPacketDetail(res.packet.id);
  } catch (err) {
    UI.setButtonState(btn, 'error', 'Create failed');
    UI.toast(err.message, 'error', { durationMs: 6000 });
  }
});

async function openPacketDetail(packetId, triggerEl = null) {
  try {
    const { packet } = await apiFetch(`/api/packets/${packetId}`);
    const portalUrl = `${window.location.origin}/p/${packet.portal_token}`;
    document.getElementById('dm-title').textContent = packet.title;

    const paymentLine = packet.payment_status !== 'none'
      ? `<div>External Payment Ref (unverified): <strong>${esc(packet.payment_status)}</strong>${packet.payment_amount_cents ? ` ($${(packet.payment_amount_cents / 100).toFixed(2)})` : ''}${packet.payment_reference ? ` &bull; Ref: ${esc(packet.payment_reference)}` : ''}</div>`
      : '';

    const shareMsg = buildShareText(packet, portalUrl);
    const waHref = `https://wa.me/?text=${encodeURIComponent(shareMsg)}`;
    const mailHref = `mailto:${encodeURIComponent(packet.client?.email || '')}?subject=${encodeURIComponent(`Documents needed: ${packet.title}`)}&body=${encodeURIComponent(shareMsg)}`;
    const isManualEmail = !state.system || state.system.emailProvider === 'outbox_audit_mode';

    const bodyEl = document.getElementById('dm-body');
    bodyEl.innerHTML = `
      <div class="alert alert-info">
        <div><strong>Password-Free Client Link (Bearer Credential):</strong> <a href="${esc(portalUrl)}" target="_blank" rel="noopener">${esc(portalUrl)}</a></div>
        <div class="small muted">Anyone with this link can open the packet—do not post publicly. Tap <strong>Rotate Portal Link</strong> to revoke if exposed.</div>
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
        ${packet.status !== 'archived' ? `<button type="button" class="btn btn-danger-outline btn-sm" id="dm-rotate-btn">Rotate Portal Link</button>` : ''}
        ${packet.status !== 'archived' ? `<button type="button" class="btn btn-danger-outline btn-sm" id="dm-archive-btn">Archive Packet</button>` : ''}
      </div>
      <div id="dm-feedback" class="alert alert-success small hidden" role="status" aria-live="polite"></div>
      <div style="display: grid; gap: 10px;">
        ${packet.items.map((it) => `
          <div style="border:1px solid var(--border); border-radius:9px; padding:12px;" class="${it.status === 'approved' ? 'card-highlight' : ''}">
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
            <form class="dm-revise-form hidden" data-item="${esc(it.id)}" novalidate style="margin-top:8px;">
              <div class="flex-gap">
                <input type="text" class="dm-revise-note" placeholder="Explain what the client should update..." required style="flex:1; min-width:180px; min-height:40px; padding:6px 10px; border:1px solid #cbd5e1; border-radius:7px;" />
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
      if (fb) {
        fb.className = `alert alert-${type} small`;
        fb.textContent = msg;
        fb.classList.remove('hidden');
      }
      UI.toast(msg, type);
    };

    document.getElementById('dm-copy-link-btn').addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      const ok = await UI.copyTextReliable(portalUrl);
      if (ok) {
        UI.setButtonState(btn, 'success', 'Copied');
        showModalFeedback('Portal link copied! Paste it in WhatsApp, SMS, or email.', 'success');
      } else {
        showModalFeedback(`Copy manually: ${portalUrl}`, 'info');
      }
    });

    document.getElementById('dm-copy-msg-btn').addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      const ok = await UI.copyTextReliable(shareMsg);
      if (ok) {
        UI.setButtonState(btn, 'success', 'Copied');
        showModalFeedback('Ready-to-send client message copied (includes portal link).', 'success');
      } else {
        showModalFeedback('Could not auto-copy; please tap and hold the link above.', 'info');
      }
    });

    document.getElementById('dm-nudge-btn').addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      UI.setButtonState(btn, 'loading', 'Logging...');
      try {
        const res = await apiFetch(`/api/packets/${packet.id}/remind`, { method: 'POST', body: '{}' });
        await openPacketDetail(packet.id);
        showModalFeedback(`Reminder logged (${res.reminder.delivery_status}) for ${res.reminder.recipient_email}.`, 'success');
      } catch (err) {
        UI.setButtonState(btn, 'error', 'Failed');
        showModalFeedback(err.message, 'error');
      }
    });

    const rotateBtn = document.getElementById('dm-rotate-btn');
    if (rotateBtn) {
      rotateBtn.addEventListener('click', async () => {
        if (!window.confirm('Rotate this portal link? The old link and any unlocked client PIN sessions will immediately stop working. No email will be sent automatically.')) return;
        UI.setButtonState(rotateBtn, 'loading', 'Rotating...');
        try {
          await apiFetch(`/api/packets/${packet.id}/rotate-token`, { method: 'POST', body: '{}' });
          await openPacketDetail(packet.id);
          await refreshDashboardData();
          showModalFeedback('Portal link rotated! Old link is now invalid. Copy and share the new link manually.', 'success');
        } catch (err) {
          UI.setButtonState(rotateBtn, 'error', 'Failed');
          showModalFeedback(err.message, 'error');
        }
      });
    }

    const archBtn = document.getElementById('dm-archive-btn');
    if (archBtn) {
      archBtn.addEventListener('click', async () => {
        if (!window.confirm('Archive this packet? Clients will no longer be able to access its portal link.')) return;
        UI.setButtonState(archBtn, 'loading', 'Archiving...');
        try {
          await apiFetch(`/api/packets/${packet.id}`, { method: 'PATCH', body: JSON.stringify({ status: 'archived' }) });
          UI.closeModal(document.getElementById('detail-modal'));
          UI.toast('Packet archived.', 'success');
          await refreshDashboardData();
        } catch (err) {
          UI.setButtonState(archBtn, 'error', 'Failed');
          showModalFeedback(err.message, 'error');
        }
      });
    }

    bodyEl.querySelectorAll('.dm-approve-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        UI.setButtonState(btn, 'loading', 'Approving...');
        try {
          const out = await apiFetch(`/api/packets/${packet.id}/items/${btn.getAttribute('data-item')}/review`, {
            method: 'POST',
            body: JSON.stringify({ decision: 'approved' })
          });
          await openPacketDetail(packet.id);
          await refreshDashboardData();
          UI.toast(out.packet.status === 'completed' ? 'Packet completed! All required items approved.' : 'Item approved.', 'success');
        } catch (err) {
          UI.setButtonState(btn, 'error', 'Failed');
          showModalFeedback(err.message, 'error');
        }
      });
    });

    bodyEl.querySelectorAll('.dm-revise-toggle').forEach((btn) => {
      btn.addEventListener('click', () => {
        const itemId = btn.getAttribute('data-item');
        const form = bodyEl.querySelector(`.dm-revise-form[data-item="${itemId}"]`);
        if (form) {
          form.classList.toggle('hidden');
          const input = form.querySelector('.dm-revise-note');
          if (!form.classList.contains('hidden') && input) input.focus();
        }
      });
    });

    bodyEl.querySelectorAll('.dm-revise-form').forEach((form) => {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!UI.validateForm(form)) return;
        const btn = form.querySelector('button[type="submit"]');
        UI.setButtonState(btn, 'loading', 'Saving...');
        try {
          const itemId = form.getAttribute('data-item');
          const note = form.querySelector('.dm-revise-note').value.trim();
          await apiFetch(`/api/packets/${packet.id}/items/${itemId}/review`, {
            method: 'POST',
            body: JSON.stringify({ decision: 'needs_revision', note })
          });
          await openPacketDetail(packet.id);
          await refreshDashboardData();
          UI.toast('Revision request saved.', 'success');
        } catch (err) {
          UI.setButtonState(btn, 'error', 'Failed');
          showModalFeedback(err.message, 'error');
        }
      });
    });

    const modalEl = document.getElementById('detail-modal');
    if (modalEl.classList.contains('hidden')) {
      UI.openModal(modalEl, triggerEl);
    }
  } catch (err) {
    UI.toast(err.message, 'error');
  }
}

document.getElementById('close-detail-modal').addEventListener('click', () => UI.closeModal(document.getElementById('detail-modal')));

document.getElementById('filter-status').addEventListener('change', async (e) => {
  try {
    const status = e.target.value;
    const data = await apiFetch(`/api/packets${status ? `?status=${encodeURIComponent(status)}` : ''}`);
    state.packets = data.packets;
    renderPackets();
  } catch (err) {
    UI.toast(err.message, 'error');
  }
});

document.getElementById('custom-template-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.currentTarget;
  if (!UI.validateForm(form)) return;
  const btn = form.querySelector('button[type="submit"]');
  UI.setButtonState(btn, 'loading', 'Saving...');
  try {
    await apiFetch('/api/templates', {
      method: 'POST',
      body: JSON.stringify({
        name: document.getElementById('tpl-name').value.trim(),
        category: document.getElementById('tpl-category').value.trim(),
        items: [{ title: document.getElementById('tpl-item-title').value.trim(), item_type: 'file', required: true }]
      })
    });
    form.reset();
    UI.setButtonState(btn, 'success', 'Saved');
    UI.toast('Custom template saved.', 'success');
    await refreshDashboardData();
  } catch (err) {
    UI.setButtonState(btn, 'error', 'Save failed');
    UI.toast(err.message, 'error');
  }
});

document.getElementById('client-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.currentTarget;
  if (!UI.validateForm(form)) return;
  const btn = form.querySelector('button[type="submit"]');
  UI.setButtonState(btn, 'loading', 'Saving...');
  try {
    await apiFetch('/api/clients', {
      method: 'POST',
      body: JSON.stringify({
        name: document.getElementById('cli-name').value.trim(),
        email: document.getElementById('cli-email').value.trim(),
        company: document.getElementById('cli-company').value.trim()
      })
    });
    form.reset();
    UI.setButtonState(btn, 'success', 'Saved');
    UI.toast('Client added.', 'success');
    await refreshDashboardData();
  } catch (err) {
    UI.setButtonState(btn, 'error', 'Save failed');
    UI.toast(err.message, 'error');
  }
});

document.getElementById('btn-run-reminders').addEventListener('click', async (e) => {
  const btn = e.currentTarget;
  UI.setButtonState(btn, 'loading', 'Checking...');
  try {
    const res = await apiFetch('/api/reminders/run', { method: 'POST', body: '{}' });
    UI.setButtonState(btn, 'success', `Processed (${res.processedCount})`);
    UI.toast(`Processed ${res.processedCount} due reminder(s).`, 'success');
    await loadReminders();
  } catch (err) {
    UI.setButtonState(btn, 'error', 'Failed');
    UI.toast(err.message, 'error');
  }
});

document.getElementById('ws-settings-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.currentTarget;
  if (!UI.validateForm(form)) return;
  const btn = form.querySelector('button[type="submit"]');
  UI.setButtonState(btn, 'loading', 'Saving...');
  try {
    const res = await apiFetch('/api/workspace', {
      method: 'PATCH',
      body: JSON.stringify({
        name: document.getElementById('set-ws-name').value.trim(),
        brand_color: document.getElementById('set-ws-color').value
      })
    });
    state.workspace = res.workspace;
    renderHeaderAndOnboarding();
    UI.setButtonState(btn, 'success', 'Saved');
    UI.toast('Workspace settings saved.', 'success');
  } catch (err) {
    UI.setButtonState(btn, 'error', 'Save failed');
    UI.toast(err.message, 'error');
  }
});

document.getElementById('btn-export-ws').addEventListener('click', async (e) => {
  const btn = e.currentTarget;
  UI.setButtonState(btn, 'loading', 'Exporting...');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30000);
  try {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      throw new Error(UI.friendlyHttpError(0, '', true, false));
    }
    const resp = await fetch('/api/workspace/export', { signal: controller.signal });
    if (!resp.ok) {
      if (resp.status === 401) {
        state.user = null;
        state.csrfToken = '';
        renderUnauthed();
      }
      throw new Error(UI.friendlyHttpError(resp.status));
    }
    const blob = await resp.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `chasepacket-export-${state.workspace?.slug || 'workspace'}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    UI.setButtonState(btn, 'success', 'Exported');
    UI.toast('Workspace JSON exported.', 'success');
  } catch (err) {
    UI.setButtonState(btn, 'error', 'Failed');
    const msg = err && err.name === 'AbortError' ? UI.friendlyHttpError(0, '', false, true) : (err.message || UI.friendlyHttpError(0));
    UI.toast(msg, 'error');
  } finally {
    clearTimeout(timer);
  }
});

document.getElementById('btn-delete-ws').addEventListener('click', async (e) => {
  if (!window.confirm('Permanently delete your workspace, all packets, and all uploaded files? This cannot be undone.')) return;
  const btn = e.currentTarget;
  UI.setButtonState(btn, 'loading', 'Deleting...');
  try {
    await apiFetch('/api/workspace', { method: 'DELETE', body: '{}' });
    state.user = null;
    state.csrfToken = '';
    UI.setButtonState(btn, 'idle');
    renderUnauthed();
    UI.toast('Workspace permanently deleted.', 'info');
  } catch (err) {
    UI.setButtonState(btn, 'error', 'Delete failed');
    UI.toast(err.message, 'error');
  }
});

const adminEmailTestBtn = document.getElementById('btn-admin-email-test');
if (adminEmailTestBtn) {
  let adminEmailTestSentOnce = false;
  adminEmailTestBtn.addEventListener('click', async () => {
    if (adminEmailTestSentOnce) return;
    if (!window.confirm('Send exactly 1 controlled test email to ADMIN_EMAIL now? Global EMAIL_ENABLED remains false.')) return;
    const outEl = document.getElementById('admin-email-test-result');
    adminEmailTestSentOnce = true;
    UI.setButtonState(adminEmailTestBtn, 'loading', 'Sending once...');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20000);
    try {
      const resp = await fetch('/api/admin/email-test', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': state.csrfToken || ''
        },
        body: '{}',
        signal: controller.signal
      });
      const data = await resp.json().catch(() => ({}));
      const ok = Boolean(resp.ok && data.ok);
      outEl.className = `alert alert-${ok ? 'success' : 'error'} small`;
      outEl.innerHTML =
        `<div><strong>HTTP ${resp.status}</strong> &bull; Provider: <span class="mono">${esc(data.provider || 'unknown')}</span> &bull; Status: <span class="mono">${esc(data.deliveryStatus || 'error')}</span></div>` +
        `<div>Recipient: <span class="mono">${esc(data.recipient || '(locked)')}</span> &bull; Global EMAIL_ENABLED: <span class="mono">${esc(String(data.globalEmailEnabled ?? false))}</span></div>` +
        (data.messageId ? `<div>Message ID: <span class="mono">${esc(data.messageId)}</span></div>` : '') +
        `<div>Detail: ${esc(data.detail || data.error || 'No detail returned.')}</div>`;
      outEl.classList.remove('hidden');
      UI.setButtonState(adminEmailTestBtn, 'idle');
      adminEmailTestBtn.disabled = true;
      adminEmailTestBtn.textContent = ok ? '✓ Test Sent Once (Reload to Reset)' : '✕ Attempt Completed (No Auto-Retry)';
      UI.toast(ok ? 'Provider accepted the single test email.' : `Test failed (HTTP ${resp.status}). No retry sent.`, ok ? 'success' : 'error');
    } catch (err) {
      outEl.className = 'alert alert-error small';
      outEl.textContent = err && err.name === 'AbortError'
        ? 'Request timed out. Do not retry automatically — check Brevo logs first.'
        : 'Network error while calling /api/admin/email-test. Check Brevo logs before retrying.';
      outEl.classList.remove('hidden');
      UI.setButtonState(adminEmailTestBtn, 'idle');
      adminEmailTestBtn.disabled = true;
      adminEmailTestBtn.textContent = '✕ Attempt Stopped (No Auto-Retry)';
      UI.toast('Request interrupted. No auto-retry sent.', 'error');
    } finally {
      clearTimeout(timer);
    }
  });
}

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
  } catch (err) {
    if (err.status === 401) {
      renderUnauthed();
    } else {
      renderLoadError(err.message);
    }
  }
}

bootstrap();
