# Implementation Plan: Faster Start

Status: built 2026-12-30
Source spec: [spec/SPEC-faster-start.md](../../spec/SPEC-faster-start.md)
Tasks: [todo.md](faster-start-todo.md)

## Overview

First make the app open from its saved copy and switch versions safely. That's the riskiest part,
because a mistake there reaches every phone. Then show the last scores straight away.

## What I tried first

On 2026-12-30, in throwaway copies of the app with sync turned off, using a real Chrome:

| Situation | What happened |
|---|---|
| Moving from today's live version to the new way | Worked. The new way was in use from the second opening |
| New version out while the app is open | Nothing changed on screen until the switch |
| One old file mixed into a new version | The whole version was refused. The complete one was picked up at the next check |
| A version whose `app.js` crashes, then a fix | The fix was in use after opening twice, with no help from the broken app |
| Checking when nothing is new | One request |
| Switching while a second window is loading | In 9 tries, that window always ended up on one complete version |

**One result is unexplained.** In an earlier run, two windows opened during a switch hadn't started
after 2.6 seconds. It didn't happen again in those 9 tries. Task 2 tests for it by name.

**Not tried:** Safari, which is what iPhones use. This Mac has no iPhone simulator.

## Architecture Decisions

### 1. `sw.js` lists every file with its fingerprint

`npm run stamp` writes a version and a SHA-256 fingerprint (a short code that changes if the file
does) for each app file into `sw.js`. A phone downloads all the files, checks each fingerprint, and
saves them only if every one matches. That's how a half-finished deployment is refused.

The browser checks `sw.js` for changes by itself on every opening, without the app's help. So even
a version that can't start gets replaced.

### 2. The new version waits, then switches while you're away

A new version is downloaded and then waits. It takes over at one of these moments:

- **You leave the app.** It switches in the background, so it's already there when you come back.
- **You come back to the app**, if it couldn't finish while you were away. Phones pause apps soon
  after you leave them.
- **You open the app**, or every window was closed. An opened app asks after a second, because
  Chrome can take 30 seconds to switch if asked while it's still loading.

It never switches with a bet half-built, text typed, or an import running. When you come back it
can take up to a second, so it checks again just before reloading. If you've touched anything by
then, it waits until you next leave.

No switch happens while a window is loading: the old version holds it off until that window has all
its files, or for 10 seconds. My first design had such a window reload itself, but in the real app
one window in 20 still ran on a mix. With this one, none did in 60 switches.

### 3. `localhost` always uses the files on disk

Otherwise `npm run dev` would show old code until you ran the stamp. This isn't in the spec. By-hand
tests use `127.0.0.1`, which behaves like the real site.

### 4. Each saved score remembers whether anything newer has arrived

`saved.js` keeps that list, and it settles three things found while reading the code:

- **Settling.** If one game fails to load, the app would settle bets using its saved copy. Only
  games that have arrived since opening may count.
- **Flash and beep.** They compare with the last status shown. A saved status isn't remembered, so
  the first real answer has nothing to compare with.
- **Fast retries.** After a failed load, Games retries in 2, 4, then 8 seconds, but only when it has
  nothing to show. A saved board would switch that off and leave you waiting up to a minute.

### 5. Saved scores can't stop the app opening

A later version may expect different fields from the ones saved. If drawing saved scores fails for
any reason, they're deleted and the app opens without them.

They're saved after every good answer, not on a timer, so there's nothing to lose when a phone
closes the app. If saving a bet fails because storage is full, they're deleted and the bet is saved
again. `sync.js` already accepts a replacement storage, so it doesn't change.

### 6. The 6am rule is rewritten to work in every browser

Today `sportsDay` runs only on the server. It turns a date into text and reads it back, which some
browsers can't do reliably. The shared version reads the parts directly. A test compares it with the
current one for every hour of a year, clock changes included.

## Order

```
1 Open from the saved copy
└─ 2 Switch versions safely
   └─ 3 A faster first visit
      └─ Checkpoint A: opens instantly, and can't get stuck
         ├─ 4 Bets stop waiting for the player list
         └─ 5 Rules for saved scores
            ├─ 6 Live shows the last scores
            └─ 7 Games shows the last boards
               └─ Checkpoint B: scores show straight away, and only for looking at
                  └─ 8 Docs and final checks
                     └─ Checkpoint C: ready to ship
```

Most tasks share `app.js`, `sw.js` or the test file, so all eight are done in order in one session.
Nothing is deployed until Checkpoint C.

## Risks and Mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Safari behaves differently from Chrome | High | Use only long-supported features. If the new way can't install, today's version keeps running. Check on your iPhone right after deploying |
| A phone gets stuck on an old or broken version | High | The browser finds the fix without the app's help. Checkpoint A also tests going back to today's version |
| A reload loses something you typed | High | Check for typing twice: before asking to switch, and before reloading |
| The stamp is forgotten | Medium | `npm test` fails. If it's pushed anyway, phones keep the complete old version |
| A window doesn't start during a switch | Medium | Unexplained, seen in one run. Task 2 repeats it 20 times |
| Saved scores pass for current ones | Medium | They keep their original time, so the header and grey dots work as they do for any old score |

## How the by-hand checks work

They use a throwaway copy of the app in a temporary folder, with sync turned off and an API that can
be told to work, fail, be slow or never answer. It runs in a separate Chrome with an empty profile,
so it can't reach Supabase, your bets or your own Chrome. It isn't added to the repo.

## Open Questions

None block the build. Whether someone without your code can read your bets is still open from
`safe-sync`, and should be settled before friends use the app.
