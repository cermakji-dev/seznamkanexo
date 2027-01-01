/* Portál pro podniky: údaje o podniku a Queero Ads. Správce tu přiděluje přístupy, schvaluje a nastavuje ceny.
   Práva hlídá databáze, stránka jen ukazuje, co účet smí. */
(() => {
  'use strict';
  const app = document.getElementById('app');
  const CFG = window.NEXO_CONFIG;
  const sb = window.supabase && CFG ? window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } }) : null;
  const esc = (x) => String(x ?? '').replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const NAMES = { heaven: 'Heaven', pitch: 'The Pitch', friends: 'Friends', b52: 'B52 bar', pianobar: 'Piano Bar', saints: 'The Saints', flirt: 'Café Bar Flirt', hacko: 'Bar Club H46', butbar: 'BUT Bar', lemon: 'Lemon Music Club', ikarus: 'Bar Ikarus', qcafe: 'Q Café', kacecko: 'KáCéčko', triocasci: 'Tři ocásci', stud: 'STUD', ostrava: 'Ostravský měsíc hrdosti' };
  const CLUB = ['heaven', 'pitch', 'friends'];
  const CLUB_FIELDS = [['short', 'Krátký popis na úvodní kartě', 'line'], ['lead', 'Popis na stránce klubu', 'text'], ['hours', 'Otevírací doba (jeden údaj na řádek)', 'text'], ['where', 'Adresa', 'line'], ['phone', 'Telefon', 'line'], ['web', 'Web (https://…)', 'line'], ['instagram', 'Instagram (bez @)', 'line'], ['regular', 'Každý týden: Den | Název | Poznámka, jeden na řádek', 'text']];
  const PLACE_FIELDS = [['copy', 'Popis', 'text'], ['hours', 'Otevírací doba', 'line'], ['address', 'Adresa', 'line'], ['url', 'Web (https://…)', 'line']];
  const PLACES = { web: 'Úvodní stránka', komunita: 'Komunita', dating: 'Seznamka' };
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
  function values() {
    const v = st.venue, merged = window.nexoMergeContent(st.content);
    const photo = row('photos')[v] || '';
    if (CLUB.includes(v)) return { ...merged[v], short: merged.places[v], photo };
    return { ...(row('venue_info')[v] || {}), photo };
  }
  const field = (name, label, type, value) => (type === 'text'
    ? `<label class="field pt-wide"><span>${label}</span><textarea name="${name}" rows="3" maxlength="1500">${esc(value)}</textarea></label>`
    : `<label class="field"><span>${label}</span><input name="${name}" maxlength="300" value="${esc(value)}"></label>`);
  function infoView() {
    const v = values(), fields = CLUB.includes(st.venue) ? CLUB_FIELDS : PLACE_FIELDS;
    return `<form class="pt-box" data-form="info"><h2>Údaje o podniku</h2>
      <p class="muted">Po uložení se na webu projeví hned.${CLUB.includes(st.venue) ? '' : ' Prázdné pole nechá původní text.'}</p>
      <div class="pt-grid">${fields.map(([n, l, t]) => field(n, l, t, v[n] || '')).join('')}
        <div class="field pt-wide"><span>Fotka podniku (JPG, PNG, WebP do 5 MB)</span>${v.photo ? `<img class="pt-photo" src="${esc(v.photo)}" alt=""><label class="pt-check"><input type="checkbox" name="remove_photo"> Odebrat fotku</label>` : ''}<input type="hidden" name="photo" value="${esc(v.photo)}"><input type="file" name="file" accept="image/jpeg,image/png,image/webp" aria-label="Nahrát fotku"></div>
      </div><button class="btn btn-grad">Uložit</button></form>`;
  }
  function adItem(a, admin) {
    const running = a.status === 'approved' && a.starts <= today() && a.ends >= today();
    const over = a.status === 'approved' && a.ends < today();
    return `<article class="pt-ad" data-id="${a.id}">
      ${window.QueeroAds.card(a)}
      <p><b class="pt-status is-${a.status}">${running ? 'Běží' : over ? 'Doběhla' : STATUS[a.status]}</b> ${admin ? `· ${esc(NAMES[a.venue])} ` : ''}· ${day(a.starts)} – ${day(a.ends)} · ${a.placements.map((p) => PLACES[p]).join(', ')} · ${kc(a.price_czk)}${a.price_czk > 0 ? (a.paid ? ' · zaplaceno' : ' · nezaplaceno') : ''}</p>
      <p class="muted">Zobrazení ${Number(a.views)} · kliknutí ${Number(a.clicks)}${a.note ? ` · Poznámka správce: ${esc(a.note)}` : ''}</p>
      <div class="pt-actions">${admin && a.status === 'pending' ? `<label class="field"><span>Cena v Kč</span><input type="number" min="0" name="price" value="${a.price_czk}"></label><label class="field"><span>Poznámka (nepovinná)</span><input name="note" maxlength="300"></label><button type="button" class="btn btn-grad" data-act="approve">Schválit</button><button type="button" class="btn btn-ghost" data-act="reject">Zamítnout</button>` : ''}
      ${st.home.admin && a.status === 'approved' && a.price_czk > 0 ? `<button type="button" class="btn btn-ghost" data-act="paid" data-paid="${!a.paid}">${a.paid ? 'Zrušit zaplaceno' : 'Označit jako zaplacené'}</button>` : ''}
      ${['pending', 'approved'].includes(a.status) && !over ? `<button type="button" class="btn btn-ghost" data-act="stop">Ukončit</button>` : ''}</div></article>`;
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
      <section class="pt-box"><h2>Tvoje reklamy</h2>${mine.length ? mine.map((a) => adItem(a, false)).join('') : '<p class="muted">Zatím žádné.</p>'}</section>`;
  }
  function reviewView() {
    const wait = st.home.ads.filter((a) => a.status === 'pending'), rest = st.home.ads.filter((a) => a.status === 'approved');
    return `<section class="pt-box"><h2>Ke schválení</h2>${wait.length ? wait.map((a) => adItem(a, true)).join('') : '<p class="muted">Nic nečeká.</p>'}</section>
      <section class="pt-box"><h2>Schválené</h2>${rest.length ? rest.map((a) => adItem(a, true)).join('') : '<p class="muted">Zatím žádné.</p>'}</section>`;
  }
  function accessView() {
    const prices = row('ads_prices');
    return `<form class="pt-box" data-form="access"><h2>Přístupy podniků</h2><p class="muted">Podnik si nejdřív založí běžný Queero účet. Pak ho sem přidej e-mailem.</p>
      <div class="pt-grid"><label class="field"><span>E-mail účtu</span><input type="email" name="email" required></label><label class="field"><span>Podnik</span><select name="venue">${Object.entries(NAMES).map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select></label></div>
      <button class="btn btn-grad">Přidat přístup</button>
      <ul class="pt-list">${st.home.partners.map((p) => `<li><span>${esc(p.email)} · <b>${esc(NAMES[p.venue])}</b></span><button type="button" class="btn btn-ghost" data-act="revoke" data-email="${esc(p.email)}" data-venue="${p.venue}">Odebrat</button></li>`).join('') || '<li class="muted">Zatím nikdo.</li>'}</ul></form>
      <form class="pt-box" data-form="prices"><h2>Ceník reklam</h2><div class="pt-grid"><label class="field"><span>7 dní v Kč</span><input type="number" name="week" min="0" value="${esc(prices.week ?? 0)}"></label><label class="field"><span>30 dní v Kč</span><input type="number" name="month" min="0" value="${esc(prices.month ?? 0)}"></label></div><p class="muted">Nula znamená „cena po domluvě“.</p><button class="btn btn-grad">Uložit ceník</button></form>`;
  }
  function draw() {
    if (!st.user) {
      app.innerHTML = `<h1>Queero pro podniky</h1><p>Uprav si údaje o svém podniku a zadej reklamu na Queeru.</p><p><a class="btn btn-grad" href="/app/#prihlaseni">Přihlásit se Queero účtem</a></p><p class="muted">Po přihlášení se vrať na tuhle adresu. Přístup k podniku přiděluje správce.</p>`;
      return;
    }
    const h = st.home, admin = h.admin;
    if (!h.venues.length) { app.innerHTML = `<h1>Queero pro podniky</h1><p>K účtu ${esc(st.user.email)} zatím není přiřazený žádný podnik.</p><p><a class="link" href="/#provozovatel">Napiš nám o přístup</a></p>`; return; }
    const pending = h.ads.filter((a) => a.status === 'pending').length;
    const tabs = [['info', 'Údaje'], ['ads', 'Reklamy'], ...(admin ? [['review', `Ke schválení${pending ? ` (${pending})` : ''}`], ['access', 'Přístupy a ceník']] : [])];
    app.innerHTML = `<h1>Queero pro podniky</h1>
      <nav class="pt-tabs" aria-label="Části portálu">${tabs.map(([k, l]) => `<button type="button" data-tab="${k}" aria-current="${st.tab === k}">${l}</button>`).join('')}</nav>
      ${['info', 'ads'].includes(st.tab) && h.venues.length > 1 ? `<label class="field pt-venue"><span>Podnik</span><select id="venue">${h.venues.map((v) => `<option value="${v}" ${v === st.venue ? 'selected' : ''}>${NAMES[v]}</option>`).join('')}</select></label>` : ['info', 'ads'].includes(st.tab) ? `<h2>${NAMES[st.venue]}</h2>` : ''}
      ${st.tab === 'ads' ? adsView() : st.tab === 'review' && admin ? reviewView() : st.tab === 'access' && admin ? accessView() : infoView()}`;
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
  async function upload(file) {
    const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[file.type];
    if (!ext || file.size > 5242880) throw new Error('Obrázek musí být JPG, PNG nebo WebP do 5 MB.');
    const path = `${st.venue}/${Date.now()}.${ext}`;
    const { error } = await sb.storage.from('venues').upload(path, file, { contentType: file.type });
    if (error) throw error;
    return sb.storage.from('venues').getPublicUrl(path).data.publicUrl;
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
        if (fd.get('file')?.size) value.photo = await upload(fd.get('file'));
        await rpc('partner_save_info', { p_venue: st.venue, p_value: value });
      }, 'Uloženo, na webu po obnovení stránky.');
    } else if (kind === 'ad') {
      const placements = fd.getAll('placements');
      if (!placements.length) { toast('Vyber aspoň jedno místo.'); return; }
      run(button, async () => {
        const ad = { title: fd.get('title'), body: fd.get('body'), url: String(fd.get('url')).trim(), starts: fd.get('starts'), days: Number(fd.get('days')), placements };
        if (fd.get('file')?.size) ad.image_url = await upload(fd.get('file'));
        await rpc('partner_save_ad', { p_venue: st.venue, p_ad: ad });
      }, 'Odesláno ke schválení.');
    } else if (kind === 'access') {
      run(button, () => rpc('ads_access', { p_email: fd.get('email'), p_venue: fd.get('venue'), p_grant: true }), 'Přístup přidán.');
    } else if (kind === 'prices') {
      run(button, () => rpc('admin_set_content', { p_key: 'ads_prices', p_value: { week: Number(fd.get('week')) || 0, month: Number(fd.get('month')) || 0 } }), 'Ceník uložen.');
    }
  });
  app.addEventListener('input', (ev) => { if (ev.target.closest('[data-form=ad]')) preview(); });
  app.addEventListener('change', (ev) => { if (ev.target.id === 'venue') { st.venue = ev.target.value; draw(); } });
  app.addEventListener('click', (ev) => {
    const tab = ev.target.closest('[data-tab]');
    if (tab) { st.tab = tab.dataset.tab; draw(); return; }
    const b = ev.target.closest('[data-act]');
    if (!b) return;
    const box = b.closest('.pt-ad'), id = Number(box?.dataset.id), act = b.dataset.act;
    if (act === 'approve' || act === 'reject') {
      const price = box.querySelector('[name=price]').value;
      run(b, () => rpc('ads_review', { p_id: id, p_decision: act === 'approve' ? 'approved' : 'rejected', p_price: price === '' ? null : Number(price), p_note: box.querySelector('[name=note]').value }), act === 'approve' ? 'Schváleno.' : 'Zamítnuto.');
    } else if (act === 'paid') run(b, () => rpc('ads_review', { p_id: id, p_decision: 'paid', p_paid: b.dataset.paid === 'true' }), 'Uloženo.');
    else if (act === 'stop') { if (confirm('Ukončit tuhle reklamu? Znovu spustit nepůjde.')) run(b, () => rpc('partner_stop_ad', { p_id: id }), 'Ukončeno.'); }
    else if (act === 'revoke') { if (confirm('Odebrat přístup?')) run(b, () => rpc('ads_access', { p_email: b.dataset.email, p_venue: b.dataset.venue, p_grant: false }), 'Přístup odebrán.'); }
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
