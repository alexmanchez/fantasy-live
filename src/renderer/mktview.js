/* Projections tab (view #vMarket, tab button #nMarket): how each market-implied fantasy projection is built, live.
   Publishes window.mktView = { render, select }, which state.js (setView) and main.js (the player click handler) call.
   The numbers come from p.mkt.det, computed by mktproj.js in the main process on every tick. */

import { setH, $, esc, f1, RB, pct, isDelayed, delayedH, logOnce, clockQ } from './core.js';
import { espnOwn } from './wx.js';
import { S, view } from './state.js';
import { allPlayers } from './players.js';
import { emptyMsg } from './onboarding.js';
import { fairOf, chanceTxt, isSleeper, itemLabel, SLEEPER_LBL, SLEEPER_TIP, skipLine } from './markets.js';
import { termH, tableH } from './pop.js';
import { disChip, disLine, disOrder, accH, DIS_TIP } from './dis.js';
import { groupSkips } from './boards.js';

const PVH = `<div class="pv-h"><h1>Projections</h1><span class="mut">Betting-market point forecasts for the players in this matchup.</span></div>`;
const BAND = 'likely range', BAND_TIP = 'P10–P90: the 10th to 90th percentile. 80% of simulated outcomes fall in this range';

let selMkt = null, mktMath = false, mktHow = false;

const mktH = {}; // pid -> [{t, mean, floor, ceil, espn}] recorded while the app is open

function recordMkt(d) {
  if (!d || !d.me) return;
  for (const s of [d.me, d.op]) for (const p of [...(s.S || []), ...(s.bn || [])]) {
    if (!p.mkt) continue;
    const a = mktH[p.id] || (mktH[p.id] = []);
    const last = a[a.length - 1];
    const pt = { t: d.t, mean: p.mkt.mean, floor: p.mkt.floor, ceil: p.mkt.ceil, espn: espnOwn(p) };
    if (last && last.mean === pt.mean && last.floor === pt.floor && last.ceil === pt.ceil) { last.t2 = d.t; continue; }
    a.push(pt);
    if (a.length > 2000) a.shift();
  }
}

const pctS = pct;
const LIVE_TIP = 'Fantasy Live\'s projection, not ESPN\'s number: points so far plus ESPN\'s projection for the share of the game left (weather included). ESPN publishes no live projection per player.';
const sgn = x => { const r = Math.round(x * 10) / 10; return (r > 0 ? '+' : r < 0 ? '−' : '') + f1(Math.abs(r)); };   // TB-13: a true minus sign

function mktHist(det, mean, espn, avg, elab = 'ESPN') {
  const W = 560, H = 160, P = 22, { lo, step, bins } = det.hist, max = Math.max(...bins) || 1;
  const X = v => P + Math.min(1, Math.max(0, (v - lo) / (step * bins.length))) * (W - 2 * P); // markers outside the range pin to the edge
  const bw = (W - 2 * P) / bins.length;
  const bars = bins.map((c, i) => {
    const x0 = lo + i * step, h = (c / max) * (H - 40);
    return `<rect x="${(P + i * bw + 1).toFixed(1)}" y="${(H - 22 - h).toFixed(1)}" width="${(bw - 2).toFixed(1)}" height="${h.toFixed(1)}" rx="2" fill="var(--mkt)" opacity="${x0 + step < det.floor || x0 > det.ceil ? 0.35 : 0.85}"><title>${f1(x0)}–${f1(x0 + step)} pts: ${(c / det.sims * 100).toFixed(1)}% of sims</title></rect>`;
  }).join('');
  // marker lines only; values go in a legend row on top so labels never cross other lines
  const mark = (v, col, dash) => v == null ? '' : `<line x1="${X(v)}" x2="${X(v)}" y1="22" y2="${H - 22}" stroke="${col}" stroke-width="2" stroke-dasharray="${dash}"/>`;
  const leg = [[mean, 'var(--mkt)', 'mkt', ''], [espn, 'var(--mut)', elab, '4 3'], [avg, 'var(--tx2)', 'season avg', '2 3']].filter(x => x[0] != null);
  let lx = P;
  const legend = leg.map(([v, col, lab, dash]) => { const t = `<line x1="${lx}" x2="${lx + 16}" y1="9" y2="9" stroke="${col}" stroke-width="2" stroke-dasharray="${dash}"/><text x="${lx + 21}" y="13" fill="${col}" font-size="11">${lab} ${f1(v)}</text>`; lx += 34 + (lab.length + 5) * 6.2; return t; }).join('');
  const ticks = [0, 0.25, 0.5, 0.75, 1].map(f => { const v = lo + f * step * bins.length; return `<text x="${X(v)}" y="${H - 6}" fill="var(--dim)" font-size="12" text-anchor="middle">${f1(v)}</text>`; }).join('');
  return `<svg class="mvc" viewBox="0 0 ${W} ${H}" width="100%" style="display:block">${bars}${legend}${mark(avg, 'var(--tx2)', '2 3')}${mark(espn, 'var(--mut)', '4 3')}${mark(mean, 'var(--mkt)', '')}${ticks}</svg>`;
}

