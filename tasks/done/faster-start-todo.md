# Tasks: Faster Start

Plan: [plan.md](faster-start-plan.md) · Spec: [SPEC-faster-start.md](../../spec/SPEC-faster-start.md)

For every task: write the test first and see it fail, then make it pass. Before checking a task
off, run every suite. From Task 1 on, run `npm run stamp` before the suites if an app file changed.

```bash
printf '%s\n' scripts/test-*.mjs | xargs -P 6 -n 1 node
```

## Phase 1: Open instantly

- [x] **Task 1: Open from the saved copy**
  - `sw.js` serves the saved files, and downloads a new version whole or not at all.
  - Acceptance:
    - [x] With a saved copy, every app file comes from it, even if no request is ever answered
    - [x] A download that fails, hangs or includes a wrong file leaves the old version in use, and
          the next check tries again
    - [x] A test fails if an app file changed without a new stamp, or is missing from `sw.js`
    - [x] API answers are never saved, and `localhost` always uses the files on disk
  - Verify: `node scripts/test-start.mjs`, which runs the real `sw.js` on a fake network
  - Depends on: none
  - Files: `public/sw.js`, `scripts/stamp.mjs` (new), `scripts/test-start.mjs` (new),
    `package.json`
  - Size: M

- [x] **Task 2: Switch versions safely**
  - Acceptance:
    - [x] A waiting version takes over when you leave, come back or open the app, on the same tab
    - [x] It waits if a bet is half-built, text is typed or an import is running, including when
          that starts during the switch
    - [x] Every other open window moves to the new version the next time you leave or return to it
    - [x] 20 switches while a second window is loading: every window starts, on one version
  - Verify: `node scripts/test-start.mjs` for `sw.js`; by hand in Chrome for the rest
  - Depends on: 1
  - Files: `public/index.html`, `public/app.js`, `public/sw.js`, `scripts/test-start.mjs`
  - Size: M

- [x] **Task 3: A faster first visit**
  - Acceptance:
    - [x] `index.html` lists every script the app loads, and a test fails if one is missing
    - [x] By hand: with 0.3 seconds per request, the first screen shows within 0.9 seconds
  - Verify: `node scripts/test-start.mjs`; by hand with a delay, over HTTP/2 as Vercel uses
  - Depends on: 2
  - Files: `public/index.html`, `public/sw.js` (stamp), `scripts/test-start.mjs`
  - Size: S

### Checkpoint A: opens instantly, and can't get stuck

- [x] Every suite passes
- [x] By hand: with 1 second per request, and with no answers at all, the first screen shows within
      0.5 seconds
- [x] By hand: moving from today's live version works, and so does going back to it
- [x] By hand: a version that crashes is replaced by its fix without the app's help

## Phase 2: The last scores, straight away

- [x] **Task 4: Bets stop waiting for the player list**
  - Acceptance:
    - [x] With the player list stuck, bets update as soon as their own scores arrive
    - [x] Add and import still wait for the list when they need it
  - Verify: by hand, with the player list never answering
  - Depends on: 1
  - Files: `public/app.js`, `public/sw.js` (stamp)
  - Size: S

- [x] **Task 5: Rules for saved scores**
  - Acceptance:
    - [x] Saved scores keep the time they arrived. Damaged or future-dated ones are ignored
    - [x] A board saved before 6am Eastern isn't shown after it. The shared rule matches the
          current one for every hour of a year
    - [x] With storage full, saved scores are deleted and the bet is saved
    - [x] A game counts as saved until a newer answer arrives, and saved games never settle a bet
  - Verify: `node scripts/test-start.mjs`
  - Depends on: 1
  - Files: `public/saved.js` (new), `api/_espn.js`, `scripts/test-start.mjs`, `public/sw.js`
    (stamp)
  - Size: M

- [x] **Task 6: Live shows the last scores**
  - Acceptance:
    - [x] Reopening shows each open bet's last scores with their real age, then updates them
    - [x] If one game can't be loaded, its saved score stays on screen but settles nothing
    - [x] Reopening after a leg hits doesn't flash or beep. A hit while it's open still does
    - [x] Saved scores that can't be drawn are deleted, and the app still opens
  - Verify: `node scripts/test-start.mjs`; by hand, reopening partway through a game
  - Depends on: 5
  - Files: `public/app.js`, `public/saved.js`, `scripts/test-start.mjs`, `public/index.html`,
    `public/sw.js` (stamp)
  - Size: M

- [x] **Task 7: Games shows the last boards**
  - Acceptance:
    - [x] The NBA and NFL each show their last current board. Other days and weeks aren't saved
    - [x] The first request asks for the current day or week, not the saved one
    - [x] With no connection at opening, it still retries after 2, 4, then 8 seconds
  - Verify: `node scripts/test-start.mjs`; by hand on both sports
  - Depends on: 6
  - Files: `public/app.js`, `public/saved.js`, `scripts/test-start.mjs`, `public/sw.js` (stamp)
  - Size: M

### Checkpoint B: scores show straight away, and only for looking at

- [x] Every suite passes
- [x] By hand: with 1 second per request, the last scores show within 0.5 seconds and new ones
      within 1.5, on both Live and Games
- [x] By hand: after the app is killed, the saved scores are at most 30 seconds behind
- [x] By hand: Fantasy, box scores, Add and History work as before

## Phase 3: Finish

- [x] **Task 8: Docs and final checks**
  - Acceptance:
    - [x] The README covers the saved copy, the stamp and the known limits
    - [x] Every success criterion in the spec is checked off, and its status is `implemented`
    - [x] The known limits say what couldn't be tested
  - Verify: every suite passes; break each safeguard on purpose and confirm a test catches it
  - Depends on: 3, 4, 7
  - Files: `README.md`, `spec/SPEC-faster-start.md`, `spec/capability-map.md`, `tasks/todo.md`
  - Size: S

### Checkpoint C: ready to ship

- [x] Review the full diff
- [x] Ask before pushing to `main`, which deploys
- [x] After deploying, compare the live files with the tested ones, without opening the app
- [ ] On your iPhone: open the app twice, then turn on airplane mode and check it still opens
- [ ] Open it twice on every other device. This also finishes the last step of `safe-sync` and
      `honest-refresh`
