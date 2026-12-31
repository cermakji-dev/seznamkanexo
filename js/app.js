/* Queero — single-page app (vanilla JS, bez build kroku). */
(() => {
  'use strict';
  const D = window.NEXO_DATA;
  const I = window.ICONS;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const app = $('#app');

  /* ---------- Stav (localStorage) ---------- */
  const KEY = 'nexo-state-v1';
  const today = () => new Date().toISOString().slice(0, 10);
  const defaults = () => ({
    plan: 'free', name: '', memberSince: today(),
    cart: {}, liked: [], passed: [], history: [], matches: [], superLikes: 0,
    likes: { date: today(), n: 0 }, mode: 'date',
    filters: { ageMin: 18, ageMax: 45, km: 10, verified: false },
    tickets: [], groups: [], points: 120, redeemed: [],
  });
  let S;
  try { S = { ...defaults(), ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { S = defaults(); }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* storage nedostupné */ } };
  if (S.likes.date !== today()) S.likes = { date: today(), n: 0 };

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
  const noAds = () => curPlan() !== 'free';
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
  const dayShort = (iso) => ['Ne', 'Po', 'Út', 'St', 'Čt', 'Pá', 'So'][dt(iso).getDay()];
  const dmy = (iso) => `${dt(iso).getDate()}. ${dt(iso).getMonth() + 1}.`;
  const hm = (iso) => dt(iso).toLocaleTimeString('cs-CZ', { hour: '2-digit', minute: '2-digit' });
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
  const FREE_LIKES = 15;
  const kc = (n) => `${Math.round(n).toLocaleString('cs-CZ')} Kč`;
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const planName = (id = curPlan()) => D.plans.find((p) => p.id === id).name;
  const hash = (str) => [...str].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
  const memberId = () => 'NX-' + String(hash(S.memberSince + (S.name || 'nexo')) % 1e6).padStart(6, '0');
  const fmtDate = (iso) => {
    const d = new Date(iso + 'T12:00:00');
    const dn = ['Ne', 'Po', 'Út', 'St', 'Čt', 'Pá', 'So'][d.getDay()];
    return `${dn} ${d.getDate()}. ${d.getMonth() + 1}.`;
  };
  const venueName = { heaven: 'Heaven Club', pitch: 'The Pitch', friends: 'Friends', nexo: 'Queero' };

  const shopDiscount = (p) => (isPlus() ? (p.exclusive ? 0.1 : 0.05) : 0);
  const shopPrice = (p) => Math.round(p.price * (1 - shopDiscount(p)));
  const eventDiscount = (e) => (isPlus() && e.price > 0 ? (e.venue === 'nexo' ? 0.1 : 0.2) : 0);
  const eventPrice = (e) => Math.round(e.price * (1 - eventDiscount(e)));
  const cartCount = () => Object.values(S.cart).reduce((a, b) => a + b, 0);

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
  const skyline = `<svg class="skyline" viewBox="0 0 400 120" preserveAspectRatio="xMidYMax slice" aria-hidden="true"><path fill="currentColor" d="M0 120V92h18v-8h10v8h14V78h8l4-14 4 14h8v14h20V70h6V52l5-18 5 18v18h6v22h18V60l7-26 7 26v32h10V80h12v-6h6l3-10 3 10h6v18h14V66l4-6V40l4-22 4 22v20l4 6v26h16V74h8l6-18 6 18h8v18h20V84h12V62l5-14 5 14v30h22V78h14v14h18V86h14v34Z"/></svg>`;

  function avatar(p, big = false) {
    return `<div class="avatar ${big ? 'avatar-big' : ''}">${window.NexoPortrait ? window.NexoPortrait(p.id + (p.name || '')) : ''}</div>`;
  }

  function art(kind) {
    switch (kind) {
      case 'seznamka':
        return `<div class="art art-date"><div class="orb o1"></div><div class="orb o2"></div>${I('heart', 'art-heart')}</div>`;
      case 'shop':
        return `<div class="art art-shop"><span class="bottle b1"><i>Queero</i></span><span class="bottle b2"><i>Queero</i></span><span class="bottle b3"></span><span class="bottle b4"><i>Queero</i></span></div>`;
      case 'heaven':
        return `<div class="art art-club"><div class="beams"></div><div class="neon">HEAVEN<small>CLUB</small></div><div class="crowd"></div></div>`;
      case 'pitch':
        return `<div class="art art-pitch"><div class="neon neon-red">THE PITCH</div><div class="lamps"><i></i><i></i><i></i><i></i></div></div>`;
      case 'friends':
        return `<div class="art art-friends">${skyline}<div class="people"><i></i><i></i><i></i><i></i><i></i></div></div>`;
    }
    return '';
  }

  const adBanner = () => noAds() ? '' : `<div class="ad"><span class="ad-label">Reklama</span><span>Partner nabídka: 2+1 drink zdarma v baru U Sousedů.</span><a href="#clenstvi" class="link">Bez reklam od 99 Kč</a></div>`;

  /* ---------- Navigace ---------- */
  const NAV = [
    ['seznamka', 'Seznamka', 'heart'],
    ['komunita', 'Komunita', 'compass'],
    ['shop', 'E-shop', 'bag'],
    ['heaven', 'Heaven', 'cocktail'],
    ['pitch', 'The Pitch', 'ticket'],
    ['friends', 'Friends', 'users'],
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
    $('#nav').innerHTML = NAV.map(([r, l]) => `<a href="${href(r)}" class="${route === r ? 'active' : ''}">${l}</a>`).join('');
    const tabs = [['', 'Domů', 'home'], ...NAV.slice(0, 3), ['ucet', 'Účet', 'user']];
 $('#tabbar').innerHTML = tabs.map(([r, l, ic]) => `<a href="${href(r)}" class="${route === r ? 'active' : ''}">${I(ic)}<span>${l}</span></a>`).join('');
    const c = cartCount();
    $('#cartBtn').innerHTML = `${I('bag')}${c ? `<span class="badge">${c}</span>` : ''}`;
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

  /* ---------- Stránky ---------- */
  const places = () => [
    { href: 'app/', t: 'Seznamka', lead: C.places.seznamka, go: 'Otevřít' },
    { href: '#heaven', t: 'Heaven', lead: C.places.heaven, go: 'Program' },
    { href: '#pitch', t: 'The Pitch', lead: C.places.pitch, go: 'Program' },
    { href: '#friends', t: 'Friends', lead: C.places.friends, go: 'Program' },
    { href: '#shop', t: 'E-shop', lead: C.places.shop, go: 'Nakoupit' },
  ];

  const PLAN_ROWS = [
    ['Seznamka: lajky', '15 denně', 'Neomezeně', 'Neomezeně'],
    ['Reklamy', 'Ano', 'Ne', 'Ne'],
    ['Filtry a vrácení swipu', '', 'ano', 'ano'],
    ['Sleva v e-shopu', '', '', '5–10 %'],
    ['Vstup do Heaven a na akce v The Pitch', '', '', '−20 %'],
    ['Akce jen pro členy', '', '', 'ano'],
    ['Přednostní registrace na akce', '', '', 'ano'],
    ['Body Queero Rewards', '', '', '1 bod za 10 Kč'],
  ];
  // Úvod: tři tarify jako přehledné karty (celé srovnání je na stránce Členství).
  function planCards() {
    const mine = live.session ? curPlan() : null;
    return `<div class="h-plan-cards">${D.plans.map((p) => {
      const price = planPrice(p.id);
      return `<a class="h-plan ${p.popular ? 'is-plus' : ''} ${mine === p.id ? 'is-mine' : ''}" href="#clenstvi">
        <span class="h-plan-name">${esc(p.name)}</span>
        <span class="h-plan-price">${price ? `<b>${kc(price)}</b> měsíčně` : '<b>Zdarma</b>'}</span>
        <span class="h-plan-lead">${esc(p.lead)}</span>
        <ul>${p.features.slice(p.id === 'free' ? 0 : 1, p.id === 'free' ? 3 : 4).map((f) => `<li>${I('check')}<span>${esc(f)}</span></li>`).join('')}</ul>
        <span class="h-plan-go">${mine === p.id ? 'Tvůj tarif' : p.id === 'free' ? 'Začít zdarma' : 'Zobrazit výhody'}</span>
      </a>`;
    }).join('')}</div>`;
  }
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
    where: [venueName[e.venue], C[e.venue]?.where].filter(Boolean).join(', '), url: location.origin + location.pathname + '#' + (note ? 'ucet' : venueRoute(e)) }, 'btn btn-ghost btn-block');

  function community({live,esc,venueName,venueRoute,params,teaser=false,now=Date.now()}) {
 const pride='https://www.praguepride.com/';
 const link=(url,label)=>`<a class="qc-more" href="${esc(url)}" ${url.startsWith('https:')?'target="_blank" rel="noopener noreferrer"':''}>${esc(label)} <span aria-hidden="true">${url.startsWith('#')?'→':'↗'}</span></a>`;
 const dates=[
 ['2026-12-31T20:00+01:00','2027-01-01T04:00+01:00','Happy New Queer','Empire Hall · Praha','Silvestr ve stylu Studia 54. Na programu je disco až do čtyř do rána. Dostupnost vstupenek ověř před cestou.',pride+'silvestr/'],
 ['2027-01-07T15:00+01:00','2027-01-07T21:00+01:00','Otevřený čtvrtek','KáCéčko · Praha','Chceš poznat komunitní centrum bez velké party? Zastav se během odpoledne nebo večer. Česky i anglicky.',pride+'kc-program/otevreny-ctvrtek-cz-en/2027-01-07/'],
 ['2027-01-11T19:00+01:00','2027-01-11T20:00+01:00','Tanec bez genderových stereotypů','KáCéčko · Praha','Hodinová taneční lekce v češtině a angličtině. V detailu najdeš podmínky účasti.',pride+'kc-program/lgbtq-tanecni-lekce-bez-genderovych-stereotypu-cz-en-2/2027-01-11/'],
 ['2027-08-02T00:00+02:00','2027-08-09T00:00+02:00','Prague Pride Festival','Praha · 2.–8. srpna 2027','Týden queer kultury, setkávání a oslav hrdosti. Termín platí pro celý festival. Konkrétní časy a trasu průvodu sleduj u pořadatele.','https://festival.praguepride.com/',true]
 ];
 for(const e of live.events||[]){
  if(!['heaven','pitch','friends','nexo'].includes(e.venue)) continue;
  dates.push([e.starts_at,e.ends_at||e.starts_at,eventTitle(e),venueName[e.venue],(e.members_only?'Jen pro členy. ':'')+(withoutDate(e.description,e)||'Program a vstup najdeš u pořadatele.'),'#'+venueRoute(e),false,e]);
 }
 const events=dates.filter(e=>Date.parse(e[1])>now&&Number.isFinite(Date.parse(e[0]))).sort((a,b)=>Date.parse(a[0])-Date.parse(b[0]));
 const fmt=(d,o)=>new Date(d).toLocaleString('cs-CZ',{timeZone:'Europe/Prague',...o});
 const day=d=>fmt(d,{day:'numeric',month:'short',year:'numeric'});
 const clock=d=>fmt(d,{hour:'2-digit',minute:'2-digit'});
 const calendar=(start,end,title,where,url,festival)=>url.startsWith('https:')
  ?calendarLink(festival?{start,title,where,url,days:['20270802','20270809']}:{start,end,title,where,url},'qc-more'):'';
 const event=([start,end,title,where,desc,url,festival,club])=>`<article class="qc-row qc-card${club?.image_url?' has-img':''}" data-act="${club?'event':'qc-open'}"${club?` data-id="${club.id}"`:''}><div class="qc-when">${festival?'2.–8. 8. 2027':day(start)}<br><b>${festival?'Festival':clock(start)+(start!==end?' – '+clock(end):'')}</b></div>${club?eventImage(club):''}<div class="qc-body"><small>${esc(where)}</small><h3><button type="button" class="ev-open" data-act="${club?'event':'qc-open'}"${club?` data-id="${club.id}"`:''}>${esc(title)}</button></h3><p class="qc-desc">${esc(desc)}</p>${link(url,url.startsWith('#')?'Program podniku':'Detail u pořadatele')}${calendar(start,end,title,where,url,festival)}${QCircle.marker('event','event:'+Date.parse(start)+':'+title.slice(0,100),title)}</div></article>`;
 const places=[
 ['Praha','Q Café','Opatovická 12, Praha 1','Kafe ve dvou, nebo večerní drink? Vezmi to přes Národní třídu. Před návštěvou mrkni na otevírací dobu.','https://q-cafe.cz/'],
 ['Praha','KáCéčko','Železná 18, Praha 1','Komunitní centrum Prague Pride. V programu najdeš otevřená odpoledne, podpůrné skupiny i tanec.',pride+'program/'],
 ['Brno','Tři ocásci · Základna','třída Kpt. Jaroše 18, Brno','Veganská kavárna a komunitní prostor, kde se konají i queer setkání.','https://triocasci.cz/'],
 ['Brno','STUD','Brno · různá místa','Prozkoumej kalendář brněnského spolku. Místo setkání si ověř u konkrétní akce.','https://www.stud.cz/akce'],
 ['Ostrava','Ostravský měsíc hrdosti','Ostrava · různá místa','Kultura, vzdělávání i setkání napříč městem. Podívej se, co chystají místní pořadatelé.','https://www.mesic-hrdosti.cz/']
 ];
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
 if(teaser)return `<section class="container qc"><div class="qc-cover"><small>Komunita · ${next?day(next[0]):'Queero'}</small><h2>${next?esc(next[2]):'Kam na kafe?'}</h2><p>${next?esc(next[3]):'Objev queer friendly místa.'}</p>${link(route('akce'),'Program')}${link(route('mista'),'Kam zajít')}${link(route('zdravi'),'Zdraví')}${link(route('novinky'),'Newsletter')}</div></section>`;
 const city=places.some(p=>p[0]===params.get('mesto'))?params.get('mesto'):'Vše';
 const localDate=d=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Prague',year:'numeric',month:'2-digit',day:'2-digit'}).format(d);
 const monday=new Date(localDate(now)+'T12:00Z');
 monday.setUTCDate(monday.getUTCDate()-(monday.getUTCDay()+6)%7);
 const index=Math.floor(monday.getTime()/604800000);
 const place=([city,title,address,copy,url])=>`<article class="qc-box"><small>${city}</small><h3>${title}</h3><b>${address}</b><p>${copy}</p>${link(url,'Web a program')}${address.includes(',')?link('https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(address),'Mapa'):''}${address.includes(',')?QCircle.marker('rating',title,title):''}</article>`;
 const article=([tag,title,intro,body,label,url])=>`<details class="qc-box"><summary><small>${tag}</small><h3>${title}</h3></summary><p>${intro}</p><p>${body}</p>${link(url,label)}</details>`;
 let html='';
 if(tab==='akce')html=`<div class="qc-cover"><small>Kalendář · český čas</small><h2>Kam vyrazit?</h2><p>Od prvního setkání u kávy po festival v ulicích. Aktuální vstupné a případné změny ověř u pořadatele.</p>${link(pride+'program/','KáCéčko')}${link('https://festival.praguepride.com/','Prague Pride')}${link(pride+'co-delame/qalendar/','Qalendar')}</div>${live.eventsErr?'<p>Klubový program se nepodařilo načíst.</p>':''}${events.map(event).join('')||'<p>Další termíny najdeš v kalendářích pořadatelů.</p>'}`;
 if(tab==='lide')html='<h2>Setkání od členů</h2><div id="qLocal"></div>';
 if(tab==='skupiny')html='<h2>Najdi lidi podle zájmů</h2><div class="qc-grid">'+QCircle.groups()+'</div>';
 if(tab==='vyhody')html=`<h2>Partnerské výhody Queero+</h2><div id="qOffers"></div><article class="q-box"><small>DEMO · fiktivní podnik · nelze uplatnit</small><h3>${['Kavárna Iris · 10 % na brunch','Studio Měsíc · druhý vstup zdarma','Klub Jiskra · 15 % na vstupné'][Math.floor(Math.random()*3)]}</h3></article>`;
 if(tab==='mista')html=`<h2>Kavárny, centra a spolky</h2><nav>${['Vše','Praha','Brno','Ostrava'].map(c=>`<a href="${route(tab)}&mesto=${encodeURIComponent(c)}" ${city===c?'aria-current="true"':''}>${c}</a>`).join('')}</nav>${QCircle.map(city)}<div class="qc-grid">${places.filter(p=>city==='Vše'||city===p[0]).map(place).join('')}</div>${['Vše','Praha'].includes(city)?['Heaven Club','Friends','The Pitch'].map((name,i)=>`<article class="q-box">${link('#'+['heaven','friends','pitch'][i],name)}${QCircle.marker('rating',name,name)}</article>`).join(''):''}${link('https://www.qhub.cz/sit-podpory/','Další komunitní skupiny a pomoc')}`;
 if(tab==='zdravi')html=`<h2>Sexuální zdraví bez studu</h2><p>Krátké čtení o STI, prevenci a testování. Individuální doporučení ti dá zdravotník.</p>${link('https://www.hiv-testovani.cz/','Najít testování v ČR')}<div>${tips.map(article).join('')}</div>`;
 if(tab==='novinky')html=`<div class="qc-cover"><small>Webový newsletter · týden od ${day(monday)}</small><h2>Týden s Queero</h2><p>Co je na programu, kam na kafe a co si přečíst. Nový výběr každé pondělí.</p></div>${events.filter(e=>localDate(Date.parse(e[0]))<localDate(monday.getTime()+7*86400000)).map(event).join('')||link(route('akce'),'Nejbližší akce')}<h2>Tip týdne</h2>${place(places[index%places.length])}${article(tips[index%tips.length])}<h2>Novinky do e-mailu</h2><p>Měsíční newsletter „Pěkně za tepla“ vydává Prague Pride. Odběr potvrdíš přímo na jejich webu ve formuláři Newsletter.</p>${link(pride,'Odebírat u Prague Pride')}`;
 return `<section class="container qc qc-page"><h1>Komunita</h1><nav aria-label="Komunita">${Object.entries(tabs).map(([k,v])=>`<a href="${route(k)}" ${tab===k?'aria-current="page"':''}>${v}</a>`).join('')}</nav>${html}<div class="qc-end">${link('#provozovatel','Poslat tip na místo nebo akci')}</div></section>`;
}
  const views = {
    komunita(params) { return community({live,esc,venueName,venueRoute,params}); },
    home() {
      return `
      <section class="container h-hero">
        <div class="h-brand">
          <h1 class="h-mark"><a href="./" class="queero-logo queero-logo-hero" aria-label="Queero domů">Queero</a></h1>
          <p class="h-claim">${esc(C.home.claim)}</p>
          <p class="h-lead">${esc(C.home.lead)}</p>
          <div class="hero-cta">
            <a class="btn btn-grad" href="app/">Otevřít seznamku</a>
            <a class="btn btn-ghost" href="#clenstvi">Členství Queero+</a>
          </div>
        </div>
        <div class="h-week">
          <h2 class="h-week-title">Tento týden</h2>
          ${programList(upcoming(5))}
          <a class="link" href="#komunita">Celý program</a>
        </div>
      </section>

      ${community({live,esc,venueName,venueRoute,teaser:true})}
      <section class="container h-places" aria-label="Místa a služby Queero">
        ${places().map((p) => `<a class="h-place" href="${p.href}"><span class="h-place-name">${p.t}</span><span class="h-place-desc">${esc(p.lead)}</span><span class="h-place-go">${p.go}</span></a>`).join('')}
      </section>

      <section class="container h-dating">
        <div class="h-mosaic" aria-hidden="true">${['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((k) => `<div class="avatar">${window.NexoPortrait ? window.NexoPortrait('web-' + k) : ''}</div>`).join('')}</div>
        <div class="h-dating-txt">
          <h2>${esc(C.home.dating_title)}</h2>
          <p>${esc(C.home.dating_text)}</p>
          <a class="btn btn-grad" href="app/">Otevřít seznamku</a>
        </div>
      </section>

      <section class="container h-plans" id="tarify">
        <h2>Členství</h2>
        <p class="h-sub">${esc(C.home.plans_text)}</p>
        ${planCards()}
        <p class="h-plans-more"><a class="link" href="#clenstvi">Porovnat všechny výhody</a></p>
      </section>`;
    },

    /* ----- E-shop ----- */
    shop(params) {
      const cat = shopCat;
      const items = D.products.filter((p) => cat === 'all' || p.cat === cat);
      return `
      <section class="container page">
        <div class="page-head">
          <div><h1 class="v-name">E-shop</h1><p class="v-lead">Péče, intimní zboží a merch. Posíláme po celé ČR v krabici bez loga.</p></div>
          <div class="perks">
            <span>${I('truck')} Doprava zdarma od 1 500 Kč</span>
            <span>${I('eyeOff')} Neutrální balení</span>
            <span>${I('percent')} ${isPlus() ? '<b>Tvá Queero+ sleva je aktivní</b>' : '5–10 % s Queero+'}</span>
          </div>
        </div>
        <p class="notice shop-soon">${I('bag')} <span><b>E-shop připravujeme.</b> Nabídku si můžeš prohlédnout a dát do košíku, objednávky ale zatím nepřijímáme.</span></p>
        <div class="chips">${D.productCats.map((c) => `<button class="chip ${cat === c.id ? 'on' : ''}" data-act="cat" data-cat="${c.id}">${c.name}</button>`).join('')}</div>
        <div class="products">${items.map(productCard).join('')}</div>
        ${adBanner()}
      </section>`;
    },

    kosik() {
      const lines = Object.entries(S.cart).map(([id, q]) => ({ p: D.products.find((x) => x.id === id), q })).filter((l) => l.p);
      const full = lines.reduce((a, l) => a + l.p.price * l.q, 0);
      const sub = lines.reduce((a, l) => a + shopPrice(l.p) * l.q, 0);
      const ship = sub >= 1500 || sub === 0 ? 0 : 89;
      return `
      <section class="container page narrow">
        <div class="page-head"><div><h1 class="v-name">Košík</h1></div></div>
        ${lines.length ? `
        <div class="cart glass">
          ${lines.map(({ p, q }) => `
            <div class="cart-line">
              <div class="thumb" style="--h:${p.hue}" aria-hidden="true">${esc(p.name[0])}</div>
              <div class="grow"><b>${esc(p.name)}</b><div class="muted small">${kc(shopPrice(p))} / ks</div></div>
              <div class="qty">
                <button data-act="qty" data-id="${p.id}" data-d="-1" aria-label="Méně">${I('minus')}</button><span>${q}</span><button data-act="qty" data-id="${p.id}" data-d="1" aria-label="Více">${I('plus')}</button>
              </div>
              <b class="line-total">${kc(shopPrice(p) * q)}</b>
            </div>`).join('')}
          <div class="cart-sum">
            <div><span>Mezisoučet</span><span>${kc(full)}</span></div>
            ${full !== sub ? `<div class="accent"><span>Sleva Queero+</span><span>−${kc(full - sub)}</span></div>` : ''}
            <div><span>Doprava (diskrétní balení)</span><span>${ship ? kc(ship) : 'Zdarma'}</span></div>
            <div class="total"><span>Celkem</span><span>${kc(sub + ship)}</span></div>
            ${isPlus() ? `<div class="muted small">Za objednávku získáš <b>${Math.floor(sub / 10)} Queero bodů</b>.</div>` : `<div class="muted small">S Queero+ bys ušetřil ${kc(lines.reduce((a, l) => a + Math.round(l.p.price * (l.p.exclusive ? 0.1 : 0.05)) * l.q, 0))} a sbíral body. <a class="link" href="#clenstvi">Více</a></div>`}
          </div>
          <button class="btn btn-grad btn-block" disabled aria-describedby="shopSoon">Objednávky spustíme brzy</button>
          <p class="muted small" id="shopSoon">E-shop připravujeme, platby a doručení zatím nefungují. Košík ti zůstane uložený.</p>
        </div>` : `<div class="empty glass">${I('bag')}<h3>Košík je prázdný</h3><a class="btn btn-ghost" href="#shop">Do e-shopu</a></div>`}
      </section>`;
    },

    /* ----- Heaven ----- */
    heaven() { return venuePage('heaven'); },
    pitch() { return venuePage('pitch'); },

    friends() { return venuePage('friends'); },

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
            <div class="mc-foot">Lidé, místa a společné noci</div>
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
      <p>Používáme jen nezbytné úložiště v prohlížeči: přihlášení, zvolený vzhled, filtry a rozepsané zprávy. Nepoužíváme reklamní ani analytické cookies, proto po tobě nechceme souhlas s cookies.</p>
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

  function currentDeck() {
    const f = S.filters;
    const useFilters = noAds();
    return D.profiles.filter((p) => p.modes.includes(S.mode)
      && !S.liked.includes(p.id) && !S.passed.includes(p.id)
      && (!useFilters || (p.age >= f.ageMin && p.age <= f.ageMax && p.km <= f.km && (!f.verified || p.verified))));
  }

  function profileCard(p, isTop) {
    return `<article class="pcard ${isTop ? 'top' : ''}" data-id="${p.id}">
      ${avatar(p, true)}
      <div class="stamp stamp-like">LIKE</div><div class="stamp stamp-nope">NOPE</div>
      <div class="pcard-info">
        <h2>${p.name}, ${p.age} ${p.verified ? `<span class="verified" title="Ověřený profil">${I('check')}</span>` : ''}</h2>
        <div class="pcard-meta">${I('pin')} ${p.area} • ${p.km} km</div>
        <p>${esc(p.bio)}</p>
        <div class="tags">${p.tags.map((t) => `<span>${t}</span>`).join('')}</div>
      </div>
    </article>`;
  }

  function matchesList() {
    if (!S.matches.length) return `<p class="muted small">Zatím žádné matche. Dej like a uvidíme! 💜</p>`;
    return `<div class="matches">${S.matches.map((m) => {
      const p = D.profiles.find((x) => x.id === m.id);
      const last = m.msgs[m.msgs.length - 1];
      return `<button class="match" data-act="open-chat" data-id="${p.id}">${avatar(p)}<div class="grow"><b>${p.name}</b><span class="muted small">${last ? esc(last.t) : 'Nový match — napiš první!'}</span></div>${m.super ? I('star', 'ic-gold') : ''}</button>`;
    }).join('')}</div>`;
  }

  function eventMini(e) {
    return `<a class="ev-mini" href="#${venueRoute(e)}"><span class="date-box"><b>${new Date(e.date).getDate()}.</b><small>${new Date(e.date).getMonth() + 1}.</small></span><div class="grow"><b>${esc(e.title)}</b><span class="muted small">${venueName[e.venue]} • ${e.time}</span></div>${I('arrowRight')}</a>`;
  }

  function productCard(p) {
    const locked = p.exclusive && !isPlus();
    const d = shopDiscount(p);
    const cat = (D.productCats.find((c) => c.id === p.cat) || {}).name || '';
    return `<article class="product" style="--h:${p.hue}">
      <div class="p-label">
        <span class="p-cat">${esc(cat)}</span>
        <h3 class="p-name">${esc(p.name)}</h3>
        ${p.badge ? `<span class="p-flag ${p.exclusive ? 'is-plus' : ''}">${esc(p.badge)}</span>` : ''}
      </div>
      <div class="product-body">
        <p class="muted small">${esc(p.desc)}</p>
        <div class="product-foot">
          <div class="pprice">${d ? `<s>${kc(p.price)}</s>` : ''}<b>${kc(shopPrice(p))}</b></div>
          ${locked ? `<a href="#clenstvi" class="btn btn-sm btn-ghost">${I('lock')} Jen Queero+</a>` : `<button class="btn btn-sm btn-grad" data-act="add" data-id="${p.id}">Do košíku</button>`}
        </div>
      </div>
    </article>`;
  }

  // Datum ukazuje karta sama, proto se ze začátku a konce názvu i popisu z webu podniku vypouští.
  function withoutDate(text, e) {
    const d = dt(e.starts_at), day = d.getDate(), month = d.getMonth() + 1;
    const names = 'ledna|února|března|dubna|května|června|července|srpna|září|října|listopadu|prosince'.split('|');
    const week = '(?:(?:pondělí|úterý|středa|čtvrtek|pátek|sobota|neděle|po|út|st|čt|pá|so|ne)[.,]?\\s+)?';
    const date = `${week}(?:0?${day}\\.\\s?(?:0?${month}\\.|${names[month - 1]})(?:\\s?${d.getFullYear()})?|${d.getFullYear()}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')})`;
    const time = '(?:\\s*[|,·•–-]?\\s*(?:od\\s+)?\\d{1,2}[:.]\\d{2}(?:\\s*(?:–|—|-|až|do)\\s*\\d{1,2}[:.]\\d{2})?)?';
    return String(text || '').trim()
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
    if (e.my_ticket_status) action = `<a class="btn btn-sm btn-ghost" href="#ucet">${I('check')} Máš vstupenku</a>`;
    else if (!live.session) action = `<button class="btn btn-sm btn-grad" data-act="login">${e.my_price ? 'Rezervovat' : 'Registrovat'}</button>`;
    else if (e.members_only && !isPlus()) action = `<a class="btn btn-sm btn-ghost" href="#clenstvi">${I('lock')} Jen Queero+</a>`;
    else if (prio && !isPlus()) action = `<span class="w-note">Pro nečleny od ${dmy(e.priority_until)} ${hm(e.priority_until)}</span>`;
    else if (left === 0) action = `<span class="w-note">Vyprodáno</span>`;
    else action = `<button class="btn btn-sm btn-grad" data-act="book" data-id="${e.id}">${e.my_price ? 'Rezervovat' : 'Registrovat'}</button>`;
    return { left, prio, action, price: `${e.my_price !== e.price_czk ? `<s>${kc(e.price_czk)}</s>` : ''}<b>${e.my_price ? kc(e.my_price) : 'Zdarma'}</b>` };
  }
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

  const VENUE_TITLE = { heaven: 'Heaven', pitch: 'The Pitch', friends: 'Friends' };
  const lines = (t) => String(t || '').split('\n').map((x) => x.trim()).filter(Boolean);
  function venuePage(v) {
    const V = C[v];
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
      ['S Queero+', esc(V.plus)],
    ].filter(([, x]) => x);
    const regular = lines(V.regular).map((l) => l.split('|').map((x) => x.trim()));
    return `
      <section class="container page">
        <header class="v-head">
          <h1 class="v-name v-${v}">${VENUE_TITLE[v]}</h1>
          <p class="v-lead">${esc(V.lead)}</p>
          <dl class="v-facts">${facts.map(([k, x]) => `<div><dt>${k}</dt><dd>${x}</dd></div>`).join('')}</dl>
        </header>
        ${regular.length ? `<h2 class="sec-title">Každý týden</h2>
        <ul class="v-regular">${regular.map(([d, n, note]) => `<li><span class="v-r-day">${esc(d)}</span><b>${esc(n || '')}</b>${note ? `<span class="muted">${esc(note)}</span>` : ''}</li>`).join('')}</ul>` : ''}
        <h2 class="sec-title">Program</h2>
        ${live.events === null ? `<p class="muted program-state">Načítám program…</p>` : live.eventsErr ? `<p class="muted program-state">Program se nepodařilo načíst. Obnov stránku.</p>`
          : evs.length ? `<div class="events">${evs.map(eventCard).join('')}</div>` : `<p class="muted program-state">Teď tu nic vypsaného nemáme.${V.web ? ` Celý program podniku je na <a class="link" href="${esc(V.web)}" target="_blank" rel="noopener">${esc(site)}</a>.` : ''}</p>`}
        ${evs.length ? (!live.session ? `<p class="muted small w-hint">Rezervace jsou zdarma, platí se na místě u vstupu. Pro rezervaci se <button class="link" data-act="login">přihlas</button>.</p>` : `<p class="muted small w-hint">Placené vstupenky platíš na místě u vstupu. Kód a QR najdeš v <a class="link" href="#ucet">účtu</a>.</p>`) : ''}
      </section>`;
  }

  /* ---------- Seznamka: akce ---------- */
  function swipe(dir) {
    const deck = currentDeck();
    const p = deck[0];
    if (!p) return;
    if ((dir === 'like' || dir === 'super') && S.plan === 'free' && S.likes.n >= FREE_LIKES) {
      toast('Dnešní lajky došly. Neomezeně s Ad-Free.');
      return;
    }
    if (dir === 'super' && !isPlus()) {
      toast(`${I('star')} Super like je součástí Queero+`);
      return;
    }
    const card = $(`.pcard.top`);
    const finish = () => {
      if (dir === 'pass') S.passed.push(p.id);
      else {
        S.liked.push(p.id);
        S.likes.n++;
        const isMatch = dir === 'super' || hash(p.id + p.name) % 3 !== 0;
        if (isMatch && !S.matches.find((m) => m.id === p.id)) {
          S.matches.unshift({ id: p.id, msgs: [], super: dir === 'super' });
          setTimeout(() => matchModal(p), 150);
        }
      }
      S.history.push({ id: p.id, dir });
      save();
      render();
    };
    if (card) {
      card.style.transition = 'transform .35s ease, opacity .35s ease';
      const x = dir === 'pass' ? -1 : 1;
      card.style.transform = dir === 'super' ? 'translateY(-120%) scale(.9)' : `translateX(${x * 130}%) rotate(${x * 18}deg)`;
      card.style.opacity = '0';
      setTimeout(finish, 280);
    } else finish();
  }

  function matchModal(p) {
    modal(`<div class="match-modal">
      <p class="eyebrow">It's a match</p>
      <div class="match-avatars">${avatar({ id: 'me', name: S.name || 'Ty', hue: 270 })}${avatar(p)}</div>
      <h2>Ty a ${p.name} se líbíte!</h2>
      <p class="muted">Napiš mu první zprávu, nebo ho pozvi na nejbližší akci.</p>
      <div class="btn-row"><button class="btn btn-grad" data-act="open-chat" data-id="${p.id}">${I('chat')} Napsat zprávu</button><button class="btn btn-ghost" data-act="close-modal">Pokračovat</button></div>
    </div>`);
  }

  function chatModal(id) {
    const p = D.profiles.find((x) => x.id === id);
    const m = S.matches.find((x) => x.id === id);
    if (!p || !m) return;
    modal(`<div class="chat">
      <div class="chat-head">${avatar(p)}<div><b>${p.name}, ${p.age}</b><div class="muted small">${p.area} • ${p.km} km</div></div></div>
      <div class="chat-body" id="chatBody">${chatMsgs(m)}</div>
      <form class="chat-form" data-id="${id}"><input id="chatInput" autocomplete="off" placeholder="Napiš zprávu…" maxlength="500" /><button class="round" aria-label="Odeslat">${I('send')}</button></form>
    </div>`, 'modal-chat');
    $('#chatInput').focus({ preventScroll: true });
    const b = $('#chatBody'); b.scrollTop = b.scrollHeight;
  }
  const chatMsgs = (m) => m.msgs.length ? m.msgs.map((x) => `<div class="msg ${x.me ? 'me' : ''}">${esc(x.t)}</div>`).join('') : `<p class="center muted small">Začni konverzaci. Tip: zeptej se na jeho zájmy 😉</p>`;

  function filtersModal() {
    if (!noAds()) {
      modal(`<div class="center"><h2>${I('filter')} Pokročilé filtry</h2><p class="muted">Filtry podle věku, vzdálenosti a ověření jsou součástí Ad-Free a Queero+.</p><a href="#clenstvi" class="btn btn-grad" data-act="close-modal">Zobrazit tarify</a></div>`);
      return;
    }
    const f = S.filters;
    modal(`<form class="filters" id="filtersForm"><h2>Filtry</h2>
      <label class="field"><span>Věk od <b id="aMinV">${f.ageMin}</b></span><input type="range" name="ageMin" min="18" max="60" value="${f.ageMin}" /></label>
      <label class="field"><span>Věk do <b id="aMaxV">${f.ageMax}</b></span><input type="range" name="ageMax" min="18" max="70" value="${f.ageMax}" /></label>
      <label class="field"><span>Vzdálenost do <b id="kmV">${f.km}</b> km</span><input type="range" name="km" min="1" max="50" value="${f.km}" /></label>
      <label class="check"><input type="checkbox" name="verified" ${f.verified ? 'checked' : ''} /> Jen ověřené profily</label>
      <button class="btn btn-grad btn-block">Použít</button></form>`);
  }

  /* ---------- Události ---------- */
  document.addEventListener('click', async (ev) => {
    const el = ev.target.closest('[data-act]');
    if (!el) return;
    const act = el.dataset.act;
    const id = el.dataset.id;
    switch (act) {
      case 'close-modal': closeModal(); break;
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
      case 'cat': shopCat = el.dataset.cat; render(); break;
      case 'mode': S.mode = el.dataset.mode; save(); render(); break;
      case 'like': swipe('like'); break;
      case 'pass': swipe('pass'); break;
      case 'super': swipe('super'); break;
      case 'undo': {
        if (!noAds()) { toast('Vrácení swipu je v Ad-Free a Queero+'); break; }
        const last = S.history.pop();
        if (!last) { toast('Není co vrátit'); break; }
        S.passed = S.passed.filter((x) => x !== last.id);
        if (last.dir !== 'pass') {
          S.liked = S.liked.filter((x) => x !== last.id);
          S.likes.n = Math.max(0, S.likes.n - 1);
        }
        save(); render(); break;
      }
      case 'reset-deck': S.passed = []; S.history = []; save(); render(); break;
      case 'filters': filtersModal(); break;
      case 'open-chat': chatModal(id); break;
      case 'go-friends-mode': S.mode = 'friends'; save(); location.hash = '#seznamka'; break;
      case 'add': {
        S.cart[id] = (S.cart[id] || 0) + 1; save(); renderChrome(route().name);
        toast(`${I('check')} Přidáno do košíku`); break;
      }
      case 'qty': {
        S.cart[id] = (S.cart[id] || 0) + Number(el.dataset.d);
        if (S.cart[id] <= 0) delete S.cart[id];
        save(); render(); break;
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
        const left = e.capacity ? Math.max(0, e.capacity - e.taken) : 4;
        const max = Math.min(4, left);
        modal(`<form class="w-book" id="wBook" data-id="${e.id}">
          <h2>${esc(e.title)}</h2>
          <p class="muted">${venueName[e.venue]}, ${dayShort(e.starts_at)} ${dmy(e.starts_at)} v ${hm(e.starts_at)}</p>
          <div class="row-between buy-row"><span>Počet vstupenek</span>
            <select name="qty" id="wQty" data-price="${e.my_price}">${Array.from({ length: max }, (_, i) => `<option value="${i + 1}">${i + 1}</option>`).join('')}</select></div>
          <div class="row-between"><span>Cena za vstup</span><b>${e.my_price ? kc(e.my_price) : 'Zdarma'}${e.my_price !== e.price_czk ? ` <span class="muted small">(běžně ${kc(e.price_czk)})</span>` : ''}</b></div>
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
      case 'join': {
        const g = D.groups.find((x) => x.id === id);
        if (S.groups.includes(id)) { S.groups = S.groups.filter((x) => x !== id); toast(`Opustil jsi skupinu ${g.name}`); }
        else { S.groups.push(id); toast(`${I('users')} Vítej ve skupině ${g.name}!`); }
        save(); render(); break;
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
    if (f.classList.contains('chat-form') && $('#chatInput')) {
      ev.preventDefault();
      const input = $('#chatInput');
      const t = input.value.trim();
      if (!t) return;
      const m = S.matches.find((x) => x.id === f.dataset.id);
      m.msgs.push({ me: true, t });
      input.value = '';
      save();
      $('#chatBody').innerHTML = chatMsgs(m);
      $('#chatBody').scrollTop = 1e6;
      setTimeout(() => {
        m.msgs.push({ me: false, t: D.replies[(m.msgs.length + hash(m.id)) % D.replies.length] });
        save();
        const b = $('#chatBody');
        if (b) { b.innerHTML = chatMsgs(m); b.scrollTop = 1e6; }
        if (route().name === 'seznamka') { const col = $('.matches'); if (col) col.outerHTML = matchesList(); }
      }, 1100);
    }
    if (f.id === 'filtersForm') {
      ev.preventDefault();
      const fd = new FormData(f);
      let a = Number(fd.get('ageMin')), b = Number(fd.get('ageMax'));
      if (a > b) [a, b] = [b, a];
      S.filters = { ageMin: a, ageMax: b, km: Number(fd.get('km')), verified: !!fd.get('verified') };
      save(); closeModal(); render();
    }
  });

  document.addEventListener('change', (ev) => {
    if (ev.target.id === 'wQty') {
      const tot = $('#wTotal');
      if (tot) tot.textContent = kc(Number(ev.target.dataset.price) * Number(ev.target.value));
    }
  });

  document.addEventListener('input', (ev) => {
    const t = ev.target;
    if (t.id === 'nameInput') { S.name = t.value.trim(); save(); const n = $('.mc-name'); if (n) n.textContent = S.name || 'Tvoje jméno'; }
    if (t.form && t.form.id === 'filtersForm') {
      const map = { ageMin: 'aMinV', ageMax: 'aMaxV', km: 'kmV' };
      if (map[t.name]) $('#' + map[t.name]).textContent = t.value;
    }
  });

  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') closeModal();
  });

  /* Tažení karty (swipe gestem). */
  function bindDrag() {
    const card = $('.pcard.top');
    if (!card) return;
    let sx = 0, sy = 0, dx = 0, dragging = false;
    card.addEventListener('pointerdown', (e) => { dragging = true; sx = e.clientX; sy = e.clientY; card.setPointerCapture(e.pointerId); card.style.transition = 'none'; });
    card.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      dx = e.clientX - sx;
      const dy = e.clientY - sy;
      card.style.transform = `translate(${dx}px, ${dy * 0.3}px) rotate(${dx / 18}deg)`;
      card.style.setProperty('--like', Math.max(0, Math.min(1, dx / 100)));
      card.style.setProperty('--nope', Math.max(0, Math.min(1, -dx / 100)));
    });
    const end = () => {
      if (!dragging) return;
      dragging = false;
      if (dx > 110) swipe('like');
      else if (dx < -110) swipe('pass');
      else { card.style.transition = 'transform .25s ease'; card.style.transform = ''; card.style.setProperty('--like', 0); card.style.setProperty('--nope', 0); }
      dx = 0;
    };
    card.addEventListener('pointerup', end);
    card.addEventListener('pointercancel', end);
  }

  /* ---------- Router ---------- */
  function route() {
    const h = location.hash.replace(/^#\/?/, '');
    const [path, qs] = h.split('?');
    const name = path || '';
    return { name, params: new URLSearchParams(qs || '') };
  }
  let lastRoute = null;
  let shopCat = 'all';
  function render() {
    const r = route();
    const locked = !live.session && (!live.booted || live.closed);
    document.body.classList.toggle('access-locked',locked);
    if (locked && LEGAL_ROUTES[r.name] && live.booted) {
      app.innerHTML = legalPage(r.name);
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
    if(r.name==='komunita') QCircle.mount(app.querySelector('.qc-page'),sb,live.session?.user?.id);
    renderChrome(r.name);
    if (!sameRoute && lastRoute !== null) window.scrollTo({ top: 0, behavior: 'instant' });
    else if (Number.isFinite(pageScroll) && Math.abs(window.scrollY - pageScroll) > 1) window.scrollTo({ top: pageScroll, behavior: 'instant' });
    lastRoute = r.name;
    document.title = r.name ? `${(NAV.find((n) => n[0] === r.name) || [, r.name === 'ucet' ? 'Účet' : r.name === 'kosik' ? 'Košík' : LEGAL_ROUTES[r.name] || 'Queero'])[1]} — Queero` : 'Queero — People • Places • Experiences';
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