function mktLineChart(h, avg) {
  const W = 560, H = 150, P = 26;
  if (!h || h.length < 2) return `<div class="dim sm nodata">Starts when prices move.</div>`;
  const t0 = h[0].t, t1 = Math.max(S.t || 0, h[h.length - 1].t2 || h[h.length - 1].t, t0 + 1);
  const vals = h.flatMap(p => [p.floor, p.ceil, p.espn]).concat(avg != null ? [avg] : []).filter(v => v != null);
  const lo = Math.floor(Math.min(...vals) - 1), hi = Math.ceil(Math.max(...vals) + 1);
  const X = t => P + (t - t0) / (t1 - t0) * (W - 2 * P), Y = v => 10 + (hi - v) / (hi - lo) * (H - 34);
  const step = k => h.map((p, i) => `${i ? 'L' : 'M'}${X(p.t).toFixed(1)},${Y(p[k]).toFixed(1)}` + (h[i + 1] ? `L${X(h[i + 1].t).toFixed(1)},${Y(p[k]).toFixed(1)}` : `L${X(t1).toFixed(1)},${Y(p[k]).toFixed(1)}`)).join('');
  const band = h.map((p, i) => `${i ? 'L' : 'M'}${X(p.t).toFixed(1)},${Y(p.ceil).toFixed(1)}L${X(h[i + 1] ? h[i + 1].t : t1).toFixed(1)},${Y(p.ceil).toFixed(1)}`).join('') +
    h.slice().reverse().map((p, i, r) => `L${X(i ? r[i - 1].t : t1).toFixed(1)},${Y(p.floor).toFixed(1)}L${X(p.t).toFixed(1)},${Y(p.floor).toFixed(1)}`).join('') + 'Z';
  const tm = t => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const yt = [lo, (lo + hi) / 2, hi].map(v => `<text x="${W - 2}" y="${Y(v) + 3}" fill="var(--dim)" font-size="12" text-anchor="end">${f1(v)}</text>`).join('');
  return `<svg class="mvc" viewBox="0 0 ${W} ${H}" width="100%" style="display:block"><path d="${band}" fill="var(--mkt-bg)"/><path d="${step('espn')}" fill="none" stroke="var(--mut)" stroke-width="1.5" stroke-dasharray="4 3"/><path d="${step('mean')}" fill="none" stroke="var(--mkt)" stroke-width="2"/>${avg != null ? `<line x1="${P}" x2="${W - P}" y1="${Y(avg).toFixed(1)}" y2="${Y(avg).toFixed(1)}" stroke="var(--tx2)" stroke-width="1.5" stroke-dasharray="2 3"/>` : ''}${yt}
    <text x="${P}" y="${H - 6}" fill="var(--dim)" font-size="12">${tm(t0)}</text><text x="${W - P}" y="${H - 6}" fill="var(--dim)" font-size="12" text-anchor="end">${tm(t1)}</text></svg>
    <div class="sm mut" style="display:flex;gap:14px;margin-top:4px"><span class="cmk">━ market</span><span title="ESPN's projection before kickoff; once the game is on, Fantasy Live's projection (points so far plus ESPN's for the time left)">┅ ESPN, then proj once live</span>${avg != null ? `<span class="tx2">┄ season avg ${f1(avg)}</span>` : ''}<span><span style="display:inline-block;width:10px;height:10px;background:var(--mkt-bg);vertical-align:-1px"></span> likely range</span></div>`;
}

function mktLadder(s) {
  const bar = (v, col) => `<span style="display:inline-block;width:60px;height:6px;border-radius:3px;background:var(--line);vertical-align:middle;margin-left:6px;overflow:hidden"><i style="display:block;height:100%;width:${Math.round((v || 0) * 100)}%;background:${col}"></i></span>`;
  return `<div class="card" style="padding:12px 14px"><div class="h"><span>${esc(s.label)}</span><span class="sm hsub">${s.cur ? `now <b style="color:var(--tx)">${s.cur}</b> · ` : ''}expected <b style="color:var(--tx)">${s.exp}</b></span></div>
    <table style="width:100%;border-collapse:collapse" class="sm"><thead><tr class="mut"><th style="text-align:left;font-weight:500">Line</th><th style="text-align:right;font-weight:500" title="Fair price from the market: the bid/ask midpoint, or the last trade where nobody quotes both sides">Market</th><th style="text-align:right;font-weight:500">Cleaned</th><th style="text-align:right;font-weight:500">Model</th></tr></thead><tbody>
    ${s.rungs.map(r => `<tr style="border-top:1px solid var(--line)"><td style="padding:4px 0"><b>${esc(r.line)}</b></td><td style="text-align:right" title="${esc(r.src === 'mid' ? 'midpoint of bid and ask' : r.src === 'mid (wide)' ? 'midpoint of a wide bid/ask spread: less reliable' : r.src === 'last' ? 'last trade (no two-sided quote)' : r.src === 'ask' ? 'best ask; no bid right now' : r.src === 'bid' ? 'best bid; no ask right now' : r.src)}">${r.venue === 'Polymarket' ? '<span class="chip">Poly</span> ' : ''}${pctS(r.raw)} <span class="${/^(last|ask|bid)/.test(r.src) ? 'mtag' : 'dim'}">${esc(r.src)}</span></td><td style="text-align:right">${pctS(r.fair)}</td><td style="text-align:right">${pctS(r.model)}${bar(r.model, 'var(--mkt)')}</td></tr>`).join('')}
    </tbody></table></div>`;
}

// P10-P90 range bar with its markers; the value labels sit in as many rows as needed so that close values never overprint.
const LBL_W = 560;   // narrowest width the labels are laid out for; a wider card only gives them more room
function mktBand(m, espn, avg, pc, tr, elab = 'ESPN') {
  const sc = Math.max(m.ceil, espn || 0, avg || 0, m.mean) * 1.08 || 1;
  const items = [{ v: m.p10 ?? m.floor, txt: `P10 ${f1(m.p10 ?? m.floor)}`, cls: 'sm', col: 'var(--mkt)' }, { v: m.p90 ?? m.ceil, txt: `P90 ${f1(m.p90 ?? m.ceil)}`, cls: 'sm', col: 'var(--mkt)' }];
  if (espn != null) items.push({ v: espn, txt: `${elab} ${f1(espn)}`, cls: 'sm mut', col: 'var(--mut)' });
  if (avg != null) items.push({ v: avg, txt: `season avg ${f1(avg)}`, cls: 'sm tx2', col: 'var(--tx2)' });
  items.sort((a, b) => a.v - b.v);
  const rows = [];   // right edge (px, at the narrowest width) of the last label placed in each row
  for (const it of items) {
    const w = it.txt.length * 6.4 + 10, x = Math.min(LBL_W - w / 2, Math.max(w / 2, it.v / sc * LBL_W)), l = x - w / 2;
    let r = rows.findIndex(e => e + 4 <= l);
    if (r < 0) { r = rows.length; rows.push(-1e9); }
    rows[r] = l + w; it.row = r; it.x = x / LBL_W;
  }
  return `<div class="mband" style="position:relative;height:${18 + rows.length * 16}px">
      <div title="${BAND_TIP}" style="position:absolute;top:4px;height:6px;left:${pc(m.p10 ?? m.floor)};width:${pc((m.p90 ?? m.ceil) - (m.p10 ?? m.floor))};background:var(--mkt-bg);border:1px solid var(--mkt);border-radius:3px;${tr}"></div>
      <div style="position:absolute;top:0;height:14px;left:${pc(m.mean)};width:2px;background:var(--mkt);${tr}"></div>
      ${espn != null ? `<div title="${esc(elab)}" style="position:absolute;top:0;height:14px;left:${pc(espn)};width:0;border-left:2px dashed var(--mut);${tr}"></div>` : ''}
      ${avg != null ? `<div title="Season average" style="position:absolute;top:0;height:14px;left:${pc(avg)};width:0;border-left:2px dotted var(--tx2);${tr}"></div>` : ''}
      ${items.map(it => `<div style="position:absolute;top:14px;left:${pc(it.v)};height:${it.row * 16}px;border-left:1px solid ${it.col};opacity:.45;${it.row ? '' : 'display:none;'}${tr}"></div><div class="${it.cls} mlab" data-v="${it.v}" style="position:absolute;top:${14 + it.row * 16}px;left:${(it.x * 100).toFixed(2)}%;transform:translateX(-50%);white-space:nowrap;${tr}">${esc(it.txt)}</div>`).join('')}
    </div>`;
}

