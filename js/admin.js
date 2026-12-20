/* NEXO — administrace: odbavení u vstupu, akce a vstupenky, členové, nahlášení. */
(() => {
  'use strict';
  const I = window.ICONS;
  const CFG = window.NEXO_CONFIG;
  const $ = (s, r = document) => r.querySelector(s);
  const app = $('#app');
  const sb = window.supabase && CFG ? window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
  }) : null;

  const st = { session: null, account: null, tab: (location.hash || '#odbaveni').slice(1), events: null, past: false, members: null, reports: null, q: '' };
  const VENUES = { heaven: 'Heaven', pitch: 'The Pitch', nexo: 'NEXO' };
  const PLANS = { free: 'Free', adfree: 'Ad-Free', plus: 'NEXO+' };
  const TSTATUS = { reserved: 'Platba u vstupu', paid: 'Zaplaceno', checked_in: 'Odbaveno', cancelled: 'Zrušeno' };
  const REASONS = { fake: 'Falešný profil', spam: 'Spam', harassment: 'Obtěžování', underage: 'Možná nezletilý', inappropriate: 'Nevhodný obsah', other: 'Jiné' };
  const TABS = [['odbaveni', 'Odbavení', 'qr'], ['akce', 'Akce', 'calendar'], ['clenove', 'Členové', 'users'], ['nahlaseni', 'Nahlášení', 'shield']];

  /* ---------- Pomocné ---------- */
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const kc = (n) => `${Math.round(n).toLocaleString('cs-CZ')} Kč`;
  const dt = (iso) => new Date(iso);
  const day = (iso) => ['Ne', 'Po', 'Út', 'St', 'Čt', 'Pá', 'So'][dt(iso).getDay()];
  const dmy = (iso) => `${dt(iso).getDate()}. ${dt(iso).getMonth() + 1}. ${dt(iso).getFullYear()}`;
  const hm = (iso) => dt(iso).toLocaleTimeString('cs-CZ', { hour: '2-digit', minute: '2-digit' });
  const when = (iso) => (iso ? `${day(iso)} ${dmy(iso)} ${hm(iso)}` : '');
  const toLocalInput = (iso) => {
    if (!iso) return '';
    const d = dt(iso);
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  };
  const fromLocalInput = (v) => (v ? new Date(v).toISOString() : null);
  const errText = (e) => {
    const m = e?.message || String(e);
    if (/Invalid login/i.test(m)) return 'Špatný e-mail nebo heslo.';
    if (/Failed to fetch|NetworkError/i.test(m)) return 'Nepodařilo se spojit se serverem.';
    if (/row-level security/i.test(m)) return 'Na tuhle změnu nemáš oprávnění.';
    return m;
  };
  function toast(msg) {
    const t = $('#toast');
    t.innerHTML = msg;
    t.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => t.classList.remove('show'), 3200);
  }
  function modal(html, cls = '') {
    const m = $('#modal');
    m.innerHTML = `<div class="modal-backdrop" data-a="close"></div><div class="modal ${cls}" role="dialog" aria-modal="true"><button class="modal-x" data-a="close" aria-label="Zavřít">${I('x')}</button>${html}</div>`;
    m.classList.add('open');
    document.body.style.overflow = 'hidden';
  }
  function closeModal() {
    $('#modal').classList.remove('open');
    $('#modal').innerHTML = '';
    document.body.style.overflow = '';
  }
  async function rpc(name, args) {
    const { data, error } = await sb.rpc(name, args);
    if (error) { toast(esc(errText(error))); throw error; }
    return data;
  }

  /* ---------- Vykreslení ---------- */
  function draw() {
    const tabs = $('#tabs');
    if (!sb) { app.innerHTML = `<div class="a-empty"><h1>Administrace není dostupná</h1><p class="muted">Nepodařilo se načíst připojení k databázi.</p></div>`; tabs.innerHTML = ''; return; }
    if (!st.session) { tabs.innerHTML = ''; app.innerHTML = loginView(); return; }
    if (!st.account) { tabs.innerHTML = ''; app.innerHTML = `<div class="a-empty"><p class="muted">Načítám…</p></div>`; return; }
    if (!st.account.is_admin) {
      tabs.innerHTML = '';
      app.innerHTML = `<div class="a-empty"><h1>Sem nemáš přístup</h1>
        <p class="muted">Účet ${esc(st.account.email)} není administrátor. Správce serveru ti přístup zapne příkazem:</p>
        <pre class="a-cmd">sudo bash /var/www/nexo/deploy/make-admin.sh ${esc(st.account.email)}</pre>
        <button class="btn btn-ghost" data-a="logout">Odhlásit</button></div>`;
      return;
    }
    tabs.innerHTML = TABS.map(([k, l, ic]) => `<a href="#${k}" class="${st.tab === k ? 'on' : ''}">${I(ic)}<span>${l}</span></a>`).join('')
      + `<button class="a-logout" data-a="logout" title="Odhlásit ${esc(st.account.email)}">${I('logout')}</button>`;
    if (st.tab !== 'odbaveni') stopScan();
    if (st.tab === 'odbaveni') app.innerHTML = checkinView();
    else if (st.tab === 'akce') app.innerHTML = eventsView();
    else if (st.tab === 'clenove') app.innerHTML = membersView();
    else if (st.tab === 'nahlaseni') app.innerHTML = reportsView();
    else { st.tab = 'odbaveni'; draw(); }
  }

  function loginView() {
    return `<form class="a-login w-auth d-form" id="aLogin">
      <h1>Administrace</h1>
      <p class="muted small">Přihlas se svým účtem NEXO.</p>
      <label class="field"><span>E-mail</span><input name="email" type="email" required autocomplete="email" /></label>
      <label class="field"><span>Heslo</span><input name="password" type="password" required autocomplete="current-password" /></label>
      <p class="w-err" role="alert" hidden></p>
      <button class="btn btn-grad btn-block">Přihlásit se</button>
    </form>`;
  }

  /* ================= ODBAVENÍ ================= */
  const scan = { stream: null, raf: 0, last: '' };
  function checkinView() {
    return `<section class="a-checkin">
      <div class="a-scan-col">
        <h1 class="a-h">Odbavení</h1>
        <form id="aCode" class="a-code" autocomplete="off">
          <label class="sr" for="aCodeIn">Kód vstupenky</label>
          <input id="aCodeIn" name="code" placeholder="Kód vstupenky, např. AB3D-7KQX" autocapitalize="characters" spellcheck="false" maxlength="40" />
          <button class="btn btn-grad">Ověřit</button>
        </form>
        <div class="a-scan">
          <video id="aVideo" playsinline muted hidden></video>
          <canvas id="aCanvas" hidden></canvas>
          <button class="btn btn-ghost btn-block" data-a="scan" id="aScanBtn">${I('qr')} ${scan.stream ? 'Vypnout kameru' : 'Skenovat QR kamerou'}</button>
          <p class="muted small" id="aScanHint">Kamera funguje jen přes HTTPS (doména nebo tunel), ne přes http://192.168…</p>
        </div>
      </div>
      <div class="a-result" id="aResult"><p class="muted">Naskenuj QR kód nebo napiš kód z vstupenky.</p></div>
    </section>`;
  }
  async function verify(code, markPaid = false, confirm = false) {
    const box = $('#aResult');
    if (!box) return;
    if (!confirm) box.innerHTML = `<p class="muted">Ověřuji…</p>`;
    let r;
    try { r = await rpc('admin_check_in', { p_code: code, p_mark_paid: markPaid, p_confirm: confirm }); } catch { box.innerHTML = ''; return; }
    const head = (cls, title, sub = '') => `<div class="a-res ${cls}"><p class="a-res-title">${title}</p>${sub ? `<p class="a-res-sub">${sub}</p>` : ''}`;
    const info = r.result === 'not_found' ? '' : `<dl class="a-res-info">
        <div><dt>Jméno</dt><dd>${esc(r.name)}</dd></div>
        <div><dt>Akce</dt><dd>${esc(r.event_title)}, ${VENUES[r.event_venue] || ''}, ${when(r.event_starts_at)}</dd></div>
        <div><dt>Vstupů</dt><dd class="a-big">${r.qty}×</dd></div>
        <div><dt>Cena</dt><dd>${r.total_czk ? kc(r.total_czk) : 'Zdarma'}</dd></div>
        <div><dt>Kód</dt><dd class="a-mono">${esc(r.code)}</dd></div>
      </dl>`;
    const next = `<button class="btn btn-ghost" data-a="next">Další</button>`;
    const c = esc(r.code || code);
    switch (r.result) {
      case 'not_found': box.innerHTML = head('bad', 'Kód neexistuje', `Zkontroluj kód ${c}.`) + `<div class="a-res-actions">${next}</div></div>`; break;
      case 'cancelled': box.innerHTML = head('bad', 'Vstupenka je zrušená') + info + `<div class="a-res-actions">${next}</div></div>`; break;
      case 'already': box.innerHTML = head('warn', 'Už odbaveno', `v ${hm(r.checked_in_at)} (${dmy(r.checked_in_at)})`) + info + `<div class="a-res-actions">${next}</div></div>`; break;
      case 'unpaid': box.innerHTML = head('warn', `Zaplatit u vstupu: ${kc(r.total_czk)}`, 'Vyber platbu a pak odbav.') + info
        + `<div class="a-res-actions"><button class="btn btn-grad" data-a="checkin" data-code="${c}" data-paid="1">Zaplaceno ${kc(r.total_czk)}, odbavit</button>${next}</div></div>`; break;
      case 'ready': box.innerHTML = head('ok', 'Platná vstupenka') + info
        + `<div class="a-res-actions"><button class="btn btn-grad" data-a="checkin" data-code="${c}" data-paid="1">Odbavit ${r.qty}× vstup</button>${next}</div></div>`; break;
      case 'checked_in': box.innerHTML = head('ok done', `${I('check')} Odbaveno`, `${esc(r.name)}, ${r.qty}× vstup`) + info + `<div class="a-res-actions">${next}</div></div>`;
        if (navigator.vibrate) navigator.vibrate(80);
        break;
      default: box.innerHTML = `<p class="muted">Neznámý výsledek.</p>`;
    }
    box.querySelector('[data-a=checkin], [data-a=next]')?.focus();
  }
  async function startScan() {
    const video = $('#aVideo'), canvas = $('#aCanvas');
    if (!navigator.mediaDevices?.getUserMedia) { toast('Prohlížeč nepovolil kameru. Otevři administraci přes HTTPS.'); return; }
    if (!window.jsQR) { toast('Čtečka QR se nenačetla.'); return; }
    try {
      scan.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
    } catch (e) { toast('Kamera není dostupná: ' + esc(e.message)); return; }
    video.srcObject = scan.stream; video.hidden = false;
    await video.play();
    $('#aScanBtn').innerHTML = `${I('x')} Vypnout kameru`;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const tick = () => {
      if (!scan.stream) return;
      if (video.readyState === video.HAVE_ENOUGH_DATA) {
        const w = 480, h = Math.round((video.videoHeight / video.videoWidth) * w) || 360;
        canvas.width = w; canvas.height = h;
        ctx.drawImage(video, 0, 0, w, h);
        const img = ctx.getImageData(0, 0, w, h);
        const code = window.jsQR(img.data, w, h, { inversionAttempts: 'dontInvert' });
        if (code && code.data && code.data !== scan.last) {
          scan.last = code.data;
          setTimeout(() => { scan.last = ''; }, 3000);
          verify(code.data);
        }
      }
      scan.raf = requestAnimationFrame(tick);
    };
    scan.raf = requestAnimationFrame(tick);
  }
  function stopScan() {
    cancelAnimationFrame(scan.raf);
    if (scan.stream) scan.stream.getTracks().forEach((t) => t.stop());
    scan.stream = null;
    const v = $('#aVideo');
    if (v) { v.hidden = true; v.srcObject = null; }
    const b = $('#aScanBtn');
    if (b) b.innerHTML = `${I('qr')} Skenovat QR kamerou`;
  }

  /* ================= AKCE ================= */
  function eventsView() {
    if (st.events === null) { loadEvents(); return `<p class="muted">Načítám akce…</p>`; }
    return `<section>
      <div class="a-bar"><h1 class="a-h">Akce</h1>
        <label class="check"><input type="checkbox" data-a="past" ${st.past ? 'checked' : ''}/> Zobrazit i proběhlé</label>
        <button class="btn btn-grad" data-a="new-event">${I('plus')} Nová akce</button></div>
      ${st.events.length ? `<div class="a-table-wrap"><table class="a-table">
        <thead><tr><th>Kdy</th><th>Akce</th><th>Místo</th><th>Cena</th><th>Obsazeno</th><th>Stav</th><th></th></tr></thead>
        <tbody>${st.events.map((e) => {
          const sold = e.reserved + e.paid + e.checked_in;
          return `<tr class="${e.published ? '' : 'is-off'}">
            <td class="a-nowrap">${when(e.starts_at)}</td>
            <td><b>${esc(e.title)}</b><div class="muted small">${esc(e.category)}${e.members_only ? ', jen NEXO+' : ''}${e.priority_until ? `, přednost do ${dmy(e.priority_until)}` : ''}</div></td>
            <td>${VENUES[e.venue]}</td>
            <td>${e.price_czk ? kc(e.price_czk) : 'Zdarma'}</td>
            <td class="a-nowrap"><b>${sold}</b>${e.capacity ? ` / ${e.capacity}` : ''}<div class="muted small">${e.checked_in} odbaveno, ${e.reserved} neplaceno</div></td>
            <td>${e.published ? '<span class="a-pill ok">Zveřejněno</span>' : '<span class="a-pill">Skryto</span>'}</td>
            <td class="a-actions">
              <button class="btn btn-sm btn-ghost" data-a="tickets" data-id="${e.id}">Vstupenky</button>
              <button class="btn btn-sm btn-ghost" data-a="edit-event" data-id="${e.id}">Upravit</button>
            </td></tr>`;
        }).join('')}</tbody></table></div>`
        : `<div class="a-empty"><p class="muted">Žádné akce. Přidej první tlačítkem „Nová akce“.</p></div>`}
    </section>`;
  }
  async function loadEvents() {
    try { st.events = await rpc('admin_events', { p_past: st.past }); } catch { st.events = []; }
    if (st.tab === 'akce') draw();
  }
  function eventForm(e = {}) {
    const isNew = !e.id;
    modal(`<form id="aEvent" class="d-form a-form" data-id="${e.id || ''}">
      <h2>${isNew ? 'Nová akce' : 'Upravit akci'}</h2>
      <label class="field"><span>Název</span><input name="title" required minlength="2" maxlength="120" value="${esc(e.title || '')}" /></label>
      <div class="a-two">
        <label class="field"><span>Místo</span><select name="venue">${Object.entries(VENUES).map(([k, l]) => `<option value="${k}" ${e.venue === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        <label class="field"><span>Kategorie</span><input name="category" required maxlength="40" list="aCats" value="${esc(e.category || 'Party')}" />
          <datalist id="aCats"><option>Party</option><option>Speed dating</option><option>Drag show</option><option>Komunita</option><option>Speciální večer</option></datalist></label>
        <label class="field"><span>Začátek</span><input name="starts_at" type="datetime-local" required value="${toLocalInput(e.starts_at)}" /></label>
        <label class="field"><span>Konec <small class="muted">(nepovinné)</small></span><input name="ends_at" type="datetime-local" value="${toLocalInput(e.ends_at)}" /></label>
        <label class="field"><span>Cena (Kč, 0 = zdarma)</span><input name="price_czk" type="number" min="0" max="100000" step="1" required value="${e.price_czk ?? 0}" /></label>
        <label class="field"><span>Kapacita <small class="muted">(prázdné = bez omezení)</small></span><input name="capacity" type="number" min="1" max="100000" value="${e.capacity ?? ''}" /></label>
      </div>
      <label class="field"><span>Popis</span><textarea name="description" rows="3" maxlength="2000">${esc(e.description || '')}</textarea></label>
      <label class="check"><input type="checkbox" name="members_only" ${e.members_only ? 'checked' : ''}/> Jen pro členy NEXO+</label>
      <label class="field"><span>Přednost pro NEXO+ do <small class="muted">(nepovinné, ostatní se registrují až potom)</small></span><input name="priority_until" type="datetime-local" value="${toLocalInput(e.priority_until)}" /></label>
      <label class="check"><input type="checkbox" name="published" ${isNew || e.published ? 'checked' : ''}/> Zveřejnit v programu</label>
      <p class="w-err" role="alert" hidden></p>
      <div class="a-form-actions">
        ${isNew ? '' : `<button type="button" class="btn btn-ghost a-danger" data-a="delete-event" data-id="${e.id}">Smazat akci</button>`}
        <button class="btn btn-grad">${isNew ? 'Vytvořit akci' : 'Uložit změny'}</button>
      </div>
    </form>`, 'a-modal-wide');
  }
  async function ticketsModal(id) {
    const e = (st.events || []).find((x) => x.id === id);
    modal(`<div class="a-tickets"><h2>${esc(e?.title || 'Vstupenky')}</h2><p class="muted">${e ? `${VENUES[e.venue]}, ${when(e.starts_at)}` : ''}</p><div id="aTList"><p class="muted">Načítám…</p></div></div>`, 'a-modal-wide');
    let rows;
    try { rows = await rpc('admin_event_tickets', { p_event: id }); } catch { return; }
    const list = $('#aTList');
    if (!list) return;
    const sum = (s) => rows.filter((r) => r.status === s).reduce((a, r) => a + r.qty, 0);
    list.innerHTML = rows.length ? `
      <p class="a-sum"><span><b>${sum('reserved') + sum('paid') + sum('checked_in')}</b> vstupů</span><span>${sum('checked_in')} odbaveno</span><span>${sum('paid')} zaplaceno předem</span><span>${sum('reserved')} platí u vstupu</span><span>${sum('cancelled')} zrušeno</span></p>
      <div class="a-table-wrap"><table class="a-table">
        <thead><tr><th>Jméno</th><th>E-mail</th><th>Člen</th><th>Vstupů</th><th>Cena</th><th>Kód</th><th>Stav</th></tr></thead>
        <tbody>${rows.map((r) => `<tr class="${r.status === 'cancelled' ? 'is-off' : ''}">
          <td><b>${esc(r.name)}</b></td><td class="small">${esc(r.email)}</td>
          <td class="a-nowrap">č. ${r.member_no ?? '–'}${r.plan === 'plus' ? ' <span class="a-pill plus">NEXO+</span>' : ''}</td>
          <td>${r.qty}×</td><td class="a-nowrap">${r.total_czk ? kc(r.total_czk) : 'Zdarma'}</td><td class="a-mono">${esc(r.code)}</td>
          <td><select data-a="tstatus" data-id="${r.id}" data-event="${id}" aria-label="Stav vstupenky ${esc(r.code)}">${Object.entries(TSTATUS).map(([k, l]) => `<option value="${k}" ${r.status === k ? 'selected' : ''}>${l}</option>`).join('')}</select></td>
        </tr>`).join('')}</tbody></table></div>`
      : `<p class="muted">Zatím žádné rezervace.</p>`;
  }

  /* ================= ČLENOVÉ ================= */
  function membersView() {
    if (st.members === null) { loadMembers(); return `<p class="muted">Načítám členy…</p>`; }
    return `<section>
      <div class="a-bar"><h1 class="a-h">Členové</h1>
        <form id="aSearch" class="a-search"><input name="q" value="${esc(st.q)}" placeholder="Jméno, e-mail nebo číslo člena" /><button class="btn btn-ghost">Hledat</button></form></div>
      <p class="muted small">Tarif a platnost nastav ručně, dokud nejsou spuštěné online platby. Zobrazeno nejvýš 200 nejnovějších.</p>
      <div class="a-table-wrap"><table class="a-table">
        <thead><tr><th>Č.</th><th>Jméno</th><th>E-mail</th><th>Tarif</th><th>Platí do</th><th>Admin</th><th>Vstupenky</th><th>Nahlášení</th><th></th></tr></thead>
        <tbody>${st.members.map((m) => `<tr data-user="${m.user_id}">
          <td>${m.member_no}</td>
          <td><b>${esc(m.display_name || '–')}</b>${m.is_demo ? ' <span class="a-pill">ukázkový</span>' : ''}</td>
          <td class="small">${esc(m.email)}</td>
          <td><select name="plan" aria-label="Tarif">${Object.entries(PLANS).map(([k, l]) => `<option value="${k}" ${m.plan === k ? 'selected' : ''}>${l}</option>`).join('')}</select></td>
          <td><input name="plan_until" type="date" value="${m.plan_until ? toLocalInput(m.plan_until).slice(0, 10) : ''}" aria-label="Platnost tarifu" /></td>
          <td><input name="is_admin" type="checkbox" ${m.is_admin ? 'checked' : ''} aria-label="Administrátor" /></td>
          <td>${m.tickets}</td>
          <td>${m.reports ? `<span class="a-pill bad">${m.reports}</span>` : '0'}</td>
          <td class="a-actions"><button class="btn btn-sm btn-grad" data-a="save-member">Uložit</button>
            ${m.user_id === st.account.user_id ? '' : `<button class="btn btn-sm btn-ghost a-danger" data-a="delete-user" data-id="${m.user_id}">Smazat</button>`}</td>
        </tr>`).join('')}</tbody></table></div>
    </section>`;
  }
  async function loadMembers() {
    try { st.members = await rpc('admin_members', { p_search: st.q }); } catch { st.members = []; }
    if (st.tab === 'clenove') draw();
  }

  /* ================= NAHLÁŠENÍ ================= */
  function reportsView() {
    if (st.reports === null) { loadReports(); return `<p class="muted">Načítám nahlášení…</p>`; }
    return `<section>
      <div class="a-bar"><h1 class="a-h">Nahlášení</h1></div>
      ${st.reports.length ? `<div class="a-table-wrap"><table class="a-table">
        <thead><tr><th>Kdy</th><th>Nahlášený</th><th>Důvod</th><th>Podrobnosti</th><th>Nahlásil</th><th></th></tr></thead>
        <tbody>${st.reports.map((r) => `<tr>
          <td class="a-nowrap">${when(r.created_at)}</td>
          <td><b>${esc(r.reported_name || 'Smazaný účet')}</b><div class="muted small">${esc(r.reported_email || '')}</div>${r.reported_hidden ? '<span class="a-pill">skrytý</span>' : ''}</td>
          <td>${r.reason === 'underage' ? '<span class="a-pill bad">Možná nezletilý</span>' : esc(REASONS[r.reason] || r.reason)}</td>
          <td class="small">${esc(r.details) || '<span class="muted">–</span>'}</td>
          <td class="small">${esc(r.reporter_name)}</td>
          <td class="a-actions">${r.reported_email ? `
            <button class="btn btn-sm btn-ghost" data-a="hide" data-id="${r.reported}" data-hidden="${r.reported_hidden ? 0 : 1}">${r.reported_hidden ? 'Znovu zobrazit' : 'Skrýt profil'}</button>
            <button class="btn btn-sm btn-ghost a-danger" data-a="delete-user" data-id="${r.reported}">Smazat účet</button>` : ''}</td>
        </tr>`).join('')}</tbody></table></div>`
        : `<div class="a-empty"><p class="muted">Žádná nahlášení. Klid.</p></div>`}
    </section>`;
  }
  async function loadReports() {
    try { st.reports = await rpc('admin_reports'); } catch { st.reports = []; }
    if (st.tab === 'nahlaseni') draw();
  }

  /* ---------- Události ---------- */
  document.addEventListener('click', async (ev) => {
    const el = ev.target.closest('[data-a]');
    if (!el || !sb) return;
    const a = el.dataset.a, id = el.dataset.id;
    switch (a) {
      case 'close': closeModal(); break;
      case 'logout': stopScan(); await sb.auth.signOut(); break;
      case 'scan': if (scan.stream) stopScan(); else startScan(); break;
      case 'next': {
        $('#aResult').innerHTML = `<p class="muted">Naskenuj QR kód nebo napiš kód z vstupenky.</p>`;
        const i = $('#aCodeIn'); if (i) { i.value = ''; i.focus(); }
        break;
      }
      case 'checkin': el.disabled = true; await verify(el.dataset.code, el.dataset.paid === '1', true); break;
      case 'past': st.past = el.checked; st.events = null; draw(); break;
      case 'new-event': eventForm(); break;
      case 'edit-event': eventForm((st.events || []).find((x) => x.id === id)); break;
      case 'tickets': ticketsModal(id); break;
      case 'delete-event': {
        const e = (st.events || []).find((x) => x.id === id);
        const sold = e ? e.reserved + e.paid + e.checked_in : 0;
        if (!el.dataset.confirm) { el.dataset.confirm = '1'; el.textContent = sold ? `Smazat i ${sold} vstupenek?` : 'Opravdu smazat?'; break; }
        const { error } = await sb.from('events').delete().eq('id', id);
        if (error) { toast(esc(errText(error))); break; }
        closeModal(); toast('Akce smazána'); st.events = null; draw();
        break;
      }
      case 'save-member': {
        const tr = el.closest('tr');
        const until = tr.querySelector('[name=plan_until]').value;
        try {
          await rpc('admin_set_member', { p_user: tr.dataset.user, p_plan: tr.querySelector('[name=plan]').value,
            p_plan_until: until ? new Date(until + 'T23:59:59').toISOString() : null, p_admin: tr.querySelector('[name=is_admin]').checked });
          toast(`${I('check')} Uloženo`);
        } catch { /* toast už je */ }
        break;
      }
      case 'delete-user': {
        if (!el.dataset.confirm) { el.dataset.confirm = '1'; el.textContent = 'Opravdu smazat účet?'; break; }
        try { await rpc('admin_delete_user', { p_user: id }); toast('Účet smazán'); st.members = null; st.reports = null; draw(); } catch { /* toast */ }
        break;
      }
      case 'hide': {
        try { await rpc('admin_hide_profile', { p_user: id, p_hidden: el.dataset.hidden === '1' }); st.reports = null; draw(); } catch { /* toast */ }
        break;
      }
    }
  });

  document.addEventListener('change', async (ev) => {
    const el = ev.target;
    if (el.dataset.a === 'tstatus') {
      try {
        await rpc('admin_set_ticket', { p_ticket: el.dataset.id, p_status: el.value });
        toast(`${I('check')} ${TSTATUS[el.value]}`);
        el.closest('tr').classList.toggle('is-off', el.value === 'cancelled');
        st.events = null;
        if (st.tab === 'akce') loadEvents();
      } catch { ticketsModal(el.dataset.event); }
    }
  });

  document.addEventListener('submit', async (ev) => {
    const f = ev.target;
    if (!['aLogin', 'aCode', 'aEvent', 'aSearch'].includes(f.id)) return;
    ev.preventDefault();
    const fd = new FormData(f);
    if (f.id === 'aLogin') {
      const { error } = await sb.auth.signInWithPassword({ email: String(fd.get('email')).trim().toLowerCase(), password: String(fd.get('password')) });
      if (error) { const m = f.querySelector('.w-err'); m.textContent = errText(error); m.hidden = false; }
      return;
    }
    if (f.id === 'aCode') {
      const c = String(fd.get('code') || '').trim();
      if (c) verify(c);
      return;
    }
    if (f.id === 'aSearch') { st.q = String(fd.get('q') || '').trim(); st.members = null; draw(); return; }
    if (f.id === 'aEvent') {
      const err = f.querySelector('.w-err');
      const row = {
        title: String(fd.get('title')).trim(), venue: fd.get('venue'), category: String(fd.get('category')).trim() || 'Party',
        description: String(fd.get('description') || '').trim(),
        starts_at: fromLocalInput(fd.get('starts_at')), ends_at: fromLocalInput(fd.get('ends_at')),
        price_czk: Number(fd.get('price_czk') || 0), capacity: fd.get('capacity') ? Number(fd.get('capacity')) : null,
        members_only: !!fd.get('members_only'), priority_until: fromLocalInput(fd.get('priority_until')), published: !!fd.get('published'),
      };
      if (row.ends_at && row.ends_at <= row.starts_at) { err.textContent = 'Konec musí být po začátku.'; err.hidden = false; return; }
      if (row.priority_until && row.priority_until >= row.starts_at) { err.textContent = 'Přednost pro členy musí skončit před začátkem akce.'; err.hidden = false; return; }
      const q = f.dataset.id ? sb.from('events').update(row).eq('id', f.dataset.id) : sb.from('events').insert(row);
      const { error } = await q;
      if (error) { err.textContent = errText(error); err.hidden = false; return; }
      closeModal(); toast(`${I('check')} ${f.dataset.id ? 'Akce uložena' : 'Akce vytvořena'}`);
      st.events = null; draw();
    }
  });

  document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && $('#modal.open')) closeModal(); });
  window.addEventListener('hashchange', () => { st.tab = (location.hash || '#odbaveni').slice(1); closeModal(); draw(); });

  /* ---------- Start ---------- */
  async function loadAccount() {
    st.account = null;
    if (!st.session) return;
    const { data, error } = await sb.rpc('my_account');
    if (error) { toast(esc(errText(error))); return; }
    st.account = (data && data[0]) || { email: st.session.user.email, is_admin: false };
  }
  async function boot() {
    draw();
    if (!sb) return;
    const { data } = await sb.auth.getSession();
    st.session = data.session;
    await loadAccount();
    draw();
    sb.auth.onAuthStateChange(async (event, session) => {
      const changed = (session?.user?.id || null) !== (st.session?.user?.id || null);
      st.session = session;
      if (!changed) return;
      st.events = st.members = st.reports = null;
      await loadAccount();
      draw();
    });
  }
  boot();
})();
