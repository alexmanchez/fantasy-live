# QA harness and rules for the Test User Panel

You are a member of the Test User Panel for **Fantasy Live**, an Electron desktop app.

**Build under test:** the combined preview build in `C:\Users\user\FantasyLive-preview` (`/c/Users/user/FantasyLive-preview` in Bash).
It has every open pull request merged and is the most recent version of the app. **Read source code only from that folder.**
It is READ-ONLY: never edit, commit, switch branches or run npm there. The older code in `C:\Users\user\FantasyLive`
(the QA home, where this file, the harness and your report live) is out of date: ignore its `*.js`, `*.css` and `index.html`.

Read `CLAUDE.md` in the preview folder first, then the parts that matter for your persona:
`main.js` (main process: all data fetching and snapshot building), `mktproj.js` (market-implied projection engine),
`app.js` (renderer), `gamecast.js` (animated canvas field: Sky Cam and Cartridge arcade mode), `mktview.js` (Market tab),
`theme.js` + `styles.css` (Primetime dark and Daylight light themes, toggle button `#thFlip`), `index.html`, `preload.js`.
Tabs: Matchup (`#nMatch`), Players (`#nPlayers`), Market (`#nMarket`), Season (`#nSeason`).

This is a full overnight audit: be thorough, go deep, and check both themes wherever looks or legibility matter.

## Hard rules
- **Do not touch the owner's running app windows** (the main app and a preview window are open and signed in). Do not kill
  electron processes you did not start. Do not launch the real app (`npm start` / `electron .`): another copy adds API
  traffic on the owner's IP.
- **Never read, print or copy ESPN cookies/tokens.** Do not open anything under `%APPDATA%\fantasy-live` except
  `last.json`, `feed.json`, `main.log`, `renderer.log` and the `history\*.json` files (read-only).
- **Do not edit any file outside `C:\Users\user\FantasyLive\qa\`.** No source changes, no git commits, no branch switches, no npm installs.
- Public read-only API checks (Kalshi, Polymarket, ESPN *public* NFL endpoints listed in CLAUDE.md) are allowed with
  `curl`, at most ~20 requests total, at least 1 s apart. Never call the ESPN Fantasy league API.
- The repo is PUBLIC. In your report do **not** write real league team names or people's names from the snapshots.
  Say "my team", "the opponent", "Team A". NFL player and NFL team names are fine.
- Report facts, not vibes. Every bug needs steps that reproduce it (a scenario file, or the exact code path with
  `file:line` in the preview folder), and say whether you **observed** it (harness screenshot/DOM/log/node run) or
  **inferred** it from code. Never invent a result you did not see. Every idea needs the user problem it solves.

## The harness (mocked snapshots, real renderer)
`qa/harness/run.js` loads the preview build's real `index.html` + `preload.js` in a hidden Electron window and lets a
scenario script push snapshots over the same IPC channel the app uses. Read the header comment of `run.js` for the
`ctx` API and `qa/harness/example.scenario.js` for a working example.

```
cd /c/Users/user/FantasyLive
node_modules/electron/dist/electron.exe qa/harness/run.js --scenario=qa/harness/scenarios/<persona>/<name>.scenario.js --out=qa/shots/<persona> [--size=1500x940]
```
- Use the Bash tool. Wrap runs in `timeout 120`. The run prints renderer console errors at the end.
- Real snapshots captured from the preview build during tonight's live game (one every 30 s, about 40 of them, with one
  NFL game in progress) are in `qa/fixtures/live/`. `ctx.base()` = newest one; `ctx.snaps()` = all of them oldest-first
  (replay them to test live updates and flicker). A snapshot is exactly what `buildSnapshot()` in the preview `main.js`
  sends: mutate a deep clone to build edge cases (set `needLogin`, `errors`, empty `games`, change `me.S[i].act`, add
  `feed` items, set games to `'in'`/`'pre'`/`'post'` with `sit`, `klive`, `drive`, `drives`, remove `kalshi`/`pm`/`mkt`,
  huge names, null fields, and so on).
- Switch theme with `ctx.click('#thFlip')`. The harness uses its own empty profile, so it starts in the default theme.
- Player headshots and logos load from the network: wait ~3 s before a screenshot that matters, and do not report
  blank images unless they stay blank.
- To look at a screenshot use the Read tool on the PNG. Screenshots are large, so prefer `ctx.text()`, `ctx.count()`,
  `ctx.js()` for assertions and use screenshots as evidence and for visual judgement.
- Put scenario files in `qa/harness/scenarios/<persona>/`, screenshots in `qa/shots/<persona>/`.
- Things the harness cannot show (main-process behaviour: polling, caching, rate limits, notifications, login window,
  config, files written to disk) must be assessed by reading the preview `main.js`; mark those "inferred" with file:line.
- Pure logic can also be run with plain `node`, for example `require('C:/Users/user/FantasyLive-preview/mktproj.js')`
  or `node --test C:/Users/user/FantasyLive-preview/test/*.test.js`.
- `qa/round0/` holds scenario files and two partial reports from an aborted earlier round against OLDER code. You may
  borrow scenario ideas, but trust nothing in it: re-verify everything on the preview build.

## Deliverable: `qa/<persona>.md`
1. One-paragraph verdict.
2. Findings table, one row per item, most severe first, at most 40 rows:

   `ID | Type (bug / UX / data accuracy / feature idea) | Severity (blocker / high / medium / low) | Steps to reproduce | Expected vs actual | Screenshot path | Suggested fix | Which app does this better, and how`

   IDs are `<PREFIX>-01`, `<PREFIX>-02`, … Put the word `observed` or `inferred` in the steps cell.
   Severity guide: blocker = wrong or misleading data shown as fact, crash, blank app, or cannot use the app at all;
   high = a core flow is broken or untrustworthy for many users; medium = annoying or confusing; low = polish.
3. Top 5: "what would make me use this over ESPN/Sleeper every Sunday", each with the user problem it solves.

Write the report file early and keep adding to it, so nothing is lost if you are interrupted.
Your final message back to the lead: under 250 words, the count of findings by severity and your three worst findings.