// The projection as a live equation: scored so far + each stat's expected remaining points = total.
// Bars share one scale with the P10–P90 band and the ESPN marker; widths animate as prices move.
const EQC = ['var(--mkt)', 'var(--s2)', 'var(--s3)', 'var(--s4)', 'var(--s5)', 'var(--s6)'];
function mktEquation(p, m, d, espn, avg) {
  const live = p.g.state === 'LIVE';
  const terms = [];
  if (p.act > 0) terms.push({ k: 'act', lab: 'Scored', sub: live ? 'so far' : '', v: p.act, col: 'var(--up-mark)' });
  d.stats.forEach((s, i) => {
    const done = (s.cur || 0) * s.unit, v = Math.max(0, s.pts - done), rem = Math.max(0, s.exp - (s.cur || 0));
    terms.push({ k: s.key, lab: s.label, sub: `${s.kind === 'cont' ? Math.round(rem) : rem.toFixed(s.key === 'td' ? 2 : 1)} ${live ? 'more ' : ''}× ${s.unit}`, v, col: EQC[i % EQC.length] });
  });
  const other = d.rest.proj * d.rest.frac;
  // can be negative: interceptions and lost fumbles are in here
  if (Math.abs(other) > 0.05) terms.push({ k: 'other', lab: 'Other', sub: other < 0 ? 'ESPN, incl. turnovers' : 'ESPN', v: other, col: 'var(--mut)' });
  const h = mktH[p.id] || [], prev = h.length > 1 ? h[h.length - 2].mean : null, dl = prev != null ? m.mean - prev : 0;
  const scale = Math.max(m.ceil, espn || 0, avg || 0, m.mean) * 1.08 || 1, pc = v => (v / scale * 100).toFixed(2) + '%';
  const tr = 'transition:width .6s ease,left .6s ease';
  let x = 0;
  const segs = terms.filter(t => t.v > 0).map(t => { const seg = `<div title="${esc(t.lab)}: ${f1(t.v)}" style="position:absolute;top:0;bottom:0;left:${pc(x)};width:${pc(t.v)};background:${t.col};${tr};border-right:2px solid var(--card)"></div>`; x += t.v; return seg; }).join('');
  const eq = terms.map((t, i) => `${i ? `<span class="mk-op">${t.v < 0 ? '−' : '+'}</span>` : ''}<span class="mk-t" title="${esc(t.sub)}"><b class="pts" style="color:${t.col}">${f1(i ? Math.abs(t.v) : t.v)}</b> <span class="sm">${esc(t.lab)}</span>${t.sub ? ` <span class="sm dim">${esc(t.sub)}</span>` : ''}</span>`).join('');
  // T9: one card. The answer on the left, how it adds up as its sub-line, the stacked bar with the P10 / ESPN / season-average marks
  // across the full width (the caller places these pieces in the hero card)
  return {
    dl,
    eq: `<div class="mk-eq" aria-label="${esc(live ? 'Points scored plus the market-implied rest of the game' : 'Each stat: market-expected amount times your league points')}">${eq}<span class="mk-op">=</span><b class="pts cmk">${f1(m.mean)}</b></div>`,
    bars: `<div class="mk-stack" style="position:relative;height:18px;margin:14px 0 4px;background:var(--line);border-radius:4px;overflow:hidden">${segs}</div>${mktBand(m, espn, avg, pc, tr, live ? 'Proj' : 'ESPN')}`
  };
}

// Which stats came from the markets and which stayed with ESPN.
function mktCoverage(m, d) {
  const cv = m.coverage;
  if (!Array.isArray(cv) || !cv.length) return '';
  const n = l => { const st = ((d && d.stats) || []).find(x => x.label === l); return st && fin(st.n) ? ` (${st.n})` : ''; };
  const mk = cv.filter(c => c.src === 'market').map(c => c.label + n(c.label)), es = cv.filter(c => c.src !== 'market').map(c => c.label);
  const why = cv.filter(c => c.src !== 'market' && c.reason).map(c => `${c.label}: ${c.reason}`).join('; ');
  return `<div class="sm mut mcov"${why ? ` title="${esc(why)}"` : ''}>From markets: <b>${esc(mk.join(', ') || 'nothing')}</b> <span class="dim">(price points per stat)</span> · From ESPN: <b>${esc(es.join(', ') || 'nothing')}</b></div>`;
}
const fin = x => typeof x === 'number' && isFinite(x);
// "thin: 2 price points": the quality of a projection and the fewest price points (informative rungs) behind any of its stats
function qualityH(m) {
  const ns = ((m.det && m.det.stats) || []).map(s => s.n).filter(fin), lo = ns.length ? Math.min(...ns) : null, thin = m.quality === 'thin';
  if (!thin && lo == null) return '';
  const each = ((m.det && m.det.stats) || []).filter(s => fin(s.n)).map(s => `${s.label}: ${s.n}`).join(', ');
  // a projection priced on touchdowns only (or mostly resting on ESPN's remainder) says so, not just "thin"
  const mostlyEspn = m.tdOnly || (m.mktShare != null && m.mktShare < 0.5);
  const why = m.tdOnly ? 'Only touchdown prices: yards and catches are ESPN\'s projection, so most of this number is not from the market. ' : mostlyEspn ? 'The market prices under half of the points still to come; the rest is ESPN\'s projection. ' : thin ? 'Few or wide market prices behind this projection. ' : '';
  return ` <span class="mtag${thin || mostlyEspn ? ' thin' : ''}" title="${esc(`${why}Price points per stat: ${each}${m.tdOnly ? '. Touchdown prices only.' : mostlyEspn ? '. Mostly ESPN.' : ''}`)}">${thin || mostlyEspn ? 'thin market' : 'good market'}</span>`;
}

