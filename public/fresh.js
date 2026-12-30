// Requests that can't hang, and update loops that can't double up. Nothing here
// touches the page: app.js owns what to fetch, when, and what to draw.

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
