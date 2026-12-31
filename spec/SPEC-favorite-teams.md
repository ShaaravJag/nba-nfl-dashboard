# Spec: Favorite Teams — V1

Status: implemented 2026-12-31
Module: `favorite-teams` in [capability-map.md](capability-map.md)

## Objective

Follow a team once, and its games come first from then on, on every device you've paired.

For: you and a few friends. Each person has their own sync code, so each follows their own teams.

### What goes wrong today

Checked on 2026-12-31 with the current app and real scores.

- **You have to look for your team.** Home puts live games first, then upcoming, then finished, each
  by start time. On Sunday 27 December, 21 games were played, and a phone shows about 8 at once.
- **Pinning is the only way to move a game up, and it's for one game.** You'd have to pin your
  team's next game every time, and a pin disappears after 3 days.

## Tech Stack

Unchanged: plain JavaScript modules and CSS, no dependencies, no build step. Node 24 for tests.
Nothing changes in `api/`, in how sync works, or in Supabase.

## Commands

```bash
npm run dev                         # http://localhost:4321
npm run stamp                       # after changing anything in public/
node scripts/test-teams.mjs         # new: this module's tests, no network
npm test                            # every suite, one after another
printf '%s\n' scripts/test-*.mjs | xargs -P 6 -n 1 node    # every suite at once
```

## Project Structure

```
public/teams.js           New: the 62 teams, follow and unfollow, and the HTML for choosing teams
public/scores.js          Followed teams' games first; the heart; Follow buttons in the box score
public/home.js            The line that points to choosing teams, while you follow none
public/app.js             Handles the taps; adds "Your teams" to Settings
public/styles.css         The heart, the Follow buttons and the team buttons
public/index.html         The heart icon; teams.js in the list of files
scripts/test-teams.mjs    New: this module's tests
scripts/test-sync.mjs     Followed teams on two devices, and with an older version
scripts/test-start.mjs    Checks that app.js can load, which no suite did before
package.json, README.md   Add the suite; describe following teams
```

## Code Style

As in the rest of the app: `teams.js` holds rules and HTML with no page code, so it can be tested
directly. `app.js` handles taps and saving.

```js
/** Followed teams are kept with the pins, so sync already carries them. This date never expires. */
const FOREVER = 8640000000000000;
const teamKey = (sport, id) => `team:${sport}:${id}`;
export const follows = (pins, sport, id) => !!pins[teamKey(sport, id)];
```

## New Behavior

### 1. Your teams' games come first

The order on Home, on Games and in the strip above a box score becomes:

1. Pinned games, as now.
2. Games with a team you follow.
3. Everything else, as now.

- Within your teams' games the order is the one used now: live, then upcoming, then finished. So a
  finished game of your team stays above other teams' live games.
- A game between two teams you follow shows once.
- Games still shows the NFL week day by day, so your team comes first within its day.
- A small heart sits beside the name of each team you follow. The star still means pinned. The strip
  above a box score shows no team names, so it has no hearts.
- If you follow no teams, the order is exactly as it is now.

### 2. Two places to follow a team

- **Settings** gets a "Your teams" panel at the top, with an NBA/NFL switch and a button for every
  team. Tap a team to follow it, and tap again to unfollow. Most phones show four teams per row, and
  those narrower than 375 pixels show three.
- Settings always opens at the top, so your teams are the first thing you see. Before, it stayed as
  far down as you had scrolled on the last screen.
- The logos there are ESPN's smaller copies, from the same site as now. At the size the app uses
  elsewhere, the 30 NBA logos would take 1.7 MB; these take 0.15 MB.
- **A box score** gets a Follow button for each team, which says "Following" once you do. They have a
  row of their own at the bottom of the header, each on its team's side. Beside the scores they
  don't fit on most phones.
- While you follow no teams, a line below the games on Home says "Follow your teams to see their
  games first" and opens Settings. It's gone once you follow one, and never shows without games
  above it.
- Teams outside the list, such as the All-Star sides, have no Follow button.

### 3. Your teams reach your other devices

- Followed teams sync like pins do: added or removed on one device, they change on the others.
  Changes made offline upload when you're back online.
- They're saved among the pins, with a date that never expires. That needs no change to sync, and
  it's the only one of the two ways I tried that's safe while a device still has an older version:

