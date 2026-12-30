// Proves requests can't freeze the app and old scores are never passed off as
// current. The clock and every answer are simulated; nothing here uses the network.
import { mock } from 'node:test';
import { createRequests, createLoop, labelFor, isOld, ageText, refreshMessage } from '../public/fresh.js';
import liveApi from '../api/live.js';
import scoresApi from '../api/scores.js';
import boxApi from '../api/box.js';
import slateApi from '../api/slate.js';
import fantasyApi from '../api/fantasy.js';

let failures = 0;
function check(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `\n        expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`}`);
}

mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.parse('2026-12-29T20:00:00Z') });
// The API's time limits come from here, so they run on the fake clock too.
AbortSignal.timeout = (ms) => { const c = new AbortController(); setTimeout(() => c.abort(new Error('timed out')), ms); return c.signal; };
const settle = async () => { for (let i = 0; i < 3; i++) await new Promise((r) => setImmediate(r)); };
// Second by second, so work started along the way gets its turn.
async function pass(seconds) {
  for (let i = 0; i < seconds; i++) { mock.timers.tick(1000); await settle(); }
}
// What became of a promise: 'waiting', its value, or 'gave up'.
function watch(promise) {
  const seen = { is: 'waiting' };
  promise.then((v) => { seen.is = v; }, (err) => { seen.is = err.status ? `error ${err.status}` : 'gave up'; });
  return seen;
}

// A server that answers, fails, never answers, or starts to and then stalls.
function fakeServer() {
  const server = { mode: 'ok', calls: [] };
  const cutOff = (signal) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('aborted'))));
  server.request = async (url, { signal } = {}) => {
    const { mode } = server;
    server.calls.push(url);
    if (mode === 'silent') return cutOff(signal);
    if (mode === 'fail') return { ok: false, status: 502, json: async () => ({}) };
    return { ok: true, status: 200, json: () => (mode === 'stalls' ? cutOff(signal) : Promise.resolve({ url })) };
  };
  return server;
}

console.log('\nRequests: nothing waits forever');
for (const [mode, what] of [['silent', 'never answers'], ['stalls', 'stalls partway']]) {
  const server = fakeServer();
  const get = createRequests({ request: server.request });
  server.mode = mode;
  const stuck = watch(get('bets', '/1'));
  await pass(9);
  const at9 = stuck.is;
  await pass(1);
  server.mode = 'ok';
  const next = watch(get('bets', '/2'));
  await settle();
  check(`a request that ${what} is dropped after 10 seconds, and the next one works`, [at9, stuck.is, next.is], ['waiting', 'gave up', { url: '/2' }]);
}
{
  const server = fakeServer();
  const get = createRequests({ request: server.request });
  server.mode = 'fail';
  const failed = watch(get('bets', '/1'));
  await settle();
  check('an error answer is a failure, with its status', failed.is, 'error 502');
}

console.log('\nRequests: a newer one replaces one still waiting');
{
  const server = fakeServer();
  const get = createRequests({ request: server.request });
  server.mode = 'silent';
  const old = watch(get('bets', '/old'));
  const other = watch(get('scores', '/other'));
  await pass(2);
  server.mode = 'ok';
  const fresh = watch(get('bets', '/new'));
  await settle();
  check('it goes out at once, and the old one is neither a success nor a failure', [server.calls, fresh.is, old.is], [['/old', '/other', '/new'], { url: '/new' }, null]);
  check('a different kind of request is left alone', other.is, 'waiting');
}
{
  // An answer already on its way in when it was replaced.
  const answers = {};
  const get = createRequests({ request: (url) => new Promise((r) => { answers[url] = () => r({ ok: true, status: 200, json: async () => ({ url }) }); }) });
  const old = watch(get('bets', '/old'));
  const fresh = watch(get('bets', '/new'));
  answers['/new'](); await settle();
  answers['/old'](); await settle();
  check('a late answer to the old one is ignored', [fresh.is, old.is], [{ url: '/new' }, null]);
}

console.log('\nUpdate loops: exactly one keeps running');
// A loop like the app's: ask every 3 seconds.
function appLoop() {
  const server = fakeServer();
  const get = createRequests({ request: server.request });
  const loop = createLoop(() => get('bets', '/live').then((d) => d && true, () => false), () => 3000);
  const countIn = async (seconds) => { const before = server.calls.length; await pass(seconds); return server.calls.length - before; };
  return { server, loop, countIn };
}
{
  const { loop, countIn } = appLoop();
  loop.start(); await settle();
  const usual = await countIn(30);
  for (let i = 0; i < 5; i++) loop.start();
  await settle();
  check('starting it five times in a row still leaves one', [usual, await countIn(30)], [10, 10]);
}
{
  const { server, loop, countIn } = appLoop();
  server.mode = 'silent';
  for (let i = 0; i < 3; i++) { loop.start(); await pass(1); }
  server.mode = 'ok';
  loop.start(); await settle();
  check('...also when each start replaced a stuck request', await countIn(30), 10);
}
{
  const { server, loop, countIn } = appLoop();
  server.mode = 'silent';
  loop.start(); await settle();
  await pass(5);
  server.mode = 'ok';
  check('a stuck request holds it up for 10 seconds, not forever', [await countIn(5), await countIn(9)], [0, 3]);
}
{
  const { server, loop, countIn } = appLoop();
  const worked = watch(loop.start()); await settle();
  server.mode = 'fail';
  const failed = watch(loop.start()); await settle();
  check('starting it reports whether that update worked', [worked.is, failed.is], [true, false]);
  check('...and a failure doesn\'t stop it', await countIn(30), 10);
}
{
  const { server, loop, countIn } = appLoop();
  loop.start(); await settle();
  loop.stop();
  const stopped = await countIn(30);
  server.mode = 'silent';
  loop.start(); await settle();
  loop.stop();
  check('stopping it holds, even with a request still out', [stopped, await countIn(30)], [0, 0]);
}
{
  let runs = 0;
  process.on('unhandledRejection', () => {});
  const loop = createLoop(async () => { runs++; throw new Error('a drawing bug'); }, () => 1000);
  loop.start(); await settle();
  await pass(3);
  check('an error in the work doesn\'t stop it either', runs, 4);
}
{
  let runs = 0;
  let wait = 1000;
  const loop = createLoop(async () => { runs++; }, () => wait);
  loop.start(); await settle();
  await pass(2);
  wait = null;
  await pass(10);
  check('no delay means stop', runs, 4);
}

console.log('\nThe label: is what\'s on screen current?');
{
  const SEC = 1000, MIN = 60 * SEC, HOUR = 60 * MIN;
  const now = Date.now();
  const live = (age) => ({ at: now - age, live: true });
  const upcoming = (age) => ({ at: now - age });
  const final = (age) => ({ at: now - age, final: true });
  const cases = [
    ['a live game that just updated', [live(2 * SEC)], ['live', 'Live']],
    ['a live game just before 30 seconds', [live(30 * SEC - 1)], ['live', 'Live']],
    ['a live game at 30 seconds', [live(30 * SEC)], ['old', '30 sec old']],
    ['nothing in progress, just updated', [upcoming(2 * SEC)], ['current', 'Up to date']],
    ['nothing in progress, just before 3 minutes', [upcoming(3 * MIN - 1)], ['current', 'Up to date']],
    ['nothing in progress, at 3 minutes', [upcoming(3 * MIN)], ['old', '3 min old']],
    ['every game final, a day ago', [final(24 * HOUR)], ['current', 'Up to date']],
    ['nothing loaded, or a screen with no scores', [], ['', '']],
    ['several games: the oldest one that\'s out of date', [live(2 * SEC), live(4 * MIN), live(45 * SEC)], ['old', '4 min old']],
    ['a finished game doesn\'t count', [live(2 * SEC), final(2 * HOUR)], ['live', 'Live']],
    ['an upcoming game may be a minute old next to a live one', [live(2 * SEC), upcoming(MIN)], ['live', 'Live']],
  ];
  for (const [what, things, want] of cases) {
    const label = labelFor(things);
    check(`${what}: ${want[1] || 'blank'}`, [label.is, label.text], want);
  }
  check('ages in words', [31 * SEC, 59 * SEC, MIN, 59 * MIN, HOUR, 23 * HOUR, 24 * HOUR, 72 * HOUR].map(ageText),
    ['31 sec', '59 sec', '1 min', '59 min', '1 hr', '23 hr', '1 day', '3 days']);
}
{
  const start = Date.now();
  const game = { at: start, live: true };
  await pass(45);
  check('it keeps counting when no request ever finishes', labelFor([game]).text, '45 sec old');
  // Asleep: the clock moves on, but no timer runs.
  mock.timers.setTime(start + 3600e3);
  check('an hour asleep counts as an hour', labelFor([game]).text, '1 hr old');
  mock.timers.setTime(start + 7200e3);
  const wrongClock = { at: Date.now(), live: true };
  await pass(40);
  check('a clock that\'s hours wrong doesn\'t change the age', labelFor([wrongClock]).text, '40 sec old');
  check('a clock moved back doesn\'t make scores old', [isOld({ at: Date.now() + 3600e3, live: true }), ageText(-5000)], [false, '0 sec']);
}

console.log('\nThe refresh button tells the truth');
{
  const now = Date.now();
  const scores = [{ at: now - 4 * 60e3, live: true }];
  const strip = { at: now - 9 * 60e3, live: true, aside: true };
  const final = [{ at: now - 86400e3, final: true }];
  // screen: did what's on screen load? Left out when there was nothing to load.
  const cases = [
    ['everything worked', { screen: true, bets: true, sync: true }, scores, 'Refreshed'],
    ['the scores on screen failed', { screen: false, bets: true, sync: true }, scores, "Couldn't refresh. Scores are 4 min old."],
    ['everything failed', { screen: false, bets: false, sync: false }, scores, "Couldn't refresh. Scores are 4 min old."],
    ['only the strip of other games failed', { screen: false, bets: true, sync: true }, [{ at: now, live: true }, strip], "Couldn't refresh. Scores are 9 min old."],
    ['a finished game failed', { screen: false, bets: true, sync: true }, final, "Couldn't refresh."],
    ['nothing had loaded yet', { screen: false, bets: true, sync: true }, [], "Couldn't refresh."],
    ['only sync failed', { screen: true, bets: true, sync: false }, scores, "Refreshed, but your bets didn't sync."],
    ['only the bets failed, from another tab', { screen: true, bets: false, sync: true }, scores, "Refreshed, but your bets didn't update."],
    ['sync failed on a screen with nothing else to refresh', { bets: true, sync: false }, [], "Couldn't refresh."],
    ['nothing to refresh but sync, and it worked', { bets: true, sync: true }, [], 'Refreshed'],
    ['a newer refresh took over', { screen: null, bets: null, sync: true }, scores, ''],
  ];
  for (const [what, results, things, want] of cases) check(`${what}: ${want || 'says nothing'}`, refreshMessage(results, things), want);
}

// The real API, with ESPN swapped for one that can fail or never answer. Each
// test names the addresses that do.
function espn({ stuck = [], down = [], gone = [], answers = () => ({}) }) {
  globalThis.fetch = async (url, { signal } = {}) => {
    const hits = (list) => list.some((part) => String(url).includes(part));
    if (hits(stuck)) return new Promise((_, reject) => signal?.addEventListener('abort', () => reject(signal.reason)));
    if (hits(down)) return new Response('{}', { status: 500 });
    if (hits(gone)) return new Response('{}', { status: 404 });
    return Response.json(answers(String(url)));
  };
}
// Runs a handler the way Vercel does, reporting how many seconds it took.
async function call(handler, url, headers = {}) {
  const seen = { status: 'no answer', body: {}, cache: '', seconds: 0 };
  const res = {
    setHeader: (name, value) => { if (name === 'Cache-Control') seen.cache = value; },
    status(code) { this.code = code; return this; },
    json(body) { Object.assign(seen, { status: this.code, body }); },
  };
  handler({ url, headers: { host: 'x', ...headers } }, res);
  await settle();
  while (seen.status === 'no answer' && seen.seconds < 20) { await pass(1); seen.seconds++; }
  return seen;
}
const inTime = (r) => r.seconds <= 8;

console.log('\nThe API: live games');
{
  espn({ stuck: ['event=2'] });
  const r = await call(liveApi, '/api/live?nba=1,2,3');
  check('one stuck game: the others arrive within 8 seconds, and it\'s listed', [r.status, Object.keys(r.body.games || {}), (r.body.errors || []).map((e) => e.id), inTime(r)], [200, ['1', '3'], ['2'], true]);
}
{
  espn({ down: ['event='] });
  const r = await call(liveApi, '/api/live?nba=1,2');
  check('every game failing is an error, and isn\'t reused', [r.status, r.cache], [502, 'no-store']);
}
{
  espn({});
  const r = await call(liveApi, '/api/live?nba=1,2');
  check('every game working is still "OK" and shared for 5 seconds', [r.status, r.body.errors, /s-maxage=5,/.test(r.cache)], [200, [], true]);
}
for (const [what, handler, url] of [['scores', scoresApi, '/api/scores?sport=nba'], ['box score', boxApi, '/api/box?sport=nba&id=1']]) {
  espn({ stuck: ['espn.com'] });
  const r = await call(handler, url);
  check(`${what}: an error within 8 seconds when ESPN never answers`, [r.status, r.cache, inTime(r)], [502, 'no-store', true]);
}
{
  // Before tip-off the box score asks twice: the game, then both rosters.
  const pre = { header: { competitions: [{ status: { type: { state: 'pre' } }, competitors: [{ homeAway: 'home', team: { id: '7' } }, { homeAway: 'away', team: { id: '8' } }] }] } };
  espn({ stuck: ['/roster'], answers: () => pre });
  const r = await call(boxApi, '/api/box?sport=nba&id=1');
  check('a game that hasn\'t started still arrives when its rosters are stuck', [r.status, r.body.state, r.body.rosters, inTime(r)], [200, 'pre', [[], []], true]);
}

console.log('\nThe API: player list');
{
  // One game per sport, and a player on every team.
  const team = (homeAway, id) => ({ homeAway, team: { id, abbreviation: `T${id}` } });
  const answers = (url) => {
    const ids = url.includes('basketball') ? ['1', '2'] : ['3', '4'];
    if (!url.includes('/roster')) return { events: [{ id: `g${ids[0]}`, competitions: [{ competitors: [team('home', ids[0]), team('away', ids[1])] }] }] };
    const id = url.match(/teams\/(\d+)/)[1];
    return { athletes: [{ id: `p${id}`, displayName: `Player ${id}` }] };
  };
  const list = async (broken) => {
    espn({ answers, ...broken });
    const r = await call(slateApi, '/api/slate');
    return { ...r, says: [r.status, (r.body.games || []).length, (r.body.players || []).length, r.body.missing], reuse: Number(r.cache.match(/s-maxage=(\d+)/)?.[1] || 0) };
  };

  const whole = await list({});
  check('a complete list has nothing missing and is shared for 10 minutes', [whole.says, whole.reuse], [[200, 2, 4, []], 600]);
  const allStars = await list({ gone: ['teams/2/roster'] });
  check('a team ESPN has no roster for isn\'t missing', [allStars.says, allStars.reuse], [[200, 2, 3, []], 600]);
  for (const [how, key] of [['failing', 'down'], ['never answering', 'stuck']]) {
    const none = await list({ [key]: ['espn.com'] });
    check(`ESPN ${how} is an error within 8 seconds, and isn't reused`, [none.status, none.cache, inTime(none)], [502, 'no-store', true]);
    const oneSport = await list({ [key]: ['/football/'] });
    check(`one sport ${how}: the rest arrives and the sport is named`, [oneSport.says, inTime(oneSport)], [[200, 1, 2, ['nfl']], true]);
    const oneTeam = await list({ [key]: ['teams/2/roster'] });
    check(`one roster ${how}: the rest arrives and its sport is named`, [oneTeam.says, inTime(oneTeam)], [[200, 2, 3, ['nba']], true]);
    check('...and a partial list isn\'t shared for long', [oneSport.reuse, oneTeam.reuse], [15, 15]);
  }
}