// Kalshi's own fantasy-points line (KXNFLFFPTS) as a cross-check. Different scoring (Sleeper full PPR), so not blended in.
function mktFfCheck(p) {
  const it = ((S.propsById || {})[p.id] || []).find(i => isSleeper(i) || i.ser === 'KXNFLFFPTS');
  if (!it) return '';
  // Sleeper scoring is not this league's, so there is no model comparison here: only what Kalshi itself prices.
  const rows = it.ladder.filter(r => r.strike != null && r.status === 'active' && fairOf(r).p != null && r.bid != null && r.bid >= 0.05).map(r => `<span>Over <b>${f1(r.strike)}</b>: Kalshi <b>${chanceTxt(r)}</b> <span class="dim">(bid ${Math.round(r.bid * 100)}¢ / ask ${r.ask != null ? Math.round(r.ask * 100) + '¢' : '–'})</span></span>`);
  if (!rows.length) return `<div class="card sm mut">Kalshi lists a fantasy-points line for ${esc(p.n)}, but nobody is bidding on it right now.</div>`;
  return `<div class="card sm"><div class="h"><span title="${esc(SLEEPER_TIP)}">${SLEEPER_LBL}</span><span class="sm hsub">${esc(SLEEPER_TIP)}; not used in the projection or compared with it</span></div><div style="display:flex;gap:18px;flex-wrap:wrap">${rows.join('')}</div></div>`;
}

const avgs = {}, logs = {}, bioC = {}; // per player: season avg, full game log, ESPN bio
const fails = {}; // `g<id>` / `b<id>` -> { t, loading }: a failed lookup is tried again later, at most once every 15 s
const RETRY_MS = 15000;
const canTry = k => { const x = fails[k]; return !x || (!x.loading && (!x.t || Date.now() - x.t >= RETRY_MS)); };
function seasonAvg(p) {
  if (p.id <= 0) return null;
  const k = 'g' + p.id;
  if (!(p.id in avgs) || (avgs[p.id] === null && fails[k] && fails[k].t && canTry(k))) {
    if (!(p.id in avgs)) avgs[p.id] = null;
    fails[k] = { loading: true };
    const fail = () => { fails[k] = { t: Date.now() }; if (view === 'market') safeRender(); };
    window.fl.gamelog(p.id).then(g => {
      if (!g || g.error) return fail();
      fails[k] = null;
      logs[p.id] = g;
      const played = (g.rows || []).filter(r => r.played && r.fpts != null);
      const v = g.avg != null ? g.avg : played.length ? played.reduce((a, r) => a + r.fpts, 0) / played.length : null;
      avgs[p.id] = v != null ? { v, n: played.length } : null;
      if (view === 'market') safeRender();
    }, fail);
  }
  // TB-07: from completed games only. While his game is on, this week's partial points are not a played game (ESPN's own average counts them).
  const g = logs[p.id];
  if (g && avgs[p.id]) { const done = doneRows(p, g.rows || []).filter(r => r.played && r.fpts != null); return done.length ? { v: done.reduce((a, r) => a + r.fpts, 0) / done.length, n: done.length } : null; }
  return avgs[p.id];
}
// The game-log rows of completed weeks: weeks before this one, and this week's only once his game is final.
const doneRows = (p, rows) => { const wk = S.week || 99; return rows.filter(r => r.wk < wk || (r.wk === wk && r.played && p.g && p.g.state === 'FINAL')); };
function bioOf(p) {
  if (p.id <= 0) return null;
  const k = 'b' + p.id;
  if (!(p.id in bioC) || (bioC[p.id] === null && fails[k] && fails[k].t && canTry(k))) {
    bioC[p.id] = null; fails[k] = { loading: true };
    const fail = () => { fails[k] = { t: Date.now() }; };
    window.fl.player(p.id).then(b => { if (!b || b.error) return fail(); fails[k] = null; bioC[p.id] = b; if (view === 'market') safeRender(); }, fail);
  }
  return bioC[p.id];
}

