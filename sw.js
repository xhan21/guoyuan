// Keep other GitHub Pages projects on this origin untouched.
const CACHE='sunny-orchard-20261216-4';
const FILES=['./','index.html','engine.js','game.js','sound.js','style.css','app.webmanifest','icon.png','apple-512.png','sun.webp','title.webp','mimi.webp','apple.svg','grapes.svg','lemon.svg','pear.svg','berry.svg','star.svg','grid9.svg','bulb.svg','shuffle.svg','cup.svg'];
const paths=new Set(FILES.map(f=>new URL(f,self.registration.scope).pathname));
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const store=await caches.open(CACHE);
  await store.addAll(FILES.map(f=>new Request(f,{cache:'reload'})));
  await self.skipWaiting();
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  await Promise.all((await caches.keys()).filter(k=>k.startsWith('sunny-orchard-')&&k!==CACHE).map(k=>caches.delete(k)));
  await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
  const r=event.request,url=new URL(r.url);
  if(r.method!=='GET'||url.origin!==self.location.origin||!paths.has(url.pathname))return;
  event.respondWith((async()=>{
    try{const store=await caches.open(CACHE),hit=await store.match(r,{ignoreSearch:true});if(hit)return hit;}catch(_){}
    return fetch(r);
  })());
});
