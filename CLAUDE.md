# Fantasy Live — project guide for Claude Code

Standalone Electron desktop app: a live game-day viewer for an ESPN fantasy football league, styled like Kalshi.
There is no default league: the welcome panel asks for it (the league ID, or the league's ESPN web address pasted whole, from which
`leagueId` and `seasonId` are taken; `src/renderer/leagueid.js`), and Settings changes it. Users of versions before 1.1, which defaulted to
league 1330096, keep that league (`loadCfg`, `LEGACY_LEAGUE`: a config.json without `leagueId`, or none but a `last.json` / `feed.json` of
that league). A link to another sport's league is refused; an older `seasonId` in a link pasted in the welcome box is ignored (a past season
chosen in Settings is named in the banner and the header). Each user's team is detected from their ESPN login or picked from a list
(there is no default team; a login that manages several teams picks among them). Leagues that are not head-to-head points (`snap.leagueType`)
and leagues before their draft (`snap.predraft`) get an honest panel instead of a matchup. No AI runs at runtime; the app talks to ESPN, Kalshi and Polymarket directly, reads the weather forecast and a public expected-points file, and checks GitHub for a newer release.

## Run, test, release
- Electron 45 (`npm start` or the first `npm test` downloads the binary: since Electron 42 `npm ci` alone does not; `node node_modules/electron/install.js` fetches it explicitly). Node 22.12+.
- `npm start` runs the app. F5 refresh, F11 full screen, F12 devtools. Only one copy runs at a time (single-instance lock).
- `npm test` = unit tests (`node --test test/*.test.js`) + Electron smoke tests (`test/smoke`, real renderer in a hidden window fed
  sanitised snapshots from `test/fixtures`; fails on any console error). `npm run test:unit` runs only the unit tests.
  The smoke tests need a display: on Linux without one, `ELECTRON_DISABLE_SANDBOX=1 xvfb-run -a npm test`.
  `test/fixtures/snapshot-full.json` is the snapshot main.js itself builds from the synthetic world in `test/fixtures/world.js` (invented
  players, "Team A".."Team L", live / upcoming / final games, a bye, drives, Kalshi live data, props, market projections, D/ST model, season,
  free agents). `test/fixture-shape.test.js` rebuilds it and fails when `buildSnapshot` emits a key the fixture lacks or drops one it has:
  after a snapshot change run `node test/fixtures/make-full.js` and review the diff. The world also holds the live states that broke on real
  game days (a Kalshi stoppage with no down, props "vs kickoff", settled and unpriced rungs, a game without Polymarket, a bench D/ST on the
  live model, catch-up / points-allowed / extra-point feed items, thin and partial projections, waivers, roofs): `test/fixture-coverage.test.js`
  requires every key path the renderer reads, every null and every enum value of `test/fixtures/live-states.json` (shapes and plain words
  written from a real snapshot by `node test/fixtures/live-states.js <last.json>`), with a short list of known gaps.
  `test/fixtures/sanitize.js --in=<snapshot> --out=<folder>` turns a real snapshot into fixtures (Team A..L, TA..TL, no logos, owners, league
  name or id) and writes nothing if its self-check finds any real string left; it prints counts only.
- CI: `.github/workflows/ci.yml` runs on pull requests and pushes to main (syntax check, `npm audit --omit=dev`, a high or critical advisory in
  `electron` itself fails, unit tests, then the full suite under xvfb; the Electron binary is cached). `.github/dependabot.yml` proposes Electron
  patch / minor updates (grouped) and action updates weekly; the owner tests an Electron upgrade on his PC before merging.
- `npm run dist` builds the Windows installer (`dist/Fantasy-Live-Setup-<version>.exe`, electron-builder NSIS, unsigned);
  `npm run dist:mac` (macOS only) the Mac disk image (`dist/Fantasy-Live-<version>-mac.dmg`, universal, ad-hoc signed, not notarised:
  Gatekeeper's "Open Anyway" once). `npm run pack` builds the unpacked app. On macOS main.js sets a minimal app menu (`macMenu`: Quit,
  clipboard roles for the sign-in form, Cmd+R refresh, full screen); Windows has none. Pushing a tag `v<version>` (must match package.json)
  runs `.github/workflows/release.yml`: full suite on ubuntu, then the installer on windows and the unit tests + disk image on macos, then
  a separate job (the only one with `contents: write`) publishes the GitHub Release with `gh`, its body `.github/RELEASE_NOTES.md`
  (install steps for leaguemates) above the generated notes. Run by hand it stops at the installer artifacts (dry run). A tag whose commit is not on main fails the first job.
  Tags can't be pushed from the cloud sandbox: push them from Alex's PC.
