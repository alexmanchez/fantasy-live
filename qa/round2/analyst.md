# The Analyst: Round 2 regression report

**Verdict.** I would hand this to the league for game-day use, with one caveat. Every correctness and trust item I raised in Round 1 that the plan covered is fixed or mostly fixed. The AN-01 blow-up is gone (observed). The hero now labels its sources ("Win chance from ESPN", "Projected 114.8 ESPN", "Market 114.5 (2/2 starters priced)"). Polymarket lines are gated. The season simulator is seeded and per-team, and it matches exact enumeration on a 4-team league. I would still not make a trade decision from the playoff odds, and I would not trust the win-probability model in `main.js` for anything except the season sim's live week. It is unchanged and still uncalibrated. The projection engine is now safe but has three weaknesses: `quality` is never shown on screen, the "two informative rungs" rule can be satisfied by one strike counted twice (Kalshi plus Polymarket), and a ladder whose lowest rung is far above zero gets a left tail that is too fat.

Evidence method. **observed** = node run, harness run or screenshot. **inferred** = read from code. Scripts are in `qa/harness/scenarios/r2-analyst/`: `fixture-ladders.js`, `ladder-census.js`, `engine-probes.js`, `engine-probes2.js`, `season-hand.js`, `wp-validate.js`, `tour.scenario.js`, `lib2.js`. Shots are in `qa/shots/r2-analyst/`.

## Regression table

| R1 ID | Verdict | Evidence | What is left |
|---|---|---|---|
| AN-01 TD single rung blow-up | fixed | observed, `quant2-r2.js` A1, A2, A3, E: all return null and fall back to ESPN. `mktproj.js` has BOUNDS, MIN_RUNGS and a hit rung raising `cur`. | Single-strike inflation survives (AN2-01). |
| AN-02 start/sit compare view | not fixed (deferred by plan) | | |
| AN-03 bench advice ignores floor/ceiling, DOUBTFUL | not fixed | inferred, `main.js:728` still `b.proj > s.live + 1.5`; no DOUBTFUL in the OUT list | |
| AN-04 swings in points, not win probability | partly | observed: "Plays that could flip it" and "Games with the most points left" still rank by points | win-probability leverage deferred by plan; labels are honest |
| AN-05 own win model / `extra` not shown | partly | observed: hero shows "Win chance from ESPN"; `snap.wp` is still unrendered, and `extra` is gone from new snapshots | no second opinion; deferred |
| AN-06 per-player SD model | not fixed | inferred, `main.js:519` still `0.5*rem+2.5`; observed: pregame margin SD is 38 vs 34 in the season sim | see "win model" section |
| AN-07 no-vig consensus / venue disagreement | not fixed (deferred by plan) | the mid-based `fair()` price is in, which is part of it. Observed: Kalshi 28/73 and Poly 32/69 shown side by side with no flag | consensus and "venues differ" chip deferred |
| AN-08 stale Polymarket spread/total | fixed | inferred: `mktprice.js` header says rows are null unless open, two-sided (spread <= 10c) and traded. Observed: the market card shows Kalshi implied spread and final, no Polymarket rung | none |
| AN-09 overprinting labels in "The math, live" | partly | observed (`03-projections-dark.png`): "P10 11.8 / ESPN 15.2 / season avg 12.9" are staggered onto two rows and the P10 and season-avg labels sit close together but legible | tight when values are within about 1 pt |
| AN-10 zero-information rungs not down-weighted | fixed | observed, `engine-probes.js` 3a-3d, 4: wide rungs weighted 0.4; `INFO_LO/HI` exclusion | wide rung still shifts the mean by 0.3 to 0.5 pts |
| AN-11 bare ask used as `ask/2` | fixed | `fair()` returns null for a bare ask (header comment, `mktprice.js`) | none |
| AN-12 correlation constants unlabelled | partly | the "How is this computed?" block exists; the correlation matrix is stored in `det.corr`. Not seen on screen | not labelled as an assumption in the P10/P90 text |
| AN-13 scoring overrides ignored | fixed | inferred, `mktproj.js` `weightsFrom` keeps `pointsOverrides` and `weightsFor` applies them per slot | yardage bonuses still land in the ESPN bucket |
| AN-14 team market total with no coverage or age | fixed | observed: "Market 114.5 (2/2 starters priced)", tooltip gives price age | the denominator counts only starters still to play, so "2/2" can hide 8 finals (fine, but unexplained) |
| AN-15 duplicate ESPN/clock projection | fixed | observed: hero shows one "Projected 114.8 ESPN" | none |
| AN-16 usage to date ignored | not fixed | inferred, `main.js:647` unchanged | no-market players only |
| AN-17 no conditional odds | not fixed (deferred by plan) | | |
| AN-18 season sim: fixed SD, unseeded RNG, OUT players | mostly fixed | observed, `season-hand.js`: per-team SD from weekly scores, clamped [15,35] (hand SD 27.7/0.9/0.0/54.8 gave sdMin 15, sdMax 35); seeded, deterministic true; tiebreak is labelled ("head-to-head and division tiebreaks are not modelled") | OUT excluded for all future weeks (AN2-05); no uncertainty in team strength |
| AN-19 three baselines, no label | fixed | observed: hero and strip say "ESPN"; season foot text explains the baseline | none |
| AN-20 page length / buried decision cards | partly | observed: page 4380 px vs 7400 px; sticky nav "Lineups, Game, Markets, Props, League" | "What you need" and "Plays that could flip it" still sit in the left column below the lineups |
| AN-21 chip shows last, engine uses mid | partly | rung table now shows source tags; I did not re-check every chip | |
| AN-22 game script missing from the player header | not fixed | observed: Projections header has no spread, total or implied team total | deferred |
| AN-23 P(A beats B) | not fixed (deferred by plan) | | |
| AN-24 game-script panel | not fixed (deferred by plan) | | |
| AN-25 margin fan chart | not fixed (deferred by plan) | | |
| AN-26 edge table | not fixed (deferred by plan) | the left list still shows ESPN, market, diff only | |
| AN-27 histogram tails and survival curve | partly | observed: faded bars outside P10-P90 and a legend now present; no y-axis or survival curve | |
| AN-28 colour overload | partly | observed: purple means market, yellow means season avg, grey-blue ESPN, consistent across both screens | |
| AN-29 market history lost on restart | not fixed | observed: "Over time ... Starts when prices move" is still in-memory (`mktview.js:16`) | |
| AN-30 viewing another matchup | cannot verify | I did not run `c-viewing`; the Viewing bar exists per the brief and the strip highlights the selected matchup | |

