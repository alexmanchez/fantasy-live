'use strict';
// Input guards of the main process: which URLs a window may show or hand to the system browser, and which ids from the renderer
// may be used in a request. Pure (no Electron), tested by test/guards.test.js.
const path = require('path');
const { pathToFileURL } = require('url');
const { REPO } = require('./update');

// true when `host` is `domain` itself or a sub-domain of it (dot boundary: "notespn.com" is not "espn.com")
const hostIn = (host, domains) => domains.some(d => host === d || host.endsWith('.' + d));
const httpsUrl = u => {
  if (typeof u !== 'string' || u.length > 2000) return null;
  try { const x = new URL(u); return x.protocol === 'https:' && !x.username && !x.password && (x.port === '' || x.port === '443') ? x : null; } catch { return null; }
};

// The sign-in window: ESPN and the Disney account hosts its login flow uses, nothing else.
const LOGIN_DOMAINS = ['espn.com', 'go.com', 'disney.com', 'disneyplus.com'];
const okLoginUrl = u => { const x = httpsUrl(u); return !!x && hostIn(x.hostname, LOGIN_DOMAINS); };

// Links handed to the system browser (IPC `open`, window.open): the app opens its own GitHub releases page (the
// "New version" notice) and the pages under it (SR-10), and a prop line's page on Kalshi or Polymarket (marketPage below). The path is compared after the URL parser has
// resolved dot segments ("releases/../../x" is "/x"), and an encoded slash or backslash, which a server may decode later, is refused.
const RELEASES_PATH = `/${REPO}/releases`;
const releasePage = u => {
  const x = httpsUrl(u);
  if (!x || x.hostname !== 'github.com' || /%2f|%5c|\\/i.test(String(u))) return null;
  return x.pathname === RELEASES_PATH || x.pathname.startsWith(RELEASES_PATH + '/') ? x.href : null;
};
// The other links: a prop line's own page on its venue (src/renderer/venuelink.js writes them), in exactly the two shapes that module
// produces and nothing else on those sites: kalshi.com/markets/<series>/<series>-<event> and polymarket.com/event/nfl-<game slug>.
const KALSHI_PAGE = /^\/markets\/(kx[a-z0-9]+)\/\1-[a-z0-9]+(\.[a-z0-9]+)*$/, PM_PAGE = /^\/event\/nfl(-[a-z0-9]+)+$/;
const marketPage = u => {
  const x = httpsUrl(u);
  if (!x || x.search || x.hash || x.href.length > 200) return null;
  if (x.hostname === 'kalshi.com') return KALSHI_PAGE.test(x.pathname) ? x.href : null;
  if (x.hostname === 'polymarket.com') return PM_PAGE.test(x.pathname) ? x.href : null;
  return null;
};
const externalPage = u => releasePage(u) || marketPage(u);
const okExternalUrl = u => !!externalPage(u);

// A fantasy team's uploaded logo. ESPN serves it only to a signed-in member (401 otherwise) and the page's image request carries no
// cookies (a cross-site request from the app's file: page), so main.js adds the sign-in cookies to exactly these requests.
const LOGO_HOST = 'mystique-api.fantasy.espn.com', LOGO_PATH = '/apis/v1/domains/lm/images/';
const LOGO_FILTER = [`https://${LOGO_HOST}${LOGO_PATH}*`];
// The rest of the path must be one image id (SR-12): "..%2f" tricks, which the URL parser keeps as they are, do not pass.
const LOGO_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const okTeamLogoUrl = u => { const x = httpsUrl(u); return !!x && x.hostname === LOGO_HOST && x.pathname.startsWith(LOGO_PATH) && LOGO_ID.test(x.pathname.slice(LOGO_PATH.length)); };
// A fantasy team's logo is set by a league member, so it reaches <img src> only when ESPN serves it (SR-03, SR-09 of the December
// audit): https on ESPN's image CDN (*.espncdn.com: default logos and logo packs) or an uploaded logo (okTeamLogoUrl). Anything else
// (another https host, which would see every league mate's address, a file: or UNC path) becomes '', and the page shows initials.
const LOGO_CDN = ['espncdn.com'];
const teamLogo = u => {
  if (okTeamLogoUrl(u)) return httpsUrl(u).href;
  const x = httpsUrl(u);
  return x && hostIn(x.hostname, LOGO_CDN) && !/%2f|%5c|%2e|\\/i.test(String(u)) ? x.href : '';
};
// ESPN's NFL team colours go into a style or an SVG fill: only six hex digits pass, with the '#' added here; else the fallback (SR-09).
const hexColor = (c, dflt = '') => typeof c === 'string' && /^[0-9a-f]{6}$/i.test(c) ? '#' + c : dflt;
// An ESPN cookie's domain: espn.com itself or a sub-domain ("xespn.com" is not ESPN; SR-08).
const espnCookieDomain = d => typeof d === 'string' && hostIn(d.replace(/^\./, '').toLowerCase(), ['espn.com']);
// An IPC call is answered only when it comes from the main window's top frame showing this app's page (SR-11): `win` the main
// BrowserWindow, `isAppPage` the appPageGuard. A sub-frame, another window or a navigated page gets no answer.
const okIpcSender = (e, win, isAppPage) => {
  try {
    if (!e || !win || win.isDestroyed() || e.sender !== win.webContents) return false;
    const f = e.senderFrame;
    return !!f && f.parent == null && isAppPage(f.url);
  } catch { return false; }
};

// The main window shows exactly one page: this app's own index.html (query and hash ignored). Any other file: URL, a remote share
// included, is refused.
function appPageGuard(dir) {
  const ci = process.platform === 'win32', norm = h => (ci ? h.toLowerCase() : h);   // Windows paths ignore case (drive letter c: or C:)
  const own = norm(pathToFileURL(path.join(dir, 'index.html')).href);
  return u => { try { const x = new URL(String(u)); x.hash = ''; x.search = ''; return x.protocol === 'file:' && norm(x.href) === own; } catch { return false; } };
}

// Ids from the renderer. A Kalshi market ticker is SERIES-rest in upper-case letters, digits and dashes, a dot only inside a number (never a ".." path step); ESPN ids are positive integers.
const okTicker = t => typeof t === 'string' && t.length <= 90 && /^KX[A-Z0-9]+(-[A-Z0-9]+(\.[A-Z0-9]+)*){1,6}$/.test(t);
const posInt = v => { const n = typeof v === 'string' && /^\d{1,12}$/.test(v) ? Number(v) : v; return typeof n === 'number' && Number.isSafeInteger(n) && n > 0 && n < 1e12 ? n : null; };
// an ESPN player id as the fantasy API uses it: a D/ST is a negative id (it goes into a JSON filter or a lookup, never into a URL path)
const intId = v => { const n = typeof v === 'string' && /^-?\d{1,12}$/.test(v) ? Number(v) : v; return typeof n === 'number' && Number.isSafeInteger(n) && n !== 0 && Math.abs(n) < 1e12 ? n : null; };
const okKey = v => (typeof v === 'string' || typeof v === 'number') && /^[A-Za-z0-9_-]{1,40}$/.test(String(v)) ? String(v) : null;

module.exports = { okLoginUrl, okExternalUrl, releasePage, marketPage, externalPage, okTeamLogoUrl, teamLogo, hexColor, espnCookieDomain, okIpcSender, LOGO_FILTER, appPageGuard, okTicker, posInt, intId, okKey, LOGIN_DOMAINS, RELEASES_PATH };
