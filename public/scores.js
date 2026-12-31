// HTML builders for the Games tab and the box score. Pure functions of the data
// they are handed -- app.js owns fetching, polling and state, the same split
// markets.js has for settlement.

import { icon } from './ui.js';
import { followButtonHtml, follows, isYours } from './teams.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// Which box-score cells a bet rides on, so the view can outline them. NBA
// columns are ESPN's labels; NFL columns are "group:LABEL" because the same
// label (YDS, TD) appears in several tables.
export const MARKET_COLUMNS = {
  'nba.pts': ['PTS'], 'nba.reb': ['REB'], 'nba.ast': ['AST'], 'nba.fg3m': ['3PT'], 'nba.stl': ['STL'],
  'nba.blk': ['BLK'], 'nba.to': ['TO'], 'nba.min': ['MIN'], 'nba.fgm': ['FG'], 'nba.fga': ['FG'],
  'nba.ftm': ['FT'], 'nba.fg3a': ['3PT'], 'nba.oreb': ['OREB'], 'nba.dreb': ['DREB'], 'nba.pf': ['PF'],
  'nba.pm': ['+/-'], 'nba.pra': ['PTS', 'REB', 'AST'], 'nba.pr': ['PTS', 'REB'], 'nba.pa': ['PTS', 'AST'],
  'nba.ra': ['REB', 'AST'], 'nba.sb': ['STL', 'BLK'], 'nba.dd': ['PTS', 'REB', 'AST'], 'nba.td3': ['PTS', 'REB', 'AST'],
  'nfl.passYds': ['passing:YDS'], 'nfl.passTd': ['passing:TD'], 'nfl.cmp': ['passing:C/ATT'],
  'nfl.passAtt': ['passing:C/ATT'], 'nfl.passInt': ['passing:INT'], 'nfl.rushYds': ['rushing:YDS'],
  'nfl.rushAtt': ['rushing:CAR'], 'nfl.rushTd': ['rushing:TD'], 'nfl.rushLong': ['rushing:LONG'],
  'nfl.rec': ['receiving:REC'], 'nfl.recYds': ['receiving:YDS'], 'nfl.recTd': ['receiving:TD'],
  'nfl.tgt': ['receiving:TGTS'], 'nfl.recLong': ['receiving:LONG'],
  'nfl.rushRecYds': ['rushing:YDS', 'receiving:YDS'], 'nfl.passRushYds': ['passing:YDS', 'rushing:YDS'],
  'nfl.anytimeTd': ['rushing:TD', 'receiving:TD'], 'nfl.tackles': ['defensive:TOT'],
  'nfl.sacks': ['defensive:SACKS'], 'nfl.intCaught': ['interceptions:INT'], 'nfl.kickPts': ['kicking:PTS'],
  'nfl.fgm': ['kicking:FG'], 'nfl.xpm': ['kicking:XP'], 'nfl.longFg': ['kicking:LONG'],
};

const NFL_TITLES = {
  passing: 'Passing', rushing: 'Rushing', receiving: 'Receiving', fumbles: 'Fumbles',
  defensive: 'Defense', interceptions: 'Interceptions', kickReturns: 'Kick Returns',
  puntReturns: 'Punt Returns', kicking: 'Kicking', punting: 'Punting',
};

// --- shared bits ------------------------------------------------------------

function startTime(iso) {
  const d = iso ? new Date(iso) : null;
  return d && !Number.isNaN(d.getTime()) ? d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '';
}

/** ESPN lists a game with no time yet at midnight Eastern, with "TBD" where the time would be. */
export const unscheduled = (g) => g.state === 'pre' && /\bTBD\b/.test(g.statusDetail || '');

// ESPN writes "5:49 - 2nd"; REAL writes "5:49 2nd". Halftime, end-of-quarter
// and overtime labels pass straight through.
function statusText(g) {
  if (unscheduled(g)) return 'TBD';
  if (g.state === 'pre') return startTime(g.start) || g.statusDetail || '';
  if (g.state === 'post') return g.statusDetail || 'Final';
  return String(g.statusDetail || '').replace(' - ', ' ');
}

