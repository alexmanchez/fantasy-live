/* Shared helpers: DOM patching, formatting, theme colors and SVG constants. */

/* flicker-free DOM updates: only patch what changed */
const KEEP = new Set(['cv', 'wpcv', 'mcv', 'mcv2']);
export function setH(el, html) {
  if (!el) return;
  if (el._h === html) return;
  el._h = html;
  if (typeof morphdom !== 'function') { el.innerHTML = html; return; }
  const top = el;
  morphdom(el, '<div>' + html + '</div>', { childrenOnly: true,
    onBeforeElUpdated: (from, to) => { if (from.dataset && from.dataset.ks != null) { const st = from.getAttribute('style'); if (st == null) to.removeAttribute('style'); else to.setAttribute('style', st); } if (from.tagName === 'CANVAS' && from.id && from.id === to.id) return false; if (from !== top && from.id && KEEP.has(from.id) && from.childNodes.length && !to.childNodes.length) return false; if (from.isEqualNode && from.isEqualNode(to)) return false; return true; },
    onBeforeNodeDiscarded: n => !(n.classList && n.classList.contains('celeb')) });
}
/* Fantasy Live renderer */
export const $ = id => document.getElementById(id);
/* theme colors for SVG attributes (presentation attributes can't use var()); cached per theme */
const _tc = {};
export const C = k => { const t = document.documentElement.dataset.theme || 'dark', m = _tc[t] || (_tc[t] = {}); return m[k] || (m[k] = getComputedStyle(document.documentElement).getPropertyValue('--' + k).trim()); };
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const f1 = n => (Math.round((n || 0) * 10) / 10).toFixed(1);
/* one decimal with thousands separators: season totals (points for and against) */
export const fmt1 = n => n != null && isFinite(n) ? Number(n).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : '–';
export const fmt0 = n => n != null && isFinite(n) ? Math.round(n).toLocaleString('en-US') : '–';
/* attributes for a clickable element that is not a <button>: reachable by Tab and operated by Enter or Space (a11y.js) */
export const RB = 'role="button" tabindex="0"';
/* aria-pressed for a segmented-control button */
export const PR = on => ` aria-pressed="${on ? 'true' : 'false'}"`;
/* the one "projected" rule (liveproj.js in the main process), in words */
export const PROJ_TIP = "Fantasy Live's projection: points scored so far plus ESPN's projection for the game time left (a defense in progress uses the live D/ST model). Every team and player number called Projected follows this rule; ESPN's own live number is shown separately as ESPN's.";
export const liveTip = p => (p && p.liveSrc === 'model' ? "Fantasy Live's live D/ST model, not ESPN's number: the points banked so far, the points-allowed tier expected from the score now and the time left, plus ESPN's projected sacks and takeaways for the time left."
  : "Fantasy Live's estimate, not ESPN's live number: points scored plus ESPN's projection scaled by the game time left.");
export const pc = p => Math.round((p || 0) * 100);
/* THE percent rule for every chance and price the app prints (markets, model chances, win chances):
   - the value is first rounded to 0.1% (0.575 * 100 is 57.4999..., so plain rounding printed 57% where 0.585 printed 59%);
   - a value ending in .5 keeps its half ("57.5%"): a midpoint of a 1-cent book is exactly that, and rounding it either way made two venues
     at the same price read 7% and 8%; everything else is a whole percent;
   - above zero but under 1% is "<1%", under 100% but over 99% is ">99%" (0% and 100% are only printed for a settled 0 or 1);
   - so the two sides of one market (p and 1 - p) always add up to 100. Missing: "–". */
export function pct(p) {
  if (p == null || typeof p !== 'number' || !isFinite(p)) return '–';
  const t = Math.round(p * 1000);            // tenths of a percent
  if (p > 0 && t < 10) return '<1%';
  if (p < 1 && t > 990) return '>99%';
  return (t % 10 === 5 ? (t / 10).toFixed(1) : String(Math.round(t / 10))) + '%';
}
/* A price change (a fraction of $1) in whole points for an arrow: half away from zero, the same up and down (Math.round sent -0.5 to 0 and
   +0.5 to 1), and a move of under three quarters of a point is no move. null stays null. */
export function chgRound(chg) {
  if (chg == null || typeof chg !== 'number' || !isFinite(chg)) return null;
  const a = Math.abs(chg) * 100;
  if (a < 0.75) return 0;
  return Math.sign(chg) * Math.round(a + 1e-6);
}
/* When a market number counts as delayed: [in progress, before kickoff] in ms, about three times each source's refresh interval
   (Kalshi game prices every 4 s, Polymarket every 45 s, spread/total ladders every 30 s live and 5 min before, prop ladders 15 s to 5 min).
   A delayed value is dimmed and tagged "delayed"; the app never prints how old it is. */
