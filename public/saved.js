// The last scores this device showed, kept so there's something to look at the
// moment the app opens. For looking at only: they never settle a bet, they give
// way to anything else that needs the space, and they aren't synced.

const LIVE_KEY = 'bt.saved.live';   // the games on open bets
const BOARD_KEYS = { nba: 'bt.saved.nba', nfl: 'bt.saved.nfl' };
const KEYS = [LIVE_KEY, ...Object.values(BOARD_KEYS)];

const EASTERN = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York', hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric',
});

/**
 * The day a game counts towards, as yyyymmdd. It rolls over at 6am Eastern, so a
 * 1am box score still belongs to the previous night. The server uses this too.
 */
export function sportsDay(now = new Date()) {
  const et = Object.fromEntries(EASTERN.formatToParts(now).map(({ type, value }) => [type, Number(value)]));
  const day = new Date(Date.UTC(et.year, et.month - 1, et.day - (et.hour < 6 ? 1 : 0)));
  return day.toISOString().slice(0, 10).replaceAll('-', '');
}

/**
 * Is this board the one the app opens on? Only that one is worth keeping. `first`
 * is what a request for no particular week returned: nothing else says which NFL
 * week is the current one.
 */
export function isCurrent(data, first) {
  if (data.sport === 'nba') return data.date === data.today;
  return !!first && first.today === data.today
    && first.week?.number === data.week?.number && first.week?.seasonType === data.week?.seasonType;
}

/** Deletes every saved score. True if there were any. */
function forget(storage) {
  const had = KEYS.filter((key) => storage.getItem(key) != null);
  for (const key of had) storage.removeItem(key);
  return had.length > 0;
}

/** The same storage, except that saved scores are deleted if anything else doesn't fit. */
export function makingRoom(storage = localStorage) {
  return {
    getItem: (key) => storage.getItem(key),
    removeItem: (key) => storage.removeItem(key),
    setItem(key, value) {
      try { storage.setItem(key, value); } catch (err) {
        if (!forget(storage)) throw err;
        storage.setItem(key, value);
      }
    },
  };
}

export function createSaved({ storage = localStorage, now = Date.now } = {}) {
  let onlySaved = new Set();   // event ids with nothing newer than the saved score yet

  function read(key) {
    try { return JSON.parse(storage.getItem(key)) || {}; } catch { return {}; }
  }
  // Scores that don't fit, or that the browser won't store, just aren't kept.
  // Leaving older ones behind would bring back scores you'd already seen change.
  function write(key, value) {
    try { storage.setItem(key, JSON.stringify(value)); } catch { try { forget(storage); } catch { /* blocked */ } }
  }
  // A time in the future means the clock was changed, so the age would be wrong.
  const believable = (at) => Number.isFinite(at) && at <= now();

  return {
    /** Call after each answer, with the games on open bets and when each arrived. */
    keepGames: (games, gameAt) => write(LIVE_KEY, { games, gameAt }),
    keepBoard: (data, at) => write(BOARD_KEYS[data.sport], { data, at }),

    /** The last scores of open bets, as { games, gameAt }. */
    games() {
      const { games, gameAt } = read(LIVE_KEY);
      const good = Object.keys(games || {}).filter((id) => games[id]?.state && believable(gameAt?.[id]));
      onlySaved = new Set(good);
      return { games: Object.fromEntries(good.map((id) => [id, games[id]])), gameAt: Object.fromEntries(good.map((id) => [id, gameAt[id]])) };
    },

    /** The last board of a sport, as { data, at }, or null. An earlier day's would look like today's. */
    board(sport) {
      const { data, at } = read(BOARD_KEYS[sport]);
      const good = data?.sport === sport && Array.isArray(data.games) && data.games.every((g) => g?.state) && believable(at) && sportsDay(at) === sportsDay(now());
      return good ? { data, at } : null;
    },

    /** These games have a real answer now. */
    arrived(ids) { for (const id of ids) onlySaved.delete(id); },
    isOnlySaved: (id) => onlySaved.has(id),
    /** The games that may settle a bet. */
    settleable: (games) => Object.fromEntries(Object.entries(games).filter(([id]) => !onlySaved.has(id))),

    /** For when saved scores can't be shown after all. */
    forget() {
      onlySaved = new Set();
      try { forget(storage); } catch { /* blocked */ }
    },
  };
}
