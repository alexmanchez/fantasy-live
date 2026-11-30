/* Matchup page: render(), hero, ESPN win-probability chart, matchup strip, insights, league and standings widgets, head-to-head lineups. */

import { setH, $, C, esc, f1, pc, TILE, logOnce } from './core.js';
import { S, view, setView, setSelGame, viewingOther } from './state.js';
import { renderGames } from './games.js';
import { renderMarket } from './markets.js';
import { renderProps } from './props.js';
import { renderPlayers } from './players.js';
import { renderSeason } from './season.js';
import { renderFeed, renderTicker } from './feed.js';
import { renderChrome, emptyHero } from './onboarding.js';

let showBench = false;
let showWP = true; try { showWP = localStorage.getItem('showWP') !== '0'; } catch {}

/* Every widget renders inside its own try/catch: one throwing widget (bad data, bad saved state) must not stop the others.
   Returns true when nothing threw, so the entry only remembers a snapshot as "drawn" after a clean render. */
export function render() {
  const d = S;
  const steps = [
    ['chrome', () => renderChrome(d)],
    ['crumb', () => { $('crumb').textContent = d.week ? `${d.leagueName || 'League'} · Week ${d.week}` : 'NFL live'; }],
    ['viewing', renderViewing], ['strip', renderStrip], ['hero', renderHero], ['feed', renderFeed], ['ticker', renderTicker], ['lineups', renderH2H],
    ['market', renderMarket], ['props', renderProps], ['insights', renderInsights], ['league', renderLeague], ['games', renderGames],
    ['players', () => { if (view === 'players') renderPlayers(); }],
    ['marketTab', () => { if (view === 'market' && window.mktView) window.mktView.render(); }],
    ['season', () => { if (view === 'season') renderSeason(); }]
  ];
  let ok = true;
  for (const [name, fn] of steps) { try { fn(); } catch (e) { ok = false; logOnce(name, e); } }
  return ok;
}

/* the persistent "whose matchup is this" bar, and the sidebar heading that follows it */
function renderViewing() {
  const d = S, v = viewingOther(d);
  setH($('viewing'), v ? `<div class="vbar" role="status"><span class="vtxt">Viewing <b>${esc(d.me.name)}</b> vs <b>${esc(d.op.name)}</b></span>${d.myId != null ? `<button class="seg" data-mu="${esc(d.myId)}">Back to my matchup</button>` : ''}</div>` : '');
  setH($('gTitle'), v ? `${esc(d.me.name)}'s games` : 'Your games');
}

const proj = t => t.espn ?? t.live;
const secs = t => { const s = Math.max(0, Math.round((Date.now() - t) / 1000)); return s < 60 ? s + ' seconds' : Math.round(s / 60) + ' minutes'; };
// one headline projection per team (ESPN's live number), then only the numbers that add something
function projCol(t) {
  const out = [`<div><span class="pjl">Projected</span> <b>${f1(proj(t))}</b> <span class="pjs">${t.espn != null ? 'ESPN' : 'clock-based'}</span></div>`];
  if (t.espn != null && t.live != null && Math.abs(t.live - t.espn) > 0.05) out.push(`<div class="pj2" title="Points scored plus ESPN's projection scaled by game time left.">Clock-based <b>${f1(t.live)}</b></div>`);
  if (t.mktN > 0 && t.mkt != null) out.push(`<div class="pj2 bl" title="Starters with Kalshi props use the market-implied projection; the rest use ESPN's. ${t.mktAsOf ? 'Prices are ' + esc(secs(t.mktAsOf)) + ' old.' : 'Price age unknown.'}">Market <b>${f1(t.mkt)}</b> (${t.mktN}${t.mktOf ? '/' + t.mktOf : ''} starters priced)</div>`);
  return out.join('');
}
const part = (name, t) => { const b = []; if (t.liveN) b.push(`${t.liveN} playing`); if (t.leftN) b.push(`${t.leftN} to play`); return `${name}: ${b.join(', ') || 'none left'}`; };

