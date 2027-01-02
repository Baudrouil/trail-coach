/* Hors ligne : réseau d'abord (les mises à jour arrivent), cache en secours. */
const CACHE = 'trail-coach-v65';
const FILES = ['./', 'index.html', 'styles.css', 'js/engine.js', 'js/export.js', 'js/art.js', 'js/coach.js', 'js/figure.js', 'js/player.js', 'js/live.js', 'js/gpx.js', 'js/cloud.js', 'js/config.js', 'js/account.js', 'js/garmin.js', 'js/app.js', 'photos/summit.jpg', 'photos/ridge.jpg', 'photos/climb.jpg', 'photos/leap.jpg', 'photos/forest.jpg', 'photos/sunset.jpg', 'photos/grass.jpg', 'photos/squat.jpg', 'photos/mobility.jpg', 'photos/plank.jpg', 'photos/step.jpg', 'photos/pistol.jpg', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(res => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
    return res;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
