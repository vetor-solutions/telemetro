// Guarda a casca do app para abrir rápido; mapas e fotos de satélite vêm sempre da rede.
const CACHE = 'telemetro-v5';
const CASCA = ['./', 'index.html', 'app.js?v=5', 'geo.js?v=5', 'declinacao.js?v=5', 'manifest.webmanifest', 'icon-180.png',
  'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css', 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(CASCA))); self.skipWaiting(); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n !== CACHE).map(n => caches.delete(n)))));
  self.clients.claim();
});
self.addEventListener('fetch', e => {
  const u = e.request.url;
  if (e.request.method !== 'GET' || u.includes('tile') || u.includes('arcgisonline') || u.includes('open-meteo')) return;
  // rede primeiro (pega atualização), cache se estiver sem internet
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => {
    const copia = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copia)); return r;
  }).catch(() => caches.match(e.request)));
});
