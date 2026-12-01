# Fantasy Live

A live, Kalshi-style desktop viewer for ESPN fantasy football: live scores and projections, ESPN win odds,
Kalshi and Polymarket game prices, Kalshi player props, a GameCast field with every play of the drive,
season simulations and playoff odds.

## For leaguemates
Download the installer from the Releases page (see **Install (Windows)** below), sign in to ESPN, and you are done.
If your ESPN login does not own a team in the league, the app asks which team is yours.

## Run from source (development)
1. Install [Node.js](https://nodejs.org) 22 or newer.
2. `npm install`
3. `npm start`
4. `npm test` runs the unit tests and the Electron smoke tests. `CLAUDE.md` describes the code layout.

Your ESPN login is stored only on your own computer. Nothing is sent anywhere except ESPN, Kalshi and Polymarket.

## Install (Windows)
1. Open the repo's **Releases** page on GitHub and download `Fantasy-Live-Setup-<version>.exe` from the latest release.
2. Run it. Windows may show "Windows protected your PC" because the installer is not code-signed: click **More info**, then **Run anyway**.
3. The app installs for your user only (no admin prompt), adds a desktop shortcut and a Start-menu shortcut named "Fantasy Live", and starts.
4. Click **Sign in to ESPN** and log in with your own ESPN account.

Your data (ESPN login session, settings, logs) is stored in `%APPDATA%\fantasy-live`. To uninstall, use Windows Settings > Apps > Installed apps > Fantasy Live > Uninstall; delete `%APPDATA%\fantasy-live` too if you also want to remove your sign-in and settings.

## Release (owner)
1. Bump `version` in `package.json` and commit it.
2. `git tag vX.Y.Z && git push origin vX.Y.Z` (the tag must equal the package.json version with a leading `v`, or the build fails).
3. GitHub Actions runs the unit tests, builds the installer and attaches it to a new Release. Check with `gh release view vX.Y.Z` (or `gh run watch`).

To build locally: `npm run dist` writes `dist/Fantasy-Live-Setup-<version>.exe`; `npm run pack` makes an unpacked app in `dist/win-unpacked`.
