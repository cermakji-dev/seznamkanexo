/* Queero — single-page app (vanilla JS, bez build kroku). */
(() => {
  'use strict';
  const D = window.NEXO_DATA;
  const I = window.ICONS;
  const $ = (s, r = document) => r.querySelector(s);
  const app = $('#app');

  /* ---------- Stav (localStorage) ---------- */

  /* ---------- Pomocné ---------- */
  /* ---------- Živá data: stejný účet jako seznamka (Supabase) ---------- */
  const CFG = window.NEXO_CONFIG;
  const sb = window.supabase && CFG ? window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
  }) : null;
  const live = { closed: true, session: null, account: null, accountSeq: 0, events: null, eventsErr: false, tickets: null, busy: false };
  let C = window.nexoMergeContent ? window.nexoMergeContent([]) : window.NEXO_CONTENT_DEFAULTS;
  const planPrice = (id) => (id === 'plus' ? Number(C.plans.plus_price) : id === 'adfree' ? Number(C.plans.adfree_price) : 0);
  async function loadContent() {
    if (!sb || !window.nexoMergeContent) return;
    const { data, error } = await sb.from('site_content').select('key,value');
    if (!error) C = window.nexoMergeContent(data);
  }
  async function loadAccess() {
    try { const {data,error}=await sb.rpc('queero_access_closed'); live.closed=!!error || data!==false; }
    catch { live.closed=true; }
  }
  async function refreshAccess() {
    if (!sb || live.session || !live.booted) return;
    const before=live.closed; await loadAccess();
    if(live.session || before===live.closed)return;
    if(live.closed){closeModal();live.events=null;live.tickets=null;render();}
    else {await Promise.all([loadContent(),loadEvents()]);render();}
  }
  const curPlan = () => live.account?.plan || 'free';
  const isPlus = () => curPlan() === 'plus';
  const errText = (e) => {
    const m = e?.message || String(e);
    if (/Invalid login/i.test(m)) return 'Špatný e-mail nebo heslo.';
    if (/not confirmed/i.test(m)) return 'E-mail ještě není potvrzený. Klikni na odkaz, který jsme ti poslali.';
    if (/already registered/i.test(m)) return 'Tento e-mail už je registrovaný. Přihlas se.';
    if (/Password should|at least 8/i.test(m)) return 'Heslo musí mít aspoň 8 znaků.';
    if (/Failed to fetch|NetworkError/i.test(m)) return 'Nepodařilo se spojit se serverem. Zkus to znovu.';
    return m;
  };
  const dt = (iso) => new Date(iso);
  const prague = (iso) => new Date(dt(iso).toLocaleDateString('sv-SE', { timeZone: 'Europe/Prague' }) + 'T12:00');
  const dayShort = (iso) => ['Ne', 'Po', 'Út', 'St', 'Čt', 'Pá', 'So'][prague(iso).getDay()];
  const dmy = (iso) => `${prague(iso).getDate()}. ${prague(iso).getMonth() + 1}.`;
  // Akce se konají v Praze: čas i den ukazujeme pražský, i když je návštěvník v jiném pásmu.
  const hm = (iso) => dt(iso).toLocaleTimeString('cs-CZ', { timeZone: 'Europe/Prague', hour: '2-digit', minute: '2-digit' });
  const STATUS = { reserved: ['Platba u vstupu', 'st-res'], paid: ['Zaplaceno', 'st-paid'], checked_in: ['Odbaveno', 'st-in'], cancelled: ['Zrušeno', 'st-cx'] };

  async function loadAccount() {
    const owner = live.session?.user?.id, seq = ++live.accountSeq;
    if (!sb || !owner) { live.account = null; window.NexoStaffNav?.update(null); return; }
    try {
      const { data, error } = await sb.rpc('my_account');
      if (owner !== live.session?.user?.id || seq !== live.accountSeq) return;
      const account = error ? null : (Array.isArray(data) ? data[0] : data) || null;
      live.account = account?.user_id === owner ? account : null;
      window.NexoStaffNav?.update(live.account);
    } catch { if (owner === live.session?.user?.id && seq === live.accountSeq) { live.account = null; window.NexoStaffNav?.update(null); } }
  }
  async function loadEvents() {
    if (!sb) { live.events = []; live.eventsErr = true; return; }
    const { data, error } = await sb.rpc('event_list', { p_limit: 200 });
    live.eventsErr = !!error;
    live.events = error ? [] : data;
  }
  async function loadTickets() {
    if (!sb || !live.session) { live.tickets = []; return; }
    const { data, error } = await sb.rpc('my_tickets');
    live.tickets = error ? [] : data;
    if (error) toast(esc(errText(error)));
  }

  /* Skutečný QR kód (knihovna qrcode-generator) */
  function realQr(text, px = 220) {
    if (!window.qrcode) return `<div class="qr-fallback">${esc(text)}</div>`;
    const q = window.qrcode(0, 'M');
    q.addData(text); q.make();
    const n = q.getModuleCount();
    let d = '';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`;
    return `<svg class="qr real-qr" viewBox="-3 -3 ${n + 6} ${n + 6}" width="${px}" height="${px}" shape-rendering="crispEdges" role="img" aria-label="QR kód ${esc(text)}"><rect x="-3" y="-3" width="${n + 6}" height="${n + 6}" fill="#fff"/><path d="${d}" fill="#0a0710"/></svg>`;
  }
  const kc = (n) => `${Math.round(n).toLocaleString('cs-CZ')} Kč`;
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const planName = (id = curPlan()) => D.plans.find((p) => p.id === id).name;
  const hash = (str) => [...str].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
  const venueName = { heaven: 'Heaven Club', pitch: 'The Pitch', friends: 'Friends', nexo: 'Queero', b52: 'B52 bar', pianobar: 'Piano Bar', saints: 'The Saints', flirt: 'Café Bar Flirt', hacko: 'Bar Club H46', butbar: 'BUT Bar', lemon: 'Lemon Music Club', ikarus: 'Bar Ikarus', qcafe: 'Q Café', kacecko: 'KáCéčko', triocasci: 'Tři ocásci', stud: 'STUD', ostrava: 'Ostravský měsíc hrdosti' };
  // Co o sobě podniky uvádějí na vlastním webu. Portál pro podniky to umí přepsat.
  const VENUE_FACTS = {
    b52: { hours: 'Denně 17:00–24:00, Pá a So do 03:00', regular: 'Út | Karaoke' },
    qcafe: { hours: 'Út–So 15:00–02:00' },
  };


  function toast(msg) {
    const t = $('#toast');
    t.innerHTML = msg;
    t.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => t.classList.remove('show'), 2600);
  }

  function modal(html, cls = '') {
    const m = $('#modal');
    m.innerHTML = `<div class="modal-backdrop" data-act="close-modal"></div>
      <div class="modal ${cls}" role="dialog" aria-modal="true">
        <button class="modal-x" data-act="close-modal" aria-label="Zavřít">${I('x')}</button>${html}</div>`;
    m.classList.add('open');
    document.body.style.overflow = 'hidden';
  }
  function closeModal() {
    $('#modal').classList.remove('open');
    $('#modal').innerHTML = '';
    document.body.style.overflow = '';
  }

  /* Dekorativní QR (demo) — deterministicky z textu. */
  function qr(text, size = 120) {
    const n = 25, cell = size / n;
    let seed = hash(text);
    const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) >>> 16) & 1;
    const finder = (x, y) => x < 7 && y < 7 || x >= n - 7 && y < 7 || x < 7 && y >= n - 7;
    let rects = '';
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      let on;
      if (finder(x, y)) {
        const fx = x >= n - 7 ? x - (n - 7) : x, fy = y >= n - 7 ? y - (n - 7) : y;
        on = fx === 0 || fx === 6 || fy === 0 || fy === 6 || (fx >= 2 && fx <= 4 && fy >= 2 && fy <= 4);
      } else on = rnd();
      if (on) rects += `<rect x="${(x * cell).toFixed(2)}" y="${(y * cell).toFixed(2)}" width="${cell.toFixed(2)}" height="${cell.toFixed(2)}"/>`;
    }
    return `<svg class="qr" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" aria-label="QR kód"><rect width="${size}" height="${size}" fill="#fff" rx="6"/><g fill="#0b0912" transform="translate(${size * 0.06} ${size * 0.06}) scale(0.88)">${rects}</g></svg>`;
  }

  /* ---------- Ilustrace (bez fotek, čisté SVG/CSS) ---------- */




  /* ---------- Navigace ---------- */
  const NAV = [
    ['seznamka', 'Seznamka', 'heart'],
    ['komunita', 'Komunita', 'compass'],
    ['mista', 'Místa', 'pin'],
    ['clenstvi', 'Členství', 'gem'],
  ];
  // Popisek účtu z minula, aby lišta při otevření neposkočila z „Přihlásit“ na jméno.
  function readChip() {
    try {
      const c = JSON.parse(localStorage.getItem('nexo-chip') || 'null');
      const user = window.NexoStaffNav?.sessionUser?.();
      return c && user && c.user === user ? c : null;
    } catch { return null; }
  }
  function saveChip(c) { try { localStorage.setItem('nexo-chip', JSON.stringify(c)); } catch {} }
  function renderChrome(route) {
    const href = (r) => (r === 'seznamka' ? 'app/' : `#${r}`);
    const section = VENUE_TITLE[route] || Object.values(placeKeys).includes(route) ? 'mista' : route; // stránky podniků patří pod Místa
    $('#nav').innerHTML = NAV.map(([r, l]) => `<a href="${href(r)}" class="${section === r ? 'active' : ''}">${l}</a>`).join('');
    const tabs = [['', 'Domů', 'home'], ...NAV.slice(0, 3), ['ucet', 'Účet', 'user']];
 $('#tabbar').innerHTML = tabs.map(([r, l, ic]) => `<a href="${href(r)}" class="${section === r ? 'active' : ''}">${I(ic)}<span>${l}</span></a>`).join('');
    const chip = $('#planChip');
    const early = !live.booted && !live.session && readChip();
    if (early) {
      chip.className = `plan-chip ${early.plan || ''}`;
      chip.innerHTML = early.plus ? `${I('user')}<span class="grad-text plan-plus-label">Queero+</span><i class="plan-plus-dot" aria-hidden="true">+</i>` : `${I('user')}<span>${esc(early.label)}</span>`;
    } else if (!live.session) {
      chip.className = 'plan-chip';
      chip.setAttribute('href', '#ucet');
      chip.innerHTML = `${I('user')}<span>Přihlásit</span>`;
    } else {
      const a = live.account;
      chip.className = `plan-chip ${curPlan()}`;
      const label = a?.display_name || (a?.email || '').split('@')[0] || 'Účet';
      chip.innerHTML = isPlus() ? `${I('user')}<span class="grad-text plan-plus-label">Queero+</span><i class="plan-plus-dot" aria-hidden="true">+</i>` : `${I('user')}<span>${esc(label)}</span>`;
      if (a) saveChip({ user: live.session.user.id, label, plan: curPlan(), plus: isPlus() });
    }
    chip.setAttribute('aria-label', chip.textContent.trim() === 'Queero+' ? 'Účet Queero+' : (chip.textContent.trim() || 'Účet'));
  }

  /* ---------- Místa: přehled všech podniků ---------- */
  const CITIES = ['Praha', 'Brno', 'Ostrava'];
  const KINDS = { kluby: 'Kluby', bary: 'Bary a kavárny', spolky: 'Centra a spolky' };
  const SPOLKY = ['KáCéčko', 'STUD', 'Ostravský měsíc hrdosti'];
  function directory() {
    const list = [
      ...clubs().map((c) => ({ city: 'Praha', kind: 'kluby', name: c.t, address: c.where, copy: c.lead, today: c.today, photo: c.v, url: `#${c.v}`, action: 'Program' })),
      ...venuePlaces().map(([city, title, address, copy, url, hours]) => ({ city, kind: SPOLKY.includes(title) ? 'spolky' : 'bary', name: title, address, copy, hours, photo: placeKeys[title], url: `#${placeKeys[title]}`, action: 'Program' })),
    ];
    return list.sort((a, b) => a.name.localeCompare(b.name, 'cs'));
  }
  function placesPage(params) {
    const city = CITIES.includes(params.get('mesto')) ? params.get('mesto') : '';
    const kind = Object.hasOwn(KINDS, params.get('typ')) ? params.get('typ') : '';
    const all = directory();
    const href = (c, k) => { const q = new URLSearchParams({ ...(c && { mesto: c }), ...(k && { typ: k }) }).toString(); return `#mista${q ? `?${q}` : ''}`; };
    const filter = (label, items, current, to) => `<nav class="m-filter" aria-label="${label}">${[['', 'Vše'], ...items].map(([k, t]) => `<a href="${to(k)}" ${current === k ? 'aria-current="true"' : ''}>${t}</a>`).join('')}</nav>`;
    const row = (p) => {
      const out = p.url.startsWith('#') ? '' : ' target="_blank" rel="noopener"';
      const today = p.today ? (p.today === 'zavřeno' ? 'Dnes zavřeno' : `Dnes ${p.today}`) : p.hours;
      return `<li class="m-row">
        <div class="m-main"><h3><a href="${esc(p.url)}"${out}>${esc(p.name)}</a></h3><p>${esc(p.copy)}</p></div>
        <div class="m-facts"><span>${esc(p.address)}</span>${today ? `<span>${esc(today)}</span>` : ''}
          <span class="m-links"><a class="link" href="${esc(p.url)}"${out}>${p.action}</a>${p.address.includes(',') ? `<a class="link" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${p.name}, ${p.address}`)}" target="_blank" rel="noopener">Mapa</a>` : ''}</span></div>
        ${venuePhoto(p.photo, 'm-photo')}
      </li>`;
    };
    const groups = CITIES.filter((c) => !city || c === city).map((c) => {
      const rows = all.filter((p) => p.city === c && (!kind || p.kind === kind));
      return rows.length ? `<section class="m-city"><h2>${c}<small>${rows.length}</small></h2><ul>${rows.map(row).join('')}</ul></section>` : '';
    }).join('');
    return `<section class="container page m-page">
      <header class="m-head"><h1>Místa</h1><p>Kluby, bary, kavárny a spolky pro queer komunitu v Praze, Brně a Ostravě.</p></header>
      <div class="m-filters">${filter('Město', CITIES.map((c) => [c, c]), city, (c) => href(c, kind))}${filter('Typ místa', Object.entries(KINDS), kind, (k) => href(city, k))}</div>
      <div class="m-ads" data-ad-list="web"></div>
      ${groups || '<p class="muted">Tomuhle výběru zatím nic neodpovídá.</p>'}
      <p class="m-foot">Chybí tu nějaké místo, nebo chceš inzerovat? <a class="link" href="#provozovatel">Napiš nám</a> · <a class="link" href="podniky/">Pro podniky</a></p>
    </section>`;
  }

  /* ---------- Stránky ---------- */
  // Otevírací doba na dnešek z řádků jako „Bar: Po–Čt 17:00–02:00, Pá a So 18:00–03:00“. Do šesti ráno platí
  // ještě předchozí den. Co se nepodaří přečíst, to se neukáže.
  const DAYS = ['Ne', 'Po', 'Út', 'St', 'Čt', 'Pá', 'So'];
  function hoursToday(text, now = new Date()) {
    const day = new Date(now.getTime() - 6 * 3600e3).getDay();
    const covers = (spec) => /každý den|denně/i.test(spec) || spec.split(/\s+a\s+/).some((part) => {
      const [from, to = from] = part.trim().split('–').map((d) => DAYS.indexOf(d.trim()));
      if (from < 0 || to < 0) return false;
      return from <= to ? day >= from && day <= to : day >= from || day <= to;
    });
    const rows = lines(text).filter((l) => /\d/.test(l)).map((l) => {
      const [, label = '', rest] = /^(?:([^:\d]+):\s+)?(.*)$/.exec(l);
      const hit = rest.split(/,\s*/).map((x) => /^(.*?)\s+(\d{1,2}:\d{2}–\d{1,2}:\d{2})$/.exec(x)).find((m) => m && covers(m[1]));
      return hit && { label, time: hit[2] };
    });
    const open = rows.filter(Boolean);
    if (!rows.length) return '';
    return open.length ? open.map((o) => `${o.label ? o.label[0].toLowerCase() + o.label.slice(1) + ' ' : ''}${o.time}`).join(', ') : 'zavřeno';
  }
  const clubs = () => ['heaven', 'pitch', 'friends'].map((v) => ({ v, t: VENUE_TITLE[v], where: C[v].where, lead: C.places[v], today: hoursToday(C[v].hours) }));

  const PLAN_ROWS = [
    ['Seznamka: lajky', '15 denně', 'Neomezeně', 'Neomezeně'],
    ['Reklamy', 'Ano', 'Ne', 'Ne'],
    ['Filtry a vrácení swipu', '', 'ano', 'ano'],
    ['Sleva v e-shopu, až ho spustíme', '', '', '5–10 %'],
    ['Vstup do Heaven a na akce v The Pitch', '', '', '−20 %'],
    ['Akce jen pro členy', '', '', 'ano'],
    ['Přednostní registrace na akce', '', '', 'ano'],
    ['Body Queero Rewards', '', '', '1 bod za 10 Kč'],
  ];
  // Úvod: tři tarify jako přehledné karty (celé srovnání je na stránce Členství).
  function plansTable() {
    const cell = (v) => (v === 'ano' ? `<span class="yes" aria-label="ano">${I('check')}</span>` : v ? esc(v) : '<span class="no" aria-label="ne">–</span>');
    return `<div class="t-wrap"><table class="t-plans">
      <thead><tr><th scope="col"><span class="sr">Funkce</span></th>${D.plans.map((p) => `
        <th scope="col" class="${p.id === 'plus' ? 'is-plus' : ''} ${live.session && curPlan() === p.id ? 'is-current' : ''}">
          <span class="t-name">${p.id === 'plus' ? '<span class="grad-text">Queero+</span>' : esc(p.name)}</span>
          <span class="t-price">${planPrice(p.id) ? `${planPrice(p.id)} Kč <small>měsíčně</small>` : 'Zdarma'}</span>
        </th>`).join('')}</tr></thead>
      <tbody>${PLAN_ROWS.map((r) => `<tr><th scope="row">${r[0]}</th>${r.slice(1).map((v, i) => `<td class="${i === 2 ? 'is-plus' : ''}">${cell(v)}</td>`).join('')}</tr>`).join('')}</tbody>
      <tfoot><tr><td></td>${D.plans.map((p) => `<td class="${p.id === 'plus' ? 'is-plus' : ''}">${live.session && curPlan() === p.id
        ? '<span class="t-current">Tvůj tarif</span>'
        : `<button class="btn btn-sm ${p.id === 'plus' ? 'btn-plus' : 'btn-ghost'}" data-act="choose-plan" data-plan="${p.id}">${planPrice(p.id) ? 'Vybrat' : 'Přejít na Free'}</button>`}</td>`).join('')}</tr></tfoot>
    </table></div>`;
  }

  function upcoming(n) {
    const now = Date.now();
    return (live.events || []).filter((e) => dt(e.starts_at).getTime() >= now - 3 * 3600e3).slice(0, n);
  }
  const venueRoute = (e) => (e.venue === 'nexo' ? 'pitch' : e.venue);
  function programList(events, withPrice = false) {
    if (live.events === null) return `<p class="muted program-state">Načítám program…</p>`;
    if (live.eventsErr) return `<p class="muted program-state">Program se nepodařilo načíst. Obnov stránku.</p>`;
    if (!events.length) return `<p class="muted program-state">Na příští dny zatím nic nevypsáno.</p>`;
    return `<ol class="program">${events.map((e) => `<li><a href="#${venueRoute(e)}">
        <span class="p-day">${dayShort(e.starts_at)}</span>
        <span class="p-date">${dmy(e.starts_at)}</span>
        <span class="p-what"><b>${esc(eventTitle(e))}</b><small>${venueName[e.venue]}, ${hm(e.starts_at)}${e.members_only ? ', jen pro členy' : ''}</small></span>
        ${withPrice ? `<span class="p-price">${e.my_price ? kc(e.my_price) : 'Zdarma'}</span>` : ''}
      </a></li>`).join('')}</ol>`;
  }

  /* Událost do kalendáře (.ics podle RFC 5545: zvláštní znaky se escapují, řádky se lámou po 75 bajtech). */
  function calendarLink({ id, start, end, title, where, url, note, days }, cls) {
    const utc = (d) => new Date(d).toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
    const txt = (v) => String(v || '').replace(/\\/g, '\\\\').replace(/([,;])/g, '\\$1').replace(/\r?\n/g, '\\n');
    const enc = new TextEncoder();
    const fold = (line) => {
      let out = '', size = 0;
      for (const ch of line) {
        const n = enc.encode(ch).length;
        if (size + n > 73) { out += '\r\n '; size = 1; }
        out += ch; size += n;
      }
      return out;
    };
    const body = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Queero//Komunita//CS', 'BEGIN:VEVENT', `UID:${id || utc(start)}@queero.invalid`, 'DTSTAMP:' + utc(Date.now()),
      ...(days ? ['DTSTART;VALUE=DATE:' + days[0], 'DTEND;VALUE=DATE:' + days[1]] : ['DTSTART:' + utc(start), ...(end && end !== start ? ['DTEND:' + utc(end)] : [])]),
      'SUMMARY:' + txt(title), 'LOCATION:' + txt(where), ...(note ? ['DESCRIPTION:' + txt(note)] : []), ...(url ? ['URL:' + url] : []), 'END:VEVENT', 'END:VCALENDAR', ''];
    return `<a class="${cls}" download="Queero-${new Date(start).toLocaleDateString('sv-SE')}.ics" href="data:text/calendar;charset=utf-8,${encodeURIComponent(body.map(fold).join('\r\n'))}">Do kalendáře</a>`;
  }
  const venueCalendar = (e, note) => calendarLink({ id: e.id, start: e.starts_at, end: e.ends_at, title: e.title, note,
    where: [venueName[e.venue], venueData(e.venue)?.where].filter(Boolean).join(', '), url: location.origin + location.pathname + '#' + (note ? 'ucet' : venueRoute(e)) }, 'btn btn-ghost btn-block');

  const placeKeys={'B52 bar':'b52','Piano Bar':'pianobar','The Saints':'saints','Café Bar Flirt':'flirt','Bar Club H46':'hacko','BUT Bar':'butbar','Lemon Music Club':'lemon','Bar Ikarus':'ikarus','Q Café':'qcafe','KáCéčko':'kacecko','Tři ocásci · Základna':'triocasci','STUD':'stud','Ostravský měsíc hrdosti':'ostrava'};
  const places=[
 ['Praha','B52 bar','Francouzská 55/52, Praha 10','Koktejlový bar na pomezí Vinohrad a Vršovic. Karaoke, drag show a další večery.','https://www.barb52.cz/'],
 ['Praha','Piano Bar','Koubkova 15, Praha 2','Sousedský bar na Vinohradech s dlouhou historií a hlavně místní klientelou.','https://www.piano-bar.cz/'],
 ['Praha','The Saints','Polská 32, Praha 2','Malý přátelský bar na Vinohradech, dobrý na začátek večera.','https://www.saintsbar.cz/'],
 ['Praha','Café Bar Flirt','Martinská 5, Praha 1','Kavárna a bar na Starém Městě, přes den na kávu, večer na drink.','https://prague.eu/cs/objevujte/cafe-bar-flirt/'],
 ['Brno','Bar Club H46','Křížová 5, Brno','„Háčko“ na Starém Brně, bar pro komunitu od roku 1992.','https://www.nakluky.cz/kluby/brno/bar/'],
 ['Brno','BUT Bar','Husova 8a, Brno','Malý hudební bar v centru, smíšené a uvolněné publikum.','https://www.misterbandb.com/gay-guide/czech-republic/brno/50-bars-clubs'],
 ['Brno','Lemon Music Club','Pekařská 7, Brno','Hudební klub s DJ a alternativnějšími večery.','https://www.nakluky.cz/kluby/brno/bar/'],
 ['Ostrava','Bar Ikarus','Nádražní 385/34, Ostrava','Gay bar kousek od Stodolní, otevřený od roku 2000.','https://www.gayout.com/europe/czech-republic/ostrava'],
 ['Praha','Q Café','Opatovická 12, Praha 1','Kafe ve dvou, nebo večerní drink? Vezmi to přes Národní třídu. Před návštěvou mrkni na otevírací dobu.','https://q-cafe.cz/'],
 ['Praha','KáCéčko','Železná 18, Praha 1','Komunitní centrum Prague Pride. V programu najdeš otevřená odpoledne, podpůrné skupiny i tanec.','https://www.praguepride.com/program/'],
 ['Brno','Tři ocásci · Základna','třída Kpt. Jaroše 18, Brno','Veganská kavárna a komunitní prostor, kde se konají i queer setkání.','https://triocasci.cz/'],
 ['Brno','STUD','Brno · různá místa','Prozkoumej kalendář brněnského spolku. Místo setkání si ověř u konkrétní akce.','https://www.stud.cz/akce'],
 ['Ostrava','Ostravský měsíc hrdosti','Ostrava · různá místa','Kultura, vzdělávání i setkání napříč městem. Podívej se, co chystají místní pořadatelé.','https://www.mesic-hrdosti.cz/']
 ];
  function community({live,esc,venueName,venueRoute,params,venuePhoto=()=>'',list=places,now=Date.now()}) {
 const pride='https://www.praguepride.com/';
 const link=(url,label)=>`<a class="qc-more" href="${esc(url)}" ${url.startsWith('https:')?'target="_blank" rel="noopener noreferrer"':''}>${esc(label)}</a>`;
 const dates=[
 ['2026-12-31T20:00+01:00','2027-01-01T04:00+01:00','Happy New Queer','Empire Hall · Praha','Silvestr ve stylu Studia 54. Na programu je disco až do čtyř do rána. Dostupnost vstupenek ověř před cestou.',pride+'silvestr/'],
 ['2027-01-07T15:00+01:00','2027-01-07T21:00+01:00','Otevřený čtvrtek','KáCéčko · Praha','Chceš poznat komunitní centrum bez velké party? Zastav se během odpoledne nebo večer. Česky i anglicky.',pride+'kc-program/otevreny-ctvrtek-cz-en/2027-01-07/'],
 ['2027-01-11T19:00+01:00','2027-01-11T20:00+01:00','Tanec bez genderových stereotypů','KáCéčko · Praha','Hodinová taneční lekce v češtině a angličtině. V detailu najdeš podmínky účasti.',pride+'kc-program/lgbtq-tanecni-lekce-bez-genderovych-stereotypu-cz-en-2/2027-01-11/'],
 ['2027-08-02T00:00+02:00','2027-08-09T00:00+02:00','Prague Pride Festival','Praha · 2.–8. srpna 2027','Týden queer kultury, setkávání a oslav hrdosti. Termín platí pro celý festival. Konkrétní časy a trasu průvodu sleduj u pořadatele.','https://festival.praguepride.com/',true]
 ];
 for(const e of live.events||[]){
  if(!venueName[e.venue]) continue;
  dates.push([e.starts_at,e.ends_at||e.starts_at,eventTitle(e),venueName[e.venue],(e.members_only?'Jen pro členy. ':'')+(withoutDate(e.description,e)||'Program a vstup najdeš u pořadatele.'),'#'+venueRoute(e),false,e]);
 }
 const events=dates.filter(e=>Date.parse(e[1])>now&&Number.isFinite(Date.parse(e[0]))).sort((a,b)=>Date.parse(a[0])-Date.parse(b[0]));
 const fmt=(d,o)=>new Date(d).toLocaleString('cs-CZ',{timeZone:'Europe/Prague',...o});
 const day=d=>fmt(d,{day:'numeric',month:'short',year:'numeric'});
 const clock=d=>fmt(d,{hour:'2-digit',minute:'2-digit'});
 const calendar=(start,end,title,where,url,festival)=>url.startsWith('https:')
  ?calendarLink(festival?{start,title,where,url,days:['20270802','20270809']}:{start,end,title,where,url},'qc-more'):'';
 const event=([start,end,title,where,desc,url,festival,club])=>`<article class="qc-row qc-card${club?.image_url?' has-img':''}" data-act="${club?'event':'qc-open'}"${club?` data-id="${club.id}"`:''}><div class="qc-when">${festival?'2.–8. 8. 2027':day(start)}<br><b>${festival?'Festival':clock(start)+(start!==end?' – '+clock(end):'')}</b></div>${club?eventImage(club):''}<div class="qc-body"><small>${esc(where)}</small><h3><button type="button" class="ev-open" data-act="${club?'event':'qc-open'}"${club?` data-id="${club.id}"`:''}>${esc(title)}</button></h3><p class="qc-desc">${esc(desc)}</p>${link(url,url.startsWith('#')?'Program podniku':'Detail u pořadatele')}${calendar(start,end,title,where,url,festival)}${QCircle.marker('event','event:'+Date.parse(start)+':'+title.slice(0,100),title)}</div></article>`;
 const tips=[
 ['STI bez příznaků','Proč má test smysl, i když se cítíš dobře','Sexuálně přenosné infekce (STI, také STD) nemusí být vidět ani bolet. Z toho, jak vypadáš ty nebo druhý člověk, se infekce poznat nedá.','Při domlouvání testu řekni, kdy ke kontaktu došlo a jaký byl. Vhodný čas pro odběr se liší podle infekce i typu testu. Při potížích se obrať na lékaře.','WHO · Přehled infekcí','https://www.who.int/health-topics/sexually-transmitted-infections'],
 ['Testování','Stačí odběr krve?','Jeden test nepokrývá všechny infekce. Podle typu kontaktu může být vhodný vzorek moči nebo výtěr z krku či konečníku.','V ordinaci můžeš začít větou „Měl jsem orální sex. Dává u mě smysl i výtěr z krku?“ Pro výběr testu je důležitý konkrétní kontakt, ne nálepka orientace.','CDC · Typy testů','https://www.cdc.gov/sti/testing/'],
 ['Prevence','Co patří k latexovému kondomu','S latexem používej lubrikant na vodní nebo silikonové bázi. Oleje a mastné krémy mohou materiál poškodit.','Kondom při správném a pravidelném používání snižuje riziko mnoha infekcí. U těch, které se přenášejí i kontaktem s nezakrytou kůží, není ochrana úplná. PrEP chrání před HIV, nikoli před ostatními STI.','WHO · Kondomy','https://www.who.int/news-room/questions-and-answers/item/condoms'],
 ['Kam zajít','Anonymní HIV test v Česku','Česká společnost AIDS pomoc nabízí v CheckPointech anonymní bezplatné testování na HIV. Vyber místo a zkontroluj aktuální provozní dobu.','Před cestou se podívej, jaké další testy pobočka nabízí a za jakou cenu. Negativní HIV test neříká nic o kapavce nebo chlamydiích.','Najít CheckPoint','https://www.hiv-testovani.cz/']
 ];
 const tabs={akce:'Akce a Pride',lide:'Setkání',skupiny:'Skupiny',vyhody:'Výhody +',mista:'Queer friendly',zdravi:'Sexuální zdraví',novinky:'Newsletter'};
 const tab=Object.hasOwn(tabs,params?.get('sekce'))?params.get('sekce'):'akce';
 const route=k=>'#komunita?sekce='+k;
 const next=events[0];
 const city=list.some(p=>p[0]===params.get('mesto'))?params.get('mesto'):'Vše';
 const localDate=d=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Prague',year:'numeric',month:'2-digit',day:'2-digit'}).format(d);
 const monday=new Date(localDate(now)+'T12:00Z');
 monday.setUTCDate(monday.getUTCDate()-(monday.getUTCDay()+6)%7);
 const index=Math.floor(monday.getTime()/604800000);
 const place=([city,title,address,copy,url])=>`<article class="qc-box">${venuePhoto(placeKeys[title],'qc-place-photo')}<small>${city}</small><h3>${title}</h3><b>${esc(address)}</b><p>${esc(copy)}</p>${link(url,'Web a program')}${address.includes(',')?link('https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(address),'Mapa'):''}${address.includes(',')?QCircle.marker('rating',title,title):''}</article>`;
 const article=([tag,title,intro,body,label,url])=>`<details class="qc-box"><summary><small>${tag}</small><h3>${title}</h3></summary><p>${intro}</p><p>${body}</p>${link(url,label)}</details>`;
 let html='';
 if(tab==='akce')html=`<div class="qc-cover"><p>Akce klubů a Prague Pride. Vstupné a změny si ověř u pořadatele. Další kalendáře:</p>${link(pride+'program/','KáCéčko')}${link('https://festival.praguepride.com/','Prague Pride')}${link(pride+'co-delame/qalendar/','Qalendar')}</div>${live.eventsErr?'<p>Klubový program se nepodařilo načíst.</p>':''}${events.map(event).join('')||'<p>Další termíny najdeš v kalendářích pořadatelů.</p>'}`;
 if(tab==='lide')html='<h2>Setkání od členů</h2><div id="qLocal"></div>';
 if(tab==='skupiny')html='<h2>Najdi lidi podle zájmů</h2><div class="qc-grid">'+QCircle.groups()+'</div>';
 if(tab==='vyhody')html=`<h2>Partnerské výhody Queero+</h2><div id="qOffers"></div>`;
 if(tab==='mista')html=`<h2>Kavárny, centra a spolky</h2><nav>${['Vše','Praha','Brno','Ostrava'].map(c=>`<a href="${route(tab)}&mesto=${encodeURIComponent(c)}" ${city===c?'aria-current="true"':''}>${c}</a>`).join('')}</nav>${QCircle.map(city)}<div class="qc-grid">${list.filter(p=>city==='Vše'||city===p[0]).map(place).join('')}</div>${['Vše','Praha'].includes(city)?['Heaven Club','Friends','The Pitch'].map((name,i)=>`<article class="q-box">${link('#'+['heaven','friends','pitch'][i],name)}${QCircle.marker('rating',name,name)}</article>`).join(''):''}${link('https://www.qhub.cz/sit-podpory/','Další komunitní skupiny a pomoc')}`;
 if(tab==='zdravi')html=`<h2>Sexuální zdraví</h2><p>Krátké čtení o STI, prevenci a testování. Individuální doporučení ti dá zdravotník.</p>${link('https://www.hiv-testovani.cz/','Najít testování v ČR')}<div>${tips.map(article).join('')}</div>`;
 if(tab==='novinky')html=`<div class="qc-cover"><h2>Týden od ${day(monday)}</h2></div>${events.filter(e=>localDate(Date.parse(e[0]))<localDate(monday.getTime()+7*86400000)).map(event).join('')||link(route('akce'),'Nejbližší akce')}<h2>Tip týdne</h2>${place(list[index%list.length])}${article(tips[index%tips.length])}<h2>Novinky do e-mailu</h2><p>Měsíční newsletter „Pěkně za tepla“ vydává Prague Pride. Odběr potvrdíš přímo na jejich webu ve formuláři Newsletter.</p>${link(pride,'Odebírat u Prague Pride')}`;
 return `<section class="container qc qc-page"><h1>Komunita</h1><div data-ad-slot="komunita"></div><nav aria-label="Komunita">${Object.entries(tabs).map(([k,v])=>`<a href="${route(k)}" ${tab===k?'aria-current="page"':''}>${v}</a>`).join('')}</nav>${html}<div class="qc-end">${link('#provozovatel','Poslat tip na místo nebo akci')}</div></section>`;
}
  const views = {
    komunita(params) { return community({live,esc,venueName,venueRoute,params,venuePhoto,list:venuePlaces()}); },
    mista(params) { return placesPage(params); },
    home() {
      return `
      <div class="pride-corner" aria-hidden="true">${['#ff2a2a', '#ff9500', '#fff01f', '#2bff6a', '#2f8bff', '#c14dff'].map((c, i) => `<i style="--laser:${c};--n:${i}"></i>`).join('')}</div>
      <section class="container h-hero">
        <h1 class="h-claim">${esc(C.home.claim)}</h1>
        <div class="h-brand">
          <p class="h-lead">${esc(C.home.lead)}</p>
          <div class="hero-cta">${live.session ? '<a class="btn btn-grad" href="app/">Otevřít seznamku</a>' : '<a class="btn btn-grad" href="app/#registrace">Založit profil</a><a class="link" href="app/#prihlaseni">Už mám účet</a>'}</div>
        </div>
        <div class="h-week">
          <h2>Nejbližší akce</h2>
          ${programList(upcoming(5))}
          <a class="link" href="#komunita">Celý program</a>
        </div>
      </section>

      ${clubCarousel()}
      <div class="container" data-ad-slot="web"></div>
      <p class="container h-more"><a class="link" href="#mista">Všechna místa</a>, <a class="link" href="#komunita?sekce=zdravi">testování a sexuální zdraví</a>, <a class="link" href="#komunita?sekce=lide">setkání od členů</a></p>

      <section class="container h-sec h-split">
        <h2>${esc(C.home.dating_title)}</h2>
        <p>${esc(C.home.dating_text)}</p>
      </section>

      <section class="container h-sec h-split" id="tarify">
        <h2>Členství</h2>
        <div>
          <p>${esc(C.home.plans_text)}</p>
          <dl class="h-prices">${D.plans.map((p) => `<div><dt>${esc(p.name)}</dt><dd>${esc(p.lead)}</dd><dd class="h-price">${planPrice(p.id) ? `${kc(planPrice(p.id))} měsíčně` : 'zdarma'}</dd></div>`).join('')}</dl>
          <a class="link" href="#clenstvi">Srovnání tarifů</a>
        </div>
      </section>`;
    },

    /* ----- E-shop: dokud neprodáváme, žádná nabídka ani košík ----- */
    shop() {
      return `<section class="container page narrow"><header class="v-head"><h1 class="v-name">E-shop</h1>
        <p class="v-lead">Zatím nic neprodáváme. Chystáme péči, intimní zboží a merch, posílat budeme v krabici bez loga. Až otevřeme, najdeš nabídku tady.</p></header></section>`;
    },
    kosik() { return views.shop(); },

    /* ----- Heaven ----- */
    heaven() { return venuePage('heaven'); },
    pitch() { return venuePage('pitch'); },

    friends() { return venuePage('friends'); },
    ...Object.fromEntries(Object.values(placeKeys).map((k) => [k, () => venuePage(k)])),

    /* ----- Členství ----- */
    clenstvi() {
      return `
      <section class="container page">
        <header class="v-head"><h1 class="v-name">Členství</h1><p class="v-lead">${esc(C.plans.membership_lead)}</p></header>
        ${plansTable()}
        <div class="faq">
          ${(C.faq.items || []).map(({ q, a }) => `<details><summary>${esc(q)}</summary><p class="muted">${esc(a)}</p></details>`).join('')}
        </div>
      </section>`;
    },

    /* ----- Účet ----- */
    ucet() {
      if (!sb) return `<section class="container page narrow"><div class="empty glass"><h3>Účet teď není dostupný</h3><p class="muted">Nepodařilo se načíst přihlašování. Obnov stránku.</p></div></section>`;
      if (!live.session) {
        return `<section class="container page">
          <header class="v-head"><h1 class="v-name">Účet</h1><p class="v-lead">Jeden účet pro web i seznamku: členský průkaz, vstupenky na akce a tvůj profil.</p></header>
          <div class="w-auth-inline">${authForm('login')}</div>
        </section>`;
      }
      if (live.tickets === null) { loadTickets().then(() => route().name === 'ucet' && render()); }
      const a = live.account || {};
      const name = a.display_name || (a.email || '').split('@')[0];
      const no = a.member_no ? String(a.member_no).padStart(6, '0') : '······';
      const all = live.tickets || [];
      const now = Date.now();
      const active = all.filter((t) => t.status !== 'cancelled' && dt(t.starts_at).getTime() > now - 12 * 3600e3);
      const rest = all.filter((t) => !active.includes(t));
      const row = (t) => {
        const [label, cls] = STATUS[t.status];
        const future = dt(t.starts_at).getTime() > now;
        return `<li class="w-ticket ${cls}">
          <div class="ev-date"><span class="p-day">${dayShort(t.starts_at)}</span><span class="p-date">${dmy(t.starts_at)}</span></div>
          <div class="grow">
            <b class="w-t-title">${esc(t.title)}</b>
            <div class="w-t-meta"><span>${venueName[t.venue]}, ${hm(t.starts_at)}</span><span>${t.qty}× vstup</span><span>${t.total_czk ? kc(t.total_czk) : 'Zdarma'}</span></div>
            <span class="w-status ${cls}">${label}</span>
          </div>
          <div class="w-t-actions">
            ${t.status === 'reserved' || t.status === 'paid' ? `<button class="btn btn-sm btn-grad" data-act="show-ticket" data-id="${t.id}">${I('qr')} Vstupenka</button>` : ''}
            ${(t.status === 'reserved' || t.status === 'paid') && future ? `<button class="btn btn-sm btn-ghost" data-act="cancel-ticket" data-id="${t.id}">Zrušit</button>` : ''}
          </div>
        </li>`;
      };
      return `
      <section class="container page">
        <header class="v-head"><h1 class="v-name">Ahoj, ${esc(name)}</h1><p class="v-lead">Tvůj členský průkaz a vstupenky. Profil a fotky upravíš v <a class="link" href="app/">seznamce</a>.</p></header>
        <div class="account">
          <div class="member-card ${curPlan()}">
            <div class="mc-top"><a href="./" class="queero-logo queero-logo-small" aria-label="Queero domů">Queero</a><span class="mc-plan">${isPlus() ? 'Queero+' : planName()}</span></div>
            <div class="mc-mid">
              <div><div class="mc-name">${esc(name)}</div><div class="mc-id">Člen č. ${no}</div><div class="mc-since">Členem od ${a.created_at ? dt(a.created_at).toLocaleDateString('cs-CZ') : ''}</div></div>
              <div id="qMemberQr" class="mc-qr"></div>
            </div>
          </div>
          <div class="acc-side">${isPlus()?'<div id="qWallet"></div><div id="qGoogleWallet"></div>':''}
            <div class="row-between"><span class="muted">E-mail</span><b>${esc(a.email || '')}</b></div>
            <div class="row-between"><span class="muted">Tarif</span><b>${planName()}${a.plan_until ? ` do ${dt(a.plan_until).toLocaleDateString('cs-CZ')}` : ''}</b></div>
            <div class="btn-row" style="justify-content:flex-start">
              <a href="#clenstvi" class="btn btn-ghost btn-sm">Tarify</a>
              ${window.NexoStaffNav?.access(a).admin ? `<a href="admin/" class="btn btn-ghost btn-sm">${I('shield')} Administrace</a>` : ''}
              ${window.NexoStaffNav?.access(a).door ? `<a href="vstup/" class="btn btn-ghost btn-sm">${I('qr')} Odbavení</a>` : ''}
              <button class="btn btn-ghost btn-sm" data-act="logout">${I('logout')} Odhlásit</button>
            </div>
          </div>
        </div>

        <h2 class="sec-title">Moje vstupenky</h2>
        ${live.tickets === null ? `<p class="muted">Načítám…</p>` : active.length ? `<ul class="w-tickets">${active.map(row).join('')}</ul>`
          : `<p class="muted">Zatím žádné. Vyber si z programu <a class="link" href="#heaven">Heaven</a> nebo <a class="link" href="#pitch">The Pitch</a>.</p>`}
        ${rest.length ? `<details class="w-past"><summary>Proběhlé a zrušené (${rest.length})</summary><ul class="w-tickets">${rest.map(row).join('')}</ul></details>` : ''}
      </section>`;
    },

    pravidla() { return legalPage('pravidla'); },
    soukromi() { return legalPage('soukromi'); },
    provozovatel() { return legalPage('provozovatel'); },

    notfound() {
      return `<section class="container page narrow"><div class="empty glass"><h3>Stránka nenalezena</h3><a class="btn btn-ghost" href="#">Domů</a></div></section>`;
    },
  };

  /* ---------- Právní stránky (fungují i bez přihlášení) ---------- */
  const LEGAL_ROUTES = { pravidla: 'Pravidla komunity', soukromi: 'Zásady ochrany osobních údajů', provozovatel: 'Podpora a kontakt' };
  const COMMUNITY_RULES = [
    ['Jen 18+', 'Queero je pro dospělé. Profil, který vypadá na nezletilého, hned nahlas.'],
    ['Souhlas je základ', 'Ne znamená ne, i v chatu. Nevyžádané intimní fotky posílej jen tomu, kdo o ně stojí.'],
    ['Respekt', 'Bez rasismu, body shamingu a urážek kvůli HIV statusu, věku nebo vzhledu. „Žádní…“ do profilu nepatří.'],
    ['Pravdivý profil', 'Vlastní fotky a skutečný věk. Cizí fotky, prodej a reklama vedou ke smazání účtu.'],
    ['Bezpečné setkání', 'Poprvé se potkej na veřejném místě a řekni kamarádovi, kde budeš. Polohu sdílej, až když chceš.'],
    ['Bez placeného sexu a drog', 'Nabídky sexu za peníze, escort a prodej drog jsou zakázané a vedou ke smazání účtu.'],
  ];
  function legalPage(kind) {
    const L = C.legal || {};
    const v = (k) => L[k] ? esc(L[k]) : '<span class="legal-missing">doplní provozovatel</span>';
    const contact = L.email ? `<a class="link" href="mailto:${esc(L.email)}">${esc(L.email)}</a>` : v('email');
    const nav = Object.entries(LEGAL_ROUTES).map(([k, t]) => `<a href="#${k}" class="${k === kind ? 'on' : ''}" ${k === kind ? 'aria-current="page"' : ''}>${t}</a>`).join('');
    const draft = `<p class="legal-draft">${I('shield')} <span>Návrh textu pro zkušební provoz. Před veřejným spuštěním ho zkontroluje advokát.</span></p>`;
    let body = '';
    if (kind === 'pravidla') body = `
      <p class="lead">Queero je bezpečné místo pro LGBTQ+ komunitu v celém Česku. Tahle pravidla platí v seznamce, v chatu, v Momentkách i na akcích, kam se přes Queero registruješ.</p>
      <ol class="legal-rules">${COMMUNITY_RULES.map(([h, t]) => `<li><b>${h}</b><span>${t}</span></li>`).join('')}</ol>
      <h2>Co je zakázané</h2>
      <ul><li>Účty osob mladších 18 let a jakýkoli obsah, který sexualizuje nezletilé.</li>
        <li>Obtěžování, vyhrožování, vydírání a zveřejňování cizích fotek nebo údajů bez souhlasu.</li>
        <li>Nabídky placeného sexu, escort, prodej drog a jiná nelegální činnost.</li>
        <li>Spam, reklama, podvody a falešné profily.</li>
        <li>Nenávistné projevy, včetně urážek kvůli HIV statusu, původu, věku nebo vzhledu.</li></ul>
      <h2>Jak nahlásit problém</h2>
      <p>V seznamce otevři profil nebo chat a zvol <b>Nahlásit</b>. Nahlášení vidí jen moderátoři Queero, nahlášený se nedozví, kdo ho nahlásil. Nelegální obsah můžeš nahlásit i bez účtu na ${contact}.</p>
      <h2>Co se stane potom</h2>
      <p>Moderátor nahlášení posoudí, obvykle do 48 hodin, u podezření na nezletilého přednostně. Podle závažnosti může obsah odstranit, profil skrýt ze seznamky, nebo účet smazat. Když zasáhneme do tvého obsahu nebo účtu, napíšeme ti proč. S rozhodnutím můžeš nesouhlasit odpovědí na ${contact}, znovu ho posoudí jiný člen týmu.</p>
      <p>Pokud jde o trestný čin nebo ohrožení života, obrať se rovnou na Policii ČR (158).</p>`;
    if (kind === 'soukromi') body = `
      <p class="lead">Seznamka pro LGBTQ+ komunitu pracuje s citlivými údaji. Proto jich sbíráme co nejméně, nikomu je neprodáváme a nepoužíváme je pro cílení reklamy.</p>
      <h2>Kdo údaje zpracovává</h2>
      <p>Správcem je ${v('operator')}, IČO ${v('ico')}, ${v('address')}. Kontakt pro ochranu osobních údajů: ${contact}.</p>
      <h2>Jaké údaje a proč</h2>
      <table class="legal-table"><thead><tr><th>Údaje</th><th>K čemu</th><th>Právní základ</th></tr></thead><tbody>
        <tr><td data-label="Údaje">E-mail a heslo (uložené jen jako otisk)</td><td data-label="K čemu">Účet a přihlášení na webu i v seznamce</td><td data-label="Právní základ">Smlouva (čl. 6 odst. 1 písm. b GDPR)</td></tr>
        <tr><td data-label="Údaje">Přezdívka, věk v letech, fotky, popis</td><td data-label="K čemu">Profil v seznamce. Datum narození neukládáme. Věk si aktualizuješ v profilu.</td><td data-label="Právní základ">Smlouva</td></tr>
        <tr><td data-label="Údaje">Skutečnost, že používáš seznamku, a údaje, které vyplníš (např. identita, preference seznamování, HIV status)</td><td data-label="K čemu">Seznamování. Tyto údaje vypovídají o sexuální orientaci nebo zdraví.</td><td data-label="Právní základ">Výslovný souhlas (čl. 9 odst. 2 písm. a GDPR)</td></tr>
        <tr><td data-label="Údaje">Poloha</td><td data-label="K čemu">Výpočet vzdálenosti. Ukládáme jen poslední polohu, ostatní vidí hrubou vzdálenost (zaokrouhlenou na stovky metrů), nikdy místo.</td><td data-label="Právní základ">Výslovný souhlas</td></tr>
        <tr><td data-label="Údaje">Zprávy, fotky v chatu, lajky, matche</td><td data-label="K čemu">Fungování chatu a seznamky</td><td data-label="Právní základ">Smlouva</td></tr>
        <tr><td data-label="Údaje">Členství, vstupenky, členské číslo</td><td data-label="K čemu">Rezervace na akce a výhody Queero+</td><td data-label="Právní základ">Smlouva</td></tr>
        <tr><td data-label="Údaje">Nahlášení, blokace, záznam zásahů moderátorů</td><td data-label="K čemu">Bezpečnost komunity a ochrana před zneužitím</td><td data-label="Právní základ">Oprávněný zájem (čl. 6 odst. 1 písm. f GDPR) a povinnosti podle nařízení o digitálních službách</td></tr>
      </tbody></table>
      <h2>Komu údaje předáváme</h2>
      <p>Nikomu k reklamě ani marketingu. Data jsou uložená na našem vlastním serveru v Praze. Písma i programové knihovny načítáme z vlastního serveru. Orgánům veřejné moci údaje předáme jen, když to ukládá zákon.</p>
      <p>Při hledání GIFů dostává GIPHY hledaný výraz a informace o zobrazení, výběru a odeslání GIFu. Obrázky se načítají přímo z GIPHY, které tak vidí i IP adresu zařízení. Do zprávy ukládáme identifikátor GIFu. Text konverzace GIPHY nepředáváme.</p>
      <p>Účast na akci a členství ve skupině vidí další účastníci. Z účasti můžeš kdykoli odejít. Hodnocení míst zobrazujeme souhrnně. Ověřovací selfie porovnává správce s profilovou fotografií. Po rozhodnutí či odvolání žádosti ji odstraníme. Při zapnutí oznámení ukládáme adresu push služby zařízení, kterou odstraníme po vypnutí nebo po 90 dnech bez obnovení. Zpráva odeslaná push službě neobsahuje text chatu. Po kliknutí na mapu nebo přehrávač načítáš obsah OpenStreetMap nebo Spotify, které obdrží IP adresu zařízení.</p>
      <h2>Jak dlouho je uchováváme</h2>
      <p>Po dobu, kdy máš účet. Když účet smažeš (Profil → Nastavení → Smazat účet), smažeme hned profil, fotky, polohu, zprávy, lajky a matche. Záznamy o nahlášeních a zásazích moderátorů uchováváme nejdéle 3 roky kvůli ochraně ostatních uživatelů a případnému sporu.</p>
      <h2>Cookies a úložiště v prohlížeči</h2>
      <p>Používáme jen nezbytné úložiště v prohlížeči: přihlášení, zvolený vzhled, filtry a rozepsané zprávy. U reklam podniků počítáme jen celkový počet zobrazení a kliknutí. Nepoužíváme reklamní ani analytické cookies, proto po tobě nechceme souhlas s cookies.</p>
      <h2>Tvoje práva</h2>
      <ul><li>Vidět a opravit svoje údaje (většinu přímo v profilu).</li>
        <li>Účet a údaje smazat, kdykoli a bez udání důvodu. Tím zároveň odvoláš souhlas.</li>
        <li>Požádat o kopii údajů, omezení zpracování nebo vznést námitku, napiš na ${contact}. Odpovíme do 30 dnů.</li>
        <li>Podat stížnost u Úřadu pro ochranu osobních údajů, <a class="link" href="https://uoou.gov.cz" target="_blank" rel="noopener">uoou.gov.cz</a>.</li></ul>
      <h2>Zabezpečení</h2>
      <p>Spojení je šifrované, hesla ukládáme jen jako otisk, z fotek před nahráním odstraňujeme polohu a k cizím profilům, poloze a zprávám se přes rozhraní nikdo nedostane přímo. Pokud by přesto došlo k úniku dat, oznámíme ho úřadu do 72 hodin a dotčeným uživatelům bez zbytečného odkladu.</p>
      <p class="muted small">Queero je pouze pro osoby starší 18 let. Poslední změna: ${v('updated')}.</p>`;
    if (kind === 'provozovatel') body = `
      <h2>Podpora Queero</h2>
      ${L.email ? `<p>Napiš nám na ${contact}.</p>` : ''}
      ${live.session ? `<form class="d-form" id="qSupport">
        <label class="field"><span>S čím potřebuješ pomoct?</span><textarea rows="5" name="body" minlength="5" maxlength="2000" required placeholder="Co se stalo a kde?"></textarea></label>
        <p class="muted small">Zprávu uvidí správci Queero spolu s e-mailem tvého účtu pro odpověď. Neposílej hesla ani citlivé údaje.</p>
        <button class="btn btn-grad">Odeslat podpoře</button><p role="status" aria-live="polite"></p>
      </form>` : '<p>Po přihlášení tu můžeš poslat zprávu přímo správcům Queero.</p>'}
      <h2>Provozovatel</h2>
      <dl class="legal-dl">
        <div><dt>Provozovatel</dt><dd>${v('operator')}</dd></div>
        <div><dt>IČO</dt><dd>${v('ico')}</dd></div>
        <div><dt>Sídlo</dt><dd>${v('address')}</dd></div>
        <div><dt>E-mail</dt><dd>${contact}</dd></div>
        ${L.phone ? `<div><dt>Telefon</dt><dd>${esc(L.phone)}</dd></div>` : ''}
      </dl>
      <h2>Kontaktní místo</h2>
      <p>Pro uživatele i pro úřady (podle čl. 11 a 12 nařízení EU o digitálních službách) je kontaktním místem e-mail ${contact}. Komunikujeme česky a anglicky.</p>
      <h2>Nahlášení nelegálního obsahu</h2>
      <p>Přihlášení uživatelé používají tlačítko <b>Nahlásit</b> u profilu nebo v chatu. Ostatní mohou poslat odkaz na obsah a popis problému na ${contact}. Postup najdeš v <a class="link" href="#pravidla">Pravidlech komunity</a>.</p>
      <p class="muted small">Seznamka, akce a členství jsou ve zkušebním provozu. E-shop zatím jen připravujeme.</p>`;
    return `<section class="container page narrow legal">
      <nav class="legal-nav" aria-label="Právní informace">${nav}</nav>
      <h1 class="v-name">${LEGAL_ROUTES[kind]}</h1>
      ${draft}${body}
      ${!live.session ? `<p class="legal-back"><a class="btn btn-ghost" href="#">Zpět na přihlášení</a></p>` : ''}
    </section>`;
  }

  /* ---------- Komponenty ---------- */
  function authForm(mode) {
    const up = !live.closed && mode === 'signup';
    return `<form class="w-auth d-form" id="wAuth" data-mode="${mode}">
      <h2>${up ? 'Nový účet' : 'Přihlášení'}</h2>
      <p class="muted small">Stejný účet platí na webu i v seznamce.</p>
      <label class="field"><span>E-mail</span><input name="email" type="email" required autocomplete="email" /></label>
      <label class="field"><span>Heslo</span><input name="password" type="password" required minlength="8" autocomplete="${up ? 'new-password' : 'current-password'}" /></label>
      ${up ? `<label class="check"><input type="checkbox" required /> Je mi 18 nebo více let</label>` : ''}
      <p class="w-err" role="alert" hidden></p>
      <button class="btn btn-grad btn-block">${up ? 'Založit účet' : 'Přihlásit se'}</button>
      ${!live.closed ? `<button type="button" class="link" data-act="auth-mode" data-m="${up ? 'login' : 'signup'}">${up ? 'Už mám účet' : 'Založit nový účet'}</button>` : ''}
    </form>`;
  }
  function authModal(mode) {
    if (!sb) { toast('Přihlašování teď není dostupné.'); return; }
    modal(authForm(mode), 'modal-auth');
    setTimeout(() => $('#wAuth input[name=email]')?.focus({ preventScroll: true }), 30);
  }
  function ticketModal(t, fresh = false) {
    const [label, cls] = STATUS[t.status];
    modal(`<div class="w-ticket-modal">
      ${fresh ? `<p class="w-fresh">${t.status === 'reserved' ? 'Rezervováno.' : 'Jsi zaregistrovaný.'}</p>` : ''}
      <h2>${esc(t.title)}</h2>
      <p class="muted">${venueName[t.venue]}, ${dayShort(t.starts_at)} ${dmy(t.starts_at)} v ${hm(t.starts_at)}</p>
      <div class="w-qr">${realQr('NEXO-T:' + t.code, 240)}</div>
      <p class="w-code" aria-label="Kód vstupenky">${esc(t.code)}</p>
      <div class="w-t-meta center-meta"><span>${t.qty}× vstup</span><span>${t.total_czk ? kc(t.total_czk) : 'Zdarma'}</span><span class="w-status ${cls}">${label}</span></div>
      <p class="muted small">${t.status === 'reserved' ? 'U vstupu ukaž QR kód a zaplať na místě. ' : 'U vstupu ukaž QR kód. '}Kód najdeš kdykoli v účtu.</p>
      ${dt(t.starts_at) > new Date() ? venueCalendar(t, 'Vstupenku s QR kódem máš v účtu na webu Queero.') : ''}
      <a class="btn btn-ghost btn-block" href="#ucet" data-act="close-modal">Moje vstupenky</a>
    </div>`, 'modal-ticket');
  }






  // Datum ukazuje karta sama, proto se ze začátku a konce názvu i popisu z webu podniku vypouští.
  function withoutDate(text, e) {
    const d = dt(e.starts_at), day = d.getDate(), month = d.getMonth() + 1;
    const names = 'ledna|února|března|dubna|května|června|července|srpna|září|října|listopadu|prosince'.split('|');
    const week = '(?:(?:pondělí|úterý|středa|čtvrtek|pátek|sobota|neděle|po|út|st|čt|pá|so|ne)[.,]?\\s+)?';
    const date = `${week}(?:0?${day}\\.\\s?(?:0?${month}\\.|${names[month - 1]})(?:\\s?${d.getFullYear()})?|${d.getFullYear()}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')})`;
    const time = '(?:\\s*[|,·•–-]?\\s*(?:od\\s+)?\\d{1,2}[:.]\\d{2}(?:\\s*(?:–|—|-|až|do)\\s*\\d{1,2}[:.]\\d{2})?)?';
    return String(text || '').trim()
      // Slepený rok z importu („year2027“) dostane mezeru.
      .replace(/([a-záčďéěíňóřšťúůýž])(20\d\d)(?!\d)/g, '$1 $2')
      // Heaven lepí datum rovnou před název („2027/01/02Y2K“).
      .replace(/^20\d\d\/\d\d\/\d\d\s*[|,·•:–—-]*\s*/, '')
      .replace(new RegExp(`^${date}(?!\\d)${time}\\s*[|,·•:–—-]*\\s*`, 'i'), '')
      .replace(new RegExp(`(^|[\\s|,·•:–—(-]+)${date}${time}\\)?$`, 'i'), '')
      .trim();
  }
  const eventTitle = (e) => withoutDate(e.title, e) || `Akce v ${venueName[e.venue]}`;
  const eventTime = (e) => `${hm(e.starts_at)}${e.ends_at ? `–${hm(e.ends_at)}` : ''}`;
  const eventImage = (e, lazy = true) => (e.image_url ? `<img class="ev-img" src="${esc(e.image_url)}" alt="" ${lazy ? 'loading="lazy" ' : ''}referrerpolicy="no-referrer" />` : '');

  function eventParts(e) {
    const left = e.capacity ? Math.max(0, e.capacity - e.taken) : null;
    const prio = e.priority_until && dt(e.priority_until).getTime() > Date.now();
    // akce převzatá z webu podniku: vstupenky řeší podnik
    if (e.bookable === false) {
      return { left, prio, price: `<b>${esc(e.price_note || 'Vstup na místě')}</b>`,
        action: e.source_url ? `<a class="btn btn-sm btn-ghost" href="${esc(e.source_url)}" target="_blank" rel="noopener">Na webu podniku</a>` : '' };
    }
    let action;
    if (e.my_ticket_status) {
      const n = e.my_ticket_qty || 1;
      action = `<a class="btn btn-sm btn-ghost" href="#ucet">${I('check')} ${n > 1 ? `Máš ${n} ${n < 5 ? 'vstupenky' : 'vstupenek'}` : 'Máš vstupenku'}</a>${canBuy(e) ? `<button class="btn btn-sm btn-ghost" data-act="book" data-id="${e.id}">Dokoupit</button>` : ''}`;
    }
    else if (!live.session) action = `<button class="btn btn-sm btn-grad" data-act="login">${e.my_price ? 'Rezervovat' : 'Registrovat'}</button>`;
    else if (e.members_only && !isPlus()) action = `<a class="btn btn-sm btn-ghost" href="#clenstvi">${I('lock')} Jen Queero+</a>`;
    else if (prio && !isPlus()) action = `<span class="w-note">Pro nečleny od ${dmy(e.priority_until)} ${hm(e.priority_until)}</span>`;
    else if (left === 0) action = `<span class="w-note">Vyprodáno</span>`;
    else action = `<button class="btn btn-sm btn-grad" data-act="book" data-id="${e.id}">${e.my_price ? 'Rezervovat' : 'Registrovat'}</button>`;
    return { left, prio, action, price: `${e.my_price !== e.price_czk ? `<s>${kc(e.price_czk)}</s>` : ''}<b>${e.my_price ? kc(e.my_price) : 'Zdarma'}</b>` };
  }
  // Kolik vstupenek jde teď koupit. Členská přednost a akce jen pro členy dávají jednu.
  function maxTickets(e) {
    const mine = e.my_ticket_qty || 0;
    const single = e.members_only || (e.priority_until && dt(e.priority_until).getTime() > Date.now());
    const left = e.capacity ? e.capacity - e.taken : 4;
    return Math.max(0, Math.min(4, left, (single ? 1 : 8) - mine));
  }
  const canBuy = (e) => e.bookable !== false && maxTickets(e) > 0 && dt(e.starts_at).getTime() > Date.now();
  function eventTags(e, prio) {
    if (e.bookable === false) return '';
    return `<div class="ev-tags"><span class="tag">${esc(e.category)}</span>${e.members_only ? `<span class="tag gold">${I('lock', 'ic-xs')} Jen pro členy</span>` : ''}${prio ? `<span class="tag gold">Členové mají přednost do ${dmy(e.priority_until)}</span>` : ''}</div>`;
  }
  function eventMeta(e, left) {
    const pct = e.capacity && e.bookable !== false ? Math.min(100, Math.round((e.taken / e.capacity) * 100)) : null;
    return `<div class="ev-meta"><span>${I('clock')} ${eventTime(e)}</span><span>${I('pin')} ${venueName[e.venue]}</span>${pct !== null ? `<span><span class="cap"><i style="width:${pct}%"></i></span> ${left ? `volných míst: ${left}` : 'vyprodáno'}</span>` : ''}</div>`;
  }

  // Celá karta otevírá detail. Další akce ve stejný den už datum neopakuje.
  function eventCard(e, i, list) {
    const x = eventParts(e);
    const same = i > 0 && dt(list[i - 1].starts_at).toDateString() === dt(e.starts_at).toDateString();
    const desc = withoutDate(e.description, e);
    return `<article class="event${e.bookable === false ? ' event-ext' : ''}${e.image_url ? ' has-img' : ''}${same ? ' same-day' : ''}" data-act="event" data-id="${e.id}">
      <div class="ev-date"><span class="p-day">${dayShort(e.starts_at)}</span><span class="p-date">${dmy(e.starts_at)}</span></div>
      ${eventImage(e)}
      <div class="grow">
        ${eventTags(e, x.prio)}
        <h3><button type="button" class="ev-open" data-act="event" data-id="${e.id}">${esc(eventTitle(e))}</button></h3>
        ${desc ? `<p class="muted small ev-desc">${esc(desc)}</p>` : ''}
        ${eventMeta(e, x.left)}
      </div>
      <div class="ev-right">
        <div class="pprice">${x.price}</div>
        ${x.action}
      </div>
    </article>`;
  }

  function eventModal(e) {
    const x = eventParts(e);
    const d = dt(e.starts_at);
    const when = d.toLocaleDateString('cs-CZ', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    const desc = withoutDate(e.description, e);
    modal(`<div class="ev-detail">
      <p class="ev-when">${esc(when)}</p>
      <h2>${esc(eventTitle(e))}</h2>
      ${eventImage(e, false)}
      ${eventTags(e, x.prio)}
      ${eventMeta(e, x.left)}
      ${desc ? `<p class="ev-text">${esc(desc)}</p>` : ''}
      <div class="ev-buy"><div class="pprice">${x.price}</div>${x.action.replace('<a class="btn btn-sm btn-ghost" href="#', '<a data-act="close-modal" class="btn btn-sm btn-ghost" href="#')}</div>
      ${d > new Date() ? venueCalendar({ ...e, title: eventTitle(e) }) : ''}
    </div>`, 'modal-event');
  }

  const venuePhoto = (key, cls) => /^https?:\/\//.test(C.photos?.[key] || '') ? `<img class="${cls}" src="${esc(C.photos[key])}" alt="" loading="lazy" decoding="async" />` : '';
  // Bary a kavárny s tím, co si samy upravily v portálu pro podniky.
  const venuePlaces = () => places.map((p) => { const own = C.venue_info?.[placeKeys[p[1]]] || {}; return [p[0], p[1], own.address || p[2], own.copy || p[3], /^https:\/\//.test(own.url || '') ? own.url : p[4], own.hours || VENUE_FACTS[placeKeys[p[1]]]?.hours || '']; });
  // Stránka podniku: kluby mají vlastní obsah, ostatní se poskládají z přehledu míst a toho, co si upravily.
  function venueData(v) {
    if (VENUE_TITLE[v]) return C[v];
    const p = venuePlaces().find((x) => placeKeys[x[1]] === v);
    if (!p) return null;
    const own = C.venue_info?.[v] || {};
    return { lead: p[3], where: p[2], web: p[4], hours: p[5], regular: own.regular || VENUE_FACTS[v]?.regular || '' };
  }
  // Kolotoč na úvodu: kluby s programem i další bary a kavárny, každý stejně velkou kartu.
  // Začíná pokaždé jinde, aby nikdo nebyl napořád první.
  const carouselStart = Math.random();
  function clubCarousel() {
    const cards = clubs().map((p) => `<a class="h-club is-${p.v}" href="#${p.v}">${venuePhoto(p.v, 'h-club-photo')}<span class="h-club-info">${p.today ? `<b>${p.today === 'zavřeno' ? 'Dnes zavřeno' : `Dnes ${esc(p.today)}`}</b>` : ''}<span>${esc(p.where)}</span></span><span class="h-club-name">${p.t}</span><span class="h-club-desc">${esc(p.lead)}</span></a>`);
    venuePlaces().filter((p) => !['KáCéčko', 'STUD', 'Ostravský měsíc hrdosti'].includes(p[1])).forEach(([city, title, address, copy, url, hours], i) => {
      cards.push(`<a class="h-club is-place is-tone${i % 5}" href="#${placeKeys[title]}">${venuePhoto(placeKeys[title], 'h-club-photo')}<span class="h-club-info"><b>${esc(city)}</b><span>${esc(address)}</span>${hours ? `<span>${esc(hours)}</span>` : ''}</span><span class="h-club-name">${esc(title.split(' · ')[0])}</span><span class="h-club-desc">${esc(copy)}</span></a>`);
    });
    const from = Math.floor(carouselStart * cards.length);
    return `<section class="h-carousel" aria-label="Kluby a bary">
        <button type="button" class="h-arrow is-prev" data-act="car-prev" aria-label="Předchozí podniky">‹</button>
        <div class="h-clubs">${[...cards.slice(from), ...cards.slice(0, from)].join('')}</div>
        <button type="button" class="h-arrow is-next" data-act="car-next" aria-label="Další podniky">›</button>
      </section>`;
  }
  // Posun o jednu kartu, na konci se vrací na začátek.
  function turnCarousel(step) {
    const track = document.querySelector('.h-carousel .h-clubs');
    if (!track?.firstElementChild) return;
    const card = track.firstElementChild.getBoundingClientRect().width, max = track.scrollWidth - track.clientWidth;
    let to = track.scrollLeft + step * card;
    if (step > 0 && track.scrollLeft >= max - 4) to = 0;
    else if (step < 0 && track.scrollLeft <= 4) to = max;
    track.scrollTo({ left: to, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }
  // Sám se točí, dokud na něj nikdo nesahá (myš, dotyk, klávesnice) a je vidět.
  let carouselTouched = 0;
  ['pointerdown', 'touchstart', 'wheel'].forEach((type) => document.addEventListener(type, (ev) => { if (ev.target.closest?.('.h-carousel')) carouselTouched = Date.now(); }, { passive: true }));
  setInterval(() => {
    const box = document.querySelector('.h-carousel');
    if (!box || document.hidden || box.matches(':hover') || box.contains(document.activeElement) && document.activeElement.matches(':focus-visible')) return;
    if (Date.now() - carouselTouched < 8000 || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const r = box.getBoundingClientRect();
    if (r.bottom > 0 && r.top < innerHeight) turnCarousel(1);
  }, 4000);
  const VENUE_TITLE = { heaven: 'Heaven', pitch: 'The Pitch', friends: 'Friends' };
  const lines = (t) => String(t || '').split('\n').map((x) => x.trim()).filter(Boolean);
  function venuePage(v) {
    const V = venueData(v);
    const tone = VENUE_TITLE[v] ? '' : ` is-tone${Object.values(placeKeys).indexOf(v) % 5}`;
    const name = VENUE_TITLE[v] || venueName[v];
    const evs = (live.events || []).filter((e) => e.venue === v || (v === 'pitch' && e.venue === 'nexo'));
    const tel = (V.phone || '').replace(/\s+/g, '');
    const site = (V.web || '').replace(/^https?:\/\/(www\.)?/, '').replace(/\/.*$/, '');
    const contact = [
      V.phone ? `<a class="link" href="tel:${esc(tel)}">${esc(V.phone)}</a>` : '',
      V.web ? `<a class="link" href="${esc(V.web)}" target="_blank" rel="noopener">${esc(site)}</a>` : '',
      V.instagram ? `<a class="link" href="https://www.instagram.com/${esc(V.instagram.replace(/^@/, ''))}/" target="_blank" rel="noopener">Instagram</a>` : '',
    ].filter(Boolean);
    const facts = [
      ['Otevřeno', lines(V.hours).map(esc).join('<br>')],
      ['Adresa', V.where ? `<a class="link" href="https://mapy.cz/zakladni?q=${encodeURIComponent(V.where)}" target="_blank" rel="noopener">${esc(V.where)}</a>` : ''],
      ['Kontakt', contact.join('<br>')],
      ['S Queero+', esc(V.plus || '')],
    ].filter(([, x]) => x);
    const regular = lines(V.regular).map((l) => l.split('|').map((x) => x.trim()));
    return `
      <header class="club-band is-${v}${tone}"><div class="container">
          <a class="link m-back" href="#mista">← Všechna místa</a>
          <h1 class="club-name${name.length > 11 ? ' is-long' : ''}">${esc(name)}</h1>
          <p class="v-lead">${esc(V.lead)}</p>
          <dl class="v-facts">${facts.map(([k, x]) => `<div><dt>${k}</dt><dd>${x}</dd></div>`).join('')}</dl>
      </div></header>
      <section class="container page is-${v}${tone}">
        ${venuePhoto(v, 'club-photo')}
        ${(C.gallery?.[v] || '').split(' ').some((u) => /^https?:\/\//.test(u)) ? `<div class="club-gallery">${C.gallery[v].split(' ').filter((u) => /^https?:\/\//.test(u)).map((u) => `<a href="${esc(u)}" target="_blank" rel="noopener"><img src="${esc(u)}" alt="" loading="lazy" decoding="async"></a>`).join('')}</div>` : ''}
        ${regular.length ? `<h2 class="sec-title">Každý týden</h2>
        <ul class="v-regular">${regular.map(([d, n, note]) => `<li><span class="v-r-day">${esc(d)}</span><b>${esc(n || '')}</b>${note ? `<span class="muted">${esc(note)}</span>` : ''}</li>`).join('')}</ul>` : ''}
        <h2 class="sec-title">Program</h2>
        ${live.events === null ? `<p class="muted program-state">Načítám program…</p>` : live.eventsErr ? `<p class="muted program-state">Program se nepodařilo načíst. Obnov stránku.</p>`
          : evs.length ? `<div class="events">${evs.map(eventCard).join('')}</div>` : `<p class="muted program-state">Teď tu nic vypsaného nemáme.${V.web ? ` Celý program podniku je na <a class="link" href="${esc(V.web)}" target="_blank" rel="noopener">${esc(site)}</a>.` : ''}</p>`}
        ${evs.length ? (!live.session ? `<p class="muted small w-hint">Rezervace jsou zdarma, platí se na místě u vstupu. Pro rezervaci se <button class="link" data-act="login">přihlas</button>.</p>` : `<p class="muted small w-hint">Placené vstupenky platíš na místě u vstupu. Kód a QR najdeš v <a class="link" href="#ucet">účtu</a>.</p>`) : ''}
      </section>`;
  }

  /* ---------- Události ---------- */
  document.addEventListener('click', async (ev) => {
    const el = ev.target.closest('[data-act]');
    if (!el) return;
    const act = el.dataset.act;
    const id = el.dataset.id;
    switch (act) {
      case 'close-modal': closeModal(); break;
      case 'car-prev': carouselTouched = Date.now(); turnCarousel(-1); break;
      case 'car-next': carouselTouched = Date.now(); turnCarousel(1); break;
      case 'qc-open': {
        const inner = ev.target.closest('a,button');
        if (inner && !inner.classList.contains('ev-open')) break;
        const row = el.closest('.qc-card');
        if (!row) break;
        const body = row.querySelector('.qc-body').cloneNode(true);
        body.querySelector('h3').textContent = body.querySelector('h3').textContent;
        modal(`<div class="ev-detail"><p class="ev-when">${row.querySelector('.qc-when').innerHTML}</p>${body.innerHTML}</div>`, 'modal-event');
        break;
      }
      case 'event': {
        // Tlačítka a odkazy uvnitř karty mají vlastní akci.
        const inner = ev.target.closest('a,button');
        if (inner && !inner.classList.contains('ev-open')) break;
        const e = (live.events || []).find((x) => x.id === id);
        if (e) eventModal(e);
        break;
      }
      case 'login': authModal('login'); break;
      case 'auth-mode': {
        const box = el.closest('.w-auth');
        if (box) box.outerHTML = authForm(el.dataset.m);
        break;
      }
      case 'logout': {
        await QCircle.push(sb,'off').catch(()=>{});await sb.auth.signOut();
        toast('Odhlášeno');
        break;
      }
      case 'book': {
        const e = (live.events || []).find((x) => x.id === id);
        if (!e) break;
        const max = maxTickets(e), discounted = e.my_price !== e.price_czk;
        if (!max) break;
        modal(`<form class="w-book" id="wBook" data-id="${e.id}">
          <h2>${esc(e.title)}</h2>
          <p class="muted">${venueName[e.venue]}, ${dayShort(e.starts_at)} ${dmy(e.starts_at)} v ${hm(e.starts_at)}</p>
          <div class="row-between buy-row"><span>Počet vstupenek</span>
            <select name="qty" id="wQty" data-price="${e.my_price}" data-full="${e.price_czk}">${Array.from({ length: max }, (_, i) => `<option value="${i + 1}">${i + 1}</option>`).join('')}</select></div>
          <div class="row-between"><span>${discounted ? 'Tvoje cena s Queero+' : 'Cena za vstup'}</span><b>${e.my_price ? kc(e.my_price) : 'Zdarma'}${discounted ? ` <span class="muted small">(běžně ${kc(e.price_czk)})</span>` : ''}</b></div>
          ${discounted && max > 1 ? `<div class="row-between"><span>Každá další</span><b>${kc(e.price_czk)}</b></div><p class="muted small">Výhody Queero+ platí na jednu vstupenku.</p>` : ''}
          ${e.my_price ? `<div class="row-between"><span>Celkem</span><b id="wTotal">${kc(e.my_price)}</b></div>` : ''}
          <p class="muted small">${e.my_price ? 'Platí se na místě u vstupu, hotově nebo kartou. ' : ''}Po rezervaci dostaneš kód a QR, který ukážeš u dveří. Rezervaci můžeš do začátku akce zrušit v účtu.</p>
          <button class="btn btn-grad btn-block">${e.my_price ? 'Rezervovat' : 'Registrovat'}</button>
        </form>`);
        break;
      }
      case 'show-ticket': {
        const t = (live.tickets || []).find((x) => x.id === id);
        if (t) ticketModal(t);
        break;
      }
      case 'cancel-ticket': {
        if (!el.dataset.confirm) { el.dataset.confirm = '1'; el.textContent = 'Opravdu zrušit?'; break; }
        el.disabled = true;
        const { error } = await sb.rpc('cancel_ticket', { p_ticket: id });
        if (error) { toast(esc(errText(error))); el.disabled = false; break; }
        toast('Vstupenka zrušena');
        await Promise.all([loadTickets(), loadEvents()]);
        render();
        break;
      }
      case 'choose-plan': {
        if (!live.session) { authModal('login'); break; }
        const p = D.plans.find((x) => x.id === el.dataset.plan);
        modal(`<div class="center"><h2>${p.id === 'plus' ? '<span class="grad-text">Queero+</span>' : esc(p.name)}</h2>
          <p class="muted">${esc(C.plans.activation_note)} Stačí nahlásit číslo člena <b>${live.account?.member_no ? String(live.account.member_no).padStart(6, '0') : ''}</b>.</p>
          <button class="btn btn-ghost" data-act="close-modal">Rozumím</button></div>`);
        break;
      }
    }
  });

  document.addEventListener('submit', async (ev) => {
    const f = ev.target;
    if (f.id === 'qSupport') {
      ev.preventDefault();
      const btn = f.querySelector('button'), status = f.querySelector('[role=status]');
      const body = f.elements.body.value.trim();
      if (body.length < 5) { status.textContent = 'Napiš prosím alespoň 5 znaků.'; return; }
      if (btn.disabled) return;
      btn.disabled = true;
      status.textContent = 'Odesílám…';
      try {
        const {error} = await sb.rpc('queero_support_send', {p_body:body});
        if (error) throw error;
        f.reset();
        status.textContent = 'Zprávu jsme přijali. Odpověď ti přijde e-mailem.';
      } catch (e) {
        status.textContent = e.message?.includes('support_limit') ? 'Za hodinu můžeš poslat nejvýše 5 zpráv.' : 'Zprávu se nepodařilo odeslat. Zkus to znovu.';
      } finally { btn.disabled = false; }
      return;
    }
    if (f.id === 'wAuth') {
      ev.preventDefault();
      const fd = new FormData(f);
      const email = String(fd.get('email') || '').trim().toLowerCase();
      const password = String(fd.get('password') || '');
      const btn = f.querySelector('button.btn');
      btn.disabled = true;
      let res;
      if (f.dataset.mode === 'signup' && !live.closed) {
        const ready = await sb.rpc('queero_email_ready');
        if (!ready.error && ready.data === true) {
          res = await sb.auth.signUp({ email, password, options: { emailRedirectTo: new URL('app/', location.href).href } });
          if (!res.error && !res.data.session) {
            modal(`<div class="center"><h2>Zkontroluj e-mail</h2><p class="muted">Poslali jsme odkaz na <b>${esc(email)}</b>. Otevřením odkazu se rovnou přihlásíš.</p><p class="muted small">Nic nepřišlo? Podívej se do spamu. Pokud už účet máš, přihlas se.</p></div>`);
            return;
          }
        } else {
          res = await sb.rpc('test_signup', { p_email: email, p_password: password });
          if (!res.error) res = await sb.auth.signInWithPassword({ email, password });
        }
      } else {
        res = await sb.auth.signInWithPassword({ email, password });
      }
      btn.disabled = false;
      if (res.error) { const m = f.querySelector('.w-err'); m.textContent = errText(res.error); m.hidden = false; return; }
      closeModal();
      toast(f.dataset.mode === 'signup' ? 'Účet je založený, jsi přihlášený.' : 'Přihlášeno');
      return;
    }
    if (f.id === 'wBook') {
      ev.preventDefault();
      const btn = f.querySelector('button.btn');
      btn.disabled = true;
      const { data, error } = await sb.rpc('book_ticket', { p_event: f.dataset.id, p_qty: Number(new FormData(f).get('qty')) });
      if (error) { btn.disabled = false; toast(esc(errText(error))); return; }
      await Promise.all([loadTickets(), loadEvents()]);
      render();
      const t = (live.tickets || []).find((x) => x.id === data.id);
      if (t) ticketModal(t, true); else closeModal();
      return;
    }
  });

  document.addEventListener('change', (ev) => {
    if (ev.target.id === 'wQty') {
      const tot = $('#wTotal');
      if (tot) tot.textContent = kc(Number(ev.target.dataset.price) + Number(ev.target.dataset.full) * (Number(ev.target.value) - 1));
    }
  });


  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') closeModal();
  });

  /* Tažení karty (swipe gestem). */

  /* ---------- Router ---------- */
  function route() {
    const h = location.hash.replace(/^#\/?/, '');
    const [path, qs] = h.split('?');
    const name = path || '';
    return { name, params: new URLSearchParams(qs || '') };
  }
  let lastRoute = null;
  // Vybraná záložka je na telefonu vždy vidět, i když je v řadě až za okrajem.
  function showActiveTab() {
    app.querySelectorAll('nav [aria-current]').forEach((tab) => {
      const nav = tab.parentElement;
      nav.scrollLeft += tab.getBoundingClientRect().left - nav.getBoundingClientRect().left - (nav.clientWidth - tab.offsetWidth) / 2;
    });
  }
  function render() {
    const r = route();
    const locked = !live.session && (!live.booted || live.closed);
    document.body.classList.toggle('access-locked',locked);
    if (locked && LEGAL_ROUTES[r.name] && live.booted) {
      app.innerHTML = legalPage(r.name);
      showActiveTab();
      document.title = `${LEGAL_ROUTES[r.name]} — Queero`;
      window.scrollTo({ top: 0, behavior: 'instant' });
      return;
    }
    if (locked && !live.booted) {
      app.innerHTML = '<div class="d-loading q-boot" role="status">Načítám…</div>';
      return;
    }
    if (locked) {
      app.innerHTML = `<section class="queero-gate"><div class="queero-gate-card"><a href="./" class="queero-logo queero-gate-logo" aria-label="Queero domů">Queero</a><p class="queero-gate-note">Přístup je pouze pro existující účty.</p>${sb ? authForm('login') : '<p class="muted">Přihlášení není dostupné. Obnov stránku.</p>'}<nav class="queero-gate-legal" aria-label="Právní informace"><a href="#pravidla">Pravidla</a><a href="#soukromi">Ochrana údajů</a><a href="#provozovatel">Podpora a kontakt</a></nav></div></section>`;
      document.title='Přihlášení — Queero';
      return;
    }
    if (r.name === 'seznamka') { location.replace('app/'); return; }
    const view = r.name === '' ? views.home : views[r.name] || views.notfound;
    const sameRoute = lastRoute === r.name;
    const pageScroll = sameRoute ? window.scrollY : null;
    app.innerHTML = view(r.params);
    showActiveTab();
    if(r.name==='ucet'&&live.session){
      const box=app.querySelector('#qMemberQr');
      if(box)sb.rpc('my_card').then(({data})=>{if(box.isConnected&&data?.code)box.innerHTML=realQr(data.code,124);});
    }
    if(r.name==='ucet'&&live.session&&isPlus()){
      const slot=app.querySelector('#qWallet');
      async function card(request_card=false){
       if(!slot?.isConnected)return;
       const {data,error}=await sb.rpc('q_wallet_card',{request_card});
       if(!slot.isConnected||error||!data||data==='disabled')return;
       if(data==='available'||data==='pending'){
        const b=document.createElement('button');b.className='chip';
        b.textContent=data==='available'?'Připravit kartu pro Apple Wallet':'Připravujeme kartu · zkontrolovat stav';
        b.onclick=()=>card(true);slot.replaceChildren(b);return;
       }
       const link=document.createElement('a');link.textContent='Stáhnout členskou kartu pro Apple Wallet';link.className='link';
       link.href='data:application/vnd.apple.pkpass;base64,'+data.replace(/\s/g,'');link.download='Queero.pkpass';slot.replaceChildren(link);
      }
      async function googleCard(request_card=false){
       const slot=app.querySelector('#qGoogleWallet');
       if(!slot)return;
       const {data,error}=await sb.rpc('q_google_wallet',{request_card});
       if(!slot.isConnected||error||!data||data==='disabled')return;
       if(data==='available'||data==='pending'){
        const b=document.createElement('button');b.className='chip';
        b.textContent=data==='available'?'Připravit kartu pro Google Wallet':'Připravujeme kartu · zkontrolovat stav';
        b.onclick=()=>googleCard(true);slot.replaceChildren(b);return;
       }
       if(!data.startsWith('https://pay.google.com/gp/v/save/'))return;
       const link=document.createElement('a');link.textContent='Přidat členskou kartu do Google Wallet';link.className='link';
       link.href=data;link.target='_blank';link.rel='noopener';slot.replaceChildren(link);
      }
      // Na iPhonu dává smysl jen Apple Wallet, na Androidu jen Google.
      if(!/Android/i.test(navigator.userAgent))card().catch(()=>{});
      if(!/iPhone|iPad|iPod/i.test(navigator.userAgent))googleCard().catch(()=>{});
    }
    window.QueeroPhotos?.session(sb, live.session?.user?.id || null);
    if (sb) window.QueeroAds?.use(sb, live.session?.user?.id || null);
    if(r.name==='komunita') QCircle.mount(app.querySelector('.qc-page'),sb,live.session?.user?.id);
    renderChrome(r.name);
    if (!sameRoute && lastRoute !== null) window.scrollTo({ top: 0, behavior: 'instant' });
    else if (Number.isFinite(pageScroll) && Math.abs(window.scrollY - pageScroll) > 1) window.scrollTo({ top: pageScroll, behavior: 'instant' });
    lastRoute = r.name;
    document.title = r.name ? `${(NAV.find((n) => n[0] === r.name) || [, r.name === 'ucet' ? 'Účet' : r.name === 'kosik' || r.name === 'shop' ? 'E-shop' : LEGAL_ROUTES[r.name] || 'Queero'])[1]} — Queero` : 'Queero – LGBTQ+ seznamka a program klubů';
  }
  window.addEventListener('hashchange', () => { closeModal(); render(); });

  async function boot() {
    render();
    if (!sb) { live.booted = true; live.events = []; live.eventsErr = true; render(); return; }
    // Ověření účtu a stav přístupu se ptají zároveň, ať web po přepnutí naskočí dřív.
    const access = loadAccess();
    try {
      const { data } = await sb.auth.getSession();
      if(data.session) {
        const {data:verified,error}=await sb.auth.getUser();
        live.session=!error&&verified.user?.id===data.session.user.id ? data.session : null;
      }
    } catch {live.session=null;}
    await access;
    if(live.session || !live.closed) await Promise.all([loadAccount(), loadEvents(), loadContent()]);
    else await loadContent().catch(() => {});
    live.booted = true;
    render();
    sb.auth.onAuthStateChange((event, session) => {
      if(event==='INITIAL_SESSION')return;
      const changed = (session?.user?.id || null) !== (live.session?.user?.id || null);
      live.session = session;
      if (!changed) return;
      live.accountSeq++; live.account = null; window.NexoStaffNav?.update(null);
      live.tickets = null;
      live.events = null;
      if(!session){live.closed=true;closeModal();render();}
      setTimeout(async () => {
        await loadAccess();
        if(live.session || !live.closed) await Promise.all([loadAccount(),loadEvents(),loadContent()]);
        render();
      }, 0);
    });
  }
  window.addEventListener('focus', () => { if (live.session && sb) loadAccount().then(() => renderChrome(route().name)); else refreshAccess(); });
  setInterval(()=>{if(!document.hidden)refreshAccess();},30000);
  boot();
})();
