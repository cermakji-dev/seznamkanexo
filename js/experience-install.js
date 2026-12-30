/* PWA install affordance: no private data is cached or sent by the service worker. */
(()=>{
  let deferred=null;
  window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();deferred=e;});
  if('serviceWorker' in navigator&&window.isSecureContext)navigator.serviceWorker.register('./sw.js').catch(()=>{});
  window.QueeroInstall=async()=>{
    if(matchMedia('(display-mode: standalone)').matches||navigator.standalone){alert('Queero již používáš jako aplikaci.');return;}
    if(deferred){const ev=deferred;deferred=null;await ev.prompt();return;}
    alert(/iPhone|iPad|iPod/.test(navigator.userAgent)?'V Safari otevři Sdílet → Přidat na plochu.':'V nabídce prohlížeče vyber Instalovat aplikaci nebo Přidat na plochu.');
  };
  window.QueeroNotify={
    async enable(){if(!('Notification' in window))return false;return (await Notification.requestPermission())==='granted';},
    async show(){if(!document.hidden||!('Notification' in window)||Notification.permission!=='granted')return;
      try{const reg=await navigator.serviceWorker.getRegistration();if(reg)await reg.showNotification('Queero',{body:'Máš novou zprávu.',tag:'queero-new-message',renotify:true,vibrate:[200,100,200],icon:'../assets/icons/icon-192.png'});}catch{}
    }
  };
})();
