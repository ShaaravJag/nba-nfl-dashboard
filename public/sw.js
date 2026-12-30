// Keeps a whole copy of the app on the device and opens it from there, so it
// starts at once on any connection. Scores are never kept here: /api stays live.
//
// The browser compares this file with the site's by itself each time the app is
// opened. `npm run stamp` changes the two values below whenever an app file
// changes, so a different sw.js means there's a new version to download.
const VERSION = 'bt-8fc5012cd488';
const FILES = {
  '/': '23eb46708a2693e0cc2a2e047f7928967c8511412936631ccd7a000129433060',
  '/app.js': '1a2376bc28cdbf6f1f6235ff57cbdec628b69e8cc3d1589c6a91b440103a6fd1',
  '/config.js': 'dc0c076f917ca0109824c9ba9356f318e0e701571343b39bbbbb11352ac5c650',
  '/fantasy.js': '9afb363985599a938214fef8f0b1a71e01481f4de1e3a2ce0e31d5a093a09891',
  '/feed.js': '8226815e1d69963e934dbbcbad937018b04c35089f8d9adfc8f087885f5f67d7',
  '/fresh.js': '26a76c94a4aafb041b87e34300a79669eae7718cbd0d6510c173e17984c31f27',
  '/home.js': 'b2e2ae083818ffc10fc81d7e2f0c7722c03f16f7e923e09ddb343e2536b19be0',
  '/import-prompt.js': '9789d00d4a5d28ef743e85c2c019e57fc7f1d4ce144dcb05adb33d841ac23ca6',
  '/manifest.json': '32e4b5fb24f917f40bec910df31728506669e7b453321c207a6d3d6ac508dfde',
  '/markets.js': '451f77dca3c54b3b28c42d8d1dab073d0e3ec568650959a09911fffdf520c1bb',
  '/merge.js': 'fee9a39f6eb7707a0d27802d5911b81ff5477663d72203b6b75c878995c9edb0',
  '/saved.js': 'ef4c7732bd06046e77f44c823cd69467609fae0e92a5159cbe836331d51b7b0e',
  '/scores.js': '9bf57e6e37a7685a284f95b0d704d349f757f34ed937eed16fcf724f7ff9c5a2',
  '/styles.css': '96713da8b2556679c256bd534fb7cfe4e544b24eea8573c309e8c99952d1428c',
  '/sync.js': 'b78dec012de8942e299c5fa7d38dc1bbb4e17b1171731699224ceb4e70a3ff81',
  '/ui.js': '16cd34c5d62a6a178707cd675485a6d24e40f7072e2a2c9980113ee42848a26f',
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
