// Proves the app opens from its saved copy, and never from a mix of versions.
// Runs the real sw.js in a pretend browser; nothing here uses the network.
import { mock } from 'node:test';
import { readFile, readdir } from 'node:fs/promises';
import { appFiles, stamp } from './stamp.mjs';

let failures = 0;
function check(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `\n        expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`}`);
}

mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.parse('2026-12-30T20:00:00Z') });
AbortSignal.timeout = (ms) => { const c = new AbortController(); setTimeout(() => c.abort(new Error('timed out')), ms); return c.signal; };
const settle = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r)); };
async function pass(seconds) {
  for (let i = 0; i < seconds; i++) { mock.timers.tick(1000); await settle(); }
}
function watch(promise) {
  const seen = { is: 'waiting' };
  promise.then((v) => { seen.is = v ?? 'done'; }, () => { seen.is = 'gave up'; });
  return seen;
}

const SOURCE = await readFile(new URL('../public/sw.js', import.meta.url), 'utf8');

// ---------------------------------------------------------- a pretend browser

/** The site as deployed: { path: text }. trouble maps a path to 'hang', 'fail', 404 or other text. */
function createSite(files) {
  const site = { files, trouble: {}, asked: [] };
  site.fetch = (request, { signal, redirect } = {}) => new Promise((resolve, reject) => {
    const path = new URL(request.url ?? request, 'https://app.test').pathname;
    site.asked.push(path);
    const trouble = site.trouble[path] ?? site.trouble.all;
    if (trouble === 'hang') return void signal?.addEventListener('abort', () => reject(signal.reason));
    if (trouble === 'fail') return reject(new TypeError('Failed to fetch'));
    if (trouble === 'redirect' && redirect === 'error') return reject(new TypeError('redirected'));
    if (trouble === 404) return resolve(new Response(site.files[path], { status: 404 }));
    resolve(new Response(trouble && trouble !== 'redirect' ? trouble : site.files[path]));
  });
  return site;
}

/** One device's saved files, kept across workers as a browser's are. */
function createDevice(host = 'app.test') {
  const saved = new Map();
  const caches = {
    keys: async () => [...saved.keys()],
    delete: async (name) => saved.delete(name),
    open: async (name) => {
      if (!saved.has(name)) saved.set(name, new Map());
      const files = saved.get(name);
      return { put: async (key, res) => void files.set(key, res.clone()), match: async (key) => files.get(key)?.clone() };
    },
  };
  /** A worker running this sw.js, as the browser would start it. */
  function worker(source, site) {
    const on = {};
    const self = { location: { hostname: host, origin: `https://${host}` }, skipped: false, skipWaiting() { self.skipped = true; }, addEventListener: (type, fn) => { on[type] = fn; } };
    new Function('self', 'caches', 'fetch', source)(self, caches, site.fetch);
    const run = async (type, event = {}) => { let work; on[type]?.({ ...event, waitUntil: (p) => { work = p; } }); await work; };
    return {
      self,
      install: () => run('install'),
      activate: () => run('activate'),
      message: (data, from) => run('message', { data, source: { id: from } }),
      /** Starts opening the page in a new window. The browser won't switch versions until this finishes. */
      startWindow(id) {
        let work = Promise.resolve();
        on.fetch({ request: { url: `https://${host}/`, method: 'GET', mode: 'navigate' }, resultingClientId: id, respondWith() {}, waitUntil: (p) => { work = p; } });
        return watch(work);
      },
      /** What the page gets: the file's text, or 'browser' if sw.js leaves the request alone. */
      async open(url, { method = 'GET' } = {}) {
        let answer = null;
        on.fetch({ request: { url: new URL(url, `https://${host}`).href, method }, respondWith: (p) => { answer = p; } });
        return answer ? (await answer).text() : 'browser';
      },
    };
  }
  return { worker, saved };
}

const version = (name) => ({ '/': `page ${name} <script src="/app.js"></script>`, '/app.js': `app ${name}`, '/ui.js': `ui ${name}`, '/styles.css': `styles ${name}` });
const paths = Object.keys(version(''));
const everyFile = async (worker) => Object.fromEntries(await Promise.all(paths.map(async (p) => [p, await worker.open(p)])));

/** A device that has opened version 1, with version 2 deployed. */
async function deviceOnV1() {
  const device = createDevice();
  const old = device.worker(stamp(SOURCE, version(1)), createSite(version(1)));
  await old.install(); await old.activate();
  const site = createSite(version(2));
  return { device, old, site, next: device.worker(stamp(SOURCE, version(2)), site) };
}

