/* Matchup market panel: Kalshi/Polymarket price history, the market chart, hover crosshair and the any-market modal. */

import { setH, $, C, esc, f1, money, half, sgn } from './core.js';
import { S, selGame, setSelGame } from './state.js';
import { gamecast } from './gamecast.js';

let range = 'ALL';

/* ---------- display helpers shared by the props, players, game-card and market-tab modules ---------- */
const fin = x => typeof x === 'number' && isFinite(x);
const TIP_LAST = 'Last trade; no two-sided quote right now', TIP_WIDE = 'Bid and ask are more than 10¢ apart';
// The fair price of a price object: p when the snapshot has it, the old last-trade field only when p is undefined (older build).
export function fairOf(o) {
  if (!o) return { p: null, src: null, wide: false };
  const p = o.p !== undefined ? o.p : o.last;
  return { p: fin(p) ? p : null, src: o.src || null, wide: !!o.wide };
}
// A chance is always a percent: muted with a "last" tag when it is only a last trade, a "wide" tag when bid and ask are far apart.
export function chanceH(o) {
  const q = fairOf(o);
  if (q.p == null) return '<span class="mut">–</span>';
  const last = q.src === 'last';
  return `<span class="mkp${last ? ' mlast' : ''}"${last ? ` title="${TIP_LAST}"` : ''}>${Math.round(q.p * 100)}%</span>${last ? `<i class="mtag" title="${TIP_LAST}">last</i>` : ''}${q.wide ? `<i class="mtag mwide" title="${TIP_WIDE}">wide</i>` : ''}`;
}
export const chanceTxt = o => { const q = fairOf(o); return q.p == null ? '–' : Math.round(q.p * 100) + '%' + (q.src === 'last' ? ' (last trade)' : '') + (q.wide ? ' (wide)' : ''); };
// Change in points and its baseline. Old snapshots have no chg: last minus prev, which is yesterday's close for Kalshi.
const CHG_BASE = { prevClose: ["yesterday's close", 'cl'], '1h': ['1 hour ago', '1h'] };
export function chgPts(o) {
  if (!o) return null;
  if (o.chg !== undefined) return fin(o.chg) ? Math.round(o.chg * 100) : null;
  return fin(o.last) && fin(o.prev) ? Math.round((o.last - o.prev) * 100) : null;
}
export function chgH(o, opt = {}) {
  if (opt.off) return '';
  const d = chgPts(o), b = CHG_BASE[(o && o.chgBase) || opt.base || 'prevClose'] || CHG_BASE.prevClose;
  if (d == null || d === 0) return `<span class="chg mut" title="${d === 0 ? 'No change' : 'No baseline to compare with'} vs ${b[0]}">–</span>`;
  const t = `${d > 0 ? '+' : '−'}${Math.abs(d)} pts vs ${b[0]}`;
  return `<span class="chg ${d > 0 ? 'g' : 'p'}" title="${t}">${d > 0 ? '▲' : '▼'}${Math.abs(d)}${opt.sfx ? `<i class="cb">${b[1]}</i>` : ''}</span>`;
}
export const chgName = o => ((o && o.chgBase) === '1h' ? '1 hour ago' : "yesterday's close");
// Tradeable prices are asks in cents: Yes ask is the book's ask; No ask is the No book's ask (1 minus the Yes bid). No ask or no bid: none.
export function yesCents(o) {
  const a = o && o.ask;
  return fin(a) && a > 0 && a < 1 && !(a >= 0.99 && !(fin(o.bid) && o.bid > 0)) ? Math.round(a * 100) : null;
}
export function noCents(o) {
  const n = o && o.noAsk;
  if (fin(n) && n > 0 && n < 1) return Math.round(n * 100);
  const b = o && o.bid;
  return fin(b) && b > 0 && b < 1 ? Math.round((1 - b) * 100) : null;
}
export const yesH = (o, off) => { const c = off ? null : yesCents(o); return c == null ? '<span class="yes none" title="No ask right now">–</span>' : `<span class="yes" title="Yes ask: the price to buy Yes now">Yes ${c}¢</span>`; };
export const noH = (o, off) => { const c = off ? null : noCents(o); return c == null ? '<span class="no none" title="No ask right now">–</span>' : `<span class="no" title="No ask: the price to buy No now">No ${c}¢</span>`; };
const cnt = v => v >= 1e6 ? (v / 1e6).toFixed(1) + 'M' : v >= 1e3 ? Math.round(v / 1e3) + 'K' : String(Math.round(v));
// Kalshi volume is in contracts, Polymarket volume in dollars.
export function volH(o) {
  const v = o && (o.volContracts != null ? o.volContracts : o.vol);
  if (!fin(v)) return '–';
  return (o.volUnit || 'contracts') === 'usd' ? money(v) : cnt(v) + ' contracts';
}
export const SLEEPER_LBL = 'Kalshi pts (Sleeper PPR)', SLEEPER_TIP = "Kalshi settles this on Sleeper full-PPR scoring, not your league's";
export const isSleeper = it => !!it && it.scoring === 'sleeper-ppr';
export const itemLabel = it => isSleeper(it) ? SLEEPER_LBL : it.label;
export const itemTitle = it => isSleeper(it) ? SLEEPER_TIP : '';
export const settledRung = m => !!m && (m.hit || m.miss || (m.status && m.status !== 'active'));
export const ageH = (asOf, now, ms = 120000) => { const a = fin(asOf) && fin(now) ? now - asOf : 0; return a > ms ? `<span class="age" title="Read ${Math.round(a / 60000)} min ago">${Math.round(a / 60000)}m old</span>` : ''; };
// Space/Enter on a focused role="button" element with data-tk opens its chart, like a click does.
if (typeof document !== 'undefined') document.addEventListener('keydown', e => {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  const t = e.target && e.target.closest && e.target.closest('[data-tk][role="button"]');
  if (t && e.target === t) { e.preventDefault(); t.click(); }
});

