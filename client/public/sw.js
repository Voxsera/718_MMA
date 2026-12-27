// The member web app was retired. Browsers that installed it still check this file for updates,
// so it stays here to clear the old offline cache and unregister itself. Nothing registers it any more.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.startsWith('718-app-')).map((k) => caches.delete(k)));
    await self.registration.unregister();
  })());
});
