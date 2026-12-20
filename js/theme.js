/* Světlý / tmavý režim. Načítá se v <head> synchronně, aby stránka neproblikla.
   Bez uložené volby se řídí systémem (a sleduje jeho změny). Volba je společná pro web, seznamku i administraci. */
(() => {
  const KEY = 'nexo-theme';
  const mq = window.matchMedia ? matchMedia('(prefers-color-scheme: light)') : null;
  const stored = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
  const current = () => stored() || (mq && mq.matches ? 'light' : 'dark');
  const SUN = '<svg viewBox="0 0 24 24" class="ic" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
  const MOON = '<svg viewBox="0 0 24 24" class="ic" aria-hidden="true"><path d="M20.5 14.5A8.5 8.5 0 1 1 9.5 3.5a7 7 0 0 0 11 11Z"/></svg>';
  function apply(t) {
    document.documentElement.dataset.theme = t;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = t === 'light' ? '#f5f2f9' : '#07060b';
    document.querySelectorAll('[data-theme-toggle]').forEach((b) => {
      const next = t === 'light' ? 'tmavý' : 'světlý';
      b.innerHTML = t === 'light' ? MOON : SUN;
      b.setAttribute('aria-label', `Přepnout na ${next} režim`);
      b.title = `Přepnout na ${next} režim`;
    });
  }
  apply(current());
  if (mq && mq.addEventListener) mq.addEventListener('change', () => { if (!stored()) apply(current()); });
  addEventListener('storage', (e) => { if (e.key === KEY) apply(current()); });
  document.addEventListener('DOMContentLoaded', () => apply(current()));
  document.addEventListener('click', (e) => {
    if (!e.target.closest('[data-theme-toggle]')) return;
    const t = current() === 'light' ? 'dark' : 'light';
    try { localStorage.setItem(KEY, t); } catch { /* bez úložiště jen pro tuto stránku */ }
    apply(t);
  });
  window.NexoTheme = { get: current, set: (t) => { try { localStorage.setItem(KEY, t); } catch { /* */ } apply(t); } };
})();