console.log('\nThe API: Fantasy');
{
  Object.assign(process.env, { FANTASY_KEY: 'test', ESPN_S2: 'test', ESPN_SWID: 'test' });
  const answers = (url) => (url.includes('/state/nfl') ? { season: '2026', week: 7 } : {});
  const matchups = async (stuck) => { espn({ stuck, answers }); return call(fantasyApi, '/api/fantasy', { 'x-fantasy-key': 'test' }); };
  const errorsOf = (r, platform) => [...new Set((r.body.leagues || []).filter((l) => l.platform === platform).map((l) => l.error))];

  const all = await matchups(['/state/nfl']);
  check('nothing answering is an error within 8 seconds', [all.status, inTime(all)], [502, true]);
  const espnStuck = await matchups(['fantasy.espn.com']);
  check('stuck ESPN leagues say so within 8 seconds', [espnStuck.status, errorsOf(espnStuck, 'espn'), inTime(espnStuck)], [200, ['Couldn\'t reach ESPN.'], true]);
  const gamesStuck = await matchups(['/scoreboard']);
  check('the NFL games never arriving doesn\'t hold up the answer', [gamesStuck.status !== 'no answer', inTime(gamesStuck)], [true, true]);
  const sleeperStuck = await matchups(['/matchups/']);
  check('a stuck Sleeper league says so within 8 seconds', [sleeperStuck.status, errorsOf(sleeperStuck, 'sleeper'), inTime(sleeperStuck)], [200, ['Couldn\'t reach Sleeper.'], true]);
}

console.log(`\n${failures === 0 ? 'All checks passed.' : `${failures} FAILED`}\n`);
process.exit(failures === 0 ? 0 : 1);
