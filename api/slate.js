// GET /api/slate?date=YYYYMMDD
//
// Today's NBA + NFL games plus a searchable player index for the teams playing,
// which is everything the add-a-leg screen needs in one request.
import { SPORTS, LIMIT_MS, fetchJson, scoreboardUrl, rosterUrl, normalizeScoreboard, sportsDay } from './_espn.js';

// NBA returns a flat athlete list; NFL nests them in position groups
// ({ position: 'offense', items: [...] }), so flatten before mapping.
const SKIP_GROUPS = new Set(['practiceSquad', 'suspended']);

function flattenAthletes(athletes) {
  const out = [];
  for (const entry of athletes || []) {
    if (Array.isArray(entry?.items)) {
      if (SKIP_GROUPS.has(entry.position)) continue;
      out.push(...entry.items);
    } else if (entry) {
      out.push(entry);
    }
  }
  return out;
}

/** Null if it couldn't be loaded. */
async function rosterFor(sport, teamId) {
  try {
    const data = await fetchJson(rosterUrl(sport, teamId), LIMIT_MS);
    return flattenAthletes(data.athletes)
      .filter((a) => a?.id && a?.displayName)
      .map((a) => ({
        id: String(a.id),
        name: a.displayName,
        pos: a.position?.abbreviation || '',
        jersey: a.jersey || '',
      }));
  } catch (err) {
    // All-Star teams and the like have no roster page, which isn't a failure.
    return err.status === 404 ? [] : null;
  }
}

export default async function handler(req, res) {
  const url = new URL(req.url, `https://${req.headers.host}`);
  const raw = url.searchParams.get('date');
  const date = /^\d{8}$/.test(raw || '') ? raw : sportsDay();

  res.setHeader('Access-Control-Allow-Origin', '*');

  const sports = Object.keys(SPORTS);
  const boards = await Promise.allSettled(
    sports.map(async (sport) => normalizeScoreboard(sport, await fetchJson(scoreboardUrl(sport, date), LIMIT_MS)))
  );
  if (boards.every((b) => b.status === 'rejected')) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(502).json({ error: String(boards[0].reason?.message || boards[0].reason) });
  }

  const games = [];
  const missing = new Set();   // sports with a scoreboard or roster that didn't load
  boards.forEach((board, i) => {
    if (board.status === 'fulfilled') games.push(...board.value);
    else missing.add(sports[i]);
  });

  // Only pull rosters for teams actually playing today.
  const teams = new Map();
  for (const g of games) {
    for (const side of ['home', 'away']) {
      if (g[side].id) teams.set(`${g.sport}:${g[side].id}`, { sport: g.sport, id: g[side].id, abbr: g[side].abbr, eventId: g.id });
    }
  }

  const rosters = await Promise.all(
    [...teams.values()].map(async (t) => ({ ...t, players: await rosterFor(t.sport, t.id) }))
  );

  const players = [];
  for (const t of rosters) {
    if (!t.players) missing.add(t.sport);
    for (const p of t.players || []) {
      players.push({ ...p, sport: t.sport, teamId: t.id, teamAbbr: t.abbr, eventId: t.eventId });
    }
  }

  // Vercel shares this answer between everyone, so an incomplete one can't stay long.
  res.setHeader('Cache-Control', missing.size
    ? 'public, s-maxage=15, stale-while-revalidate=15'
    : 'public, s-maxage=600, stale-while-revalidate=3600');
  res.status(200).json({ date, fetchedAt: Date.now(), games, players, missing: [...missing] });
}
