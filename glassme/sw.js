// Offline support: network first, falling back to the last copy seen.
const CACHE = 'glassme-1';
const FILES = ['./', 'manifest.webmanifest', 'demos/starhopper.jar', 'demos/keylab.jar', 'emulator-core/runtime.jar',
  ...['engine', 'worker', 'machine', 'vm', 'natives', 'gfx', 'classfile', 'jar', 'inflate', 'png', 'audio', 'sequence'].map((n) => `emulator-core/${n}.js`),
  ...['keypad.js', 'cursor.js', 'keycodes.js', 'keypad.css'].map((n) => `keypad-input/${n}`), 'library-storage/db.js', 'library-storage/importer.js',
  'ui-glass/app.js', 'ui-glass/app.css', 'ui-glass/tokens.css', 'ui-glass/icon.svg'];
addEventListener('install', (e) => { skipWaiting(); e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES))); });
addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('glassme-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => clients.claim())));
addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then((r) => { if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); } return r; })
    .catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r ?? Response.error())));
});
