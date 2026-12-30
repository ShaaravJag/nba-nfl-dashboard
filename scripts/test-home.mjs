// Proves Home shows the right games in the right order, says so when something is
// missing, and announces each change to a bet once. Nothing here uses the network.
import { mock } from 'node:test';
import { readFile } from 'node:fs/promises';
import { scoreboardHtml, boxScoreHtml, otherGamesHtml } from '../public/scores.js';
import { betsHtml, gamesHtml, isToday, nextTry, onHome, todaysGames } from '../public/home.js';
import { isOld, labelFor, refreshMessage } from '../public/fresh.js';
import { sportsDay } from '../public/saved.js';
import { createHold } from '../public/ui.js';
import { betNews, betStatus, evaluateLeg, newsText } from '../public/markets.js';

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

// ---------------------------------------------------------- left open overnight
{
  const six = Date.parse('2027-01-04T11:00Z');   // 6:00am Eastern on Monday
  const over = WEEK.map((g) => ({ ...g, state: 'post' }));
  const boards = (at, extra) => [board('nba', [game('b1', 'nba', 'post', '2027-01-03T18:00Z')], { at, ...extra }), board('nfl', over, { at, ...extra })];
  const at = (now, seen, extra) => says(draw(...boards(seen, extra), { now }));
  const sunday = ['b1', 'sun', 'sunNight'];
  check("Sunday's finished games still show at 5:59am, however long ago they arrived", at(six - 1, six - 300 * MIN), sunday);
  check("... but at 6am they're yesterday's, so Home says it's loading", at(six, six - 300 * MIN), ['loading']);
  check('... or that it failed', at(six, six - 300 * MIN, { error: 'down' }), ["Couldn't load scores", 'Check your connection. Retrying automatically.', '[retry]']);
  check('With the app open and refreshing, they stay until the new day arrives', at(six + MIN / 2, six - MIN / 2), sunday);
  const [nba, nfl] = boards(six - 300 * MIN, { error: 'down', fails: 0 });
  const none = { bets: [], games: {}, gameAt: {} };
  check("Yesterday's games have no say in the header's age", [onHome({ nba, nfl }, none, six - 1).length, onHome({ nba, nfl }, none, six).length], [2, 0]);
  check('... and a failed request is tried again as if nothing had loaded', [nextTry(nba, six - 1), nextTry(nba, six)], [60000, 2000]);
}

// ---------------------------------------------------------- how often each sport is asked for
{
  const live = board('nfl', WEEK.map((g) => ({ ...g, state: g.id === 'sun' ? 'in' : 'pre' })));
  check('Every 10 seconds with one of its games live, otherwise every minute', [nextTry(live, NOW), nextTry(board('nfl', WEEK), NOW)], [10000, 60000]);
  check("A live game from another day doesn't count", nextTry(board('nfl', [game('x', 'nfl', 'in', '2027-01-02T18:00Z')]), NOW), 60000);
  const failing = (b) => [0, 1, 2, 3, 4, 9].map((fails) => nextTry({ ...b, error: 'down', fails }, NOW) / 1000);
  check('With nothing loaded it tries again after 2, 4, 8 and 16 seconds, then every 30', failing(EMPTY), [2, 4, 8, 16, 30, 30]);
  check('... and the same with only a saved copy', failing({ ...live, saved: true }), [2, 4, 8, 16, 30, 30]);
  check('... but at the usual pace if it has loaded since opening', failing(live), [10, 10, 10, 10, 10, 10]);
}