// Points per game this season (league scoring) with the season average, last-3 form and this week's market projection.
function mktLogChart(rows, avg, m, wk) {
  const W = 560, H = 150, P = 24, games = rows;   // completed weeks only (doneRows): this week is the market band
  const maxV = Math.max(m.ceil, ...games.map(r => r.fpts || 0), avg || 0, 1) * 1.1;
  const n = games.length + 1, bw = (W - 2 * P) / n, Y = v => H - 20 - v / maxV * (H - 34);
  const bars = games.map((r, i) => {
    const x = P + i * bw;
    if (!r.played) return `<text x="${x + bw / 2}" y="${H - 24}" fill="var(--dim)" font-size="11" text-anchor="middle">${r.opp === 'BYE' ? 'bye' : 'dnp'}</text><text x="${x + bw / 2}" y="${H - 6}" fill="var(--dim)" font-size="11" text-anchor="middle">${esc(r.wk)}</text>`;
    const v = r.fpts || 0, col = avg != null && v >= avg ? 'var(--up-mark)' : 'var(--dn)';
    return `<rect x="${(x + 2).toFixed(1)}" y="${Y(v).toFixed(1)}" width="${(bw - 4).toFixed(1)}" height="${(H - 20 - Y(v)).toFixed(1)}" rx="2" fill="${col}" opacity=".8"><title>Wk ${esc(r.wk)} ${esc(r.opp)}: ${f1(v)} pts${r.proj != null ? ` (ESPN ${f1(r.proj)})` : ''}</title></rect>
      ${r.proj != null ? `<line x1="${(x + 2).toFixed(1)}" x2="${(x + bw - 2).toFixed(1)}" y1="${Y(r.proj).toFixed(1)}" y2="${Y(r.proj).toFixed(1)}" stroke="var(--tx)" stroke-width="1.5" opacity=".55"/>` : ''}
      <text x="${x + bw / 2}" y="${H - 6}" fill="var(--dim)" font-size="11" text-anchor="middle">${esc(r.wk)}</text>`;
  }).join('');
  const x = P + games.length * bw;
  const now = `<rect x="${(x + 2).toFixed(1)}" y="${Y(m.ceil).toFixed(1)}" width="${(bw - 4).toFixed(1)}" height="${(Y(m.floor) - Y(m.ceil)).toFixed(1)}" rx="2" fill="var(--mkt-bg)" stroke="var(--mkt)" stroke-dasharray="3 2"><title>This week: market ${f1(m.mean)} (P10 ${f1(m.floor)}, P90 ${f1(m.ceil)})</title></rect>
    <line x1="${(x + 2).toFixed(1)}" x2="${(x + bw - 2).toFixed(1)}" y1="${Y(m.mean).toFixed(1)}" y2="${Y(m.mean).toFixed(1)}" stroke="var(--mkt)" stroke-width="2.5"/><text x="${x + bw / 2}" y="${H - 6}" fill="var(--mkt)" font-size="11" text-anchor="middle">${wk}</text>`;
  const avgL = avg != null ? `<line x1="${P}" x2="${W - P}" y1="${Y(avg).toFixed(1)}" y2="${Y(avg).toFixed(1)}" stroke="var(--tx2)" stroke-width="1.5" stroke-dasharray="2 3"/><text x="${W - P + 2}" y="${Y(avg) + 3}" fill="var(--tx2)" font-size="12">${f1(avg)}</text>` : '';
  return `<svg class="mvc" viewBox="0 0 ${W + 10} ${H}" width="100%" style="display:block">${bars}${now}${avgL}</svg>
    <div class="sm mut" style="display:flex;gap:14px;flex-wrap:wrap;margin-top:4px"><span><span class="upm">■</span>/<span class="dn">■</span> above / below season avg</span><span>─ ESPN that week</span><span class="tx2">┄ season avg</span><span class="cmk">▭ this week: market likely range, line = projection</span></div>`;
}

function mktPlayerInfo(p, m, av) {
  const g = logs[p.id], b = bioOf(p) || {}, wk = S.week || 99;
  const rows = doneRows(p, (g && g.rows) || []);
  const played = rows.filter(r => r.played && r.fpts != null);
  const last3 = played.slice(-3), l3 = last3.length ? last3.reduce((a, r) => a + r.fpts, 0) / last3.length : null;
  const beat = played.filter(r => r.fpts >= m.mean).length;
  const hi = played.length ? Math.max(...played.map(r => r.fpts)) : null, lo = played.length ? Math.min(...played.map(r => r.fpts)) : null;
  const touches = r => (r.car || 0) + (r.tgt != null ? r.tgt : (r.rec || 0));
  const tAvg = played.length ? played.reduce((a, r) => a + touches(r), 0) / played.length : null, tL3 = last3.length ? last3.reduce((a, r) => a + touches(r), 0) / last3.length : null;
  const pos = (g && g.pos) || p.pos;
  const cols = pos === 'QB' ? [['C/A', r => r.att != null ? `${r.cmp ?? 0}/${r.att}` : null], ['Pass yds', r => r.passYds], ['Pass TD', r => r.passTd], ['INT', r => r.int], ['Car', r => r.car], ['Rush yds', r => r.rushYds], ['Rush TD', r => r.rushTd]]
    : pos === 'RB' ? [['Car', r => r.car], ['Rush yds', r => r.rushYds], ['Rush TD', r => r.rushTd], ['Tgt', r => r.tgt], ['Rec', r => r.rec], ['Rec yds', r => r.recYds], ['Rec TD', r => r.recTd]]
    : [['Tgt', r => r.tgt], ['Rec', r => r.rec], ['Rec yds', r => r.recYds], ['Rec TD', r => r.recTd], ['Car', r => r.car], ['Rush yds', r => r.rushYds]];
  const v = x => x == null ? '<span class="dim">–</span>' : typeof x === 'number' ? (Number.isInteger(x) ? x : x.toFixed(1)) : esc(x);
  const info = [['Team', b.team || p.g.ab], ['Position', b.pos || p.pos], ['Age', b.age], ['Ht / Wt', b.height && `${b.height}, ${b.weight}`], ['Experience', b.exp], ['College', b.college], ['Status', p.inj && p.inj !== 'ACTIVE' ? p.inj.replace(/_/g, ' ') : 'Active'], ['Rostered', g && g.owned != null ? Math.round(g.owned) + '%' : null], ['This week', `${p.g.vs || ''} · ${p.g.state === 'LIVE' ? clockQ(p.g.clock || 'live') : p.g.kick || ''}`]].filter(x => x[1]);
  const tile = (lab, val, sub, cls = '') => `<div><div class="mut sm">${lab}</div><div class="pts ${cls}" style="font-size:24px">${val}</div>${sub ? `<div class="sm dim">${sub}</div>` : ''}</div>`;
  return `<div class="card">
    <div class="h"><span>Player</span><span class="sm hsub">ESPN game log · your league's scoring</span></div>
    <div style="display:grid;grid-template-columns:minmax(220px,300px) 1fr;gap:20px;align-items:start">
      <div>
        <div style="display:flex;gap:12px;align-items:center;margin-bottom:10px">${b.head || p.head ? `<img src="${esc(b.head || p.head)}" alt="" style="width:64px;height:64px;border-radius:50%;object-fit:cover;background:var(--card2)">` : ''}
          <div><b style="font-size:16px">${esc(b.name || p.full || p.n)}</b><div class="mut sm">${esc([b.jersey, b.posAb || p.pos, b.teamAb || p.g.ab].filter(Boolean).join(' · '))}</div></div></div>
        <div class="sm" style="display:grid;grid-template-columns:auto 1fr;gap:4px 12px">${info.map(([k, x]) => `<span class="mut">${esc(k)}</span><span${k === 'Status' && x !== 'Active' ? ' class="dn"' : ''}>${esc(x)}</span>`).join('')}</div>
      </div>
      <div>
        <div style="display:flex;gap:24px;flex-wrap:wrap;margin-bottom:8px">
          ${tile('Season avg', av ? f1(av.v) : '–', av ? `${av.n} games` : '', 'tx2')}
          ${tile('Last 3', l3 != null ? f1(l3) : '–', l3 != null && av ? `${sgn(l3 - av.v)} vs avg` : '')}
          ${tile('High / low', hi != null ? `${f1(hi)} / ${f1(lo)}` : '–', '')}
          ${tile(`Beat ${f1(m.mean)}`, played.length ? `${beat}/${played.length}` : '–', 'games at or above this week\'s market proj', 'bl')}
          ${tile(pos === 'QB' ? 'Rush att / g' : 'Touches / g', tAvg != null ? f1(pos === 'QB' ? played.reduce((a, r) => a + (r.car || 0), 0) / played.length : tAvg) : '–', tL3 != null && pos !== 'QB' ? `last 3: ${f1(tL3)}` : pos === 'QB' ? '' : 'carries + targets')}
        </div>
        ${g ? (played.length ? mktLogChart(rows, av && av.v, m, wk) : '<div class="dim sm">No games played this season yet.</div>') : '<div class="dim sm">Loading game log…</div>'}
      </div>
    </div>
    ${played.length ? `<div style="overflow-x:auto;margin-top:12px"><table class="sm" style="width:100%;border-collapse:collapse;white-space:nowrap"><thead><tr class="mut"><th style="text-align:left;font-weight:500">Wk</th><th style="text-align:left;font-weight:500">Opp</th><th style="text-align:right;font-weight:500">Pts</th><th style="text-align:right;font-weight:500">ESPN</th>${cols.map(c => `<th style="text-align:right;font-weight:500">${c[0]}</th>`).join('')}</tr></thead><tbody>
      ${rows.slice().reverse().map(r => `<tr style="border-top:1px solid var(--line)${r.played ? '' : ';color:var(--dim)'}"><td style="padding:5px 0">${esc(r.wk)}</td><td>${esc(r.opp)}</td><td style="text-align:right"><b class="${!r.played ? '' : av && r.fpts >= av.v ? 'up' : 'dn'}">${r.played ? f1(r.fpts) : r.opp === 'BYE' ? 'bye' : 'dnp'}</b></td><td style="text-align:right" class="mut">${r.proj != null ? f1(r.proj) : '–'}</td>${cols.map(c => `<td style="text-align:right">${r.played ? v(c[1](r)) : ''}</td>`).join('')}</tr>`).join('')}
    </tbody></table></div>` : ''}
  </div>`;
}

