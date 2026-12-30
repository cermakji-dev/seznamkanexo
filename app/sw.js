/* Queero installation service worker. Never cache private pages, photos or API responses. */
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('fetch',event=>{
  if(event.request.mode==='navigate'&&new URL(event.request.url).origin===self.location.origin)
    event.respondWith(fetch(event.request,{cache:"no-store"}));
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