// ---------------------------------------------------------- how old Home is
{
  const nbaLive = [game('b1', 'nba', 'in', '2027-01-03T18:00Z')];
  const nflLive = [game('f1', 'nfl', 'in', '2027-01-03T18:00Z')];
  const label = (nba, nfl) => labelFor(onHome({ nba, nfl }, { bets: [], games: {}, gameAt: {} }, NOW), NOW).text;
  const none = { bets: [], games: {}, gameAt: {} };
  const old = (nba, nfl) => onHome({ nba, nfl }, none, NOW).filter((t) => isOld(t, NOW)).map((t) => t.where);
  const aged = (sport, games, min) => board(sport, games, { at: NOW - min * MIN });
  check('Both current: Live', label(board('nba', nbaLive), board('nfl', nflLive)), 'Live');
  check('One old: its age', label(board('nba', nbaLive), aged('nfl', nflLive, 4)), '4 min old');
  check('... and only its games are marked old', old(board('nba', nbaLive), aged('nfl', nflLive, 4)), ['.gtile[data-open-game^="nfl:"]']);
  check('Both old: the older one', label(aged('nba', nbaLive, 9), aged('nfl', nflLive, 4)), '9 min old');
  check("A sport with no games on screen doesn't count", label(board('nba', nbaLive), aged('nfl', [], 60)), 'Live');
  check("Nor does its live game from another day", label(board('nba', NBA), board('nfl', [game('x', 'nfl', 'in', '2027-01-02T18:00Z')])), 'Up to date');
  check('Nothing loaded: no label', label(EMPTY, EMPTY), '');

  const both = onHome({ nba: board('nba', nbaLive), nfl: aged('nfl', nflLive, 4) }, none, NOW);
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

// ---------------------------------------------------------- news about your bets
// Two NBA games. Lillard plays in the first and James in the second.
const played = (pts1, pts2, state1 = 'in', state2 = 'in') => ({
  g1: { ...game('g1', 'nba', state1, '2027-01-03T18:00Z'), period: 3, clock: '5:00', players: { 1: { name: 'Damian Lillard', stats: { pts: pts1, min: 20 } } } },
  g2: { ...game('g2', 'nba', state2, '2027-01-03T18:00Z'), period: 3, clock: '5:00', players: { 2: { name: 'LeBron James', stats: { pts: pts2, min: 20 } } } },
});
const over = (id, n, line, extra = {}) => ({ id, sport: 'nba', market: 'nba.pts', side: 'over', line, eventId: `g${n}`, playerId: String(n), playerName: ['Damian Lillard', 'LeBron James'][n - 1], teamAbbr: 'POR', ...extra });
const bet = (id, ...legs) => ({ id, legs });
const PARLAY = bet('p', over('a', 1, 9.5), over('b', 2, 19.5));

/** Looks at the bets once per answer, as the app does, and returns what each look announced. */
function follow(bets, answers, seen = {}) {
  bets = structuredClone(bets);
  return answers.map((games) => {
    if (typeof games === 'function') { games(bets); return null; }
    const news = betNews(bets, games, seen);
    seen = news.seen;
    // Settled the way app.js does it: every game over, or one leg gone.
    for (const b of bets.filter((x) => !x.result)) {
      const results = b.legs.map((leg) => evaluateLeg(leg, games));
      const status = betStatus(results);
      if (status === 'lost' || results.every((r) => ['won', 'lost', 'push', 'void'].includes(r.status))) b.result = { status };
    }
    const done = news.bets.filter((b) => b.result);
    return newsText({ bets: done, legs: news.legs.filter((leg) => !done.some((b) => b.legs.includes(leg))) });
  }).filter((x) => x !== null);
}
{
  check('A leg that hits is announced once, by name', follow([PARLAY], [played(8, 5), played(10, 5), played(12, 5), played(14, 5)]), ['', 'Damian Lillard hit', '', '']);
  check('... not again when its game ends', follow([PARLAY], [played(8, 5), played(10, 5), played(10, 5, 'post')]), ['', 'Damian Lillard hit', '']);
  check('... or when a corrected stat takes it back for a moment', follow([PARLAY], [played(8, 5), played(10, 5), played(9, 5), played(10, 5)]), ['', 'Damian Lillard hit', '', '']);
  check('The last leg hitting and the bet winning at once is one message', follow([PARLAY], [played(12, 5, 'post'), played(12, 25, 'post', 'post')]), ['', '2-leg parlay won']);
  check('A bet that loses is announced once', follow([PARLAY], [played(8, 5), played(8, 5, 'post'), played(8, 5, 'post', 'post')]), ['', '2-leg parlay lost', '']);
  const under = bet('u', over('u1', 1, 9.5, { side: 'under' }));
  check('An under that wins at the final whistle is announced', follow([under], [played(8, 5), played(8, 5, 'post')]), ['', 'Damian Lillard bet won']);
  check('A push and a void are announced too', [
    follow([bet('x', over('x1', 1, 10))], [played(8, 5), played(10, 5, 'post')])[1],
    follow([bet('v', over('v1', 1, 9.5))], [played(8, 5), { g1: { ...played(0, 0, 'post').g1, players: { 1: { name: 'Damian Lillard', dnp: true, stats: {} } } } }])[1],
  ], ['Damian Lillard bet pushed', 'Damian Lillard bet voided']);
}
{
  check('What had already happened when the app opened is not announced', follow([PARLAY], [played(12, 25), played(13, 26)]), ['', '']);
  check('... nor a bet that had already ended', follow([PARLAY], [played(8, 5, 'post')]), ['']);
  check('... but it still tells you when that bet is decided later', follow([PARLAY], [played(12, 5), played(12, 5, 'post', 'post')]), ['', '2-leg parlay lost']);
  const { g1, g2 } = played(12, 5);
  check('A game that loads later than the others is new too, so its hit is old news', follow([PARLAY], [{ g2 }, { g1, g2 }]), ['', '']);
  check('... and so is the bet it ends', follow([PARLAY], [{ g2 }, { g1: played(8, 5, 'post').g1, g2 }]), ['', '']);
  check('A game missing from one answer is not forgotten', follow([PARLAY], [played(8, 5), { g2 }, { g1, g2 }]), ['', '', 'Damian Lillard hit']);
  check('A bet settled on another device is not announced here', follow([PARLAY], [played(8, 5), ([b]) => { b.result = { status: 'lost' }; }, played(8, 5, 'post')]), ['', '']);
  check('A bet added with a leg that already hit is not announced', follow([PARLAY], [played(8, 5), (b) => b.push(bet('n', over('n1', 1, 5.5), over('n2', 2, 30.5))), played(9, 5)]), ['', '']);
}
{
  const typed = bet('m', { id: 'm1', market: 'unsupported', rawLabel: 'First basket: Avdija' }, over('m2', 2, 19.5));
  const tap = (to) => ([b]) => { b.legs[0].manualStatus = to; };
  check('A leg you mark as hit yourself counts, each time you tap', follow([typed], [played(8, 5), tap('won'), played(8, 5), tap(null), played(8, 5), tap('won'), played(8, 5)]), ['', 'First basket: Avdija hit', '', 'First basket: Avdija hit']);
  check('... and marking it as missed loses the bet', follow([typed], [played(8, 5), tap('lost'), played(8, 5)]), ['', '2-leg parlay lost']);
  const same = bet('q', over('q1', 1, 9.5), over('q2', 2, 30.5));
  check('Two legs at once are one message, and a player on two bets is named once', [
    follow([PARLAY, bet('r', over('r1', 1, 5.5), over('r2', 2, 5.5), over('r3', 2, 40.5))], [played(4, 4), played(12, 6)])[1],
    follow([PARLAY, same], [played(8, 5), played(12, 5)])[1]], ['Damian Lillard and LeBron James hit', 'Damian Lillard hit']);
  check('Two bets at once are counted, next to a leg that hit', follow([PARLAY, same, bet('z', over('z1', 2, 5.5), over('z2', 2, 40.5))], [played(8, 5), played(8, 6, 'post')])[1], '2 bets lost · LeBron James hit');
  const ml = bet('t', { id: 't1', sport: 'nba', market: 'nba.moneyline', side: 'over', eventId: 'g1', teamAbbr: 'g1H' }, over('t2', 2, 19.5));
  const homeWins = played(8, 5, 'post'); homeWins.g1.home.score = 99;
  check('A leg on a team is named by its team and market', follow([ml], [played(8, 5), homeWins])[1], 'g1H Moneyline hit');
}

// ---------------------------------------------------------- the bets strip
{
  const chips = (html) => [...html.matchAll(/<button class="gs-chip([^"]*)"([^>]*)>.*?<\/button>/gs)]
    .map((m) => m[0].replace(/<span class="live-dot"><\/span>/, '• ').replace(/<\/span><span/, '</span> | <span').replace(/<[^>]+>/g, '').trim());
  const three = bet('three', over('s1', 1, 9.5), over('s2', 2, 19.5), over('s3', 2, 29.5));
  const single = bet('one', over('o1', 1, 14.5));
  const over_ = { ...bet('gone', over('g', 1, 5.5)), result: { status: 'won' } };
  const still = () => ({ cls: '', style: '' });
  const games = played(12, 5);
  const html = betsHtml([three, over_, single], games, still);
  check('One card per open bet, with its name and where it stands, and none for a settled one', chips(html),
    ['• 3-leg parlay | 1 of 3 hit · 2 to go', '• Damian Lillard | needs 3 more pts']);
  check('... with no live dot before the games start', chips(betsHtml([single], played(0, 0, 'pre', 'pre'), still)), ['Damian Lillard | Waiting on 1 game']);
  check('Tapping one opens Live', [...html.matchAll(/data-goto="(\w+)"/g)].map((m) => m[1]), ['live', 'live']);
  check('No open bets: no strip', [betsHtml([], {}, still), betsHtml([over_], games, still)], ['', '']);
  const lit = betsHtml([three, single], games, (legs) => (legs.some((l) => l.id === 's1') ? { cls: ' flash', style: ' style="animation-delay:-300ms"' } : still()));
  check('Only the card of the bet whose leg just hit flashes', [...lit.matchAll(/<button class="([^"]*)"( style="[^"]*")?/g)].map((m) => [m[1], m[2] || '']),
    [['gs-chip flash', ' style="animation-delay:-300ms"'], ['gs-chip', '']]);
  check('A name is shown as text, never as code', betsHtml([bet('h', over('h1', 1, 9.5, { playerName: '<img src=x>' }))], games, still).includes('<img'), false);

  const boards = { nba: board('nba', [game('b1', 'nba', 'in', '2027-01-03T18:00Z')]), nfl: board('nfl', []) };
  const at = (min1, min2) => ({ bets: [three, over_, single], games, gameAt: { g1: NOW - min1 * MIN, g2: NOW - min2 * MIN } });
  const old = (s) => onHome(boards, s, NOW).filter((t) => isOld(t, NOW)).map((t) => t.where);
  check('The strip counts towards the age in the header', [labelFor(onHome(boards, at(0, 0), NOW), NOW).text, labelFor(onHome(boards, at(0, 5), NOW), NOW).text], ['Live', '5 min old']);
  check('... and only a bet with a game that is out of date goes grey', old(at(0, 5)), ['.home-bets > :nth-child(1)']);
  check('... each card by itself', old(at(5, 0)), ['.home-bets > :nth-child(1)', '.home-bets > :nth-child(2)']);
  const done = { ...at(60, 0), games: { ...games, g1: played(12, 5, 'post').g1 } };
  check('A game that is over never makes its bet old', old(done), []);
  check('A bet whose games have not loaded has no age', onHome(boards, { bets: [single], games: {}, gameAt: {} }, NOW).length, 1);
}

