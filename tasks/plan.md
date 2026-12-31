# Implementation Plan: Favorite Teams

Status: approved 2026-12-31
Source spec: [spec/SPEC-favorite-teams.md](../spec/SPEC-favorite-teams.md)
Tasks: [todo.md](todo.md)

## Overview

First the order of games and safe storage, which can be fully tested before anything shows. Then
Settings, where you can follow a team for the first time. The heart, the box score buttons and the
line on Home build on that.

## What I tried first

On 2026-12-31, on static pages with the app's own styles, and with the real sync code against a
simulated server:

| Question | What happened |
|---|---|
| Do followed teams survive a device with an older version? | Yes, saved among the pins with a date that never expires. In a field of their own they were erased |
| Does the live version cope with those entries? | Yes, its order of games didn't change |
| Do the Follow buttons fit under each team in a box score? | No. With three-digit scores, "Following" sticks out at 390 pixels and below |
| Do they fit in a row of their own? | Yes, at all six widths I tried, from 320 to 768 |
| Does every team name fit in Settings? | Yes, at 13 widths from 320 to 1440, with buttons at least 72 pixels wide and 10 pixel text |
| How much do 30 logos download? | 1.7 MB at the size the app uses now, 0.15 MB in ESPN's smaller copies |

**Not tried:** Safari, which is what iPhones use.

## Additions to the spec

The spec didn't cover these. They're approved with this plan, and Task 1 adds them to the spec.

1. **The Follow buttons get a row of their own** at the bottom of the box score's header, each on its
   team's side. That makes the header 42 pixels taller.
2. **Settings uses ESPN's smaller copies of the logos.** They come from the same ESPN site as now.
3. **Most phones show four teams per row in Settings**, not five as in the mock-up. Those narrower
   than 375 pixels show three.
4. **The strip above a box score follows the new order but has no hearts**, because it shows no team
   names.
5. **Home's line shows only when there are games above it**, not with "No games today" or an error.
6. **The two tests about syncing go in `scripts/test-sync.mjs`**, which already has the simulated
   devices.

## Architecture Decisions

### 1. Followed teams are saved among the pins

An entry looks like `team:nba:13`, next to pins like `nba:401910217`. Sync already carries pins, so
`sync.js` and `merge.js` don't change at all.

The rule that drops pins after 3 days moves from `app.js` to `scores.js`, word for word, because
`app.js` can't be loaded by the tests.

### 2. One function decides the order

Home, Games and the strip above a box score all use `sortGames`. It gets one new step between
"pinned" and "everything else", and nothing else decides about order.

### 3. The list of teams needs nothing else

`teams.js` holds the 62 teams and uses no other file except the icons, so `scores.js` can use it
without the two depending on each other.

### 4. Settings changes the buttons in place

Redrawing Settings would clear a fantasy key you're typing and lose your place on a keyboard. So a
tap only switches that button on or off. The same function runs when another device's change
arrives while Settings is open.

The NBA/NFL switch there is separate from the one on Games, so it doesn't change what Games shows.

### 5. Going back is safe

If this has to be undone after deploying, the current version ignores the new entries and keeps
them.

## Order

```
1 The list and the order
└─ 2 Keeping and syncing teams
   └─ 3 Choose teams in Settings
      └─ Checkpoint A: following works, on two devices
         ├─ 4 The heart
         │  └─ 5 Follow in a box score
         └─ 6 The line on Home
            └─ 7 Docs and final checks
               └─ Checkpoint B: ready to ship
```

Most tasks share `scores.js` or `app.js`, so all seven are done in order in one session, with one
commit each. Nothing is deployed until Checkpoint B.

## Risks and Mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Something about saving teams harms your bets | High | `sync.js` and `merge.js` don't change. The existing sync tests must pass unchanged |
| An older version on another device erases your teams | High | Task 2 tests a device that saves the way older versions do, before anything can be followed |
| Following an NBA team moves an NFL game | Medium | The sports share 30 ids, so the sport is part of every entry, and a test uses a shared id |
| The order changes for people who follow no teams | Medium | A test compares it with the order from before this change, on real scoreboards |
| A tap on a Follow button does nothing because the score updated | Low | Box scores already wait for a tap to finish. By hand: tap during updates |
| ESPN's smaller logos stop working | Low | The team's name is always under the logo, so you can still choose |
| Safari behaves differently from Chrome | Medium | Nothing here needs new browser features. Check on your iPhone after deploying |

## How the by-hand checks work

As for Home: a throwaway copy with sync turned off and an API with made-up answers. For two devices,
a second copy syncs with a pretend server on this computer. Both run in a separate Chrome with an
empty profile, so they can't reach Supabase, your bets or your own Chrome. My tools from Home were in
a temporary folder that has since been cleared, so Task 3 starts by rebuilding the parts it needs.
None of it is added to the repo.

## Open Questions

None block the build. Whether someone without your code can read your bets, and now your teams, is
still open from `safe-sync`, and should be settled before friends use the app.
