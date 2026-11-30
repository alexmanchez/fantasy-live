# Round 3 verification of the Round 2 blocker and high items (commits 8ba312d, 233d5e6)

Verifier: independent, read-only on source. All tests are mine (node scripts in `qa/round3/`, Electron scenarios in `qa/harness/scenarios/r3/`), run on the current branch head. No real app launch, no ESPN Fantasy API, no real league names (mock teams are "Team A", "Team 1" ...). "observed" = I ran it; "inferred" = from code.

Run commands:
- `node qa/round3/cm01.js`, `node qa/round3/sw.js`, `node qa/round3/gen-feed.js`, `node qa/round3/pricing.js`
- `node_modules/electron/dist/electron.exe qa/harness/run.js --scenario=qa/harness/scenarios/r3/<name>.scenario.js --out=qa/shots/r3`
  with `cm02-settings`, `cm02b-stale`, `sw01-source`, `sw03-celeb`, `sh01-pricing`, `replay`.

## Summary

| Item | Verdict | One line |
|---|---|---|
| 1 CM2-01 stale team identity (blocker) | **partly** | Every pick/league/season/sign-out/account/SWID/hand-edit case is safe. One hole is left: a legacy bare `teamId` is migrated into a pick for an account that owns no team, so a non-member still sees that team as "yours" (observed, 3 cases). |
| 2 CM2-02 Settings team dropdown | **fixed** | Payloads correct in 20 cases. Low residual: stale team list right after a league Save (see N-02). |
| 3 SW2-01 score/clock source | **fixed** | The reported cases and 20 more behave. Two low residuals. |
| 4 SW2-02 Kalshi 429 vs props | **fixed** | No loss of rows, ages honest, cooldown respected. |
| 5 SW2-03 / SW2-04 TD flags and celebrations | **partly** | One full celebration per scoring play, kicker/XP/2-pt/unmatched never celebrate, lagging points are matched. Left: passer toast still fires on top of the scorer's celebration and delays it, defensive TDs whose text has no team name never celebrate, an overturned TD after 60 s leaves a 0-point "TOUCHDOWN" row. |
| 6 SH2-01 pricing | **fixed (with caveats)** | Wide-over-30c books no longer show a mid. Wide mids of 10-30c are still allowed and can still be the headline when no tight rung exists. |

Other requested runs:
- `npm test`: `ℹ tests 160 / ℹ pass 160 / ℹ fail 0 / ℹ cancelled 0 / ℹ skipped 0` (exit 0; output in `qa/round3/npm-test.out`).
- Replay `replay.scenario.js`: 30 snapshots from `qa/fixtures/live` and all 31 from `qa/fixtures/new`, every snapshot visited on all four tabs (Matchup, Players, Projections, Season; every 6th also a player page; every 8th Settings open/cancel): **0 console errors** (older-format and current-format).

New findings that are high or blocker: **none**. Highest new severity is medium (N-01, N-03, N-04).

---

## 1. CM2-01 (blocker): `qa/round3/cm01.js` (node, main.js with electron and fetch mocked)

Original reproduction (qa/round2/commissioner.md): stale `cfg.teamId` beat the signed-in account after league change, sign-out or another account.

Cases (observed; PASS = what a user should see):

