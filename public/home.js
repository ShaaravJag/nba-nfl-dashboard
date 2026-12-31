// Home: your open bets, and today's games from both sports on one screen. Which
// games are today's, and the HTML. Pure functions of the data they are handed,
// like scores.js -- app.js owns fetching, timing and state.

import { sportsDay } from './saved.js';
import { isOld, thing } from './fresh.js';
import { esc, gridHtml, skeletonGrid, unscheduled } from './scores.js';
import { followsAny } from './teams.js';
import { betName, evaluateLeg, lastName, legName, sweatLine } from './markets.js';

export const SPORTS = ['nba', 'nfl'];

/** Did this game start on the sports day `today`? The NFL comes a week at a time. */
export function isToday(g, today) {
  // A game with no time yet is listed at midnight, which counts towards the day before.
  if (unscheduled(g)) return false;
  const start = Date.parse(g.start);
  return !Number.isNaN(start) && sportsDay(new Date(start)) === today;
}

/** Today's games on a sport's board: { data, at, saved, error }, with data null until it loads. */
export const todaysGames = ({ data }) => (data ? data.games.filter((g) => isToday(g, data.today)) : []);

/**
 * A board from before 6am is yesterday's, so it's treated as if nothing had
 * loaded. One that has only just missed it stays until its replacement arrives.
 */
function ifToday(board, now) {
  const over = isOld({ at: board.at }, now) && sportsDay(new Date(board.at)) !== sportsDay(new Date(now));
  return over ? { ...board, data: null } : board;
}
const bothToday = (boards, now) => Object.fromEntries(SPORTS.map((s) => [s, ifToday(boards[s], now)]));

/**
 * How long to wait before asking for a sport again, in ms. With nothing newer
 * than its saved copy it retries fast; `fails` counts those tries so far.
 */
export function nextTry(board, now = Date.now()) {
  const hasNew = ifToday(board, now).data && !board.saved;
  if (board.error && !hasNew) return Math.min(30000, 2000 * 2 ** (board.fails || 0));
  return todaysGames(board).some((g) => g.state === 'in') ? 10000 : 60000;
}

const openBets = (bets) => bets.filter((b) => !b.result);

/**
 * What's on Home that can go out of date, as fresh.js wants it. Each sport
 * arrives by itself, and a bet is as old as the oldest of its unfinished games.
 */
export function onHome(boards, { bets, games, gameAt }, now = Date.now()) {
  const today = bothToday(boards, now);
  const chips = openBets(bets).map((bet, i) => {
    const loaded = [...new Set(bet.legs.map((leg) => leg.eventId))].filter((id) => games[id]);
    const going = loaded.filter((id) => games[id].state !== 'post');
    return loaded.length && thing(`.home-bets > :nth-child(${i + 1})`,
      Math.min(...(going.length ? going : loaded).map((id) => gameAt[id])), loaded.map((id) => games[id]));
  });
  const tiles = SPORTS.filter((s) => todaysGames(today[s]).length)
    .map((s) => thing(`.gtile[data-open-game^="${s}:"]`, today[s].at, todaysGames(today[s])));
  return [...chips.filter(Boolean), ...tiles];
}

/** "Thursday, 8:15 PM", or '' if the board has no later game with a time. */
function nextStart({ data }) {
  const later = data.games.filter((g) => g.state === 'pre' && !unscheduled(g) && sportsDay(new Date(g.start)) > data.today);
  const start = later.map((g) => Date.parse(g.start)).sort((a, b) => a - b)[0];
  if (!start) return '';
  const d = new Date(start);
  return `${d.toLocaleDateString('en-US', { weekday: 'long' })}, ${d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
}

/** A card per open bet: its name and where it stands. flashOf gives a card its flash if one of its legs just hit. */
export const betsHtml = (bets, games, flashOf) => openBets(bets).map((bet) => {
  const single = bet.legs.length === 1 && bet.legs[0];
  const flash = flashOf(bet.legs);
  const live = bet.legs.some((leg) => games[leg.eventId]?.state === 'in');
  let line = sweatLine(bet, bet.legs.map((leg) => evaluateLeg(leg, games)));
  // The name is right above it.
  const who = single && `${lastName(single.playerName)} `;
  if (who && line.startsWith(who)) line = line.slice(who.length);
  return `<button class="gs-chip${flash.cls}"${flash.style} data-goto="live">
    <span class="gs-clock">${live ? '<span class="live-dot"></span>' : ''}${esc(single ? legName(single) : betName(bet))}</span><span class="hb-line">${esc(line)}</span></button>`;
}).join('');

const note = (text) => `<div class="home-note">${text}</div>`;

/** Every game today, and a line for each sport that's missing. boards is { nba, nfl }. */
export function gamesHtml(all, { legCounts, pins, now = Date.now() }) {
  const boards = bothToday(all, now);
  const games = SPORTS.flatMap((s) => todaysGames(boards[s]));
  const loading = SPORTS.filter((s) => !boards[s].data && !boards[s].error);
  // With no games to show an age on, an old "no games today" can't be told from a current one.
  const failed = SPORTS.filter((s) => boards[s].error
    && (!boards[s].data || (!todaysGames(boards[s]).length && isOld({ at: boards[s].at }, now))));
  const none = SPORTS.filter((s) => !loading.includes(s) && !failed.includes(s) && !todaysGames(boards[s]).length);

  if (failed.length === SPORTS.length) {
    return `<div class="empty"><div class="title">Couldn't load scores</div><div class="note">Check your connection. Retrying automatically.</div>
      <button class="btn ghost sm" data-retry style="margin-top:14px">Try again</button></div>`;
  }
  const next = none.includes('nfl') ? nextStart(boards.nfl) : '';
  if (none.length === SPORTS.length) {
    return `<div class="empty"><div class="title">No games today</div>${next ? `<div class="note">Next NFL game: ${next}.</div>` : ''}
      <button class="btn ghost sm" data-goto="games" style="margin-top:14px">See other days</button></div>`;
  }
  return [
    ...failed.map((s) => note(`Couldn't load ${s.toUpperCase()} games. Retrying.`)),
    ...(games.length ? loading.map((s) => note(`Loading ${s.toUpperCase()} games…`)) : []),
    games.length ? gridHtml(games, { legCounts, pins, tagged: true }) : loading.length ? skeletonGrid() : '',
    ...none.map((s) => note(`No ${s.toUpperCase()} games today.${s === 'nfl' && next ? ` Next: ${next}.` : ''}`)),
    games.length && !followsAny(pins) ? '<button class="home-follow" data-goto="settings">Follow your teams to see their games first</button>' : '',
  ].join('');
}
