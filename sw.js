const CACHE = 'athan-v49';
const FILES = ['./', 'index.html', 'prayer-times.js?v=49', 'style.css?v=49', 'i18n.js?v=49', 'i18n-more.js?v=49', 'adhkar.js?v=49', 'calendar.js?v=49', 'mosque.js?v=49', 'habous.js?v=49', 'azkar-ui.js?v=49', 'azkar.json?v=49', 'fonts/AmiriQuran-Regular.woff', 'app.js?v=49', 'manifest.webmanifest', 'icon.svg?v=2', 'icon-192.png?v=2', 'icon-512.png?v=2'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || e.request.url.indexOf('/audio/') >= 0) return;
  const own = new URL(e.request.url).origin === location.origin; // los archivos propios se revalidan siempre
  e.respondWith(fetch(e.request, own ? { cache: 'no-cache' } : {}).then(r => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then(ch => ch.put(e.request, c)); } return r; }).catch(() => caches.match(e.request)));
});
