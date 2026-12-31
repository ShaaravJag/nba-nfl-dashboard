// Proves the app opens from its saved copy, never from a mix of versions, and
// that the last scores it shows meanwhile are only ever for looking at. Runs the
// real sw.js in a pretend browser; nothing here uses the network.
import { mock } from 'node:test';
import { readFile, readdir } from 'node:fs/promises';
import { appFiles, stamp } from './stamp.mjs';
import { createSaved, isCurrent, makingRoom, sportsDay } from '../public/saved.js';
import { sportsDay as serverDay } from '../api/_espn.js';
import { createSync } from '../public/sync.js';
import { labelFor } from '../public/fresh.js';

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
  check('So are team logos, and anything that is not a plain request', [await w.open('https://a.espncdn.com/app.js'), await w.open('/', { method: 'POST' })], ['browser', 'browser']);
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

  // Node has no page, so running app.js fails there. A clash of names or a missing
  // import fails sooner, as a SyntaxError, and in a browser leaves a blank screen.
  const problem = await import('../public/app.js').catch((err) => err);
  check('app.js can be read, and finds everything it imports', problem instanceof SyntaxError ? problem.message : 'fine', 'fine');

  const page = String(files['/']);
  const upFront = [...page.matchAll(/<link rel="modulepreload" href="\/([^"]+)"/g)].map((m) => m[1]);
  check('The page lists every script up front, so a first visit fetches them together', upFront.sort(), scripts.sort());

  const name = (map) => stamp(SOURCE, map).match(/VERSION = '(.+)'/)[1];
  check('Changing any one file makes a new version', Object.keys(files).filter((p) => name({ ...files, [p]: `${files[p]} ` }) === name(files)), []);
  check('Stamping twice changes nothing', stamp(stamp(SOURCE, files), files) === stamp(SOURCE, files), true);
}

// --------------------------------------------------------------- saved scores

