/* SHM Mobil — iPhone/veb variantı üçün oflayn keş (yalnız tətbiqin öz faylları; cədvəl localStorage-dədir). */
const CACHE = 'shm-mobil-v4';
const FILES = ['./', 'index.html', 'app.css', 'app.js', 'shmc.js', 'config.js', 'manifest.json', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-180.png'];
// bir faylın yüklənməməsi bütün oflayn keşi dayandırmasın
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => Promise.allSettled(FILES.map(f => c.add(f)))).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  if (/(\.shmc|\/cedvel\.json)$/.test(new URL(e.request.url).pathname)) return;   // cədvəl faylı keşlənmir (tətbiq özü saxlayır)
  // əvvəl şəbəkə (yeni versiya), olmadıqda keş
  // brauzerin HTTP keşi (GitHub Pages: 10 dəq.) yeni versiyanı gecikdirməsin: hər dəfə serverdən yoxlanılır (ETag ilə ucuz)
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => { const copy = r.clone(); if (r.ok) caches.open(CACHE).then(c => c.put(e.request, copy)); return r; }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('index.html'))));
});
