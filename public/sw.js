// Service worker : l'app s'ouvre même hors ligne (dernière version connue).
// Chemins relatifs : fonctionne à la racine d'un domaine comme dans un sous-dossier (GitHub Pages).
const CACHE = 'virtuel-v4';
const SHELL = ['./', 'styles.css', 'js/app.js', 'js/api.js', 'js/market.js', 'js/sources.js', 'js/snapshot.js', 'js/papicons.js', 'js/store.js', 'js/chart.js', 'js/format.js', 'js/catalog.js', 'icon.svg', 'manifest.webmanifest'];
const scoped = (p) => new URL(p, self.registration.scope).href;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map(scoped))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});
// Réseau d'abord, cache en secours. Jamais pour les cours (autres domaines ou /api).
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.includes('/api/')) return;
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(e.request, copy));
        }
        return res;
      })
      .catch(() => caches.match(e.request).then((r) => r || caches.match(scoped('./')))),
  );
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(
    self.clients.matchAll({ type: 'window' }).then((list) => (list[0] ? list[0].focus() : self.clients.openWindow(self.registration.scope))),
  );
});
