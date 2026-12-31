# NBA/NFL Dashboard

A live NBA and NFL stats and scores dashboard, built for personal use. Every game's
scores, full box scores and a play-by-play feed in one place, plus fantasy matchups,
all updating on their own on a laptop and on a phone, with no subscription and no
paid APIs.

I built it because I kept missing the actual game while bouncing between apps,
waiting on slow loads, and never finding all the stats I wanted in one place.

## How it works

Stats come from ESPN's public site API (no key, no cost). `cache-control: max-age=5`
on their side means data lands within roughly 5–15 seconds of live.

A game's full summary from ESPN is far too heavy to poll from a phone, so the
functions in `api/` fetch it, trim it down to what the view draws, and set an edge
cache based on the state of the game: 5 seconds while it's live, an hour once it's
final, and a minute otherwise. Every device's request in that window shares one
upstream fetch. A failed ESPN call returns an error and is never cached.

The header says whether the scores on screen are current: "Live", "Up to date", or
their age in amber, like "4 min old". Scores count as old after 30 seconds with a game
in progress, or 3 minutes without one. Old scores stay on screen, but their live dots
turn grey. Finished games never count as old.

A request that gets no answer is dropped after 10 seconds and tried again at the normal
pace. The API gives ESPN and Sleeper 3.5 seconds per request, so one stuck game can't
hold up the rest.

The app opens from a copy saved on the device, so it starts straight away on any
connection, or none. It shows the last scores it had, with their real age, and replaces
them as soon as new ones arrive. Yesterday's scoreboard isn't shown after 6am Eastern.

New versions download in the background. One is used only once every file has arrived and
matches, and it takes over while you're away from the app, never while you're typing.

The app opens on **Home**: today's games from both sports in one grid, with pinned games
first, then your teams', then live ones. Each sport loads and refreshes by itself, so if
one fails the other stays current. The day changes at 6am Eastern. On a laptop, Home and
Games fit five games in a row.

**Follow a team** in Settings or from a box score, and its games come first on Home and
Games from then on, with a heart beside its name. Followed teams sync to your other
devices. They're saved among the pins, with a date that never expires, so a device with
an older version passes them on instead of erasing them.

The **Games** tab is every NBA game by day and every NFL game by week, as REAL-style
tiles. Tapping one opens an ESPN-style box score -- every column, starters and bench,
DNP rows, team totals and team stats -- refreshing every 5s while the game is live.
Every view polls on its own timer, and only while you are looking at it.

Every game also has a **live feed**. NBA plays are replayed in order into each
player's running line, so a card reads "B. Adebayo · 1/8 FG" with details that
show only when they matter: shooting streaks, milestones, foul trouble and the
bonus, lead changes, runs, team turnover counts. Each play's swing comes from
ESPN's win probability. NFL is drive by drive, with down and distance. On a phone
the feed is the first tab, and the team tabs carry a one-line latest-play strip; on
a wide screen it sits beside the box score.

**Fantasy** sits under NFL on the Games tab: your matchup in Luh Speds and PSK
(ESPN) and Gentelman (Sleeper), laid out like Sleeper's matchup screen -- team
cards, win probability, who's yet to play, then each lineup slot side by side
with points, projection, the game and the stat line, and the bench below.
Points come from each platform's own scoring: ESPN's fantasy API is uncached, and
Sleeper's are worked out from its live stats feed (cached 4s) with the league's
scoring settings, which reproduces Sleeper's own numbers exactly. A live matchup
refreshes every 5s.

## Layout

The main files:

| Path | What it does |
|---|---|
| `public/app.js` | State, polling loop, rendering. |
| `public/fresh.js` | Request time limits, update loops, and the rules for calling scores current. |
| `public/saved.js` | What's kept from the last visit, and when it can be shown. |
| `public/sw.js` | Opens the app from its saved copy, and downloads new versions whole. |
| `public/sync.js` | Cross-device sync over Supabase REST. No client library. |
| `public/merge.js` | Combines two devices' saved data. Pure functions. |
| `public/home.js` | Picks today's games for Home, and its HTML. Pure functions of the data. |
| `public/teams.js` | The teams you can follow, and the buttons for it. |
| `public/scores.js` | HTML for the Games tab and the box score. Pure functions of the data. |
| `public/feed.js` | HTML for the live feed. |
| `api/_espn.js` | ESPN fetching and normalization. |
| `api/scores.js` | One sport's scoreboard: NBA by day, NFL by week. |
| `api/box.js` | One game's full box score, in ESPN's own columns, plus its feed. |
| `api/_feed.js` | Replays the play-by-play into the feed's running lines and details. |
| `api/slate.js` | Today's games plus a searchable player index. |
| `api/fantasy.js`, `api/_fantasy.js` | Your three fantasy matchups, behind the fantasy key. |
| `public/fantasy.js` | HTML for the Fantasy view. |

