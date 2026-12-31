# Tasks: Home

Plan: [plan.md](home-plan.md) · Spec: [SPEC-home.md](../../spec/SPEC-home.md)

For every task: write the test first and see it fail, then make it pass. Before checking a task
off, run `npm run stamp` if an app file changed, then every suite.

```bash
printf '%s\n' scripts/test-*.mjs | xargs -P 6 -n 1 node
```

`public/sw.js` changes with every task that touches an app file, because the stamp is in it. It
isn't listed each time.

## Phase 1: Home

- [x] **Task 1: Fix the tiles**
  - Also adds the approved additions to the spec.
  - Acceptance:
    - [x] The star on a pinned game is in the bottom right corner, with no blue square
    - [x] A game with no time yet says "TBD" on its tile, in the strip above a box score, and in the
          box score's header
  - Verify: `node scripts/test-home.mjs`; by hand on Games, with a pinned game and week 18
  - Depends on: none
  - Files: `public/scores.js`, `public/styles.css`, `scripts/test-home.mjs` (new), `package.json`,
    `spec/SPEC-home.md`
  - Size: S

- [x] **Task 2: Rules for Home**
  - Which games are today's, and the HTML for the grid and its messages. No page code, and nothing
    uses it yet.
  - Acceptance:
    - [x] A whole NFL week gives only today's games, just before and after 6am Eastern, and with a
          game that runs past midnight. A game with no time yet is never today's
    - [x] Games from both sports come in the spec's order, each with an NBA or NFL tag. Tiles on
          Games don't get one
    - [x] Every situation in the spec's table shows the right message. If both sports fail with
          nothing to show, it says so and offers "Try again", as Games does
    - [x] The next NFL game is named only if the week still has one
  - Verify: `node scripts/test-home.mjs`
  - Depends on: 1
  - Files: `public/home.js` (new), `public/scores.js`, `scripts/test-home.mjs`
  - Size: M

- [x] **Task 3: Home as a new tab**
  - The app still opens on Live.
  - Acceptance:
    - [x] Both sports load, refresh and retry separately, at the pace in the spec, and stop when you
          leave Home or hide the app
    - [x] The last scores of both sports show at once, with their real age. Ones that can't be drawn
          are dropped
    - [x] The header gives the oldest age on screen, and only the sport that's out of date gets grey
          dots. The refresh button covers both
    - [x] Pinning works on Home, and pins from another device show up
    - [x] Left open past 6am Eastern, Home moves to the new day
  - Verify: `node scripts/test-home.mjs`; by hand with one sport slow, stuck, failing or empty
  - Depends on: 2
  - Files: `public/app.js`, `public/home.js`, `public/index.html`, `public/styles.css`,
    `scripts/test-home.mjs`
  - Size: M

- [x] **Task 4: The app opens on Home**
  - Acceptance:
    - [x] It opens on Home, and links to other tabs and to box scores still work
    - [x] Back from a box score returns to where it was opened, and to the same place on Home. The
          button says "Home"
    - [x] A new version taking over in the background keeps you on the same tab
  - Verify: by hand, with Back in the app and in the browser
  - Depends on: 3
  - Files: `public/app.js`, `public/scores.js`, `public/index.html`, `scripts/test-home.mjs`
  - Size: S

### Checkpoint A: Home works, even with one sport missing

- [x] Every suite passes
- [x] By hand: with one sport stuck, the other loads and keeps refreshing at its own pace
- [x] By hand: with 1 second per request, Home shows the last scores within 0.5 seconds and new ones
      within 1.5
- [x] By hand: Live, Games, Fantasy, box scores, Add bet, History and Settings work as before

## Phase 2: Bets and layout