- App icon and logo: `build/logo.js` draws the mark as SVG (a striped sunset behind a palm tree and a football, over a teal and a hot-pink line, on a navy tile;
  a heavier version with fewer parts below 48 px, a cream Daylight tile, a one-colour glyph). `npx electron build/make-icon.js` (Linux: under `xvfb-run -a`)
  writes `build/icon.ico` (16 to 256), `build/icon.png` (1024, the Mac icon), the SVG masters and the top-bar mark `src/renderer/img/mark-*.svg`.
- Logs and data: `%APPDATA%\fantasy-live\` holds `main.log`, `renderer.log` (console errors), `last.json` (last snapshot, every 30 s when it changed),
  `config.json` (+ `config.json.bak`, the previous good settings, never with cookie fields), `feed.json`, `history\*.jsonl`,
  `accuracy.json` (the market vs ESPN vs actual log, `acclog.js`; + `.bak`, an unreadable one is kept as `.bad`), `ep.json` (the last expected-points file read, parsed, `ep.js`). Every rewritten file goes
  through `atomicWrite` (temp file + rename); `feed.json` and `last.json` only when their content changed. The folder name is pinned in main.js so packaged and dev builds share it.
  Both logs go through `logfile.js`: a repeated line is counted ("(+41 more since …)") instead of written again, and each file is
  capped at 1 MB with one `.1`. A failed request is logged with its cause code (`ENOTFOUND`, `ECONNRESET`, `UND_ERR_CONNECT_TIMEOUT`,
  `HTTP 403` …), tries and elapsed ms; a minute with failures or retries adds one `net 60s:` line per host (ok / failed / retried, 4xx, p50, max).
  Once an hour a `health:` line (uptime, RSS / heap, build p50 / max, snapshot KB, requests per host) and at quit a `quit:` line with the reason.
- QA: `qa/harness/run.js` replays mocked snapshots through the real renderer and takes screenshots (see `qa/harness/README.md`);
  `qa/TRIAGE.md` and `qa/<persona>.md` are the test-panel reports. `qa/fixtures/` and `qa/shots/` are gitignored (real league names).

## Files
Main process (repo root):
- `main.js` — Electron main. Background loops refresh each source into caches; `tick` (every 1 s) → `buildSnapshot` only assembles
  cached values (it never awaits the network) and sends the snapshot to the renderer over IPC `data` as one JSON string, only when it
  changed (or every 5 s as a heartbeat). The "SNAPSHOT CONTRACT" comment above `buildSnapshot` documents the transport, `seq`, `sources`,
  `auth`, `stale`, `teams`, `myId`, `needTeam`, `bye`, `errors`, `hist`. The "source health" section holds the rule for when a source
  counts as failing (`FAIL`), each loop has its own watchdog (`WD.loops`), and "cache bounds" lists every cache and how it is evicted.
  The point feed (`feedChange`, the play ring, `playMatches`) attaches a play to a point change only when the play fits it (name, kind,
  and size: `playSized`, in league scoring), and lists changes seen after a gap in the score readings as quiet catch-up items. A play text
  is added to a game's ring once (`ringSeen`), so an old touchdown never comes back as new. A change (gain or loss) whose play text has not
  arrived yet waits 90 s for it (`feedSettle`) before it is called a stat correction; a row that becomes a touchdown then carries `st` and
  is celebrated once. Teams on a playoff bye have no feed rows; tested by `test/feed.test.js`, `test/smoke/feed-r3.test.js`.
  The week switcher (IPC `week`, `viewWeek`, `weekView`, `seasonsim.js` `viewPeriod`): the button beside the header's week looks at the
  fantasy week after ESPN's current one and back (`snap.weekNav = { cur, next }`, `snap.ahead`, never saved, cleared once ESPN is on that
  week). `stCache.v` is then that week, as `capPeriod` does for a finished season, so the scores (asked for with `view=mRoster`: the
  schedule carries no lineups for a week that has not begun), the free agents and the NFL scoreboard (`scoreboard?seasontype=2&week=N`)
  follow; `stCache.real` stays ESPN's own. A week ahead nothing is scored (`act` 0), a missing projection comes from `weeklyC`, the feed,
  feed.json and the season simulation's live matchups stay the current week's, and a team without a matchup yet (a playoff round not
  set) travels alone like a bye (`snap.tbd`). `test/week-view.test.js`, `test/smoke/week.test.js`.
- `net.js` — request scheduler behind `getJSON`: per-host concurrency caps, exponential backoff on 429/503 (honours Retry-After),
  in-flight de-duplication, timeout (per attempt), one quick retry of a connection failure or timeout (never of an HTTP answer), and the
  cause code on every error. A 4xx answer other than 429 (a 404 for a prop series not listed yet) proves the host is up: it is counted apart
  (`h4xx`), never as a host failure, and keeps the quick retry armed. Pure Node, tested by `test/net.test.js`.
- `guards.js` — input guards of the main process: the sign-in window's host list (exact host or sub-domain), the one page the main window may
  show (this app's own `index.html`), the links the system browser may open (`open` IPC and `window.open`, `externalPage`: this repo's GitHub releases page
  or a page under it, compared on the parsed path, `releasePage`; a prop line's page on Kalshi or Polymarket in exactly the shape `venuelink.js` writes, `marketPage`), the shape of ids from the renderer (Kalshi ticker, ESPN ids), team logos
  (`teamLogo`: https on `*.espncdn.com` or an uploaded logo whose path is one image id, else `''` and the page shows initials), NFL team colours
  (`hexColor`: six hex digits), the ESPN cookie domain (dot boundary) and the IPC sender (`okIpcSender`: inside Electron every handler answers
  only the main window's top frame showing index.html). Pure, `test/guards.test.js`.
  main.js also refuses every browser permission request on both sessions and reloads a crashed renderer (at once up to 3 times a minute,
  then after a 2 minute pause, at most 6 times an hour).
  The CSP in `index.html` sets `connect-src`, `frame-src`, `object-src`, `base-uri`, `form-action` and `worker-src` to `'none'` (the page never
  fetches: on a `file:` page `'self'` would match every local file); `test/smoke/secure.test.js` checks it, with the chart modal open.
- `coverage.js` — one counts-only main.log line (`coverage: N starters to play, market projections …, kickoff prices on …, Kalshi live data
  for …, Polymarket for …, free agents …, season sim …`) when the counts change, at most every 2 minutes, from the snapshot written to
  last.json: a feature that silently falls back in the real league shows as a zero. Pure, `test/coverage.test.js`.
- `update.js` — "new version available": GitHub's latest release of alexmanchez/fantasy-live (`api.github.com/repos/…/releases/latest`)
  against `package.json`'s version (semver, drafts and pre-releases ignored), through `net.getJSON` on its own timer in main.js (30 s after
  start, then every 6 h, never in the tick). A newer one is `snap.update` / `cfg:get` `update` = `{ v, url }`: a small "New version" link in the
  top bar and a line in Settings (which also shows the app version) open the release page via the `open` IPC. Nothing is downloaded or
  installed; a failed check is silent (logged once). `test/update.test.js`.
- `drives.js` — ESPN's drive list (game summary) → the app's drives, every play's start / end spot in the field frame (yards from the away
  goal line). ESPN measures some spots from the team that has the ball after the play (punts, kickoffs, turnovers on downs, interceptions,
  lost fumbles): each spot is read in the frame its label names (the play's "at BAL 40", the next play's start), else by that rule. A final
  game keeps its drive list (`snap.games[].drives`) while it is on the scoreboard. Pure, `test/drives.test.js`.
- `logfile.js` — the log writer for `main.log` / `renderer.log` (repeat counting, rotation by size). Pure Node, `test/logfile.test.js`.
- `mktprice.js` — the one pricing rule (`fair()`: mid of a two-sided book, else last trade clamped into the quote, else no price) and the
  pure market helpers (Kalshi event/prop matching, spread/total ladders, Polymarket parsing, candles). Its "MARKET CONTRACT" comment
  documents the price fields (`p`, `src`, `wide`, `chg`, `chgBase`, `venue`, …). Tested by `test/markets.test.js`.
- `mktproj.js` — market-implied projections: Kalshi prop ladders → per-stat distributions → correlated Monte Carlo scored with the
  league's settings (mean, P10/P90, quality, coverage). Needs two informative rungs per stat, otherwise that stat uses ESPN. In a game under way a
  weak ladder (few rungs, or open) makes the projection 'thin' only when it carries a quarter of the priced points to come. `test/mktproj.test.js`.
  Interceptions thrown have their own ladder (`passInt`, a negative weight). Polymarket's tight lines (anytime TD, 2+ TD, yards, catches, passing TDs:
  `mktprice.js` `pmLinesFrom`) are extra rungs of the same stat's ladder; a rung counts by how tight its quote is (`TIGHT`). `parts` = `{ a, m, e }` is the
  attribution (scored so far, still to come from the markets, still to come from ESPN; they add up to the mean); `projectLite` is the mean without the simulation.
- `projhist.js` — "Through the game": each roster player's market projection and its `parts` over time. Recorded while the app is open (one point per
  change, at most every 20 s, kept per week in `history\proj-*.jsonl`), and for the time it was not open rebuilt from Kalshi's batch candlesticks
  (`markets/candlesticks?market_tickers=…`, at most 100 markets and 10,000 candles a request), mean only, an estimate once a game is in play. Served over
  IPC `projhist(id)` only when a chart asks (never in the snapshot). Pure, `test/projhist.test.js`.
- `freeagents.js` — free agents: the ESPN player-pool filter, parsing, and the rows of the Free agents tab (one headline number per player, `src` says
  whether it is market, model, ESPN or final; "vs your starter"). `dstproj.js` — D/ST model: opponent score distribution from Kalshi team totals
  (or spread/total), touchdowns scaled by the game's D/ST-TD market, the rest from ESPN's projected stats, league scoring. Both pure, `test/freeagents.test.js`.
  "vs your starter" always compares with MY best lineup (starters and bench who have not kicked off, slots through `FA.ELIG` / `el`; the
  free agent against the player of it he would push out, `up.bench` when that one sits on my bench; valued inside `FA.view` by the same
  engine and ladders, whatever matchup is focused) and like with like (`up.espn`: both sides on ESPN's projection). The simulations are memoised on their inputs (`dstproj.project`,
  `mktproj.projectFull`), so a rebuild only recomputes what changed. List rows carry a short D/ST model; the parts, tiers and ladder (each
  price with `src`/`wide`) travel only in `faPlayer`. `FA.SLOTS` / `FA.slotName` is the one slot-label table and `FA.ELIG` the one slot-eligibility table (offensive slots; IDP, P and HC slots
  match through the player's ESPN `eligibleSlots`, `FA.canPlay`), used by main.js, the lineup alerts and seasonsim.js;
  `FA.positions` / `FA.requests` limit the tab and the ESPN requests to the positions the league's lineup holds.
  The free-agent view is "warm" (rebuilt every 4 s, Kalshi polled for the games only free agents play in) only for 5 minutes after the
  renderer last said the tab or a free agent's page is on screen (IPC `faview`, `faopen`); otherwise it is rebuilt once a minute from cached
  prices and makes no request (every 4 s while a game is on, still without requests; a rostered D/ST's points come from the league data,
  `actOf`). A free agent whose game has started sits with the finished ones. Lineup alerts (`snap.alerts`) are data (`{ lvl, kind, n, … }`); `matchup.js` `alertH` writes and escapes the sentence.
- `disagree.js` — market vs ESPN: `gap()` gives each player `dis` (market-implied projection minus ESPN's, league scoring, only before
  kickoff) and flags it at 2 points and 15% of ESPN's number when the market projection can carry it (quality good, not touchdown-only,
  at least half of the points priced; `big` at 4 points and 25%); `swaps()` / `swapView()` add the market's side to the lineup alerts
  (`mktswap`, `swap.mktD`); `simSides()` gives the season simulation this week's matchups with the market projection for every league starter
  who has not kicked off and passes the same gate (`simMarket` in main.js, props of other games on the slow schedule; `season.mktN`). Kalshi's Sleeper-scored fantasy-points line is never part of it. `acclog.js` — "who was closer": the last
  reading before kickoff per player (roster and free agents, with the kickoff time; dropped when he is ruled out before kickoff), settled
  against the points scored once the game is final, from any roster of the league, kept in `accuracy.json` (written at most every 30 s,
  off the tick); `snap.acc` is the season scorecard. It names a side (`call`) only past a two-sided sign test at p < 0.05 over 3+ weeks,
  else the card says "too early to call". Both pure, `test/disagree.test.js`.
- `gamestats.js` — game stats tabs: `parse(summary, game)` turns ESPN's game summary (the one `boxFor` already reads) into leaders, team stats
  (with a number per comparison bar), the box score by player and the scoring plays, away / home by team id. Kept in `statsCache` (last good
  reading) and served over IPC `gstats(gameId)` only while a stats tab is open, never in the snapshot. Pure, `test/gamestats.test.js`.
- `weather.js` — game weather: the 2026 home stadiums (coordinates, roof: open / dome / retractable, the last two count as indoors; neutral-site
  games get none), the Open-Meteo request and reading (rain and snow summed over kickoff to 3 h 15 min later, sustained wind and temperature
  averaged), the four material conditions of the Fantasy Points weather study (heavy rain 6 mm+, heavy snow 0.5 in+, wind 20 mph+, 20°F or
  colder) and its per-position factors (`MULT`; several conditions use the largest effect, never a sum). main.js reads it on its own timer
  (`loadWeather`: every 30 min, 10 near kickoff; no source dot, a failure is silent) into `game.wx`. The factor applies to ESPN-based numbers
  only: `liveproj.js` (the part of ESPN's projection still to come, so lineups, team totals, the win chance, swap alerts and this week in the
  season sim), free-agent rows on ESPN's number, and ESPN's sacks and takeaways in the D/ST model. `player.proj` stays ESPN's own number and
  market projections are never adjusted (`player.wx` = `{ m, k }` says when a factor was applied). Pure, `test/weather.test.js`.
- `ep.js` — expected fantasy points ("EP", actual vs expected): ffopportunity's weekly file (one row per player and week with his actual stats and
  the stats an average player would have produced from the same targets, carries and pass attempts). Only the published data is used, never
  ffopportunity's code (GPL), and the data is CC BY-SA 4.0: the app names "ffopportunity (ffverse)" wherever a number from it shows. `parse` reads
  the CSV into a compact store, `find` matches a player to ESPN's by name, then position, then team (never a guess), `weights` / `weeks` score
  BOTH sides with the league's settings from the same stats (fumbles, return scores and bonuses in neither), `summary` gives points per game
  for the season and the last 4 games within the last 6 weeks of data, and the flag: `buy` (scoring at least 2.5 a game and 25% under a
  workload worth 7+) or `hot` (the mirror image). main.js reads the file on its own timer (`loadEp`: every 12 h, kept in `ep.json`, no source
  dot, a failure is silent) and memoises one summary per player (`epFor`): `player.ep` on roster players, free-agent rows and `faPlayer`,
  `snap.ep = { thru }`, and per week in the `gamelog` answer (`xp` / `xa`). The file runs about a week behind and has no K or D/ST. It changes
  no projection: it is shown next to them and always called model output. Pure, `test/ep.test.js`.
- `mathutil.js` — the shared numeric helpers (`erf`, `Phi`, seeded `rng`, `hash`, `cholesky`) used by `mktproj.js`, `dstproj.js` and main.js. Pure, `test/mathutil.test.js`.
- `liveproj.js` — the one rule for "projected" points (player and team): points so far + ESPN's projection for the time left, a live D/ST from
  the live D/ST model in `dstproj.js`. A starter ruled OUT, or whom the market prices at nothing more in a live game (`mktproj.marketDone`: every
  unreached Kalshi rung at the floor; `player.done = 'market'`, labelled as a market reading), counts only his points so far once his game is on.
  `playerSd` is the one spread rule behind `snap.wp` and "Who swings it" (mirrored in `gameday.js`): (0.5 × full-game projection + 2.5) × √(share
  of the game left), a live D/ST from its model's P10-P90. ESPN's own team projection is a separate number, always labelled ESPN's. Tested by `test/freeagents.test.js`.
- `seasonsim.js` — season Monte Carlo (any playoff size or none, ties, divisions: winners seeded first, multi-week matchups and rounds from
  `scheduleSettings.matchupPeriods`, real playoff results and scores once played, a complete season after the final), week-in-progress standings,
  game-log rows, K and D/ST breakdowns. Each week still to come is scored from ESPN's projection for that week (`weekly`, fetched by
  `weeklyProj` in main.js: kona_player_info with `filterIds` of the rostered players, every 10 min), else the rest-of-season figure per game.
  A standings row carries the average record (`projW`, shown to one decimal, never rounded to a whole record) and `now` (chance to win this
  week's matchup, playoff odds with a win / with a loss) and `sure` (which of po / bye / fin / champ are settled: the Season tab prints an
  unsettled 0 or 1 as <1% / >99%, `boards.js` `simPct`). Past `status.finalScoringPeriod` ESPN's period is capped (`capPeriod`; `snap.seasonOver`,
  the scorebug says "Season over", never a 0–0 tie); `roundOf` names a playoff round (`snap.round`, in the scorebug title). The bracket reads
  live scores from the live matchups in either team order, with or without ESPN's winners-bracket tier, and logs one count-only line
  ("season: playoff period …") when a bracket game finds none. During the playoffs the Season tab shows "Your path" (`boards.js` `playoffPath`)
  and the bracket above the standings; the trophy only once the final is played. Pure, tested by `test/season.test.js`, `test/main-season.test.js`.
- `preload.js` — exposes `window.fl` (onData, refresh, week, focus, login, logout, getCfg, setCfg, player, gamelog, faopen, faview, mhist, history, projhist, drive, gstats, fullscreen, open).
  `faopen(id | null)` opens / closes a free agent's page (`snap.faPlayer`); `faview()` says the Free agents tab or such a page is on screen
  (sent when it comes up and once a minute while it stays up).
  `getCfg` never returns cookies; `setCfg` takes a partial patch and validates it. Every id or URL argument is validated in the main process (`guards.js`).
  The preload is sandboxed: it may `require` only `electron` (no Node modules, no `Buffer`).
  It also scales the page for large windows (`webFrame` zoom 1.15 from 1900 px window width, 1.4 from 2400 px), so CSS widths are CSS px after that zoom.
  The user's Text size (`textsize.js`: 90 / 100 / 115 / 130 / 150%, config `textSize`, Settings > Display or Ctrl / Cmd + "+" "-" "0" in main's
  `before-input-event`, sent to the preload over `textSize`) multiplies into that zoom; `fl.zoomInfo()` gives the zoom now, its step and the size (AC-01).

Renderer (`index.html` loads `theme.js`, `morphdom.js` and one ES-module entry, `src/renderer/main.js`):
- `core.js` (`setH`, `$`, `esc`, formatters; `scorePair` for two totals and their margin: tied only to the cent, two decimals when one would print
  them alike, the margin as printed; `wpPct` for a win chance: never 0% / 100% while the matchup is open), `state.js` (shared state: `S`, `view`, selections; other modules read the live bindings
  and change them through setters), `main.js` (entry: snapshot wiring, document-level listeners, init order).
- Features: `matchup.js` (render loop, scorebug hero of about 160 px with the win-chance bar (ESPN's number, the app's model `snap.wp` as a tick; once the matchup is over the row is the result, "Won by 4.2", with the bench check's number)
  and a one-line copy that stays under the header once it scrolls away, win chart, strip, lineup alerts on top of the Lineups card,
  insights, 44 px lineup rows, standings; `body.cmd` = the three-column command center from a 1955 px window or in full screen from 1500 (`zoom.js` `cmdOn`, decided on window
  pixels and the Text size so it switches once as the window widens, RG-06),
  where the columns scroll and the page does not; there the GameCast is one column, line score and drives under the field), `games.js` (sidebar game cards, SVG field),
  `gamecast.js` + `gcengine.js` (animated canvas field: Sky Cam / Cartridge mode, choreographed from play-by-play, not tracking data;
  it animates only the newest play or a clicked one and its frame loop rests when nothing moves) + `gcplay.js` (pure play reading:
  `kind()`, yard-line and direction helpers with the play text's team codes `TEXT_AB` (BLT, CLV, HST, ARZ, LA, WAS, JAC),
  `driveHasBall` (possession from the live drive when ESPN sends none, right after a kickoff), `endWord` (Final / Postponed), `test/gcplay.test.js`),
  `gstats.js` (the GameCast's tabs: GameCast / Leaders / Team stats / Box score / Scoring; team bars use `--chart-a` away and `--chart-b` home),
  `markets.js` (game market chart/table, chart modal; the ladder's Venue column links each line to its page on Kalshi or Polymarket,
  `venuelink.js`, pure, `test/venuelink.test.js`, opened through the `open` IPC), `props.js`, `players.js`, `mktview.js` (Projections tab), `projchart.js` (the "Through the game" card of
  the Projections tab and the player page: stacked areas for the recorded attribution, a dashed line for rebuilt points, "Biggest moves"), `freeagents.js` (Free agents tab), `season.js`,
  `gameday.js` (pure game-day maths, `test/gameday.test.js`: `swingRows` for "Who swings it" on the model behind `snap.wp`, `wpMove` for the
  ESPN win-chance move under a feed item (from the reading before the change to the reading that holds it: items are stamped with the tick's time), `consensus` for the MARKETS row of a game card, `redZone`: only with a live down 1–4 and a team in possession, as on the game card), `redzone.js` (the red-zone strip under the
  matchup strip and its optional sound, `localStorage` `fl.rzSound`, off by default),
  `feed.js` (point updates + bottom ticker), `celebrations.js` (the sunset card plays the painted art in `src/renderer/img/td`, prepared by `build/td-art.py` from `build/td-source.gif`: one painting for every team, the team's colour laid over the jersey and helmet through a mask, ESPN's team logo on the chest) + `jerseys.js` (the 32 home jersey colours, pure, `test/jerseys.test.js`), `layout.js` (drag-and-drop; `resetLayout` drops `fl.layout3` and the older keys, used by Settings), `settings.js`, `onboarding.js`
  (welcome panel with the league box, team picker, banner, tour), `leagueid.js` (what the league box accepts, pure, `test/leagueid.test.js`), `status.js` (per-source status dots), `dialog.js` (shared modal behaviour),
  `dis.js` (the words and chips for `player.dis`, the lineup advice from the market and the `snap.acc` scorecard; used by the Projections tab, Free agents and Matchup),
  `pop.js` (click/focus popovers for term explanations; `tableH` for one that is a small table, as behind "proj" in the lineups and "Projected" in the scorebug), `a11y.js` (keyboard: Enter/Space on role=button, arrow keys on the view tablist
  (roving tabindex) and inside `.segs` toggle groups (one Tab stop each, `core.js` `SEG`), long lists one Tab stop each (`LISTS`: strip, lineups,
  props, drives, feed, game cards, ticker; Tab steered past them and back to the item last focused, arrows inside; AC-09), the two skip links), `motion.js` (reduced motion).
  `index.html` has one `<main id="content">` holding the five view panels (`role="tabpanel"`).
- Wave 3 to 5 of the December UI plan: `core.js` `pausedH(names)` writes the one "prices paused, refreshing" tag of a block (game card, Markets card);
  stale numbers are dimmed with `.stl`, never tagged per number; `THIN_TIP` / `DIS_THIN_TIP` are the one wording of a thin market. `props.js`: a chip
  shows its change arrow only for a move of more than `CHIP_MOVE` (3) points, the baseline stated once in the card header; Kalshi's Sleeper line is
  "Fantasy pts*" with one footnote under the card. `status.js`: dots only, a source's name shows only while it is failing; the dot follows `snap.sources` (ok / backoff / failing) and never ages a source itself (a source with no answer yet is a neutral ring).
  `boards.js` — pure helpers of the Players, Season, Free agents and Projections tabs (sorting, TD % and yards from props, `gameWord`, columns with data,
  `myPath`, `groupSkips`), `test/tabs.test.js`. `tabs.css` — the Players board (a sortable table per team), the one Season standings table and "Your path",
  the player page, the Free agents rail and the Projections hero; every tab uses the 1840 px frame (full width in `body.cmd`), and the strip turns `idle`
  (kept height, invisible) on Season and Free agents.
  `bench.js` — the Bench check at the top of the Lineups card: `gameday.js` `bestLineup` (exact best lineup from final points through `player.el`, the
  league's starting slots each player may fill), shown only once every starter and bench player is final. `startsit.js` — the start/sit compare dialog
  ("Compare players" on the Lineups card): two or three of my players who have not kicked off, with ESPN, market, likely range on one scale, market minus
  ESPN and Kalshi lines; its verdict (`gameday.js` `startSit`) is labelled market view and model, and stays silent when a market is thin or the call is close.
  `xp.js` — the words for `player.ep`: the "Buy low" / "Above workload" chip, the Workload column and "Buy low" filter of the Free agents tab,
  the "Actual vs expected" card above the game log on a player's page (per-game tiles, a verdict sentence, scored bars with an expected tick per
  week) and the WORKLOAD line in Compare. "Expected" is always the workload number and "scored" the points from the same stats.
  `wx.js` — the words for `game.wx` / `player.wx`: badges on a game card only for a material condition ("Dome" is named quietly), a caution dot
  before a weather-adjusted "proj" in the lineups (its popover shows ESPN's number and the adjusted one), a chip on free-agent rows, and in
  Compare the study's tiebreaker rule on ESPN's numbers (`gameday.js` `weatherCall`: weather decides only within about 25%, 10% for a roof).
  `couch.js` (+ `gameday.css`) — couch mode, F9 or Settings, Esc leaves: `body.couch` and a `#couch` layer drawn from the same snapshot.
  In `styles.css` the light-only rules live in one DAYLIGHT block at the end (elevation `--elev`, header fill `--thead`, zebra `--zebra`, white-on-solid `--on-fill`).
