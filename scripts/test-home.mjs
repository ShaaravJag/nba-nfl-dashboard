// Proves Home shows the right games in the right order, says so when something is
// missing, and announces each change to a bet once. Nothing here uses the network.
import { readFile } from 'node:fs/promises';
import { scoreboardHtml, boxScoreHtml, otherGamesHtml } from '../public/scores.js';
import { gamesHtml, isToday, nextTry, onHome, todaysGames } from '../public/home.js';
import { isOld, labelFor, refreshMessage } from '../public/fresh.js';
import { sportsDay } from '../public/saved.js';

let failures = 0;
function check(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `\n        expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`}`);
}

const side = (abbr, extra = {}) => ({ id: abbr, abbr, name: abbr, short: abbr, score: 0, logo: '', record: '1-1', winner: false, linescores: [], ...extra });
/** A game as the API returns it. */
const game = (id, sport, state, start, extra = {}) => ({
  id, sport, state, start, broadcast: '', odds: null, home: side(`${id}H`), away: side(`${id}A`),
  statusDetail: { pre: '1/3 - 1:00 PM EST', in: '5:49 - 2nd', post: 'Final' }[state], ...extra,
});
const CSS = await readFile(new URL('../public/styles.css', import.meta.url), 'utf8');

// ---------------------------------------------------------- tiles
{
  const board = (games) => ({ sport: 'nfl', week: 18, data: { sport: 'nfl', games } });
  const pinned = scoreboardHtml(board([game('1', 'nfl', 'pre', '2027-01-03T18:00Z')]), { legCounts: new Map(), pins: { 'nfl:1': 1 } });
  const star = pinned.match(/<svg class="i ([\w-]+)"[^>]*><use href="#i-star"/)?.[1];
  check('The star on a pinned game is filled in', new RegExp(`\\.i\\.${star} \\{[^}]*fill: currentColor`).test(CSS), true);
  check('... with a class that nothing else on the page is styled by', new RegExp(`(^|[\\s,])\\.${star}\\b`, 'm').test(CSS), false);

  // ESPN lists a game with no time yet at midnight Eastern, and says TBD.
  const tbd = game('2', 'nfl', 'pre', '2027-01-10T05:00Z', { statusDetail: 'TBD', injuries: [] });
  const clock = (html, name) => html.match(new RegExp(`class="${name}">([^<]*)<`))?.[1];
  const none = { legCounts: new Map(), pins: {} };
  check('A game with no time yet says TBD on its tile', clock(scoreboardHtml(board([tbd]), none), 'gt-clock'), 'TBD');
  check('... in the strip above a box score', clock(otherGamesHtml([tbd], 'x'), 'gs-clock'), 'TBD');
  check('... and at the top of its box score', clock(boxScoreHtml(tbd, { side: 'away', tracked: new Map() }), 'bh-status'), 'TBD');
  const timed = game('3', 'nfl', 'pre', '2027-01-03T18:00Z');
  check('A game with a time still shows it', clock(scoreboardHtml(board([timed]), none), 'gt-clock'),
    new Date(timed.start).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }));
}

// ---------------------------------------------------------- which games are today's
const WEEK = [
  game('thu', 'nfl', 'pre', '2027-01-01T01:15Z'), game('sat', 'nfl', 'pre', '2027-01-02T21:30Z'),
  game('sun', 'nfl', 'pre', '2027-01-03T18:00Z'), game('sunNight', 'nfl', 'pre', '2027-01-04T01:20Z'),
  game('mon', 'nfl', 'pre', '2027-01-05T01:15Z'),
];
const MIN = 60 * 1000;
const NOW = Date.parse('2027-01-03T17:00Z');
/** A sport's board as Home holds it. */
const board = (sport, games, extra = {}) => ({ data: { sport, today: '20270103', games }, at: NOW, saved: false, error: null, ...extra });
const EMPTY = { data: null, at: 0, saved: false, error: null };
const ids = (games) => games.map((g) => g.id);
{
  const on = (now) => ids(WEEK.filter((g) => isToday(g, sportsDay(new Date(now)))));
  check("Sunday shows Sunday's NFL games, the night game included", on('2027-01-03T17:00Z'), ['sun', 'sunNight']);
  check('A Monday night game still shows after midnight', on('2027-01-05T05:30Z'), ['mon']);
  check('... until 5:59am Eastern', on('2027-01-05T10:59Z'), ['mon']);
  check('... and is gone at 6:00am', on('2027-01-05T11:00Z'), []);
  check("The day is the server's, not this device's", ids(todaysGames(board('nfl', WEEK, { data: { sport: 'nfl', today: '20270102', games: WEEK } }))), ['sat']);
  const tbd = game('tbd', 'nfl', 'pre', '2027-01-10T05:00Z', { statusDetail: 'TBD' });
  check('A game with no time yet is never today, on the day it is listed or the one before', ['20270109', '20270110'].map((day) => isToday(tbd, day)), [false, false]);
  check('Nor is one whose start is missing or damaged', [undefined, '', 'soon'].map((start) => isToday({ ...tbd, statusDetail: '', start }, '20270110')), [false, false, false]);
  check('A sport that has not loaded has no games', todaysGames(EMPTY), []);
}

// ---------------------------------------------------------- what Home shows
const NBA = [game('b1', 'nba', 'pre', '2027-01-04T00:00Z')];
const draw = (nba, nfl, ctx = {}) => gamesHtml({ nba, nfl }, { legCounts: new Map(), pins: {}, now: NOW, ...ctx });
/** What it says, in order: messages, and the games between them. */
const says = (html) => [...html.matchAll(/data-open-game="\w+:(\w+)"|class="(home-note|title|note)"[^>]*>([^<]*)<|class="skel-tile"|data-(retry|goto="games")/g)]
  .map((m) => m[1] ?? m[3] ?? (m[4] ? `[${m[4]}]` : 'loading')).filter((x, i, all) => x !== 'loading' || all[i - 1] !== 'loading');
const local = (iso) => { const d = new Date(iso); return `${d.toLocaleDateString('en-US', { weekday: 'long' })}, ${d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`; };
{
  const at = (h) => `2027-01-03T${h}:00Z`;
  const nba = [game('bFinal', 'nba', 'post', at('17')), game('bLive', 'nba', 'in', at('20')), game('bBet', 'nba', 'in', at('21')), game('bLater', 'nba', 'pre', at('23')), game('bPin', 'nba', 'post', at('18'))];
  const nfl = [game('fLive', 'nfl', 'in', at('18')), game('fFinal', 'nfl', 'post', at('16')), game('fBetLater', 'nfl', 'pre', '2027-01-04T01:20Z')];
  const html = draw(board('nba', nba), board('nfl', nfl), { pins: { 'nba:bPin': 1 }, legCounts: new Map([['bBet', 1], ['fBetLater', 2]]) });
  check('Both sports in one grid: pinned, live with bets, live, later with bets, later, finished', says(html),
    ['bPin', 'bBet', 'fLive', 'bLive', 'fBetLater', 'bLater', 'fFinal', 'bFinal']);
  check('Every tile names its sport', [...html.matchAll(/data-open-game="(\w+):|class="gt-tag">(\w+)</g)].map((m) => (m[1] ?? m[2]).toLowerCase()),
    ['nba', 'nba', 'nba', 'nba', 'nfl', 'nfl', 'nba', 'nba', 'nfl', 'nfl', 'nba', 'nba', 'nfl', 'nfl', 'nba', 'nba']);
  check('... but not on Games, where you picked the sport', scoreboardHtml({ sport: 'nba', data: { sport: 'nba', games: nba } }, { legCounts: new Map() }).includes('gt-tag'), false);
}
{
  const sun = WEEK.filter((g) => g.id !== 'thu').map((g) => ({ ...g, state: g.id === 'sat' ? 'post' : 'pre' }));
  const wed = (games) => ({ ...board('nfl', games), data: { sport: 'nfl', today: '20261230', games } });
  const nbaWed = { ...board('nba', []), data: { sport: 'nba', today: '20261230', games: [game('b1', 'nba', 'pre', '2026-12-31T00:00Z')] } };
  check('No NFL today: a line under the games says so, and when the next one is', draw(nbaWed, wed(WEEK)).includes('gtile') && says(draw(nbaWed, wed(WEEK))),
    ['b1', `No NFL games today. Next: ${local('2027-01-01T01:15Z')}.`]);
  const tuesday = { ...board('nfl', []), data: { sport: 'nfl', today: '20270105', games: WEEK.map((g) => ({ ...g, state: 'post' })) } };
  check("Once the week's games are over, there is no next one to name", says(draw(board('nba', NBA), tuesday)), ['b1', 'No NFL games today.']);
  check('Nor is a game with no time yet named', says(draw(nbaWed, wed([game('t', 'nfl', 'pre', '2027-01-10T05:00Z', { statusDetail: 'TBD' })]))), ['b1', 'No NFL games today.']);
  check('No NBA today: only that, since its next game day is not known', says(draw(board('nba', []), board('nfl', sun))), ['sun', 'sunNight', 'No NBA games today.']);
  check('Nothing at all today: says so once, with the next NFL game and a way to Games', says(draw({ ...nbaWed, data: { ...nbaWed.data, games: [] } }, wed(WEEK))),
    ['No games today', `Next NFL game: ${local('2027-01-01T01:15Z')}.`, '[goto="games"]']);
  check('... or without it, if there is none', says(draw(board('nba', []), tuesday)), ['No games today', '[goto="games"]']);
}
{
  const failed = { ...EMPTY, error: 'down' };
  check('Nothing has loaded yet: placeholders', says(draw(EMPTY, EMPTY)), ['loading']);
  check('One sport still loading: the other shows meanwhile', says(draw(board('nba', NBA), EMPTY)), ['Loading NFL games…', 'b1']);
  check('... with placeholders, if the other has no games', says(draw(board('nba', []), EMPTY)), ['loading', 'No NBA games today.']);
  check('One sport failed: the other shows, under a line that says so', says(draw(failed, board('nfl', WEEK))), ["Couldn't load NBA games. Retrying.", 'sun', 'sunNight']);
  check('... even if the other has no games', says(draw(board('nba', []), failed)), ["Couldn't load NFL games. Retrying.", 'No NBA games today.']);
  check('Both failed: says so, with a way to try again', says(draw(failed, failed)), ["Couldn't load scores", 'Check your connection. Retrying automatically.', '[retry]']);
  check('One failed and one still loading: placeholders under the line', says(draw(failed, EMPTY)), ["Couldn't load NBA games. Retrying.", 'loading']);
  const none = (age, error) => board('nfl', [], { at: NOW - age, error });
  check('"No NFL games today" survives one failed refresh', says(draw(board('nba', NBA), none(MIN, 'down'))), ['b1', 'No NFL games today.']);
  check('... but not once the answer is out of date', says(draw(board('nba', NBA), none(4 * MIN, 'down'))), ["Couldn't load NFL games. Retrying.", 'b1']);
  check('Old scores stay on screen when a refresh fails', says(draw(board('nba', NBA, { at: NOW - 60 * MIN, error: 'down' }), board('nfl', WEEK))), ['sun', 'b1', 'sunNight']);
}

// ---------------------------------------------------------- how often each sport is asked for
{
  const live = board('nfl', WEEK.map((g) => ({ ...g, state: g.id === 'sun' ? 'in' : 'pre' })));
  check('Every 10 seconds with one of its games live, otherwise every minute', [nextTry(live), nextTry(board('nfl', WEEK))], [10000, 60000]);
  check("A live game from another day doesn't count", nextTry(board('nfl', [game('x', 'nfl', 'in', '2027-01-02T18:00Z')])), 60000);
  const failing = (b) => [0, 1, 2, 3, 4, 9].map((fails) => nextTry({ ...b, error: 'down', fails }) / 1000);
  check('With nothing loaded it tries again after 2, 4, 8 and 16 seconds, then every 30', failing(EMPTY), [2, 4, 8, 16, 30, 30]);
  check('... and the same with only a saved copy', failing({ ...live, saved: true }), [2, 4, 8, 16, 30, 30]);
  check('... but at the usual pace if it has loaded since opening', failing(live), [10, 10, 10, 10, 10, 10]);
}

// ---------------------------------------------------------- how old Home is
{
  const nbaLive = [game('b1', 'nba', 'in', '2027-01-03T18:00Z')];
  const nflLive = [game('f1', 'nfl', 'in', '2027-01-03T18:00Z')];
  const label = (nba, nfl) => labelFor(onHome({ nba, nfl }), NOW).text;
  const old = (nba, nfl) => onHome({ nba, nfl }).filter((t) => isOld(t, NOW)).map((t) => t.where);
  const aged = (sport, games, min) => board(sport, games, { at: NOW - min * MIN });
  check('Both current: Live', label(board('nba', nbaLive), board('nfl', nflLive)), 'Live');
  check('One old: its age', label(board('nba', nbaLive), aged('nfl', nflLive, 4)), '4 min old');
  check('... and only its games are marked old', old(board('nba', nbaLive), aged('nfl', nflLive, 4)), ['.gtile[data-open-game^="nfl:"]']);
  check('Both old: the older one', label(aged('nba', nbaLive, 9), aged('nfl', nflLive, 4)), '9 min old');
  check("A sport with no games on screen doesn't count", label(board('nba', nbaLive), aged('nfl', [], 60)), 'Live');
  check("Nor does its live game from another day", label(board('nba', NBA), board('nfl', [game('x', 'nfl', 'in', '2027-01-02T18:00Z')])), 'Up to date');
  check('Nothing loaded: no label', label(EMPTY, EMPTY), '');

  const both = onHome({ nba: board('nba', nbaLive), nfl: aged('nfl', nflLive, 4) });
  const message = (result) => refreshMessage({ bets: true, sync: true, ...result }, both, NOW);
  check('The refresh button says which sport failed, when the other worked', message({ screen: 'NFL games' }), "Refreshed, but NFL games didn't update.");
  check('... and when both failed, how old the scores are', message({ screen: false }), "Couldn't refresh. Scores are 4 min old.");
  check('... and still speaks up for bets and sync', [message({ screen: true, bets: false }), message({ screen: true, sync: false })],
    ["Refreshed, but your bets didn't update.", "Refreshed, but your bets didn't sync."]);
}

// ---------------------------------------------------------- opening on Home, and going back to it
{
  const page = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  check('Home is the first tab, and the one lit up while the app loads', [...page.matchAll(/class="tab( active)?[^"]*" data-tab="(\w+)"/g)].map((m) => m[2] + (m[1] ? ' (lit)' : '')),
    ['home (lit)', 'live', 'games', 'add', 'history']);
  const box = game('9', 'nba', 'pre', '2027-01-04T00:00Z', { injuries: [] });
  const back = (from) => boxScoreHtml(box, { side: 'away', tracked: new Map(), from }).match(/data-back>.*?<\/svg>(\w+)</)?.[1];
  check('Back on a box score names where it was opened', ['home', 'live', 'games', null].map(back), ['Home', 'Bets', 'Games', 'Games']);
}

console.log(`\n${failures === 0 ? 'All checks passed.' : `${failures} FAILED`}\n`);
process.exit(failures === 0 ? 0 : 1);
