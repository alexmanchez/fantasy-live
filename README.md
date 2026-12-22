# Fantasy Live

A live, Kalshi-style desktop viewer for ESPN fantasy football: live scores and projections, ESPN win odds,
Kalshi and Polymarket game prices, Kalshi player props, a GameCast field with every play of the drive,
free agents, season simulations and playoff odds.

## For leaguemates: install
The app runs on **Windows 10 or 11, 64-bit** and on **macOS 12 Monterey or newer** (Apple Silicon or Intel).
There is no Linux or phone version. On a Mac, see "On a Mac" below for steps 1 to 3.

1. Open the [Releases page](../../releases/latest) and download `Fantasy-Live-Setup-<version>.exe` (under **Assets**).
2. Run it. The installer is not code-signed, so Windows shows a blue "Windows protected your PC" box (SmartScreen):
   click **More info**, then **Run anyway**. Your browser may also ask whether to keep the download: keep it.
   If Windows offers no "Run anyway" at all, Smart App Control (Windows 11) or your antivirus is blocking unsigned apps,
   and the app cannot be installed on that PC without changing that setting.
3. The app installs for your user only (no admin prompt), adds a desktop shortcut and a Start-menu shortcut named
   "Fantasy Live", and starts.
4. Click **Sign in to ESPN** and log in with your own ESPN account, in the app's own sign-in window.
5. Enter your league: open the league on espn.com, copy the address from the browser's address bar and paste it into the
   **League** box on the welcome panel (the league ID, the number after `leagueId=`, works too). Settings changes it later.
6. If your ESPN login owns a team in that league, the app finds it. If not, it asks which team is yours.

**On a Mac:** download `Fantasy-Live-<version>-mac.dmg` from the same page, open it and drag **Fantasy Live** into
**Applications**, then open it from there. The app is not signed with an Apple Developer ID, so macOS says it "could not verify" it:
click **Done**, open **System Settings > Privacy & Security**, scroll to "Fantasy Live was blocked" and click **Open Anyway**
(before macOS 15, right-click the app and choose **Open** instead). This is needed once. Then continue with step 4.
The data folder is `~/Library/Application Support/fantasy-live`; to uninstall, drag the app to the Trash.
Shortcuts on a Mac: Cmd+R refreshes, Control-Cmd+F is full screen.

Text too small? **Settings > Text size** (90% to 150%), or Ctrl + and Ctrl − (Cmd + and Cmd − on a Mac); Ctrl 0 goes back to 100%.

When a newer version is out, a small **New version** link appears in the top bar (and in Settings). It opens the Releases page:
download the new installer and run it over the old one (on a Mac, drag the new app over the old one). Your sign-in and settings are kept. The app never downloads or installs anything by itself.

You sign in on ESPN's own page. Fantasy Live never stores your password: it keeps only ESPN's sign-in cookie, on your own computer
(`%APPDATA%\fantasy-live`, with your settings and logs), and sends it only to ESPN. The app talks to ESPN (your league, scores, player
photos), Kalshi and Polymarket (prices), Open-Meteo (game-day weather), Google Fonts (the app's typefaces) and GitHub (to see if a newer
version is out). Nothing else, and it sends none of your data to any of them except ESPN. **Sign out** in the app removes the ESPN session. To uninstall, use Windows
Settings > Apps > Installed apps > Fantasy Live > Uninstall; delete `%APPDATA%\fantasy-live` too if you also want to remove
your sign-in and settings.

## Run from source (development)
1. Install [Node.js](https://nodejs.org) 22.12 or newer.
2. `npm install`
3. `npm start` (the first start downloads the Electron binary; Electron no longer downloads it during `npm install`).
4. `npm run test:unit` runs the unit tests. `npm test` also runs the Electron smoke tests, which need a display: on Linux
   without one use `ELECTRON_DISABLE_SANDBOX=1 xvfb-run -a npm test`. `CLAUDE.md` describes the code layout.

## Release (owner)
1. Bump `version` in `package.json` and commit it.
2. `git tag vX.Y.Z && git push origin vX.Y.Z` (the tag must equal the package.json version with a leading `v`, or the build fails).
3. GitHub Actions runs the whole test suite (unit tests and the Electron smoke tests; the unit tests again on Windows and macOS), builds the Windows installer and the macOS disk image and attaches both to a new Release.
   To rehearse without publishing, run the Release workflow by hand (Actions > Release > Run workflow): it stops after uploading the installer as a workflow artifact. Check with `gh release view vX.Y.Z` (or `gh run watch`).

To build locally: `npm run dist` writes `dist/Fantasy-Live-Setup-<version>.exe`; `npm run dist:mac` (on a Mac only) writes `dist/Fantasy-Live-<version>-mac.dmg`; `npm run pack` makes an unpacked app in `dist/win-unpacked`.

## Data credits
- Expected fantasy points ("Actual vs expected", the "Buy low" flag): [ffopportunity](https://github.com/ffverse/ffopportunity) by the ffverse
  team, data licensed [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Fantasy Live reads the published weekly file and
  rescores it with your league's settings; none of ffopportunity's code is used.
- Game weather: [Open-Meteo](https://open-meteo.com/) (CC BY 4.0).
