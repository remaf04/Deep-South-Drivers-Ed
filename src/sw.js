// Offline copy of the game. vite.config.js fills in VERSION, FILES and MODELS at build time.
const VERSION = '__VERSION__';
const FILES = ['__FILES__'];
const MODELS = { __MODELS__: '' }; // car models and recordings, and what tells one version of each from the next
const PREFIX = 'drivers-ed-';
const CACHE = PREFIX + VERSION;
const GARAGE = `${PREFIX}models`; // these are large: each is kept once its car has been driven, also when the game changes
const inGarage = (path) => new URL(`${path}?${MODELS[path]}`, self.registration.scope).href;

// All or nothing: a new version is only taken once every file of it has arrived.
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((names) => Promise.all(names.filter((n) => n.startsWith(PREFIX) && n !== CACHE && n !== GARAGE).map((n) => caches.delete(n))))
    .then(() => caches.open(GARAGE))
    .then(async (garage) => {
      const current = Object.keys(MODELS).map(inGarage);
      for (const { url } of await garage.keys()) if (!current.includes(url)) await garage.delete(url);
    })
    .then(() => self.clients.claim()));
});

self.addEventListener('message', (e) => { if (e.data === 'update') self.skipWaiting(); });

async function model(path, request) {
  const garage = await caches.open(GARAGE);
  const kept = await garage.match(inGarage(path));
  if (kept) return kept;
  const answer = await fetch(request);
  if (answer.ok) await garage.put(inGarage(path), answer.clone()).catch(() => {}); // no room: it is fetched again next time
  return answer;
}

self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return;
  const path = `./${request.url.slice(self.registration.scope.length)}`;
  if (path in MODELS) { e.respondWith(model(path, request)); return; }
  const wanted = request.mode === 'navigate' ? './' : request;
  e.respondWith(caches.open(CACHE).then((c) => c.match(wanted, { ignoreSearch: true, ignoreVary: true })).then((hit) => hit ?? fetch(request)));
});
