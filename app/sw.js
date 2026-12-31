/* Queero installation service worker. Never cache private pages, photos or API responses. */
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
// Bez připojení vlastní stránka místo chyby prohlížeče. Nic soukromého se neukládá.
const offlinePage=()=>new Response(`<!DOCTYPE html><html lang="cs"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>Queero – offline</title><style>
:root{color-scheme:light dark}body{margin:0;min-height:100vh;min-height:100dvh;display:grid;place-items:center;font:16px/1.5 system-ui,sans-serif;background:#0b0a10;color:#f3eef7;text-align:center}
main{padding:24px;max-width:320px}h1{font-weight:500;font-size:26px;margin:0 0 8px}p{margin:0 0 24px;color:#b9b0c4}button{font:600 16px system-ui,sans-serif;padding:13px 24px;border:0;border-radius:10px;background:#f3eef7;color:#1b1426}
@media(prefers-color-scheme:light){body{background:#f7f3fa;color:#241b30}p{color:#665c72}button{background:#342844;color:#fff}}</style></head>
<body><main><h1>Jsi offline</h1><p>Queero se načte samo, jakmile bude připojení.</p><button onclick="location.reload()">Zkusit znovu</button></main><script>addEventListener('online',()=>location.reload())</script></body></html>`,
{status:503,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}});
self.addEventListener('fetch',event=>{
  if(event.request.mode==='navigate'&&new URL(event.request.url).origin===self.location.origin)
    event.respondWith(fetch(event.request,{cache:"no-store"}).catch(offlinePage));
});
self.addEventListener('notificationclick',event=>{
  event.notification.close();
  event.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(clients=>{
    const existing=clients.find(c=>new URL(c.url).pathname.startsWith(new URL(self.registration.scope).pathname));
    return existing?existing.focus():self.clients.openWindow(new URL('./#zpravy',self.registration.scope).href);
  }));
});

self.addEventListener('push',event=>event.waitUntil(self.registration.showNotification('Queero',{
 body:'Máš novou zprávu.',tag:'queero-new-message',renotify:true,vibrate:[200,100,200],icon:'../assets/icons/icon-192.png'
})));
