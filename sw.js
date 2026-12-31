// ---------------------------------------------------------------
// sw.js : the "service worker". It keeps a copy of the app on the
// device so it opens without internet, and it receives pictures
// sent from Android's Share menu.
// After changing any file of the app, raise the number in
// version.js by one so your devices fetch the new files.
// ---------------------------------------------------------------
importScripts('version.js');
const CACHE = 'picture-atlas-app-' + APP_VERSION;
const FILES = ['./', 'index.html', 'style.css', 'version.js', 'icons.js', 'symbols.js', 'clipping.js', 'logic.js', 'formula.js', 'store.js', 'worlds.js', 'upgrade.js', 'map.js', 'sync.js', 'db.js', 'notes.js', 'app.js', 'guide.html', 'manifest.webmanifest',
  'vendor/fflate.js', 'vendor/figtree-latin-wght-normal.woff2', 'vendor/figtree-latin-ext-wght-normal.woff2', 'vendor/fraunces-latin-600-italic.woff2', 'vendor/fraunces-latin-ext-600-italic.woff2',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png'];

addEventListener('install', e => {
  skipWaiting();
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))));
});
addEventListener('activate', e => e.waitUntil((async () => {
  // only this app's old copies: Time tree may live on the same address
  for (const k of await caches.keys()) if (k.startsWith('picture-atlas-app-') && k !== CACHE) await caches.delete(k);
  await clients.claim();
})()));

addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (u.origin !== location.origin) return; // GitHub calls go straight through
  if (e.request.method === 'POST' && u.pathname.endsWith('/share')) return e.respondWith(received(e.request));
  if (e.request.method !== 'GET') return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE), hit = await c.match(e.request, { ignoreSearch: true });
    return hit || fetch(e.request).catch(() => e.request.mode === 'navigate' ? c.match('index.html') : Response.error());
  })());
});

async function received(req) {
  let n = 0, link = '';
  try {
    const form = await req.formData(), files = form.getAll('pictures').filter(f => f instanceof File && f.size);
    if (!files.length) link = [form.get('url'), form.get('text')].filter(t => typeof t === 'string' && /https?:/i.test(t)).join(' ').slice(0, 2000);
    const db = await new Promise((ok, no) => {
      const q = indexedDB.open('picture-atlas', 1);
      q.onupgradeneeded = () => { // same shelves as in store.js
        q.result.createObjectStore('objs', { keyPath: 'id' }); q.result.createObjectStore('img', { keyPath: 'id' });
        q.result.createObjectStore('shared', { autoIncrement: true }); q.result.createObjectStore('meta');
      };
      q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error);
    });
    await new Promise((ok, no) => { const tx = db.transaction('shared', 'readwrite'); for (const f of files) tx.objectStore('shared').add(f); tx.oncomplete = ok; tx.onerror = no; });
    db.close(); n = files.length;
  } catch (_) { }
  return Response.redirect('./?shared=' + n + (link ? '&link=' + encodeURIComponent(link) : '') + '#map', 303);
}