// "COACH'S DECISION" -> "Coach's Decision" (a plain \b capitalises the S).
const titleCase = (s) => String(s || '').toLowerCase().replace(/(^|[\s-])([a-z])/g, (_, gap, c) => gap + c.toUpperCase());

const oddsText = (odds) => [odds?.spread, odds?.total != null ? `O/U ${odds.total}` : null].filter(Boolean);

// --- Games tab --------------------------------------------------------------

export const pinKey = (g) => `${g.sport}:${g.id}`;

const PIN_DAYS = 3;          // pinned games drop off after this, so finished ones don't pile up

// { "nba:401909868": pinnedAt }, minus anything older than PIN_DAYS.
export function freshPins(pins) {
  const cutoff = Date.now() - PIN_DAYS * 86400000;
  return Object.fromEntries(Object.entries(pins || {}).filter(([, at]) => at > cutoff));
}

// Pinned games, then games of teams you follow, then the rest. The last two each
// go live (your bets first), upcoming (your bets first), then finals -- a
// finished bet game drops in with the other finals. Each group runs earliest
// start first.
const STATE_RANK = { in: 1, pre: 3, post: 5 };
export function sortGames(games, { pins = {}, legCounts = new Map() } = {}) {
  const group = (g) => {
    if (pins[pinKey(g)]) return 0;
    const rank = (STATE_RANK[g.state] ?? 3) + (isYours(pins, g) ? 0 : 5);
    return g.state === 'post' || legCounts.get(g.id) ? rank : rank + 1;
  };
  return [...games].sort((a, b) => group(a) - group(b)
    || String(a.start).localeCompare(String(b.start)) || String(a.id).localeCompare(String(b.id)));
}

const HEART = `<span class="gt-fav" role="img" aria-label="Following">${icon('heart', 'solid')}</span>`;

// The clock sits alone in the top-right corner, beside the first score, so
// both team names get the tile's full width (a status column down the side
// cut "Timberwolves" to "Timber…" on a phone). Network, odds and your legs go
// in a footer.
function tileHtml(g, { legCounts, pins, tagged }) {
  const legs = legCounts.get(g.id);
  const pinned = !!pins[pinKey(g)];
  const pre = g.state === 'pre';
  const final = g.state === 'post';
  const side = (s) => {
    const ball = g.possession && g.possession === s.id ? '<span class="ball" title="Has the ball"></span>' : '';
    const num = pre ? `<span class="gt-rec">${esc(s.record)}</span>` : `<span class="gt-score" data-k="gt:${esc(g.id)}:${esc(s.id)}">${s.score}</span>`;
    const logo = s.logo ? `<img src="${esc(s.logo)}" alt="" loading="lazy">` : '<span class="gt-logo"></span>';
    return `<div class="gt-side${final && !s.winner ? ' lose' : ''}">${logo}
      <div class="gt-num">${num}${ball}<div class="gt-name">${follows(pins, g.sport, s.id) ? HEART : ''}${esc(s.short || s.abbr)}</div></div></div>`;
  };
  const foot = [];
  if (tagged) foot.push(`<span class="gt-tag">${esc(g.sport.toUpperCase())}</span>`);
  if (g.broadcast) foot.push(`<span class="gt-net">${esc(g.broadcast)}</span>`);
  if (g.downDistance) foot.push(`<span class="gt-net">${esc(g.downDistance)}</span>`);
  if (pre && oddsText(g.odds).length) foot.push(`<span class="gt-odds">${oddsText(g.odds).map(esc).join(' &middot; ')}</span>`);
  if (legs) foot.push(`<span class="gt-bets">${legs} leg${legs === 1 ? '' : 's'}</span>`);
  // Pinning lives inside the tile but must not open the game (see app.js).
  foot.push(`<span class="gt-pin${pinned ? ' on' : ''}" role="button" data-pin="${esc(pinKey(g))}" aria-label="${pinned ? 'Unpin' : 'Pin'} game">${icon('star', pinned ? 'solid' : '')}</span>`);
  const clock = g.state === 'in' ? `<span class="live-dot"></span>${esc(statusText(g))}` : esc(statusText(g));
  return `<button class="gtile ${esc(g.state)}${legs ? ' tracked' : ''}${pinned ? ' pinned' : ''}${g.redZone ? ' redzone' : ''}" data-open-game="${esc(g.sport)}:${esc(g.id)}">
    <div class="gt-clock">${clock}</div>
    ${side(g.away)}${side(g.home)}
    <div class="gt-foot">${foot.join('')}</div>
  </button>`;
}

