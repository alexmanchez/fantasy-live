/* Matchup market panel: Kalshi/Polymarket price history, the market chart, hover crosshair and the any-market modal. */

import { setH, $, C, esc, f1, money, half, sgn, PR, SEG, RB, pct, chgRound, isDelayed, delayedH, pausedH, clockQ } from './core.js';
import { venueUrl } from './venuelink.js';
import { S, selGame, setSelGame, viewingOther } from './state.js';
import { gamecast } from './gamecast.js';
import { mg, renderGames } from './games.js';
import { openDialog } from './dialog.js';
import { termH } from './pop.js';

let range = 'ALL';
const RANGES = ['1H', '3H', '1D', '1W', 'ALL'], RANGE_MS = { '1H': 3.6e6, '3H': 3 * 3.6e6, '1D': 24 * 3.6e6, '1W': 7 * 24 * 3.6e6 };

/* ---------- display helpers shared by the props, players, game-card and market-tab modules ---------- */
const fin = x => typeof x === 'number' && isFinite(x);
const TIP_WIDE = 'Wide spread: bid and ask more than 10¢ apart';
// A price that is not a midpoint says what it is: the last trade, or the best ask or bid when only one side is quoted (then it is that quote, not a trade).
const SRC_TAG = { last: ['last', 'Last trade, no quote'], ask: ['ask', 'Only an ask quoted'], bid: ['bid', 'Only a bid quoted'] };
// The fair price of a price object: p when the snapshot has it, the old last-trade field only when p is undefined (older build).
let shownSel;
export function fairOf(o) {
  if (!o) return { p: null, src: null, wide: false };
  const p = o.p !== undefined ? o.p : o.last;
  return { p: fin(p) ? p : null, src: o.src || null, wide: !!o.wide };
}
// A chance is always a percent (nothing when the book is too wide or empty): muted with a dim suffix word when it is a last trade ("last"),
// a best ask or bid, and "wide" when bid and ask are far apart; each word opens its explanation (pop.js).
export function chanceH(o) {
  const q = fairOf(o);
  if (o && o.miss && o.src === 'box') return '<span class="mut">missed</span>';   // a finished game decided from the box score
  if (q.p == null) return '<span class="mut">–</span>';
  const tg = SRC_TAG[q.src];
  return `<span class="mkp${tg ? ' mlast' : ''}"${tg ? ` title="${esc(tg[1])}"` : ''}>${pct(q.p)}</span>${tg ? termH(tg[0], tg[1], 'msfx', tg[1]) : ''}${q.wide ? termH('wide', TIP_WIDE, 'msfx mwide', TIP_WIDE) : ''}`;
}
export const chanceTxt = o => { const q = fairOf(o); return q.p == null ? '–' : pct(q.p) + (SRC_TAG[q.src] ? ` (${SRC_TAG[q.src][0] === 'last' ? 'last trade' : SRC_TAG[q.src][0]})` : '') + (q.wide ? ' (wide spread)' : ''); };
// Change in points and its baseline: always the snapshot's chg (the one change rule, mktprice.change), never recomputed here, so a chip
// and its ladder row can not disagree. Kalshi's baseline (chgBase 'prevClose') is its price of 24 hours ago. The chip's suffix is the short
// baseline ("▲3 24h", it fits a game card column); its popover and the chip's title say it in full.
// A Kalshi prop whose game has started is measured against its price at kickoff instead (chgBase 'kickoff', mktprice.pickProps).
// A price change is in cents (percentage points of the price), never "points": in this app points are fantasy points (AC-03).
const CHG_BASE = { prevClose: ['24 hours ago', '24h', 'The change in cents vs the price of 24 hours ago'], '1h': ['1 hour ago', '1h', 'The change in cents in the last hour'],
  kickoff: ['kickoff', 'vs kickoff', 'The change in cents since kickoff'] };
// The words for a prop ladder's Change column: [short label, tooltip]. One baseline per ladder: its Kalshi rungs all carry the same chgBase.
export const chgCol = it => (((it && it.ladder) || []).some(r => r.chgBase === 'kickoff') ? ['vs kickoff', 'Change in cents since kickoff (Kalshi\'s price in the last minutes before the game started). A line with no price at kickoff shows none.']
  : ['24h', 'Change in cents vs 24 hours ago. Once the game starts this becomes the change since kickoff.']);
