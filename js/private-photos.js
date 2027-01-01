/* Profile photo requests use the active session, never public Storage URLs. */
(() => {
  'use strict';
  let client = null, owner = null, generation = 0;
  const cached = new Map(), pending = new Map(), queue = [];
  let active = 0;
  const max = 120;
  // V aplikaci je na fotce jen barevné skleněné Q. Svislé queero.eu se přidá až ve chvíli,
  // kdy si někdo fotku ukládá (pravé tlačítko nebo podržení prstu). Originál v úložišti se nemění.
  function glassQ(ctx,w,h,small) {
    // Výřezy na kartách ořezávají okraje, Q proto drží uvnitř středu 4:5.
    const sw=Math.min(w,h*.8), sh=Math.min(h,w*1.25), unit=sw*(small?.12:.1)/56, pad=sw*.05;
    ctx.save();ctx.translate((w-sw)/2+pad,(h-sh)/2+pad);ctx.scale(unit,unit);
    const shape=()=>{ctx.beginPath();ctx.arc(25,25,20.5,0,Math.PI*2);ctx.moveTo(29.5,31.5);ctx.lineTo(48,50);ctx.stroke();};
    const color=ctx.createLinearGradient(7,47,45,2);color.addColorStop(0,'#b33f8c');color.addColorStop(1,'#d99bd1');
    ctx.lineCap='round';ctx.globalAlpha=.72;ctx.strokeStyle=color;ctx.lineWidth=8.5;
    ctx.shadowColor='rgba(0,0,0,.35)';ctx.shadowBlur=7*unit;shape();
    // Lesk skla: tenká světlá linka uvnitř tahu.
    ctx.shadowColor='transparent';ctx.globalAlpha=.45;ctx.strokeStyle='#fff';ctx.lineWidth=2;ctx.translate(-1.2,-1.2);shape();
    ctx.restore();
  }
  function verticalText(ctx,w,h) {
    const size=Math.max(14,Math.round(w*.04));
    ctx.save();ctx.font=`600 ${size}px system-ui,sans-serif`;ctx.textBaseline='middle';ctx.textAlign='center';
    ctx.fillStyle='rgba(255,255,255,.22)';ctx.shadowColor='rgba(0,0,0,.25)';ctx.shadowBlur=size*.2;
    const step=ctx.measureText('queero.eu').width+size*3, gap=size*5;
    ctx.translate(w/2,h/2);ctx.rotate(-Math.PI/2);
    let row=0;
    for(let y=-w/2+gap/2;y<w/2;y+=gap,row++)
      for(let x=-h/2-(row%2)*step/2;x<h/2+step;x+=step)ctx.fillText('queero.eu',x,y);
    ctx.restore();
  }
  const toJpeg=(canvas)=>new Promise(done=>canvas.toBlob(done,'image/jpeg',.9));
  async function mark(blob,small) {
    // Animované GIFy by překreslením přestaly hrát.
    if(!blob||blob.type==='image/gif'||typeof createImageBitmap!=='function')return blob;
    try {
      const image=await createImageBitmap(blob), canvas=document.createElement('canvas');
      canvas.width=image.width;canvas.height=image.height;
      const ctx=canvas.getContext('2d');ctx.drawImage(image,0,0);image.close();
      glassQ(ctx,canvas.width,canvas.height,small);
      return await toJpeg(canvas)||blob;
    } catch { return blob; }
  }
  // Verze k uložení se připraví dopředu (najetí myší, dotyk) a prohodí se až při ukládání.
  const copies=new Map();
  const photo=(el)=>el instanceof HTMLImageElement&&el.matches('img[data-queero-photo], .d-album-grid img, img[data-queero-shown]')?el:null;
  function prepare(img) {
    const src=img.getAttribute('src');
    if(!src?.startsWith('blob:')||img.dataset.queeroShown===src||copies.has(src)||!img.complete||!img.naturalWidth)return;
    copies.set(src,null);
    const canvas=document.createElement('canvas');canvas.width=img.naturalWidth;canvas.height=img.naturalHeight;
    const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0);verticalText(ctx,canvas.width,canvas.height);
    toJpeg(canvas).then(blob=>{if(blob)copies.set(src,URL.createObjectURL(blob));else copies.delete(src);});
  }
  let swapped=null, hold=null;
  function restore() {
    clearTimeout(hold);
    if(!swapped)return;
    const {img,src,copy,link}=swapped;swapped=null;
    if(img.getAttribute('src')===copy)img.src=src;
    if(link)link.href=src;
    delete img.dataset.queeroShown;
  }
  function swap(img) {
    const src=img.getAttribute('src'), copy=copies.get(src);
    if(!copy)return;
    const link=img.parentElement?.getAttribute('href')===src?img.parentElement:null;
    swapped={img,src,copy,link};img.dataset.queeroShown=src;img.decoding='sync';img.src=copy;
    if(link)link.href=copy;
  }
  const on=(type,handler)=>document.addEventListener(type,handler,{capture:true,passive:true});
  on('pointerover',e=>{const img=photo(e.target);if(img)prepare(img);});
  on('pointerdown',e=>{
    if(swapped&&swapped.img!==e.target)restore();
    const img=photo(e.target);if(!img||swapped)return;
    prepare(img);
    if(e.pointerType==='mouse'){if(e.button===2)swap(img);}
    // Podržení prstu: prohodit dřív, než telefon ukáže nabídku s uložením.
    else hold=setTimeout(()=>swap(img),300);
  });
  on('contextmenu',e=>{const img=photo(e.target);if(img&&!swapped)swap(img);});
  // Posun nebo krátké klepnutí není ukládání.
  on('scroll',()=>clearTimeout(hold));
  on('pointerup',e=>{clearTimeout(hold);if(swapped&&e.pointerType==='mouse'&&e.button===0)restore();});
  on('pointermove',e=>{if(e.pointerType==='mouse'&&e.buttons===0&&swapped&&e.target!==swapped.img)restore();});
  document.addEventListener('dragstart',e=>{if(photo(e.target))e.preventDefault();},true);
  function reset(nextClient, nextOwner) {
    if (client === nextClient && owner === nextOwner) return;
    generation++;
    for (const url of cached.values()) URL.revokeObjectURL(url);
    restore();for(const url of copies.values())if(url)URL.revokeObjectURL(url);
    copies.clear();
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
    Promise.resolve().then(()=>download(sb,job.path,job.original)).then(async({data,error})=>{
      if(error||!data||generation!==stamp){job.resolve(null);return;}
      data=await mark(data,!!job.original);
      if(generation!==stamp){job.resolve(null);return;}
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
  window.QueeroPhotos={session:reset,url,set,thumb,stamp:mark};
})();