Counts: fixed 11, mostly or partly fixed 10, not fixed 9 (7 of them deferred by plan, plus AN-03 and AN-16 not fixed), cannot verify 1. Rows are counted by the verdict word in each row.

## Engine, judged like a quant (observed, node)

1. **Fixture census.** Across 794 distinct stat ladders in `qa/fixtures` (live, old and new), 780 fit and 14 fall back: 9 are the unmodelled FFPTS prop and 5 are TD ladders with one informative rung. All 203 distinct player/state combinations still get a market projection, and the recomputed numbers match the stored old-engine numbers (for example 15.4 [11.8, 20.7] vs 15.4 [11.8, 20.7]). So the new rules cost no real ladders in this sample. The sample is thin: the fixtures hold 2 to 4 players with props, all in-game, and the "new" fixtures are all FINAL players with no ladders. I could not measure how often a pregame Sunday-morning ladder would drop out.
2. **Calibration against known truth.** With lognormal receiving yards, Poisson catches and an RB mixture, the engine returns the true mean within 0.1 pt and P10/P90 within 0.2 pt (for example truth 7.02 [2.96, 12.29] vs 7.0 [2.8, 12.4]). P10/P90 are honest when the ladder spans the distribution.
3. **Left tail when the lowest rung is far from zero.** QB passing yards N(260, 65): ladder 150/200/250/300/350 gives mean 10.3 and P10 6.8 (truth 10.39 and 7.05). Ladder 250/275/300 gives mean 9.2 and P10 2.2. The cause is the piecewise-linear CDF running from 0 up to the first rung. This is where the floor is dishonest.
4. **Wide-rung weighting works but is partial.** A single wide rung at 0.30/0.95 moves the mean from 6.2 to 6.5; a wide, non-monotone rung moves it to 5.7.
5. **Bounds.** An elite rushing ladder (150/200/250) fits at E = 166 yds, under `maxMean` 180. A 4-rung receptions ladder fits at 10.4 catches. Nothing fell back for being implausible, and nothing is clipped that a real ladder would reach.
6. **`quality` and `coverage`.** `quality` is computed but never rendered: a grep of `src/renderer` finds no use. The screen only shows "From markets: ... From ESPN: ...". A 3-rung ladder entirely above the median (60+/80+/100+) is graded `good` with P10 at 1.3 pts.

## Season simulator (observed, `season-hand.js`)

4 teams, 2 playoff spots, one week left, PF gaps deciding ties. Exact enumeration: P(playoffs) = 1.0000 / 0.6207 / 0.3793 / 0. Simulator at 200k sims: 1.0000 / 0.6208 / 0.3792 / 0.0000; champion odds 0.6146 / 0.2394 / 0.1460 (hand 0.6159 / 0.2384 / 0.1457). An all-equal league gives 0.50 each for the playoffs and 0.25 each for the title. Same inputs give identical output; a +0.1 pt mean change moves odds by about 0.0006, which is below MC noise, so no jitter on refresh. Probabilities sum correctly in the real fixture (playoffs sum 6.0, byes 2.0, titles 100%).

