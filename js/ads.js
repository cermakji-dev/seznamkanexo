/* Queero Ads: reklamy podniků. Vyplní každé místo [data-ad-slot], vždy s označením „Reklama“. */
window.QueeroAds = (() => {
  'use strict';
  const esc = (x) => String(x ?? '').replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);
  let sb = null, owner;
  const cache = new Map(), seen = new Set(), filled = new WeakSet();
  const card = (ad) => `<a class="q-ad" href="${esc(ad.url)}" target="_blank" rel="noopener sponsored" data-ad="${Number(ad.id)}">${ad.image_url ? `<img src="${esc(ad.image_url)}" alt="" loading="lazy">` : ''}<span><small>Reklama</small><b>${esc(ad.title)}</b>${ad.body ? `<em>${esc(ad.body)}</em>` : ''}</span></a>`;
  const hit = (id, kind) => { Promise.resolve(sb?.rpc('ads_hit', { p_id: id, p_kind: kind })).catch(() => {}); };
  async function fill(slot) {
    if (!sb || filled.has(slot)) return;
    filled.add(slot);
    const place = slot.dataset.adSlot;
    let entry = cache.get(place);
    if (!entry || Date.now() - entry.at > 300000) {
      // Jedna reklama na místo vydrží pět minut, ať se při překreslení nestřídají.
      entry = { at: Date.now(), ad: Promise.resolve(sb.rpc('ads_public', { p_place: place })).then((r) => { const list = Array.isArray(r?.data) ? r.data : []; return list[Math.floor(Math.random() * list.length)] || null; }).catch(() => null) };
      cache.set(place, entry);
    }
    const ad = await entry.ad;
    if (!ad || !slot.isConnected) return;
    slot.innerHTML = card(ad);
    const key = `${place}:${ad.id}`;
    if (!seen.has(key)) { seen.add(key); hit(ad.id, 'view'); }
  }
  // Na stránce Místa se ukazují všechny běžící reklamy najednou.
  async function fillList(box) {
    if (!sb || filled.has(box)) return;
    filled.add(box);
    const r = await Promise.resolve(sb.rpc('ads_public', { p_place: box.dataset.adList })).catch(() => null);
    const list = Array.isArray(r?.data) ? r.data : [];
    if (!list.length || !box.isConnected) return;
    box.innerHTML = list.map(card).join('');
    for (const ad of list) {
      const key = `list:${ad.id}`;
      if (!seen.has(key)) { seen.add(key); hit(ad.id, 'view'); }
    }
  }
  const scan = () => { document.querySelectorAll('[data-ad-slot]').forEach(fill); document.querySelectorAll('[data-ad-list]').forEach(fillList); };
  new MutationObserver(scan).observe(document.documentElement, { childList: true, subtree: true });
  document.addEventListener('click', (ev) => { const a = ev.target.closest?.('a[data-ad]'); if (a) hit(Number(a.dataset.ad), 'click'); });
  // Při přihlášení nebo odhlášení se reklamy načtou znovu (Ad-Free).
  function use(client, user = null) {
    if (client === sb && user === owner) return;
    sb = client; owner = user; cache.clear();
    document.querySelectorAll('[data-ad-slot], [data-ad-list]').forEach((slot) => { filled.delete(slot); slot.innerHTML = ''; });
    scan();
  }
  return { use, card };
})();