function renderHero() {
  const d = S, el = $('hero');
  if (!d.me) { setH(el, emptyHero(d)); return; }
  const me = d.me, op = d.op, mine = !viewingOther(d), all = [...me.S, ...op.S];
  const anyLive = all.some(x => x.g.state === 'LIVE');
  const allDone = all.length > 0 && all.every(x => x.g.state === 'FINAL' || x.g.state === 'BYE');
  const pill = anyLive ? `<span class="pill"><i></i>LIVE</span>` : allDone ? `<span class="pill off"><i></i>FINAL</span>` : `<span class="pill off"><i></i>UPCOMING</span>`;
  const dots = s => `<div class="dots">${[...s.S].sort((a, b) => ord(a) - ord(b)).map(x => `<i class="${x.g.state === 'LIVE' ? 'live' : x.g.state === 'PRE' ? '' : 'done'}" title="${esc(x.n)}"></i>`).join('')}</div>`;
  const logo = t => t.logo ? `<img src="${esc(t.logo)}" alt="">` : `<div class="ph ini">${esc((t.name || '?').split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase())}</div>`;
  const rec = t => `${esc(t.rec)}${t.streak ? ` · <span class="${String(t.streak)[0] === 'W' ? 'g' : 'p'}">${esc(t.streak)}</span>` : ''}`;
  const lead = me.act >= op.act, diff = me.act - op.act, gap = proj(op) - proj(me);
  const a = esc(me.name), b = esc(op.name);
  const result = Math.abs(diff) < 0.05 ? 'Final: tied'
    : mine ? `Final: you ${diff > 0 ? 'won' : 'lost'} by ${f1(Math.abs(diff))}` : `Final: ${diff > 0 ? a : b} beat ${diff > 0 ? b : a} by ${f1(Math.abs(diff))}`;
  const sub = allDone ? `<div class="subrow fin"><span class="res">${result}</span></div>`
    : `<div class="subrow"><div class="pjc">${projCol(me)}</div><div class="pjm">${gap <= 0 ? `${mine ? 'Projected' : a + ' projected'} to win by <b class="g">${f1(-gap)}</b>` : `${mine ? 'Need' : a + ' needs'} <b class="gold">${f1(gap)}</b> more than projected`}</div><div class="pjc r">${projCol(op)}</div></div>`;
  setH(el, `
    <div class="hero-top"><div class="tile">${TILE}</div><div><div class="kick">Fantasy football · Week ${esc(d.week)}</div><h1>${a} vs ${b}</h1></div><button class="seg" id="tWP" style="margin-left:auto;border:1px solid var(--line2)">${showWP ? 'Hide' : 'Show'} ESPN win %</button>${pill}</div>
    <div class="score">
      <div class="tm">${logo(me)}<div style="min-width:0"><div class="nm">${a}</div><div class="rc">${rec(me)}</div>${dots(me)}</div></div>
      <div class="mid"><div class="big"><span class="${lead ? 'lead' : 'trail'}">${f1(me.act)}</span><span class="dash">–</span><span class="${lead ? 'trail' : 'lead'}">${f1(op.act)}</span></div>
        <div class="status">${allDone ? '' : `${part(mine ? 'You' : a, me)} · ${part(mine ? 'Opp' : b, op)}`}</div></div>
      <div class="tm r">${logo(op)}<div style="min-width:0"><div class="nm">${b}</div><div class="rc">${rec(op)}</div>${dots(op)}</div></div>
    </div>
    ${showWP && me.winProb != null ? `<div class="wpbar"><span class="g"><b>${pc(me.winProb)}%</b></span><div class="wpt"><i style="width:${pc(me.winProb)}%"></i></div><span class="p"><b>${100 - pc(me.winProb)}%</b></span></div><div class="mut sm" style="text-align:center;margin-top:2px">ESPN chance to win</div><div id="wpcv"></div>` : ''}
    ${sub}`);
  drawWP();
}

const ord = x => ({ LIVE: 0, PRE: 1, FINAL: 2, BYE: 3 }[x.g.state] ?? 4);

