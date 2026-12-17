// Raise this number with every release so phones fetch the new version.
const V = 'dialc-8';
const CORE = ['./', 'index.html', 'style.css', 'manifest.webmanifest', 'js/i18n.js', 'js/recipe.js', 'js/camera-usb.js', 'js/engine.js', 'js/raw.js', 'js/sample.js', 'js/app.js', 'fonts/archivo.woff2', 'fonts/archivo-x.woff2', 'dane/nowosci.js', 'img/icon-192.png'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(V).then((c) => c.addAll(CORE)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x.startsWith('dialc-') && x !== V).map((x) => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  const keep = (r) => { if (r.ok) { const c = r.clone(); caches.open(V).then((x) => x.put(e.request, c)); } return r; };
  if (u.pathname.includes('/ocr/') || u.pathname.endsWith('/raw-decoder.js')) e.respondWith(caches.match(e.request).then((h) => h || fetch(e.request).then(keep))); // duze, rzadko zmieniane
  else e.respondWith(fetch(e.request).then(keep).catch(() => caches.match(e.request, { ignoreSearch: true }).then((h) => h || caches.match('index.html'))));
});
