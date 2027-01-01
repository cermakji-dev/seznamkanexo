/* Portál pro podniky: údaje o podniku a Queero Ads. Správa (schvalování, přístupy, ceník) je v administraci.
   Práva hlídá databáze, stránka jen ukazuje, co účet smí. */
(() => {
  'use strict';
  const app = document.getElementById('app');
  const CFG = window.NEXO_CONFIG;
  const sb = window.supabase && CFG ? window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } }) : null;
  const esc = (x) => String(x ?? '').replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const V = window.QueeroVenues, NAMES = V.names, CLUB = V.clubs, PLACES = V.places;
  const STATUS = { pending: 'Čeká na schválení', approved: 'Schváleno', rejected: 'Zamítnuto', stopped: 'Ukončeno' };
  const st = { user: null, home: null, content: [], venue: null, tab: 'info' };
  const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Prague' });
  const day = (d) => new Date(`${d}T12:00:00`).toLocaleDateString('cs-CZ');
  const kc = (n) => (Number(n) > 0 ? `${Number(n).toLocaleString('cs-CZ')} Kč` : 'cena po domluvě');
  const row = (key) => st.content.find((r) => r.key === key)?.value || {};
  let toastTimer;
  function toast(text) {
    const t = document.getElementById('toast');
    t.textContent = text; t.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 4000);
  }
  async function rpc(name, args) {
    const { data, error } = await sb.rpc(name, args);
    if (error) throw error;
    return data;
  }
  async function load() {
    const [home, content] = await Promise.all([rpc('partner_home'), sb.from('site_content').select('key,value')]);
    if (content.error) throw content.error;
    st.home = home; st.content = content.data || [];
    if (!home.venues.includes(st.venue)) st.venue = home.venues[0] || null;
  }
  const values = () => V.values(st.venue, st.content);
  const field = (name, label, type, value) => (type === 'text'
    ? `<label class="field pt-wide"><span>${label}</span><textarea name="${name}" rows="3" maxlength="1500">${esc(value)}</textarea></label>`
    : `<label class="field"><span>${label}</span><input name="${name}" maxlength="300" value="${esc(value)}"></label>`);
  function infoView() {
    const v = values(), fields = V.fields(st.venue);
    return `<form class="pt-box" data-form="info"><h2>Údaje o podniku</h2>
      <p class="muted">Po uložení se na webu projeví hned.${CLUB.includes(st.venue) ? '' : ' Prázdné pole nechá původní text.'}</p>
      <div class="pt-grid">${fields.map(([n, l, t]) => field(n, l, t, v[n] || '')).join('')}
        <div class="field pt-wide"><span>Fotka podniku (JPG, PNG, WebP do 5 MB)</span>${v.photo ? `<img class="pt-photo" src="${esc(v.photo)}" alt=""><label class="pt-check"><input type="checkbox" name="remove_photo"> Odebrat fotku</label>` : ''}<input type="hidden" name="photo" value="${esc(v.photo)}"><input type="file" name="file" accept="image/jpeg,image/png,image/webp" aria-label="Nahrát fotku"></div>
      </div><button class="btn btn-grad">Uložit</button></form>`;
  }
  function eventsView() {
    if (st.eventsFor !== st.venue) {
      const venue = st.venue;
      st.eventsFor = venue; st.events = null;
      rpc('partner_events', { p_venue: venue }).then((d) => { if (st.eventsFor === venue) { st.events = d || []; draw(); } }).catch(() => { if (st.eventsFor === venue) { st.events = []; draw(); } });
    }
    return `<form class="pt-box" data-form="event"><h2>Nová akce</h2>
      <p class="muted">Objeví se hned na stránce podniku a v programu.</p>
      <div class="pt-grid">
        <label class="field"><span>Název</span><input name="title" required minlength="3" maxlength="120"></label>
        <label class="field"><span>Začátek</span><input name="starts_at" type="datetime-local" required></label>
        <label class="field"><span>Vstupné (nepovinné)</span><input name="price_note" maxlength="120" placeholder="Např. 125 Kč"></label>
        <label class="field"><span>Obrázek (nepovinný)</span><input type="file" name="file" accept="image/jpeg,image/png,image/webp"></label>
        <label class="field pt-wide"><span>Popis (nepovinný)</span><textarea name="description" rows="3" maxlength="600"></textarea></label>
      </div><button class="btn btn-grad">Přidat akci</button></form>
      <div class="pt-box"><h2>Vypsaný program</h2>${st.events === null ? '<p class="muted">Načítám…</p>' : st.events.map((e) => `<p class="pt-event"><span><b>${esc(e.title)}</b> · ${new Date(e.starts_at).toLocaleString('cs-CZ', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>${e.own ? `<button type="button" class="btn btn-ghost" data-act="hide-event" data-id="${e.id}">Skrýt</button>` : ''}</p>`).join('') || '<p class="muted">Zatím nic.</p>'}</div>`;
  }
  function adItem(a) {
    const running = a.status === 'approved' && a.starts <= today() && a.ends >= today();
    const over = a.status === 'approved' && a.ends < today();
    return `<article class="pt-ad" data-id="${a.id}">
      ${window.QueeroAds.card(a)}
      <p><b class="pt-status is-${a.status}">${running ? 'Běží' : over ? 'Doběhla' : STATUS[a.status]}</b> · ${day(a.starts)} – ${day(a.ends)} · ${a.placements.map((p) => PLACES[p]).join(', ')} · ${kc(a.price_czk)}${a.price_czk > 0 ? (a.paid ? ' · zaplaceno' : ' · nezaplaceno') : ''}</p>
      <p class="muted">Zobrazení ${Number(a.views)} · kliknutí ${Number(a.clicks)}${a.note ? ` · Poznámka správce: ${esc(a.note)}` : ''}</p>
      <div class="pt-actions">      ${['pending', 'approved'].includes(a.status) && !over ? `<button type="button" class="btn btn-ghost" data-act="stop">Ukončit</button>` : ''}</div></article>`;
  }
  function adsView() {
    const prices = row('ads_prices'), mine = st.home.ads.filter((a) => a.venue === st.venue);
    return `<form class="pt-box" data-form="ad"><h2>Nová reklama</h2>
      <p class="muted">Zveřejní se po schválení. Platí se mimo web na fakturu.</p>
      <div class="pt-grid">
        <label class="field"><span>Nadpis (do 60 znaků)</span><input name="title" required minlength="3" maxlength="60"></label>
        <label class="field"><span>Kam vede (https://…)</span><input name="url" type="url" required pattern="https://.*" maxlength="300"></label>
        <label class="field pt-wide"><span>Text (do 140 znaků)</span><input name="body" maxlength="140"></label>
        <label class="field"><span>Obrázek (nepovinný, do 5 MB)</span><input type="file" name="file" accept="image/jpeg,image/png,image/webp"></label>
        <label class="field"><span>Začátek</span><input type="date" name="starts" required min="${today()}" value="${today()}"></label>
        <label class="field"><span>Délka a cena</span><select name="days"><option value="7">7 dní, ${kc(prices.week)}</option><option value="30">30 dní, ${kc(prices.month)}</option></select></label>
        <fieldset class="pt-wide"><legend>Kde se má zobrazit</legend>${Object.entries(PLACES).map(([k, l]) => `<label class="pt-check"><input type="checkbox" name="placements" value="${k}" checked> ${l}</label>`).join('')}</fieldset>
      </div>
      <h3>Náhled</h3><div id="preview"></div>
      <button class="btn btn-grad">Odeslat ke schválení</button></form>
      <section class="pt-box"><h2>Tvoje reklamy</h2>${mine.length ? mine.map((a) => adItem(a)).join('') : '<p class="muted">Zatím žádné.</p>'}</section>`;
  }
  function draw() {
    if (!st.user) {
      app.innerHTML = `<h1>Queero pro podniky</h1><p>Uprav si údaje o svém podniku a zadej reklamu na Queeru.</p><p><a class="btn btn-grad" href="/app/#prihlaseni">Přihlásit se Queero účtem</a></p><p class="muted">Po přihlášení se vrať na tuhle adresu. Přístup k podniku přiděluje správce.</p>`;
      return;
    }
    const h = st.home, admin = h.admin;
    if (!h.venues.length) { app.innerHTML = `<h1>Queero pro podniky</h1><p>K účtu ${esc(st.user.email)} zatím není přiřazený žádný podnik.</p><p><a class="link" href="/#provozovatel">Napiš nám o přístup</a></p>`; return; }
    const tabs = [['info', 'Údaje'], ['events', 'Program'], ['ads', 'Reklamy']];
    app.innerHTML = `<h1>Queero pro podniky</h1>
      ${admin ? '<p><a class="link" href="/admin/#reklamy">Schvalování, ceník a přístupy najdeš v administraci</a></p>' : ''}
      <nav class="pt-tabs" aria-label="Části portálu">${tabs.map(([k, l]) => `<button type="button" data-tab="${k}" aria-current="${st.tab === k}">${l}</button>`).join('')}</nav>
      ${h.venues.length > 1 ? `<label class="field pt-venue"><span>Podnik</span><select id="venue">${h.venues.map((v) => `<option value="${v}" ${v === st.venue ? 'selected' : ''}>${NAMES[v]}</option>`).join('')}</select></label>` : `<h2>${NAMES[st.venue]}</h2>`}
      ${st.tab === 'ads' ? adsView() : st.tab === 'events' ? eventsView() : infoView()}`;
    preview();
  }
  function preview() {
    const f = app.querySelector('[data-form=ad]'), box = app.querySelector('#preview');
    if (!f || !box) return;
    const file = f.elements.file.files[0];
    if (box.dataset.url) URL.revokeObjectURL(box.dataset.url);
    box.dataset.url = file ? URL.createObjectURL(file) : '';
    box.innerHTML = window.QueeroAds.card({ id: 0, title: f.elements.title.value || 'Nadpis reklamy', body: f.elements.body.value || 'Krátký text reklamy', url: '#', image_url: box.dataset.url });
    box.firstElementChild.removeAttribute('data-ad');
    box.firstElementChild.addEventListener('click', (ev) => ev.preventDefault());
  }
  async function run(button, job, done) {
    if (button) button.disabled = true;
    try { await job(); await load(); draw(); toast(done); }
    catch (e) { toast(e.message || 'Nepodařilo se to, zkus to znovu.'); if (button) button.disabled = false; }
  }
  app.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const f = ev.target, fd = new FormData(f), button = ev.submitter, kind = f.dataset.form;
    if (kind === 'info') {
      run(button, async () => {
        const value = {};
        for (const [k, v] of fd.entries()) if (!['file', 'remove_photo'].includes(k)) value[k] = String(v).trim();
        if (fd.get('remove_photo')) value.photo = '';
        if (fd.get('file')?.size) value.photo = await V.upload(sb, st.venue, fd.get('file'));
        await rpc('partner_save_info', { p_venue: st.venue, p_value: value });
      }, 'Uloženo, na webu po obnovení stránky.');
    } else if (kind === 'event') {
      run(button, async () => {
        const event = { title: fd.get('title'), description: fd.get('description'), price_note: fd.get('price_note'), starts_at: new Date(fd.get('starts_at')).toISOString() };
        if (fd.get('file')?.size) event.image_url = await V.upload(sb, st.venue, fd.get('file'));
        await rpc('partner_add_event', { p_venue: st.venue, p_event: event });
        st.eventsFor = null;
      }, 'Akce přidána.');
    } else if (kind === 'ad') {
      const placements = fd.getAll('placements');
      if (!placements.length) { toast('Vyber aspoň jedno místo.'); return; }
      run(button, async () => {
        const ad = { title: fd.get('title'), body: fd.get('body'), url: String(fd.get('url')).trim(), starts: fd.get('starts'), days: Number(fd.get('days')), placements };
        if (fd.get('file')?.size) ad.image_url = await V.upload(sb, st.venue, fd.get('file'));
        await rpc('partner_save_ad', { p_venue: st.venue, p_ad: ad });
      }, 'Odesláno ke schválení.');
    }
  });
  app.addEventListener('input', (ev) => { if (ev.target.closest('[data-form=ad]')) preview(); });
  app.addEventListener('change', (ev) => { if (ev.target.id === 'venue') { st.venue = ev.target.value; draw(); } });
  app.addEventListener('click', (ev) => {
    const tab = ev.target.closest('[data-tab]');
    if (tab) { st.tab = tab.dataset.tab; draw(); return; }
    const hide = ev.target.closest('[data-act=hide-event]');
    if (hide && confirm('Skrýt tuhle akci?')) run(hide, async () => { await rpc('partner_remove_event', { p_id: hide.dataset.id }); st.eventsFor = null; }, 'Skryto.');
    const b = ev.target.closest('[data-act=stop]');
    if (b && confirm('Ukončit tuhle reklamu? Znovu spustit nepůjde.')) run(b, () => rpc('partner_stop_ad', { p_id: Number(b.closest('.pt-ad').dataset.id) }), 'Ukončeno.');
  });
  (async () => {
    if (!sb) { app.innerHTML = '<p>Portál teď není dostupný.</p>'; return; }
    try {
      const { data } = await sb.auth.getSession();
      st.user = data.session?.user || null;
      if (st.user) await load();
      draw();
    } catch (e) { app.innerHTML = `<p>Portál se nepodařilo načíst. ${esc(e.message || '')}</p>`; }
  })();
})();
