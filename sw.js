// Service Worker: macht Boersenwatch installierbar und offline startbar.
// Kurse werden nie zwischengespeichert, nur die App-Dateien.
const CACHE = 'boersenwatch-v1';
const DATEIEN = [
  './', 'index.html', 'css/app.css', 'manifest.webmanifest',
  'js/app.js', 'js/util.js', 'js/speicher.js', 'js/daten.js', 'js/chart.js', 'js/alarme.js',
  'js/quellen/finnhub.js', 'js/quellen/yahoo.js', 'js/quellen/demo.js',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/apple-touch-icon.png'
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(DATEIEN)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Eigene Dateien: erst Netz (damit Updates sofort ankommen), offline aus dem Cache.
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(
    fetch(e.request)
      .then((r) => {
        if (r.ok) {
          const kopie = r.clone();
          caches.open(CACHE).then((c) => c.put(e.request, kopie));
        }
        return r;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match('index.html')))
  );
});

// Tipp auf eine Alarm-Benachrichtigung öffnet die App beim Papier
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const symbol = e.notification.data?.symbol;
  e.waitUntil((async () => {
    const fenster = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (fenster.length) {
      await fenster[0].focus();
      if (symbol) fenster[0].postMessage({ symbol });
      return;
    }
    await self.clients.openWindow('./' + (symbol ? '#' + encodeURIComponent(symbol) : ''));
  })());
});
