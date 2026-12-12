// Offline support. Built files have content hashes in their names, so once fetched they
// never change: serve them from the cache. Pages are fetched fresh when online, so a new
// version shows up on the next visit; offline, the last copy of that page (or the home page) is used.
const CACHE = 'recast-v2';
const SHARED = 'recast-shared';
const HOME = new URL('./', self.registration.scope).href;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['./', './icon.svg', './manifest.webmanifest'])).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== SHARED).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

// Another app shared files with Recast: keep them for the page, then open it.
async function receiveShare(request) {
  const data = await request.formData();
  const cache = await caches.open(SHARED);
  for (const old of await cache.keys()) await cache.delete(old);
  const files = data.getAll('files').filter((f) => typeof f === 'object' && f.size);
  await Promise.all(files.map((f, i) => cache.put(new URL(`./shared/${i}`, HOME).href, new Response(f, {
    headers: { 'content-type': f.type || 'application/octet-stream', 'x-name': encodeURIComponent(f.name || `shared-${i + 1}`) },
  }))));
  return Response.redirect(`${HOME}?shared=${files.length}`, 303);
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  if (req.method === 'POST' && url.href === new URL('./share', HOME).href) {
    e.respondWith(receiveShare(req).catch(() => Response.redirect(HOME, 303)));
    return;
  }
  if (req.method !== 'GET') return;
  if (req.mode === 'navigate') {
    const key = url.origin + url.pathname;
    e.respondWith(fetch(req).then((res) => {
      if (res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(key, copy));
      }
      return res;
    }).catch(async () => (await caches.match(key)) || (await caches.match(HOME)) || Response.error()));
    return;
  }
  e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => {
    if (res.ok && /\/assets\//.test(url.pathname)) {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(req, copy));
    }
    return res;
  })));
});
