# Fantasy Live — project guide for Claude Code

Standalone Electron desktop app: a live game-day viewer for an ESPN fantasy football league
(league 1330096, "Year 13 PDT", owner's team = Team Sanchez, teamId 9), styled like Kalshi.
No AI runs at runtime; the app talks to ESPN, Kalshi and Polymarket directly.

## Run
- `npm start` (or the "Fantasy Live" desktop shortcut → node_modules\electron\dist\electron.exe ".")
- F5 refresh, F11 full screen, F12 devtools.
- Logs: `%APPDATA%\fantasy-live\main.log`, `renderer.log` (console errors), `last.json` (last snapshot, every 30 s).

## Files
- `main.js` — Electron main process. Polls every 1 s (`tick` → `buildSnapshot`) and sends a snapshot to the renderer over IPC `data`.
  Slow sources are cached and refreshed in the background so a tick stays well under a second.
- `mktproj.js` — market-implied projections: Kalshi prop ladders → per-stat distributions → correlated Monte Carlo scored with the league's settings (mean, 10th/90th pct). Stats Kalshi doesn't price fall back to ESPN. Pure module, `npm test` runs `test/mktproj.test.js`. Each result carries `det` (per-stat breakdown, ladder fit, histogram) for the Market tab.
- `mktview.js` — renderer for the Market tab (loaded after app.js, shares its globals); records per-player projection history while the app is open.
- `preload.js` — exposes `window.fl` (refresh, focus, login, logout, cfg, player, gamelog, mhist, history, drive, fullscreen).
- `app.js` — renderer. All DOM writes go through `setH(el, html)` (morphdom patching = no flicker). Never assign innerHTML directly.
- `gamecast.js` — the big GameCast field. Draws on `<canvas class="gcfx">` in its own requestAnimationFrame loop (Sky Cam, or Cartridge arcade mode);
  app.js only calls `GC.set(gameId, model)` each render. Play animations and the 22 players are choreographed from ESPN play-by-play
  (start/end spot, type, text), not tracking data. Small game cards still use the SVG `field()` in app.js.
- `styles.css`, `index.html`, `morphdom.js` (vendored morphdom 2.7.4).

## Data sources (all fetched in main.js; renderer has CSP script-src 'self')
- ESPN Fantasy (private league, needs `espn_s2` + `SWID` cookies from the `persist:espn` session; user signs in via the app's login window):
  `https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/seasons/2026/segments/0/leagues/1330096`
  views mStatus/mSettings/mTeam (cached 60 s), mScoreboard+mMatchupScore (live), mMatchup+mRoster (season sim), kona_playercard (game logs, `x-fantasy-filter` header).
  Stats: statSourceId 0 actual / 1 projection; statSplitTypeId 1 weekly, 0 season/ROS. `appliedStats` = per-stat fantasy points (used for D/ST & K breakdowns).
  Side fields: `totalProjectedPointsLive` (ESPN proj), `winProbability` (ESPN chance to win).
- ESPN NFL (public): scoreboard `site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard`; summary `.../summary?event=ID` (box score + drives, yardsToEndzone per play).
- ESPN athlete bio: `site.web.api.espn.com/apis/common/v3/sports/football/nfl/athletes/{id}`.
- Kalshi (public, no CORS → main only): `api.elections.kalshi.com/trade-api/v2`
  games `events?series_ticker=KXNFLGAME&status=open&with_nested_markets=true`; props `events/{SERIES}-{datepair}` for
  KXNFLTD, KXNFLRECYDS, KXNFLRSHYDS, KXNFLPASSYDS, KXNFLREC, KXNFLPASSTDS; candlesticks `series/{S}/markets/{T}/candlesticks`;
  live game data `milestones?related_event_ticker=…` → `live_data/football_game/milestone/{id}`. Team codes: JAX→JAC, WSH→WAS. Mind rate limits (429).
- Polymarket Gamma (public): `gamma-api.polymarket.com/events?slug=nfl-{away}-{home}-{YYYY-MM-DD}`; history `clob.polymarket.com/prices-history`.

## Features (where to look)
Matchup page (hero + ESPN win% chart, H2H lineups with live box lines & game phases, GameCast field with per-play drive bars/drives list,
Kalshi/Polymarket market chart + table, player props), Players page (bio, game log, prop ladders with price charts), Season tab
(10k Monte Carlo: projected standings, schedule, bracket; current standings), matchup strip to view any league matchup,
point-updates feed + rolling ticker, touchdown celebrations, drag-and-drop widgets (layout in localStorage).

## Conventions
- Keep the main tick fast: anything slow goes through a cache + background refresh (see pmCached, propsCached, kliveCached, boxFor).
- Never commit secrets. ESPN cookies live only in Electron's userData, not in this repo.
- Test UI changes by running the app and checking `renderer.log`.
