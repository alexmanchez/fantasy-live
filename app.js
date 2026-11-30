/* flicker-free DOM updates: only patch what changed */
const KEEP = new Set(['cv', 'wpcv', 'mcv', 'mcv2']);
function setH(el, html) {
  if (!el) return;
  if (el._h === html) return;
  el._h = html;
  if (typeof morphdom !== 'function') { el.innerHTML = html; return; }
  const top = el;
  morphdom(el, '<div>' + html + '</div>', { childrenOnly: true,
    onBeforeElUpdated: (from, to) => { if (from.tagName === 'CANVAS' && from.id && from.id === to.id) return false; if (from !== top && from.id && KEEP.has(from.id) && from.childNodes.length && !to.childNodes.length) return false; if (from.isEqualNode && from.isEqualNode(to)) return false; return true; },
    onBeforeNodeDiscarded: n => !(n.classList && n.classList.contains('celeb')) });
}
/* Fantasy Live renderer */
const $ = id => document.getElementById(id);
/* theme colors for SVG attributes (presentation attributes can't use var()); cached per theme */
const _tc = {};
const C = k => { const t = document.documentElement.dataset.theme || 'dark', m = _tc[t] || (_tc[t] = {}); return m[k] || (m[k] = getComputedStyle(document.documentElement).getPropertyValue('--' + k).trim()); };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const f1 = n => (Math.round((n || 0) * 10) / 10).toFixed(1);
const pc = p => Math.round((p || 0) * 100);
const arrow = d => d > 0 ? `<span class="chg g">▲${Math.abs(d)}</span>` : d < 0 ? `<span class="chg p">▼${Math.abs(d)}</span>` : `<span class="chg mut">–</span>`;
let S = null, range = 'ALL';

const BALL = (x, y, s = 1) => `<g transform="translate(${x},${y}) scale(${s})"><ellipse cx="0" cy="5.5" rx="7" ry="1.6" fill="rgba(0,0,0,.35)"/><ellipse rx="7.2" ry="4.4" fill="#8b4a1c" stroke="#4a2408" stroke-width=".8"/><path d="M-4.6 -2.2 A7 4 0 0 1 -4.6 2.2 M4.6 -2.2 A7 4 0 0 0 4.6 2.2" stroke="#f2e6d8" stroke-width=".6" fill="none"/><line x1="-2.6" x2="2.6" y1="0" y2="0" stroke="#fff" stroke-width=".8"/><path d="M-1.6 -1.1v2.2M0 -1.1v2.2M1.6 -1.1v2.2" stroke="#fff" stroke-width=".6"/></g>`;
const TILE = `<svg width="30" height="30" viewBox="0 0 24 24"><ellipse cx="12" cy="12" rx="9" ry="5.6" transform="rotate(-35 12 12)" fill="#8b4a1c" stroke="#4a2408"/><path d="M8.6 14.6l6.8-5.2M10.4 11.8l1.2 1.4M11.7 10.8l1.2 1.4M13 9.8l1.2 1.4" stroke="#fff" stroke-width="1.1" stroke-linecap="round"/></svg>`;

document.addEventListener('error', e => { if (e.target && e.target.tagName === 'IMG') e.target.style.visibility = 'hidden'; }, true);
let lastKey = '';
window.fl.onData(d => { const k = JSON.stringify({ ...d, t: 0 }); S = d; if (k === lastKey) return; lastKey = k; recordLive(d); render(); try { checkCelebrations(); } catch {} });
$('bLogin').onclick = () => window.fl.login();
$('bFs').onclick = () => window.fl.fullscreen();
const themeLbl = () => { $('thFlip').setAttribute('aria-checked', document.documentElement.dataset.theme === 'light' ? 'true' : 'false'); };
themeLbl();
$('thFlip').onclick = () => {
  const light = document.documentElement.dataset.theme !== 'light';
  if (light) document.documentElement.dataset.theme = 'light'; else delete document.documentElement.dataset.theme;
  try { localStorage.setItem('fl.theme', light ? 'light' : 'dark'); } catch {}
  themeLbl();
};
$('bSet').onclick = openSettings;
let view = 'match', selPlayer = null, showBench = false;
let showWP = true; try { showWP = localStorage.getItem('showWP') !== '0'; } catch {}
function setView(v) { view = v; $('vMatch').classList.toggle('hid', v !== 'match'); $('vPlayers').classList.toggle('hid', v !== 'players'); $('vSeason').classList.toggle('hid', v !== 'season'); const vm = $('vMarket'), nm = $('nMarket'); if (vm) vm.classList.toggle('hid', v !== 'market'); if (nm) nm.classList.toggle('on', v === 'market'); if (v === 'market' && S && window.mktView) window.mktView.render(); $('nMatch').classList.toggle('on', v === 'match'); $('nPlayers').classList.toggle('on', v === 'players'); $('nSeason').classList.toggle('on', v === 'season'); if (v === 'players' && S) renderPlayers(); if (v === 'season' && S) renderSeason(); window.scrollTo(0, 0); if (v === 'match' && S) renderMarket(); }
$('nMatch').onclick = () => setView('match');
$('nPlayers').onclick = () => { selPlayer = null; setView('players'); };
$('nSeason').onclick = () => setView('season');
if ($('nMarket')) $('nMarket').onclick = () => setView('market');
document.addEventListener('click', e => {
  const mu = e.target.closest('[data-mu]'); if (mu) { focusTeam(Number(mu.dataset.mu)); return; }
  const tk = e.target.closest('[data-tk]'); if (tk) { e.stopPropagation(); openMarket(tk.dataset.tk, tk.dataset.lbl || ''); return; }
  const mk = e.target.closest('[data-mkp]'); if (mk) { e.stopPropagation(); if (window.mktView) window.mktView.select(Number(mk.dataset.mkp)); openMu = null; $('modal').classList.add('hid'); setH($('modal'), ''); setView('market'); return; }
  const t = e.target.closest('[data-pid]'); if (t) { selPlayer = Number(t.dataset.pid); openMu = null; $('modal').classList.add('hid'); setH($('modal'), ''); setView('players'); return; }
  const g = e.target.closest('[data-gid]'); if (g && !e.target.closest('#market') && !e.target.closest('.gcast')) { selGame = g.dataset.gid; setView('match'); renderMarket(); setTimeout(() => $('market').scrollIntoView({ behavior: 'smooth', block: 'start' }), 30); }
}, true);
window.addEventListener('resize', () => S && renderMarket());
// No "updated Xs ago" timer: the app just stays live. Only say something if snapshots stop arriving (F5 still forces a refresh).
setInterval(() => { const stale = S && Date.now() - S.t > 15000, el = $('upd'); el.textContent = stale ? 'Reconnecting…' : ''; el.title = stale ? 'No fresh data for ' + Math.round((Date.now() - S.t) / 1000) + ' seconds. The app keeps retrying; press F5 to force a refresh.' : ''; }, 1000);

function render() {
  const d = S;
  $('bLogin').style.display = d.needLogin ? '' : 'none';
  const ban = $('banner');
  if (d.needLogin) { ban.className = ''; setH(ban, `Sign in to ESPN once (button at top right) so the app can read your league. NFL games and Kalshi prices show below in the meantime.`); }
  else if (d.errors && d.errors.length) { ban.className = 'err'; ban.textContent = d.errors.join(' · '); }
  else setH(ban, '');
  $('crumb').textContent = d.week ? `${d.leagueName || 'League'} · Week ${d.week}` : 'NFL live';
  renderStrip(); renderHero(); renderFeed(); if (openMu != null && openMatchup.redraw) openMatchup.redraw(); renderH2H(); renderMarket(); renderProps(); renderInsights(); renderLeague(); renderGames(); if (view === 'players') renderPlayers(); if (view === 'market' && window.mktView) window.mktView.render(); if (view === 'season') renderSeason();
}

function renderHero() {
  const d = S, el = $('hero');
  setTimeout(drawWP);
  setTimeout(() => { const b = $('tWP'); if (b) b.onclick = () => { showWP = !showWP; try { localStorage.setItem('showWP', showWP ? '1' : '0'); } catch {} renderHero(); }; });
  if (!d.me) { setH(el, d.needLogin ? `<div class="empty">Your matchup appears here after you sign in to ESPN.</div>` : `<div class="empty">Loading your matchup…</div>`); return; }
  const me = d.me, op = d.op;
  const anyLive = [...me.S, ...op.S].some(x => x.g.state === 'LIVE');
  const allDone = [...me.S, ...op.S].every(x => x.g.state === 'FINAL' || x.g.state === 'BYE');
  const pill = anyLive ? `<span class="pill"><i></i>LIVE</span>` : allDone ? `<span class="pill off"><i></i>FINAL</span>` : `<span class="pill off"><i></i>UPCOMING</span>`;
  const dots = s => `<div class="dots">${[...s.S].sort((a, b) => ord(a) - ord(b)).map(x => `<i class="${x.g.state === 'LIVE' ? 'live' : x.g.state === 'PRE' ? '' : 'done'}" title="${esc(x.n)}"></i>`).join('')}</div>`;
  const logo = t => t.logo ? `<img src="${esc(t.logo)}" alt="">` : `<div class="ph ini">${esc((t.name || '?').split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase())}</div>`;
  const lead = me.act >= op.act;
  setH(el, `
    <div class="hero-top"><div class="tile">${TILE}</div><div><div class="kick">Fantasy football · Week ${d.week}</div><h1>${esc(me.name)} vs ${esc(op.name)}</h1></div><button class="seg" id="tWP" style="margin-left:auto;border:1px solid var(--line2)">${showWP ? 'Hide' : 'Show'} ESPN win %</button>${pill.replace('margin-left:auto', '')}</div>
    <div class="score">
      <div class="tm">${logo(me)}<div style="min-width:0"><div class="nm">${esc(me.name)}</div><div class="rc">${me.rec}${me.streak ? ` · <span class="${me.streak[0] === 'W' ? 'g' : 'p'}">${me.streak}</span>` : ''}</div>${dots(me)}</div></div>
      <div class="mid"><div class="big"><span class="${lead ? 'lead' : 'trail'}">${f1(me.act)}</span><span class="dash">–</span><span class="${lead ? 'trail' : 'lead'}">${f1(op.act)}</span></div>
        <div class="status">${me.liveN + op.liveN} playing · ${me.leftN + op.leftN} yet to play</div></div>
      <div class="tm r">${logo(op)}<div style="min-width:0"><div class="nm">${esc(op.name)}</div><div class="rc">${op.rec}${op.streak ? ` · <span class="${op.streak[0] === 'W' ? 'g' : 'p'}">${op.streak}</span>` : ''}</div>${dots(op)}</div></div>
    </div>
    ${showWP && me.winProb != null ? `<div class="wpbar"><span class="g"><b>${pc(me.winProb)}%</b></span><div class="wpt"><i style="width:${pc(me.winProb)}%"></i></div><span class="p"><b>${100 - pc(me.winProb)}%</b></span></div><div class="mut sm" style="text-align:center;margin-top:2px">ESPN chance to win</div><div id="wpcv"></div>` : ''}
    <div class="subrow"><span>Proj total <b>${f1(me.espn ?? me.live)}</b> <span class="dim">· clock-based ${f1(me.live)}</span>${me.mktN ? ` <span class="bl" title="Starters with Kalshi props use the market-implied projection; the rest use the clock-based one.">· market ${f1(me.mkt)}</span>` : ''}</span><span>${(me.espn ?? me.live) >= (op.espn ?? op.live) ? `Projected to win by <b class="g">${f1((me.espn ?? me.live) - (op.espn ?? op.live))}</b>` : `Need <b class="gold">${f1((op.espn ?? op.live) - (me.espn ?? me.live))}</b> more than projected`}</span><span>${op.mktN ? `<span class="bl">market ${f1(op.mkt)} ·</span> ` : ''}<span class="dim">clock-based ${f1(op.live)} ·</span> Proj total <b>${f1(op.espn ?? op.live)}</b></span></div>`);
}
const ord = x => ({ LIVE: 0, PRE: 1, FINAL: 2, BYE: 3 }[x.g.state] ?? 4);

