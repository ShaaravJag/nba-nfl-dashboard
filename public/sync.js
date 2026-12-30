// Cross-device sync over Supabase's REST API. No client library: it is one
// table, three verbs, and plain fetch keeps the app dependency-free.
//
// localStorage stays the source of truth on each device. Sync is an overlay, so
// the app keeps working unchanged when the project is paused or you are offline.
//
// Nothing is ever overwritten blindly. Each sync reads the server's copy,
// combines it with this device's (see merge.js), and saves only if no other
// device saved in between.
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';
import { merge, recordOf, waitingCount } from './merge.js';

const BETS_KEY = 'bt.bets.v2';
const PINS_KEY = 'bt.pins.v1';
const CODE_KEY = 'bt.sync.code';
const RECORD_KEY = 'bt.sync.base';   // what the server had last time; see merge.js
const TABLE = 'bet_sync';
const PULL_MS = 10000;
const LIMIT_MS = 10000;   // give up on a request, so a stuck one can't block the next sync
const TRIES = 5;

const randomCode = () => {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 32]).join('');
};

function parsed(storage, key) {
  try { return JSON.parse(storage.getItem(key)); } catch { return null; }
}
const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

/**
 * This browser's saved bets and pins, and the record that goes with them. The
 * record only counts if everything it describes could be read and it belongs to
 * the current code; otherwise a bet that failed to load would look deleted.
 */
export function loadSaved(storage = localStorage) {
  const bets = parsed(storage, BETS_KEY);
  const pins = parsed(storage, PINS_KEY);
  const record = parsed(storage, RECORD_KEY);
  const readable = Array.isArray(bets);
  const trusted = readable && isObject(pins) && isObject(record?.bets) && isObject(record?.pins)
    && record.code === storage.getItem(CODE_KEY);
  return { readable, bets: readable ? bets : [], pins: isObject(pins) ? pins : {}, record: trusted ? record : null };
}

/** The sync line in Settings. */
export function statusText({ status, waiting }) {
  const text = status.replace(/^./, (c) => c.toUpperCase());
  return waiting ? `${text}. ${waiting} change${waiting === 1 ? '' : 's'} waiting to sync` : text;
}

/**
 * getLocal() returns this tab's { bets, pins }; onMerge(bets, pins) replaces
 * them; onStatus() says info() may have changed. storage and request are there
 * for the tests to swap out.
 */
