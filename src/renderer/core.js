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
// PR for a button in a .segs group: only the pressed one is a Tab stop, the arrow keys move between them (a11y.js; DS-07)
export const SEG = on => PR(on) + (on ? '' : ' tabindex="-1"');
/* the one "projected" rule (liveproj.js in the main process), in words */
export const PROJ_TIP = "Points so far + ESPN's projection for the time left (a live defense: the D/ST model). ESPN's own number is labelled ESPN.";
export const liveTip = p => (p && p.liveSrc === 'model' ? 'Live D/ST model: points so far + the expected rest. Not ESPN\'s number.'
  : 'Points so far + ESPN\'s projection for the time left. Not ESPN\'s live number.');
/* the one wording of a thin market projection, and of a market-vs-ESPN gap that is not flagged for the same reason (C3: one constant each) */
export const THIN_TIP = 'Few or wide market prices behind this projection';
export const DIS_THIN_TIP = 'Too few or too wide prices behind the market number to flag this difference';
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
/* A win chance as text (RG-04): the percent rule above, and never "0%" or "100%" while the matchup is still open (ESPN sends 0.996, even 1.0,
   with players still to play): an open matchup prints ">99%" / "<1%" at the ends. decided: every starter of both teams is done. */
export function wpPct(p, decided) {
  if (p == null || typeof p !== 'number' || !isFinite(p)) return '–';
  return pct(decided ? p : Math.min(0.999, Math.max(0.001, p)));
}
/* the width of a win-chance bar in % (0..100, one decimal): a number for a style, never printed */
export const wpW = p => Math.round(Math.min(1, Math.max(0, Number(p) || 0)) * 1000) / 10;
/* Two totals side by side and the margin between them (RG-02 / DC-05 / AL-04). Totals carry two decimals (0.04 a passing yard): a tie is
   only a tie to the cent; when one decimal would print two different totals alike, both print with two; the margin is the difference
   of the two numbers as printed, so "115.7 – 98.8" says 16.9 and "76.94 – 76.90" says 0.04.
   Returns { a, b: the totals as text, m: the margin as text (no sign), tie, lead: 1 | 0 | -1 (a ahead, tied, b ahead) }. */
export function scorePair(a, b) {
  const A = Math.round((Number(a) || 0) * 100), B = Math.round((Number(b) || 0) * 100);
  const two = A !== B && Math.round(A / 10) === Math.round(B / 10), k = two ? 100 : 10;
  const ra = Math.round(A / (100 / k)), rb = Math.round(B / (100 / k)), d = two ? 2 : 1;
  return { a: (ra / k).toFixed(d), b: (rb / k).toFixed(d), m: (Math.abs(ra - rb) / k).toFixed(d), tie: A === B, lead: Math.sign(A - B) };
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
export const DELAYED_TIP = 'Not updating right now; refreshes on its own.';
export const delayedH = (on, txt = 'delayed') => (on ? `<span class="age delayed" title="${DELAYED_TIP}">${esc(txt)}</span>` : '');
// The one tag of a block (a game card, the Markets card) whose venues have stopped refreshing: said once in sentence case, never per number
// or per row (C2); the numbers themselves are dimmed (.stl). names: the venues that are paused, e.g. ['Kalshi', 'Polymarket'].
export const pausedH = names => { const n = (names || []).filter(Boolean); return n.length ? delayedH(true, `${n.join(' and ')} prices paused, refreshing`) : ''; };
export const arrow = d => d > 0 ? `<span class="chg up">▲${Math.abs(d)}</span>` : d < 0 ? `<span class="chg dn">▼${Math.abs(d)}</span>` : `<span class="chg mut">–</span>`;

export const BALL = (x, y, s = 1) => `<g transform="translate(${x},${y}) scale(${s})"><ellipse cx="0" cy="5.5" rx="7" ry="1.6" fill="rgba(0,0,0,.35)"/><ellipse rx="7.2" ry="4.4" fill="#8b4a1c" stroke="#4a2408" stroke-width=".8"/><path d="M-4.6 -2.2 A7 4 0 0 1 -4.6 2.2 M4.6 -2.2 A7 4 0 0 0 4.6 2.2" stroke="#f2e6d8" stroke-width=".6" fill="none"/><line x1="-2.6" x2="2.6" y1="0" y2="0" stroke="#fff" stroke-width=".8"/><path d="M-1.6 -1.1v2.2M0 -1.1v2.2M1.6 -1.1v2.2" stroke="#fff" stroke-width=".6"/></g>`;
export const TILE = `<svg width="30" height="30" viewBox="0 0 24 24"><ellipse cx="12" cy="12" rx="9" ry="5.6" transform="rotate(-35 12 12)" fill="#8b4a1c" stroke="#4a2408"/><path d="M8.6 14.6l6.8-5.2M10.4 11.8l1.2 1.4M11.7 10.8l1.2 1.4M13 9.8l1.2 1.4" stroke="#fff" stroke-width="1.1" stroke-linecap="round"/></svg>`;

export const money = v => v == null ? '–' : v >= 1e6 ? '$' + (v / 1e6).toFixed(1) + 'M' : v >= 1e3 ? '$' + Math.round(v / 1e3) + 'K' : '$' + Math.round(v);

export const half = v => (Math.round(v * 2) / 2).toFixed(1);
export const sgn = v => { const h = Math.round(v * 2) / 2; return h === 0 ? 'PK' : (h > 0 ? '+' : '−') + Math.abs(h).toFixed(1); };

/* an age in plain words: "40 s", "12 min", "17 h", "3 days" */
export const ageWords = ms => { const s = Math.max(0, Math.round(ms / 1000)); return s < 90 ? s + ' s' : s < 5400 ? Math.round(s / 60) + ' min' : s < 172800 ? Math.round(s / 3600) + ' h' : Math.round(s / 86400) + ' days'; };

// "Q2 4:12" from ESPN's "4:12 - 2nd" everywhere a game clock is shown (other texts, such as Halftime, as they are)
export const clockQ = t => { const m = /^(\d{1,2}:\d\d)\s*-\s*(\d)(?:st|nd|rd|th)$/i.exec(String(t || '').trim()); return m ? `Q${m[2]} ${m[1]}` : /^(\d{1,2}:\d\d)\s*-\s*OT/i.test(String(t || '')) ? `OT ${String(t).split(/\s*-/)[0]}` : String(t || ''); };
export const ORD = n => n + (['th', 'st', 'nd', 'rd'][n] || 'th');

/* a failing widget logs once per distinct message, not once per tick */
const _logged = new Set();
export function logOnce(tag, e) {
  const m = tag + ': ' + ((e && e.message) || e);
  if (_logged.has(m)) return;
  if (_logged.size > 200) _logged.clear();
  _logged.add(m); console.error(m);
}