| Case | Result |
|---|---|
| Pick team 3 as account A, then `cfg:set {leagueId}` to a league where A owns team 5 | `cfg:get.teamId` 0, myId 5. PASS |
| ... then to a league where A owns nothing | myId null, needTeam true (picker). PASS |
| ... back to the first league | pick 3 valid again. PASS |
| Season changed to previous year, back, auto, and `{season, teamId}` in one call, then season reset to auto | pick ignored in other season, valid in same season, pick made for another season ignored. PASS |
| Pick, sign out (cookies gone), sign in as account B owning team 2; also through the real `logout` handler | signed out: auth signedOut, myId absent, `cfg:get.teamId` 0; B gets 2. PASS |
| A picks 3, a non-member account signs in, A signs back | non-member: picker; A: 3 again. PASS |
| Pick 99 (does not exist), account owns 1 / owns none | 1 / picker, `cfg:get.teamId` 0. PASS |
| Co-owned team (A and B both own team 1); B then picks 2 | A still 1, B 2 after pick; B's pick never reaches A. PASS |
| Account that owns two teams (1 and 3) | default 1, pick 3 honoured. PASS |
| SWID spelled `{aaaa-1111}`, `%7BAAAA-1111%7D`, `%7baaaa-1111%7d`, `{AaAa-1111}` | pick survives all four spellings. PASS. Malformed `%E0%A4%A` does not throw (picker). PASS |
| Hand-edited `pick`: raw swid instead of hash, empty swid, teamId as string, negative, array, number, null, `__proto__` payload, hash of another account, pick for another league | all ignored (SWID owner shown). A correctly hashed pick (even with extra keys) is honoured. PASS (10/10) |
| config.json holding both `pick` (other league) and bare `teamId` | SWID owner. PASS |
| What is written to config.json | `pick: { leagueId, season, swid: "<16 hex of sha256>", teamId }`, `espn_s2: ""`, `swid: ""`. No account id, no cookie. Snapshot and `cfg:get` also free of cookie text. PASS |
| **Legacy bare `teamId=3`, account owns team 1** | team 1. PASS |
| **Legacy bare `teamId=3`, account owns NOTHING in the league** | **myId 3, needTeam false: FAIL** |
| **Legacy `teamId=3` from league 100, user switches to league 300 before the first load, account owns nothing** | **myId 3: FAIL** |
| **Legacy `teamId=3` while signed out, then a non-member signs in** | **myId 3: FAIL** |
| Legacy `teamId=3`, league changed to one where the account owns team 5 | 5. PASS |

Cause of the three fails (inferred and confirmed by the runs): `main.js:540-543` keeps a legacy bare `teamId` as a pick "when this account does not own a different team here", including when it owns none (`byOwner == null`), and stamps it with the current account and league. The builders' own test does this on purpose (`main-r2.test.js` "owns nothing: migrated into a pick"). It is the same symptom as CM2-01 ("a non-member account sees someone else's team as yours, no picker") for any config.json that predates the fix. Real impact is small (one-time, only for old configs, and the old build defaulted to a single team id), but it is a hole in a blocker that was promised closed.

Race note (INFO, low): `cfg:set {teamId}` is stamped with the account of the last cookie read (`lastCk`, up to 1 s old). If the user signs in as B and picks a team in the same second before the next tick, the pick is stored under A's hash; when A signs back in A sees it (observed: myId 4 for A). Needs Settings open across an account switch, so very unlikely.

**Verdict: partly.** Suggested fix: migrate a legacy `teamId` only when `byOwner` equals it; otherwise drop it and show the picker.

---

## 2. CM2-02 (high): `cm02-settings.scenario.js`, `cm02b-stale.scenario.js` (DOM + exact `cfg:set` payload from `ctx.calls`)

| Case | Payload / DOM |
|---|---|
| Pick a team only | `{teamId: picked}` PASS |
| Pick a team, then edit the league | select becomes "Detect from my ESPN login", disabled, hint "Pick your team after the new league loads."; payload `{leagueId:777, teamId:0}` PASS |
| Season auto to explicit current year | `{season:2026, teamId:0}` (see N-05) |
| League + notify; league + season | one payload each, `teamId:0` included PASS |
| League blank / 0 / -5 / 12.5 | no `cfg:set`, error "Enter the league number, digits only." PASS |
| League edited then reverted | list back and enabled, Save sends nothing PASS |
| Cancel after edit | nothing sent PASS |
| League not loaded (teams empty, saved teamId 5) | only "Detect...", no "Team 5", hint shown; untouched Save sends nothing; league edit sends `{leagueId, teamId:0}` PASS |
| Snapshot without a `teams` field | no crash PASS |
| Signed out (saved teamId 3) | only Detect, no "Team 3"; league edit sends teamId 0 PASS |
| Team name containing markup | shown as text, no element PASS |
| Reopen after a league change, teams not loaded | only Detect PASS |
| **Right after Save of a new league, before the next snapshot arrives** | **the OLD league's 12 teams are listed and enabled; picking one sends `{teamId: 3}` for the new league (cm02b: FAIL)** |

The last row exists because `openSettings` (`settings.js:25`) uses `S.teams` without checking `S.leagueId === c.leagueId`. **Verdict: fixed** for the reported behaviour; residual is N-02.

---

## 3. SW2-01 (high): `sw01-source.scenario.js` (sidebar card DOM: score, clock, down, `data-clk`, `.ktag`)