// ------------------------------------------------ opening from the saved copy
{
  const device = createDevice();
  const site = createSite(version(1));
  const w = device.worker(stamp(SOURCE, version(1)), site);
  await w.install(); await w.activate();
  check('A first visit saves every file', [...device.saved.values()].map((files) => [...files.keys()].sort()), [[...paths].sort()]);

  site.trouble.all = 'hang'; site.asked.length = 0;
  check('With no answer from the network, every file comes from the saved copy', await everyFile(w), version(1));
  check('... without asking the network at all', site.asked, []);
  check('... including the page when its address has something extra', await w.open('/?source=homescreen'), version(1)['/']);

  check('Scores are left to the browser', [await w.open('/api/live?nba=1'), await w.open('/api/scores?sport=nba')], ['browser', 'browser']);
  check('So are team logos, and anything that is not a plain request', [await w.open('https://a.espncdn.com/x.png'), await w.open('/', { method: 'POST' })], ['browser', 'browser']);
  check('No score is ever saved', [...device.saved.values()].flatMap((files) => [...files.keys()]).filter((k) => k.includes('api')), []);

  device.saved.clear(); site.trouble = {};
  check('If the browser threw the saved copy away, the app still opens', await w.open('/app.js'), 'app 1');
}
{
  const device = createDevice('localhost');
  const w = device.worker(stamp(SOURCE, version(1)), createSite(version(1)));
  await w.install(); await w.activate();
  check('On localhost every file comes straight from disk', await everyFile(w), Object.fromEntries(paths.map((p) => [p, 'browser'])));
}

// ------------------------------------------------------- downloading a version
for (const [what, trouble] of [['fails', 'fail'], ['is missing', 404], ['is still the old one', 'ui 1'], ['is sent somewhere else', 'redirect']]) {
  const { device, old, site, next } = await deviceOnV1();
  site.trouble['/ui.js'] = trouble;
  const result = watch(next.install()); await settle();
  check(`A new version is refused if one file ${what}`, result.is, 'gave up');
  check('... and the old one keeps working, whole', await everyFile(old), version(1));
  site.trouble = {};
  const again = device.worker(stamp(SOURCE, version(2)), site);
  await again.install(); await again.activate();
  check('... until a later try gets everything', await everyFile(again), version(2));
}
{
  const { old, site, next } = await deviceOnV1();
  site.trouble['/ui.js'] = 'hang';
  const result = watch(next.install());
  await pass(29);
  check('A slow file gets half a minute', result.is, 'waiting');
  await pass(2);
  check('... then the new version is given up on', result.is, 'gave up');
  check('... and the old one keeps working, whole', await everyFile(old), version(1));
}
{
  const { device, old, next } = await deviceOnV1();
  await next.install();
  check('A new version that has arrived waits instead of taking over', next.self.skipped, false);
  check('... and the page that is open only gets files from its own version', await everyFile(old), version(1));
  await next.message('something else');
  check('... until the app says it is a good moment', [next.self.skipped, (await next.message('switch'), next.self.skipped)], [false, true]);
  await next.activate();
  check('Once in use, every file is from the new version', await everyFile(next), version(2));
  check('... and the old copy is gone', device.saved.size, 1);
}

{
  const { old } = await deviceOnV1();
  const [first, second] = [old.startWindow('a'), old.startWindow('b')];
  await pass(1);
  check('Versions cannot switch while a window is loading', [first.is, second.is], ['waiting', 'waiting']);
  await old.message('loaded', 'a'); await settle();
  check('... until that window has all its files', [first.is, second.is], ['done', 'waiting']);
  await pass(10);
  check('... or 10 seconds pass, if it was closed or never finished', second.is, 'done');
}

// ------------------------------------------------------------------- the stamp
{
  const files = await appFiles();
  check('sw.js is stamped for the files as they are now (if not: npm run stamp)', stamp(SOURCE, files) === SOURCE, true);
  const scripts = (await readdir(new URL('../public/', import.meta.url))).filter((f) => f.endsWith('.js') && f !== 'sw.js');
  check('Every script in public/ is on the list', scripts.filter((f) => !SOURCE.includes(`'/${f}': '`)), []);
  check('So are the page, its styles and the manifest', ['/', '/styles.css', '/manifest.json'].filter((p) => !SOURCE.includes(`'${p}': '`)), []);

  const page = String(files['/']);
  const upFront = [...page.matchAll(/<link rel="modulepreload" href="\/([^"]+)"/g)].map((m) => m[1]);
  check('The page lists every script up front, so a first visit fetches them together', upFront.sort(), scripts.sort());

  const name = (map) => stamp(SOURCE, map).match(/VERSION = '(.+)'/)[1];
  check('Changing any one file makes a new version', Object.keys(files).filter((p) => name({ ...files, [p]: `${files[p]} ` }) === name(files)), []);
  check('Stamping twice changes nothing', stamp(stamp(SOURCE, files), files) === stamp(SOURCE, files), true);
}

console.log(`\n${failures === 0 ? 'All checks passed.' : `${failures} FAILED`}\n`);
process.exit(failures === 0 ? 0 : 1);
