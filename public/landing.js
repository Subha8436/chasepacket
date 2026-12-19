function trackPublicEvent(eventName, metadata = {}) {
  fetch('/api/analytics/track', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ event_name: eventName, metadata }),
    keepalive: true
  }).catch(() => {});
}

function cleanRef(val) {
  return String(val || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 40);
}

const params = new URLSearchParams(window.location.search);
const incomingRef = cleanRef(params.get('ref'));
if (incomingRef) {
  try { sessionStorage.setItem('cp_ref', incomingRef); } catch {}
}

let activeRef = incomingRef;
if (!activeRef) {
  try { activeRef = cleanRef(sessionStorage.getItem('cp_ref')); } catch {}
}

if (incomingRef === 'portal') {
  trackPublicEvent('portal_referral_click', { path: window.location.pathname, ref: 'portal' });
}

const isSeoPage = window.location.pathname.startsWith('/for/') || window.location.pathname.startsWith('/compare/');
trackPublicEvent(isSeoPage ? 'seo_page_view' : 'landing_view', {
  ref: activeRef || 'direct',
  path: window.location.pathname
});

// Carry ref attribution into /app signup links without altering existing query params
if (activeRef) {
  document.querySelectorAll('a[href^="/app"]').forEach((link) => {
    try {
      const targetUrl = new URL(link.getAttribute('href'), window.location.origin);
      if (!targetUrl.searchParams.get('ref')) {
        targetUrl.searchParams.set('ref', activeRef);
        link.setAttribute('href', targetUrl.pathname + targetUrl.search + targetUrl.hash);
      }
    } catch {}
  });
}

document.querySelectorAll('[data-track]').forEach((el) => {
  el.addEventListener('click', () => {
    trackPublicEvent(el.getAttribute('data-track'), {
      cta: el.getAttribute('data-cta') || el.getAttribute('href') || '',
      ref: activeRef || 'direct'
    });
  });
});