- Styles: `styles.css` (theme variables for Primetime dark / Daylight light, size tokens: five-step type scale `--fs-*`, numbers `--num-*`,
  spacing `--sp-*`, radii `--r-*`; base and widgets; its PALETTE ROLES comment gives each
  colour token one meaning ("on field" / possession is `--field`, a bright neutral, never the caution yellow or the opponent's orange; a smoke test keeps `--opp` ΔE2000 20 from the state colours), and every text token passes WCAG AA in both themes, pinned by smoke tests: token pairs, and every text of the Matchup page against what is really behind it, dimmed `.stl` numbers included, `test/smoke/design-w3.test.js`), `onboarding.css`, `markets.css`.
- `morphdom.js` is vendored (2.7.4); `theme.js` applies the saved theme before first paint.

## Data sources (all fetched in the main process; renderer has CSP script-src 'self')
- ESPN Fantasy (private league, needs `espn_s2` + `SWID` cookies from the `persist:espn` session; the user signs in via the app's login window):
  `https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/seasons/{season}/segments/0/leagues/{leagueId}`
  views mStatus/mSettings/mTeam (every 60 s), mScoreboard+mMatchupScore (live), mMatchup+mRoster (season sim), kona_playercard (game logs, `x-fantasy-filter` header),
  kona_player_info (free agents: `filterStatus` FREEAGENT/WAIVERS, `filterSlotIds`, sorted by this week's projection; every 10 min on its own loop, 5 while games are live,
  and at once after the league, the account or the fantasy week changes).
  Stats: statSourceId 0 actual / 1 projection; statSplitTypeId 1 weekly, 0 season/ROS. `appliedStats` = per-stat fantasy points.
  Side fields: `totalProjectedPointsLive` (ESPN proj), `winProbability` (ESPN chance to win). Season 0 in config = current season (auto).
- ESPN NFL (public): scoreboard `site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard`; summary `.../summary?event=ID` (box score + drives).
  The same data comes from `site.web.api.espn.com`: `nflJSON` switches to it on a 403, or once two calls in a row could not connect or
  timed out (one attempt there, no retry), and stays on the host that answers. A team with no known pro schedule is `PRE` with `g.unk`, never on bye.
- ESPN athlete bio: `site.web.api.espn.com/apis/common/v3/sports/football/nfl/athletes/{id}`.
- Kalshi (public, no CORS → main only): `api.elections.kalshi.com/trade-api/v2` (one host: the unverified second host was removed after
  16 days of logs in which it never answered for the primary). Props are polled by time to kickoff (15 s live; 60 s within 3 h; 5 min within
  24 h; 15 min beyond) and a series answering 404 (not listed yet) is not asked again for 15 min (2 within 3 h of kickoff). With no game on and
  none within 3 h, the scoreboard, fantasy scores and the game list run every 30 s (`quiet`).
  games `events?series_ticker=KXNFLGAME&status=open&with_nested_markets=true`; props `events/{SERIES}-{datepair}` for
  KXNFLTD, KXNFLRECYDS, KXNFLRSHYDS, KXNFLPASSYDS, KXNFLREC, KXNFLPASSTDS, KXNFLPASSINT, KXNFLFFPTS (fantasy points on Sleeper full-PPR scoring, not the
  league's: always labelled as such); spread/total `KXNFLSPREAD`, `KXNFLTOTAL`; D/ST model `KXNFLTEAMTOTAL` (per-team ladder), `KXNFLDSTTD` (one market per game, either team); candlesticks `series/{S}/markets/{T}/candlesticks`;
  kickoff prices of live props `markets/candlesticks?market_tickers=a,b&start_ts&end_ts&period_interval=1` (batch, at most 100 tickers; `kickBaseCached` in main.js asks once per rung of a rostered player: a started game's prop change is "vs kickoff", before kickoff "24h");
  live game data `milestones?related_event_ticker=…` → `live_data/football_game/milestone/{id}`. Team codes: JAX→JAC, WSH→WAS.
- ffopportunity expected points (public, CC BY-SA 4.0: the chips, the card and the README name it): one CSV per season, about 4 MB,
  `github.com/ffverse/ffopportunity/releases/download/latest-data/ep_weekly_{season}.csv` (redirects to GitHub's release storage), read as text
  through `net.getJSON(…, { text: true })` every 12 hours.
- Open-Meteo (public, no key, CC BY 4.0: the tooltips name it): `api.open-meteo.com/v1/forecast?latitude=…&longitude=…&hourly=temperature_2m,rain,showers,snowfall,wind_speed_10m`
  (°F, mph, mm, snowfall in cm, unix time), one request for every outdoor game of the scoreboard that is not over.
- Polymarket Gamma (public): `gamma-api.polymarket.com/events?slug=nfl-{away}-{home}-{YYYY-MM-DD}` (+ `-player-props`: anytime TD, 2+ TD and over/under lines for yards, catches and passing TDs, read only when the quote is at most 10c wide); history `data-api.polymarket.com/v2/prices-history?token_id=…` (`start`/`end` epoch seconds at most 15 days apart, or `interval=max`; `bucket_seconds`; the CLOB endpoint was retired, HTTP 410).
  The game chart (`marketHistory` in main.js) joins an hourly reading since the market opened with a minute-by-minute one for the last hours, for both venues (`MPR.joinHist`); ranges 1H / 3H / 1D / 1W / ALL.

## Conventions (non-negotiable)
- The tick stays fast: nothing slow is awaited in `tick`/`buildSnapshot`. New sources get a background loop or a `*Cached` wrapper.
- All network calls go through `net.getJSON` in the main process, so rate limits and backoff apply. Never fetch from the renderer.
- Every renderer DOM write goes through `setH(el, html)` (morphdom patching = no flicker). Never assign `innerHTML`. Escape with `esc()`.
- A failing source must not blank the UI: serve last good data and report it through `snap.sources` / `snap.stale`.
  A source is "failing" only after a sustained period without a success (several runs in a row and 45 to 60 s); one failed request is silent.
- The app updates and reconnects silently: the UI states what is happening ("Reconnecting to ESPN"), never how old the data is, and has no
  Retry or Refresh buttons. Feed and ticker rows show the game clock of the change (feed item `clk`), never a counting age.
- The feed never guesses: no play text unless it names the player and fits the change, no celebration or desktop notification for
  catch-up items, negative changes or a touchdown that was taken back. One celebration per play.
- A game card shows one source at a time (`mg()` in `games.js`: Kalshi when fresh, else ESPN) for score, clock, down, possession, red zone.
- Market numbers say what they are: show the fair price `p` with its `src`, label every change with its baseline, label model output as model output.
- Never commit secrets or real league data. ESPN cookies live only in Electron's userData. The repo is public: no leaguemates' names
  in code, tests, fixtures or reports (test fixtures use "Team A".."Team L").
- Verify UI changes with `npm test` and the QA harness, then by running the app and checking `renderer.log`.
