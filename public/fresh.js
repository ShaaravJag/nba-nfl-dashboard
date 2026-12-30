// Requests that can't hang, update loops that can't double up, and the rules for
// calling something current. Nothing here touches the page: app.js owns what to
// fetch, when, and what to draw.

const LIMIT_MS = 10000;

/**
 * get(kind, url, options) fetches JSON, giving up after 10 seconds. A newer
 * request of the same kind replaces one still waiting. The one it replaced
 * resolves to null: it neither worked nor failed, and its answer is ignored.
 */
export function createRequests({ request = (...args) => fetch(...args), limitMs = LIMIT_MS } = {}) {
  const waiting = {};
  return async function get(kind, url, options = {}) {
    waiting[kind]?.abort();
    const mine = new AbortController();
    waiting[kind] = mine;
    // Runs until the whole answer is in, since a bad connection can also stall partway.
    const timer = setTimeout(() => mine.abort(), limitMs);
    try {
      const res = await request(url, { ...options, signal: mine.signal });
      if (!res.ok) throw Object.assign(new Error(`${kind} ${res.status}`), { status: res.status });
      const data = await res.json();
      return waiting[kind] === mine ? data : null;
    } catch (err) {
      if (waiting[kind] !== mine) return null;
      throw err;
    } finally {
      clearTimeout(timer);
      if (waiting[kind] === mine) delete waiting[kind];
    }
  };
}

/**
 * Does work(), waits delay() ms, and repeats, until delay() is null. start()
 * begins again right away, however many times it's called, and resolves to what
 * that round of work returned.
 */
export function createLoop(work, delay) {
  let timer = null;
  let round = 0;
  async function start() {
    clearTimeout(timer);
    const mine = ++round;
    try {
      return await work();
    } finally {
      // Started again or stopped meanwhile: the newer round sets the next timer.
      const ms = mine === round ? delay() : null;
      if (ms) timer = setTimeout(start, ms);
    }
  }
  return { start, stop() { round++; clearTimeout(timer); } };
}

const LIVE_LIMIT = 30 * 1000;
const IDLE_LIMIT = 3 * 60 * 1000;

// Ages compare two readings of the ordinary clock. performance.now() would
// ignore the clock being changed, but in some browsers it stops while the
// device sleeps, and an hour-old score would look a minute old.
const ageOf = (thing, now) => Math.max(0, now - thing.at);

/** "45 sec", "4 min", "2 hr", "3 days" */
export function ageText(ms) {
  const sec = Math.floor(Math.max(0, ms) / 1000);
  if (sec < 60) return `${sec} sec`;
  if (sec < 3600) return `${Math.floor(sec / 60)} min`;
  if (sec < 86400) return `${Math.floor(sec / 3600)} hr`;
  const days = Math.floor(sec / 86400);
  return `${days} day${days === 1 ? '' : 's'}`;
}

/**
 * A thing is anything on screen that arrived in one answer: { at, live, final },
 * with `at` the moment it arrived and `where` a selector that finds it. Finished
 * games no longer change, so they never go out of date.
 */
export const thing = (where, at, games) => ({
  where, at, live: games.some((g) => g.state === 'in'), final: games.length > 0 && games.every((g) => g.state === 'post'),
});

export function isOld(thing, now = Date.now()) {
  return !thing.final && ageOf(thing, now) >= (thing.live ? LIVE_LIMIT : IDLE_LIMIT);
}

/** What the header says about everything on screen: { is: 'live' | 'current' | 'old' | '', text }. */
export function labelFor(things, now = Date.now()) {
  if (!things.length) return { is: '', text: '' };
  const old = things.filter((t) => isOld(t, now)).map((t) => ageOf(t, now));
  if (old.length) return { is: 'old', text: `${ageText(Math.max(...old))} old` };
  return things.some((t) => t.live && !t.final) ? { is: 'live', text: 'Live' } : { is: 'current', text: 'Up to date' };
}

/**
 * What the refresh button says once it's done. screen, bets and sync are true
 * if they worked, false if not, and null if a newer request took over. screen
 * is left out when there was nothing on screen to load, and names the part that
 * failed if the rest of the screen worked.
 */
export function refreshMessage({ screen, bets, sync }, things, now = Date.now()) {
  if (screen === null) return '';
  const failed = typeof screen === 'string' ? `${screen} didn't update`
    : bets === false ? "your bets didn't update" : sync === false ? "your bets didn't sync" : '';
  if (screen === false || (screen === undefined && failed)) {
    const ages = things.filter((t) => !t.final).map((t) => ageOf(t, now));
    return `Couldn't refresh.${ages.length ? ` Scores are ${ageText(Math.max(...ages))} old.` : ''}`;
  }
  return failed ? `Refreshed, but ${failed}.` : 'Refreshed';
}
