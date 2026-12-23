// ─── Låtbok — Service Worker ───

const CACHE_NAME = 'latbok-c87be649';

const PRECACHE_URLS = [
  './',
  './index.html',
  './js/app-main.js',
  './js/app-state.js',
  './js/app-actions.js',
  './js/app-render.js',
  './js/app-ui.js',
  './js/app-auto-scroll.js',
  './js/app-editor.js',
  './js/chords.js',
  './js/haften.js',
  './style.css',
  './manifest.json',
  './icon.svg',
  './songs/index.json',
];

// Förcachningen måste gå förbi webbläsarens HTTP-cache: GitHub Pages skickar
// max-age=600, så en vanlig fetch strax efter en deploy kan ge den GAMLA
// index.html — som då hamnar i den nya cachen och serveras cache-first tills
// nästa CACHE_NAME-byte.
const fresh = url => new Request(url, { cache: 'reload' });

// Bara den egna cachen — caches.match() söker i alla cacher på samma origin.
const matchCached = (request, options) =>
  caches.open(CACHE_NAME).then(c => c.match(request, options));

// Install: precache core assets
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await cache.addAll(PRECACHE_URLS.map(fresh));
      // Also cache all song files listed in index.json
      try {
        const resp = await fetch(fresh('./songs/index.json'));
        const songFiles = await resp.json();
        const songUrls = songFiles.map(f => `./songs/${f}`);
        await cache.addAll(songUrls.map(fresh));
      } catch (e) {
        console.warn('SW: could not precache song files', e);
      }
      try {
        const resp = await fetch(fresh('./songs/haften/index.json'));
        const haften = await resp.json();
        const haftenUrls = ['./songs/haften/index.json', ...haften.map(h => `./songs/haften/${h.id}.json`)];
        await cache.addAll(haftenUrls.map(fresh));
      } catch (e) {
        console.warn('SW: could not precache häften', e);
      }
    })
  );
  self.skipWaiting();
});

// Activate: clean up old caches
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      // Origin delas med andra projekt på samma github.io-adress — rör bara våra egna
      Promise.all(keys.filter(k => k.startsWith('latbok-') && k !== CACHE_NAME).map(k => caches.delete(k)))
    )
  );
  self.clients.claim();
});

// Fetch: network-first for song data, cache-first for static assets
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  // Song JSON files: network-first (so reloads get fresh data).
  // Cachas alltid utan query-sträng, annars skulle varje cache-bustad
  // ?t=<timestamp>-hämtning lägga till en ny post i cachen.
  if (url.pathname.includes('/songs/')) {
    event.respondWith(
      fetch(event.request)
        .then((resp) => {
          if (resp.ok && event.request.method === 'GET') {
            const clone = resp.clone();
            caches.open(CACHE_NAME).then(c => c.put(url.origin + url.pathname, clone));
          }
          // Ett tillfälligt serverfel ska inte få låtar och häften att försvinna
          if (resp.status >= 500) {
            return matchCached(event.request, { ignoreSearch: true }).then(c => c || resp);
          }
          return resp;
        })
        .catch(() => matchCached(event.request, { ignoreSearch: true }))
    );
    return;
  }

  // All other assets: cache-first. Sidan själv matchas utan query-sträng, så att
  // ?haft=<id>-länkar fungerar offline och aldrig cachar en egen index.html.
  const ignoreSearch = event.request.mode === 'navigate';
  event.respondWith(
    matchCached(event.request, { ignoreSearch }).then((cached) => {
      if (cached) return cached;
      return fetch(event.request).then((resp) => {
        if (resp.ok && event.request.method === 'GET') {
          const clone = resp.clone();
          caches.open(CACHE_NAME).then(c => c.put(event.request, clone));
        }
        return resp;
      });
    })
  );
});
