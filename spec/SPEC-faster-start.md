# Spec: Faster Start — V1

Status: implemented 2026-12-30
Module: `faster-start` in [capability-map.md](capability-map.md)

## Objective

The app opens straight away with the last scores it had, on any connection, then updates them.

For: you and friends opening it for a quick look during games, often on a phone with a weak signal.

### What goes wrong today

Measured on 2026-12-30 in a throwaway copy of the app, with a delay added to every request. The
app's files were already saved on the device, as they are on your phone.

| Connection | First screen | Scores on Games | Scores on your bets |
|---|---|---|---|
| No added delay | under 0.1 s | under 0.1 s | under 0.1 s |
| 0.3 s per request | 1.2 s | 1.6 s | 1.9 s |
| 1 s per request | 4.0 s | 5.1 s | 6.1 s |
| None at all | under 0.1 s | – | – |
| One app file never answers | Still blank after 6 s | – | – |

- **The saved copy of the app only helps with no connection at all.** Otherwise it fetches every
  file again, in four rounds, before showing anything. So a weak signal is slower than none, and
  one stuck file leaves the screen blank, because nothing limits the wait.
- **Scores always start from nothing**, even if you looked a minute ago.
- **Your bets wait for the player list**, which only the Add tab needs. If the list gets stuck,
  they wait 10 seconds.

Opening from the saved copy first, tried on the same throwaway copy, showed the first screen in
under 0.1 seconds at every delay, and when no file answered.

## Tech Stack

Unchanged: plain JavaScript modules, a service worker (the browser feature that keeps the app's
saved copy), `localStorage`. No dependencies, no build step. Node 24 for tests.

## Commands

```bash
npm run stamp                       # new: marks the app files as a new version (decision 2)
node scripts/test-start.mjs         # new: this module's tests, no network
npm test                            # every suite, one after another
printf '%s\n' scripts/test-*.mjs | xargs -P 6 -n 1 node    # every suite at once
```

## Project Structure

```
public/sw.js              Opens the app from the saved copy; downloads new versions whole
public/saved.js           New: what scores to keep on the device, and when they can be shown
public/app.js             Uses saved.js; bets stop waiting for the player list; switches versions
public/index.html         Lists the app's files, so a first visit loads them together
api/_espn.js              Shares its 6am sports-day rule with saved.js
scripts/stamp.mjs         New: writes the version into sw.js
scripts/test-start.mjs    New: runs the real sw.js and saved.js with a fake network and storage
package.json, README.md   Add the commands; describe the behavior
```

## Code Style

As in the rest of the app: small functions, comments that say why. Rules live in `saved.js` with no
page code, like `fresh.js`, so they can be tested directly:

```js
/** Scores from an earlier day would look like today's, so they aren't shown. */
export const canShow = (saved, now) => saved.at <= now && sportsDay(saved.at) === sportsDay(now);
```

## New Behavior

### 1. The app opens from its saved copy

- It uses the files on the device without waiting for the network, however slow it is.
- When you open it or come back to it, it checks for a new version with one small request. Today
  every opening fetches all 13 files the app runs on.
- A new version is downloaded in the background and used only once every file has arrived and they
  all belong together. Old and new files never mix. If the download fails, the old version keeps
  working and it tries again later.
- The new version takes over the next time you open the app or come back to it, on the same tab.
  Where it can, it switches while you're away, so it's already there when you return.
  It never takes over while you're looking at the app, or while you have a bet half-built or text
  typed.
- That also replaces old versions left open, which can overwrite synced bets.

### 2. The last scores show straight away

- **Live:** your open bets show their last known scores.
- **Games:** the NBA shows today's board and the NFL this week's, if they were saved today. The
  sports day changes at 6am Eastern, as it does now. After that you see loading placeholders,
  not yesterday's games.
- They keep the time they arrived, so the header shows their real age, like "25 min old", with grey
  dots, until new ones arrive. A saved score is never called current just because the app reopened.
- What's saved is at most 30 seconds behind what was on screen.

Saved scores are for looking at only:

- They never settle a bet. Only a new answer from the API can.
- Opening the app doesn't flash or beep for something that happened while it was closed.
- They stay on this device and aren't synced.
- Bets come first. If storage is full, saved scores are deleted, never bets.
- Damaged scores, or ones dated in the future, are ignored.

### 3. Bets stop waiting for the player list

Bets, scores and the player list load side by side at startup.