function renderInsights() {
  const d = S;
  if (!d.me) { setH($('insights'), ''); setH($('swings'), ''); return; }
  const mine = !viewingOther(d);
  const games = Object.fromEntries((d.games || []).map(g => [g.id, g]));
  const bg = Object.values(d.byGame || {}).map(x => ({ ...x, g: games[x.gid] })).filter(x => x.g && x.g.state !== 'post' && Math.abs(x.net) > 0.3);
  const lbl = g => `${g.away.ab} @ ${g.home.ab}`;
  const roots = bg.filter(x => x.net > 0).sort((a, b) => b.net - a.net).slice(0, 3);
  const sweats = bg.filter(x => x.net < 0).sort((a, b) => a.net - b.net).slice(0, 3);
  const gap = (d.op.espn ?? d.op.live) - (d.me.espn ?? d.me.live);
  let html = `<div class="h"><span>Insights</span></div><div class="ins">`;
  const who = mine ? 'You need' : `${esc(d.me.name)} needs`;
  html += gap > 0 ? `<div class="al warn">${who} <b>${f1(gap)}</b> more points than projected.</div>` : `<div class="al good">${mine ? 'Projected' : esc(d.me.name) + ' projected'} to win by <b>${f1(-gap)}</b>.</div>`;
  html += `<div class="al">Players left: ${mine ? 'you' : esc(d.me.name)} <b>${d.me.leftN}</b> to play + <b>${d.me.liveN}</b> live · ${mine ? 'them' : esc(d.op.name)} <b>${d.op.leftN}</b> + <b>${d.op.liveN}</b> live.</div>`;
  if (mine) for (const a of d.alerts || []) html += `<div class="al ${a.lvl}">${a.html}</div>`;   // lineup advice is about my lineup only
  html += `</div>`;
  if (roots.length || sweats.length) {
    html += `<div class="h" style="margin-top:14px"><span>Games that swing it</span><span class="sm" style="text-transform:none;letter-spacing:0">${mine ? 'your points left minus theirs' : `${esc(d.me.name)} points left minus ${esc(d.op.name)}'s`}</span></div>`;
    html += [...roots, ...sweats].map(x => `<div class="root"><span><b>${lbl(x.g)}</b> <span class="mut sm">${esc(x.g.state === 'in' ? x.g.detail : new Date(x.g.date).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }))}</span><br><span class="sm mut">${x.me.map(p => esc(p.n)).join(', ') || '—'} <span class="dim">vs</span> ${x.op.map(p => esc(p.n)).join(', ') || '—'}</span></span><b class="${x.net > 0 ? 'g' : 'p'}">${x.net > 0 ? '+' : ''}${f1(x.net)}</b></div>`).join('');
  }
  setH($('insights'), html);
  setH($('swings'), `<div class="h"><span>Biggest swings still to come</span></div>${(d.swings || []).length ? `<table class="pr">${d.swings.map(x => `<tr><td>${x.head ? `<img class="hs" src="${esc(x.head)}" alt="">` : ''}<span class="${x.who === 'me' ? 'g' : 'p'}">${x.who === 'me' ? '▲' : '▼'}</span> <b>${esc(x.n)}</b> <span class="mut sm">${esc(x.pos)} · ${esc(x.g.vs)} · ${x.g.state === 'LIVE' ? esc(x.g.clock || 'live') : esc(x.g.kick)}</span></td><td class="r"><span class="pts">+${f1(x.rem)}</span></td></tr>`).join('')}</table>` : `<div class="mut">Nothing left to play.</div>`}`);
}

