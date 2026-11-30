# Rules for builders and scouts (read first)

Repo: `C:\Users\user\FantasyLive` (`/c/Users/user/FantasyLive` in Bash), branch `claude/project-thread-mvk1x8`.
Read `CLAUDE.md` first. Several agents work in this same folder at the same time, each on its own files.

## Hard rules
- **Touch only the files your brief says you own.** If you need a change in someone else's file, do not make it:
  describe it exactly in your final report ("needs in <file>: …").
- **No git commands that change state**: no commit, checkout, switch, stash, reset, merge, rebase, push, worktree.
  `git diff` and `git status` are fine. The lead reviews your diff and commits it.
- **No `npm install`.** `electron`, `electron-builder` and `playwright-core` are already installed. Ask in your report if you need another package and why.
- Non-negotiables from CLAUDE.md: the main loop ticks every 1 s and nothing slow may be awaited in it (cache + background
  refresh); every renderer DOM write goes through `setH()` (never assign `innerHTML`); network calls only in the main
  process; back off on HTTP 429; never print, log or commit ESPN cookies or tokens.
- No dead code, no commented-out code, no new dependencies, no unrelated refactors or reformatting. Keep the existing code style
  (plain JS, compact). Add a short comment only where the reason is not obvious.
- The repo is PUBLIC: never write real league team names or people's names into any file. `qa/fixtures/` and `qa/shots/` are
  gitignored and contain real names: read them, never copy their contents into tracked files.
- Do not launch the real app (`npm start`) unless your brief says you may. Do not kill electron processes you did not start.

## Tools you have
- `npm test` runs `node --test test/*.test.js`.
- QA harness (real renderer, mocked snapshots, hidden window): see `qa/harness/README.md` and the header of `qa/harness/run.js`.
  `node_modules/electron/dist/electron.exe qa/harness/run.js --scenario=<file> --out=qa/shots/<name>` (wrap in `timeout 120`).
  Real snapshots are in `qa/fixtures/live/` (gitignored). Put your own scenarios in `qa/harness/scenarios/build-<package>/`.
- The audit: `qa/TRIAGE.md` (T-numbers) and the tester reports `qa/<persona>.md` with reproduction scenarios under
  `qa/harness/scenarios/<persona>/`. Read the rows your brief cites: they have file:line pointers and suggested fixes.
  Line numbers refer to the code as it was at audit time and may have shifted slightly.

## Your final report (under 400 words)
1. Summary of what you built. 2. Files changed. 3. How you verified, with the commands and what they printed.
4. For each T-number in your brief: fixed / partly (what is left) / not done (why). 5. Known risks. 6. Any "needs in <file>" requests.
Never claim a check you did not run.
