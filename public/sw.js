const CACHE='stillwatch-v1';
self.addEventListener('install',event=>{event.waitUntil(caches.open(CACHE).then(c=>c.addAll(['/','/guide','/icon.svg','/manifest.webmanifest'])));self.skipWaiting()});
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{
 const req=event.request,url=new URL(req.url);
 if(req.method!=='GET'||url.pathname.startsWith('/api/')||req.headers.has('RSC'))return;
 const local=url.origin===self.location.origin;
 const model=url.origin==='https://storage.googleapis.com'||url.origin==='https://www.gstatic.com'||url.origin==='https://tfhub.dev'||url.origin==='https://www.kaggle.com';
 if(!local&&!model)return;
 if(req.mode==='navigate'){event.respondWith(fetch(req).then(res=>{if(res.ok){const copy=res.clone();caches.open(CACHE).then(c=>c.put(req,copy))}return res}).catch(()=>caches.match(req).then(r=>r||caches.match('/'))));return}
 if(local&&!url.pathname.startsWith('/_next/static/')&&!url.pathname.startsWith('/wasm/')&&!/\.(png|svg|webmanifest)$/.test(url.pathname))return;
 event.respondWith(caches.match(req).then(hit=>hit||fetch(req).then(res=>{if(res.ok){const copy=res.clone();caches.open(CACHE).then(c=>c.put(req,copy))}return res})));
});
self.addEventListener('notificationclick',event=>{event.notification.close();event.waitUntil(self.clients.matchAll({type:'window'}).then(clients=>{const existing=clients.find(c=>new URL(c.url).origin===self.location.origin);return existing?existing.focus():self.clients.openWindow('/')}))});
