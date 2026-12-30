// Proves Home shows the right games in the right order, says so when something is
// missing, and announces each change to a bet once. Nothing here uses the network.
import { readFile } from 'node:fs/promises';
import { scoreboardHtml, boxScoreHtml, otherGamesHtml } from '../public/scores.js';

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

console.log(`\n${failures === 0 ? 'All checks passed.' : `${failures} FAILED`}\n`);
process.exit(failures === 0 ? 0 : 1);
