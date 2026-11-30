/* Matchup market panel: Kalshi/Polymarket price history, the market chart, hover crosshair and the any-market modal. */

import { setH, $, C, esc, f1, pc, arrow, money, half, sgn } from './core.js';
import { S, selGame, setSelGame } from './state.js';
import { gamecast } from './gamecast.js';

let range = 'ALL';

const liveH = {}, remoteH = {}, histReq = {};
export function recordLive(d) {
  for (const g of d.games || []) {
    const k = g.kalshi, pm = g.pm;
    if (!k && !pm) continue;
    const a = liveH[g.id] || (liveH[g.id] = []);
    a.push({ t: d.t, ka: k && k.away ? k.away.last : null, kh: k && k.home ? k.home.last : null, pa: pm ? pm.away : null, ph: pm ? pm.home : null });
    if (a.length > 3000) a.shift();
  }
}
async function loadHist(gid) {
  if (histReq[gid] && Date.now() - histReq[gid] < 90000) return;
  histReq[gid] = Date.now();
  try { const h = await window.fl.history(gid); if (h) { remoteH[gid] = h; if (selGame === gid) renderMarket(); } } catch {}
}
function series(gid, src, side) {
  const r = (remoteH[gid] && remoteH[gid][src] && remoteH[gid][src][side]) || [];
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
  const kd = sd => sd && sd.last != null && sd.prev != null ? Math.round((sd.last - sd.prev) * 100) : 0;
  const CA = C('chart-a'), CH = C('chart-b');
  const leg = (t, sd, col, pmP) => `<div class="it"><span class="k"><i style="background:${col}"></i>${esc(t.loc ? t.loc + ' ' : '')}${esc(t.name)}</span><span class="v" style="color:${col}">${sd && sd.last != null ? pc(sd.last) + '%' : pmP != null ? pc(pmP) + '%' : '–'}<span class="d">${sd ? arrow(kd(sd)) : ''}</span></span></div>`;
  setH(el, `<div class="segs tabs">${tabs}</div>
    <div class="hero-top" style="margin-top:12px"><div class="tile" style="background:transparent"><img src="${esc(g.away.logo)}" alt="" style="width:40px;height:40px"></div><div><div class="kick">Pro football · ${esc(g.tv || 'NFL')}</div><h1>${esc(g.away.name)} at ${esc(g.home.name)} <span class="mut" style="font-weight:600">${g.state === 'pre' ? '' : g.away.score + '–' + g.home.score}</span></h1></div>${pill}</div>
    ${gamecast(g)}
    <div class="chart-head" style="margin-top:12px"><div class="leg">${leg(g.away, k.away, CA, pm.away)}${leg(g.home, k.home, CH, pm.home)}</div>
      <div class="segs">${['1H', '3H', 'ALL'].map(r => `<button class="seg rg ${r === range ? 'on' : ''}" data-r="${r}">${r}</button>`).join('')}</div></div>
    <div id="cv"></div>
    <div class="mut sm" style="display:flex;gap:14px;margin:2px 0 10px"><span>━ Kalshi</span><span>┅ Polymarket</span>${g.state === 'in' && g.sit.dd ? `<span style="margin-left:auto">${esc(g.sit.dd)}</span>` : ''}</div>
    <table><thead><tr><th>Team</th><th class="r">Chance</th><th class="r">Change</th><th class="r">Kalshi</th><th class="r"></th><th class="r">Polymarket</th><th class="r">Volume</th></tr></thead><tbody>
    ${[['away', g.away, CA], ['home', g.home, CH]].map(([sd, t, col]) => { const x = k[sd]; const pp = pm[sd]; return `<tr><td><img class="tav" src="${esc(t.logo)}" alt=""><b>${esc(t.name)}</b> <span class="mut sm">${esc(t.rec)}</span></td><td class="r ct"><span class="pct" style="color:${col}">${x && x.last != null ? pc(x.last) + '%' : '–'}</span></td><td class="r">${x ? arrow(kd(x)) : '–'}</td><td class="r"><span class="yes">Yes ${x && x.ask != null ? pc(x.ask) + '¢' : '–'}</span></td><td class="r"><span class="no">No ${x && x.noAsk != null ? pc(x.noAsk) + '¢' : '–'}</span></td><td class="r"><b>${pp != null ? pc(pp) + '%' : '–'}</b>${pm.ch1h != null && sd === 'away' ? ` <span class="sm">${arrow(Math.round(pm.ch1h * 100))}</span>` : pm.ch1h != null ? ` <span class="sm">${arrow(-Math.round(pm.ch1h * 100))}</span>` : ''}</td><td class="r mut">${money(x && x.vol)}</td></tr>`; }).join('')}
    ${k.lines && k.lines.margin != null ? `<tr><td><b>Spread: ${esc(k.lines.margin >= 0 ? g.home.name : g.away.name)} ${sgn(-Math.abs(k.lines.margin))}</b> <span class="mut sm">Kalshi</span></td><td></td><td></td><td></td><td></td><td class="r mut sm">${k.lines.away != null ? `implied ${esc(g.away.ab)} ${f1(k.lines.away)} · ${esc(g.home.ab)} ${f1(k.lines.home)}` : ''}</td><td></td></tr>` : ''}
    ${k.lines && k.lines.total != null ? `<tr><td><b>Total points: O/U ${half(k.lines.total)}</b> <span class="mut sm">Kalshi</span></td><td></td><td></td><td></td><td></td><td></td><td></td></tr>` : ''}
    ${pm.spread ? `<tr><td><b>${esc(pm.spread.q)}</b> <span class="mut sm">Polymarket</span></td><td class="r ct"><span class="pct">${pc(pm.spread.px[0])}%</span></td><td></td><td></td><td></td><td class="r mut sm">${esc(pm.spread.outs[0] || '')} ${pc(pm.spread.px[0])}% · ${esc(pm.spread.outs[1] || '')} ${pc(pm.spread.px[1])}%</td><td></td></tr>` : ''}
    ${pm.total ? `<tr><td><b>${esc(pm.total.q)}</b> <span class="mut sm">Polymarket</span></td><td class="r ct"><span class="pct">${pc(pm.total.px[0])}%</span></td><td></td><td></td><td></td><td class="r mut sm">${esc(pm.total.outs[0] || '')} ${pc(pm.total.px[0])}% · ${esc(pm.total.outs[1] || '')} ${pc(pm.total.px[1])}%</td><td></td></tr>` : ''}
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
    ${all.length < 2 ? `<text x="${pl + iw / 2}" y="${pt + 18}" text-anchor="middle" font-size="12" fill="${C('axis')}">Loading price history…</text>` : ''}</svg>`);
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

/* ---------- market chart modal (any Kalshi market) ---------- */
export async function openMarket(ticker, label) {
  const m = $('modal');
  m.classList.remove('hid');
  setH(m, `<div class="dlg wide"><div style="display:flex;justify-content:space-between;align-items:center"><h2 style="margin:0">${esc(label || ticker)}</h2><button id="mClose">Close</button></div><div class="mut sm" style="margin:4px 0 10px">Kalshi · ${esc(ticker)}</div><div id="mcv"><div class="mut">Loading price history…</div></div></div>`);
  const close = () => { m.classList.add('hid'); setH(m, ''); };
  $('mClose').onclick = close; m.onclick = e => { if (e.target === m) close(); };
  const h = (await window.fl.mhist(ticker)) || [];
  const el = $('mcv'); if (!el) return;
  const pts = h.filter(x => x[1] != null);
  if (pts.length < 2) { setH(el, '<div class="mut">Not enough trading history yet for this line.</div>'); return; }
  const last = pts[pts.length - 1][1], first = pts[0][1], d = Math.round((last - first) * 100);
  const W = Math.max(500, el.clientWidth || 800), H = 280, pl = 6, pr = 46, pt = 12, pb = 26, iw = W - pl - pr, ih = H - pt - pb;
  const t0 = pts[0][0], t1 = Math.max(Date.now(), pts[pts.length - 1][0]);
  const X = t => pl + iw * (t - t0) / (t1 - t0), Y = p => pt + ih * (1 - p);
  let path = `M${X(pts[0][0])},${Y(pts[0][1])}`; for (let i = 1; i < pts.length; i++) path += `H${X(pts[i][0])}V${Y(pts[i][1])}`; path += `H${X(t1)}`;
  const grid = [0, .25, .5, .75, 1].map(p => `<line x1="${pl}" x2="${pl + iw}" y1="${Y(p)}" y2="${Y(p)}" stroke="${C('grid')}" stroke-dasharray="2 4"/><text x="${W - 4}" y="${Y(p) + 4}" text-anchor="end" font-size="11" fill="${C('axis')}">${p * 100}%</text>`).join('');
  let ticks = ''; for (let i = 0; i <= 4; i++) { const t = t0 + (t1 - t0) * i / 4; ticks += `<text x="${X(t)}" y="${H - 6}" text-anchor="${i === 0 ? 'start' : i === 4 ? 'end' : 'middle'}" font-size="11" fill="${C('axis')}">${new Date(t).toLocaleString([], { weekday: (t1 - t0) > 86400000 ? 'short' : undefined, hour: 'numeric', minute: '2-digit' })}</text>`; }
  const lb = h[h.length - 1];
  setH(el, `<div class="leg"><div class="it"><span class="k"><i style="background:var(--me)"></i>Yes</span><span class="v g">${pc(last)}%<span class="d">${arrow(d)}</span></span></div>${lb[2] != null ? `<div class="it"><span class="k">Bid / Ask</span><span class="v" style="font-size:22px">${pc(lb[2])}¢ / ${pc(lb[3])}¢</span></div>` : ''}</div>
    <div id="mcv2"><svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" style="width:100%;height:auto;display:block;margin-top:6px">${grid}${ticks}<path d="${path}" fill="none" stroke="${C('me')}" stroke-width="2.4"/><circle cx="${X(t1)}" cy="${Y(last)}" r="4.5" fill="${C('me')}"/></svg></div>`);
  hoverize($('mcv2'), 'modal', { W, H, t0, t1, pl, iw, pt, ih }, [{ name: 'Yes', col: C('me'), pts }]);
}
