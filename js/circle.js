window.QCircle=(function circleUI(){
 const esc=x=>String(x??'').replace(/[<>&"']/g,c=>`&#${c.charCodeAt(0)};`);
 const call=async(sb,op,args={})=>{const r=await sb.rpc('q_circle',{op,args});if(r.error)throw r.error;return r.data};
 const btn=(act,text,attr='')=>`<button type="button" class="chip" data-circle="${act}" ${attr}>${text}</button>`;
 const share=(label,url)=>`<a class="chip" href="app/?share=${encodeURIComponent(url)}">Do chatu</a>`+btn('share','Sdílet',`data-label="${esc(label)}" data-url="${esc(url)}"`);
 // Účastníci jako fotky se jménem; bez fotky první písmeno.
 const faces=(rows,me)=>rows.slice(0,12).map(p=>`<a class="q-face" href="app/?person=${esc(p.id)}"><span>${esc([...String(p.display_name||'?')][0])}${p.photo?`<img data-queero-photo="${esc(p.photo)}" data-thumb alt="">`:''}</span><small>${p.id===me?'Ty':esc(p.display_name)}</small></a>`).join('')+(rows.length>12?`<small class="q-more">a další ${rows.length-12}</small>`:'');
 const marker=(kind,id,title)=>`<div class="q-row" data-ct="${esc(id)}" data-kind="${kind}" data-title="${esc(title)}"><span></span>${share(title,'#komunita?sekce='+(kind==='rating'?'mista':kind==='group'?'skupiny':/^event:[a-f0-9-]{36}$/.test(id)?'lide':'akce')+'&tip='+encodeURIComponent(id))}<div class="q-people"></div></div>`;
 const groups={games:'Hry',sport:'Sport',furry:'Furry',travel:'Cestování',music:'Hudba'};
 const form=(offer=false)=>`<details class="q-box"><summary>${offer?'Nová potvrzená nabídka':'Uspořádat setkání'}</summary><form class="d-form" data-new="${offer?'offer':'event'}"><label class="field">Název<input name="title" required minlength="3" maxlength="70"></label>${offer?'<label class="field">Platnost do<input type="date" name="until" required></label>':'<label class="field">Veřejné místo a město<input name="place" required minlength="3" maxlength="100"></label><label class="field">Začátek v místním čase<input type="datetime-local" name="start" required></label>'}<label class="field">${offer?'Podmínky a způsob uplatnění':'Program'}<textarea name="body" maxlength="400" required></textarea></label><small>${offer?'Zveřejni pouze schválenou nabídku partnera.':'Po schválení správci uvidí členové i tvou přezdívku. Neuváděj soukromou adresu.'}</small><button class="btn btn-grad">${offer?'Zveřejnit':'Odeslat ke schválení'}</button><output></output></form></details>`;
 const mapSites={'Q Café':[50.079446,14.417349],'KáCéčko':[50.086327,14.422295],'Tři ocásci · Základna':[49.20273,16.61104]};
 function map(city){
  return `<section class="q-box"><h3>Mapa míst</h3><div class="q-row">${Object.keys(mapSites).filter((x,i)=>city==='Vše'||city===(i===2?'Brno':'Praha')).map(x=>btn('map',x,`data-site="${x}"`)).join('')||'Pro tento výběr zatím nemáme přesné adresy.'}</div><div class="q-map"><small>Výběrem místa načteš mapu OpenStreetMap.</small></div></section>`;
 }
 function mount(root,sb,owner,admin=false){
  if(!root)return;
  const load=()=>call(sb,admin?'queue':'board').then(data=>{
   if(!root.isConnected)return;
   if(admin){
    root.innerHTML=form(true)+`<h3>Žádosti a zveřejněné položky</h3>`+data.map((r,i)=>`<article class="q-box" data-review="${i}"><strong>${esc(r.display_name)} · ${esc(r.info.title||'Ověření pomocí selfie')}</strong><p>${esc(r.info.place)} ${esc(r.info.body||r.info.gesture)} ${r.info.start?esc(new Date(r.info.start).toLocaleString('cs-CZ')):''}</p>${r.kind==='verify'?btn('show','Porovnat fotky'):''}<div class="q-row">${r.kind!=='offer'&&!r.info.approved?btn('yes','Schválit',r.kind==='verify'?'disabled':''):''}${btn('no',r.info.approved||r.kind==='offer'?'Stáhnout':'Zamítnout')}</div></article>`).join('');
    root.rows=data;
    call(sb,'signals').then(rows=>{
     if(!root.isConnected||!rows.length)return;
     const signals=document.createElement('div');signals.className='q-box';
     signals.innerHTML='<h3>K prověření</h3><p>Nezávislá hlášení falešných profilů nebo spamu. Bez automatického postihu.</p>'+rows.map(r=>`<p><a class="link" href="../app/?person=${esc(r.id)}">${esc(r.display_name)}</a> · ${Number(r.flags)} hlášení</p>`).join('');
     root.prepend(signals);
    }).catch(()=>{});return;
   }
   const board=root.querySelector('#qLocal');
   if(board)board.innerHTML=form()+data.items.filter(r=>r.kind==='event').sort((a,b)=>Date.parse(a.info.start)-Date.parse(b.info.start)).map(r=>`<article class="q-box"><small>${esc(new Date(r.info.start).toLocaleString('cs-CZ'))} · ${esc(r.display_name)}</small><h3>${esc(r.info.title)}</h3><b>${esc(r.info.place)}</b><p>${esc(r.info.body)}</p>${r.info.approved?marker('event','event:'+r.topic,r.info.title):'Čeká na schválení'}${r.mine?btn('cancel','Zrušit setkání',`data-topic="${esc(r.topic)}"`):''}</article>`).join('');
   const offers=root.querySelector('#qOffers');
   if(offers)offers.innerHTML=data.items.filter(r=>r.kind==='offer').map(r=>`<article class="q-box"><h3>${esc(r.info.title)}</h3><p>${esc(r.info.body)}</p><small>Pro Queero+ do ${esc(r.info.until)}</small></article>`).join('')||'<p>Zatím tu nejsou žádné potvrzené partnerské slevy.</p>';
   for(const node of root.querySelectorAll('[data-ct]')){
    node.querySelector('.q-people').innerHTML='';
    const t=node.dataset.ct,r=data.ratings[t],joined=data.joined.includes(t);
    const out=node.querySelector('span');
    if(node.dataset.kind==='rating'){
     out.innerHTML=`${r?`${r.score} / 5 · ${r.votes}×`:'Ohodnoť místo'} `+[1,2,3,4,5].map(i=>`<button type="button" data-circle="rate" data-n="${i}" aria-label="${i} z 5" aria-pressed="${i===r?.mine}">${i<=r?.mine?'★':'☆'}</button>`).join('')+(r?.mine?btn('leave','Odebrat hodnocení'):'');
    }else{
     const group=node.dataset.kind==='group',n=Number(data.going?.[t])||0;
     const count=n?`<b class="q-count">${n} ${group?(n===1?'člen':n<5?'členové':'členů'):(n===1?'jde':n<5?'jdou':'jde')}</b>`:'';
     out.innerHTML=(joined?btn('leave',group?'Odejít ze skupiny':'Nakonec nejdu'):btn('join',group?'Přidat se':'Jdu taky'))+count+(n&&!joined?`<small>Přidej se a uvidíš ${group?'kdo to je':'kdo jde'}.</small>`:'');
     if(joined&&owner)call(sb,'people',{topic:t}).then(rows=>{if(node.isConnected)node.querySelector('.q-people').innerHTML=faces(rows,owner)}).catch(()=>{});
    }
   }
   const tip=new URLSearchParams(location.hash.split('?')[1]).get('tip');
   if(tip&&root.dataset.scrolled!==tip){const n=[...root.querySelectorAll('[data-ct]')].find(x=>x.dataset.ct===tip);if(n){root.dataset.scrolled=tip;n.closest('article')?.scrollIntoView({block:'center'});}}
  }).catch(()=>{if(root.isConnected){let msg=root.querySelector('.q-error');if(!msg){msg=document.createElement('p');msg.className='q-error';root.append(msg)}msg.innerHTML='Komunitní data se nepodařilo načíst. '+btn('refresh','Zkusit znovu')}});
  root.addEventListener('submit',async e=>{
   const f=e.target;if(!f.matches('form[data-new]'))return;
   e.preventDefault();const info=Object.fromEntries(new FormData(f)),b=f.querySelector('button');b.disabled=true;
   try{if(info.start)info.start=new Date(info.start).toISOString();await call(sb,'save',{kind:f.dataset.new,info});await load();}
   catch{f.querySelector('output').textContent='Neuloženo. Zkontroluj datum, viditelnost profilu a limit tří akcí denně.'}finally{b.disabled=false}
  });
  root.addEventListener('click',async e=>{
   const b=e.target.closest('[data-circle]');if(!b)return;
   const act=b.dataset.circle,n=b.closest('[data-ct]'),topic=n?.dataset.ct;
   b.disabled=true;
   try{
    if(act==='refresh'){root.querySelector('.q-error')?.remove();return load()}
    if(act==='map'){
     const [lat,lon]=mapSites[b.dataset.site],box=[lon-.009,lat-.005,lon+.009,lat+.005].join(',');
     root.querySelector('.q-map').innerHTML=`<iframe title="Mapa ${esc(b.dataset.site)}" referrerpolicy="no-referrer" src="https://www.openstreetmap.org/export/embed.html?bbox=${box}&layer=mapnik&marker=${lat},${lon}"></iframe>`;return;
    }
    if(act==='share'){
     const url=new URL(b.dataset.url,location.href).href;
     if(navigator.share)await navigator.share({title:b.dataset.label,url});else{await navigator.clipboard.writeText(url);b.textContent='Odkaz zkopírován'}return;
    }
    if(!owner){alert('Nejdřív se přihlas.');return;}
    if(act==='join'&&!confirm('Ostatní účastníci uvidí tvou přezdívku a odkaz na profil. Pokračovat?'))return;
    if(admin){
     const card=b.closest('[data-review]'),r=root.rows[card.dataset.review];
     if(act==='show'){
      const image=await call(sb,'selfie',{id:r.actor});
      if(!image||!card.isConnected)return;
      b.outerHTML=`<div class="q-review">${r.photo?`<img data-queero-photo="${esc(r.photo)}" alt="Profilová fotka">`:''}<img src="data:image/jpeg;base64,${esc(image)}" alt="Selfie"></div>`;
      if(r.photo)card.querySelector('[data-circle=yes]').disabled=false;return;
     }
     if(!confirm('Potvrdit rozhodnutí? U ověření se selfie smaže.'))return;
     await call(sb,'review',{id:r.actor,kind:r.kind,topic:r.topic,edited:r.edited,decision:act});
    }else if(act==='cancel'){if(!confirm('Zrušit setkání?'))return;await call(sb,'leave',{kind:'event',topic:b.dataset.topic})}
    else await call(sb,act==='leave'?'leave':'save',{kind:n.dataset.kind==='rating'?'rating':'join',topic,info:{score:Number(b.dataset.n)}});
    await load();
   }catch(err){if(err.name!=='AbortError')alert('Akci se nepodařilo dokončit. Zkontroluj přihlášení a viditelnost profilu.')}finally{b.disabled=false}
  });
  if(owner)load();else root.querySelectorAll('[data-ct] > span').forEach(n=>n.textContent='Pro účast a hodnocení se přihlas.');
 }
 async function push(client,action,muted=[]){
   if(!navigator.serviceWorker||!window.PushManager)return false;
   const callPush=async(a,device='')=>{const r=await client.rpc('q_notifications',{action:a,device,silenced:[...muted]});if(r.error)throw r.error;return r.data};
   if(action==='mute')return callPush(action);
   const reg=await navigator.serviceWorker.getRegistration('/app/');
   let sub=await reg?.pushManager?.getSubscription();
   if(action==='others')return callPush(action,sub?.endpoint);
   if(action==='off'){
     if(sub){try{await callPush(action,sub.endpoint)}finally{await sub.unsubscribe()}}
     return true;
   }
   if(!reg)return false;
   const key=await callPush('key');if(!key)return false;
   if(!sub)sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});
   try{await callPush('on',sub.endpoint);return true;}catch(err){await sub.unsubscribe();throw err;}
 }
 return {push,call,mount,marker,map,groups:()=>Object.entries(groups).map(([id,title])=>`<article class="q-box"><h3>${title}</h3>${marker('group','group:'+id,title)}</article>`).join('')};
})();