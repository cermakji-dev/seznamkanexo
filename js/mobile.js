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

  let context, lastPlay=0;
  const seen=new Map(), memory=new Map();
  const key=owner=>'nexo-message-sound:'+owner;
  function soundEnabled(owner){if(memory.has(owner))return memory.get(owner);try{return localStorage.getItem(key(owner))!=='off';}catch{return true;}}
  function unlock(){
    try{
      const Audio = window.AudioContext || window.webkitAudioContext;
      if(!Audio)return;
      if(!context)context=new Audio();
      if(context.state==='suspended')context.resume().catch(()=>{});
    }catch{}
  }
  // Browser autoplay rules: prepare only after an interaction, never surprise with audio at boot.
  document.addEventListener('click',unlock,{passive:true});
  document.addEventListener('touchend',unlock,{passive:true});
  document.addEventListener('keydown',unlock,{passive:true});
  function alertSound(){
    if(context?.state!=='running')return;
    const now=context.currentTime;
    if(lastPlay && now-lastPlay<.45)return;lastPlay=now;
    // A very short original, non-musical soft UI chime; no asset/network dependency.
    const gain=context.createGain();gain.gain.setValueAtTime(.0001,now);gain.gain.exponentialRampToValueAtTime(.11,now+.012);gain.gain.exponentialRampToValueAtTime(.0001,now+.22);gain.connect(context.destination);
    const tone=context.createOscillator();tone.type='sine';tone.frequency.setValueAtTime(930,now);tone.frequency.exponentialRampToValueAtTime(620,now+.13);tone.connect(gain);tone.start(now);tone.stop(now+.23);
    tone.onended=()=>{tone.disconnect();gain.disconnect();};
  }
  function incoming(owner,id){
    if(!owner||id==null)return;
    const token=owner+':'+id;if(seen.has(token))return;seen.set(token,1);
    if(seen.size>512)seen.delete(seen.keys().next().value);
    if(soundEnabled(owner))try{alertSound();}catch{}
  }
  function setSound(owner,on){memory.set(owner,!!on);try{localStorage.setItem(key(owner),on?'on':'off');}catch{}if(on){unlock();try{alertSound();}catch{}}}
  window.NexoMobile={soundEnabled,setSound,incoming};
})();
