// Proves the teams you follow come first, stay followed, and never disturb the
// order of anything else. Nothing here uses the network.
import { readFile } from 'node:fs/promises';
import { boxScoreHtml, freshPins, scoreboardHtml, otherGamesHtml } from '../public/scores.js';
import { gamesHtml } from '../public/home.js';
import { TEAMS, follows, teamKey, teamButtonsHtml, toggleTeam } from '../public/teams.js';

let failures = 0;
function check(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `\n        expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`}`);
}

const side = (id) => ({ id, abbr: id, name: id, short: id, score: 0, logo: '', record: '1-1', winner: false, linescores: [] });
/** A game as the API returns it, between the teams with ids `away` and `home`. */
const game = (id, sport, state, hour, away = `${id}a`, home = `${id}h`, day = '27') => ({
  id, sport, state, start: `2026-12-${day}T${hour}:00Z`, broadcast: '', odds: null, away: side(away), home: side(home),
  statusDetail: { pre: '12/27 - 1:00 PM EST', in: '5:49 - 2nd', post: 'Final' }[state],
});
const follow = (...teams) => Object.fromEntries(teams.map((t) => [teamKey(...t.split(':')), 1]));

const NOW = Date.parse('2026-12-27T23:30:00Z');
const opened = (html) => [...html.matchAll(/data-open-game="\w+:([^"]+)"/g)].map((m) => m[1]);
const none = new Map();
/** The order of the same games on Home, on Games and in the strip above a box score. */
function orders(games, pins = {}, legCounts = none) {
  const board = (sport) => ({ data: { sport, today: '20261227', games: games.filter((g) => g.sport === sport) }, at: NOW, saved: false, error: null });
  return {
    home: opened(gamesHtml({ nba: board('nba'), nfl: board('nfl') }, { legCounts, pins, now: NOW })),
    nba: opened(scoreboardHtml({ sport: 'nba', ...board('nba') }, { legCounts, pins })),
    nfl: opened(scoreboardHtml({ sport: 'nfl', week: 16, ...board('nfl') }, { legCounts, pins })),
    strip: opened(otherGamesHtml(games.filter((g) => g.sport === 'nba'), 'x', { legCounts, pins })),
  };
}

// ----------------------------------------------------------------- the list
{
  check('There are 30 NBA and 32 NFL teams', [TEAMS.nba.length, TEAMS.nfl.length], [30, 32]);
  for (const sport of ['nba', 'nfl']) {
    check(`No id or name is repeated in the ${sport.toUpperCase()}`, [0, 1, 2].map((i) => new Set(TEAMS[sport].map((t) => t[i])).size), Array(3).fill(TEAMS[sport].length));
    check('... and they are listed by name', TEAMS[sport].map((t) => t[2]), TEAMS[sport].map((t) => t[2]).sort((a, b) => a.localeCompare(b)));
  }
  check('Each has an id, an abbreviation and a name', Object.values(TEAMS).flat().filter((t) => !/^\d+$/.test(t[0]) || !/^[A-Z]{2,4}$/.test(t[1]) || !t[2]), []);
}

// ----------------------------------------------------------------- the order
{
  // Listed latest first, so nothing is in order by accident.
  const games = [
    game('final', 'nba', 'post', '18'), game('myFinal', 'nba', 'post', '19', '13'),
    game('soon', 'nba', 'pre', '23'), game('mySoon', 'nba', 'pre', '23', '5', '2'),
    game('live', 'nba', 'in', '21'), game('myLive', 'nba', 'in', '22', '9', '7'),
    game('pinned', 'nba', 'post', '17'),
  ];
  const before = ['pinned', 'live', 'myLive', 'mySoon', 'soon', 'final', 'myFinal'];
  const pin = { 'nba:pinned': 1 };
  const plain = orders(games, pin);
  check('Following no teams, the order is what it always was', [plain.home, plain.nba, plain.strip], Array(3).fill(before));

  const mine = orders(games, { ...pin, ...follow('nba:13', 'nba:2', 'nba:9') });
  const after = ['pinned', 'myLive', 'mySoon', 'myFinal', 'live', 'soon', 'final'];
  check('Pinned games come first, then your teams\' (live, upcoming, final), then the rest: on Home', mine.home, after);
  check('... on Games', mine.nba, after);
  check('... and in the strip above a box score', mine.strip, after);

  check('A pinned game of your team stays with the pinned ones', orders(games, { ...pin, 'nba:myFinal': 1, ...follow('nba:13', 'nba:9') }).nba.slice(0, 3), ['pinned', 'myFinal', 'myLive']);
  check('A game between two of your teams is there once', orders(games, follow('nba:5', 'nba:2')).nba.filter((id) => id === 'mySoon').length, 1);
  check('A game you bet on still comes first among the live ones that aren\'t your teams\'',
    orders([...games, game('bet', 'nba', 'in', '22')], follow('nba:9'), new Map([['bet', 1]])).nba.slice(0, 3), ['myLive', 'bet', 'live']);
  const bets = new Map([['myFinal', 1]]);
  check('... but once it\'s over it goes with the other finals, by start time', [orders(games, pin, bets).nba, orders([...games, game('mine2', 'nba', 'post', '18', '13')], follow('nba:13'), bets).nba.slice(0, 2)], [before, ['mine2', 'myFinal']]);
}
{
  // Both sports use the numbers 1 to 30.
  const games = [game('nflLive', 'nfl', 'in', '20', '13'), game('nbaLive', 'nba', 'in', '19', '13'), game('other', 'nba', 'in', '18')];
  check('Following an NBA team moves its game only, not the NFL team with the same number', orders(games, follow('nba:13')).home, ['nbaLive', 'other', 'nflLive']);
  check('... and the other way round', orders(games, follow('nfl:13')).home, ['nflLive', 'other', 'nbaLive']);
}
{
  const games = [
    game('thu', 'nfl', 'post', '20', '1', '2', '24'), game('sun', 'nfl', 'post', '18'), game('mySun', 'nfl', 'post', '21', '33'),
    game('mon', 'nfl', 'pre', '20', '3', '4', '28'),
  ];
  check('In an NFL week, your team comes first within its day', orders(games, follow('nfl:33')).nfl, ['thu', 'mySun', 'sun', 'mon']);
}

// ------------------------------------------------------------ staying followed
{
  const realNow = Date.now;
  let now = NOW;
  Date.now = () => now;
  const pins = { 'nba:1': NOW };
  toggleTeam(pins, teamKey('nba', '13'));
  toggleTeam(pins, teamKey('nfl', '33'));
  toggleTeam(pins, teamKey('nfl', '33'));
  check('A tap follows a team, and a second tap unfollows it', [follows(pins, 'nba', '13'), follows(pins, 'nfl', '33'), Object.keys(pins)], [true, false, ['nba:1', 'team:nba:13']]);

  const left = (days) => { now = NOW + days * 86400000; return Object.keys(freshPins(JSON.parse(JSON.stringify(pins)))); };
  check('A pin still lasts 3 days', [left(2.9), left(3.1)], [['nba:1', 'team:nba:13'], ['team:nba:13']]);
  check('... but a followed team stays: after a week, a season and ten years', [left(7), left(250), left(3650)], Array(3).fill(['team:nba:13']));
  Date.now = realNow;
}

// ------------------------------------------------------------ choosing teams
{
  const buttons = (html) => [...html.matchAll(/<button[^>]*data-follow="([^"]+)" aria-pressed="(\w+)"[^>]*>(.*?)<\/button>/gs)]
    .map(([, key, on, inside]) => ({ key, on, logo: inside.match(/src="([^"]+)"/)[1].replaceAll('&amp;', '&'), name: inside.replace(/<[^>]*>/g, '').trim() }));
  const nba = buttons(teamButtonsHtml(follow('nba:13', 'nfl:5'), 'nba'));
  check('Settings has a button for every NBA team, by name', nba.map((b) => b.name), TEAMS.nba.map((t) => t[2]));
  check('... and only the ones you follow are switched on', nba.filter((b) => b.on === 'true').map((b) => b.name), ['Lakers']);
  check('A button follows the team it names', nba.find((b) => b.name === 'Lakers').key, teamKey('nba', '13'));
  const nfl = buttons(teamButtonsHtml(follow('nba:13', 'nfl:5'), 'nfl'));
  check('The same for the NFL, where 5 is the Browns and not the Cavaliers', [nfl.length, nfl.filter((b) => b.on === 'true').map((b) => b.name)], [32, ['Browns']]);
  check('Logos are the small copies', [...nba, ...nfl].filter((b) => !/^https:\/\/a\.espncdn\.com\/combiner\/i\?img=\/i\/teamlogos\/n(ba|fl)\/500\/[a-z]+\.png&w=84&h=84$/.test(b.logo)), []);
}

// --------------------------------------------------------------- the heart
{
  const games = [game('a', 'nba', 'in', '20', '13', '9'), game('b', 'nba', 'post', '18', '13', '2'), game('c', 'nfl', 'in', '19', '13', '33')];
  // Each name on a tile, with a + if there's a heart beside it.
  const names = (html) => [...html.matchAll(/<div class="gt-name">(.*?)<\/div>/gs)]
    .map(([, s]) => s.replace(/<span class="gt-fav" role="img" aria-label="Following"><svg[^>]*><use href="#i-heart"\/><\/svg><\/span>/, '+').replace(/<[^>]*>/g, ''));
  const board = (sport) => ({ data: { sport, today: '20261227', games: games.filter((g) => g.sport === sport) }, at: NOW, saved: false, error: null });
  const home = (pins) => gamesHtml({ nba: board('nba'), nfl: board('nfl') }, { legCounts: none, pins, now: NOW });
  check('On Home, a heart sits beside each team you follow, and both if you follow both', names(home(follow('nba:13', 'nba:9', 'nfl:33'))), ['13', '+33', '+13', '+9', '+13', '2']);
  check('... and on Games', names(scoreboardHtml({ sport: 'nba', ...board('nba') }, { legCounts: none, pins: follow('nba:13') })), ['+13', '9', '+13', '2']);
  check('Pinning adds no heart, and following fills no star', [names(home({ 'nba:a': 1 })).join('').includes('+'), /gt-pin on/.test(home(follow('nba:13')))], [false, false]);
  const page = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  check('The page has a heart to draw', page.includes('<symbol id="i-heart"'), true);
}

// ---------------------------------------------------- following in a box score
{
  const box = (state, away, home, sport = 'nba') => ({ ...game('a', sport, state, '20', away, home), injuries: [], leaders: [], teams: [{ groups: [] }, { groups: [] }] });
  const buttons = (b, pins = {}) => [...boxScoreHtml(b, { side: 'away', tracked: none, pins }).matchAll(/<button class="bh-fav ([^"]+)" data-follow="([^"]+)" aria-label="([^"]+)">.*?<\/svg>(\w+)<\/button>/gs)]
    .map(([, cls, key, label, text]) => [cls, key, label, text].join(' | '));
  const both = ['away | team:nba:13 | Follow the Lakers | Follow', 'home | team:nba:9 | Follow the Warriors | Follow'];
  check('A box score has a Follow button for each team: before, during and after the game', ['pre', 'in', 'post'].map((state) => buttons(box(state, '13', '9'))), Array(3).fill(both));
  check('It says Following once you do', buttons(box('in', '13', '9'), follow('nba:9')), [both[0], 'home on | team:nba:9 | Following the Warriors | Following']);
  check('An NFL team with the same number is another team', buttons(box('in', '13', '9', 'nfl'), follow('nba:9'))[1], 'home | team:nfl:9 | Follow the Packers | Follow');
  check('All-Star sides, which aren\'t in the list, get no button', buttons(box('in', '132374', '132375')), []);
}

// ---------------------------------------------------------- the line on Home
{
  const board = (sport, games, over = {}) => ({ data: { sport, today: '20261227', games }, at: NOW, saved: false, error: null, ...over });
  const nba = board('nba', [game('a', 'nba', 'in', '20', '13', '9')]);
  const failed = board('nba', [], { data: null, error: 'no' });
  const shows = (boards, pins = {}) => {
    const html = gamesHtml(boards, { legCounts: none, pins, now: NOW });
    const line = html.match(/<button[^>]*data-goto="settings"[^>]*>([^<]*)</);
    return line ? [line[1], html.indexOf(line[0]) > html.lastIndexOf('gtile')] : 'no line';
  };
  const line = 'Follow your teams to see their games first';
  check('While you follow no teams, Home says how, below the games, and it opens Settings', shows({ nba, nfl: board('nfl', []) }), [line, true]);
  check('A pinned game doesn\'t count as following', shows({ nba, nfl: board('nfl', []) }, { 'nba:a': 1 }), [line, true]);
  check('Once you follow a team it\'s gone, even if that team isn\'t playing', shows({ nba, nfl: board('nfl', []) }, follow('nfl:33')), 'no line');
  check('It never shows without games above it: none today, loading, or failed',
    [{ nba: board('nba', []), nfl: board('nfl', []) }, { nba: { ...failed, error: null }, nfl: { ...failed, error: null } }, { nba: failed, nfl: failed }, { nba: failed, nfl: board('nfl', []) }].map((b) => shows(b)), Array(4).fill('no line'));
}

console.log(`\n${failures === 0 ? 'All checks passed.' : `${failures} FAILED`}\n`);
process.exit(failures === 0 ? 0 : 1);