/** The tiles, in order. ctx.tagged names each game's sport, for a grid that mixes them. */
export const gridHtml = (games, ctx) => `<div class="games-grid">${sortGames(games, ctx)
  .map((g) => tileHtml(g, ctx)).join('')}</div>`;

// Seven days around the server's sports day (Eastern, rolling over at 6am), not
// the phone's clock, so the strip and the slate always agree.
function dayStripHtml(today, selected) {
  if (!/^\d{8}$/.test(today || '')) return '';
  const base = Date.UTC(+today.slice(0, 4), +today.slice(4, 6) - 1, +today.slice(6, 8), 12);
  const days = [];
  for (let i = -3; i <= 3; i++) {
    const d = new Date(base + i * 86400000);
    const key = `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}`;
    const md = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
    const dow = d.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' });
    days.push(`<button class="day${key === selected ? ' on' : ''}${i === 0 ? ' today' : ''}" data-day="${key}"><span>${md}</span><b>${dow}</b></button>`);
  }
  return `<div class="day-strip">${days.join('')}</div>`;
}

function weekNavHtml(number, meta) {
  if (!number) return '';
  const known = meta && meta.number === number;
  const first = meta?.first ?? 1;
  const last = meta?.last ?? 18;
  const arrow = (to, name, label) => (to >= first && to <= last
    ? `<button class="icon-btn" data-week="${to}" aria-label="${label}">${icon(name)}</button>`
    : '<span class="icon-btn" style="visibility:hidden"></span>');
  return `<div class="week-nav">${arrow(number - 1, 'left', 'Previous week')}
    <div class="wk"><b>${esc(known ? meta.label : `Week ${number}`)}</b><span>${esc(known ? meta.detail : '')}</span></div>
    ${arrow(number + 1, 'right', 'Next week')}</div>`;
}

// NFL weeks read best split by day: Thursday night, Sunday, Monday night.
function byDay(games) {
  const days = new Map();
  for (const g of [...games].sort((a, b) => String(a.start).localeCompare(String(b.start)))) {
    const label = new Date(g.start).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });
    if (!days.has(label)) days.set(label, []);
    days.get(label).push(g);
  }
  return [...days];
}

// Placeholder tiles shaped like the real ones while the slate loads.
export function skeletonGrid() {
  const side = '<div class="skel-row"><span class="skel round" style="width:26px;height:26px"></span><span class="skel" style="width:48%;height:14px"></span></div>';
  const tile = `<div class="skel-tile">${side}${side}<span class="skel" style="width:60%;height:8px"></span></div>`;
  return `<div class="games-grid" aria-label="Loading games">${tile.repeat(6)}</div>`;
}

/** The sport switch, plus Scores / Fantasy under NFL. */
export function gamesTopHtml(sport, view = 'scores') {
  const sportSeg = `<div class="seg">${['nba', 'nfl'].map((s) =>
    `<button class="${s === sport ? 'on' : ''}" data-sport="${s}">${s.toUpperCase()}</button>`).join('')}</div>`;
  if (sport !== 'nfl') return sportSeg;
  return `${sportSeg}<div class="seg sub">${[['scores', 'Scores', 'games'], ['fantasy', 'Fantasy', 'fantasy']].map(([v, label, tab]) =>
    `<button class="${v === view ? 'on' : ''}" data-goto="${tab}">${label}</button>`).join('')}</div>`;
}

