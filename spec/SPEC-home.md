# Spec: Home — V1

Status: implemented 2026-12-30
Module: `home` in [capability-map.md](capability-map.md)

## Objective

Open the app and see every NBA and NFL game today on one screen, with the live ones at the top.

For: you and a few friends, on a phone or a laptop, including friends who never enter a bet.

### What goes wrong today

Checked on 2026-12-30 with the current app and real scores.

- **The app opens on your bets.** With none open, the first thing you see is "No open bets".
- **Seeing both sports takes switching.** Games shows one sport at a time, and the NFL as a whole
  week. On Sunday 27 December, 12 NBA and 9 NFL games were played, on two separate screens.
- **A laptop leaves much of its width empty.** The tiles use 692 of 1440 pixels.
- **The star on a pinned game is in the wrong place.** It sits on a blue square in the tile's top
  left corner, over the team logo, instead of the bottom right. The style for the bars on bets is
  being applied to it.
- **NFL games with no time yet say "12:00 AM".** ESPN lists them at midnight. All 16 games of week
  18 look like this now.
- **A losing bet makes no sound.** The app has a low sound and a red flash for it, but the bet has
  already left Live by the time they would play. It just disappears. So does a bet that wins at the
  final whistle.
- **It's still called Bet Tracker**, though it's mostly scores.

## Tech Stack

Unchanged: plain JavaScript modules and CSS, no dependencies, no build step. Node 24 for tests.
Home uses the scores API as it is, so nothing changes in `api/`.

## Commands

```bash
npm run dev                         # http://localhost:4321
npm run stamp                       # after changing anything in public/
node scripts/test-home.mjs          # new: this module's tests, no network
npm test                            # every suite, one after another
printf '%s\n' scripts/test-*.mjs | xargs -P 6 -n 1 node    # every suite at once
```

## Project Structure

```
public/home.js            New: which games are today's, and the HTML for Home
public/app.js             Loads both sports for Home; opens on it; plays sounds and shows messages
public/markets.js         One function that notices a leg or bet changed
public/ui.js              Holds a redraw until a click is finished
public/scores.js          Tiles: the star, "TBD", and an NBA/NFL tag for Home
public/styles.css         Wide layout for Home and Games; the bets strip; the star
public/index.html         The Home tab, the new name, home.js in the list of files
public/manifest.json      The new name and description
scripts/test-home.mjs     New: this module's tests
package.json, README.md   Add the suite; describe Home
```

## Code Style

As in the rest of the app: `home.js` holds rules and HTML with no page code, like `scores.js`, so
it can be tested directly. `app.js` fetches and decides when to draw.

```js
/** The NFL comes a week at a time, and lists a game with no time yet at midnight. */
export const isToday = (g, today) => !unscheduled(g) && sportsDay(new Date(g.start)) === today;
```

## New Behavior

### 1. Home shows today's games from both sports

- The app opens on Home. The tab bar becomes Home, Live, Games, Add bet, History. The last four
  work as they do now.
- Every NBA and NFL game of the day is in one grid, in the order Games already uses: pinned, then
  live, then still to come, then finished. Games you have a bet on lead the live ones and the ones
  to come.
- Each tile has a small NBA or NFL tag. Otherwise it's the same tile as on Games: tap it for the
  box score, tap the star to pin it.
- Back from a box score returns to Home, scrolled to where you were.
- The day changes at 6am Eastern, as elsewhere, even if Home has been left open.

When there's less to show:

| Situation | What Home says |
|---|---|
| No games in one sport today | A line under the games: "No NFL games today. Next: Thursday, 8:15 PM." The next game is named only for the NFL, and only if it's in the same week. |
| No games in either | "No games today", the next NFL game if it's known, and a button to Games. |
| One sport hasn't loaded | The other sport's games, and "Couldn't load NFL games. Retrying." above them. |
| Nothing has loaded yet | Loading placeholders, as on Games. |

### 2. Open bets get a short strip at the top

- One small card per open bet: its name and where it stands, like "3-leg parlay, 1 of 3 hit · 2 to
  go". The strip scrolls sideways if they don't all fit. With no open bets, there's no strip.
- Tapping a card opens Live.
- When a leg hits, its card flashes green and the usual sound plays. Without this, leaving the app
  open on its first screen would lose the sound you get today.
- When a bet wins or loses, its sound plays and a message names it, like "2-leg parlay lost",
  because the bet moves to History at that moment. A pushed or voided bet gets a message and no
  sound.
- On screens that show no bets, a short message replaces the flash, like "Damian Lillard hit".
- Each change is announced once, on whichever screen you're on. Changes that happened while the app
  was closed stay silent, as now. The sound setting still applies.

### 3. Scores stay as fresh and honest as elsewhere

- Each sport refreshes on its own: every 10 seconds while one of its games today is live, otherwise
  every minute. That's the pace Games uses now. Nothing refreshes while the app is hidden.
- One sport being slow or failing doesn't hold up the other.
- The header shows the age of the oldest thing on screen: NBA games, NFL games or bets. Only the
  part that's out of date gets grey dots. A sport with no games on screen doesn't count.
- The refresh button covers both sports, bets and sync, and says so if something failed.
- An update never swallows a click. On a laptop today, a click does nothing if the scores redraw
  while the button is down. Live, Games and box scores get the same fix.
- The last scores of both sports show as soon as the app opens, under the same rules as Games.

### 4. Laptops use their width

