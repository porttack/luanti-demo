// Two jobs, for everything the page loads from its own folder.
//
// 1. The game needs a "cross-origin isolated" page, which takes two response headers. GitHub Pages
//    cannot send them, so they are added here.
// 2. The engine and the game are big and change only when the demo is rebuilt. They are kept in the
//    browser after the first visit. VERSION is a fingerprint of those files (build-site.sh sets it),
//    so a rebuilt demo gets a new store and the old one is thrown away.
const VERSION = '648ed4e57e39';
const BIG = '/6004c9e77533/'; // the folder with the engine and the packs
const PREFIX = 'luanti-demo-'; // other projects may share this address, so touch only our own
const STORE = PREFIX + VERSION;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const name of await caches.keys()) if (name.startsWith(PREFIX) && name !== STORE) await caches.delete(name);
  await self.clients.claim();
})()));

function isolated(res) {
  if (res.type === 'opaqueredirect' || res.status === 0) return res;
  const headers = new Headers(res.headers);
  headers.set('Cross-Origin-Opener-Policy', 'same-origin');
  headers.set('Cross-Origin-Embedder-Policy', 'require-corp');
  headers.set('Cross-Origin-Resource-Policy', 'same-origin');
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

async function kept(e) {
  let store = null;
  try {
    store = await caches.open(STORE);
    const had = await store.match(e.request);
    if (had) return had;
  } catch (err) { /* no storage: just fetch */ }
  // no-cache: ask the server, so an old copy in the browser's own cache is not kept as the new one.
  const res = await fetch(e.request, { cache: 'no-cache' });
  // If it does not fit, or the download breaks off, nothing is kept and the next visit fetches it again.
  if (store && res.status === 200) e.waitUntil(store.put(e.request, res.clone()).catch(() => {}));
  return res;
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (req.cache === 'only-if-cached' && req.mode !== 'same-origin') return;
  const big = req.method === 'GET' && !req.headers.has('range') && url.pathname.startsWith(new URL('.' + BIG, self.registration.scope).pathname);
  e.respondWith((big ? kept(e) : fetch(req)).then(isolated));
});
