// Service worker: permite instalar Querencia y usarla sin conexión.
const V = 'querencia-v3-5';
// El contenido de los juegos NO está aquí: llega desde la base de datos solo con una cuenta con acceso.
const CORE = ['./', 'index.html', 'css/styles.css', 'js/app.js', 'js/acceso.js', 'js/admin.js', 'js/config.js', 'js/cloud.js', 'js/efectos.js', 'js/carta.js', 'manifest.webmanifest', 'icons/icon-192.png', 'img/login.jpg'];
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(CORE)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const r = e.request; if (r.method !== 'GET' || new URL(r.url).origin !== location.origin || r.url.includes('/downloads/')) return;
  // Red primero para HTML/JS/CSS (siempre la última versión); caché como respaldo sin conexión.
  e.respondWith(fetch(r).then(res => { if (res.ok) { const cp = res.clone(); caches.open(V).then(c => c.put(r, cp)); } return res; }).catch(() => caches.match(r, { ignoreSearch: r.mode === 'navigate' }).then(m => m || caches.match('index.html'))));
});
