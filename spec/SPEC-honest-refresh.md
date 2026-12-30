# Spec: Honest Refresh — V1

Status: implemented 2026-12-30
Module: `honest-refresh` in [capability-map.md](capability-map.md)

## Objective

You can always tell whether what you're looking at is current. When it isn't, the app says how
old it is, keeps trying, and recovers by itself.

For: you and friends checking live games and bets, often on a phone with a weak signal.

### What goes wrong today

Reproduced on 2026-12-29 with three NBA games in progress, using a copy of the app with sync
turned off and an API that could be made to fail.

| Situation | What happens |
|---|---|
| One bet update never gets an answer | Bets stop updating. The refresh button and reconnecting don't restart them, and the header still says "live" |
| ESPN is down | Our API still answers "OK", so the header says "live" over old scores |
| Every request on the Games tab fails | Old scores keep their blinking live dots, with no warning on the page |
| You tap refresh and everything fails | It says "Refreshed" |
| One of several games never answers | None of your bets update, including those on the other games |
| The app opens while the connection is down | Add says "No match on today's slate", even after reconnecting and refreshing |
| The same, on the Live tab | Your bet shows a loading placeholder for as long as it's down |
| ESPN is briefly down when the player list is built | The empty list is marked to be reused for 10 minutes, for everyone |
| You add your first bet on a live game | It can sit still for up to a minute before updates start |

From reading the code: bets that arrive from another device have the same delay as the last
row. If the player list is missing, imported legs are saved as "no game today" and are never
tracked. An app left open keeps the player list it started with, even the next day.

## Tech Stack

Unchanged: plain JavaScript modules, no dependencies, no build step. Node 24 for tests. Scores
come from ESPN through this app's own `/api` endpoints on Vercel.

## Commands

```bash
npm run dev                         # http://127.0.0.1:4321
node scripts/test-refresh.mjs       # new: this module's tests, no network
npm test                            # every suite, one after another
printf '%s\n' scripts/test-*.mjs | xargs -P 6 -n 1 node    # every suite at once; fails if any fails
```

## Project Structure

```
public/fresh.js           New: requests with a time limit, and what the header label says
public/app.js             Uses fresh.js for every request; header, refresh button, Add tab
public/scores.js, feed.js, fantasy.js, styles.css    Live dots and badges that can go grey
public/sw.js              Add fresh.js to FILES and bump SHELL, or it won't load offline
api/*.js                  Time limit on each outside request
api/live.js, slate.js     Report failures instead of answering "OK"
scripts/test-refresh.mjs  New: the label's rules, requests, and the API with ESPN failing
package.json, README.md   Add the suite; describe the behavior
```

## Code Style

Match the existing files: small functions, `const` arrows for one-liners, two-space indent,
single quotes, and comments that say why. From `public/app.js`:

```js
// A view that has never loaded (laptop just woke, Wi-Fi still joining) retries
// fast -- 2s, 4s, 8s ... up to 30s -- instead of waiting out its normal cadence.
function viewFailed() {
```

## Behavior

### 1. The header label describes the screen you're on

It replaces today's "live / updated / offline", which only follows your bets.

| State | Label |
|---|---|
| Current, with a game in progress | Green dot, "Live" |
| Current, nothing in progress | Grey dot, "Up to date" |
| Out of date | Amber dot, "4 min old" |
| Nothing loaded yet | Blank; the page itself says it's loading or couldn't load |
| Add, History and Settings, or no open bets | Blank |

- **Out of date** means no successful update for **30 seconds** with a game in progress, or
  **3 minutes** otherwise. One slow request doesn't trigger it.
- Age counts from when this device last received the data, so a wrong clock doesn't matter.
- The label keeps counting by itself, even if no request ever finishes.
- If every game on the screen is final, it never goes out of date.
- On Live, the label follows the oldest unfinished game in your open bets.

### 2. Old scores don't look live

When data is out of date, its blinking dots stop and turn grey, and so do its "LIVE" badges.
On Live this is per game, so one failing game doesn't grey out the others. Scores stay visible.

If a bet's game has never loaded, Live says "Couldn't load this game. Retrying." instead of
showing a placeholder forever.

### 3. The refresh button tells the truth

- It refreshes what's on screen, plus your bets and sync. On Add, that's the player list.
- If everything worked: "Refreshed".
- If something failed: "Couldn't refresh." With scores on screen it adds "Scores are 4 min old."

### 4. Nothing waits forever

- The app gives up on a request after **10 seconds** and tries again at its normal pace.
- The server gives up on ESPN or Sleeper soon enough to answer within **8 seconds**, so one
  stuck game can't hold up the others.
