// 718 MMA member app service worker.
// Pages: network first, fall back to the cached app shell when offline.
// Built assets (/assets/*, hashed names): cache first. API calls are never cached.
const CACHE = '718-app-v1';
const SHELL = ['/app', '/app-icons/icon-192.png', '/app-icons/icon-512.png', '/manifest.webmanifest'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin || url.pathname.startsWith('/api') || url.pathname.startsWith('/admin') || url.pathname.startsWith('/iclock')) return;

  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then((res) => {
      if (res.ok && url.pathname.startsWith('/app')) caches.open(CACHE).then((c) => c.put('/app', res.clone()));
      return res;
    }).catch(() => caches.match('/app')));
    return;
  }
  if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/app-icons/')) {
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
      return res;
    })));
  }
});