| How teams are saved | After a device with an older version saves something |
|---|---|
| In a field of their own | Erased for every device |
| Among the pins, dated like a pin | Gone after 3 days |
| **Among the pins, with a date that never expires** | **Kept, and unfollowing works too** |

I ran each with the real sync code, both the live version and the one from before `safe-sync`,
against a simulated server.

- "Clear all" in Settings still deletes only bets, so your teams stay.

### 4. The list of teams is part of the app

All 62 teams, with ESPN's ids and names, take about 3 KB. Choosing teams therefore needs no request
and works offline, apart from the logos. I compared ESPN's list with 92 real games from the past
week and this season's NFL weeks 16 to 18. All 62 teams appeared, with the same ids and names.

## Testing Strategy

`scripts/test-teams.mjs`, in the same PASS/FAIL style and added to `npm test`. Failing case first.

- Test the order directly with made-up games: pinned, followed, both and neither, in each state, for
  both sports. The two sports share all 30 NBA ids, so check that following one never moves the other.
- Test syncing in `scripts/test-sync.mjs`, which has simulated devices, including one that saves the
  way older versions do.
- By hand: a copy of the app with sync turned off, in a separate Chrome with an empty profile, at
  phone and laptop sizes.

## Boundaries

- **Always:** run every suite and the stamp before calling it done. Test by hand with sync turned
  off.
- **Ask first:** pushing to `main`, which deploys. Changing what's in `api/`. Saving anything on the
  device beyond the followed teams. Anything in Supabase.
- **Never:** change how sync combines bets and pins, or how bets are settled or priced. Change how
  pinning works. Change Fantasy or its key prompt. Read `Fantasy/.env`. Test on `localhost:4321`,
  which is paired to a real sync row.

## Success Criteria

Each is a test in `scripts/test-teams.mjs` unless marked otherwise. The two about other devices are in
`scripts/test-sync.mjs`.

- [x] Pinned games come first, then followed teams' games, then the rest, on Home, on Games and in
      the strip above a box score.
- [x] Following no teams leaves the order exactly as it is now.
- [x] Following an NBA team never moves an NFL game, or the other way round.
- [x] A game between two followed teams appears once, with two hearts.
- [x] The list has 30 NBA and 32 NFL teams, with no id repeated within a sport.
- [x] A followed team is still followed after a week, while a pin still goes after 3 days.
- [x] Following and unfollowing reach a second device, and changes made offline aren't lost.
- [x] A device that saves the way older versions do doesn't erase a followed team.
- [x] A team that isn't in the list gets no Follow button.
- [x] By hand: follow in Settings and in a box score. The heart and the order are right when you go
      back to Home, and still there after closing and reopening the app.
- [x] By hand: Home's line opens Settings, and goes once you follow a team.
- [x] By hand: at 320, 375 and 390 pixels wide, no team name in Settings is cut off, including
      "Timberwolves", and "Following" fits in the box score's header.
- [x] By hand: the buttons work with a keyboard, and say whether you follow the team to a screen
      reader.
- [x] By hand: following a team in Settings doesn't clear a fantasy key being typed there.
- [x] By hand: Home, Live, Games, Fantasy, box scores, Add bet and History otherwise look and work
      as before.
- [x] Every existing suite still passes.

### Known limits

- A device that hasn't been opened since before `safe-sync` can still overwrite followed teams while
  its copy is out of date, just as it can bets. Opening the app there twice fixes that.
- If a team moves or changes its name, the list needs a small update.
- With no connection you can still follow teams, but their logos may be missing in Settings.
- Not tested in Safari until it's on your phone.

## Out of Scope (Deferred)

- **When your team plays next.** Home says nothing about a team that isn't playing today. For the
  NFL the week's games are already loaded, but the NBA would need another request to ESPN.
- **Alerts when your team starts or scores.** They need something running while the app is closed, as
  the map says about alerts for bets.
- **Following players.**
- **Showing only your teams.** Coming first is enough for now.
- **Your own order among your teams.**

## Open Questions

None. Four choices were confirmed on 2026-12-31:

1. Your team's finished game stays above other teams' live games.
2. Pinned games stay above your teams.
3. "Your teams" goes at the top of Settings, above sync.
4. Home shows the "Follow your teams" line until you follow one.