const liveH = {}, remoteH = {}, histReq = {};
const num = v => (fin(v) ? v : null);
export function recordLive(d) {
  for (const g of d.games || []) {
    const k = g.kalshi, pm = g.pm;
    if (!k && !pm) continue;
    const a = liveH[g.id] || (liveH[g.id] = []);
    a.push({ t: d.t, ka: k && k.away ? num(fairOf(k.away).p) : null, kh: k && k.home ? num(fairOf(k.home).p) : null, pa: pm ? num(pm.away) : null, ph: pm ? num(pm.home) : null });
    if (a.length > 3000) a.shift();
  }
}
async function loadHist(gid) {
  if (histReq[gid] && Date.now() - histReq[gid] < 90000) return;
  histReq[gid] = Date.now();
  try { const h = await window.fl.history(gid); if (h) { remoteH[gid] = h; if (selGame === gid) renderMarket(); } } catch {}
}
function series(gid, src, side) {
  const r = ((remoteH[gid] && remoteH[gid][src] && remoteH[gid][src][side]) || []).filter(x => x && fin(x[0]) && fin(x[1]));
  const key = (src === 'kalshi' ? 'k' : 'p') + (side === 'away' ? 'a' : 'h');
  const lastT = r.length ? r[r.length - 1][0] : 0;
  const l = (liveH[gid] || []).filter(x => x.t > lastT && x[key] != null).map(x => [x.t, x[key]]);
  return r.concat(l);
}
function myGames() {
  const so = g => ({ in: 0, pre: 1, post: 2 }[g.state] ?? 3) * 1e13 + new Date(g.date).getTime();
  let gs = (S.games || []).filter(g => g.mine);
  if (!gs.length) gs = (S.games || []).filter(g => g.state === 'in');
  if (!gs.length) gs = (S.games || []).filter(g => g.state === 'pre');
  return gs.filter(g => g.kalshi || g.pm).sort((a, b) => so(a) - so(b));
}
function clk(g) { return g.state === 'in' ? g.detail : g.state === 'post' ? 'Final' : new Date(g.date).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' }); }

export function renderMarket() {
  const el = $('market');
  const gs = myGames();
  if (!gs.length) { setH(el, `<div class="h"><span>Markets</span></div><div class="mut">No Kalshi or Polymarket markets for your games right now.</div>`); return; }
  if (!gs.find(g => g.id === selGame)) setSelGame(gs[0].id);
  const g = gs.find(x => x.id === selGame);
  loadHist(g.id);
  const k = g.kalshi || {}, pm = g.pm || {};
  const tabs = gs.map(x => `<button class="seg ${x.id === selGame ? 'on' : ''}" data-g="${x.id}">${x.away.logo ? `<img class="nlg" src="${esc(x.away.logo)}" alt="">` : ''}${esc(x.away.ab)} @ ${x.home.logo ? `<img class="nlg" src="${esc(x.home.logo)}" alt="">` : ''}${esc(x.home.ab)} <span class="dim">${esc(x.state === 'in' ? x.detail.replace(/ - /, ' ') : x.state === 'post' ? 'F' : new Date(x.date).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }))}</span></button>`).join('');
  const pill = g.state === 'in' ? `<span class="pill"><i></i>LIVE</span>` : g.state === 'post' ? `<span class="pill off"><i></i>FINAL</span>` : `<span class="pill off"><i></i>${esc(clk(g))}</span>`;
  const CA = C('chart-a'), CH = C('chart-b');
  const closed = !!pm.closed, pmCh = pm.chg !== undefined ? pm.chg : pm.ch1h;
  const pmSide = sd => { const f = pm.fair && pm.fair[sd]; return f || { p: pm[sd] }; };
  const pmChg = sd => ({ chg: pmCh == null ? null : sd === 'away' ? pmCh : -pmCh, chgBase: '1h' });
  const leg = (t, sd, col, pmS) => { const q = sd && fairOf(sd).p != null ? sd : pmS; return `<div class="it"><span class="k"><i style="background:${col}"></i>${esc(t.loc ? t.loc + ' ' : '')}${esc(t.name)}</span><span class="v" style="color:${col}">${chanceH(q)}<span class="d">${sd ? chgH(sd, { sfx: 1 }) : ''}</span></span></div>`; };
  const L = k.lines, now = S.t;
  const lineAge = L ? ageH(L.asOf, now) : '';
  const IMPL = 'Median of the Kalshi spread and total ladders, rounded to half a point. A market-implied number, not a posted line.';
  const pmRow = r => { if (!r || !Array.isArray(r.px)) return ''; const p0 = fin(r.p) ? r.p : fin(r.px[0]) ? r.px[0] : null; if (p0 == null) return ''; const p1 = fin(r.p) ? 1 - r.p : fin(r.px[1]) ? r.px[1] : null; const s0 = `${chanceTxt({ p: p0 })}`, s1 = p1 == null ? '–' : chanceTxt({ p: p1 });
    return `<tr><td><b>${esc(r.q)}</b> <span class="chip venue">Polymarket</span></td><td class="r ct"><span class="pct">${s0}</span></td><td></td><td></td><td></td><td class="r mut sm">${esc(r.outs[0] || '')} ${s0} · ${esc(r.outs[1] || '')} ${s1}</td><td class="r mut sm">${fin(r.vol) ? money(r.vol) : ''}</td></tr>`; };
  setH(el, `<div class="segs tabs">${tabs}</div>
    <div class="hero-top" style="margin-top:12px"><div class="tile" style="background:transparent"><img src="${esc(g.away.logo)}" alt="" style="width:40px;height:40px"></div><div><div class="kick">Pro football · ${esc(g.tv || 'NFL')}</div><h1>${esc(g.away.name)} at ${esc(g.home.name)} <span class="mut" style="font-weight:600">${g.state === 'pre' ? '' : g.away.score + '–' + g.home.score}</span></h1></div>${pill}</div>
    ${gamecast(g)}
    <div class="chart-head" style="margin-top:12px"><div class="leg">${leg(g.away, k.away, CA, pmSide('away'))}${leg(g.home, k.home, CH, pmSide('home'))}</div>
      <div class="segs">${['1H', '3H', 'ALL'].map(r => `<button class="seg rg ${r === range ? 'on' : ''}" data-r="${r}">${r}</button>`).join('')}</div></div>
    <div id="cv"></div>
    <div class="mut sm" style="display:flex;gap:14px;margin:2px 0 10px"><span>━ Kalshi</span><span>┅ Polymarket</span>${g.state === 'in' && g.sit.dd ? `<span style="margin-left:auto">${esc(g.sit.dd)}</span>` : ''}</div>
    <table><thead><tr><th>Team</th><th class="r" title="Fair price: the midpoint of the bid and ask. Only a last trade when nobody quotes both sides (tagged last).">Chance</th><th class="r" title="Kalshi: change vs yesterday's close. Polymarket: change vs 1 hour ago.">Change <span class="dim sm">vs close</span></th><th class="r" title="The price to buy Yes right now">Yes ask</th><th class="r" title="The price to buy No right now">No ask</th><th class="r">Polymarket <span class="dim sm">1h</span></th><th class="r" title="Kalshi volume is in contracts">Volume</th></tr></thead><tbody>
    ${[['away', g.away, CA], ['home', g.home, CH]].map(([sd, t, col]) => { const x = k[sd]; const ps = pmSide(sd); return `<tr><td><img class="tav" src="${esc(t.logo)}" alt=""><b>${esc(t.name)}</b> <span class="mut sm">${esc(t.rec)}</span></td><td class="r ct"><span class="pct" style="color:${col}">${x ? chanceH(x) : '–'}</span></td><td class="r">${x ? chgH(x) : '–'}</td><td class="r">${yesH(x)}</td><td class="r">${noH(x)}</td><td class="r"><b>${chanceH(ps)}</b>${closed ? ' <i class="mtag" title="This Polymarket market is closed">closed</i>' : ` <span class="sm">${chgH(pmChg(sd), { base: '1h', sfx: 1 })}</span>`}</td><td class="r mut">${volH(x)}</td></tr>`; }).join('')}
    ${L && L.margin != null ? `<tr><td><b>Spread: ${esc(L.margin >= 0 ? g.home.name : g.away.name)} ${sgn(-Math.abs(L.margin))}</b> <span class="mut sm" title="${IMPL}">Kalshi-implied median</span> ${lineAge}</td><td></td><td></td><td></td><td></td><td class="r mut sm">${L.away != null ? `implied ${esc(g.away.ab)} ${half(L.away)} · ${esc(g.home.ab)} ${half(L.home)}${L.clamped ? ' (raised to the live score)' : ''}` : ''}</td><td></td></tr>` : ''}
    ${L && L.total != null ? `<tr><td><b>Total points: O/U ${half(L.total)}</b> <span class="mut sm" title="${IMPL}">Kalshi-implied median</span> ${lineAge}</td><td></td><td></td><td></td><td></td><td></td><td></td></tr>` : ''}
    ${pmRow(pm.spread)}${pmRow(pm.total)}
    </tbody></table>`);
  el.querySelectorAll('[data-g]').forEach(b => b.onclick = () => { setSelGame(b.dataset.g); renderMarket(); });
  el.querySelectorAll('.rg').forEach(b => b.onclick = () => { range = b.dataset.r; renderMarket(); });
  drawChart(g, CA, CH);
}
function drawChart(g, CA, CH) {
  const now = Date.now();
  const cut = range === 'ALL' ? 0 : now - { '1H': 3.6e6, '3H': 3 * 3.6e6 }[range];
  const clip = a => { const b = a.filter(x => x[0] >= cut); const before = a.filter(x => x[0] < cut).pop(); return before && cut ? [[cut, before[1]], ...b] : b; };
  const L = { ka: clip(series(g.id, 'kalshi', 'away')), kh: clip(series(g.id, 'kalshi', 'home')), pa: clip(series(g.id, 'pm', 'away')), ph: clip(series(g.id, 'pm', 'home')) };
  const all = Object.values(L).flat();
  const W = Math.max(300, $('cv').clientWidth || 800), H = 250, pl = 6, pr = 46, pt = 12, pb = 26, iw = W - pl - pr, ih = H - pt - pb;
  const t0 = all.length ? Math.min(...all.map(x => x[0])) : now - 3.6e6, t1 = Math.max(now, t0 + 60000);
  const X = t => pl + iw * (t - t0) / (t1 - t0), Y = p => pt + ih * (1 - p);
  const step = a => { if (!a.length) return ''; let s = `M${X(a[0][0]).toFixed(1)},${Y(a[0][1]).toFixed(1)}`; for (let i = 1; i < a.length; i++) s += `H${X(a[i][0]).toFixed(1)}V${Y(a[i][1]).toFixed(1)}`; return s + `H${X(t1).toFixed(1)}`; };
  const grid = [0, .25, .5, .75, 1].map(p => `<line x1="${pl}" x2="${pl + iw}" y1="${Y(p)}" y2="${Y(p)}" stroke="${C('grid')}" stroke-dasharray="2 4"/><text x="${W - 4}" y="${Y(p) + 4}" text-anchor="end" font-size="11" fill="${C('axis')}">${p * 100}%</text>`).join('');
  let ticks = '';
  for (let i = 0; i <= 4; i++) { const t = t0 + (t1 - t0) * i / 4; ticks += `<text x="${X(t)}" y="${H - 6}" text-anchor="${i === 0 ? 'start' : i === 4 ? 'end' : 'middle'}" font-size="11" fill="${C('axis')}">${new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</text>`; }
  const kick = new Date(g.date).getTime();
  const kl = kick > t0 && kick < t1 ? `<line x1="${X(kick)}" x2="${X(kick)}" y1="${pt}" y2="${pt + ih}" stroke="${C('axis2')}"/><text x="${X(kick) + 4}" y="${pt + 10}" font-size="10" fill="${C('axis')}">Kickoff</text>` : '';
  const end = (a, col) => a.length ? `<circle cx="${X(t1)}" cy="${Y(a[a.length - 1][1])}" r="4.5" fill="${col}"/>` : '';
  setH($('cv'), `<svg class="chart-svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">${grid}${ticks}${kl}
    <path d="${step(L.pa)}" fill="none" stroke="${CA}" stroke-width="1.4" stroke-dasharray="4 3" opacity=".75"/>
    <path d="${step(L.ph)}" fill="none" stroke="${CH}" stroke-width="1.4" stroke-dasharray="4 3" opacity=".75"/>
    <path d="${step(L.ka)}" fill="none" stroke="${CA}" stroke-width="2.4"/>
    <path d="${step(L.kh)}" fill="none" stroke="${CH}" stroke-width="2.4"/>
    ${end(L.ka.length ? L.ka : L.pa, CA)}${end(L.kh.length ? L.kh : L.ph, CH)}
    ${all.length < 2 ? `<text x="${pl + iw / 2}" y="${pt + 18}" text-anchor="middle" font-size="12" fill="${C('axis')}">${remoteH[g.id] ? 'No price history to show yet' : 'Loading price history…'}</text>` : ''}</svg>`);
  hoverize($('cv'), 'game', { W, H, t0, t1, pl, iw, pt, ih }, [
    { name: g.away.name + ' · Kalshi', col: CA, pts: L.ka }, { name: g.home.name + ' · Kalshi', col: CH, pts: L.kh },
    { name: g.away.name + ' · Poly', col: CA, pts: L.pa, dash: 1 }, { name: g.home.name + ' · Poly', col: CH, pts: L.ph, dash: 1 }]);
}

/* ---------- hover crosshair (Kalshi-style) ---------- */
const hoverMem = {};
export function hoverize(wrap, id, geo, lines, info) {
  const svg = wrap && wrap.querySelector('svg'); if (!svg) return;
  wrap.style.position = 'relative';
  const NS = 'http://www.w3.org/2000/svg';
  const vl = document.createElementNS(NS, 'line'); vl.setAttribute('y1', geo.pt); vl.setAttribute('y2', geo.pt + geo.ih); vl.setAttribute('stroke', C('mut')); vl.setAttribute('stroke-dasharray', '3 3'); vl.style.display = 'none'; svg.appendChild(vl);
  const dots = lines.map(l => { const c = document.createElementNS(NS, 'circle'); c.setAttribute('r', l.dash ? 3 : 4.5); c.setAttribute('fill', l.col); c.setAttribute('stroke', C('ring')); c.setAttribute('stroke-width', '1.5'); c.style.display = 'none'; svg.appendChild(c); return c; });
  const tip = document.createElement('div'); tip.className = 'ctip'; tip.style.display = 'none'; wrap.appendChild(tip);
  const at = (pts, t) => { let v = null; for (const p of pts) { if (p[0] <= t) v = p[1]; else break; } return v; };
  const show = fx => {
    const x = geo.pl + Math.max(0, Math.min(1, fx)) * geo.iw, t = geo.t0 + (x - geo.pl) / geo.iw * (geo.t1 - geo.t0);
    vl.setAttribute('x1', x); vl.setAttribute('x2', x); vl.style.display = '';
    const rows = [];
    lines.forEach((l, i) => { const v = at(l.pts || [], t); if (v == null) { dots[i].style.display = 'none'; return; } dots[i].setAttribute('cx', x); dots[i].setAttribute('cy', geo.pt + geo.ih * (1 - v)); dots[i].style.display = ''; rows.push(`<div><i style="background:${l.col};${l.dash ? 'opacity:.6' : ''}"></i>${esc(l.name)} <b>${Math.round(v * 100)}%</b></div>`); });
    setH(tip, `<div class="mut">${new Date(t).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })}</div>${rows.join('')}${info ? info(t) : ''}`);
    tip.style.display = '';
    const px = x / geo.W * svg.getBoundingClientRect().width;
    tip.style.left = (px > svg.getBoundingClientRect().width * 0.6 ? px - tip.offsetWidth - 12 : px + 12) + 'px';
    tip.style.top = '10px';
  };
  const hide = () => { vl.style.display = 'none'; dots.forEach(d => d.style.display = 'none'); tip.style.display = 'none'; };
  svg.querySelectorAll('.hvx').forEach(n => n.remove()); wrap.querySelectorAll('.ctip').forEach(n => { if (n !== tip) n.remove(); });
  [vl, ...dots].forEach(n => n.classList.add('hvx'));
  svg.onmousemove = e => { const r = svg.getBoundingClientRect(); const fx = ((e.clientX - r.left) / r.width * geo.W - geo.pl) / geo.iw; hoverMem[id] = fx; show(fx); };
  svg.onmouseleave = () => { delete hoverMem[id]; hide(); };
  if (hoverMem[id] != null) show(hoverMem[id]);
}

/* ---------- market chart modal (any Kalshi market, with the prop's full ladder beside the chart) ---------- */
let openTok = 0;
function ladderOf(tk) {
  for (const arr of Object.values((S && S.propsById) || {})) for (const it of arr) if ((it.ladder || []).some(r => r.ticker === tk)) return it;
  return null;
}
function ladderTable(it, tk) {
  const sl = isSleeper(it);
  return `<div class="mlad"><div class="sm mut" style="margin:10px 0 4px"><b${sl ? ` title="${SLEEPER_TIP}"` : ''}>${esc(itemLabel(it))}</b> ladder · ${sl ? esc(SLEEPER_TIP) : 'chance and the price to buy Yes or No now'}</div>
    <table class="sm ladt"><thead><tr><th>Line</th><th class="r">Chance</th><th class="r" title="vs yesterday's close for Kalshi, 1 hour ago for Polymarket">Change</th><th class="r">Yes ask</th><th class="r">No ask</th><th class="r">Venue</th></tr></thead><tbody>
    ${it.ladder.map(m => { const off = settledRung(m); return `<tr class="${m.ticker === tk ? 'cur' : ''}"><td><b>${esc(m.line)}</b></td><td class="r">${chanceH(m)}</td><td class="r">${chgH(m, { off })}</td><td class="r">${yesH(m, off)}</td><td class="r">${noH(m, off)}</td><td class="r mut">${esc(m.venue || 'Kalshi')}</td></tr>`; }).join('')}
    </tbody></table></div>`;
}
export async function openMarket(ticker, label) {
  const m = $('modal'), tok = ++openTok;
  const item = ladderOf(ticker), rung = item && item.ladder.find(r => r.ticker === ticker);
  m.classList.remove('hid');
  setH(m, `<div class="dlg wide"><div style="display:flex;justify-content:space-between;align-items:center"><h2 style="margin:0">${esc(label || ticker)}</h2><button id="mClose">Close</button></div><div class="mut sm" style="margin:4px 0 10px">Kalshi · ${esc(ticker)}</div><div id="mcv"><div class="mut">Loading price history…</div></div>${item ? ladderTable(item, ticker) : ''}</div>`);
  const close = () => { openTok++; m.classList.add('hid'); setH(m, ''); };
  $('mClose').onclick = close; m.onclick = e => { if (e.target === m) close(); };
  let h = [];
  try { h = (await window.fl.mhist(ticker)) || []; } catch { h = null; }
  // a newer open, a close, or something else using the modal: this answer is not for what is on screen
  const el = $('mcv'); if (tok !== openTok || m.classList.contains('hid') || !el) return;
  if (h === null) { setH(el, '<div class="mut">Could not load the price history. Close and open it again to retry.</div>'); return; }
  const pts = (Array.isArray(h) ? h : []).filter(x => x && fin(x[0]) && fin(x[1]));
  if (pts.length < 2) { setH(el, '<div class="mut">Not enough trading history yet for this line.</div>'); return; }
  const last = pts[pts.length - 1][1], first = pts[0][1], d = Math.round((last - first) * 100);
  const base = pts[0][7] && fin(pts[0][7].ts) ? pts[0][7].ts : pts[0][0];
  const since = new Date(base).toLocaleString([], { weekday: (Date.now() - base) > 86400000 ? 'short' : undefined, hour: 'numeric', minute: '2-digit' });
  const W = Math.max(500, el.clientWidth || 800), H = 280, pl = 6, pr = 46, pt = 12, pb = 26, iw = W - pl - pr, ih = H - pt - pb;
  const t0 = pts[0][0], t1 = Math.max(Date.now(), pts[pts.length - 1][0]);
  const X = t => pl + iw * (t - t0) / (t1 - t0), Y = p => pt + ih * (1 - p);
  let path = `M${X(pts[0][0])},${Y(pts[0][1])}`; for (let i = 1; i < pts.length; i++) path += `H${X(pts[i][0])}V${Y(pts[i][1])}`; path += `H${X(t1)}`;
  const grid = [0, .25, .5, .75, 1].map(p => `<line x1="${pl}" x2="${pl + iw}" y1="${Y(p)}" y2="${Y(p)}" stroke="${C('grid')}" stroke-dasharray="2 4"/><text x="${W - 4}" y="${Y(p) + 4}" text-anchor="end" font-size="11" fill="${C('axis')}">${p * 100}%</text>`).join('');
  let ticks = ''; for (let i = 0; i <= 4; i++) { const t = t0 + (t1 - t0) * i / 4; ticks += `<text x="${X(t)}" y="${H - 6}" text-anchor="${i === 0 ? 'start' : i === 4 ? 'end' : 'middle'}" font-size="11" fill="${C('axis')}">${new Date(t).toLocaleString([], { weekday: (t1 - t0) > 86400000 ? 'short' : undefined, hour: 'numeric', minute: '2-digit' })}</text>`; }
  const lb = pts[pts.length - 1], quote = fin(lb[2]) && fin(lb[3]);
  const off = settledRung(rung);
  const dh = d === 0 ? `<span class="chg mut" title="No change since ${esc(since)}">–</span>` : `<span class="chg ${d > 0 ? 'g' : 'p'}" title="${d > 0 ? '+' : '−'}${Math.abs(d)} pts since ${esc(since)}">${d > 0 ? '▲' : '▼'}${Math.abs(d)}</span>`;
  setH(el, `<div class="leg"><div class="it"><span class="k"><i style="background:var(--me)"></i>Yes chance</span><span class="v g">${Math.round(last * 100)}%${off ? '' : `<span class="d">${dh}</span><span class="mut sm" style="margin-left:6px">since ${esc(since)}</span>`}</span></div>${quote ? `<div class="it"><span class="k">Bid / Ask</span><span class="v" style="font-size:22px">${Math.round(lb[2] * 100)}¢ / ${Math.round(lb[3] * 100)}¢</span></div>` : ''}</div>
    <div id="mcv2"><svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" style="width:100%;height:auto;display:block;margin-top:6px">${grid}${ticks}<path d="${path}" fill="none" stroke="${C('me')}" stroke-width="2.4"/><circle cx="${X(t1)}" cy="${Y(last)}" r="4.5" fill="${C('me')}"/></svg></div>
    <div class="mut sm" style="margin-top:4px">Midpoint of bid and ask; the last trade where nobody quotes both sides.</div>`);
  hoverize($('mcv2'), 'modal', { W, H, t0, t1, pl, iw, pt, ih }, [{ name: 'Yes', col: C('me'), pts }]);
}