All of these passed (observed):
agree (tag shown); Kalshi 1 snapshot only; ESPN +3 at the same clock (ESPN, no tag), then Kalshi catches up (Kalshi, tag); Kalshi stale (update 22 s old, same data) drops the tag at once; Kalshi missing, missing after being shown, `away` null: ESPN, no tag; ESPN corrects a TD (17-7 to 10-7) while Kalshi still says 17-7: ESPN wins, then Kalshi follows; Kalshi in a later quarter than ESPN: Kalshi; Kalshi clock behind ESPN's: ESPN; halftime keeps ESPN detail; OT both: Kalshi; Kalshi lower score total than ESPN: ESPN (also covered earlier in the original B/D reproduction: ESPN 17-7 vs Kalshi 10-7 gives ESPN; ESPN "3rd & 2" vs Kalshi "2nd & 7" at an equal clock gives ESPN's down).
Alternating snapshots: Kalshi present/absent each snapshot gives `KEKEKE...` (the source really flips, no sticking). Kalshi alternating 10-7/17-7 with ESPN steady at 10-7 shows whatever Kalshi says each time with the tag (it changed last each time; unrealistic input).

Residuals (low):
- Equal clock, Kalshi's down and distance newer than ESPN's (clock stopped after an incomplete pass): ESPN's stale "2nd & 7" wins over Kalshi's "3rd & 10", because `games.js` `sameClk && ddDiff` returns ESPN regardless of which changed last (S5b).
- A game first seen with Kalshi already ahead (a TD ESPN has not posted) shows ESPN's score until Kalshi changes again (first-sight tie goes to ESPN). Conservative, not wrong.

**Verdict: fixed.**

---

## 4. SW2-02 (high): `qa/round3/sw.js` (node, `propsForGame` / `propsCached` with a mocked Kalshi that answers per series)

| Case | Result |
|---|---|
| First request of a never-fetched game is 429 | returns `[]`, 1 request only, `retryAt` about 30 s, cache `t` = 0 (no time claimed). PASS |
| `propsCached` during the cooldown / after | 0 requests during; after it, all 7 series (6 props + fantasy points) come back. PASS |
| Full cache, 429 on the 3rd series | no row lost (7 of 7), series before it refresh, the 429 series and later ones keep their own old time, `c.t` = oldest series time, every row's `asOf` = its own series time. PASS |
| Ask again inside the cooldown | 0 requests, nothing changes. PASS |
| Five rounds of 429 on every series | rows and times unchanged. PASS |
| Recovery | all rows refreshed, `t` moves forward. PASS |
| 500 on one series | its rows keep their old `asOf`, the loop continues past it (7 requests), no cooldown. PASS |
| 503 on one series | treated like 429 (no loss, cooldown). PASS |
| First load, 429 on the 3rd series | partial rows kept (2 series). PASS |

Residuals (inferred/observed, low): (a) if one early series keeps answering 429, the later series are never reached because every retry restarts from the first series (e2). (b) A 200 with an empty market list replaces that series' rows with none (f), so a transient empty event would blank that series; the 429 path itself is safe.

**Verdict: fixed.**

---

## 5. SW2-03 and SW2-04 (high): feed in main (`sw.js`), then the renderer (`gen-feed.js` builds real `feedChange` items into `feed-cases.json`; `sw03-celeb.scenario.js` counts `.celeb` / `.celeb-toast` nodes created with a MutationObserver, clicking to dismiss)

Feed building in main.js (observed, realistic ESPN texts):

| Case | Items |
|---|---|
| Rushing TD + extra point | Cook +6 `td scorer`; kicker +1 `kind xp`, no td |
| Passing TD, QB and WR mine | WR `td scorer`, QB `td` with `scorer:false` (passer), kicker xp |
| Passing TD, only QB mine | QB `td`, `scorer:false` |
| Extra point text alone; two-point conversion (receiver and passer +2); TD then two-point in one text | none td except the real scorer |
| Defensive TD, D/ST | td only when the text names the team (pick-six "at MIA 30": td). Fumble return and punt return TD (no team name or abbreviation): `unmatched`, no td (N-03) |
| TD overturned within 60 s | item removed. PASS |
| TD overturned after 62 s / 82 s | **item stays: `d=0`, `td:true`, play text "TOUCHDOWN"** (N-04) |
| Points arrive after 2 later plays (100 s) | matched, td. PASS |
| Points arrive 200 s later / before the text exists | `unmatched`, not `corr` (no false "stat correction"), no td. PASS |
| Two steps (+0.5 then +6; +6 then +0.5; +2, +4, +0.5) | one td flag. PASS. (+3.5 then +2.5: no step reaches 4, never td; unrealistic) |
| Two same-surname players on one roster (J. Cook and D. Cook), one text | both flagged td (matching is by last name only) (N-06) |
| Two different TDs by one player within 3 min with both texts already in the ring | merged into one item of 12 pts, second TD never celebrates (N-06) |
| Ring size: 13 distinct texts in 60 s | TD text pushed out (ring holds 12; Kalshi and ESPN texts of one play are different strings so each play uses two slots) (N-06) |

