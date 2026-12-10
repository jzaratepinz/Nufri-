/* Cached static shell only; no Supabase, authentication pages or user files. */
const cacheName = "nufri-static-v9";
const root = new URL("./", self.location.href);
const files = ["index.html", "base.css?v=7", "redesign.css?v=2", "profile.css?v=3", "attendance-files.js?v=8", "attendance.js?v=7", "modern.css?v=6", "auth.js?v=8", "shift-favorites.js?v=6", "shift-favorites.css?v=6", "nufri-config.js?v=3", "nufri-rules.js?v=2", "manifest.webmanifest", "nufri-icon.svg", "register-worker.js?v=2"];
const assets = new Set(files.slice(1).map(file => new URL(file,root).href));
self.addEventListener("install",event=>{
  event.waitUntil(caches.open(cacheName).then(cache=>cache.addAll(files.map(file=>new URL(file,root).href))).then(()=>self.skipWaiting()));
});
self.addEventListener("activate",event=>{
  event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith("nufri-static-")&&key!==cacheName).map(key=>caches.delete(key)))).then(()=>self.clients.claim()));
});
self.addEventListener("fetch",event=>{
  const request=event.request, url=new URL(request.url);
  if(request.method!=="GET"||url.origin!==root.origin)return;
  if(request.mode==="navigate"&&(url.pathname===root.pathname||url.pathname===new URL("index.html",root).pathname)){
    if(["code","access_token","error"].some(key=>url.searchParams.has(key)))return;
    event.respondWith(fetch(request).catch(async()=>{
      const cache=await caches.open(cacheName);
      return (await cache.match(new URL("index.html",root).href))||Response.error();
    }));
  } else if(assets.has(url.href)){
    event.respondWith(caches.open(cacheName).then(async cache=>(await cache.match(request))||fetch(request)));
  }
});