// fantasy team avatar (ESPN logo, or initials when a team has none)
const teamLogo = t => t && t.logo ? `<img class="tlg" src="${esc(t.logo)}" alt="">` : `<span class="tlg ini">${esc(((t && t.name) || '?').split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase())}</span>`;
function renderLeague() {
  const d = S;
  if (!d.league) { setH($('league'), ''); setH($('standings'), ''); return; }
  setH($('league'), `<div class="h"><span>League scoreboard</span><span class="sm" style="text-transform:none;letter-spacing:0">score · live proj · click a matchup to view it</span></div><table>${d.league.map(m => {
    const mine = m.h.id === d.myId || m.a.id === d.myId;
    const r = (t, o) => `<div style="display:flex;justify-content:space-between;gap:8px"><span class="tnm ${t.live > o.live ? '' : 'mut'}">${teamLogo(t)}${esc(t.name)}</span><span><b>${f1(t.act)}</b> <span class="mut">proj ${f1(t.live)}</span></span></div>`;
    return `<tr class="${mine ? 'me-row' : ''} clk2" data-mu="${mine ? d.myId : m.h.id}"><td>${r(m.h, m.a)}${r(m.a, m.h)}</td></tr>`;
  }).join('')}</table>`);
  const byId = {}; for (const m of d.league) { byId[m.h.id] = m.h; byId[m.a.id] = m.a; }
  const n1 = v => v != null && isFinite(v) ? (Math.round(v * 10) / 10).toFixed(1) : '–';
  setH($('standings'), `<div class="h"><span>Standings if this week plays out</span><span class="sm" style="text-transform:none;letter-spacing:0">top ${d.playoff} make it · ties broken by points for</span></div><table class="stbl"><thead><tr><th>#</th><th>Team</th><th class="r">W-L${d.week > 1 ? ` (Wk ${d.week - 1})` : ' now'}</th><th class="r">Proj W-L${d.week ? ` (Wk ${d.week})` : ''}</th><th class="r" title="Season points for, with this week's live projection added">Proj PF</th><th class="r" title="Season points against, with this week's opponent's live projection added">Proj PA</th></tr></thead><tbody>${d.standings.map((r, i) => `<tr class="${r.id === d.myId ? 'me-row' : ''} ${i === d.playoff - 1 ? 'cut' : ''}"><td>${i + 1}</td><td><span class="tnm">${teamLogo(byId[r.id] || r)}${esc(r.name)}</span></td><td class="r mut">${r.w}-${r.l}</td><td class="r"><b>${Math.round(r.xw)}-${r.w + r.l + 1 - Math.round(r.xw)}</b></td><td class="r">${n1(r.pf)}</td><td class="r mut">${n1(r.pa)}</td></tr>`).join('')}</tbody></table>`);
}