From 1024 pixels wide, Home and Games use the width the box score already does, up to 1240 pixels,
with five tiles per row. Phones and tablets look the same as now. Live, Add bet, History, Settings
and Fantasy keep their width.

On a mock-up with 27 December's 21 games in one grid, this many fit without scrolling:

| Window | Today's width | Wide |
|---|---|---|
| 1440 × 900 | 15 | 21 |
| 1280 × 720 | 9 | 15 |
| 1024 × 768 | 12 | 20 |

### 5. The new name

- The header, browser tab and app name say "NBA/NFL Dashboard". The label under the icon is
  "Dashboard". The icon itself stays.
- On screens narrower than 375 pixels, where the full name doesn't fit beside the age, the header
  gets smaller text or just says "Dashboard". Current iPhones are at least that wide, unless
  Display Zoom is on.

### 6. Two fixes to the tiles

- The star on a pinned game goes back to the bottom right corner.
- A game with no time yet says "TBD".

## Testing Strategy

`scripts/test-home.mjs`, in the same PASS/FAIL style and added to `npm test`. Failing case first.

- Test the rules in `home.js` directly with made-up boards: which games are today's, the order, the
  lines for missing sports, the strip, and either side of 6am Eastern.
- By hand: a copy of the app with sync turned off, in a separate Chrome with an empty profile, at
  phone and laptop sizes, with one sport slow, failing or empty.
- By hand: every other screen, since the opening tab and the tab bar change for all of them.

## Boundaries

- **Always:** show the real age of scores. Keep one sport's failure away from the other. Run every
  suite and the stamp before calling it done. Test by hand with sync turned off.
- **Ask first:** pushing to `main`, which deploys. Refreshing faster than described here. Changing
  what's in `api/`. Anything in Supabase.
- **Never:** change how bets are settled or priced, or how sync combines them. Change Fantasy or its
  key prompt. Merge or remove the Live, Add bet and History tabs. Read `Fantasy/.env`. Test on
  `localhost:4321`, which is paired to a real sync row.

## Success Criteria

Each is a test in `scripts/test-home.mjs` unless marked otherwise.

- [x] An NFL board for the whole week gives only today's games, checked just before and after 6am
      Eastern, and with a game that runs past midnight.
- [x] A game with no time yet is never counted as today's, and its tile says "TBD".
- [x] Games from both sports come in the order above, and each tile names its sport.
- [x] With no games in one sport, neither, or one that failed, Home says what the table above says.
- [x] The next NFL game is named only when the week still has one.
- [x] The strip has one card per open bet and none for settled bets. With no open bets it's absent.
- [x] The header's age is the oldest of what's on screen, and only that part is marked old.
- [x] A leg hitting, or a bet winning or losing, is announced once, and never for something only a
      saved score shows.
- [x] By hand: the app opens on Home, and links straight to other tabs and box scores still work.
- [x] By hand: with one sport stuck, the other loads and keeps refreshing at its own pace.
- [x] By hand: with 1 second per request, Home shows the last scores within 0.5 seconds and new ones
      within 1.5.
- [x] Yesterday's games never pass for today's after 6am Eastern, even if nothing new can be loaded.
- [x] By hand: left open past 6am Eastern, Home moves to the new day.
- [x] By hand: Back from a box score returns to the same place on Home, and pinning works there.
- [x] By hand: pressing, an update arriving, then releasing still opens the game.
- [x] By hand: at 375 and 390 pixels wide the header fits on one line and all five tabs fit. At 1024,
      1280 and 1440, Home and Games show five tiles per row with no team name cut off.
- [x] By hand: the star is in the bottom right corner on Home and Games.
- [x] By hand: Live, Games, Fantasy, box scores, Add bet, History and Settings work as before.
- [x] Every existing suite still passes.

### Known limits

- **An icon already on a phone will probably keep saying "Bets".** I couldn't confirm how iPhones
  handle this. Deleting the icon and adding it again may also delete the bets stored with it, so
  copy your sync code from Settings first.
- Browsers usually want a tap before a page can play sound, so the first sound after opening may not
  play.
- For the NBA, Home can't name the next game day, because ESPN returns one day at a time.
- Not tested in Safari until it's on your phone.

## Out of Scope (Deferred)

- **Favorite teams first.** That's the next module, `favorite-teams`.
- **Fantasy on Home.** You asked for it to stay as it is.
- **Bets beside the games on a laptop.** The strip is enough for now, and the space goes to games.
- **Other days on Home.** Games already has them.
- **A new icon.**

## Decisions

1. **One grid, with no "Live" or "Final" headings.** Each tile already shows its clock, start time
   or "Final". With a heading per group, 12 of the 21 games fit on a 1440 × 900 laptop instead of
   21, because a group of one still takes a whole row.
2. **Both sports refresh at the pace Games uses for one.** While an NFL game is live, that's one
   extra request every 10 seconds per open device. Five people watching 16 hours of NFL a week each
   would add about 125,000 requests a month. Vercel's free plan includes 1,000,000, and going over
   pauses the site rather than charging you.
3. **Legs and bets are announced on every screen, and losing bets get their sound back.** The
   alternative is a quiet Home, with sounds only on Live.
4. **Games gets the wide layout as well as Home**, since both use the same tiles.
5. **Home comes first in the tab bar, and Live keeps its name.** "Live" could be confusing now that
   Home shows live games. "Bets" would be clearer, but you asked for the three bet tabs to stay as
   they are.

## Open Questions

None that block the plan.
