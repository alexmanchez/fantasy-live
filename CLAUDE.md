# Fantasy Live — project guide for Claude Code

Standalone Electron desktop app: a live game-day viewer for an ESPN fantasy football league, styled like Kalshi.
The default league is 1330096 ("Year 13 PDT"); the league ID is editable on first run and in Settings, and each user's team is
detected from their ESPN login or picked from a list (there is no default team). No AI runs at runtime; the app talks to ESPN,
Kalshi and Polymarket directly.

## Run, test, release
- `npm start` runs the app. F5 refresh, F11 full screen, F12 devtools. Only one copy runs at a time (single-instance lock).
- `npm test` = unit tests (`node --test test/*.test.js`) + Electron smoke tests (`test/smoke`, real renderer in a hidden window fed
  sanitised snapshots from `test/fixtures`; fails on any console error). `npm run test:unit` runs only the unit tests (used in CI).
- `npm run dist` builds the Windows installer (`dist/Fantasy-Live-Setup-<version>.exe`, electron-builder NSIS, unsigned);
  `npm run pack` builds the unpacked app. Pushing a tag `v<version>` (must match package.json) runs `.github/workflows/release.yml`,
  which builds the installer and attaches it to a GitHub Release.
- Logs and data: `%APPDATA%\fantasy-live\` holds `main.log`, `renderer.log` (console errors), `last.json` (last snapshot, every 30 s),
  `config.json`, `feed.json`, `history\*.jsonl`. The folder name is pinned in main.js so packaged and dev builds share it.
- QA: `qa/harness/run.js` replays mocked snapshots through the real renderer and takes screenshots (see `qa/harness/README.md`);
  `qa/TRIAGE.md` and `qa/<persona>.md` are the test-panel reports. `qa/fixtures/` and `qa/shots/` are gitignored (real league names).

## Files
Main process (repo root):
- `main.js` — Electron main. Background loops refresh each source into caches; `tick` (every 1 s) → `buildSnapshot` only assembles
  cached values (it never awaits the network) and sends the snapshot to the renderer over IPC `data`. The "SNAPSHOT CONTRACT" comment
  above `buildSnapshot` documents `seq`, `sources`, `auth`, `stale`, `teams`, `myId`, `needTeam`, `bye`, `errors`, `hist`, `feed[]`.
  The point feed (`feedChange`, the play ring, `playMatches`) attaches a play to a point change only when the play fits it, and lists
  changes seen after a gap in the score readings as quiet catch-up items; tested by `test/feed.test.js`.
- `net.js` — request scheduler behind `getJSON`: per-host concurrency caps, exponential backoff on 429/503 (honours Retry-After),
  in-flight de-duplication, timeout. Pure Node, tested by `test/net.test.js`.
- `mktprice.js` — the one pricing rule (`fair()`: mid of a two-sided book, else last trade clamped into the quote, else no price) and the
  pure market helpers (Kalshi event/prop matching, spread/total ladders, Polymarket parsing, candles). Its "MARKET CONTRACT" comment
  documents the price fields (`p`, `src`, `wide`, `chg`, `chgBase`, `venue`, …). Tested by `test/markets.test.js`.
- `mktproj.js` — market-implied projections: Kalshi prop ladders → per-stat distributions → correlated Monte Carlo scored with the
  league's settings (mean, P10/P90, quality, coverage). Needs two informative rungs per stat, otherwise that stat uses ESPN. `test/mktproj.test.js`.
- `freeagents.js` — free agents: the ESPN player-pool filter, parsing, and the rows of the Free agents tab (one headline number per player, `src` says
  whether it is market, model, ESPN or final; "vs your starter"). `dstproj.js` — D/ST model: opponent score distribution from Kalshi team totals
  (or spread/total), touchdowns scaled by the game's D/ST-TD market, the rest from ESPN's projected stats, league scoring. Both pure, `test/freeagents.test.js`.
- `seasonsim.js` — season Monte Carlo (any playoff size, ties, real playoff results once played), week-in-progress standings,
  game-log rows, K and D/ST breakdowns. Pure, tested by `test/season.test.js`.
- `preload.js` — exposes `window.fl` (onData, refresh, focus, login, logout, getCfg, setCfg, player, gamelog, faopen, mhist, history, drive, fullscreen, open).
  `getCfg` never returns cookies; `setCfg` takes a partial patch and validates it.

Renderer (`index.html` loads `theme.js`, `morphdom.js` and one ES-module entry, `src/renderer/main.js`):
- `core.js` (`setH`, `$`, `esc`, formatters), `state.js` (shared state: `S`, `view`, selections; other modules read the live bindings
  and change them through setters), `main.js` (entry: snapshot wiring, document-level listeners, init order).
- Features: `matchup.js` (render loop, hero, win chart, strip, insights, lineups, league widgets), `games.js` (sidebar game cards, SVG field),
  `gamecast.js` + `gcengine.js` (animated canvas field: Sky Cam / Cartridge mode, choreographed from play-by-play, not tracking data;
  it animates only the newest play or a clicked one and its frame loop rests when nothing moves) + `gcplay.js` (pure play reading:
  `kind()`, yard-line and direction helpers, `test/gcplay.test.js`),
  `markets.js` (game market chart/table, chart modal), `props.js`, `players.js`, `mktview.js` (Projections tab), `freeagents.js` (Free agents tab), `season.js`,
  `feed.js` (point updates + bottom ticker), `celebrations.js`, `layout.js` (drag-and-drop), `settings.js`, `onboarding.js`
  (welcome panel, team picker, banner, tour), `status.js` (per-source status dots), `dialog.js` (shared modal behaviour),
  `pop.js` (click/focus popovers for term explanations), `a11y.js` (one delegated keyboard handler), `motion.js` (reduced motion).
- Styles: `styles.css` (theme variables for Primetime dark / Daylight light, base and widgets), `onboarding.css`, `markets.css`.
- `morphdom.js` is vendored (2.7.4); `theme.js` applies the saved theme before first paint.

## Data sources (all fetched in the main process; renderer has CSP script-src 'self')
- ESPN Fantasy (private league, needs `espn_s2` + `SWID` cookies from the `persist:espn` session; the user signs in via the app's login window):
  `https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/seasons/{season}/segments/0/leagues/{leagueId}`
  views mStatus/mSettings/mTeam (every 60 s), mScoreboard+mMatchupScore (live), mMatchup+mRoster (season sim), kona_playercard (game logs, `x-fantasy-filter` header),
  kona_player_info (free agents: `filterStatus` FREEAGENT/WAIVERS, `filterSlotIds`, sorted by this week's projection; every 10 min on its own loop, 5 while games are live).
  Stats: statSourceId 0 actual / 1 projection; statSplitTypeId 1 weekly, 0 season/ROS. `appliedStats` = per-stat fantasy points.
  Side fields: `totalProjectedPointsLive` (ESPN proj), `winProbability` (ESPN chance to win). Season 0 in config = current season (auto).
- ESPN NFL (public): scoreboard `site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard`; summary `.../summary?event=ID` (box score + drives).
- ESPN athlete bio: `site.web.api.espn.com/apis/common/v3/sports/football/nfl/athletes/{id}`.
- Kalshi (public, no CORS → main only): `api.elections.kalshi.com/trade-api/v2`
  games `events?series_ticker=KXNFLGAME&status=open&with_nested_markets=true`; props `events/{SERIES}-{datepair}` for
  KXNFLTD, KXNFLRECYDS, KXNFLRSHYDS, KXNFLPASSYDS, KXNFLREC, KXNFLPASSTDS, KXNFLFFPTS (fantasy points on Sleeper full-PPR scoring, not the
  league's: always labelled as such); spread/total `KXNFLSPREAD`, `KXNFLTOTAL`; D/ST model `KXNFLTEAMTOTAL` (per-team ladder), `KXNFLDSTTD` (one market per game, either team); candlesticks `series/{S}/markets/{T}/candlesticks`;
  live game data `milestones?related_event_ticker=…` → `live_data/football_game/milestone/{id}`. Team codes: JAX→JAC, WSH→WAS.
- Polymarket Gamma (public): `gamma-api.polymarket.com/events?slug=nfl-{away}-{home}-{YYYY-MM-DD}` (+ `-player-props`); history `clob.polymarket.com/prices-history`.

## Conventions (non-negotiable)
- The tick stays fast: nothing slow is awaited in `tick`/`buildSnapshot`. New sources get a background loop or a `*Cached` wrapper.
- All network calls go through `net.getJSON` in the main process, so rate limits and backoff apply. Never fetch from the renderer.
- Every renderer DOM write goes through `setH(el, html)` (morphdom patching = no flicker). Never assign `innerHTML`. Escape with `esc()`.
- A failing source must not blank the UI: serve last good data and report it through `snap.sources` / `snap.stale`.
- The feed never guesses: no play text unless it names the player and fits the change, no celebration or desktop notification for
  catch-up items, negative changes or a touchdown that was taken back. One celebration per play.
- A game card shows one source at a time (`mg()` in `games.js`: Kalshi when fresh, else ESPN) for score, clock, down, possession, red zone.
- Market numbers say what they are: show the fair price `p` with its `src`, label every change with its baseline, label model output as model output.
- Never commit secrets or real league data. ESPN cookies live only in Electron's userData. The repo is public: no leaguemates' names
  in code, tests, fixtures or reports (test fixtures use "Team A".."Team L").
- Verify UI changes with `npm test` and the QA harness, then by running the app and checking `renderer.log`.
