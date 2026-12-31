# Tasks: Favorite Teams

Plan: [plan.md](plan.md) · Spec: [SPEC-favorite-teams.md](../spec/SPEC-favorite-teams.md)

For every task: write the test first and see it fail, then make it pass. Before checking a task
off, run `npm run stamp` if an app file changed, then every suite.

```bash
printf '%s\n' scripts/test-*.mjs | xargs -P 6 -n 1 node
```

`public/sw.js` changes with every task that touches an app file, because the stamp is in it. It
isn't listed each time.

## Phase 1: Following a team

- [x] **Task 1: The list and the order**
  - Nothing can be followed yet. Also adds the approved additions to the spec.
  - Acceptance:
    - [x] The list has 30 NBA and 32 NFL teams, with no id repeated within a sport
    - [x] Pinned games come first, then followed teams' games, then the rest, in each state. This
          holds on Home, on Games within each NFL day, and in the strip above a box score
    - [x] Following no teams gives exactly the order from before, on real scoreboards
    - [x] Following an NBA team never moves an NFL game with the same team id, or the other way round
  - Verify: `node scripts/test-teams.mjs`
  - Depends on: none
  - Files: `public/teams.js` (new), `public/scores.js`, `public/index.html`,
    `scripts/test-teams.mjs` (new), `package.json`, `spec/SPEC-favorite-teams.md`
  - Size: M

- [x] **Task 2: Keeping and syncing teams**
  - Acceptance:
    - [x] A followed team is still followed after a week, while a pin still goes after 3 days
    - [x] Following and unfollowing reach a second device, and changes made offline aren't lost
    - [x] A device that saves the way older versions do doesn't erase a followed team, or bring back
          one you unfollowed
    - [x] `sync.js` and `merge.js` are unchanged, and so are the existing sync tests
  - Verify: `node scripts/test-teams.mjs`; `node scripts/test-sync.mjs`
  - Depends on: 1
  - Files: `public/teams.js`, `public/scores.js`, `public/app.js`, `scripts/test-teams.mjs`,
    `scripts/test-sync.mjs`
  - Size: S

- [ ] **Task 3: Choose teams in Settings**
  - Acceptance:
    - [ ] "Your teams" is at the top of Settings, with an NBA/NFL switch that doesn't affect Games
    - [ ] A tap follows or unfollows, and the order on Home and Games changes with it. It's still
          there after closing and reopening the app
    - [ ] A fantasy key being typed stays, and so does your place on a keyboard. Each button tells a
          screen reader its team and whether you follow it
    - [ ] A change from another device shows while Settings is open
    - [ ] No team name is cut off from 320 to 1440 pixels wide, and the logos are the small copies
  - Verify: `node scripts/test-teams.mjs`; by hand at those widths, with a mouse, a finger and a
    keyboard
  - Depends on: 2
  - Files: `public/teams.js`, `public/app.js`, `public/styles.css`, `scripts/test-teams.mjs`
  - Size: M

### Checkpoint A: following works

- [ ] Every suite passes
- [ ] By hand: two copies share a pretend server. Follow on one, unfollow on the other, and do both
      while offline
- [ ] By hand: a third copy with the live version joins in, pins a game and saves. Your teams stay

## Phase 2: Everywhere else

- [ ] **Task 4: The heart**
  - Acceptance:
    - [ ] A small heart sits beside the name of each followed team on Home and Games, and two when
          you follow both teams. A screen reader hears that you follow the team
    - [ ] Names that fit today still fit beside a heart, on a phone and with five tiles per row
    - [ ] The star still only means pinned
  - Verify: `node scripts/test-teams.mjs`; by hand on Home and Games
  - Depends on: 3
  - Files: `public/scores.js`, `public/index.html`, `public/styles.css`, `scripts/test-teams.mjs`
  - Size: S

- [ ] **Task 5: Follow in a box score**
  - Acceptance:
    - [ ] Each team has a Follow button that says "Following" once you do, before, during and after a
          game
    - [ ] A team that isn't in the list, like an All-Star side, gets no button
    - [ ] The header fits from 320 pixels wide with both teams followed and three-digit scores
    - [ ] Taps work while the score is updating, and your place on a keyboard stays on the button
    - [ ] The strip above changes its order at once, and Back shows the new order
  - Verify: `node scripts/test-teams.mjs`; by hand with a live game
  - Depends on: 4
  - Files: `public/teams.js`, `public/scores.js`, `public/app.js`, `public/styles.css`,
    `scripts/test-teams.mjs`
  - Size: M

- [ ] **Task 6: The line on Home**
  - Acceptance:
    - [ ] While you follow no teams, "Follow your teams to see their games first" shows below the
          games and opens Settings
    - [ ] It's gone once you follow a team, and never shows without games above it
  - Verify: `node scripts/test-teams.mjs`; by hand on Home
  - Depends on: 3
  - Files: `public/home.js`, `public/styles.css`, `scripts/test-teams.mjs`
  - Size: S

- [ ] **Task 7: Docs and final checks**
  - Acceptance:
    - [ ] The README covers following teams and the new suite
    - [ ] Every success criterion in the spec is checked off, and its status is `implemented`
    - [ ] The known limits say what couldn't be tested
  - Verify: every suite passes; break each rule on purpose and confirm a test catches it; repeat the
    by-hand checks on the final code, and compare the other screens with the live version
  - Depends on: 5, 6
  - Files: `README.md`, `spec/SPEC-favorite-teams.md`, `spec/capability-map.md`, `tasks/todo.md`
  - Size: S

### Checkpoint B: ready to ship

- [ ] Review the full diff
- [ ] Ask before pushing to `main`, which deploys
- [ ] After deploying, compare the live files with the tested ones, without opening the app
- [ ] On your iPhone: open the app twice, follow a team, and check the order on Home. Then turn on
      airplane mode and check the app still opens. This also covers the check left from `home`
- [ ] Open it twice on every other device, and check your teams show there. This also finishes the
      last step of the earlier modules
