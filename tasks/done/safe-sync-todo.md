# Tasks: Safe Sync

Plan: [safe-sync-plan.md](safe-sync-plan.md) · Spec: [SPEC-safe-sync.md](../../spec/SPEC-safe-sync.md)

For every task: write the test first and see it fail, then make it pass. Before checking a task
off, run every suite:

```bash
printf '%s\n' scripts/test-*.mjs | xargs -P 6 -n 1 node
```

## Phase 1: Stop losing bets

- [x] **Task 1: Merge rules**
  - Combines two copies of the bets and pins using the tables in the plan. No network or storage.
  - Acceptance:
    - [x] Every row of the "added or deleted" table has a test, for bets and for pins
    - [x] The later hand edit wins, a hand edit beats automatic settlement, and settled beats unsettled
    - [x] It reports correctly whether the server, this device, both or neither needs updating
  - Verify: `node scripts/test-sync.mjs`
  - Depends on: none
  - Files: `public/merge.js` (new), `scripts/test-sync.mjs` (new), `package.json`
  - Size: S

- [x] **Task 2: Sync loop**
  - Replaces "last save wins" with read, combine, save only if unchanged.
  - Acceptance:
    - [x] Both devices add a bet or a pin, even saving at the same moment: nothing is lost
    - [x] Deletes and unpins reach both devices and don't return after 10 more syncs, including
          when the other device was offline or had changed the bet, and with one clock an hour off
    - [x] 10 idle syncs write nothing, a new empty device creates no row, and today's saved data
          loads unchanged
  - Verify: `node scripts/test-sync.mjs`, with a simulated server that reorders fields
  - Depends on: 1
  - Files: `public/sync.js`, `public/app.js`, `public/sw.js` (add `merge.js`, bump `SHELL`),
    `scripts/test-sync.mjs`
  - Size: M

- [x] **Task 3: Second tab and interrupted saves**
  - Keeps each device's record in step with its bets, so a kept bet never looks deleted.
  - Acceptance:
    - [x] Two tabs in one browser: a bet added in one survives the other saving, then a reload
    - [x] A save that fails partway loses nothing, now or after a reload
    - [x] Unreadable saved bets never cause deletions on the server
  - Verify: `node scripts/test-sync.mjs`
  - Depends on: 2
  - Files: `public/sync.js`, `public/app.js`, `scripts/test-sync.mjs`
  - Size: S

### Checkpoint A: works for real

- [x] Every suite passes
- [x] On `http://127.0.0.1:4321`, two separate browser profiles paired with a new test code each
      add a bet, and both bets show on both. This creates one test row in the real Supabase table
- [x] Remove the test bets
- [x] Supabase accepts the guarded save, and refuses one based on an old copy
- [x] Ask before deleting the leftover test row (empty). Asked: it stays

## Phase 2: Every way a bet can change

- [x] **Task 4: Offline changes upload by themselves**
  - Acceptance:
    - [x] A bet added offline uploads within 10 seconds of reconnecting, or when the app is next
          opened, with no further edit
    - [x] The same holds when another device saved in the meantime
    - [x] A request that never answers doesn't stop later syncs
  - Verify: `node scripts/test-sync.mjs`
  - Depends on: 3
  - Files: `public/sync.js`, `public/app.js`, `scripts/test-sync.mjs`
  - Size: S

- [x] **Task 5: Hand edits win**
  - Stamps a bet when you mark a leg hit or miss, or enter a payout. The stamping itself went in
    with Task 2, because marks wouldn't have synced without it. What's left is the two-device tests.
  - Acceptance:
    - [x] Two hand edits to one bet: the later one ends up on both devices
    - [x] Automatic settlement never replaces a mark or payout entered on the other device
    - [x] Editing a bet last changed by a device with a fast clock still counts as later
  - Verify: `node scripts/test-sync.mjs`
  - Depends on: 3
  - Files: `public/merge.js`, `public/app.js`, `scripts/test-sync.mjs`
  - Size: S

- [x] **Task 6: Pairing and Clear all**
  - Pairing went in with Task 2, because an old record would have deleted bets under a new code.
    What's left is Clear all.
  - Acceptance:
    - [x] Pairing two devices that each have bets keeps all of them on both
    - [x] Clear all removes every synced bet from both devices
    - [x] Its confirmation says it clears your paired devices too
  - Verify: `node scripts/test-sync.mjs`; read the message in the app
  - Depends on: 3
  - Files: `public/sync.js`, `public/app.js`, `scripts/test-sync.mjs`
  - Size: S

### Checkpoint B

- [x] Every suite passes
- [x] All 13 automated sync criteria in the spec have a passing test

## Phase 3: What you see

- [x] **Task 7: Settings status and safe typing**
  - Acceptance:
    - [x] Settings shows Connected, offline, or how many changes are waiting, and updates while open
    - [x] A sync arriving while you type on the Add tab or in Settings clears nothing
  - Verify: by hand on `http://127.0.0.1:4321`, at phone and laptop sizes
  - Depends on: 4, 5, 6
  - Files: `public/app.js`, `public/sync.js`
  - Size: S

- [x] **Task 8: Docs and final checks**
  - Acceptance:
    - [x] The README's Sync section describes the new behavior and its known limits
    - [x] Every success criterion in the spec is checked off, and its status is `implemented`
  - Verify: every suite passes; repeat the two-profile check from Checkpoint A
  - Depends on: 7
  - Files: `README.md`, `spec/SPEC-safe-sync.md`, `tasks/todo.md`
  - Size: S

### Checkpoint C: ready to ship

- [x] Review the full diff
- [x] Ask before pushing to `main`, which deploys
- [ ] After deploying, reopen the app on every device
