/**
 * Begol service worker.
 * - App shell (HTML/CSS/JS/icons) is cached so the app opens instantly and installs as a PWA.
 * - Own pages/files: network first (always fresh after a deploy), cache as fallback when offline.
 * - CDN libraries & fonts: stale-while-revalidate.
 * - Supabase API / auth / storage requests are NEVER cached (patient data stays on the server).
 * Bump VERSION on every release that changes the app shell.
 */
const VERSION = 'begol-v3.16.0';
const SHELL = [
  './', './index.html', './reception.html', './doctor.html', './dilation.html', './callcenter.html', './queue.html', './admin.html', './kiosk.html',
  './css/app.css', './js/config.js', './js/core.js', './js/lists.js',
  './js/pages/login.js', './assets/bigol-logo.png', './assets/bigol-mark.png', './signup.html', './js/pages/signup.js', './js/pages/reception.js', './js/medfile.js', './js/specialties.js', './js/pages/exam-chart.js', './js/pages/flow.js', './js/pages/devices.js', './flow.html', './js/pages/doctor.js', './js/pages/dilation.js',
  './js/pages/callcenter.js', './js/pages/queue.js', './js/pages/admin.js', './js/pages/kiosk.js',
  './manifest.webmanifest', './assets/icons/favicon-64.png', './assets/icons/icon-192.png', './assets/icons/icon-512.png'
];

self.addEventListener('install', (event) => {
  // cache: 'reload' → take the files straight from the server, never from the browser's HTTP cache
  event.waitUntil(caches.open(VERSION)
    .then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// the page can ask which version is running
self.addEventListener('message', (event) => {
  if (event.data === 'version' && event.source) event.source.postMessage({ version: VERSION });
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Never touch Supabase traffic
  if (url.hostname.endsWith('.supabase.co') || url.hostname.endsWith('.supabase.in')) return;

  const sameOrigin = url.origin === location.origin;
  const cdn = ['cdn.jsdelivr.net', 'fonts.googleapis.com', 'fonts.gstatic.com'].includes(url.hostname);

  // Our own pages & files → network first, so a new deploy is picked up immediately; cache when offline
  if (req.mode === 'navigate' || sameOrigin) {
    event.respondWith(
      fetch(req.mode === 'navigate' ? req.url : req, { cache: 'no-cache', credentials: 'same-origin' }).then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); }
        return res;
      }).catch(() => caches.match(req, { ignoreSearch: true })
        .then((r) => r || (req.mode === 'navigate' ? caches.match('./index.html') : Response.error())))
    );
    return;
  }

  // CDN libraries & fonts → stale-while-revalidate
  if (!cdn) return;
  event.respondWith(
    caches.open(VERSION).then((cache) => cache.match(req).then((cached) => {
      const network = fetch(req).then((res) => {
        if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone());
        return res;
      }).catch(() => cached);
      return cached || network;
    }))
  );
});
