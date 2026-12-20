/* Back through the real browser history, including admin hash tabs and app scroll state. */
(() => {
  'use strict';
  function local(url) {
    try { return !!url && new URL(url, location.href).origin === location.origin; }
    catch { return false; }
  }
  function canGoBack() {
    try {
      if (window.navigation?.currentEntry && typeof window.navigation.entries === 'function') {
        const previous = window.navigation.entries().find(e => e.index === window.navigation.currentEntry.index - 1);
        if (previous) return local(previous.url);
      }
    } catch { /* Older browsers use the document referrer below. */ }
    return history.length > 1 && local(document.referrer);
  }
  document.addEventListener('click', event => {
    const link = event.target.closest('[data-staff-back]');
    if (!link || event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    if (canGoBack()) {
      event.preventDefault();
      history.back();
    }
    // A direct visit has no known NEXO predecessor: keep the ordinary home link.
  });
})();