## Running locally

```
npm run dev     # http://localhost:4321
npm run stamp   # after changing anything in public/: marks it as a new version
npm test        # sync, refreshing, starting up, Home, teams, box scores, live feed and fantasy
```

`localhost` always uses the files on disk, so there's no need to stamp while you work.

The sync suite simulates several devices, the refresh suite an ESPN that fails or never
answers, the start suite a browser switching versions, the Home suite scoreboards on
either side of 6am, and the teams suite what following a team changes. None touch the
network. The rest use real finished games: they check the box-score tables against known
final numbers, so changes can be tested without waiting for tip-off. The feed suite
replays whole games play by play and requires the result to equal ESPN's final box score
for every player and stat.

## Deploying

Run `npm run stamp` and commit the result before pushing a change to anything in
`public/`. It writes a fingerprint of each file into `sw.js`, which is how a phone knows
there's something new and that the files belong together. If it's forgotten, `npm test`
fails, and phones keep the version they have.

Pushing to `main` triggers a deployment, but Vercel will mark it `BLOCKED` unless
GitHub can attribute the commit to the account that owns the Vercel project. On a
Hobby team the commit author must verifiably be the team owner, and GitHub matches
commits to accounts by **verified email only** — a commit whose email is not on the
account shows `author: null` in the API and cannot be verified.

This repo is therefore configured to commit as the GitHub-provided noreply address:

```
git config user.email "110620877+ShaaravJag@users.noreply.github.com"
```

That address always attributes to the account and keeps a real email out of the
history. To check attribution after a push:

```
gh api repos/ShaaravJag/nba-nfl-dashboard/commits/HEAD --jq '.author.login'
```

`null` means the deployment will be blocked. If a deployment does get blocked, it
can still be shipped through the API, which is authenticated as the account rather
than the commit author.

### Fantasy setup

The site is public, so the Fantasy view is locked. Three environment variables in
Vercel (Settings → Environment Variables), then a redeploy:

| Variable | What it is |
|---|---|
| `FANTASY_KEY` | Any passphrase. Enter the same one under Settings → Fantasy on each device. |
| `ESPN_S2`, `ESPN_SWID` | The ESPN login cookies for the two private ESPN leagues (see the Fantasy project's `README-CREDENTIALS.md`). |

`/api/fantasy` answers 401 without the key and is never cached at the edge. For
`npm run dev`, put the same three lines in a gitignored `.env.local`. With the
ESPN cookies in the environment, `npm test` also checks the ESPN leagues' stat lines
against ESPN's box scores.

## Known limits

- ESPN publishes no NBA possession, so only NFL tiles show who has the ball.
- NFL plays name no players in a form that can be counted, so the NFL feed has
  no per-player running lines or streaks. ESPN occasionally corrects a stat after
  the game without changing the play text; the feed follows the plays.
- "Live" can trail ESPN by up to about 15 seconds, because devices share one cached
  answer. ESPN itself also trails the broadcast.
- A new version shows up the next time you open or return to the app, not straight away.
  If an open window was busy, it can take one more visit.
- On a connection too slow to finish a request in 10 seconds, a screen won't update. Its
  scores show their age, and it keeps trying.

## Sync

One Supabase table holds one row per sync code. The 12-character random code is the
shared secret; row-level security only exposes a row whose id you already have.
localStorage remains the source of truth on each device, so the app works offline
and keeps working if the Supabase project pauses.

No device overwrites another. Each sync reads the server's copy, combines it with
this device's, and saves only if nobody else saved in between. A small record of what
the server last had tells an item added here from one deleted there, and when it's
unclear whether to keep something, it's kept.

Changes made offline upload as soon as the device is back online or the app is next
opened. Settings shows how many are waiting, and Clear all clears every paired device.
All of this holds once every paired device has loaded this version.