Renderer (observed, `sw03-celeb`):

| Case | Celebrations |
|---|---|
| Rush TD + XP | 1 full celebration, kicker none. PASS |
| Pass TD, passer and scorer mine | 1 full celebration **plus 1 "TD PASS" toast** (B2 FAIL, N-01) |
| Passer only mine | 1 toast, no full screen. PASS |
| Scorer mine, passer opponent | 1 full + 1 "bad" toast for the opponent passer |
| Two-point conversion, unmatched +6 (mine and opponent's), points before text, overturn inside 60 s | nothing. PASS |
| D/ST TD with team in the text | 1 full. D/ST TD with no team name: nothing (N-03) |
| Two steps | 1 celebration. PASS |
| Late points (after two later plays) | 1 celebration. PASS |
| Modes off / mine; reduced motion | nothing / my TD / toast only. PASS |
| Same feed re-sent three times | no repeat. PASS |
| First snapshot already containing a fresh TD (restart) | no celebration. PASS |
| Two TDs 3 s apart by two of my players | both queued, 2 full. PASS |
| Overturned-after-60 s item shown to a fresh renderer | celebrates "+0.00 POINTS ... TOUCHDOWN" (only if the renderer first sees the already-folded item, e.g. a reload) |

**Verdict: partly.** The Round 2 reproductions (kicker TD, QB+WR double, +0.5 then +6, false "stat correction") are fixed.

---

## 6. SH2-01 (high): `qa/round3/pricing.js` (grid and real ladders) and `sh01-pricing.scenario.js` (on screen)

Grid (113,322 combinations of bid null/0-99c, ask null/0-100c, last null + 10 values): no price outside (0,1]; no `mid` from a book wider than 30c (0 cases); no null when a last trade exists; every two-sided valid book gets a price inside the quote except the declared placeholder rule (bid <= 10c and ask >= 90c: the quote is discarded and the last trade is used unclamped, e.g. 1c/90c with last 95c gives 95%; 300 cases, by design). Largest jump when the ask moves 1c: 1 point. Note the old 30c cliff is now explicit: 15c/45c (30c wide) last 20c gives 30% mid WIDE, 15c/46c (31c wide) gives 20% last.

Named books: 5c/64c last 20c gives 20% LAST TRADE (was 37% WIDE); 3c/99c last 2c gives 2% LAST; 3c/99c with no last gives "–" (null); 2c/99c last 50c gives 50% LAST; 10c/90c, 11c/91c, 11c/89c last 40c give 40% LAST; one-sided bid 40c with last 90c gives 90% LAST; 0/11c last 21c gives 11% (clamped to the ask).

On screen (harness, DOM):
- A: rungs 5c/64c (20% LAST TRADE), 40c/42c (41% mid), 3c/99c (2% LAST TRADE): headline chip "Rec yds 80+ 41%". The bad books are not chosen.
- B: only 5c/64c, 3c/99c, 15c/45c: headline chip is "Rec yds 120+ 30% WIDE SPREAD" (labelled; the ladder column reads 20%, 2%, 30%, i.e. not monotone: the wide mid vs the last-trade rungs).
- C: bid-only book 40c with last 90c gives chip "60+ 90% LAST TRADE"; 3c/99c with no last shows "–".

Real ladders (607 distinct item-states, 1,625 distinct rungs from `qa/fixtures/live` + `new`, same set the tester used; Round 2 reported 210 states with a wide main chip and 51 with a spread over 50c):

| Measure | Now |
|---|---|
| Headline chip is a tight mid | 481 (79%) |
| No tight rung, headline is a **wide mid (10-30c)** | 32 (5.3%), of which 13 wider than 20c |
| No tight rung, headline is a last trade | 77 (12.7%) |
| No tight rung, headline is a clamped bid/ask (a quote, not a trade) | 17 (2.8%) |
| Headline whose raw book is wider than 30c (priced by last trade) | 63 |
| Headline price more than 25 points from the last trade (all are tight mids with a stale last) | 3 |
| Rungs: wide mid 288 (113 wider than 20c); book wider than 30c 183 (all priced by last or clamp, none by mid); wider than 50c 69 | |

So 32 headline chips are still "wide" (labelled WIDE SPREAD) and 94 (15%) are not a tight two-sided mid; none is a mid of a book wider than 30c. The selection rule (tight first, else closest to 50%) is as documented in `mktprice.js`.

**Verdict: fixed** for SH2-01 as reported (no wide-over-30c mid, near-empty books handled). Caveat for the owner: a wide 10-30c mid can still be the headline when no tight rung exists (32 of 607).

---

## New findings (not in Round 2)

| ID | Type | Severity | Steps | Expected vs actual | Fix |
|---|---|---|---|---|---|
| N-01 | bug | medium | observed: `sw03-celeb` case B (feed from `feedChange`: WR scorer + QB passer, both mine). | `celebrations.js:57-58` is meant to suppress the passer's "TD PASS" toast when the scorer is celebrated, but `scorers` and the toast check compare `x.playKey`, and `playKey` is `gid|playerId|text` (`main.js:659`), so the QB's key never equals the WR's. Result: toast and full celebration for the same play; the toast is shown first (queue is oldest-first and `cur` is set), delaying the real celebration by about 4 s. | Compare on `gid|text` (strip the player id), or drop the toast when a scorer item with the same play text exists. |
| N-02 | bug | low | observed: `cm02b-stale`. Save a new league, immediately reopen Settings before the next snapshot. | Team list of the previous league is shown enabled; picking from it stores a team id for the new league (a CM2-01-style wrong team, user-made). | In `openSettings` treat `S.teams` as unavailable unless `S.leagueId === c.leagueId`. |
| N-03 | data accuracy | medium | observed: `sw.js` case 5, `gen-feed` E2: D/ST +6 with text "J.Cook fumbles, recovered by M.Chubb at BUF 20. M.Chubb for 20 yards, TOUCHDOWN." (and a punt-return TD). | `playMatches` for a D/ST needs the team name, location or abbreviation in the text (`main.js:603`); ESPN texts often name only players and the other team's yard line. Result: `unmatched`, no "DEFENSE TD!" and the feed row has no play text. A pick-six with "at MIA 30" does match, so it depends on the field position. | For D/ST also accept a TD play where no offensive player of that game is the scorer, or match through the scoring-play record of the drive list (`pl.sc`). |
| N-04 | bug | medium | observed: `sw.js` case 6/6b, `gen-feed` G2. Cook +6 TD, then ESPN reverses it more than 60 s later (replay reviews usually take 2-3 min). | Within 60 s the item is folded away; after 60 s `feedChange` takes the "prior" path (`main.js:657`), adds -6 to the TD item and leaves `d: 0, td: true` with the TOUCHDOWN play text and no `corr`. The feed/ticker then shows a 0-point touchdown, and a renderer that first sees it (reload) celebrates "+0.00 POINTS". | In the prior path remove the item when `|d| < 0.05` (or mark `corr` and clear `td`), and widen the flip window to the play window. |
| N-05 | UX | low | observed: `cm02-settings` C3. Season select auto -> current year (same effective season). | Payload `{season, teamId:0}` clears the saved pick although nothing changed. | Compare effective seasons before sending `teamId:0`. |
| N-06 | data accuracy | low | observed: `sw.js` cases 7b, 9, 10 (all rare). | Ring of 12 fills with two texts per play (Kalshi and ESPN wording differ), so a TD text can fall out within a minute in a hurry-up; same-surname teammates both match; two TDs by one player within 3 min merge. | Ring 24; match first initial; key items by play text and time. |
| N-07 | UX | low | observed: `sh01-pricing` B. | When the headline is a wide mid and the other rungs are last-trade, the Chance column is non-monotone (20%, 2%, 30% down a rising ladder). | Out of scope for SH2-01; keep as SH-02 residual. |

Files: `qa/round3/` (lib.js, cm01.js, sw.js, gen-feed.js, feed-cases.json, pricing.js, npm-test.out), `qa/harness/scenarios/r3/` (6 scenarios), screenshots in `qa/shots/r3/`.
