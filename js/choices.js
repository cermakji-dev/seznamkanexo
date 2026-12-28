/* Accessible, theme-native single-select dropdowns for profile settings.
   Actual select fields still own the values and participate in FormData. */
(() => {
  let open = null, frame = 0, typeahead = '', typedAt = 0;
  let sequence = 0;
  function geometry(rect, viewport, count) {
    const {left,top,width,height}=viewport, gap=7, inset=10;
    const availableBelow=top+height-rect.bottom-gap-inset;
    const availableAbove=rect.top-top-gap-inset;
    const desired=Math.min(count*43+12,320);
    const above=availableBelow<Math.min(desired,155)&&availableAbove>availableBelow;
    const maxHeight=Math.max(54,Math.min(desired,above?availableAbove:availableBelow));
    const boxWidth=Math.min(Math.max(rect.width,190),width-inset*2);
    return {above,maxHeight,width:boxWidth,left:Math.min(Math.max(rect.left,left+inset),left+width-boxWidth-inset),top:above?rect.top-gap:rect.bottom+gap};
  }
  function viewport(){
    const v=window.visualViewport;
    return {left:v?.offsetLeft||0,top:v?.offsetTop||0,width:v?.width||document.documentElement.clientWidth,height:v?.height||window.innerHeight};
  }
  function position(){
    frame=0;if(!open)return;
    const {trigger,menu}=open;
    if(!trigger.isConnected){close();return;}
    const r=trigger.getBoundingClientRect(),v=viewport(), scroll=trigger.closest('.d-main');
    const clip=scroll?.getBoundingClientRect();
    if(r.bottom<Math.max(v.top,clip?.top??0)||r.top>Math.min(v.top+v.height,clip?.bottom??Infinity)){close();return;}
    const p=geometry(r,v,open.options.length);
    Object.assign(menu.style,{left:p.left+'px',width:p.width+'px',maxHeight:p.maxHeight+'px',top:p.top+'px',transform:p.above?'translateY(-100%)':'none'});
  }
  function schedule(){if(open&&!frame)frame=requestAnimationFrame(position);}
  function active(index,scroll=true){
    if(!open)return;
    const {options,trigger,items}=open;
    index=Math.max(0,Math.min(options.length-1,index));
    open.index=index;
    items.forEach((item,i)=>item.classList.toggle('is-active',i===index));
    trigger.setAttribute('aria-activedescendant',items[index].id);
    if(scroll){const menu=open.menu,item=items[index];if(item.offsetTop<menu.scrollTop)menu.scrollTop=item.offsetTop;else if(item.offsetTop+item.offsetHeight>menu.scrollTop+menu.clientHeight)menu.scrollTop=item.offsetTop+item.offsetHeight-menu.clientHeight;}
  }
  function close(focus=false){
    if(!open)return;
    const {trigger,menu}=open;open=null;typeahead='';
    trigger.setAttribute('aria-expanded','false');trigger.removeAttribute('aria-controls');trigger.removeAttribute('aria-activedescendant');
    menu.remove();if(focus&&trigger.isConnected)trigger.focus({preventScroll:true});
  }
  function choose(index){
    if(!open)return;
    const {native,trigger,options}=open;
    const option=options[index];
    if(!option||option.disabled)return;
    const changed=native.value!==option.value;
    native.value=option.value;trigger.querySelector('.d-choice-value').textContent=option.textContent;
    close(true);
    if(changed){native.dispatchEvent(new Event('input',{bubbles:true}));native.dispatchEvent(new Event('change',{bubbles:true}));}
  }
  function show(trigger){
    if(open?.trigger===trigger){close();return;}
    close();
    const native=trigger.closest('.d-choice-field')?.querySelector('select');
    if(!native||native.disabled)return;
    const options=Array.from(native.options),menu=document.createElement('div');
    if(!options.length)return;
    menu.className='d-choice-menu';menu.id='dChoiceMenu-'+(++sequence);menu.setAttribute('role','listbox');menu.setAttribute('aria-labelledby',native.getAttribute('aria-labelledby'));
    const items=options.map((option,i)=>{
      const item=document.createElement('div');item.className='d-choice-option';item.id=menu.id+'-'+i;item.setAttribute('role','option');item.setAttribute('aria-selected',String(i===native.selectedIndex));
      if(option.disabled)item.setAttribute('aria-disabled','true');item.dataset.choiceIndex=String(i);
      const label=document.createElement('span');label.textContent=option.textContent;item.append(label);
      const check=document.createElement('span');check.className='d-choice-check';check.setAttribute('aria-hidden','true');check.innerHTML=window.ICONS?.('check')||'✓';item.append(check);menu.append(item);return item;
    });
    document.body.append(menu);open={trigger,native,menu,options,items,index:Math.max(0,native.selectedIndex)};
    trigger.setAttribute('aria-expanded','true');trigger.setAttribute('aria-controls',menu.id);
    trigger.focus({preventScroll:true});position();active(open?.index??0);
  }
  function typeMatch(value){return value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('cs');}
  function keydown(event){
    const trigger=event.target.closest('.d-choice-trigger');
    if(!trigger)return;
    const key=event.key, expanded=open?.trigger===trigger;
    if(key==='Tab'){close();return;}
    if(key==='Escape'&&expanded){event.preventDefault();event.stopPropagation();close(true);return;}
    if(event.altKey||event.ctrlKey||event.metaKey)return;
    const nav=['ArrowDown','ArrowUp','Home','End','PageDown','PageUp'];
    const printable=key.length===1&&key!==' ';
    if(!nav.includes(key)&&key!=='Enter'&&key!==' '&&!printable)return;
    event.preventDefault();event.stopPropagation();
    if(!expanded){show(trigger);if(!open)return;if(key==='Enter'||key===' '||key==='ArrowDown'||key==='ArrowUp')return;}
    if(key==='Enter'||key===' '){choose(open.index);return;}
    if(nav.includes(key)){
      const i=open.index, last=open.options.length-1;
      active({ArrowDown:i+1,ArrowUp:i-1,Home:0,End:last,PageDown:i+5,PageUp:i-5}[key]);return;
    }
    const now=Date.now();typeahead=now-typedAt<650?typeahead+key:key;typedAt=now;
    const text=typeMatch(typeahead),found=open.options.findIndex(o=>typeMatch(o.textContent).startsWith(text));
    if(found>=0)active(found);
  }
  document.addEventListener('keydown',keydown,true);
  document.addEventListener('click',event=>{
    const option=event.target.closest('.d-choice-option');
    if(option&&open?.menu.contains(option)){choose(Number(option.dataset.choiceIndex));return;}
    const trigger=event.target.closest('.d-choice-trigger');
    if(trigger){show(trigger);return;}
    const label=event.target.closest('.d-choice-field > label');
    if(label){event.preventDefault();const button=label.parentElement.querySelector('.d-choice-trigger');if(button)show(button);return;}
    close();
  });
  document.addEventListener('pointerdown',event=>{
    if(!open)return;
    if(open.menu.contains(event.target)){if(event.pointerType==='mouse')event.preventDefault();return;}
    if(!open.trigger.contains(event.target))close();
  });
  document.addEventListener('focusin',event=>{if(open&&event.target!==open.trigger&&!open.menu.contains(event.target))close();});
  document.addEventListener('scroll',event=>{if(!open?.menu.contains(event.target))schedule();},true);
  window.addEventListener('resize',schedule,{passive:true});
  window.visualViewport?.addEventListener('resize',schedule,{passive:true});
  window.visualViewport?.addEventListener('scroll',schedule,{passive:true});
  new MutationObserver(()=>{if(open&&!open.trigger.isConnected)close();}).observe(document.body,{childList:true,subtree:true});
  document.documentElement.classList.add('nexo-custom-select');
})();
