/* "Through the game": a player's market projection over time and what it was made of (projhist.js in the main process).
   One card, used by the Projections tab and the player page. The points come over IPC `projhist(id)` on demand (never in the
   snapshot) and are read again while the card is on screen (every 5 s during the player's game, else every 30 s); the newest point is always the live snapshot's own.
   Recorded points carry the attribution (scored so far / still to come from the markets / still to come from ESPN) and are drawn as
   stacked areas under a solid line; points rebuilt from Kalshi's price history (the app was not open) are a dashed line only. */

import { esc, f1 } from './core.js';

const cache = {};   // player id -> { t: last asked, v: answer, busy }
const REFRESH_MS = 30000, LIVE_MS = 5000, MAX_DRAW = 360;   // the recorded points are read again every 5 s while the player's game is on

// Ask the main process for a player's series (at most every 30 s); `done` redraws the card when an answer changes it.
function load(id, done, live) {
  const c = cache[id] || (cache[id] = { t: 0, v: null, busy: false });
  if (c.busy || Date.now() - c.t < (live ? LIVE_MS : REFRESH_MS) || !window.fl || !window.fl.projhist) return c.v;
  c.busy = true; c.t = Date.now();
  window.fl.projhist(id).then(v => { c.busy = false; if (v && Array.isArray(v.pts)) { const was = c.v ? c.v.pts.length : -1; c.v = v; if (v.pts.length !== was && done) done();   // the next snapshot (every second in a game) redraws anyway } }, () => { c.busy = false; });
  const ks = Object.keys(cache);
  if (ks.length > 60) for (const k of ks) if (String(k) !== String(id) && Date.now() - cache[k].t > 600000) delete cache[k];
  return c.v;
}

/* ----- pure helpers (test/projhist.test.js) ----- */
// The live point of a snapshot player, so the chart ends on the number the page shows.
export function livePoint(p, t) {
  const k = p && p.mkt;
  if (!k || !k.parts || !p.g || (p.g.state !== 'PRE' && p.g.state !== 'LIVE')) return null;
  const live = p.g.state === 'LIVE';
  return { t, s: live ? 1 : 0, f: live ? 1 - (p.g.frac == null ? 1 : p.g.frac) : 0, mean: k.mean, lo: k.floor, hi: k.ceil, a: k.parts.a, m: k.parts.m, e: k.parts.e, x: live ? p.live : p.proj };
}
// Tops of the three stacked areas of a recorded point: scored, + markets, + ESPN = the projection. A negative part (turnovers) takes no
// area: the positive ones are scaled so the stack still ends on the projection (the hover text has the real numbers).
export function stack(pt) {
  const a = Math.max(0, pt.a || 0), m = Math.max(0, pt.m || 0), e = Math.max(0, pt.e || 0), pos = m + e, top = Math.max(a, pt.mean);
  const k = pos > 0 ? (top - a) / pos : 0;
  return { a: Math.min(a, top), m: Math.min(a, top) + m * k, e: top };
}
// Time -> x in 0..1 with one break: the time before `split` gets the share `pre` of the width, the time after it the rest. On one
// linear axis a three-hour game after five days of prices would be a sliver (split = kickoff), and so would the hour the app has
// been open before a game (split = the first recorded point).
export function xScale(t0, t1, split, pre = 0.3) {
  if (!(t1 > t0)) return () => 0;
  if (split == null || split <= t0 || split >= t1) return t => Math.min(1, Math.max(0, (t - t0) / (t1 - t0)));
  return t => (t < split ? Math.max(0, (t - t0) / (split - t0)) * pre : pre + Math.min(1, (t - split) / (t1 - split)) * (1 - pre));
}
// Keep at most n points, always the first, the last and every change of state or source.
export function thin(pts, n) {
  if (pts.length <= n) return pts;
  const k = Math.ceil(pts.length / n);
  return pts.filter((p, i) => i % k === 0 || i === pts.length - 1 || (i && (p.s !== pts[i - 1].s || !p.r !== !pts[i - 1].r)));
}
// The share of the projection each part is: [{ k, v, pct }] for scored, markets, ESPN (pct of the sum of the absolute parts).
export function shares(parts) {
  if (!parts) return [];
  const xs = [['a', parts.a], ['m', parts.m], ['e', parts.e]].map(([k, v]) => ({ k, v: v || 0 })), tot = xs.reduce((s, x) => s + Math.abs(x.v), 0);
  return xs.map(x => ({ ...x, pct: tot > 0 ? Math.round(Math.abs(x.v) / tot * 100) : 0 }));
}

const COL = { a: 'var(--up-mark)', m: 'var(--mkt)', e: 'var(--axis)' };
const NAME = { a: 'Scored', m: 'Markets', e: 'ESPN' };
const tm = t => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const dayTm = t => new Date(t).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' });
const sgn = x => (x < 0 ? '−' : '') + f1(Math.abs(x));

// "Scored 8.4 · Markets 9.1 · ESPN 3.0" with one bar: what the number is made of right now.
function madeOf(p) {
  const k = p.mkt, sh = shares(k && k.parts);
  if (!sh.length) return '';
  const v = k.det && k.det.venues, live = p.g.state === 'LIVE';
  const tip = { a: 'Fantasy points already scored (ESPN)', m: `The part still to come that betting markets price: each stat's ladder turned into expected ${live ? 'remaining ' : ''}points in your league's scoring${v ? ` (${v.k} Kalshi price${v.k === 1 ? '' : 's'}${v.p ? `, ${v.p} from Polymarket` : ''})` : ''}`, e: 'The part still to come that no market prices (fumbles, bonuses, stats without a usable ladder): ESPN\'s projection for it, scaled by the game left' };
  const shown = sh.filter(x => x.k !== 'a' || live || x.v);
  return `<div class="pj-made"><div class="pj-bar" aria-hidden="true">${shown.filter(x => x.v > 0).map(x => `<i style="width:${x.pct}%;background:${COL[x.k]}"></i>`).join('')}</div>
    <div class="pj-parts sm">${shown.map(x => `<span title="${esc(tip[x.k])}"><i class="pj-dot" style="background:${COL[x.k]}"></i>${NAME[x.k]}${x.k === 'a' ? '' : ' to come'} <b>${sgn(x.v)}</b> <span class="dim">${x.pct}%</span></span>`).join('')}<span class="pj-eq">= <b class="cmk">${f1(k.mean)}</b> market projection</span></div></div>`;
}

function chart(pts, kick, state, now) {
  const W = 1100, H = 250, L = 8, R = 44, T = 12, B = 26;
  const t0 = pts[0].t, last = pts[pts.length - 1], t1 = Math.max(last.t, state === 'FINAL' ? last.t : now, t0 + 1);
  const inGame = kick != null && kick > t0 && kick < t1, firstRec = pts.find(q => !q.r);
  // the break of the time axis: kickoff once the game is on the chart, else where the app's own readings begin after rebuilt history
  const split = inGame ? kick : firstRec && firstRec !== pts[0] && t1 - firstRec.t < (firstRec.t - t0) / 2 ? firstRec.t : null;
  const xs = xScale(t0, t1, split, inGame ? (kick - t0 < 20 * 60000 ? 0.08 : 0.3) : 0.55), X = t => L + xs(t) * (W - L - R);
  const vals = pts.flatMap(p => [p.mean, p.hi, p.lo, p.x]).filter(v => v != null && isFinite(v));
  const hi = Math.max(1, ...vals) * 1.08, lo = Math.min(0, ...vals);
  const Y = v => T + (hi - v) / (hi - lo) * (H - T - B);
  const n = v => v.toFixed(1);
  // consecutive points of one kind: recorded runs (step lines, areas) and rebuilt runs (a dashed straight line)
  const runs = [];
  for (const p of pts) { const r = !!p.r, c = runs[runs.length - 1]; if (c && c.r === r) c.p.push(p); else runs.push({ r, p: [p] }); }
  const endOf = (run, i) => { const nx = runs[runs.indexOf(run) + 1]; return i + 1 < run.p.length ? run.p[i + 1].t : nx ? nx.p[0].t : t1; };
  let areas = '', lines = '', espn = '', band = '';
  for (const run of runs) {
    if (run.r) {
      const d = run.p.map((p, i) => `${i ? 'L' : 'M'}${n(X(p.t))},${n(Y(p.mean))}`).join('');
      const nx = runs[runs.indexOf(run) + 1], lastP = run.p[run.p.length - 1];
      lines += `<path d="${d}${nx ? `L${n(X(nx.p[0].t))},${n(Y(lastP.mean))}` : ''}" fill="none" stroke="var(--mkt)" stroke-width="2" stroke-dasharray="5 4" opacity=".85"/>`;
      continue;
    }
    const st = run.p.map(stack);
    const step = f => run.p.map((p, i) => `${i ? 'L' : 'M'}${n(X(p.t))},${n(Y(f(p, i)))}L${n(X(endOf(run, i)))},${n(Y(f(p, i)))}`).join('');
    const back = f => run.p.map((p, i) => [p, i]).reverse().map(([p, i]) => `L${n(X(endOf(run, i)))},${n(Y(f(p, i)))}L${n(X(p.t))},${n(Y(f(p, i)))}`).join('');
    const area = (top, bot, col, op) => `<path d="${step(top)}${back(bot)}Z" fill="${col}" opacity="${op}"/>`;
    areas += area((p, i) => st[i].a, () => 0, COL.a, 0.55) + area((p, i) => st[i].m, (p, i) => st[i].a, COL.m, 0.42) + area((p, i) => st[i].e, (p, i) => st[i].m, COL.e, 0.4);
    lines += `<path d="${step(p => p.mean)}" fill="none" stroke="var(--mkt)" stroke-width="2.2"/>`;
    if (run.p.some(p => p.lo != null && p.hi != null && p.hi > p.lo)) band += `<path d="${step(p => p.hi ?? p.mean)}" fill="none" stroke="var(--mkt)" stroke-width="1" stroke-dasharray="1 4" opacity=".8"/><path d="${step(p => p.lo ?? p.mean)}" fill="none" stroke="var(--mkt)" stroke-width="1" stroke-dasharray="1 4" opacity=".8"/>`;
    if (run.p.some(p => p.x != null)) espn += `<path d="${step(p => p.x ?? p.mean)}" fill="none" stroke="var(--tx)" stroke-width="1.5" stroke-dasharray="4 3" opacity=".75"/>`;
  }
  // y axis: 0, the middle and the top, on the right; kickoff and the quarters as vertical marks
  const yt = [0, hi / 2 / 1.08, hi / 1.08].map(v => `<line x1="${L}" x2="${W - R}" y1="${n(Y(v))}" y2="${n(Y(v))}" stroke="var(--grid)" stroke-width="1"/><text x="${W - R + 6}" y="${n(Y(v) + 4)}" fill="var(--axis)" font-size="12">${f1(v)}</text>`).join('');
  let marks = '';
  if (inGame) marks += `<line x1="${n(X(kick))}" x2="${n(X(kick))}" y1="${T}" y2="${H - B}" stroke="var(--axis2)" stroke-width="1" stroke-dasharray="3 3"/><text x="${n(X(kick))}" y="${H - 8}" fill="var(--axis)" font-size="12" text-anchor="middle">Kickoff ${esc(tm(kick))}</text>`;
  if (!inGame && split != null) marks += `<line x1="${n(X(split))}" x2="${n(X(split))}" y1="${T}" y2="${H - B}" stroke="var(--grid)" stroke-width="1"/><text x="${n(X(split))}" y="${H - 8}" fill="var(--axis)" font-size="12" text-anchor="middle">${esc(tm(split))}</text>`;
  for (const [f, lab] of [[0.25, 'Q2'], [0.5, 'Half'], [0.75, 'Q4']]) {
    const p = pts.find(q => !q.r && q.s === 1 && q.f >= f);
    const before = pts.filter(q => !q.r && q.s === 1 && q.f < f).pop();
    if (p && before && p.t - before.t < 6 * 60000) marks += `<line x1="${n(X(p.t))}" x2="${n(X(p.t))}" y1="${T}" y2="${H - B}" stroke="var(--grid)" stroke-width="1"/><text x="${n(X(p.t))}" y="${H - 8}" fill="var(--axis)" font-size="12" text-anchor="middle">${lab}</text>`;
  }
  const leftLab = `<text x="${L}" y="${H - 8}" fill="var(--axis)" font-size="12">${esc(inGame || (kick != null && t1 - t0 > 20 * 3600000) ? dayTm(t0) : tm(t0))}</text>`;
  const rightLab = `<text x="${W - R}" y="${H - 8}" fill="var(--axis)" font-size="12" text-anchor="end">${state === 'FINAL' ? 'Final' : state === 'LIVE' ? 'Now' : esc(tm(t1))}</text>`;
  // hover: one invisible column per point with the numbers of that moment
  const hov = pts.map((p, i) => {
    const x0 = X(p.t), x1 = X(i + 1 < pts.length ? pts[i + 1].t : t1), when = p.s === 2 ? 'Final' : `${dayTm(p.t)}${p.s === 1 ? ` · ${Math.round((p.f || 0) * 100)}% played` : ''}`;
    const txt = p.r ? `${when}\nMarket projection ${f1(p.mean)} (rebuilt from Kalshi's price history${p.s === 1 ? ', an estimate' : ''})`
      : p.s === 2 ? `Final: ${f1(p.mean)} points` : `${when}\nMarket projection ${f1(p.mean)}${p.lo != null ? ` (likely range ${f1(p.lo)} to ${f1(p.hi)})` : ''}\nScored ${f1(p.a)} · markets to come ${sgn(p.m)} · ESPN to come ${sgn(p.e)}${p.x != null ? `\nESPN-based projection ${f1(p.x)}` : ''}`;
    return `<rect x="${n(x0)}" y="${T}" width="${n(Math.max(1, x1 - x0))}" height="${H - T - B}" fill="transparent"><title>${esc(txt)}</title></rect>`;
  }).join('');
  return `<svg class="pj-svg" viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Market projection over time, from ${f1(pts[0].mean)} to ${f1(last.mean)} points">${yt}${areas}${band}${espn}${lines}${marks}${leftLab}${rightLab}${hov}</svg>`;
}

/**
 * The card. p: a snapshot player; done: redraws the caller when the series arrives; t: the snapshot's time. Returns '' when there is nothing to show
 * (no market projection now and no recorded history).
 */
export function projCard(p, done, t) {
  if (!p || p.id == null || p.pos === 'K' || p.pos === 'D/ST' || !p.g) return '';
  const v = load(p.id, done, p.g.state === 'LIVE'), now = t || Date.now();
  let pts = v && Array.isArray(v.pts) ? v.pts.slice() : [];
  const lp = livePoint(p, now), last = pts[pts.length - 1];
  if (lp && (!last || (last.s !== 2 && lp.t > last.t))) pts.push(lp);
  if (!pts.length) return '';
  const state = p.g.state, kick = v && v.kick != null ? v.kick : (p.g.kickTs != null ? p.g.kickTs : null);
  const first = pts[0], end = pts[pts.length - 1], d = end.mean - first.mean, hasReb = pts.some(q => q.r), hasRec = pts.some(q => !q.r && q.s !== 2);
  const sub = pts.length > 1 ? `${state === 'FINAL' ? 'finished' : 'now'} <b class="${state === 'FINAL' ? '' : 'cmk'}">${f1(end.mean)}</b> · ${d ? `${d > 0 ? '▲' : '▼'} ${f1(Math.abs(d))} since ${esc(dayTm(first.t))}` : `unchanged since ${esc(dayTm(first.t))}`}` : 'starts when prices move';
  const legend = `<div class="pj-leg sm mut">${hasRec ? `${pts.some(q => q.a > 0) ? `<span><i class="pj-dot" style="background:${COL.a}"></i>scored</span>` : ''}<span><i class="pj-dot" style="background:${COL.m}"></i>markets, still to come</span><span><i class="pj-dot" style="background:${COL.e}"></i>ESPN, still to come</span>` : ''}<span class="cmk">━ market projection</span>${hasRec ? '<span class="cmk">┈ likely range</span><span>┅ ESPN-based projection</span>' : ''}${hasReb ? `<span title="For the time the app was not open, the same ladders are priced again from Kalshi's own price history. Before kickoff that uses ESPN's projection as it is now; during a game it is an estimate, because the app does not know what the player had scored at that minute.">╌ rebuilt from Kalshi's price history${pts.some(q => q.r && q.s === 1) ? ' (an estimate during the game)' : ''}</span>` : ''}</div>`;
  return `<div class="card pj"><div class="h"><span>${state === 'PRE' ? 'Leading up to kickoff' : 'Through the game'}</span><span class="sm hsub">${sub}</span></div>
    ${state === 'FINAL' ? '' : madeOf(p)}
    ${pts.length > 1 ? chart(thin(pts, MAX_DRAW), kick, state, now) + legend : '<div class="dim sm nodata">The line starts when prices move.</div>'}</div>`;
}

// The latest change of the projection among the recorded points and the live number: "▲ 1.2 last move" in the Projections hero.
export function lastMove(p) {
  const c = cache[p.id], pts = c && c.v ? c.v.pts.filter(q => !q.r) : [], cur = p.mkt ? p.mkt.mean : null;
  if (cur == null) return 0;
  for (let i = pts.length - 1; i >= 0; i--) if (pts[i].mean !== cur) return Math.round((cur - pts[i].mean) * 10) / 10;
  return 0;
}
// The biggest moves of the recorded series, newest first: [{ t, d, why: 'scored' | 'prices' | 'kickoff', s, f }] (pure).
export function moves(pts, n = 5) {
  const out = [];
  let prev = null;
  for (const q of pts || []) {
    if (q.r || q.s === 2) { if (q.r) prev = null; continue; }
    if (prev) {
      const d = Math.round((q.mean - prev.mean) * 10) / 10, da = (q.a || 0) - (prev.a || 0);
      if (Math.abs(d) >= 0.5) out.push({ t: q.t, d, s: q.s, f: q.f, why: Math.abs(da) >= 0.5 && Math.sign(da) === Math.sign(d) ? 'scored' : q.s !== prev.s ? 'kickoff' : 'prices', da: Math.round(da * 10) / 10 });
    }
    prev = q;
  }
  return out.sort((x, y) => Math.abs(y.d) - Math.abs(x.d)).slice(0, n).sort((x, y) => y.t - x.t);
}
const WHY = { scored: 'he scored', prices: 'prices moved', kickoff: 'at kickoff' };
export function movesCard(p) {
  const c = cache[p.id], ms = moves(c && c.v ? c.v.pts : []);
  return `<div class="card"><div class="h"><span>Biggest moves</span><span class="sm hsub">while the app was open</span></div>${ms.length ? `<table class="sm pj-mv"><tbody>${ms.map(x => `<tr><td class="mut">${esc(dayTm(x.t))}${x.s === 1 ? ` <span class="dim">${Math.round((x.f || 0) * 100)}% played</span>` : ''}</td><td class="r"><b class="${x.d > 0 ? 'up' : 'dn'}">${x.d > 0 ? '▲' : '▼'} ${f1(Math.abs(x.d))}</b></td><td class="mut">${x.why === 'scored' ? `he scored ${f1(x.da)}` : WHY[x.why]}</td></tr>`).join('')}</tbody></table>` : '<div class="dim sm nodata">No move of half a point or more yet.</div>'}</div>`;
}
