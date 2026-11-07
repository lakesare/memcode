const CACHE = 'tower-v1';
const PAGE = '/tower/';
const FONTS_CSS = 'https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,600;1,500;1,600&family=Instrument+Sans:wght@400;500;600&family=Barlow+Condensed:wght@600;700&family=Barlow:wght@400;500;600&family=Roboto:wght@300;400;500&family=IM+Fell+English+SC&family=Alegreya+Sans:wght@400;500;700&display=swap';

const cacheFonts = async (cache) => {
  const cssResponse = await fetch(FONTS_CSS);
  if (!cssResponse.ok) return;
  await cache.put(FONTS_CSS, cssResponse.clone());
  const css = await cssResponse.text();
  const fontUrls = [];
  css.replace(/\/\*\s*([\w-]+)\s*\*\/\s*@font-face\s*{[^}]*?url\((https:[^)]+)\)/g, (match, subset, url) => {
    if (subset === 'latin' || subset === 'latin-ext') fontUrls.push(url);
    return match;
  });
  await Promise.all(fontUrls.map((url) => fetch(url).then((response) => (response.ok ? cache.put(url, response) : null)).catch(() => null)));
};

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then(async (cache) => {
    await cache.add(PAGE);
    await cacheFonts(cache).catch(() => null);
  }));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

const withTimeout = (promise, ms) =>
  Promise.race([promise, new Promise((resolve, reject) => setTimeout(() => reject(new Error('timeout')), ms))]);

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);

  if (request.mode === 'navigate' && url.origin === self.location.origin && (url.pathname === '/tower' || url.pathname.startsWith('/tower/'))) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      try {
        const response = await withTimeout(fetch(PAGE, { cache: 'no-store' }), 4000);
        if (response.ok) cache.put(PAGE, response.clone());
        return response;
      } catch (error) {
        const cached = await cache.match(PAGE);
        if (cached) {
          return cached;
        } else {
          throw error;
        }
      }
    })());
  } else if (url.origin === 'https://fonts.googleapis.com' || url.origin === 'https://fonts.gstatic.com') {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      const cached = await cache.match(request);
      const fromNetwork = fetch(request).then((response) => {
        if (response.ok) cache.put(request, response.clone());
        return response;
      });
      if (cached) {
        fromNetwork.catch(() => null);
        return cached;
      } else {
        return fromNetwork;
      }
    })());
  }
});
