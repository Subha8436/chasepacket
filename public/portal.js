function esc(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const tokenMatch = window.location.pathname.match(/^\/p\/([a-f0-9]+)/);
const portalToken = tokenMatch ? tokenMatch[1] : '';

const alertEl = document.getElementById('portal-alert');
const pinGateEl = document.getElementById('pin-gate');
const portalMainEl = document.getElementById('portal-main');

function showAlert(msg, type = 'error') {
  alertEl.className = `alert alert-${type}`;
  alertEl.textContent = msg;
  alertEl.classList.remove('hidden');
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

  let inputHtml = '';
  if (!isLocked) {
    if (item.item_type === 'file' || item.item_type === 'expiring_doc') {
      inputHtml += `
        <div class="field">
          <label>Upload Document (PDF, Image, Office doc, max ${maxFileMb}MB)</label>
          <input type="file" name="file" ${item.file_name ? '' : 'required'} />
          ${item.file_name ? `<div class="help-text">Current file: <strong>${esc(item.file_name)}</strong> (${formatBytes(item.file_size)})</div>` : ''}
        </div>
      `;
    }
    if (item.item_type === 'expiring_doc') {
      inputHtml += `
        <div class="field">
          <label>Document Expiration Date</label>
          <input type="date" name="expires_on" value="${esc(item.expires_on || '')}" required />
        </div>
      `;
    }
    if (item.item_type === 'text') {
      inputHtml += `
        <div class="field">
          <label>Your Response</label>
          <textarea name="response_text" rows="3" required placeholder="Type your answer here...">${esc(item.response_text || '')}</textarea>
        </div>
      `;
    }
    if (item.item_type === 'signoff') {
      inputHtml += `
        <div class="field">
          <label>Type Full Name to Confirm Sign-Off</label>
          <input type="text" name="response_text" value="${esc(item.response_text || '')}" required placeholder="e.g. Jordan Taylor" />
        </div>
      `;
    }
    inputHtml += `<button type="submit" class="btn btn-primary btn-sm">${item.status === 'pending' ? 'Submit Item' : 'Update Submission'}</button>`;
  } else {
    inputHtml = `<div class="small muted">${item.file_name ? `File: ${esc(item.file_name)}` : esc(item.response_text)}${item.expires_on ? ` &bull; Expires ${esc(item.expires_on)}` : ''}</div>`;
  }

  return `
    <div class="card" data-item-id="${esc(item.id)}" style="${needsRev ? 'border-color: #f59e0b;' : ''}">
      <div class="flex-between" style="margin-bottom: 6px;">
        <div style="font-weight: 700;">${esc(item.title)} ${item.required ? '<span class="small muted">(Required)</span>' : '<span class="small muted">(Optional)</span>'}</div>
        <span class="badge badge-${esc(item.status)}">${esc(statusLabel)}</span>
      </div>
      ${item.instructions ? `<p class="small muted" style="margin: 0 0 12px;">${esc(item.instructions)}</p>` : ''}
      ${needsRev && item.reviewer_note ? `<div class="alert alert-warn"><strong>Revision requested:</strong> ${esc(item.reviewer_note)}</div>` : ''}
      <form class="portal-item-form">${inputHtml}</form>
    </div>
  `;
}

async function loadPortal() {
  if (!portalToken) {
    showAlert('Invalid portal link.');
    return;
  }
  const resp = await fetch(`/api/portal/${portalToken}`);
  const data = await resp.json();
  if (!resp.ok) {
    showAlert(data.error || 'Could not load portal.');
    return;
  }

  document.getElementById('ws-name').textContent = data.workspace.name;
  document.getElementById('ws-dot').style.background = data.workspace.brand_color || '#0D9488';

  if (data.locked) {
    pinGateEl.classList.remove('hidden');
    portalMainEl.classList.add('hidden');
    document.getElementById('pin-packet-meta').textContent = `Packet: ${data.packet.title} (for ${data.packet.client_name})`;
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
  document.getElementById('progress-bar').style.width = `${pct}%`;
  document.getElementById('progress-bar').style.background = data.workspace.brand_color || '#0D9488';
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
      payActions.innerHTML = `<div class="alert alert-success" style="margin-bottom:0;">Payment reference recorded: <strong>${esc(pkt.payment_reference)}</strong></div>`;
    } else {
      payActions.innerHTML = `
        <div class="flex-gap" style="margin-bottom: 10px;">
          ${pkt.payment_url ? `<a class="btn btn-primary btn-sm" href="${esc(pkt.payment_url)}" target="_blank" rel="noopener">Open Payment Link</a>` : ''}
        </div>
        <form id="payment-ref-form" class="flex-gap">
          <input type="text" id="payment-ref-input" placeholder="Paste receipt / transaction ID after paying" required style="flex:1; min-width:200px; padding:8px 10px; border:1px solid #cbd5e1; border-radius:8px;" />
          <button type="submit" class="btn btn-secondary btn-sm">Confirm Paid</button>
        </form>
      `;
      document.getElementById('payment-ref-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        clearAlert();
        const refVal = document.getElementById('payment-ref-input').value.trim();
        const r = await fetch(`/api/portal/${portalToken}/payment-confirm`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ payment_reference: refVal })
        });
        const resJson = await r.json();
        if (!r.ok) return showAlert(resJson.error || 'Could not record payment reference.');
        showAlert('Payment reference recorded.', 'success');
        await loadPortal();
      });
    }
  } else {
    payCard.classList.add('hidden');
  }

  const maxFileMb = data.workspace.max_file_mb || 5;
  const packetCompleted = pkt.status === 'completed';
  if (packetCompleted) {
    showAlert('All required items have been approved and this packet is complete.', 'success');
  }
  const listEl = document.getElementById('items-list');
  listEl.innerHTML = items.map((item) => renderItemCard(item, { maxFileMb, packetCompleted })).join('');

  listEl.querySelectorAll('.portal-item-form').forEach((form) => {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      clearAlert();
      const card = form.closest('[data-item-id]');
      const itemId = card.getAttribute('data-item-id');
      const btn = form.querySelector('button[type="submit"]');
      if (btn) btn.disabled = true;

      try {
        const fileInput = form.querySelector('input[type="file"]');
        let respItem;
        if (fileInput) {
          const fd = new FormData(form);
          respItem = await fetch(`/api/portal/${portalToken}/items/${itemId}/submit`, {
            method: 'POST',
            body: fd
          });
        } else {
          const payload = {};
          const textEl = form.querySelector('[name="response_text"]');
          if (textEl) payload.response_text = textEl.value;
          respItem = await fetch(`/api/portal/${portalToken}/items/${itemId}/submit`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
          });
        }
        const out = await respItem.json();
        if (!respItem.ok) {
          showAlert(out.error || 'Submission failed.');
        } else {
          showAlert('Item submitted cleanly!', 'success');
          await loadPortal();
        }
      } catch {
        showAlert('Network error while submitting item.');
      } finally {
        if (btn) btn.disabled = false;
      }
    });
  });
}

document.getElementById('pin-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  clearAlert();
  const pin = document.getElementById('pin-input').value.trim();
  const r = await fetch(`/api/portal/${portalToken}/unlock`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pin })
  });
  const data = await r.json();
  if (!r.ok) return showAlert(data.error || 'Invalid PIN.');
  await loadPortal();
});

loadPortal();
