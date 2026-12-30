// Proves requests can't freeze the app and old scores are never passed off as
// current. The clock and every answer are simulated; nothing here uses the network.
import { mock } from 'node:test';
import { createRequests, createLoop } from '../public/fresh.js';

let failures = 0;
function check(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `\n        expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`}`);
}

mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.parse('2026-12-29T20:00:00Z') });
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

console.log(`\n${failures === 0 ? 'All checks passed.' : `${failures} FAILED`}\n`);
process.exit(failures === 0 ? 0 : 1);
