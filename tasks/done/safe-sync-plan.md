# Implementation Plan: Safe Sync

Status: built 2026-12-29
Source spec: [spec/SPEC-safe-sync.md](../../spec/SPEC-safe-sync.md)
Tasks: [safe-sync-todo.md](safe-sync-todo.md)

## Overview

Today each device overwrites the server's whole list, and its own, with whichever copy was
saved last. This plan replaces that with one repeated step: read the server's copy, combine it
with this device's, and save only if nobody else saved in between.

## Architecture Decisions

### 1. Remember what the server last had

Each device stores a small record, `bt.sync.base`, of the bets and pins in the last server copy
it combined. That is how it tells "added here" from "deleted there":

| On this device | On the server | In the record | Meaning | Result |
|---|---|---|---|---|
| yes | yes | either | On both | Keep, using rule 2 |
| yes | no | no | Added here | Keep and upload |
| yes | no | yes | Deleted elsewhere | Remove here |
| no | yes | no | Added elsewhere | Keep and show |
| no | yes | yes | Deleted here | Remove from the server |

With no record (first run after updating, or just paired), every bet from both sides is kept.

The record is updated twice: to the server's copy as soon as it has been combined, and to the
saved copy once a save succeeds. A failure at any point then leaves it accurate.

The record names the sync code it belongs to, and is ignored under any other code. Tabs in one
browser share one saved copy, so each tab combines its changes into it by the same rules.

### 2. Which version of a bet wins

- Hand edits (hit/miss marks and entered payouts) stamp the bet with `editedAt`. The later
  stamp wins.
- The stamp is always later than the one it replaces, even if this device's clock is behind.
- Automatic settlement doesn't stamp, so it can't beat a hand edit.
- With equal stamps, a settled bet beats an unsettled one. Otherwise the server's copy is used.

`editedAt` is the only addition to the saved data, so today's version can still read it.

### 3. Save only if nothing changed

A save is a `PATCH` filtered on both the sync code and the `updated_at` that was read. If
another device saved first, it matches no row, and the device reads and combines again. After
five tries it waits for the next 10-second check. Each save's `updated_at` is always later than
the one it replaces, so two saves in the same millisecond can't be mistaken for one.

A code with no row yet uses a plain insert, which fails safely if another device got there first.
A device with nothing to save doesn't create a row.

### 4. The merge reports what changed

The app doesn't compare the two copies as text, because the database may return fields in a
different order. That would look like a change every time, and two devices would keep saving
forever. The merge itself reports whether the server or this device needs updating.

### 5. One sync at a time

Edits, the 10-second timer, reconnecting and reopening the app all call the same function. A
call made during a sync runs once more afterward. Sync requests give up after 10 seconds, so a
stuck one can't block the rest.

Two details matter while a request is out. What a save sends is noted before it goes, because
the app can add a bet to the same list meanwhile. And if another tab synced during a read, the
reply may be out of date, so it's thrown away and read again.

## Order

```
1 Merge rules
└─ 2 Sync loop
   └─ 3 Second tab and interrupted saves
      └─ Checkpoint A: works against the real Supabase table
         ├─ 4 Offline changes
         ├─ 5 Hand edits
         ├─ 6 Pairing and Clear all
         └─ Checkpoint B
            └─ 7 Settings status, Add tab typing
               └─ 8 Docs and final checks
                  └─ Checkpoint C: ready to ship
```

Tasks 4–6 don't depend on each other, but they share `app.js`, `sync.js` and the test file, so
all eight are done in order in one session. Nothing is deployed until Checkpoint C.

## Risks and Mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Supabase refuses the guarded `PATCH`. **Settled 2026-12-29: it's accepted** | High | Checkpoint A tests it early. If it's refused, stop and ask, because the fix would be a database change |
| Two tabs in one browser: an old tab saves its shorter list, and the missing bet looks deleted | High | Each tab combines its changes with the saved copy instead of replacing it (Task 3) |
| A save is cut off, or storage is full, leaving bets and record out of step | High | Save the bets first and the record last. If it's cut off, a bet can look newly added but never deleted |
| Two devices save back and forth forever | Medium | Decision 4, plus a test where the simulated server reorders fields |
| An old version left open overwrites the list | Medium | Known limit in the spec. Reopen the app on each device after the deploy |
| The new version misbehaves after shipping | Medium | Going back is safe: the old version reads the same data. Export a copy of your bets from Settings before deploying |

## Open Questions

None block the build. Whether someone without your code can read your bets is still open in the
spec, and should be settled before friends use the app.
