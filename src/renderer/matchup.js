/* Matchup page: render(), banner, hero, ESPN win-probability chart, matchup strip, insights, league and standings widgets, head-to-head lineups. */

import { setH, $, C, esc, f1, pc, TILE } from './core.js';
import { S, view, setView, setSelGame } from './state.js';
import { renderGames } from './games.js';
import { renderMarket, hoverize } from './markets.js';
import { renderProps } from './props.js';
import { renderPlayers } from './players.js';
import { renderSeason } from './season.js';
import { renderFeed } from './feed.js';

let showBench = false;
let showWP = true; try { showWP = localStorage.getItem('showWP') !== '0'; } catch {}

export function render() {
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

/* ---------- head-to-head lineup ---------- */
const SLOT_ORD = ['QB', 'RB', 'WR', 'TE', 'FLEX', 'D/ST', 'K'];
export function mktTip(m) { return `Market-implied from Kalshi props (${m.cov.join(', ')}); everything else from ESPN. Floor/ceiling = 10th/90th percentile.`; }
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

/* ---------- other matchups ---------- */
export let openMu = null;
export function setOpenMu(v) { openMu = v; }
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
  const tl = t => t.logo ? `<img src="${esc(t.logo)}" alt="">` : `<span class="ini">${esc(t.name.split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase())}</span>`;
  setH(el, lg.map(m => { const on = m.h.id === fid || m.a.id === fid, mine = m.h.id === S.myId || m.a.id === S.myId;
    const row = t => `<div class="sr" ${mine ? '' : `data-mu="${t.id}"`}>${tl(t)}<span class="sn ${t.id === S.myId ? 'g' : ''}">${esc(t.name)}</span><b>${(Math.round(t.act * 100) / 100).toFixed(2)}</b></div>`;
    return `<div class="sm3 ${on ? 'on' : ''} ${mine ? 'mine' : ''}" data-mu="${mine ? S.myId : m.h.id}">${row(m.h)}${row(m.a)}</div>`; }).join(''));
}
