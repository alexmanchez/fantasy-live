# QA harness and rules for the Test User Panel (Round 2)

You are a member of the Test User Panel for **Fantasy Live**, an Electron desktop app.

**Build under test (Round 2):** this repo itself, `C:\Users\user\FantasyLive` (`/c/Users/user/FantasyLive` in Bash), branch
`claude/project-thread-mvk1x8`. It contains every fix package built after Round 1. Read `CLAUDE.md` first: the code was
restructured (main process: `main.js`, `net.js`, `mktprice.js`, `mktproj.js`, `seasonsim.js`; renderer: ES modules in
`src/renderer/`; styles: `styles.css`, `onboarding.css`, `markets.css`). The "SNAPSHOT CONTRACT" comment above `buildSnapshot`
in `main.js` and the "MARKET CONTRACT" comment at the top of `mktprice.js` describe the new data fields.

**Round 2 is a regression round.** Your Round 1 report is `qa/<persona>.md` and the merged list is `qa/TRIAGE.md`.
For EVERY finding in your Round 1 report, re-test it on the current build and record a verdict with evidence:
`fixed`, `partly` (say what is left), `not fixed`, or `cannot verify` (say why). Re-run your Round 1 scenarios where they
still apply (they are in `qa/harness/scenarios/<persona>/`; page globals such as `S`, `GC`, `view` no longer exist because
the renderer is ES modules, so drive and assert through the DOM). Then hunt for NEW problems, especially regressions
introduced by the fixes and anything wrong with the new features: first-run welcome panel and team picker, source-status
dots, "Viewing" bar, compact league strip, collapsed final games, compact multi-game cards, sticky section nav, the
Projections tab (formerly Market) and its labels, the chart modal with the full prop ladder, Settings, reduced motion,
celebration modes.

Tabs: Matchup (`#nMatch`), Players (`#nPlayers`), Projections (`#nMarket`), Season (`#nSeason`). Theme toggle `#thFlip`.
To skip the first-run tour in a scenario: `await ctx.js("localStorage.setItem('fl.tour','1')"); await ctx.reload();`
before sending snapshots.

## Hard rules
- **Do not launch the real app** (`npm start` / `electron .`) and do not kill electron processes you did not start.
- **Never read, print or copy ESPN cookies/tokens.** Do not open anything under `%APPDATA%\fantasy-live` except
  `last.json`, `feed.json`, `main.log`, `renderer.log` and the `history\*` files (read-only).
- **Read-only repo.** You may write only under `qa/round2/`, `qa/harness/scenarios/r2-<persona>/` and `qa/shots/r2-<persona>/`.
  No source changes, no git commands that change state, no npm installs.
- Public read-only API checks (Kalshi, Polymarket, ESPN *public* NFL endpoints listed in CLAUDE.md) are allowed with
  `curl`, at most ~15 requests total, at least 1 s apart. Never call the ESPN Fantasy league API.
- The repo is PUBLIC. In your report and in any file you write, do **not** write real league team names or people's names
  from the snapshots. Say "my team", "the opponent", "Team A". NFL player and NFL team names are fine.
- Report facts, not vibes. Every verdict and every bug needs evidence: a scenario file you ran, DOM text, node output, or the
  exact code path with `file:line`. Say whether you **observed** it or **inferred** it from code. Never invent a result.

## The harness (mocked snapshots, real renderer)
`qa/harness/run.js` loads this repo's real `index.html` + `preload.js` in a hidden Electron window and lets a scenario
script push snapshots over the same IPC channel the app uses. Read the header comment of `run.js` for the `ctx` API and
`qa/harness/example.scenario.js` for a working example.

```
cd /c/Users/user/FantasyLive
node_modules/electron/dist/electron.exe qa/harness/run.js --scenario=qa/harness/scenarios/r2-<persona>/<name>.scenario.js --out=qa/shots/r2-<persona> [--size=1500x940] [--show]
```
- Use the Bash tool. Wrap runs in `timeout 120`. The run prints renderer console errors at the end.
- A hidden window only gets about one animation frame per second and screenshots can lag the DOM: for animation, ticker,
  canvas or timing checks add `--show` (a window appears briefly on the owner's screen: keep those runs short), and
  verify state through the DOM rather than trusting a screenshot's file name (for themes read
  `document.documentElement.getAttribute('data-theme')`).
- Under xvfb (Linux without a display) the hidden window can capture stale frames: a screenshot may show an earlier state than
  the DOM. Take screenshots with `--show` and a screen large enough for the window size you test, for example
  `ELECTRON_DISABLE_SANDBOX=1 xvfb-run -a -s "-screen 0 2000x1200x24" node_modules/electron/dist/electron qa/harness/run.js --scenario=… --show`
  (xvfb-run's default screen is smaller than a 1920x1080 window).
- Snapshots:
  - `qa/fixtures/new/` holds CURRENT-format real snapshots captured from this build today (about one per minute over
    30 minutes, Monday before the night game: few live markets).
  - `qa/fixtures/live/` holds OLDER-format snapshots from Sunday night with a live NFL game (no `seq`/`sources`/`auth`,
    no fair-price fields). The renderer must still render them without errors. `ctx.base()` returns the newest of these;
    `ctx.snaps()` lists them oldest-first.
  - `qa/harness/scenarios/build-u1/lib.js` shows how to upgrade an old live snapshot to the current market fields using
    the real pricing functions, and `test/fixtures/*.json` are small sanitised current-format examples of each state
    (signed out, needTeam, notMember, bye, error, viewing another matchup, four live games).
  - Use `ctx.load(path)` to read any of them, and mutate deep clones to build edge cases.
- Main-process logic is now mostly in pure modules you can run under plain `node`: `require('./mktprice.js')`,
  `require('./mktproj.js')`, `require('./seasonsim.js')`, `require('./net.js')`; `test/main-snapshot.test.js` shows how to
  load `main.js` itself with `electron` mocked and `fetch` stubbed. `npm run test:unit` runs the unit tests;
  `npm test` also runs the Electron smoke tests.
- To look at a screenshot use the Read tool on the PNG. Screenshots are large: prefer `ctx.text()`, `ctx.count()`,
  `ctx.js()` for assertions and use screenshots as evidence and for visual judgement.
- The builders' own verification scenarios are in `qa/harness/scenarios/build-*/`. You may read them, but do not rely on
  them: your job is to check independently.

## Deliverable: `qa/round2/<persona>.md`
1. One-paragraph verdict: would you now hand this to the league?
2. Regression table, one row per Round 1 finding:

   `R1 ID | Verdict (fixed / partly / not fixed / cannot verify) | Evidence | What is left`

3. NEW findings (regressions and new issues only; do not repeat Round 1 rows), most severe first, at most 25 rows:

   `ID | Type (bug / UX / data accuracy / feature idea) | Severity (blocker / high / medium / low) | Steps to reproduce | Expected vs actual | Screenshot path | Suggested fix`

   IDs are `<PREFIX>2-01`, `<PREFIX>2-02`, … Put the word `observed` or `inferred` in the steps cell.
   Severity guide: blocker = wrong or misleading data shown as fact, crash, blank app, or cannot use the app at all;
   high = a core flow is broken or untrustworthy for many users; medium = annoying or confusing; low = polish.

Write the report file early and keep adding to it, so nothing is lost if you are interrupted.
Your final message back to the lead: under 250 words: counts of Round 1 findings by verdict, counts of new findings by
severity, and the three most important things still wrong.
