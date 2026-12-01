# The Commissioner, Round 2 (regression)

Build: this repo, branch `claude/project-thread-mvk1x8`. Scenarios: `qa/harness/scenarios/r2-commissioner/` (`identity.test.js`, `sim.test.js`, `logbrk.test.js` run under node; `01-firstrun.scenario.js`, `02-viewing-season.scenario.js` run in the harness). Screenshots: `qa/shots/r2-commissioner/`. Team names below are placeholders (Team A, ...).

## Verdict
Much better, and almost ready for the league, but not yet. The first-run path works end to end for a leaguemate: welcome panel, league-ID edit, wrong-account and league-not-found banners, team picker, "You:" chip, one-time tour, a "Viewing" bar with a back button, and playoff odds that are now right for 2 to 12 playoff teams. One real blocker remains in who counts as "me": the stored team id (`cfg.teamId`) beats the signed-in account, and is never cleared when the league is changed, when someone signs out, or when another account signs in. In those cases the app shows someone else's team as "yours" with no picker (CM2-01). I would hand it to the league once that is fixed, and the K/D-ST game-log columns and long-name overflow are cleaned up.

## Round 1 regression table
| R1 ID | Verdict | Evidence | What is left |
|---|---|---|---|
| CM-01 | partly | `main.js:476`: no more `\|\| 9`; SWID with no team gives `needTeam` and a picker (observed, `identity.test.js` case 5, `01-firstrun` D). But a leftover `cfg.teamId` still wins (CM2-01). | CM2-01 |
| CM-02 | fixed | `01-firstrun` B: banner "signed in to ESPN, but this account isn't in league N" with Switch account and Change league; Switch calls `logout` then `login`. | none |
| CM-03 | fixed | Settings has no refresh field. Save with nothing touched sends no `cfg:set` (observed F). | none |
| CM-04 | fixed | C: 404 banner "League N wasn't found for 2026. Check the league ID." with Change league; 500 shows plain text; bye hero "Team has no matchup this week"; Players/Projections/Season give specific messages. | none |
| CM-05 | partly | Season auto (June rule, observed `identity.test.js` 8), league ID editable on welcome panel and Settings, team picker and Settings team dropdown. No league list. | CM2-02, CM2-12 |
| CM-06 | fixed | `02` B: bar "Viewing Team I vs Team K [Back to my matchup]", heading "Team I's games", Back sends `focus` with my id. | CM2-15 (no team yet) |
| CM-07 | fixed | B: lineup advice not rendered while viewing (0 alerts, text absent); insights worded "What this team needs". | none |
| CM-08 | fixed | Scoreboard header now says "select a matchup to view it"; click focuses (observed). | none |
| CM-09 | fixed | `sim.test.js` 1: nPO 2..12 give sums po=nPO, bye=B-nPO, final=2, title=1, correct bracket rounds. Rendered 8, 3, 12 teams (`s-12t-8po.png`, `s-12t-3po.png`). | nPO 0/1 edge (CM2-09) |
| CM-10 | fixed | `sim.test.js` 5: after the regular season known playoff winners are fixed (loser 0% title), round in progress predicted, no negative games; Season tab says "Final regular-season standings", "Playoff bracket". | seed fallback (CM2-03) |
| CM-11 | partly | Ties now count half and show as W-L-T (`sim.test.js` 3, 11; `s-14t...png`). Seeding is still record then PF; header says H2H and division tiebreaks are not modelled. | CM2-04; no engine |
| CM-12 | fixed (sim) | `sim.test.js` 6: 0 K/0 D/ST lowers means (106 to 92), superflex and 2QB fill, unsupported slot logged, flex ordering optimal. | live alerts side (CM2-10) |
| CM-13 | cannot verify | Needs a real ESPN payload (not allowed). Code unchanged: `appliedTotal / games` with `lastWk = finalScoringPeriod`. | verify live |
| CM-14 | partly | `sim.test.js` 7: any OUT/IR/suspension status removes the player from every remaining week (disclosed in the footnote). | CM2-06 |
| CM-15 | partly | Per-team SD from 6+ scored weeks (clamped 15 to 35), round length and sqrt scaling. | CM2-08 |
| CM-16 | fixed | `sim.test.js` 10 and `02` E: empty schedule gives a degraded stub; UI "Playoff odds are paused". | none |
| CM-17 | fixed | `sim.test.js` 11: tie shows T, a team with no game gets no loss, playoff week `off`. Widget shows 9-2-1 style records (observed D). | CM2-13 |
| CM-18 | partly | Standings and projected tables: names ellipsize, records nowrap. Remaining-schedule card still overflows with a long name (CM2-05). | CM2-05 |
| CM-19 | fixed | `logbrk.test.js`: traded player's played week uses the team on the stat entry. | none |
| CM-20 | partly | DNP, BYE and "–" (no schedule) are distinct (observed). K and D/ST game logs still have no stat or scoring columns: `logRows()` never sets `brk`, so `players.js` `showBrk` is false (observed `02` F: header WK, OPP, Projected, Pts). | add `brk` per row |
| CM-21 | fixed | `logbrk.test.js`: 50-59 and 60+ now one each; 3 FG 40-49 counted 3. | none |
| CM-22 | partly | Parts now sum to the total via "Other" (observed). A PA tier without a label shows "PA 20 +0 ... Other +1"; per-yard FG is all "Other". | label tiers |
| CM-23 | fixed | "2 Safeties", "2 INTs", "2 Fum recs", "3 FG 40-49". | none |
| CM-24 | partly | A listed scoringItems means missing = 0 and per-slot overrides apply (`logbrk.test.js`, `mktproj.js:56-75`). Bonuses are not priced and no UI text mentions bonuses (grep: none). | disclose |
| CM-25 | fixed | `resetLeagueData` on league/season change, logout and account change (`main.js:651`); observed: after `cfg:set` the old league's data is gone, new league loads. | none |
| CM-26 | fixed | "Sign in to ESPN to see the season simulation." | none |
| CM-27 | partly | Welcome panel, picker, tour exist. Missing: league choice, and the stale-team problem. | CM2-01, CM2-02 |
| CM-28 | partly | Footnote explains slots, SD, what is not modelled; header states tiebreak. No warning for unsupported formats beyond that. | CM2-04 |

