// Proves sync never loses a bet, with simulated devices and a simulated server.
// Nothing here touches the network or a real sync row.
import { merge, recordOf, markEdited, waitingCount } from '../public/merge.js';
import { createSync, loadSaved, statusText } from '../public/sync.js';
import { freshPins } from '../public/scores.js';
import { toggleTeam } from '../public/teams.js';

let failures = 0;
function check(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `\n        expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`}`);
}

const bet = (id, over = {}) => ({ id, legs: [], ...over });
const copy = (bets = [], pins = {}) => ({ bets, pins });
const ids = (m) => m.bets.map((b) => b.id);
const needs = (m) => [m.localChanged && 'device', m.remoteChanged && 'server'].filter(Boolean);

console.log('\nMerge: added here, or deleted there?');
{
  const a = bet('a');
  const known = recordOf(copy([a]));
  const none = recordOf(copy());
  const cases = [
    ['on both: kept', known, [a], [a], ['a'], []],
    ['on both but not in the record: kept', none, [a], [a], ['a'], []],
    ['added here: kept and uploaded', none, [a], [], ['a'], ['server']],
    ['deleted elsewhere: removed here', known, [a], [], [], ['device']],
    ['added elsewhere: kept and shown', none, [], [a], ['a'], ['device']],
    ['deleted here: removed from the server', known, [], [a], [], ['server']],
    ['no record: everything from here is kept', null, [a], [], ['a'], ['server']],
    ['no record: everything from the server is kept', null, [], [a], ['a'], ['device']],
  ];
  for (const [label, record, here, there, want, changed] of cases) {
    const m = merge(record, copy(here), copy(there));
    check(`bet ${label}`, [ids(m), needs(m)], [want, changed]);
  }

  const pin = { 'nba:1': 100 };
  const pinned = recordOf(copy([], pin));
  const pinCases = [
    ['on both: kept', pinned, pin, pin, pin, []],
    ['on both but not in the record: kept', none, pin, pin, pin, []],
    ['added here: kept and uploaded', none, pin, {}, pin, ['server']],
    ['removed elsewhere: removed here', pinned, pin, {}, {}, ['device']],
    ['added elsewhere: kept and shown', none, {}, pin, pin, ['device']],
    ['removed here: removed from the server', pinned, {}, pin, {}, ['server']],
    ['no record: kept from here', null, pin, {}, pin, ['server']],
    ['no record: kept from the server', null, {}, pin, pin, ['device']],
  ];
  for (const [label, record, here, there, want, changed] of pinCases) {
    const m = merge(record, copy([], here), copy([], there));
    check(`pin ${label}`, [m.pins, needs(m)], [want, changed]);
  }

  const both = merge(known, copy([a, bet('mine')]), copy([a, bet('theirs')]));
  check('one new bet on each side: both kept, new ones on top', [ids(both), needs(both)], [['mine', 'a', 'theirs'], ['device', 'server']]);
}

console.log('\nMerge: which version of a bet wins');
{
  const auto = { status: 'won', payout: 40, at: 50 };
  const pick = (here, there) => {
    const m = merge(recordOf(copy([bet('a')])), copy([bet('a', here)]), copy([bet('a', there)]));
    const b = m.bets[0];
    return [b.editedAt ?? null, b.result?.payout ?? null, needs(m)];
  };
  check('later hand edit here wins', pick({ editedAt: 20 }, { editedAt: 10 }), [20, null, ['server']]);
  check('later hand edit there wins', pick({ editedAt: 10 }, { editedAt: 20 }), [20, null, ['device']]);
  check('hand edit here beats automatic settlement there',
    pick({ editedAt: 10, result: { status: 'won', payout: 55, at: 60 } }, { result: auto }), [10, 55, ['server']]);
  check('hand edit there beats automatic settlement here',
    pick({ result: auto }, { editedAt: 10, result: { status: 'won', payout: 55, at: 60 } }), [10, 55, ['device']]);
  check('settled here beats unsettled there', pick({ result: auto }, {}), [null, 40, ['server']]);
  check('settled there beats unsettled here', pick({}, { result: auto }), [null, 40, ['device']]);
  check('settled on both: the server\'s copy, with nothing to upload',
    pick({ result: { ...auto, at: 99, payout: 41 } }, { result: auto }), [null, 40, ['device']]);
  check('same bet, fields in another order: nothing to do',
    needs(merge(null, copy([{ id: 'a', stake: 5, legs: [] }]), copy([{ legs: [], stake: 5, id: 'a' }]))), []);

  const gone = merge(recordOf(copy([bet('a')])), copy([]), copy([bet('a', { editedAt: 999 })]));
  check('deleting beats an edit made elsewhere', [ids(gone), needs(gone)], [[], ['server']]);
}

console.log('\nMerge: saved data and waiting changes');
{
  const old = merge(null, copy([bet('a')]), { bets: [bet('b')] });
  check('a server copy from before pins existed', [ids(old), old.pins], [['a', 'b'], {}]);
  const record = recordOf(copy([bet('a'), bet('b')], { 'nba:1': 1 }));
  check('nothing waiting', waitingCount(record, copy([bet('a'), bet('b')], { 'nba:1': 1 })), 0);
  check('an add, a delete, an edit and an unpin are four',
    waitingCount(record, copy([bet('a', { editedAt: 5 }), bet('c')])), 4);
  check('never synced: everything is waiting', waitingCount(null, copy([bet('a')], { 'nba:1': 1 })), 2);
}

// --- simulated devices and server ---------------------------------------------

// Timers run only when a test says so, and nothing may reach the network.
const timers = new Map();
let timerId = 0;
globalThis.setTimeout = (fn) => { timers.set(++timerId, fn); return timerId; };
globalThis.clearTimeout = (id) => { timers.delete(id); };
const intervals = [];
globalThis.setInterval = (fn, ms) => intervals.push({ fn, ms });
globalThis.clearInterval = () => {};
globalThis.document = { hidden: false };
globalThis.fetch = () => { throw new Error('a test tried to reach the network'); };

// Request time limits run out only when a test says so.
const limits = [];
AbortSignal.timeout = (ms) => {
  const c = new AbortController();
  limits.push({ ms, expire: () => c.abort(new Error('timed out')) });
  return c.signal;
};
const settle = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r)); };

// The database may hand fields back in another order, so this one always does.
const reorder = (v) => (Array.isArray(v) ? v.map(reorder)
  : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().reverse().map((k) => [k, reorder(v[k])])) : v);

function newServer() {
  const server = { rows: new Map(), writes: 0, refused: 0 };
  server.handle = async (url, { method = 'GET', body } = {}) => {
    const q = new URL(url).searchParams;
    const reply = (status, data) => ({ ok: status < 300, status, json: async () => structuredClone(data) });
    const id = q.get('id')?.replace(/^eq\./, '');
    if (method === 'GET') return reply(200, server.rows.has(id) ? [reorder(server.rows.get(id))] : []);
    const row = JSON.parse(body);
    if (method === 'POST') {
      if (server.rows.has(row.id)) { server.refused++; return reply(409, {}); }
      server.rows.set(row.id, row);
      server.writes++;
      return reply(201, [row]);
    }
    const stored = server.rows.get(id);
    const expected = q.get('updated_at')?.replace(/^eq\./, '');
    if (!stored || expected !== stored.updated_at) { server.refused++; return reply(200, []); }
    Object.assign(stored, row);
    server.writes++;
    return reply(200, [stored]);
  };
  server.bets = (code = 'code') => (server.rows.get(code)?.payload.bets || []).map((b) => b.id).sort();
  return server;
}

function newStorage(entries = {}) {
  const map = new Map(Object.entries(entries));
  return {
    map,
    full: false,
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { if (this.full === true || this.full === k) throw new Error('QuotaExceededError'); map.set(k, String(v)); },
    removeItem(k) { map.delete(k); },
  };
}

/** One open tab. Devices have their own storage; tabs in one browser share it. */
function openTab(server, storage = newStorage({ 'bt.sync.code': 'code' }), { clockOff = 0 } = {}) {
  const tab = { storage, online: true, shown: [], ...loadSaved(storage) };
  tab.sync = createSync({
    storage,
    getLocal: () => ({ bets: tab.bets, pins: tab.pins }),
    onMerge: (bets, pins) => { tab.bets = bets; tab.pins = pins; },
    onStatus: () => tab.shown.push(statusText(tab.sync.info())),
    async request(url, options = {}) {
      if (!tab.online) throw new Error('Failed to fetch');
      if (tab.stuck) return new Promise((_, reject) => options.signal?.addEventListener('abort', () => reject(options.signal.reason)));
      if (options.method && tab.duringSave) { tab.duringSave(); tab.duringSave = null; }
      const body = options.body && JSON.parse(options.body);
      if (body?.updated_at) body.updated_at = new Date(Date.parse(body.updated_at) + clockOff).toISOString();
      const res = await server.handle(url, { ...options, body: body && JSON.stringify(body) });
      if (tab.hold) await tab.hold;
      if (tab.losesReplies && !tab.online) throw new Error('Failed to fetch');
      return res;
    },
  });
  tab.change = (fn) => { fn(tab); tab.sync.changed(); };
  tab.add = (id, over) => tab.change((t) => t.bets.unshift(bet(id, over)));
  tab.remove = (id) => tab.change((t) => { t.bets = t.bets.filter((b) => b.id !== id); });
  tab.ids = () => tab.bets.map((b) => b.id).sort();
  tab.saved = () => loadSaved(storage).bets.map((b) => b.id).sort();
  return tab;
}

const pair = (options) => {
  const server = newServer();
  return { server, a: openTab(server), b: openTab(server, undefined, options) };
};
const syncAll = async (...tabs) => { timers.clear(); for (const t of [...tabs, ...tabs]) await t.sync.now(); };

console.log('\nSync: two devices');
{
  const { server, a, b } = pair();
  a.add('laptop'); b.add('phone');
  await syncAll(a, b);
  check('both add a bet before syncing: both keep both', [a.ids(), b.ids(), server.bets()], Array(3).fill(['laptop', 'phone']));
}
{
  // The clock is stopped, so every save here falls in the same millisecond.
  const realNow = Date.now;
  const frozen = realNow();
  Date.now = () => frozen;
  const { server, a, b } = pair();
  a.add('first'); await syncAll(a, b);
  a.add('laptop'); b.add('phone');
  await Promise.all([a.sync.now(), b.sync.now()]);
  Date.now = realNow;
  check('saving at the same moment: the second save is refused, then retried', server.refused > 0, true);
  await syncAll(a, b);
  check('...and nothing is lost', [a.ids(), b.ids(), server.bets()], Array(3).fill(['first', 'laptop', 'phone']));
}
{
  const { server, a, b } = pair();
  a.add('laptop'); b.add('phone');
  await Promise.all([a.sync.now(), b.sync.now()]);
  check('both create the row at once: one is refused and retries straight away',
    [server.refused, a.sync.info().status, b.sync.info().status, server.bets()], [1, 'connected', 'connected', ['laptop', 'phone']]);
  await syncAll(a, b);
  check('...and nothing is lost', [a.ids(), b.ids(), server.bets()], Array(3).fill(['laptop', 'phone']));
}
{
  const { server, a, b } = pair();
  a.add('keep'); a.add('gone'); await syncAll(a, b);
  a.remove('gone'); await syncAll(a, b);
  for (let i = 0; i < 10; i++) await syncAll(a, b);
  check('a deleted bet goes everywhere and stays gone', [a.ids(), b.ids(), server.bets()], Array(3).fill(['keep']));
}
{
  const { server, a, b } = pair();
  a.add('gone'); await syncAll(a, b);
  b.online = false;
  b.change((t) => markEdited(t.bets[0]));
  a.remove('gone'); await syncAll(a, b);
  b.online = true;
  for (let i = 0; i < 10; i++) await syncAll(b, a);
  check('...even if another device changed it while offline', [a.ids(), b.ids(), server.bets()], [[], [], []]);
}
{
  const { server, a, b } = pair({ clockOff: 3600e3 });
  b.add('phone'); await syncAll(b, a);
  a.add('laptop'); await syncAll(a, b);
  check('one clock an hour fast: adds still reach both', [a.ids(), b.ids()], Array(2).fill(['laptop', 'phone']));
  a.remove('phone'); await syncAll(a, b);
  check('...and so do deletes', [a.ids(), b.ids(), server.bets()], Array(3).fill(['laptop']));
}
{
  const { a, b } = pair();
  a.change((t) => { t.pins['nba:1'] = 1; }); b.change((t) => { t.pins['nfl:2'] = 2; });
  await syncAll(a, b);
  check('pins from both devices are kept', [Object.keys(a.pins).sort(), Object.keys(b.pins).sort()], Array(2).fill(['nba:1', 'nfl:2']));
  b.change((t) => { delete t.pins['nba:1']; });
  for (let i = 0; i < 10; i++) await syncAll(a, b);
  check('unpinning reaches both', [Object.keys(a.pins), Object.keys(b.pins)], [['nfl:2'], ['nfl:2']]);
}
{
  const { server, a, b } = pair();
  a.add('x', { stake: 5, legs: [{ id: 'l', line: 9.5 }], result: { status: 'won', at: 5, payout: 9 } });
  a.change((t) => { t.pins['nba:1'] = 1; });
  await syncAll(a, b);
  const before = server.writes;
  for (let i = 0; i < 10; i++) await syncAll(a, b);
  check('nothing changed: no more saves', server.writes - before, 0);
}
{
  const { server, a } = pair();
  await syncAll(a);
  check('a new device with nothing on it creates no row', [server.rows.size, a.sync.info().status], [0, 'connected']);
}
{
  const server = newServer();
  const old = [{ id: 'old', stake: 10, legs: [{ id: 'l', manualStatus: 'won' }] }];
  server.rows.set('code', { id: 'code', payload: { bets: old, pins: { 'nba:1': 1 } }, updated_at: '2026-12-01T00:00:00.123456+00:00' });
  const a = openTab(server, newStorage({ 'bt.sync.code': 'code', 'bt.sync.seen': '1', 'bt.bets.v2': JSON.stringify(old), 'bt.pins.v1': '{"nba:1":1}' }));
  await syncAll(a);
  check('data saved by the old version loads as it was', [a.bets, a.pins, server.writes], [old, { 'nba:1': 1 }, 0]);
  a.add('new'); await syncAll(a);
  check('...and can be added to', server.bets(), ['new', 'old']);
}
{
  const { server, a, b } = pair();
  a.add('x'); await syncAll(a, b);
  server.rows.clear();
  await syncAll(a, b);
  check('the server\'s row disappears: the bets are uploaded again', [a.ids(), b.ids(), server.bets()], Array(3).fill(['x']));
}

console.log('\nSync: teams you follow');
{
  const lakers = 'team:nba:13';
  const ravens = 'team:nfl:33';
  const teams = (pins) => Object.keys(pins).filter((k) => k.startsWith('team:')).sort();
  const everywhere = ({ server, a, b }) => [a.pins, b.pins, server.rows.get('code').payload.pins].map(teams);
  const tap = (tab, key) => tab.change((t) => toggleTeam(t.pins, key));
  {
    const all = pair();
    const { a, b } = all;
    tap(a, lakers); await syncAll(a, b);
    check('following a team reaches the other device', everywhere(all), Array(3).fill([lakers]));
    a.online = false;
    tap(a, ravens); tap(b, lakers); await syncAll(b, a);
    a.online = true; await syncAll(a, b);
    check('followed on one while offline, unfollowed on the other: both changes count', everywhere(all), Array(3).fill([ravens]));
    await syncAll(b, a);
    check('...and it stays that way', everywhere(all), Array(3).fill([ravens]));
  }
  {
    // An older version saves the bets and pins it has, and nothing else. It takes
    // its pins from the row, without any over 3 days old.
    const all = pair();
    const { server, a, b } = all;
    const realNow = Date.now;
    let late = 0;
    Date.now = () => realNow() + late;
    const older = { pins: {} };
    const olderReads = () => { older.pins = freshPins(server.rows.get('code').payload.pins); };
    const olderSaves = () => server.rows.set('code', {
      id: 'code', payload: { bets: server.rows.get('code').payload.bets, pins: { ...older.pins } }, updated_at: new Date(Date.now()).toISOString(),
    });
    tap(a, lakers); a.change((t) => { t.pins['nba:1'] = Date.now(); }); await syncAll(a, b);
    late = 4 * 86400000;
    olderReads(); older.pins['nba:2'] = Date.now(); olderSaves();
    await syncAll(a, b);
    check('a device with an older version saves days later: you still follow the team', everywhere(all), Array(3).fill([lakers]));
    check('...and its pin arrives, while the old pin is gone', Object.keys(b.pins).sort(), ['nba:2', lakers]);
    tap(b, lakers); late += 1000; await syncAll(b, a);
    olderReads(); late += 1000; olderSaves(); await syncAll(a, b);
    check('...and it doesn\'t bring back a team you unfollowed', everywhere(all), Array(3).fill([]));
    Date.now = realNow;
  }
}

console.log('\nSync: offline and back');
{
  const { server, a, b } = pair();
  a.sync.start(); await settle();
  const tick = intervals.at(-1);
  a.online = false;
  a.add('laptop');
  for (const fn of [...timers.values()]) await fn();
  check('offline: the bet is saved here and the server hasn\'t seen it', [a.saved(), server.bets()], [['laptop'], []]);
  b.add('phone'); await syncAll(b);
  a.online = true;
  tick.fn(); await settle();
  check('back online: it uploads at the next 10-second check, with no edit', [tick.ms, server.bets()], [10000, ['laptop', 'phone']]);
  await syncAll(b);
  check('...even though another device saved meanwhile', [a.ids(), b.ids()], Array(2).fill(['laptop', 'phone']));
}
{
  const { server, a } = pair();
  a.online = false;
  a.add('laptop'); await a.sync.now();
  const reopened = openTab(server, a.storage);
  reopened.sync.start(); await settle();
  check('closed while offline: it uploads when the app is next opened', server.bets(), ['laptop']);
}
{
  const { server, a } = pair();
  a.add('x');
  a.stuck = true;
  const first = a.sync.now(); await settle();
  a.stuck = false;
  a.sync.now();
  check('a request that never answers has a time limit', limits.at(-1)?.ms, 10000);
  limits.at(-1)?.expire();
  await Promise.race([first, settle()]);
  check('...and later syncs still run', [server.bets(), a.sync.info().status], [['x'], 'connected']);
}

console.log('\nSync: the same bet changed on two devices');
{
  // Both devices have the bet, then each changes it before hearing from the other.
  const changeBoth = async (onA, onB, order = 'ab') => {
    const { server, a, b } = pair();
    a.add('x', { legs: [{ id: 'l' }] }); await syncAll(a, b);
    a.change((t) => onA(t.bets[0])); b.change((t) => onB(t.bets[0]));
    await syncAll(...(order === 'ab' ? [a, b] : [b, a]));
    return [a.bets[0], b.bets[0], server.rows.get('code').payload.bets[0]];
  };
  const mark = (status, at) => (x) => { x.legs[0].manualStatus = status; markEdited(x, at); };
  const settled = (payout) => ({ status: 'won', at: 500, payout, legs: [] });
  const settleAuto = (x) => { x.result = settled(40); };
  const enterPayout = (x) => { x.result = settled(55); markEdited(x, 100); };

  for (const order of ['ab', 'ba']) {
    const first = order === 'ab' ? 'laptop' : 'phone';
    check(`two hand edits: the later one is on both (${first} syncs first)`,
      (await changeBoth(mark('won', 100), mark('lost', 200), order)).map((x) => x.legs[0].manualStatus), ['lost', 'lost', 'lost']);
    check(`an entered payout beats automatic settlement (${first} syncs first)`,
      (await changeBoth(enterPayout, settleAuto, order)).map((x) => x.result.payout), [55, 55, 55]);
    check(`a hit/miss mark beats automatic settlement (${first} syncs first)`,
      (await changeBoth(mark('lost', 100), settleAuto, order)).map((x) => x.legs[0].manualStatus), ['lost', 'lost', 'lost']);
  }

  const { a, b } = pair();
  a.add('x', { legs: [{ id: 'l' }] });
  a.change((t) => mark('won', 5000)(t.bets[0])); await syncAll(a, b);
  b.change((t) => mark('lost', 1000)(t.bets[0])); await syncAll(b, a);
  check('an edit made after one from a fast clock still counts as later', [a, b].map((t) => t.bets[0].legs[0].manualStatus), ['lost', 'lost']);
}

console.log('\nSync: changing the code');
{
  const server = newServer();
  const a = openTab(server);
  const b = openTab(server, newStorage({ 'bt.sync.code': 'other' }));
  a.add('laptop'); b.add('phone'); await syncAll(a, b);
  b.sync.setCode('code'); await syncAll(b, a);
  check('pairing keeps the bets from both devices', [a.ids(), b.ids(), server.bets()], Array(3).fill(['laptop', 'phone']));
}
{
  const server = newServer();
  const storage = newStorage({ 'bt.sync.code': 'other' });
  const a = openTab(server), b = openTab(server, storage), oldTab = openTab(server, storage);
  a.add('laptop'); b.add('phone'); await syncAll(a, b, oldTab);
  b.sync.setCode('code'); await syncAll(b, oldTab, a);
  check('another open tab follows the new code', [a.ids(), b.ids(), oldTab.ids(), oldTab.sync.info().code], [...Array(3).fill(['laptop', 'phone']), 'code']);
}

console.log('\nSync: Clear all');
{
  const { server, a, b } = pair();
  a.add('x'); b.add('y'); await syncAll(a, b);
  b.online = false; b.add('unsynced');
  a.change((t) => { t.bets = []; }); await syncAll(a);
  check('clears the server', server.bets(), []);
  b.online = true;
  for (let i = 0; i < 10; i++) await syncAll(b, a);
  check('every synced bet goes from both devices; one it never knew about stays', [a.ids(), b.ids(), server.bets()], Array(3).fill(['unsynced']));
}

console.log('\nSync: what Settings says');
{
  const { a, b } = pair();
  await syncAll(a, b);
  check('synced, nothing waiting', statusText(a.sync.info()), 'Connected');
  a.online = false;
  a.add('x'); a.change((t) => { t.pins['nba:1'] = 1; }); await a.sync.now();
  check('offline with changes', statusText(a.sync.info()), 'Offline (Failed to fetch). 2 changes waiting to sync');
  a.remove('x'); await a.sync.now();
  check('a bet added and deleted again isn\'t waiting', statusText(a.sync.info()), 'Offline (Failed to fetch). 1 change waiting to sync');
  a.online = true; a.shown = [];
  await a.sync.now();
  check('back online: Settings is told, with nothing waiting', a.shown.at(-1), 'Connected');
  a.shown = [];
  a.add('y');
  check('a new change shows straight away', a.shown.at(-1), 'Connected. 1 change waiting to sync');
  b.online = false; await b.sync.now();
  check('offline with nothing to send', statusText(b.sync.info()), 'Offline (Failed to fetch)');
}

console.log('\nSync: two tabs in one browser');
{
  const server = newServer();
  const storage = newStorage({ 'bt.sync.code': 'code' });
  const one = openTab(server, storage), two = openTab(server, storage);
  one.add('x'); await syncAll(one);
  two.change((t) => { t.pins['nba:1'] = 1; });
  check('a bet added in one tab survives the other saving', two.saved(), ['x']);
  const reloaded = openTab(server, storage);
  await syncAll(reloaded);
  check('...and a reload', [reloaded.ids(), server.bets()], [['x'], ['x']]);
}
{
  const server = newServer();
  const storage = newStorage({ 'bt.sync.code': 'code' });
  const one = openTab(server, storage), two = openTab(server, storage);
  one.online = two.online = false;
  one.add('x'); two.add('y');
  const reloaded = openTab(server, storage);
  await syncAll(reloaded);
  check('both tabs add a bet offline: both are uploaded later', server.bets(), ['x', 'y']);
  one.online = two.online = true;
  one.remove('x'); await syncAll(one, two, reloaded);
  check('a bet deleted in one tab goes from the other', [two.ids(), reloaded.ids(), server.bets()], Array(3).fill(['y']));
}

for (const [what, duringSave, want] of [
  ['adds a bet', (two) => two.add('z'), ['x', 'y', 'z']],
  ['deletes a bet', (two) => two.remove('x'), ['y']],
]) {
  const server = newServer();
  const storage = newStorage({ 'bt.sync.code': 'code' });
  const one = openTab(server, storage), two = openTab(server, storage);
  one.add('x'); await syncAll(one, two);
  one.add('y');
  one.duringSave = () => duringSave(two);
  await one.sync.now();
  await syncAll(one, two);
  check(`the other tab ${what} in the middle of a save: it counts`, [one.ids(), two.ids(), server.bets()], Array(3).fill(want));
}
{
  // The same moment, on the device itself: the bet is added while its own save is out.
  const { server, a, b } = pair();
  a.add('x');
  a.duringSave = () => a.add('y');
  await a.sync.now();
  await syncAll(a, b);
  check('a bet added in the middle of a save is kept', [a.ids(), b.ids(), server.bets()], Array(3).fill(['x', 'y']));
}
{
  const { server, a, b } = pair();
  b.add('phone'); await syncAll(b);
  a.add('x');
  a.duringSave = () => a.add('y');
  await a.sync.now();
  await syncAll(a, b);
  check('...also when that save took in a bet from the other device', [a.ids(), b.ids(), server.bets()], Array(3).fill(['phone', 'x', 'y']));
}

{
  const server = newServer();
  const storage = newStorage({ 'bt.sync.code': 'code' });
  const one = openTab(server, storage), two = openTab(server, storage);
  one.add('x'); await syncAll(one, two);
  let release;
  one.hold = new Promise((r) => { release = r; });
  const slow = one.sync.now(); await settle();
  two.add('y'); await two.sync.now();
  one.hold = null;
  release(); await slow;
  check('a slow reply from before the other tab uploaded a bet doesn\'t remove it', [one.saved(), server.bets()], [['x', 'y'], ['x', 'y']]);
}

console.log('\nSync: storage that fails');
{
  const { server, a, b } = pair();
  a.add('x'); await syncAll(a, b);
  a.storage.full = true;
  a.add('y'); await syncAll(a, b);
  check('storage full: the new bet still reaches the other device', [a.ids(), b.ids(), server.bets()], Array(3).fill(['x', 'y']));
  a.storage.full = false;
  const reloaded = openTab(server, a.storage);
  await syncAll(reloaded, b);
  check('...and after a reload nothing looks deleted', [reloaded.ids(), b.ids(), server.bets()], Array(3).fill(['x', 'y']));
}
for (const key of ['bt.pins.v1', 'bt.sync.base']) {
  const { server, a, b } = pair();
  a.add('x'); a.add('gone'); await syncAll(a, b);
  b.add('phone'); b.remove('gone'); await syncAll(b);
  a.storage.full = key;
  a.add('laptop'); await syncAll(a);
  a.storage.full = false;
  const reloaded = openTab(server, a.storage);
  await syncAll(reloaded, b);
  check(`a save cut off at ${key}: every bet is kept`, [reloaded.ids(), b.ids(), server.bets()], Array(3).fill(['laptop', 'phone', 'x']));
}
{
  const { server, a, b } = pair();
  a.add('x'); a.add('y'); await syncAll(a, b);
  for (const [label, damage] of [
    ['unreadable', (m) => m.set('bt.bets.v2', '[{"id":"x"')],
    ['missing', (m) => m.delete('bt.bets.v2')],
    ['not a list', (m) => m.set('bt.bets.v2', '{}')],
  ]) {
    damage(a.storage.map);
    const reloaded = openTab(server, a.storage);
    await syncAll(reloaded, b);
    check(`saved bets ${label}: nothing is deleted anywhere`, [reloaded.ids(), b.ids(), server.bets()], Array(3).fill(['x', 'y']));
  }
}

console.log('\nSync: random use');
// Two devices do random things while their syncs overlap. When everyone is back
// online, exactly the bets nobody deleted should be left.
async function randomSession(seed, { tabsEach, losesReplies = false }) {
  let n = seed * 7919;
  const rand = (max) => { n = (n * 48271) % 2147483647; return n % max; };
  const pause = async (max) => { for (let i = rand(max); i > 0; i--) await null; };
  const server = newServer();
  const { handle } = server;
  server.handle = async (...args) => { await pause(8); const res = await handle(...args); await pause(8); return res; };
  const storages = [0, 1].map(() => newStorage({ 'bt.sync.code': 'code' }));
  const open = (storage, online = true) => Object.assign(openTab(server, storage), { online, losesReplies });
  const tabs = [0, 1].flatMap((d) => Array.from({ length: tabsEach }, () => open(storages[d])));
  const added = new Set();
  const deleted = new Set();
  for (let step = 0; step < 40; step++) {
    const i = rand(tabs.length);
    const tab = tabs[i];
    const what = rand(10);
    if (what < 3) { const id = `b${step}`; tab.add(id); added.add(id); }
    else if (what < 5 && tab.bets.length) { const { id } = tab.bets[rand(tab.bets.length)]; tab.remove(id); deleted.add(id); }
    else if (what === 5 && tab.bets.length) tab.change((t) => markEdited(t.bets[rand(t.bets.length)]));
    else if (what === 6) { for (const t of tabs) if (t.storage === tab.storage) t.online = !t.online; }
    else if (what === 7) { if (tabsEach === 1) await tab.sync.now(); tabs[i] = open(tab.storage, tab.online); }
    else tab.sync.now();
    await pause(12);
  }
  for (const t of tabs) t.online = true;
  for (let i = 0; i < 3; i++) await syncAll(...tabs);
  const want = [...added].filter((id) => !deleted.has(id)).sort();
  const everywhere = [...tabs.map((t) => t.ids()), server.bets()];
  return {
    seed,
    lost: want.filter((id) => everywhere.some((ids) => !ids.includes(id))),
    back: [...deleted].filter((id) => everywhere.some((ids) => ids.includes(id))),
  };
}
{
  // For a longer search: node scripts/test-sync.mjs <how many> <first seed>
  const RUNS = Number(process.argv[2]) || 300;
  const FIRST = Number(process.argv[3]) || 1;
  const search = async (options, isWrong) => {
    const wrong = [];
    for (let seed = FIRST; seed < FIRST + RUNS; seed++) {
      const found = await randomSession(seed, options);
      if (isWrong(found)) wrong.push(found);
    }
    return wrong.slice(0, 3);
  };
  const lost = (s) => s.lost.length > 0;
  check(`${RUNS} random sessions: nothing lost, nothing deleted comes back`,
    await search({ tabsEach: 1 }, (s) => lost(s) || s.back.length > 0), []);
  // With two tabs or a lost reply, a bet deleted the instant it uploads can come
  // back once, because nobody knew it had arrived. Losing one is never allowed.
  check(`${RUNS} with two tabs open on each: nothing lost`, await search({ tabsEach: 2 }, lost), []);
  check(`${RUNS} more with replies lost to a bad connection: nothing lost`, await search({ tabsEach: 2, losesReplies: true }, lost), []);
}

console.log(`\n${failures === 0 ? 'All checks passed.' : `${failures} FAILED`}\n`);
process.exit(failures === 0 ? 0 : 1);