### 4. A first visit takes fewer rounds

`index.html` lists all the app's files, so the browser fetches them together. With 0.3 seconds per
request, that took the first screen from 1.3 to 0.8 seconds. It helps a friend's first visit, or a
phone that has cleared the saved copy.

## Testing Strategy

`scripts/test-start.mjs`, in the same PASS/FAIL style and added to `npm test`. Failing case first.

- Run the real `sw.js` against a fake network that can fail, hang, or change version partway.
- Test the saved-score rules directly, including either side of 6am Eastern.
- By hand: a copy of the app with sync turned off, in a separate Chrome with an empty profile and
  a delay on every request. The in-app browser can't run service workers.
- On your phone, after deploying: it's the only place the installed app can be checked.

## Boundaries

- **Always:** show the real age of saved scores. Keep the app opening with no connection. Run every
  suite before calling it done. Test by hand with sync turned off.
- **Ask first:** pushing to `main`, which deploys. Saving anything else on the device. Refreshing
  more often than today. Anything in Supabase.
- **Never:** change how bets are settled or priced, or how sync combines them. Let the service
  worker save API answers. Save Fantasy data. Read `Fantasy/.env`. Test on `localhost:4321`, which
  is paired to a real sync row.

## Success Criteria

Each is a test in `scripts/test-start.mjs` unless marked otherwise.

- [x] With a saved copy, every app file is served from it without waiting for the network, even when
      no request is ever answered.
- [x] A new version isn't used until all its files have arrived and match. A failed or mixed
      download leaves the old version working and is tried again.
- [x] A page that started on one version never gets a file from another.
- [x] `npm test` fails if an app file changed without a new stamp, or if a file is missing from the
      list in `sw.js` or `index.html`.
- [x] Saved scores keep the time they arrived, so the label shows their real age.
- [x] A board from an earlier sports day isn't shown, checked just before and after 6am Eastern.
- [x] Damaged or future-dated scores are ignored, and the app still opens.
- [x] With storage full, saved scores are deleted and bets are still saved.
- [x] Saved scores never settle a bet.
- [x] By hand: with 1 second per request, the first screen and the last scores appear within 0.5
      seconds, and new scores within 1.5 seconds, on both Live and Games.
- [x] By hand: after the app is closed or killed, the saved scores are at most 30 seconds behind.
- [x] By hand: with the player list stuck, bets still update at once.
- [x] By hand: reopening after a leg hits doesn't flash or beep.
- [x] By hand: a new version takes over on the next opening or return, on the same tab, but not
      with text typed on Add.
- [x] By hand: a first visit with 0.3 seconds per request shows its first screen within 0.9 seconds.
- [x] Every existing suite still passes.

### Known limits

- A new version arrives one opening later than today, or when you come back to the app.
- The change to this new way of opening needs one last normal load on each device.
- Reopening shows the amber age for a moment before new scores arrive. That's the real age.
- **Not tested in Safari, which iPhones use.** If the new way can't install there, the version
  already on the phone keeps working.
- If a window is busy when a new version is ready, it can take one more visit to switch.
- After switching in the background, the sound for a leg hitting may stay off until you next tap the
  app, because browsers usually want a tap before a page can play sound.
- On `localhost` the files on disk are always used, so `npm run dev` never shows an old version.
- Team logos come from ESPN, so on a slow connection they can appear after the scores.

## Out of Scope (Deferred)

- **Saved Fantasy matchups.** They hold your league-mates' names and lineups, and sit behind a key.
- **Saved box scores.** The installed app always opens on Live, so they'd rarely be seen.
- **A saved player list.** An old one could tie a new bet to yesterday's game.
- **Other days and weeks on Games.** The current board is the one worth having instantly.
- **The new name and Home screen.** That's `home`.

## Decisions

1. **Open instantly, and update in the background.** The alternative is to wait a second or two for
   the newest version each time. That's slower on every opening, to catch something that changes
   only when we deploy.
2. **Run `npm run stamp` before pushing a change to the app's files.** It writes a version into
   `sw.js`, which is how a phone knows there's something new and that the files belong together. It
   isn't a build step, because your files run as written. If it's forgotten, phones keep the old
   version, so `npm test` fails until it's done.
3. **Save only the current NBA and NFL boards and the games on your open bets.**
4. **After 6am Eastern, show placeholders rather than yesterday's board.**

## Open Questions

None that block the plan.