// Which Kalshi prices these are, as a state and never an age: pre-game prices (more than 30 minutes old before the game), and a
// "delayed" tag once they have stopped refreshing (DS-08).
function agePart(p, m) {
  if (!m.asOf) return '';
  const live = p.g.state === 'LIVE', pre = !live && S.t - m.asOf > 1800000;
  return `${pre ? 'Kalshi pre-game prices' : 'Kalshi prices'}${delayedH(isDelayed(m.asOf, S.t, 'props', live))}`;
}

// Players with Kalshi prices but no market projection: one line of names per reason (C6), each name opening his own detail on click.
function notProjected() {
  const xs = allPlayers().filter(x => x.who !== 'lg' && !x.mkt && ((Array.isArray(x.mktSkip) && x.mktSkip.length) || ((S.propsById || {})[x.id] || []).some(i => (i.ladder || []).length)));
  if (!xs.length) return '';
  const ent = x => {
    const sk = Array.isArray(x.mktSkip) ? x.mktSkip.filter(k => k && (k.label || k.line)) : [];
    if (sk.length) {
      const rs = [...new Set(sk.map(k => k.reason).filter(Boolean))];
      return { n: x.n, reason: `not used${rs.length ? ` (${rs.join('; ')})` : ''}.`, labels: [...new Set(sk.map(k => k.label).filter(Boolean))],
        detail: `${x.n} (${x.bench ? 'BN' : x.slotName}, ${x.g.ab}): ` + sk.map(k => `${[k.label, k.line].filter(Boolean).join(' ')}${typeof k.p === 'number' ? ' at ' + pct(k.p) : ''}${k.reason ? ` (${k.reason})` : ''}`).join(', ') + ': not used.' };
    }
    const its = (S.propsById || {})[x.id] || [], kd = x.pos === 'K' || x.pos === 'D/ST';
    const reason = kd ? 'kickers and defenses are not projected from props.' : 'too few usable prices to project.';
    return { n: x.n, reason, labels: its.map(itemLabel), detail: `${x.n} (${x.bench ? 'BN' : x.slotName}, ${x.g.ab}): Kalshi lists ${its.map(itemLabel).join(', ')}; ${reason}` };
  };
  const groups = groupSkips(xs.map(ent));
  return `<div class="side-h" style="margin:10px 10px 4px">Not projected from markets</div>${groups.map(g => `<div class="np"><div class="np-n">${g.items.map(i => termH(i.n, i.detail, '', '', false)).join('<span class="dim">, </span>')}</div><div class="sm mut mskip">Kalshi lists ${esc(g.labels.join(', ') || 'props')}: ${esc(g.reason)}</div></div>`).join('')}`;
}