export function scoreboardHtml(scores, { legCounts, pins = {} }) {
  const ctx = { legCounts, pins };
  const { sport, data } = scores;
  const sportSeg = gamesTopHtml(sport);
  const nav = sport === 'nfl' ? weekNavHtml(scores.week, scores.weekMeta) : dayStripHtml(scores.today, scores.date);

  let body;
  if (!data) {
    body = scores.error
      ? `<div class="empty"><div class="title">Couldn't load scores</div><div class="note">${esc(scores.error)} Retrying automatically.</div><button class="btn ghost sm" data-retry style="margin-top:14px">Try again</button></div>`
      : skeletonGrid();
  } else if (!data.games.length) {
    body = `<div class="empty"><div>No ${sport.toUpperCase()} games ${sport === 'nfl' ? 'this week' : 'on this day'}.</div></div>`;
  } else if (sport === 'nfl') {
    body = byDay(data.games).map(([day, games]) => `<div class="day-head">${esc(day)}</div>${gridHtml(games, ctx)}`).join('');
  } else {
    body = gridHtml(data.games, ctx);
  }
  return `<div class="games-top">${sportSeg}${nav}</div>${body}`;
}

// --- box score --------------------------------------------------------------

function boxHeaderHtml(b, pins) {
  const final = b.state === 'post';
  const team = (s) => `<div class="bh-team${final && !s.winner ? ' lose' : ''}">
      ${s.logo ? `<img src="${esc(s.logo)}" alt="">` : ''}
      <div class="bh-abbr">${esc(s.abbr)}</div><div class="bh-rec">${esc(s.record)}</div></div>`;
  const score = (s) => `<div class="bh-score${final && !s.winner ? ' lose' : ''}"><span data-k="bh:${esc(s.abbr)}">${b.state === 'pre' ? '' : s.score}</span></div>`;
  const live = b.state === 'in';
  return `<div class="box-head">
    ${team(b.away)}${score(b.away)}
    <div class="bh-mid"><div class="bh-status${live ? ' live' : ''}">${live ? '<span class="live-dot"></span>' : ''}${esc(statusText(b))}</div>
      ${b.broadcast ? `<div class="bh-net">${esc(b.broadcast)}</div>` : ''}</div>
    ${score(b.home)}${team(b.home)}
    ${followButtonHtml(pins, b.sport, b.away.id, 'away')}${followButtonHtml(pins, b.sport, b.home.id, 'home')}
  </div>`;
}

function linescoreHtml(b) {
  const played = Math.max(b.away.linescores.length, b.home.linescores.length);
  if (!played) return '';
  const n = Math.max(4, played);   // regulation always shows, future quarters blank
  const label = (i) => (i < 4 ? String(i + 1) : i === 4 ? 'OT' : `${i - 3}OT`);
  const cells = (s) => Array.from({ length: n }, (_, i) => `<td>${s.linescores[i] ?? ''}</td>`).join('');
  return `<table class="linescore"><thead><tr><th></th>${Array.from({ length: n }, (_, i) => `<th>${label(i)}</th>`).join('')}<th>T</th></tr></thead>
    <tbody>${[b.away, b.home].map((s) => `<tr><td class="ls-team">${esc(s.abbr)}</td>${cells(s)}<td class="ls-t">${s.score}</td></tr>`).join('')}</tbody></table>`;
}

export const playerUrl = (sport, id) => `https://www.espn.com/${sport}/player/_/id/${encodeURIComponent(id)}`;

