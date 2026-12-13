'use strict';
// Input guards of the main process: which URLs a window may show or hand to the system browser, and which ids from the renderer
// may be used in a request. Pure (no Electron), tested by test/guards.test.js.
const path = require('path');
const { pathToFileURL } = require('url');

// true when `host` is `domain` itself or a sub-domain of it (dot boundary: "notespn.com" is not "espn.com")
const hostIn = (host, domains) => domains.some(d => host === d || host.endsWith('.' + d));
const httpsUrl = u => {
  if (typeof u !== 'string' || u.length > 2000) return null;
  try { const x = new URL(u); return x.protocol === 'https:' && !x.username && !x.password && (x.port === '' || x.port === '443') ? x : null; } catch { return null; }
};

// The sign-in window: ESPN and the Disney account hosts its login flow uses, nothing else.
const LOGIN_DOMAINS = ['espn.com', 'go.com', 'disney.com', 'disneyplus.com'];
const okLoginUrl = u => { const x = httpsUrl(u); return !!x && hostIn(x.hostname, LOGIN_DOMAINS); };

// Links handed to the system browser (IPC `open`, window.open): https, no credentials, only the sites the app shows data from
// and its own releases page.
const EXTERNAL_DOMAINS = ['espn.com', 'kalshi.com', 'polymarket.com', 'github.com'];
const okExternalUrl = u => { const x = httpsUrl(u); return !!x && hostIn(x.hostname, EXTERNAL_DOMAINS); };

// A fantasy team's uploaded logo. ESPN serves it only to a signed-in member (401 otherwise) and the page's image request carries no
// cookies (a cross-site request from the app's file: page), so main.js adds the sign-in cookies to exactly these requests.
const LOGO_HOST = 'mystique-api.fantasy.espn.com', LOGO_PATH = '/apis/v1/domains/lm/images/';
const LOGO_FILTER = [`https://${LOGO_HOST}${LOGO_PATH}*`];
const okTeamLogoUrl = u => { const x = httpsUrl(u); return !!x && x.hostname === LOGO_HOST && x.pathname.startsWith(LOGO_PATH); };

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

module.exports = { okLoginUrl, okExternalUrl, okTeamLogoUrl, LOGO_FILTER, appPageGuard, okTicker, posInt, intId, okKey, LOGIN_DOMAINS, EXTERNAL_DOMAINS };
