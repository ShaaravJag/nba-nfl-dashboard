# Implementation Plan: Honest Refresh

Status: built 2026-12-30
Source spec: [spec/SPEC-honest-refresh.md](../../spec/SPEC-honest-refresh.md)
Tasks: [honest-refresh-todo.md](honest-refresh-todo.md)

## Overview

First make sure nothing can freeze, in the app and on the server. Then have every screen say how
old its scores are. Last, fix the Add tab and the slow start for new bets, which need both.

## Architecture Decisions

### 1. One small file decides what's current

`public/fresh.js` holds two things, with no page or network code of its own so both can be tested
directly:

- **Requests.** `get(kind, url)` gives up after 10 seconds. A newer request of the same kind
  cancels one still waiting, and a cancelled one reports neither success nor failure. The kinds
  are bets, scores, box score, fantasy and player list.
- **Label rules.** Given when each thing on screen last arrived, and whether it's live, finished
  or upcoming, it returns "Live", "Up to date" or "4 min old".

`app.js` keeps doing the fetching, timers and drawing, as now.

### 2. Age uses the ordinary clock, not the browser's stopwatch

The browser's stopwatch (`performance.now()`) is the usual way to ignore a wrong clock, but in some
browsers it stops while a laptop or phone sleeps. Scores from before an hour's sleep would then look
a minute old. Comparing two readings of the same ordinary clock is right even if that clock is
wrong. If the clock is moved back, the age stops at zero.

### 3. Greying out doesn't redraw the screen

A check every few seconds updates the label and switches a style on whatever is out of date.
Redrawing instead would disturb scrolling and animations. The same check runs after every redraw,
since a redraw clears the style.

A box score has two ages: the game itself, which the label follows, and the strip of other games
above it, which refreshes separately.

### 4. The server's limit is 3.5 seconds per outside request

The player list, Fantasy and pre-game box scores each ask in two rounds, so the worst case is about
7 seconds: inside the spec's 8, and well inside the app's 10. ESPN normally answers in under 0.5.

The `/api` files set the limit; the shared ESPN helper has none by default. On this Mac, Node can
freeze for 4 to 7 seconds on its first secure request, because of a certificate setting in the
environment. The existing suites use the helper directly and would fail at random. Vercel doesn't
use that setting.

Sleeper's 5 MB player map is the exception. It loads in the background and nothing waits for it, so
it gets 30 seconds.

### 5. A partial player list is used but not trusted

`/api/slate` adds `missing`, naming each sport with anything it couldn't load. A partial list is
shared for 15 seconds instead of 10 minutes, and the app asks again next time you open Add. Import
refuses only if a leg has no match and its sport is in `missing`. A real "no game today" still
imports as it does now.

### 6. What the refresh button says when only sync fails

The spec doesn't cover this case. If the scores refreshed but sync didn't, it says "Refreshed, but
your bets didn't sync." "Couldn't refresh" would be wrong there.

## Order

```
1 App requests can't freeze        2 Live games: limits and honest errors
│                                  └─ 3 Player list and Fantasy: the same
└──────────────┬───────────────────┘
               Checkpoint A: the freeze is gone
               └─ 4 Header label
                  ├─ 5 Old scores stop looking live
                  └─ 6 Refresh button
                     └─ Checkpoint B: every screen is honest
                        ├─ 7 Add tab recovers
                        ├─ 8 New bets update right away
                        └─ 9 Docs and final checks
                           └─ Checkpoint C: ready to ship
```

Tasks 1 and 2 don't depend on each other, and neither do 5 and 6, or 7 and 8. Most of them share
`app.js` or the test file, so all nine are done in order in one session. Nothing is deployed until
Checkpoint C.

## Risks and Mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Cancelling a request leaves two update loops running, or none | High | One timer per loop, set only after the request ends. A test counts requests after several cancels |
| Reloading the player list clears what you're typing | High | Redraw only the search results. Today, startup redraws the whole Add tab when loading ends, which would clear pasted text; Task 7 removes that |
| 10 seconds is too short on a weak signal | Medium | The largest request took 1.2 seconds uncached. If one does run out of time, the screen says so and keeps trying |
| The label flickers between "Live" and an age | Medium | 30 seconds is ten missed updates for a live bet, and three for the Games tab |
| A phone still running the old app gets the new error answers | Low | The old app already handles errors: it says "offline" and keeps its scores |
| More requests use up Vercel's free allowance | Low | The pace doesn't change. A new bet only starts it sooner |
| `npm run dev` fails its first request because of the certificate freeze | Low | Local only, and the app retries within seconds |

## How the by-hand checks work

They use a throwaway copy of the app in a temporary folder, with sync turned off and an API that can
be told to work, fail or never answer. It can't reach Supabase or your bets, and isn't added to the
repo. The live checks need a game in progress. If none is on, they use a finished game rewound to a
moment mid-game, as `test-live-path.mjs` already does.

## Open Questions

None block the build. Whether someone without your code can read your bets is still open from
`safe-sync`, and should be settled before friends use the app.
