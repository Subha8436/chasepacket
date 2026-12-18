function trackPublicEvent(eventName, metadata = {}) {
  fetch('/api/analytics/track', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ event_name: eventName, metadata }),
    keepalive: true
  }).catch(() => {});
}

const params = new URLSearchParams(window.location.search);
if (params.get('ref') === 'portal') {
  trackPublicEvent('portal_referral_click', { path: window.location.pathname });
}
trackPublicEvent('landing_view', { ref: params.get('ref') || 'direct' });

document.querySelectorAll('[data-track]').forEach((el) => {
  el.addEventListener('click', () => {
    trackPublicEvent(el.getAttribute('data-track'), {
      cta: el.getAttribute('data-cta') || el.getAttribute('href') || ''
    });
  });
});