- Tapping refresh, reconnecting or returning to the app replaces a request that's still
  waiting. An older answer never overwrites a newer one.

For scale: the slowest live-site request measured was 1.2 seconds, for an uncached player list.

### 5. The API admits failure

- `/api/live`: if every game fails, it answers with an error. If some fail, it returns the rest
  and lists the failures, as it does now, and the app uses that list.
- `/api/slate`: if both sports fail, it answers with an error. If part of it fails, it returns
  the rest and says what's missing. Neither kind of answer is reused for 10 minutes.
- New fields only, so a phone still running the old version keeps working.

### 6. The Add tab recovers

- Opening Add reloads the player list if it failed or is more than 10 minutes old, without
  touching anything you've typed.
- If the list couldn't load, it says so and offers "Try again", not "No match".
- A list over an hour old is dropped if it can't be reloaded. It could be yesterday's, and tie a
  new bet to a finished game.
- Import doesn't save bets while the list is missing. It tries to load the list, and if it
  can't, says so and keeps your pasted text.

### 7. New bets start updating right away

A bet you add, import or receive from another device updates at the normal live pace at once.

## Testing Strategy

`scripts/test-refresh.mjs`, in the same PASS/FAIL style and added to `npm test`. It passes in a
fake clock and a fake `fetch`, so it's fast and needs no network.

- Write each failing case first and see it fail on today's code.
- Test the label's rules directly, then the request rules, then the real `/api` handlers with
  ESPN failing or never answering.
- By hand: a copy of the app with sync turned off and an API that can be made to fail or hang,
  at 375x812 and 1280x800.

## Boundaries

- **Always:** keep showing the last scores when a refresh fails. Run every suite before calling
  it done. Test by hand with sync turned off.
- **Ask first:** pushing to `main`, which deploys. Refreshing more often than today, which uses
  more of Vercel's free allowance. Anything in Supabase.
- **Never:** change how bets are settled or priced, or how sync combines them. Change the
  Fantasy layout or its key prompt. Read `Fantasy/.env`. Test on `localhost:4321`, which is
  paired to a real sync row.

## Success Criteria

Each is a test in `scripts/test-refresh.mjs` unless marked otherwise.

- [x] The label matches the table above, including just before and after 30 seconds and 3 minutes.
- [x] A wrong device clock doesn't change the age shown.
- [x] A screen where every game is final never goes out of date.
- [x] A request that never answers is dropped after 10 seconds, and the next one goes out.
- [x] Refreshing while a request is stuck sends a new one at once, and a late answer to the old
      one is ignored.
- [x] `/api/live` with ESPN down answers with an error, not "OK".
- [x] `/api/live` with one stuck game returns the others within 8 seconds.
- [x] `/api/slate` with ESPN down answers with an error, and a partial list says what's missing.
      Neither is marked for 10-minute reuse.
- [x] By hand: with the API failing, Games, a box score and Live each go amber, lose their live
      dots and keep their scores, then recover without a tap once it works again.
- [x] By hand: opened with no connection, Live says it couldn't load the game, then recovers.
- [x] By hand: the refresh button says "Couldn't refresh" when it fails and "Refreshed" when it
      works, on each tab.
- [x] By hand: opened with no connection, Add says the list couldn't load, then works after
      reconnecting without a restart. Text typed there survives.
- [x] By hand: importing with no player list saves nothing and keeps the pasted text.
- [x] By hand: a first bet on a live game gets its second update within 10 seconds.
- [x] By hand: the header fits on one line at 375px wide with every label.
- [x] Every existing suite still passes.

### Known limits

- "Live" can be up to about 15 seconds behind ESPN, because Vercel shares one answer between
  devices. ESPN itself also trails the broadcast.
- On a connection too slow to finish a request in 10 seconds, that screen won't update. It will
  say so and keep trying.

## Out of Scope (Deferred)

- **Showing the last scores the moment the app opens.** That's `faster-start`.
- **Loading bets before the player list.** Also `faster-start`. Until then, a stuck player list
  can delay bets by up to 10 seconds at startup.
- **A time limit on loading the app's own files.** Also `faster-start`. It needs care, because
  giving up partway could mix old and new files.

## Decisions

1. **Short label: "4 min old", not "Updated 4 min ago".** The longer one wraps on a 375px phone
   once the name is "NBA/NFL Dashboard".
2. **Out of date after 30 seconds with a live game, or 3 minutes otherwise.**
3. **The Add tab and new-bet fixes (6 and 7) are included.** They go beyond the capability map,
   but they are the same problem: old or missing data presented as current.
4. **Fantasy gets the label and time limits.** Its layout and key prompt don't change.

## Open Questions

None.
