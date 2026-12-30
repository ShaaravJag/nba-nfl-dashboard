# Spec: Safe Sync — V1

Status: implemented 2026-12-29, not yet deployed
Module: `safe-sync` in [capability-map.md](capability-map.md)

## Objective

Never lose a bet. Anything you add, change or delete on one paired device ends up on all of
them, even if a device was offline or two devices changed things at once.

For: you on a laptop and a phone, and friends on theirs. Each pair of devices shares a sync code.

### What goes wrong today

Each device saves its whole list over the server's copy, and takes the server's whole list
over its own. Whichever saves last wins. The first five were reproduced by running
`public/sync.js` against a simulated server; the last two come from reading `public/app.js`.

| Situation | What happens |
|---|---|
| Laptop and phone each add a bet before syncing | The first bet is erased from both |
| A bet is added offline, and another device saves before it reconnects | The offline bet is erased |
| A bet is added offline and nothing else changes | It never uploads until the next edit |
| A phone that already has bets enters the laptop's code | The phone's bets are erased |
| One device's clock runs a few seconds fast | It stops seeing the other device's bets |
| A sync arrives while you're typing on the Add tab | Unsaved text there is cleared |
| "Clear all" asks about "every bet on this device" | It also clears every paired device |

Deleting a bet does reach the other device today. That must keep working.

## Tech Stack

Unchanged: plain JavaScript modules, no dependencies, no build step. Node 24 for tests.
Supabase's REST API through `fetch`, table `bet_sync`, one row per sync code:
`id`, `payload` (`{ bets, pins }`), `updated_at`.

## Commands

```bash
npm run dev                      # http://127.0.0.1:4321
node scripts/test-sync.mjs       # new: this module's tests, no network
npm test                         # every suite, one after another
printf '%s\n' scripts/test-*.mjs | xargs -P 6 -n 1 node    # every suite at once; fails if any fails
```

## Project Structure

```
public/sync.js          Talks to Supabase; decides when to pull and push
public/merge.js         New: combines two copies of the bets and pins. Pure functions.
public/app.js           Records which bets you changed by hand; Settings text; Add tab fix
public/sw.js            Add merge.js to FILES and bump SHELL, or it won't load offline
scripts/test-sync.mjs   New: two simulated devices and a simulated server
README.md               Update the Sync section
```

## Code Style

Match the existing files: small functions, `const` arrows for one-liners, two-space indent,
single quotes, and comments that say why. From `public/sync.js`:

```js
// Debounced so a burst of edits is one write.
push(bets, pins = {}) {
  if (!enabled) return;
  clearTimeout(pushTimer);
  pushTimer = setTimeout(() => pushNow(bets, pins), 600);
},
```

## Behavior

**When unsure, keep the bet.** A bet you have to delete twice is better than one that vanished.

1. **Adding:** a bet on any paired device is kept on all of them.
2. **Deleting:** a deleted bet is removed everywhere and stays gone, even if another device
   changed it while offline.
3. **Changing the same bet on two devices:** the later change made by hand wins. A payout or
   hit/miss mark you entered is never replaced by automatic settlement.
4. **Pins:** follow the same rules as bets.
5. **Pairing:** entering a code combines both devices' bets.
6. **Clear all:** still clears every paired device, and the confirmation now says so.
7. **Status in Settings:** Connected, offline, or how many changes are waiting to sync.

### Notes for the plan

- To tell "added here" from "deleted there", each device can remember the last copy it synced
  and compare against that. This needs no list of deleted bets.
- To stop two devices saving over each other, a save can apply only if `updated_at` still
  matches the copy that was read; if not, read again, combine and retry. This needs no
  database change.
- Compare `updated_at` for "different", not "newer". Each device sets it from its own clock.

## Testing Strategy

`scripts/test-sync.mjs`, in the same PASS/FAIL style as the other suites and added to
`npm test`. It simulates the server, storage and timers, so it's fast and touches no real data.

- Write each failing case first and see it fail on today's code.
- Test `merge.js` directly, then whole scenarios with two devices.
- Check once by hand with two browser profiles on `http://127.0.0.1:4321`, then remove the
  test bets.

## Boundaries

- **Always:** keep `localStorage` as each device's own copy, so the app works offline. Run
  every suite before calling it done. Test on `127.0.0.1`.
- **Ask first:** anything in Supabase, including reading rows or policies. Changing `payload`
  beyond adding fields. Pushing to `main`, which deploys.
- **Never:** test on `localhost:4321`, which is paired to a real sync row. Put a sync code in
  the repo, a log or a commit. Change how bets are settled or priced.

## Success Criteria

Each is a test in `scripts/test-sync.mjs` unless marked otherwise.

- [x] Both devices add a bet before syncing: both bets are on both devices and the server.
- [x] Both devices save at the same moment: neither bet is lost.
- [x] A bet added offline uploads within 10 seconds of reconnecting with the app open, or the
      next time it's opened, with no further edit.
- [x] The same holds if another device saved in the meantime.
- [x] A deleted bet disappears from both devices and doesn't return after 10 more syncs,
      including when the other device was offline or had changed it.
- [x] Two hand edits to one bet: the later one is on both devices.
- [x] Automatic settlement on one device doesn't replace a payout or hit/miss mark entered on
      the other.
- [x] Pairing two devices that each have bets keeps all of them.
- [x] With one clock an hour off, adds and deletes still reach both devices.
- [x] Pins added on either device are kept, and unpinning reaches both.
- [x] With nothing changed, 10 syncs write nothing to the server.
- [x] A new device with no bets or pins doesn't create a server row.
- [x] Bets and pins saved by today's version load unchanged.
- [x] By hand: text typed on the Add tab survives a sync arriving.
- [x] By hand: Settings shows waiting changes while offline, then Connected.
- [x] Every existing suite still passes.

### Known limits

- The guarantees hold once every paired device has loaded the new version. An old version
  left open can still overwrite the list.
- On a device's first sync after updating, a bet you had deleted elsewhere may come back once.
- If two devices edit the same bet and a clock is wrong, the earlier edit may win.
- A deleted bet can come back once if the connection drops, or a second tab in the same
  browser syncs, just as it was first uploading. Deleting it again works.

## Out of Scope (Deferred)

- **Undo for deletes.** Nice to have; it doesn't prevent accidental loss from sync.
- **Combining edits to different legs of one bet.** Rare for one person; the later edit wins.
- **Warning about a mistyped sync code.** It loses nothing, but the devices won't pair.
- **Instant sync.** Checking every 10 seconds is fine for bets.

## Decisions

- **Pairing combines both devices' bets.** Accepted, knowing that a friend who enters your code
  by mistake mixes their bets into yours.
- **Clear all clears every paired device,** as it does today, with clearer wording.

## Open Questions

1. **Can someone without your code read your bets?** The README says they can't, but this
   hasn't been checked. The app's public key ships to every browser, so it depends entirely
   on the table's access policy. It doesn't block this module; settle it before sharing the
   app with friends.