Counts: fixed 16, partly 11, not fixed 0, cannot verify 1.

## New findings
| ID | Type | Severity | Steps to reproduce | Expected vs actual | Screenshot | Suggested fix |
|---|---|---|---|---|---|---|
| CM2-01 | bug | blocker | observed (`identity.test.js` cases 2, 3, 4): `cfg.teamId=3`, change the league with `cfg:set {leagueId}` (welcome-panel Save sends only that), or sign out and sign in as another account, or an account that owns no team. `main.js:476` `teams[cfg.teamId] ? cfg.teamId : byOwner`. | Expected: SWID match, else picker. Actual: league 200 where the account owns team 5 gives myId 3; non-member account gives myId 3 and `needTeam` false (no picker); account B after account A gives A's team. Logout and `cfg:set` never reset `teamId`. Hero, "You:" chip, alerts and notifications all use another team. | n/a | Store the explicit pick as `{league, season, swid, teamId}` and ignore it otherwise; clear `teamId` on league change and logout; let a SWID match win over a stale pick. |
| CM2-02 | UX | high | observed (`01-firstrun` F): open Settings, change League ID and press Save. | Team dropdown lists the old league's teams, and Save sends that old team id with the new league. Signed out the list is "Detect from my ESPN login" and "Team 3" (raw id). Nothing tells the user to re-pick. | `f-settings.png` | Reset team to "Detect" when the league id changes; show a note; never show "Team N". |
| CM2-03 | data accuracy | medium | observed (`sim.test.js` 5, last case) and inferred: after the regular season `seed0` uses `playoffSeed`; if it is absent or not set for all teams (`real.length === n`), the seeds fall back to team-id order. | Expected: seeds by record then PF. Actual: playoff odds and bracket seeded by team id, shown as fact. | n/a | Fall back to the same record/PF sort used for the regular season. |
| CM2-04 | data accuracy | low | observed (`sim.test.js` 9): `playoffSeedingRule` `H2H_RECORD_THEN_POINTS` gives `seedNote` null because the regex `/POINT/` matches. | The "league seeds by h2h" note is missing exactly when head-to-head is first. The always-on header still says H2H is not modelled. | n/a | Test for `H2H` first; I could not verify ESPN's real enum values. |
| CM2-05 | bug | medium | observed (`02` E, `s-14t-long-names-ties.png`): 14 teams, one 60-character unbroken name, Season tab. | Remaining-schedule card has no ellipsis: page is 1707 px wide in a 1469 px viewport (horizontal scroll); at 980x640 it is 1454 vs 963. | `s-14t-long-names-ties.png`, `s-980.png` | `min-width:0; overflow:hidden; text-overflow:ellipsis` on `.mrow` names and the card. |
| CM2-06 | data accuracy | medium | observed (`sim.test.js` 7). Roster has the QB1 listed OUT this week. | One-week OUT removes him from all remaining weeks (weekly mean 122.5 to 100.0). Disclosed in the footnote but over-penalises short injuries. | n/a | Exclude only for the current week, or only for IR/long-term statuses. |
| CM2-07 | UX | low | observed (`sim.test.js` 8): the RNG seed hashes the rounded inputs, including live projections. | Same inputs give identical output (good), but a 0.1-point projection change moved some odds by up to 1.4 points while games are live, so displayed percentages jitter between refreshes. | n/a | Seed from league and week only (common random numbers). |
| CM2-08 | data accuracy | medium | inferred (`seasonsim.js` `roundWeeks`): every round uses one `playoffMatchupPeriodLength`; `matchupPeriods` is read only for the first playoff week. | A league with a 1-week round then a 2-week final is simulated as equal-length rounds; weeks above 18 have no games so their means are 0 (`sim.test.js` 4 shows Final in "Weeks 19-20"). Could not check against a real payload. | n/a | Build each round's weeks from `matchupPeriods`. |
| CM2-09 | bug | low | observed (`sim.test.js` 1): `playoffTeamCount` 0 or 1. | 0 becomes 6 (`\|\| 6`), so playoff odds show for a league with none; 1 gives 0% for everyone with no bracket. | n/a | Treat 0/1 as "no playoffs" and hide odds columns. |
| CM2-10 | data accuracy | low | inferred (`main.js:14-16`): `SLOT`/`ELIG` have no ids 3, 5, 7. | A superflex or RB/WR slot has an empty slot name and bench-swap advice never considers it. | n/a | Add the slots. |
| CM2-11 | UX | low | observed (`01-firstrun` F): League ID 99999999999999999999 in Settings. | Accepted, saved and sent (`1e20`); no error. | n/a | Cap at a sane length. |
| CM2-12 | UX | low | observed (`identity.test.js` 8, 9): the season rolls over on 1 June. If ESPN has not renewed the league, ESPN answers 404. | Banner: "League N wasn't found for 2027. Check the league ID." Only the league can be changed, and nothing suggests the previous season. | `c-notfound.png` | Mention the season and link to Settings season; try last season once. |
| CM2-13 | UX | low | observed (`02` D): playoff week with `season` null (first seconds or sim failing). | `standingsOff` is false, so the regular-season "if this week plays out" table shows during playoffs. | n/a | Derive "off" from `week > regN` in main. |
| CM2-14 | UX | low | observed (`01-firstrun` D2): needTeam and viewing another matchup. | Viewing bar has no back or "Pick your team" action (the banner above has the pick button). | `d2-viewing-noteam.png` | Add the pick action to the bar. |
| CM2-15 | UX | low | inferred: bracket is fixed (no reseed). | I cannot verify whether the league reseeds; the footer does not state the assumption. | n/a | State "bracket is not reseeded". |

Not tested: the real ESPN league API (forbidden), so CM-13 stays unverified.
