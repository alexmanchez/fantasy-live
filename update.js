// "New version available": compares this app's version with the latest GitHub release of the repository (RL-04, CO-16).
// No download and no install: the app only shows a quiet notice with a link to the release page. Pure apart from the getJSON it is
// given (main.js passes net.getJSON), tested by test/update.test.js.
'use strict';

const REPO = 'alexmanchez/fantasy-live';
const API = `https://api.github.com/repos/${REPO}/releases/latest`;
const PAGE = `https://github.com/${REPO}/releases`;
const HEADERS = { Accept: 'application/vnd.github+json', 'User-Agent': 'fantasy-live-update-check' };

// "v1.2.3", "1.2.3-beta.1" -> { n: [1, 2, 3], pre: 'beta.1' }; null when it is not a version.
function parse(v) {
  const m = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/.exec(String(v == null ? '' : v).trim());
  return m ? { n: [Number(m[1]), Number(m[2]), Number(m[3])], pre: m[4] || '' } : null;
}
// Semver order of a and b: 1 when a is newer, -1 when older, 0 when equal; null when either is not a version.
// A pre-release is older than its release (1.2.0-rc.1 < 1.2.0); two pre-releases compare by their dot parts (numbers as numbers).
function cmp(a, b) {
  const x = parse(a), y = parse(b);
  if (!x || !y) return null;
  for (let i = 0; i < 3; i++) if (x.n[i] !== y.n[i]) return x.n[i] > y.n[i] ? 1 : -1;
  if (x.pre === y.pre) return 0;
  if (!x.pre) return 1;
  if (!y.pre) return -1;
  const p = x.pre.split('.'), q = y.pre.split('.');
  for (let i = 0; i < Math.max(p.length, q.length); i++) {
    if (p[i] === undefined) return -1;
    if (q[i] === undefined) return 1;
    const an = /^\d+$/.test(p[i]), bn = /^\d+$/.test(q[i]);
    if (an && bn) { if (Number(p[i]) !== Number(q[i])) return Number(p[i]) > Number(q[i]) ? 1 : -1; }
    else if (an !== bn) return an ? -1 : 1;
    else if (p[i] !== q[i]) return p[i] > q[i] ? 1 : -1;
  }
  return 0;
}
// The release page to open: the release's own html_url when it is a page under this repository's Releases (compared on the parsed,
// dot-segment-free path: guards.js releasePage, SR-10), else the Releases page. guards.js is required here, not at the top: it reads REPO.
function pageOf(rel) {
  const u = rel && typeof rel.html_url === 'string' ? rel.html_url : '';
  const ok = require('./guards').releasePage(u);
  return ok && ok !== PAGE ? ok : PAGE;
}
// Asks GitHub for the latest release. Resolves { v, url } when it is newer than `current`, null when it is not (or is a draft or a
// pre-release, or the answer is not a release). Rejects when the request fails: the caller stays silent and keeps its last answer.
async function check(getJSON, current, timeoutMs = 10000) {
  const rel = await getJSON(API, HEADERS, timeoutMs, 0);
  if (!rel || typeof rel !== 'object' || rel.draft || rel.prerelease) return null;
  const tag = String(rel.tag_name || '');
  if (!parse(tag)) return null;
  return cmp(tag, current) === 1 ? { v: tag.replace(/^v/, ''), url: pageOf(rel) } : null;
}

module.exports = { REPO, API, PAGE, parse, cmp, pageOf, check };