function playerRowHtml(r, labels, colKey, tracked, state, sport, starterDot = false) {
  const marks = tracked.get(r.id);
  const dot = starterDot && r.starter ? '<span class="starter-dot" title="Started the game"></span>' : '';
  const name = `<td class="name">${dot}<a class="pn" href="${esc(playerUrl(sport, r.id))}" target="_blank" rel="noopener">${esc(r.short)}</a>`
    + `${r.jersey ? `<span class="jn">#${esc(r.jersey)}</span>` : ''}${r.ejected ? '<span class="ej">EJ</span>' : ''}</td>`;
  if (r.dnp) {
    // ESPN flags unused players DNP mid-game too; its site only calls it a DNP
    // once the game is over.
    const note = state === 'post' ? `DNP — ${titleCase(r.reason || "Coach's decision")}` : 'Has not entered game';
    return `<tr class="dnp${marks ? ' tracked' : ''}">${name}<td class="dnp-note" colspan="${labels.length}">${esc(note)}</td></tr>`;
  }
  const cells = labels.map((l, i) => `<td${marks?.has(colKey(l)) ? ' class="hl"' : ''}>${esc(r.stats[i] ?? '')}</td>`).join('');
  return `<tr${marks ? ' class="tracked"' : ''}>${name}${cells}</tr>`;
}

function headRow(title, labels) {
  return `<tr class="sec"><th class="name">${esc(title)}</th>${labels.map((l) => `<th>${esc(l)}</th>`).join('')}</tr>`;
}

function totalsRows(group) {
  if (!group.totals.some(Boolean)) return '';
  const tot = `<tr class="tot"><td class="name">TEAM</td>${group.labels.map((_, i) => `<td>${esc(group.totals[i] ?? '')}</td>`).join('')}</tr>`;
  const pct = group.percents?.some(Boolean)
    ? `<tr class="pct"><td class="name"></td>${group.percents.map((p) => `<td>${esc(p)}</td>`).join('')}</tr>` : '';
  return tot + pct;
}

function teamTablesHtml(b, team, tracked) {
  if (!team?.groups.length) return '<div class="empty"><div class="note">No stats yet.</div></div>';
  if (b.sport === 'nba') {
    const g = team.groups[0];
    // While the game is on, the five on the floor lead the table and a dot marks
    // who started. Before tip-off and after the final there is no floor, so it's
    // ESPN's own Starters and Bench -- also the fallback if the lineup is unknown.
    const onFloor = b.state === 'in' ? g.rows.filter((r) => r.onCourt) : [];
    const live = onFloor.length > 0;
    const top = live ? onFloor : g.rows.filter((r) => r.starter);
    const rest = g.rows.filter((r) => !top.includes(r));    // ESPN order: sitting starters, subs, DNPs
    const row = (r) => playerRowHtml(r, g.labels, (l) => l, tracked, b.state, b.sport, live);
    return `<div class="box-scroll" data-scroll-key="${esc(team.abbr)}:players"><table class="box">
      ${headRow(live ? 'On court' : 'Starters', g.labels)}${top.map(row).join('')}
      ${headRow('Bench', g.labels)}${rest.map(row).join('')}
      ${totalsRows(g)}</table></div>
      ${live ? '<div class="box-legend"><span class="starter-dot"></span>Started the game</div>' : ''}`;
  }
  return team.groups.map((g) => {
    const row = (r) => playerRowHtml(r, g.labels, (l) => `${g.name}:${l}`, tracked, b.state, b.sport);
    return `<div class="box-scroll" data-scroll-key="${esc(team.abbr)}:${esc(g.name)}"><table class="box">
      ${headRow(NFL_TITLES[g.name] || g.title, g.labels)}${g.rows.map(row).join('')}${totalsRows(g)}</table></div>`;
  }).join('');
}

function teamStatsHtml(b) {
  const [away, home] = b.teams;
  if (!away?.teamStats.length) return '<div class="empty"><div class="note">Team stats appear once the game starts.</div></div>';
  // Paired by position, not label: NFL lists "Interceptions thrown" twice.
  return `<div class="panel tstats">
    <div class="ts-row ts-head"><span>${esc(b.away.abbr)}</span><span></span><span>${esc(b.home.abbr)}</span></div>
    ${away.teamStats.map((s, i) => `<div class="ts-row"><span>${esc(s.value)}</span><span class="ts-label">${esc(s.label)}</span><span>${esc(home?.teamStats[i]?.value ?? '')}</span></div>`).join('')}
  </div>`;
}

