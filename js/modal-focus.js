/* Okna (#modal) pro klávesnici a čtečky: fokus jde do okna, Tab v něm zůstane a po zavření se vrátí na původní místo. */
(() => {
  const root = document.getElementById('modal');
  if (!root) return;
  const SEL = 'a[href],button,input:not([type=hidden]),select,textarea,summary,[tabindex]:not([tabindex="-1"])';
  const isOpen = () => root.classList.contains('open');
  let opener = null, wasOpen = false;
  new MutationObserver(() => {
    const open = isOpen(), active = document.activeElement;
    if (open) {
      const box = root.querySelector('[role=dialog]');
      if (!box) return;
      if (!wasOpen) opener = active && active !== document.body && !root.contains(active) ? active : null;
      wasOpen = true;
      if (!box.hasAttribute('aria-label')) {
        const title = box.querySelector('h1,h2,h3')?.textContent.trim();
        if (title) box.setAttribute('aria-label', title);
      }
      // Fokus na samotné okno: na telefonu tak nevyskočí klávesnice.
      if (!root.contains(active)) { box.tabIndex = -1; box.focus({ preventScroll: true }); }
    } else if (wasOpen) {
      wasOpen = false;
      const back = opener; opener = null;
      if (back?.isConnected && (!active || active === document.body) && !back.matches('input,textarea,select')) back.focus({ preventScroll: true });
    }
  }).observe(root, { attributes: true, attributeFilter: ['class'], childList: true });
  document.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Tab' || ev.defaultPrevented || !isOpen()) return;
    const items = [...root.querySelectorAll(SEL)].filter((e) => !e.disabled && e.getClientRects().length);
    if (!items.length) { ev.preventDefault(); return; }
    const active = document.activeElement, first = items[0], last = items[items.length - 1];
    const outside = !items.includes(active);
    if (ev.shiftKey ? active === first || outside : active === last || !root.contains(active)) {
      ev.preventDefault();
      (ev.shiftKey ? last : first).focus();
    }
  });
})();
