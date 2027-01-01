// Stará adresa vede na queero.eu (stejný server).
if (location.hostname === 'nexo.juren-solutions.eu') location.replace('https://queero.eu' + location.pathname + location.search + location.hash);
/* Tři režimy vzhledu: světlý, tmavý, barevný (+ podle systému = světlý/tmavý).
   Načítá se v <head> synchronně, aby stránka neproblikla. Volba je společná pro web, seznamku,
   administraci i Vstup (stejný localStorage). */
// Přihlášený uživatel seznamky uvidí hned kostru stránky, ne prázdnou obrazovku (css/warmth.css, .d-skel).
try {
  if (/\/app\/(index\.html)?$/.test(location.pathname) && !/token_hash|code=/.test(location.search) && Object.keys(localStorage).some((k) => /^sb-.+-auth-token$/.test(k)))
    document.documentElement.dataset.boot = ['', '#okoli'].includes(location.hash) ? 'grid' : 'view';
} catch {}
(() => {
  const KEY = 'nexo-theme';
  const THEMES = ['light', 'dark', 'color'];
  const mq = window.matchMedia ? matchMedia('(prefers-color-scheme: light)') : null;
  const stored = () => { try { const v = localStorage.getItem(KEY); return THEMES.includes(v) ? v : null; } catch { return null; } };
  const current = () => stored() || (mq && mq.matches ? 'light' : 'dark');
  const META = { light: '#f5f2f9', dark: '#0b0a0c', color: '#f8edf5' };
  const svg = (p) => `<svg viewBox="0 0 24 24" class="ic" aria-hidden="true">${p}</svg>`;
  const ICON = {
    light: svg('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'),
    dark: svg('<path d="M20.5 14.5A8.5 8.5 0 1 1 9.5 3.5a7 7 0 0 0 11 11Z"/>'),
    color: svg('<path d="M12 3a9 9 0 1 0 0 18c1.1 0 1.8-.9 1.8-1.9 0-.5-.2-.9-.5-1.3-.3-.3-.5-.8-.5-1.3 0-1 .8-1.8 1.9-1.8H17a4.5 4.5 0 0 0 4.5-4.5C21.5 6.4 17.2 3 12 3Z"/><circle cx="7.5" cy="11.5" r="1.2"/><circle cx="10.5" cy="7.5" r="1.2"/><circle cx="15.5" cy="7.8" r="1.2"/>'),
    system: svg('<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>'),
    check: '<svg viewBox="0 0 24 24" class="ic tm-check" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
  };
  const NAME = { light: 'Světlý', dark: 'Tmavý', color: 'Barevný' };
  const NOTE = { light: 'Čistý a střídmý', dark: 'Elegantní, na noc', color: 'Hravý a romantický', system: 'Světlý nebo tmavý podle zařízení' };

  function apply(t) {
    document.documentElement.dataset.theme = t;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = META[t];
    document.querySelectorAll('[data-d="appearance"]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.theme === t)));
    document.querySelectorAll('[data-theme-toggle]').forEach((b) => {
      b.innerHTML = ICON[t];
      b.setAttribute('aria-label', `Vzhled: ${NAME[t]}. Změnit`);
      b.title = `Vzhled: ${NAME[t]}`;
      b.setAttribute('aria-haspopup', 'menu');
    });
    const m = document.getElementById('themeMenu');
    if (m) fillMenu(m);
  }
  function fillMenu(m) {
    const sel = stored() || 'system';
    const row = (k) => `<button type="button" role="menuitemradio" aria-checked="${sel === k}" data-theme-set="${k}">${ICON[k]}<span>${NAME[k] || 'Podle systému'}<small>${NOTE[k]}</small></span>${ICON.check}</button>`;
    m.innerHTML = THEMES.map(row).join('') + '<div class="tm-sep" role="separator"></div>' + row('system');
  }
  function openMenu(btn) {
    let m = document.getElementById('themeMenu');
    if (m && !m.hidden && m.parentElement === btn.parentElement) { closeMenu(); return; }
    if (!btn.parentElement.classList.contains('theme-wrap')) {
      const w = document.createElement('span'); w.className = 'theme-wrap';
      btn.replaceWith(w); w.appendChild(btn);
    }
    if (!m) { m = document.createElement('div'); m.id = 'themeMenu'; m.className = 'theme-menu'; m.setAttribute('role', 'menu'); m.setAttribute('aria-label', 'Vzhled'); }
    btn.parentElement.appendChild(m);
    fillMenu(m); m.hidden = false;
    btn.setAttribute('aria-expanded', 'true');
    m.querySelector('[aria-checked="true"]')?.focus();
  }
  function closeMenu() {
    const m = document.getElementById('themeMenu');
    if (m) m.hidden = true;
    document.querySelectorAll('[data-theme-toggle]').forEach((b) => b.setAttribute('aria-expanded', 'false'));
  }
  const valid = k => [...THEMES, 'system'].includes(k);
  function set(k, notify = true) {
    if (!valid(k)) return false;
    try { if (k === 'system') localStorage.removeItem(KEY); else localStorage.setItem(KEY, k); } catch { /* jen pro tuto stránku */ }
    apply(k === 'system' ? current() : k);
    if (notify) window.dispatchEvent(new CustomEvent('nexo-theme-change', { detail: k }));
    return true;
  }

  apply(current());
  if (mq && mq.addEventListener) mq.addEventListener('change', () => { if (!stored()) apply(current()); });
  addEventListener('storage', (e) => { if (e.key === KEY) apply(current()); });
  document.addEventListener('DOMContentLoaded', () => apply(current()));
  document.addEventListener('click', (e) => {
    const opt = e.target.closest('[data-theme-set]');
    if (opt) { set(opt.dataset.themeSet); closeMenu(); document.querySelector('[data-theme-toggle]')?.focus(); return; }
    const btn = e.target.closest('[data-theme-toggle]');
    if (btn) { openMenu(btn); return; }
    if (!e.target.closest('#themeMenu')) closeMenu();
  });
  document.addEventListener('keydown', (e) => {
    const m = document.getElementById('themeMenu');
    if (!m || m.hidden) return;
    if (e.key === 'Escape') { closeMenu(); document.querySelector('[data-theme-toggle]')?.focus(); }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const items = [...m.querySelectorAll('[data-theme-set]')];
      const i = items.indexOf(document.activeElement);
      items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length].focus();
      e.preventDefault();
    }
  });
  window.NexoTheme = { get: () => document.documentElement.dataset.theme || current(), set, valid };
})();

/* Přepnutí web ↔ seznamka: styly a skripty druhé části se v klidu stáhnou dopředu do mezipaměti. */
(() => {
  const app = /\/app\/(index\.html)?$/.test(location.pathname);
  const web = /^\/(index\.html)?$/.test(location.pathname);
  if ((!app && !web) || navigator.connection?.saveData) return;
  addEventListener('load', () => setTimeout(async () => {
    try {
      const page = new URL(app ? '../' : 'app/', location.href);
      const html = await (await fetch(page, { priority: 'low' })).text();
      for (const [, src] of html.matchAll(/(?:src|href)="((?:\.\.\/)?dist\/[^"]+)"/g))
        fetch(new URL(src, page), { priority: 'low' }).then((r) => r.blob()).catch(() => {});
    } catch {}
  }, 1500), { once: true });
})();