/** localStorage with room for `limit` characters. */
function createStorage(limit = Infinity) {
  const items = new Map();
  const size = () => [...items].reduce((n, [k, v]) => n + k.length + v.length, 0);
  return {
    items,
    getItem: (k) => items.get(k) ?? null,
    removeItem: (k) => void items.delete(k),
    setItem(k, v) {
      if (size() - (items.has(k) ? k.length + items.get(k).length : 0) + k.length + v.length > limit) throw new Error('QuotaExceededError');
      items.set(k, String(v));
    },
  };
}
const MIN = 60 * 1000;
const at = (text) => Date.parse(text);
const NOON = at('2026-12-30T12:00:00-05:00');
const GAME = { id: '1', state: 'in', home: { score: 70 }, away: { score: 66 }, players: {} };
const board = (sport, extra = {}) => ({ sport, games: [{ id: '1', state: 'in' }], today: '20261230', ...extra });
/** The app closed at `then` having shown these, and opened again at `now`. */
function reopen(then, now, { storage = createStorage() } = {}) {
  const before = createSaved({ storage, now: () => then });
  before.keepGames({ 1: GAME }, { 1: then });
  before.keepBoard(board('nba'), then);
  before.keepBoard(board('nfl'), then);
  return createSaved({ storage, now: () => now });
}
{
  const saved = reopen(NOON, NOON + 25 * MIN);
  const { games, gameAt } = saved.games();
  check('Reopening gives back the last scores of open bets', games, { 1: GAME });
  check('... with the time they arrived, so the label shows their real age', labelFor([{ at: gameAt[1], live: true }], NOON + 25 * MIN), { is: 'old', text: '25 min old' });
  check('Reopening gives back each sport its own board, with its time', ['nba', 'nfl'].map((s) => [saved.board(s).data.sport, saved.board(s).at === NOON]), [['nba', true], ['nfl', true]]);
  check('Nothing saved means nothing to show', [createSaved({ storage: createStorage() }).games(), createSaved({ storage: createStorage() }).board('nba')], [{ games: {}, gameAt: {} }, null]);
}
{
  const late = at('2026-12-31T01:30:00-05:00');
  check("At 5:59am Eastern, last night's board still shows", reopen(late, at('2026-12-31T05:59:00-05:00')).board('nba')?.at, late);
  check('... at 6:00am it does not', reopen(late, at('2026-12-31T06:00:00-05:00')).board('nba'), null);
  check("... but an open bet keeps its last scores, however old", Object.keys(reopen(late, late + 3 * 24 * 60 * MIN).games().games), ['1']);
  check("Yesterday's board does not show at the same time today", reopen(NOON, NOON + 24 * 60 * MIN).board('nfl'), null);

  // The way the server has always worked it out, which not every browser can do.
  const before = (now) => {
    const et = new Date(now.toLocaleString('en-US', { timeZone: 'America/New_York' }));
    if (et.getHours() < 6) et.setDate(et.getDate() - 1);
    return `${et.getFullYear()}${String(et.getMonth() + 1).padStart(2, '0')}${String(et.getDate()).padStart(2, '0')}`;
  };
  const hours = Array.from({ length: 366 * 24 }, (_, h) => new Date(at('2026-08-01T00:30:00Z') + h * 60 * MIN));
  check('The sports day is the same as before for every hour of a year', hours.filter((t) => sportsDay(t) !== before(t)).length, 0);
  check('The app and the server share one rule', serverDay === sportsDay, true);
}
{
  const nba = (date, today = '20261230') => ({ sport: 'nba', date, today });
  check("Today's NBA board is the current one, and another day's isn't", [isCurrent(nba('20261230')), isCurrent(nba('20261229'))], [true, false]);
  check('... nor is one left open past 6am', isCurrent(nba('20261230', '20261231')), false);
  const nfl = (number, today = '20261230', seasonType = 2) => ({ sport: 'nfl', today, week: { number, seasonType } });
  check('The NFL week a plain request returned is the current one, and another isn\'t', [isCurrent(nfl(17), nfl(17)), isCurrent(nfl(16), nfl(17))], [true, false]);
  check('... nor is the same week of the playoffs', isCurrent(nfl(1, '20261230', 3), nfl(1)), false);
  check('... nor one left open since another day, when the week may have changed', isCurrent(nfl(17, '20261231'), nfl(17)), false);
  check('... nor any week, before a plain request has been answered', isCurrent(nfl(17), null), false);
}
{
  const saved = reopen(NOON, NOON - 5 * MIN);
  check('Scores dated in the future are ignored', [saved.games(), saved.board('nba')], [{ games: {}, gameAt: {} }, null]);
  for (const [what, text] of [['cut off', '{"games":{"1":{"sta'], ['not scores', '"hello"'], ['empty', 'null'], ['missing their time', JSON.stringify({ games: { 1: GAME }, data: board('nba') })], ['missing a time that makes sense', JSON.stringify({ at: null, games: { 1: GAME }, gameAt: { 1: null }, data: board('nba') })], ['missing their games', JSON.stringify({ at: NOON, gameAt: { 1: NOON }, data: {} })], ['the wrong shape', JSON.stringify({ at: NOON, games: { 1: 'x' }, gameAt: { 1: NOON }, data: { sport: 'nba', games: 'x' } })], ['missing a game', JSON.stringify({ at: NOON, games: { 1: null }, gameAt: { 1: NOON }, data: { sport: 'nba', games: [null] } })]]) {
    const storage = createStorage();
    reopen(NOON, NOON, { storage });
    for (const key of storage.items.keys()) storage.items.set(key, text);
    const damaged = createSaved({ storage, now: () => NOON });
    check(`Saved scores that are ${what} are ignored`, [damaged.games(), damaged.board('nba')], [{ games: {}, gameAt: {} }, null]);
  }
  const blocked = createSaved({ storage: { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); }, removeItem() { throw new Error('blocked'); } } });
  blocked.keepGames({ 1: GAME }, { 1: NOON });
  check('A browser that stores nothing just has no saved scores', [blocked.games(), blocked.board('nba')], [{ games: {}, gameAt: {} }, null]);
}
{
  const saved = reopen(NOON, NOON + MIN);
  const games = { ...saved.games().games, 2: { ...GAME, id: '2' } };
  check('A game counts as saved until a newer answer arrives', [saved.isOnlySaved('1'), saved.isOnlySaved('2')], [true, false]);
  check('... so it cannot settle a bet', Object.keys(saved.settleable(games)), ['2']);
  saved.arrived(['1']);
  check('... and then it can', [saved.isOnlySaved('1'), Object.keys(saved.settleable(games))], [false, ['1', '2']]);
}
{
  const bets = [{ id: 'b1', legs: [{ id: 'l1' }], placedAt: 1, stake: 5, note: 'x'.repeat(150) }];
  const storage = createStorage(900);
  storage.setItem('bt.sync.code', 'x'.repeat(12));
  reopen(NOON, NOON, { storage });
  const scoresKept = [...storage.items.keys()].filter((k) => k.startsWith('bt.saved.')).length;
  storage.setItem('filler', 'x'.repeat(900 - [...storage.items].reduce((n, [k, v]) => n + k.length + v.length, 0) - 6));
  const sync = createSync({ getLocal: () => ({ bets, pins: {} }), onMerge() {}, storage: makingRoom(storage), request: () => new Promise(() => {}) });
  sync.changed();
  check('With storage full, a new bet is still saved', [scoresKept > 0, JSON.parse(storage.getItem('bt.bets.v2'))?.[0]?.id], [true, 'b1']);
  check('... by deleting the saved scores, and nothing else', [...storage.items.keys()].sort(), ['bt.bets.v2', 'bt.pins.v1', 'bt.sync.code', 'filler']);

  let error = '';
  try { makingRoom(createStorage(10)).setItem('bt.bets.v2', 'x'.repeat(50)); } catch (err) { error = err.message; }
  check('If even that makes no room, saving fails as it did before', error, 'QuotaExceededError');
  const tight = createStorage(100);
  createSaved({ storage: tight, now: () => NOON }).keepGames({ 1: { ...GAME, note: 'x'.repeat(200) } }, { 1: NOON });
  check('Scores that do not fit are not kept', tight.items.size, 0);
}

console.log(`\n${failures === 0 ? 'All checks passed.' : `${failures} FAILED`}\n`);
process.exit(failures === 0 ? 0 : 1);