function renderMkt() {
  const el = $('vMarket');
  if (!el) return;
  const mine = S && (S.me || S.byeTeam);   // TB-10: on a bye, my roster alone
  if (!mine) { setH(el, `${PVH}<div class="card empty">${emptyMsg('market')}</div>`); return; }
  const byeNote = !S.me ? '<div class="card sm mut pb-bye">Your team has no matchup this week (a bye): these are your players\' NFL games, and their points count in no matchup of yours.</div>' : '';
  const P = allPlayers().filter(x => x.who !== 'lg' && x.mkt);
  if (!P.length) {
    const mine = allPlayers().filter(x => x.who !== 'lg');
    const open = mine.filter(x => x.g && (x.g.state === 'PRE' || x.g.state === 'LIVE'));
    const withProps = open.filter(x => ((S.propsById || {})[x.id] || []).length);
    const why = !open.length ? `Every game with a player in this matchup is final or on bye. Market projections only cover games that haven't finished.`
      : !withProps.length ? `${open.length} player${open.length > 1 ? 's are' : ' is'} in upcoming or live games, but Kalshi has no player props for them yet. Props usually appear a few days before kickoff; this fills in on its own once they do.`
      : `Kalshi has props for ${withProps.length} player${withProps.length > 1 ? 's' : ''}, but none could be priced (no two-sided quotes right now). This updates on its own.`;
    const np = notProjected();
    setH(el, `${PVH}${byeNote}<div class="card empty"><b>No market projections right now.</b><div class="mut" style="margin-top:6px">${esc(why)}</div></div>${np ? `<div class="card mk-np">${np}</div>` : ''}`);
    return;
  }
  if (selMkt == null || !P.some(x => x.id === selMkt)) selMkt = (P.find(x => x.who === 'me' && !x.bench) || P[0]).id;
  const p = P.find(x => x.id === selMkt), m = p.mkt, d = m.det, espn = espnOwn(p), av = seasonAvg(p);

  // TB-04: in a live game the comparison number is Fantasy Live's projection (ESPN publishes none per player), labelled "proj", never ESPN
  const row = x => { const lv = x.g.state === 'LIVE', e = lv ? x.live : x.proj, dl = x.mkt.mean - e;
    return `<div data-mkp="${esc(x.id)}" ${RB} class="mrw${x.id === selMkt ? ' on' : ''}"${x.id === selMkt ? ' aria-current="true"' : ''}>
      <div style="flex:1;min-width:0"><b>${esc(x.n)}</b> <span class="mut sm">${esc(x.bench ? 'BN' : x.slotName)} · ${esc(x.g.ab)}${x.g.state === 'LIVE' ? ' · <span class="tlive">live</span>' : ''}</span>${x.dis && x.dis.flag ? `<div>${disChip(x.dis)}</div>` : x.dis && x.dis.thin && Math.abs(x.dis.d) >= 2 ? '<div class="sm dim" title="Too few or too wide prices behind the market number to flag this difference">thin market</div>' : ''}</div>
      <span class="mut sm"${lv ? ` title="${esc(LIVE_TIP)}"` : ''}>${lv ? '<span class="dim">proj</span> ' : ''}${f1(e)}</span><b class="cmk" style="min-width:34px;text-align:right">${f1(x.mkt.mean)}</b><span class="sm ${dl >= 0 ? 'up' : 'dn'}" style="min-width:36px;text-align:right">${sgn(dl)}</span></div>`; };
  const list = who => { const xs = disOrder(P.filter(x => x.who === who)); return xs.length ? `<div class="side-h" style="margin:10px 10px 4px">${esc(who === 'me' ? mine.name : who === 'fa' ? 'Free agent' : S.op ? S.op.name : '')}</div>${xs.map(row).join('')}` : ''; };

  const total = d.stats.reduce((a, s) => a + s.pts, 0) + d.rest.pts, eqn = mktEquation(p, m, d, espn, av && av.v);
  const restTxt = d.rest.noDetail ? 'ESPN sent no per-stat projection, so nothing else is added'
    : `${f1(d.rest.act)} scored so far${d.rest.proj ? ` + ${f1(d.rest.proj)} projected × ${Math.round(d.rest.frac * 100)}% of game left` : ''}`;

  setH(el, `${PVH}${byeNote}<div class="mkgrid">
    <div class="card mk-side">
      <div class="h pad-h"><span>Players</span><span class="sm hsub" title="${esc(DIS_TIP + ' In a live game the first number is Fantasy Live\'s projection (proj), not ESPN\'s.')}">ESPN or proj · market · difference</span></div>
      ${list('me')}${list('op')}${list('fa')}${notProjected()}${accH(S.acc)}
    </div>
    <div style="display:grid;gap:14px">
      <div class="card mk-hero">
        <div class="mk-top"><div><div class="mut sm">${esc(p.pos)} · ${esc(p.g.ab)} ${esc(p.g.vs || '')} · ${esc(p.g.state === 'LIVE' ? clockQ(p.g.clock || 'live') : p.g.kick || '')}</div><h1>${esc(p.full || p.n)}</h1></div>
          <div class="sm mut how"><span class="dim">${agePart(p, m)}</span> <button class="seg" data-mhow="1" aria-expanded="${mktHow}">How is this computed?</button></div></div>
        <div class="mk-main">
          <div class="mk-ans"><div class="ph-ovl">Market projection${qualityH(m)}</div><div class="pts cmk mk-big">${f1(m.mean)}</div><div class="sm ${eqn.dl > 0 ? 'up' : eqn.dl < 0 ? 'dn' : 'dim'}">${eqn.dl ? (eqn.dl > 0 ? '▲ ' : '▼ ') + f1(Math.abs(eqn.dl)) + ' last move' : 'no change yet'}</div></div>
          <div class="mk-side2">
            ${eqn.eq}
            <div class="mk-nums"><span${p.g.state === 'LIVE' ? ` title="${esc(LIVE_TIP)}"` : ''}>${p.g.state === 'LIVE' ? 'Proj' : 'ESPN'} <b>${f1(espn)}</b> <span class="${m.mean - espn >= 0 ? 'up' : 'dn'}">${sgn(m.mean - espn)}</span></span><span class="tx2">Season avg <b>${av ? f1(av.v) : '–'}</b>${av && av.n ? ` <span class="dim">${av.n} games</span>` : ''}</span>
              <span>${tableH('Floor', { cols: ['Points'], rows: [{ l: 'P10', c: [f1(m.p10 ?? m.floor)] }, { l: 'P25', c: [f1(d.p.p25)] }, { l: 'Median', c: [f1(d.p.p50)] }, { l: 'P75', c: [f1(d.p.p75)] }, { l: 'P90', c: [f1(m.p90 ?? m.ceil)] }], notes: [BAND_TIP + '.', 'Floor is P10, ceiling is P90.'] })} <b>${f1(m.p10 ?? m.floor)}</b> · Median <b>${f1(d.p.p50)}</b> · Ceiling <b>${f1(m.p90 ?? m.ceil)}</b></span>
              ${p.g.state === 'LIVE' ? `<span>Live: <b>${f1(p.act)}</b> scored + <b class="cmk">${f1(Math.max(0, m.mean - p.act))}</b> rest of game <span class="dim">(${Math.round((1 - (d.rest.frac ?? 1)) * 100)}% played)</span></span>` : p.act ? `<span>Scored so far <b>${f1(p.act)}</b></span>` : ''}</div>
          </div>
        </div>
        ${eqn.bars}
        ${disLine(p.dis)}
        ${mktHow ? `<ol class="sm mut howl"><li>Read the Kalshi prices for this player's stats.</li><li>Clean them into fair odds: lines that contradict each other are fixed.</li><li>Fit a distribution to each stat.</li><li>Simulate ${d.sims.toLocaleString()} games.</li><li>Score each game with your league's rules.</li></ol>` : ''}
        ${mktCoverage(m, d)}${skipLine(p)}
      </div>

      ${mktFfCheck(p)}
      <div class="two" style="display:grid;grid-template-columns:1fr 1fr;gap:14px">
        <div class="card"><div class="h"><span>Points distribution</span><span class="sm hsub">${d.sims.toLocaleString()} simulated games · faded = outside ${BAND}</span></div>${mktHist({ ...d, floor: m.floor, ceil: m.ceil }, m.mean, espn, av && av.v, p.g.state === 'LIVE' ? 'proj' : 'ESPN')}</div>
        <div class="card"><div class="h"><span>Over time</span><span class="sm hsub">market projection</span></div>${mktLineChart(mktH[p.id], av && av.v)}</div>
      </div>

      ${mktPlayerInfo(p, m, av)}
      <div style="text-align:center"><button id="mMath" data-mmath="1">${mktMath ? 'Hide the full math ▴' : 'Show the full math (stat table and every price ladder) ▾'}</button></div>
      ${mktMath ? `
      <div class="card"><div class="h"><span>Where the points come from</span><span class="sm hsub">expected stat × your league's points per unit</span></div>
        <table style="width:100%;border-collapse:collapse"><thead><tr class="mut sm"><th style="text-align:left;font-weight:500">Stat</th><th style="text-align:right;font-weight:500">Now</th><th style="text-align:right;font-weight:500">Expected</th><th style="text-align:right;font-weight:500" title="${BAND_TIP}">P10–P90</th><th style="text-align:right;font-weight:500">Pts / unit</th><th style="text-align:right;font-weight:500">Expected pts</th></tr></thead><tbody>
        ${d.stats.map(s => `<tr style="border-top:1px solid var(--line)"><td style="padding:6px 0"><b>${esc(s.label)}</b> <span class="dim sm">Kalshi</span></td><td style="text-align:right">${s.cur || '–'}</td><td style="text-align:right">${s.exp}</td><td style="text-align:right" class="mut">${s.lo}–${s.hi}</td><td style="text-align:right" class="mut">× ${s.unit}</td><td style="text-align:right"><b>${f1(s.pts)}</b></td></tr>`).join('')}
        <tr style="border-top:1px solid var(--line)"><td style="padding:6px 0"><b>Everything else</b> <span class="dim sm">ESPN</span></td><td colspan="4" class="mut sm" style="text-align:right">${esc(restTxt)}</td><td style="text-align:right"><b>${f1(d.rest.pts)}</b></td></tr>
        <tr style="border-top:1px solid var(--line2)"><td style="padding:6px 0"><b>Market projection</b></td><td colspan="4" class="mut sm" style="text-align:right">sum of the rows${Math.abs(total - m.mean) >= 0.05 ? ' (rows are rounded)' : ''}</td><td style="text-align:right"><b class="cmk">${f1(m.mean)}</b></td></tr>
        </tbody></table>
        ${d.corr.length ? `<div class="sm mut" style="margin-top:8px">Stats move together in the simulation: ${d.corr.map(c => `${esc(c[0])} ↔ ${esc(c[1])} ${c[2]}`).join(' · ')}</div>` : ''}
      </div>

      <div><div class="side-h" style="margin:0 2px 8px">Kalshi ladders → fitted model</div>
        <div class="sm mut" style="margin:0 2px 10px"><b>Market</b> is the chance for each line: Kalshi's bid/ask midpoint (last trade only when nobody quotes both sides), averaged with Polymarket's anytime-TD price when its quote is tight. <b>Cleaned</b> fixes lines that contradict each other (a higher line can't be likelier than a lower one) and marks lines already reached as 100%. <b>Model</b> is how often the fitted distribution clears the line in the simulation; close to Cleaned means a good fit.</div>
        <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:14px">${d.stats.map(mktLadder).join('')}</div>
      </div>
` : ''}
    </div>
  </div>`);
}

// DC-08: the charts scale with their card (viewBox), so their text would too (26 px at 3440). Each chart gets --k, its user units per
// CSS px (at most 1: a chart narrower than drawn shrinks its labels as before), and markets.css sets its text to 12 CSS px through it.
const fitText = () => document.querySelectorAll('#vMarket svg.mvc').forEach(s => { const w = s.clientWidth, vb = s.viewBox && s.viewBox.baseVal; if (w && vb && vb.width) s.style.setProperty('--k', Math.min(1, vb.width / w).toFixed(3)); });
// Draw the tab, never leaving it blank: any failure shows a message instead.
function safeRender() {
  const el = $('vMarket');
  if (!el) return;
  try { renderMkt(); fitText(); }
  catch (e) { logOnce('market tab', e); setH(el, `<div class="card empty">The Market tab hit an error (${esc(e && e.message)}). Details are in renderer.log.</div>`); }
}

export function initMktView() {
  document.addEventListener('click', e => { if (e.target.closest('[data-mmath]')) { mktMath = !mktMath; safeRender(); } else if (e.target.closest('[data-mhow]')) { mktHow = !mktHow; safeRender(); } });
  // Own data listener (preload allows several): record history, then redraw if the tab is open.
  window.fl.onData(d => { try { recordMkt(d); } catch (e) { logOnce('market rec', e); } if (typeof view !== 'undefined' && view === 'market') safeRender(); });
  window.mktView = { render: safeRender, select: id => { selMkt = id; } };
  window.addEventListener('resize', fitText);
}
