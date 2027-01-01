// Stará adresa vede na queero.eu (stejný server).
if (location.hostname === 'nexo.juren-solutions.eu') location.replace('https://queero.eu' + location.pathname + location.search + location.hash);
/* Queero Vstup — kontrola vstupenek u dveří. Samostatně od administrace:
   smí sem správce, tester a role „Vstup“ (door). Oprávnění hlídá i databáze. */
(() => {
  'use strict';
  const I = window.ICONS;
  const CFG = window.NEXO_CONFIG;
  const $ = (s, r = document) => r.querySelector(s);
  const app = $('#app'), bar = $('#bar'), res = $('#result');
  const sb = window.supabase && CFG ? window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
  }) : null;

  const EVENT_KEY = 'nexo-door-event';
  const ALLOWED = ['admin', 'tester', 'door'];
  const VENUES = { heaven: 'Heaven', pitch: 'The Pitch', friends: 'Friends', nexo: 'Queero' };
  const st = {
    session: null, account: null, accountSeq: 0, events: null, event: null, mode: 'scan',
    guests: null, q: '', busy: false, current: null,
  };
  const scan = { stream: null, raf: 0, last: '', lastAt: 0, paused: false, lock: null };

  /* ---------- pomocné ---------- */
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const kc = (n) => `${Math.round(n || 0).toLocaleString('cs-CZ')} Kč`;
  const dt = (iso) => new Date(iso);
  const hm = (iso) => dt(iso).toLocaleTimeString('cs-CZ', { timeZone: 'Europe/Prague', hour: '2-digit', minute: '2-digit' });
  const dayName = (iso) => {
    const d = dt(iso), n = new Date();
    if (d.toDateString() === n.toDateString()) return 'Dnes';
    const t = new Date(n); t.setDate(n.getDate() + 1);
    if (d.toDateString() === t.toDateString()) return 'Zítra';
    const y = new Date(n); y.setDate(n.getDate() - 1);
    if (d.toDateString() === y.toDateString()) return 'Včera';
    return `${['Ne', 'Po', 'Út', 'St', 'Čt', 'Pá', 'So'][d.getDay()]} ${d.getDate()}. ${d.getMonth() + 1}.`;
  };
  const when = (iso) => `${dayName(iso)} ${hm(iso)}`;
  const roles = () => st.account?.roles || (st.account?.is_admin ? ['admin'] : []);
  const allowed = () => roles().some((r) => ALLOWED.includes(r));
  const errText = (e) => {
    const m = e?.message || String(e);
    if (/Invalid login/i.test(m)) return 'Špatný e-mail nebo heslo.';
    if (/Failed to fetch|NetworkError/i.test(m)) return 'Není spojení se serverem. Zkontroluj internet.';
    return m;
  };
  function toast(msg) {
    const t = $('#toast');
    t.innerHTML = msg; t.classList.add('show');
    clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 3200);
  }
  function modal(html, cls = '') {
    const m = $('#modal');
    m.innerHTML = `<div class="modal-backdrop" data-a="close"></div><div class="modal ${cls}" role="dialog" aria-modal="true"><button class="modal-x" data-a="close" aria-label="Zavřít">${I('x')}</button>${html}</div>`;
    m.classList.add('open');
  }
  function closeModal() { const m = $('#modal'); m.classList.remove('open'); m.innerHTML = ''; }
  async function rpc(name, args) {
    const { data, error } = await sb.rpc(name, args);
    if (error) throw error;
    return data;
  }

  /* zvuk a vibrace: krátké tóny, aby obsluha nemusela koukat */
  let audio = null;
  function beep(kind) {
    try {
      if (navigator.audioSession) navigator.audioSession.type = 'ambient'; // nevypne hudbu puštěnou z téhož telefonu
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      const tones = { ok: [[880, 0, .09], [1320, .11, .12]], warn: [[620, 0, .14], [620, .2, .14]], bad: [[220, 0, .38]] }[kind];
      tones.forEach(([f, at, len]) => {
        const o = audio.createOscillator(), g = audio.createGain();
        o.frequency.value = f; o.type = 'sine';
        g.gain.setValueAtTime(.0001, audio.currentTime + at);
        g.gain.exponentialRampToValueAtTime(.25, audio.currentTime + at + .015);
        g.gain.exponentialRampToValueAtTime(.0001, audio.currentTime + at + len);
        o.connect(g).connect(audio.destination);
        o.start(audio.currentTime + at); o.stop(audio.currentTime + at + len + .02);
      });
    } catch { /* bez zvuku */ }
    if (navigator.vibrate) navigator.vibrate({ ok: 60, warn: [80, 60, 80], bad: [250] }[kind]);
  }

  /* ---------- data ---------- */
  async function loadEvents() {
    try { st.events = await rpc('door_events'); } catch (e) { st.events = []; toast(esc(errText(e))); }
    const saved = (() => { try { return localStorage.getItem(EVENT_KEY); } catch { return null; } })();
    const keep = st.events.find((e) => e.id === (st.event?.id || saved));
    // jinak akce, která právě běží nebo začne nejdřív
    const now = Date.now();
    const pick = keep || [...st.events].sort((a, b) => Math.abs(dt(a.starts_at) - now) - Math.abs(dt(b.starts_at) - now))[0] || null;
    st.event = pick;
  }
  async function refreshCounts() {
    if (!st.event) return;
    try {
      const list = await rpc('door_events');
      st.events = list;
      const e = list.find((x) => x.id === st.event.id);
      if (e) { st.event = e; drawCounts(); }
    } catch { /* příště */ }
  }
  async function loadGuests() {
    if (!st.event) { st.guests = []; return; }
    try { st.guests = await rpc('door_tickets', { p_event: st.event.id, p_search: st.q }); } catch (e) { st.guests = []; toast(esc(errText(e))); }
  }

  /* ---------- vykreslení ---------- */
  function draw() {
    if (!sb) { app.innerHTML = `<div class="door-empty"><h1>Vstup není dostupný</h1><p class="muted">Nepodařilo se načíst připojení k databázi.</p></div>`; return; }
    if (!st.session) { bar.innerHTML = ''; stopScan(); app.innerHTML = loginView(); return; }
    if (!st.account) { app.innerHTML = `<div class="door-empty"><span class="spin"></span></div>`; return; }
    if (!allowed()) {
      stopScan();
      bar.innerHTML = `<button class="icon-btn" data-a="logout" aria-label="Odhlásit">${I('logout')}</button>`;
      app.innerHTML = `<div class="door-empty"><h1>Sem nemáš přístup</h1>
        <p class="muted">Účet ${esc(st.account.email)} nemá roli pro kontrolu vstupenek. Roli „Vstup“ ti přidělí správce v administraci v sekci Členové.</p>
        <button class="btn btn-ghost" data-a="logout">Odhlásit</button></div>`;
      return;
    }
    bar.innerHTML = `${roles().some(r => ['admin','tester','moderator'].includes(r)) ? `<a class="door-admin" href="../admin/">Administrace</a>` : ''}
      <button class="icon-btn" data-a="logout" title="Odhlásit ${esc(st.account.email)}" aria-label="Odhlásit">${I('logout')}</button>`;
    if (st.events === null) { app.innerHTML = `<div class="door-empty"><span class="spin"></span></div>`; loadEvents().then(draw); return; }
    app.innerHTML = `
      ${eventHead()}
      <div class="seg door-seg" role="tablist">
        <button class="${st.mode === 'scan' ? 'on' : ''}" data-a="mode" data-m="scan" role="tab">${I('qr')} Skener</button>
        <button class="${st.mode === 'list' ? 'on' : ''}" data-a="mode" data-m="list" role="tab">${I('list')} Hosté</button>
      </div>
      <div class="door-body">
        <section class="door-scan" ${st.mode === 'scan' ? '' : 'data-off'}>${scanView()}</section>
        <section class="door-list" ${st.mode === 'list' ? '' : 'data-off'}>${listView()}</section>
      </div>`;
    attachVideo();
    if (st.mode === 'scan' || matchMedia('(min-width: 900px)').matches) autoStartCamera();
    if (st.guests === null) loadGuests().then(drawList);
  }

  function loginView() {
    return `<form class="door-login d-form" id="dLogin">
      <h1>Kontrola vstupenek</h1>
      <p class="muted">Použij svůj účet Queero s rolí Vstup, Tester nebo Správce.</p>
      <label class="field"><span>E-mail</span><input name="email" type="email" required autocomplete="email" /></label>
      <label class="field"><span>Heslo</span><input name="password" type="password" required autocomplete="current-password" /></label>
      <p class="w-err" role="alert" hidden></p>
      <button class="btn btn-grad btn-block" type="submit">Přihlásit se</button>
      <a class="door-back" href="../">Zpět na Queero</a>
    </form>`;
  }

  function eventHead() {
    const e = st.event;
    if (!e) return `<div class="door-event door-event-none"><div><b>Žádná akce v nejbližších dnech</b><span class="muted">Vstupenky můžeš ověřovat i tak, akce se vypíše v administraci.</span></div></div>`;
    return `<button class="door-event" data-a="pick-event" aria-label="Změnit akci">
      <div class="door-event-t"><b>${esc(e.title)}</b><span>${VENUES[e.venue] || ''}, ${when(e.starts_at)}</span></div>
      <span class="door-event-ch">Změnit</span>
    </button>
    <div class="door-counts" id="counts">${countsHtml()}</div>
    ${st.selling ? '<div class="door-selling" role="status"><span>Naskenuj QR z karty Queero kupujícího</span><button class="link" data-a="sell-cancel">Zrušit</button></div>'
      : '<button class="door-sell-open" data-a="sell">Prodat vstupenku</button>'}`;
  }
  function countsHtml() {
    const e = st.event;
    if (!e) return '';
    const cap = e.capacity ? ` z ${e.capacity}` : '';
    return `<div class="door-count"><span class="door-count-v">${e.checked_in}</span><span class="door-count-l">uvnitř${cap}</span></div>
      <div class="door-count"><span class="door-count-v">${Math.max(e.booked - e.checked_in, 0)}</span><span class="door-count-l">ještě nepřišlo</span></div>
      <div class="door-count"><span class="door-count-v">${e.unpaid}</span><span class="door-count-l">platí u vstupu${e.unpaid_czk ? `, ${kc(e.unpaid_czk)}` : ''}</span></div>`;
  }
  function drawCounts() { const c = $('#counts'); if (c) c.innerHTML = countsHtml(); }

  function scanView() {
    const https = window.isSecureContext;
    return `<div class="door-cam ${scan.stream ? 'on' : ''}" id="cam">
        <video id="dVideo" playsinline muted></video>
        <canvas id="dCanvas" hidden></canvas>
        <div class="door-frame" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
        ${scan.stream ? '' : `<div class="door-cam-off">
          ${https ? `<button class="btn btn-grad" data-a="cam">${I('camera')} Spustit kameru</button><p class="muted small">Namiř na QR kód ze vstupenky. Kamera se pustí i příště sama.</p>`
            : `<p><b>Kamera potřebuje HTTPS.</b></p><p class="muted small">Otevři Vstup přes adresu s https://, ne přes http://192.168…</p>`}
        </div>`}
      </div>
      ${scan.stream ? `<button class="btn btn-ghost btn-sm door-cam-stop" data-a="cam-stop">${I('x')} Vypnout kameru</button>` : ''}
      <form class="door-code" id="dCode" autocomplete="off">
        <label class="sr" for="dCodeIn">Kód vstupenky</label>
        <input id="dCodeIn" name="code" placeholder="Kód vstupenky" autocapitalize="characters" spellcheck="false" maxlength="40" inputmode="text" />
        <button class="btn btn-grad">Ověřit</button>
      </form>`;
  }

  const STATUS = { reserved: ['Platí u vstupu', 'warn'], paid: ['Zaplaceno', 'ok'], checked_in: ['Uvnitř', 'in'] };
  function listView() {
    return `<form class="door-search" id="dSearch" autocomplete="off" role="search">
        ${I('search')}<input name="q" value="${esc(st.q)}" placeholder="Hledat jméno, e-mail nebo kód" aria-label="Hledat hosta" />
      </form>
      <div id="guests">${guestsHtml()}</div>`;
  }
  function guestsHtml() {
    if (!st.event) return `<p class="muted door-pad">Vyber akci.</p>`;
    if (st.guests === null) return `<p class="muted door-pad">Načítám hosty…</p>`;
    if (!st.guests.length) return `<p class="muted door-pad">${st.q ? 'Nikoho takového na seznamu nemáme. Zkus jinou část jména nebo kód.' : 'Na tuhle akci zatím nikdo nemá vstupenku.'}</p>`;
    return `<ul class="door-guests">${st.guests.map((g) => {
      const [label, cls] = STATUS[g.status] || [g.status, ''];
      return `<li><button data-a="open" data-code="${esc(g.code)}">
        <span class="door-g-name"><b>${esc(g.name || g.email)}</b><small class="muted">${esc(g.code)}${g.checked_in_at ? `, přišel v ${hm(g.checked_in_at)}` : ''}</small></span>
        <span class="door-g-qty">${g.qty}×</span>
        <span class="door-st st-${cls}">${label}${g.status === 'reserved' && g.total_czk ? `<small>${kc(g.total_czk)}</small>` : ''}</span>
      </button></li>`;
    }).join('')}</ul>`;
  }
  function drawList() { const g = $('#guests'); if (g) g.innerHTML = guestsHtml(); }

  /* ---------- výsledek ověření: přes celou obrazovku ---------- */
  const PLANS = { free: 'Free', adfree: 'Ad-Free', plus: 'Queero+' };
  async function verifyMember(code) {
    st.busy = true; scan.paused = true;
    showResult(`<div class="door-res-in"><span class="spin"></span></div>`, 'wait');
    let r;
    try { r = await rpc('door_member', { p_code: code }); }
    catch (e) { st.busy = false; hideResult(); toast(esc(errText(e))); return; }
    st.busy = false;
    const ok = r.result === 'member';
    if (ok) st.card = code;
    if (ok && st.selling) { hideResult(); beep('ok'); sellModal(code); return; }
    const tickets = ok ? (r.tickets || []).map((t) => t.status === 'checked_in'
      ? `<p class="door-res-ev">${esc(t.title)}: už je uvnitř</p>`
      : `<button class="btn btn-grad btn-xl" data-a="open" data-code="${esc(t.code)}">${esc(t.title)}, ${t.qty}× vstupenka</button>`).join('') : '';
    showResult(`<div class="door-res-in">
        <div class="door-res-top"><p class="door-res-title">${I(ok ? 'check' : 'x')} ${ok ? 'Platný člen' : 'Neplatná karta'}</p>
          <p class="door-res-sub">${ok ? `${esc(PLANS[r.plan] || r.plan)}, člen č. ${String(r.member_no).padStart(6, '0')}` : 'Tenhle kód k žádnému účtu nepatří.'}</p></div>
        <div class="door-res-mid">${ok ? `<p class="door-res-name">${esc(r.name)}</p>` : ''}</div>
        <div class="door-res-act">${tickets}${ok && st.event ? '<button class="btn btn-ghost btn-xl" data-a="sell-card">Prodat vstupenku</button>' : ''}<button class="btn btn-ghost btn-xl" data-a="next">Další</button></div>
      </div>`, ok ? 'ok' : 'bad');
    beep(ok ? 'ok' : 'bad');
    res.querySelector('[data-a=next]')?.focus();
  }
  async function verify(code, markPaid = false, confirm = false) {
    if (st.busy) return;
    if (/^\s*QUEERO-M:/i.test(code)) return verifyMember(code.trim());
    if (st.selling) { st.busy = false; scan.paused = false; toast('To není karta Queero. Kupující ji má v účtu.'); return; }
    st.busy = true; scan.paused = true;
    if (!confirm) showResult(`<div class="door-res-in"><span class="spin"></span></div>`, 'wait');
    let r;
    try { r = await rpc('admin_check_in', { p_code: code, p_mark_paid: markPaid, p_confirm: confirm }); }
    catch (e) { st.busy = false; hideResult(); toast(esc(errText(e))); return; }
    st.busy = false;
    st.current = r;
    renderResult(r);
    if (r.result === 'checked_in') {
      refreshCounts();
      if (st.guests) loadGuests().then(drawList);
    }
  }
  function renderResult(r) {
    const wrong = st.event && r.event_id && r.event_id !== st.event.id;
    const c = esc(r.code || '');
    const who = r.result === 'not_found' ? '' : `<p class="door-res-name">${esc(r.name || r.email || '')}</p>`;
    const ev = r.event_title ? `<p class="door-res-ev">${esc(r.event_title)}, ${VENUES[r.event_venue] || ''}, ${when(r.event_starts_at)}</p>` : '';
    const qty = r.qty ? `<p class="door-res-qty"><span>${r.qty}×</span> vstup${r.qty > 1 ? 'y' : ''}</p>` : '';
    const next = `<button class="btn btn-ghost btn-xl" data-a="next">Další</button>`;
    const wrongNote = wrong ? `<p class="door-res-wrong">${I('calendar')} Vstupenka je na jinou akci než ${esc(st.event.title)}.</p>` : '';
    let kind, title, sub = '', actions = next;
    switch (r.result) {
      case 'not_found': kind = 'bad'; title = 'Neplatný kód'; sub = `Kód ${c} neexistuje. Zkontroluj ho, nebo najdi hosta v seznamu.`; break;
      case 'cancelled': kind = 'bad'; title = 'Zrušená vstupenka'; break;
      case 'already': kind = 'warn'; title = 'Už je uvnitř'; sub = `Odbaveno v ${hm(r.checked_in_at)}${dt(r.checked_in_at).toDateString() !== new Date().toDateString() ? ` (${dayName(r.checked_in_at)})` : ''}.`; break;
      case 'unpaid':
        kind = 'warn'; title = `Vybrat ${kc(r.total_czk)}`; sub = 'Platí u vstupu. Po zaplacení odbav.';
        actions = `<button class="btn btn-grad btn-xl" data-a="checkin" data-code="${c}" ${wrong ? 'data-wrong="1"' : ''}>${wrong ? 'Přesto zaplaceno a odbavit' : `Zaplaceno ${kc(r.total_czk)}, odbavit`}</button>${next}`; break;
      case 'ready':
        kind = wrong ? 'warn' : 'ok'; title = wrong ? 'Jiná akce' : 'Platná vstupenka';
        actions = `<button class="btn btn-grad btn-xl" data-a="checkin" data-code="${c}">${wrong ? `Přesto odbavit ${r.qty}×` : `Odbavit ${r.qty}× vstup`}</button>${next}`; break;
      case 'checked_in': kind = 'done'; title = 'Odbaveno'; sub = ''; actions = next; break;
      default: kind = 'bad'; title = 'Neznámý výsledek';
    }
    const icon = { ok: 'check', done: 'checkCircle', warn: 'clock', bad: 'x' }[kind];
    showResult(`<div class="door-res-in">
        <div class="door-res-top">
          <p class="door-res-title">${I(icon)} ${title}</p>
          ${sub ? `<p class="door-res-sub">${sub}</p>` : ''}
          ${wrongNote}
        </div>
        <div class="door-res-mid">${qty}${who}${ev}</div>
        <div class="door-res-act">${actions}</div>
      </div>`, kind);
    beep({ ok: 'ok', done: 'ok', warn: 'warn', bad: 'bad' }[kind]);
    res.querySelector('[data-a=checkin], [data-a=next]')?.focus();
    clearTimeout(st.autoNext);
    if (kind === 'done') st.autoNext = setTimeout(hideResult, 2600);
  }
  function showResult(html, kind) {
    res.className = `door-result is-${kind}`;
    res.innerHTML = html;
    res.hidden = false;
    document.body.classList.add('door-has-result');
  }
  function hideResult() {
    clearTimeout(st.autoNext);
    res.hidden = true; res.innerHTML = ''; st.current = null;
    document.body.classList.remove('door-has-result');
    scan.paused = false; scan.last = '';
    const i = $('#dCodeIn'); if (i && st.mode === 'scan' && !scan.stream) i.focus();
  }

  /* ---------- prodej u dveří ---------- */
  // Prodej začíná skenem karty Queero. Po něm se rovnou ukáže, komu a za kolik.
  function startSale() {
    if (!st.event) return;
    st.selling = true; st.mode = 'scan'; draw();
    if (!scan.stream) { scan.denied = false; startScan(); }
  }
  function sellModal(card) {
    const e = st.event;
    if (!e) return;
    st.selling = false; st.sale = null; st.card = card;
    draw();
    modal(`<form id="dSell" class="door-sell" autocomplete="off">
      <h2>Prodej vstupenky</h2><p class="muted">${esc(e.title)}</p>
      <fieldset><legend>Počet</legend>${[1, 2, 3, 4].map((n) => `<label><input type="radio" name="qty" value="${n}" ${n === 1 ? 'checked' : ''}><span>${n}</span></label>`).join('')}</fieldset>
      <label class="field" id="dPrice" hidden><span>Akce nemá cenu. Kolik za kus? (Kč)</span><input name="price" type="number" min="0" max="10000" inputmode="numeric"></label>
      <div id="dSale" aria-live="polite"></div>
    </form>`, 'modal-pick');
    saleReset(0);
  }
  // Systém sám pozná tarif z karty a spočítá cenu. Prodej zapíše až potvrzení.
  const priceKey = () => `nexo-door-price-${st.event.id}`;
  let saleT, saleSeq = 0;
  function saleReset(delay = 450) {
    st.sale = null; saleSeq++;
    const box = $('#dSale');
    if (box) box.innerHTML = '';
    clearTimeout(saleT);
    saleT = setTimeout(salePreview, delay);
  }
  function saleArgs(form) {
    const fd = new FormData(form), price = fd.get('price');
    return { p_event: st.event.id, p_card: st.card, p_qty: Number(fd.get('qty')), p_unit_price: price === '' ? null : Number(price) };
  }
  async function salePreview() {
    const form = $('#dSell');
    if (!form) return;
    const args = saleArgs(form), seq = ++saleSeq;
    let r, failed;
    try { r = await rpc('door_sell', { ...args, p_confirm: false, p_check_in: false }); } catch (e) { failed = e; }
    const box = $('#dSale');
    if (seq !== saleSeq || !box) return; // mezitím se údaje změnily
    if (failed) { box.innerHTML = `<p class="w-err" role="alert">${esc(errText(failed))}</p>`; return; }
    // Akce bez ceny: ukázat pole a nabídnout částku, za kterou se na ni prodávalo naposledy.
    const field = $('#dPrice');
    if (args.p_unit_price === null && !r.unit && field.hidden) {
      field.hidden = false;
      let last = ''; try { last = localStorage.getItem(priceKey()) || ''; } catch { /* */ }
      if (last) { form.elements.price.value = last; saleReset(0); return; }
    }
    st.sale = args;
    const saved = r.unit * args.p_qty - r.total;
    box.innerHTML = `<dl class="door-bill"><div><dt>Kupující</dt><dd>${esc(r.name)}<small>${r.plan === 'plus' ? 'Má Queero+' : 'Bez Queero+'}</small></dd></div>
      ${saved > 0 ? `<div><dt>Sleva Queero+ na jednu vstupenku</dt><dd>−${kc(saved)}</dd></div>` : ''}
      <div class="is-total"><dt>Vybrat</dt><dd>${kc(r.total)}</dd></div></dl>
      ${r.has ? `<p class="door-bill-note">Na tuhle akci už má ${r.has}× vstupenku.${r.pending_code ? ` <button type="button" class="link" data-a="open" data-code="${esc(r.pending_code)}">Otevřít ji</button>` : ''}</p>` : ''}
      <button type="button" class="btn btn-grad btn-block" data-a="sell-confirm" data-in="1">Zaplaceno, pustit dovnitř</button>
      <button type="button" class="btn btn-ghost btn-block" data-a="sell-confirm" data-in="0">Zaplaceno, přijde později</button>`;
  }
  async function sell(checkIn) {
    if (st.busy || !st.sale) return;
    st.busy = true;
    const args = st.sale;
    let r;
    try { r = await rpc('door_sell', { ...args, p_confirm: true, p_check_in: checkIn }); }
    catch (e) { st.busy = false; const box = $('#dSale'); if (box) box.innerHTML = `<p class="w-err" role="alert">${esc(errText(e))}</p>`; return; }
    st.busy = false; st.sale = null;
    if (args.p_unit_price !== null) { try { localStorage.setItem(priceKey(), args.p_unit_price); } catch { /* */ } }
    closeModal(); beep('ok');
    toast(`Prodáno: ${esc(r.name)}, ${kc(r.total)}. Vstupenka ${esc(r.code)}`);
    refreshCounts();
    if (st.guests) loadGuests().then(drawList);
  }

  /* ---------- kamera ---------- */
  async function autoStartCamera() {
    if (scan.stream || scan.denied || !window.isSecureContext || !navigator.mediaDevices?.getUserMedia) return;
    try {
      const p = await navigator.permissions?.query({ name: 'camera' });
      if (p?.state === 'granted') startScan();
    } catch { /* prohlížeč neumí zjistit, počká na tlačítko */ }
  }
  async function startScan() {
    if (!navigator.mediaDevices?.getUserMedia) { toast('Tenhle prohlížeč kameru neumí. Zadej kód ručně.'); return; }
    if (!window.jsQR) { toast('Čtečka QR se nenačetla. Obnov stránku.'); return; }
    try {
      scan.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } }, audio: false });
    } catch (e) {
      scan.denied = true;
      toast(/denied|NotAllowed/i.test(e.name + e.message) ? 'Kamera je zakázaná. Povol ji v nastavení prohlížeče.' : 'Kamera není dostupná: ' + esc(e.message));
      return;
    }
    draw();
    const canvas = $('#dCanvas');
    keepAwake();
    const tick = () => {
      if (!scan.stream) return;
      const v = $('#dVideo');
      if (v && !scan.paused && v.readyState === v.HAVE_ENOUGH_DATA) {
        const w = 520, h = Math.round((v.videoHeight / v.videoWidth) * w) || 390;
        const cv = $('#dCanvas') || canvas;
        cv.width = w; cv.height = h;
        const cx = cv.getContext('2d', { willReadFrequently: true });
        cx.drawImage(v, 0, 0, w, h);
        const code = window.jsQR(cx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: 'dontInvert' });
        if (code?.data && !(code.data === scan.last && Date.now() - scan.lastAt < 4000)) {
          scan.last = code.data; scan.lastAt = Date.now();
          verify(code.data);
        }
      }
      scan.raf = requestAnimationFrame(tick);
    };
    scan.raf = requestAnimationFrame(tick);
  }
  // Překreslení stránky vytvoří nové <video>; stream se na něj jen znovu připojí.
  function attachVideo() {
    const v = $('#dVideo');
    if (!v || !scan.stream || v.srcObject === scan.stream) return;
    v.srcObject = scan.stream;
    v.play().catch(() => { /* iOS spustí po klepnutí */ });
  }
  function stopScan() {
    cancelAnimationFrame(scan.raf);
    if (scan.stream) scan.stream.getTracks().forEach((t) => t.stop());
    scan.stream = null;
    if (scan.lock) { scan.lock.release().catch(() => {}); scan.lock = null; }
  }
  async function keepAwake() {
    try { if ('wakeLock' in navigator && !scan.lock) scan.lock = await navigator.wakeLock.request('screen'); } catch { /* nevadí */ }
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && scan.stream) { scan.lock = null; keepAwake(); }
  });

  function pickEvent() {
    const list = st.events || [];
    modal(`<div class="door-pick"><h2>Která akce?</h2>
      ${list.length ? `<ul>${list.map((e) => `<li><button class="${st.event?.id === e.id ? 'on' : ''}" data-a="set-event" data-id="${e.id}">
        <span><b>${esc(e.title)}</b><small>${VENUES[e.venue] || ''}, ${when(e.starts_at)}</small></span>
        <span class="door-pick-n">${e.checked_in}/${e.booked}</span></button></li>`).join('')}</ul>`
        : '<p class="muted">V nejbližších dnech není vypsaná žádná akce.</p>'}
      <p class="muted small">Ukazujeme akce od včerejška do příštího týdne. Počty jsou lidé uvnitř / rezervace.</p></div>`, 'modal-pick');
  }

  /* ---------- události ---------- */
  document.addEventListener('click', async (ev) => {
    const el = ev.target.closest('[data-a]');
    if (!el || !sb) return;
    const a = el.dataset.a;
    if (el.tagName === 'A') return;
    ev.preventDefault();
    switch (a) {
      case 'close': closeModal(); break;
      case 'logout': stopScan(); await sb.auth.signOut(); break;
      case 'mode': st.mode = el.dataset.m; if (st.mode !== 'scan' && !matchMedia('(min-width: 900px)').matches) stopScan(); draw(); break;
      case 'cam': startScan(); break;
      case 'cam-stop': stopScan(); scan.denied = true; draw(); break;
      case 'pick-event': await refreshCounts(); pickEvent(); break;
      case 'set-event': {
        st.event = st.events.find((e) => e.id === el.dataset.id) || null;
        try { localStorage.setItem(EVENT_KEY, st.event?.id || ''); } catch { /* */ }
        st.guests = null; closeModal(); draw();
        break;
      }
      case 'open': closeModal(); verify(el.dataset.code); break;
      case 'sell': startSale(); break;
      case 'sell-cancel': st.selling = false; draw(); break;
      case 'sell-card': { const card = st.card; hideResult(); sellModal(card); break; }
      case 'sell-confirm': await sell(el.dataset.in === '1'); break;
      case 'checkin': el.disabled = true; await verify(el.dataset.code, true, true); break;
      case 'next': hideResult(); break;
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { if ($('#modal.open')) closeModal(); else if (!res.hidden) hideResult(); }
  });
  let searchT;
  document.addEventListener('input', (e) => {
    if (e.target.closest('#dSell')) saleReset(); // po každé změně se cena spočítá znovu
    if (e.target.closest('#dSearch')) {
      st.q = e.target.value;
      clearTimeout(searchT); searchT = setTimeout(() => loadGuests().then(drawList), 250);
    }
  });
  document.addEventListener('submit', async (ev) => {
    const f = ev.target;
    if (!['dLogin', 'dCode', 'dSearch', 'dSell'].includes(f.id)) return;
    ev.preventDefault();
    if (f.id === 'dSell') { saleReset(0); return; }
    if (f.id === 'dSearch') { st.q = f.q.value; await loadGuests(); drawList(); return; }
    if (f.id === 'dCode') {
      const code = f.code.value.trim();
      if (!code) return;
      f.code.value = '';
      verify(code);
      return;
    }
    const err = f.querySelector('.w-err'), btn = f.querySelector('button');
    err.hidden = true; btn.disabled = true;
    btn.textContent = 'Přihlašuji…';
    try {
      const { error } = await sb.auth.signInWithPassword({ email: f.email.value.trim().toLowerCase(), password: f.password.value });
      if (error) throw error;
    } catch (error) {
      err.textContent = errText(error); err.hidden = false;
    } finally { btn.disabled = false; btn.textContent = 'Přihlásit se'; }
  });

  /* ---------- start ---------- */
  async function loadAccount() {
    const owner = st.session?.user?.id, seq = ++st.accountSeq;
    if (!owner) return;
    let account = null;
    try {
      const { data, error } = await sb.rpc('my_account');
      if (!error) account = Array.isArray(data) ? data[0] : data;
    } catch { /* fail closed */ }
    if (st.session?.user?.id !== owner || seq !== st.accountSeq) return;
    st.account = account?.user_id === owner ? account : { email: st.session?.user?.email, roles: [] };
    draw();
  }
  async function boot() {
    if (!sb) { draw(); return; }
    app.innerHTML = '<div class="door-empty" role="status"><span class="spin"></span></div>';
    try {
      const { data } = await sb.auth.getSession();
      st.session = data.session;
    } catch { st.session = null; }
    sb.auth.onAuthStateChange((event, session) => {
      const changed = st.session?.user?.id !== session?.user?.id;
      st.session = session;
      if (!changed) return;
      st.accountSeq++;
      stopScan(); closeModal(); hideResult();
      st.selling = false; st.account = null; st.events = null; st.event = null; st.guests = null; st.current = null; st.q = '';
      bar.innerHTML = '';
      draw();
      // Supabase's auth listener must finish before calling other Supabase APIs.
      if (session) setTimeout(() => { if (st.session?.user?.id === session.user.id) loadAccount(); }, 0);
    });
    if (st.session) await loadAccount(); else draw();
    // víc lidí u dveří: počty se obnovují samy
    setInterval(() => { if (document.visibilityState === 'visible' && st.session && allowed()) refreshCounts(); }, 20000);
  }
  boot();
})();
