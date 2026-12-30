# Capability Map: Better, more reliable dashboard

Status: approved 2026-12-29

Goal: make the app run more reliably and feel better to use, for me and a few friends.

| Module id | Responsibility | Depends on |
|---|---|---|
| `safe-sync` | Bets and pins from every paired device are kept; offline changes upload on reconnect | – |
| `honest-refresh` | Time limits on requests, a "4 min old" label, a refresh button that admits failure | – |
| `faster-start` | Last known scores appear instantly; bets no longer wait for the player list | `honest-refresh` |
| `home` | Home screen with today's NBA and NFL games, the new name, better use of laptop width | `honest-refresh` |
| `favorite-teams` | Follow teams so their games always come first | `home`, `safe-sync` |

Build order: `safe-sync` → `honest-refresh` → `faster-start` → `home` → `favorite-teams`

Each module gets its own spec in this folder, `SPEC-<module id>.md`, written and approved
before its code. `safe-sync`, `honest-refresh` and `faster-start` are built, `home` has an
approved spec, and `favorite-teams` has none yet.

## Decisions already made

These apply to every module:

- **Users:** me and a few friends. Not a public product.
- **Rules that stay:** no npm dependencies, no framework, no build step; no running costs; no accounts.

These apply to `home`:

- The app opens on Home: today's games from both sports, live and pinned first, with a short
  strip for open bets that shows only when there are some.
- Live, Add bet and History stay as three separate tabs.
- Fantasy stays as it is, including the key prompt friends see.
- The name becomes "NBA/NFL Dashboard", with "Dashboard" as the icon label.
- ESPN returns the NFL a week at a time, finished games included, so Home has to pick out
  today's games itself.

## Out of scope (deferred)

- **Phone alerts when a leg hits.** Something has to watch games while the app is closed;
  whether that can be done for free hasn't been checked.
- **Standings.** Useful, but it doesn't fix anything that's broken.
- **Friends' own Sleeper leagues.** A sizeable feature of its own.
