# Tasks: Honest Refresh

Plan: [honest-refresh-plan.md](honest-refresh-plan.md) · Spec: [SPEC-honest-refresh.md](../../spec/SPEC-honest-refresh.md)

For every task: write the test first and see it fail, then make it pass. Before checking a task
off, run every suite:

```bash
printf '%s\n' scripts/test-*.mjs | xargs -P 6 -n 1 node
```

## Phase 1: Nothing freezes

- [x] **Task 1: App requests can't freeze**
  - Every request the app makes for scores, bets, Fantasy and the player list goes through
    `fresh.js`.
  - Acceptance:
    - [x] A request that never answers, or stalls partway, is dropped after 10 seconds and the
          next one goes out
    - [x] Refreshing, reconnecting or returning to the app replaces a stuck request at once, and a
          late answer to the old one is ignored
    - [x] After several replacements in a row, exactly one update loop is running
  - Verify: `node scripts/test-refresh.mjs`
  - Depends on: none
  - Files: `public/fresh.js` (new), `public/app.js`, `public/sw.js` (add `fresh.js`, bump
    `SHELL`), `scripts/test-refresh.mjs` (new), `package.json`
  - Size: M

- [x] **Task 2: Live games: limits and honest errors**
  - Acceptance:
    - [x] `/api/live` with one stuck game returns the others within 8 seconds and lists the stuck one
    - [x] `/api/live` answers with an error, not "OK", when every game fails
    - [x] `/api/scores` and `/api/box` answer with an error within 8 seconds when ESPN never answers
  - Verify: `node scripts/test-refresh.mjs`, running the real handlers against a fake ESPN
  - Depends on: none
  - Files: `api/_espn.js`, `api/live.js`, `api/scores.js`, `api/box.js`, `scripts/test-refresh.mjs`
  - Size: S

- [x] **Task 3: Player list and Fantasy: the same**
  - Acceptance:
    - [x] `/api/slate` with ESPN down answers with an error; with one sport or one roster down it
          returns the rest and names that sport in `missing`
    - [x] Neither answer is marked for 10-minute reuse, and a complete list still is
    - [x] Fantasy answers within 8 seconds when Sleeper or ESPN is stuck, and a stuck league shows
          the message it has today
  - Verify: `node scripts/test-refresh.mjs` and `node scripts/test-fantasy.mjs`
  - Depends on: 2
  - Files: `api/slate.js`, `api/_fantasy.js`, `scripts/test-refresh.mjs`
  - Size: S

### Checkpoint A: the freeze is gone

- [x] Every suite passes
- [x] By hand, repeat the freeze from the spec: one bet update never answers, then the connection
      is fine again. Bets update again within about 15 seconds, or at once after tapping refresh

## Phase 2: Every screen says how old it is

- [x] **Task 4: Header label**
  - Acceptance:
    - [x] It matches the spec's table on every tab, including just before and after 30 seconds and
          3 minutes, and keeps counting when no request ever finishes
    - [x] Finished games never go out of date, a wrong clock doesn't change the age, and an hour
          asleep counts as an hour
    - [x] On Live it follows the oldest unfinished game, using the failures `/api/live` lists
  - Verify: `node scripts/test-refresh.mjs`; by hand, it fits on one line at 375px wide
  - Depends on: 1, 2
  - Files: `public/fresh.js`, `public/app.js`, `public/styles.css`, `scripts/test-refresh.mjs`
  - Size: M

- [x] **Task 5: Old scores stop looking live**
  - Acceptance:
    - [x] On Games, a box score and Fantasy, live dots stop blinking and turn grey when out of date.
          Scores stay, and the dots return after the next good update
    - [x] On Live, only the failing game goes grey, along with its "LIVE" badge
    - [x] A bet whose game never loaded says "Couldn't load this game. Retrying."
  - Verify: by hand with the API failing, at 375x812 and 1280x800. Scrolling and animations are
    undisturbed
  - Depends on: 4
  - Files: `public/app.js`, `public/scores.js`, `public/feed.js`, `public/styles.css`
  - Size: S

- [x] **Task 6: Refresh button**
  - Acceptance:
    - [x] It refreshes what's on screen, plus your bets and sync. On Add, that's the player list
    - [x] It says "Refreshed" only if everything worked, and otherwise "Couldn't refresh." with the
          age of any scores on screen
    - [x] If only sync failed, it says "Refreshed, but your bets didn't sync."
  - Verify: `node scripts/test-refresh.mjs` for the wording; by hand on each tab, working and failing
  - Depends on: 4
  - Files: `public/app.js`, `public/fresh.js`, `scripts/test-refresh.mjs`
  - Size: S

### Checkpoint B: every screen is honest

- [x] Every suite passes
- [x] By hand: with the API failing, Games, a box score and Live each go amber and grey, keep their
      scores, then recover without a tap

## Phase 3: Adding bets

- [x] **Task 7: Add tab recovers**
  - Acceptance:
    - [x] Opened with no connection, it says the list couldn't load and offers "Try again", then
          works after reconnecting, without a restart
    - [x] Opening it reloads a list that failed, is partial or is over 10 minutes old. Nothing you've
          typed or pasted is lost, including while the app is still starting
    - [x] Import saves nothing and keeps your text when a leg can't be matched because the list is
          missing and won't load. A real "no game today" still imports
  - Verify: by hand with the API failing, then working
  - Depends on: 3, 6
  - Files: `public/app.js`
  - Size: M

- [x] **Task 8: New bets update right away**
  - Acceptance:
    - [x] A first bet on a live game gets its second update within 10 seconds, whether it was built,
          imported or arrived from another device
    - [x] Adding several bets quickly still leaves one update loop running
  - Verify: by hand, counting requests on the test server
  - Depends on: 1
  - Files: `public/app.js`
  - Size: XS

- [x] **Task 9: Docs and final checks**
  - Acceptance:
    - [x] The README describes the label, the time limits and the known limits, and lists `fresh.js`
    - [x] Every success criterion in the spec is checked off, and its status is `implemented`
  - Verify: every suite passes; break each safeguard on purpose and confirm a test catches it
  - Depends on: 5, 7, 8
  - Files: `README.md`, `spec/SPEC-honest-refresh.md`, `spec/capability-map.md`, `tasks/todo.md`
  - Size: S

### Checkpoint C: ready to ship

- [x] Review the full diff
- [x] Ask before pushing to `main`, which deploys
- [ ] After deploying, reopen the app on every device. This also finishes the last `safe-sync` step