export function createSync({ getLocal, onMerge, onStatus = () => {}, storage = localStorage, request = (...args) => fetch(...args) }) {
  const enabled = !!(SUPABASE_URL && SUPABASE_KEY);
  let ownCode = '';
  let status = enabled ? 'idle' : 'not configured';
  let pushTimer = null;
  let pullTimer = null;
  let running = null;
  let again = false;

  // What this tab last saw in storage, to tell its own changes from another tab's.
  const atLoad = loadSaved(storage);
  let seen = atLoad.readable ? recordOf(atLoad) : null;

  // Read every time: another tab may have paired this browser with a new code.
  const currentCode = () => storage.getItem(CODE_KEY) || ownCode;
  function setCurrentCode(next) {
    ownCode = next;
    try { storage.setItem(CODE_KEY, next); } catch { /* storage full: lasts until reload */ }
  }
  if (enabled && !currentCode()) setCurrentCode(randomCode());

  // --- this browser ---

  // Every tab shares one saved copy, so a tab folds its own changes into it
  // instead of writing over what another tab added.
  function takeLocal() {
    const mine = getLocal();
    const saved = loadSaved(storage);
    if (!saved.readable) return { ...mine, record: null, tabBehind: false };
    const m = merge(seen, saved, mine);
    return { bets: m.bets, pins: m.pins, record: saved.record, tabBehind: m.remoteChanged };
  }

  // The record goes in last. If a save is cut off, the older record still fits:
  // at worst a bet looks newly added, never deleted.
  function store({ bets, pins }, record) {
    const entries = [[BETS_KEY, bets], [PINS_KEY, pins], [RECORD_KEY, record]].map(([key, v]) => [key, v && JSON.stringify(v)]);
    if (!entries.every(([key, value]) => storage.getItem(key) === value)) {
      if (!record) storage.removeItem(RECORD_KEY);
      try { for (const [key, value] of entries) if (value) storage.setItem(key, value); }
      catch { return; }   // storage full: `seen` still describes what is in there
    }
    seen = recordOf({ bets, pins });
  }

  // Always store and show together. `seen` now covers everything stored, so a
  // bet this tab was never given would look like one it deleted.
  function keep(copy, record, tabBehind) {
    store(copy, record);
    if (tabBehind) onMerge(copy.bets, copy.pins);
  }

  // --- the server ---

  const send = (url, { headers, ...options } = {}) => request(url, {
    ...options,
    headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}`, 'Content-Type': 'application/json', ...headers },
    signal: AbortSignal.timeout(LIMIT_MS),
  });
  const rowUrl = (code, rest) => `${SUPABASE_URL}/rest/v1/${TABLE}?id=eq.${encodeURIComponent(code)}${rest}`;

  async function read(code) {
    const res = await send(rowUrl(code, '&select=payload,updated_at'));
    if (!res.ok) throw new Error(`pull ${res.status}`);
    return (await res.json())[0] || null;
  }

  /** False if another device saved, or created the row, since we read it. */
  async function write(code, { bets, pins }, row) {
    // Always later than the stamp it replaces, so no two saves share one, even
    // in the same millisecond or from a device whose clock is behind.
    const stamp = Math.max(Date.now(), row ? Date.parse(row.updated_at) + 1 : 0);
    const fields = { payload: { bets, pins }, updated_at: new Date(stamp).toISOString() };
    const res = row
      ? await send(rowUrl(code, `&updated_at=eq.${encodeURIComponent(row.updated_at)}`), {
        method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify(fields),
      })
      : await send(`${SUPABASE_URL}/rest/v1/${TABLE}`, {
        method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ id: code, ...fields }),
      });
    if (!row && res.status === 409) return false;
    if (!res.ok) throw new Error(`push ${res.status}`);
    return (await res.json()).length > 0;
  }

  // --- one sync ---

  /** True once this device and the server hold the same thing. */
  async function attempt() {
    const code = currentCode();
    const record = storage.getItem(RECORD_KEY);
    const row = await read(code);
    // If another tab synced while we waited, this reply may be older than the
    // record, and a bet that tab just uploaded would look deleted. Read again.
    if (currentCode() !== code || storage.getItem(RECORD_KEY) !== record) return false;

    // No awaits from here to the save, so nothing can change underneath.
    const local = takeLocal();
    const remote = Array.isArray(row?.payload?.bets) ? { bets: row.payload.bets, pins: row.payload.pins || {} } : null;
    const both = merge(remote && local.record, local, remote || { bets: [], pins: {} });
    // The server's copy is taken in now, whether or not our own save goes through.
    keep(both, remote && { code, ...recordOf(remote) }, local.tabBehind || both.localChanged);
    if (!both.remoteChanged) return true;

    // Noted before the save goes out: the app shares these lists, and can add a
    // bet to them while we wait that the server never got.
    const sent = { code, ...recordOf(both) };
    if (!await write(code, both, row) || currentCode() !== code) return false;
    const after = takeLocal();   // it may have changed while the save was out
    keep(after, sent, after.tabBehind);
    return true;
  }

  async function round() {
    try {
      let done = false;
      for (let i = 0; i < TRIES && !done; i++) done = await attempt();
      if (!done) throw new Error('save refused');
      status = 'connected';
    } catch (err) {
      status = `offline (${err.message})`;
    }
    onStatus();
  }

  // One sync at a time; a call that arrives during one runs another after it.
  function now() {
    if (!enabled) return Promise.resolve();
    if (running) { again = true; return running; }
    running = (async () => {
      do { again = false; await round(); } while (again);
    })().finally(() => { running = null; });
    return running;
  }

  return {
    now,
    start() {
      if (!enabled) return;
      now();
      clearInterval(pullTimer);
      pullTimer = setInterval(() => { if (!document.hidden) now(); }, PULL_MS);
    },
    /** Call after changing bets or pins: saves them here, then on the server. */
    changed() {
      const local = takeLocal();
      keep(local, local.record, local.tabBehind);
      if (!enabled) return;
      onStatus();
      // Debounced so a burst of edits is one write.
      clearTimeout(pushTimer);
      pushTimer = setTimeout(now, 600);
    },
    // The record belongs to the old code, so pairing keeps the bets on both sides.
    setCode(next) {
      setCurrentCode(next);
      return now();
    },
    info() {
      return { configured: enabled, code: currentCode(), status, waiting: waitingCount(loadSaved(storage).record, getLocal()) };
    },
  };
}
