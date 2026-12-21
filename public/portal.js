const UI = window.ChaseUI;
const esc = UI.esc;

const tokenMatch = window.location.pathname.match(/^\/p\/([a-f0-9]+)/);
const portalToken = tokenMatch ? tokenMatch[1] : '';

const alertEl = document.getElementById('portal-alert');
const loadingEl = document.getElementById('portal-loading');
const errorEl = document.getElementById('portal-error');
const errorTextEl = document.getElementById('portal-error-text');
const retryBtn = document.getElementById('btn-retry-portal');
const pinGateEl = document.getElementById('pin-gate');
const portalMainEl = document.getElementById('portal-main');

let highlightItemId = '';

function showAlert(msg, type = 'error', { toast = true, actionLabel = '', onAction = null } = {}) {
  const prefix = { success: '✓', error: '✕', warn: '!', info: 'i' }[type] || 'i';
  alertEl.className = `alert alert-${type}`;
  alertEl.setAttribute('role', type === 'error' ? 'alert' : 'status');
  alertEl.textContent = `${prefix} ${msg}`;
  alertEl.classList.remove('hidden');
  if (toast) {
    UI.toast(msg, type, { actionLabel, onAction });
  }
}

function clearAlert() {
  alertEl.classList.add('hidden');
}

function formatBytes(bytes) {
  if (!bytes) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function renderItemCard(item, { maxFileMb = 5, packetCompleted = false } = {}) {
  const statusLabel = item.status.replace('_', ' ');
  const isLocked = packetCompleted || item.status === 'approved';
  const needsRev = item.status === 'needs_revision';
  const isHighlight = highlightItemId === item.id;
  const safeId = esc(item.id);

  let inputHtml = '';
  if (!isLocked) {
    if (item.item_type === 'file' || item.item_type === 'expiring_doc') {
      const fileInputId = `item-file-${safeId}`;
      inputHtml += `
        <div class="field">
          <label for="${fileInputId}">Upload Document (PDF, Image, Office doc, max ${maxFileMb}MB)</label>
          <input id="${fileInputId}" type="file" name="file" ${item.file_name ? '' : 'required'} />
          ${item.file_name ? `<div class="help-text">Current file: <strong>${esc(item.file_name)}</strong> (${formatBytes(item.file_size)})</div>` : ''}
        </div>
      `;
    }
    if (item.item_type === 'expiring_doc') {
      const dateInputId = `item-exp-${safeId}`;
      inputHtml += `
        <div class="field">
          <label for="${dateInputId}">Document Expiration Date</label>
          <input id="${dateInputId}" type="date" name="expires_on" value="${esc(item.expires_on || '')}" required />
        </div>
      `;
    }
    if (item.item_type === 'text') {
      const textInputId = `item-text-${safeId}`;
      inputHtml += `
        <div class="field">
          <label for="${textInputId}">Your Response</label>
          <textarea id="${textInputId}" name="response_text" rows="3" required placeholder="Type your answer here...">${esc(item.response_text || '')}</textarea>
        </div>
      `;
    }
    if (item.item_type === 'signoff') {
      const signInputId = `item-sign-${safeId}`;
      inputHtml += `
        <div class="field">
          <label for="${signInputId}">Type Full Name to Confirm Sign-Off</label>
          <input id="${signInputId}" type="text" name="response_text" value="${esc(item.response_text || '')}" required autocomplete="name" placeholder="e.g. Jordan Taylor" />
        </div>
      `;
    }
    inputHtml += `
      <div class="item-feedback hidden" role="alert"></div>
      <div class="upload-progress hidden" aria-live="polite">
        <div class="upload-progress-label">
          <span class="upload-progress-text">Uploading...</span>
          <span class="upload-progress-pct">0%</span>
        </div>
        <div class="progress-track">
          <div class="progress-fill upload-progress-bar" style="width: 0%;"></div>
        </div>
      </div>
      <button type="submit" class="btn btn-primary btn-sm" style="margin-top: 4px;">${item.status === 'pending' ? 'Submit Item' : 'Update Submission'}</button>
    `;
  } else {
    inputHtml = `<div class="small muted">${item.file_name ? `File: ${esc(item.file_name)}${item.file_size ? ` (${formatBytes(item.file_size)})` : ''}` : esc(item.response_text)}${item.expires_on ? ` &bull; Expires ${esc(item.expires_on)}` : ''}</div>`;
  }

  return `
    <div class="card card-interactive ${isHighlight ? 'card-highlight' : ''}" data-item-id="${safeId}" style="${needsRev ? 'border-color: var(--amber-border);' : ''}">
      <div class="flex-between" style="margin-bottom: 6px;">
        <div style="font-weight: 700;">${esc(item.title)} ${item.required ? '<span class="small muted">(Required)</span>' : '<span class="small muted">(Optional)</span>'}</div>
        <span class="badge badge-${esc(item.status)}">${esc(statusLabel)}</span>
      </div>
      ${item.instructions ? `<p class="small muted" style="margin: 0 0 12px;">${esc(item.instructions)}</p>` : ''}
      ${needsRev && item.reviewer_note ? `<div class="alert alert-warn" role="status"><strong>Revision requested:</strong> ${esc(item.reviewer_note)}</div>` : ''}
      <form class="portal-item-form" novalidate>${inputHtml}</form>
    </div>
  `;
}

function showLoadError(message, { retryable = true } = {}) {
  loadingEl.classList.add('hidden');
  pinGateEl.classList.add('hidden');
  portalMainEl.classList.add('hidden');
  errorTextEl.textContent = message;
  retryBtn.classList.toggle('hidden', !retryable);
  errorEl.classList.remove('hidden');
}

function setItemFeedback(form, msg, type = 'error') {
  const fb = form.querySelector('.item-feedback');
  if (!fb) return;
  if (!msg) {
    fb.classList.add('hidden');
    fb.textContent = '';
    return;
  }
  const prefix = { success: '✓', error: '✕', warn: '!', info: 'i' }[type] || 'i';
  fb.className = `item-feedback alert alert-${type} small`;
  fb.setAttribute('role', type === 'error' ? 'alert' : 'status');
  fb.textContent = `${prefix} ${msg}`;
  fb.classList.remove('hidden');
}

async function loadPortal({ silent = false } = {}) {
  if (!portalToken) {
    showLoadError('This portal link is invalid or incomplete. Please request a fresh link from your sender.', { retryable: false });
    return;
  }

  if (!silent) {
    errorEl.classList.add('hidden');
    loadingEl.classList.remove('hidden');
  }

  let data;
  try {
    data = await UI.httpRequest(`/api/portal/${portalToken}`);
  } catch (err) {
    const canRetry = err.retryable || err.status === 0 || err.status >= 500 || err.status === 429;
    showLoadError(err.message, { retryable: canRetry });
    if (silent) {
      UI.toast(err.message, 'error', canRetry ? { actionLabel: 'Retry', onAction: () => loadPortal() } : {});
    }
    return;
  }

  loadingEl.classList.add('hidden');
  errorEl.classList.add('hidden');

  document.getElementById('ws-name').textContent = data.workspace.name;
  document.getElementById('ws-dot').style.background = data.workspace.brand_color || '#0D9488';

  if (data.locked) {
    pinGateEl.classList.remove('hidden');
    portalMainEl.classList.add('hidden');
    document.getElementById('pin-packet-meta').textContent = `Packet: ${data.packet.title} (for ${data.packet.client_name})`;
    const pinInput = document.getElementById('pin-input');
    if (pinInput) pinInput.focus();
    return;
  }

  pinGateEl.classList.add('hidden');
  portalMainEl.classList.remove('hidden');

  const pkt = data.packet;
  const items = data.items || [];
  document.getElementById('client-greeting').textContent = `Prepared for ${pkt.client_name}${pkt.client_company ? ` (${pkt.client_company})` : ''}`;
  document.getElementById('packet-title').textContent = pkt.title;
  document.getElementById('packet-desc').textContent = pkt.description || '';
  const statusEl = document.getElementById('packet-status-badge');
  statusEl.textContent = pkt.status.replace('_', ' ');
  statusEl.className = `badge badge-${pkt.status}`;

  const doneCount = items.filter((i) => i.status === 'submitted' || i.status === 'approved').length;
  const pct = items.length ? Math.round((doneCount / items.length) * 100) : 0;
  document.getElementById('progress-label').textContent = `${doneCount} of ${items.length} items submitted/approved (${pct}%)`;
  const progressBar = document.getElementById('progress-bar');
  progressBar.style.width = `${pct}%`;
  progressBar.style.background = data.workspace.brand_color || '#0D9488';
  document.getElementById('due-label').textContent = pkt.due_date ? `Due ${pkt.due_date}` : '';

  const scopeCard = document.getElementById('scope-card');
  if (pkt.scope_summary) {
    scopeCard.classList.remove('hidden');
    document.getElementById('scope-text').textContent = pkt.scope_summary;
  } else {
    scopeCard.classList.add('hidden');
  }

  const payCard = document.getElementById('payment-card');
  if (pkt.payment_url || pkt.payment_amount_cents > 0) {
    payCard.classList.remove('hidden');
    const amountStr = pkt.payment_amount_cents > 0 ? `$${(pkt.payment_amount_cents / 100).toFixed(2)}` : 'Deposit / Invoice';
    document.getElementById('payment-amount-label').textContent = `Amount: ${amountStr}`;
    const pBadge = document.getElementById('payment-status-badge');
    pBadge.textContent = pkt.payment_status;
    pBadge.className = `badge badge-${pkt.payment_status}`;

    const payActions = document.getElementById('payment-actions');
    if (pkt.payment_status === 'paid') {
      payActions.innerHTML = `<div class="alert alert-success" style="margin-bottom:0;" role="status">✓ Self-reported payment reference recorded (unverified): <strong>${esc(pkt.payment_reference)}</strong></div>`;
    } else {
      payActions.innerHTML = `
        <div class="flex-gap" style="margin-bottom: 10px;">
          ${pkt.payment_url ? `<a class="btn btn-primary btn-sm" href="${esc(pkt.payment_url)}" target="_blank" rel="noopener">Open Payment Link</a>` : ''}
        </div>
        <form id="payment-ref-form" novalidate>
          <div class="field" style="margin-bottom: 10px;">
            <label for="payment-ref-input">Receipt / Transaction Reference</label>
            <input type="text" id="payment-ref-input" placeholder="Paste receipt / transaction ID after paying" required />
          </div>
          <button type="submit" class="btn btn-secondary btn-sm">Submit Payment Reference</button>
        </form>
      `;
      document.getElementById('payment-ref-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        clearAlert();
        const form = e.currentTarget;
        if (!UI.validateForm(form)) return;
        const btn = form.querySelector('button[type="submit"]');
        const refVal = document.getElementById('payment-ref-input').value.trim();
        UI.setButtonState(btn, 'loading', 'Saving...');
        try {
          await UI.httpRequest(`/api/portal/${portalToken}/payment-confirm`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ payment_reference: refVal })
          });
          UI.setButtonState(btn, 'success', 'Confirmed');
          showAlert('Payment reference recorded.', 'success');
          await loadPortal({ silent: true });
        } catch (err) {
          UI.setButtonState(btn, 'error', 'Failed');
          showAlert(err.message, 'error');
        }
      });
    }
  } else {
    payCard.classList.add('hidden');
  }

  const maxFileMb = data.workspace.max_file_mb || 5;
  const packetCompleted = pkt.status === 'completed';
  if (packetCompleted) {
    showAlert('All required items have been approved and this packet is complete.', 'success', { toast: false });
  }

  const listEl = document.getElementById('items-list');
  if (items.length === 0) {
    listEl.innerHTML = `<div class="card empty-state"><strong>No checklist items yet</strong><p class="small muted" style="margin:6px 0 0;">Please contact the sender if you expected items to upload here.</p></div>`;
  } else {
    listEl.innerHTML = items.map((item) => renderItemCard(item, { maxFileMb, packetCompleted })).join('');
  }
  highlightItemId = '';

  listEl.querySelectorAll('.portal-item-form').forEach((form) => {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      clearAlert();
      setItemFeedback(form, '');
      if (!UI.validateForm(form)) {
        UI.toast('Please complete the required fields highlighted below.', 'warn');
        return;
      }

      const card = form.closest('[data-item-id]');
      const itemId = card.getAttribute('data-item-id');
      const btn = form.querySelector('button[type="submit"]');
      const fileInput = form.querySelector('input[type="file"]');
      const progressWrap = form.querySelector('.upload-progress');
      const progressBarEl = form.querySelector('.upload-progress-bar');
      const progressPctEl = form.querySelector('.upload-progress-pct');
      const progressTextEl = form.querySelector('.upload-progress-text');

      if (fileInput && fileInput.files && fileInput.files[0]) {
        const chosen = fileInput.files[0];
        if (chosen.size > maxFileMb * 1024 * 1024) {
          UI.setFieldError(fileInput, `File is too large (${formatBytes(chosen.size)}). Maximum allowed size is ${maxFileMb} MB.`);
          UI.toast(`File exceeds the ${maxFileMb} MB limit.`, 'error');
          return;
        }
      }

      UI.setButtonState(btn, 'loading', fileInput && fileInput.files?.length ? 'Uploading...' : 'Submitting...');

      try {
        if (fileInput) {
          const fd = new FormData(form);
          const hasFile = fileInput.files && fileInput.files.length > 0;
          if (hasFile && progressWrap && progressBarEl && progressPctEl) {
            progressWrap.classList.remove('hidden');
            progressBarEl.style.width = '0%';
            progressPctEl.textContent = '0%';
            if (progressTextEl) progressTextEl.textContent = `Uploading ${fileInput.files[0].name}...`;
          }
          await UI.uploadWithProgress(
            `/api/portal/${portalToken}/items/${itemId}/submit`,
            fd,
            (uploadPct) => {
              if (progressBarEl && progressPctEl) {
                progressBarEl.style.width = `${uploadPct}%`;
                progressPctEl.textContent = `${uploadPct}%`;
                if (uploadPct >= 100 && progressTextEl) {
                  progressTextEl.textContent = 'Verifying file...';
                }
              }
            }
          );
        } else {
          const payload = {};
          const textEl = form.querySelector('[name="response_text"]');
          if (textEl) payload.response_text = textEl.value;
          await UI.httpRequest(`/api/portal/${portalToken}/items/${itemId}/submit`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
          });
        }

        highlightItemId = itemId;
        UI.setButtonState(btn, 'success', 'Submitted');
        showAlert('Item submitted cleanly!', 'success');
        await loadPortal({ silent: true });
      } catch (err) {
        if (progressWrap) progressWrap.classList.add('hidden');
        UI.setButtonState(btn, 'error', 'Submit failed');
        setItemFeedback(form, err.message, 'error');
        UI.toast(err.message, 'error', err.retryable ? { durationMs: 6000 } : {});
        if (err.status === 401 || err.status === 403 || err.status === 409) {
          await loadPortal({ silent: true });
        }
      }
    });
  });
}

retryBtn.addEventListener('click', async () => {
  UI.setButtonState(retryBtn, 'loading', 'Retrying...');
  await loadPortal();
  UI.setButtonState(retryBtn, 'idle');
});

document.getElementById('pin-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  clearAlert();
  const form = e.currentTarget;
  if (!UI.validateForm(form)) return;
  const btn = form.querySelector('button[type="submit"]');
  const pinInput = document.getElementById('pin-input');
  const pin = pinInput.value.trim();

  UI.setButtonState(btn, 'loading', 'Unlocking...');
  try {
    await UI.httpRequest(`/api/portal/${portalToken}/unlock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin })
    });
    UI.setButtonState(btn, 'idle');
    UI.toast('Packet unlocked.', 'success');
    await loadPortal();
  } catch (err) {
    UI.setButtonState(btn, 'error', 'Wrong PIN');
    UI.setFieldError(pinInput, err.message);
    showAlert(err.message, 'error');
  }
});

loadPortal();
