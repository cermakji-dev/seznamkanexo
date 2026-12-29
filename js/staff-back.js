/* Zpět z administrace a Vstupu jedním klikem tam, odkud člověk přišel (web, seznamka,
   administrace). Záložky uvnitř sekce se přeskakují, takže se nemusí proklikávat zpátky. */
(() => {
  'use strict';
  const SECTIONS = ['/admin/', '/vstup/'];
  const here = SECTIONS.find((s) => location.pathname.includes(s));
  if (!here) return;
  // Vstup se otevírá z administrace: návrat z administrace ho přeskočí, opačně ne.
  const SKIP = { '/admin/': ['/admin/', '/vstup/'], '/vstup/': ['/vstup/'] }[here];
  const KEY = 'nexo-back:' + here;
  const parse = (u) => {
    if (!u) return null;
    try { const x = new URL(u, location.href); return x.origin === location.origin ? x : null; }
    catch { return null; }
  };
  const inside = (u) => SKIP.some((s) => u.pathname.includes(s));
  const label = (u) => u.pathname.includes('/app/') ? 'Zpět do seznamky'
    : u.pathname.includes('/admin/') ? 'Zpět do administrace'
    : u.pathname.includes('/vstup/') ? 'Zpět na Vstup' : 'Zpět na web';

  // Odkud jsme přišli: odkaz z předchozí stránky, jinak poslední známý cíl v této záložce prohlížeče.
  let target = null;
  try { target = parse(sessionStorage.getItem(KEY)); } catch { /* bez úložiště */ }
  if (target && inside(target)) target = null;
  const ref = parse(document.referrer);
  if (ref && !inside(ref)) {
    target = ref;
    try { sessionStorage.setItem(KEY, ref.href); } catch { /* bez úložiště */ }
  }

  function paint() {
    for (const link of document.querySelectorAll('[data-staff-back]')) {
      const text = target ? label(target) : 'Zpět na web';
      if (target) link.href = target.href;
      link.title = text;
      link.setAttribute('aria-label', text);
      const l = link.querySelector('.staff-back-label');
      if (l) l.textContent = text;
    }
  }
  paint();

  // Najde v historii poslední stránku mimo tuto sekci a skočí na ni (zachová posun stránky).
  function traverse() {
    const nav = window.navigation;
    if (!nav?.currentEntry || typeof nav.entries !== 'function' || typeof nav.traverseTo !== 'function') return false;
    const entries = nav.entries();
    for (let i = nav.currentEntry.index - 1; i >= 0; i--) {
      const u = parse(entries[i]?.url);
      if (!u) return false;
      if (!inside(u)) { nav.traverseTo(entries[i].key); return true; }
    }
    return false;
  }

  document.addEventListener('click', (event) => {
    const link = event.target.closest('[data-staff-back]');
    if (!link || event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (traverse()) return;
    // Sekce má v historii jen jeden záznam, takže krok zpět vede přímo na předchozí stránku.
    if (ref && !inside(ref) && history.length > 1) { history.back(); return; }
    location.href = target ? target.href : link.getAttribute('href');
  });
})();
