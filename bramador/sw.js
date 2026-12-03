// Bramador — service worker: la app abre sin señal con lo último que vio.
//
// La app en sí (pantalla, app.js, estilos): primero la red, así cada mejora
// publicada le llega sola al que la tiene instalada; sin señal, la copia guardada.
// Íconos (icons/, no cambian): primero la copia guardada.
// Datos (/api/…): primero la red, y si no hay, lo último.
//
// Al publicar una mejora: cambiar VERSION acá, sumar la novedad en NOVEDADES (app.js)
// y poner el mismo número en version.json.
// Los datos de afuera (pronóstico, mareas) ya los guarda app.js en el celular.
const VERSION = 'bramador-v1.35';
const BASE = [
  '/bramador/',
  '/bramador/index.html',
  '/bramador/app.css',
  '/bramador/app.js',
  '/bramador/alta.js',
  '/bramador/manifest.webmanifest',
  '/bramador/icons/icon-192.png',
  '/favicon.svg'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(BASE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(ks => Promise.all(ks.filter(k => k.startsWith('bramador-') && k !== VERSION).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET') return;
  const url = new URL(r.url);
  if (url.origin !== location.origin) return;
  if (url.pathname === '/bramador/version.json') return;

  const redPrimero = url.pathname.startsWith('/api/') || url.pathname === '/mp-data.json' ||
    (url.pathname.startsWith('/bramador/') && !url.pathname.startsWith('/bramador/icons/'));
  if (redPrimero) {
    e.respondWith(
      fetch(r).then(res => {
        if (res.ok) { const copia = res.clone(); caches.open(VERSION).then(c => c.put(r, copia)); }
        return res;
      }).catch(() => caches.match(r, { ignoreSearch: true })
        .then(g => g || (r.mode === 'navigate' ? caches.match('/bramador/') : null))
        .then(g => g || Response.error()))
    );
    return;
  }

  e.respondWith(
    caches.match(r).then(g => {
      const red = fetch(r).then(res => {
        if (res.ok) { const copia = res.clone(); caches.open(VERSION).then(c => c.put(r, copia)); }
        return res;
      }).catch(() => g);
      return g || red;
    })
  );
});

// Tocar el aviso de "Hay viento" abre la app en ese día.
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const destino = (e.notification.data && e.notification.data.url) || '/bramador/';
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(ws => {
      const w = ws.find(x => x.url.includes('/bramador/'));
      if (w) { w.navigate(destino); return w.focus(); }
      return self.clients.openWindow(destino);
    })
  );
});

// Aviso con la app cerrada: lo manda el servidor (función bramador-push) cuando cambia el viento en un spot que seguís.
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = { body: e.data && e.data.text() }; }
  e.waitUntil(self.registration.showNotification(d.title || 'Bramador', {
    body: d.body || '', tag: d.tag || 'bramador', renotify: true,
    icon: '/bramador/icons/icon-192.png', badge: '/bramador/icons/icon-192.png',
    data: { url: d.url || '/bramador/' }
  }));
});