- [x] **Task 5: Announce hits, wins and losses once**
  - Acceptance:
    - [x] A leg that hits plays the usual sound once. On Live its card flashes; on screens without
          bets a message names it
    - [x] A bet that wins or loses plays its sound and shows a message naming it, on any screen. A
          push or void gets a message only
    - [x] Nothing is announced twice, or for something that changed while the app was closed
    - [x] The sound setting still applies, and the existing bet tests pass unchanged
  - Verify: `node scripts/test-home.mjs`; by hand with bets that hit, win and lose
  - Depends on: 4
  - Files: `public/markets.js`, `public/app.js`, `public/styles.css`, `scripts/test-home.mjs`
  - Size: M

- [x] **Task 6: The bets strip**
  - Acceptance:
    - [x] One card per open bet, with its name and where it stands. None for settled bets, and no
          strip without open bets
    - [x] A card flashes when a leg hits, and carries on if Home redraws meanwhile. Tapping it opens
          Live
    - [x] The strip counts towards the header's age, and only cards that are out of date go grey
  - Verify: `node scripts/test-home.mjs`; by hand with one bet, and with more than fit
  - Depends on: 5
  - Files: `public/home.js`, `public/app.js`, `public/styles.css`, `scripts/test-home.mjs`
  - Size: M

- [x] **Task 7: Clicks survive an update**
  - Acceptance:
    - [x] Pressing, an update arriving, then releasing opens the game, with mouse and finger, on
          Home, Games, Live and the strip above a box score
    - [x] Holding down delays an update by a second at most
  - Verify: by hand in Chrome, 6 tries of each
  - Depends on: 4
  - Files: `public/ui.js`, `public/app.js`
  - Size: S

- [x] **Task 8: The wide layout**
  - Acceptance:
    - [x] From 1024 pixels, Home and Games show five tiles per row, and no team name is cut off at
          1024, 1280 or 1440
    - [x] The buttons at the top of Games keep today's width, and don't move when you switch to
          Fantasy
    - [x] Below 1024 pixels, and on every other screen, nothing changes
  - Verify: by hand at 390, 768, 1024, 1280 and 1440 pixels wide
  - Depends on: 4
  - Files: `public/app.js`, `public/styles.css`
  - Size: S

### Checkpoint B: bets and layout

- [x] Every suite passes
- [x] By hand: with both sports live and bets open, nothing flickers, jumps or is announced twice
- [x] By hand: 27 December's 21 games fit on a 1440 × 900 window with the bets strip showing

## Phase 3: Finish

- [x] **Task 9: The new name**
  - Acceptance:
    - [x] The header, browser tab and app name say "NBA/NFL Dashboard", and the icon label
          "Dashboard". "Bet Tracker" appears nowhere in the app
    - [x] The header fits on one line at 320, 360, 375 and 390 pixels wide, with the age showing.
          Below 375 it says "Dashboard"
    - [x] All five tabs fit at those widths
    - [x] The app's description is about scores, not parlays
  - Verify: `node scripts/test-home.mjs`; by hand at those widths
  - Depends on: 4
  - Files: `public/index.html`, `public/manifest.json`, `public/styles.css`,
    `scripts/test-home.mjs`
  - Size: S

- [x] **Task 10: Docs and final checks**
  - Acceptance:
    - [x] The README covers Home and the new suite
    - [x] Every success criterion in the spec is checked off, and its status is `implemented`
    - [x] The known limits say what couldn't be tested
  - Verify: every suite passes; break each rule on purpose and confirm a test catches it; repeat the
    by-hand checks on the final code
  - Depends on: 6, 7, 8, 9
  - Files: `README.md`, `spec/SPEC-home.md`, `spec/capability-map.md`, `tasks/todo.md`
  - Size: S

### Checkpoint C: ready to ship

- [x] Review the full diff
- [x] Ask before pushing to `main`, which deploys
- [x] After deploying, compare the live files with the tested ones, without opening the app
- [ ] On your iPhone: open the app twice, check that Home shows and scrolls well, then turn on
      airplane mode and check it still opens. This also covers the check left from `faster-start`
- [ ] Open it twice on every other device. This also finishes the last step of `safe-sync`,
      `honest-refresh` and `faster-start`
