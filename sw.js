/* Alergo Limanowa – service worker (offline) */
const VERSION = 'alergo-v1';
const CACHE = `alergo-${VERSION}`;
const DATA_CACHE = `${CACHE}-data`;
const SHELL = [
  './',
  './index.html',
  './css/style.css',
  './js/app.js',
  './manifest.webmanifest',
  './vendor/leaflet/leaflet.js',
  './vendor/leaflet/leaflet.css',
  './vendor/leaflet/images/layers.png',
  './vendor/leaflet/images/layers-2x.png',
  './vendor/leaflet/images/marker-icon.png',
  './vendor/leaflet/images/marker-icon-2x.png',
  './vendor/leaflet/images/marker-shadow.png',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './icons/favicon-32.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    Promise.all([
      caches.open(CACHE).then((cache) => cache.addAll(SHELL)),
      // Dane też trafiają do cache już przy instalacji – żeby pierwsze otwarcie offline działało.
      caches.open(DATA_CACHE).then((cache) => cache.add('./data/data.js')),
    ]).then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE && key !== DATA_CACHE).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  );
});

// Dane NFZ: najpierw sieć (świeże dane), w razie braku połączenia – ostatnia zapisana kopia.
async function dataResponse(request) {
  const cache = await caches.open(DATA_CACHE);
  try {
    const response = await fetch(request);
    if (response && response.ok) {
      await cache.put(request, response.clone());
    }
    return response;
  } catch (error) {
    const hit = await cache.match(request) || (await caches.match(request));
    if (hit) return hit;
    return new Response('window.ALERGO_DATA = null;', {
      status: 503,
      headers: { 'Content-Type': 'application/javascript; charset=utf-8' },
    });
  }
}

async function pageResponse(request) {
  try {
    const response = await fetch(request);
    if (response && response.ok) {
      const cache = await caches.open(CACHE);
      await cache.put('./index.html', response.clone());
    }
    return response;
  } catch (error) {
    return (await caches.match('./index.html')) || (await caches.match(request)) || Response.error();
  }
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // kafelki OSM i linki zewnętrzne – bez cache

  if (request.mode === 'navigate') {
    event.respondWith(pageResponse(request));
    return;
  }

  // data/data.js (i ewentualnie data/data.json) zawsze próbuj pobrać z sieci.
  if (url.pathname.endsWith('/data/data.js') || url.pathname.endsWith('/data/data.json')) {
    event.respondWith(dataResponse(request));
    return;
  }

  // Pozostałe pliki aplikacji: cache najpierw, potem sieć (z aktualizacją cache).
  event.respondWith(
    caches.match(request).then((hit) => {
      if (hit) return hit;
      return fetch(request)
        .then((response) => {
          if (response && response.status === 200 && response.type === 'basic') {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => Response.error());
    }),
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'skipWaiting') self.skipWaiting();
});