// One team's roster before tip-off: same pinned-name table as the box score,
// with anyone on the injury report flagged in their row.
function rosterHtml(b, team, list) {
  if (!list?.length) return '<div class="empty"><div class="note">Roster unavailable.</div></div>';
  const injured = new Map(b.injuries.map((i) => [i.id, i.status]));
  const labels = ['POS', 'HT', 'WT', 'AGE', 'EXP', 'COLLEGE'];
  const row = (p) => {
    const status = injured.get(p.id);
    const tag = status ? `<span class="ros-inj${/^out$/i.test(status) ? ' out' : ''}">${esc(status)}</span>` : '';
    const name = `<td class="name"><a class="pn" href="${esc(playerUrl(b.sport, p.id))}" target="_blank" rel="noopener">${esc(p.short)}</a>`
      + `${p.jersey ? `<span class="jn">#${esc(p.jersey)}</span>` : ''}${tag}</td>`;
    const exp = p.exp === 0 ? 'R' : p.exp;
    return `<tr>${name}${[p.pos, p.ht, p.wt.replace(' lbs', ''), p.age, exp, p.college].map((v) => `<td>${esc(v)}</td>`).join('')}</tr>`;
  };
  // NFL rosters keep ESPN's offense / defense / special teams split.
  const groups = new Map();
  for (const p of list) { const k = p.group || 'Roster'; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(p); }
  const body = [...groups].map(([title, players]) => `<tr class="sec"><th class="name">${esc(title)}</th>${labels.map((l) => `<th>${l}</th>`).join('')}</tr>${players.map(row).join('')}`).join('');
  return `<div class="box-scroll" data-scroll-key="${esc(team.abbr)}:roster"><table class="box roster">${body}</table></div>`;
}

function pregameHtml(b, side) {
  const odds = oddsText(b.odds);
  const teams = [b.away.abbr, b.home.abbr].map((abbr) => {
    const list = b.injuries.filter((i) => i.teamAbbr === abbr);
    if (!list.length) return '';
    return `<div class="inj-team">${esc(abbr)}</div>${list.map((i) => `<div class="inj-row">
      <span class="inj-name">${esc(i.name)}</span>
      <span class="inj-st${/^out$/i.test(i.status) ? ' out' : ''}">${esc(i.status)}</span>
      <span class="inj-why">${esc(i.detail)}</span></div>`).join('')}`;
  }).join('');
  // Rosters first (one team at a time, like the box score), injury report last.
  const shown = side === 'home' ? 'home' : 'away';
  const tabs = `<div class="seg box-seg">${['away', 'home'].map((s) => `<button class="${s === shown ? 'on' : ''}" data-box-side="${s}">${esc(b[s].abbr)}</button>`).join('')}</div>`;
  const roster = b.rosters ? rosterHtml(b, b[shown], b.rosters[shown === "home" ? 1 : 0]) : '';
  return `${odds.length ? `<div class="pg-odds">${odds.map(esc).join(' &middot; ')}</div>` : ''}
    ${b.venue ? `<div class="pg-venue">${esc(b.venue)}</div>` : ''}
    <div class="pg-note">The box score starts at ${b.sport === 'nfl' ? 'kickoff' : 'tip-off'}.</div>
    ${roster ? `${tabs}${roster}` : ''}
    ${teams ? `<div class="panel"><h3>Injury report</h3>${teams}</div>` : ''}`;
}

/**
 * The other games, as one sideways-scrolling row above a box score (REAL's
 * top strip): clock, logos, score, in the Games tab's order. Tapping one opens
 * it in place; the open game carries `on`.
 */
