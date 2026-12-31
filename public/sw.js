// Keeps a whole copy of the app on the device and opens it from there, so it
// starts at once on any connection. Scores are never kept here: /api stays live.
//
// The browser compares this file with the site's by itself each time the app is
// opened. `npm run stamp` changes the two values below whenever an app file
// changes, so a different sw.js means there's a new version to download.
const VERSION = 'bt-d011817b95b8';
const FILES = {
  '/': '062d176e327048d6d9761a7af743051f10fd431da9e3f80c1ecb47ec14f49fbf',
  '/app.js': '138f368eda102508e3daf630a8c6fb7ea42472fb6981b78106c89616211fca54',
  '/config.js': 'dc0c076f917ca0109824c9ba9356f318e0e701571343b39bbbbb11352ac5c650',
  '/fantasy.js': '9afb363985599a938214fef8f0b1a71e01481f4de1e3a2ce0e31d5a093a09891',
  '/feed.js': '8226815e1d69963e934dbbcbad937018b04c35089f8d9adfc8f087885f5f67d7',
  '/fresh.js': '26a76c94a4aafb041b87e34300a79669eae7718cbd0d6510c173e17984c31f27',
  '/home.js': '4a3d23b7a2ad9b981e73747a3d711cb0da8b36c160a83e5b0d9587bfda0308bf',
  '/import-prompt.js': '9789d00d4a5d28ef743e85c2c019e57fc7f1d4ce144dcb05adb33d841ac23ca6',
  '/manifest.json': 'f94b93f9870a43c06b28c6b2528ae3f7afbd9ff7d93b3497d19bfd7535e7db53',
  '/markets.js': 'dee3aa133d679210027e13f8406c1c3c238df8d6fc33a27286e096f1b2f609e8',
  '/merge.js': 'fee9a39f6eb7707a0d27802d5911b81ff5477663d72203b6b75c878995c9edb0',
  '/saved.js': 'ef4c7732bd06046e77f44c823cd69467609fae0e92a5159cbe836331d51b7b0e',
  '/scores.js': 'bb88d2f230de3e714b42423f8d540004804a8f1dea3ffb61d781bf771b605d15',
  '/styles.css': 'eb9e295397985f913f8faef08535cee721f07478dd82e37eaffaf6b939002ccf',
  '/sync.js': 'b78dec012de8942e299c5fa7d38dc1bbb4e17b1171731699224ceb4e70a3ff81',
  '/teams.js': '67649e5e5ef91840d1707bc93e5d7042b0466190c17bb3b316749da5da298b93',
  '/ui.js': 'd9f7a551d395985b46424b097d004f88a6916fb2cb80991be9b24bb7e673c87e',
};

const LIMIT_MS = 30000;   // for each file, so one that never arrives can't hold up the next try

/** Fetches one file, and refuses it unless it's exactly the one this version was made with. */
async function download([path, fingerprint]) {
  const res = await fetch(path, { cache: 'no-cache', redirect: 'error', signal: AbortSignal.timeout(LIMIT_MS) });
  const hash = await crypto.subtle.digest('SHA-256', await res.clone().arrayBuffer());
  const got = [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
  if (!res.ok || got !== fingerprint) throw new Error(`${path} isn't from this version`);
  return [path, res];
}

// All or nothing: nothing is saved until every file has arrived and matches. If
// this fails, the version already here stays in use and the browser tries again.
self.addEventListener('install', (e) => e.waitUntil((async () => {
  const files = await Promise.all(Object.entries(FILES).map(download));
  const copy = await caches.open(VERSION);
  await Promise.all(files.map(([path, res]) => copy.put(path, res)));
})()));

// Windows still loading, and how to say each has finished. The browser won't put
// another version in charge while this one has work to do, so counting a loading
// window as work is what stops it getting some files from each.
const loading = new Map();
const LOADING_MS = 10000;   // for a window that was closed, or never finished
const untilLoaded = (id) => new Promise((done) => {
  loading.set(id, done);
  setTimeout(done, LOADING_MS);
});

// Both come from app.js. A new version waits until the app says nobody would notice.
self.addEventListener('message', (e) => {
  if (e.data === 'switch') self.skipWaiting();
  if (e.data === 'loaded') { loading.get(e.source.id)?.(); loading.delete(e.source.id); }
});

// Runs when this version takes over.
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const name of await caches.keys()) if (name !== VERSION) await caches.delete(name);
})()));

self.addEventListener('fetch', (e) => {
  const { hostname, origin } = self.location;
  if (hostname === 'localhost') return;   // `npm run dev` always shows the files on disk
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== origin || !Object.hasOwn(FILES, url.pathname)) return;
  if (e.request.mode === 'navigate') e.waitUntil(untilLoaded(e.resultingClientId));
  e.respondWith((async () => {
    const copy = await caches.open(VERSION);
    return (await copy.match(url.pathname)) || fetch(e.request);
  })());
});
