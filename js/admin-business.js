/* Administrace: moduly Reklamy a Podniky. Práva hlídá databáze. */
window.QueeroAdminBusiness = (ctx) => {
  'use strict';
  const { sb, st, esc, I, modal, closeModal, toast, reload, pageHead, loadingView, emptyView, segTabs, load } = ctx;
  const V = window.QueeroVenues;
  const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Prague' });
  const day = (d) => new Date(`${d}T12:00:00`).toLocaleDateString('cs-CZ');
  const num = (n) => Number(n || 0).toLocaleString('cs-CZ');
  const kc = (n) => (Number(n) > 0 ? `${num(n)} Kč` : 'po domluvě');
  const prices = () => st.biz.content.find((r) => r.key === 'ads_prices')?.value || {};
  const state = (a) => (a.status === 'pending' ? 'pending' : a.status !== 'approved' || a.ends < today() ? 'done' : a.starts > today() ? 'planned' : 'running');
  const STATE = { pending: 'Čeká na schválení', running: 'Běží', planned: 'Naplánovaná', done: 'Ukončená' };
  const label = (a) => (a.status === 'rejected' ? 'Zamítnutá' : a.status === 'stopped' ? 'Zastavená' : STATE[state(a)]);
  let filter = 'pending', query = '';

  function ready() {
    if (st.biz) return true;
    load('biz', async () => {
      const [home, content] = await Promise.all([sb.rpc('partner_home'), sb.from('site_content').select('key,value')]);
      if (home.error || content.error) throw home.error || content.error;
      return { ads: [], partners: [], venues: [], ...home.data, content: content.data || [] };
    });
    return false;
  }
  const portal = '<a class="btn btn-ghost" href="../podniky/" target="_blank" rel="noopener">Portál podniků</a>';
  const kpi = (title, value, note = '') => `<div class="a-biz-kpi"><small>${title}</small><b>${value}</b>${note ? `<span>${note}</span>` : ''}</div>`;

  function adsView() {
    const head = (actions) => pageHead('Reklamy', 'Queero Ads: schvalování, platby a výsledky.', actions);
    if (!ready()) return head('') + loadingView('Načítám reklamy…');
    const ads = st.biz.ads, count = (k) => ads.filter((a) => state(a) === k).length;
    const billed = ads.filter((a) => a.status === 'approved' || (a.status === 'stopped' && a.paid));
    const sum = (list, key) => list.reduce((n, a) => n + Number(a[key] || 0), 0);
    const views = sum(ads, 'views'), clicks = sum(ads, 'clicks');
    const shown = ads.filter((a) => (filter === 'all' || state(a) === filter) && `${a.title} ${V.names[a.venue]}`.toLowerCase().includes(query.toLowerCase()));
    return `${head(`${portal}<button class="btn btn-ghost" data-biz="prices">Ceník</button><button class="btn btn-grad" data-biz="new">${I('plus')} Nová reklama</button>`)}
      <div class="a-biz-kpis">${kpi('Ke schválení', num(count('pending')))}${kpi('Běží', num(count('running')), `${num(count('planned'))} naplánovaných`)}${kpi('Zaplaceno', `${num(sum(billed.filter((a) => a.paid), 'price_czk'))} Kč`, `${num(sum(billed.filter((a) => !a.paid), 'price_czk'))} Kč čeká`)}${kpi('Zobrazení', num(views))}${kpi('Kliknutí', num(clicks), views ? `${(clicks / views * 100).toLocaleString('cs-CZ', { maximumFractionDigits: 1 })} % ze zobrazení` : '')}</div>
      <div class="a-biz-tools">${segTabs([['pending', 'Ke schválení', count('pending')], ['running', 'Běží', count('running')], ['planned', 'Naplánované', count('planned')], ['done', 'Ukončené', count('done')], ['all', 'Vše', ads.length]], filter, 'biz-filter', 'Stav reklam')}
        <input type="search" class="a-biz-search" value="${esc(query)}" placeholder="Hledat reklamu nebo podnik" aria-label="Hledat reklamu"></div>
      ${shown.length ? `<div class="a-table-wrap"><table class="a-table"><thead><tr><th>Reklama</th><th>Podnik</th><th>Období</th><th>Místa</th><th>Cena</th><th>Výsledky</th><th>Stav</th><th></th></tr></thead><tbody>${shown.map((a) => `<tr>
        <td><b>${esc(a.title)}</b></td><td>${esc(V.names[a.venue])}</td><td>${day(a.starts)} – ${day(a.ends)}</td><td>${a.placements.map((p) => V.places[p]).join(', ')}</td>
        <td>${kc(a.price_czk)}${a.price_czk > 0 ? `<br><small class="muted">${a.paid ? 'zaplaceno' : 'nezaplaceno'}</small>` : ''}</td><td>${num(a.views)} zobr.<br><small class="muted">${num(a.clicks)} klik.</small></td>
        <td><span class="a-biz-state is-${state(a)}">${label(a)}</span></td><td class="a-actions"><button class="btn btn-sm ${a.status === 'pending' ? 'btn-grad' : 'btn-ghost'}" data-biz="ad" data-id="${a.id}">${a.status === 'pending' ? 'Posoudit' : 'Detail'}</button></td></tr>`).join('')}</tbody></table></div>`
        : emptyView('sparkle', 'Nic tu není', filter === 'pending' ? 'Žádná reklama nečeká na schválení.' : 'Tomuhle výběru nic neodpovídá.')}`;
  }

  function venuesView() {
    const head = pageHead('Podniky', 'Údaje na webu a kdo je může upravovat.', portal);
    if (!ready()) return head + loadingView('Načítám podniky…');
    return `${head}<div class="a-table-wrap"><table class="a-table"><thead><tr><th>Podnik</th><th>Přístup mají</th><th>Reklamy</th><th></th></tr></thead><tbody>${Object.entries(V.names).map(([k, name]) => {
      const who = st.biz.partners.filter((p) => p.venue === k), ads = st.biz.ads.filter((a) => a.venue === k);
      return `<tr><td><b>${esc(name)}</b>${V.clubs.includes(k) ? '<br><small class="muted">klub s programem</small>' : ''}</td><td>${who.length ? who.map((p) => esc(p.email)).join('<br>') : '<span class="muted">jen správci</span>'}</td><td>${ads.length ? `${ads.filter((a) => state(a) === 'running').length} běží z ${ads.length}` : '<span class="muted">žádné</span>'}</td>
        <td class="a-actions"><button class="btn btn-sm btn-ghost" data-biz="info" data-venue="${k}">Upravit údaje</button> <button class="btn btn-sm btn-ghost" data-biz="access" data-venue="${k}">Přístupy</button></td></tr>`;
    }).join('')}</tbody></table></div>`;
  }

  const input = (name, title, attrs = '', value = '') => `<label class="field"><span>${title}</span><input name="${name}" value="${esc(value)}" ${attrs}></label>`;
  function adModal(a) {
    modal(`<h2>${esc(a.title)}</h2><p class="muted">${esc(V.names[a.venue])} · ${day(a.starts)} – ${day(a.ends)} · ${a.placements.map((p) => V.places[p]).join(', ')} · ${label(a)}</p>
      ${window.QueeroAds.card(a).replace(/ data-ad="\d+"/, '')}
      <p class="muted small" style="overflow-wrap:anywhere">Vede na <a class="link" href="${esc(a.url)}" target="_blank" rel="noopener">${esc(a.url)}</a></p>
      ${a.status === 'pending' ? `<form data-biz-form="review" data-id="${a.id}" class="d-form">${input('price', 'Cena v Kč', 'type="number" min="0"', a.price_czk)}${input('note', 'Poznámka pro podnik (nepovinná)', 'maxlength="300"')}<div class="btn-row"><button class="btn btn-grad" name="decision" value="approved">Schválit</button><button class="btn btn-ghost" name="decision" value="rejected">Zamítnout</button></div></form>`
    : `<p>Cena ${kc(a.price_czk)} · zobrazení ${num(a.views)} · kliknutí ${num(a.clicks)}</p>${a.note ? `<p class="muted">Poznámka: ${esc(a.note)}</p>` : ''}
      <div class="btn-row">${a.price_czk > 0 && a.status !== 'rejected' ? `<button class="btn btn-grad" data-biz="paid" data-id="${a.id}" data-paid="${!a.paid}">${a.paid ? 'Zrušit zaplaceno' : 'Označit jako zaplacené'}</button>` : ''}${a.status === 'approved' && a.ends >= today() ? `<button class="btn btn-ghost a-danger" data-biz="stop" data-id="${a.id}">Zastavit</button>` : ''}</div>`}`);
  }
  function newAdModal() {
    const p = prices();
    modal(`<h2>Nová reklama</h2><form data-biz-form="ad" class="d-form">
      <label class="field"><span>Podnik</span><select name="venue">${Object.entries(V.names).map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select></label>
      ${input('title', 'Nadpis (do 60 znaků)', 'required minlength="3" maxlength="60"')}${input('body', 'Text (do 140 znaků)', 'maxlength="140"')}${input('url', 'Kam vede (https://…)', 'type="url" required pattern="https://.*"')}
      <label class="field"><span>Obrázek (nepovinný)</span><input type="file" name="file" accept="image/jpeg,image/png,image/webp"></label>
      ${input('starts', 'Začátek', `type="date" required min="${today()}"`, today())}
      <label class="field"><span>Délka</span><select name="days"><option value="7">7 dní, ${kc(p.week)}</option><option value="30">30 dní, ${kc(p.month)}</option></select></label>
      <fieldset class="a-biz-places"><legend>Kde se zobrazí</legend>${Object.entries(V.places).map(([k, n]) => `<label><input type="checkbox" name="placements" value="${k}" checked> ${n}</label>`).join('')}</fieldset>
      <button class="btn btn-grad">Vytvořit</button><p class="muted small">Objeví se v „Ke schválení“.</p></form>`);
  }
  function pricesModal() {
    const p = prices();
    modal(`<h2>Ceník reklam</h2><form data-biz-form="prices" class="d-form">${input('week', '7 dní v Kč', 'type="number" min="0"', p.week ?? 0)}${input('month', '30 dní v Kč', 'type="number" min="0"', p.month ?? 0)}<p class="muted small">Nula znamená „cena po domluvě“.</p><button class="btn btn-grad">Uložit</button></form>`);
  }
  function infoModal(venue) {
    const v = V.values(venue, st.biz.content);
    modal(`<h2>${esc(V.names[venue])}</h2><form data-biz-form="info" data-venue="${venue}" class="d-form">${V.fields(venue).map(([n, title, type]) => (type === 'text'
      ? `<label class="field"><span>${title}</span><textarea name="${n}" rows="3" maxlength="1500">${esc(v[n] || '')}</textarea></label>` : input(n, title, 'maxlength="300"', v[n] || ''))).join('')}
      <div class="field"><span>Fotka</span>${v.photo ? `<img class="a-photo" src="${esc(v.photo)}" alt=""><label class="a-photo-remove"><input type="checkbox" name="remove_photo"> Odebrat fotku</label>` : ''}<input type="file" name="file" accept="image/jpeg,image/png,image/webp" aria-label="Nahrát fotku"></div>
      <button class="btn btn-grad">Uložit</button></form>`);
  }
  function accessModal(venue) {
    const who = st.biz.partners.filter((p) => p.venue === venue);
    modal(`<h2>Přístupy: ${esc(V.names[venue])}</h2><form data-biz-form="access" data-venue="${venue}" class="d-form">${input('email', 'E-mail Queero účtu', 'type="email" required')}<button class="btn btn-grad">Přidat</button></form>
      <ul class="a-biz-list">${who.map((p) => `<li><span>${esc(p.email)}</span><button class="btn btn-sm btn-ghost a-danger" data-biz="revoke" data-venue="${venue}" data-email="${esc(p.email)}">Odebrat</button></li>`).join('') || '<li class="muted">Zatím nikdo.</li>'}</ul>`);
  }

  async function run(button, job, done) {
    if (button) button.disabled = true;
    try {
      const { error } = (await job()) || {};
      if (error) throw error;
      closeModal(); toast(done); reload('biz');
    } catch (e) { toast(esc(e.message || 'Nepodařilo se to.')); if (button) button.disabled = false; }
  }
  document.addEventListener('click', (ev) => {
    const tab = ev.target.closest('[data-a="biz-filter"]');
    if (tab) { filter = tab.dataset.k; ctx.draw(); return; }
    const b = ev.target.closest('[data-biz]');
    if (!b || !st.biz) return;
    const act = b.dataset.biz, id = Number(b.dataset.id), venue = b.dataset.venue;
    if (act === 'ad') adModal(st.biz.ads.find((a) => a.id === id));
    else if (act === 'new') newAdModal();
    else if (act === 'prices') pricesModal();
    else if (act === 'info') infoModal(venue);
    else if (act === 'access') accessModal(venue);
    else if (act === 'paid') run(b, () => sb.rpc('ads_review', { p_id: id, p_decision: 'paid', p_paid: b.dataset.paid === 'true' }), 'Uloženo.');
    else if (act === 'stop') { if (confirm('Zastavit reklamu? Znovu spustit nepůjde.')) run(b, () => sb.rpc('partner_stop_ad', { p_id: id }), 'Zastaveno.'); }
    else if (act === 'revoke') { if (confirm('Odebrat přístup?')) run(b, () => sb.rpc('ads_access', { p_email: b.dataset.email, p_venue: venue, p_grant: false }), 'Přístup odebrán.'); }
  });
  document.addEventListener('input', (ev) => {
    if (!ev.target.matches('.a-biz-search')) return;
    query = ev.target.value; const at = ev.target.selectionStart; ctx.draw();
    const box = document.querySelector('.a-biz-search'); box?.focus(); box?.setSelectionRange(at, at);
  });
  document.addEventListener('submit', (ev) => {
    const f = ev.target, kind = f.dataset?.bizForm;
    if (!kind) return;
    ev.preventDefault();
    const fd = new FormData(f), button = ev.submitter;
    if (kind === 'review') {
      const decision = ev.submitter?.value || 'approved', price = fd.get('price');
      run(button, () => sb.rpc('ads_review', { p_id: Number(f.dataset.id), p_decision: decision, p_price: price === '' ? null : Number(price), p_note: fd.get('note') }), decision === 'approved' ? 'Schváleno.' : 'Zamítnuto.');
    } else if (kind === 'ad') {
      const placements = fd.getAll('placements');
      if (!placements.length) { toast('Vyber aspoň jedno místo.'); return; }
      run(button, async () => {
        const venue = fd.get('venue');
        const ad = { title: fd.get('title'), body: fd.get('body'), url: String(fd.get('url')).trim(), starts: fd.get('starts'), days: Number(fd.get('days')), placements };
        if (fd.get('file')?.size) ad.image_url = await V.upload(sb, venue, fd.get('file'));
        return sb.rpc('partner_save_ad', { p_venue: venue, p_ad: ad });
      }, 'Reklama vytvořena.');
    } else if (kind === 'prices') run(button, () => sb.rpc('admin_set_content', { p_key: 'ads_prices', p_value: { week: Number(fd.get('week')) || 0, month: Number(fd.get('month')) || 0 } }), 'Ceník uložen.');
    else if (kind === 'access') run(button, () => sb.rpc('ads_access', { p_email: fd.get('email'), p_venue: f.dataset.venue, p_grant: true }), 'Přístup přidán.');
    else if (kind === 'info') run(button, async () => {
      const venue = f.dataset.venue, value = {};
      for (const [k, v] of fd.entries()) if (!['file', 'remove_photo'].includes(k)) value[k] = String(v).trim();
      if (fd.get('remove_photo')) value.photo = '';
      if (fd.get('file')?.size) value.photo = await V.upload(sb, venue, fd.get('file'));
      return sb.rpc('partner_save_info', { p_venue: venue, p_value: value });
    }, 'Uloženo, na webu po obnovení.');
  });
  return { adsView, venuesView, load: ready };
};
