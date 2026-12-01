# QA Round 1 triage

Build tested: the combined preview build (main 69a05da plus PRs #1 to #7, merge 7677648), Sunday Nov 29 2026, during a live game.
Panel: Sweat (SW, 23 findings), Sharp (SH, 25), Commissioner (CM, 28), Breaker (BR, 33), Analyst (AN, 30), Designer (DS, 30). 169 raw findings.
After removing duplicates: **71 items**: 5 blockers, 21 high, 28 medium, 17 low. Ranked by severity, then by how many testers hit it.

"Hit by" counts testers who reported the item independently. "Lead" means I also found it in my own code audit.
Evidence is in each tester's report (`qa/<persona>.md`, with scenario files under `qa/harness/scenarios/<persona>/`).
Screenshots stay on the owner's machine (`qa/shots/`, not committed) because they show real league team names.

Packages: **R** reliability and data layer (main process) · **M** market correctness · **F** first run, team picker, settings ·
**U** renderer bug fixes · **D** design and accessibility · **S** season simulation · **K** P4 polish candidates.

## Blockers

| # | Item | Source IDs | Hit by | Package |
|---|---|---|---|---|
| T-01 | A signed-in user who owns no team in the league is silently treated as team 9 (the owner's team): alerts, "your player" tags and notifications are all for the wrong team. | CM-01 | 1 + lead | F |
| T-02 | The red error banner never clears. One failed request leaves a false error on a healthy screen until restart (the error branch writes `textContent` and bypasses the `setH` cache). | BR-01 | 1 + lead | U |
| T-03 | One failed ESPN Fantasy call blanks the app: hero says "Loading your matchup…", lineups, strip, league, standings, feed and ticker all empty until the next good tick. | BR-02 | 1 + lead | R |
| T-04 | Polymarket spread and total rows show dead markets as live ("Raiders -20.5, 50%", "O/U 56.5") while the real line is about -2.5 and 35. The row is picked by "price closest to 50%" only. | SH-01, AN-08 | 2 | M |
| T-05 | Market projection can explode: a TD ladder with a single "1+" rung that hits while ESPN's stat lags fits about 16 expected TDs, about 100 projected points, and the hero showed "market 205.4". Numbers observed in node and the harness; how often the lag window occurs live is inferred. | AN-01 | 1 | M |

## High

| # | Item | Source IDs | Hit by | Package |
|---|---|---|---|---|
| T-06 | Any Settings Save changes polling from 1 s to 10 s for the session (Save sends `max(10, value)`). | SW-01, CM-03, BR-05 | 3 + lead | F |
| T-07 | First screen does not answer Sunday questions: the league strip (about 210 px) and win chart push lineups below the fold at 1280x720; four live games need about 1,850 px of scroll; 14 final games get full 400 px cards; an all-final week shows no result and still says "Need 15.9 more than projected". | DS-01, DS-02, DS-06, SW-11, AN-20, BR-14 | 4 | D |
| T-08 | Looking at another matchup is not labelled. The page looks identical, headings still say "Your games" and "Your starters", and lineup advice says "your lineup" about someone else's team. | CM-06, CM-07, AN-30, DS-11 | 3 | U |
| T-09 | No per-source health. If Kalshi is unreachable at launch every tick waits 24 s or more and all sources freeze; NFL and ESPN calls run one after another inside the tick; errors show raw text such as "returned 404". | BR-06, SW-09, DS-19 | 3 + lead | R |
| T-10 | Several different "projected" numbers with no explanation: "Proj total", "clock-based" (identical to ESPN's in all 55 snapshots), and a green "market" total that is mostly not market (2 of 9 starters priced), with no coverage or age shown. | SH-09, AN-14, AN-15, AN-19, DS-08 | 3 | U |
| T-11 | Wrong account, wrong league id, or a bye week all dead-end: a non-member gets an endless "Sign in" loop, a 404 shows raw text, and a team with no opponent sees "Loading your matchup…" forever while Players and Market say "Sign in". | CM-02, CM-04, BR-03 | 2 | F |
| T-12 | Old feed items trigger a flood of full-screen celebrations (about 20, six seconds each) when the first snapshot after launch has no feed, for example ESPN down at start or after sleep. | SW-03, BR-07 | 2 | U |
| T-13 | "Chance" is the last trade, unlabelled, even when stale: 21% shown beside "Yes 11¢", ladders not monotone, 8 of 62 open rungs outside bid/ask. Three different pricing rules exist (`kmid`, `mktproj.rung`, the UI); empty books become 50% and bare asks are halved. | SH-02, SH-06, SH-07, SH-08, AN-10, AN-11, AN-21 | 2 | M |
| T-14 | Win-probability history is unbounded: recorded every 5 s all week, sent in full in every snapshot (87 KB of a 268 KB tick already, about 820 KB per second by hour ten) and the whole file is rewritten synchronously every 5 s. | SW-06, BR-27, BR-28 | 2 + lead | R |
| T-15 | Not keyboard accessible: 519 clickable elements are plain divs, Tab reaches 36 controls; modals ignore Esc, have no dialog role or focus handling, labels are not bound to inputs. | DS-03, DS-04, BR-19 | 2 | D |
| T-16 | Setup is built for one person: season 2026 and the league id are hard-coded defaults, Settings asks for a numeric team id, and there is no first-run experience beyond a one-line banner. | CM-05, CM-27, DS-17, DS-18 | 2 + lead | F |
| T-17 | Feed, ticker and celebration text is the game's last play, not the player's ("AJ Cole punts 49 yards" on an RB's +2.1). A 5.5+ point change or "TOUCHDOWN" in that unrelated text fires a touchdown celebration (a +5.6 stat correction did); D/ST corrections flip +2/-2 repeatedly. | SW-05, SW-07, SW-08 | 1 + lead | U (needs a field from R) |
| T-18 | Game card score, clock and down-and-distance always come from Kalshi's live feed with no freshness check: the clock differed from ESPN in 30 of 61 live snapshots; when Kalshi drops, the ball and lines vanish from the field. | SW-02, SW-15 | 1 | U |
| T-19 | Change arrows mix three baselines with one glyph and no label: Kalshi versus yesterday's close, Polymarket versus one hour ago, the chart modal versus its first candle. | SH-04 | 1 | M |
| T-20 | Kalshi "Fantasy pts" lines are on Sleeper full-PPR scoring but are shown unlabelled next to the user's ESPN points and get a "✓ hit" tick. | SH-03, SH-23 | 1 + lead | M |
| T-21 | Kalshi-implied "SPREAD" and "FINAL" are interpolated medians shown to one decimal as if they were facts: no clamp to the current score, no age, no "implied" label. | SH-05 | 1 | M |
| T-22 | Chart modal race: close one prop chart and open another before the first loads, and the first market's chart is drawn under the second market's title. | BR-04 | 1 | U |
| T-23 | Celebrations overlap for about 20 s after click-to-dismiss (the old timer still fires), and there is no setting to turn them off or to mute opponent events. | SW-04, SW-12 | 1 + lead | U |
| T-24 | Season odds are only right for 4 or 6 playoff teams. Any other size shows the top team as champion at ">99%", everyone else 0%, and no bracket. After the regular season the tab re-simulates rounds already played and shows "6.0-4.0" for a 6-5 team. Does not affect a 6-team-playoff league during the regular season. | CM-09, CM-10 | 1 | S |
| T-25 | Season seeding uses wins then points only, drops ties, gives tied games to the home side, and assumes default lineup slots (phantom K and D/ST starters, superflex ignored). | CM-11, CM-12 | 1 | S |
| T-26 | Colour meanings shift: "me" is cyan in Primetime and green in Daylight, green also means live, market and positive; several Daylight pairs fail contrast (green text 4.39:1 or lower, borders about 1.6:1); charts and Season bars use hard-coded colours. | DS-05, DS-22, DS-25, AN-28 | 2 | D |

## Medium

| # | Item | Source IDs | Hit by | Package |
|---|---|---|---|---|
| T-27 | Decision signals missing or mis-stated: "Biggest swings" and "Games that swing it" rank by points left, not win probability; the app's own win model is computed but never shown; Kalshi and Polymarket disagreeing by 8 points is not flagged. | AN-04, AN-05, AN-07 | 1 | K |
| T-28 | Lineup advice compares one ESPN number (bench projection beats starter by 1.5) and ignores market data and game state. | AN-03 | 1 | K |
| T-29 | Corrupt saved layout or game order (`fl.layout`, `fl.gameOrder`) throws on every tick; because `render()` has no per-widget guard, later widgets and tabs stop updating. Same for a snapshot missing `sit` or `cov`. | BR-09, BR-10, BR-22, BR-24 | 1 | U |
| T-30 | No single-instance lock: two copies fight over config, feed and history files, double notifications and double API traffic (two windows were running tonight). Forced refreshes can overlap a running tick and send snapshots out of order. | BR-15, BR-16 | 1 + lead | R |
| T-31 | Changing league or season, or signing out, leaves old data in caches for up to two minutes and can save the old feed under the new league id. | BR-18, CM-25 | 2 | R |
| T-32 | Failed lookups are cached forever (player bio, game log, season average): one blip means "Couldn't load" until restart. | BR-08 | 1 | U |
| T-33 | A failed ESPN summary call retries every tick for every live game (the cache time is not refreshed on failure), which invites rate limiting. No shared backoff or concurrency cap across Kalshi and ESPN. | SW-10 | 1 + lead | R |
| T-34 | Kalshi event matching sorts tickers as text, so with two open games between the same teams the later one wins (DEC06 beats NOV29). No such pair today. | SH-10 | 1 + lead | M |
| T-35 | Props match on name only: two same-named players in one game merge ladders, and stripping Jr/III removes the only difference. | SH-11 | 1 | M |
| T-36 | A 99¢ rung is shown as "✓ already hit" even before kickoff. | SH-12 | 1 + lead | M |
| T-37 | The Polymarket touchdown rung looks like a Kalshi row, has no venue label, and clicking it opens an empty "Kalshi ·" chart. Missing Polymarket prices print "0%". Empty books print "No 100¢". | SH-13, SH-14, BR-20, BR-26 | 2 | M |
| T-38 | Polymarket sides can swap silently when the team name does not match (falls back to "first outcome is away"). | SH-19 | 1 + lead | M |
| T-39 | Floor and ceiling are 10th and 90th percentiles built on unvalidated correlation constants and sometimes a single rung, but read as hard bounds. | SH-21, SH-22, AN-12 | 2 | M |
| T-40 | Market projections ignore per-position scoring overrides and yardage bonuses, and assume full PPR when a scoring item is missing. | CM-24, AN-13 | 2 | M |
| T-41 | One `NaN` price poisons the market chart for about 50 minutes. | BR-11 | 1 | U |
| T-42 | The renderer can read and write stored ESPN cookies through `cfg:get` / `cfg:set`, and settings values are not validated. Not exploitable today because of the CSP. | BR-29 | 1 + lead | R |
| T-43 | GameCast animates a penalty with "pass" in its text as a completed pass; a drive that fails to load shows an empty "Viewing drive" banner. | SW-13, SW-14 | 1 | U |
| T-44 | Season sim inputs: unverified whether ESPN's season projection is rest-of-season, weeks hard-coded to 18, only IR-slot players excluded, fixed 24-point noise, one week per playoff round, and an empty NFL schedule turns every future game into a coin flip. | CM-13, CM-14, CM-15, CM-16, AN-18 | 2 | S |
| T-45 | "Standings if this week plays out" rounds ties to wins, adds a loss to a team with no game, and counts playoff and consolation weeks. | CM-17 | 1 | S |
| T-46 | Tables break: Season record columns wrap ("9-" over "2"), long names force horizontal scroll, Season tab overflows at 980x640. | CM-18, DS-12, BR-13 | 3 | D |
| T-47 | Game log: traded players show the new team's schedule for old weeks, missed games look like future games, K and D/ST have no stat columns. | CM-19, CM-20 | 1 | S |
| T-48 | Kicker and D/ST breakdowns: 50+ field goals double-counted, unknown scoring items dropped so the parts do not add up, "2 Safetys". | CM-21, CM-22, CM-23 | 1 | S |
| T-49 | Prop ladders exist only in hover tooltips; "click a matchup for lineups" no longer opens lineups and `openMatchup` is dead code. | DS-10, CM-08, BR-31, DS-29 | 3 | D |
| T-50 | The bottom ticker covers content, is translucent over rows, shows old restored plays ahead of new ones, and writes `innerHTML` directly (project rule says `setH`). | DS-20, SW-16, SW-17, BR-12 | 3 + lead | U |
| T-51 | Motion ignores `prefers-reduced-motion` (12 animations); 603 text nodes are under 12 px. | DS-21, DS-23 | 1 | D |
| T-52 | Labels and copy: the "Market" tab holds projections while prices live on Matchup; "3 playing" is both teams combined; a final game says "Drives show up once the game starts"; signed-out Season says the simulation is "running". | DS-24, DS-26, DS-15, CM-26 | 2 | D |
| T-53 | Players tab: 25 of 34 cards repeat "No Kalshi props listed", no sort or filter, live players not first. Market tab labels overprint when values are close. | DS-14, AN-09, DS-13 | 2 | D |
| T-54 | Extra width is wasted at 1920 px (lineup stat lines wrap to five lines beside a wide GameCast). | DS-16 | 1 | D |

## Low

| # | Item | Source IDs | Package |
|---|---|---|---|
| T-55 | Hero record and streak are not escaped (blocked by CSP today). | BR-23 | U |
| T-56 | A cancelled drag leaves the sidebar frozen until the window loses focus. | BR-33 | U |
| T-57 | Selected player who leaves the roster drops the user back to the grid silently. | BR-21 | U |
| T-58 | Market-tab history hits its 2,000-point cap in 33 minutes; it is memory-only. | BR-25, AN-29 | K |
| T-59 | Win chart draws a flat line across sleep gaps and stays a fixed-width island on ultra-wide screens. | BR-17, BR-14 | U |
| T-60 | Hover crosshair nodes are rebuilt on every snapshot; the tooltip drifts as the axis grows. | SW-19 | U |
| T-61 | Ticker and GameCast frame loops never stop; the ticker reads layout every frame. | SW-20 | U |
| T-62 | Market projections run synchronously for about 30 players when prices change (about 200 ms on the main thread). | SW-21 | R (measure first) |
| T-63 | Long play text makes ten-line feed items. | SW-18 | U |
| T-64 | Win chances do not sum to 100 (56 + 46), cents and percent mixed for the same quantity, Kalshi contract count shown as dollars, arrows on settled markets. | SH-15, SH-16, SH-17, SH-18 | M |
| T-65 | Unused `extra` markets are computed and sent every tick. | SH-24, AN-05 | R |
| T-66 | Chart mixes last-trade candles with mid history and holds flat across no-trade gaps. | SH-25 | M |
| T-67 | Login window and main window have no navigation guards; fonts load from Google at runtime. | BR-30 | R |
| T-68 | Number formats differ (2 decimals in the strip, 1 elsewhere), three heading styles, uneven card padding. | DS-27, DS-28 | D |
| T-69 | Theme switch has no visible label and its accessible name is wrong. | DS-30 | D |
| T-70 | Polymarket lookup tries the unmapped team code first (an extra request for Washington). | SH-20 | M |
| T-71 | Kickoff shown only in local time. | BR-32 | rejected, see below |

## Approved ideas for P4k (in this order, only after P1 to P3 are green)

1. Multi-game mode: compact cards so four live games and my score fit one screen, with a red-zone strip (SW-11, SW-22, DS wireframe).
2. Win-probability leverage: per-player swing in win chance instead of points left, and show the app's own model next to ESPN's (AN-04, AN-05).
3. Start/sit compare: two players side by side with P10/P50/P90 bars, P(A beats B), spread, total and implied team total (AN-02, AN-23, AN-22). All data is already fetched.
4. Venue consensus: mid-based, vig-normalised Kalshi and Polymarket number with a "venues differ" flag (AN-07).
5. Season "if I win / if I lose" playoff odds and an assumptions panel (AN-17 in part, CM-28).
6. Sound on celebrations, with the celebration and opponent toggles from T-23 (your item i, SW-23).

## Rejected or deferred (one line each)

- Full ESPN tiebreak engine (head-to-head, divisions, median scoring) (CM-11 in full): large and league-specific; for v1 state the rule used and count ties correctly, revisit after release.
- League list from ESPN's fan profile endpoint (CM-05 in part): an undocumented API; an editable league id on first run meets the brief.
- In-game usage blending for players without markets (AN-16) and game-script scaling (AN-24): new models with no way to validate them yet.
- Trade and waiver what-if (AN-17 in part), edge table with liquidity (AN-26), margin fan chart (AN-25), persisted market history (AN-29): good ideas, after v1.
- Worker thread for projections (SW-21): measure in the 30-minute run first; no evidence of dropped ticks.
- Kickoff in ET alongside local time (BR-32): local time is correct and expected.
- Bundling fonts (BR-30 in part): the app is useless offline anyway; keep system-font fallback.
- Theme hotkey (DS-30 in part): no user problem behind it.
- Kalshi fantasy-points series (your item j): already added by PR #2; what remains is labelling it honestly (T-20).

## Checked and fine

Rendering is patched in place (scroll, selected drive, bench, feed mode and theme survive 55 replayed snapshots, about 7 ms per render).
No renderer memory leak over 1,500 snapshots. All tabs fit at 980, 1280, 2560 and 3440 px wide in both themes except T-46.
All strings are escaped except T-55. The projection engine matched hand calculations for a Poisson catches ladder and recovered a lognormal yardage truth; its 12 tests pass.

---

# Outcome after the fix packages (Nov 30 2026)

Twelve packages landed on the integration branch (see the PR description for the list). Verification: 160 automated tests
(unit + Electron smoke), a 30-minute run of the real app with zero log lines and flat memory (`qa/soak.txt`), a full Round 2
regression by the six testers (`qa/round2/`), a fix wave for what Round 2 found, and an independent Round 3 check of the
Round 2 blocker and highs (`qa/round3/verify.md`).

## Round 1 items as judged by the testers in Round 2 (before the Round 2 fix wave)

| Tester | Round 1 findings | Fixed | Partly | Not fixed | Cannot verify |
|---|---|---|---|---|---|
| Sweat | 23 | 14 | 6 | 3 (1 measured-only, 2 feature ideas) | 0 |
| Sharp | 25 | 17 | 7 | 1 | 0 |
| Commissioner | 28 | 16 | 11 | 0 | 1 |
| Breaker | 33 | 26 | 4 | 2 | 1 |
| Analyst | 30 | 11 | 10 | 8 (6 deferred by plan) | 1 |
| Designer | 30 | 16 | 14 | 0 | 0 |

All five Round 1 blockers (T-01 to T-05) were confirmed fixed.

## Round 2 new findings and what happened to them

Round 2 raised 89 new rows: 1 blocker, 6 high, 30 medium, 52 low.

| ID | Severity | Item | Status |
|---|---|---|---|
| CM2-01 | blocker | A stored team pick outlived league changes, sign-out and account switches | Fixed. Picks are keyed to league, season and a hash of the account. Round 3 found one remaining hole (a legacy bare team id migrating for a non-member); closed afterwards, with a unit test. |
| CM2-02 | high | Settings offered the old league's teams when the league changed | Fixed (Round 3: 20 payload cases pass). |
| SW2-01 | high | Game card could show Kalshi's older score with a "live" tag | Fixed (Round 3 confirmed). |
| SW2-02 | high | One Kalshi 429 wiped props and projections | Fixed (Round 3 confirmed). |
| SW2-03 | high | Kicker extra point shown as a touchdown; two celebrations per play | Mostly fixed. Round 3: kicker, extra-point and two-point rows no longer celebrate. Still open (medium): the passer's small "TD PASS" toast can show before the scorer's celebration and delay it about 4 s. |
| SW2-04 | high | Touchdowns missed when ESPN's points arrive after the next play | Fixed for late points (matched against recent plays for three minutes). Still open (medium): a D/ST touchdown whose play text has no team name does not celebrate; a touchdown overturned after 60 s leaves a 0-point row. |
| SH2-01 | high | Mid of a very wide or near-empty book shown as a confident chance | Fixed (Round 3: no mid from a book wider than 30¢; 481 of 607 real headline chips are tight mids, the rest are tagged). |

Medium findings fixed in the same wave: SW2-05, SW2-06, SW2-07, SH2-02, SH2-03, SH2-04, SH2-06, SH2-07, SH2-10, SH2-13,
CM2-03, CM2-05, CM2-06, CM2-08, BR2-01, BR2-02, BR2-03, BR2-05, BR2-06, AN2-01, AN2-02, AN2-03, AN2-05, DS2-01 to DS2-08.

## Known issues still open

- Celebration edge cases listed above (SW2-03, SW2-04 leftovers).
- Season odds: team strength comes from ESPN rest-of-season projections with no strength uncertainty (AN2-06); head-to-head and
  division tiebreaks are not modelled (stated on the Season tab).
- The matchup win model in the main process is still uncalibrated and is not shown; the hero uses ESPN's number (AN-05, AN-06).
- Market projections run synchronously for all priced players when prices move (about 200 ms on a busy slate, SW-21): measured, not changed.
- Yardage bonuses are not modelled in market projections (T-40 in part).
- Low-severity Round 2 rows (52) were not worked: see each tester's Round 2 report.
- Not verified on a live game with the final build: the new touchdown matching and the Kalshi/ESPN score rule were tested with
  recorded play texts and mocked snapshots, not during a real game.
- Not verified: the GitHub Actions release workflow has never run (it runs on the first `v*` tag), and the installer was built and
  the packaged app was run, but the installer itself was not executed.

## Deferred to P4 (approved ideas, not built)

Win-chance leverage per player, start/sit comparison, venue consensus with a "venues differ" flag, "if I win / if I lose"
playoff odds, red-zone strip, celebration sound, persisted projection history.
