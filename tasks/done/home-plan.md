# Implementation Plan: Home

Status: built 2026-12-30
Source spec: [spec/SPEC-home.md](../../spec/SPEC-home.md)
Tasks: [home-todo.md](home-todo.md)

## Overview

First build Home as an extra tab, and only then make the app open on it. Next, move the sounds for
bets to one place so Home can use them. The wide layout and the new name come last.

## What I tried first

On 2026-12-30, in throwaway copies of the app with sync turned off, using a real Chrome:

| Situation | What happened |
|---|---|
| A bet wins at the final whistle, with Live open | It vanished with no sound or message, like a losing bet |
| Scores redraw between pressing and releasing the mouse on a game | The click did nothing, 6 times out of 6 |
| The same, with a finger on a phone-sized screen | The tap worked, 6 times out of 6 |
| The same, with redraws waiting for the click to finish | All 12 worked, with mouse and finger |
| A green flash redrawn halfway through | It carried on from the same point, if told how long it had been running |
| Games with the wide layout | Works, but its sport and day buttons stretch across the whole window |

**Not tried:** Safari, which is what iPhones use.

## Additions to the spec

The spec didn't cover these. They were approved with this plan, and Task 1 adds them to the spec.

1. **A winning bet gets a message too**, like "2-leg parlay won", with the usual sound. A spread,
   moneyline or under is only decided at the final whistle, and at that moment the bet leaves Live.
   A pushed or voided bet gets a message and no sound.
2. **On screens that show no bets, a short message replaces the flash**, like "Damian Lillard hit".
   The spec says changes are announced on whichever screen you're on. Today the sound waits until
   you next open Live.
3. **Clicks aren't lost when scores update.** I saw this on Games. Live redraws the same way, every
   3 seconds during a game, and Home would have three things updating separately. The fix is one
   small function, used by Home, Live, Games and box scores.

## Architecture Decisions

### 1. Home keeps its own copy of each sport's board

Games holds one sport at a time, and remembers which day or week you picked. Home always wants both
sports and always today, so it asks for each without naming a day. That's also what moves it to the
new day after 6am.

When Games loads the current board, Home gets it too, so going back to Home never shows older scores
than you just saw. Saving the last boards works as it does now.

### 2. Each sport updates on its own

Each has its own timer, retries and age, using the pieces `honest-refresh` added. So a stuck NFL
request can't slow the NBA. Both timers stop when you leave Home or hide the app.

### 3. Home redraws only what changed

The bets strip and the games are separate parts, and a part is redrawn only if its HTML is
different. Otherwise three updates arriving close together would cut each other's animations short.

### 4. One place notices that a leg or bet changed

Today that happens while Live is being drawn, so nothing is noticed on other screens, and a bet that
has just ended is never drawn. Instead, each new answer about your bets is compared with the last
one, before anything is drawn.

- The comparison is a new function in `markets.js`, with no page code. How bets are settled doesn't
  change: that code only reports which bets it just settled.
- The first real answer after opening is only remembered, never announced. That keeps the current
  rule about changes that happened while the app was closed.
- If the last leg hits and the bet wins at the same moment, you get one sound and one message.
- If the app is hidden, the message waits until you're back.

### 5. The order of games doesn't change

`sortGames` already orders games the way the spec asks, and works with both sports mixed together.
`favorite-teams` can extend it later.

### 6. A game with no time is recognized by the word "TBD"

ESPN writes that instead of a time, and the app already receives it, so nothing changes in `api/`.

### 7. On a wide Games, the buttons keep today's width

The sport, day and week buttons stay 692 pixels wide and centered, with the games below using the
full width. That also keeps them in the same place when you switch to Fantasy, which stays narrow.

## Order

```
1 Fix the tiles
└─ 2 Rules for Home
   └─ 3 Home as a new tab
      └─ 4 The app opens on Home
         └─ Checkpoint A: Home works, even with one sport missing
            ├─ 5 Announce hits, wins and losses once
            │  └─ 6 The bets strip
            ├─ 7 Clicks survive an update
            └─ 8 The wide layout
               └─ Checkpoint B: bets and layout
                  └─ 9 The new name
                     └─ 10 Docs and final checks
                        └─ Checkpoint C: ready to ship
```

Most tasks share `app.js`, so all ten are done in order in one session, with one commit each.
Nothing is deployed until Checkpoint C.

## Risks and Mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Opening on Home breaks a link, Back or the installed app | High | It's its own small task, done after Home works. By hand: every tab, box score and link |
| Moving the sounds changes how a bet is settled | High | The settlement code only gains a list of what it settled. The existing bet tests must pass unchanged |
| A change is announced twice, or after reopening | Medium | One function with its own tests, including saved scores and a bet with several legs |
| Three updates make Home flicker or jump | Medium | Redraw only what changed. By hand: watch it with both sports and bets updating |
| One sport's old scores pass for current ones | Medium | Each sport and the strip are aged separately, and the header uses the oldest |
| Safari behaves differently from Chrome | Medium | Nothing here needs new browser features. Check on your iPhone after deploying |

## How the by-hand checks work

As for `faster-start`: a throwaway copy with sync turned off and an API that can be told to work,
fail, be slow or never answer. It runs in a separate Chrome with an empty profile, so it can't reach
Supabase, your bets or your own Chrome. It isn't added to the repo.

## Open Questions

None block the build. Whether someone without your code can read your bets is still open from
`safe-sync`, and should be settled before friends use the app.