/* ---------- head-to-head lineup ---------- */
const SLOT_ORD = ['QB', 'RB', 'WR', 'TE', 'FLEX', 'D/ST', 'K'];
export function mktTip(m) { return `Market-implied from Kalshi props (${(m.cov || []).join(', ')}); everything else from ESPN. Floor/ceiling = 10th/90th percentile.`; }
function mktLine(x) { const m = x.mkt; return m ? `<div class="sm bl" data-mkp="${x.id}" style="cursor:pointer" title="${esc(mktTip(m))} Click for the breakdown.">mkt ${f1(m.mean)} <span class="dim">${f1(m.floor)}–${f1(m.ceil)}</span></div>` : ''; }
export function pts(x) {
  if (x.g.state === 'PRE') return `<span class="pts dim">–</span><div class="mut sm">proj ${f1(x.proj)}</div>${mktLine(x)}`;
  if (x.g.state === 'BYE') return `<span class="pts dim">BYE</span>`;
  return `<span class="pts">${f1(x.act)}</span><div class="mut sm">${x.g.state === 'LIVE' ? 'proj ' + f1(x.live) : 'final'}</div>${x.g.state === 'LIVE' ? mktLine(x) : ''}`;
}
export function gameOfAb(ab) { return (S.games || []).find(g => g.home.ab === ab || g.away.ab === ab); }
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
export function stat(x) {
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

/* ---------- ESPN win-probability chart ---------- */
// The crosshair is part of the chart markup and its position is a time, so the same patch that grows the axis moves it:
// nothing is rebuilt per snapshot and the tooltip stays on the moment the reader is pointing at.
const WP_GAP = 120000;
let wpRange = 'ALL', wpHover = null, wpGeo = null, wpRaf = 0;
const wpAt = (pts, t) => { let v = null; for (const p of pts) { if (p[0] <= t) v = p[1]; else break; } return v; };
function drawWP() {
  const wrap = $('wpcv'); if (!wrap || !S || !S.me) return;
  let h = (S.hist || []).filter(p => p.wp != null);
  const now = Date.now();
  if (S.me.winProb != null) h = h.concat([{ t: now, wp: S.me.winProb, me: S.me.act, op: S.op.act }]);
  if (wpRange !== 'ALL') { const cut = now - { '1H': 3.6e6, '3H': 3 * 3.6e6 }[wpRange]; const b4 = h.filter(p => p.t < cut).pop(); h = (b4 ? [{ ...b4, t: cut }] : []).concat(h.filter(p => p.t >= cut)); }
  const W = Math.max(300, wrap.clientWidth || 800), H = 170, pl = 6, pr = 46, pt = 10, pb = 24, iw = W - pl - pr, ih = H - pt - pb;
  const t0 = h.length ? h[0].t : now - 60000, t1 = Math.max(now, t0 + 60000);
  const X = t => pl + iw * (t - t0) / (t1 - t0), Y = p => pt + ih * (1 - p);
  wpGeo = { W, pl, iw, t0, t1 };
  // a gap of more than two minutes (sleep, app closed) breaks the line instead of drawing a flat stretch across it
  const step = f => h.map((p, i) => i === 0 || p.t - h[i - 1].t > WP_GAP ? `M${X(p.t)},${Y(f(p))}h.1` : `H${X(p.t)}V${Y(f(p))}`).join('');
  const grid = [0, .5, 1].map(p => `<line x1="${pl}" x2="${pl + iw}" y1="${Y(p)}" y2="${Y(p)}" stroke="${C('grid')}" stroke-dasharray="2 4"/><text x="${W - 4}" y="${Y(p) + 4}" text-anchor="end" font-size="11" fill="${C('axis')}">${p * 100}%</text>`).join('');
  let ticks = ''; for (let i = 0; i <= 4; i++) { const t = t0 + (t1 - t0) * i / 4; ticks += `<text x="${X(t)}" y="${H - 6}" text-anchor="${i === 0 ? 'start' : i === 4 ? 'end' : 'middle'}" font-size="11" fill="${C('axis')}">${new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</text>`; }
  const ptsMe = h.map(p => [p.t, p.wp]), ptsOp = h.map(p => [p.t, 1 - p.wp]);
  let cross = '', tip = '';
  if (wpHover != null && h.length) {
    const t = Math.max(t0, Math.min(t1, wpHover)), x = X(t), rows = [[S.me.name, C('me'), wpAt(ptsMe, t)], [S.op.name, C('opp'), wpAt(ptsOp, t)]].filter(r => r[2] != null);
    let q = null; for (const p of h) { if (p.t <= t) q = p; else break; }
    cross = `<line class="hvx" x1="${x}" x2="${x}" y1="${pt}" y2="${pt + ih}" stroke="${C('mut')}" stroke-dasharray="3 3"/>` + rows.map(r => `<circle class="hvx" cx="${x}" cy="${Y(r[2])}" r="4.5" fill="${r[1]}" stroke="${C('ring')}" stroke-width="1.5"/>`).join('');
    const pos = x / W > 0.6 ? `right:${((1 - x / W) * 100).toFixed(2)}%;margin-right:12px` : `left:${(x / W * 100).toFixed(2)}%;margin-left:12px`;
    tip = `<div class="ctip" style="${pos};top:10px"><div class="mut">${esc(new Date(t).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' }))}</div>${rows.map(r => `<div><i style="background:${r[1]}"></i>${esc(r[0])} <b>${Math.round(r[2] * 100)}%</b></div>`).join('')}${q && q.me != null ? `<div class="mut">Score ${f1(q.me)} – ${f1(q.op)}</div>` : ''}</div>`;
  }
  setH(wrap, `<div style="display:flex;justify-content:flex-end;margin-top:8px" class="segs">${['1H', '3H', 'ALL'].map(r => `<button class="seg wpr ${r === wpRange ? 'on' : ''}" data-r="${r}">${r}</button>`).join('')}</div>
    <div id="wpsvg" style="position:relative"><svg class="chart-svg" style="height:${H}px" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">${grid}${ticks}
    <path d="${step(p => 1 - p.wp)}" fill="none" stroke="${C('opp')}" stroke-width="2" stroke-linecap="round"/><path d="${step(p => p.wp)}" fill="none" stroke="${C('me')}" stroke-width="2.6" stroke-linecap="round"/>
    ${h.length ? `<circle cx="${X(t1)}" cy="${Y(h[h.length - 1].wp)}" r="4.5" fill="${C('me')}"/>` : ''}
    ${h.length < 3 ? `<text x="${pl + iw / 2}" y="${pt + 16}" text-anchor="middle" font-size="12" fill="${C('axis')}">Builds up while the app is open (ESPN updates its odds every few seconds)</text>` : ''}${cross}</svg>${tip}</div>`);
}
const schedWP = () => { if (!wpRaf) wpRaf = requestAnimationFrame(() => { wpRaf = 0; try { drawWP(); } catch (e) { logOnce('wp', e); } }); };
export function initMatchup() {
  document.addEventListener('click', e => {
    if (e.target.closest('#tWP')) { showWP = !showWP; try { localStorage.setItem('showWP', showWP ? '1' : '0'); } catch {} try { renderHero(); } catch (er) { logOnce('hero', er); } return; }
    const r = e.target.closest('.wpr'); if (r) { wpRange = r.dataset.r; schedWP(); }
  });
  document.addEventListener('mousemove', e => {
    const svg = wpGeo && e.target.closest && e.target.closest('#wpsvg svg'); if (!svg) return;
    const r = svg.getBoundingClientRect(), f = ((e.clientX - r.left) / r.width * wpGeo.W - wpGeo.pl) / wpGeo.iw;
    wpHover = wpGeo.t0 + Math.max(0, Math.min(1, f)) * (wpGeo.t1 - wpGeo.t0); schedWP();
  });
  document.addEventListener('mouseout', e => {
    if (wpHover == null || !e.target.closest || !e.target.closest('#wpsvg svg')) return;
    if (e.relatedTarget && e.relatedTarget.closest && e.relatedTarget.closest('#wpsvg svg')) return;
    wpHover = null; schedWP();
  });
  window.addEventListener('resize', schedWP);
}

/* ---------- matchup strip (switch the whole Matchup page to any game) ---------- */
let pendingFocus = null;
export function focusTeam(tid) {
  pendingFocus = tid; setSelGame(null); showBench = false;
  setView('match'); window.fl.focus(tid); renderStrip(); window.scrollTo(0, 0);
}
function renderStrip() {
  const el = $('strip'); if (!el) return;
  if (!S || !S.league) { setH(el, ''); return; }
  const fid = pendingFocus != null ? pendingFocus : (S.focusId || S.myId);
  if (pendingFocus != null && S.focusId === pendingFocus) pendingFocus = null;
  const lg = [...S.league].sort((a, b) => ((b.h.id === S.myId || b.a.id === S.myId) - (a.h.id === S.myId || a.a.id === S.myId)));
  el.style.setProperty('--sn', lg.length); el.style.setProperty('--sh', Math.ceil(lg.length / 2));
  const tl = t => t.logo ? `<img src="${esc(t.logo)}" alt="">` : `<span class="ini">${esc((t.name || '?').split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase())}</span>`;
  setH(el, lg.map(m => { const on = m.h.id === fid || m.a.id === fid, mine = m.h.id === S.myId || m.a.id === S.myId;
    const row = t => `<div class="sr" ${mine ? '' : `data-mu="${t.id}"`}>${tl(t)}<span class="sn ${t.id === S.myId ? 'g' : ''}">${esc(t.name)}</span><b>${(Math.round(t.act * 100) / 100).toFixed(2)}</b></div>`;
    return `<div class="sm3 ${on ? 'on' : ''} ${mine ? 'mine' : ''}" data-mu="${mine ? S.myId : m.h.id}">${row(m.h)}${row(m.a)}</div>`; }).join(''));
}
