function showPreferences() {
  window.__tcfapi('displayConsentUi', 2, () => {});
}

document.addEventListener('click', event => {
  if (event.defaultPrevented || event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const link = event.target.closest?.('[data-cmp-preferences]');
  if (!link || location.origin !== 'https://estudiemos.ar') return;
  try {
    let ready = false;
    window.__tcfapi?.('ping', 2, data => { ready = data?.cmpLoaded === true && data.cmpStatus === 'loaded'; });
    if (!ready) return;
    link.closest('.account-shell')?.querySelector('[data-account-close]')?.click();
    showPreferences();
    event.preventDefault();
  } catch (_) {
    // Keep the normal settings-page link usable if the CMP is unavailable.
  }
});

if (document.querySelector('[data-cmp-settings-page]') && new URLSearchParams(location.search).has('preferencias')) {
  const status = document.querySelector('[data-cmp-status]');
  const link = document.querySelector('[data-cmp-preferences]');
  const label = link.textContent;
  const unavailable = () => {
    status.hidden = false;
    status.textContent = 'No pudimos abrir las preferencias. Este intento no otorga consentimiento.';
    link.textContent = 'Reintentar';
  };
  status.hidden = false;
  status.textContent = 'Abriendo las preferencias…';
  // A blocked SDK can leave a stub that queues commands but never replies.
  const timeout = setTimeout(() => {
    // Some providers show the detail panel without a second cmpuishown event.
    let visible = false;
    try {
      window.__tcfapi?.('ping', 2, data => { visible = data?.displayStatus === 'visible'; });
    } catch (_) { /* Unavailable CMP. */ }
    if (visible) status.hidden = true;
    else unavailable();
  }, 8000);
  let requested = false;
  try {
    window.__tcfapi('addEventListener', 2, (data, success) => {
      if (!success || data?.cmpStatus === 'error') {
        clearTimeout(timeout);
        unavailable();
        return;
      }
      if (data?.cmpStatus !== 'loaded') return;
      if (data.eventStatus === 'tcloaded') {
        if (requested) return;
        requested = true;
        try { showPreferences(); }
        catch (_) { clearTimeout(timeout); unavailable(); }
        return;
      }
      if (!['cmpuishown', 'useractioncomplete'].includes(data.eventStatus)) return;
      clearTimeout(timeout);
      status.hidden = true;
      link.textContent = label;
      if (Number.isInteger(data.listenerId)) window.__tcfapi('removeEventListener', 2, () => {}, data.listenerId);
    });
  } catch (_) {
    clearTimeout(timeout);
    unavailable();
  }
}
