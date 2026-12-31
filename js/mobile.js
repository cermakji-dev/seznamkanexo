/* NEXO: visible screen geometry, keyboard-aware mobile controls and local message alert. */
(() => {
  const root = document.documentElement;
  const vv = window.visualViewport;
  const mobile = () => window.matchMedia('(max-width: 720px)').matches;
  const editable = el => !!el?.matches('textarea, input:not([type]), input[type=text], input[type=search], input[type=email], input[type=password], input[type=tel], input[type=url], input[type=number], [contenteditable=true]');
  let baseline = 0, lastWidth = 0, frame = 0, settle = 0;
  let previousKeyboard = false;
  function geometry({height, layout, baseline, focused, scale}) {
    const zoomed = Math.abs(scale - 1) > .05;
    const loss = Math.max(layout, baseline) - height;
    return {keyboard: !zoomed && focused && loss > 120, zoomed};
  }
  function update() {
    frame = 0;
    if (!mobile()) {
      root.classList.remove('nexo-keyboard');
      root.style.removeProperty('--nexo-visible-height');
      root.style.removeProperty('--nexo-visible-top');
      baseline = lastWidth = 0; previousKeyboard = false;
      return;
    }
    const width = document.documentElement.clientWidth;
    const height = Math.round(vv?.height || window.innerHeight);
    const layout = Math.round(window.innerHeight);
    const scale = vv?.scale || 1;
    const focused = editable(document.activeElement);
    if (Math.abs(width - lastWidth) > 40) {baseline = Math.max(height,layout);lastWidth=width;previousKeyboard=false;}
    if (Math.abs(scale - 1) > .05) return; // pinch zoom is not a keyboard
    if (!focused && !previousKeyboard) baseline = Math.max(height,layout);
    const {keyboard} = geometry({height, layout, baseline, focused, scale});
    // An input blur may happen before the system has finished closing the keyboard.
    const stillShrunk = previousKeyboard && Math.max(layout,baseline) - height > 120;
    const open = keyboard || stillShrunk;
    root.style.setProperty('--nexo-visible-height', height+'px');
    root.style.setProperty('--nexo-visible-top', Math.max(0, Math.round(vv?.offsetTop || 0))+'px');
    root.classList.toggle('nexo-keyboard',open);
    const changed = open !== previousKeyboard;
    previousKeyboard=open;
    if (changed && open && document.activeElement?.id !== 'dChatInput') {
      const field=document.activeElement;
      if(editable(field)&&field.closest('.d-shell,.modal')) field.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});
    }
  }
  function schedule(){if(!frame)frame=requestAnimationFrame(update);}
  function focusChanged(){schedule();clearTimeout(settle);settle=setTimeout(schedule,320);}
  vv?.addEventListener('resize',schedule,{passive:true});
  vv?.addEventListener('scroll',schedule,{passive:true});
  window.addEventListener('resize',schedule,{passive:true});
  window.addEventListener('orientationchange',()=>{baseline=lastWidth=0;focusChanged();});
  document.addEventListener('focusin',focusChanged);
  document.addEventListener('focusout',focusChanged);
  // Keep the keyboard open when tapping Send; a mouse/keyboard submit works as before.
  document.addEventListener('pointerdown',e=>{
    if(mobile()&&document.activeElement?.id==='dChatInput'&&e.target.closest('#dChatForm .d-send'))e.preventDefault();
  });
  schedule();

  // Keep the keyboard code independent of sound support and browser autoplay restrictions.
  const alertUrl = new URL('../assets/message-alert.wav?v=4',document.currentScript?.src || location.href).href;
  let context = null, media = null, primed = false, silentContext = null, resumeTask = null, playing = false, lastPlay = -Infinity;
  let pending = null, activeOwner = null, previewing = false;
  let decoded = null, bufferTask = null, bufferContext = null;
  const seen = new Map(), memory = new Map();
  const key = owner => 'nexo-message-sound:'+owner;
  function soundEnabled(owner){if(memory.has(owner))return memory.get(owner);try{return localStorage.getItem(key(owner))!=='off';}catch{return true;}}
  function getContext(){
    try{
      const Audio = window.AudioContext || window.webkitAudioContext;
      if(!Audio)return null;
      if(!context || context.state==='closed'){context=new Audio();silentContext=null;resumeTask=null;}
      return context;
    }catch{return null;}
  }
  function getMedia(){
    try{
      if(!media){media=new window.Audio(alertUrl);media.preload='auto';media.load();}
      return media;
    }catch{return null;}
  }
  function timeout(p,ms=650){
    let timer;
    return Promise.race([Promise.resolve(p).catch(()=>false),new Promise(resolve=>{timer=setTimeout(()=>resolve(false),ms);})]).finally(()=>clearTimeout(timer));
  }
  function resume(ctx){
    if(!ctx)return Promise.resolve(false);
    if(ctx.state==='running')return Promise.resolve(true);
    if(resumeTask)return resumeTask;
    try{
      const task=timeout(ctx.resume()).then(()=>ctx.state==='running');
      resumeTask=task;
      task.finally(()=>{if(resumeTask===task)resumeTask=null;});
      return task;
    }catch{return Promise.resolve(false);}
  }
  // Preload the same notification for Web Audio when the media element is blocked.
  function prepareBuffer(ctx){
    if(!ctx)return Promise.resolve(null);
    if(bufferContext===ctx&&bufferTask)return bufferTask;
    bufferContext=ctx;decoded=null;
    const task=fetch(alertUrl,{cache:'force-cache'})
      .then(response=>{if(!response.ok)throw new Error('Notification unavailable');return response.arrayBuffer();})
      .then(bytes=>ctx.decodeAudioData(bytes))
      .then(buffer=>{if(bufferContext===ctx)decoded=buffer;return buffer;})
      .catch(()=>{if(bufferContext===ctx){bufferTask=null;decoded=null;}return null;});
    bufferTask=task;return task;
  }
  function playBuffer(ctx){
    if(ctx?.state!=='running'||bufferContext!==ctx||!decoded)return false;
    try{
      const source=ctx.createBufferSource();source.buffer=decoded;
      source.connect(ctx.destination);source.onended=()=>source.disconnect();source.start();return true;
    }catch{return false;}
  }
  function unlock(){
    const ctx=getContext();
    if(ctx){
      // Safari needs a source started during a real gesture, not only an async resume() call.
      if(silentContext!==ctx || ctx.state!=='running'){
        try{
          const source=ctx.createBufferSource();source.buffer=ctx.createBuffer(1,1,ctx.sampleRate);
          source.connect(ctx.destination);source.onended=()=>source.disconnect();source.start(0);silentContext=ctx;
        }catch{}
      }
      if(ctx.state!=='running')resumeTask=null;
      resume(ctx);
      void prepareBuffer(ctx);
    }
    const audio=getMedia();
    // Prime the SAME element with the silent tail; never ping merely on a page tap.
    if(audio&&!primed&&!playing&&!previewing&&Number.isFinite(audio.duration)&&audio.duration>.4){
      try{
        audio.currentTime=audio.duration-.09;
        Promise.resolve(audio.play()).then(()=>{primed=true;},()=>{}).catch(()=>{});
      }catch{}
    }
    if(pending&&Date.now()-pending.at<12000&&!previewing){
      const item=pending;pending=null;
      if(item.owner===activeOwner&&soundEnabled(item.owner))notify(item.owner);
    }else if(pending){pending=null;}
  }
  // Capture before the app replaces clicked DOM nodes; cover touch and keyboard as well.
  for(const event of ['pointerup','touchend','click','keydown'])document.addEventListener(event,unlock,{capture:true,passive:true});
  // Subtle Signature-style emergency fallback only when the audio file cannot be decoded.
  function playSynth(ctx){
    if(ctx?.state!=='running')return false;
    try{
      const now=ctx.currentTime;
      for(const [offset,freq,volume] of [[0,520,.16],[.055,1040,.12]]){
        const t=now+offset, gain=ctx.createGain(), tone=ctx.createOscillator();
        gain.gain.setValueAtTime(.0001,t);gain.gain.exponentialRampToValueAtTime(volume,t+.012);
        gain.gain.exponentialRampToValueAtTime(.0001,t+.18);gain.connect(ctx.destination);
        tone.type='sine';tone.frequency.setValueAtTime(freq,t);
        tone.connect(gain);tone.onended=()=>{tone.disconnect();gain.disconnect();};tone.start(t);tone.stop(t+.19);
      }
      return true;
    }catch{return false;}
  }
  async function playMedia(){
    const audio=getMedia();if(!audio)return false;
    try{
      audio.currentTime=0;
      const result=await timeout(Promise.resolve(audio.play()).then(()=>true),1200);
      if(!result){audio.pause();return false;}
      primed=true;return true;
    }catch{return false;}
  }
  async function playAlert(preview=false){
    if(playing||previewing)return true;
    if(!preview&&Date.now()-lastPlay<900)return true;
    playing=true;
    try{
      const ctx=getContext();const sourceReady=prepareBuffer(ctx);
      // Prefer an already unlocked media element, especially on iOS where Web
      // Audio may be muted by the ringer switch even while the context is running.
      let ok=primed?await playMedia():false;
      if(!ok)ok=playBuffer(ctx);
      if(!ok){
        const mediaResult=primed?Promise.resolve(false):playMedia();
        const ready=resume(ctx);
        ok=await mediaResult;
        if(!ok&&await ready){await timeout(sourceReady,550);ok=playBuffer(ctx)||playSynth(ctx);}
      }
      if(ok)lastPlay=Date.now();
      return ok;
    }finally{playing=false;}
  }
  async function notify(owner){
    if(!soundEnabled(owner)||owner!==activeOwner)return;
    const ok=await playAlert();
    if(!ok&&soundEnabled(owner)&&owner===activeOwner)pending={owner,at:Date.now()};
  }
  function setOwner(owner){
    if(activeOwner!==owner){activeOwner=owner;pending=null;}
  }
  function incoming(owner,id,peer,at){
    if(!owner||id==null)return;
    setOwner(owner);
    const token=owner+':id:'+id;
    const ts=Date.parse(at), stamp=peer&&Number.isFinite(ts)?owner+':peer:'+peer+':'+ts:null;
    if(seen.has(token)||(stamp&&seen.has(stamp)))return;
    seen.set(token,1);if(stamp)seen.set(stamp,1);
    if(!document.hidden)buzz([25,60,25]);
    while(seen.size>1024)seen.delete(seen.keys().next().value);
    if(soundEnabled(owner))void notify(owner);
  }
  // The explicitly requested preview is also the safest way to unlock audio on iOS.
  async function preview(){
    if(previewing||playing)return true;
    previewing=true;pending=null;
    try{
      const ctx=getContext();const ready=resume(ctx);const sourceReady=prepareBuffer(ctx);
      if(await playMedia()){lastPlay=Date.now();return true;}
      if(await ready){await timeout(sourceReady,550);if(playBuffer(ctx)||playSynth(ctx)){lastPlay=Date.now();return true;}}
      return false;
    }finally{previewing=false;}
  }
  function setSound(owner,on){
    setOwner(owner);memory.set(owner,!!on);
    try{localStorage.setItem(key(owner),on?'on':'off');}catch{}
    if(!on){pending=null;return;}
    void preview();
  }
  // Potažením dolů na začátku stránky se obnoví Okolí a Momentky (stejně jako tlačítkem Obnovit).
  const PULL = 80;
  let pull = null, mark = null;
  const reloadButton = () => document.querySelector('.d-view-head [aria-label^="Obnovit"]');
  const atTop = () => window.scrollY <= 0 && (document.querySelector('.d-main')?.scrollTop || 0) <= 0;
  // Obsah se posune s prstem a kolečko se ukáže v uvolněném místě.
  function shift(px, smooth) {
    const main = document.querySelector('.d-main');
    if (!main) return;
    main.style.transition = smooth ? 'transform .2s ease' : 'none';
    main.style.transform = px ? `translateY(${px}px)` : '';
  }
  function endPull(run) {
    const button = run && pull?.ready ? reloadButton() : null, shown = mark;
    pull = null; mark = null;
    if (!shown) return;
    const hide = () => { shown.classList.add('out'); shift(0, true); setTimeout(() => shown.remove(), 250); };
    if (!button) return hide();
    // Po puštění kolečko zůstane a točí se, dokud se seznam nenačte.
    shown.classList.add('spin');
    shown.style.transform = 'translate(-50%, 8px)';
    shift(50, true);
    shown.style.opacity = '1';
    button.click();
    const wait = setInterval(() => { if (!button.isConnected || !button.classList.contains('is-loading')) { clearInterval(wait); hide(); } }, 150);
  }
  document.addEventListener('touchstart', e => {
    pull = null;
    if (!mobile() || e.touches.length !== 1 || !atTop() || !reloadButton() || !e.target.closest('.d-main') || e.target.closest('dialog,.modal,input,textarea,select')) return;
    pull = { x: e.touches[0].clientX, y: e.touches[0].clientY, ready: false };
  }, { passive: true });
  document.addEventListener('touchmove', e => {
    if (!pull) return;
    const dy = e.touches[0].clientY - pull.y, dx = Math.abs(e.touches[0].clientX - pull.x);
    if (e.touches.length > 1 || dy < 0 || (dx > 30 && dx > dy) || !atTop()) { endPull(false); return; }
    if (dy < 12) return;
    if (!mark) {
      document.querySelector('.ptr')?.remove();
      mark = document.createElement('div'); mark.className = 'ptr'; mark.setAttribute('aria-hidden', 'true');
      mark.innerHTML = '<svg viewBox="0 0 36 36"><circle cx="18" cy="18" r="14" pathLength="100"/></svg>';
      // Vyjíždí zpod hlavičky, ne přes ni.
      mark.style.top = `${Math.max(0, document.querySelector('.d-main')?.getBoundingClientRect().top || 0)}px`;
      document.body.append(mark);
    }
    if (!pull.ready && dy >= PULL) buzz(8);
    pull.ready = dy >= PULL;
    const part = Math.min(1, dy / PULL);
    mark.classList.toggle('ready', pull.ready);
    mark.style.opacity = String(part);
    const room = part * 50 + Math.min(16, Math.max(0, dy - PULL) * .2);
    shift(room, false);
    mark.style.transform = `translate(-50%, ${(room - 34) / 2}px) rotate(${dy * 2}deg)`;
    mark.querySelector('circle').style.strokeDashoffset = String(100 - part * 80);
  }, { passive: true });
  document.addEventListener('touchend', () => endPull(true), { passive: true });
  document.addEventListener('touchcancel', () => endPull(false), { passive: true });

  // Vibrace umí Android; iPhone je webu nedovolí.
  const BUZZ = 'queero:vibrace';
  const canBuzz = () => typeof navigator.vibrate === 'function' && window.matchMedia('(pointer: coarse)').matches;
  function buzzEnabled() { try { return localStorage.getItem(BUZZ) !== 'off'; } catch { return true; } }
  function buzz(pattern) {
    if (!canBuzz() || !buzzEnabled() || navigator.userActivation?.hasBeenActive === false) return;
    try { navigator.vibrate(pattern); } catch {}
  }
  function setBuzz(on) { try { localStorage.setItem(BUZZ, on ? 'on' : 'off'); } catch {} if (on) buzz(20); }

  window.NexoMobile={canBuzz,buzz,buzzEnabled,setBuzz,soundEnabled,setSound,incoming,setOwner,preview};
})();