const DELAY = { kalshi: [30000, 120000], pm: [150000, 150000], lines: [90000, 480000], props: [120000, 480000] };
export const isDelayed = (asOf, now, kind, live) => typeof asOf === 'number' && isFinite(asOf) && typeof now === 'number' && now - asOf > (DELAY[kind] || DELAY.props)[live ? 0 : 1];
export const DELAYED_TIP = 'This price has stopped updating for now, so it may be out of date. It refreshes on its own.';
export const delayedH = on => (on ? `<span class="age delayed" title="${DELAYED_TIP}">delayed</span>` : '');
export const arrow = d => d > 0 ? `<span class="chg up">▲${Math.abs(d)}</span>` : d < 0 ? `<span class="chg dn">▼${Math.abs(d)}</span>` : `<span class="chg mut">–</span>`;

export const BALL = (x, y, s = 1) => `<g transform="translate(${x},${y}) scale(${s})"><ellipse cx="0" cy="5.5" rx="7" ry="1.6" fill="rgba(0,0,0,.35)"/><ellipse rx="7.2" ry="4.4" fill="#8b4a1c" stroke="#4a2408" stroke-width=".8"/><path d="M-4.6 -2.2 A7 4 0 0 1 -4.6 2.2 M4.6 -2.2 A7 4 0 0 0 4.6 2.2" stroke="#f2e6d8" stroke-width=".6" fill="none"/><line x1="-2.6" x2="2.6" y1="0" y2="0" stroke="#fff" stroke-width=".8"/><path d="M-1.6 -1.1v2.2M0 -1.1v2.2M1.6 -1.1v2.2" stroke="#fff" stroke-width=".6"/></g>`;
export const TILE = `<svg width="30" height="30" viewBox="0 0 24 24"><ellipse cx="12" cy="12" rx="9" ry="5.6" transform="rotate(-35 12 12)" fill="#8b4a1c" stroke="#4a2408"/><path d="M8.6 14.6l6.8-5.2M10.4 11.8l1.2 1.4M11.7 10.8l1.2 1.4M13 9.8l1.2 1.4" stroke="#fff" stroke-width="1.1" stroke-linecap="round"/></svg>`;

export const money = v => v == null ? '–' : v >= 1e6 ? '$' + (v / 1e6).toFixed(1) + 'M' : v >= 1e3 ? '$' + Math.round(v / 1e3) + 'K' : '$' + Math.round(v);

export const half = v => (Math.round(v * 2) / 2).toFixed(1);
export const sgn = v => { const h = Math.round(v * 2) / 2; return h === 0 ? 'PK' : (h > 0 ? '+' : '−') + Math.abs(h).toFixed(1); };

/* an age in plain words: "40 s", "12 min", "17 h", "3 days" */
export const ageWords = ms => { const s = Math.max(0, Math.round(ms / 1000)); return s < 90 ? s + ' s' : s < 5400 ? Math.round(s / 60) + ' min' : s < 172800 ? Math.round(s / 3600) + ' h' : Math.round(s / 86400) + ' days'; };

export const ORD = n => n + (['th', 'st', 'nd', 'rd'][n] || 'th');

/* a failing widget logs once per distinct message, not once per tick */
const _logged = new Set();
export function logOnce(tag, e) {
  const m = tag + ': ' + ((e && e.message) || e);
  if (_logged.has(m)) return;
  if (_logged.size > 200) _logged.clear();
  _logged.add(m); console.error(m);
}

/* relative-time labels: <span data-ago="<ms>" data-af="f|t">; refreshAgo() rewrites only their text, no render needed */
export const agoText = (t, kind) => {
  const s = Math.max(0, Math.round((Date.now() - t) / 1000));
  if (kind === 't') { const m = Math.floor(s / 60); return m < 1 ? 'now' : m < 60 ? m + 'm ago' : Math.floor(m / 60) + 'h ago'; }
  return s < 60 ? s + 's' : s < 3600 ? Math.round(s / 60) + 'm' : Math.floor(s / 3600) + 'h ' + Math.round(s % 3600 / 60) + 'm';
};
export const agoAttr = (t, kind) => `data-ago="${Number(t) || 0}" data-af="${kind}"`;
export function refreshAgo() {
  let n = 0;
  for (const el of document.querySelectorAll('[data-ago]')) { const v = agoText(Number(el.dataset.ago), el.dataset.af); if (el.textContent !== v) { el.textContent = v; n++; } }
  return n;
}