let selGame = null;
const liveH = {}, remoteH = {}, histReq = {};
function recordLive(d) {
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
const money = v => v == null ? '–' : v >= 1e6 ? '$' + (v / 1e6).toFixed(1) + 'M' : v >= 1e3 ? '$' + Math.round(v / 1e3) + 'K' : '$' + Math.round(v);

function renderMarket() {
  const el = $('market');
  const gs = myGames();
  if (!gs.length) { setH(el, `<div class="h"><span>Markets</span></div><div class="mut">No Kalshi or Polymarket markets for your games right now.</div>`); return; }
  if (!gs.find(g => g.id === selGame)) selGame = gs[0].id;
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
  el.querySelectorAll('[data-g]').forEach(b => b.onclick = () => { selGame = b.dataset.g; renderMarket(); });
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
function hoverize(wrap, id, geo, lines, info) {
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

function propRows(list) {
  return list.map(p => `<tr><td style="width:230px"><span class="slot">${esc(p.slot)}</span>${p.head ? `<img class="hs" src="${esc(p.head)}" alt="">` : ''}<b class="lnk" data-pid="${p.id}">${esc(p.n)}</b><br><span class="mut sm" style="margin-left:38px">${esc(p.ab)} · ${p.state === 'LIVE' ? esc(p.clock || 'live') : p.state === 'PRE' ? esc(p.kick) : 'final'} · ${f1(p.act)} pts</span>${p.box && p.box.line ? `<br><span class="sm" style="margin-left:38px">${esc(p.box.line)}</span>` : ''}</td><td><div class="chips" style="margin:0">${p.items.map(it => {
    const m = it.main, d = m && m.last != null && m.prev != null ? Math.round((m.last - m.prev) * 100) : 0;
    const lad = it.ladder.map(x => `${x.line} ${x.last != null ? pc(x.last) + '¢' : '–'}`).join(' · ');
    return `<span class="prop clk2" ${m && m.ticker ? `data-tk="${esc(m.ticker)}" data-lbl="${esc(p.n + ' · ' + it.label + ' ' + m.line)}"` : ''} title="${esc(it.label + ': ' + lad)}"><span class="mut">${esc(it.label)}</span> ${m ? `<b>${esc(m.line)}</b> <b class="g">${m.last != null ? pc(m.last) + '¢' : '–'}</b> ${arrow(d)}` : ''}${it.hit ? ` <span class="hit">✓ ${esc(it.hit)}</span>` : ''}</span>`;
  }).join('')}</div></td></tr>`).join('');
}
function renderProps() {
  const el = $('props'), P = S.props;
  if (!P) { setH(el, ''); return; }
  setH(el, `<div class="h"><span>Player props · Kalshi</span><span class="sm" style="text-transform:none;letter-spacing:0">line closest to 50¢ · hover for the full ladder · ✓ = already hit</span></div>
    ${P.me.length ? `<div class="sub-h g">Your starters</div><table class="pr">${propRows(P.me)}</table>` : '<div class="mut">No Kalshi props listed for your starters right now.</div>'}
    ${P.op.length ? `<div class="sub-h p" style="margin-top:12px">${esc(S.op.name)}</div><table class="pr">${propRows(P.op)}</table>` : ''}`);
}

function renderInsights() {
  const d = S;
  if (!d.me) { setH($('insights'), ''); setH($('swings'), ''); return; }
  const games = Object.fromEntries((d.games || []).map(g => [g.id, g]));
  const bg = Object.values(d.byGame || {}).map(x => ({ ...x, g: games[x.gid] })).filter(x => x.g && x.g.state !== 'post' && Math.abs(x.net) > 0.3);
  const lbl = g => `${g.away.ab} @ ${g.home.ab}`;
  const roots = bg.filter(x => x.net > 0).sort((a, b) => b.net - a.net).slice(0, 3);
  const sweats = bg.filter(x => x.net < 0).sort((a, b) => a.net - b.net).slice(0, 3);
  const gap = (d.op.espn ?? d.op.live) - (d.me.espn ?? d.me.live);
  let html = `<div class="h"><span>Insights</span></div><div class="ins">`;
  const who = d.me.id === d.myId ? 'You need' : `${esc(d.me.name)} needs`;
  html += gap > 0 ? `<div class="al warn">${who} <b>${f1(gap)}</b> more points than projected.</div>` : `<div class="al good">${d.me.id === d.myId ? 'Projected' : esc(d.me.name) + ' projected'} to win by <b>${f1(-gap)}</b>.</div>`;
  html += `<div class="al">Players left: ${d.me.id === d.myId ? 'you' : esc(d.me.name)} <b>${d.me.leftN}</b> to play + <b>${d.me.liveN}</b> live · them <b>${d.op.leftN}</b> + <b>${d.op.liveN}</b> live.</div>`;
  for (const a of d.alerts || []) html += `<div class="al ${a.lvl}">${a.html}</div>`;
  html += `</div>`;
  if (roots.length || sweats.length) {
    html += `<div class="h" style="margin-top:14px"><span>Games that swing it</span><span class="sm" style="text-transform:none;letter-spacing:0">your points left minus theirs</span></div>`;
    html += [...roots, ...sweats].map(x => `<div class="root"><span><b>${lbl(x.g)}</b> <span class="mut sm">${esc(x.g.state === 'in' ? x.g.detail : new Date(x.g.date).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }))}</span><br><span class="sm mut">${x.me.map(p => esc(p.n)).join(', ') || '—'} <span class="dim">vs</span> ${x.op.map(p => esc(p.n)).join(', ') || '—'}</span></span><b class="${x.net > 0 ? 'g' : 'p'}">${x.net > 0 ? '+' : ''}${f1(x.net)}</b></div>`).join('');
  }
  setH($('insights'), html);
  setH($('swings'), `<div class="h"><span>Biggest swings still to come</span></div>${(d.swings || []).length ? `<table class="pr">${d.swings.map(x => `<tr><td>${x.head ? `<img class="hs" src="${esc(x.head)}" alt="">` : ''}<span class="${x.who === 'me' ? 'g' : 'p'}">${x.who === 'me' ? '▲' : '▼'}</span> <b>${esc(x.n)}</b> <span class="mut sm">${esc(x.pos)} · ${esc(x.g.vs)} · ${x.g.state === 'LIVE' ? esc(x.g.clock || 'live') : esc(x.g.kick)}</span></td><td class="r"><span class="pts">+${f1(x.rem)}</span></td></tr>`).join('')}</table>` : `<div class="mut">Nothing left to play.</div>`}`);
}

function lineup(title, s) {
  const rows = [...s.S].sort((a, b) => ord(a) - ord(b) || b.live - a.live).map(x => {
    const chip = x.out && x.g.state === 'PRE' ? 'OUT' : x.g.state;
    const meta = x.g.state === 'PRE' ? `${esc(x.g.vs)} · ${esc(x.g.kick)}` : x.g.state === 'LIVE' ? `${esc(x.g.vs)} · ${esc(x.g.clock || '')}` : esc(x.g.vs);
    const val = x.g.state === 'LIVE' ? `<span class="pts">${f1(x.act)}</span> <span class="mut sm">→ ${f1(x.live)}</span>` : x.g.state === 'PRE' ? `<span class="mut sm">proj</span> <span class="pts" style="color:var(--trail)">${f1(x.live)}</span>` : `<span class="pts">${f1(x.act)}</span>`;
    return `<tr><td><span class="slot">${esc(x.slotName)}</span>${x.head ? `<img class="hs" src="${esc(x.head)}" alt="">` : ''}<span class="chip ${chip}">${chip}</span><b>${esc(x.n)}</b> <span class="mut sm">${meta}</span></td><td class="r" style="white-space:nowrap">${val}</td></tr>`;
  }).join('');
  return `<div class="h"><span>${esc(title)}</span><span>${f1(s.act)} <span class="dim">→</span> ${f1(s.live)}</span></div><table class="pr">${rows}</table>`;
}
function renderLineupsOld() {
  if (!S.me) { setH($('lineMe'), ''); setH($('lineOp'), ''); return; }
  setH($('lineMe'), lineup(S.me.name, S.me));
  setH($('lineOp'), lineup(S.op.name, S.op));
}

// fantasy team avatar (ESPN logo, or initials when a team has none)
const teamLogo = t => t && t.logo ? `<img class="tlg" src="${esc(t.logo)}" alt="">` : `<span class="tlg ini">${esc(((t && t.name) || '?').split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase())}</span>`;
function renderLeague() {
  const d = S;
  if (!d.league) { setH($('league'), ''); setH($('standings'), ''); return; }
  setH($('league'), `<div class="h"><span>League scoreboard</span><span class="sm" style="text-transform:none;letter-spacing:0">score · live proj · click a matchup for lineups</span></div><table>${d.league.map(m => {
    const mine = m.h.id === d.myId || m.a.id === d.myId;
    const r = (t, o) => `<div style="display:flex;justify-content:space-between;gap:8px"><span class="tnm ${t.live > o.live ? '' : 'mut'}">${teamLogo(t)}${esc(t.name)}</span><span><b>${f1(t.act)}</b> <span class="mut">proj ${f1(t.live)}</span></span></div>`;
    return `<tr class="${mine ? 'me-row' : ''} clk2" data-mu="${m.h.id}"><td>${r(m.h, m.a)}${r(m.a, m.h)}</td></tr>`;
  }).join('')}</table>`);
  const byId = {}; for (const m of d.league) { byId[m.h.id] = m.h; byId[m.a.id] = m.a; }
  const n1 = v => v != null && isFinite(v) ? (Math.round(v * 10) / 10).toFixed(1) : '–';
  setH($('standings'), `<div class="h"><span>Standings if this week plays out</span><span class="sm" style="text-transform:none;letter-spacing:0">top ${d.playoff} make it · ties broken by points for</span></div><table class="stbl"><thead><tr><th>#</th><th>Team</th><th class="r">W-L${d.week > 1 ? ` (Wk ${d.week - 1})` : ' now'}</th><th class="r">Proj W-L${d.week ? ` (Wk ${d.week})` : ''}</th><th class="r" title="Season points for, with this week's live projection added">Proj PF</th><th class="r" title="Season points against, with this week's opponent's live projection added">Proj PA</th></tr></thead><tbody>${d.standings.map((r, i) => `<tr class="${r.id === d.myId ? 'me-row' : ''} ${i === d.playoff - 1 ? 'cut' : ''}"><td>${i + 1}</td><td><span class="tnm">${teamLogo(byId[r.id] || r)}${esc(r.name)}</span></td><td class="r mut">${r.w}-${r.l}</td><td class="r"><b>${Math.round(r.xw)}-${r.w + r.l + 1 - Math.round(r.xw)}</b></td><td class="r">${n1(r.pf)}</td><td class="r mut">${n1(r.pa)}</td></tr>`).join('')}</tbody></table>`);
}

function spot(g) {
  const K = g.klive;
  if (K && K.pos != null && K.possHome != null) {
    const dir = K.possHome ? -1 : 1;
    const gain = K.goal ? (dir > 0 ? 100 : 0) : K.yfd ? Math.min(100, Math.max(0, K.pos + dir * K.yfd)) : null;
    return { pos: K.pos, dir, gain, possHome: K.possHome, possAway: !K.possHome };
  }
  const s = g.sit || {};
  const m = /([A-Z]{2,3})\s+(\d{1,2})/.exec(s.possText || '') || /at ([A-Z]{2,3}) (\d{1,2})/.exec(s.dd || '');
  let pos = null;
  if (m) { const n = Number(m[2]); pos = m[1] === g.away.ab ? n : m[1] === g.home.ab ? 100 - n : null; }
  else if (/\b50\b/.test(s.possText || s.dd || '')) pos = 50;
  if (pos == null) return null;
  const possHome = String(s.poss) === String(g.home.id), possAway = String(s.poss) === String(g.away.id);
  const dir = possHome ? -1 : possAway ? 1 : 0;
  let gain = null;
  if (dir && s.dist > 0) gain = /goal/i.test(s.dd || '') ? (dir > 0 ? 100 : 0) : Math.min(100, Math.max(0, pos + dir * s.dist));
  return { pos, dir, gain, possHome, possAway };
}

function field(g) {
  const W = 360, H = 84, ez = 28, fw = W - 2 * ez, X = y => ez + fw * y / 100;
  let s = `<svg class="field" viewBox="0 0 ${W} ${H}">`;
  for (let i = 0; i < 10; i++) s += `<rect x="${X(i * 10)}" y="0" width="${fw / 10}" height="${H}" fill="${i % 2 ? '#1d5f35' : '#216a3b'}"/>`;
  s += `<rect x="0" y="0" width="${ez}" height="${H}" fill="${esc(g.away.color)}"/><rect x="${W - ez}" y="0" width="${ez}" height="${H}" fill="${esc(g.home.color)}"/>`;
  s += `<text transform="translate(${ez / 2 + 4},${H / 2}) rotate(-90)" text-anchor="middle" font-size="12" font-weight="800" fill="rgba(255,255,255,.85)" letter-spacing="2">${esc(g.away.ab)}</text>`;
  s += `<text transform="translate(${W - ez / 2 - 4},${H / 2}) rotate(90)" text-anchor="middle" font-size="12" font-weight="800" fill="rgba(255,255,255,.85)" letter-spacing="2">${esc(g.home.ab)}</text>`;
  for (let y = 0; y <= 100; y += 10) s += `<line x1="${X(y)}" x2="${X(y)}" y1="0" y2="${H}" stroke="rgba(255,255,255,${y === 50 ? .55 : .3})" stroke-width="${y % 50 === 0 ? 1.4 : .8}"/>`;
  for (let y = 5; y < 100; y += 10) for (const yy of [8, H - 8]) s += `<line x1="${X(y)}" x2="${X(y)}" y1="${yy - 2}" y2="${yy + 2}" stroke="rgba(255,255,255,.25)"/>`;
  for (let y = 10; y < 100; y += 10) s += `<text x="${X(y)}" y="${H - 14}" text-anchor="middle" font-size="8" fill="rgba(255,255,255,.35)" font-weight="700">${y > 50 ? 100 - y : y}</text>`;
  if (g.state === 'in') {
    const sp = spot(g);
    if (sp) {
      const rz = sp.dir && (sp.dir > 0 ? sp.pos >= 80 : sp.pos <= 20);
      if (rz) {
        const x0 = sp.dir > 0 ? X(80) : X(0), x1 = sp.dir > 0 ? X(100) : X(20);
        const ezx = sp.dir > 0 ? W - ez : 0;
        s += `<defs><linearGradient id="rzg${g.id}" x1="${sp.dir > 0 ? 0 : 1}" x2="${sp.dir > 0 ? 1 : 0}" y1="0" y2="0"><stop offset="0" stop-color="#ff2d2d" stop-opacity=".08"/><stop offset="1" stop-color="#ff2d2d" stop-opacity=".55"/></linearGradient></defs>`;
        s += `<rect class="rzpulse" x="${x0}" y="0" width="${x1 - x0}" height="${H}" fill="url(#rzg${g.id})"/>`;
        s += `<rect class="rzpulse" x="${ezx + 1}" y="1" width="${ez - 2}" height="${H - 2}" fill="none" stroke="#ff2d2d" stroke-width="2.5"/>`;
        s += `<text x="${(x0 + x1) / 2}" y="13" text-anchor="middle" font-size="8.5" font-weight="800" letter-spacing="1.5" fill="#ffd0d0">RED ZONE</text>`;
      }
      const D = g.drive;
      if (D && D.plays && D.plays.length && D.live) {
        const tcol = D.away ? g.away.color : g.home.color;
        const n = D.plays.length, top = 18, bot = H - 22, lane = Math.min(5.2, (bot - top) / n), th = Math.max(2.2, lane * 0.72);
        if (D.start != null) s += `<line x1="${X(D.start)}" x2="${X(D.start)}" y1="${top - 4}" y2="${top + n * lane + 2}" stroke="#fff" stroke-width="1.2" stroke-dasharray="2 2" opacity=".8"/>`;
        D.plays.forEach((pl, i) => {
          const y = top + i * lane, a0 = X(pl.s), a1 = X(pl.e ?? pl.s), w = Math.abs(a1 - a0);
          const neg = pl.y < 0, zero = Math.abs(pl.s - (pl.e ?? pl.s)) < 0.5;
          const fill = pl.sc ? '#f5c542' : neg ? '#ff4d4d' : zero ? 'rgba(255,255,255,.55)' : esc(tcol);
          const tip = esc(`${pl.dd ? pl.dd + ' — ' : ''}${pl.t}`);
          s += zero ? `<circle class="pl" data-tip="${tip}" cx="${a0}" cy="${y + th / 2}" r="${th / 1.6}" fill="${fill}" stroke="#fff" stroke-width=".5"/>`
            : `<rect class="pl" data-tip="${tip}" x="${Math.min(a0, a1)}" y="${y}" width="${Math.max(1.5, w)}" height="${th}" rx="${th / 2}" fill="${fill}" stroke="#fff" stroke-width=".6"/>`;
        });
        const tot = D.start != null ? Math.round((sp.pos - D.start) * sp.dir) : null;
        const lbl = `${tot != null ? (tot >= 0 ? '+' : '') + tot + ' yd drive · ' : ''}${esc((D.desc || '').split(',')[0])}`;
        s += `<rect x="${W / 2 - 64}" y="${H - 20}" width="128" height="12" rx="6" fill="rgba(0,0,0,.6)"/><text x="${W / 2}" y="${H - 11}" text-anchor="middle" font-size="8.5" font-weight="700" fill="#fff">${lbl}</text>`;
      } else if (!D) {
      const dm = /([A-Z]{2,3})\s+(\d{1,2})/.exec(g.sit.driveStart || '');
      let ds = null; if (dm) { const n = Number(dm[2]); ds = dm[1] === g.away.ab ? n : dm[1] === g.home.ab ? 100 - n : null; } else if (/\b50\b/.test(g.sit.driveStart || '')) ds = 50;
      if (ds != null && sp.dir && Math.abs(ds - sp.pos) <= 100) {
        const tcol = sp.dir > 0 ? g.away.color : g.home.color;
        const a0 = X(ds), a1 = X(sp.pos), yb = H / 2 + 14;
        s += `<line x1="${a0}" x2="${a0}" y1="${yb - 7}" y2="${yb + 7}" stroke="#fff" stroke-width="1.5" opacity=".8"/>`;
        s += `<rect x="${Math.min(a0, a1)}" y="${yb - 3.5}" width="${Math.max(1, Math.abs(a1 - a0))}" height="7" rx="3.5" fill="${esc(tcol)}" stroke="#fff" stroke-width=".8" opacity=".95"/>`;
        const yds = Math.round((sp.pos - ds) * sp.dir);
        s += `<rect x="${(a0 + a1) / 2 - 62}" y="${yb + 8}" width="124" height="12" rx="6" fill="rgba(0,0,0,.55)"/>`;
        s += `<text x="${(a0 + a1) / 2}" y="${yb + 17}" text-anchor="middle" font-size="8.5" font-weight="700" fill="#fff">${yds >= 0 ? '+' : ''}${yds} yd drive${g.sit.driveDesc ? ' · ' + esc(g.sit.driveDesc.split(',')[0]) : ''}</text>`;
      }
      }
      if (sp.gain != null) s += `<line x1="${X(sp.gain)}" x2="${X(sp.gain)}" y1="0" y2="${H}" stroke="#f5c542" stroke-width="2"/>`;
      s += `<line x1="${X(sp.pos)}" x2="${X(sp.pos)}" y1="0" y2="${H}" stroke="#4c8dff" stroke-width="2"/>`;
      if (sp.dir) { const ax = X(sp.pos) + sp.dir * 14; s += `<path d="M${ax},${H / 2 - 5} L${ax + sp.dir * 7},${H / 2} L${ax},${H / 2 + 5}Z" fill="rgba(255,255,255,.8)"/>`; }
      s += BALL(X(sp.pos), H / 2 - 2, 1.25);
    } else s += `<text x="${W / 2}" y="${H / 2 + 4}" text-anchor="middle" font-size="12" fill="#fff" font-weight="600">${esc(g.detail)}</text>`;
  } else {
    s += `<rect x="${W / 2 - 70}" y="${H / 2 - 13}" width="140" height="24" rx="6" fill="rgba(0,0,0,.45)"/><text x="${W / 2}" y="${H / 2 + 3}" text-anchor="middle" font-size="12" fill="#fff" font-weight="600">${esc(g.state === 'post' ? g.detail : 'Kickoff ' + new Date(g.date).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' }))}</text>`;
  }
  return s + '</svg>';
}

const half = v => (Math.round(v * 2) / 2).toFixed(1);
const sgn = v => { const h = Math.round(v * 2) / 2; return h === 0 ? 'PK' : (h > 0 ? '+' : '−') + Math.abs(h).toFixed(1); };
// Kalshi spread/total ladders (main.js linesCached): margin = home minus away, median of the ladder
function klineRows(L, live) {
  if (!L) return '';
  const cell = (t, fav) => `<span class="px${fav ? ' fav' : ''}"><b>${t}</b></span>`;
  const fh = L.margin != null && Math.round(L.margin * 2) > 0, fa = L.margin != null && Math.round(L.margin * 2) < 0;
  const tip = live ? 'Kalshi-implied final' : 'Kalshi line';
  return (L.margin != null ? `<span class="src" title="${tip} spread">SPREAD</span>${cell(sgn(L.margin), fa)}${cell(sgn(-L.margin), fh)}` : '')
    + (L.away != null ? `<span class="src" title="${tip} points (total ${half(L.total)})">${live ? 'FINAL' : 'POINTS'}</span>${cell(f1(L.away), fa)}${cell(f1(L.home), fh)}` : L.total != null ? `<span class="src">TOTAL</span><span class="px" style="grid-column:span 2;justify-content:center"><b>${half(L.total)}</b></span>` : '');
}
// Odds cell: a faint fill as wide as the win chance; the favorite's fill is tinted, the underdog's is neutral.
function oddsCell(p, inner) {
  if (p == null || isNaN(p)) return `<span class="px">${inner}</span>`;
  return `<span class="px odds ${p >= .5 ? 'fav' : 'dog'}" style="--p:${Math.max(0, Math.min(100, Math.round(p * 100)))}%">${inner}</span>`;
}
// Timeouts left for one team: filled dot = still available, hollow = used.
const toPips = n => { n = Math.max(0, Math.min(3, n)); return `${'●'.repeat(n)}<span class="dim">${'○'.repeat(3 - n)}</span>`; };
function toDots(ab, n) { return n == null ? '' : `<span class="to1"><b>${esc(ab)}</b> ${toPips(n)}</span>`; }
function kpx(side) {
  if (!side || side.last == null) return '<span class="mut">–</span>';
  const c = Math.round(side.last * 100), dl = side.prev != null ? Math.round((side.last - side.prev) * 100) : 0;
  return `<b>${c}¢</b> ${arrow(dl)}`;
}
const ORD = n => n + (['th', 'st', 'nd', 'rd'][n] || 'th');
function kl(g) {
  const K = g.klive; if (!K || K.away == null) return null;
  const q = K.quarter > 4 ? 'OT' : ORD(K.quarter || 1);
  const dd = K.down ? `${ORD(K.down)} & ${K.goal ? 'Goal' : K.yfd}` + (K.pos != null ? ` at ${K.pos === 50 ? '50' : K.pos < 50 ? g.away.ab + ' ' + K.pos : g.home.ab + ' ' + (100 - K.pos)}` : '') : '';
  return { ...K, detail: `${K.clock} - ${q}`, dd };
}
function mg(g0) { const K = kl(g0); return K && g0.state === 'in' ? { ...g0, detail: g0.half ? g0.detail : K.detail, away: { ...g0.away, score: K.away }, home: { ...g0.home, score: K.home }, sit: { ...g0.sit, dd: K.dd || g0.sit.dd, last: K.last || g0.sit.last } } : g0; }
function gameCard(g0) {
  const d = S, K = kl(g0);
  const g = mg(g0);
  const bg = d.byGame && d.byGame[g.id];
  const live = g.state === 'in', sp = live ? spot(g) : null;
  const ballA = sp && sp.possAway ? '<span class="poss">●</span>' : '', ballH = sp && sp.possHome ? '<span class="poss">●</span>' : '';
  const k = g.kalshi, pm = g.pm;
  const ew = g.espnHomeWP;
  const net = bg ? bg.net : 0, sumRem = a => a.reduce((t, p) => t + Math.max(0, p.rem || 0), 0);
  const myRem = bg ? sumRem(bg.me) : 0, opRem = bg ? sumRem(bg.op) : 0;
  const chips = bg ? [...bg.me.map(p => `<span class="pc">${esc(p.n)} <b>${f1(p.act)}</b>${p.rem > .2 ? ` <span class="mut">→${f1(p.live)}</span>` : ''}</span>`), ...bg.op.map(p => `<span class="pc op">${esc(p.n)} <b>${f1(p.act)}</b>${p.rem > .2 ? ` <span class="mut">→${f1(p.live)}</span>` : ''}</span>`)].join('') : '';
  return `<div class="gc ${live ? 'live' : ''} clk2" data-gid="${g.id}">
    <div class="row">
      <div class="t"><img src="${esc(g.away.logo)}" alt=""><div><div class="ab">${esc(g.away.ab)}${ballA}</div><div class="rec">${esc(g.away.rec)}</div></div><div class="sc" style="margin-left:auto">${g.state === 'pre' ? '' : g.away.score}</div></div>
      <div class="clk">${live ? `<span class="g">${esc(g.detail)}</span>` : g.state === 'post' ? 'Final' : esc(new Date(g.date).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }))}<div class="mut">${esc(g.tv || '')}</div></div>
      <div class="t r"><img src="${esc(g.home.logo)}" alt=""><div><div class="ab">${ballH}${esc(g.home.ab)}</div><div class="rec">${esc(g.home.rec)}</div></div><div class="sc" style="margin-right:auto">${g.state === 'pre' ? '' : g.home.score}</div></div>
    </div>
    ${live && (g.sit.dd || g.sit.red || K) ? `<div class="dd"><span><b>${esc(g.sit.dd)}</b>${K && K.review ? ' <span class="rz">UNDER REVIEW</span>' : ''}</span><span>${g.sit.red ? '<span class="rz">RED ZONE</span> ' : ''}${K ? `<span class="tos" title="Timeouts left: ${esc(g.away.ab)} ${K.toA ?? '?'}, ${esc(g.home.ab)} ${K.toH ?? '?'}">${toDots(g.away.ab, K.toA)} ${toDots(g.home.ab, K.toH)}</span>` : ''}</span></div>` : '<div style="height:8px"></div>'}
    ${live ? gcField(g.id, g, null, true) : field(g)}
    <div class="mk">
      <span></span><span class="mut sm">${esc(g.away.ab)}</span><span class="mut sm">${esc(g.home.ab)}</span>
      <span class="src">KALSHI</span>${oddsCell(k && k.away && k.away.last, kpx(k && k.away))}${oddsCell(k && k.home && k.home.last, kpx(k && k.home))}
      <span class="src">POLY</span>${oddsCell(pm && pm.away, pm && pm.away != null ? `<b>${pc(pm.away)}%</b>` : '<span class="mut">–</span>')}${oddsCell(pm && pm.home, pm && pm.home != null ? `<b>${pc(pm.home)}%</b>` : '<span class="mut">–</span>')}
      ${ew != null ? `<span class="src">ESPN</span>${oddsCell(1 - ew, `<b>${pc(1 - ew)}%</b>`)}${oddsCell(ew, `<b>${pc(ew)}%</b>`)}` : ''}
      ${klineRows(k && k.lines, live)}
    </div>
    ${live && g.sit.last ? `<div class="lp" title="${esc(g.sit.last)}">Last play: ${esc(g.sit.last)}</div>` : ''}
    ${chips ? `<div class="chips">${chips}</div>` : ''}
    ${bg && g.state !== 'post' && Math.abs(net) > .2 ? `<div class="sm" style="margin-top:6px" title="Projected fantasy points your players and your opponent's players still have left to score in this game. The difference is how much this game should move your matchup from here.">Still to score here: you <b>${f1(myRem)}</b> · opp <b>${f1(opRem)}</b> · <b class="${net > 0 ? 'g' : 'p'}">+${f1(Math.abs(net))} for ${net > 0 ? 'you' : 'them'}</b></div>` : ''}
  </div>`;
}
function renderGames() {
  const d = S, all = d.games || [];
  const so = g => ({ in: 0, pre: 1, post: 2 }[g.state] ?? 3) * 1e13 + new Date(g.date).getTime();
  let mine = all.filter(g => g.mine);
  if (!d.me) mine = all.filter(g => g.state === 'in');
  // live first, then upcoming, then final; a dragged order only applies inside each group
  const grp = g => ({ in: 0, pre: 1, post: 2 }[g.state] ?? 3);
  const go = gameOrder(); mine.sort((a, b) => { if (grp(a) !== grp(b)) return grp(a) - grp(b); const ia = go.indexOf(String(a.id)), ib = go.indexOf(String(b.id)); if (ia >= 0 || ib >= 0) return (ia < 0 ? 1e9 : ia) - (ib < 0 ? 1e9 : ib); return so(a) - so(b); });
  $('gcount').textContent = mine.length ? `${mine.filter(g => g.state === 'in').length} live · ${mine.length} total` : '';
  if (!DRAG.on) setH($('games'), mine.length ? mine.map(g => `<div class="gwrap" data-wg="${g.id}">${gameCard(g).replace('<div class="gc ', '<div class="gc ')}</div>`).join('') : `<div class="card empty">No games to show yet.</div>`);
  const rest = all.filter(g => !mine.includes(g)).sort((a, b) => so(a) - so(b));
  setH($('ticker'), rest.map(g => {
    const k = g.kalshi;
    const kp = s => s && s.last != null ? `${Math.round(s.last * 100)}¢` : '–';
    return `<div class="tk clk2" data-gid="${g.id}"><div class="tt"><span><img src="${esc(g.away.logo)}" alt="">${esc(g.away.ab)}</span><span><img src="${esc(g.home.logo)}" alt="">${esc(g.home.ab)}</span></div>
      <div class="kp"><b>${g.state === 'pre' ? '' : g.away.score}</b><b>${g.state === 'pre' ? '' : g.home.score}</b></div>
      <div class="kp"><span>${kp(k && k.away)}</span><span>${kp(k && k.home)}</span></div>
      <div class="mut sm" style="grid-column:1/-1">${esc(g.state === 'in' ? (g.detail + (g.sit.dd ? ' · ' + g.sit.dd : '')) : g.state === 'post' ? g.detail : new Date(g.date).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' }))}</div></div>`;
  }).join('') || '<div class="mut" style="padding:8px 0">—</div>');
}

async function openSettings() {
  const c = await window.fl.getCfg();
  const m = $('modal');
  m.classList.remove('hid');
  setH(m, `<div class="dlg"><h2>Settings</h2>
    <label>League ID</label><input id="sLeague" value="${esc(c.leagueId)}">
    <label>Season</label><input id="sSeason" value="${esc(c.season)}">
    <label>Your team ID (0 = detect from your ESPN login)</label><input id="sTeam" value="${esc(c.teamId)}">
    <label>Refresh every (seconds)</label><input id="sRef" value="${esc(c.refresh)}">
    <div class="ck"><input type="checkbox" id="sNot" ${c.notify ? 'checked' : ''}><span>Desktop alerts for big plays and lead changes</span></div>
    <div style="margin-top:12px;display:flex;gap:8px;flex-wrap:wrap"><button id="sCel">Preview touchdown celebration</button><button id="sLay">Reset widget layout</button></div>
    <div class="btns"><button id="sOut">Sign out of ESPN</button><span><button id="sCancel">Cancel</button> <button class="primary" id="sSave">Save</button></span></div></div>`);
  const close = () => { m.classList.add('hid'); setH(m, ''); };
  $('sCancel').onclick = close;
  m.onclick = e => { if (e.target === m) close(); };
  $('sOut').onclick = async () => { await window.fl.logout(); close(); };
  $('sLay').onclick = () => { try { localStorage.removeItem('fl.layout'); localStorage.removeItem('fl.gameOrder'); } catch {} location.reload(); };
  $('sCel').onclick = () => { close(); const p = (S && S.me && S.me.S.find(x => x.head)) || {}; celebrate({ n: p.n || 'Your player', pos: p.pos || 'WR', ab: (p.g && p.g.ab) || '', head: p.head, d: 6.0, play: `${p.full || p.n || 'Player'} 34 Yd pass reception, TOUCHDOWN`, team: S && S.me ? S.me.name : '', tot: S && S.me ? S.me.act : 0, oppTot: S && S.op ? S.op.act : 0, oppName: S && S.op ? S.op.name : '', kind: 'TOUCHDOWN!' }); };
  $('sSave').onclick = async () => {
    await window.fl.setCfg({ leagueId: Number($('sLeague').value) || c.leagueId, season: Number($('sSeason').value) || c.season, teamId: Number($('sTeam').value) || 0, refresh: Math.max(10, Number($('sRef').value) || 20), notify: $('sNot').checked });
    close();
  };
}


/* ---------- head-to-head lineup ---------- */
const SLOT_ORD = ['QB', 'RB', 'WR', 'TE', 'FLEX', 'D/ST', 'K'];
function mktTip(m) { return `Market-implied from Kalshi props (${m.cov.join(', ')}); everything else from ESPN. Floor/ceiling = 10th/90th percentile.`; }
function mktLine(x) { const m = x.mkt; return m ? `<div class="sm bl" data-mkp="${x.id}" style="cursor:pointer" title="${esc(mktTip(m))} Click for the breakdown.">mkt ${f1(m.mean)} <span class="dim">${f1(m.floor)}–${f1(m.ceil)}</span></div>` : ''; }
function pts(x) {
  if (x.g.state === 'PRE') return `<span class="pts dim">–</span><div class="mut sm">proj ${f1(x.proj)}</div>${mktLine(x)}`;
  if (x.g.state === 'BYE') return `<span class="pts dim">BYE</span>`;
  return `<span class="pts">${f1(x.act)}</span><div class="mut sm">${x.g.state === 'LIVE' ? 'proj ' + f1(x.live) : 'final'}</div>${x.g.state === 'LIVE' ? mktLine(x) : ''}`;
}
function gameOfAb(ab) { return (S.games || []).find(g => g.home.ab === ab || g.away.ab === ab); }
function phase(x) {
  const g = gameOfAb(x.g.ab);
  if (x.g.state === 'BYE' || !g) return x.g.state === 'BYE' ? { t: 'BYE', c: 'BYE' } : null;
  if (x.out && g.state === 'pre') return { t: 'OUT', c: 'OUT' };
  const sn = g.stName || '';
  if (/DELAY|SUSPENDED/.test(sn)) return { t: /RAIN|WEATHER/.test((g.stDesc || '') + sn) ? 'WEATHER DELAY' : 'DELAYED', c: 'OUT' };
  if (/POSTPONED|CANCELED/.test(sn)) return { t: 'POSTPONED', c: 'OUT' };
  if (g.state === 'post') return { t: 'FINAL', c: 'FINAL' };
  if (g.state === 'in') {
    if (g.half) return { t: 'HALFTIME', c: 'PRE' };
    if (/END_PERIOD/.test(sn)) return { t: 'END Q' + g.period, c: 'PRE' };
    const tid = g.home.ab === x.g.ab ? g.home.id : g.away.id, has = g.sit && g.sit.poss != null && g.sit.poss !== '', off = has && String(g.sit.poss) === String(tid);
    if (x.pos === 'K') return { t: 'PLAYING', c: 'LIVE' };
    if (x.pos === 'D/ST') return has ? (off ? { t: 'SIDELINE', c: 'LIVE' } : { t: 'ON FIELD', c: 'FIELD' }) : { t: 'PLAYING', c: 'LIVE' };
    if (!has) return { t: 'PLAYING', c: 'LIVE' };
    return off ? (g.sit.red ? { t: 'RED ZONE', c: 'RZ' } : { t: 'ON FIELD', c: 'FIELD' }) : { t: 'SIDELINE', c: 'LIVE' };
  }
  const m = (new Date(g.date).getTime() - Date.now()) / 60000;
  if (m <= 0) return { t: 'KICKOFF', c: 'FIELD' };
  if (m <= 8) return { t: 'ANTHEM', c: 'PRE' };
  if (m <= 60) return { t: 'WARMING UP', c: 'PRE' };
  if (m <= 90) return { t: 'LOCKER ROOM', c: 'PRE' };
  if (m <= 120) return { t: 'AT STADIUM', c: 'PRE' };
  if (m <= 150) return { t: 'BUS TO STADIUM', c: 'PRE' };
  return null;
}
function stat(x) {
  const ph = phase(x);
  const when = x.g.state === 'PRE' ? x.g.kick : x.g.state === 'LIVE' ? (x.g.clock || 'live') : x.g.state === 'FINAL' ? 'Final' : '';
  const chip = ph ? `<span class="chip ${ph.c}">${ph.t}</span>` : '';
  const brk = x.brk && x.g.state !== 'PRE' ? `<div class="bl2">${esc(x.brk.head)}</div><div class="brk">${x.brk.items.map(i => `<span class="${i.pts > 0 ? 'g' : i.pts < 0 ? 'p' : 'mut'}">${i.n > 1 ? i.n + ' ' : ''}${esc(i.l)}${i.n > 1 && !/PA|YA/.test(i.l) ? 's' : ''} ${i.pts > 0 ? '+' : ''}${(Math.round(i.pts * 10) / 10)}</span>`).join('')}</div>` : '';
  return `${chip}<span class="mut sm">${esc(x.g.vs)} · ${esc(when)}</span>${brk || (x.box && x.box.line ? `<div class="bl2">${esc(x.box.line)}</div>` : '')}`;
}
function pcell(x, right) {
  if (!x) return `<td class="pc2 ${right ? 'rt' : ''}"><span class="dim">—</span></td><td class="pp ${right ? 'lt' : ''}"></td>`;
  const who = `<div class="pn"><span class="lnk" data-pid="${x.id}"><b>${esc(x.n)}</b></span> <span class="mut sm">${esc(x.pos)} · ${esc(x.g.ab)}</span>${x.inj && x.inj !== 'ACTIVE' ? ` <span class="inj">${esc(x.inj[0])}</span>` : ''}</div>${stat(x)}`;
  const img = x.head ? `<img class="hs2" src="${esc(x.head)}" alt="" data-pid="${x.id}">` : `<div class="hs2 ph2"></div>`;
  return right ? `<td class="pp lt">${pts(x)}</td><td class="pc2 rt"><div class="cell r">${img}<div>${who}</div></div></td>` : `<td class="pc2"><div class="cell">${img}<div>${who}</div></div></td><td class="pp">${pts(x)}</td>`;
}
function pairs(a, b, slots) {
  const rows = [];
  for (const sl of slots) {
    const A = a.filter(x => x.slotName === sl), B = b.filter(x => x.slotName === sl);
    for (let i = 0; i < Math.max(A.length, B.length); i++) rows.push([sl, A[i], B[i]]);
  }
  return rows;
}
function renderH2H() {
  const el = $('h2h');
  if (!S.me) { setH(el, ''); return; }
  setH(el, `<div class="h"><span>Lineups</span><span class="sm" style="text-transform:none;letter-spacing:0">live box score from ESPN · click a player for his page</span></div>` + h2hTable(S.me, S.op, showBench) + `<div style="text-align:center;margin-top:8px"><button class="seg" id="tBench">${showBench ? 'Hide bench' : 'Show bench'}</button></div>`);
  $('tBench').onclick = () => { showBench = !showBench; renderH2H(); };
}
function h2hTable(me, op, bench) {
  const rows = pairs(me.S, op.S, SLOT_ORD);
  const cls = x => { const p = x && phase(x); return p && p.c === 'RZ' ? 'rz' : p && p.c === 'FIELD' ? 'of' : ''; };
  const row = ([sl, a, b], bench) => `<tr class="${a && a.g.state === 'LIVE' || b && b.g.state === 'LIVE' ? 'lv' : ''}">${pcell(a, false).replace('<td class="pc2', `<td class="${cls(a)} pc2`)}<td class="sl">${esc(bench ? 'BN' : sl)}</td>${pcell(b, true).replace('<td class="pc2', `<td class="${cls(b)} pc2`)}</tr>`;
  const bn = [];
  const A = [...(me.bn || [])].sort((x, y) => y.live - x.live), B = [...(op.bn || [])].sort((x, y) => y.live - x.live);
  for (let i = 0; i < Math.max(A.length, B.length); i++) bn.push(['BN', A[i], B[i]]);
  return `<table class="h2h"><thead><tr><th>${esc(me.name)}</th><th class="pp">PTS</th><th class="sl"></th><th class="pp lt">PTS</th><th class="rt">${esc(op.name)}</th></tr></thead><tbody>
    ${rows.map(r => row(r)).join('')}
    <tr class="tot"><td><b>Total</b> <span class="mut sm">proj ${f1(me.espn ?? me.live)}</span></td><td class="pp"><span class="pts big2">${f1(me.act)}</span></td><td class="sl"></td><td class="pp lt"><span class="pts big2">${f1(op.act)}</span></td><td class="rt"><span class="mut sm">proj ${f1(op.espn ?? op.live)}</span> <b>Total</b></td></tr>
    ${bench ? bn.map(r => row(r, true)).join('') : ''}
    </tbody></table>`;
}

/* ---------- players page ---------- */
const bios = {};
function allPlayers() {
  if (!S || !S.me) return [];
  const tag = (arr, who, bench) => arr.map(x => ({ ...x, who, bench }));
  const base = [...tag(S.me.S, 'me', false), ...tag(S.me.bn || [], 'me', true), ...tag(S.op.S, 'op', false), ...tag(S.op.bn || [], 'op', true)];
  const seen = new Set(base.map(x => x.id));
  for (const m of S.league || []) for (const sd of [m.h, m.a]) for (const [arr, bn] of [[sd.S, false], [sd.bn || [], true]]) for (const x of arr) if (!seen.has(x.id)) { seen.add(x.id); base.push({ ...x, who: 'lg', team: sd.name, bench: bn }); }
  return base;
}
const STATKEY = { TD: o => o.td, 'Rec yds': o => o.recYds, 'Rush yds': o => o.rushYds, 'Pass yds': o => o.passYds, Catches: o => o.rec, 'Pass TD': o => o.passTd };
function renderPlayers() {
  const el = $('vPlayers');
  if (!S || !S.me) { setH(el, `<div class="card empty">Sign in to ESPN to see your players.</div>`); return; }
  const P = allPlayers();
  if (selPlayer != null) { const p = P.find(x => x.id === selPlayer); if (p) return renderPlayer(el, p); selPlayer = null; }
  const card = x => {
    const it = (S.propsById || {})[x.id] || [];
    const mini = it.filter(i => i.main).slice(0, 3).map(i => `<span class="prop sm2 clk2" data-tk="${esc(i.main.ticker)}" data-lbl="${esc(x.n + ' · ' + i.label + ' ' + i.main.line)}"><span class="mut">${esc(i.label)}</span> <b>${esc(i.main.line)}</b> <b class="g">${pc(i.main.last)}¢</b></span>`).join('');
    return `<div class="pcard" data-pid="${x.id}">${x.head ? `<img src="${esc(x.head)}" alt="">` : `<div class="ph2"></div>`}<div class="pcb"><div><b>${esc(x.n)}</b> <span class="mut sm">${esc(x.slotName)} · ${esc(x.pos)} · ${esc(x.g.ab)}</span></div>
      <div class="sm">${stat(x)}</div><div class="chips" style="margin-top:6px">${mini || '<span class="dim sm">No Kalshi props listed</span>'}</div></div><div class="pcp">${pts(x)}</div></div>`;
  };
  const sec = (title, who) => `<div class="side-h" style="margin:14px 2px 8px">${esc(title)}</div><div class="pgrid">${P.filter(x => x.who === who && !x.bench).map(card).join('')}</div>
    <div class="mut sm" style="margin:10px 2px 6px">Bench</div><div class="pgrid">${P.filter(x => x.who === who && x.bench).map(card).join('')}</div>`;
  setH(el, sec(S.me.name, 'me') + sec(S.op.name, 'op'));
  /* league players are reachable by clicking them in other matchups */
}
async function renderPlayer(el, p) {
  const id = p.id;
  if (!bios[id] && id > 0) { bios[id] = { loading: true }; window.fl.player(id).then(b => { bios[id] = b || {}; if (view === 'players' && selPlayer === id) renderPlayers(); }); }
  const b = bios[id] || {};
  const g = (S.games || []).find(x => x.home.ab === p.g.ab || x.away.ab === p.g.ab);
  const items = (S.propsById || {})[id] || [];
  const col = b.color || C('ini-bg');
  const bx = p.box || {};
  const info = [['HT/WT', b.height && `${b.height}, ${b.weight}`], ['Age', b.age], ['Born', b.dob], ['Exp', b.exp], ['College', b.college], ['Draft', b.draft], ['Birthplace', b.birth], ['Status', b.status]].filter(x => x[1]);
  const ladder = it => {
    const cur = p.box && STATKEY[it.label] ? STATKEY[it.label](p.box) : null;
    return `<div class="card lad"><div class="h"><span>${esc(it.label)}</span><span>${cur != null ? `Now <b style="color:var(--tx)">${cur}</b>` : ''}</span></div>
      <table><thead><tr><th>Line</th><th class="r">Chance</th><th class="r">Change</th><th class="r"></th><th class="r"></th><th class="r" style="width:30%">Progress</th></tr></thead><tbody>
      ${it.ladder.map(m => { const d = m.last != null && m.prev != null ? Math.round((m.last - m.prev) * 100) : 0; const need = m.strike != null ? m.strike + 0.5 : null; const prog = cur != null && need ? Math.min(1, cur / need) : null;
        return `<tr class="${m.hit ? 'hitrow' : m.miss ? 'missrow' : ''} clk2" data-tk="${esc(m.ticker)}" data-lbl="${esc((b.name || p.n) + ' · ' + it.label + ' ' + m.line)}"><td><b>${esc(m.line)}</b></td><td class="r ct"><span class="pct">${m.hit ? '✓' : m.last != null ? pc(m.last) + '%' : '–'}</span></td><td class="r">${m.hit ? '' : arrow(d)}</td><td class="r">${m.hit || m.miss ? '' : `<span class="yes">Yes ${m.ask != null ? pc(m.ask) + '¢' : '–'}</span>`}</td><td class="r">${m.hit || m.miss ? '' : `<span class="no">No ${m.bid != null ? (100 - pc(m.bid)) + '¢' : '–'}</span>`}</td><td class="r">${prog != null ? `<span class="pbar"><i style="width:${Math.round(prog * 100)}%"></i></span> <span class="sm mut">${cur}/${need}</span>` : m.hit ? '<span class="hit">Hit</span>' : ''}</td></tr>`; }).join('')}
      </tbody></table></div>`;
  };
  setH(el, `<div style="margin:2px 0 12px"><button id="pBack">← All players</button></div>
    <div class="card bio" style="border-top:4px solid ${esc(col)}">
      <div class="bio-top">${b.head || p.head ? `<img class="bhs" src="${esc(b.head || p.head)}" alt="">` : ''}
        <div style="min-width:0"><div class="mut">${esc(b.jersey || '')} · ${esc(b.pos || p.pos)} · ${esc(b.team || p.g.ab)}</div><h1 style="margin:2px 0 6px;font-size:30px">${esc(b.name || p.full || p.n)}</h1>
          <div class="sm"><span class="${p.who === 'me' ? 'g' : p.who === 'op' ? 'p' : 'mut'}">${p.who === 'me' ? esc(S.me.name) : p.who === 'op' ? esc(S.op.name) : esc(p.team || '')}</span> · ${p.bench ? 'Bench' : esc(p.slotName)}${p.inj && p.inj !== 'ACTIVE' ? ` · <span class="inj">${esc(p.inj)}</span>` : ''}</div></div>
        ${b.teamLogo ? `<img src="${esc(b.teamLogo)}" alt="" style="width:72px;height:72px;margin-left:auto">` : ''}</div>
      <div class="bio-grid">${info.map(([k, v]) => `<div><span class="mut sm">${esc(k)}</span><div>${esc(v)}</div></div>`).join('')}${b.loading ? '<div class="mut">Loading bio…</div>' : ''}</div>
    </div>
    <div class="card tw" style="margin-top:14px">
      <div class="twl">
        <div class="h"><span>This week</span></div>
        <div style="display:flex;gap:26px;align-items:flex-end"><div><div class="mut sm">Fantasy pts</div><div class="pts" style="font-size:52px">${f1(p.act)}</div></div><div><div class="mut sm">ESPN proj</div><div class="pts" style="font-size:30px">${f1(p.proj)}</div></div><div><div class="mut sm">Live proj</div><div class="pts" style="font-size:30px">${f1(p.live)}</div></div>${p.mkt ? `<div data-mkp="${p.id}" style="cursor:pointer" title="${esc(mktTip(p.mkt))} Click for the breakdown."><div class="mut sm">Market proj</div><div class="pts bl" style="font-size:30px">${f1(p.mkt.mean)} <span class="sm dim" style="font:11.5px Inter,sans-serif">${f1(p.mkt.floor)}–${f1(p.mkt.ceil)}</span></div></div>` : ''}</div>
        <div style="margin-top:12px">${stat(p)}</div>
        ${bx.line || p.brk ? '' : '<div class="dim sm" style="margin-top:6px">No stats yet</div>'}
        <div class="h" style="margin-top:18px"><span>${esc(b.statsTitle || 'Season stats')}</span></div>
        <div class="sgrid">${(b.stats || []).map(x => `<div><div class="mut sm">${esc(x.name)}</div><div class="pts" style="font-size:24px">${esc(x.v)}</div>${x.rank ? `<div class="dim sm">${esc(x.rank)} in NFL</div>` : ''}</div>`).join('') || '<span class="mut">–</span>'}</div>
      </div>
      <div class="twr">${g ? gamecast(g, 'p') : '<div class="mut">No game this week.</div>'}</div>
    </div>
    <div class="side-h" style="margin:16px 2px 8px">Kalshi props <span class="mut sm" style="font-weight:400">· click any line for its price chart</span></div>
    ${items.length ? `<div class="two">${items.map(ladder).join('')}</div>` : `<div class="card mut">Kalshi has no props listed for ${esc(p.n)} right now.</div>`}
    <div class="side-h" style="margin:16px 2px 8px">Game log <span class="mut sm" style="font-weight:400">· fantasy points in your league's scoring</span></div>
    <div class="card" id="glog">${glogHtml(id, p)}</div>`);
  if (!logs[id]) { logs[id] = { loading: true }; window.fl.gamelog(id).then(v => { logs[id] = v || { rows: [] }; const el2 = $('glog'); if (el2 && selPlayer === id) setH(el2, glogHtml(id, p)); }); }
  $('pBack').onclick = () => { selPlayer = null; renderPlayers(); window.scrollTo(0, 0); };
}


/* ---------- game log ---------- */
const logs = {};
function glogHtml(id, p) {
  const L = logs[id];
  if (!L || L.loading) return '<div class="mut">Loading game log…</div>';
  if (L.error) return `<div class="mut">Couldn't load the game log (${esc(L.error)}).</div>`;
  const qb = (L.pos || p.pos) === 'QB', kd = ['K', 'D/ST'].includes(L.pos || p.pos);
  const v = x => x == null ? '<span class="dim">–</span>' : (Math.round(x * 10) / 10);
  const head = qb ? ['CMP/ATT', 'YDS', 'TD', 'INT', 'CAR', 'YDS', 'TD'] : kd ? [] : ['REC', 'YDS', 'TD', 'TAR', 'CAR', 'YDS', 'TD'];
  const cells = r => qb ? [r.cmp != null ? `${r.cmp}/${r.att}` : null, r.passYds, r.passTd, r.int, r.car, r.rushYds, r.rushTd] : kd ? [] : [r.rec, r.recYds, r.recTd, r.tgt, r.car, r.rushYds, r.rushTd];
  const played = L.rows.filter(r => r.fpts != null);
  const max = Math.max(1, ...played.map(r => r.fpts));
  return `<div class="sm mut" style="margin-bottom:8px">Season <b style="color:var(--tx)">${f1(L.total)}</b> pts${L.avg != null ? ` · avg <b style="color:var(--tx)">${f1(L.avg)}</b>` : ''}${L.owned != null ? ` · ${f1(L.owned)}% rostered` : ''}</div>
  <table class="glog"><thead><tr><th>WK</th><th>OPP</th>${head.map(h => `<th class="r">${h}</th>`).join('')}<th class="r">PROJ</th><th class="r">FPTS</th><th style="width:22%"></th></tr></thead><tbody>
  ${L.rows.map(r => `<tr class="${r.opp === 'BYE' ? 'dim' : ''}"><td>${r.wk}</td><td>${esc(r.opp)}</td>${cells(r).map(c => `<td class="r">${typeof c === 'string' ? c : v(c)}</td>`).join('')}<td class="r mut">${v(r.proj)}</td><td class="r"><b>${r.fpts != null ? f1(r.fpts) : '<span class="dim">–</span>'}</b></td><td>${r.fpts != null ? `<span class="gbar"><i style="width:${Math.max(2, Math.round(r.fpts / max * 100))}%;background:${r.proj != null && r.fpts >= r.proj ? 'var(--me)' : 'var(--opp)'}"></i></span>` : ''}</td></tr>`).join('')}
  </tbody></table>`;
}

/* ---------- market chart modal (any Kalshi market) ---------- */
async function openMarket(ticker, label) {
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


/* ---------- season: projected standings, schedule, bracket ---------- */
let selWeek = null;
function renderSeason() {
  const el = $('vSeason'), Z = S && S.season;
  if (!Z) { setH(el, `<div class="card empty">Running the season simulation… (takes a few seconds after sign-in)</div>`); return; }
  const myId = S.myId, N = Z.names;
  const bar = (p, col) => `<span class="sbar"><i style="width:${Math.round(p * 100)}%;background:${col}"></i></span><b>${p >= 0.995 ? '>99' : p < 0.005 && p > 0 ? '<1' : Math.round(p * 100)}%</b>`;
  const st = Z.standings;
  const table = `<div class="card"><div class="h"><span>Projected final standings</span><span class="sm" style="text-transform:none;letter-spacing:0">${Z.sims.toLocaleString()} simulated seasons · top ${Z.nPO} make playoffs · seeded by wins, then points</span></div>
    <table class="stbl"><thead><tr><th>#</th><th>Team</th><th class="r">Now</th><th class="r">Proj</th><th class="r">Proj PF</th><th>Playoffs</th><th>Bye</th><th>Final</th><th>Title</th></tr></thead><tbody>
    ${st.map((r, i) => `<tr class="${r.id === myId ? 'me-row' : ''} ${i === Z.nPO - 1 ? 'cut' : ''}"><td>${i + 1}</td><td>${tlogo(Z, r.id)}${esc(r.name)}</td><td class="r">${r.w}-${r.l}</td><td class="r"><b>${f1(r.projW)}-${f1(r.projL)}</b></td><td class="r mut">${Math.round(r.projPF)}</td><td>${bar(r.po, 'var(--me)')}</td><td>${bar(r.bye, 'var(--chart-a)')}</td><td>${bar(r.fin, 'var(--gold)')}</td><td>${bar(r.champ, '#c084fc')}</td></tr>`).join('')}
    </tbody></table></div>`;
  const me = st.find(r => r.id === myId);
  const seedDist = me ? `<div class="card"><div class="h"><span>${esc(me.name)} · where you finish</span><span class="sm" style="text-transform:none;letter-spacing:0">avg seed ${f1(me.seed)}</span></div>
    <div class="sdist">${me.seedDist.map((p, i) => `<div class="${i < Z.nPO ? 'in' : ''}"><div class="sdb"><i style="height:${Math.max(2, Math.round(p * 100 / Math.max(...me.seedDist) * 100) / 100 * 100)}%"></i></div><b>${Math.round(p * 100)}%</b><span class="mut sm">${i + 1}${['st', 'nd', 'rd'][i] || 'th'}</span></div>`).join('')}</div></div>` : '';
  const wks = Object.keys(Z.weeks).map(Number).sort((a, b) => a - b);
  if (!wks.includes(selWeek)) selWeek = wks[0];
  const sched = `<div class="card"><div class="h"><span>Remaining schedule · predicted scores</span></div>
    <div class="segs tabs" style="margin-bottom:10px">${wks.map(w => `<button class="seg ${w === selWeek ? 'on' : ''}" data-wk="${w}">Week ${w}${w === Z.cur ? ' · live' : ''}</button>`).join('')}</div>
    <table><tbody>${(Z.weeks[selWeek] || []).map(f => { const mine = f.h === myId || f.a === myId;
      const side = (id, m, p, act) => `<div class="mrow"><span>${tlogo(Z, id)}<span class="${p >= .5 ? '' : 'mut'}">${esc(N[id])}</span></span><span>${act ? `<span class="mut sm">${f1(act)} now · </span>` : ''}<b class="pts">${f1(m)}</b> <span class="${p >= .5 ? 'g' : 'mut'}" style="display:inline-block;width:42px;text-align:right">${pc(p)}%</span></span></div>`;
      return `<tr class="${mine ? 'me-row' : ''}"><td>${side(f.h, f.hm, f.p, f.hact)}${side(f.a, f.am, 1 - f.p, f.aact)}<span class="wpt" style="display:block;margin-top:4px"><i style="width:${pc(f.p)}%"></i></span></td></tr>`; }).join('')}</tbody></table></div>`;
  let br = '';
  if (Z.bracket) {
    const B = Z.bracket, seedOf = id => B.seeds.indexOf(id) + 1;
    const gm = g => { const fav = g.p >= .5 ? g.a : g.b; const row = (id, m, p) => `<div class="bt ${id === fav ? 'win' : ''} ${id === myId ? 'mine' : ''}"><span><span class="seed">${seedOf(id)}</span>${esc(N[id])}</span><span><b>${f1(m)}</b> <span class="mut sm">${pc(p)}%</span></span></div>`; return `<div class="bg">${row(g.a, g.am, g.p)}${row(g.b, g.bm, 1 - g.p)}</div>`; };
    br = `<div class="card"><div class="h"><span>Predicted playoff bracket</span><span class="sm" style="text-transform:none;letter-spacing:0">most likely seeds · predicted scores · favorite advances</span></div>
      <div class="bracket">
        <div class="bcol"><div class="bh">Byes</div>${B.seeds.slice(0, 2).map(id => `<div class="bg"><div class="bt ${id === myId ? 'mine' : ''}"><span><span class="seed">${seedOf(id)}</span>${esc(N[id])}</span><span class="mut sm">bye</span></div></div>`).join('')}</div>
        ${B.rounds.map(r => `<div class="bcol"><div class="bh">${esc(r.name)}</div>${r.games.map(gm).join('')}</div>`).join('')}
        <div class="bcol"><div class="bh">Champion</div><div class="bg champ"><div class="bt win ${B.champ === myId ? 'mine' : ''}"><span><span class="seed">${seedOf(B.champ)}</span>${esc(N[B.champ])}</span><span>🏆</span></div></div></div>
      </div></div>`;
  }
  const cur = [...st].sort((a, b) => b.w - a.w || b.pf - a.pf);
  const curTbl = `<div class="card"><div class="h"><span>Current standings</span><span class="sm" style="text-transform:none;letter-spacing:0">after Week ${Z.cur - 1} · ties broken by points for</span></div>
    <table class="stbl"><thead><tr><th>#</th><th>Team</th><th class="r">W-L</th><th class="r">GB</th><th class="r">PF</th><th class="r">PA</th><th class="r">Strk</th></tr></thead><tbody>
    ${cur.map((r, i) => `<tr class="${r.id === myId ? 'me-row' : ''} ${i === Z.nPO - 1 ? 'cut' : ''}"><td>${i + 1}</td><td>${tlogo(Z, r.id)}${esc(r.name)}</td><td class="r"><b>${r.w}-${r.l}</b></td><td class="r mut">${r.gb ? r.gb : '–'}</td><td class="r">${(Math.round(r.pf * 10) / 10).toFixed(1)}</td><td class="r mut">${r.pa != null ? (Math.round(r.pa * 10) / 10).toFixed(1) : '–'}</td><td class="r ${r.streak && r.streak[0] === 'W' ? 'g' : 'p'}">${esc(r.streak || '')}</td></tr>`).join('')}</tbody></table></div>`;
  setH(el, `<div class="two">${curTbl}${table}</div><div class="two" style="margin-top:14px">${seedDist}${sched}</div><div style="margin-top:14px">${br}</div>
    <p class="foot mut sm">How it works: each team's future weekly score = best legal lineup from its current roster using ESPN's rest-of-season projections (byes zeroed), with ±${Z.sd} pts of week-to-week noise. This week uses live scores and ESPN's live projections. Playoffs are simulated the same way.</p>`);
  el.querySelectorAll('[data-wk]').forEach(b => b.onclick = () => { selWeek = Number(b.dataset.wk); renderSeason(); });
}


/* ---------- ESPN win-probability chart ---------- */
let wpRange = 'ALL';
function drawWP() {
  const wrap = $('wpcv'); if (!wrap || !S || !S.me) return;
  let h = (S.hist || []).filter(p => p.wp != null);
  const now = Date.now();
  if (S.me.winProb != null) h = h.concat([{ t: now, wp: S.me.winProb, me: S.me.act, op: S.op.act }]);
  if (wpRange !== 'ALL') { const cut = now - { '1H': 3.6e6, '3H': 3 * 3.6e6 }[wpRange]; const b4 = h.filter(p => p.t < cut).pop(); h = (b4 ? [{ ...b4, t: cut }] : []).concat(h.filter(p => p.t >= cut)); }
  const W = Math.max(300, wrap.clientWidth || 800), H = 170, pl = 6, pr = 46, pt = 10, pb = 24, iw = W - pl - pr, ih = H - pt - pb;
  const t0 = h.length ? h[0].t : now - 60000, t1 = Math.max(now, t0 + 60000);
  const X = t => pl + iw * (t - t0) / (t1 - t0), Y = p => pt + ih * (1 - p);
  const step = f => { if (!h.length) return ''; let s = `M${X(h[0].t)},${Y(f(h[0]))}`; for (let i = 1; i < h.length; i++) s += `H${X(h[i].t)}V${Y(f(h[i]))}`; return s; };
  const grid = [0, .5, 1].map(p => `<line x1="${pl}" x2="${pl + iw}" y1="${Y(p)}" y2="${Y(p)}" stroke="${C('grid')}" stroke-dasharray="2 4"/><text x="${W - 4}" y="${Y(p) + 4}" text-anchor="end" font-size="11" fill="${C('axis')}">${p * 100}%</text>`).join('');
  let ticks = ''; for (let i = 0; i <= 4; i++) { const t = t0 + (t1 - t0) * i / 4; ticks += `<text x="${X(t)}" y="${H - 6}" text-anchor="${i === 0 ? 'start' : i === 4 ? 'end' : 'middle'}" font-size="11" fill="${C('axis')}">${new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</text>`; }
  setH(wrap, `<div style="display:flex;justify-content:flex-end;margin-top:8px" class="segs">${['1H', '3H', 'ALL'].map(r => `<button class="seg wpr ${r === wpRange ? 'on' : ''}" data-r="${r}">${r}</button>`).join('')}</div>
    <div id="wpsvg"><svg class="chart-svg" style="height:${H}px" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">${grid}${ticks}
    <path d="${step(p => 1 - p.wp)}" fill="none" stroke="${C('opp')}" stroke-width="2"/><path d="${step(p => p.wp)}" fill="none" stroke="${C('me')}" stroke-width="2.6"/>
    ${h.length ? `<circle cx="${X(t1)}" cy="${Y(h[h.length - 1].wp)}" r="4.5" fill="${C('me')}"/>` : ''}
    ${h.length < 3 ? `<text x="${pl + iw / 2}" y="${pt + 16}" text-anchor="middle" font-size="12" fill="${C('axis')}">Builds up while the app is open (ESPN updates its odds every few seconds)</text>` : ''}</svg></div>`);
  wrap.querySelectorAll('.wpr').forEach(b => b.onclick = () => { wpRange = b.dataset.r; drawWP(); });
  const ptsMe = h.map(p => [p.t, p.wp]), ptsOp = h.map(p => [p.t, 1 - p.wp]);
  hoverize($('wpsvg'), 'wp', { W, H, t0, t1, pl, iw, pt, ih }, [{ name: S.me.name, col: C('me'), pts: ptsMe }, { name: S.op.name, col: C('opp'), pts: ptsOp }],
    t => { let q = null; for (const p of h) { if (p.t <= t) q = p; else break; } return q && q.me != null ? `<div class="mut">Score ${f1(q.me)} – ${f1(q.op)}</div>` : ''; });
}

function tlogo(Z, id) { const u = Z.logos[id]; const nm = Z.names[id] || '?'; return u ? `<img class="tav" src="${esc(u)}" alt="">` : `<span class="tav ini">${esc(nm.split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase())}</span>`; }


/* ---------- other matchups ---------- */
let openMu = null;
function openMatchup(hid) {
  const m = (S.league || []).find(x => x.h.id === hid); if (!m) return;
  openMu = hid;
  const md = $('modal'); md.classList.remove('hid');
  const draw = () => {
    const mm = (S.league || []).find(x => x.h.id === openMu); if (!mm) return;
    const wp = mm.h.winProb;
    setH(md, `<div class="dlg xwide"><div style="display:flex;justify-content:space-between;align-items:center;gap:10px"><h2 style="margin:0">${esc(mm.h.name)} <span class="pts">${f1(mm.h.act)}</span> <span class="dim">–</span> <span class="pts">${f1(mm.a.act)}</span> ${esc(mm.a.name)}</h2><button id="mClose">Close</button></div>
      ${wp != null ? `<div class="wpbar"><span class="g"><b>${pc(wp)}%</b></span><div class="wpt"><i style="width:${pc(wp)}%"></i></div><span class="p"><b>${100 - pc(wp)}%</b></span></div><div class="mut sm" style="text-align:center;margin:2px 0 8px">ESPN chance to win · proj ${f1(mm.h.espn ?? mm.h.live)} – ${f1(mm.a.espn ?? mm.a.live)}</div>` : ''}
      <div style="max-height:70vh;overflow:auto">${h2hTable(mm.h, mm.a, true)}</div></div>`);
    $('mClose').onclick = () => { openMu = null; md.classList.add('hid'); setH(md, ''); };
  };
  md.onclick = e => { if (e.target === md) { openMu = null; md.classList.add('hid'); setH(md, ''); } };
  draw(); openMatchup.redraw = draw;
}

/* ---------- point-change feed ---------- */
let feedMode = 'match';
function renderFeed() {
  const el = $('feed'); if (!el) return;
  const F = (S.feed || []).filter(x => feedMode === 'league' || x.mine || x.opp);
  const ago = t => { const s2 = Math.round((Date.now() - t) / 1000); return s2 < 60 ? s2 + 's' : s2 < 3600 ? Math.round(s2 / 60) + 'm' : Math.floor(s2 / 3600) + 'h ' + Math.round(s2 % 3600 / 60) + 'm'; };
  // keep the reader's place: if they've scrolled down, new updates arriving on top must not push the list
  const fe0 = el.querySelector('.feed'), st0 = fe0 ? fe0.scrollTop : 0, sh0 = fe0 ? fe0.scrollHeight : 0, mode0 = el.dataset.mode;
  setH(el, `<div class="h"><span>Point updates</span><span class="segs"><button class="seg fm ${feedMode === 'match' ? 'on' : ''}" data-f="match">My matchup</button><button class="seg fm ${feedMode === 'league' ? 'on' : ''}" data-f="league">League</button></span></div>
    <div class="feed">${F.slice(0, 300).map(x => `<div class="fi ${x.mine ? 'mine' : x.opp ? 'opp' : ''}">${x.head ? `<img src="${esc(x.head)}" alt="" data-pid="${x.id}">` : '<div class="ph2" style="width:34px;height:34px"></div>'}<div class="fb"><div><b class="lnk" data-pid="${x.id}">${esc(x.n)}</b> <span class="mut sm">${esc(x.pos)} · ${esc(x.ab)} · ${esc(x.team)}</span></div>${x.play ? `<div class="sm fp">${esc(x.play)}</div>` : ''}</div><div class="fd"><b class="${x.d >= 0 ? 'g' : 'p'}">${x.d >= 0 ? '+' : ''}${f1(x.d)}</b><div class="dim sm">${f1(x.act)} pts · ${ago(x.t)}</div></div>${x.tot != null ? `<div class="ftot" data-mu="${x.tid}"><span class="${x.mine ? 'g' : x.opp ? 'p' : ''}">${esc(x.team)}</span> <b>${f1(x.tot)}</b> <span class="dim">–</span> <b>${f1(x.oppTot)}</b> <span class="mut">${esc(x.oppName)}</span></div>` : ''}</div>`).join('') || '<div class="mut sm" style="padding:8px 0">Scoring changes show up here the moment ESPN posts them.</div>'}</div>`);
  const fe1 = el.querySelector('.feed');
  if (fe1) { if (mode0 !== feedMode) fe1.scrollTop = 0; else if (st0 > 2) fe1.scrollTop = st0 + (fe1.scrollHeight - sh0); }
  el.dataset.mode = feedMode;
  el.querySelectorAll('.fm').forEach(b => b.onclick = () => { feedMode = b.dataset.f; renderFeed(); });
  updateTicker();
}


/* ---------- matchup strip (switch the whole Matchup page to any game) ---------- */
let pendingFocus = null;
function focusTeam(tid) {
  pendingFocus = tid; selGame = null; showBench = false;
  setView('match'); window.fl.focus(tid); renderStrip(); window.scrollTo(0, 0);
}
function renderStrip() {
  const el = $('strip'); if (!el) return;
  if (!S || !S.league) { setH(el, ''); return; }
  const fid = pendingFocus != null ? pendingFocus : (S.focusId || S.myId);
  if (pendingFocus != null && S.focusId === pendingFocus) pendingFocus = null;
  const lg = [...S.league].sort((a, b) => ((b.h.id === S.myId || b.a.id === S.myId) - (a.h.id === S.myId || a.a.id === S.myId)));
  el.style.setProperty('--sn', lg.length); el.style.setProperty('--sh', Math.ceil(lg.length / 2));
  const tl = t => t.logo ? `<img src="${esc(t.logo)}" alt="">` : `<span class="ini">${esc(t.name.split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase())}</span>`;
  setH(el, lg.map(m => { const on = m.h.id === fid || m.a.id === fid, mine = m.h.id === S.myId || m.a.id === S.myId;
    const row = t => `<div class="sr" ${mine ? '' : `data-mu="${t.id}"`}>${tl(t)}<span class="sn ${t.id === S.myId ? 'g' : ''}">${esc(t.name)}</span><b>${(Math.round(t.act * 100) / 100).toFixed(2)}</b></div>`;
    return `<div class="sm3 ${on ? 'on' : ''} ${mine ? 'mine' : ''}" data-mu="${mine ? S.myId : m.h.id}">${row(m.h)}${row(m.a)}</div>`; }).join(''));
}


/* ---------- celebrations ---------- */
const seenFeed = new Set(); let feedPrimed = false; const celebQ = []; let celebOn = false;
function checkCelebrations() {
  const F = (S && S.feed) || [];
  for (const x of F) {
    const k = x.t + ':' + x.id;
    if (seenFeed.has(k)) continue;
    seenFeed.add(k);
    if (!feedPrimed) continue;
    if (!(x.mine || x.opp)) continue;
    const td = /TOUCHDOWN/i.test(x.play || '') || (x.pos !== 'K' && x.d >= 5.5);
    let kind = null;
    if (td) kind = x.pos === 'D/ST' ? 'DEFENSE TD!' : 'TOUCHDOWN!';
    else if (x.pos === 'K' && x.d >= 3) kind = 'FIELD GOAL!';
    else if (x.d >= 4) kind = 'BIG PLAY!';
    if (kind) celebQ.push({ ...x, kind });
  }
  feedPrimed = true;
  if (!celebOn && celebQ.length) celebrate(celebQ.shift());
}
async function celebrate(x) {
  celebOn = true;
  const g = S && gameOfAb ? gameOfAb(x.ab) : null;
  const team = g ? (g.home.ab === x.ab ? g.home : g.away) : null;
  x.col = (team && team.color) || '#c8102e'; x.alt = (team && team.alt) || '#ffffff';
  if (x.jersey == null && x.id > 0) { try { const b = bios[x.id] && !bios[x.id].loading ? bios[x.id] : await Promise.race([window.fl.player(x.id), new Promise(r => setTimeout(() => r(null), 900))]); if (b && b.jersey) { bios[x.id] = bios[x.id] && !bios[x.id].loading ? bios[x.id] : b; x.jersey = String(b.jersey).replace('#', ''); } } catch {} }
  const good = !x.opp;
  const el = document.createElement('div');
  el.className = 'celeb ' + (good ? 'good' : 'bad');
  const words = x.kind.split(' ');
  const conf = good ? Array.from({ length: 70 }, (_, i) => `<i style="left:${Math.random() * 100}%;background:${['#00c27a', '#f5c542', '#4c8dff', '#ffffff', '#ff4d79'][i % 5]};animation-delay:${(Math.random() * 0.8).toFixed(2)}s;animation-duration:${(2.2 + Math.random() * 1.8).toFixed(2)}s;transform:rotate(${Math.round(Math.random() * 360)}deg)"></i>`).join('') : '';
  setH(el, `<div class="cbg"></div><div class="conf">${conf}</div>
    <div class="ccard">
      <div class="cpts"><div><b>${x.d >= 0 ? '+' : ''}${(Math.round(x.d * 100) / 100).toFixed(2)}</b><span>POINTS</span></div><p>${esc(x.play || x.n)}</p></div>
      <div class="cstage">
        <svg class="splash" viewBox="0 0 400 320"><path d="M200 22c38 0 52 30 84 26s62 10 66 46-20 44-6 76 18 74-24 88-56 30-104 24-70 22-104-4-30-56-56-86-26-62 6-92 48-24 70-52 34-26 64-26z" fill="${esc(x.col)}"/>${Array.from({ length: 9 }, (_, i) => `<circle cx="${40 + ((i * 97) % 320)}" cy="${30 + ((i * 61) % 260)}" r="${6 + (i % 4) * 4}" fill="${esc(x.col)}" opacity=".9"/>`).join('')}</svg>
        <div class="cword">${(x.kind === 'TOUCHDOWN!' ? ['TOUCH', 'DOWN!'] : words).map((w, i) => `<span style="animation-delay:${0.15 + i * 0.2}s">${esc(w)}</span>`).join('')}</div>
        <div class="cplayer">
          ${x.head ? `<img class="chead" src="${esc(x.head)}" alt="">` : ''}
          <svg class="cbody" viewBox="0 0 220 150"><path d="M38 40 Q70 18 110 22 Q150 18 182 40 L210 92 L176 104 L168 84 L166 150 L54 150 L52 84 L44 104 L10 92 Z" fill="${esc(x.col)}" stroke="#111" stroke-width="4" stroke-linejoin="round"/><path d="M14 84 L42 96 M206 84 L178 96" stroke="${esc(x.alt)}" stroke-width="7"/><path d="M84 24 Q110 44 136 24" fill="none" stroke="${esc(x.alt)}" stroke-width="6"/><text x="110" y="118" text-anchor="middle" font-family="Barlow Condensed,Impact,sans-serif" font-weight="800" font-size="64" fill="${esc(x.alt)}" stroke="#111" stroke-width="2">${esc(x.jersey || '')}</text></svg>
        </div>
      </div>
      <div class="cfoot"><b>${esc(x.n)}</b> <span>${esc(x.pos)} · ${esc(x.ab)}</span><div>${esc(x.team)} <b>${f1(x.tot ?? 0)}</b> – <b>${f1(x.oppTot ?? 0)}</b> ${esc(x.oppName || '')}</div></div>
    </div>`);
  document.body.appendChild(el);
  const done = () => { el.classList.add('out'); setTimeout(() => { el.remove(); celebOn = false; if (celebQ.length) celebrate(celebQ.shift()); }, 450); };
  el.onclick = done;
  setTimeout(done, good ? 6500 : 4500);
}


/* ---------- per-play tooltips on the field ---------- */
(() => {
  const tip = document.createElement('div'); tip.className = 'ptip'; tip.style.display = 'none'; document.body.appendChild(tip);
  document.addEventListener('mousemove', e => {
    const t = e.target.closest && e.target.closest('.pl[data-tip]');
    const txt = t ? t.getAttribute('data-tip') : window.GC && e.target.classList && e.target.classList.contains('gcfx') ? GC.tip(e) : null;
    if (!txt) { tip.style.display = 'none'; return; }
    tip.textContent = txt; tip.style.display = '';
    const x = Math.min(window.innerWidth - tip.offsetWidth - 10, e.clientX + 14), y = e.clientY + 16;
    tip.style.left = x + 'px'; tip.style.top = y + 'px';
  });
})();


/* ---------- GameCast (big field + drive panel) ---------- */
let gcDrive = {}; const driveFetch = {};
// Big field: a canvas that gamecast.js animates on its own frame loop. We only hand it the latest state here.
function gcField(id, G, viewing, mini, pre) {
  if (!window.GC) return field(G);
  const t = x => ({ ab: x.ab, name: x.name, color: x.color, alt: x.alt, logo: x.logo });
  const sp = G.state === 'in' ? spot(G) : null, D = G.drive;
  const key = (mini ? 'c' : pre || 'g') + id;
  GC.set(key, { away: t(G.away), home: t(G.home), state: G.state, viewing: !!viewing, mini: !!mini, red: !!(G.sit && G.sit.red),
    sp: sp ? { pos: sp.pos, dir: sp.dir || 0, gain: sp.gain } : null,
    label: G.state === 'in' ? G.detail : G.state === 'post' ? G.detail : 'Kickoff ' + new Date(G.date).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' }),
    drive: D && D.plays && D.plays.length ? { id: D.id, away: !!D.away, start: D.start, live: !!D.live, plays: D.plays } : null });
  const o = GC.opt;
  // the wrapper sets the size; the canvas is absolutely placed so its pixel size can never feed back into layout
  // (sizing is inline as well as in styles.css so a missing stylesheet rule can't let the canvas grow)
  const cv = `<div class="gcbox${mini ? ' mini' : ''}" style="position:relative;overflow:hidden;aspect-ratio:1000/${mini ? 300 : 420}"><canvas class="gcfx" id="gcfx-${esc(key)}" data-gc="${esc(key)}" style="position:absolute;inset:0;width:100%;height:100%"></canvas></div>`;
  if (mini) return cv;
  return `${cv}
    <div class="gcopt"><span class="gckey" title="Each bar on the field is one play of this drive. Hover a bar for the play, click it to watch it."><span><i></i>Run</span><span><i class="pa"></i>Pass</span><span><i class="pe"></i>Penalty</span><span><i class="ki"></i>Kick</span><span><i class="lo"></i>Loss</span><span><i class="sc"></i>Score</span></span><span class="segs"><button class="seg ${o.skin !== 'retro' ? 'on' : ''}" data-gcskin="cast">Sky Cam</button><button class="seg ${o.skin === 'retro' ? 'on' : ''}" data-gcskin="retro">Arcade</button></span><button class="seg ${o.players ? 'on' : ''}" data-gcpl="1" title="Players are a stylized formation, not real tracking">Players</button></div>`;
}
// pre = canvas key prefix: 'g' on the Matchup tab, 'p' on a player page (both can be in the DOM at once)
function gamecast(g, pre = 'g') {
  const G0 = mg(g), K = kl(g);
  const selId = gcDrive[g.id];
  let G = G0, viewing = null;
  const selD = selId && (g.drives || []).find(d => d.id === selId);
  if (selD) {
    const fk = g.id + ':' + selId + ':' + (selD.n || 0); // refetch when an in-progress drive gains a play
    let full = driveFetch[fk];
    if (!full) { driveFetch[fk] = { loading: true }; window.fl.drive(g.id, selId).then(v => { driveFetch[fk] = v || { plays: [] }; driveFetch[g.id + ':' + selId] = driveFetch[fk]; renderMarket(); }); full = driveFetch[g.id + ':' + selId]; }
    if (full && full.plays) {
      viewing = full;
      const last = full.plays[full.plays.length - 1];
      G = { ...G0, state: 'in', drive: { ...full, live: true }, klive: last ? { ...(G0.klive || {}), pos: last.e, possHome: !full.away, yfd: 0, goal: false } : G0.klive, sit: { ...G0.sit, red: false } };
    }
  }
  const sp = G.state === 'in' ? spot(G) : null;
  const toN = t => K && G0.state === 'in' ? (t === G0.away ? K.toA : K.toH) : null;
  const sc = t => `<div class="bft"><img src="${esc(t.logo)}" alt=""><div><div class="ab">${esc(t.ab)}</div><div class="rec">${esc(t.rec)}</div>${toN(t) != null ? `<div class="tos" title="Timeouts left: ${toN(t)}"><span class="tol">TIMEOUTS</span> ${toPips(toN(t))}</div>` : ''}</div></div>`;
  const ls = (t) => { const a = t.ls || []; return [0, 1, 2, 3].map(i => `<td>${a[i] != null ? a[i] : ''}</td>`).join('') + `<td>${a[4] != null ? a[4] : ''}</td><td><b>${G0.state === 'pre' ? '' : t.score}</b></td>`; };
  const cur = G0.drive;
  const ballOn = (() => { const p = sp ? sp.pos : null; if (p == null) return '–'; return p === 50 ? '50' : p < 50 ? `${G0.away.ab} ${p}` : `${G0.home.ab} ${100 - p}`; })();
  const dd = (G0.sit.dd || '').split(' at ')[0];
  const resultTxt = viewing ? (viewing.result || 'In progress') : cur && cur.result ? cur.result : G0.state === 'in' ? 'In progress' : G0.state === 'post' ? 'Final' : '–';
  const drives = (g.drives || []).slice().reverse();
  const dfilter = gcFilter[g.id] || 'all';
  const dl = drives.filter(d => dfilter === 'all' || (dfilter === 'score' && d.isScore) || (dfilter === 'q' + d.q));
  const qs = [...new Set(drives.map(d => d.q).filter(Boolean))].sort();
  return `<div class="bigfield gcast${window.GC && GC.opt.skin === 'retro' ? ' arc' : ''}" data-gcg="${esc(g.id)}" data-gck="${pre}"${pre === 'p' ? ' style="margin:0"' : ''}>
    <div class="bfh">${sc(G0.away)}<div class="bfs"><span class="bfn">${G0.state === 'pre' ? '' : G0.away.score}</span>${sp && sp.possAway && !viewing ? '<span class="poss">●</span>' : ''}<div class="bfc">${G0.state === 'in' ? `<span class="g">${esc(G0.detail)}</span>` : G0.state === 'post' ? 'Final' : esc(new Date(G0.date).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' }))}<div class="mut sm">${esc(G0.tv || '')}</div></div>${sp && sp.possHome && !viewing ? '<span class="poss">●</span>' : ''}<span class="bfn">${G0.state === 'pre' ? '' : G0.home.score}</span></div>${sc(G0.home).replace('class="bft"', 'class="bft r"')}</div>
    <div class="gcgrid">
      <div>
        ${viewing ? `<div class="viewing">Viewing drive: <b>${esc(viewing.ab)}</b> · ${esc(viewing.desc)} · ${esc(viewing.result || 'in progress')} <button class="seg" data-gcd="">Back to live</button></div>` : ''}
        ${gcField(g.id, G, viewing, false, pre)}
        <div class="gcstats">
          <div><span>Down</span><b>${esc(viewing ? '–' : dd || '–')}</b></div>
          <div><span>Ball on</span><b>${esc(ballOn)}</b></div>
          <div><span>${viewing ? 'Drive' : 'This drive'}</span><b>${esc((viewing || cur || {}).desc || '–')}</b></div>
          <div><span>Result</span><b class="${/Touchdown|Field Goal|TD|FG/i.test(resultTxt) ? 'gold' : ''}">${esc(resultTxt)}</b></div>
        </div>
        ${G0.state === 'in' && G0.sit.last && !viewing ? `<div class="lastplay"><span class="mut sm">LAST PLAY</span><div>${esc(G0.sit.last)}</div></div>` : ''}
      </div>
      <div class="gcside">
        <table class="lsc"><thead><tr><th></th><th>1</th><th>2</th><th>3</th><th>4</th><th>OT</th><th>T</th></tr></thead><tbody>
          <tr><td><b>${esc(G0.away.ab)}</b></td>${ls(G0.away)}</tr><tr><td><b>${esc(G0.home.ab)}</b></td>${ls(G0.home)}</tr></tbody></table>
        <div class="segs dtabs"><button class="seg ${dfilter === 'all' ? 'on' : ''}" data-gcf="all">All drives</button><button class="seg ${dfilter === 'score' ? 'on' : ''}" data-gcf="score">Scoring</button>${qs.map(q => `<button class="seg ${dfilter === 'q' + q ? 'on' : ''}" data-gcf="q${q}">${q > 4 ? 'OT' : ORD(q)}</button>`).join('')}</div>
        <div class="dlist">${dl.map((d, i) => `<div class="drow ${d.id === selId ? 'on' : ''} ${d.isScore ? 'score' : ''}" data-gcd="${esc(d.id)}">${d.logo ? `<img src="${esc(d.logo)}" alt="">` : ''}<div><b>${esc(d.ab)}</b> <span class="mut">${esc(d.desc)}</span><div class="sm"><span class="${d.isScore ? 'gold' : 'mut'}">${esc(d.result || (i === 0 && G0.state === 'in' ? 'In progress' : ''))}</span> <span class="dim">· ${d.q > 4 ? 'OT' : ORD(d.q || 1)} Qtr · ${esc(d.startText)}${d.endText ? ' → ' + esc(d.endText) : ''}</span></div></div><span class="dchev">${d.id === selId ? '▾' : '▸'}</span></div>${d.id === selId ? drivePlays(g.id, viewing) : ''}`).join('') || '<div class="mut sm">Drives show up once the game starts.</div>'}</div>
      </div>
    </div>
  </div>`;
}
// Every play of the selected drive; clicking one animates it on the field.
const gcPlay = {};
function drivePlays(gid, full) {
  if (!full || !full.plays) return '<div class="dplays"><div class="mut sm">Loading plays…</div></div>';
  if (!full.plays.length) return '<div class="dplays"><div class="mut sm">No plays recorded for this drive.</div></div>';
  const cls = pl => { const k = window.GC ? GC.kind(pl) : ''; return pl.sc ? 'sc' : k === 'pen' ? 'pe' : k === 'sack' || k === 'int' || pl.y < 0 ? 'lo' : k === 'pass' || k === 'inc' ? 'pa' : k === 'kick' || k === 'punt' || k === 'fg' ? 'ki' : ''; };
  return `<div class="dplays"><div class="dplh"><span class="mut sm">${full.plays.length} play${full.plays.length === 1 ? '' : 's'} · click one to watch it</span><button class="seg" data-gcr="1">▶ Replay drive</button></div>
    ${full.plays.map((pl, i) => `<div class="prow ${gcPlay[gid] === i ? 'on' : ''}" data-gcp="${i}"><span class="gckey"><i class="${cls(pl)}"></i></span><div><b>${esc(pl.dd || pl.ty || 'Play')}</b><div class="sm mut">${esc(pl.t)}</div></div></div>`).join('')}</div>`;
}
const gcFilter = {};
// GameCast controls work wherever the component is shown (Matchup tab or a player page)
function gcRedraw() { renderMarket(); if (view === 'players' && selPlayer != null) renderPlayers(); }
document.addEventListener('click', e => {
  const box = e.target.closest('.gcast'); if (!box) return;
  const gid = box.dataset.gcg, key = (box.dataset.gck || 'g') + gid;
  const pp = e.target.closest('[data-gcp]'); if (pp && window.GC) { gcPlay[gid] = Number(pp.dataset.gcp); GC.play(key, gcPlay[gid]); gcRedraw(); return; }
  const rp = e.target.closest('[data-gcr]'); if (rp && window.GC) { gcPlay[gid] = null; GC.replay(key); gcRedraw(); return; }
  const d = e.target.closest('[data-gcd]'); if (d) { gcDrive[gid] = d.dataset.gcd && d.dataset.gcd !== gcDrive[gid] ? d.dataset.gcd : null; gcPlay[gid] = null; gcRedraw(); return; }
  const f = e.target.closest('[data-gcf]'); if (f) { gcFilter[gid] = f.dataset.gcf; gcRedraw(); return; }
  const k = e.target.closest('[data-gcskin]'); if (k && window.GC) { GC.setOpt('skin', k.dataset.gcskin); gcRedraw(); renderGames(); return; }
  const pb = e.target.closest('[data-gcpl]'); if (pb && window.GC) { GC.setOpt('players', !GC.opt.players); gcRedraw(); }
});


/* ---------- rolling "big plays" ticker (ESPN-style crawl) ---------- */
// The crawl is a conveyor: items scroll left forever; when one leaves the left edge it is removed
// and the next play in rotation is appended on the right. Live updates only change what comes next
// (new plays jump the queue) and patch text of items already on screen, so the scroll never jumps.
const TK = { off: 0, last: 0, hover: false, list: [], byK: new Map(), cur: 0, cycW: 0, lapMax: 0, pending: [], seen: new Set(), newIds: new Set(), running: false, primed: false };
const TK_PER_TEAM = 5;                                      // up to 5 per team = 10 in rotation
const TK_SPEED = 0.06;                                      // px per ms (~60 px/s)
function tickerAgo(t) { const a = Math.round((Date.now() - t) / 60000); return a < 1 ? 'now' : a < 60 ? a + 'm ago' : Math.floor(a / 60) + 'h ago'; }
function tickerCls(x) { return `tci ${x.mine ? 'mine' : x.opp ? 'opp' : ''} ${TK.newIds.has(x.k) ? 'new' : ''}`; }
function tickerInner(x) {
  return `${x.head ? `<img src="${esc(x.head)}" alt="">` : ''}
    <div class="tcb"><div class="tcl1"><b class="tn">${esc(x.n)}</b> <span class="tteam">${esc(x.team)}</span>${x.tot != null ? ` <span class="tt">${f1(x.tot)}–${f1(x.oppTot)}</span>` : ''} <span class="tag">${x.mine ? 'YOUR PLAYER' : x.opp ? 'OPPONENT' : ''}</span><span class="tago">${tickerAgo(x.t)}</span></div>
    <div class="tcl2">${esc((x.play || '').slice(0, 120))}</div></div>
    <div class="tpts ${x.d >= 0 ? 'g' : 'p'}">${x.d >= 0 ? '+' : ''}${f1(x.d)}<span>PTS</span></div>`;
}
// Merge repeat entries for the same play (ESPN often posts one play in several small updates,
// and stat corrections re-send the same play text), then keep the most recent per team.
function tickerPlays(feed) {
  const merged = [], byKey = new Map();
  for (const x of feed) {                                   // feed is newest-first
    if (!(x.mine || x.opp)) continue;                       // only my matchup
    const k = x.id + '|' + (x.play || ('t' + Math.floor(x.t / 60000)));
    const m = byKey.get(k);
    if (m) { m.d += x.d; continue; }                        // older update of the same play: fold in its points
    const c = { ...x, k }; byKey.set(k, c); merged.push(c);
  }
  const pick = side => {
    const all = merged.filter(x => (side === 'mine' ? x.mine : x.opp) && Math.abs(x.d) >= 0.05);
    const big = all.filter(x => Math.abs(x.d) >= 1);        // prefer meaningful plays
    return (big.length >= 3 ? big : all).slice(0, TK_PER_TEAM);
  };
  return [...pick('mine'), ...pick('opp')].sort((a, b) => b.t - a.t);
}
function updateTicker() {
  const tk = $('ticker2'); if (!tk || !S) return;
  const F = tickerPlays(S.feed || []);
  const first = !TK.primed; TK.primed = true;
  if (!F.length) {                                          // nothing to roll at all: keep the bar, say why
    TK.list = []; TK.byK.clear(); TK.pending = []; TK.off = 0;
    setH(tk, `<div class="tkh"><span>FANTASY</span>BIG PLAYS</div><div class="tview"><div class="tempty">No point updates in your matchup yet. New scoring plays will roll here.</div></div>`);
    return;
  }
  for (const x of F) if (!TK.seen.has(x.k)) {
    TK.seen.add(x.k);
    if (!first) { TK.newIds.add(x.k); TK.pending.push(x.k); setTimeout(() => TK.newIds.delete(x.k), 60000); }
  }
  TK.list = F; TK.byK = new Map(F.map(x => [x.k, x]));
  if (!tk.querySelector('.ttrack')) {
    tk.innerHTML = `<div class="tkh"><span>FANTASY</span>BIG PLAYS</div><div class="tview"><div class="ttrack"></div></div>`;
    const v = tk.querySelector('.tview');
    v.addEventListener('mouseenter', () => TK.hover = true); v.addEventListener('mouseleave', () => TK.hover = false);
    TK.off = 0; TK.cur = 0; TK.cycW = 0; TK.lapMax = 0; TK.pending = [];
  }
  if (TK.pending.length) tickerMakeRoom();
  // refresh items already on screen (points, score, "5m ago") in place
  for (const el of tk.querySelectorAll('.tci[data-k]')) {
    const x = TK.byK.get(el.dataset.k); if (!x) continue;
    const cls = tickerCls(x), html = tickerInner(x);
    if (el.className !== cls) el.className = cls;
    if (el._h !== html) { el.innerHTML = html; el._h = html; }
  }
  tickerFill();
  if (!TK.running) { TK.running = true; TK.last = 0; requestAnimationFrame(tickerLoop); }
}
function tickerNext() {
  while (TK.pending.length) { const k = TK.pending.shift(); if (TK.byK.has(k)) return TK.byK.get(k); }  // fresh plays first
  if (TK.cur >= TK.list.length) return null;                // end of a lap
  return TK.list[TK.cur++];
}
// A fresh play shouldn't wait behind an end-of-lap gap: shrink a trailing spacer so it enters next.
function tickerMakeRoom() {
  const tr = document.querySelector('#ticker2 .ttrack'), view = document.querySelector('#ticker2 .tview');
  if (!tr || !view) return;
  const vw = view.clientWidth, last = tr.lastElementChild;
  if (!last || last.className !== 'tsp') return;
  const left = last.offsetLeft + TK.off;
  if (left >= vw) last.remove(); else last.style.width = Math.max(40, vw + 40 - left) + 'px';
}
// Keep the track filled past the right edge. Each lap ends with a spacer so a lap is at least a bar
// plus its widest item long: with only a play or two, the same play never shows twice at once.
function tickerFill() {
  const tr = document.querySelector('#ticker2 .ttrack'), view = document.querySelector('#ticker2 .tview');
  if (!tr || !view || !TK.list.length) return;
  const vw = view.clientWidth;
  let guard = 0;
  while (guard++ < 40) {
    const last = tr.lastElementChild;
    const right = last ? last.offsetLeft + last.offsetWidth + TK.off : 0;
    if (right > vw + 80) break;
    const x = tickerNext();
    if (!x) {                                               // lap done: pad to a full bar width, then start over
      const sp = document.createElement('div'); sp.className = 'tsp';
      sp.style.width = Math.max(120, vw + TK.lapMax - TK.cycW) + 'px';
      tr.appendChild(sp); TK.cur = 0; TK.cycW = 0; TK.lapMax = 0; continue;
    }
    const el = document.createElement('div');
    el.className = tickerCls(x); el.dataset.k = x.k; el.dataset.pid = x.id;
    el.innerHTML = el._h = tickerInner(x);
    tr.appendChild(el); TK.cycW += el.offsetWidth; TK.lapMax = Math.max(TK.lapMax, el.offsetWidth);
  }
}
function tickerLoop(ts) {
  const tr = document.querySelector('#ticker2 .ttrack');
  if (!tr) { TK.running = false; return; }
  const dt = TK.last ? Math.min(100, ts - TK.last) : 16; TK.last = ts;
  if (!TK.hover) TK.off -= dt * TK_SPEED;
  const f = tr.firstElementChild;                           // recycle whatever has scrolled off the left
  if (f && f.offsetWidth + TK.off <= 0) { TK.off += f.offsetWidth; f.remove(); }
  tickerFill();
  tr.style.transform = `translateX(${TK.off}px)`;
  requestAnimationFrame(tickerLoop);
}


/* ---------- drag & drop widgets (saved per computer) ---------- */
const DRAG = { on: false, el: null, kind: null };
function lsGet(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }
function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }
function gameOrder() { return lsGet('fl.gameOrder', []); }
function applyLayout() {
  const L = lsGet('fl.layout', null); if (!L) return;
  for (const [cid, ids] of Object.entries(L)) { const c = $(cid); if (!c) continue; for (const id of ids) { const w = $(id); if (w) c.appendChild(w); } }
  let n = 0; for (const cid of ['c-left', 'c-right']) for (const w of $(cid).querySelectorAll(':scope > .wdg')) w.style.order = ++n;
}
function saveLayout() {
  const L = {}; for (const c of document.querySelectorAll('.wcol')) L[c.id] = [...c.querySelectorAll(':scope > .wdg')].map(w => w.id);
  lsSet('fl.layout', L); applyLayout();
}
function afterEl(container, y, sel) {
  const els = [...container.querySelectorAll(sel)].filter(e => e !== DRAG.el && e !== DRAG.ph);
  for (const e of els) { const r = e.getBoundingClientRect(); if (y < r.top + r.height / 2) return e; }
  return null;
}
function flip(container, sel, mutate) {
  const els = [...container.querySelectorAll(sel)];
  const before = new Map(els.map(e => [e, e.getBoundingClientRect().top]));
  mutate();
  for (const e of els) {
    const b = before.get(e), a = e.getBoundingClientRect().top;
    if (b == null || Math.abs(b - a) < 1) continue;
    e.style.transition = 'none'; e.style.transform = `translateY(${b - a}px)`;
    requestAnimationFrame(() => { e.style.transition = 'transform .18s ease'; e.style.transform = ''; });
  }
}
document.addEventListener('pointerdown', e => {
  if (e.button !== 0) return;
  // widgets: grab the header (title row); buttons and links in it still click
  const h = e.target.closest('.wdg .h, .wdg .side-h');
  if (h && !e.target.closest('button, a, input, select, [data-pid], [data-tk], [data-gid]')) { const w = h.closest('.wdg'); if (!w) return; DRAG.pending = { el: w, kind: 'wdg', x: e.clientX, y: e.clientY }; return; }
  // game cards: grab anywhere on the card; a plain click still opens the game / player / prop
  const g = e.target.closest('#games > .gwrap');
  if (g) DRAG.pending = { el: g, kind: 'game', x: e.clientX, y: e.clientY };
});
function startDrag(p, e) {
  const el = p.el, r = el.getBoundingClientRect();
  DRAG.on = true; DRAG.el = el; DRAG.kind = p.kind; DRAG.dx = e.clientX - r.left; DRAG.dy = e.clientY - r.top;
  const ph = document.createElement('div'); ph.className = 'dph'; ph.style.height = r.height + 'px';
  if (p.kind === 'wdg') ph.classList.add('wdg'); else ph.classList.add('gwrap');
  el.parentElement.insertBefore(ph, el); DRAG.ph = ph;
  const ghost = el.cloneNode(true); ghost.classList.add('dghost'); ghost.style.width = r.width + 'px'; ghost.style.left = r.left + 'px'; ghost.style.top = r.top + 'px';
  ghost.querySelectorAll('[id]').forEach(n => n.removeAttribute('id')); ghost.removeAttribute('id');
  document.body.appendChild(ghost); DRAG.ghost = ghost;
  el.style.display = 'none';
  document.body.classList.add('is-dragging');
  const sel = window.getSelection && window.getSelection(); if (sel) sel.removeAllRanges();
}
// a drag must never start a text selection or the browser's own drag image (the faded copy of selected text)
for (const ev of ['selectstart', 'dragstart']) document.addEventListener(ev, e => { if (DRAG.pending || DRAG.on) e.preventDefault(); });
let scrollTimer = null;
document.addEventListener('pointermove', e => {
  if (DRAG.pending && !DRAG.on) { if (Math.hypot(e.clientX - DRAG.pending.x, e.clientY - DRAG.pending.y) < 5) return; startDrag(DRAG.pending, e); }
  if (!DRAG.on) return;
  DRAG.ghost.style.left = (e.clientX - DRAG.dx) + 'px'; DRAG.ghost.style.top = (e.clientY - DRAG.dy) + 'px';
  const ph = DRAG.ph;
  if (DRAG.kind === 'game') {
    const c = $('games'); const a = afterEl(c, e.clientY, ':scope > .gwrap, :scope > .dph');
    if ((a && ph.nextSibling !== a) || (!a && c.lastElementChild !== ph)) flip(c, ':scope > .gwrap', () => { if (a) c.insertBefore(ph, a); else c.appendChild(ph); });
  } else {
    const col = document.elementsFromPoint(e.clientX, e.clientY).map(x => x.closest && x.closest('.wcol')).find(Boolean) || ph.parentElement;
    document.querySelectorAll('.wcol').forEach(c => c.classList.toggle('drop-target', c === col));
    const a = afterEl(col, e.clientY, ':scope > .wdg');
    if (ph.parentElement !== col || (a && ph.nextSibling !== a) || (!a && col.lastElementChild !== ph)) flip(col, ':scope > .wdg', () => { if (a) col.insertBefore(ph, a); else col.appendChild(ph); });
  }
  // auto-scroll near the window edges
  clearInterval(scrollTimer);
  const edge = 70, v = e.clientY < edge ? -14 : e.clientY > window.innerHeight - edge ? 14 : 0;
  if (v) scrollTimer = setInterval(() => window.scrollBy(0, v), 16);
});
function endDrag() {
  clearInterval(scrollTimer);
  if (DRAG.pending && !DRAG.on) { DRAG.pending = null; return; }
  if (!DRAG.on) return;
  const { el, ph, ghost } = DRAG;
  const r = ph.getBoundingClientRect();
  ghost.style.transition = 'left .16s ease, top .16s ease, transform .16s ease, box-shadow .16s ease';
  ghost.style.left = r.left + 'px'; ghost.style.top = r.top + 'px'; ghost.style.transform = 'none'; ghost.style.boxShadow = 'none';
  setTimeout(() => {
    ph.parentElement.insertBefore(el, ph); ph.remove(); ghost.remove(); el.style.display = '';
    document.body.classList.remove('is-dragging');
    document.querySelectorAll('.wcol').forEach(c => c.classList.remove('drop-target'));
    if (DRAG.kind === 'game') lsSet('fl.gameOrder', [...$('games').querySelectorAll(':scope > .gwrap')].map(x => x.dataset.wg));
    else saveLayout();
    DRAG.on = false; DRAG.el = DRAG.ph = DRAG.ghost = DRAG.pending = null; DRAG.justDragged = Date.now();
    if (S) { $('games')._h = null; renderGames(); renderMarket(); }
  }, 170);
}
document.addEventListener('pointerup', endDrag);
window.addEventListener('blur', endDrag);
// swallow the click that follows a drag on a game card
window.addEventListener('click', e => { if ((DRAG.on || (DRAG.justDragged && Date.now() - DRAG.justDragged < 400))) { e.stopPropagation(); e.preventDefault(); } }, true);
applyLayout();
