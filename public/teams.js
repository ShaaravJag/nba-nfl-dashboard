// The teams you can follow. Following one keeps an entry among the pins, so sync
// carries it like a pin. Even a device with an older version passes it on.

import { icon } from './ui.js';

// ESPN's id, abbreviation and name for each team, by name. The abbreviation is
// also what ESPN calls the logo.
export const TEAMS = {
  nba: [
    ['20', 'PHI', '76ers'], ['15', 'MIL', 'Bucks'], ['4', 'CHI', 'Bulls'],
    ['5', 'CLE', 'Cavaliers'], ['2', 'BOS', 'Celtics'], ['12', 'LAC', 'Clippers'],
    ['29', 'MEM', 'Grizzlies'], ['1', 'ATL', 'Hawks'], ['14', 'MIA', 'Heat'],
    ['30', 'CHA', 'Hornets'], ['26', 'UTAH', 'Jazz'], ['23', 'SAC', 'Kings'],
    ['18', 'NY', 'Knicks'], ['13', 'LAL', 'Lakers'], ['19', 'ORL', 'Magic'],
    ['6', 'DAL', 'Mavericks'], ['17', 'BKN', 'Nets'], ['7', 'DEN', 'Nuggets'],
    ['11', 'IND', 'Pacers'], ['3', 'NO', 'Pelicans'], ['8', 'DET', 'Pistons'],
    ['28', 'TOR', 'Raptors'], ['10', 'HOU', 'Rockets'], ['24', 'SA', 'Spurs'],
    ['21', 'PHX', 'Suns'], ['25', 'OKC', 'Thunder'], ['16', 'MIN', 'Timberwolves'],
    ['22', 'POR', 'Trail Blazers'], ['9', 'GS', 'Warriors'], ['27', 'WSH', 'Wizards'],
  ],
  nfl: [
    ['25', 'SF', '49ers'], ['3', 'CHI', 'Bears'], ['4', 'CIN', 'Bengals'], ['2', 'BUF', 'Bills'],
    ['7', 'DEN', 'Broncos'], ['5', 'CLE', 'Browns'], ['27', 'TB', 'Buccaneers'],
    ['22', 'ARI', 'Cardinals'], ['24', 'LAC', 'Chargers'], ['12', 'KC', 'Chiefs'],
    ['11', 'IND', 'Colts'], ['28', 'WSH', 'Commanders'], ['6', 'DAL', 'Cowboys'],
    ['15', 'MIA', 'Dolphins'], ['21', 'PHI', 'Eagles'], ['1', 'ATL', 'Falcons'],
    ['19', 'NYG', 'Giants'], ['30', 'JAX', 'Jaguars'], ['20', 'NYJ', 'Jets'], ['8', 'DET', 'Lions'],
    ['9', 'GB', 'Packers'], ['29', 'CAR', 'Panthers'], ['17', 'NE', 'Patriots'],
    ['13', 'LV', 'Raiders'], ['14', 'LAR', 'Rams'], ['33', 'BAL', 'Ravens'], ['18', 'NO', 'Saints'],
    ['26', 'SEA', 'Seahawks'], ['23', 'PIT', 'Steelers'], ['34', 'HOU', 'Texans'],
    ['10', 'TEN', 'Titans'], ['16', 'MIN', 'Vikings'],
  ],
};

/** Both sports number their teams from 1, so the sport is part of the key. */
export const teamKey = (sport, id) => `team:${sport}:${id}`;
export const follows = (pins, sport, id) => !!pins[teamKey(sport, id)];
export const followsAny = (pins) => Object.keys(pins).some((key) => key.startsWith('team:'));

// Pins drop off after a few days, on every version of the app. The last date
// there is never gets that old.
const FOREVER = 8640000000000000;
export function toggleTeam(pins, key) {
  if (pins[key]) delete pins[key]; else pins[key] = FOREVER;
}

/** Is one of your teams playing in this game? */
export const isYours = (pins, g) => [g.away, g.home].some((s) => follows(pins, g.sport, s?.id));

// ESPN's own small copy: the full-size logos of one sport come to 1.7 MB.
const smallLogo = (sport, abbr) => `https://a.espncdn.com/combiner/i?img=/i/teamlogos/${sport}/500/${abbr.toLowerCase()}.png&amp;w=84&amp;h=84`;

/** A button per team, for Settings. aria-pressed says whether you follow it, to the styles as well. */
export const teamButtonsHtml = (pins, sport) => TEAMS[sport].map(([id, abbr, name]) =>
  `<button data-follow="${teamKey(sport, id)}" aria-pressed="${follows(pins, sport, id)}"><img src="${smallLogo(sport, abbr)}" alt="">${name}</button>`).join('');

/** The button for one side of a box score, or nothing for a team that isn't in the list, like an All-Star side. */
export function followButtonHtml(pins, sport, id, side) {
  const name = TEAMS[sport].find((t) => t[0] === id)?.[2];
  if (!name) return '';
  const on = follows(pins, sport, id);
  const word = on ? 'Following' : 'Follow';
  return `<button class="bh-fav ${side}${on ? ' on' : ''}" data-follow="${teamKey(sport, id)}" aria-label="${word} the ${name}">${icon('heart', on ? 'solid' : '')}${word}</button>`;
}