// ---------------------------------------------------------- clicks survive an update
{
  mock.timers.enable({ apis: ['setTimeout'] });
  const page = new EventTarget();
  const seen = [];
  const draw = createHold(page);
  const does = (type) => page.dispatchEvent(new Event(type));
  const since = () => seen.splice(0);

  draw(() => seen.push('a'));
  check('With nothing pressed, an update shows at once', since(), ['a']);
  does('pointerdown');
  draw(() => seen.push('b'));
  draw(() => seen.push('c'));
  check('While you press, it waits', since(), []);
  does('pointerup');
  draw(() => seen.push('click'));   // what the click itself draws
  mock.timers.tick(0);
  check('... until the click is done, and then only the latest shows', since(), ['click', 'c']);
  mock.timers.tick(5000);
  check('... once', since(), []);
  does('pointerdown');
  draw(() => seen.push('d'));
  mock.timers.tick(999);
  const before = since();
  mock.timers.tick(1);
  check('Holding down delays an update by a second at most', [before, since()], [[], ['d']]);
  draw(() => seen.push('e'));
  check('... and the ones after it are not held', since(), ['e']);
  does('pointerup');
  does('pointerdown');
  does('pointercancel');
  mock.timers.tick(0);
  draw(() => seen.push('f'));
  check('Starting to scroll is not a press', since(), ['f']);
  mock.timers.reset();
}

// ---------------------------------------------------------- the name
{
  const page = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  const app = JSON.parse(await readFile(new URL('../public/manifest.json', import.meta.url), 'utf8'));
  const text = page.match(/class="brand">(.*?)<\/span>\s*<span class="pulse/s)[1].replace(/<[^>]+>/g, '');
  check('The header, browser tab and app are all called NBA/NFL Dashboard', [text, page.match(/<title>(.*?)</)[1], app.name], Array(3).fill('NBA/NFL Dashboard'));
  check('... and the icon says Dashboard', [app.short_name, page.match(/apple-mobile-web-app-title" content="([^"]*)/)[1]], ['Dashboard', 'Dashboard']);
  const about = page.match(/name="description" content="([^"]*)/)[1];
  check('Its description is about scores, not parlays', [about === app.description, /scores/i.test(about), /parlay|sportsbook/i.test(about)], [true, true, false]);
  check('The old name is gone', /Bet Tracker/.test(page + JSON.stringify(app)), false);
}

console.log(`\n${failures === 0 ? 'All checks passed.' : `${failures} FAILED`}\n`);
process.exit(failures === 0 ? 0 : 1);
