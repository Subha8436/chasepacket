/* Shared zero-dependency UI helper for ChasePacket (toasts, button states, modals, validation, HTTP errors) */
(function initChaseUI() {
  const PREFIX = { success: '✓', error: '✕', warn: '!', info: 'i' };
  const lastModalTrigger = new WeakMap();
  const btnTimers = new WeakMap();

  function esc(val) {
    return String(val ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function ensureToastRoot() {
    let root = document.getElementById('toast-root');
    if (!root) {
      root = document.createElement('div');
      root.id = 'toast-root';
      root.className = 'toast-root';
      root.setAttribute('aria-live', 'polite');
      root.setAttribute('aria-atomic', 'false');
      document.body.appendChild(root);
    }
    return root;
  }

  function dismissToast(el) {
    if (!el || el.classList.contains('is-leaving')) return;
    el.classList.add('is-leaving');
    setTimeout(() => el.remove(), 170);
  }

  function toast(message, type = 'info', { durationMs = 4500, actionLabel = '', onAction = null } = {}) {
    const root = ensureToastRoot();
    const el = document.createElement('div');
    el.className = `toast toast-${type}`;
    el.setAttribute('role', type === 'error' ? 'alert' : 'status');

    const prefix = document.createElement('span');
    prefix.className = 'toast-prefix';
    prefix.setAttribute('aria-hidden', 'true');
    prefix.textContent = PREFIX[type] || 'i';

    const body = document.createElement('div');
    body.className = 'toast-body';
    body.textContent = message;

    const actions = document.createElement('div');
    actions.className = 'toast-actions';
    if (actionLabel && typeof onAction === 'function') {
      const actBtn = document.createElement('button');
      actBtn.type = 'button';
      actBtn.className = 'btn btn-secondary btn-sm';
      actBtn.textContent = actionLabel;
      actBtn.addEventListener('click', () => {
        dismissToast(el);
        onAction();
      });
      actions.appendChild(actBtn);
    }
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'toast-close';
    closeBtn.setAttribute('aria-label', 'Dismiss notification');
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', () => dismissToast(el));
    actions.appendChild(closeBtn);

    el.append(prefix, body, actions);
    root.appendChild(el);

    if (durationMs > 0) {
      setTimeout(() => dismissToast(el), durationMs);
    }
    return el;
  }

  function setButtonState(btn, state, label) {
    if (!btn) return;
    const prevTimer = btnTimers.get(btn);
    if (prevTimer) {
      clearTimeout(prevTimer);
      btnTimers.delete(btn);
    }
    if (!btn.dataset.origHtml) {
      btn.dataset.origHtml = btn.innerHTML;
      btn.dataset.origWidth = `${Math.ceil(btn.getBoundingClientRect().width)}px`;
    }
    btn.classList.remove('is-loading', 'is-success', 'is-error');
    btn.removeAttribute('aria-busy');

    if (state === 'loading') {
      btn.disabled = true;
      btn.setAttribute('aria-busy', 'true');
      btn.classList.add('is-loading');
      if (btn.dataset.origWidth && btn.dataset.origWidth !== '0px') {
        btn.style.minWidth = btn.dataset.origWidth;
      }
      btn.innerHTML = `<span class="btn-spinner" aria-hidden="true"></span><span>${esc(label || 'Working...')}</span>`;
      return;
    }

    if (state === 'success') {
      btn.disabled = false;
      btn.classList.add('is-success');
      btn.textContent = `✓ ${label || 'Done'}`;
      btnTimers.set(btn, setTimeout(() => setButtonState(btn, 'idle'), 1800));
      return;
    }

    if (state === 'error') {
      btn.disabled = false;
      btn.classList.add('is-error');
      btn.textContent = `✕ ${label || 'Try again'}`;
      btnTimers.set(btn, setTimeout(() => setButtonState(btn, 'idle'), 2200));
      return;
    }

    btn.disabled = false;
    btn.style.minWidth = '';
    btn.innerHTML = btn.dataset.origHtml;
  }

  function friendlyHttpError(status, serverMsg = '', isOffline = false, isTimeout = false) {
    if (isOffline) return 'You appear to be offline. Check your internet connection and try again.';
    if (isTimeout) return 'The request took too long to respond. Please try again.';
    const safeMsg = typeof serverMsg === 'string' && serverMsg.length <= 240 ? serverMsg : '';
    if (status === 400) return safeMsg || 'Please double-check the highlighted fields and try again.';
    if (status === 401) return safeMsg || 'Your session has expired. Please sign in again.';
    if (status === 402) return safeMsg || 'This action requires a higher plan tier.';
    if (status === 403) return safeMsg || 'You do not have permission for this action. Refresh the page and retry.';
    if (status === 404) return safeMsg || 'The requested item could not be found or was deleted.';
    if (status === 409) return safeMsg || 'This record conflicts with its current state. Refresh and try again.';
    if (status === 429) return safeMsg || 'Too many attempts. Please wait a moment before trying again.';
    if (status >= 500) return 'Server encountered a temporary issue. Please try again in a few seconds.';
    return safeMsg || 'Could not complete the request. Please try again.';
  }

  async function httpRequest(url, options = {}, { timeoutMs = 20000 } = {}) {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      throw Object.assign(new Error(friendlyHttpError(0, '', true, false)), { status: 0, code: 'OFFLINE', retryable: true });
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const resp = await fetch(url, { ...options, signal: controller.signal });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        const message = friendlyHttpError(resp.status, data.error || '');
        throw Object.assign(new Error(message), {
          status: resp.status,
          code: data.code || 'HTTP_ERROR',
          retryable: resp.status === 429 || resp.status >= 500
        });
      }
      return data;
    } catch (err) {
      if (err && err.status !== undefined) throw err;
      if (err && err.name === 'AbortError') {
        throw Object.assign(new Error(friendlyHttpError(0, '', false, true)), { status: 0, code: 'TIMEOUT', retryable: true });
      }
      throw Object.assign(new Error('Network error while connecting to ChasePacket. Check your connection and retry.'), {
        status: 0,
        code: 'NETWORK_ERROR',
        retryable: true
      });
    } finally {
      clearTimeout(timer);
    }
  }

  function uploadWithProgress(url, formData, onProgress, { timeoutMs = 60000 } = {}) {
    return new Promise((resolve, reject) => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        return reject(Object.assign(new Error(friendlyHttpError(0, '', true, false)), { status: 0, retryable: true }));
      }
      const xhr = new XMLHttpRequest();
      xhr.open('POST', url, true);
      xhr.timeout = timeoutMs;
      xhr.upload.onprogress = (evt) => {
        if (evt.lengthComputable && typeof onProgress === 'function') {
          onProgress(Math.round((evt.loaded / evt.total) * 100));
        }
      };
      xhr.onload = () => {
        let data = {};
        try { data = JSON.parse(xhr.responseText || '{}'); } catch {}
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve(data);
        } else {
          reject(Object.assign(new Error(friendlyHttpError(xhr.status, data.error || '')), {
            status: xhr.status,
            code: data.code || 'HTTP_ERROR',
            retryable: xhr.status === 429 || xhr.status >= 500
          }));
        }
      };
      xhr.ontimeout = () => reject(Object.assign(new Error(friendlyHttpError(0, '', false, true)), { status: 0, retryable: true }));
      xhr.onerror = () => reject(Object.assign(new Error('Upload interrupted. Check your connection and try again.'), { status: 0, retryable: true }));
      xhr.send(formData);
    });
  }

  function setFieldError(inputEl, message) {
    if (!inputEl) return;
    const field = inputEl.closest('.field');
    if (field) field.classList.add('has-error');
    inputEl.setAttribute('aria-invalid', 'true');
    const errId = `${inputEl.id || inputEl.name || 'field'}-err`;
    let errEl = field ? field.querySelector('.field-error') : inputEl.parentElement?.querySelector('.field-error');
    if (!errEl) {
      errEl = document.createElement('span');
      errEl.id = errId;
      errEl.className = 'field-error';
      errEl.setAttribute('role', 'alert');
      inputEl.insertAdjacentElement('afterend', errEl);
    }
    inputEl.setAttribute('aria-describedby', errEl.id);
    errEl.textContent = message;
  }

  function clearFormErrors(formEl) {
    if (!formEl) return;
    formEl.querySelectorAll('.field.has-error').forEach((f) => f.classList.remove('has-error'));
    formEl.querySelectorAll('[aria-invalid="true"]').forEach((el) => {
      el.removeAttribute('aria-invalid');
      el.removeAttribute('aria-describedby');
    });
    formEl.querySelectorAll('.field-error').forEach((e) => e.remove());
  }

  function validateForm(formEl) {
    clearFormErrors(formEl);
    let firstInvalid = null;
    const controls = [...formEl.querySelectorAll('input, select, textarea')].filter((el) => !el.disabled && el.type !== 'hidden');
    for (const el of controls) {
      if (!el.checkValidity()) {
        const msg = el.validity.valueMissing
          ? 'This field is required.'
          : el.validity.typeMismatch
            ? `Please enter a valid ${el.type === 'email' ? 'email address' : el.type === 'url' ? 'URL (https://...)' : 'value'}.`
            : el.validity.tooShort
              ? `Please enter at least ${el.minLength} characters.`
              : el.validity.patternMismatch
                ? (el.getAttribute('pattern') === '[0-9]{6}' ? 'Please enter exactly 6 digits.' : 'Please match the required format.')
                : el.validationMessage || 'Invalid value.';
        setFieldError(el, msg);
        if (!firstInvalid) firstInvalid = el;
      }
    }
    if (firstInvalid) {
      firstInvalid.focus();
      return false;
    }
    return true;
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

  function openModal(modalEl, triggerEl = null) {
    if (!modalEl) return;
    if (triggerEl) lastModalTrigger.set(modalEl, triggerEl);
    modalEl.classList.remove('hidden', 'is-closing');
    document.body.classList.add('modal-open');
    const focusTarget = modalEl.querySelector('button, input, select, textarea, a[href]');
    if (focusTarget) setTimeout(() => focusTarget.focus(), 40);
  }

  function closeModal(modalEl) {
    if (!modalEl || modalEl.classList.contains('hidden')) return;
    modalEl.classList.add('is-closing');
    setTimeout(() => {
      modalEl.classList.add('hidden');
      modalEl.classList.remove('is-closing');
      const anyOpen = document.querySelector('.modal-backdrop:not(.hidden)');
      if (!anyOpen) document.body.classList.remove('modal-open');
      const prev = lastModalTrigger.get(modalEl);
      if (prev && typeof prev.focus === 'function') prev.focus();
    }, 160);
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      const openModals = [...document.querySelectorAll('.modal-backdrop:not(.hidden)')];
      if (openModals.length > 0) closeModal(openModals[openModals.length - 1]);
    }
  });

  document.addEventListener('click', (e) => {
    if (e.target && e.target.classList && e.target.classList.contains('modal-backdrop')) {
      closeModal(e.target);
    }
  });

  window.ChaseUI = {
    esc,
    toast,
    setButtonState,
    friendlyHttpError,
    httpRequest,
    uploadWithProgress,
    setFieldError,
    clearFormErrors,
    validateForm,
    copyTextReliable,
    openModal,
    closeModal
  };
})();
