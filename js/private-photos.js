/* Profile photo requests use the active session, never public Storage URLs. */
(() => {
  'use strict';
  let client = null, owner = null, generation = 0;
  const cached = new Map(), pending = new Map(), queue = [];
  let active = 0;
  const max = 120;
  // Přetažení fotky myší ven z aplikace (nebo omylem při listování) nic nedělá.
  document.addEventListener('dragstart',e=>{if(e.target instanceof HTMLImageElement&&e.target.matches('img[data-queero-photo], .d-album-grid img'))e.preventDefault();},true);
  function reset(nextClient, nextOwner) {
    if (client === nextClient && owner === nextOwner) return;
    generation++;
    for (const url of cached.values()) URL.revokeObjectURL(url);
    cached.clear(); pending.clear();
    while(queue.length) queue.shift().resolve(null);
    client=nextClient; owner=nextOwner;
    for(const img of document.querySelectorAll('img[data-queero-photo]')) img.removeAttribute('src');
  }
  // Náhled: <uživatel>/<název>.<přípona> -> <uživatel>/t/<název>.jpg
  const thumb=path=>String(path).replace(/^([^/]+)\/([^/]+)\.(jpe?g|png|webp|gif)$/i,'$1/t/$2.jpg');
  const wanted=(img,path)=>img.hasAttribute('data-thumb')&&!cached.has(path)?thumb(path):path;
  async function download(sb,path,original) {
    const first=await sb.storage.from('photos').download(path);
    // Náhled ještě nemusí existovat, pak se použije originál.
    return (first.error||!first.data)&&original?sb.storage.from('photos').download(original):first;
  }
  function pump() {
    if(active>=5 || !queue.length) return;
    const job=queue.shift(), stamp=generation, sb=client;
    if(!owner || !sb){job.resolve(null);pump();return;}
    active++;
    Promise.resolve().then(()=>download(sb,job.path,job.original)).then(({data,error})=>{
      if(error||!data||generation!==stamp){job.resolve(null);return;}
      const url=URL.createObjectURL(data);cached.set(job.path,url);
      if(cached.size>max){
        // Keep displayed images alive. Their URLs are revoked on sign-out.
        for(const [key,value] of cached){
          if(cached.size<=max)break;
          if(key!==job.path && ![...document.images].some(img=>img.getAttribute('src')===value)){URL.revokeObjectURL(value);cached.delete(key);}
        }
      }
      job.resolve(url);
    }).catch(()=>job.resolve(null)).finally(()=>{
      if(generation===stamp)pending.delete(job.path);
      active--;pump();
    });
    pump();
  }
  function url(path,original) {
    if(!owner||!client||!path||typeof path!=='string')return Promise.resolve(null);
    if(cached.has(path))return Promise.resolve(cached.get(path));
    if(pending.has(path))return pending.get(path);
    let resolve;const promise=new Promise(r=>resolve=r);
    pending.set(path,promise);queue.push({path,original,resolve});pump();return promise;
  }
  async function set(img,path) {
    if(!img||!path)return;
    const stamp=generation;
    if(img.dataset.queeroPhoto!==path){img.dataset.queeroPhoto=path;img.removeAttribute('src');}
    const key=wanted(img,path),late=!cached.has(key),value=await url(key,key===path?undefined:path);
    if(value&&stamp===generation&&img.dataset.queeroPhoto===path){
      // Stažená fotka jemně naběhne místo probliknutí; fotka z paměti se ukáže hned.
      if(late&&!img.dataset.preview&&img.animate&&!matchMedia('(prefers-reduced-motion: reduce)').matches)img.addEventListener('load',()=>img.animate([{opacity:0},{opacity:1}],{duration:180,easing:'ease-out'}),{once:true});
      img.src=value;
    }
  }
  const visible = typeof IntersectionObserver==='function' ? new IntersectionObserver(entries=>{
    for(const entry of entries) if(entry.isIntersecting) {
      visible.unobserve(entry.target);set(entry.target,entry.target.dataset.queeroPhoto);
    }
  },{rootMargin:'250px'}) : null;
  function visit(img) {
    if(!img.dataset.queeroPhoto)return;
    // Už stažená fotka se nastaví hned, ještě před vykreslením, takže při překreslení neproblikne.
    const ready=cached.get(wanted(img,img.dataset.queeroPhoto));
    if(ready){img.decoding='sync';img.src=ready;return;}
    if(img.loading==='lazy'&&visible)visible.observe(img);else set(img,img.dataset.queeroPhoto);
  }
  function scan(node) {
    if(node.nodeType!==1)return;
    if(node.matches('img[data-queero-photo]'))visit(node);
    node.querySelectorAll('img[data-queero-photo]').forEach(visit);
  }
  new MutationObserver(records=>{
    for(const r of records){
      for(const n of r.removedNodes){
        if(!visible||n.nodeType!==1||n.isConnected)continue;
        if(n.matches('img[data-queero-photo]'))visible.unobserve(n);
        n.querySelectorAll('img[data-queero-photo]').forEach(img=>visible.unobserve(img));
      }
      for(const n of r.addedNodes)if(n.isConnected)scan(n);
    }
  }).observe(document.body,{childList:true,subtree:true});
  window.QueeroPhotos={session:reset,url,set,thumb};
})();