export function otherGamesHtml(games, currentId, ctx = {}) {
  if (!games?.length) return '';
  const pins = ctx.pins || {};
  const legCounts = ctx.legCounts || new Map();
  const chips = sortGames(games, { pins, legCounts }).map((g) => {
    const pre = g.state === 'pre';
    const side = (s) => `<span class="gs-team${g.state === 'post' && !s.winner ? ' lose' : ''}">${s.logo ? `<img src="${esc(s.logo)}" alt="" loading="lazy">` : ''}${pre ? esc(s.record) : s.score}</span>`;
    const clock = g.state === 'in' ? `<span class="live-dot"></span>${esc(statusText(g))}` : esc(statusText(g));
    const cls = [g.id === currentId && 'on', pins[pinKey(g)] && 'pinned', legCounts.get(g.id) && 'tracked'].filter(Boolean).join(' ');
    return `<button class="gs-chip ${cls}" data-open-game="${esc(g.sport)}:${esc(g.id)}">
      <span class="gs-clock">${clock}</span><span class="gs-score">${side(g.away)}<span class="gs-dash">-</span>${side(g.home)}</span></button>`;
  });
  return `<div class="gstrip" data-scroll-key="gstrip">${chips.join('')}</div>`;
}

export function boxScoreHtml(b, { side, tracked, error, from, wide = false, feedPanel = '', strip = '', gameStrip = '', pins = {} }) {
  const back = `${gameStrip}<button class="back-btn" data-back>${icon('left')}${{ home: 'Home', live: 'Bets' }[from] || 'Games'}</button>`;
  if (!b) {
    if (error) return `${back}<div class="empty"><div class="title">${esc(error)}</div><div class="note">Retrying automatically.</div><button class="btn ghost sm" data-retry style="margin-top:14px">Try again</button></div>`;
    const line = (w) => `<span class="skel" style="width:${w}%"></span>`;
    return `${back}<div class="skel-box" aria-label="Loading box score">
      <div class="skel-row" style="justify-content:space-between"><span class="skel round" style="width:40px;height:40px"></span><span class="skel" style="width:30%;height:22px"></span><span class="skel round" style="width:40px;height:40px"></span></div>
      ${line(100)}${line(100)}</div>
      <div class="skel-box">${[92, 84, 88, 76, 90, 70].map(line).join('')}</div>`;
  }
  const parts = [back, boxHeaderHtml(b, pins)];
  if (b.state !== 'pre') parts.push(linescoreHtml(b));
  if (b.run) {
    parts.push(`<div class="run-line"><b>${esc(b.run.teamAbbr)}</b> on a ${b.run.for}-${b.run.against} run <span>&middot; last ${esc(b.run.span)}</span></div>`);
  }
  if (b.state === 'pre') {
    parts.push(pregameHtml(b, side));
    return parts.join('');
  }

  // Wide screens put the feed beside the box score. On a phone it's the first
  // tab in one row with the teams, the way REAL does it, and the team tabs get
  // a one-line strip with the newest play.
  const onFeed = !wide && side === 'feed';
  const shown = side === 'feed' ? 'away' : side;
  const tab = (key, label) => {
    const on = key === 'feed' ? onFeed : !onFeed && key === shown;
    return `<button class="${on ? 'on' : ''}" data-box-side="${key}">${esc(label)}</button>`;
  };
  const teamTabs = tab('away', b.away.abbr) + tab('home', b.home.abbr) + tab('team', 'Team stats');
  const tables = shown === 'team' ? teamStatsHtml(b) : teamTablesHtml(b, b.teams[shown === 'home' ? 1 : 0], tracked);
  if (wide) {
    parts.push(`<div class="game-cols">
      <div class="col-box"><div class="seg box-seg">${teamTabs}</div>${tables}</div>
      <aside class="col-feed">${feedPanel}</aside></div>`);
  } else {
    parts.push(`<div class="seg box-seg">${tab('feed', 'Feed')}${teamTabs}</div>`);
    parts.push(onFeed ? feedPanel : strip + tables);
  }
  return parts.join('');
}