Would I trust it for a trade? **No, not yet.** The mechanics are right. The inputs are the problem. On the real fixture the implied weekly means differ from each team's actual scoring average by up to about 25 pts per week in either direction (for example one team implied 92 vs 117 actual, another 143 vs 126), and there is no validation of ESPN's rest-of-season projections. Team strength has no uncertainty, so the odds are too confident. A player who is OUT now is removed for every future week. The 6-week SD estimate is noisy but clamped.

## Matchup win model vs ESPN

Unchanged and still unvalidated (`main.js:519,527`). On the Sunday fixture, across 1026 matchup-snapshots, the mean absolute gap between own model and ESPN is 0.019 overall and 0.036 where either is between 10% and 90%. The largest gap is 86% vs 99% for a leader up 18 points with one player left. Calibration cannot be measured: six matchups, one week, all six outcomes the same direction. The model is not displayed, so it only shows up through the season sim's live week.

## Redesigned screens at 1500x940 (observed)

Page height is 4380 px (was about 7400). Top five Sunday questions:

| Question | Now | Left |
|---|---|---|
| Will I win | 0 clicks; "Win chance from ESPN", need-more line | |
| Who is left | about 1 scroll; sticky nav "Lineups" | |
| What to root for | 1 click on a section tab, then 1 scroll; "Plays that could flip it" is in points, "What you need" explains the gap | win-probability leverage missing |
| FLEX vs market | 2 clicks (Projections, player) | no side-by-side; no game script in header |
| Odds if I lose | not available | deferred |

Finals are collapsed ("Final (13)"), so the games rail is short. Dark theme read in full; light theme was captured (`05` to `07`) but I only spot-checked it. No console errors.

## NEW findings

| ID | Type | Severity | Steps to reproduce | Expected vs actual | Screenshot | Suggested fix |
|---|---|---|---|---|---|---|
| AN2-01 | data accuracy | medium | observed. `engine-probes.js` 1a-1d: TD ladder with Kalshi 1+ and Polymarket 1+ at the same strike. | Expected one strike to fall back to ESPN (1a does, null). Actual 1b fits (nInf counts quotes, not strikes, `mktproj.js:~scan`). A heavy favourite, Kalshi and Poly both 1+ at 90%, gives E[TD] 2.26 and mean 22.6 pts; a realistic figure is about 1.3 TDs. Poisson from one strike inflates. | none | Count distinct strikes for MIN_RUNGS; for one strike use a calibrated dispersion. |
| AN2-02 | data accuracy | medium | observed. `engine-probes2.js`: QB ladder 250/275/300 (truth N(260, 65)). | Expected P10 near 7.0 pts; actual 2.2, mean 9.2 vs 10.4. Linear-to-zero left tail when the lowest rung is far above 0. | none | Anchor the lower tail with a parametric fit through the lowest rungs; downgrade `quality` when the lowest rung is above about 85% survival. |
| AN2-03 | UX / trust | medium | observed. Projections tab, any priced player; grep for `quality` in `src/renderer`. | `quality: 'thin'` and per-stat rung counts are computed but never displayed; the tab shows only P10-P90 and "From markets / From ESPN". A 2-rung ladder reads the same as a 6-rung one. | `03-projections-dark.png` | Show "thin (2 rungs)" next to the P10-P90 line and on the team "Market n/N" tag. |
| AN2-04 | data accuracy | low | observed. `engine-probes.js` 2b: rungs 60+/80+/100+ only. | Graded `good` with 3 rungs while the whole lower half is extrapolated (P10 1.3 pts). | none | Include span of covered probability in the grade. |
| AN2-05 | data accuracy | medium | inferred, `seasonsim.js` (`out: ... OUT_STATUS`, `weekMean` filter). | A player who is OUT this week is dropped from every future week's lineup, so teams with a short-term injury are underrated for the rest of the season. | none | Exclude only the current week for OUT, or discount by an expected return. |
| AN2-06 | data accuracy | medium | observed, real fixture season block. | Implied weekly means differ from actual averages by up to about 25 pts for some teams; no strength uncertainty. Odds read as precise (">99%", "<1%"). | `04-season-dark.png` | Blend season PF with ROS projection; sample strength uncertainty per sim; cap displayed odds at a floor/ceiling. |
| AN2-07 | trust | low | observed, hero "Market 114.5 (2/2 starters priced)". | The denominator counts only starters still to play, so a reader may take 2/2 as the whole lineup priced. | `02-matchup-view.png` | "2 of 2 unfinished starters". |
| AN2-08 | UX | low | observed. Matchup page. | "What you need" and "Plays that could flip it" still sit below the lineups in the left column; sticky nav has no entry for them. | `01-matchup-dark.png` | Add an "Odds" tab or put them under the hero. |

## Top three still wrong

1. The projection engine's `quality` and coverage are invisible on screen, and one strike counted twice satisfies the two-rung rule (AN2-01, AN2-03).
2. The season odds use unvalidated team means with no strength uncertainty and drop OUT players for the whole season (AN2-05, AN2-06).
3. The matchup win model is still the same normal approximation, unvalidated, with no on-screen second opinion.
