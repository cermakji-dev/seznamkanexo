/* Queero Seznamka — druhá část skriptů: profil, nastavení, registrace, Momentky, hlasové zprávy a okna.
   Okolí je nepotřebuje, proto se stahují až po něm (loadMore v js/dating.js). Co odsud volá dating.js, vrací
   return na konci; co odsud potřebujeme z dating.js, předává objekt core. */
window.QueeroMore = (core) => {
  const {
    $, CHAT_TONES, I, KM_STEPS, LOOKING, MOODS, OPT, REASONS, agePicker, ago, avatar, chatTone, chips, closeModal,
    discoveryChoice, distanceSlider, draw, drawChatBody, emptyFilters, errText, esc, experienceRpc, hubCanPost,
    hubRows, isPlus, legalLink, loadScript, loadConvos, loadExperience, loadInterest, lookingChecks, modal, moodLabel,
    moodLeft, openChat, people, person, pick, profileScore, preferredGenders, processImage, requestSensitiveConsent, resetGrid,
    saveDraft, saveFilters, sec, slider2, social, soundPreviewMarkup, st, syncComposer, toast, uid, validAge,
    voicePlayer, voiceTime,
  } = core;

  const INTERESTS = ['Hudba', 'Party', 'Tanec', 'Fitness', 'Běh', 'Cyklistika', 'Lezení', 'Jóga', 'Plavání', 'Cestování', 'Příroda', 'Film', 'Seriály', 'Divadlo', 'Umění', 'Design', 'Móda', 'Fotografie', 'Knihy', 'Gaming', 'Technologie', 'Věda', 'Vaření', 'Káva', 'Pivo', 'Víno', 'Zvířata', 'Drag', 'Jazyky', 'Architektura'];
  const LANGS = ['Čeština', 'Slovenština', 'Angličtina', 'Němčina', 'Polština', 'Ukrajinština', 'Ruština', 'Francouzština', 'Španělština', 'Italština'];
  // Orientační středy měst a pražských čtvrtí, nikoli poloha uživatele.
  const CITIES = [
    ['Praha',50.0833,14.4167], ['Brno',49.1951,16.6068], ['Ostrava',49.8209,18.2625],
    ['Plzeň',49.7384,13.3736], ['Liberec',50.7663,15.0543], ['Olomouc',49.5938,17.2509],
    ['České Budějovice',48.9747,14.4743], ['Hradec Králové',50.2092,15.8328],
    ['Ústí nad Labem',50.6607,14.0323], ['Pardubice',50.0343,15.7812],
    ['Zlín',49.2247,17.6628], ['Jihlava',49.3961,15.5912], ['Karlovy Vary',50.2319,12.8712],
    ['Kladno',50.1473,14.1029], ['Mladá Boleslav',50.4134,14.9044], ['Tábor',49.4144,14.6578],
    ['Děčín',50.7726,14.2128], ['Teplice',50.6404,13.8245], ['Most',50.5030,13.6362],
    ['Opava',49.9387,17.9026], ['Frýdek-Místek',49.6819,18.3673], ['Jablonec nad Nisou',50.7243,15.1711],
    ['Přerov',49.4555,17.4509], ['Prostějov',49.4724,17.1118], ['Znojmo',48.8555,16.0488],
    ['Třebíč',49.2148,15.8817], ['Písek',49.3088,14.1475], ['Chomutov',50.4605,13.4178],
    ['Cheb',50.0796,12.3739], ['Kutná Hora',49.9484,15.2682], ['Kolín',50.0281,15.2006],
    ['Benešov',49.7816,14.6869], ['Kralupy nad Vltavou',50.2416,14.3115], ['Roztoky',50.1584,14.3976]
  ];
  const DISTRICTS = [
    ['Staré Město', 50.0875, 14.4213], ['Nové Město', 50.0785, 14.4250], ['Malá Strana', 50.0880, 14.4040], ['Vinohrady', 50.0755, 14.4475],
    ['Žižkov', 50.0840, 14.4510], ['Karlín', 50.0925, 14.4510], ['Holešovice', 50.1030, 14.4380], ['Letná', 50.0990, 14.4230],
    ['Smíchov', 50.0700, 14.4030], ['Dejvice', 50.1010, 14.3920], ['Vršovice', 50.0700, 14.4600], ['Nusle', 50.0620, 14.4370],
    ['Libeň', 50.1050, 14.4750], ['Pankrác', 50.0520, 14.4380], ['Chodov', 50.0310, 14.4910], ['Stodůlky', 50.0460, 14.3320],
  ];
  const RULES = [
    ['Jen 18+', 'Queero je pro dospělé. Profil, který vypadá na nezletilého, hned nahlas.'],
    ['Souhlas je základ', 'Ne znamená ne, i v chatu. Nevyžádané intimní fotky posílej jen tomu, kdo o ně stojí.'],
    ['Respekt', 'Bez rasismu, body shamingu a urážek kvůli HIV statusu, věku nebo vzhledu. „Žádní…“ do profilu nepatří.'],
    ['Pravdivý profil', 'Vlastní fotky a skutečný věk. Cizí fotky, prodej a reklama vedou ke smazání účtu.'],
    ['Bezpečné setkání', 'Poprvé se potkej na veřejném místě a řekni kamarádovi, kde budeš. Polohu sdílej, až když chceš.'],
    ['Bez placeného sexu a drog', 'Nabídky sexu za peníze, escort a prodej drog jsou zakázané a vedou ke smazání účtu.'],
  ];
  const CONSENT_TEXT = () => `Souhlasím se zpracováním citlivých údajů: moje preference a další údaje mohou vypovídat o mé sexuální orientaci. Zdravotní údaje (třeba HIV status) vyplňuji dobrovolně. Podrobnosti v ${legalLink('privacy', 'Zásadách ochrany osobních údajů')}. Souhlas můžu kdykoli odvolat smazáním účtu.`;
  function moodModal() {
    if(!st.socialReady) return;
    const selected=moodLabel(st.ownMood)?st.ownMood.mood:null;
    modal('<div class="d-mood-dialog d-mood-now"><h2>Na co máš teď náladu?</h2><p class="muted">Ostatní to uvidí na tvém profilu. Po hodině zmizí sama.</p>' +
      (st.me?.incognito ? '<p class="notice">V inkognitu není tvoje nálada viditelná.</p>' : '') +
      (selected ? '<p class="d-mood-current"><span>'+MOODS[selected][0]+' <b>'+MOODS[selected][1]+'</b><small>'+moodLeft(st.ownMood)+'</small></span><button class="btn btn-grad btn-sm" data-d="mood-set" data-k="'+selected+'" '+(st.me?.incognito?'disabled':'')+'>Další hodinu</button></p>' : '') +
      '<div class="d-mood-options">'+Object.entries(MOODS).map(([k,[emoji,label]])=>'<button class="d-mood-option '+(selected===k?'on':'')+'" data-d="mood-set" data-k="'+k+'" aria-pressed="'+(selected===k)+'" '+(st.me?.incognito?'disabled':'')+'><span class="d-mood-icon" aria-hidden="true">'+emoji+'</span><span class="d-mood-label">'+label+'</span></button>').join('')+'</div>'+(selected?'<button class="link d-mood-clear" data-d="mood-set" data-k="">'+I('eyeOff')+' Skrýt moji náladu</button>':'')+'</div>', 'modal-mood');
  }
  function hubHeartMarkup(r) {
    if(typeof r.heart_count!=='number') return '';
    const count=Math.max(0,Number(r.heart_count)||0), liked=!!r.hearted, own=r.author===uid();
    if(own) return '<span class="hub-heart hub-heart-count" aria-label="'+count+' reakcí">'+I('heart')+'<span>'+count+'</span></span>';
    return '<button type="button" class="hub-heart '+(liked?'on':'')+'" data-d="hub-heart" data-id="'+esc(r.id)+'" aria-label="To se mi líbí" aria-pressed="'+liked+'" '+((!hubCanPost()&&!liked)||st.hub.heartsPending.has(r.id)?'disabled':'')+'>'+I('heart')+'<span>'+count+'</span></button>';
  }
  function hubCard(r) {
    const own=r.author===uid(), person={id:r.author,display_name:r.display_name,photos:r.photos};
    const heading=own?'Ty':esc(r.display_name);
    const action=own ? '<button type="button" class="link hub-delete" data-d="hub-delete" data-id="'+esc(r.id)+'">Smazat</button>' :
      '<button type="button" class="link" data-d="hub-report" data-id="'+esc(r.id)+'">Nahlásit</button>';
    const user='<button type="button" class="hub-person" data-d="open-profile" data-id="'+esc(r.author)+'">'+avatar(person,'d-av-round')+'<span><b>'+heading+'</b><small>'+esc(ago(r.created_at)==='online'?'právě teď':ago(r.created_at))+'</small></span></button>';
    const content=r.body?'<p class="hub-body">'+esc(r.body)+'</p>':'';
    const photo=r.has_image?'<div class="hub-photo" data-hub-photo="'+esc(r.id)+'"><span class="muted small">Načítám fotku…</span></div>':'';
    return '<article class="hub-card"><header>'+user+action+'</header>'+content+photo+
      '<footer class="hub-card-footer">'+hubHeartMarkup(r)+(core.experience.ready?'<button class="btn btn-ghost btn-sm" data-d="moment-view" title="Autor uvidí zobrazení" data-id="'+esc(r.id)+'">Prohlédnout</button>':'')+(r.restricted?'<span class="muted small">Vybrané účty</span>':'')+(own?'':'<button type="button" class="btn btn-ghost hub-contact" data-d="chat" data-id="'+esc(r.author)+'">'+I('chat')+' Napsat soukromě</button>')+'</footer></article>';
  }
  function hubFeedMarkup() {
    const h=st.hub,rows=hubRows();
    if(h.rows===null) return h.error?'<div class="hub-empty"><p>Momentky se nepodařilo načíst.</p><button class="btn btn-ghost" data-d="hub-refresh">Zkusit znovu</button></div>':'<div class="d-loading" role="status"><span class="spin"></span></div>';
    if(!rows.length) return '<div class="hub-empty">'+I('image')+'<h3>Zatím žádné momentky</h3><p>Poděl se o malou radost ze svého dne.</p>'+(hubCanPost()&&core.experience.flags.moments?'<button type="button" class="btn btn-grad" data-d="hub-new">'+I('plus')+' Přidat první momentku</button>':'')+'</div>';
    return rows.map(hubCard).join('');
  }
  function hubActions() {
    return '<div class="hub-intro-actions">'+
      (hubCanPost()&&core.experience.flags.moments?'<button type="button" class="btn btn-ghost" data-d="hub-new" aria-label="Přidat momentku">'+I('plus')+' Přidat</button>':'')+
      '<button type="button" class="icon-btn" data-d="hub-refresh" title="Obnovit momentky" aria-label="Obnovit momentky">'+I('refresh')+'</button></div>';
  }
  function hubView() {
    return '<div class="hub-shell">'+
      '<div class="btn-row d-hub-links"><a class="btn btn-ghost btn-sm" href="../#komunita">Akce a Pride</a><a class="btn btn-ghost btn-sm" href="../#komunita?sekce=mista">Kam zajít</a><a class="btn btn-ghost btn-sm" href="../#komunita?sekce=zdravi">Zdraví</a><a class="btn btn-ghost btn-sm" href="../#komunita?sekce=novinky">Newsletter</a></div>'+
      (!hubCanPost()?'<p class="notice">Přispívat a reagovat můžeš s viditelným profilem.</p>':'')+
      '<div id="communityFeed" class="hub-feed">'+hubFeedMarkup()+'</div></div>';
  }
  function hubLoadPhotos() {
    const h=st.hub,owner=uid(),seq=h.seq,feed=$('#communityFeed');
    if(!feed || st.view!=='community') return;
    h.observer?.disconnect(); h.observer=null;
    const active=new Set(hubRows().filter(r=>r.has_image).map(r=>r.id));
    for(const [id,url] of h.photos) if(!active.has(id)){URL.revokeObjectURL(url);h.photos.delete(id);}
    async function load(node) {
      const id=node.dataset.hubPhoto;
      if(h.photos.has(id)) { show(node,h.photos.get(id)); return; }
      if(h.pending.has(id)) return;
      h.pending.add(id);
      try {
        const {data,error}=await core.sb.rpc('nexo_community_photo',{p_id:id});
        if(error||!data) throw new Error('Fotka není dostupná');
        if(owner!==uid()||st.hub!==h||seq!==h.seq||st.view!=='community'||!hubRows().some(r=>r.id===id)) return;
        const raw=atob(data),bytes=Uint8Array.from(raw,c=>c.charCodeAt(0)),url=URL.createObjectURL(new Blob([bytes],{type:'image/jpeg'}));
        h.photos.set(id,url);
        const current=[...document.querySelectorAll('[data-hub-photo]')].find(n=>n.dataset.hubPhoto===id);
        if(current) show(current,url);
      } catch { if(node.isConnected) node.textContent='Fotka není dostupná.'; }
      finally {h.pending.delete(id);}
    }
    function show(node,url){if(node.querySelector('img')) return; const img=document.createElement('img');img.decoding='sync';img.src=url;img.alt='Fotografie z momentky';img.draggable=false;node.replaceChildren(img);}
    const nodes=feed.querySelectorAll('[data-hub-photo]');
    nodes.forEach(n=>{const url=h.photos.get(n.dataset.hubPhoto);if(url)show(n,url);});
    if(typeof IntersectionObserver==='undefined'){nodes.forEach(load);return;}
    h.observer=new IntersectionObserver(entries=>entries.forEach(e=>{if(e.isIntersecting){h.observer?.unobserve(e.target);load(e.target);}}),{rootMargin:'250px'});
    nodes.forEach(n=>h.observer.observe(n));
  }
  function hubPaint() {
    const feed=$('#communityFeed'); if(!feed||st.view!=='community') return;
    feed.innerHTML=hubFeedMarkup();
    hubLoadPhotos();
  }
  async function hubFetch(force=false) {
    const h=st.hub,owner=uid(),seq=h.seq,revision=h.heartRevision;
    if(!owner||!st.me||st.view!=='community'||h.loading||h.heartsPending.size) return;
    h.loading=true;
    try {
      const {data,error}=await core.sb.rpc('nexo_community_feed',{p_kind:'moment',p_category:''});
      if(owner!==uid()||st.hub!==h||seq!==h.seq||revision!==h.heartRevision) return;
      if(error) throw error;
      const next=Array.isArray(data)?data:[],changed=JSON.stringify(h.rows)!==JSON.stringify(next)||h.error;
      h.rows=next;h.error=false;
      if(changed||force) hubPaint();
    } catch { if(owner===uid()&&st.hub===h&&seq===h.seq){h.error=true;if(!h.rows)hubPaint();} }
    finally {if(st.hub===h&&seq===h.seq)h.loading=false;}
  }
  function updateHubHeart(id) {
    const r=hubRows().find(x=>x.id===id);
    if(!r)return;
    for(const button of [...document.querySelectorAll('[data-d="hub-heart"]')].filter(x=>x.dataset.id===id)){
    button.classList.toggle('on',!!r.hearted); button.setAttribute('aria-pressed',String(!!r.hearted));
    button.disabled=st.hub.heartsPending.has(id)||(!hubCanPost()&&!r.hearted);
    button.querySelector('span').textContent=String(Math.max(0,Number(r.heart_count)||0));
    }
  }
  async function hubReact(id) {
    const h=st.hub,owner=uid(),r=hubRows().find(x=>x.id===id);
    if(!owner||!r||r.author===owner||typeof r.heart_count!=='number'||h.heartsPending.has(id)||(!hubCanPost()&&!r.hearted))return;
    const prev={hearted:!!r.hearted,heart_count:r.heart_count},liked=!prev.hearted;
    if(liked)window.NexoMobile?.buzz(12);h.heartsPending.add(id);h.heartRevision++;r.hearted=liked;r.heart_count=Math.max(0,prev.heart_count+(liked?1:-1));updateHubHeart(id);
    try {
      const {data,error}=await core.sb.rpc('nexo_moment_heart',{p_id:id,p_liked:liked});
      if(owner!==uid()||st.hub!==h)return;
      if(error||typeof data?.heart_count!=='number')throw error||new Error('Reakci se nepodařilo uložit.');
      Object.assign(r,{hearted:!!data.hearted,heart_count:data.heart_count});
    }catch(error){if(owner===uid()&&st.hub===h){Object.assign(r,prev);toast(esc(errText(error)));}}
    finally{if(owner===uid()&&st.hub===h){h.heartsPending.delete(id);h.heartRevision++;updateHubHeart(id);if(h.rows===null)hubFetch();}}
  }
  function hubNew() {
    if(!hubCanPost()||!core.experience.flags.moments) return;
    modal('<form id="dHubNew" class="d-form"><h2>Nová momentka</h2><p class="muted">Momentka bude viditelná 24 hodin.</p>'+
      '<label class="field"><span>Jak se dnes máš?</span><textarea name="body" rows="4" maxlength="1000" placeholder="Třeba malá radost ze dne…"></textarea></label>'+
      '<label class="field"><span>Fotografie (nepovinná)</span><input type="file" name="photo" accept="image/*" data-d="hub-photo-preview"><img class="hub-preview" hidden alt="Náhled fotografie"></label>'+
      (core.experience.ready&&st.convos?.length?'<details><summary>Viditelnost momentky</summary><label class="check"><input type="radio" name="audience_mode" value="public" checked> Všichni oprávnění členové</label><label class="check"><input type="radio" name="audience_mode" value="selected"> Jen vybrané konverzace</label><div class="qx-audience">'+st.convos.slice(0,50).map(c=>'<label class="check"><input type="checkbox" name="audience" value="'+esc(c.other)+'"> '+esc(c.display_name)+'</label>').join('')+'</div></details>':'')+
      '<button class="btn btn-grad btn-block">Zveřejnit</button></form>','modal-hub');
  }
  async function hubPublish(form,fd) {
    const h=st.hub,owner=uid(),seq=h.seq;
    if(!hubCanPost()||h.posting) return;
    h.posting=true; const btn=form.querySelector('button:last-child');if(btn)btn.disabled=true;
    try{
      let image=null;
      const file=fd.get('photo');
      if(file?.size){
        if(file.size>20*1024*1024)throw new Error('Fotka může mít nejvýše 20 MB.');
        let blob=await processImage(file,1000); if(blob.size>600000)blob=await processImage(file,700);
        if(blob.size>600000)throw new Error('Fotku se nepodařilo dostatečně zmenšit.');
        const bytes=new Uint8Array(await blob.arrayBuffer());let raw='';
        for(let i=0;i<bytes.length;i+=8192)raw+=String.fromCharCode(...bytes.subarray(i,i+8192)); image=btoa(raw);
      }
      if(owner!==uid()||st.hub!==h) return;
      const picked=fd.getAll('audience'), selected=fd.get('audience_mode')==='selected';
      if(selected&&!picked.length)throw new Error('Vyber alespoň jednu konverzaci.');
      const audience=selected?picked:null;
      const {error}=core.experience.ready?await core.sb.rpc('queero_publish_moment',{p_body:String(fd.get('body')||''),p_image:image,p_audience:audience}):await core.sb.rpc('nexo_community_publish',{p_kind:'moment',p_category:'',p_body:String(fd.get('body')||''),p_place:'',p_starts_at:null,p_image:image});
      if(owner!==uid()||st.hub!==h)return;
      if(error)throw error;
      if(form.isConnected){closeModal();toast('Momentka zveřejněna.');}
      if(seq===h.seq){h.seq++;h.loading=false;h.pending=new Set();await hubFetch(true);}
    }catch(error){if(owner===uid()&&st.hub===h)toast(esc(errText(error)));}
    finally{if(st.hub===h){h.posting=false;if(btn?.isConnected)btn.disabled=false;}}
  }
  function hubReport(id) {
    modal('<form id="dHubReport" class="d-form" data-id="'+esc(id)+'"><h2>Nahlásit příspěvek</h2><label class="field"><span>Důvod</span><select name="reason">'+Object.entries(REASONS).map(([k,l])=>'<option value="'+k+'">'+l+'</option>').join('')+'</select></label><label class="field"><span>Podrobnosti</span><textarea name="details" maxlength="600" rows="3"></textarea></label><button class="btn btn-grad btn-block">Odeslat hlášení</button></form>');
  }
  async function hubDelete(el,id) {
    if(!el.dataset.confirm){el.dataset.confirm='1';el.textContent='Opravdu smazat?';return;}
    const h=st.hub,owner=uid();el.disabled=true;
    try {const {data,error}=await core.sb.rpc('nexo_community_delete',{p_id:id});if(owner!==uid()||st.hub!==h)return;if(error||!data)throw error||new Error('Příspěvek není dostupný.');h.rows=(h.rows||[]).filter(r=>r.id!==id);h.seq++;h.loading=false;hubPaint();hubFetch();}
    catch(error){if(owner===uid())toast(esc(errText(error)));}finally{el.disabled=false;}
  }
  // Keep the native select as the submitted field and no-JS fallback.
  function profilePick(label,name,cat,val){
    const choices=OPT[cat], selected=Object.hasOwn(choices,val)?choices[val]:'Neuvedeno';
    const native=pick(name,cat,val).replace('<select ',`<select id="dNative-${name}" aria-labelledby="dLabel-${name}" `);
    return `<div class="field d-choice-field"><label id="dLabel-${name}" for="dNative-${name}">${esc(label)}</label>${native}<button class="d-choice-trigger" type="button" role="combobox" aria-haspopup="listbox" aria-expanded="false" aria-labelledby="dLabel-${name} dValue-${name}"><span id="dValue-${name}" class="d-choice-value">${esc(selected)}</span><svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button></div>`;
  }
  function onboardingView() {
    const ob = st.ob || (st.ob = { step: 1, name: '', age_years: null, bio: '', looking: ['date'], position: '', tribes: [], files: [], previews: [] });

    const steps = ['O tobě', 'Fotky', 'Co hledáš'];
    const head = `<ol class="d-steps">${steps.map((t, i) => `<li class="${ob.step === i + 1 ? 'on' : ob.step > i + 1 ? 'done' : ''}"><span>${ob.step > i + 1 ? I('check') : i + 1}</span>${t}</li>`).join('')}</ol>`;
    let body = '';
    if (ob.step === 1) body = `
      <h2>Vítej v Queero</h2>
      <p class="muted small">Profil zabere dvě minuty. Ukládáme jen věk v celých letech.</p>
      <label class="field"><span>Přezdívka</span><input name="name" required maxlength="30" value="${esc(ob.name)}" autocomplete="nickname" /></label>
      ${agePicker(ob.age_years)}
      <div class="d-rules-mini"><b>${I('shield')} Pravidla komunity</b><ul>${RULES.map(([h]) => `<li>${h}</li>`).join('')}</ul><button type="button" class="link small" data-d="rules-ob">Přečíst celá pravidla</button></div>
      <label class="check"><input type="checkbox" name="rules" required ${ob.rules ? 'checked' : ''} /> <span>Je mi 18 nebo víc a souhlasím s ${legalLink('rules', 'Pravidly komunity')}</span></label>
      <label class="check d-consent"><input type="checkbox" name="consent" required ${ob.consent ? 'checked' : ''} /> <span>${CONSENT_TEXT()}</span></label>`;
    if (ob.step === 2) body = `
      <h2>Ukaž se</h2>
      <p class="muted small">Přidej fotku, na které se cítíš dobře. Hlavní fotka by měla ukazovat tvůj obličej. Z fotek před nahráním odstraníme polohu.</p>
      <div class="d-photos d-ob-photos">${Array.from({ length: 6 }, (_, i) => ob.previews[i]
        ? `<div class="d-photo"><img src="${ob.previews[i]}" alt="" />${i === 0 ? '<span class="tag">Hlavní</span>' : ''}<button type="button" class="d-ph-del" data-d="ob-photo-del" data-i="${i}" aria-label="Odebrat">${I('x')}</button></div>`
        : `<label class="d-photo d-photo-add ${i === ob.previews.length ? 'next' : ''}">${I('plus')}${i === ob.previews.length ? '<span>Přidat</span>' : ''}<input type="file" accept="image/*" multiple data-d="ob-photo" hidden /></label>`).join('')}</div>
      <label class="field"><span>O mně <small class="muted">(nepovinné)</small></span><textarea name="bio" maxlength="500" rows="3" placeholder="Co tě baví, co hledáš, na co se tě můžou zeptat…">${esc(ob.bio)}</textarea></label>`;
    if (ob.step === 3) body = `
      <h2>Co hledáš</h2>
      <label class="field"><span>Moje identita <small class="muted">(nepovinné, veřejné)</small></span>${pick('gender','gender',ob.gender)}</label>
      ${discoveryChoice(ob.discover_gender)}
      <div class="field"><span>Hledám</span>${chips('looking', LOOKING, ob.looking)}</div>
      <label class="field"><span>Pozice <small class="muted">(nepovinné)</small></span>${pick('position', 'position', ob.position)}</label>
      <div class="field"><span>Kmeny <small class="muted">(nepovinné)</small></span>${chips('tribes', OPT.tribes, ob.tribes)}</div>
      <p class="d-ob-loc">${I('pin')}<span>Po dokončení se tě prohlížeč zeptá na polohu. Ostatní uvidí jen vzdálenost, nikdy místo, kde jsi.</span></p>`;
    return `<div class="d-auth d-ob"><form id="dOnboard" class="d-auth-card glass d-form" data-step="${ob.step}">
      ${head}${body}
      ${legalLink('operator', 'Kontaktovat podporu')}
      <div class="d-ob-actions">
        ${ob.step > 1 ? `<button type="button" class="btn btn-ghost" data-d="ob-back">Zpět</button>` : `<button type="button" class="link" data-d="logout">Odhlásit</button>`}
        <button class="btn btn-grad" ${st.busy ? 'disabled' : ''}>${st.busy ? 'Ukládám…' : ob.step === 3 ? 'Hotovo, ukaž mi okolí' : ob.step === 2 && !ob.previews.length ? 'Přeskočit' : 'Pokračovat'}</button>
      </div>
    </form></div>`;
  }
  function obCollect(f) {
    const ob = st.ob, fd = new FormData(f);
    if (ob.step === 1) { ob.name = String(fd.get('name') || '').trim(); ob.age_years = validAge(fd.get('age_years')) ? Number(fd.get('age_years')) : null; ob.rules = !!fd.get('rules'); ob.consent = !!fd.get('consent'); }
    if (ob.step === 2) ob.bio = String(fd.get('bio') || '').trim();
    if (ob.step === 3) { ob.gender = fd.get('gender') || null; ob.discover_gender = fd.get('discover_gender') || 'any'; ob.looking = fd.getAll('looking'); ob.position = fd.get('position') || ''; ob.tribes = fd.getAll('tribes'); }
  }
  function exploreModal() {
    modal(`<div class="d-explore"><h2>${I('compass')} Vyber lokalitu</h2>
      <p class="muted small">Uvidíš, kdo je kolem vybraného místa, třeba než tam večer vyrazíš. Tvoje poloha pro ostatní zůstává stejná.</p>
      <div class="d-explore-list">
        <button class="d-explore-me ${st.explore ? '' : 'on'}" data-d="explore-set" data-i="-1">${I('pin')} Moje poloha</button>
        <button class="d-explore-me ${st.explore?.nationwide ? 'on' : ''}" data-d="explore-set" data-i="-2">${I('compass')} Celá Česká republika</button>
        <h3 class="d-place-heading">Města</h3>
        ${CITIES.map(([n], i) => `<button class="${st.explore?.name === n ? 'on' : ''}" data-d="explore-set" data-city="1" data-i="${i}">${esc(n)}</button>`).join('')}
        <h3 class="d-place-heading">Pražské čtvrti</h3>
        ${DISTRICTS.map(([n], i) => `<button class="${st.explore?.name === n ? 'on' : ''}" data-d="explore-set" data-i="${i}">${esc(n)}</button>`).join('')}
      </div></div>`, 'modal-explore');
  }
  function filtersModal() {
    const f = st.filters;
    modal(`<form id="dFilters" class="d-form d-filters-form"><h2>${I('filter')} Filtry</h2>
      ${presetMarkup()}
      ${isPlus()?'<label class="check"><input type="checkbox" name="qShared" '+(st.filters.qShared?'checked':'')+'> Queero+ · pouze společné zájmy</label>':''}
      <div class="d-sliders">
        ${slider2('Věk', 'age', 18, 99, f.min_age, f.max_age, '')}
        ${distanceSlider()}
        ${slider2('Výška', 'height', 150, 210, f.min_height ?? 150, f.max_height ?? 210, ' cm')}
        ${slider2('Váha', 'weight', 45, 140, f.min_weight ?? 45, f.max_weight ?? 140, ' kg')}
      </div>
      <div class="d-chipset"><label class="d-chk"><input type="checkbox" name="online" ${f.online ? 'checked' : ''} /><span>Jen online</span></label><label class="d-chk"><input type="checkbox" name="has_photo" ${f.has_photo ? 'checked' : ''} /><span>Jen s fotkou</span></label><label class="d-chk"><input type="checkbox" name="verified" ${f.verified ? 'checked' : ''} /><span>Jen ověření</span></label><label class="d-chk"><input type="checkbox" name="favorites" ${f.favorites ? 'checked' : ''} /><span>Jen oblíbení</span></label></div>
      ${sec('Hledá', chips('looking', OPT.looking, f.looking))}
      ${sec('Pozice', chips('positions', OPT.position, f.positions))}
      ${sec('Kmeny', chips('tribes', OPT.tribes, f.tribes))}
      ${sec('Postava', chips('body_types', OPT.body_type, f.body_types), false)}
      ${sec('Vztah', chips('relationship', OPT.relationship, f.relationship), false)}
      ${sec('Kde se setkat', chips('meet_at', OPT.meet_at, f.meet_at), false)}
      ${sec('NSFW fotky', chips('nsfw', OPT.nsfw, f.nsfw), false)}
      ${sec('Identita', (preferredGenders[st.me?.discover_gender] ? '<p class="muted small">Výběr vychází z volby „Koho chceš poznat?“ v profilu.</p>' : '') + chips('gender', Object.fromEntries(Object.entries(OPT.gender).filter(([g]) => !preferredGenders[st.me?.discover_gender] || preferredGenders[st.me.discover_gender].includes(g))), f.gender), false)}
      <p class="muted small">V rámci jedné kategorie stačí shoda v jedné volbě. Profily, které údaj nevyplnily, se při aktivním filtru nezobrazí.</p>
      <div class="d-actions"><button type="button" class="btn btn-ghost" data-d="f-reset">Zrušit vše</button><button class="btn btn-grad">Zobrazit</button></div>
    </form>`, 'modal-filters');
  }
  function meView() {
    const m = st.me;
    const sc = profileScore();
    const t = st.meTab || 'profile';
    if (t === 'photos' && st.album === null) loadAlbum();
    const tabs = [['profile', 'Můj profil'], ['photos', 'Fotky'], ['settings', 'Nastavení']];
    let body = '';
    if (t === 'profile') body = meProfile();
    if (t === 'photos') body = mePhotos();
    if (t === 'settings') {body = meSettings();if(st.blocked.rows===null&&!st.blocked.loading&&!st.blocked.error)loadBlockedAccounts();}
    return `<div class="d-pro">
      <header class="d-pro-head">
        <button class="d-pro-av" data-d="open-profile" data-id="${uid()}" aria-label="Náhled profilu">${avatar({ ...m, id: uid() })}</button>
        <div class="d-pro-who">
          <h2>${esc(m.display_name)}${m.age_years ? `, ${m.age_years}` : ''} ${m.incognito ? `<span class="d-pro-flag">${I('eyeOff')} Inkognito</span>` : ''}</h2>
          <div class="d-pro-meter"><div class="d-meter" style="--p:${sc.pct}%"><i></i></div><span>${sc.pct === 100 ? 'Profil je kompletní' : `Vyplněno ${sc.pct} %`}</span></div>
          ${sc.pct < 100 ? `<p class="muted small">Doplň ${sc.missing.slice(0, 3).map(([l, sec]) => `<button class="link" data-d="goto-sec" data-k="${sec}">${l}</button>`).join(', ')}. Profil můžeš průběžně doplnit vlastním tempem.</p>` : ''}
        </div>
        <button class="btn btn-grad btn-sm d-pro-card" data-d="member-card">${I('qr')} Členská karta</button>
        <button class="btn btn-ghost btn-sm d-pro-preview" data-d="open-profile" data-id="${uid()}">${I('eye')} Jak mě vidí ostatní</button>
      </header>
      <div class="seg d-seg d-pro-tabs">${tabs.map(([k, l]) => `<button class="${t === k ? 'on' : ''}" data-d="me-tab" data-k="${k}">${l}</button>`).join('')}</div>
      ${body}
    </div>`;
  }
  // Knihovna na QR kód se stahuje na pozadí (prefetch v app/index.html) a spustí se, až je potřeba.
  const loadQr = () => window.qrcode ? Promise.resolve() : loadScript($('#qrLib')?.href || '').catch(() => {});
  async function memberCard() {
    const owner = uid();
    const [{ data, error }] = await Promise.all([core.sb.rpc('my_card'), loadQr()]);
    if (owner !== uid()) return;
    if (error || !data?.code || !window.qrcode) return toast('Kartu se nepodařilo načíst. Zkus to znovu.');
    const q = window.qrcode(0, 'M');
    q.addData(data.code); q.make();
    const n = q.getModuleCount();
    let d = '';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`;
    modal(`<div class="center d-member-card"><h2>Členská karta</h2>
      <svg viewBox="-3 -3 ${n + 6} ${n + 6}" width="240" height="240" shape-rendering="crispEdges" role="img" aria-label="Členský QR kód"><rect x="-3" y="-3" width="${n + 6}" height="${n + 6}" fill="#fff"/><path d="${d}" fill="#000"/></svg>
      <p><b>${esc(data.name)}</b><br>${data.plan === 'plus' ? 'Queero+' : data.plan === 'adfree' ? 'Ad-Free' : 'Free'}, člen č. ${String(data.member_no).padStart(6, '0')}</p>
      <p class="muted small">Ukaž kód u vstupu. Nikomu ho neposílej.</p></div>`);
  }
  function meProfile() {
    const m = st.me;
    const part = (id, title, hint, html) => `<section class="d-pro-sec" id="sec-${id}"><div class="d-pro-sec-h"><h3>${title}</h3>${hint ? `<p class="muted small">${hint}</p>` : ''}</div><div class="d-pro-sec-b">${html}</div></section>`;
    return `<form id="dProfile" class="d-form d-pro-form">
      ${part('basic', 'O tobě', 'Po narozeninách si tu můžeš věk aktualizovat.', `
        <div class="d-two"><label class="field"><span>Přezdívka</span><input name="name" required maxlength="30" value="${esc(m.display_name)}" /></label>
        ${agePicker(m.age_years)}</div>
        <label class="field"><span>O mně</span><textarea name="bio" maxlength="500" rows="4" placeholder="Co tě baví, co hledáš, na co se tě můžou zeptat…">${esc(m.bio)}</textarea></label>
        <div class="field"><span>Hledám</span>${lookingChecks(m.looking_for)}</div>
        ${discoveryChoice(m.discover_gender)}`)}
      ${part('body', 'Tělo a pozice', '', `
        <div class="d-four"><label class="field"><span>Výška (cm)</span><input name="height" type="number" min="120" max="230" value="${m.height_cm ?? ''}" /></label>
        <label class="field"><span>Váha (kg)</span><input name="weight" type="number" min="35" max="250" value="${m.weight_kg ?? ''}" /></label>
        ${profilePick('Postava', 'body_type', 'body_type', m.body_type)}
        ${profilePick('Pozice', 'position', 'position', m.position)}</div>`)}
      ${part('tribes', 'Kmeny', 'Jak se vidíš. Podle kmenů tě lidé najdou ve filtrech.', chips('tribes', OPT.tribes, m.tribes || []))}
      ${part('tags', 'Zájmy', 'Vyber, co tě baví. Lidi se pak mají na co zeptat.', chips('tags', [...new Set([...INTERESTS, ...(m.tags || [])])], m.tags || []))}
      ${part('meet', 'Vztah a setkání', '', `
        <div class="d-two">${profilePick('Vztah', 'relationship', 'relationship', m.relationship)}
        ${profilePick('NSFW fotky', 'nsfw', 'nsfw', m.nsfw)}</div>
        <div class="field"><span>Kde se setkat</span>${chips('meet_at', OPT.meet_at, m.meet_at || [])}</div>`)}
      ${part('id', 'Identita a jazyky', '', `
        <div class="d-two">${profilePick('Identita', 'gender', 'gender', m.gender)}
        <label class="field"><span>Zájmena</span><input name="pronouns" maxlength="20" placeholder="např. on/jeho" value="${esc(m.pronouns || '')}" /></label>
        ${profilePick('Kouření', 'smoking', 'smoking', m.smoking)}</div>
        <div class="field"><span>Jazyky</span>${chips('languages', LANGS, m.languages || [])}</div>`)}
      ${part('health', 'Zdraví', 'Nepovinné. Co vyplníš, uvidí ostatní v tvém profilu.', `
        <div class="d-two">${profilePick('HIV status', 'hiv_status', 'hiv_status', m.hiv_status)}
        <label class="field"><span>Poslední test</span><input name="last_tested" type="date" max="${new Date().toISOString().slice(0, 10)}" value="${m.last_tested || ''}" /></label></div>`)}
      <div class="d-pro-save"><span class="muted small" id="dSaveHint">Změny se uloží až tlačítkem.</span><button class="btn btn-grad">Uložit profil</button></div>
    </form>`;
  }
  function mePhotos() {
    const m = st.me;
    const slots = Array.from({ length: 6 }, (_, i) => m.photos[i]);
    const album = st.album || [];
    const shares = st.albumShares || [];
    return `<div class="d-pro-photos">
      <section class="d-pro-sec" id="sec-photos"><div class="d-pro-sec-h"><h3>Veřejné fotky <small class="muted">${m.photos.length} z 6</small></h3>
        <p class="muted small">Vidí je všichni. První fotka je hlavní, hvězdičkou nastavíš jinou. Polohu a údaje z fotoaparátu před nahráním mažeme.</p></div>
        <div class="d-photos d-pro-grid">
          ${slots.map((ph, i) => ph
            ? `<div class="d-photo"><img data-queero-photo="${esc(ph)}" data-thumb alt="" />${i === 0 ? '<span class="tag">Hlavní</span>' : `<button class="d-ph-main" data-d="photo-main" data-i="${i}" title="Nastavit jako hlavní" aria-label="Nastavit jako hlavní">${I('star')}</button>`}<button class="d-ph-del" data-d="photo-del" data-i="${i}" aria-label="Smazat fotku">${I('x')}</button></div>`
            : `<label class="d-photo d-photo-add ${i === m.photos.length ? 'next' : ''}">${I('plus')}${i === m.photos.length ? '<span>Přidat</span>' : ''}<input type="file" accept="image/*" multiple data-d="photo-add" hidden /></label>`).join('')}
        </div></section>
      <section class="d-pro-sec"><div class="d-pro-sec-h"><h3>${I('lock')} Soukromé album <small class="muted">${album.length} z 12</small></h3>
        <p class="muted small">Uvidí ho jen ten, komu ho v chatu nasdílíš (v chatu přes + nebo menu ⋯). Sdílení můžeš kdykoli zrušit.</p></div>
        ${st.album === null ? '<div class="d-loading"><span class="spin"></span></div>' : `<div class="d-photos d-pro-grid d-pro-grid-sm">
          ${album.map((a) => `<div class="d-photo"><img src="${esc(a.url || '')}" alt="" /><button class="d-ph-del" data-d="album-del" data-id="${a.id}" aria-label="Smazat z alba">${I('x')}</button></div>`).join('')}
          ${album.length < 12 ? `<label class="d-photo d-photo-add next">${I('plus')}<span>Přidat</span><input type="file" accept="image/*" multiple data-d="album-add" hidden /></label>` : ''}
        </div>
        ${shares.length ? `<div class="d-shares"><span class="muted small">Sdíleno s:</span>${shares.map((x) => `<span class="d-share">${esc(st.people[x.viewer]?.display_name || 'Někdo')}<button class="d-share-x" data-d="album-revoke" data-id="${x.viewer}" aria-label="Zrušit sdílení">${I('x')}</button></span>`).join('')}</div>` : '<p class="muted small">Zatím ho s nikým nesdílíš.</p>'}`}
      </section>
    </div>`;
  }
  const appearanceOptions = [['light', 'Světlý'], ['dark', 'Tmavý'], ['color', 'Barevný']];
  function appearanceSettings() {
    const current = window.NexoTheme?.get() || 'dark';
    return `<div class="d-appearance-grid" role="group" aria-label="Vzhled aplikace">${appearanceOptions.map(([key, title]) =>
      `<button type="button" class="d-theme-choice" data-d="appearance" data-theme="${key}" aria-pressed="${current === key}">
        <span class="d-theme-preview" data-preview="${key}" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
        <span class="d-theme-label">${title}<span class="d-theme-check">${I('check')}</span></span>
      </button>`).join('')}</div>`;
  }
  function blockedMarkup(){
    const b=st.blocked;
    if(b.error)return '<p class="muted small">Blokované účty se nepodařilo načíst. <button class="link" data-d="blocked-reload">Zkusit znovu</button></p>';
    if(b.rows===null)return '<p class="muted small" role="status">Načítám blokované účty…</p>';
    if(!b.rows.length)return '<p class="muted small">Nemáš žádné blokované účty.</p>';
    return '<div class="d-blocked-list">'+b.rows.map(r=>'<div class="d-blocked-row"><span class="d-blocked-avatar">'+I('user')+'</span><b>'+esc(r.display_name)+'</b><button type="button" class="btn btn-ghost btn-sm" data-d="unblock-open" data-id="'+esc(r.id)+'" '+(b.pending===r.id?'disabled':'')+'>Odblokovat</button></div>').join('')+'</div>';
  }
  function paintBlocked(){const node=$('#dBlockedAccounts');if(node)node.innerHTML=blockedMarkup();}
  async function loadBlockedAccounts(){
    const b=st.blocked,owner=uid();
    if(!owner||b.loading||b.pending)return;
    b.loading=true;b.error=false;
    try{
      const {data,error}=await core.sb.rpc('nexo_blocked_accounts');
      if(owner!==uid()||st.blocked!==b)return;
      if(error||!Array.isArray(data))throw error||new Error('Blokované účty se nepodařilo načíst.');
      b.rows=data;
    }catch{if(owner===uid()&&st.blocked===b)b.error=true;}
    finally{if(owner===uid()&&st.blocked===b){b.loading=false;paintBlocked();}}
  }
  function unblockOpen(id){
    const r=st.blocked.rows?.find(x=>x.id===id);
    if(!r)return;
    modal('<div class="d-mood-dialog"><h2>Odblokovat '+esc(r.display_name)+'?</h2><p class="muted">Tento účet tě bude moci znovu najít a kontaktovat, pokud tomu nebrání jiné nastavení soukromí.</p><button class="btn btn-grad" data-d="unblock-confirm" data-id="'+esc(id)+'">Odblokovat</button><button class="btn btn-ghost" data-act="close-modal">Zrušit</button></div>');
  }
  async function unblockAccount(el,id){
    const b=st.blocked,owner=uid(),dialog=el.closest('.modal');
    if(!owner||b.pending||!b.rows?.some(r=>r.id===id))return;
    b.pending=id;el.disabled=true;paintBlocked();
    try{
      const {data,error}=await core.sb.rpc('nexo_unblock_account',{p_other:id});
      if(owner!==uid()||st.blocked!==b)return;
      if(error)throw error;
      b.rows=b.rows.filter(r=>r.id!==id);
      delete st.people[id];resetGrid();st.deck=null;st.convos=null;loadConvos();loadInterest();
      if(dialog?.isConnected)closeModal();
      toast(data?'Účet byl odblokován.':'Účet již není blokovaný.');
    }catch(error){if(owner===uid()&&st.blocked===b)toast(esc(errText(error)));}
    finally{if(owner===uid()&&st.blocked===b){b.pending=null;paintBlocked();if(el.isConnected)el.disabled=false;}}
  }
  function meSettings() {
    const m = st.me;
    return `<div class="d-pro-settings">${social.settings()}
      <section class="d-pro-sec"><div class="d-pro-sec-h"><h3>Vzhled</h3></div>${appearanceSettings()}</section>
      <section class="d-pro-sec"><div class="d-pro-sec-h"><h3>Oznámení</h3></div><div class="d-privacy"><label class="d-switch"><input type="checkbox" data-d="message-sound" ${window.NexoMobile?.soundEnabled(uid())!==false?'checked':''} /><span class="d-switch-ui"></span><span><b>Zvuk nové zprávy</b><small class="muted">Jemné upozornění při používání Queero na tomto zařízení.</small></span></label>${window.NexoMobile?.canBuzz()?`<label class="d-switch"><input type="checkbox" data-d="vibration" ${window.NexoMobile.buzzEnabled()?'checked':''} /><span class="d-switch-ui"></span><span><b>Vibrace</b><small class="muted">Při zprávě, lajku a matchi na tomto zařízení.</small></span></label>`:''}<div id="dSoundPreview" ${st.soundTester?'':'hidden'}>${soundPreviewMarkup()}</div></div></section>
      <section class="d-pro-sec"><div class="d-pro-sec-h"><h3>Soukromí</h3></div>
        <div class="d-privacy">
          <label class="d-switch"><input type="checkbox" data-d="incognito-toggle" ${m.incognito ? 'checked' : ''} /><span class="d-switch-ui"></span>
            <span><b>Inkognito</b><small class="muted">Nebudeš v Okolí ani ve Swipu a po prohlížení profilů nezůstane stopa. Komu jsi napsal, ten tě dál vidí.</small></span></label>
          <label class="d-switch"><input type="checkbox" data-d="hide-distance-toggle" ${m.hide_distance ? 'checked' : ''} /><span class="d-switch-ui"></span>
            <span><b>Skrýt vzdálenost</b><small class="muted">Ostatní neuvidí, jak daleko od nich jsi. V Okolí budeš dál řazený podle vzdálenosti.</small></span></label>
        </div></section>

      ${privacyExperienceMarkup()}
      <section class="d-pro-sec"><div class="d-pro-sec-h"><h3>Blokované účty</h3><p class="muted small">Účty, které už nechceš blokovat, můžeš kdykoliv odblokovat.</p></div><div id="dBlockedAccounts">${blockedMarkup()}</div></section>
      <section class="d-pro-sec"><div class="d-pro-sec-h"><h3>Účet</h3></div>
        <dl class="d-pro-acc"><div><dt>E-mail</dt><dd>${esc(st.session.user.email)}</dd></div><div><dt>Tarif</dt><dd>${isPlus() ? 'Queero+' : st.plan === 'adfree' ? 'Ad-Free' : 'Free'} ${isPlus() ? '' : `<a class="link small" href="../#clenstvi">Co umí Queero+</a>`}</dd></div></dl>
        <div class="btn-row" style="justify-content:flex-start">
          ${legalLink('operator', 'Kontaktovat podporu')}
          <button class="btn btn-ghost btn-sm" data-d="rules">${I('shield')} Pravidla a bezpečí</button>
          <button class="btn btn-ghost btn-sm" data-d="logout">${I('logout')} Odhlásit</button>
        </div>
        <div class="d-pro-danger"><button class="link" data-d="delete-account">${I('trash')} Smazat účet a všechna data</button></div>
      </section>
    </div>`;
  }
  async function signAlbum(rows) {
    if (!rows.length) return rows;
    const { data } = await core.sb.storage.from('albums').createSignedUrls(rows.map((r) => r.path), 3600);
    const map = Object.fromEntries((data || []).map((d) => [d.path, d.signedUrl]));
    return Promise.all(rows.map(async (r) => ({ ...r, url: await markedUrl(r.path, map[r.path]) })));
  }
  const albumUrls = new Map();
  async function markedUrl(path, signed) {
    if (!signed) return signed;
    if (!albumUrls.has(path)) {
      try {
        const res = await fetch(signed);
        if (!res.ok) return signed;
        albumUrls.set(path, URL.createObjectURL(await window.QueeroPhotos.stamp(await res.blob())));
      } catch { return signed; }
    }
    return albumUrls.get(path);
  }
  async function loadAlbum() {
    st.album = [];
    const [{ data: rows }, { data: shares }] = await Promise.all([
      core.sb.from('album_photos').select('*').eq('owner', uid()).order('created_at'),
      core.sb.from('album_shares').select('*').eq('owner', uid()),
    ]);
    st.album = await signAlbum(rows || []);
    st.albumShares = shares || [];
    await people(st.albumShares.map((x) => x.viewer));
    if (st.view === 'me' && !$('#modal.open')) draw();
  }
  async function openAlbum(owner) {
    const p = await person(owner);
    const { data: rows, error } = await core.sb.from('album_photos').select('*').eq('owner', owner).order('created_at');
    if (error || !rows?.length) return toast('Album už není sdílené nebo je prázdné.');
    const list = await signAlbum(rows);
    modal(`<div class="d-album-view"><h2>${I('lock')} Soukromé album: ${esc(p?.display_name || '')}</h2>
      <div class="d-album-grid">${list.map((r) => `<a href="${esc(r.url)}" target="_blank" rel="noopener"><img src="${esc(r.url)}" alt="" /></a>`).join('')}</div>
      <p class="muted small">Album vidíš, dokud ti ho ${esc(p?.display_name || 'on')} nezruší. Prosím, nesdílej ho dál.</p></div>`, 'modal-album');
  }
  function rulesModal(onboarding = false) {
    modal(`<div class="d-rules"><h2>${I('shield')} Pravidla a bezpečí</h2>
      <ol class="d-rules-list">${RULES.map(([h, t]) => `<li><b>${h}</b><span class="muted">${t}</span></li>`).join('')}</ol>
      <p class="muted small">Porušení pravidel nahlas přes „Nahlásit“ v profilu nebo v chatu. Hlášení čte moderátor, nahlášený se nedozví, kdo ho nahlásil.</p>
      ${onboarding ? '' : '<button class="btn btn-ghost btn-block" data-act="close-modal">Rozumím</button>'}</div>`, 'modal-rules');
  }
  function chatToneModal(){
    if(!st.chat)return;
    const active=chatTone(st.chat.other);
    $('#chatMenu')?.setAttribute('hidden','');
    modal(`<div class="d-chat-tone-modal"><h2>Barvy konverzace</h2><p class="muted small">Změna platí jen pro tebe na tomto zařízení.</p><div class="d-chat-tone-list">${Object.entries(CHAT_TONES).map(([k,l])=>`<button data-d="chat-tone" data-k="${k}" aria-pressed="${k===active}" class="${k===active?'on':''}"><span class="d-tone-swatch" data-tone="${k}"></span>${l}${k===active?I('check'):''}</button>`).join('')}</div></div>`);
  }
  function privacyExperienceMarkup(){
    if(!core.experience.ready)return '';
    const p=core.experience.settings;
    const select=(name,choices)=>'<select name="'+name+'">'+choices.map(([v,l])=>'<option value="'+v+'" '+(p[name]===v?'selected':'')+'>'+l+'</option>').join('')+'</select>';
    return '<section class="d-pro-sec"><div class="d-pro-sec-h"><h3>Komunikace a viditelnost</h3></div><form id="dExperienceSettings" class="d-form">'+
      '<label class="field"><span>Kdo může začít novou konverzaci</span>'+select('inbox_mode',[['all','Všichni'],['matches','Pouze matche']])+'</label>'+
      '<label class="field"><span>Příchozí fotografie</span>'+select('photo_mode',[['all','Povolit'],['matches','Pouze matche'],['none','Nepovolit']])+'</label>'+
      '<label class="check"><input type="checkbox" name="hide_health" '+(p.hide_health?'checked':'')+'> Skrýt zdravotní údaje na profilu</label>'+
      '<label class="check"><input type="checkbox" name="sort_shared" '+(p.sort_shared?'checked':'')+'> V Okolí upřednostnit společné zájmy</label>'+
      '<label class="field"><span>Otázka k zahájení konverzace</span><textarea name="prompt" rows="2" maxlength="240" placeholder="Na co se mě můžeš zeptat?">'+esc(p.prompt)+'</textarea></label>'+
      '<button class="btn btn-grad btn-sm">Uložit nastavení</button></form></section>'+
      '<section class="d-pro-sec"><h3>Skryté profily</h3><p class="muted small">Nepotkáš je v Okolí ani při swipování. Nejde o blokaci.</p>'+
      (core.experience.hidden.length?core.experience.hidden.map(r=>'<div class="qx-row"><span>'+esc(r.name)+'</span><button class="btn btn-ghost btn-sm" data-d="unhide-profile" data-id="'+esc(r.id)+'">Znovu zobrazit</button></div>').join(''):'<p class="muted small">Žádné skryté profily.</p>')+'</section>'+
      '<section class="d-pro-sec"><h3>Zařízení</h3><div class="btn-row"><button class="btn btn-ghost btn-sm" data-d="account-sessions">Přihlášené relace</button><button class="btn btn-ghost btn-sm" data-d="signout-others">Odhlásit ostatní zařízení</button><button class="btn btn-ghost btn-sm" data-d="install-queero">Přidat Queero na plochu</button><button class="btn btn-ghost btn-sm" data-d="notify-device">Oznámení na tomto zařízení</button></div><p class="muted small">Po zapnutí se může zobrazit obecné upozornění na novou zprávu i při zavřené aplikaci. Bez obsahu zprávy.</p></section>';
  }
  async function saveExperienceSettings(f,fd){
    const btn=f.querySelector('button');btn.disabled=true;
    try{
      const p={inbox_mode:fd.get('inbox_mode'),photo_mode:fd.get('photo_mode'),hide_health:fd.has('hide_health'),prompt:String(fd.get('prompt')||''),sort_shared:fd.has('sort_shared')};
      await experienceRpc('queero_set_preferences',Object.fromEntries(Object.entries(p).map(([k,v])=>['p_'+k,v])));
      core.experience.settings=p;resetGrid();st.deck=null;toast('Nastavení uloženo.');draw();
    }catch(e){toast(esc(errText(e)));}finally{btn.disabled=false;}
  }
  function presetMarkup(){
    if(!core.experience.ready)return '';
    return '<div class="qx-presets"><label class="field"><span>Uložené sady filtrů</span><select id="qxPreset"><option value="">Vyber sadu</option>'+core.experience.presets.map((r,i)=>'<option value="'+i+'">'+esc(r.name)+'</option>').join('')+'</select></label><div class="btn-row"><button type="button" class="btn btn-ghost btn-sm" data-d="preset-apply">Použít</button><button type="button" class="btn btn-ghost btn-sm" data-d="preset-save">Uložit aktuální</button><button type="button" class="btn btn-ghost btn-sm" data-d="preset-delete">Smazat</button></div></div>';
  }
  function filterValues(fd){
    const n=k=>fd.get(k)!==null&&fd.get(k)!==''?Number(fd.get(k)):null,edge=(v,b)=>v===b?null:v;
    return {online:!!fd.get('online'),has_photo:!!fd.get('has_photo'),verified:!!fd.get('verified'),favorites:!!fd.get('favorites'),
      min_age:n('min_age')||18,max_age:n('max_age')||99,max_km:st.explore?.nationwide?st.filters.max_km:KM_STEPS[n('km_idx')??KM_STEPS.length-1]??null,
      min_height:edge(n('min_height'),150),max_height:edge(n('max_height'),210),min_weight:edge(n('min_weight'),45),max_weight:edge(n('max_weight'),140),
      ...Object.fromEntries(['looking','positions','tribes','body_types','relationship','meet_at','nsfw','gender'].map(k=>[k,fd.getAll(k)]))};
  }
  async function presetAction(action){
    const val=$('#qxPreset')?.value, row=val!==''?core.experience.presets[Number(val)]:null;
    try{
      if(action==='preset-apply'){if(!row)return;st.filters={...emptyFilters(),...row.filters};saveFilters();closeModal();resetGrid();st.deck=null;draw();return;}
      if(action==='preset-delete'){if(!row||!confirm('Smazat sadu '+row.name+'?'))return;await experienceRpc('queero_filter_preset',{p_name:row.name,p_filters:null});}
      else {const name=prompt('Název sady filtrů');if(!name?.trim())return;const f=$('#dFilters');await experienceRpc('queero_filter_preset',{p_name:name.trim().slice(0,40),p_filters:filterValues(new FormData(f))});}
      await loadExperience();filtersModal();
    }catch(e){toast(esc(errText(e)));}
  }
  function searchChat(){
    const chat=st.chat;if(!chat)return;
    modal('<form id="qxChatSearch" class="d-form"><h2>Hledat v konverzaci</h2><label class="field"><span>Text zprávy</span><input name="q" minlength="2" maxlength="100" required autofocus></label><button class="btn btn-grad">Hledat</button><div id="qxSearchResults" aria-live="polite"></div></form>');
    const form=$('#qxChatSearch');form.addEventListener('submit',async e=>{
      e.preventDefault();const node=$('#qxSearchResults'),btn=form.querySelector('button');btn.disabled=true;node.textContent='Hledám…';
      try{const rows=await experienceRpc('queero_search_chat',{p_peer:chat.other,p_query:new FormData(form).get('q')});if(!node.isConnected)return;
        node.innerHTML=rows.length?rows.map(r=>'<div class="qx-result"><small class="muted">'+(r.sender===uid()?'Ty':esc(chat.p.display_name))+' · '+esc(new Date(r.created_at).toLocaleString('cs-CZ'))+'</small><p>'+esc(r.body)+'</p></div>').join(''):'<p class="muted">Žádné výsledky.</p>';
      }catch(e){if(node.isConnected)node.textContent=errText(e);}finally{btn.disabled=false;}
    });
  }
  async function recordVoice(){
    const chat=st.chat;if(!chat||!core.experience.flags.voice)return;
    if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder){toast('Tento prohlížeč nepodporuje hlasové zprávy.');return;}
    modal('<div class="d-form"><h2>Hlasová zpráva</h2><p id="qxRecStatus" class="muted">Povol mikrofon a nahraj nejvýše 60 sekund.</p><div id="qxVoicePreview"></div><div class="btn-row"><button class="btn btn-ghost" id="qxVoiceStop" disabled>Ukončit nahrávání</button><button class="btn btn-grad" id="qxVoiceSend" disabled>Odeslat</button></div></div>','qx-record-modal');
    const status=$('#qxRecStatus'), stop=$('#qxVoiceStop'), send=$('#qxVoiceSend');
    const r=core.voiceRecording={chat,chunks:[],stream:null};
    try {
      stopVoice();window.NexoMobile?.audioSession('play-and-record');
      r.stream=await navigator.mediaDevices.getUserMedia({audio:true});
      if(core.voiceRecording!==r||st.chat!==chat||uid()!==chat.owner){r.stream.getTracks().forEach(t=>t.stop());if(!core.voiceRecording)window.NexoMobile?.audioSession();return;}
      const type=['audio/webm;codecs=opus','audio/mp4','audio/ogg;codecs=opus'].find(x=>MediaRecorder.isTypeSupported(x));
      if(!type)throw new Error('Nepodporovaný formát zvuku.');
      r.record=new MediaRecorder(r.stream,{mimeType:type,audioBitsPerSecond:64000});r.started=Date.now();
      r.record.ondataavailable=e=>{if(core.voiceRecording===r&&e.data.size)r.chunks.push(e.data);};
      r.record.onstop=()=>{
        r.stream.getTracks().forEach(t=>t.stop());window.NexoMobile?.audioSession();clearInterval(r.clock);clearTimeout(r.timer);
        if(core.voiceRecording!==r||!status.isConnected)return;
        r.mime=r.record.mimeType.split(';')[0];r.duration=Math.min(61000,Date.now()-r.started);
        r.blob=new Blob(r.chunks,{type:r.mime});if(r.blob.size>1200000||r.duration<200){status.textContent='Nahrávka je příliš dlouhá nebo krátká. Zavři a zkus znovu.';return;}
void loadVoice(r.blob).then(v=>{if(core.voiceRecording!==r||!$('#qxVoicePreview')){if(v.url)URL.revokeObjectURL(v.url);return;}
          r.url=v.url;r.voice=v;$('#qxVoicePreview').innerHTML=voicePlayer('preview',v);});
        stop.disabled=true;send.disabled=false;status.textContent='Zkontroluj nahrávku před odesláním.';
      };
      r.record.start();status.textContent='Nahrávám… 0 s';stop.disabled=false;
      stop.onclick=()=>{if(r.record.state==='recording')r.record.stop();};r.timer=setTimeout(()=>stop.click(),60000);
      r.clock=setInterval(()=>{if(status.isConnected)status.textContent='Nahrávám… '+Math.floor((Date.now()-r.started)/1000)+' s';},250);
      send.onclick=async()=>{if(!r.blob||core.voiceRecording!==r||st.chat!==chat)return;send.disabled=true;
        try{const bytes=new Uint8Array(await r.blob.arrayBuffer());let raw='';for(let i=0;i<bytes.length;i+=8192)raw+=String.fromCharCode(...bytes.subarray(i,i+8192));
          if(core.voiceRecording!==r||uid()!==chat.owner||st.chat!==chat)return;
          r.nonce ||= crypto.randomUUID();const msg=await experienceRpc('queero_send_voice',{p_peer:chat.other,p_mime:r.mime,p_duration:r.duration,p_audio:btoa(raw),p_nonce:r.nonce});
          if(st.chat===chat){if(!chat.msgs.some(m=>String(m.id)===String(msg.id)))chat.msgs.push(msg);closeModal();drawChatBody(true);loadConvos();}
        }catch(e){if(status.isConnected)status.textContent=errText(e);}finally{send.disabled=false;}
      };
    }catch(e){if(core.voiceRecording===r){r.stream?.getTracks().forEach(t=>t.stop());window.NexoMobile?.audioSession();status.textContent='Mikrofon není dostupný: '+errText(e);}}
  }
  /* ---------- Přehrávání hlasových zpráv ---------- */
  let voice=null, silentHint=false;
  const voiceNode=id=>document.querySelector('.qx-player[data-voice="'+CSS.escape(id)+'"]');
  function paintVoice(id,pos,on){
    const node=voiceNode(id);if(!node)return;
    const b=node.querySelector('button'), range=node.querySelector('input'), bars=node.querySelectorAll('.qx-wave i');
    if(b.classList.contains('on')!==on){b.classList.toggle('on',on);b.innerHTML=I(on?'pause':'play');b.setAttribute('aria-label',on?'Pozastavit hlasovou zprávu':'Přehrát hlasovou zprávu');}
    if(!range)return;
    const total=Number(range.max);range.value=pos;node.querySelector('small').textContent=voiceTime(pos>0?pos:total);
    bars.forEach((bar,i)=>bar.classList.toggle('done',pos>0&&i/bars.length<pos/total));
  }
  // Vrátí pozici, kde přehrávání skončilo, aby šlo pokračovat.
  function stopVoice(pos){
    const v=voice;if(!v)return;voice=null;clearInterval(v.clock);v.source.onended=null;
    try{v.source.stop();}catch{}v.source.disconnect();
    v.data.pos=pos ?? voicePos(v);paintVoice(v.id,v.data.pos,false);
  }
  const voicePos=v=>Math.min(v.buffer.duration,v.from+Math.max(0,v.ctx.currentTime-v.at));
  async function startVoice(id,data){
    const ctx=window.NexoMobile?.audioContext();if(!ctx)return;
    const buffer=await ctx.decodeAudioData(await data.blob.arrayBuffer());
    if(ctx.state!=='running')await Promise.race([ctx.resume(),new Promise(r=>setTimeout(r,800))]);
    if(!voiceNode(id))return;
    if(ctx.state!=='running')return toast('Klepni ještě jednou, prohlížeč zvuk zatím nepustil.');
    stopVoice();
    const source=ctx.createBufferSource(), from=data.pos<buffer.duration-.05?data.pos:0;
    source.buffer=buffer;source.connect(ctx.destination);source.start(0,from);
    const v=voice={id,data,source,ctx,buffer,from,at:ctx.currentTime};
    source.onended=()=>{if(voice===v)stopVoice(0);};
    // Po odchodu z chatu nebo zavření okna přehrávání skončí.
    v.clock=setInterval(()=>{if(!voiceNode(id))stopVoice();else paintVoice(id,voicePos(v),true);},100);
    paintVoice(id,from,true);
    if(navigator.audioSession&&!silentHint){silentHint=true;toast('Když zprávu neslyšíš, vypni na telefonu tichý režim.');}
  }
  async function playVoice(el,id){
    if(voice?.id===id){stopVoice();return;}
    if(id==='preview'){const v=core.voiceRecording?.voice;if(v?.blob)await startVoice(id,v);return;}
    const chat=st.chat;if(!chat)return;el.disabled=true;
    try{
      const voices=chat.voices||=new Map();
      if(!voices.has(id)){
        const data=await experienceRpc('queero_voice_data',{p_id:id});if(!data||st.chat!==chat)return;
        const loaded=await loadVoice(new Blob([Uint8Array.from(atob(data.audio),c=>c.charCodeAt(0))],{type:data.mime}));
        if(loaded.url)chat.media.set('voice:'+id,loaded.url);
        if(st.chat!==chat)return;
        voices.set(id,loaded);drawChatBody();
      }
      const data=voices.get(id);if(data.blob)await startVoice(id,data);
    }catch(e){toast(esc(errText(e)));}finally{el.disabled=false;}
  }
  document.addEventListener('input',e=>{
    const id=e.target.closest?.('.qx-player')?.dataset.voice;if(!id)return;
    const pos=Number(e.target.value), on=voice?.id===id;
    const data=id==='preview'?core.voiceRecording?.voice:st.chat?.voices?.get(id);if(!data)return;
    if(on)stopVoice();
    data.pos=pos;paintVoice(id,pos,false);
    if(on)data.resume=true;
  });
  document.addEventListener('change',e=>{
    const id=e.target.closest?.('.qx-player')?.dataset.voice;if(!id)return;
    const data=id==='preview'?core.voiceRecording?.voice:st.chat?.voices?.get(id);
    if(data?.resume){data.resume=false;void startVoice(id,data);}
  });
  // Nahrávka připravená k přehrání: délka a obrys hlasitosti; url jen když ji prohlížeč neumí dekódovat.
  async function loadVoice(blob){
    try{
      const ctx=window.NexoMobile.audioContext(), b=await ctx.decodeAudioData(await blob.arrayBuffer());
      const d=b.getChannelData(0),n=32,a=[];
      for(let i=0;i<n;i++){let max=0;for(let j=Math.floor(i*d.length/n);j<Math.floor((i+1)*d.length/n);j+=4)max=Math.max(max,Math.abs(d[j]));a.push(max);}
      const peak=Math.max(...a,.01);
      return {blob,pos:0,duration:b.duration,wave:a.map(v=>Math.max(3,Math.round(v/peak*30)))};
    }catch{return {url:URL.createObjectURL(blob)};}
  }
  let momentSeq=0;
  async function momentViewer(id,step=0){
    const rows=hubRows(), index=rows.findIndex(x=>x.id===id)+step,r=rows[index];
    if(!r)return;const seq=++momentSeq,owner=uid();
    modal('<div class="qx-moment" data-id="'+esc(r.id)+'"><div class="qx-row"><button class="icon-btn" data-d="moment-step" data-id="'+esc(r.id)+'" data-step="-1" '+(index===0?'disabled':'')+'>'+I('arrowLeft')+'</button><span>'+esc(r.display_name)+' · '+(index+1)+'/'+rows.length+'</span><button class="icon-btn" data-d="moment-step" data-id="'+esc(r.id)+'" data-step="1" '+(index===rows.length-1?'disabled':'')+'>'+I('arrowRight')+'</button></div>'+(r.body?'<p>'+esc(r.body)+'</p>':'')+(r.has_image?'<div id="qxMomentPhoto">Načítám…</div>':'')+'<div class="btn-row">'+hubHeartMarkup(r)+(r.author!==owner?'<button class="btn btn-ghost" data-d="moment-reply" data-id="'+esc(r.id)+'">Odpovědět</button>':'<button class="btn btn-ghost" data-d="moment-activity" data-id="'+esc(r.id)+'">Zobrazení a srdce</button>')+'</div></div>');
    const viewer=$('.qx-moment');let swipeStart=null;
    viewer?.addEventListener('touchstart',e=>{swipeStart=e.touches.length===1?[e.touches[0].clientX,e.touches[0].clientY]:null;},{passive:true});
    viewer?.addEventListener('touchend',e=>{if(!swipeStart)return;const t=e.changedTouches[0],dx=t.clientX-swipeStart[0],dy=t.clientY-swipeStart[1];swipeStart=null;if(Math.abs(dx)>65&&Math.abs(dx)>Math.abs(dy)*1.5)void momentViewer(r.id,dx<0?1:-1);},{passive:true});
    if(r.author!==owner)void core.sb.rpc('queero_moment_seen',{p_id:r.id});
    if(r.has_image){try{const data=await experienceRpc('nexo_community_photo',{p_id:r.id});const node=$('#qxMomentPhoto');if(seq!==momentSeq||!node||!data)return;const url=URL.createObjectURL(new Blob([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],{type:'image/jpeg'}));const img=document.createElement('img');img.src=url;img.alt='Momentka';img.onload=()=>URL.revokeObjectURL(url);img.onerror=()=>URL.revokeObjectURL(url);node.replaceChildren(img);}catch{const node=$('#qxMomentPhoto');if(node)node.textContent='Fotka není dostupná.';}}
  }
  async function momentActivity(id){
    try{const d=await experienceRpc('queero_moment_activity',{p_id:id});if(!d)return;
      const names=rows=>rows.length?rows.map(r=>'<li>'+esc(r.name)+'</li>').join(''):'<li class="muted">Zatím nikdo</li>';
      modal('<div class="d-form"><h2>Aktivita momentky</h2><h3>Zobrazení ('+d.viewers.length+')</h3><ul>'+names(d.viewers)+'</ul><h3>Srdce ('+d.hearts.length+')</h3><ul>'+names(d.hearts)+'</ul></div>');
    }catch(e){toast(esc(errText(e)));}
  }
  async function replyMoment(id){
    const r=hubRows().find(x=>x.id===id);if(!r)return;
    await openChat(r.author);
    const input=$('#dChatInput');if(st.chat?.other===r.author&&input){const prefix='Reaguji na tvoji momentku'+(r.body?' „'+r.body.slice(0,100)+'“':'')+': ';input.value=(prefix+input.value).slice(0,2000);saveDraft(st.chat,input.value);syncComposer();input.focus();}
  }
  function deviceName(agent=''){const os=/iPhone|iPad/.test(agent)?'iOS':/Android/.test(agent)?'Android':/Windows/.test(agent)?'Windows':/Macintosh/.test(agent)?'macOS':/Linux/.test(agent)?'Linux':'Neznámé zařízení';const browser=/Edg\//.test(agent)?'Edge':/Firefox\//.test(agent)?'Firefox':/Chrome\//.test(agent)?'Chrome':/Safari\//.test(agent)?'Safari':'';return os+(browser?' · '+browser:'');}
  async function accountSessions(){
    try{const rows=await experienceRpc('queero_my_sessions');modal('<div class="d-form"><h2>Přihlášené relace</h2><p class="muted small">Přehled relací účtu; neznamená, že jsou všechna zařízení právě online.</p>'+rows.map(r=>'<div class="qx-result"><b>'+esc(r.current?'Toto zařízení':deviceName(r.agent))+'</b><small>Vytvořena '+esc(new Date(r.created_at).toLocaleString('cs-CZ'))+'</small><small>Aktualizována '+esc(new Date(r.updated_at||r.created_at).toLocaleString('cs-CZ'))+'</small></div>').join('')+'</div>');}
    catch(e){toast(esc(errText(e)));}
  }
  // Only an account without a stored consent needs an explicit confirmation.
  function consentModal(owner) {
    if (uid() !== owner || st.me?.id !== owner || st.me.sensitive_consent_at || $('#dConsent')) return;
    modal(`<form id="dConsent" class="d-form d-consent-modal"><h2>Souhlas s citlivými údaji</h2>
      <p class="muted">Potvrzení stačí jednou pro tvůj účet. Platí také na ostatních zařízeních, na kterých se přihlásíš. Bez souhlasu tě nemůžeme ukazovat ostatním v okolí.</p>
      <label class="check d-consent"><input type="checkbox" name="consent" required /> <span>${CONSENT_TEXT()}</span></label>
      <button class="btn btn-grad btn-block">Souhlasím</button>
      <button type="button" class="btn btn-ghost btn-block" data-d="logout">Nesouhlasím, odhlásit se</button>
      <p class="muted small">Účet můžeš kdykoli smazat v Profilu → Nastavení.</p></form>`, 'd-modal-consent');
    $('#dConsent').addEventListener('submit', async (e) => {
      e.preventDefault();
      const form = e.currentTarget, btn = form.querySelector('.btn-grad');
      if (btn.disabled || uid() !== owner || st.me?.id !== owner || !form.elements.consent.checked) return;
      btn.disabled = true;
      try {
        const {data, error} = await requestSensitiveConsent(owner, true);
        if (uid() !== owner || st.me?.id !== owner) return;
        if (error || !data) throw error || new Error('Souhlas se nepodařilo uložit. Zkus to znovu.');
        st.me.sensitive_consent_at = data;
        if (form.isConnected) closeModal();
        toast(`${I('check')} Souhlas uložen k účtu`); draw();
      } catch (error) {
        if (uid() === owner && form.isConnected) toast(esc(errText(error)));
      } finally {btn.disabled = false;}
    });
  }
  function confirmModal(email, waiting = false) {
    modal(`<div class="center"><h2>${waiting ? 'E-mail ještě není potvrzený' : 'Zkontroluj e-mail'}</h2>
      <p class="muted">${waiting ? 'Klikni na odkaz, který přišel na' : 'Poslali jsme odkaz na'} <b>${esc(email)}</b>. Otevřením odkazu se rovnou přihlásíš.</p>
      <p class="muted small">Nic nepřišlo? Podívej se do spamu. Pokud už účet máš, přihlas se nebo si obnov heslo.</p>
      <button type="button" class="btn btn-ghost btn-block" data-d="auth-resend" data-email="${esc(email)}">Poslat znovu</button></div>`);
  }
  async function resendConfirmation(el) {
    el.disabled = true;
    let error = null;
    try { ({ error } = await core.sb.auth.resend({ type: 'signup', email: el.dataset.email, options: { emailRedirectTo: location.origin + location.pathname } })); }
    catch (e) { error = e; }
    toast(error ? esc(errText(error)) : 'E-mail je znovu na cestě.');
    setTimeout(() => { el.disabled = false; }, error ? 3000 : 60000);
  }
  function passwordModal() {
    modal(`<form id="dNewPass" class="d-form"><h2>Nové heslo</h2><label class="field"><span>Heslo</span><input name="p" type="password" minlength="8" required autocomplete="new-password" /></label><button class="btn btn-grad btn-block">Uložit</button></form>`);
    $('#dNewPass').addEventListener('submit', async (e) => {
      e.preventDefault();
      const { error } = await core.sb.auth.updateUser({ password: new FormData(e.target).get('p') });
      toast(error ? esc(errText(error)) : 'Heslo změněno');
      if (!error) closeModal();
    });
  }

  return {
    CITIES, DISTRICTS, accountSessions, chatToneModal, confirmModal, consentModal, exploreModal, filtersModal,
    hubActions, hubDelete, hubFetch, hubLoadPhotos, hubNew, hubPaint, hubPublish, hubReact, hubReport, hubView,
    loadBlockedAccounts, meView, memberCard, momentActivity, momentViewer, moodModal, obCollect, onboardingView,
    openAlbum, paintBlocked, passwordModal, playVoice, presetAction, recordVoice, replyMoment,
    resendConfirmation, rulesModal, saveExperienceSettings, searchChat, unblockAccount, unblockOpen,
  };
};
