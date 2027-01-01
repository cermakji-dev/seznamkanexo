/* Queero Seznamka — skutečná seznamka nad Supabase (Tinder swipe + Grindr mřížka + realtime chat). */
(() => {
  'use strict';
  const gifs=(function setupGiphy(){
 const token=id=>`[[queero-gif:${id}]]`;
 const idOf=body=>typeof body==='string' && /^\[\[queero-gif:([A-Za-z0-9]{2,100})\]\]$/.exec(body)?.[1];
 function fromLink(raw){
  try{
   const u=new URL(raw.trim());
   if(u.protocol!=='https:'||u.username||u.password||u.port)return;
   if(/^(www\.)?giphy\.com$/.test(u.hostname)){
    const slug=/^\/(?:gifs|embed)\/([^/]+)\/?$/.exec(u.pathname)?.[1];
    if(slug)return idOf(token(slug.split('-').pop()));
   }
   if(/^media[0-9]*\.giphy\.com$/.test(u.hostname))return /^\/media\/(?:[^/]+\/)?([A-Za-z0-9]{2,100})\/[^/]+\.(?:gif|webp|mp4)$/.exec(u.pathname)?.[1];
  }catch{}
 }
 const media=id=>`https://media.giphy.com/media/${id}/giphy.gif`;
 const bubble=id=>`<a class="qgif-bubble" href="https://giphy.com/gifs/${id}" target="_blank" rel="noopener noreferrer"><img class="msg-img" referrerpolicy="no-referrer" loading="lazy" src="${media(id)}" alt="Otevřít GIF na GIPHY"><small>Powered by GIPHY ↗</small></a>`;
 const safeMedia=url=>{try{const u=new URL(url);return u.protocol==='https:'&&/^media\d*\.giphy\.com$/.test(u.host)?u.href:'';}catch{return '';}};
 function ping(item,event){
  const u=item?.analytics?.[event]?.url;
  if(u?.startsWith('https://giphy-analytics.giphy.com/'))fetch(u,{credentials:'omit',referrerPolicy:'no-referrer',mode:'no-cors',keepalive:true}).catch(()=>{});
 }
 async function open({chat,client,isCurrent,send,local}){
  if(!chat||chat.sending||document.querySelector('#qGif'))return;
  const dialog=document.createElement('dialog');dialog.id='qGif';dialog.setAttribute('aria-label','GIFy');
  dialog.innerHTML=`<header><strong>GIFy</strong><button type="button" aria-label="Zavřít">×</button></header>
   <form><input type="search" autocomplete="off" enterkeyhint="search" maxlength="250" placeholder="Vlož odkaz z GIPHY" aria-label="Vyhledat GIF nebo vložit odkaz z GIPHY"></form>
   <p role="status">Načítám…</p><div class="qgif-results"></div>
   <div class="qgif-foot"><button type="button" class="qgif-device">Ze zařízení</button><a href="https://giphy.com/" target="_blank" rel="noopener noreferrer">Powered by GIPHY</a></div>
   <footer><button class="btn btn-ghost btn-sm" hidden>Další GIFy</button><button class="btn btn-grad" hidden>Odeslat GIF</button></footer>`;
  dialog.tabIndex=-1;dialog.setAttribute('autofocus','');
  document.body.append(dialog);
  const el=s=>dialog.querySelector(s),field=el('input'),grid=el('.qgif-results'),status=el('[role=status]'),[more,submit]=dialog.querySelectorAll('footer button');
  let key=window.QUEERO_GIPHY_CLIENT||'',timer,request,selected,offset=0,query='',busy=false;
  const alive=()=>dialog.open&&isCurrent();
  const observer=new IntersectionObserver(entries=>{for(const e of entries)if(e.isIntersecting){ping(e.target.item,'onload');observer.unobserve(e.target);}}, {root:grid,threshold:.5});
  const close=()=>{clearTimeout(timer);request?.abort();observer.disconnect();dialog.close();dialog.remove();if(chat.closeGif===close)delete chat.closeGif;};
  chat.closeGif=close;
  dialog.oncancel=e=>{e.preventDefault();close();};
  dialog.onkeydown=e=>e.stopPropagation();
  el('header button').onclick=close;
  el('.qgif-device').onclick=()=>{close();if(isCurrent())local();};
  const reset=()=>{request?.abort();observer.disconnect();grid.replaceChildren();selected=null;more.hidden=submit.hidden=true;offset=0;};
  function show(item){
   const b=document.createElement('button'),img=document.createElement('img');
   b.type='button';b.item=item;b.setAttribute('aria-pressed','false');
   img.loading='lazy';img.referrerPolicy='no-referrer';img.alt=item.title||'GIF';
   img.src=safeMedia(item.images?.fixed_width?.url)||media(item.id);
   b.append(img);
   if(item.username){const by=document.createElement('small');by.textContent='@'+item.username;b.append(by);}
   b.onclick=()=>{
    if(busy)return;
    ping(item,'onclick');selected=item;
    grid.querySelector('[aria-pressed=true]')?.setAttribute('aria-pressed','false');
    b.setAttribute('aria-pressed','true');submit.hidden=false;
    img.src=safeMedia(item.images?.downsized?.url)||img.src;
    status.textContent='GIF vybrán. Potvrď odeslání.';
   };
   grid.append(b);observer.observe(b);
  }
  async function search(append=false){
   clearTimeout(timer);
   if(!alive()||busy)return;
   if(!append){reset();query=field.value.trim();}
   const id=fromLink(query);
   if(id){show({id});status.textContent='Vyber náhled pro odeslání.';return;}
   if(/^https?:/i.test(query)){status.textContent='Vlož přímý odkaz na GIF z giphy.com.';return;}
   if(!key){status.textContent='Zkopíruj odkaz na GIF z GIPHY a vlož ho sem.';return;}
   const req=request=new AbortController();
   more.hidden=true;status.textContent='Načítám…';
   const url=new URL('https://api.giphy.com/v1/gifs/'+(query?'search':'trending'));
   url.searchParams.set('api_key',key);
   url.searchParams.set('limit','18');url.searchParams.set('offset',String(offset));url.searchParams.set('rating','pg-13');
   if(query){url.searchParams.set('q',query);url.searchParams.set('lang','cs');}
   try{
    const r=await fetch(url,{signal:req.signal,cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer'});
    if(!r.ok)throw Error(String(r.status));
    const {data,pagination}=await r.json();
    if(!alive()||req.signal.aborted)return;
    for(const item of data)if(idOf(token(item.id)))show(item);
    offset+=data.length;more.hidden=!data.length||offset>=Math.min(500,pagination?.total_count??offset);
    status.textContent=!offset?'Nic jsme nenašli. Zkus jiné slovo.':query?'Výsledky hledání':'Populární na GIPHY';
   }catch(e){if(!req.signal.aborted&&alive())status.textContent=e.message==='429'?'GIPHY má vyčerpaný limit. Zkus to později.':'GIPHY se nepodařilo načíst. Můžeš vložit odkaz nebo nahrát GIF.';}
  }
  el('form').onsubmit=e=>{e.preventDefault();search();};
  field.oninput=()=>{clearTimeout(timer);reset();status.textContent='';timer=setTimeout(()=>search(),450);};
  more.onclick=()=>search(true);
  // Další výsledky se načtou samy, když dojedeš na konec.
  grid.onscroll=()=>{if(!more.hidden&&grid.scrollTop+grid.clientHeight>grid.scrollHeight-200)search(true);};
  submit.onclick=async()=>{
   if(!selected||!alive()||busy||chat.sending)return;
   const item=selected;busy=true;submit.disabled=field.disabled=true;
   try{if(await send(token(item.id)))ping(item,'onsent');}
   finally{close();}
  };
  dialog.showModal();
  try{const {data}=await client.from('site_content').select('value').eq('key','home').maybeSingle();key=String(data?.value?.giphy_key ?? key).trim();}catch{}
  if(!alive())return;
  if(key)field.placeholder='Hledat GIF';
  if(!selected)search();
 }
 return {idOf,fromLink,bubble,open};
})();
  const I = window.ICONS;
  const cfg = window.NEXO_CONFIG;
  const $ = (s, r = document) => r.querySelector(s);
  const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const viewScroll = new Map();

  // Po potvrzení e-mailu (PKCE ?code=…) rovnou do seznamky

  const OPT = {
    looking: { date: 'Rande', friends: 'Přátelé', tonight: 'Dnes večer', chat: 'Chat', relationship: 'Vztah', networking: 'Networking' },
    position: { top: 'Aktivní (top)', vers_top: 'Spíš aktivní', versatile: 'Univerzál', vers_bottom: 'Spíš pasivní', bottom: 'Pasivní (bottom)', side: 'Side' },
    body_type: { slim: 'Štíhlá', average: 'Průměrná', athletic: 'Sportovní', muscular: 'Svalnatá', stocky: 'Statná', large: 'Plnější' },
    tribes: { bear: 'Bear', clean_cut: 'Clean-cut', daddy: 'Daddy', discreet: 'Diskrétní', geek: 'Geek', jock: 'Jock', leather: 'Leather', otter: 'Otter', poz: 'Poz', rugged: 'Rugged', sober: 'Sober', trans: 'Trans', twink: 'Twink', muscle: 'Muscle', chub: 'Chub', fem: 'Fem' },
    relationship: { single: 'Single', dating: 'Randím', partnered: 'Mám partnera', open: 'Otevřený vztah', married: 'Ženatý / partnerství', complicated: 'Je to složité' },
    meet_at: { my_place: 'U mě', your_place: 'U tebe', bar: 'Bar', cafe: 'Kavárna', restaurant: 'Restaurace', outdoors: 'Venku', event: 'Na akci' },
    nsfw: { never: 'Nikdy', not_first: 'Ne hned', yes: 'Ano' },
    hiv_status: { negative: 'Negativní', negative_prep: 'Negativní, na PrEP', positive: 'Pozitivní', positive_undetectable: 'Pozitivní, nedetekovatelný (U=U)', unknown: 'Nevím' },
    gender: { man: 'Muž', woman: 'Žena', trans_man: 'Trans muž', nonbinary: 'Nebinární', genderqueer: 'Genderqueer', trans_woman: 'Trans žena', other: 'Jiné' },
    smoking: { no: 'Nekouřím', sometimes: 'Příležitostně', yes: 'Kouřím' },
  };
  const LOOKING = OPT.looking;
  const INTERESTS = ['Hudba', 'Party', 'Tanec', 'Fitness', 'Běh', 'Cyklistika', 'Lezení', 'Jóga', 'Plavání', 'Cestování', 'Příroda', 'Film', 'Seriály', 'Divadlo', 'Umění', 'Design', 'Móda', 'Fotografie', 'Knihy', 'Gaming', 'Technologie', 'Věda', 'Vaření', 'Káva', 'Pivo', 'Víno', 'Zvířata', 'Drag', 'Jazyky', 'Architektura'];
  const LANGS = ['Čeština', 'Slovenština', 'Angličtina', 'Němčina', 'Polština', 'Ukrajinština', 'Ruština', 'Francouzština', 'Španělština', 'Italština'];
  const FILTER_KEY = 'nexo-dating-filters';
  const emptyFilters = () => ({ online: false, has_photo: false, verified: false, favorites: false, min_age: 18, max_age: 99, max_km: null, min_height: null, max_height: null, min_weight: null, max_weight: null,
    looking: [], positions: [], body_types: [], tribes: [], relationship: [], meet_at: [], nsfw: [], gender: [] });
  const loadFilters = () => { try { return { ...emptyFilters(), ...JSON.parse(localStorage.getItem(FILTER_KEY + ':' + uid()) || '{}') }; } catch { return emptyFilters(); } };
  const saveFilters = () => { try { localStorage.setItem(FILTER_KEY + ':' + uid(), JSON.stringify(st.filters)); } catch { /* bez úložiště */ } };
  const activeFilters = (f) => ['online', 'has_photo', 'verified', 'favorites','qShared'].filter((k) => f[k]).length + (f.min_age > 18 || f.max_age < 99 ? 1 : 0)
    + ['max_km', 'min_height', 'max_height', 'min_weight', 'max_weight'].filter((k) => f[k] != null && (k!=='max_km'||!st.explore?.nationwide)).length
    + ['looking', 'positions', 'body_types', 'tribes', 'relationship', 'meet_at', 'nsfw', 'gender'].reduce((a, k) => a + f[k].length, 0);
  const label = (cat, v) => OPT[cat]?.[v] || v;
  const TAPS = { hi: ['wave', 'Ahoj'], flame: ['flame', 'Líbíš se mi'], wink: ['wink', 'Mrk'], super: ['star', 'Super like'] };
  const SEND_TAPS = ['hi', 'flame', 'wink'];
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
  // Právní stránky jsou na webu Queero (fungují i bez přihlášení).
  const LEGAL = { rules: '../#pravidla', privacy: '../#soukromi', operator: '../#provozovatel' };
  const legalLink = (k, t) => `<a class="link" href="${LEGAL[k]}" target="_blank" rel="noopener">${t}</a>`;
  const CONSENT_TEXT = () => `Souhlasím se zpracováním citlivých údajů: moje preference a další údaje mohou vypovídat o mé sexuální orientaci. Zdravotní údaje (třeba HIV status) vyplňuji dobrovolně. Podrobnosti v ${legalLink('privacy', 'Zásadách ochrany osobních údajů')}. Souhlas můžu kdykoli odvolat smazáním účtu.`;
  const EXPLORE_KEY = 'nexo-dating-explore', SEEN_KEY = 'nexo-dating-seen';
  const lsGet = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch { return d; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* bez úložiště */ } };
  const REASONS = { fake: 'Falešný profil', spam: 'Spam / reklama', harassment: 'Obtěžování', underage: 'Pravděpodobně nezletilý', inappropriate: 'Nevhodný obsah', other: 'Jiné' };

  let sb = null;
  const requests = new Map();
  // Reuse an outstanding read for this account, never reuse data across accounts.
  function sharedRead(key, read) {
    const scoped = JSON.stringify([uid(), key]);
    if (requests.has(scoped)) return requests.get(scoped);
    const pending = Promise.resolve().then(read).finally(() => { if (requests.get(scoped) === pending) requests.delete(scoped); });
    requests.set(scoped, pending);
    return pending;
  }
  const st = {
    root: null, mounted: false, booted: false, session: null, me: null,
    view: viewFromHash() || 'grid', drawnView: null, drawnOwner: null, authMode: 'login', closed: true, emailReady: false, busy: false,
    grid: null, deck: null, convos: null, convosLoading: false, convosError: false, convoSeq: 0, convoTimer: null, taps: [], people: {},
    filters: null, gridPage: 0, gridMore: true, gridRequest: null, gridObserver: null, gridError: false, gridSeq: 0, profileId: null, profileSeq: 0, profilePending: null, chatSeq: 0, chatFeatures: false, photoModes: false, likedProfiles: new Set(), outbox: new Map(),
    deckMode: null, coords: null, geo: 'unknown',
    chat: null, live: null, hb: null, unreadMsgs: 0,
    history: new Map(), media: new Map(),
    plan: 'free', accountSeq: 0, soundTester: false, interest: null, interestTab: 'likes', explore: null, seen: 0,
    chatSearch: '', hub: newHub(), blocked: newBlockedState(), album: null, albumShares: null, ob: null, total: null, socialReady: false, ownMood: null, pins: new Set(), moods: new Map(), moodFetched: new Map(), moodLoading: new Set(),
  };
  const isPlus = () => st.plan === 'plus';
  const plusNeeded = (what) => toast(`${I('gem')} ${what} je součástí Queero+. <a class="link" href="../#clenstvi">Tarify</a>`);

  /* ---------- Pomocné ---------- */
  const uid = () => st.session?.user?.id;
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const hue = (id) => [...String(id)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
  const photoUrl = (path) => window.QueeroPhotos.url(path);
  const fmtDist = (m) => (m == null ? '' : m < 1000 ? `${m} m` : `${(m / 1000).toFixed(m < 10000 ? 1 : 0).replace('.', ',')} km`);
  const validAge = value => /^(?:1[89]|[2-9][0-9])$/.test(String(value));
  function agePicker(value) {
    const age = validAge(value) ? Number(value) : '';
    return `<div class="field q-age">
      <label for="qAge">Kolik ti je?</label>
      <div class="q-age-controls">
        <input id="qAge" name="age_years" type="text" inputmode="numeric" autocomplete="off" required
          pattern="1[89]|[2-9][0-9]" maxlength="2" placeholder="18–99" value="${age}" aria-describedby="qAgeHint">
        <span class="q-age-arrow"><svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6l4 4 4-4" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg><select id="qAgeList" aria-label="Vybrat věk ze seznamu">
          <option value="" disabled ${age===''?'selected':''}>Vybrat věk</option>
          ${Array.from({length:82},(_,i)=>`<option value="${i+18}" ${age===i+18?'selected':''}>${i+18} let</option>`).join('')}
        </select></span>
      </div>
      <small id="qAgeHint" class="muted" aria-live="polite"></small>
    </div>`;
  }
  function bindAgePicker(root) {
    const field=root.querySelector('#qAge');
    if (!field) return;
    const list=root.querySelector('#qAgeList'),hint=root.querySelector('#qAgeHint');
    const sync=(show=false)=>{
      const ok=validAge(field.value);
      list.value=ok?field.value:'';
      const error='Zadej věk od 18 do 99 let.';
      field.setCustomValidity(ok?'':error);
      const warn=!ok && (show || field.value.length>=2);
      field.setAttribute('aria-invalid',String(warn));
      hint.textContent=warn?error:'';
    };
    field.addEventListener('input',()=>sync());
    field.addEventListener('blur',e=>sync(e.relatedTarget!==list && field.value!==''));
    field.addEventListener('invalid',()=>sync(true));
    field.addEventListener('paste',e=>{
      const text=e.clipboardData?.getData('text/plain');
      if(text && !/^[0-9]{1,2}$/.test(text)){
        e.preventDefault();field.value='';field.dispatchEvent(new Event('input',{bubbles:true}));sync(true);
      }
    });
    list.addEventListener('change',()=>{
      field.value=list.value;
      field.dispatchEvent(new Event('input',{bubbles:true}));
    });
    sync();
  }
  const ago = (ts) => {
    if (!ts) return '';
    const s = (Date.now() - new Date(ts)) / 1000;
    if (s < 300) return 'online';
    if (s < 3600) return `před ${Math.round(s / 60)} min`;
    if (s < 86400) return `před ${Math.round(s / 3600)} h`;
    const days = Math.round(s / 86400);
    return days === 1 ? 'včera' : `před ${days} dny`;
  };
  const timeFormat = new Intl.DateTimeFormat('cs-CZ', { hour: '2-digit', minute: '2-digit' });
  const time = (ts) => timeFormat.format(new Date(ts));
  // Výpadek sítě hlásí každý prohlížeč jinak (Chrome, Safari, Firefox).
  const netError = (e) => navigator.onLine === false || /Failed to fetch|Load failed|NetworkError|network connection was lost|ERR_INTERNET/i.test(e?.message || String(e));
  const errText = (e) => {
    const m = e?.message || String(e);
    if (netError(e)) return 'Nepodařilo se spojit se serverem. Zkontroluj připojení.';
    if (/Neplatný e-mail/i.test(m)) return 'Neplatný e-mail.';
    if (/Invalid login/i.test(m)) return 'Špatný e-mail nebo heslo.';
    if (/not confirmed/i.test(m)) return 'E-mail ještě není potvrzený — klikni na odkaz v e-mailu.';
    if (/expired|otp|token.*invalid|invalid.*token/i.test(m)) return 'Odkaz už neplatí. Nech si poslat nový.';
    if (/security purposes/i.test(m)) return 'Další e-mail můžeš poslat až za minutu.';
    if (/already registered/i.test(m)) return 'Tento e-mail už je registrovaný. Zkus se přihlásit.';
    if (/rate limit/i.test(m)) return 'Příliš mnoho pokusů, zkus to za chvíli.';
    if (/Password should/i.test(m)) return 'Heslo musí mít aspoň 8 znaků.';
    return m;
  };

  const MOODS = Object.freeze({chat: ['💬','Chuť si popovídat'], coffee: ['☕','Zajít na kávu'], date: ['❤️','Chuť na rande'], walk: ['🌿','Jít na procházku'], night: ['🌙','Něco podniknout večer'], friends: ['👋','Poznat nové přátele']});
  const moodLabel = (record) => record && Object.hasOwn(MOODS, record.mood) && Date.parse(record.expires_at) > Date.now() ? MOODS[record.mood].join(' ') : '';
  const moodLeft = (record) => {
    const min = Math.max(1, Math.ceil((Date.parse(record.expires_at) - Date.now()) / 60000));
    return min >= 60 ? `ještě ${Math.floor(min / 60)} h` : `ještě ${min} min`;
  };
  const normalizeInterest = (v) => String(v).trim().toLocaleLowerCase('cs-CZ');
  const social=(function datingPlus(){
 const api=(op,args)=>QCircle.call(sb,op,args);
 const setting=k=>{try{const v=localStorage.getItem('queero:'+uid()+':'+k);return v==='yes'||(k==='blur'&&v===null);}catch{return k==='blur';}};
 const privacy=()=>{document.body.classList.toggle('q-discreet',!!st.me&&setting('discreet'));document.body.classList.toggle('q-blur',!!st.me&&setting('blur'));};
 let boosted=new Set(),friendFilter=null;
 function score(p){
  const tags=x=>new Set((x.tags||[]).map(normalizeInterest).filter(Boolean));
  if(!tags(st.me).size||!tags(p).size)return null;
  return Math.round(100*sharedInterests(p).length/new Set([...tags(st.me),...tags(p)]).size);
 }
 function daily(){
  const rows=(st.grid||[]).slice(0,36).filter(p=>!p.is_demo&&score(p)>0);
  const day=new Date().toISOString().slice(0,10);
  const hash=p=>Array.from(day+p.id).reduce((a,c)=>Math.imul(a^c.charCodeAt(0),16777619)>>>0,2166136261);
  rows.sort((a,b)=>Math.floor(score(b)/20)-Math.floor(score(a)/20)||hash(a)-hash(b));
  return rows.length?`<div class="q-row q-daily"><b>Dnes pro tebe</b>${rows.slice(0,3).map(p=>`<button class="chip" data-d="open-profile" data-id="${esc(p.id)}">${esc(p.display_name)} · ${score(p)} %</button>`).join('')}</div>`:'';
 }
 async function highlights(rows){
  const owner=uid(),grid=st.grid;
  try{
   const ids=await api('boosts',{ids:rows.map(p=>p.id)});
   if(owner!==uid()||st.grid!==grid)return;
   for(const id of ids)boosted.add(id);
   if(ids.length){paintGridResults();setTimeout(()=>{if(grid===st.grid){boosted.clear();paintGridResults();}},1800000);}
  }catch{}
 }
 const prompt=['Kam mě vezmeš na první rande?','Která písnička tě vystihuje?','Jak vypadá tvoje ideální neděle?','O čem dokážeš mluvit celé hodiny?'];
 const settings=()=>`<section class="d-pro-sec"><h3>Hudba a otázky</h3><button class="chip" data-q="edit">Oblíbené skladby a odpověď</button></section>
 <section class="d-pro-sec"><h3>Centrum bezpečnosti</h3>
 ${[['blur','Rozmazat příchozí fotky v chatu do klepnutí'],['discreet','Diskrétní režim – skrýt náhledy zpráv a rozmazat fotky']].map(([key,title])=>`<label class="check"><input type="checkbox" data-privacy="${key}" ${setting(key)?'checked':''}> ${title}</label>`).join('')}
 <p class="muted small">Volby platí na tomto zařízení. Ověření značí kontrolu fotografie, nikoliv totožnosti. Při podezření na podvod neposílej peníze ani kódy. Profil můžeš nahlásit a zablokovat.</p>
 <div class="q-row"><button class="chip" data-q="verify">Ověření selfie</button><a class="chip" href="../#provozovatel">Podpora</a><a class="chip" href="../#komunita?sekce=zdravi">Zdraví</a></div></section>
 <section class="d-pro-sec"><h3>Queero+</h3><div class="q-row">${isPlus()?'<button class="chip" data-q="boost">Zvýraznit profil na 30 minut</button><button class="chip" data-d="explore">Cestovní režim</button>':'<a class="chip" href="../#clenstvi">Členství</a>'}<a class="chip" href="../#komunita?sekce=vyhody">Partnerské výhody</a></div></section>`;
 const tracksOf=x=>(x.tracks?.length?x.tracks:[x.spotify]).filter(id=>/^[a-zA-Z0-9]{22}$/.test(id||''));
 // Obal a název z veřejného oEmbed Spotify: bez přihlášení a bez cookies; přehrávač až po klepnutí.
 const songs=new Map();
 async function songInfo(row){
  const id=row.dataset.song;
  if(!songs.has(id))songs.set(id,fetch('https://open.spotify.com/oembed?url=https://open.spotify.com/track/'+id,{credentials:'omit',referrerPolicy:'no-referrer'}).then(r=>r.ok?r.json():Promise.reject()).catch(()=>{songs.delete(id);return null;}));
  const info=await songs.get(id);if(!info||!row.isConnected)return;
  if(info.title)row.querySelector('.q-song-name').textContent=info.title;
  if(/^https:\/\/[\w.-]+\.(scdn\.co|spotifycdn\.com)\//.test(info.thumbnail_url||'')){const img=new Image();img.alt='';img.referrerPolicy='no-referrer';img.src=info.thumbnail_url;img.onload=()=>row.querySelector('.q-song-art').replaceChildren(img);}
 }
 async function extras(p){
  const target=document.getElementById('qExtra-'+p.id);if(!target)return;
  try{const x=(await api('extra',{id:p.id}))[p.id];if(!x||!target.isConnected)return;
   target.innerHTML=`${x.answer?`<h3>${esc(x.question)}</h3><p>${esc(x.answer)}</p>`:''}${x.song?`<p>♫ ${esc(x.song)}</p>`:''}${tracksOf(x).length?`<h3>Oblíbené skladby</h3><div class="q-songs">${tracksOf(x).map((id,i)=>`<button type="button" class="q-song" data-q="spotify" data-song="${id}"><span class="q-song-art">♫</span><span class="q-song-name">Skladba ${i+1}</span><span aria-hidden="true">▶</span></button>`).join('')}</div>`:''}`;
   target.querySelectorAll('.q-song').forEach(songInfo);
  }catch{}
 }
 function sheet(title,content){
  const d=document.createElement('dialog');d.className='q-sheet';
  d.innerHTML=`<div class="q-row q-head"><h2>${esc(title)}</h2><button class="chip" type="button" aria-label="Zavřít">×</button></div>${content}<p role="status"></p>`;
  d.querySelector('button').onclick=()=>d.close();d.onclose=()=>d.remove();d.onkeydown=e=>e.stopPropagation();document.body.append(d);d.showModal();return d;
 }
 async function editor(verify){
  const owner=uid(),data=await api('mine');if(owner!==uid())return;
  const x=data.extra||{},gesture=['Ukaž dva prsty vedle tváře','Přilož dlaň k tváři','Ukaž palec nahoru vedle tváře'][Math.floor(Math.random()*3)];
  if(verify&&data.verify){
   const d=sheet('Ověření čeká na kontrolu','<button class="chip" id="qWithdraw">Odvolat žádost a smazat selfie</button>');
   d.querySelector('#qWithdraw').onclick=async()=>{try{await api('leave',{kind:'verify',topic:'self'});d.close()}catch{toast('Žádost se nepodařilo odebrat.')}};return;
  }
  if(verify&&(!st.me.photos?.length||st.me.incognito||!st.me.show_in_grid))return toast('Pro ověření potřebuješ viditelný profil s fotkou.');
  const d=sheet(verify?'Ověření selfie':'Moje vizitka',`<form class="d-form">${verify?`<p>${gesture}. Obličej musí být dobře vidět.</p><input type="file" accept="image/*" capture="user" required name="selfie"><label class="check"><input type="checkbox" required> Souhlasím s uložením selfie pro ruční porovnání správcem. Po rozhodnutí nebo odvolání žádosti ji Queero smaže.</label>`:`<label class="field">Otázka<select name="question">${prompt.map(q=>`<option ${q===x.question?'selected':''}>${q}</option>`).join('')}</select></label><label class="field">Odpověď<textarea name="answer" maxlength="240">${esc(x.answer)}</textarea></label><label class="field">Oblíbený interpret nebo žánr<input maxlength="100" name="song" value="${esc(x.song)}"></label><p class="muted small">Oblíbené skladby: ve Spotify u skladby zvol Sdílet → Kopírovat odkaz a vlož sem.</p>${[0,1,2,3,4].map(i=>`<label class="field">Skladba ${i+1}<input type="url" name="track${i}" placeholder="https://open.spotify.com/track/…" value="${tracksOf(x)[i]?'https://open.spotify.com/track/'+tracksOf(x)[i]:''}"></label>`).join('')}`}<button class="btn btn-grad">${verify?'Odeslat ke kontrole':'Uložit na profil'}</button></form>`);
  d.querySelector('form').onsubmit=async e=>{
   e.preventDefault();const f=e.target,b=f.querySelector('button'),v=Object.fromEntries(new FormData(f));b.disabled=true;
   try{
    if(verify){const blob=await processImage(v.selfie,720);if(blob.size>550000)throw Error('size');
     const bytes=new Uint8Array(await blob.arrayBuffer());let str='';for(let i=0;i<bytes.length;i+=8192)str+=String.fromCharCode(...bytes.slice(i,i+8192));
     if(!d.open||uid()!==owner)return;await api('save',{kind:'verify',info:{gesture,image:btoa(str)}});
    }else{
     const tracks=[];
     for(let i=0;i<5;i++){const link=(v['track'+i]||'').trim();delete v['track'+i];if(!link)continue;
      const m=/^https:\/\/open\.spotify\.com\/(?:intl-[a-z]+\/)?track\/([a-zA-Z0-9]{22})(?:[?#].*)?$/.exec(link);if(!m)throw Error('spotify');
      if(!tracks.includes(m[1]))tracks.push(m[1]);}
     v.tracks=tracks;v.spotify=tracks[0]||'';
     await api('save',{kind:'extra',info:v});
    }
    d.close();toast(verify?'Selfie čeká na schválení.':'Vizitka uložena.');
   }catch(err){b.disabled=false;d.querySelector('[role=status]').textContent=err.message==='spotify'?'Vlož odkaz přímo na skladbu.':'Uložení se nezdařilo. Zkontroluj údaje a zkus to znovu.';}
  };
 }
 async function share(url,title){
  const owner=uid();if(!st.convos)await loadConvos(false);if(owner!==uid())return;
  const d=sheet('Sdílet',`<p>${esc(title)}</p><div class="q-row"><button class="chip" data-copy>Kopírovat odkaz</button></div><h3>Poslat do chatu</h3><div class="q-row">${(st.convos||[]).map(c=>`<button class="chip" data-peer="${esc(c.other)}">${esc(c.display_name)}</button>`).join('')||'<p>Zatím nemáš konverzace.</p>'}</div>`);
  d.addEventListener('click',async e=>{
   const b=e.target.closest('button');if(!b||owner!==uid())return;
   try{
    if(b.hasAttribute('data-copy')){await navigator.clipboard.writeText(url);b.textContent='Zkopírováno';}
    if(b.dataset.peer){d.close();await openChat(b.dataset.peer);if(st.chat?.other!==b.dataset.peer)return;
     const input=$('#dChatInput');input.value=[input.value,title,url].filter(Boolean).join('\n');input.dispatchEvent(new Event('input',{bubbles:true}));input.focus();}
   }catch{toast('Odkaz se nepodařilo připravit.')}
  });
 }
 let swipe=null;
 document.addEventListener('touchstart',e=>{
  const line=e.target.closest('#chatBody [data-msg-id]');
  swipe=line&&e.touches.length===1&&!e.target.closest('button,a,input,audio')?{line,x:e.touches[0].clientX,y:e.touches[0].clientY}:null;
 },{passive:true});
 document.addEventListener('touchmove',e=>{
  if(!swipe)return;
  const t=e.touches[0],x=t.clientX-swipe.x;
  if(e.touches.length>1||Math.abs(t.clientY-swipe.y)>28){swipe.line.style.transform='';swipe=null;return;}
  swipe.line.style.transform='translateX('+Math.min(52,Math.max(0,x*.6))+'px)';
 },{passive:true});
 const finish=e=>{if(!swipe)return;const {line,x,y}=swipe;swipe=null;line.style.transform='';
  const t=e.changedTouches[0];if(e.type==='touchend'&&t.clientX-x>65&&Math.abs(t.clientY-y)<28)line.querySelector('[data-d="msg-reply"]')?.click();};
 document.addEventListener('touchend',finish);document.addEventListener('touchcancel',finish);
 document.addEventListener('change',e=>{const key=e.target.dataset.privacy;if(key){localStorage.setItem('queero:'+uid()+':'+key,e.target.checked?'yes':'no');privacy();}});
 document.addEventListener('click',async e=>{
  const b=e.target.closest('[data-q]');if(!b)return;
  try{switch(b.dataset.q){
   case 'friends':friendFilter=friendFilter===null?true:null;resetGrid();st.deck=null;draw();break;
   case 'edit':case 'verify':await editor(b.dataset.q==='verify');break;
   case 'boost':await api('save',{kind:'boost'});toast('Profil bude 30 minut zvýrazněný v Okolí.');break;
   case 'spotify':if(/^[a-zA-Z0-9]{22}$/.test(b.dataset.song))b.outerHTML=`<iframe title="Spotify" src="https://open.spotify.com/embed/track/${b.dataset.song}" width="100%" height="80" loading="lazy" allow="encrypted-media" referrerpolicy="no-referrer"></iframe>`;break;
   case 'share':await share(location.origin+'/app/?person='+b.dataset.id,'Profil na Queero');break;
   case 'community':await share(location.origin+'/#komunita','Program Queero');break;
  }}catch{toast(b.dataset.q==='boost'?'Zvýraznění je pro viditelné profily Queero+ jednou za 24 hodin.':'Akci se nepodařilo dokončit.');}
 });
 let opened=false;
 function deep(){
  if(opened||!st.me)return;opened=true;const params=new URLSearchParams(location.search),id=params.get('person'),ref=params.get('share');
  if(ref?.startsWith('#komunita?sekce=')&&ref.length<1100)queueMicrotask(()=>share(location.origin+'/'+ref,'Tip z Queero').catch(()=>toast('Chat není dostupný.')));
  if(id&&/^[a-f0-9-]{36}$/i.test(id))queueMicrotask(()=>openProfile(id));
 }
 return {settings,extras,score,daily,privacy,deep,highlights,boosted,friends:()=>friendFilter!==null,reset(){friendFilter=null;boosted.clear();opened=false;document.querySelectorAll('dialog.q-sheet').forEach(d=>d.close());}};
})();
  function sharedInterests(p) {
    if (!p || p.id === uid()) return [];
    const own = new Set((st.me?.tags || []).map(normalizeInterest).filter(Boolean));
    const seen = new Set();
    return (p.tags || []).filter(t => { const key = normalizeInterest(t); if (!own.has(key) || seen.has(key)) return false; seen.add(key); return true; });
  }
  const orderedConvos = (rows) => [...rows].sort((a,b) => Number(st.pins.has(b.other))-Number(st.pins.has(a.other)));
  const pinMark = (id) => st.pins.has(id) ? '<span class="d-pin-mark" title="Připnutá konverzace" aria-label="Připnutá konverzace">📌</span>' : '';
  const moodMarkup = (id) => '<span class="d-mood-chip" data-mood-user="' + esc(id) + '" hidden></span>';
  function paintMoods() {
    document.querySelectorAll('[data-mood-user]').forEach(node => {
      const id = node.dataset.moodUser;
      const record = id === uid() ? st.ownMood : st.moods.get(id);
      const label = moodLabel(record);
      // V detailu profilu je vidět i zbývající čas, na kartičce jen nálada.
      node.textContent = label && node.closest('.d-profile-body') ? `${label} · ${moodLeft(record)}` : label;
      node.hidden = !label || (id === uid() && !!st.me?.incognito);
    });
    document.querySelectorAll('[data-own-mood]').forEach(node => {
      const active = !st.me?.incognito && !!moodLabel(st.ownMood);
      node.textContent = active ? `${MOODS[st.ownMood.mood][0]} ${moodLeft(st.ownMood)}` : 'Moje nálada';
      const button = node.closest('button');
      button.hidden = !st.socialReady;
      button.classList.toggle('on', active);
      button.setAttribute('aria-label', active ? `Moje nálada: ${MOODS[st.ownMood.mood][1]}, ${moodLeft(st.ownMood)}. Upravit` : 'Nastavit náladu');
    });
  }
  setInterval(() => { if (!document.hidden && document.querySelector('[data-own-mood],[data-mood-user]')) paintMoods(); }, 30000);
  async function refreshVisibleMoods() {
    paintMoods();
    if (!st.socialReady || !uid()) return;
    const owner=uid(), seq=st.accountSeq, now=Date.now();
    const ids=[...new Set([...document.querySelectorAll('[data-mood-user]')].map(n=>n.dataset.moodUser))].filter(id=>id!==owner && !st.moodLoading.has(id) && now-(st.moodFetched.get(id)||0)>60000);
    for(let i=0;i<ids.length;i+=100) {
      const batch=ids.slice(i,i+100); batch.forEach(id=>st.moodLoading.add(id));
      try {
        const {data,error}=await sb.rpc('nexo_profile_moods',{p_ids:batch});
        if(owner!==uid()||seq!==st.accountSeq) return;
        if(!error) {
          batch.forEach(id=>{st.moods.delete(id);st.moodFetched.set(id,Date.now());});
          for(const row of data||[]) st.moods.set(row.user_id,row);
          paintMoods();
        }
      } catch {} finally { if(owner===uid()&&seq===st.accountSeq) batch.forEach(id=>st.moodLoading.delete(id)); }
      if(owner!==uid()||seq!==st.accountSeq) return;
    }
  }
  async function loadSocialState() {
    const owner=uid(), seq=st.accountSeq;
    if(!owner) return;
    try {
      const {data,error}=await sb.rpc('nexo_social_state');
      if(error||!data||owner!==uid()||seq!==st.accountSeq) return;
      st.socialReady=true; st.ownMood=data.mood; st.pins=new Set(data.pins||[]);
      if(st.view==='chats'&&!st.chat) draw(); else drawChatSide();
      if(st.chat && $('#chatHead')) $('#chatHead').innerHTML=chatHead(st.chat.p);
      refreshVisibleMoods();
    } catch {}
  }
  function moodModal() {
    if(!st.socialReady) return;
    const selected=moodLabel(st.ownMood)?st.ownMood.mood:null;
    modal('<div class="d-mood-dialog d-mood-now"><h2>Na co máš teď náladu?</h2><p class="muted">Ostatní to uvidí na tvém profilu. Po hodině zmizí sama.</p>' +
      (st.me?.incognito ? '<p class="notice">V inkognitu není tvoje nálada viditelná.</p>' : '') +
      (selected ? '<p class="d-mood-current"><span>'+MOODS[selected][0]+' <b>'+MOODS[selected][1]+'</b><small>'+moodLeft(st.ownMood)+'</small></span><button class="btn btn-grad btn-sm" data-d="mood-set" data-k="'+selected+'" '+(st.me?.incognito?'disabled':'')+'>Další hodinu</button></p>' : '') +
      '<div class="d-mood-options">'+Object.entries(MOODS).map(([k,[emoji,label]])=>'<button class="d-mood-option '+(selected===k?'on':'')+'" data-d="mood-set" data-k="'+k+'" aria-pressed="'+(selected===k)+'" '+(st.me?.incognito?'disabled':'')+'><span class="d-mood-icon" aria-hidden="true">'+emoji+'</span><span class="d-mood-label">'+label+'</span></button>').join('')+'</div>'+(selected?'<button class="link d-mood-clear" data-d="mood-set" data-k="">'+I('eyeOff')+' Skrýt moji náladu</button>':'')+'</div>', 'modal-mood');
  }
  async function setMood(el) {
    const owner=uid(),seq=st.accountSeq,dialog=el.closest('.modal');
    if(!dialog || dialog.dataset.busy) return;
    dialog.dataset.busy='1'; dialog.querySelectorAll('button[data-d="mood-set"]').forEach(b=>b.disabled=true);
    try {
      const {data,error}=await sb.rpc('nexo_set_mood',{p_mood:el.dataset.k||null});
      if(owner!==uid()||seq!==st.accountSeq) return;
      if(error) throw error;
      st.ownMood=data; if(dialog.isConnected) closeModal(); paintMoods();
      toast(data?'Nálada je nastavená na hodinu.':'Tvoje nálada je skrytá.');
    } catch(error) { if(owner===uid()&&seq===st.accountSeq) toast(esc(errText(error))); }
    finally { if(dialog.isConnected) { delete dialog.dataset.busy; dialog.querySelectorAll('button[data-d="mood-set"]').forEach(b=>b.disabled=!!st.me?.incognito&&!!b.dataset.k); } }
  }
  async function toggleChatPin(el,id) {
    if(el.disabled||!st.socialReady) return;
    const owner=uid(),seq=st.accountSeq,pin=!st.pins.has(id);
    el.disabled=true;
    try {
      const {error}=await sb.rpc('nexo_set_chat_pin',{p_other:id,p_pin:pin});
      if(owner!==uid()||seq!==st.accountSeq) return;
      if(error) throw error;
      if(pin) st.pins.add(id); else st.pins.delete(id);
      if(st.view==='chats') draw(); else drawChatSide();
      if(st.chat?.other===id && $('#chatHead')) $('#chatHead').innerHTML=chatHead(st.chat.p);
      toast(pin?'Konverzace připnuta.':'Konverzace odepnuta.');
    } catch(error) { if(owner===uid()&&seq===st.accountSeq) toast(esc(errText(error))); }
    finally { el.disabled=false; }
  }

  /* ---------- Komunita ---------- */
  function newHub() { return {rows:null,loading:false,error:false,seq:0,photos:new Map(),observer:null,pending:new Set(),posting:false,heartsPending:new Set(),heartRevision:0}; }
  const hubCanPost = () => !!st.me?.show_in_grid && !st.me?.incognito;
  const hubRows = () => (st.hub.rows||[]).filter(r=>r.kind==='moment'&&Date.parse(r.expires_at)>Date.now());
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
      '<footer class="hub-card-footer">'+hubHeartMarkup(r)+(experience.ready?'<button class="btn btn-ghost btn-sm" data-d="moment-view" title="Autor uvidí zobrazení" data-id="'+esc(r.id)+'">Prohlédnout</button>':'')+(r.restricted?'<span class="muted small">Vybrané účty</span>':'')+(own?'':'<button type="button" class="btn btn-ghost hub-contact" data-d="chat" data-id="'+esc(r.author)+'">'+I('chat')+' Napsat soukromě</button>')+'</footer></article>';
  }
  function hubFeedMarkup() {
    const h=st.hub,rows=hubRows();
    if(h.rows===null) return h.error?'<div class="hub-empty"><p>Momentky se nepodařilo načíst.</p><button class="btn btn-ghost" data-d="hub-refresh">Zkusit znovu</button></div>':'<div class="d-loading" role="status"><span class="spin"></span></div>';
    if(!rows.length) return '<div class="hub-empty">'+I('image')+'<h3>Zatím žádné momentky</h3><p>Poděl se o malou radost ze svého dne.</p>'+(hubCanPost()&&experience.flags.moments?'<button type="button" class="btn btn-grad" data-d="hub-new">'+I('plus')+' Přidat první momentku</button>':'')+'</div>';
    return rows.map(hubCard).join('');
  }
  function hubActions() {
    return '<div class="hub-intro-actions">'+
      (hubCanPost()&&experience.flags.moments?'<button type="button" class="btn btn-ghost" data-d="hub-new" aria-label="Přidat momentku">'+I('plus')+' Přidat</button>':'')+
      '<button type="button" class="icon-btn" data-d="hub-refresh" title="Obnovit momentky" aria-label="Obnovit momentky">'+I('refresh')+'</button></div>';
  }
  function hubView() {
    return '<div class="hub-shell">'+
      '<div class="btn-row d-hub-links"><a class="btn btn-ghost btn-sm" href="../#komunita">Akce a Pride</a><a class="btn btn-ghost btn-sm" href="../#komunita?sekce=mista">Kam zajít</a><a class="btn btn-ghost btn-sm" href="../#komunita?sekce=zdravi">Zdraví</a><a class="btn btn-ghost btn-sm" href="../#komunita?sekce=novinky">Newsletter</a></div>'+
      (!hubCanPost()?'<p class="notice">Přispívat a reagovat můžeš s viditelným profilem.</p>':'')+
      '<div id="communityFeed" class="hub-feed">'+hubFeedMarkup()+'</div></div>';
  }
  function hubClearPhotos(h=st.hub) {
    h.observer?.disconnect(); h.observer=null;
    for(const url of h.photos.values()) URL.revokeObjectURL(url);
    h.photos.clear();
  }
  // Při odchodu ze záložky zůstávají momentky v paměti; po návratu se hned ukážou a na pozadí ověří.
  function hubLeave() {
    const h=st.hub; h.observer?.disconnect(); h.observer=null; h.seq++; h.loading=false; h.pending=new Set();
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
        const {data,error}=await sb.rpc('nexo_community_photo',{p_id:id});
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
      const {data,error}=await sb.rpc('nexo_community_feed',{p_kind:'moment',p_category:''});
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
      const {data,error}=await sb.rpc('nexo_moment_heart',{p_id:id,p_liked:liked});
      if(owner!==uid()||st.hub!==h)return;
      if(error||typeof data?.heart_count!=='number')throw error||new Error('Reakci se nepodařilo uložit.');
      Object.assign(r,{hearted:!!data.hearted,heart_count:data.heart_count});
    }catch(error){if(owner===uid()&&st.hub===h){Object.assign(r,prev);toast(esc(errText(error)));}}
    finally{if(owner===uid()&&st.hub===h){h.heartsPending.delete(id);h.heartRevision++;updateHubHeart(id);if(h.rows===null)hubFetch();}}
  }
  function hubNew() {
    if(!hubCanPost()||!experience.flags.moments) return;
    modal('<form id="dHubNew" class="d-form"><h2>Nová momentka</h2><p class="muted">Momentka bude viditelná 24 hodin.</p>'+
      '<label class="field"><span>Jak se dnes máš?</span><textarea name="body" rows="4" maxlength="1000" placeholder="Třeba malá radost ze dne…"></textarea></label>'+
      '<label class="field"><span>Fotografie (nepovinná)</span><input type="file" name="photo" accept="image/*" data-d="hub-photo-preview"><img class="hub-preview" hidden alt="Náhled fotografie"></label>'+
      (experience.ready&&st.convos?.length?'<details><summary>Viditelnost momentky</summary><label class="check"><input type="radio" name="audience_mode" value="public" checked> Všichni oprávnění členové</label><label class="check"><input type="radio" name="audience_mode" value="selected"> Jen vybrané konverzace</label><div class="qx-audience">'+st.convos.slice(0,50).map(c=>'<label class="check"><input type="checkbox" name="audience" value="'+esc(c.other)+'"> '+esc(c.display_name)+'</label>').join('')+'</div></details>':'')+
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
      const {error}=experience.ready?await sb.rpc('queero_publish_moment',{p_body:String(fd.get('body')||''),p_image:image,p_audience:audience}):await sb.rpc('nexo_community_publish',{p_kind:'moment',p_category:'',p_body:String(fd.get('body')||''),p_place:'',p_starts_at:null,p_image:image});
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
    try {const {data,error}=await sb.rpc('nexo_community_delete',{p_id:id});if(owner!==uid()||st.hub!==h)return;if(error||!data)throw error||new Error('Příspěvek není dostupný.');h.rows=(h.rows||[]).filter(r=>r.id!==id);h.seq++;h.loading=false;hubPaint();hubFetch();}
    catch(error){if(owner===uid())toast(esc(errText(error)));}finally{el.disabled=false;}
  }
  // Poll the open moments feed without replacing the other columns.
  setInterval(()=>{if(st.view==='community'&&st.me&&document.visibilityState==='visible'){const feed=$('#communityFeed');if(feed&&hubRows().length!==(st.hub.rows||[]).length)hubPaint();hubFetch();}},12000);

  function toast(msg) {
    const t = $('#toast');
    t.innerHTML = msg;
    t.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => t.classList.remove('show'), 3000);
  }
  function modal(html, cls = '') {
    if(voiceRecording)stopVoiceRecording();
    const m = $('#modal');
    if (cls !== 'modal-profile') { st.profileId = null; st.profilePending = null; st.profileSeq++; }
    if (cls !== 'modal-chat' && st.chatOpening) { st.chatSeq++; st.chatOpening=null; historyReplaceChatList(); draw(); }
    m.classList.toggle('is-replacing', m.classList.contains('open')); m.classList.remove('is-morph');
    m.innerHTML = `<div class="modal-backdrop" data-act="close-modal"></div><div class="modal ${cls}" role="dialog" aria-modal="true"${cls === 'modal-chat' ? ' aria-label="Chat"' : cls === 'modal-profile' ? ' aria-label="Detail profilu"' : ''}><button class="modal-x" data-act="close-modal" aria-label="Zavřít">${I('x')}</button>${html}</div>`;
    m.classList.add('open');
    document.body.style.overflow = 'hidden';
  }
  function closeModal() {
    const m = $('#modal');
    if(voiceRecording)stopVoiceRecording();
    const wasOpen=m.classList.contains('open');
    if (wasOpen) {
      m.classList.remove('open', 'is-replacing', 'is-morph');
      m.innerHTML = '';
      document.body.style.overflow = '';
    }
    st.profileId = null; st.profilePending = null; st.profileSeq++;
    if(wasOpen&&st.chat&&document.visibilityState==='visible')markOpenChatRead();
  }

  const verBadge = (p) => (p.verified ? `<span class="d-ver" title="Ověřený profil" aria-label="Ověřený profil">${I('check')}</span>` : '');
  /* ---------- Záložky v adrese: #okoli, #swipe, #zajem, #zpravy, #profil ---------- */
  // (funkce, ne konstanta: volá se už při založení stavu st, dřív než proběhne tenhle řádek)
  function viewSlugs() { return { grid: 'okoli', swipe: 'swipe', interest: 'zajem', community: 'komunita', chats: 'zpravy', me: 'profil' }; }
  function viewFromHash() {
    let h = (location.hash || '').slice(1); try { h = decodeURIComponent(h); } catch {}
    if (/^zpravy\/[0-9a-f-]{36}$/i.test(h)) return 'chats';
    const m = viewSlugs();
    return Object.keys(m).find((k) => m[k] === h) || null;
  }
  // Once signed in, only the central column scrolls. Login/onboarding
  // still use the document so shorter devices retain normal form scrolling.
  function viewScrollTop() { return $('.d-main')?.scrollTop ?? window.scrollY; }
  function scrollViewTo(top) {
    const main = $('.d-main');
    if (main) main.scrollTop = top;
    else window.scrollTo({ top, behavior: 'instant' });
  }
  const chatRoute = () => /^#zpravy\/([0-9a-f-]{36})$/i.exec(location.hash)?.[1] || null;
  function closeConversation() { st.chatSeq++; st.chatOpening=null; disposeChat(); }
  function goView(v, push = true) {
    const VIEW_SLUG = viewSlugs();
    if (!VIEW_SLUG[v]) v = 'grid';
    // Záložky seznamky se v historii nevrší: zpět vede z chatu do seznamu a ze seznamky pryč, ne přes každou záložku.
    if (push && location.hash !== '#' + VIEW_SLUG[v]) history.replaceState({ view: v }, '', '#' + VIEW_SLUG[v]);
    if (st.view === v) {
      closeModal();
      if(v==='chats'&&(st.chat||st.chatOpening)){closeConversation();draw();}
      // Klepnutí na už otevřenou záložku vrátí stránku nahoru.
      else { const main=$('.d-main'), top={top:0,behavior:reducedMotion()?'auto':'smooth'}; main?.scrollTo(top); window.scrollTo(top); }
      return;
    }
    viewScroll.set(st.view, viewScrollTop());
    closeModal(); closeConversation();
    if (st.view === 'interest' && v !== 'interest') markInterestSeen();
    if(st.view==='community')hubLeave();
    st.view = v;
    if(v==='me'&&st.meTab==='settings'&&!st.blocked.loading&&!st.blocked.pending)st.blocked=newBlockedState();
    if (v === 'chats' && st.convos !== null && !st.convosLoading) loadConvos();
    if (v === 'interest') { loadInterest(); loadTaps(); }
    const cachedHub = v === 'community' && st.hub.rows !== null;
    if (v === 'grid' && !st.grid) resetGrid();
    draw();
    if (cachedHub) hubFetch();
    scrollViewTo(viewScroll.get(v) || 0);
  }
  // Zpět / vpřed v prohlížeči přepíná záložky
  addEventListener('popstate', () => { if (st.me) { const other=chatRoute(); if(other)openChat(other,false);else goView(viewFromHash() || 'grid', false); } });

  function avatar(p, cls = '') {
    const ph = p.photos?.[0];
    if (ph) return `<div class="d-av ${cls}"><img data-queero-photo="${esc(ph)}" data-thumb alt="" loading="lazy" decoding="async" /></div>`;
    const name = String(p.display_name || '').trim();
    const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map(part => Array.from(part)[0]).join('').toLocaleUpperCase('cs-CZ');
    const tone = hue(p.id || p.other || name || 'x') % 4;
    return `<div class="d-av d-av-initials d-av-tone-${tone} ${cls}"><span aria-hidden="true">${initials ? esc(initials) : I('user')}</span></div>`;
  }

  /* Zmenšení fotky + odstranění EXIF (včetně GPS) přes canvas */
  function processImage(file, max = 1280) {
    return new Promise((resolve, reject) => {
      if (!/^image\//.test(file.type)) return reject(new Error('Soubor není obrázek'));
      const img = new Image();
      const url = URL.createObjectURL(file);
      img.onload = () => {
        const k = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        c.toBlob((b) => (b ? resolve(b) : reject(new Error('Nelze zpracovat obrázek'))), 'image/jpeg', 0.85);
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Nelze načíst obrázek')); };
      img.src = url;
    });
  }
  async function uploadPhoto(file, sub = '', owner = uid()) {
    const gif = sub === 'chat/' && file.type === 'image/gif';
    const blob = gif ? file : await processImage(file);
    if (!owner || uid() !== owner) throw new Error('Účet se změnil.');
    const path = `${owner}/${sub}${crypto.randomUUID()}.${gif?'gif':'jpg'}`;
    const { error } = await sb.storage.from(sub === 'chat/' ? 'chat-media' : 'photos').upload(path, blob, { contentType: gif ? 'image/gif' : 'image/jpeg', upsert: false, ...(sub === 'chat/' ? {cacheControl: '0'} : {}) });
    if (error) throw error;
    // Malý náhled profilové fotky; když se nepovede, appka použije originál a server ho dopočítá.
    if (!sub) try { await sb.storage.from('photos').upload(window.QueeroPhotos.thumb(path), await processImage(file, 640), { contentType: 'image/jpeg', upsert: false }); } catch { /* jen náhled */ }
    return path;
  }

  /* ---------- Poloha a aktivita ---------- */
  function locate() {
    return new Promise((resolve) => {
      if (!navigator.geolocation) { st.geo = 'unsupported'; return resolve(null); }
      navigator.geolocation.getCurrentPosition(
        (pos) => { st.geo = 'ok'; st.coords = { lat: pos.coords.latitude, lng: pos.coords.longitude }; resolve(st.coords); },
        () => { st.geo = 'denied'; resolve(null); },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
      );
    });
  }
  async function heartbeat(withLocation = true) {
    const owner = uid();
    if (!owner || !st.me) return;
    const c = withLocation && st.geo !== 'denied' ? await locate() : st.coords;
    if (owner !== uid()) return;
    try { await sb.rpc('heartbeat', c ? { p_lat: c.lat, p_lng: c.lng } : {}); } catch { /* transient connection failure */ }
  }

  /* ---------- Realtime ---------- */
  function startLive() {
    if (st.live || !uid()) return;
    const me = uid();
    window.NexoMobile?.setOwner(me);
    st.live = sb.channel('nexo-live-' + me)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `recipient=eq.${me}` }, ({ new: m }) => onIncoming(m))
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'messages', filter: `sender=eq.${me}` }, ({ new: m }) => onMessageUpdate(m))
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'messages', filter: `recipient=eq.${me}` }, ({ new: m }) => onMessageUpdate(m))
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'taps', filter: `to_id=eq.${me}` }, async ({ new: t }) => {
        const p = await person(t.from_id);
        st.taps.unshift({ ...t, p });
        toast(t.kind === 'super' ? `${I('star')} ${esc(p?.display_name || 'Někdo')} ti dal super like` : `${I(TAPS[t.kind][0])} ${esc(p?.display_name || 'Někdo')} ti poslal tap`);
        if (st.view === 'interest') draw(); else drawBadge();
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'matches' }, async ({ new: m }) => {
        const other = m.user_a === me ? m.user_b : m.user_a;
        const p = await person(other);
        if (p && !$('.d-match')) matchModal(p);
        loadConvos();
      })
      .subscribe((status) => { if (status === 'SUBSCRIBED') {markDelivered();loadConvos();void catchUp();} });
    checkChatFeatures();
    loadSocialState();
    void loadExperience(true);
    const modeOwner=uid(); sb.rpc('nexo_photo_modes_ready').then(({data})=>{if(uid()===modeOwner){st.photoModes=data===true; if(st.chat?.photo)drawComposePreview();}},()=>{});
    heartbeat();
    st.hb = setInterval(() => { heartbeat(); if(st.socialReady) refreshVisibleMoods(); else loadSocialState(); }, 60000);
    loadConvos(false);
    loadTaps();
    loadInterest(false);
  }
  /* ---------- Výpadek spojení ----------
     Realtime po výpadku neposílá, co mezitím přišlo. Otevřenou konverzaci proto dotáhneme z databáze
     a zprávy, které neodešly kvůli síti, pošleme znovu (dvojímu uložení brání client_nonce). */
  const CHAT_PAGE = 50;
  const chatRows = (owner, other) => sb.from('messages').select('*')
    .or(`and(sender.eq.${owner},recipient.eq.${other}),and(sender.eq.${other},recipient.eq.${owner})`)
    .order('created_at', { ascending: false }).limit(CHAT_PAGE);
  // Starší zprávy se dotahují po částech, když se čtenář blíží k začátku načtené historie.
  async function loadOlder(chat, retry = false) {
    if (st.chat !== chat || !chat.loaded || !chat.more || chat.older || (chat.olderError && !retry)) return;
    const oldest = chat.msgs.find((m) => !m._state);
    if (!oldest) return;
    chat.older = true;
    if (chat.olderError) { chat.olderError = false; drawChatBody(); }
    let data = null, error = null;
    // lte, ne lt: víc zpráv může mít stejný čas; už načtené vyřadí id
    try { ({ data, error } = await chatRows(chat.owner, chat.other).lte('created_at', oldest.created_at)); } catch (e) { error = e; }
    chat.older = false;
    if (st.chat !== chat || chat.owner !== uid()) return;
    if (error || !data) { chat.olderError = true; drawChatBody(); return; }
    const known = new Set(chat.msgs.map((m) => String(m.id))), added = data.filter((m) => !known.has(String(m.id)));
    chat.more = data.length >= CHAT_PAGE && added.length > 0;
    chat.msgs = [...added, ...chat.msgs].sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
    drawChatBody();
    loadQuotes(chat);
  }
  function loadQuotes(chat) {
    const missing = [...new Set(chat.msgs.filter((m) => m.reply_to != null && !chatMessage(chat, m.reply_to) && !chat.quoted?.has(String(m.reply_to))).map((m) => m.reply_to))];
    if (!missing.length) return;
    const { owner: me, other } = chat;
    sb.from('messages').select('*').in('id', missing).then(({ data }) => {
      if (st.chat !== chat) return;
      chat.quoted = new Map([...(chat.quoted || []), ...(data || []).filter((m) => (m.sender === me && m.recipient === other) || (m.sender === other && m.recipient === me)).map((m) => [String(m.id), m])]);
      drawChatBody();
    }, () => {});
  }
  async function refreshOpenChat() {
    const chat = st.chat;
    if (!chat?.loaded || chat.refreshing || chat.owner !== uid()) return;
    chat.refreshing = true;
    const before = new Map(chat.msgs.map((m) => [String(m.id), m]));
    try {
      const { data, error } = await chatRows(chat.owner, chat.other);
      if (error || !data || st.chat !== chat || chat.owner !== uid()) return;
      const nonces = new Set(data.map((m) => m.client_nonce).filter(Boolean));
      const merged = new Map(data.map((m) => {
        const old = chat.msgs.find((x) => String(x.id) === String(m.id));
        // Potvrzení o přečtení mohlo přijít během dotazu, starší odpověď ho nesmí vrátit zpět.
        return [String(m.id), old ? { ...m, read_at: m.read_at || old.read_at, delivered_at: m.delivered_at || old.delivered_at } : m];
      }));
      // Dotaz vrací jen poslední část. Starší načtené zprávy zůstanou, pokud na ni navazují; jinak se dotáhnou znovu posunem.
      const full = data.length >= CHAT_PAGE, overlap = data.some((m) => before.has(String(m.id)));
      const cut = full ? new Date(data[data.length - 1].created_at) : null;
      if (full && !overlap) chat.more = true;
      chat.msgs.forEach((m) => {
        if (full && overlap && !m._state && new Date(m.created_at) <= cut) { if (!merged.has(String(m.id))) merged.set(String(m.id), m); return; }
        if (m._state) { if (m.client_nonce && nonces.has(m.client_nonce)) removeOutbox(m); else merged.set(String(m.id), m); }
        else if (!before.has(String(m.id))) merged.set(String(m.id), merged.get(String(m.id)) || m);
      });
      const next = [...merged.values()].sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
      const shape = (rows) => JSON.stringify(rows.map((m) => [m.id, m._state, m.body, m.read_at || null, m.delivered_at || null, m.image_revoked_at || null, m.reactions || null]));
      if (shape(next) === shape(chat.msgs)) return;
      const fresh = next.some((m) => m.sender === chat.other && !before.has(String(m.id)));
      chat.msgs = next;
      drawChatBody();
      if (fresh) await markOpenChatRead();
    } catch { /* další pokus po obnovení spojení */ } finally { chat.refreshing = false; }
  }
  async function flushOutbox() {
    if (st.flushing || navigator.onLine === false) return;
    st.flushing = true;
    try {
      for (const row of [...st.outbox.values()]) {
        if (row._state !== 'failed' || !row._net || !row.client_nonce || row.sender !== uid() || !st.outbox.has(row._key)) continue;
        if (!await transmit(row, st.chat) && row._net) break;
      }
    } finally { st.flushing = false; }
  }
  async function catchUp() { await flushOutbox(); await refreshOpenChat(); }
  function drawOffline() {
    let bar = $('#dOffline');
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'dOffline'; bar.className = 'd-offline'; bar.setAttribute('role', 'status');
      document.body.append(bar);
    }
    const off = navigator.onLine === false;
    bar.classList.toggle('show', off);
    bar.textContent = off ? 'Jsi offline' : '';
  }
  function backOnline() {
    drawOffline();
    if (st.loadError && !st.booted) { location.reload(); return; }
    if (!sb || !uid()) return;
    if (st.loadError) { loadMe().catch(() => {}); return; }
    if (!st.me) return;
    heartbeat(false); loadConvos(); void catchUp();
    if (st.gridError) { if (!st.grid?.length) resetGrid(); st.gridError = false; if (st.view === 'grid') loadGrid(); }
  }
  window.addEventListener('offline', drawOffline);
  window.addEventListener('online', backOnline);

  function stopLive() {
    window.NexoMobile?.setOwner(null); soundSnapshot=null;
    if (st.live) sb.removeChannel(st.live);
    st.live = null;
    clearInterval(st.hb);
    clearTimeout(st.convoTimer);
  }

  async function checkChatFeatures() {
    const owner = uid();
    try {
      const { data } = await sb.rpc('nexo_chat_features');
      if (uid() !== owner) return;
      st.chatFeatures = data === true;
      if (st.chatFeatures) markDelivered();
      if (st.chat) drawChatBody();
    } catch { /* older database: keep normal messaging available */ }
  }
  function markDelivered(other = null) {
    if (st.chatFeatures && uid()) sb.rpc('nexo_mark_delivered', { p_other: other }).then(() => {}, () => {});
  }
  function onMessageUpdate(m) {
    const chat = st.chat;
    const pending = st.chatOpening;
    if (m.image_revoked_at) forgetPhoto(m.image_path);
    const stored = st.history.get(m.sender === uid() ? m.recipient : m.sender)?.find((x) => String(x.id) === String(m.id));
    if (stored) Object.assign(stored, m);
    if (pending && pending.owner === uid() && (m.sender === pending.other || m.recipient === pending.other)) pending.updates.set(String(m.id), m);
    if (chat && (m.sender === chat.other || m.recipient === chat.other)) {
      const row = chat.msgs.find((x) => String(x.id) === String(m.id));
      if (row) { Object.assign(row, m); if(m.image_revoked_at && photoViewer?.id===String(m.id))closePhotoViewer(); drawChatBody(); }
      else if (m.client_nonce) { const pending = chat.msgs.find((x) => x.client_nonce === m.client_nonce); if (pending) pending._receipt = m; }
    }
    clearTimeout(st.convoTimer); st.convoTimer = setTimeout(() => loadConvos(), 160);
  }
  function markOpenChatRead(){const chat=st.chat;if(!chat||document.visibilityState!=='visible'||$('#modal.open'))return Promise.resolve();return sb.rpc('mark_read',{p_other:chat.other}).then(()=>{if(st.chat===chat)loadConvos();},()=>{});}
  async function onIncoming(m) {
    if (!uid() || m.recipient !== uid() || m.sender === uid()) return;
    if(!mutedChat(m.sender)){window.NexoMobile?.incoming(uid(), m.id, m.sender, m.created_at);try{if(localStorage.getItem('queero-notify:'+uid())==='on')void window.QueeroNotify?.show();}catch{}}
    const pending = st.chatOpening;
    if (pending && pending.owner === uid() && pending.other === m.sender) pending.incoming.set(String(m.id), m);
    markDelivered(m.sender);
    if (st.chat && st.chat.other === m.sender) {
      if (!st.chat.msgs.some((x) => x.id === m.id)) st.chat.msgs.push(m);
      drawChatBody();
      await markOpenChatRead();
    } else {
      st.unreadMsgs++;
      const p = await person(m.sender);
      const sticker = messageSticker(m);
      const what = gifs.idOf(m.body) ? 'GIF · GIPHY' : sticker ? `Samolepka: ${sticker.label}` : m.kind === 'location' ? '📍 Poloha' : m.kind === 'album' ? '🔒 Sdílí s tebou soukromé album' : m.body ? m.body.slice(0, 60) : '📷 Fotka';
      if(!mutedChat(m.sender))toast(document.body.classList.contains('q-discreet')?'Nová zpráva':`${I('chat')} ${esc(p?.display_name || 'Nová zpráva')}: ${esc(what)}`);
      drawBadge();
    }
    loadConvos();
  }

  async function person(id, fresh = false) {
    if (st.people[id] && !fresh) return st.people[id];
    const owner = uid();
    const { data, error } = await sharedRead('person:' + id, () => sb.rpc('profile_cards', { p_ids: [id] }));
    if (owner !== uid() || error || !data?.[0]) return null;
    return st.people[id] = { ...st.people[id], ...data[0] };
  }
  async function people(ids) {
    const owner = uid();
    const need = [...new Set(ids)].filter((x) => !st.people[x]);
    if (need.length) {
      const { data } = await sharedRead('people:' + [...need].sort().join(','), () => sb.rpc('profile_cards', { p_ids: need }));
      if (owner !== uid()) return [];
      (data || []).forEach((p) => (st.people[p.id] = p));
    }
    return ids.map((x) => st.people[x]).filter(Boolean);
  }

  /* ---------- Načítání dat ---------- */
  const preferredGenders = {men: ['man','trans_man'], women: ['woman','trans_woman']};
  function withExplore(filters) {
    const allowed = preferredGenders[st.me?.discover_gender];
    const f = {...filters};
    if(social.friends())f.looking=['friends'];
    if (allowed) {
      f.gender = filters.gender?.length ? filters.gender.filter(g => allowed.includes(g)) : allowed;
      if (!f.gender.length) f.gender = ['no_match'];
    }
    return st.explore?.nationwide ? {...f, max_km: null} : st.explore ? { ...f, at: { lat: st.explore.lat, lng: st.explore.lng } } : f;
  }
  const GRID_BATCH = 36;
  const gridKey = () => JSON.stringify([uid(), withExplore(st.filters)]);
  function resetGrid() {
    social.boosted.clear();
    st.gridSeq++; st.grid = null; st.gridPage = 0; st.gridMore = true; st.gridError = false; st.gridRequest = null;
    st.gridObserver?.disconnect();
  }
  async function loadGrid() {
    const key = gridKey(), seq = st.gridSeq;
    if (st.gridRequest?.seq === seq || (st.grid && !st.gridMore)) return;
    const initial = st.grid === null, offset = initial ? 0 : st.gridPage;
    const request = st.gridRequest = { seq, key };
    st.gridError = false;
    let result;
    try { result = await sb.rpc('nearby', { p_filters: withExplore(st.filters), p_limit: GRID_BATCH, p_offset: offset }); }
    catch (error) { result = { error }; }
    if (st.gridRequest !== request || seq !== st.gridSeq || key !== gridKey()) return;
    st.gridRequest = null;
    const previousCount = st.grid?.length || 0;
    let appended = [];
    if (result.error) {
      st.gridError = true;
      if (initial) st.grid = [];
      toast(esc(errText(result.error)));
    } else {
      const rows = result.data || [];
      const seen = new Set((st.grid || []).map((p) => p.id));
      appended = rows.filter((p) => { if(isPlus()&&st.filters.qShared&&!sharedInterests(p).length)return false; if (seen.has(p.id)) return false; seen.add(p.id); return true; });
      st.grid = [...(st.grid || []), ...appended];
      if(appended.length)social.highlights(appended);
      st.gridPage = offset + rows.length;
      st.gridMore = rows.length === GRID_BATCH;
      rows.forEach((p) => { st.people[p.id] = p; });
    }
    if (st.view === 'grid' && !(previousCount && appendGridCards(previousCount, appended))) paintGridResults();
    if (st.profileId) updateProfileNav();
  }
  // Obnovení bez bliknutí: staré profily zůstanou, dokud nepřijdou nové.
  async function refreshGrid(button) {
    if (!st.grid?.length || st.gridError) { resetGrid(); draw(); return; }
    if (button.classList.contains('is-loading')) return;
    button.classList.add('is-loading');
    const key = gridKey(), seq = ++st.gridSeq, request = st.gridRequest = { seq, key }, started = Date.now();
    let result;
    try { result = await sb.rpc('nearby', { p_filters: withExplore(st.filters), p_limit: GRID_BATCH, p_offset: 0 }); }
    catch (error) { result = { error }; }
    // Kolečko se ukáže aspoň na chvíli, i když je odpověď hned.
    await new Promise((done) => setTimeout(done, Math.max(0, 500 - (Date.now() - started))));
    button.classList.remove('is-loading');
    if (st.gridRequest !== request || seq !== st.gridSeq || key !== gridKey()) return;
    st.gridRequest = null;
    if (result.error) { toast(esc(errText(result.error))); return; }
    const rows = result.data || [];
    st.grid = rows.filter((p) => !(isPlus() && st.filters.qShared && !sharedInterests(p).length));
    st.gridPage = rows.length;
    st.gridMore = rows.length === GRID_BATCH;
    rows.forEach((p) => { st.people[p.id] = p; });
    if (st.grid.length) social.highlights(st.grid);
    if (st.view === 'grid') paintGridResults();
  }
  function observeGrid() {
    st.gridObserver?.disconnect();
    const marker = $('#dGridMore');
    if (!marker || st.gridError || typeof IntersectionObserver === 'undefined') return;
    st.gridObserver = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting) && st.view === 'grid' && !st.gridRequest && st.gridMore) loadGrid();
    }, { root: $('.d-main'), rootMargin: '400px 0px' });
    st.gridObserver.observe(marker);
  }
  async function loadDeck() {
    if (st.swipePending) return;
    const owner = uid(), previous = st.deck, mode = st.deckMode;
    const f = withExplore({ ...st.filters, looking: mode ? [mode] : st.filters.looking });
    const key = JSON.stringify(f);
    const request = { owner, key, previous };
    if (st.deckRequest?.owner === owner && st.deckRequest.key === key && st.deckRequest.previous === previous) return;
    st.deckRequest = request;
    let result;
    try {
      for(let offset=0; ;offset+=40){
        result=await sb.rpc('nearby',{p_filters:{...f,sort:undefined},p_limit:40,p_offset:offset,p_exclude_swiped:true});
        if(st.deckRequest!==request||result.error||!(isPlus()&&f.qShared)||result.data?.length!==40||result.data.some(p=>sharedInterests(p).length)||offset>=360)break;
      }
    } catch (error) { result = {error}; }
    if (st.deckRequest !== request) return;
    st.deckRequest = null;
    if (owner !== uid() || mode !== st.deckMode || previous !== st.deck || st.swipePending || key !== JSON.stringify(withExplore({ ...st.filters, looking: mode ? [mode] : st.filters.looking }))) return;
    const { data, error } = result;
    if (error) { toast(esc(errText(error))); st.deck = []; } else st.deck = isPlus()&&st.filters.qShared?(data||[]).filter(p=>sharedInterests(p).length):data||[];
    st.deck.forEach((p) => (st.people[p.id] = p));
    if (st.view === 'swipe') draw();
  }
  // Reconnection/refresh fallback: compare live inbox snapshots, not old unread history.
  let soundSnapshot=null;
  function detectInboxSound(owner, rows){
    const previous=soundSnapshot?.owner===owner?soundSnapshot:null;
    const now=Date.now();
    const next=new Map(rows.map(c=>[c.other,Date.parse(c.last_at)]));
    if(previous){
      for(const c of rows){
        const timestamp=next.get(c.other), prior=previous.rows.get(c.other);
        if(mutedChat(c.other)||c.last_from_me!==false||Number(c.unread)<=0||!Number.isFinite(timestamp))continue;
        if(Number.isFinite(prior)?timestamp>prior:timestamp>previous.at){
          window.NexoMobile?.incoming(owner,'inbox:'+c.other+':'+timestamp,c.other,c.last_at);
        }
      }
    }
    soundSnapshot={owner,rows:next,at:now};
  }
  async function loadConvos(redraw = true) {
    const owner = uid();
    if (!owner) return;
    if (st.convosLoading) { st.convosQueued = true; return; }
    const seq = ++st.convoSeq;
    st.convosLoading = true;
    st.convosError = false;
    let result;
    try { result = await sb.rpc('conversations'); }
    catch (error) { result = { error }; }
    if (seq !== st.convoSeq || owner !== uid()) return;
    st.convosLoading = false;
    if (result.error) {
      st.convosError = true;
      if (!st.convos) st.convos = [];
      if (navigator.onLine !== false) toast(esc(errText(result.error)));
    } else {st.convos = result.data || [];detectInboxSound(owner,st.convos);}
    st.unreadMsgs = st.convos.reduce((a, c) => a + (Number(c.unread) || 0), 0);
    if (st.view === 'chats' && !st.chat) { const shown=st.listHtml; if(chatListMarkup()===shown && st.drawnView==='chats' && $('#dChatStage')){drawBadge();drawChatSide();} else {const focusId=['dChatSearch','dChatListSearch'].includes(document.activeElement?.id)?document.activeElement.id:null;draw();if(focusId)$('#'+focusId)?.focus({preventScroll:true});} }
    else { drawBadge(); drawChatSide(); }
    if (st.convosQueued) { st.convosQueued = false; loadConvos(); }
  }
  function drawChatSide() {
    const list = $('#dSideChats');
    if (!list) return;
    const pos = list.scrollTop;
    list.innerHTML = sideChatRows();
    list.scrollTop = pos;
  }
  async function loadInterest() {
    const owner = uid();
    if (!owner) return;
    return sharedRead('interest', async () => {
      try {
        const { data, error } = await sb.rpc('interest');
        if (error) throw error;
        if (owner !== uid()) return;
        const all = [...data.likes, ...data.views, ...data.favorites].map((x) => x.id);
        await people(all);
        if (owner !== uid()) return;
        if (JSON.stringify(data) === JSON.stringify(st.interest)) { drawBadge(); return; }
        st.interest = data;
      } catch (error) {
        if (owner !== uid()) return;
        if (!st.interest) st.interest = { likes: [], views: [], favorites: [] };
        toast(esc(errText(error)));
      }
      drawBadge();
      if (st.view === 'interest') draw();
    });
  }
  const newSince = (list) => (list || []).filter((x) => new Date(x.at || x.created_at).getTime() > st.seen).length;
  const interestNew = () => (st.interest ? newSince(st.interest.likes) + newSince(st.interest.views) : 0) + st.taps.filter((t) => !t.seen).length;
  function canTestSound(account,owner){
    const roles=Array.isArray(account?.roles)?account.roles:[];
    return !!owner && account?.user_id===owner && (account.is_admin===true||roles.includes('admin')||roles.includes('tester'));
  }
  function soundPreviewMarkup(){
    return st.soundTester?'<div class="btn-row" style="justify-content:flex-start"><button type="button" class="btn btn-ghost btn-sm" data-d="sound-preview">Vyzkoušet zvuk</button></div><p id="dSoundStatus" class="muted small" role="status" hidden></p>':'';
  }
  function applySoundRole(account,owner){
    const allowed=canTestSound(account,owner);
    if(st.soundTester===allowed)return;
    st.soundTester=allowed;
    const node=$('#dSoundPreview');
    if(node){node.hidden=!allowed;node.innerHTML=soundPreviewMarkup();}
  }
  async function loadAccount() {
    const owner = uid(), seq = ++st.accountSeq;
    if (!owner || !sb) { applySoundRole(null,owner);window.NexoStaffNav?.update(null); return; }
    try {
      const { data, error } = await sb.rpc('my_account');
      if (owner !== uid() || seq !== st.accountSeq) return;
      const account = !error ? (Array.isArray(data) ? data[0] : data) : null;
      st.plan = account?.plan || 'free';
      applySoundRole(account,owner);
      window.NexoStaffNav?.update(account?.user_id === owner ? account : null);
    } catch { if (owner === uid() && seq === st.accountSeq) {applySoundRole(null,owner);window.NexoStaffNav?.update(null);} }
  }
  async function loadTaps() {
    const owner = uid();
    if (!owner) return;
    return sharedRead('taps', async () => {
      try {
        const { data, error } = await sb.from('taps').select('*').eq('to_id', owner).order('created_at', { ascending: false }).limit(40);
        if (error || owner !== uid()) return;
        await people((data || []).map((t) => t.from_id));
        if (owner !== uid()) return;
        const next = (data || []).map((t) => ({ ...t, p: st.people[t.from_id] })).filter((t) => t.p);
        if (JSON.stringify(next) === JSON.stringify(st.taps)) return;
        st.taps = next;
        drawBadge();
        if (st.view === 'interest' && st.interestTab === 'taps') draw();
      } catch { /* leave current taps visible */ }
    });
  }

  /* ---------- Vykreslení ---------- */
  // Karty mimo obrazovku prohlížeč nevykresluje (content-visibility v css/warmth.css). Skutečná výška karty drží posuvník na místě.
  function measureCards() {
    const card = $('.d-grid-browse .d-person-card');
    if (!card) return;
    const h = Math.round((card.getBoundingClientRect().height - (card.offsetHeight - card.clientHeight)) * 10) / 10;
    if (h > 40 && h !== st.cardH) { st.cardH = h; const root = document.documentElement; root.style.setProperty('--card-h', h + 'px'); root.classList.add('cards-measured'); }
  }
  window.addEventListener('resize', () => { if (st.view === 'grid') requestAnimationFrame(measureCards); }, { passive: true });
  function draw() {
    if (!st.mounted || !st.root) return;
    social.privacy();
    const waiting = window.supabase && !st.loadError && (!st.booted || st.loadingAccount);
    // Do načtení účtu zůstává kostra stránky z app/index.html.
    if (waiting && 'boot' in document.documentElement.dataset && st.root.querySelector('.d-skel')) return;
    delete document.documentElement.dataset.boot;
    if (!window.supabase) { st.root.innerHTML = `<div class="empty glass">${I('x')}<h3>Seznamku se nepodařilo načíst</h3><p class="muted">Zkontroluj připojení a obnov stránku.</p></div>`; return; }
    if (st.loadError) { st.root.innerHTML = `<div class="empty glass"><h3>Seznamku se nepodařilo načíst</h3><p class="muted">Zkontroluj připojení a zkus to znovu.</p><button class="btn btn-grad" data-d="retry-load">Zkusit znovu</button></div>`; return; }
    if (!st.booted || st.loadingAccount) { st.root.innerHTML = `<div class="d-loading"><span class="spin"></span></div>`; return; }
    document.body.classList.toggle('access-locked', !st.session && st.closed);
    if (!st.session) { st.root.innerHTML = authView(); return; }
    if (!st.me) { st.root.innerHTML = onboardingView(); bindAgePicker(st.root); return; }
    const sameView = st.drawnView === st.view && st.drawnOwner === uid();
    if(sameView && st.view==='chats' && st.chat && $('#dChatStage .chat')) { drawBadge(); drawChatSide(); return; }
    const pageScroll = sameView ? viewScrollTop() : null;
    const scrolls = ['.d-right-side', '#dSideChats', '.d-inline-filters'].map((selector) => {
      const node = $(selector);
      return [selector, node?.scrollTop || 0, node?.scrollLeft || 0];
    });
    const animateView = st.drawnOwner === uid() && st.drawnView && !sameView;
    st.root.innerHTML = shell(); bindAgePicker(st.root);social.deep();
    if (animateView && !reducedMotion()) {
      const main = $('.d-main');
      if (main) {
        main.classList.add('motion-view-enter');
        main.addEventListener('animationend', (ev) => { if (ev.target === main && ev.animationName === 'nexo-view-in') main.classList.remove('motion-view-enter'); });
      }
    }
    st.drawnView = st.view; st.drawnOwner = uid();
    for (const [selector, top, left] of scrolls) {
      const node = $(selector);
      if (node) { node.scrollTop = top; node.scrollLeft = left; }
    }
    // Background data updates must not reset the reading position.
    if (Number.isFinite(pageScroll) && Math.abs(viewScrollTop() - pageScroll) > 1) scrollViewTo(pageScroll);
    if (st.convos === null && !st.convosLoading) loadConvos();
    if (st.view === 'swipe') bindDrag();
    if (st.view === 'grid') { measureCards(); observeGrid(); } else st.gridObserver?.disconnect();
    refreshVisibleMoods();
    if(st.view==='community'){hubLoadPhotos();if(st.hub.rows===null&&!st.hub.error)hubFetch(true);}
  }
  function drawBadge() {
    const n = st.unreadMsgs, k = interestNew();
    const b = $('#dBadge'), c = $('#dBadgeI'), side = $('#dSideUnread');
    if (side) { side.textContent = n; side.hidden = !n; }
    if (b) { b.textContent = n; b.hidden = !n; }
    if (c) { c.textContent = k; c.hidden = !k; }
    const base = 'Queero Seznamka';
    document.title = n + k ? `(${n + k}) ${base}` : base;
  }

  function authView() {
    const signup = !st.closed && st.authMode === 'signup';
    const reset = st.authMode === 'reset';
    return `<div class="d-auth d-auth-entry">
      <section class="d-auth-intro" ${st.closed ? 'hidden' : ''}>
        <h1>Místo, kam<br> patříš.</h1>
        <p>Seznamka pro LGBTQ+ komunitu. Poznej někoho, s kým si budeš rozumět — na rande, přátelství nebo příjemný chat.</p>
        <span class="d-auth-location">${I('pin')} Celá Česká republika</span>
      </section>
      <section class="d-auth-card glass">
        ${st.closed ? '<a href="../" class="queero-logo queero-gate-logo" aria-label="Queero domů">Queero</a><p class="queero-gate-note">Přístup je pouze pro existující účty.</p>' : ''}
        <div class="d-auth-heading"><h2>${signup ? 'Vytvoř si účet' : reset ? 'Obnova hesla' : 'Přihlásit se'}</h2>
          <p class="muted">${signup ? 'Začni vytvořením svého účtu.' : reset ? 'Zadej e-mail svého účtu.' : 'Vítej zpět v Queero.'}</p></div>
        <form id="dAuth" class="d-form">
          <label class="field"><span>E-mail</span><input name="email" type="email" required autocomplete="email" placeholder="tvuj@email.cz" /></label>
          ${!reset ? `<label class="field"><span>Heslo</span><div class="d-input-wrap"><input name="password" type="password" required minlength="8" autocomplete="${signup ? 'new-password' : 'current-password'}" placeholder="Minimálně 8 znaků" /><button type="button" class="d-pass" data-d="auth-password" aria-label="Zobrazit heslo" aria-pressed="false">${I('eye')}</button></div></label>` : ''}
          ${signup ? `<label class="check"><input type="checkbox" name="adult" required /> Je mi 18 nebo více let</label>
          <p class="muted small">Registrací souhlasíš s ${legalLink('rules', 'Pravidly komunity')}. Jak chráníme tvoje údaje, najdeš v ${legalLink('privacy', 'Zásadách ochrany osobních údajů')}.</p>` : ''}
          <button class="btn btn-grad btn-block" ${st.busy ? 'disabled' : ''}>${signup ? 'Registrovat' : reset ? 'Poslat odkaz' : 'Přihlásit se'}</button>
        </form>
        ${st.emailReady && !signup && !reset ? '<p><button type="button" class="link" data-d="auth-mode" data-m="reset">Zapomenuté heslo?</button></p>' : ''}
        ${legalLink('operator', 'Kontaktovat podporu')}
        <div class="d-auth-links">
          ${signup || reset ? `<span>Už máš účet?</span><button class="link" data-d="auth-mode" data-m="login">Přihlásit se</button>` : st.closed ? '' : `<span>Ještě nemáš účet?</span><button class="link" data-d="auth-mode" data-m="signup">Zaregistrovat se</button>`}
        </div>
      </section>
    </div>`;
  }

  function chips(name, items, sel = [], type = 'checkbox') {
    const list = Array.isArray(items) ? items.map((x) => [x, x]) : Object.entries(items);
    return `<div class="d-chipset">${list.map(([k, l]) => `<label class="d-chk"><input type="${type}" name="${name}" value="${esc(k)}" ${sel.includes(k) ? 'checked' : ''} /><span>${esc(l)}</span></label>`).join('')}</div>`;
  }
  const lookingChecks = (sel = ['date']) => chips('looking', LOOKING, sel);
  function pick(name, cat, val) {
    return `<select name="${name}"><option value="">Neuvedeno</option>${Object.entries(OPT[cat]).map(([k, l]) => `<option value="${k}" ${val === k ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
  }
  // Keep the native select as the submitted field and no-JS fallback.
  function profilePick(label,name,cat,val){
    const choices=OPT[cat], selected=Object.hasOwn(choices,val)?choices[val]:'Neuvedeno';
    const native=pick(name,cat,val).replace('<select ',`<select id="dNative-${name}" aria-labelledby="dLabel-${name}" `);
    return `<div class="field d-choice-field"><label id="dLabel-${name}" for="dNative-${name}">${esc(label)}</label>${native}<button class="d-choice-trigger" type="button" role="combobox" aria-haspopup="listbox" aria-expanded="false" aria-labelledby="dLabel-${name} dValue-${name}"><span id="dValue-${name}" class="d-choice-value">${esc(selected)}</span><svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button></div>`;
  }
  const sec = (title, body, open = true) => `<details class="d-sec" ${open ? 'open' : ''}><summary>${title}</summary><div class="d-sec-body">${body}</div></details>`;

  /* Registrace profilu ve třech krocích. Data drží st.ob, do databáze se uloží až na konci. */
  function discoveryChoice(value) {
    return `<div class="field" role="radiogroup" aria-label="Koho chceš poznat?"><span>Koho chceš poznat?</span>
      ${chips('discover_gender', {men:'Muži', women:'Ženy', any:'Nezáleží'}, [value || 'any'], 'radio')}
      <small class="muted">Volba platí pro Okolí i Swipe. Ostatní ji na profilu neuvidí.</small></div>`;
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

  function shell() {
    const tabs = [['grid', 'Okolí', 'users'], ['swipe', 'Swipe', 'heart'], ['interest', 'Zájem', 'sparkle'], ['community','Momentky','image'], ['chats', 'Zprávy', 'chat'], ['me', 'Profil', 'user']];
    let body = '';
    if (st.view === 'grid') body = gridView();
    if (st.view === 'swipe') body = swipeView();
    if (st.view === 'interest') body = interestView();
    if (st.view === 'chats') body = `<div id="dChatStage" class="d-chat-stage ${st.chatOpening?'is-active':''}">${st.chatOpening?chatLoadingMarkup():chatListMarkup()}</div>`;
    if(st.view==='community') body=hubView();
    if (st.view === 'me') body = meView();
    const n = st.unreadMsgs, k = interestNew();
    const badge = (key) => (key === 'chats' ? `<b id="dBadge" class="d-badge" ${n ? '' : 'hidden'}>${n}</b>` : key === 'interest' ? `<b id="dBadgeI" class="d-badge" ${k ? '' : 'hidden'}>${k}</b>` : '');
    const current = tabs.find(([key]) => key === st.view);
    return `<div class="d-shell ${st.view === 'chats' ? 'd-shell-chat-view d-messenger-shell'+(st.chatOpening?' has-chat':'') : ''}">
      <aside class="d-chat-side" aria-label="Nedávné konverzace">
        <header class="d-side-head"><h2>Zprávy <span class="d-badge" id="dSideUnread" ${n ? '' : 'hidden'}>${n}</span></h2><button class="icon-btn" type="button" data-d="view" data-v="chats" title="Všechny zprávy" aria-label="Všechny zprávy">${I('chat')}</button></header>
        <label class="d-chat-search"><span class="d-search-ic">${I('search')}</span><input id="dChatSearch" type="search" autocomplete="off" placeholder="Hledat konverzaci" aria-label="Hledat konverzaci" value="${esc(st.chatSearch)}"></label>
        <div class="d-side-list" id="dSideChats">${sideChatRows()}</div>
      </aside>
      <section class="d-main" tabindex="0" aria-label="Hlavní obsah">
        <header class="d-view-head"><h1>${current[1]}</h1>${st.view === 'grid' ? `<div class="d-head-actions"><button type="button" class="d-mood-select" data-d="mood-open" ${st.socialReady?'':'hidden'}>${I('sparkle')} <span data-own-mood>Moje nálada</span></button><button type="button" class="icon-btn d-reload" data-d="reload" aria-label="Obnovit okolí" title="Obnovit okolí">${I('refresh')}</button></div>` : st.view==='community'?hubActions():''}</header>
        ${(st.geo === 'denied' || st.geo === 'unsupported') && !st.explore && ['grid', 'swipe'].includes(st.view) ? `<div class="notice">${I('pin')}<span>Bez polohy neuvidíš vzdálenosti. <button class="link" data-d="locate">Povolit polohu</button> nebo <button class="link" data-d="explore">vybrat lokalitu</button>.</span></div>` : ''}
        ${st.me.incognito && ['grid', 'swipe'].includes(st.view) ? `<div class="notice notice-quiet">${I('eyeOff')}<span>Jsi v inkognitu: v Okolí ani ve Swipu tě nikdo nevidí a po prohlížení nezůstane stopa. <button class="link" data-d="incognito">Vypnout</button></span></div>` : ''}
        ${body}
      </section>
      <aside class="d-right-side" aria-label="Navigace a kategorie">
        <nav class="d-tabs" aria-label="Hlavní navigace">${tabs.map(([key, l, ic]) => `<button ${st.view === key ? 'aria-current="page"' : ''} class="${st.view === key ? 'on' : ''}" data-d="view" data-v="${key}">${I(ic)}<span>${l}</span>${badge(key)}</button>`).join('')}</nav>
        ${st.view === 'grid' ? `<section class="d-right-filters" aria-label="Filtry a kategorie">${filterBar(true)}</section>` : ''}
      </aside>
    </div>`;
  }

  function quickRangeFilters() {
    const f=st.filters;
    return `<div class="d-quick-ranges" data-quick-ranges>
      ${slider2('Věk','age',18,99,f.min_age,f.max_age,' let',true)}
      ${distanceSlider(true)}
    </div>`;
  }
  function filterBar(side = false) {
    const f = st.filters, n = activeFilters(f);
    const quick = [
      ['online', '<i class="dot"></i> Online'], ['favorites', I('star') + ' Oblíbení'],
      ['has_photo', 'S fotkou'], ['verified', I('check') + ' Ověření'],
    ];
    const controls = `
      <button class="chip d-fbtn ${n ? 'on' : ''}" data-d="filters" data-filter-count>${I('filter')} Všechny filtry${n ? ` <b class="d-badge">${n}</b>` : ''}</button>
      <button class="chip ${st.explore ? 'on' : ''}" data-d="explore">${I('compass')} ${st.explore ? esc(st.explore.name) : 'Moje poloha'}</button>
      ${quick.map(([k, l]) => `<button class="chip ${f[k] ? 'on' : ''}" data-d="f-toggle" data-k="${k}" aria-pressed="${!!f[k]}">${l}</button>`).join('')}`;
    const tribes = Object.entries(OPT.tribes).map(([k, l]) => `<button class="chip ${f.tribes.includes(k) ? 'on' : ''}" data-d="f-tribe" data-k="${k}" aria-pressed="${f.tribes.includes(k)}">${l}</button>`).join('');
    const reset=`<button class="link small" data-d="f-reset" data-filter-reset ${n?'':'hidden'}>Zrušit vše</button>`;
    if (side) return `<div class="d-side-filter"><div class="d-side-filter-head"><h2>Filtry</h2>${reset}</div>${quickRangeFilters()}<div class="d-side-quick">${controls}</div><h2>Kategorie</h2><div class="d-side-tribes">${tribes}</div></div>`;
    // Mobil: všechno pod tlačítkem Filtry vedle řazení, ať jsou lidi vidět hned.
    const open = !!st.filterPanelOpen;
    return `<section class="d-inline-filter-panel ${open ? 'is-open' : ''}" id="dFilterMore" aria-label="Filtry" ${open ? '' : 'hidden'}>
      <div class="d-filter-row">
        <button class="chip ${st.explore ? 'on' : ''}" data-d="explore">${I('compass')} ${st.explore ? esc(st.explore.name) : 'Moje poloha'}</button>
        ${quick.map(([k, l]) => `<button class="chip ${f[k] ? 'on' : ''}" data-d="f-toggle" data-k="${k}" aria-pressed="${!!f[k]}">${l}</button>`).join('')}
        <button class="chip ${social.friends()?'on':''}" data-q="friends" aria-pressed="${social.friends()}">${social.friends()?'Vypnout režim přátel':'Hledat přátele'}</button>
        <a href="../#komunita?sekce=skupiny" class="chip">Skupiny</a>
      </div>
      <div class="d-side-filter-head"><h2>Věk a vzdálenost</h2>${reset}</div>${quickRangeFilters()}
      <button class="btn btn-ghost btn-sm d-fbtn" data-d="filters" data-filter-count>${I('filter')} Všechny filtry a kategorie${n ? ` <b class="d-badge">${n}</b>` : ''}</button>
    </section>`;
  }
  function filterToggle() {
    const n = activeFilters(st.filters) + (st.explore ? 1 : 0) + (social.friends() ? 1 : 0);
    return `<button type="button" class="chip d-filter-toggle ${n ? 'on' : ''}" data-d="f-panel" aria-expanded="${!!st.filterPanelOpen}" aria-controls="dFilterMore">${I('filter')} Filtry${n ? ` <b class="d-badge">${n}</b>` : ''}</button>`;
  }
  function tile(p, note = '', discover = false) {
    return `<button class="d-tile ${social.boosted.has(p.id)?'q-featured':''}" data-d="open-profile" data-id="${p.id}" aria-label="Profil: ${esc(p.display_name)}">
      ${avatar(p)}
      <span class="d-tile-top">${social.boosted.has(p.id)?`<span class="q-badge">${I('bolt','ic-xs')}Zvýrazněno</span>`:''}${p.is_demo ? '<span class="d-tile-new">Ukázka</span>' : p.is_new ? '<span class="d-tile-new">Nový</span>' : ''}${p.favorite ? `<span class="d-tile-ic" title="Oblíbený">${I('star')}</span>` : ''}${p.has_album ? `<span class="d-tile-ic" title="Má soukromé album">${I('lock')}</span>` : ''}</span>
      <span class="d-tile-info"><span class="d-tile-name">${p.online ? '<i class="dot" title="Online"></i>' : ''}<b>${esc(p.display_name)}${Number.isFinite(p.age) ? ', ' + p.age : ''}</b>${verBadge(p)}</span><small>${note || (p.distance_m != null ? I('pin', 'ic-xs') + ' ' + fmtDist(p.distance_m) : '')}</small>${discover && sharedInterests(p).length ? `<span class="d-shared-hint">${I('heart','ic-xs')} ${sharedInterests(p).length} ${sharedInterests(p).length===1?'společný zájem':sharedInterests(p).length<5?'společné zájmy':'společných zájmů'}</span>` : ''}</span>${discover ? moodMarkup(p.id) : ''}
    </button>`;
  }
  function gridCard(p) {
    return `<article class="d-person-card">${tile(p,'',true)}<div class="d-card-actions"><button data-d="open-profile" data-id="${p.id}">Profil</button><button data-d="chat" data-id="${p.id}">${I('chat')} Napsat</button></div></article>`;
  }
  function gridHeader() {
    const online = st.grid.filter((p) => p.online).length;
    const where = st.explore?.nationwide ? 'v celé ČR' : st.explore ? `· ${esc(st.explore.name)}` : 'v okolí';
    return `<span><b>${st.grid.length}</b> ${st.grid.length === 1 ? 'člověk' : st.grid.length < 5 ? 'lidé' : 'lidí'} ${where}</span>${online ? `<span class="d-online-count"><i class="dot"></i> ${online} online</span>` : ''}`;
  }
  function gridMoreMarkup() {
    return (st.gridMore || st.gridError) ? `<div id="dGridMore" class="d-grid-more"><button class="btn btn-ghost btn-sm" data-d="grid-more" ${st.gridRequest ? 'disabled' : ''}>${st.gridError ? 'Zkusit znovu' : st.gridRequest ? 'Načítám…' : 'Načíst další profily'}</button></div>` : '';
  }
  function appendGridCards(previousCount, appended) {
    const grid = $('.d-grid-browse'), head = $('.d-gridhead'), marker = $('#dGridMore');
    // Keep existing nodes, sticky columns and photo textures mounted during pagination.
    if (!grid || !head || grid.children.length !== previousCount || st.drawnOwner !== uid() || st.drawnView !== 'grid') return false;
    if (appended.length) grid.insertAdjacentHTML('beforeend', appended.map(gridCard).join(''));
    head.innerHTML = gridHeader();
    if (marker) {
      if (st.gridMore || st.gridError) {
        const button = marker.querySelector('button');
        if (button) { button.disabled = false; button.textContent = st.gridError ? 'Zkusit znovu' : 'Načíst další profily'; }
      } else marker.remove();
    } else if (st.gridMore || st.gridError) grid.insertAdjacentHTML('afterend', gridMoreMarkup());
    observeGrid();
    refreshVisibleMoods();
    return true;
  }
  function gridResultsMarkup() {
    if (!st.grid) return `<div class="d-loading" role="status" aria-label="Načítám okolí"><span class="spin"></span></div>`;
    const head = st.grid.length ? `<div class="d-gridhead">${gridHeader()}</div>` : '';
    // Málo lidí poblíž (začátky komunity): nabídnout celou republiku a akce v klubech.
    const few = st.grid.length > 0 && st.grid.length < 6 && !st.explore?.nationwide && !activeFilters(st.filters)
      ? `<div class="d-few">${I('compass')}<div class="grow"><b>Poblíž je zatím málo lidí</b><small>Queero teprve roste. Podívej se po celé republice, nebo zajdi na akci do klubu.</small></div><div class="btn-row"><button class="btn btn-ghost btn-sm" data-d="explore-set" data-i="-2">Celá ČR</button><a class="btn btn-ghost btn-sm" href="../#heaven">Akce v klubech</a></div></div>` : '';
    return social.daily() + head + (st.grid.length ? `<div class="d-grid d-grid-browse">${st.grid.map(gridCard).join('')}</div>${few}` : st.gridError ? '<div class="d-empty">Okolí se nepodařilo načíst.</div>' : emptyGrid()) + gridMoreMarkup();
  }
  function paintGridResults() {
    if(st.view!=='grid')return;
    const results=$('#dGridResults');
    if(!results||st.drawnOwner!==uid()){draw();return;}
    results.setAttribute('aria-busy',String(st.grid===null));
    results.innerHTML=gridResultsMarkup();observeGrid();refreshVisibleMoods();
  }
  function gridView() {
    if(!st.grid)loadGrid();
    return `<div class="d-toolbar">${sortBar()}${filterToggle()}</div>`+filterBar()+`<div class="q-row q-extra"><button class="chip ${social.friends()?'on':''}" data-q="friends" aria-pressed="${social.friends()}">${social.friends()?'Vypnout režim přátel':'Hledat přátele'}</button><a href="../#komunita?sekce=skupiny" class="chip">Skupiny</a></div><div id="dGridResults" aria-busy="${st.grid===null}">${gridResultsMarkup()}</div>`;
  }
  function sortBar() {
    const current = st.filters.sort || 'distance';
    return `<div class="q-row q-sort" role="group" aria-label="Řazení">${[['distance','Podle polohy'],['newest','Nejnovější'],['popular','Populární']].map(([k,l])=>`<button class="chip ${current===k?'on':''}" data-d="sort" data-k="${k}" aria-pressed="${current===k}">${l}</button>`).join('')}</div>`;
  }
  function emptyGrid() {
    const n = activeFilters(st.filters);
    if (n) return `<div class="d-empty">${I('filter')}<h3>Na tyhle filtry teď nikdo nesedí</h3><p class="muted">Máš zapnuté filtry (${n}). Zkus je uvolnit, nebo se podívej do jiné lokality.</p><div class="btn-row"><button class="btn btn-grad" data-d="f-reset">Zrušit filtry</button><button class="btn btn-ghost" data-d="explore">${I('compass')} Jiná lokalita</button></div></div>`;
    if (!st.coords && !st.explore) return `<div class="d-empty">${I('pin')}<h3>Potřebujeme vědět, kde jsi</h3><p class="muted">Okolí řadí lidi podle vzdálenosti. Tvoji přesnou polohu nikomu neukážeme, jen kolik jste od sebe daleko.</p><div class="btn-row"><button class="btn btn-grad" data-d="locate">${I('pin')} Povolit polohu</button><button class="btn btn-ghost" data-d="explore">Vybrat lokalitu</button></div></div>`;
    return `<div class="d-empty">${I('sparkle')}<h3>Zatím tu nikdo není</h3><p class="muted">Zkus se podívat do jiné lokality nebo sem pozvi kamaráda. Queero postupně roste.</p><div class="btn-row"><button class="btn btn-grad" data-d="invite">${I('share')} Pozvat kamarády</button><button class="btn btn-ghost" data-d="explore">${I('compass')} Jiná lokalita</button></div></div>`;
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

  const KM_STEPS = [1, 2, 3, 5, 10, 15, 25, 50, 100, 150, 200, 300, null];
  const kmLabel = (i) => (KM_STEPS[i] == null ? 'Bez omezení' : `do ${KM_STEPS[i]} km`);
  function distanceSlider(quick=false) {
    const nationwide=!!st.explore?.nationwide;
    const index=nationwide?KM_STEPS.length-1:KM_STEPS.indexOf(st.filters.max_km);
    const km=index<0?KM_STEPS.length-1:index;
    const text=nationwide?'Celá ČR':kmLabel(km);
    return `<div class="d-slider" data-kind="km" ${quick?'data-quick-range="km"':''}>
      <div class="d-slider-head"><span>Vzdálenost</span><output>${text}</output></div>
      <div class="d-track d-track-single" style="--a:0%;--b:${(km/(KM_STEPS.length-1))*100}%"><i></i><input type="range" name="km_idx" min="0" max="${KM_STEPS.length-1}" step="1" value="${km}" ${nationwide?'disabled':''} aria-label="Maximální vzdálenost" aria-valuetext="${text}"></div>
      ${quick?`<div class="d-range-edges"><span>1 km</span><span>Bez limitu</span></div>${nationwide?'<button type="button" class="link d-distance-location" data-d="explore">Vybrat konkrétní lokalitu</button>':''}`:''}
    </div>`;
  }
  function slider2(label, key, min, max, lo, hi, unit, quick=false) {
    lo = Math.max(min, Math.min(max, lo)); hi = Math.max(lo, Math.min(max, hi));
    const pct = (v) => ((v - min) / (max - min)) * 100;
    const text=quick?`${lo}–${hi}${unit}`:lo===min&&hi===max?'Všichni':`${lo}–${hi}${unit}`;
    return `<div class="d-slider" data-kind="pair" data-min="${min}" data-max="${max}" data-unit="${unit}" ${quick?'data-quick-range="age"':''}>
      <div class="d-slider-head"><span>${label}</span><output>${text}</output></div>
      <div class="d-track" style="--a:${pct(lo)}%;--b:${pct(hi)}%"><i></i>
        <input type="range" name="min_${key}" min="${min}" max="${max}" step="1" value="${lo}" aria-label="${label} od" aria-valuetext="${lo}${unit}" style="z-index:${lo===hi&&hi===max?3:1}" />
        <input type="range" name="max_${key}" min="${min}" max="${max}" step="1" value="${hi}" aria-label="${label} do" aria-valuetext="${hi}${unit}" style="z-index:2" />
      </div>
      ${quick?'<div class="d-range-edges"><span>18 let</span><span>99 let</span></div>':''}
    </div>`;
  }
  function syncSlider(input) {
    const box = input.closest('.d-slider');
    if (!box) return;
    const track = box.querySelector('.d-track'), out = box.querySelector('output');
    if (box.dataset.kind === 'km') {
      const i = Number(input.value);
      track.style.setProperty('--b', `${(i / (KM_STEPS.length - 1)) * 100}%`);
      out.textContent = input.disabled?'Celá ČR':kmLabel(i);
      input.setAttribute('aria-valuetext',out.textContent);
      return;
    }
    const min = Number(box.dataset.min), max = Number(box.dataset.max), unit = box.dataset.unit;
    const [a, b] = box.querySelectorAll('input');
    let lo = Number(a.value), hi = Number(b.value);
    if (lo > hi) { if (input === a) { lo = hi; a.value = lo; } else { hi = lo; b.value = hi; } }
    track.style.setProperty('--a', `${((lo - min) / (max - min)) * 100}%`);
    track.style.setProperty('--b', `${((hi - min) / (max - min)) * 100}%`);
    a.style.zIndex=lo===hi&&hi===max?'3':'1';b.style.zIndex='2';
    a.setAttribute('aria-valuetext',lo+unit);b.setAttribute('aria-valuetext',hi+unit);
    out.textContent = box.dataset.quickRange ? `${lo}–${hi}${unit}` : lo === min && hi === max ? 'Všichni' : `${lo}–${hi}${unit}`;
  }

  // Commit at the end of a thumb gesture (native change event). Never
  // replace the controls during a request, so focus and keyboard remain stable.
  function quickRangePatch(box) {
    if(!box)return null;
    if(box.dataset.quickRange==='age'){
      const [a,b]=box.querySelectorAll('input[type=range]');
      const lo=Math.max(18,Math.min(99,Number(a.value))),hi=Math.max(lo,Math.min(99,Number(b.value)));
      return Number.isFinite(lo)&&Number.isFinite(hi)?{min_age:lo,max_age:hi}:null;
    }
    if(box.dataset.quickRange==='km'&&!st.explore?.nationwide){
      const input=box.querySelector('input[type=range]'),i=Number(input.value);
      return !input.disabled&&Number.isInteger(i)&&i>=0&&i<KM_STEPS.length?{max_km:KM_STEPS[i]}:null;
    }
    return null;
  }
  function syncQuickRangeControls() {
    for(const box of document.querySelectorAll('[data-quick-range]')){
      if(box.dataset.quickRange==='age'){
        const [a,b]=box.querySelectorAll('input[type=range]');a.value=st.filters.min_age;b.value=st.filters.max_age;syncSlider(a);
      }else{
        const input=box.querySelector('input[type=range]'),index=st.explore?.nationwide?-1:KM_STEPS.indexOf(st.filters.max_km);
        input.value=index<0?KM_STEPS.length-1:index;syncSlider(input);
      }
    }
    const n=activeFilters(st.filters);
    document.querySelectorAll('[data-filter-count]').forEach(button=>{
      button.classList.toggle('on',!!n);button.innerHTML=I('filter')+' Všechny filtry'+(n?` <b class="d-badge">${n}</b>`:'');
    });
    document.querySelectorAll('[data-filter-reset]').forEach(button=>button.hidden=!n);
  }
  function applyQuickRange(input) {
    if(st.view!=='grid'||!uid())return;
    const patch=quickRangePatch(input.closest('[data-quick-range]'));
    if(!patch||Object.entries(patch).every(([k,v])=>st.filters[k]===v))return;
    st.filters={...st.filters,...patch};saveFilters();syncQuickRangeControls();resetGrid();st.deck=null;
    paintGridResults();loadGrid();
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

  function swipeView() {
    if (!st.deck) { loadDeck(); return `<div class="d-loading"><span class="spin"></span></div>`; }
    const modes = [[null, 'Vše'], ...Object.entries(LOOKING)];
    const top = st.deck[0];
    return `<div class="d-swipe">
      <div class="seg d-seg">${modes.map(([k, l]) => `<button class="${st.deckMode === k ? 'on' : ''}" data-d="deck-mode" data-k="${k ?? ''}">${l}</button>`).join('')}</div>
      <div class="deck">${top ? st.deck.slice(0, 3).reverse().map((p, i, a) => swipeCard(p, i === a.length - 1)).join('')
        : `<div class="deck-empty glass">${I('sparkle')}<h3>Pro teď máš prohlédnuto</h3><p class="muted">${st.interest?.likes?.length ? `Čeká na tebe ${st.interest.likes.length}× lajk. Podívej se, kdo to je.` : 'Noví lidé přibývají hlavně večer. Mezitím se podívej, kdo je zrovna poblíž, nebo zkus jinou lokalitu.'}</p>
          <div class="btn-row">${st.interest?.likes?.length ? `<button class="btn btn-grad" data-d="view" data-v="interest">${I('heart')} Kdo mě lajkl</button>` : ''}<button class="btn btn-ghost" data-d="view" data-v="grid">Ukázat okolí</button><button class="btn btn-ghost" data-d="explore">${I('compass')} Jiná lokalita</button></div></div>`}</div>
      ${top ? `<div class="swipe-btns">
        <button class="round round-sm ${isPlus() ? '' : 'is-locked'}" data-d="undo" aria-label="Vrátit poslední swipe" title="Vrátit poslední swipe (Queero+)">${I('undo')}</button>
        <button class="round round-lg" data-d="swipe" data-l="0" aria-label="Přeskočit">${I('x')}</button>
        <button class="round round-sm round-super ${isPlus() ? '' : 'is-locked'}" data-d="super" aria-label="Super like" title="Super like (Queero+)">${I('star')}</button>
        <button class="round round-lg round-like" data-d="swipe" data-l="1" aria-label="Líbí se mi">${I('heart')}</button>
        <button class="round round-sm" data-d="open-profile" data-id="${top.id}" aria-label="Detail profilu">${I('user')}</button>
      </div><p class="center small muted d-hint">Táhni kartu nebo použij šipky ← →. Super like uvidí hned.</p>` : `${isPlus() ? `<div class="center"><button class="btn btn-ghost btn-sm" data-d="undo">${I('undo')} Vrátit poslední swipe</button></div>` : ''}`}
    </div>`;
  }
  function swipeCard(p, isTop) {
    const ph = p.photos || [];
    return `<article class="pcard ${isTop ? 'top' : ''}" data-id="${p.id}" data-i="0">
      ${ph.length ? `<img class="pcard-img" data-queero-photo="${esc(ph[0])}" alt="" decoding="async" fetchpriority="${isTop ? 'high' : 'low'}" draggable="false" />${ph.length > 1 ? `<div class="pcard-dots">${ph.map((_, i) => `<i class="${i ? '' : 'on'}"></i>`).join('')}</div>` : ''}` : avatar(p, 'd-av-card')}
      <div class="stamp stamp-like" aria-hidden="true">Líbí</div><div class="stamp stamp-nope" aria-hidden="true">Další</div>
      <div class="pcard-info">
        <h2>${esc(p.display_name)}${p.age ? `, ${p.age}` : ''} ${verBadge(p)} ${p.online ? '<i class="dot"></i>' : ''}</h2>
        <div class="pcard-meta">${p.distance_m != null ? `${I('pin')} ${fmtDist(p.distance_m)}` : ''} ${p.is_demo ? '<span class="tag">Ukázkový profil</span>' : ''}</div>
        ${p.bio ? `<p>${esc(p.bio)}</p>` : ''}
        <div class="tags">${p.position ? `<span class="pos">${esc(label('position', p.position))}</span>` : ''}${(p.tribes || []).slice(0, 3).map((t) => `<span class="tr">${esc(label('tribes', t))}</span>`).join('')}${(p.looking_for || []).map((k) => `<span class="lf">${LOOKING[k]}</span>`).join('')}</div>
      </div>
    </article>`;
  }

  function interestView() {
    if (!st.interest) { loadInterest(); return `<div class="d-loading"><span class="spin"></span></div>`; }
    const it = st.interest;
    const tabs = [['likes', 'Lajky', it.likes.length], ['views', 'Návštěvy', it.views.length], ['taps', 'Tapy', st.taps.length], ['favorites', 'Oblíbení', it.favorites.length]];
    const t = st.interestTab;
    const since = (x) => (new Date(x.at || x.created_at).getTime() > st.seen ? ' is-fresh' : '');
    let body = '';
    if (t === 'likes') {
      body = it.likes.length ? `<p class="muted small d-int-lead">Tihle lidé ti dali like a ty jsi je ještě neswipnul. Lajkni zpátky a je z toho match.</p>
        <div class="d-grid d-grid-int">${it.likes.map((x) => { const p = st.people[x.id]; return p ? `<div class="d-int${since(x)}">${tile(p, x.super ? '⭐ Super like' : ago(x.at))}
          <div class="d-int-act"><button class="round round-xs" data-d="int-swipe" data-id="${p.id}" data-l="0" aria-label="Přeskočit">${I('x')}</button><button class="round round-xs round-like" data-d="int-swipe" data-id="${p.id}" data-l="1" aria-label="Líbí se mi zpátky">${I('heart')}</button></div></div>` : ''; }).join('')}</div>`
        : emptyInt('heart', 'Zatím žádné nové lajky', 'Lajky přibývají s dobrými fotkami a vyplněným profilem.', profileScore().pct < 100 ? `<button class="btn btn-ghost" data-d="view" data-v="me">Doplnit profil</button>` : `<button class="btn btn-ghost" data-d="view" data-v="swipe">Jít swipovat</button>`);
    }
    if (t === 'views') {
      body = it.views.length ? `<p class="muted small d-int-lead">Kdo si tě za posledních 30 dní prohlédl. Lidé v inkognitu stopu nezanechají${st.me.incognito ? ', a ty teď taky ne' : ''}.</p>
        <div class="d-grid d-grid-int">${it.views.map((x) => { const p = st.people[x.id]; return p ? `<div class="d-int${since(x)}">${tile(p, ago(x.at))}</div>` : ''; }).join('')}</div>`
        : emptyInt('eye', 'Zatím tě nikdo neviděl', 'Jakmile si někdo otevře tvůj profil, uvidíš ho tady.', `<button class="btn btn-ghost" data-d="view" data-v="grid">Prohlédnout okolí</button>`);
    }
    if (t === 'taps') {
      body = st.taps.length ? `<div class="d-grid d-grid-int">${st.taps.map((x) => `<div class="d-int${x.seen ? '' : ' is-fresh'}">${tile(x.p, `${I(TAPS[x.kind][0], 'ic-xs')} ${TAPS[x.kind][1]}, ${ago(x.created_at)}`)}</div>`).join('')}</div>`
        : emptyInt('sparkle', 'Žádné tapy', 'Tap je nejrychlejší způsob, jak dát najevo zájem. Pošli ho z detailu profilu.', '');
    }
    if (t === 'favorites') {
      body = it.favorites.length ? `<div class="d-grid d-grid-int">${it.favorites.map((x) => { const p = st.people[x.id]; return p ? `<div class="d-int">${tile(p, p.online ? 'online' : ago(p.last_active))}</div>` : ''; }).join('')}</div>`
        : emptyInt('star', 'Nikoho nemáš v oblíbených', 'V detailu profilu klikni na hvězdičku a člověk se ti uloží sem. Ví o tom jen ty.', '');
    }
    return `<div class="d-interest">
      <div class="seg d-seg d-seg-int">${tabs.map(([k, l, c]) => `<button class="${t === k ? 'on' : ''}" data-d="int-tab" data-k="${k}">${l}${c ? ` <small>${c}</small>` : ''}</button>`).join('')}</div>
      ${body}
    </div>`;
  }
  const emptyInt = (ic, h, p, btn) => `<div class="d-empty">${I(ic)}<h3>${h}</h3><p class="muted">${p}</p>${btn ? `<div class="btn-row">${btn}</div>` : ''}</div>`;

  // Versioned built-in stickers are stored through the existing text-message API.
  // Only a known sticker ID can render artwork; all other content stays escaped text.
  const STICKERS = Object.freeze([
    { id: 'hello', label: 'Ahoj!' },
    { id: 'wink', label: 'Mrk!' },
    { id: 'cute', label: 'Jsi cute' },
    { id: 'love', label: 'Líbíš se mi' },
    { id: 'laugh', label: 'Haha!' },
    { id: 'kiss', label: 'Pusu' },
    { id: 'hug', label: 'Objímám' },
    { id: 'thanks', label: 'Díky!' },
    { id: 'wow', label: 'Wow!' },
    { id: 'oops', label: 'Ups…' },
    { id: 'night', label: 'Dobrou' },
    { id: 'coffee', label: 'Kafíčko?' },
  ]);
  const getSticker = (id) => STICKERS.find((item) => item.id === id);

  const parseSticker = (body) => {
    const match = typeof body === 'string' && /^\[\[nexo-sticker:v1:([a-z]+)\]\]$/.exec(body);
    return match ? getSticker(match[1]) : undefined;
  };
  const messageSticker = (m) => (!m.image_path && (!m.kind || m.kind === 'text') ? parseSticker(m.body) : undefined);
  const stickerArt = (item) => `<img class="d-sticker-art" src="../assets/stickers/${item.id}.webp" width="320" height="320" alt="${esc(item.label)}" decoding="async" loading="lazy" draggable="false" />`;
  const preview = (c) => {
    if(document.body.classList.contains('q-discreet'))return 'Soukromá zpráva';
    if(gifs.idOf(c.last_body))return 'GIF · GIPHY';
    if (c.last_kind === 'location') return `${I('pin', 'ic-xs')} Poloha`;
    if (c.last_kind === 'album') return `${I('lock', 'ic-xs')} Soukromé album`;
    if (c.last_has_image && !c.last_body) return `${I('image', 'ic-xs')} Obrázek`;
    const sticker = !c.last_has_image && (!c.last_kind || c.last_kind === 'text') && parseSticker(c.last_body);
    if (sticker) return `${I('sticker', 'ic-xs')} Samolepka: ${esc(sticker.label)}`;
    return esc(c.last_body);
  };
  function sideChatRows() {
    if (st.convos === null) return '<div class="d-side-empty" role="status">Načítám zprávy…</div>';
    if (st.convosError && !st.convos?.length) return '<div class="d-side-empty">Zprávy se nepodařilo načíst.<button class="link" data-d="reload-chats">Zkusit znovu</button></div>';
    if (!st.convos?.length) return '<div class="d-side-empty">Až někomu napíšeš, najdeš konverzaci tady.</div>';
    const rows=orderedConvos(filteredConvos());
    if(!rows.length)return '<p class="d-side-empty">Žádná odpovídající konverzace.</p>';
    return rows.map((c) => `<button class="d-side-thread ${c.unread ? 'unread' : ''} ${(st.chat?.other||st.chatOpening?.other)===c.other?'is-active':''}" ${(st.chat?.other||st.chatOpening?.other)===c.other?'aria-current="true"':''} data-d="chat" data-id="${esc(c.other)}">
      <span class="d-side-avatar">${avatar({ ...c, id: c.other })}${c.online ? '<i class="dot" title="Online"></i>' : ''}</span>
      <span class="d-side-copy"><b>${pinMark(c.other)}${esc(c.display_name)}</b><small>${c.last_kind || c.last_body || c.last_has_image ? `${c.last_from_me ? 'Ty: ' : ''}${preview(c)}` : c.is_match ? 'Nový match' : 'Nová konverzace'}</small></span>
      <span class="d-side-meta">${c.last_at ? `<small>${when(c.last_at)}</small>` : ''}${c.unread ? `<b class="d-badge">${Number(c.unread) || 0}</b>` : ''}</span>
    </button>`).join('');
  }

  function filteredConvos() {
    const query=st.chatSearch.trim().toLocaleLowerCase('cs-CZ');
    return (st.convos || []).filter(c=>!query||String(c.display_name||'').toLocaleLowerCase('cs-CZ').includes(query));
  }
  // Nabídka oznámení přímo ve Zprávách, dokud se člověk nerozhodne.
  function notifyOffer() {
    let off = true;
    try { off = !window.PushManager || window.Notification?.permission !== 'default' || localStorage.getItem('queero-notify-later') || localStorage.getItem('queero-notify:' + uid()); } catch {}
    return off ? '' : `<div class="notice d-notify">${I('chat')}<span>Ať ti neuteče zpráva.</span><div><button class="btn btn-grad btn-sm" data-d="notify-device">Zapnout oznámení</button><button class="btn btn-ghost btn-sm" data-d="notify-later">Teď ne</button></div></div>`;
  }
  function chatsView() {
    if (!st.convos) return `<div class="d-loading" role="status"><span class="spin"></span></div>`;
    if (st.convosError && !st.convos.length) return `<div class="d-empty"><h3>Zprávy se nepodařilo načíst</h3><button class="btn btn-ghost" data-d="reload-chats">Zkusit znovu</button></div>`;
    const rows = filteredConvos();
    if (!rows.length && st.chatSearch.trim() && st.convos.length) return '<p class="d-chat-list-message muted">Žádná odpovídající konverzace.</p>';
    const newMatches = rows.filter((c) => c.is_match && !st.pins.has(c.other) && !c.last_body && !c.last_has_image && !c.last_kind);
    const threads = orderedConvos(rows.filter(c => !newMatches.includes(c)));
    const suggest = (st.grid || []).filter((p) => p.online && !st.convos.some((c) => c.other === p.id)).slice(0, 8);
    return `<div class="d-chats">
      ${notifyOffer()}
      ${newMatches.length ? `<section><h3 class="col-title">${I('heart')} Nové matche <small class="muted">napiš jako první</small></h3><div class="d-row">${newMatches.map((c) => `
        <button class="d-mini unseen" data-d="chat" data-id="${c.other}">${avatar({ ...c, id: c.other })}<small>${esc(c.display_name)}</small></button>`).join('')}</div></section>` : ''}
      <section${!threads.length && newMatches.length ? ' hidden' : ''}><h3 class="col-title"${!threads.length ? ' hidden' : ''}>Konverzace</h3>
      ${threads.length ? `<div class="d-threads">${threads.map((c) => `
        <button class="d-thread ${c.unread ? 'unread' : ''}" data-d="chat" data-id="${c.other}">
          ${avatar({ ...c, id: c.other })}
          <div class="grow"><b>${pinMark(c.other)}${esc(c.display_name)} ${c.online ? '<i class="dot"></i>' : ''} ${c.is_match ? I('heart', 'ic-xs ic-match') : ''}</b>
          <span class="muted small d-prev">${c.last_from_me ? `<span class="d-tick ${c.last_read ? 'is-read' : ''}" title="${c.last_read ? 'Přečteno' : 'Odesláno'}">${I(c.last_read ? 'checkCircle' : 'check', 'ic-xs')}</span>` : ''}${c.last_kind || c.last_body || c.last_has_image ? preview(c) : 'Nový match'}</span></div>
          <div class="d-thread-r"><small class="muted">${c.last_at ? when(c.last_at) : ''}</small>${c.unread ? `<b class="d-badge">${c.unread}</b>` : ''}</div>
        </button>`).join('')}</div>`
      : `<div class="d-empty d-empty-sm">${I('chat')}<h3>Zatím žádné zprávy</h3><p class="muted">Najdi někoho, s kým si budeš rozumět.</p>
        ${suggest.length ? `<div class="d-row d-suggest">${suggest.map((p) => `<button class="d-mini" data-d="chat" data-id="${p.id}">${avatar(p)}<small>${esc(p.display_name)}</small></button>`).join('')}</div>` : `<div class="btn-row"><button class="btn btn-ghost" data-d="view" data-v="grid">Prohlédnout okolí</button></div>`}</div>`}</section>
    </div>`;
  }
  // čas zprávy: dnes jen hodina, jinak den
  const when = (ts) => {
    const d = new Date(ts), n = new Date();
    if (d.toDateString() === n.toDateString()) return time(ts);
    const y = new Date(n); y.setDate(n.getDate() - 1);
    if (d.toDateString() === y.toDateString()) return 'včera';
    return d.toLocaleDateString('cs-CZ', { day: 'numeric', month: 'numeric' });
  };

  function profileScore(m = st.me) {
    const items = [
      [25, (m.photos || []).length > 0, 'fotku', 'photos'],
      [15, (m.bio || '').trim().length >= 20, 'pár vět o sobě', 'basic'],
      [10, !!m.position, 'pozici', 'body'],
      [10, !!(m.height_cm || m.body_type), 'výšku nebo postavu', 'body'],
      [10, (m.tribes || []).length > 0, 'kmen', 'tribes'],
      [10, (m.tags || []).length >= 3, 'aspoň 3 zájmy', 'tags'],
      [5, (m.photos || []).length >= 3, 'další fotky', 'photos'],
      [5, !!m.relationship, 'vztah', 'meet'],
      [5, (m.meet_at || []).length > 0, 'kde se setkat', 'meet'],
      [5, (m.languages || []).length > 0, 'jazyky', 'id'],
    ];
    const pct = items.reduce((a, [w, ok]) => a + (ok ? w : 0), 0);
    return { pct, missing: items.filter(([, ok]) => !ok).map(([, , l, sec]) => [l, sec]) };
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
  function loadQr() {
    if (window.qrcode) return Promise.resolve();
    return loadQr.task ||= new Promise((resolve) => {
      const s = document.createElement('script');
      s.src = $('#qrLib')?.href || ''; s.onload = resolve; s.onerror = () => { loadQr.task = null; s.remove(); resolve(); };
      document.head.append(s);
    });
  }
  async function memberCard() {
    const owner = uid();
    const [{ data, error }] = await Promise.all([sb.rpc('my_card'), loadQr()]);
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
  let appearanceRevision = 0, appearanceQueue = Promise.resolve();
  function appearanceSettings() {
    const current = window.NexoTheme?.get() || 'dark';
    return `<div class="d-appearance-grid" role="group" aria-label="Vzhled aplikace">${appearanceOptions.map(([key, title]) =>
      `<button type="button" class="d-theme-choice" data-d="appearance" data-theme="${key}" aria-pressed="${current === key}">
        <span class="d-theme-preview" data-preview="${key}" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
        <span class="d-theme-label">${title}<span class="d-theme-check">${I('check')}</span></span>
      </button>`).join('')}</div>`;
  }
  async function loadAppearance(owner) {
    if (!window.NexoTheme || !owner) return;
    const revision = appearanceRevision;
    try {
      const { data, error } = await sb.from('member_preferences').select('appearance').eq('user_id', owner).maybeSingle();
      if (!error && uid() === owner && revision === appearanceRevision && window.NexoTheme.valid(data?.appearance)) window.NexoTheme.set(data.appearance, false);
    } catch { /* cached appearance is available offline */ }
  }
  function changeAppearance(value) {
    const theme = window.NexoTheme, owner = uid();
    if (!theme?.valid(value) || !owner) return;
    theme.set(value, false);
    const revision = ++appearanceRevision;
    appearanceQueue = appearanceQueue.catch(() => {}).then(async () => {
      if (uid() !== owner || revision !== appearanceRevision) return;
      try {
        const { error } = await sb.from('member_preferences').upsert({ user_id: owner, appearance: value }, { onConflict: 'user_id' });
        if (error) throw error;
      } catch {
        if (uid() === owner && revision === appearanceRevision) toast('Vzhled je uložený v tomto prohlížeči, synchronizace se nezdařila.');
      }
    });
  }

  window.addEventListener('nexo-theme-change', e => { if (uid()) changeAppearance(e.detail); });

  function newBlockedState(){return {rows:null,loading:false,error:false,pending:null};}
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
      const {data,error}=await sb.rpc('nexo_blocked_accounts');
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
      const {data,error}=await sb.rpc('nexo_unblock_account',{p_other:id});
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

  /* ---------- Soukromé album ---------- */
  async function signAlbum(rows) {
    if (!rows.length) return rows;
    const { data } = await sb.storage.from('albums').createSignedUrls(rows.map((r) => r.path), 3600);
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
      sb.from('album_photos').select('*').eq('owner', uid()).order('created_at'),
      sb.from('album_shares').select('*').eq('owner', uid()),
    ]);
    st.album = await signAlbum(rows || []);
    st.albumShares = shares || [];
    await people(st.albumShares.map((x) => x.viewer));
    if (st.view === 'me' && !$('#modal.open')) draw();
  }
  async function openAlbum(owner) {
    const p = await person(owner);
    const { data: rows, error } = await sb.from('album_photos').select('*').eq('owner', owner).order('created_at');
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

  /* ---------- Detail profilu ---------- */
  function facts(p) {
    const rows = [];
    const add = (l, v) => v && rows.push(`<dt>${l}</dt><dd>${v}</dd>`);
    add('Výška / váha', [p.height_cm && `${p.height_cm} cm`, p.weight_kg && `${p.weight_kg} kg`].filter(Boolean).join(', '));
    add('Postava', p.body_type && label('body_type', p.body_type));
    add('Pozice', p.position && label('position', p.position));
    add('Kmeny', (p.tribes || []).map((t) => label('tribes', t)).join(', '));
    add('Vztah', p.relationship && label('relationship', p.relationship));
    add('Kde se setkat', (p.meet_at || []).map((t) => label('meet_at', t)).join(', '));
    add('NSFW fotky', p.nsfw && label('nsfw', p.nsfw));
    add('Identita', [p.gender && label('gender', p.gender), p.pronouns && `(${esc(p.pronouns)})`].filter(Boolean).join(' '));
    add('HIV status', p.hiv_status && label('hiv_status', p.hiv_status) + (p.last_tested ? ` <span class="muted">(test ${new Date(p.last_tested).toLocaleDateString('cs-CZ')})</span>` : ''));
    add('Kouření', p.smoking && label('smoking', p.smoking));
    add('Jazyky', (p.languages || []).map(esc).join(', '));
    return rows.length ? `<dl class="d-facts">${rows.join('')}</dl>` : '';
  }
  const profileName = (p) => esc(p.display_name) + (p.age != null && Number.isFinite(Number(p.age)) ? ', ' + Number(p.age) : '');
  function profileDetail(p, self) {
    const ph = p.photos || [];
    const detailFacts = facts(p);
    const common = self ? [] : sharedInterests(p);
    return `<div class="d-profile d-profile-detail">
      <header class="d-profile-top">
        <div class="d-profile-identity">
          <h2><span class="d-profile-name">${profileName(p)}</span> ${verBadge(p)}</h2>
          <p class="d-meta">${p.distance_m != null ? `<span>${I('pin')} ${fmtDist(p.distance_m)}${st.explore && !st.explore.nationwide ? '' : ' od tebe'}</span>` : ''}<span class="${p.online && !self ? 'is-on' : ''}">${self ? 'Tvůj profil' : p.online ? 'Online' : ago(p.last_active)}</span>${p.is_new ? '<span class="tag">Nový na Queero</span>' : ''}${p.is_demo ? '<span class="tag">Ukázkový profil</span>' : ''}</p>
        </div>
        ${self ? '' : `<div class="d-profile-controls">
          ${profileList(p.id).length > 1 ? `<div class="d-profile-nav" role="group" aria-label="Procházení profilů"><button type="button" class="icon-btn" data-d="profile-step" data-step="-1" aria-label="Předchozí profil">${I('arrowLeft')}</button><span id="dProfilePosition" aria-live="polite"></span><button type="button" class="icon-btn" data-d="profile-step" data-step="1" aria-label="Další profil">${I('arrowRight')}</button></div>` : ''}
          <button type="button" class="icon-btn d-fav ${p.favorite ? 'on' : ''}" data-d="fav" data-id="${esc(p.id)}" aria-pressed="${p.favorite ? 'true' : 'false'}" aria-label="${p.favorite ? 'Odebrat z oblíbených' : 'Přidat do oblíbených'}" title="Oblíbené">${I('star')}</button>
        </div>`}
      </header>
      <div class="d-profile-layout">
        <section class="d-profile-media" aria-label="Fotografie">
          <div class="d-profile-caption" aria-hidden="true"><b>${profileName(p)} ${verBadge(p)}</b><span>${[p.distance_m != null ? `${I('pin')} ${fmtDist(p.distance_m)}` : '', self ? 'Tvůj profil' : p.online ? '<i class="dot"></i> Online' : ago(p.last_active)].filter(Boolean).join(' · ')}</span></div>
          ${ph.length ? `<div class="d-gallery" id="dProfileGallery">${ph.map((x, i) => `<img data-queero-photo="${esc(x)}" alt="Fotografie ${i + 1}" loading="${i > 1 ? 'lazy' : 'eager'}" decoding="async" draggable="false" />`).join('')}</div>
            ${ph.length > 1 ? `<div class="d-gallery-controls"><button class="icon-btn" data-d="gallery-step" data-step="-1" aria-label="Předchozí fotografie" disabled>${I('arrowLeft')}</button><span id="dGalleryCounter" aria-live="polite">1 / ${ph.length}</span><button class="icon-btn" data-d="gallery-step" data-step="1" aria-label="Další fotografie">${I('arrowRight')}</button></div>` : ''}` : `<div class="d-profile-no-photo" role="img" aria-label="Bez profilové fotografie">${avatar(p, 'd-profile-initials')}</div>`}
        </section>
        <section class="d-profile-body">
          ${moodMarkup(p.id)}
          <div class="q-row">${!self&&social.score(p)!==null?`<span title="Společné zájmy dělené všemi různými zájmy obou profilů">${social.score(p)} % shoda zájmů</span>`:''}<button class="chip" data-q="share" data-id="${esc(p.id)}">Sdílet profil</button></div><div id="qExtra-${esc(p.id)}"></div>
          ${common.length ? `<div class="d-common-interests"><h3>${I('heart')} Máte společné zájmy</h3><div class="tags">${common.map(t=>`<span>${esc(t)}</span>`).join('')}</div></div>` : ''}
          ${(p.looking_for || []).length ? `<div class="d-profile-section"><h3>Hledám</h3><div class="tags">${p.looking_for.map((k) => `<span class="lf">${esc(LOOKING[k] || k)}</span>`).join('')}</div></div>` : ''}
          ${p.bio ? `<div class="d-profile-section"><h3>O mně</h3><p class="d-profile-bio">${esc(p.bio)}</p></div>` : ''}
          ${detailFacts ? `<div class="d-profile-section"><h3>Informace</h3>${detailFacts}</div>` : ''}
          ${(p.tags || []).length ? `<div class="d-profile-section"><h3>Zájmy</h3><div class="tags d-interests">${p.tags.map((t) => `<span>${esc(t)}</span>`).join('')}</div></div>` : ''}
          ${!self && p.has_album ? (p.album_shared_with_me
            ? `<button class="d-albumcta" data-d="album-open" data-id="${esc(p.id)}">${I('lock')}<span><b>Soukromé album</b><small class="muted">Sdílí ho s tebou. Otevřít</small></span></button>`
            : `<div class="d-albumcta is-locked">${I('lock')}<span><b>Má soukromé album</b><small class="muted">Uvidíš ho, až ti ho v chatu nasdílí.</small></span></div>`) : ''}
          ${String(p.prompt||'').trim()?'<div class="d-profile-section"><h3>Začni konverzaci</h3><p>'+esc(p.prompt)+'</p></div>':''}
          ${self ? '<p class="muted small">Takhle tvůj profil vidí ostatní.</p>' : `<div class="d-danger">${experience.ready?'<button class="link" data-d="hide-profile" data-id="'+esc(p.id)+'">Skrýt z Okolí</button>':''}<button class="link" data-d="block" data-id="${esc(p.id)}">Blokovat</button><button class="link" data-d="report" data-id="${esc(p.id)}">Nahlásit</button></div>`}
        </section>
      </div>
      ${self ? '' : `<footer class="d-profile-footer">
        <div class="d-tapbar">${SEND_TAPS.map((k) => `<button class="btn btn-ghost btn-sm" data-d="tap" data-id="${esc(p.id)}" data-k="${k}">${I(TAPS[k][0], 'ic-xs')} ${TAPS[k][1]}</button>`).join('')}</div>
        <div class="d-actions">
          <button class="btn btn-grad" data-d="chat" data-id="${esc(p.id)}">${I('chat')} Napsat</button>
          ${p.is_match ? `<span class="d-matched">${I('heart')} Match</span>` : `<button class="btn btn-ghost ${st.likedProfiles.has(p.id) ? 'is-liked' : ''}" data-d="like" data-id="${esc(p.id)}" ${st.likedProfiles.has(p.id) ? 'disabled' : ''}>${I('heart')} ${st.likedProfiles.has(p.id) ? 'Líbí se ti' : 'Líbí se mi'}</button>`}
        </div></footer>`}
    </div>`;
  }
  function profileList(id) {
    const interest = [st.interest?.likes, st.interest?.views, st.interest?.favorites];
    const lists = st.view === 'interest' ? [...interest,st.grid,st.deck] : st.view === 'swipe' ? [st.deck,st.grid,...interest] : [st.grid,st.deck,...interest];
    return (lists.find((l) => l?.some((p) => p.id === id)) || []).map((p) => p.id);
  }
  function updateProfileNav() {
    const ids = profileList(st.profileId), i = ids.indexOf(st.profileId);
    const prev = $('[data-d="profile-step"][data-step="-1"]'), next = $('[data-d="profile-step"][data-step="1"]');
    if (prev) prev.disabled = i <= 0;
    if (next) next.disabled = i < 0 || (i >= ids.length - 1 && !(st.view === 'grid' && st.gridMore));
    const label = $('#dProfilePosition'); if (label) label.textContent = i >= 0 ? `${i + 1} / ${ids.length}` : '';
  }
  async function stepProfile(step) {
    const id = st.profileId;
    if (!id) return;
    let ids = profileList(id), i = ids.indexOf(id);
    if (step > 0 && i === ids.length - 1 && st.view === 'grid' && st.gridMore) {
      await loadGrid(); if (st.profileId !== id) return;
      ids = profileList(id); i = ids.indexOf(id);
    }
    if (i >= 0 && ids[i + step]) await openProfile(ids[i + step], step);
  }
  // Keep the dialog and backdrop mounted when paging through members.
  // Decode the next first photograph in advance, with a short deadline for slow networks.
  async function prepareProfilePhoto(p) {
    const path = p.photos?.[0];
    if (!path) return;
    const image = new Image();
    let timer;
    const ready=photoUrl(path).then(source=>{if(!source)return;image.src=source;return typeof image.decode==='function'?image.decode().catch(()=>{}):undefined;});
    await Promise.race([ready,new Promise(resolve=>{timer=setTimeout(resolve,140);})]);
    clearTimeout(timer);
  }
  /* ---------- Profil na telefonu: gesta a plynulé otevření ---------- */
  const phone = () => window.matchMedia('(max-width: 720px)').matches;
  // Tažením dolů se profil zavře, do strany se přejde na dalšího člověka. Více fotek se nejdřív prolistuje.
  function bindProfileGestures(dialog) {
    let g = null;
    const detail = () => dialog.querySelector('.d-profile-detail:not(.d-profile-leaving)');
    const backdrop = () => dialog.parentElement?.querySelector('.modal-backdrop');
    const canStep = (step) => { const b = dialog.querySelector(`[data-d="profile-step"][data-step="${step}"]`); return !!b && !b.disabled; };
    // Vodorovný posuvník pod prstem má přednost, dokud se má kam posunout.
    const scrolls = (from, dx) => {
      for (let n = from; n && n !== dialog; n = n.parentElement) {
        if (n.scrollWidth <= n.clientWidth + 1 || !/auto|scroll/.test(getComputedStyle(n).overflowX)) continue;
        if (dx < 0 ? n.scrollLeft < n.scrollWidth - n.clientWidth - 2 : n.scrollLeft > 2) return true;
      }
      return false;
    };
    const settle = (node, from) => {
      if (!node) return;
      node.style.transform = '';
      if (!reducedMotion()) node.animate([{ transform: from }, { transform: 'none' }], { duration: 200, easing: 'cubic-bezier(.2,.8,.2,1)' });
    };
    const reset = () => {
      const was = g; g = null;
      if (!was?.axis) return;
      if (was.axis === 'y') { settle(dialog, `translateY(${was.move}px)`); dialog.classList.remove('is-pulled'); const b = backdrop(); if (b) b.style.opacity = ''; }
      if (was.axis === 'x') settle(was.node, `translateX(${was.move}px)`);
    };
    dialog.addEventListener('touchstart', (ev) => {
      if (ev.touches.length !== 1) { reset(); return; }
      if (!phone() || dialog.dataset.busy || (window.visualViewport?.scale || 1) > 1.01 || ev.target.closest('input,textarea,select,audio,iframe')) return;
      const t = ev.touches[0];
      g = { x: t.clientX, y: t.clientY, target: ev.target, axis: '', move: 0, last: 0, at: ev.timeStamp, speed: 0, node: detail(), id: st.profileId };
    }, { passive: true });
    dialog.addEventListener('touchmove', (ev) => {
      if (!g) return;
      const t = ev.touches[0], dx = t.clientX - g.x, dy = t.clientY - g.y;
      if (!g.axis) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) < 6) return;
        const edge = g.x < 24 || g.x > innerWidth - 24; // okraj patří gestu Zpět v telefonu
        const side = Math.abs(dx) > Math.abs(dy) * 1.3 && !edge && !scrolls(g.target, dx) && (canStep(1) || canStep(-1));
        const down = dy > Math.abs(dx) * 1.2 && (dialog.querySelector('.d-profile-layout')?.scrollTop || 0) <= 0;
        if (!ev.cancelable || (!side && !down)) { g = null; return; }
        g.axis = side ? 'x' : 'y';
        if (down) dialog.classList.add('is-pulled');
      }
      if (ev.cancelable) ev.preventDefault();
      const raw = g.axis === 'x' ? dx : dy, dt = ev.timeStamp - g.at;
      if (dt > 0) { g.speed = (raw - g.last) / dt; g.last = raw; g.at = ev.timeStamp; }
      if (g.axis === 'x') { g.move = canStep(dx < 0 ? 1 : -1) ? dx : dx * .25; g.node.style.transform = `translateX(${g.move}px)`; }
      else {
        g.move = Math.max(0, dy); dialog.style.transform = `translateY(${g.move}px)`;
        const b = backdrop(); if (b) b.style.opacity = String(Math.max(0, 1 - g.move / innerHeight));
      }
    }, { passive: false });
    dialog.addEventListener('touchcancel', reset, { passive: true });
    dialog.addEventListener('touchend', async (ev) => {
      if (!g?.axis) { g = null; return; }
      const { axis, move, node, id } = g, speed = ev.timeStamp - g.at > 90 ? 0 : g.speed;
      if (axis === 'y') {
        if (move < 120 && !(move > 36 && speed > .5)) { reset(); return; }
        g = null; dialog.dataset.busy = '1';
        if (!reducedMotion()) {
          const o = { duration: 190, easing: 'ease-out', fill: 'forwards' };
          backdrop()?.animate([{ opacity: 0 }], o);
          await dialog.animate([{ transform: `translateY(${move}px)` }, { transform: 'translateY(100%)' }], o).finished.catch(() => {});
        }
        if (dialog.isConnected && st.profileId === id) closeModal();
        return;
      }
      const step = move < 0 ? 1 : -1;
      if (!canStep(step) || (Math.abs(move) < 80 && !(Math.abs(move) > 30 && speed * -step > .4))) { reset(); return; }
      g = null; dialog.dataset.busy = '1'; node.dataset.drag = move;
      try { await stepProfile(step); } finally {
        delete dialog.dataset.busy;
        // Další profil se nenačetl: karta se vrátí na místo.
        if (node.isConnected && !node.classList.contains('d-profile-leaving')) { delete node.dataset.drag; settle(node, `translateX(${move}px)`); }
      }
    }, { passive: true });
  }
  // Fotka (nebo písmeno), ze které se profil otevírá.
  function photoSource(el, id) {
    if (!el || !phone() || reducedMotion() || $('#modal.open')) return null;
    const card = el.closest('.d-person-card') || (st.view === 'swipe' ? $(`.pcard.top[data-id="${CSS.escape(id)}"]`) : null) || el;
    const node = card.querySelector('.pcard-img, .d-av');
    const img = node?.matches('img') ? node : node?.querySelector('img');
    return node && (!img || img.naturalWidth) ? { node, img, card } : null;
  }
  function flyPhoto(source) {
    const root = $('#modal'), dialog = root.querySelector('.modal-profile'), media = dialog?.querySelector('.d-profile-media');
    if (!source?.node.isConnected || !media || !dialog.animate) return;
    const a = source.node.getBoundingClientRect();
    if (a.width < 20 || a.bottom < 0 || a.top > innerHeight) return;
    root.classList.add('is-morph'); // místo vyjetí zespodu
    const b = media.getBoundingClientRect(), big = dialog.querySelector('.d-gallery img'), letter = dialog.querySelector('.d-profile-initials');
    if (!b.width || !b.height || !!source.img !== !!big || (!big && !letter)) { root.classList.remove('is-morph'); return; }
    const fly = document.createElement('div');
    fly.className = 'd-fly'; fly.setAttribute('aria-hidden', 'true');
    Object.assign(fly.style, { left: b.left + 'px', top: b.top + 'px', width: b.width + 'px', height: b.height + 'px' });
    if (big) {
      const src = source.img.getAttribute('src'), img = new Image(), box = document.createElement('div');
      img.decoding = 'sync'; img.src = src; box.className = 'd-av'; box.append(img); fly.append(box);
      // Než se stáhne velká fotka, zůstane v detailu její náhled.
      if (!big.naturalWidth) {
        big.dataset.preview = '1'; big.style.background = `url("${src}") center / cover`;
        big.addEventListener('load', () => { big.style.background = ''; delete big.dataset.preview; }, { once: true });
      }
    } else fly.append(letter.cloneNode(true));
    const s = Math.max(a.width / b.width, a.height / b.height), cx = (b.width - a.width / s) / 2, cy = (b.height - a.height / s) / 2;
    const r = Math.max(...[source.node, source.card].map((n) => parseFloat(getComputedStyle(n).borderTopLeftRadius) || 0)) / s;
    const o = { duration: 280, easing: 'cubic-bezier(.2,.8,.2,1)' };
    root.append(fly); dialog.classList.add('is-flying');
    dialog.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: 'ease-out' });
    const span = fly.querySelector('.d-profile-initials span'), from = source.node.querySelector('span');
    if (span && from) {
      const c = getComputedStyle(span), k = parseFloat(getComputedStyle(from).fontSize) / s / parseFloat(c.fontSize);
      span.animate([{ transform: `scale(${k})` }, { transform: c.transform === 'none' ? 'none' : c.transform }], o);
    }
    const done = () => { fly.remove(); dialog.classList.remove('is-flying'); };
    fly.animate([
      { transform: `translate(${a.left + a.width / 2 - b.left - b.width / 2}px,${a.top + a.height / 2 - b.top - b.height / 2}px) scale(${s})`, clipPath: `inset(${cy}px ${cx}px round ${r}px)` },
      { transform: 'none', clipPath: 'inset(0px 0px round 0px)' },
    ], o).finished.then(done, done);
  }
  function swapProfileContent(html, direction) {
    const dialog = $('#modal.open .modal-profile');
    const old = dialog?.querySelector('.d-profile-detail:not(.d-profile-leaving)');
    if (!old || !direction) { modal(html, 'modal-profile'); bindProfileGestures($('#modal .modal-profile')); return; }
    // A quick second navigation interrupts any previous animation cleanly.
    dialog.querySelectorAll('.d-profile-leaving').forEach((el) => el.remove());
    old.classList.remove('d-profile-entering');
    const template = document.createElement('template');
    template.innerHTML = html.trim();
    const next = template.content.firstElementChild;
    const reduced = reducedMotion();
    if (reduced) { old.replaceWith(next); return; }
    // New content is first so any selectors and actions always address the current profile.
    old.inert = true;
    old.setAttribute('aria-hidden', 'true');
    old.querySelectorAll('[id], [data-d]').forEach((el) => { el.removeAttribute('id'); el.removeAttribute('data-d'); });
    old.classList.add('d-profile-leaving');
    old.style.setProperty('--profile-direction', direction > 0 ? 1 : -1);
    next.classList.add('d-profile-entering');
    next.style.setProperty('--profile-direction', direction > 0 ? 1 : -1);
    old.before(next);
    const drag = old.dataset.drag;
    if (drag !== undefined) {
      // Přechod tažením: nový profil přijede z té strany, kam se táhlo.
      const o = { duration: 220, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'forwards' };
      old.style.animation = next.style.animation = 'none';
      old.animate([{ transform: `translateX(${drag}px)` }, { transform: `translateX(${direction > 0 ? -100 : 100}%)` }], o);
      next.animate([{ transform: `translateX(calc(${direction > 0 ? 100 : -100}% + ${drag}px))` }, { transform: 'none' }], { ...o, fill: 'none' });
    }
    let timer;
    const cleanup = (ev) => {
      if (ev && ev.target !== next) return;
      clearTimeout(timer); next.removeEventListener('animationend', cleanup);
      old.remove(); next.classList.remove('d-profile-entering'); next.style.animation = '';
    };
    next.addEventListener('animationend', cleanup);
    timer = setTimeout(cleanup, 230);
  }
  async function openProfile(id, direction = 0, from = null) {
    if (st.profilePending?.id === id && st.profilePending.seq === st.profileSeq) return;
    const seq = ++st.profileSeq;
    if(st.chatOpening){st.chatSeq++;st.chatOpening=null;historyReplaceChatList();draw();}
    const pending = st.profilePending = { id, seq };
    const self = id === uid();
    let p, asked = null;
    try {
      if (self) p = { ...st.me, id: uid(), age: st.me.age_years };
      else {
        // Oba dotazy najednou, ať se profil otevře dřív.
        if (experience.ready) asked = experienceRpc('queero_profile_prompt', { p_peer: id }).catch(() => undefined);
        const { data, error } = await sharedRead('person:' + id, () => sb.rpc('profile_cards', { p_ids: [id] }));
        if (error) throw error;
        if (seq !== st.profileSeq) return;
        if (data?.[0]) p = st.people[id] = { ...st.people[id], ...data[0] };
      }
      if(p&&experience.ready){try{const prompt=self?experience.settings.prompt:await asked;if(prompt!==undefined)p.prompt=prompt;}catch{}if(self&&experience.settings.hide_health){p.hiv_status=null;p.last_tested=null;}}
      if (!p) { if (seq === st.profileSeq) toast('Profil není dostupný'); return; }
      if (direction) await prepareProfilePhoto(p);
    } catch (error) {
      if (seq === st.profileSeq) toast(esc(errText(error)));
      return;
    } finally { if (st.profilePending === pending) st.profilePending = null; }
    if (seq !== st.profileSeq) return;
    if (!self) sb.rpc('view_profile', { p_target: id });
    st.profileId = id;
    const source = direction ? null : photoSource(from, id);
    swapProfileContent(profileDetail(p, self), direction);
    if (source) flyPhoto(source);
    social.extras(p);
    refreshVisibleMoods();
    updateProfileNav();
    const gallery = $('#dProfileGallery');
    if (gallery) {
      gallery.addEventListener('scroll', () => { if (st.profileId === id && gallery.isConnected) syncGallery(gallery); }, { passive: true });
      gallery.addEventListener('dblclick', (ev) => { if (!self && ev.target.matches('img')) { ev.preventDefault(); likeProfile(id); } });
    }
    const ids = profileList(id), index = ids.indexOf(id);
    for (const n of [ids[index - 1], ids[index + 1]]) {
      const path = st.people[n]?.photos?.[0];
      if(path) photoUrl(path);
    }
    if (st.view === 'grid' && index >= ids.length - 3 && st.gridMore && !st.gridError) loadGrid();
  }
  async function likeProfile(id) {
    if (!id || id === uid() || st.likedProfiles.has(id) || st.people[id]?.is_match) return;
    st.likedProfiles.add(id);
    const button = $('[data-d="like"]');
    if (button && button.dataset.id === id) { button.disabled = true; button.classList.add('is-liked'); button.innerHTML = I('heart') + ' Líbí se ti'; }
    try {
      const { data: matched, error } = await sb.rpc('swipe', { p_target: id, p_liked: true });
      if (error) throw error;
      if (st.deck) st.deck = st.deck.filter((p) => p.id !== id);
      if (st.interest) st.interest.likes = st.interest.likes.filter((x) => x.id !== id);
      if (matched) { loadConvos(); const p = await person(id, true); if (p && st.profileId === id) matchModal(p); }
      else toast(I('heart') + ' Like odeslán');
    } catch (error) {
      st.likedProfiles.delete(id);
      if (button?.isConnected) { button.disabled = false; button.classList.remove('is-liked'); button.innerHTML = I('heart') + ' Líbí se mi'; }
      toast(esc(errText(error)));
    }
  }
  function syncGallery(gallery) {
    const total = gallery.children.length;
    const i = Math.max(0, Math.min(total - 1, Math.round(gallery.scrollLeft / (gallery.clientWidth || 1))));
    const counter = $('#dGalleryCounter');
    if (counter) counter.textContent = `${i + 1} / ${total}`;
    const prev = $('[data-d="gallery-step"][data-step="-1"]'), next = $('[data-d="gallery-step"][data-step="1"]');
    if (prev) prev.disabled = i === 0;
    if (next) next.disabled = i >= total - 1;
  }

  function matchModal(p) {
    window.NexoMobile?.buzz([30, 70, 30, 70, 60]);
    modal(`<div class="match-modal d-match">
      <div class="match-avatars"><div class="m-l">${avatar({ ...st.me, id: uid() }, 'd-av-round')}</div><span class="m-spark" aria-hidden="true">${I('heart')}</span><div class="m-r">${avatar(p, 'd-av-round')}</div></div>
      <h2>Je to vzájemné</h2>
      <p class="muted">Ty a ${esc(p.display_name)} jste si dali like. Teď už stačí napsat.</p>
      <div class="btn-row"><button class="btn btn-grad" data-d="chat" data-id="${p.id}">${I('chat')} Napsat zprávu</button><button class="btn btn-ghost" data-act="close-modal">Pokračovat</button></div>
    </div>`);
  }

  /* ---------- Chat ---------- */
  const pairKey = (a, b) => [a, b].sort().join(':');
  const CHAT_TONES={auto:'Podle vzhledu',rose:'Růžová',sage:'Šalvějová',blue:'Modrá'};
  const chatToneKey=(other)=>'nexo-chat-tone:'+uid()+':'+other;
  function chatTone(other){try{const tone=localStorage.getItem(chatToneKey(other));return Object.hasOwn(CHAT_TONES,tone)?tone:'auto';}catch{return 'auto';}}
  function chatToneModal(){
    if(!st.chat)return;
    const active=chatTone(st.chat.other);
    $('#chatMenu')?.setAttribute('hidden','');
    modal(`<div class="d-chat-tone-modal"><h2>Barvy konverzace</h2><p class="muted small">Změna platí jen pro tebe na tomto zařízení.</p><div class="d-chat-tone-list">${Object.entries(CHAT_TONES).map(([k,l])=>`<button data-d="chat-tone" data-k="${k}" aria-pressed="${k===active}" class="${k===active?'on':''}"><span class="d-tone-swatch" data-tone="${k}"></span>${l}${k===active?I('check'):''}</button>`).join('')}</div></div>`);
  }
  function setChatTone(k){if(!st.chat||!Object.hasOwn(CHAT_TONES,k))return;try{localStorage.setItem(chatToneKey(st.chat.other),k);}catch{}const el=$('#dChatStage .d-chat-inline');if(el)el.dataset.tone=k;closeModal();}
  function chatWelcomeMarkup(){
    const content=st.convos===null?'<div class="d-loading" role="status" aria-label="Načítám konverzace"><span class="spin"></span></div>':
      st.convosError&&!st.convos.length?'<h2>Zprávy se nepodařilo načíst</h2><button class="btn btn-ghost" data-d="reload-chats">Zkusit znovu</button>':
      !st.convos.length?'<h2>Zatím žádné konverzace</h2><p class="muted">Poznej někoho nového a napiš mu.</p><button class="btn btn-grad" data-d="view" data-v="grid">Prohlédnout okolí</button>':
      '<h2>Tvoje konverzace</h2><p class="muted">Vyber si někoho vlevo.</p>';
    return '<div class="d-messenger-welcome"><div class="d-messenger-welcome-copy">'+I('chat')+content+'</div></div>';
  }
  function chatListMarkup(){return st.listHtml=chatWelcomeMarkup()+'<div class="d-messenger-list"><label class="d-chat-search d-chat-list-search"><span class="d-search-ic">'+I('search')+'</span><input id="dChatListSearch" type="search" autocomplete="off" placeholder="Hledat konverzaci" aria-label="Hledat konverzaci" value="'+esc(st.chatSearch)+'"></label><div id="dChatListContent">'+chatsView()+'</div></div>';}
  function chatLoadingMarkup(){return '<div class="d-chat-opening"><button class="icon-btn" data-d="chat-back" aria-label="Zpět na zprávy">'+I('arrowLeft')+'</button><div class="d-loading" role="status" aria-label="Načítám konverzaci"><span class="spin"></span></div></div>';}
  function chatStage(html,active=true){
    const stage=$('#dChatStage');if(!stage)return;
    stage.classList.toggle('is-active',active);$('.d-messenger-shell')?.classList.toggle('has-chat',active);
    stage.innerHTML=html;drawChatSide();
  }
  function historyReplaceChatList(){history.replaceState({view:'chats'},'','#zpravy');}
  function chatBack(){historyReplaceChatList();goView('chats',false);}
  function chatHead(p) {
    return `<button type="button" class="icon-btn d-chat-back" data-d="chat-back" title="Zpět na zprávy" aria-label="Zpět na zprávy">${I('arrowLeft')}</button><button class="d-chat-person" data-d="open-profile" data-id="${esc(p.id)}" aria-label="Otevřít profil: ${esc(p.display_name)}">
      <span class="d-chat-avatar">${avatar(p, 'd-av-round')}${p.online ? '<i class="dot" title="Online"></i>' : ''}</span>
      <span class="d-chat-name"><b>${profileName(p)} ${verBadge(p)}</b><span class="muted small" id="chatStatus" aria-live="polite">${p.online ? 'Online' : ago(p.last_active)}</span></span></button>
      <div class="d-menu"><button class="icon-btn" data-d="chat-menu" aria-label="Další možnosti" aria-haspopup="true">${I('more')}</button>
        <div class="d-menu-pop" id="chatMenu" hidden>
          ${experience.ready?`<button data-d="chat-search-messages">${I('search')} Hledat ve zprávách</button><button data-d="chat-mute" data-id="${esc(p.id)}">${I('moon')} ${mutedChat(p.id)?'Zapnout oznámení':'Ztlumit oznámení'}</button>`:''}
          <button data-d="chat-tone-open">${I('heart')} Barvy konverzace</button>
          ${st.socialReady && (st.pins.has(p.id) || st.convos?.some(c=>c.other===p.id)) ? `<button data-d="chat-pin" data-id="${esc(p.id)}">📌 ${st.pins.has(p.id)?'Odepnout konverzaci':'Připnout konverzaci'}</button>` : ''}
          ${p.i_shared_album ? `<button data-d="album-revoke" data-id="${p.id}">${I('lock')} Zrušit sdílení alba</button>` : `<button data-d="album-share" data-id="${p.id}">${I('lock')} Sdílet soukromé album</button>`}
          ${p.is_match ? `<button data-d="unmatch" data-id="${p.id}">${I('heart')} Zrušit match</button>` : ''}
          <button data-d="block" data-id="${p.id}">${I('x')} Blokovat</button>
          <button data-d="report" data-id="${p.id}">${I('shield')} Nahlásit</button>
        </div></div>`;
  }
  const draftKey = (chat) => 'nexo-draft:' + chat.owner + ':' + chat.other;
  function saveDraft(chat, text) {
    if (!chat) return;
    queueDraft(chat,text);
    try { if (text) localStorage.setItem(draftKey(chat), text); else localStorage.removeItem(draftKey(chat)); } catch {}
  }
  function loadDraft(chat) { try { return localStorage.getItem(draftKey(chat)) || ''; } catch { return ''; } }
  function disposeChat() {
    const chat = st.chat;
    if (!chat) return;
    flushDraft(chat);
    closePhotoViewer();
    chat.closeGif?.();
    clearInterval(chat.photoClock);
    if (chat.photo) URL.revokeObjectURL(chat.photo.url);
    chat.resizeObserver?.disconnect(); chat.mediaObserver?.disconnect();
    if (chat.loaded && chat.owner === uid()) st.history.set(chat.other, chat.msgs.filter((m) => !m._state).slice(-CHAT_PAGE));
    clearTimeout(chat.typingT);
    closeTyping(); st.chat = null;
  }
  async function stagePhoto(file, gifOnly=false) {
    const chat = st.chat;
    if (!chat || !file) return;
    const request = chat.stageRequest = Symbol();
    const gif = gifOnly || file.type==='image/gif' || /\.gif$/i.test(file.name||'');
    if (gif) {
      if(file.size>5*1024*1024) return toast('GIF může mít nejvýše 5 MB.');
      try {
        const bytes=new Uint8Array(await file.slice(0,10).arrayBuffer());
        const w=bytes[6]+bytes[7]*256, h=bytes[8]+bytes[9]*256;
        if(!/^GIF8[79]a$/.test(String.fromCharCode(...bytes.slice(0,6))) || !w || !h || w*h>4194304) throw Error();
        file=file.slice(0,file.size,'image/gif');
        const url=URL.createObjectURL(file);
        try { const image=new Image(); image.src=url; await image.decode(); }
        finally { URL.revokeObjectURL(url); }
      } catch { if(st.chat===chat && request===chat.stageRequest)toast('Vyber platný GIF do 4 megapixelů.'); return; }
      if(st.chat!==chat || request!==chat.stageRequest || chat.sending) return;
    }
    if (!/^image\//.test(file.type)) return toast('Vyber obrázek.');
    if (file.size > 25 * 1024 * 1024) return toast('Fotka může mít nejvýše 25 MB.');
    if (chat.photo) URL.revokeObjectURL(chat.photo.url);
    chat.photo = { file, url: URL.createObjectURL(file), mode: "normal", hours: 24 };
    $('#attachMenu')?.setAttribute('hidden','');
    drawComposePreview(); syncComposer();
  }
  const msgSummary = (m) => !m ? 'Starší zpráva' : gifs.idOf(m.body) ? 'GIF · GIPHY' : messageSticker(m) ? 'Samolepka: ' + messageSticker(m).label
    : m.kind === 'location' ? 'Poloha' : m.kind === 'album' ? 'Soukromé album' : m.image_path || m._localUrl ? (m.body || 'Fotka') : m.body || 'Zpráva';
  const chatMessage = (chat, id) => chat.msgs.find((m) => String(m.id) === String(id));
  function drawComposePreview() {
    const chat = st.chat, box = $('#dComposePreview');
    if (!chat || !box) return;
    const reply = chat.reply;
    box.hidden = !reply && !chat.photo;
    box.innerHTML = (reply ? `<div class="d-compose-reply"><div><b>Odpověď na ${reply.sender === uid() ? 'sebe' : esc(chat.p.display_name)}</b><small>${esc(msgSummary(reply))}</small></div><button type="button" class="icon-btn" data-d="reply-cancel" aria-label="Zrušit odpověď">${I('x')}</button></div>` : '')
      + (chat.photo ? `<div class="d-compose-photo"><img src="${esc(chat.photo.url)}" alt="Náhled fotografie" /><div>${chat.photo.file.type==='image/gif'?'<b>GIF</b><small>Animace · běžná příloha</small>':`<b>Fotografie</b><small>Jak dlouho bude dostupná?</small><div class="d-photo-modes" role="group" aria-label="Režim fotografie">${[['normal','Běžná'],['once','Jednou'],['timed','Mizející']].map(([mode,label])=>`<button type="button" class="${chat.photo.mode===mode?'on':''}" aria-pressed="${chat.photo.mode===mode}" data-d="photo-mode" data-mode="${mode}" ${mode!=='normal'&&!st.photoModes?'disabled':''}>${label}</button>`).join('')}</div>${chat.photo.mode==='timed'?`<select data-d="photo-hours" aria-label="Doba dostupnosti">${[[1,'1 hodina'],[24,'24 hodin'],[168,'7 dní']].map(([n,l])=>`<option value="${n}" ${chat.photo.hours===n?'selected':''}>${l}</option>`).join('')}</select>`:''}`}</div><button type="button" class="icon-btn" data-d="photo-cancel" aria-label="Odebrat fotografii">${I('x')}</button></div>` : '');
  }
  document.addEventListener('paste', ev=>{
    if(ev.target.id!=='dChatInput' || !st.chat)return;
    const gif=Array.from(ev.clipboardData?.files||[]).find(f=>f.type==='image/gif');
    if(gif){ev.preventDefault();stagePhoto(gif,true);}
  });
  function bindChatDrop(chat) {
    const el = $('.modal-chat .chat');
    if (!el) return;
    let depth = 0;
    const files = (ev) => [...(ev.dataTransfer?.types || [])].includes('Files');
    el.addEventListener('dragenter', (ev) => { if (files(ev)) { ev.preventDefault(); depth++; el.classList.add('is-file-drag'); } });
    el.addEventListener('dragover', (ev) => { if (files(ev)) { ev.preventDefault(); ev.dataTransfer.dropEffect = 'copy'; } });
    el.addEventListener('dragleave', (ev) => { if (files(ev) && --depth <= 0) { depth = 0; el.classList.remove('is-file-drag'); } });
    el.addEventListener('drop', (ev) => {
      if (!files(ev)) return;
      ev.preventDefault(); depth = 0; el.classList.remove('is-file-drag');
      if (st.chat === chat) stagePhoto([...ev.dataTransfer.files].find((f) => /^image\//.test(f.type)) || ev.dataTransfer.files[0]);
    });
  }
  async function openChat(other,push=true) {
    if(!uid()||!st.me||!other||other===uid()||! /^[0-9a-f-]{36}$/i.test(other))return;
    if(st.chat?.other===other&&!st.chat.historyError){closeModal();return;}
    if(st.chatOpening?.other===other)return;
    closeModal();closeConversation();
    if(st.view!=='chats'){
      viewScroll.set(st.view,viewScrollTop());
      if(st.view==='interest')markInterestSeen();
      if(st.view==='community')hubLeave();
      st.view='chats';draw();
    }
    if(push && location.hash!=='#zpravy/'+other)history.pushState({view:'chats',chat:other},'','#zpravy/'+other);
    const seq = ++st.chatSeq; st.profileSeq++;
    const owner = uid();
    const pending = st.chatOpening = { owner, other, incoming: new Map(), updates: new Map() };
    const cached = st.people[other] ? st.history.get(other) : null;
    if (!cached) chatStage(chatLoadingMarkup());
    const historyRequest = Promise.resolve(chatRows(owner, other)).catch(error => ({error}));
    let p = cached ? st.people[other] : null;
    if (!cached) try { p = await person(other, true); } catch (error) { if (seq === st.chatSeq) toast(esc(errText(error))); }
    if (st.chatOpening === pending) st.chatOpening = null;
    if (seq !== st.chatSeq || owner !== uid()) return;
    if (!p) {toast('Profil není dostupný');historyReplaceChatList();draw();return;}
    disposeChat();
    chatStage(`<div class="modal-chat d-chat-inline" data-tone="${chatTone(other)}"><div class="chat">
      <div class="chat-head" id="chatHead">${chatHead(p)}</div>
      <div class="d-chat-scrollstage">
        <div class="chat-body" id="chatBody" role="log" aria-label="Konverzace" aria-live="polite"><div class="d-loading" role="status"><span class="spin"></span></div></div>
        <button type="button" class="d-chat-jump" data-d="chat-jump" hidden><span aria-hidden="true">↓</span> Nejnovější zprávy</button>
      </div>

      <div id="dComposePreview" class="d-compose-preview" hidden></div>
      <form class="chat-form" id="dChatForm">
        <div class="d-menu d-attach-wrap"><button type="button" class="round" data-d="attach" aria-label="Přiložit" aria-haspopup="true">${I('plus')}</button>
          <div class="d-menu-pop d-menu-up" id="attachMenu" hidden>
            ${experience.ready&&experience.flags.voice?'<button type="button" data-d="voice-record">'+I('mic')+' Hlasová zpráva</button>':''}
            <label>${I('image')} Fotka<input type="file" accept="image/*" data-d="chat-photo" hidden /></label>
            <button type="button" data-d="send-location">${I('pin')} Moje poloha</button>
            <button type="button" data-d="album-share" data-id="${p.id}">${I('lock')} Soukromé album</button>
          </div></div>
        <button type="button" class="round round-ghost" data-d="gif-select" aria-label="Vybrat GIF" title="GIFy z GIPHY nebo ze zařízení"><b style="font-size:12px;letter-spacing:-.03em">GIF</b></button>
        <input hidden type="file" id="dGifFile" data-d="chat-gif" accept="image/gif,.gif" />
        <div class="d-compose-input"><textarea id="dChatInput" name="message" rows="1" autocomplete="off" enterkeyhint="enter" autocapitalize="sentences" placeholder="Napiš zprávu…" maxlength="2000" aria-label="Zpráva"></textarea><button type="submit" class="round d-send" aria-label="Odeslat" disabled>${I('send')}</button></div>
      </form>
    </div></div>`);
    const chat = st.chat = { other, p, owner: uid(), msgs: [...(cached || []), ...[...st.outbox.values()].filter((m) => m.sender === uid() && m.recipient === other)], typing: false, historyError: false, followBottom: true, media: st.media, mediaPending: new Set(), mediaFailed: new Set() };
    chat.msgs.push(...pending.incoming.values());
    drawChatSide();
    chat.photoClock=setInterval(()=>{if(st.chat===chat && chat.msgs.some(m=>m.image_mode=== "timed"))drawChatBody();},30000);
    $('#dChatInput').value = loadDraft(chat);void restoreDraft(chat);
    syncComposer(); bindChatDrop(chat);
    const body = $('#chatBody');
    body.addEventListener('scroll', () => {
      chat.followBottom = body.scrollHeight - body.clientHeight - body.scrollTop < 60;
      const jump=$('.d-chat-jump');if(jump)jump.hidden=chat.followBottom;
      if (body.scrollTop < 900) void loadOlder(chat);
    }, { passive: true });
    body.addEventListener('load', () => {
      if (st.chat === chat && chat.followBottom) scrollChatBottom(body);
    }, true);
    if (typeof ResizeObserver !== 'undefined') {
      chat.resizeObserver = new ResizeObserver(() => {
        if (st.chat === chat && chat.followBottom) scrollChatBottom(body);
      });
      chat.resizeObserver.observe(body);
    }
    if (cached) drawChatBody(true);
    openTyping(other);
    const { data, error } = await historyRequest;
    if (st.chat !== chat) return;
    if (error) { st.chat.historyError = true; toast(esc(errText(error))); }
    // Keep the newest history and any messages delivered while the query was running.
    const merged = new Map((data || []).map((m) => [m.id, { ...m, ...pending.updates.get(String(m.id)) }]));
    // Zprávy z paměti nahrazuje čerstvá historie (smazané zmizí); při chybě zůstanou.
    const stale = new Set(error ? [] : cached || []);
    chat.msgs.forEach((m) => {
      if (stale.has(m)) return;
      if (!m.client_nonce || !(data || []).some((x) => x.client_nonce === m.client_nonce)) merged.set(m.id, m);
      else if (m._state) removeOutbox(m);
    });
    chat.msgs = [...merged.values()].sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
    chat.loaded = !error;
    chat.more = !error && data.length >= CHAT_PAGE;
    const unchanged = cached && !error && JSON.stringify(chat.msgs) === JSON.stringify(cached);
    if (!unchanged) drawChatBody(!cached);
    if (cached) person(other, true).then((fresh) => {
      if (st.chat !== chat) return;
      if (!fresh) { st.history.delete(other); chat.loaded = false; toast('Profil není dostupný'); closeConversation(); historyReplaceChatList(); draw(); return; }
      chat.p = fresh; const head = $('#chatHead'); if (head) head.innerHTML = chatHead(fresh);
    }, () => {});
    if (body.scrollHeight <= body.clientHeight) void loadOlder(chat);
    loadQuotes(chat);
    if (!st.chatFeatures && (data || []).some((m) => 'reactions' in m)) { st.chatFeatures = true; drawChatBody(); }
    else if (!st.chatFeatures) checkChatFeatures();
    markDelivered(other);
    await markOpenChatRead();
    loadConvos();
  }

  /* Píše…: broadcast kanál dvojice, nic se neukládá */
  function openTyping(other) {
    const ch = sb.channel('typing:' + pairKey(uid(), other), { config: { broadcast: { self: false } } });
    ch.on('broadcast', { event: 'typing' }, ({ payload }) => {
      if (!st.chat || payload?.from !== other) return;
      st.chat.typing = true; drawStatus();
      clearTimeout(st.chat.typingT);
      st.chat.typingT = setTimeout(() => { if (st.chat) { st.chat.typing = false; drawStatus(); } }, 4000);
    }).subscribe();
    st.typingCh = ch; st.typingSent = 0;
  }
  function closeTyping() { if (st.typingCh) { sb.removeChannel(st.typingCh); st.typingCh = null; } }
  function sendTyping() {
    if (!st.typingCh || Date.now() - st.typingSent < 2500) return;
    st.typingSent = Date.now();
    st.typingCh.send({ type: 'broadcast', event: 'typing', payload: { from: uid() } });
  }
  function drawStatus() {
    const el = $('#chatStatus');
    if (!el || !st.chat) return;
    const p = st.chat.p;
    el.innerHTML = st.chat.typing ? '<span class="d-typing">píše<i></i><i></i><i></i></span>' : p.online ? 'Online' : ago(p.last_active);
  }

  const dayLabel = (ts) => {
    const d = new Date(ts), n = new Date();
    if (d.toDateString() === n.toDateString()) return 'Dnes';
    const y = new Date(n); y.setDate(n.getDate() - 1);
    if (d.toDateString() === y.toDateString()) return 'Včera';
    return d.toLocaleDateString('cs-CZ', { weekday: 'long', day: 'numeric', month: 'long' });
  };
  function msgBody(m, mine) {
    if(m.voice_id)return voiceMarkup(m);
    const sticker = messageSticker(m);
    if (sticker) return stickerArt(sticker);
    const gifId=gifs.idOf(m.body); if(gifId && !m.image_path)return gifs.bubble(gifId);
    if (m.kind === 'location') {
      const dist = st.coords ? fmtDist(Math.round(distM(st.coords.lat, st.coords.lng, m.lat, m.lng) / 10) * 10) : '';
      return `<a class="msg-loc" href="https://mapy.cz/zakladni?x=${m.lng}&y=${m.lat}&z=17&source=coor&id=${m.lng}%2C${m.lat}" target="_blank" rel="noopener">${I('map')}<span><b>${mine ? 'Poslal jsi polohu' : 'Poloha'}</b><small>${dist && !mine ? `${dist} od tebe, ` : ''}otevřít v Mapy.cz</small></span></a>`;
    }
    if (m.kind === 'album') {
      return mine
        ? `<span class="msg-album">${I('lock')}<span><b>Sdílel jsi soukromé album</b><small>Zrušit můžeš v menu chatu</small></span></span>`
        : `<button class="msg-album" data-d="album-open" data-id="${m.sender}">${I('lock')}<span><b>Sdílí s tebou soukromé album</b><small>Otevřít</small></span></button>`;
    }
    const unavailable = photoUnavailable(m);
    const special = m.image_mode && m.image_mode !== 'normal';
    const url = m._localUrl || (!special && st.chat?.media.get(m.image_path));
    const label = m.image_mode==='once' ? 'Jednorázová fotografie' : 'Mizející fotografie';
    let photo = '';
    if (unavailable) photo = `<span class="d-photo-card is-unavailable">${I('lock')} ${unavailable}</span>`;
    else if (special) photo = `<button type="button" class="d-photo-card" data-d="chat-photo-open" data-id="${esc(m.id)}" ${m._state?'disabled':''}>${I('lock')}<span><b>${label}</b><small>${m.image_expires_at?'Do '+new Date(m.image_expires_at).toLocaleString('cs-CZ'):mine?'Zobrazit náhled':'Lze otevřít pouze jednou'}</small></span></button>`;
    else if (url) photo = chatImg(url,m.id);
    else if (m.image_path) photo = `<button type="button" class="btn btn-ghost msg-img" data-d="chat-image-retry" data-id="${esc(m.id)}" data-path="${esc(m.image_path)}">${st.chat?.mediaFailed.has(m.image_path) ? 'Načíst fotografii' : 'Načítám fotografii…'}</button>`;
    const rendered=esc(m.body||'').split('\n').map(line=>{const url=line.replace(/^https:\/\/(nexo\.juren-solutions\.eu|queero\.eu)(?=\/)/,location.origin);return url.startsWith(location.origin+'/app/?person=')||url.startsWith(location.origin+'/#komunita?')?`<a class="link" href="${url}">Otevřít v Queero ↗</a>`:line;}).join('\n');
    return photo + rendered + (mine && m.image_path && !m._state && !unavailable ? `<button type="button" class="d-photo-remove" data-d="chat-photo-revoke" data-id="${esc(m.id)}">Odvolat fotku</button>` : '');
  }
  function photoUnavailable(m) {
    return m.image_revoked_at ? 'Fotografie odvolána' : m.image_mode==='once' && m.image_opened_at ? 'Fotografie zobrazena' : m.image_expires_at && Date.parse(m.image_expires_at)<=Date.now() ? 'Fotografie vypršela' : '';
  }
  function forgetChats() {
    for (const url of st.media.values()) URL.revokeObjectURL(url);
    st.media.clear(); st.history.clear();
    hubClearPhotos(); st.hub = newHub();
  }
  function forgetPhoto(path) {
    const url = st.media.get(path);
    if (url) { URL.revokeObjectURL(url); st.media.delete(path); }
  }
  function chatImg(url,id) { return `<button type="button" class="d-chat-photo-thumb" data-d="chat-photo-open" data-id="${esc(id)}" aria-label="Otevřít fotografii"><img class="msg-img" src="${esc(url)}" alt="Fotka" decoding="sync" draggable="false" /></button>`; }
  let photoViewer = null;
  function closePhotoViewer() {
    const v=photoViewer; if (!v) return; photoViewer=null;
    clearTimeout(v.timer); v.el.remove();
    if(v.ownUrl) URL.revokeObjectURL(v.ownUrl);
    v.focus?.focus({preventScroll:true});
  }
  async function openPhotoViewer(id) {
    const chat=st.chat, m=chat && chatMessage(chat,id);
    if(!m || m._state || photoUnavailable(m) || photoViewer) return;
    if(m.image_mode==='once' && m.sender!==uid() && !confirm('Fotku můžeš otevřít jen jednou. Otevřít?')) return;
    const el=document.createElement('div'); el.className='d-photo-viewer'; el.setAttribute('role','dialog'); el.setAttribute('aria-modal','true'); el.setAttribute('aria-label','Fotografie v chatu');
    el.innerHTML=`<div class="d-photo-viewer-top"><button type="button" data-d="photo-viewer-close" aria-label="Zavřít">${I('x')}</button><button type="button" data-d="photo-viewer-zoom" aria-label="Přiblížit" aria-pressed="false">+</button></div><div class="d-photo-viewer-body"><span>Načítám…</span></div>`;
    document.body.append(el); const v=photoViewer={el,focus:document.activeElement,id:String(id),chat}; el.querySelector('button').focus();
    try {
      let url;
      if(m.image_mode && m.image_mode!=='normal'){
        const {data,error}=await sb.rpc('nexo_open_ephemeral_photo',{p_id:String(m.id)});
        if(error || !data) throw error || new Error('Fotografie není dostupná.');
        if(m.image_mode==='once' && m.recipient===uid()) {m.image_opened_at=new Date().toISOString(); if(st.chat===chat)drawChatBody();}
        if(photoViewer!==v || st.chat!==chat || uid()!==chat.owner)return;
        url=v.ownUrl=URL.createObjectURL(new Blob([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],{type:'image/jpeg'}));
      } else {
        url=chat.media.get(m.image_path);
        if(!url){ await loadChatImage(chat,m.image_path); url=chat.media.get(m.image_path); }
      }
      if(photoViewer!==v || st.chat!==chat || uid()!==chat.owner)return;
      if(!url || m.image_revoked_at)throw new Error('Fotografie není dostupná.');
      el.querySelector('.d-photo-viewer-body').innerHTML=`<img src="${esc(url)}" alt="Fotografie" draggable="false">`;
      if(m.image_expires_at) v.timer=setTimeout(closePhotoViewer,Math.max(0,Date.parse(m.image_expires_at)-Date.now()));
    } catch { if(photoViewer===v){closePhotoViewer();toast('Fotografie již není dostupná.');} }
  }
  async function revokeChatPhoto(id) {
    const chat=st.chat, m=chat && chatMessage(chat,id);
    if(!m || m.sender!==uid() || !confirm('Odvolat fotografii i pro příjemce?'))return;
    const {data,error}=await sb.rpc('nexo_revoke_chat_photo',{p_id:String(id)});
    if(error){toast('Fotografii se nepodařilo odvolat.');return;}
    m.image_revoked_at=new Date().toISOString();
    forgetPhoto(m.image_path);
    if(data){const result=await sb.storage.from('chat-media').remove([data]); if(result.error)toast('Přístup byl odvolán, odstranění souboru se nepodařilo.');}
    if(st.chat===chat)drawChatBody();
  }

  async function loadChatImage(chat, path) {
    if (st.chat !== chat || chat.owner !== uid() || chat.mediaPending.has(path)) return;
    chat.mediaPending.add(path);
    chat.mediaFailed.delete(path);
    try {
      if (!chat.media.has(path)) {
        const {data,error} = await sb.storage.from('chat-media').download(path);
        if (error || !data) throw error || new Error('Fotka není dostupná.');
        if (st.chat !== chat || chat.owner !== uid()) return;
        chat.media.set(path, URL.createObjectURL(data));
      }
      if (st.chat !== chat || chat.owner !== uid()) return;
      for (const node of $('#chatBody')?.querySelectorAll('[data-d="chat-image-retry"]') || []) {
        if (node.dataset.path === path) node.outerHTML = chatImg(chat.media.get(path),node.dataset.id);
      }
    } catch {
      chat.mediaFailed.add(path);
      if (st.chat === chat) for (const node of $('#chatBody')?.querySelectorAll('[data-d="chat-image-retry"]') || []) {
        if (node.dataset.path === path) node.textContent = 'Načíst fotografii';
      }
    } finally { chat.mediaPending.delete(path); }
  }
  function hydrateChatMedia(chat, body) {
    chat.mediaObserver?.disconnect();
    const nodes = [...body.querySelectorAll('[data-d="chat-image-retry"]')].filter(n => !chat.mediaFailed.has(n.dataset.path));
    if (!nodes.length) return;
    if (!('IntersectionObserver' in window)) { nodes.forEach(n => loadChatImage(chat,n.dataset.path)); return; }
    chat.mediaObserver = new IntersectionObserver((entries, observer) => {
      if (st.chat !== chat || chat.mediaObserver !== observer) return;
      for (const entry of entries) if (entry.isIntersecting) {
        observer.unobserve(entry.target);
        loadChatImage(chat, entry.target.dataset.path);
      }
    }, {root: body, rootMargin: '300px'});
    nodes.forEach(n => chat.mediaObserver.observe(n));
  }
  function scrollChatBottom(body = $('#chatBody')) {
    if (!body) return;
    body.scrollTop = body.scrollHeight;
  }
  // The database values remain unchanged; only the rendering uses the shared Queero icon set.
  const REACTION_ICONS = Object.freeze({
    '❤️':['heart','Srdce'], '😂':['laugh','Smích'], '😍':['heartEyes','Nadšení'],
    '👍':['thumbsUp','Palec nahoru'], '🔥':['flame','Oheň'], '😮':['surprise','Překvapení'], '😢':['sad','Smutek']
  });
  const REACTIONS = Object.keys(REACTION_ICONS);
  function reactionButton(emoji,id,own,count=null) {
    const [icon,label]=REACTION_ICONS[emoji];
    const title=count===null?label:label+' · '+count;
    return '<button type="button" class="reaction-icon-button" data-d="react" data-id="'+id+'" data-emoji="'+emoji+'" aria-label="'+esc(title)+'" title="'+esc(title)+'" aria-pressed="'+(own===emoji)+'">'+I(icon)+(count!==null&&count>1?'<span class="reaction-count">'+count+'</span>':'')+'</button>';
  }
  function messageQuote(m) {
    if (m.reply_to == null) return '';
    const target = chatMessage(st.chat, m.reply_to) || st.chat.quoted?.get(String(m.reply_to));
    return `<button type="button" class="msg-quote" data-d="reply-jump" data-id="${esc(m.reply_to)}"><b>${target ? target.sender === uid() ? 'Ty' : esc(st.chat.p.display_name) : 'Odpověď'}</b><span>${esc(msgSummary(target))}</span></button>`;
  }
  function messageActions(m) {
    if (!st.chatFeatures || m._state) return '';
    const id = esc(m.id), own = m.reactions?.[uid()];
    const counts = REACTIONS.map((emoji) => [emoji, Object.values(m.reactions || {}).filter((x) => x === emoji).length]).filter(([,n]) => n);
    return `<div class="msg-tools"><button type="button" class="icon-btn" data-d="msg-reply" data-id="${id}" title="Odpovědět" aria-label="Odpovědět na zprávu">${I('reply')}</button><button type="button" class="icon-btn" data-d="react-menu" data-id="${id}" title="Reagovat" aria-label="Reagovat na zprávu" aria-expanded="${String(st.chat.reactionOpen) === String(m.id)}">${I('smile')}</button></div>
      ${counts.length ? `<div class="msg-reactions">${counts.map(([emoji,n]) => reactionButton(emoji,id,own,n)).join('')}</div>` : ''}
      ${String(st.chat.reactionOpen) === String(m.id) ? `<div class="msg-reaction-picker" role="group" aria-label="Vyber reakci">${REACTIONS.map(emoji => reactionButton(emoji,id,own)).join('')}</div>` : ''}`;
  }
  function messageStatus(m, lastMine) {
    if (m._state === 'sending') return '<span class="msg-pending">Odesílám…</span>';
    if (m._state === 'failed') return `<span class="msg-failed">${m._net && m.client_nonce ? 'Čeká na připojení' : 'Neodesláno'} <button type="button" data-d="msg-retry" data-id="${esc(m.id)}">Zkusit znovu</button><button type="button" data-d="msg-dismiss" data-id="${esc(m.id)}" aria-label="Odebrat neodeslanou zprávu">×</button></span>`;
    if (m !== lastMine) return '';
    const label = m.read_at ? 'Přečteno' : m.delivered_at ? 'Doručeno' : 'Odesláno';
    return `<span class="msg-receipt ${m.read_at ? 'is-read' : ''}" title="${label}">${m.read_at || m.delivered_at ? '✓✓' : '✓'} ${label}</span>`;
  }
  async function reactToMessage(id, emoji) {
    const chat = st.chat, m = chat && chatMessage(chat,id);
    if (!m || m._state || !REACTIONS.includes(emoji) || !st.chatFeatures || chat.reacting) return;
    chat.reacting = true; chat.reactionOpen = null;
    const before = {...(m.reactions || {})}, next = before[uid()] === emoji ? null : emoji;
    m.reactions = {...before}; if (next) m.reactions[uid()] = next; else delete m.reactions[uid()];
    drawChatBody();
    try {
      const { data,error } = await sb.rpc('nexo_chat_reaction',{p_id:String(m.id),p_emoji:next});
      if (error) throw error;
      m.reactions = data || {};
    } catch(error) { m.reactions = before; toast(esc(errText(error))); }
    finally { chat.reacting = false; if (st.chat === chat) drawChatBody(); }
  }
  // Mobil: odpověď a reakce se ukážou až po klepnutí na zprávu, ať konverzace není přeplácaná.
  document.addEventListener('click', (ev) => {
    const bubble = ev.target.closest('#chatBody .msg');
    if (!bubble || ev.target.closest('button, a, img, input, video, audio')) return;
    const line = bubble.closest('.msg-line');
    const on = !line.classList.contains('is-active');
    for (const x of document.querySelectorAll('#chatBody .msg-line.is-active')) x.classList.remove('is-active');
    line.classList.toggle('is-active', on);
  });
  /* Překreslí jen řádky, které se změnily. Nezměněné prvky zůstanou na místě i s načtenými fotkami. */
  function patchRows(box, rows) {
    const old = box._rows || new Map(), next = new Map();
    if (!box._rows) box.textContent = '';
    for (const row of rows) {
      let key = row.key; while (next.has(key)) key += '+';
      const prev = old.get(key);
      let node = prev?.node;
      if (!prev || prev.html !== row.html) {
        const t = document.createElement('template'); t.innerHTML = row.html; node = t.content.firstElementChild;
        if (prev) { if (prev.node.classList.contains('is-active')) node.classList.add('is-active'); prev.node.replaceWith(node); }
      }
      next.set(key, { html: row.html, node });
    }
    for (const [key, prev] of old) if (!next.has(key)) prev.node.remove();
    let cur = box.firstElementChild;
    for (const { node } of next.values()) {
      if (node === cur) cur = cur.nextElementSibling; else box.insertBefore(node, cur);
    }
    box._rows = next;
  }
  function drawChatBody(forceScroll = false) {
    const b = $('#chatBody');
    if (!b || !st.chat) return;
    const me = uid(), msgs = st.chat.msgs;
    const scrollTop = b.scrollTop;
    const atBottom = b.scrollHeight - b.clientHeight - scrollTop < 24;
    const follow = forceScroll || st.chat.followBottom || atBottom;
    const bodyTop = b.getBoundingClientRect().top;
    const anchor = follow ? null : [...b.querySelectorAll('[data-msg-id]')].find((n) => n.getBoundingClientRect().bottom > bodyTop);
    const anchorId = anchor?.dataset.msgId;
    const anchorOffset = anchor ? anchor.getBoundingClientRect().top - bodyTop : 0;
    const lastMine = [...msgs].reverse().find((m) => m.sender === me);
    const grouped = (a, c) => a && c && a.sender === c.sender && new Date(a.created_at).toDateString() === new Date(c.created_at).toDateString() && Math.abs(new Date(a.created_at) - new Date(c.created_at)) < 300000;
    let lastDay = '';
    const rows = [];
    if (msgs.length && st.chat.more) rows.push({ key: 'older', html: `<div class="d-chat-older">${st.chat.olderError ? '<button type="button" class="btn btn-ghost btn-sm" data-d="chat-older">Načíst starší zprávy</button>' : '<span class="spin" role="status" aria-label="Načítám starší zprávy"></span>'}</div>` });
    msgs.forEach((m, i) => {
      const day = new Date(m.created_at).toDateString();
      if (day !== lastDay) rows.push({ key: 'day:' + day, html: `<div class="msg-day">${dayLabel(m.created_at)}</div>` });
      lastDay = day;
      const mine = m.sender === me, sticker = messageSticker(m), first = !grouped(msgs[i-1], m), last = !grouped(m, msgs[i+1]);
      rows.push({ key: 'm:' + (m.client_nonce || m._key || m.id), html: `<div data-msg-id="${esc(m.id)}" class="msg-line ${mine ? 'is-mine' : ''} ${first ? 'is-first' : ''} ${last ? 'is-last' : ''}">
        ${mine ? '' : `<div class="msg-face">${first ? avatar(st.chat.p, 'd-av-round') : ''}</div>`}
        <div class="msg-wrap"><div class="msg ${mine ? 'me' : ''} ${sticker ? 'msg-sticker' : ''} ${gifs.idOf(m.body) && !m.image_path && !messageQuote(m) ? 'msg-gif' : ''} ${m.kind && m.kind !== 'text' && m.kind !== 'image' ? 'msg-card' : ''}"><div class="msg-content">${messageQuote(m)}${msgBody(m, mine)}</div></div>${messageActions(m)}
        ${last || m === lastMine || m._state ? `<small class="msg-time">${time(m.created_at)} ${messageStatus(m,lastMine)}</small>` : ''}</div></div>` });
    });
    if (!msgs.length) rows.push({ key: 'empty', html: st.chat.historyError ? `<div class="chat-empty"><h3>Zprávy se nepodařilo načíst</h3><button class="btn btn-ghost" data-d="chat" data-id="${esc(st.chat.other)}">Zkusit znovu</button></div>`
      : `<div class="chat-empty"><div class="d-chat-empty-avatar">${avatar(st.chat.p, 'd-av-round')}</div>
        <h3>${profileName(st.chat.p)}</h3>
        ${st.chat.p.tags?.length ? `<p class="muted small">Zájmy: ${esc(st.chat.p.tags.slice(0, 3).join(', '))}</p>` : ''}
        ${st.chat.p.is_demo ? '<p class="muted small">Ukázkový profil odpovídá automaticky.</p>' : ''}
        <p class="muted small">Stačí i obyčejné ahoj. Začni, až budeš chtít.</p></div>` });
    patchRows(b, rows);
    hydrateChatMedia(st.chat, b);
    st.chat.followBottom = follow;
    if (follow) scrollChatBottom(b);
    else {
      b.scrollTop = scrollTop;
      const restored = anchorId && [...b.querySelectorAll('[data-msg-id]')].find((n) => n.dataset.msgId === anchorId);
      if (restored) b.scrollTop += restored.getBoundingClientRect().top - b.getBoundingClientRect().top - anchorOffset;
    }
  }
  function syncComposer() {
    const input = $('#dChatInput'), submit = $('#dChatForm .d-send');
    if (!input || !submit) return;
    input.style.height = 'auto';
    input.style.height = Math.min(input.scrollHeight, document.documentElement.classList.contains('nexo-keyboard') ? 88 : 132) + 'px';
    if (st.chat?.followBottom) scrollChatBottom();
    submit.disabled = !st.chat || !!st.chat.sending || (!input.value.trim() && !st.chat.photo);

  }
  const distM = (a1, o1, a2, o2) => {
    const r = (x) => (x * Math.PI) / 180;
    const h = Math.sin(r(a2 - a1) / 2) ** 2 + Math.cos(r(a1)) * Math.cos(r(a2)) * Math.sin(r(o2 - o1) / 2) ** 2;
    return 2 * 6371000 * Math.asin(Math.sqrt(h));
  };
  function removeOutbox(row) {
    st.outbox.delete(row._key);
    if (row._localUrl) { URL.revokeObjectURL(row._localUrl); row._localUrl = undefined; }
  }
  async function transmit(row, chat) {
    row._state = 'sending'; row._net = false;
    if (st.chat?.owner === row.sender && st.chat.other === row.recipient) drawChatBody(true);
    try {
      const ephemeral = row._file && row.image_mode && row.image_mode !== 'normal';
      if (row._file && !row.image_path && !ephemeral) row.image_path = await uploadPhoto(row._file,'chat/',row.sender);
      if (uid() !== row.sender) throw new Error('Účet se změnil.');
      const payload = {sender:row.sender,recipient:row.recipient,body:row.body,image_path:row.image_path,kind:row.kind};
      if (row.kind === 'location') { payload.lat = row.lat; payload.lng = row.lng; }
      if (row.client_nonce) payload.client_nonce = row.client_nonce;
      if (row.reply_to != null) payload.reply_to = row.reply_to;
      let data,error;
      if (ephemeral) {
        const blob = await processImage(row._file, 1280);
        if (blob.size > 2097152) throw new Error('Fotografie je příliš velká.');
        const bytes = new Uint8Array(await blob.arrayBuffer());
        let binary = ''; for (let i=0;i<bytes.length;i+=8192) binary += String.fromCharCode(...bytes.subarray(i,i+8192));
        if (uid() !== row.sender) throw new Error('Účet se změnil.');
        ({data,error} = await sb.rpc('nexo_send_ephemeral_photo',{p_recipient:row.recipient,p_body:row.body,p_mode:row.image_mode,p_hours:row._hours||24,p_nonce:row.client_nonce,p_reply:row.reply_to==null?null:String(row.reply_to),p_base64:btoa(binary)}));
      } else ({data,error} = await sb.from('messages').insert(payload).select().single());
      if(Array.isArray(data)) data=data[0];
      if (error && row.client_nonce) {
        const existing = await sb.from('messages').select('*').eq('sender',row.sender).eq('client_nonce',row.client_nonce).maybeSingle();
        if (existing.data) { data = existing.data; error = null; }
      }
      if (error || !data) throw error || new Error('Zpráva nemá potvrzení serveru.');
      if (uid() !== row.sender) { removeOutbox(row); return true; }
      const active = st.chat;
      removeOutbox(row);
      if (active?.owner === row.sender && active.other === row.recipient) {
        active.msgs = active.msgs.filter((m) => m !== row && String(m.id) !== String(data.id) && (!row.client_nonce || m.client_nonce !== row.client_nonce));
        active.msgs.push(row._receipt ? {...data,...row._receipt} : data);
        active.msgs.sort((a,b) => new Date(a.created_at)-new Date(b.created_at));
        drawChatBody(true);
      }
      loadConvos();
      return true;
    } catch(error) {
      row._state = 'failed'; row._net = netError(error);
      if (uid() === row.sender) {
        if (st.chat?.other === row.recipient) drawChatBody();
        toast(row._net && row.client_nonce ? 'Zprávu odešleme, jakmile bude spojení.' : /příjemce|přijímá nové konverzace/i.test(errText(error))?esc(errText(error)):'Zprávu se nepodařilo odeslat. Zkus to znovu.');
      } else removeOutbox(row);
      return false;
    }
  }
  async function sendMessage(body, image_path = null, extra = {}) {
    const chat = st.chat;
    if (!chat || chat.owner !== uid()) return false;
    const key = crypto.randomUUID();
    const row = { id:'pending-'+key, _key:key, _state:'sending', sender:chat.owner,recipient:chat.other,body,image_path,
      kind: image_path || extra._file ? 'image' : 'text',created_at:new Date().toISOString(),...extra };
    if (st.chatFeatures || row.image_mode && row.image_mode !== 'normal') row.client_nonce = key;
    if (st.chatFeatures && chat.reply) row.reply_to = chat.reply.id;
    chat.reply = null; drawComposePreview();
    st.outbox.set(key,row); chat.msgs.push(row);
    return transmit(row,chat);
  }

  /* ---------- Swipe ---------- */
  async function doSwipe(liked, id, superLike = false) {
    const target = id || st.deck?.[0]?.id;
    const owner = uid();
    if (!target || (!id && st.swipePending)) return;
    const card = st.view === 'swipe' && !id ? $('.pcard.top') : null;
    const token = {};
    if (!id) st.swipePending = token;
    const before = st.deck;
    if (st.deck) st.deck = st.deck.filter((p) => p.id !== target);
    const next = st.deck;
    const duration = card && !reducedMotion() ? 170 : 0;
    if (card && duration) {
      card.style.transition = 'transform 170ms cubic-bezier(.22,.72,.25,1), opacity 150ms ease';
      card.style.transform = `translateX(${liked ? 42 : -42}%) rotate(${liked ? 7 : -7}deg)`;
      card.style.opacity = '0';
    }
    const renderNext = new Promise((resolve) => setTimeout(() => {
      if (owner === uid() && st.view === 'swipe' && !$('#modal.open')) draw();
      resolve();
    }, duration));
    let result;
    try {
      result = await sb.rpc('swipe', superLike ? { p_target: target, p_liked: true, p_super: true } : { p_target: target, p_liked: liked });
    } catch (error) { result = {error}; }
    await renderNext;
    if (st.swipePending === token) st.swipePending = null;
    if (owner !== uid()) return;
    if (st.deck === null && st.view === 'swipe') loadDeck();
    const { data: matched, error } = result;
    if (error) {
      if (st.deck === next) st.deck = before;
      if (st.view === 'swipe' && !$('#modal.open')) draw();
      toast(esc(errText(error)));
      return;
    }
    if(liked)window.NexoMobile?.buzz(12);
    st.lastSwipe = target;
    if (st.interest) st.interest.likes = st.interest.likes.filter((x) => x.id !== target);
    if (liked) st.likedProfiles.add(target);
    if (matched) { loadConvos(); const p = await person(target); if (p && owner === uid()) matchModal(p); }
    else if (superLike) toast('⭐ Super like odeslán. Uvidí ho hned.');
    else if (id && liked) toast(`${I('heart')} Like odeslán`);
    if (st.deck && st.deck.length < 5 && st.view === 'swipe') setTimeout(() => { if (!st.swipePending && uid() === owner && st.view === 'swipe') loadDeck(); }, 400);
  }
  function bindDrag() {
    const card = $('.pcard.top');
    if (!card) return;
    let sx = 0, dx = 0, sy = 0, dragging = false, moved = false, armed = false;
    card.addEventListener('pointerdown', (e) => {
      if (!e.isPrimary || e.button !== 0 || st.swipePending) return;
      dragging = true; moved = false; armed = false; dx = 0; sx = e.clientX; sy = e.clientY;
      card.setPointerCapture(e.pointerId); card.style.transition = 'none';
    });
    card.addEventListener('pointermove', (e) => {
      if (!dragging || !e.isPrimary) return;
      dx = e.clientX - sx;
      if (Math.abs(dx) > 5 || Math.abs(e.clientY - sy) > 5) moved = true;
      // Krátké cuknutí ve chvíli, kdy už puštění karty rozhodne.
      const past = Math.abs(dx) > 110;
      if (past !== armed) { armed = past; if (past) window.NexoMobile?.buzz(8); }
      card.style.transform = `translate(${dx}px, ${(e.clientY - sy) * .12}px) rotate(${reducedMotion() ? 0 : dx / 32}deg)`;
      card.style.setProperty('--like', Math.max(0, Math.min(1, dx / 100)));
      card.style.setProperty('--nope', Math.max(0, Math.min(1, -dx / 100)));
    });
    const end = (e) => {
      if (!dragging || !e.isPrimary) return;
      dragging = false;
      if (e.type === 'pointerup' && Math.abs(dx) > 110 && !st.swipePending) doSwipe(dx > 0);
      else {
        card.style.transition = reducedMotion() ? 'none' : 'transform 170ms cubic-bezier(.22,.72,.25,1)';
        card.style.transform = '';
        card.style.setProperty('--like', 0); card.style.setProperty('--nope', 0);
        if (!moved && e.type === 'pointerup') cyclePhoto(card, e);
      }
      dx = 0;
    };
    card.addEventListener('pointerup', end);
    card.addEventListener('pointercancel', end);
    card.addEventListener('lostpointercapture', end);
  }
  function cyclePhoto(card, e) {
    const p = st.people[card.dataset.id];
    const ph = p?.photos || [];
    if (ph.length < 2) return;
    const r = card.getBoundingClientRect();
    let i = Number(card.dataset.i) + (e.clientX - r.left > r.width / 2 ? 1 : -1);
    i = (i + ph.length) % ph.length;
    card.dataset.i = i;
    window.QueeroPhotos.set(card.querySelector('.pcard-img'),ph[i]);
    card.querySelectorAll('.pcard-dots i').forEach((d, k) => d.classList.toggle('on', k === i));
  }

  /* ---------- Akce ---------- */
  async function setPrivacy(patch) {
    if (await saveMe(patch)) {
      resetGrid(); st.deck = null;
      if ('incognito' in patch) toast(patch.incognito ? `${I('eyeOff')} Inkognito zapnuto` : `${I('eye')} Inkognito vypnuto, ostatní tě zase vidí`);
      if ('hide_distance' in patch) toast(patch.hide_distance ? 'Vzdálenost skryta' : 'Vzdálenost se zase zobrazuje');
      draw();
    }
  }
  function markInterestSeen() {
    st.seen = Date.now(); lsSet(SEEN_KEY + ':' + uid(), st.seen);
    if (st.taps.some((t) => !t.seen)) sb.rpc('mark_taps_seen').then(() => { st.taps.forEach((t) => (t.seen = true)); drawBadge(); });
    drawBadge();
  }
  async function saveMe(patch) {
    const owner = uid();
    const { data, error } = await sb.from('profiles').update(patch).eq('id', owner).select().single();
    if (uid() !== owner) return false;
    if (error) { toast(esc(errText(error))); return false; }
    st.me = mergeOwnProfile(data, owner);
    return true;
  }

  document.addEventListener('click', (ev) => {
    if (!ev.target.closest('.d-menu')) document.querySelectorAll('.d-menu-pop:not([hidden])').forEach((m) => (m.hidden = true));
  }, true);
  document.addEventListener('click', async (ev) => {
    const closer = ev.target.closest('[data-act="close-modal"]');
    if (closer) { closeModal(); return; }
    const el = ev.target.closest('[data-d]');
    if (!el) return;
    const d = el.dataset.d, id = el.dataset.id;
    if (d === 'retry-load') { window.location.reload(); return; }
    if (!sb) return;
    switch (d) {
      case 'sound-preview': {
        if(!st.soundTester)break;
        const status=$('#dSoundStatus');
        if(!status)break;
        status.hidden=false;status.textContent='Přehrávám…';
        const ok=await window.NexoMobile?.preview();
        if(status.isConnected)status.textContent=ok?'Zvuk byl spuštěn. Pokud ho neslyšíš, zkontroluj hlasitost médií a tichý režim.':'Prohlížeč zvuk zablokoval nebo nepodporuje. Zkontroluj povolení zvuku a zkus tlačítko znovu.';
        break;
      }
      case 'auth-resend': await resendConfirmation(el); break;
      case 'auth-mode': if (!st.busy && (!st.closed || el.dataset.m !== 'signup')) { st.authMode = el.dataset.m; draw(); } break;
      case 'auth-password': {
        const input = el.closest('.d-input-wrap')?.querySelector('input');
        if (!input) break;
        const show = input.type === 'password';
        input.type = show ? 'text' : 'password';
        el.setAttribute('aria-pressed', String(show));
        el.setAttribute('aria-label', show ? 'Skrýt heslo' : 'Zobrazit heslo');
        el.innerHTML = I(show ? 'eyeOff' : 'eye');
        break;
      }
      case 'chat-mute': await toggleMute(id);break;
      case 'chat-search-messages': searchChat();break;
      case 'voice-record': void recordVoice();break;
      case 'voice-play': await playVoice(el,id);break;
      case 'hide-profile': await hideProfile(id,true);break;
      case 'unhide-profile': await hideProfile(id,false);break;
      case 'preset-apply': case 'preset-save': case 'preset-delete': await presetAction(d);break;
      case 'moment-view': await momentViewer(id);break;
      case 'moment-step': await momentViewer(id,Number(el.dataset.step));break;
      case 'moment-activity': await momentActivity(id);break;
      case 'moment-reply': await replyMoment(id);break;
      case 'account-sessions': await accountSessions();break;
      case 'signout-others': if(confirm('Odhlásit všechny ostatní relace?')){await QCircle.push(sb,'others').catch(()=>{});const {error}=await sb.auth.signOut({scope:'others'});toast(error?esc(errText(error)):'Ostatní obnovovací relace odhlášeny.');}break;
      case 'install-queero': window.QueeroInstall?.();break;
      case 'notify-device': {
        const key='queero-notify:'+uid();
        try{
          if(localStorage.getItem(key)){
            await QCircle.push(sb,'off');localStorage.removeItem(key);toast('Oznámení vypnuta.');
          }else if(await window.QueeroNotify?.enable()){
            const remote=await QCircle.push(sb,'on',experience.muted).catch(()=>false);
            localStorage.setItem(key,remote?'push':'on');
            toast(remote?'Push oznámení zapnuta.':'Dostupná jsou jen oznámení s otevřenou aplikací.');
          }else toast('Oznámení nejsou povolena.');
        }catch{toast('Nastavení se nepodařilo změnit.');}
        if(st.view==='chats')draw();break;
      }
      case 'notify-later': try{localStorage.setItem('queero-notify-later','1');}catch{} draw(); break;
      case 'hub-heart': await hubReact(id); break;
      case 'hub-refresh': st.hub.error=false;hubFetch();break;
      case 'hub-new': hubNew(); break;
      case 'hub-delete': await hubDelete(el,id); break;
      case 'hub-report': hubReport(id);break;
      case 'mood-open': moodModal(); break;
      case 'mood-set': await setMood(el); break;
      case 'chat-pin': await toggleChatPin(el,id); break;
      case 'view': goView(el.dataset.v); break;
      case 'grid-more': if (st.gridError) { if (!st.grid?.length) resetGrid(); st.gridError = false; } loadGrid(); break;
      case 'profile-step': stepProfile(Number(el.dataset.step)); break;
      case 'reload-chats': st.convos = null; st.convosError = false; loadConvos(); draw(); break;
      case 'reload': heartbeat(false); await refreshGrid(el); break;
      case 'int-tab': st.interestTab = el.dataset.k; draw(); break;
      case 'int-swipe': {
        el.closest('.d-int')?.classList.add('is-gone');
        await doSwipe(el.dataset.l === '1', id);
        if (st.view === 'interest') draw();
        break;
      }
      case 'explore': exploreModal(); break;
      case 'explore-set': {
        const i = Number(el.dataset.i);
        const place = (el.dataset.city ? CITIES : DISTRICTS)[i];
        st.explore = i === -2 ? {name:"Celá ČR",nationwide:true} : i < 0 ? null : place ? { name: place[0], lat: place[1], lng: place[2] } : null;
        if(st.explore?.nationwide){st.filters.max_km=null;saveFilters();}
        lsSet(EXPLORE_KEY, st.explore);
        closeModal(); resetGrid(); st.deck = null; draw();
        toast(st.explore ? `${I('compass')} Prozkoumáváš ${esc(st.explore.name)}` : `${I('pin')} Zpátky u tebe`);
        break;
      }
      case 'invite': {
        const url = location.origin + location.pathname;
        const text = 'Pojď na Queero, seznamku pro LGBTQ+ komunitu z celé ČR.';
        try {
          if (navigator.share) await navigator.share({ title: 'Queero', text, url });
          else { await navigator.clipboard.writeText(`${text} ${url}`); toast(`${I('check')} Odkaz zkopírován`); }
        } catch { /* zrušeno */ }
        break;
      }
      case 'super':
        if (!isPlus()) { plusNeeded('Super like'); break; }
        doSwipe(true, null, true); break;
      case 'undo': {
        if (st.swipePending) break;
        if (!isPlus()) { plusNeeded('Vrácení swipu'); break; }
        const { data: back, error } = await sb.rpc('undo_swipe');
        if (error) { toast(esc(errText(error))); break; }
        const p = await person(back, true);
        if (p && st.deck) st.deck = [p, ...st.deck.filter((x) => x.id !== back)];
        st.convos = null; loadConvos(); draw(); toast(`${I('undo')} Vráceno: ${esc(p?.display_name || '')}`);
        break;
      }
      case 'fav': {
        const on = !el.classList.contains('on');
        const q = on ? sb.from('favorites').insert({ user_id: uid(), target: id }) : sb.from('favorites').delete().eq('user_id', uid()).eq('target', id);
        const { error } = await q;
        if (error) { toast(esc(errText(error))); break; }
        el.classList.toggle('on', on); el.setAttribute('aria-pressed', on); el.setAttribute('aria-label',on?'Odebrat z oblíbených':'Přidat do oblíbených');
        if (st.people[id]) st.people[id].favorite = on;
        (st.grid || []).forEach((p) => { if (p.id === id) p.favorite = on; });
        st.interest = null;
        toast(on ? `${I('star')} Přidáno do oblíbených` : 'Odebráno z oblíbených');
        break;
      }
      case 'album-open': openAlbum(id); break;
      case 'album-share': {
        $('#attachMenu')?.setAttribute('hidden', ''); $('#chatMenu')?.setAttribute('hidden', '');
        const { error } = await sb.rpc('share_album', { p_viewer: id });
        if (error) { toast(esc(errText(error))); break; }
        if (st.people[id]) st.people[id].i_shared_album = true;
        if (st.chat?.other === id) {
          st.chat.p.i_shared_album = true; $('#chatHead').innerHTML = chatHead(st.chat.p);
          const { data } = await sb.from('messages').select('*').eq('sender', uid()).eq('recipient', id).eq('kind', 'album').order('created_at', { ascending: false }).limit(1);
          if (data?.[0]&&st.chat?.other===id) { st.chat.msgs.push(data[0]); drawChatBody(true); }
        }
        st.albumShares = null; st.album = null;
        loadConvos();
        toast(`${I('lock')} Album sdíleno`);
        break;
      }
      case 'album-revoke': {
        $('#chatMenu')?.setAttribute('hidden', '');
        const { error } = await sb.rpc('unshare_album', { p_viewer: id });
        if (error) { toast(esc(errText(error))); break; }
        if (st.people[id]) st.people[id].i_shared_album = false;
        if (st.chat?.other === id) { st.chat.p.i_shared_album = false; $('#chatHead').innerHTML = chatHead(st.chat.p); }
        if (st.albumShares) st.albumShares = st.albumShares.filter((x) => x.viewer !== id);
        if (st.view === 'me' && !$('#modal.open')) draw();
        toast('Sdílení alba zrušeno');
        break;
      }
      case 'album-del': {
        const row = (st.album || []).find((a) => String(a.id) === id);
        if (!row) break;
        const { error } = await sb.from('album_photos').delete().eq('id', row.id);
        if (error) { toast(esc(errText(error))); break; }
        sb.storage.from('albums').remove([row.path]);
        st.album = st.album.filter((a) => a !== row); draw();
        break;
      }
      case 'gallery-step': {
        const g = $('#dProfileGallery');
        if (g) { const i = Math.round(g.scrollLeft / (g.clientWidth || 1)); g.scrollTo({ left: Math.max(0, Math.min(g.children.length - 1, i + Number(el.dataset.step))) * g.clientWidth, behavior: 'smooth' }); }
        break;
      }
      case 'photo-viewer-close': closePhotoViewer(); break;
      case 'photo-viewer-zoom': {const zoom=photoViewer?.el.classList.toggle('is-zoom'); el.setAttribute('aria-pressed',String(!!zoom));el.textContent=zoom?'−':'+';break;}
      case 'chat-photo-open': if(el.matches('.d-chat-photo-thumb')&&el.closest('.msg-line:not(.is-mine)')&&document.body.classList.contains('q-blur')&&!el.classList.contains('q-revealed')){el.classList.add('q-revealed');break;}await openPhotoViewer(id);break;
      case 'chat-photo-revoke': await revokeChatPhoto(id);break;
      case 'photo-mode': if(st.chat?.photo){st.chat.photo.mode=el.dataset.mode;drawComposePreview();}break;
      case 'chat-image-retry': if (st.chat) loadChatImage(st.chat, el.dataset.path); break;
      case 'reply-cancel': if (st.chat) { st.chat.reply = null; drawComposePreview(); } break;
      case 'photo-cancel': if (st.chat?.photo) { URL.revokeObjectURL(st.chat.photo.url); st.chat.photo = null; drawComposePreview(); syncComposer(); } break;
      case 'msg-reply': {
        const chat = st.chat, m = chat && chatMessage(chat,id);
        if (m && !m._state && st.chatFeatures) { chat.reply = m; chat.reactionOpen = null; drawChatBody(); drawComposePreview(); $('#dChatInput')?.focus({ preventScroll: true }); }
        break;
      }
      case 'reply-jump': {
        const chat = st.chat, find = () => [...document.querySelectorAll('[data-msg-id]')].find((n) => n.dataset.msgId === String(id));
        for (let i = 0; i < 6 && chat && st.chat === chat && chat.more && !chat.older && !chat.olderError && !find(); i++) { chat.followBottom = false; await loadOlder(chat); }
        if (st.chat !== chat) break;
        const node = find();
        if (node) {
          const body = $('#chatBody');
          if (body) {
            st.chat.followBottom = false;
            const r = node.getBoundingClientRect(), br = body.getBoundingClientRect();
            body.scrollTo({top: body.scrollTop + r.top - br.top - (body.clientHeight - r.height) / 2, behavior: reducedMotion() ? 'instant' : 'smooth'});
          }
          node.classList.add('is-quoted'); setTimeout(() => node.classList.remove('is-quoted'),1300);
        }
        else toast('Starší zpráva není načtená.');
        break;
      }
      case 'react-menu': if (st.chat) { st.chat.reactionOpen = String(st.chat.reactionOpen) === String(id) ? null : id; drawChatBody(); } break;
      case 'react': reactToMessage(id,el.dataset.emoji); break;
      case 'chat-older': if (st.chat) void loadOlder(st.chat, true); break;
      case 'msg-retry': {
        const chat = st.chat, row = chat && chatMessage(chat,id);
        if (row?._state === 'failed') transmit(row,chat);
        break;
      }
      case 'msg-dismiss': {
        const chat = st.chat, row = chat && chatMessage(chat,id);
        if (row?._state === 'failed') { removeOutbox(row); chat.msgs = chat.msgs.filter((m) => m !== row); drawChatBody(); }
        break;
      }
      case 'chat-jump': if(st.chat){st.chat.followBottom=true;scrollChatBottom();el.hidden=true;}break;
      case 'chat-back': chatBack(); break;
      case 'chat-tone-open': chatToneModal();break;
      case 'chat-tone': setChatTone(el.dataset.k);break;
      case 'chat-menu': { if(st.chat && $('#chatMenu')?.hidden) $('#chatHead').innerHTML=chatHead(st.chat.p); const m = $('#chatMenu'); m.hidden = !m.hidden; $('#attachMenu')?.setAttribute('hidden', ''); break; }
      case 'attach': { const m = $('#attachMenu'); m.hidden = !m.hidden; $('#chatMenu')?.setAttribute('hidden', ''); break; }
      case 'gif-select': {
        const chat=st.chat;
        if(!chat || chat.sending)break;
        await gifs.open({chat,client:sb,isCurrent:()=>st.chat===chat && chat.owner===uid(),
          local:()=>$('#dGifFile')?.click(),
          send:async body=>{
            chat.sending=true; syncComposer();
            try{return await sendMessage(body);}
            catch(e){toast(esc(errText(e)));return false;}
            finally{chat.sending=false;if(st.chat===chat)syncComposer();}
          }});
        break;
      }
      case 'send-location': {
        $('#attachMenu')?.setAttribute('hidden', '');
        toast(`${I('pin')} Zjišťuji polohu…`);
        const chat = st.chat; const c = await locate();
        if (st.chat !== chat) break;
        if (!c) { toast('Polohu se nepodařilo zjistit. Povol ji v prohlížeči.'); break; }
        await sendMessage('', null, { kind: 'location', lat: Math.round(c.lat * 1e5) / 1e5, lng: Math.round(c.lng * 1e5) / 1e5 });
        break;
      }
      case 'unmatch': {
        if (!el.dataset.confirm) { el.dataset.confirm = '1'; el.innerHTML = `${I('heart')} Opravdu? Konverzace zmizí oběma`; break; }
        const { error } = await sb.rpc('unmatch', { p_other: id });
        st.history.delete(id);st.hub.rows=null;
        if (error) { toast(esc(errText(error))); break; }
        if (st.people[id]) st.people[id].is_match = false;
        st.convos = null; loadConvos(); closeModal(); if(st.chat?.other===id){closeConversation();historyReplaceChatList();} draw();
        toast('Match zrušen');
        break;
      }
      case 'incognito': await setPrivacy({ incognito: false }); break;
      case 'appearance': changeAppearance(el.dataset.theme); break;
      case 'f-panel': {
        st.filterPanelOpen = !st.filterPanelOpen;
        const panel = document.getElementById('dFilterMore');
        if (panel) { panel.hidden = !st.filterPanelOpen; panel.classList.toggle('is-open', st.filterPanelOpen); el.setAttribute('aria-expanded', String(st.filterPanelOpen)); }
        break;
      }
      case 'member-card': memberCard(); break;
      case 'me-tab': st.meTab = el.dataset.k;if(st.meTab==='settings'&&!st.blocked.loading&&!st.blocked.pending)st.blocked=newBlockedState();draw(); break;
      case 'blocked-reload': st.blocked.error=false;paintBlocked();loadBlockedAccounts();break;
      case 'unblock-open': unblockOpen(id);break;
      case 'unblock-confirm': await unblockAccount(el,id);break;
      case 'goto-sec': {
        st.meTab = el.dataset.k === 'photos' ? 'photos' : 'profile'; draw();
        const t = $(`#sec-${el.dataset.k}`);
        t?.scrollIntoView({ behavior: reducedMotion() ? 'instant' : 'smooth', block: 'start' });
        t?.classList.add('is-hl'); setTimeout(() => t?.classList.remove('is-hl'), 1600);
        break;
      }
      case 'rules': rulesModal(); break;
      case 'rules-ob': rulesModal(false); break;
      case 'ob-back': obCollect(el.closest('form')); st.ob.step--; draw(); break;
      case 'ob-photo-del': {
        const i = Number(el.dataset.i);
        URL.revokeObjectURL(st.ob.previews[i]);
        st.ob.previews.splice(i, 1); st.ob.files.splice(i, 1);
        obCollect(el.closest('form')); draw(); break;
      }
      case 'locate': await heartbeat(); resetGrid(); st.deck = null; draw(); break;
      case 'filters': filtersModal(); break;
      case 'sort': if((st.filters.sort||'distance')!==el.dataset.k){st.filters.sort=el.dataset.k; saveFilters(); resetGrid(); draw();} break;
      case 'f-toggle': st.filters[el.dataset.k] = !st.filters[el.dataset.k]; saveFilters(); resetGrid(); st.deck = null; draw(); break;
      case 'f-tribe': {
        const k = el.dataset.k, t = st.filters.tribes;
        st.filters.tribes = t.includes(k) ? t.filter((x) => x !== k) : [...t, k];
        saveFilters(); resetGrid(); st.deck = null; draw(); break;
      }
      case 'f-reset': st.filters = emptyFilters(); saveFilters(); closeModal(); resetGrid(); st.deck = null; draw(); break;
      case 'deck-mode': st.deckMode = el.dataset.k || null; st.deck = null; draw(); break;
      case 'open-profile': openProfile(id, 0, el); break;
      case 'chat': openChat(id); break;
      case 'swipe': doSwipe(el.dataset.l === '1'); break;
      case 'like': likeProfile(id); break;
      case 'tap': {
        el.disabled = true;
        const { error } = await sb.from('taps').insert({ from_id: uid(), to_id: id, kind: el.dataset.k });
        toast(error ? esc(errText(error)) : `${I(TAPS[el.dataset.k][0])} Tap odeslán`);
        break;
      }
      case 'block': {
        if (!el.dataset.confirm) { el.dataset.confirm = '1'; el.textContent = 'Opravdu blokovat?'; break; }
        const { error } = await sb.from('blocks').insert({ blocker: uid(), blocked: id });
        st.history.delete(id);st.hub.rows=null;
        if (error) { toast(esc(errText(error))); break; }
        st.blocked=newBlockedState();delete st.people[id];
        if(st.hub.rows){st.hub.rows=st.hub.rows.filter(r=>r.author!==id);hubPaint();}
        st.grid = st.grid && st.grid.filter((p) => p.id !== id);
        st.deck = st.deck && st.deck.filter((p) => p.id !== id);
        st.convos = null; loadConvos();
        closeModal(); if(st.chat?.other===id){closeConversation();historyReplaceChatList();} draw(); toast('Uživatel zablokován. Už tě neuvidí a nenapíše ti.');
        break;
      }
      case 'report': {
        modal(`<form id="dReport" class="d-form" data-id="${id}"><h2>Nahlásit profil</h2>
          <label class="field"><span>Důvod</span><select name="reason">${Object.entries(REASONS).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></label>
          <label class="field"><span>Podrobnosti</span><textarea name="details" maxlength="1000" rows="3"></textarea></label>
          <label class="check"><input type="checkbox" name="block" checked /> Zároveň zablokovat</label>
          <button class="btn btn-grad btn-block">Odeslat hlášení</button></form>`);
        break;
      }
      case 'photo-del': {
        const i = Number(el.dataset.i);
        const path = st.me.photos[i];
        const photos = st.me.photos.filter((_, k) => k !== i);
        if (await saveMe({ photos })) { sb.storage.from('photos').remove([path, window.QueeroPhotos.thumb(path)]); draw(); }
        break;
      }
      case 'photo-main': {
        const i = Number(el.dataset.i);
        const photos = [st.me.photos[i], ...st.me.photos.filter((_, k) => k !== i)];
        if (await saveMe({ photos })) draw();
        break;
      }
      case 'logout': await QCircle.push(sb,'off').catch(()=>{});localStorage.removeItem('queero-notify:'+uid());stopLive(); await sb.auth.signOut(); break;
      case 'delete-account': {
        if (!el.dataset.confirm) { el.dataset.confirm = '1'; el.innerHTML = 'Opravdu smazat vše? Klikni znovu'; break; }
        el.disabled = true;
        const owner = uid();
        // Remove private attachments before deleting the account; never silently leave them behind.
        const media = sb.storage.from('chat-media');
        try {
          while (true) {
            const {data,error} = await media.list(owner + '/chat', {limit: 100});
            if (error) throw error;
            if (!data?.length) break;
            const removal = await media.remove(data.map(f => owner + '/chat/' + f.name));
            if (removal.error) throw removal.error;
            if (!removal.data?.length) throw new Error('Fotky se nepodařilo odstranit.');
          }
        } catch { toast('Soukromé fotky se nepodařilo smazat. Zkus to znovu.'); el.disabled = false; break; }
        const { data: files } = await sb.storage.from('photos').list(uid());
        const { data: chatFiles } = await sb.storage.from('photos').list(uid() + '/chat');
        const { data: thumbFiles } = await sb.storage.from('photos').list(uid() + '/t');
        const paths = [...(thumbFiles || []).map((f) => `${uid()}/t/${f.name}`), ...(files || []).filter((f) => f.id).map((f) => `${uid()}/${f.name}`), ...(chatFiles || []).map((f) => `${uid()}/chat/${f.name}`)];
        if (paths.length) await sb.storage.from('photos').remove(paths);
        const { data: albumFiles } = await sb.storage.from('albums').list(uid());
        if (albumFiles?.length) await sb.storage.from('albums').remove(albumFiles.map((f) => `${uid()}/${f.name}`));
        const { error } = await sb.rpc('delete_account');
        if (error) { toast(esc(errText(error))); el.disabled = false; break; }
        stopLive(); await sb.auth.signOut(); toast('Účet byl smazán.');
        break;
      }
    }
  });

  document.addEventListener('change', async (ev) => {
    const el = ev.target;
    if (!sb || !el.dataset) return;
    const d = el.dataset.d;
    if(el.name==='audience'&&el.checked&&el.form?.id==='dHubNew'){const chosen=el.form.querySelector('[name=audience_mode][value=selected]');if(chosen)chosen.checked=true;}
    if(d==='vibration'){window.NexoMobile?.setBuzz(el.checked);return;}
    if(d==='message-sound'){window.NexoMobile?.setSound(uid(),el.checked);return;}
    if(el.matches('input[type=range]')&&el.closest('[data-quick-range]')){applyQuickRange(el);return;}
    if(d==='hub-photo-preview') {
      const img=el.closest('label')?.querySelector('.hub-preview'),file=el.files?.[0];
      if(img){img.hidden=true;img.removeAttribute('src');}
      if(file&&img){try{const blob=await processImage(file,700);if(!img.isConnected||el.files?.[0]!==file)return;const reader=new FileReader();reader.onload=()=>{if(img.isConnected&&el.files?.[0]===file){img.src=reader.result;img.hidden=false;}};reader.readAsDataURL(blob);}catch{toast('Fotografii se nepodařilo načíst.');}}
      return;
    }
    if (d === 'photo-add') {
      const files = [...el.files].slice(0, 6 - st.me.photos.length);
      if (!files.length) return;
      toast('Nahrávám fotky…');
      try {
        const paths = [];
        for (const f of files) paths.push(await uploadPhoto(f));
        if (await saveMe({ photos: [...st.me.photos, ...paths] })) { draw(); toast(`${I('check')} Fotky nahrány`); }
      } catch (e) { toast(esc(errText(e))); }
    }
    if (d === 'ob-photo') {
      const ob = st.ob;
      for (const file of [...el.files].slice(0, 6 - ob.files.length)) {
        if (!/^image\//.test(file.type)) continue;
        ob.files.push(file); ob.previews.push(URL.createObjectURL(file));
      }
      obCollect(el.closest('form')); draw();
    }
    if (d === 'album-add') {
      const files = [...el.files].slice(0, 12 - (st.album || []).length);
      if (!files.length) return;
      toast('Nahrávám do alba…');
      try {
        for (const f of files) {
          const blob = await processImage(f);
          const path = `${uid()}/${crypto.randomUUID()}.jpg`;
          const up = await sb.storage.from('albums').upload(path, blob, { contentType: 'image/jpeg', upsert: false });
          if (up.error) throw up.error;
          const ins = await sb.from('album_photos').insert({ owner: uid(), path });
          if (ins.error) { await sb.storage.from('albums').remove([path]); throw ins.error; }
        }
        st.album = null; draw(); toast(`${I('check')} Přidáno do soukromého alba`);
      } catch (e) { toast(esc(errText(e))); }
    }
    if (d === 'incognito-toggle') await setPrivacy({ incognito: el.checked });
    if(d==='photo-hours' && st.chat?.photo){st.chat.photo.hours=Number(el.value);return;}
    if (d === 'hide-distance-toggle') await setPrivacy({ hide_distance: el.checked });
    if ((d === 'chat-photo' || d === 'chat-gif') && el.files[0]) {
      stagePhoto(el.files[0],d==='chat-gif'); el.value = '';
    }
  });

  document.addEventListener('submit', async (ev) => {
    const f = ev.target;
    if(f.id==='dExperienceSettings'&&sb){ev.preventDefault();await saveExperienceSettings(f,new FormData(f));return;}
    if (!sb || !['dAuth', 'dOnboard', 'dProfile', 'dChatForm', 'dReport', 'dFilters', 'dHubNew', 'dHubReport'].includes(f.id)) return;
    ev.preventDefault();
    const fd = new FormData(f);
    if (f.id === 'dChatForm') {
      const inp = $('#dChatInput'), chat = st.chat, t = inp.value.trim();
      if (!chat || chat.sending || (!t && !chat.photo)) return;
      const photo = chat.photo;
      chat.photo = null; inp.value = ''; saveDraft(chat,''); drawComposePreview();
      chat.sending = true; syncComposer();
      try { await sendMessage(t,null,photo ? {_file:photo.file,_localUrl:photo.url,image_mode:photo.mode,_hours:photo.hours} : {}); }
      finally { chat.sending = false; if (st.chat === chat) syncComposer(); }
      return;
    }
    if (f.id==='dHubNew'){await hubPublish(f,fd);return;}
    if(f.id==='dHubReport'){
      const btn=f.querySelector('button'),owner=uid();if(btn.disabled)return;btn.disabled=true;
      try{const {error}=await sb.rpc('nexo_community_report',{p_id:f.dataset.id,p_reason:fd.get('reason'),p_details:String(fd.get('details')||'')});if(uid()!==owner)return;if(error)throw error;if(f.isConnected)closeModal();toast('Děkujeme, hlášení prověříme.');}
      catch(e){if(uid()===owner)toast(esc(errText(e)));}finally{btn.disabled=false;}return;
    }
    if (f.id === 'dAuth') {
      if (st.busy) return;
      st.busy = true;
      const submit = f.querySelector('button:not([type]), button[type=submit]');
      const submitText = submit.textContent;
      submit.disabled = true;
      submit.textContent = 'Chvilku…';
      const email = String(fd.get('email')).trim(), password = String(fd.get('password') || '');
      let res;
      const redirect = location.origin + location.pathname;
      try {
      if (st.authMode === 'signup' && !st.closed) {
        if (st.emailReady) res = await sb.auth.signUp({ email, password, options: { emailRedirectTo: redirect } });
        // Testovací provoz (než se zapne deploy/setup-email.sh): účet je rovnou potvrzený, bez e-mailu
        else res = await sb.rpc('test_signup', { p_email: email, p_password: password });
        if (!res.error && !st.emailReady) res = await sb.auth.signInWithPassword({ email: email.toLowerCase(), password });
      }
      else if (st.authMode === 'reset') res = await sb.auth.resetPasswordForEmail(email, { redirectTo: redirect });
      else res = await sb.auth.signInWithPassword({ email, password });
      } catch (error) { res = { error }; }
      finally { st.busy = false; submit.disabled = false; submit.textContent = submitText; }
      if (res.error && st.emailReady && /not confirmed/i.test(res.error.message || '')) { confirmModal(email, true); return; }
      if (res.error) { toast(esc(errText(res.error))); return; }
      if (st.authMode === 'signup' && !res.data.session) { st.authMode = 'login'; draw(); confirmModal(email); }
      if (st.authMode === 'reset') { modal(`<div class="center"><h2>Odkaz odeslán</h2><p class="muted">Pokud účet existuje, přijde ti e-mail s odkazem pro nastavení nového hesla.</p></div>`); }
      return;
    }
    if (f.id === 'dOnboard') {
      obCollect(f);
      const ob = st.ob;
      if (ob.step === 1 && (!Number.isInteger(ob.age_years) || ob.age_years < 18 || ob.age_years > 99)) { toast('Vyber svůj věk. Queero je od 18 let.'); f.querySelector('#qAge')?.focus(); return; }
      if (ob.step === 1 && (!ob.rules || !ob.consent)) { toast('Potvrď pravidla a souhlas s citlivými údaji.'); return; }
      if (ob.step < 3) { ob.step++; draw(); return; }
      if (!ob.rules || !ob.consent) { ob.step = 1; draw(); return; }
      st.busy = true; draw();
      const row = {
        id: uid(), display_name: ob.name, age_years: ob.age_years, bio: ob.bio,
        gender: ob.gender, discover_gender: ob.discover_gender,
        looking_for: ob.looking.length ? ob.looking : ['date'], position: ob.position || null, tribes: ob.tribes,
        rules_accepted_at: new Date().toISOString(), sensitive_consent_at: new Date().toISOString(),
      };
      const { data, error } = await sb.from('profiles').insert(row).select().single();
      if (error) { st.busy = false; toast(esc(/18/.test(error.message) ? 'Queero je pouze pro osoby starší 18 let.' : errText(error))); draw(); return; }
      st.me = data;
      try {
        const paths = [];
        for (const file of ob.files) paths.push(await uploadPhoto(file));
        if (paths.length) await saveMe({ photos: paths });
      } catch (e) { toast('Fotky se nepodařilo nahrát: ' + esc(errText(e))); }
      ob.previews.forEach((u) => URL.revokeObjectURL(u));
      st.ob = null;
      st.busy = false;
      startLive();
      st.view = 'grid'; history.replaceState(null, '', '#okoli');
      draw();
      return;
    }
    if (f.id === 'dProfile') {
      const v = (k) => (fd.get(k) ? String(fd.get(k)) : null);
      const n = (k) => (fd.get(k) ? Number(fd.get(k)) : null);
      const years = n('age_years');
      if (!validAge(fd.get('age_years'))) { toast('Zadej věk od 18 do 99 let.'); return; }
      const preference = v('discover_gender') || 'any';
      const changedPreference = preference !== st.me.discover_gender;
      const ok = await saveMe({
        age_years: years, discover_gender: preference, display_name: String(fd.get('name')).trim(), bio: String(fd.get('bio') || '').trim(),
        looking_for: fd.getAll('looking').length ? fd.getAll('looking') : ['date'],
        tags: fd.getAll('tags').slice(0, 20), tribes: fd.getAll('tribes'), meet_at: fd.getAll('meet_at'), languages: fd.getAll('languages').slice(0, 8),
        height_cm: n('height'), weight_kg: n('weight'), body_type: v('body_type'), position: v('position'),
        relationship: v('relationship'), nsfw: v('nsfw'), gender: v('gender'), pronouns: v('pronouns')?.trim() || null,
        smoking: v('smoking'), hiv_status: v('hiv_status'), last_tested: v('last_tested'),
      });
      if (ok) { if (changedPreference) { st.filters.gender = []; saveFilters(); } toast(`${I('check')} Profil uložen`); resetGrid(); st.deck = null; draw(); }
      return;
    }
    if (f.id === 'dFilters') {
      const n = (k) => (fd.get(k) !== null && fd.get(k) !== '' ? Number(fd.get(k)) : null);
      const edge = (v, bound) => (v === bound ? null : v);  // krajní hodnota = bez omezení
      st.filters = {
        qShared:isPlus()&&fd.has('qShared'),
        online: !!fd.get('online'), has_photo: !!fd.get('has_photo'), verified: !!fd.get('verified'), favorites: !!fd.get('favorites'),
        min_age: n('min_age') || 18, max_age: n('max_age') || 99, max_km: st.explore?.nationwide ? st.filters.max_km : KM_STEPS[n('km_idx') ?? KM_STEPS.length - 1] ?? null,
        min_height: edge(n('min_height'), 150), max_height: edge(n('max_height'), 210),
        min_weight: edge(n('min_weight'), 45), max_weight: edge(n('max_weight'), 140),
        looking: fd.getAll('looking'), positions: fd.getAll('positions'), tribes: fd.getAll('tribes'), body_types: fd.getAll('body_types'),
        relationship: fd.getAll('relationship'), meet_at: fd.getAll('meet_at'), nsfw: fd.getAll('nsfw'), gender: fd.getAll('gender'),
      };
      saveFilters(); closeModal(); resetGrid(); st.deck = null; draw();
      return;
    }
    if (f.id === 'dReport') {
      const target = f.dataset.id;
      const { error } = await sb.from('reports').insert({ reporter: uid(), reported: target, reason: fd.get('reason'), details: String(fd.get('details') || '') });
      if (error) return toast(esc(errText(error)));
      if (fd.get('block')) {st.history.delete(target);st.hub.rows=null;await sb.from('blocks').insert({ blocker: uid(), blocked: target });st.blocked=newBlockedState();}
      delete st.people[target]; resetGrid(); st.deck = null; st.convos = null; loadConvos();
      closeModal(); if(fd.get('block')&&st.chat?.other===target){closeConversation();historyReplaceChatList();} draw(); toast('Děkujeme, hlášení prověříme.');
    }
  });

  document.addEventListener('input', (ev) => {
    if(['dChatSearch','dChatListSearch'].includes(ev.target.id)){
      st.chatSearch=ev.target.value;drawChatSide();
      const other=$('#'+(ev.target.id==='dChatSearch'?'dChatListSearch':'dChatSearch'));if(other)other.value=st.chatSearch;
      const list=$('#dChatListContent');if(list)list.innerHTML=chatsView();return;
    }
    if (ev.target.matches('.d-track input[type=range]')) syncSlider(ev.target);
    if (ev.target.id === 'dChatInput') { saveDraft(st.chat,ev.target.value); syncComposer(); if (ev.target.value) sendTyping(); }
    if (ev.target.closest && ev.target.closest('#dProfile')) {
      const h = $('#dSaveHint'); if (h) { h.textContent = 'Máš neuložené změny'; h.classList.add('is-dirty'); }
    }
  });

  document.addEventListener('contextmenu',ev=>{if(ev.target.closest('.d-photo-viewer,.d-chat-photo-thumb,.d-compose-photo img'))ev.preventDefault();});
  document.addEventListener('dragstart',ev=>{if(ev.target.closest('.d-photo-viewer,.d-chat-photo-thumb,.d-compose-photo img'))ev.preventDefault();});
  document.addEventListener('keydown', (ev) => {
    if(photoViewer && ev.key==='Escape'){ev.preventDefault();closePhotoViewer();return;}
    if(photoViewer && ev.key==='Tab'){const buttons=[...photoViewer.el.querySelectorAll('button')]; const i=buttons.indexOf(document.activeElement);ev.preventDefault();buttons[(i+(ev.shiftKey?-1:1)+buttons.length)%buttons.length].focus();return;}
    if (ev.target.id === 'dChatInput' && ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing && window.matchMedia('(pointer: fine)').matches) { ev.preventDefault(); $('#dChatForm')?.requestSubmit(); return; }
    if (ev.key === 'Escape' && $('#modal.open')) { closeModal(); return; }
    if (ev.key === 'Escape' && st.chat?.reactionOpen) { st.chat.reactionOpen = null; drawChatBody(); return; }

    if (st.profileId && !ev.altKey && !ev.ctrlKey && !ev.metaKey && !ev.target.matches('input,textarea,select,[contenteditable]') && ['ArrowLeft','ArrowRight'].includes(ev.key)) {
      ev.preventDefault();
      if (ev.shiftKey) {
        const button = $(`[data-d="gallery-step"][data-step="${ev.key === 'ArrowLeft' ? -1 : 1}"]`);
        if (button && !button.disabled) button.click();
      } else stepProfile(ev.key === 'ArrowLeft' ? -1 : 1);
      return;
    }
    if (!st.mounted || st.view !== 'swipe' || $('#modal.open') || ev.target.matches('input,textarea,select')) return;
    if (ev.key === 'ArrowLeft') doSwipe(false);
    if (ev.key === 'ArrowRight') doSwipe(true);
  });

  /* Account-scoped experience tools. Rendering is enabled only after the backend responds. */
  const experienceDefaults=()=>({ready:false,settings:{inbox_mode:'all',photo_mode:'all',hide_health:false,prompt:'',sort_shared:false},muted:new Set(),hidden:[],presets:[],flags:{voice:true,moments:true}});
  let experience=experienceDefaults(), experienceSeq=0, voiceRecording=null;
  async function loadExperience(redraw=false){
    const owner=uid(), seq=++experienceSeq;
    if(!owner)return;
    try{
      const [{data,error},{data:flags}]=await Promise.all([sb.rpc('queero_experience_state'),sb.rpc('queero_feature_flags')]);
      if(uid()!==owner||seq!==experienceSeq||error||!data)return;
      const first=!experience.ready;
      experience={ready:true,settings:{...experienceDefaults().settings,...data.settings},muted:new Set(data.muted||[]),hidden:data.hidden||[],presets:data.presets||[],flags:{...experienceDefaults().flags,...flags}};
      if(first&&st.booted&&st.view==='grid'){resetGrid();draw();}else if(first&&st.booted&&st.view==='community'){hubPaint();}
      if(redraw&&st.view==='me'&&st.meTab==='settings'&&!$('#modal.open'))draw();
    }catch{}
  }
  async function experienceRpc(name,args={}){
    const owner=uid();const {data,error}=await sb.rpc(name,args);
    if(owner!==uid())throw new Error('Účet se změnil.');
    if(error)throw error;
    return data;
  }
  const mutedChat=id=>experience.muted.has(id);
  async function toggleMute(id){
    const mute=!mutedChat(id);
    try{await experienceRpc('queero_chat_option',{p_peer:id,p_muted:mute});if(mute)experience.muted.add(id);else experience.muted.delete(id);
      await QCircle.push(sb,'mute',experience.muted).catch(()=>{});
      if(st.chat?.other===id)$('#chatHead').innerHTML=chatHead(st.chat.p);
      toast(mute?'Oznámení konverzace vypnutá.':'Oznámení konverzace zapnutá.');drawChatSide();
    }catch(e){toast(esc(errText(e)));}
  }
  function privacyExperienceMarkup(){
    if(!experience.ready)return '';
    const p=experience.settings;
    const select=(name,choices)=>'<select name="'+name+'">'+choices.map(([v,l])=>'<option value="'+v+'" '+(p[name]===v?'selected':'')+'>'+l+'</option>').join('')+'</select>';
    return '<section class="d-pro-sec"><div class="d-pro-sec-h"><h3>Komunikace a viditelnost</h3></div><form id="dExperienceSettings" class="d-form">'+
      '<label class="field"><span>Kdo může začít novou konverzaci</span>'+select('inbox_mode',[['all','Všichni'],['matches','Pouze matche']])+'</label>'+
      '<label class="field"><span>Příchozí fotografie</span>'+select('photo_mode',[['all','Povolit'],['matches','Pouze matche'],['none','Nepovolit']])+'</label>'+
      '<label class="check"><input type="checkbox" name="hide_health" '+(p.hide_health?'checked':'')+'> Skrýt zdravotní údaje na profilu</label>'+
      '<label class="check"><input type="checkbox" name="sort_shared" '+(p.sort_shared?'checked':'')+'> V Okolí upřednostnit společné zájmy</label>'+
      '<label class="field"><span>Otázka k zahájení konverzace</span><textarea name="prompt" rows="2" maxlength="240" placeholder="Na co se mě můžeš zeptat?">'+esc(p.prompt)+'</textarea></label>'+
      '<button class="btn btn-grad btn-sm">Uložit nastavení</button></form></section>'+
      '<section class="d-pro-sec"><h3>Skryté profily</h3><p class="muted small">Nepotkáš je v Okolí ani při swipování. Nejde o blokaci.</p>'+
      (experience.hidden.length?experience.hidden.map(r=>'<div class="qx-row"><span>'+esc(r.name)+'</span><button class="btn btn-ghost btn-sm" data-d="unhide-profile" data-id="'+esc(r.id)+'">Znovu zobrazit</button></div>').join(''):'<p class="muted small">Žádné skryté profily.</p>')+'</section>'+
      '<section class="d-pro-sec"><h3>Zařízení</h3><div class="btn-row"><button class="btn btn-ghost btn-sm" data-d="account-sessions">Přihlášené relace</button><button class="btn btn-ghost btn-sm" data-d="signout-others">Odhlásit ostatní zařízení</button><button class="btn btn-ghost btn-sm" data-d="install-queero">Přidat Queero na plochu</button><button class="btn btn-ghost btn-sm" data-d="notify-device">Oznámení na tomto zařízení</button></div><p class="muted small">Po zapnutí se může zobrazit obecné upozornění na novou zprávu i při zavřené aplikaci. Bez obsahu zprávy.</p></section>';
  }
  async function saveExperienceSettings(f,fd){
    const btn=f.querySelector('button');btn.disabled=true;
    try{
      const p={inbox_mode:fd.get('inbox_mode'),photo_mode:fd.get('photo_mode'),hide_health:fd.has('hide_health'),prompt:String(fd.get('prompt')||''),sort_shared:fd.has('sort_shared')};
      await experienceRpc('queero_set_preferences',Object.fromEntries(Object.entries(p).map(([k,v])=>['p_'+k,v])));
      experience.settings=p;resetGrid();st.deck=null;toast('Nastavení uloženo.');draw();
    }catch(e){toast(esc(errText(e)));}finally{btn.disabled=false;}
  }
  async function hideProfile(id,hide){
    try{await experienceRpc('queero_hide_profile',{p_peer:id,p_hide:hide});await loadExperience();closeModal();resetGrid();st.deck=null;draw();toast(hide?'Profil skrytý v Okolí a Swipu.':'Profil se znovu zobrazuje.');}
    catch(e){toast(esc(errText(e)));}
  }
  function presetMarkup(){
    if(!experience.ready)return '';
    return '<div class="qx-presets"><label class="field"><span>Uložené sady filtrů</span><select id="qxPreset"><option value="">Vyber sadu</option>'+experience.presets.map((r,i)=>'<option value="'+i+'">'+esc(r.name)+'</option>').join('')+'</select></label><div class="btn-row"><button type="button" class="btn btn-ghost btn-sm" data-d="preset-apply">Použít</button><button type="button" class="btn btn-ghost btn-sm" data-d="preset-save">Uložit aktuální</button><button type="button" class="btn btn-ghost btn-sm" data-d="preset-delete">Smazat</button></div></div>';
  }
  function filterValues(fd){
    const n=k=>fd.get(k)!==null&&fd.get(k)!==''?Number(fd.get(k)):null,edge=(v,b)=>v===b?null:v;
    return {online:!!fd.get('online'),has_photo:!!fd.get('has_photo'),verified:!!fd.get('verified'),favorites:!!fd.get('favorites'),
      min_age:n('min_age')||18,max_age:n('max_age')||99,max_km:st.explore?.nationwide?st.filters.max_km:KM_STEPS[n('km_idx')??KM_STEPS.length-1]??null,
      min_height:edge(n('min_height'),150),max_height:edge(n('max_height'),210),min_weight:edge(n('min_weight'),45),max_weight:edge(n('max_weight'),140),
      ...Object.fromEntries(['looking','positions','tribes','body_types','relationship','meet_at','nsfw','gender'].map(k=>[k,fd.getAll(k)]))};
  }
  async function presetAction(action){
    const val=$('#qxPreset')?.value, row=val!==''?experience.presets[Number(val)]:null;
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
  function queueDraft(chat,text){
    if(!experience.ready||chat.owner!==uid())return;
    chat.draftVersion=(chat.draftVersion||0)+1;chat.draftText=text;clearTimeout(chat.draftTimer);
    chat.draftTimer=setTimeout(()=>flushDraft(chat),450);
  }
  function flushDraft(chat){
    if(!chat||chat.owner!==uid()||chat.draftText===undefined)return;
    clearTimeout(chat.draftTimer); const value=chat.draftText;delete chat.draftText;
    chat.draftTask=(chat.draftTask||Promise.resolve()).catch(()=>{}).then(async()=>{if(uid()===chat.owner)await sb.rpc('queero_chat_option',{p_peer:chat.other,p_draft:value});}).catch(()=>{});
  }
  async function restoreDraft(chat){
    if(!experience.ready)return;
    try{const data=await experienceRpc('queero_chat_option',{p_peer:chat.other});const input=$('#dChatInput');
      if(st.chat===chat&&!chat.draftVersion&&input&&typeof data?.draft==='string'){input.value=data.draft;try{if(data.draft)localStorage.setItem(draftKey(chat),data.draft);else localStorage.removeItem(draftKey(chat));}catch{}syncComposer();}
    }catch{}
  }
  function stopVoiceRecording(){
    const r=voiceRecording;if(!r)return;voiceRecording=null;clearTimeout(r.timer);clearInterval(r.clock);
    if(r.record?.state==='recording')try{r.record.stop();}catch{}
    r.stream?.getTracks().forEach(t=>t.stop());if(r.url)URL.revokeObjectURL(r.url);
  }
  async function recordVoice(){
    const chat=st.chat;if(!chat||!experience.flags.voice)return;
    if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder){toast('Tento prohlížeč nepodporuje hlasové zprávy.');return;}
    modal('<div class="d-form"><h2>Hlasová zpráva</h2><p id="qxRecStatus" class="muted">Povol mikrofon a nahraj nejvýše 60 sekund.</p><div id="qxVoicePreview"></div><div class="btn-row"><button class="btn btn-ghost" id="qxVoiceStop" disabled>Ukončit nahrávání</button><button class="btn btn-grad" id="qxVoiceSend" disabled>Odeslat</button></div></div>','qx-record-modal');
    const status=$('#qxRecStatus'), stop=$('#qxVoiceStop'), send=$('#qxVoiceSend');
    const r=voiceRecording={chat,chunks:[],stream:null};
    try {
      r.stream=await navigator.mediaDevices.getUserMedia({audio:true});
      if(voiceRecording!==r||st.chat!==chat||uid()!==chat.owner){r.stream.getTracks().forEach(t=>t.stop());return;}
      const type=['audio/webm;codecs=opus','audio/mp4','audio/ogg;codecs=opus'].find(x=>MediaRecorder.isTypeSupported(x));
      if(!type)throw new Error('Nepodporovaný formát zvuku.');
      r.record=new MediaRecorder(r.stream,{mimeType:type,audioBitsPerSecond:64000});r.started=Date.now();
      r.record.ondataavailable=e=>{if(voiceRecording===r&&e.data.size)r.chunks.push(e.data);};
      r.record.onstop=()=>{
        r.stream.getTracks().forEach(t=>t.stop());clearInterval(r.clock);clearTimeout(r.timer);
        if(voiceRecording!==r||!status.isConnected)return;
        r.mime=r.record.mimeType.split(';')[0];r.duration=Math.min(61000,Date.now()-r.started);
        r.blob=new Blob(r.chunks,{type:r.mime});if(r.blob.size>1200000||r.duration<200){status.textContent='Nahrávka je příliš dlouhá nebo krátká. Zavři a zkus znovu.';return;}
        r.url=URL.createObjectURL(r.blob);$('#qxVoicePreview').innerHTML='<audio controls preload="metadata"></audio>';$('#qxVoicePreview audio').src=r.url;void voiceWave(r.blob).then(w=>{if(voiceRecording===r&&$('#qxVoicePreview'))$('#qxVoicePreview').insertAdjacentHTML('afterbegin',waveMarkup(w));});
        stop.disabled=true;send.disabled=false;status.textContent='Zkontroluj nahrávku před odesláním.';
      };
      r.record.start();status.textContent='Nahrávám… 0 s';stop.disabled=false;
      stop.onclick=()=>{if(r.record.state==='recording')r.record.stop();};r.timer=setTimeout(()=>stop.click(),60000);
      r.clock=setInterval(()=>{if(status.isConnected)status.textContent='Nahrávám… '+Math.floor((Date.now()-r.started)/1000)+' s';},250);
      send.onclick=async()=>{if(!r.blob||voiceRecording!==r||st.chat!==chat)return;send.disabled=true;
        try{const bytes=new Uint8Array(await r.blob.arrayBuffer());let raw='';for(let i=0;i<bytes.length;i+=8192)raw+=String.fromCharCode(...bytes.subarray(i,i+8192));
          if(voiceRecording!==r||uid()!==chat.owner||st.chat!==chat)return;
          r.nonce ||= crypto.randomUUID();const msg=await experienceRpc('queero_send_voice',{p_peer:chat.other,p_mime:r.mime,p_duration:r.duration,p_audio:btoa(raw),p_nonce:r.nonce});
          if(st.chat===chat){if(!chat.msgs.some(m=>String(m.id)===String(msg.id)))chat.msgs.push(msg);closeModal();drawChatBody(true);loadConvos();}
        }catch(e){if(status.isConnected)status.textContent=errText(e);}finally{send.disabled=false;}
      };
    }catch(e){if(voiceRecording===r){r.stream?.getTracks().forEach(t=>t.stop());status.textContent='Mikrofon není dostupný: '+errText(e);}}
  }
  async function playVoice(el,id){
    const chat=st.chat;if(!chat)return;el.disabled=true;
    try{const data=await experienceRpc('queero_voice_data',{p_id:id});if(!data||st.chat!==chat||!el.isConnected)return;
      const blob=new Blob([Uint8Array.from(atob(data.audio),c=>c.charCodeAt(0))],{type:data.mime});const wave=await voiceWave(blob);if(st.chat!==chat||!el.isConnected)return;
      const url=URL.createObjectURL(blob);if(!chat.voiceWaves)chat.voiceWaves=new Map();chat.voiceWaves.set(id,wave);chat.media.set('voice:'+id,url);drawChatBody();
    }catch(e){toast(esc(errText(e)));}finally{el.disabled=false;}
  }
  async function voiceWave(blob){
    let ctx;
    try{const Audio=window.AudioContext||window.webkitAudioContext;if(!Audio)return [];
      ctx=new Audio();const b=await ctx.decodeAudioData(await blob.arrayBuffer());const d=b.getChannelData(0),n=32,a=[];
      for(let i=0;i<n;i++){let max=0;for(let j=Math.floor(i*d.length/n);j<Math.floor((i+1)*d.length/n);j+=4)max=Math.max(max,Math.abs(d[j]));a.push(max);}
      const peak=Math.max(...a,.01);return a.map(v=>Math.max(3,Math.round(v/peak*30)));
    }catch{return [];}finally{try{await ctx?.close();}catch{}}
  }
  function waveMarkup(a){return a?.length?'<div class="qx-wave" aria-hidden="true">'+a.map(h=>'<i style="height:'+h+'px"></i>').join('')+'</div>':'';}
  function voiceMarkup(m){const url=st.chat?.media.get('voice:'+m.voice_id);
    return '<div class="qx-voice"><span>'+I('chat')+' Hlasová zpráva</span>'+(url?waveMarkup(st.chat?.voiceWaves?.get(m.voice_id))+'<audio controls preload="metadata" src="'+esc(url)+'"></audio>':'<button type="button" class="btn btn-ghost btn-sm" data-d="voice-play" data-id="'+esc(m.voice_id)+'">Načíst zvuk</button>')+'</div>';
  }
  let momentSeq=0;
  async function momentViewer(id,step=0){
    const rows=hubRows(), index=rows.findIndex(x=>x.id===id)+step,r=rows[index];
    if(!r)return;const seq=++momentSeq,owner=uid();
    modal('<div class="qx-moment" data-id="'+esc(r.id)+'"><div class="qx-row"><button class="icon-btn" data-d="moment-step" data-id="'+esc(r.id)+'" data-step="-1" '+(index===0?'disabled':'')+'>'+I('arrowLeft')+'</button><span>'+esc(r.display_name)+' · '+(index+1)+'/'+rows.length+'</span><button class="icon-btn" data-d="moment-step" data-id="'+esc(r.id)+'" data-step="1" '+(index===rows.length-1?'disabled':'')+'>'+I('arrowRight')+'</button></div>'+(r.body?'<p>'+esc(r.body)+'</p>':'')+(r.has_image?'<div id="qxMomentPhoto">Načítám…</div>':'')+'<div class="btn-row">'+hubHeartMarkup(r)+(r.author!==owner?'<button class="btn btn-ghost" data-d="moment-reply" data-id="'+esc(r.id)+'">Odpovědět</button>':'<button class="btn btn-ghost" data-d="moment-activity" data-id="'+esc(r.id)+'">Zobrazení a srdce</button>')+'</div></div>');
    const viewer=$('.qx-moment');let swipeStart=null;
    viewer?.addEventListener('touchstart',e=>{swipeStart=e.touches.length===1?[e.touches[0].clientX,e.touches[0].clientY]:null;},{passive:true});
    viewer?.addEventListener('touchend',e=>{if(!swipeStart)return;const t=e.changedTouches[0],dx=t.clientX-swipeStart[0],dy=t.clientY-swipeStart[1];swipeStart=null;if(Math.abs(dx)>65&&Math.abs(dx)>Math.abs(dy)*1.5)void momentViewer(r.id,dx<0?1:-1);},{passive:true});
    if(r.author!==owner)void sb.rpc('queero_moment_seen',{p_id:r.id});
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

  /* ---------- Start ---------- */
  async function refreshAccessMode(redraw=true) {
    if(!sb || st.session)return;
    let closed=true;
    let mail=false;
    const [access,ready]=await Promise.allSettled([sb.rpc('queero_access_closed'),sb.rpc('queero_email_ready')]);
    if(access.status==='fulfilled')closed=!!access.value.error||access.value.data!==false;
    if(ready.status==='fulfilled')mail=!ready.value.error&&ready.value.data===true;
    if(st.session)return;
    const changed=st.closed!==closed||st.emailReady!==mail;st.closed=closed;st.emailReady=mail;
    if(closed&&st.authMode==='signup')st.authMode='login';
    if(redraw&&changed)draw();
  }
  setInterval(()=>{if(!document.hidden&&st.booted&&!st.session)refreshAccessMode();},30000);
  async function boot() {
    if (st.booted || !window.supabase) return;
    st.filters = emptyFilters();
    st.explore = lsGet(EXPLORE_KEY, null);
    sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey, { auth: { persistSession: true, detectSessionInUrl: true, flowType: 'pkce' } });
    const mailLink = await openMailLink();
    const { data, error } = await sb.auth.getSession();
    if (error) throw error;
    st.session = data.session;
    window.QueeroPhotos.session(sb,st.session?.user?.id||null);
    if(!st.session) await refreshAccessMode(false);
    st.filters = loadFilters();
    if (/[?&]code=/.test(location.search)) history.replaceState(null, '', location.pathname + location.hash);
    sb.auth.onAuthStateChange((event, session) => {
      const previous = st.session?.user?.id;
      const changed = session?.user?.id !== previous;
      if (event === 'SIGNED_OUT' && previous) { try { for (const key of Object.keys(localStorage)) if (key.startsWith('nexo-draft:' + previous + ':')) localStorage.removeItem(key); } catch {} }
      st.session = session;
      window.QueeroPhotos.session(sb,session?.user?.id||null);
      if(!session && changed){st.closed=true;st.authMode='login';setTimeout(()=>refreshAccessMode(true),0);}
      if (changed) { social.reset();stopLive();forgetChats();st.loadingAccount=!!session;st.me=null;st.convos=null;st.people={};st.deck=null;st.interest=null;st.album=null;st.albumShares=null;st.ob=null;experience=experienceDefaults();experienceSeq++;stopVoiceRecording();applySoundRole(null,session?.user?.id);window.NexoMobile?.setOwner(session?.user?.id || null); soundSnapshot=null; closeConversation();closeModal(); requests.clear(); st.deckRequest = null; st.convosQueued = false; st.convoSeq++; st.convosLoading = false; st.chatOpening = null; st.loadError = false; viewScroll.clear(); st.meTab = 'profile'; st.swipePending = null; appearanceRevision++; st.drawnView = null; st.drawnOwner = null; st.accountSeq++; window.NexoStaffNav?.update(null); resetGrid(); st.filters = loadFilters(); st.likedProfiles.clear(); st.chatFeatures = false; st.photoModes=false; hubClearPhotos(); st.hub=newHub(); st.blocked=newBlockedState(); st.chatSearch=''; st.socialReady=false; st.ownMood=null; st.pins=new Set(); st.moods=new Map(); st.moodFetched=new Map(); st.moodLoading=new Set(); for(const row of st.outbox.values()) removeOutbox(row); }
      if (event === 'SIGNED_OUT') { stopLive(); forgetChats(); st.convoSeq++; st.convosLoading = false; st.convosError = false; st.unreadMsgs = 0; st.me = null; st.grid = st.deck = st.convos = st.interest = st.album = st.albumShares = null; st.taps = []; st.people = {}; st.plan = 'free'; st.ob = null; closeModal(); draw(); }
      else if (changed && session) {draw();setTimeout(() => loadMe().catch(() => { st.loadingAccount=false;st.loadError = true; draw(); }), 0);}
      if (event === 'PASSWORD_RECOVERY') setTimeout(passwordModal, 300);
    });
    if (st.session) await loadMe(false);
    st.booted = true; drawOffline();
    draw(); if(st.me&&chatRoute())openChat(chatRoute(),false);
    if (mailLink?.error) toast(esc(errText(mailLink.error)));
    else if (mailLink?.type === 'recovery') passwordModal();
    else if (mailLink) toast('E-mail je potvrzený. Vítej v Queero.');
  }
  async function loadMe(redraw = true) {
    const owner = uid();
    if (!owner) return;
    const account = loadAccount();
    loadAppearance(owner);
    const { data, error } = await sb.from('profiles').select('*').eq('id', owner).maybeSingle();
    await account;
    if (uid() !== owner) return;
    st.loadingAccount=false;
    if (error) { st.loadError = true; draw(); return; }
    st.loadError = false; st.me = mergeOwnProfile(data, owner);
    if (st.me && !st.me.sensitive_consent_at) setTimeout(refreshSensitiveConsent, 0);
    st.seen = lsGet(SEEN_KEY + ':' + uid(), 0);
    if (st.me) startLive();
    if (redraw) {draw();if(st.me&&chatRoute()&&!st.chat)openChat(chatRoute(),false);}
  }
  // One consent for the signed-in profile, never a browser-local flag. A delayed
  // profile response must not erase a consent that has already been saved.
  function mergeOwnProfile(data, owner) {
    if (!data || data.id !== owner) return null;
    if (st.me?.id === owner && st.me.sensitive_consent_at && !data.sensitive_consent_at)
      return {...data, sensitive_consent_at: st.me.sensitive_consent_at};
    return data;
  }
  async function requestSensitiveConsent(owner, accept = false) {
    if (!owner || uid() !== owner) return {error: new Error('Účet se změnil.')};
    const result = await sb.rpc('queero_sensitive_consent', {p_accept: accept});
    // During deployment, clients can safely use the original account column
    // until PostgREST has loaded the new RPC. No local acceptance is inferred.
    if (result.error?.code !== 'PGRST202') return result;
    if (uid() !== owner) return {error: new Error('Účet se změnil.')};
    const q = sb.from('profiles');
    const old = accept
      ? await q.update({sensitive_consent_at: new Date().toISOString()}).eq('id', owner).select('sensitive_consent_at').single()
      : await q.select('sensitive_consent_at').eq('id', owner).single();
    return {data: old.data?.sensitive_consent_at ?? null, error: old.error};
  }
  async function refreshSensitiveConsent() {
    const owner = uid();
    if (!sb || !st.mounted || document.hidden || !owner || st.me?.id !== owner || st.me.sensitive_consent_at) return;
    try {
      const {data, error} = await sharedRead('account-sensitive-consent', () => requestSensitiveConsent(owner));
      if (uid() !== owner || st.me?.id !== owner || error) return;
      if (data) {
        st.me.sensitive_consent_at = data;
        if ($('#dConsent')) closeModal();
      } else if (!st.me.sensitive_consent_at && !$('#modal.open')) {
        consentModal(owner);
      }
    } catch { /* On a transient error, retry on focus instead of showing a duplicate prompt. */ }
  }
  window.addEventListener('focus', () => {
    if (st.session && sb) {loadAccount();loadConvos();if(st.chat)markOpenChatRead();void catchUp();void refreshSensitiveConsent();void loadExperience();}
  });
  document.addEventListener('visibilitychange', () => {if (!document.hidden) {void refreshSensitiveConsent();if(st.me)void catchUp();}});
  // A second device might already have the dialog open when consent is granted.
  // Refresh only while that dialog is visible, not during normal browsing.
  setInterval(() => {if ($('#dConsent') && !document.hidden) void refreshSensitiveConsent();}, 12000);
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
    try { ({ error } = await sb.auth.resend({ type: 'signup', email: el.dataset.email, options: { emailRedirectTo: location.origin + location.pathname } })); }
    catch (e) { error = e; }
    toast(error ? esc(errText(error)) : 'E-mail je znovu na cestě.');
    setTimeout(() => { el.disabled = false; }, error ? 3000 : 60000);
  }
  /* Odkaz z e-mailu nese jednorázový kód (šablony v assets/mail). Ověří ho až appka, takže funguje
     i v jiném prohlížeči, než kde se člověk registroval, a nespotřebují ho roboti kontrolující poštu. */
  async function openMailLink() {
    const q = new URLSearchParams(location.search), token_hash = q.get('token_hash'), type = q.get('type');
    if (!token_hash || !['email', 'recovery'].includes(type)) return null;
    history.replaceState(null, '', location.pathname + location.hash);
    try {
      const { error } = await sb.auth.verifyOtp({ token_hash, type });
      return error ? { error } : { type };
    } catch (error) { return { error }; }
  }
  function passwordModal() {
    modal(`<form id="dNewPass" class="d-form"><h2>Nové heslo</h2><label class="field"><span>Heslo</span><input name="p" type="password" minlength="8" required autocomplete="new-password" /></label><button class="btn btn-grad btn-block">Uložit</button></form>`);
    $('#dNewPass').addEventListener('submit', async (e) => {
      e.preventDefault();
      const { error } = await sb.auth.updateUser({ password: new FormData(e.target).get('p') });
      toast(error ? esc(errText(error)) : 'Heslo změněno');
      if (!error) closeModal();
    });
  }

  window.NexoDating = {
    mount(root) {
      const header = $('.app-bar');
      if (header && typeof ResizeObserver !== 'undefined' && !st.headerObserver) {
        const sync = () => document.body.style.setProperty('--nexo-header-height', Math.ceil(header.getBoundingClientRect().height) + 'px');
        sync(); st.headerObserver = new ResizeObserver(sync); st.headerObserver.observe(header);
      }
      st.root = root;
      st.mounted = true;
      if (!window.supabase) { draw(); return; }
      if (!st.booted) { draw(); boot().catch(() => { st.loadError = true; draw(); }); } else draw();
    },
    unmount() { st.headerObserver?.disconnect(); st.headerObserver = null; st.mounted = false; st.root = null; },
  };
})();

// Vodorovné řady (kategorie, tapy, režimy): rozplývání okrajů jen tam, kde je co posunout.
(() => {
  const SEL = '.d-filters, .d-row, .d-seg';
  const edges = (el) => {
    const max = el.scrollWidth - el.clientWidth;
    el.classList.toggle('fade-l', el.scrollLeft > 2);
    el.classList.toggle('fade-r', max > 2 && el.scrollLeft < max - 2);
  };
  const all = () => document.querySelectorAll(SEL).forEach(edges);
  document.addEventListener('scroll', (e) => { if (e.target.matches && e.target.matches(SEL)) edges(e.target); }, true);
  let raf = 0;
  const later = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(all); };
  new MutationObserver(later).observe(document.body, { childList: true, subtree: true });
  addEventListener('resize', later);
  later();
})();
