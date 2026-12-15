const CACHE='affiluxstore-v2';
const SHELL=['./','./index.html','./offline.html','./manifest.webmanifest','./icons/icon-192.png','./icons/icon-512.png','./icons/icon-maskable-512.png','./icons/apple-touch-icon.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting()));});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));});
self.addEventListener('fetch',e=>{
 const req=e.request; if(req.method!=='GET')return;
 const url=new URL(req.url);
 // Never cache checkout/payment pages
 if(/selar\.com|jumia\.|gumroad\.com/.test(url.hostname))return;
 if(req.mode==='navigate'){
   e.respondWith(fetch(req).then(r=>{const copy=r.clone();caches.open(CACHE).then(c=>c.put('./index.html',copy));return r;})
     .catch(()=>caches.match('./index.html').then(r=>r||caches.match('./offline.html'))));
   return;}
 e.respondWith(caches.match(req).then(hit=>{
   const net=fetch(req).then(r=>{if(r&&r.status===200){const copy=r.clone();caches.open(CACHE).then(c=>c.put(req,copy));}return r;}).catch(()=>hit);
   return hit||net;}));
});
