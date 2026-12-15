// ===== Service Worker nur für live.html (Live-Erfassung) =====
// Damit die Live-Seite in der Halle ohne Netz startet, wenn sie vorher einmal geladen wurde.
// Reichweite (scope) ist genau live.html: alle anderen Seiten bleiben ohne Service Worker.
// Netz zuerst: Mit Netz kommt immer der neueste Stand (nach einem Deploy also sofort) und wird nebenbei gespeichert,
// ohne Netz bzw. nach 4 s ohne Antwort die gespeicherte Fassung. Schnittstellen (api/) gehen immer ins Netz und werden
// nie gespeichert; ohne Netz schlagen sie fehl, das fängt die Seite ab (Spiel und Freischaltung liegen im localStorage).
// Ändert sich, was live.html lädt, FILES anpassen (tests/livesw.test.js prüft das).

const CACHE = 'floortag-live-v2';
const FILES = [
  'live.html',
  'manifest.webmanifest',
  'appicons/apple-touch-icon.png',
  'css/fonts.css',
  'css/tokens.css',
  'css/app.css',
  'fonts/barlow-latin-400-normal.woff2',
  'fonts/barlow-latin-500-normal.woff2',
  'fonts/barlow-latin-600-normal.woff2',
  'fonts/barlow-latin-ext-400-normal.woff2',
  'fonts/barlow-latin-ext-500-normal.woff2',
  'fonts/barlow-latin-ext-600-normal.woff2',
  'fonts/barlow-condensed-latin-500-normal.woff2',
  'fonts/barlow-condensed-latin-600-normal.woff2',
  'fonts/barlow-condensed-latin-700-normal.woff2',
  'fonts/barlow-condensed-latin-ext-500-normal.woff2',
  'fonts/barlow-condensed-latin-ext-600-normal.woff2',
  'fonts/barlow-condensed-latin-ext-700-normal.woff2',
  'js/live.js',
  'js/livesync.js',
  'js/livepad.js',
  'js/livestore.js',
  'js/merge.js',
  'js/format.js',
  'js/features.js',
  'js/account.js',
  'js/passkey.js'
];
const TIMEOUT_MS = 4000;

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('floortag-live-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Gespeichert wird unter der Adresse ohne Suche (live.html?spiel=58668 → live.html)
const keyOf = req => {
  const u = new URL(req.url);
  u.search = ''; u.hash = '';
  return u.href;
};

self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin || url.pathname.includes('/api/')) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const res = await Promise.race([
        fetch(req),
        new Promise((_, no) => setTimeout(() => no(new Error('Zeitüberschreitung')), TIMEOUT_MS))
      ]);
      if (res.ok && res.type === 'basic') cache.put(keyOf(req), res.clone());
      return res;
    } catch (err) {
      const hit = await cache.match(keyOf(req));
      if (hit) return hit;
      throw err;
    }
  })());
});
