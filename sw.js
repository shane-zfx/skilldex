// Keeps a copy of the site in the browser so that a return visit opens at once, without waiting for the network.
//
//   versioned files (styles.css?v=…, app.js?v=…) and vendor/   served from the copy; they never change under one address
//   everything else on this site (the page, the data, images)  served from the copy at once, and refreshed behind the
//                                                              scenes, so the next visit has the newer one
//   other sites (fonts, avatars)                               left to the browser
//
// A reader therefore sees data and pages as of their previous visit, and the current ones on the visit after.
// To throw every copy away, change CACHE.
const CACHE = 'skilldex-1';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((names) => Promise.all(names.filter((n) => n !== CACHE).map((n) => caches.delete(n)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  const request = event.request, url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  const fixed = url.searchParams.has('v') || url.pathname.includes('/vendor/');
  event.respondWith(caches.open(CACHE).then(async (cache) => {
    // A page is one page whatever its query says (?q=…, ?lang=…), so it is kept once.
    const key = request.mode === 'navigate' ? url.origin + url.pathname : request;
    const kept = await cache.match(key);
    if (kept && fixed) return kept;
    const fresh = fetch(request).then((response) => {
      if (response.ok) cache.put(key, response.clone());
      return response;
    });
    if (!kept) return fresh;
    event.waitUntil(fresh.catch(() => {})); // offline or failing: the copy is still what was served
    return kept;
  }));
});