const CHG_KIND = { quote: ' (midpoint vs midpoint)', trade: ' (last trade vs last trade)' };
export function chgPts(o) { return o ? chgRound(o.chg) : null; }
export function chgH(o, opt = {}) {
  if (opt.off) return '';
  const d = chgPts(o), b = CHG_BASE[(o && o.chgBase) || opt.base || 'prevClose'] || CHG_BASE.prevClose;
  if (d == null || d === 0) return `<span class="chg mut" title="${d === 0 ? 'No change' : 'No baseline to compare with'} vs ${b[0]}">–</span>`;
  const t = `${d > 0 ? '+' : '−'}${Math.abs(d)}¢ vs ${b[0]}${CHG_KIND[o.chgKind] || ''}`;
  // a screen reader hears "up 3 cents vs kickoff" instead of "black up-pointing triangle 3" run into the suffix (AC-13)
  return `<span class="chg ${d > 0 ? 'up' : 'dn'}" title="${t}"><span aria-hidden="true">${d > 0 ? '▲' : '▼'}${Math.abs(d)}</span><span class="vh">${d > 0 ? 'up' : 'down'} ${Math.abs(d)} cents vs ${b[0]}</span>${opt.sfx ? termH(b[1], b[2], 'cb') : ''}</span>`;
}
export const chgName = o => (CHG_BASE[o && o.chgBase] || CHG_BASE.prevClose)[0];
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
export const yesH = (o, off) => { const c = off ? null : yesCents(o); return c == null ? '<span class="yes none" title="No ask right now">–</span>' : `<span class="yes">${c}¢</span>`; };
export const noH = (o, off) => { const c = off ? null : noCents(o); return c == null ? '<span class="no none" title="No ask right now">–</span>' : `<span class="no">${c}¢</span>`; };
const cnt = v => v >= 1e6 ? (v / 1e6).toFixed(1) + 'M' : v >= 1e3 ? Math.round(v / 1e3) + 'K' : String(Math.round(v));
// Kalshi volume is in contracts, Polymarket volume in dollars.
export function volH(o) {
  const v = o && (o.volContracts != null ? o.volContracts : o.vol);
  if (!fin(v)) return '–';
  return (o.volUnit || 'contracts') === 'usd' ? money(v) : cnt(v) + ' contracts';
}
export const SLEEPER_LBL = 'Fantasy pts* (Kalshi, Sleeper PPR)', SLEEPER_TIP = "Kalshi settles this on Sleeper full-PPR scoring, not your league's";
// the short name of that line on a prop chip; the asterisk's footnote is under the Props card (props.js)
export const SLEEPER_CHIP = 'Fantasy pts*', SLEEPER_NOTE = "* Kalshi's line, Sleeper PPR scoring, not your league's.";
export const isSleeper = it => !!it && (it.scoring === 'sleeper-ppr' || it.ser === 'KXNFLFFPTS');   // the series itself is Sleeper-scored, whatever the snapshot's age
export const itemLabel = it => isSleeper(it) ? SLEEPER_LBL : it.label;
export const itemTitle = it => isSleeper(it) ? SLEEPER_TIP : '';
export const settledRung = m => !!m && (m.hit || m.miss || (m.status && m.status !== 'active'));
// The "delayed" tag of a market number that has stopped refreshing (kind: 'kalshi' | 'pm' | 'lines' | 'props'; thresholds in core.js). No age is printed.
export const ageH = (asOf, now, kind = 'props', live = false) => delayedH(isDelayed(asOf, now, kind, live));
// ' stl' (dimmed) for a delayed value's own element
export const stl = (asOf, now, kind, live) => (isDelayed(asOf, now, kind, live) ? ' stl' : '');
// The line under a player when Kalshi lists prices that were not used for the projection (main process: mktSkip), with the plain reason.
export function skipLine(p) {
  const sk = p && Array.isArray(p.mktSkip) ? p.mktSkip.filter(x => x && (x.label || x.line)) : [];
  const pc = v => !fin(v) ? '' : ` at ${pct(v)}`;
  return sk.length ? `<div class="sm mut mskip">Kalshi lists ${sk.map(x => `${esc([x.label, x.line].filter(Boolean).join(' '))}${pc(x.p)}${x.reason ? ` (${esc(x.reason)})` : ''}`).join(', ')}: not used</div>` : '';
}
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
  gs = gs.filter(g => g.kalshi || g.pm).sort((a, b) => so(a) - so(b));
  // a game opened from "Around the NFL" stays reachable (its GameCast and drives) although none of this matchup's players is in it
  const sel = selGame != null && (S.games || []).find(g => g.id === selGame);
  if (sel && !gs.includes(sel)) gs.push(sel);
  return gs;
}
function clk(g) { return g.state === 'in' ? clockQ(g.detail) : g.state === 'post' ? 'Final' : new Date(g.date).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' }); }

export function renderMarket() {
  const el = $('market');
  const gs = myGames();
  if (!gs.length) { setH(el, `<div class="h"><span>Markets</span></div><div class="mut">No Kalshi or Polymarket markets for ${viewingOther(S) ? `${esc(S.me.name)}'s` : 'your'} games right now.</div>`); return; }
  if (!gs.find(g => g.id === selGame)) setSelGame(gs[0].id);
  const g = gs.find(x => x.id === selGame);
  // the sidebar card of the game shown here drops its own small field (the big one is on this page): redraw the cards when the pick changes
  if (shownSel !== selGame) { const first = shownSel === undefined; shownSel = selGame; if (!first) { try { renderGames(); } catch {} } }
  loadHist(g.id);
  const k = g.kalshi || {}, pm = g.pm || {};
  const tabs = gs.map(x => `<button class="seg ${x.id === selGame ? 'on' : ''}" data-g="${esc(x.id)}"${SEG(x.id === selGame)}>${x.away.logo ? `<img class="nlg" src="${esc(x.away.logo)}" alt="">` : ''}${esc(x.away.ab)} @ ${x.home.logo ? `<img class="nlg" src="${esc(x.home.logo)}" alt="">` : ''}${esc(x.home.ab)} <span class="dim">${esc(x.state === 'in' ? clockQ(mg(x).detail) : x.state === 'post' ? 'F' : new Date(x.date).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }))}</span>${x.mine || !gs.some(y => y.mine) ? '' : ' <span class="chip" title="None of the players in this matchup is in this game">not in this matchup</span>'}</button>`).join('');
  const pill = g.state === 'in' ? `<span class="pill"><i></i>LIVE</span>` : g.state === 'post' ? `<span class="pill off"><i></i>FINAL</span>` : `<span class="pill off"><i></i>${esc(clk(g))}</span>`;
  const CA = C('chart-a'), CH = C('chart-b');
  const closed = !!pm.closed, pmCh = pm.chg !== undefined ? pm.chg : pm.ch1h;
  const pmSide = sd => { const f = pm.fair && pm.fair[sd]; return f || { p: pm[sd] }; };
  const pmChg = sd => ({ chg: pmCh == null ? null : sd === 'away' ? pmCh : -pmCh, chgBase: '1h' });
  const L = k.lines, now = S.t, live = g.state === 'in';
  // a venue that has stopped refreshing: its numbers are dimmed and tagged "delayed" (never an age)
  const kOld = isDelayed(k.asOf, now, 'kalshi', live), pOld = isDelayed(pm.asOf, now, 'pm', live), kS = kOld ? ' stl' : '', pS = pOld ? ' stl' : '';
  const leg = (t, sd, col, pmS) => { const useK = sd && fairOf(sd).p != null, q = useK ? sd : pmS, old = useK ? kOld : pOld; return `<div class="it"><span class="k"><i style="background:${col}"></i>${esc(t.loc ? t.loc + ' ' : '')}${esc(t.name)}</span><span class="v${old ? ' stl' : ''}" style="color:${col}">${chanceH(q)}${useK ? '' : fairOf(q).p != null ? '<i class="msfx" title="Polymarket price: Kalshi has none for this side now">Polymarket</i>' : ''}<span class="d">${sd ? chgH(sd, { sfx: 1 }) : ''}</span></span></div>`; };
  // one "paused" line for the card when a venue or Kalshi's spread and total has stopped refreshing; the numbers are dimmed (C2)
  const lOld = !!L && isDelayed(L.asOf, now, 'lines', live), lS = lOld ? ' stl' : '';
  const paused = pausedH([kOld || lOld ? 'Kalshi' : '', pOld ? 'Polymarket' : '']);
  const IMPL = 'Median of the Kalshi spread and total ladders, to half a point. Not a posted line.';
  const pmRow = r => { if (!r || !Array.isArray(r.px)) return ''; const p0 = fin(r.p) ? r.p : fin(r.px[0]) ? r.px[0] : null; if (p0 == null) return ''; const p1 = fin(r.p) ? 1 - r.p : fin(r.px[1]) ? r.px[1] : null; const s0 = `${chanceTxt({ p: p0 })}`, s1 = p1 == null ? '–' : chanceTxt({ p: p1 });
    return `<tr class="${pS.trim()}"><td><b>${esc(r.q)}</b> <span class="chip venue">Polymarket</span></td><td></td><td></td><td></td><td class="r sm">${esc(r.outs[0] || '')} <b>${s0}</b> · ${esc(r.outs[1] || '')} <b>${s1}</b></td><td class="r mut sm">${fin(r.vol) ? money(r.vol) : ''}</td></tr>`; };
  // DC-15: one table, two parts. Win: the team rows, the change inside the Chance cell. Lines: spread and total, whose percents are the
  // chance to cover or to go over, never in the Chance column. Volume: Kalshi in contracts, Polymarket in dollars, said once in the header.
  const kVol = x => { const v = x && (x.volContracts != null ? x.volContracts : x.vol); return !fin(v) ? '–' : (x.volUnit || 'contracts') === 'usd' ? money(v) : cnt(v); };
  const lineRows = `${L && L.margin != null ? `<tr class="${lS.trim()}"><td><b>Spread: ${esc(L.margin >= 0 ? g.home.name : g.away.name)} ${sgn(-Math.abs(L.margin))}</b> ${termH('Kalshi median', IMPL, 'mut sm')}</td><td></td><td></td><td></td><td class="r mut sm${lS}">${L.away != null ? `Kalshi score ${esc(g.away.ab)} ${half(L.away)} · ${esc(g.home.ab)} ${half(L.home)}${L.clamped ? ' (raised to the live score)' : ''}` : ''}</td><td></td></tr>` : ''}
    ${L && L.total != null ? `<tr class="${lS.trim()}"><td><b>Total points: O/U ${half(L.total)}</b> ${termH('Kalshi median', IMPL, 'mut sm')}</td><td></td><td></td><td></td><td></td><td></td></tr>` : ''}
    ${pmRow(pm.spread)}${pmRow(pm.total)}`;
  setH(el, `<div class="segs tabs">${tabs}</div>
    ${gamecast(g)}
    <div class="chart-head" id="mk-chart" style="margin-top:12px"><div class="leg">${leg(g.away, k.away, CA, pmSide('away'))}${leg(g.home, k.home, CH, pmSide('home'))}</div>
      <div class="segs">${RANGES.map(r => `<button class="seg rg ${r === range ? 'on' : ''}" data-r="${r}"${SEG(r === range)}>${r}</button>`).join('')}</div></div>
    <div id="cv" class="hvw"></div>
    <div class="mut sm" style="display:flex;gap:14px;margin:2px 0 10px"><span>━ Kalshi</span><span>┅ Polymarket</span>${paused ? `${paused}` : ''}${g.state === 'in' && g.sit.dd ? `<span style="margin-left:auto">${esc(g.sit.dd)}</span>` : ''}</div>
    <table class="mkt-t"><thead><tr><th>Team</th><th class="r">${termH('Chance', 'Fair price: the midpoint of the bid and ask. Only a last trade when nobody quotes both sides (tagged last). The arrow is the change vs the price of 24 hours ago (vs kickoff once the game has started, when the market says so).')}</th><th class="r" title="The price to buy Yes right now">Yes ask</th><th class="r" title="The price to buy No right now">No ask</th><th class="r">Polymarket <span class="dim sm">change vs 1h</span></th><th class="r" title="Kalshi volume is in contracts, Polymarket volume in dollars">Volume <span class="dim sm">Kalshi contracts · Poly $</span></th></tr></thead><tbody>
    ${[['away', g.away, CA], ['home', g.home, CH]].map(([sd, t, col]) => { const x = k[sd]; const ps = pmSide(sd); return `<tr><td><img class="tav" src="${esc(t.logo)}" alt=""><b>${esc(t.name)}</b> <span class="mut sm">${esc(t.rec)}</span></td><td class="r ct nw"><span class="pct${kS}" style="color:${col}">${x ? chanceH(x) : '–'}</span>${x && chgPts(x) ? ` <span class="${kS.trim()}">${chgH(x, { sfx: 1 })}</span>` : ''}</td><td class="r${kS}">${yesH(x)}</td><td class="r${kS}">${noH(x)}</td><td class="r"><b class="${pS.trim()}">${chanceH(ps)}</b>${closed ? ' <i class="mtag" title="This Polymarket market is closed">closed</i>' : ` <span class="sm">${chgH(pmChg(sd), { base: '1h', sfx: 1 })}</span>`}</td><td class="r mut">${kVol(x)}</td></tr>`; }).join('')}
    ${g.espnHomeWP != null ? `<tr class="espn-wp"><td><b>ESPN win chance</b> <span class="mut sm">ESPN's model, not a market</span></td><td class="r ct"><span class="pct">${pct(g.espnHomeWP >= .5 ? g.espnHomeWP : 1 - g.espnHomeWP)}</span></td><td></td><td></td><td class="r mut sm">${esc(g.away.ab)} ${pct(1 - g.espnHomeWP)} · ${esc(g.home.ab)} ${pct(g.espnHomeWP)}</td><td></td></tr>` : ''}
    ${lineRows.trim() ? `<tr class="mk-sec"><th colspan="6">Lines <span class="dim sm">spread and total: a percent here is the chance to cover or to go over, not to win</span></th></tr>${lineRows}` : ''}
    </tbody></table>`);
  el.querySelectorAll('[data-g]').forEach(b => b.onclick = () => { setSelGame(b.dataset.g); renderMarket(); });
  el.querySelectorAll('.rg').forEach(b => b.onclick = () => { range = b.dataset.r; renderMarket(); });
  drawChart(g, CA, CH);
}
function drawChart(g, CA, CH) {
  const now = Date.now();
  const cut = range === 'ALL' ? 0 : now - RANGE_MS[range];
  const clip = a => { const b = a.filter(x => x[0] >= cut); const before = a.filter(x => x[0] < cut).pop(); return before && cut ? [[cut, before[1]], ...b] : b; };
  const L = { ka: clip(series(g.id, 'kalshi', 'away')), kh: clip(series(g.id, 'kalshi', 'home')), pa: clip(series(g.id, 'pm', 'away')), ph: clip(series(g.id, 'pm', 'home')) };
  const all = Object.values(L).flat();
  const W = Math.max(300, $('cv').clientWidth || 800), H = 250, pl = 6, pr = 46, pt = 12, pb = 26, iw = W - pl - pr, ih = H - pt - pb;
  const t0 = all.length ? Math.min(...all.map(x => x[0])) : now - 3.6e6, t1 = Math.max(now, t0 + 60000);
  const X = t => pl + iw * (t - t0) / (t1 - t0), Y = p => pt + ih * (1 - p);
  const step = a => { if (!a.length) return ''; let s = `M${X(a[0][0]).toFixed(1)},${Y(a[0][1]).toFixed(1)}`; for (let i = 1; i < a.length; i++) s += `H${X(a[i][0]).toFixed(1)}V${Y(a[i][1]).toFixed(1)}`; return s + `H${X(t1).toFixed(1)}`; };
  const grid = [0, .25, .5, .75, 1].map(p => `<line x1="${pl}" x2="${pl + iw}" y1="${Y(p)}" y2="${Y(p)}" ${p === .5 ? `stroke="${C('axis2')}"` : `stroke="${C('grid')}" stroke-dasharray="2 4"`}/><text x="${W - 4}" y="${Y(p) + 4}" text-anchor="end" font-size="12" fill="${C('axis')}">${p * 100}%</text>`).join('');
  let ticks = '';
  for (let i = 0; i <= 4; i++) { const t = t0 + (t1 - t0) * i / 4; ticks += `<text x="${X(t)}" y="${H - 6}" text-anchor="${i === 0 ? 'start' : i === 4 ? 'end' : 'middle'}" font-size="12" fill="${C('axis')}">${esc(axisTime(t, t1 - t0))}</text>`; }
  const kick = new Date(g.date).getTime();
  const kl = kick > t0 && kick < t1 ? `<line x1="${X(kick)}" x2="${X(kick)}" y1="${pt}" y2="${pt + ih}" stroke="${C('axis2')}"/><text x="${X(kick) + 4}" y="${pt + 10}" font-size="12" fill="${C('axis')}">Kickoff</text>` : '';
  const end = (a, col) => a.length ? `<circle cx="${X(t1)}" cy="${Y(a[a.length - 1][1])}" r="4.5" fill="${col}"/>` : '';
  const body = `${grid}${ticks}${kl}
    <path d="${step(L.pa)}" fill="none" stroke="${CA}" stroke-width="1.4" stroke-dasharray="4 3" opacity=".75"/>
    <path d="${step(L.ph)}" fill="none" stroke="${CH}" stroke-width="1.4" stroke-dasharray="4 3" opacity=".75"/>
    <path d="${step(L.ka)}" fill="none" stroke="${CA}" stroke-width="2.4"/>
    <path d="${step(L.kh)}" fill="none" stroke="${CH}" stroke-width="2.4"/>
    ${end(L.ka.length ? L.ka : L.pa, CA)}${end(L.kh.length ? L.kh : L.ph, CH)}
    ${all.length < 2 ? `<text x="${pl + iw / 2}" y="${pt + 18}" text-anchor="middle" font-size="12" fill="${C('axis')}">${remoteH[g.id] ? 'No price history to show yet' : 'Loading price history…'}</text>` : ''}`;
  charts.game = { wrap: $('cv'), geo: { W, t0, t1, pl, iw, pt, ih }, lines: [
    { name: g.away.name + ' · Kalshi', col: CA, pts: L.ka }, { name: g.home.name + ' · Kalshi', col: CH, pts: L.kh },
    { name: g.away.name + ' · Polymarket', col: CA, pts: L.pa, dash: 1 }, { name: g.home.name + ' · Polymarket', col: CH, pts: L.ph, dash: 1 }],
    svg: x => `<svg class="chart-svg" data-hv="game" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Win chance by market over time">${body}${x}</svg>` };
  paintChart('game');
}

// A time-axis label: the clock time over a short span, the weekday and hour over most of a day ("Thu 8 PM"), so a multi-day axis
// never reads as clock times out of order (DS-09; the win chart in matchup.js uses the same rule).
export const axisTime = (t, span) => span > 6 * 24 * 3.6e6 ? new Date(t).toLocaleDateString([], { month: 'short', day: 'numeric' }) : span > 20 * 3.6e6 ? new Date(t).toLocaleString([], { weekday: 'short', hour: 'numeric' }).replace(',', '') : new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

/* ---------- hover crosshair (Kalshi-style) ---------- */
// The crosshair and its tooltip are part of the chart markup and the hover position is a time, so each snapshot patches the same
// nodes and the tooltip stays on the moment the reader is pointing at (the win-chance chart in matchup.js works the same way).
const hover = {}, charts = {}, hvRaf = {};
const at = (pts, t) => { let v = null; for (const p of pts) { if (p[0] <= t) v = p[1]; else break; } return v; };
function crosshair(id) {
  const c = charts[id], th = hover[id];
  if (!c || th == null) return { svg: '', tip: '' };
  const { geo } = c, t = Math.max(geo.t0, Math.min(geo.t1, th)), x = geo.pl + (t - geo.t0) / (geo.t1 - geo.t0) * geo.iw;
  let dots = '', rows = '';
  for (const l of c.lines) {
    const v = at(l.pts || [], t); if (v == null) continue;
    dots += `<circle class="hvx" cx="${x}" cy="${geo.pt + geo.ih * (1 - v)}" r="${l.dash ? 3 : 4.5}" fill="${l.col}" stroke="${C('ring')}" stroke-width="1.5"/>`;
    rows += `<div><i style="background:${l.col};${l.dash ? 'opacity:.6' : ''}"></i>${esc(l.name)} <b>${pct(v)}</b></div>`;
  }
  const pos = x / geo.W > 0.6 ? `right:${((1 - x / geo.W) * 100).toFixed(2)}%;margin-right:12px` : `left:${(x / geo.W * 100).toFixed(2)}%;margin-left:12px`;
  return { svg: `<line class="hvx" x1="${x}" x2="${x}" y1="${geo.pt}" y2="${geo.pt + geo.ih}" stroke="${C('mut')}" stroke-dasharray="3 3"/>${dots}`, tip: `<div class="ctip" style="${pos};top:10px"><div class="mut">${new Date(t).toLocaleString([], geo.t1 - t > 6 * 24 * 3.6e6 ? { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' } : { weekday: 'short', hour: 'numeric', minute: '2-digit' })}</div>${rows}</div>` };
}
function paintChart(id) { const c = charts[id]; if (!c || !c.wrap || !c.wrap.isConnected) return; const x = crosshair(id); setH(c.wrap, c.svg(x.svg) + x.tip); }
if (typeof document !== 'undefined') {
  document.addEventListener('mousemove', e => {
    const svg = e.target.closest && e.target.closest('svg[data-hv]'); if (!svg) return;
    const id = svg.dataset.hv, c = charts[id]; if (!c) return;
    const r = svg.getBoundingClientRect(), f = ((e.clientX - r.left) / r.width * c.geo.W - c.geo.pl) / c.geo.iw;
    hover[id] = c.geo.t0 + Math.max(0, Math.min(1, f)) * (c.geo.t1 - c.geo.t0);
    if (!hvRaf[id]) hvRaf[id] = requestAnimationFrame(() => { hvRaf[id] = 0; paintChart(id); });
  });
  document.addEventListener('mouseout', e => {
    const svg = e.target.closest && e.target.closest('svg[data-hv]'); if (!svg || (e.relatedTarget && e.relatedTarget.closest && e.relatedTarget.closest('svg[data-hv]') === svg)) return;
    const id = svg.dataset.hv; delete hover[id]; paintChart(id);
  });
}

/* ---------- market chart modal (any Kalshi market, with the prop's full ladder beside the chart) ---------- */
let openTok = 0;
export const MH_RETRY_MS = 10000;
function ladderOf(tk) {
  for (const arr of Object.values((S && S.propsById) || {})) for (const it of arr) if ((it.ladder || []).some(r => r.ticker === tk)) return it;
  return null;
}
// The venue of a rung, as a link to that line's page on the venue's site (system browser) when there is one.
function venueH(m) {
  const v = m.venue || 'Kalshi', u = venueUrl(m);
  return u ? `<span class="lnk vlnk" ${RB} data-ext="${esc(u)}" title="${esc(`Open this market on ${v} in your browser`)}">${esc(v)} <span aria-hidden="true">↗</span></span>` : esc(v);
}
function ladderTable(it, tk) {
  const sl = isSleeper(it);
  return `<div class="mlad"><div class="sm mut" style="margin:10px 0 4px"><b${sl ? ` title="${SLEEPER_TIP}"` : ''}>${esc(itemLabel(it))}</b> ladder · ${sl ? esc(SLEEPER_TIP) : 'chance and the price to buy Yes or No now'} ${ageH(it.asOf, S && S.t)}</div>
    <table class="sm ladt"><thead><tr><th>Line</th><th class="r">Chance</th><th class="r">${termH('Change', chgCol(it)[1])} <span class="dim">${chgCol(it)[0]}</span></th><th class="r">Yes ask</th><th class="r">No ask</th><th class="r">Venue</th></tr></thead><tbody>
    ${it.ladder.map(m => { const off = settledRung(m); return `<tr class="${m.ticker === tk ? 'cur' : ''}"><td><b>${esc(m.line)}</b></td><td class="r">${chanceH(m)}</td><td class="r">${chgH(m, { off })}</td><td class="r">${yesH(m, off)}</td><td class="r">${noH(m, off)}</td><td class="r mut">${venueH(m)}</td></tr>`; }).join('')}
    </tbody></table></div>`;
}
// The headline is the snapshot's fair price for this rung (the number the ladder table shows), redrawn as snapshots arrive; the chart sits below it.
let mtk = null, mHist = null;   // ticker of the open chart modal; its first price, its start time and its last candle once the history has loaded
function modalHead() {
  const { first, since, lb } = mHist, it = ladderOf(mtk), rung = it && it.ladder.find(r => r.ticker === mtk);
  const off = settledRung(rung), fp = rung ? fairOf(rung).p : lb[1], d = fp == null ? null : chgRound(fp - first);
  const bid = rung && fin(rung.bid) ? rung.bid : fin(lb[2]) ? lb[2] : null, ask = rung && fin(rung.ask) ? rung.ask : fin(lb[3]) ? lb[3] : null;
  const dh = d === 0 ? `<span class="chg mut" title="No change since ${esc(since)}">–</span>` : d == null ? '' : `<span class="chg ${d > 0 ? 'up' : 'dn'}" title="${d > 0 ? '+' : '−'}${Math.abs(d)}¢ since ${esc(since)}">${d > 0 ? '▲' : '▼'}${Math.abs(d)}</span>`;
  return `<div class="it"><span class="k"><i style="background:var(--mkt)"></i>Yes chance</span><span class="v cmk">${rung ? chanceH(rung) : pct(fp)}${off || d == null ? '' : `<span class="d">${dh}</span><span class="mut sm" style="margin-left:6px">since ${esc(since)}</span>`}</span></div>${bid != null && ask != null ? `<div class="it"><span class="k">Bid / Ask</span><span class="v" style="font-size:22px">${Math.round(bid * 100)}¢ / ${Math.round(ask * 100)}¢</span></div>` : ''}`;
}
export function refreshModal() {
  if (mtk == null) return;
  const it = ladderOf(mtk), l = $('mlad'), h = $('mhead');
  if (it && l) setH(l, ladderTable(it, mtk));
  if (mHist && h) setH(h, modalHead());
}
export async function openMarket(ticker, label) {
  const tok = ++openTok;
  const item = ladderOf(ticker);
  mtk = ticker; mHist = null;
  const dlg = openDialog(`<div class="dlg wide"><div class="dlg-h"><h2 id="mTitle">${esc(label || ticker)}</h2><button id="mClose">Close</button></div><div class="mut sm" style="margin:4px 0 10px">Kalshi price history <details class="mdet"><summary>Details</summary>Market id: ${esc(ticker)}</details></div><div id="mcv"><div class="mut">Loading price history…</div></div><div id="mlad">${item ? ladderTable(item, ticker) : ''}</div></div>`, { labelledBy: 'mTitle', onClose: () => { openTok++; mtk = null; mHist = null; delete charts.modal; delete hover.modal; } });
  $('mClose').onclick = () => dlg.close();
  const load = async () => { try { return (await window.fl.mhist(ticker)) || []; } catch { return null; } };
  let h = await load();
  // a newer open, a close, or something else using the modal: this answer is not for what is on screen
  let el = $('mcv'); if (tok !== openTok || !el) return;
  // no history: say so and ask once more 10 s later while the chart is still open (the app recovers by itself, no retry step; AC-18)
  if (h === null || (h.error && !Array.isArray(h))) {
    setH(el, '<div class="mut">Price history isn\'t available right now. It will show here when Kalshi answers.</div>');
    await new Promise(r => setTimeout(r, MH_RETRY_MS));
    if (tok !== openTok) return;
    h = await load(); el = $('mcv');
    if (tok !== openTok || !el || h === null || (h.error && !Array.isArray(h))) return;
  }
  const pts = (Array.isArray(h) ? h : []).filter(x => x && fin(x[0]) && fin(x[1]));
  if (pts.length < 2) { setH(el, '<div class="mut">Not enough trading history yet for this line.</div>'); return; }
  const last = pts[pts.length - 1][1], first = pts[0][1];
  const base = pts[0][7] && fin(pts[0][7].ts) ? pts[0][7].ts : pts[0][0];
  const since = new Date(base).toLocaleString([], { weekday: (Date.now() - base) > 86400000 ? 'short' : undefined, hour: 'numeric', minute: '2-digit' });
  const W = Math.max(500, el.clientWidth || 800), H = 280, pl = 6, pr = 46, pt = 12, pb = 26, iw = W - pl - pr, ih = H - pt - pb;
  const t0 = pts[0][0], t1 = Math.max(Date.now(), pts[pts.length - 1][0]);
  const X = t => pl + iw * (t - t0) / (t1 - t0), Y = p => pt + ih * (1 - p);
  let path = `M${X(pts[0][0])},${Y(pts[0][1])}`; for (let i = 1; i < pts.length; i++) path += `H${X(pts[i][0])}V${Y(pts[i][1])}`; path += `H${X(t1)}`;
  const grid = [0, .25, .5, .75, 1].map(p => `<line x1="${pl}" x2="${pl + iw}" y1="${Y(p)}" y2="${Y(p)}" ${p === .5 ? `stroke="${C('axis2')}"` : `stroke="${C('grid')}" stroke-dasharray="2 4"`}/><text x="${W - 4}" y="${Y(p) + 4}" text-anchor="end" font-size="12" fill="${C('axis')}">${p * 100}%</text>`).join('');
  let ticks = ''; for (let i = 0; i <= 4; i++) { const t = t0 + (t1 - t0) * i / 4; ticks += `<text x="${X(t)}" y="${H - 6}" text-anchor="${i === 0 ? 'start' : i === 4 ? 'end' : 'middle'}" font-size="12" fill="${C('axis')}">${esc(axisTime(t, t1 - t0))}</text>`; }
  mHist = { first, since, lb: pts[pts.length - 1] };
  setH(el, `<div class="leg" id="mhead">${modalHead()}</div>
    <div id="mcv2" class="hvw"></div>
    <div class="mut sm" style="margin-top:4px">Midpoint of bid and ask; the last trade where nobody quotes both sides.</div>`);
  const body = `${grid}${ticks}<path d="${path}" fill="none" stroke="${C('mkt')}" stroke-width="2.4"/><circle cx="${X(t1)}" cy="${Y(last)}" r="4.5" fill="${C('mkt')}"/>`;
  charts.modal = { wrap: $('mcv2'), geo: { W, t0, t1, pl, iw, pt, ih }, lines: [{ name: 'Yes', col: C('mkt'), pts }],
    svg: x => `<svg data-hv="modal" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" class="mchart" role="img" aria-label="Yes chance over time">${body}${x}</svg>` };
  paintChart('modal');
}
