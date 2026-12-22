/* Players page: list, player page, bios and game log. */

import { xpCardH, XP_SRC } from './xp.js';
import { setH, $, C, esc, f1, RB, SEG, liveTip, pct, logOnce, clockQ } from './core.js';
import { wxPct, wxWord, WX_SRC } from './wx.js';
import { S, view, selPlayer, setSelPlayer, faSel, closeFa, setView, viewingOther } from './state.js';
import { dstModelH, upWords, faSeen } from './freeagents.js';
import { mktTip, stat, gameOfAb } from './matchup.js';
import { mg } from './games.js';
import { gamecast } from './gamecast.js';
import { emptyMsg } from './onboarding.js';
import { chanceH, chgH, chgCol, yesH, noH, volH, itemLabel, itemTitle, isSleeper, settledRung, skipLine, ageH, fairOf, chanceTxt } from './markets.js';
import { termH } from './pop.js';
import { disNum, DIS_TIP } from './dis.js';
import { sortRows, nextSort, ariaSort, bandOf, barPos, tdRung, yardsItem, gameWord } from './boards.js';
import { projCard } from './projchart.js';

/* ---------- players page ---------- */
export const bios = {};
const pf = { who: 'all', q: '', sort: null };   // sort: { key, dir } or null (roster order)
// TB-14: where the board was scrolled when a player's page was opened, so Back returns there (not to the top)
let boardY = 0;
if (typeof document !== 'undefined') document.addEventListener('click', e => { if (view === 'players' && selPlayer == null && e.target.closest && e.target.closest('#vPlayers [data-pid]')) boardY = window.scrollY || 0; }, true);
const READ_TIP = 'Pts: fantasy points scored so far. Proj: Fantasy Live\'s projection (points so far plus ESPN\'s projection for the game time left; ESPN\'s own number before kickoff). Market: the projection implied by Kalshi player-prop prices in your league\'s scoring (~ marks a thin market: few or wide prices; "model" marks the D/ST model). The bar is the likely range, the 10th to 90th percentile, on one scale for every row; the tick is the projection. TD %: Kalshi\'s fair price for at least one touchdown. Yards: the position\'s main yards line (QB passing, RB rushing, WR / TE receiving) closest to 50% and its price. Mkt − ESPN: market projection minus ESPN\'s, before kickoff only; a chip marks a flagged gap.';
// Why the market number differs from ESPN's, stat by stat (before kickoff only: once a game is live the two are no longer like for like).
function vsEspnH(p) {
  const m = p.mkt, d = m && m.det;
  if (!d || p.g.state !== 'PRE' || !d.stats.length || d.stats.some(s => s.espn == null)) return '';
  const sg = x => (x > 0 ? '+' : x < 0 ? '−' : '') + f1(Math.abs(x));
  const dl = x => (Math.abs(x) < 0.05 ? '<span class="dim">–</span>' : `<span class="${x > 0 ? 'up' : 'dn'}">${sg(x)}</span>`);
  const amt = (s, v) => (v == null ? '–' : s.kind === 'cont' ? Math.round(v) : Number(v).toFixed(s.key === 'td' || s.key === 'passTd' ? 2 : 1));
  const other = d.rest.pts, mTot = m.mean, eTot = d.stats.reduce((a, s) => a + s.espn, 0) + other;   // the headline is the total: the rounded parts can be 0.1 off it
  const top = d.stats.map(s => ({ l: s.label, v: s.pts - s.espn })).filter(x => Math.abs(x.v) >= 0.05).sort((a, b) => Math.abs(b.v) - Math.abs(a.v));
  const px = s => s.rungs.filter(r => r.fair != null && r.src !== 'settled' && r.src !== 'hit').map(r => `<span class="fa-px" title="${esc(r.venue || 'Kalshi')}: chance of ${esc(r.line)}, from the ${esc(r.src === 'mid' ? 'bid/ask midpoint' : r.src)}">${esc(r.line)} <b>${pct(r.raw)}</b></span>`).join('');
  return `<h2 class="side-h pv-sec">Market vs ESPN <span class="mut sm">where ${f1(m.mean)} comes from</span></h2>
    <div class="card"><table class="fa-parts"><thead><tr class="mut sm"><th class="l">Stat</th><th class="l">Kalshi prices used <span class="dim">(chance of each line)</span></th><th class="r">Market expects</th><th class="r">ESPN expects</th><th class="r">Pts each</th><th class="r">Market pts</th><th class="r">ESPN pts</th><th class="r">Difference</th></tr></thead><tbody>
    ${d.stats.map(s => `<tr><td><b>${esc(s.label)}</b></td><td>${px(s)}</td><td class="r">${amt(s, s.exp)}</td><td class="r mut">${amt(s, s.espnN)}</td><td class="r mut">× ${esc(s.unit)}</td><td class="r"><b>${f1(s.pts)}</b></td><td class="r mut">${f1(s.espn)}</td><td class="r">${dl(s.pts - s.espn)}</td></tr>`).join('')}
    <tr><td><b>Everything else</b></td><td class="mut">not priced by Kalshi: ESPN's projection${d.espnStats && d.espnStats.length ? ` (incl. ${esc(d.espnStats.map(e => e.label).join(', '))})` : ''}</td><td></td><td></td><td></td><td class="r"><b>${f1(other)}</b></td><td class="r mut">${f1(other)}</td><td class="r">${dl(0)}</td></tr>
    <tr class="fa-tot"><td><b>Total</b></td><td></td><td></td><td></td><td></td><td class="r"><b class="cmk">${f1(mTot)}</b></td><td class="r mut">${f1(eTot)}</td><td class="r">${dl(mTot - eTot)}</td></tr></tbody></table>
    <div class="sm mut" style="margin-top:8px">${top.length ? `The gap to ESPN is ${top.map(x => `${esc(x.l)} ${sg(x.v)}`).join(', ')}.` : 'The market agrees with ESPN on every stat it prices.'} "Market expects" is the average of ${esc(Number(d.sims).toLocaleString('en-US'))} simulated games drawn from the prices; a touchdown price of 30% means about 0.35 touchdowns, since some games have two.</div></div>`;
}

// The free agent whose page is open (S.faPlayer, asked for with IPC faopen). His last full data is kept here: if he leaves the list
// while the page is open (someone adds him, or he drops out of ESPN's top N) the main process sends { id, gone: true } and the page
// keeps showing what it had, marked as no longer available, in place of waiting for data that will not come.
let faLast = null;
function faCur() {
  if (faSel == null) { faLast = null; return null; }
  if (faLast && faLast.id !== faSel) faLast = null;
  const fp = S && S.faPlayer;
  if (fp && fp.id === faSel) { if (!fp.gone) faLast = fp; else return faLast ? { ...faLast, gone: true } : { id: faSel, gone: true, none: true }; }
  return faLast;
}
export function allPlayers() {
  if (!S) return [];
  const tag = (arr, who, bench) => (arr || []).map(x => ({ ...x, who, bench }));
  // with no team picked (or on a bye with no matchup focused) there is no me/op: the league's rosters and the open free agent remain
  // TB-10: on a playoff bye (no matchup of mine, none focused) my roster comes alone as S.byeTeam
  const base = S.me && S.op ? [...tag(S.me.S, 'me', false), ...tag(S.me.bn, 'me', true), ...tag(S.op.S, 'op', false), ...tag(S.op.bn, 'op', true)]
    : S.byeTeam ? [...tag(S.byeTeam.S, 'me', false), ...tag(S.byeTeam.bn, 'me', true)] : [];
  const seen = new Set(base.map(x => x.id));
  for (const m of S.league || []) for (const sd of [m.h, m.a]) for (const [arr, bn] of [[sd.S, false], [sd.bn || [], true]]) for (const x of arr) if (!seen.has(x.id)) { seen.add(x.id); base.push({ ...x, who: 'lg', team: sd.name, bench: bn }); }
  // the free agent whose page is open is a player like any other, marked who 'fa'
  const fp = faCur();
  if (fp && !fp.none) {
    if (!seen.has(fp.id)) base.push({ ...fp, who: 'fa', bench: false, team: fp.fa && fp.fa.status === 'T' ? fp.fa.owner || 'Rostered' : fp.fa && fp.fa.status === 'W' ? 'On waivers' : 'Free agent' });
    else { const i = base.findIndex(x => x.id === fp.id); base[i] = { ...base[i], model: fp.model, liveModel: fp.liveModel, fa: fp.fa, fromFa: true }; }   // a rostered D/ST opened from the Free agents list: the roster player plus the model the list ranked him by
  }
  return base;
}
/* ---------- the board: one dense sortable table per team, starters then bench ---------- */
const SORTK = {
  slot: null,   // roster order
  name: x => x.n,
  pts: x => (x.g.state === 'LIVE' || x.g.state === 'FINAL' ? x.act : null),
  proj: x => projOf(x),
  mkt: x => { const m = mdOf(x) || x.mkt; return m ? m.mean : null; },
  rng: x => { const b = bandOf(mdOf(x) || x.mkt); return b ? b.hi - b.lo : null; },
  td: x => { const r = tdRung(itemsOf(x)); return r ? fairOf(r).p : null; },
  yds: x => { const y = yardsItem(itemsOf(x), x.pos); return y ? y.yds : null; },
  dis: x => (x.dis && Number.isFinite(x.dis.d) ? x.dis.d : null),
};
const COLS = [['slot', 'Slot', 'l', 'Lineup slot (roster order)'], ['name', 'Player', 'l', 'Name, A to Z'], [null, 'Game', 'l', ''], ['pts', 'Pts', 'r', 'Fantasy points scored so far'],
  ['proj', 'Proj', 'r', 'Fantasy Live\'s projection: points so far plus ESPN\'s projection for the game time left'], ['mkt', 'Market', 'r', 'Projection implied by Kalshi player-prop prices, your league\'s scoring (D/ST: the model)'],
  ['rng', 'Likely range', 'l', 'P10 to P90 of the market or model projection, one scale for every row; sorted by width'], ['td', 'TD %', 'r', 'Kalshi fair price for at least one touchdown'],
  ['yds', 'Yards', 'l', 'The position\'s main yards line (QB passing, RB rushing, WR / TE receiving) closest to 50% and its Kalshi fair price; sorted by the yards'], ['dis', 'Mkt − ESPN', 'r', DIS_TIP]];
const itemsOf = x => (S.propsById || {})[x.id] || [];
const projOf = x => (x.g.state === 'LIVE' ? x.live : x.g.state === 'PRE' ? x.proj : null);
function gameCell(x) {
  const g0 = gameOfAb(x.g.ab), w = gameWord(x, g0 ? mg(g0) : null);
  const when = x.g.state === 'LIVE' ? clockQ(x.g.clock || '') : '';
  const pill = w.pill ? `<span class="pb-st st-${w.cls}">${esc(w.t)}</span>` : '';
  const txt = x.g.state === 'BYE' ? '<span class="dim">Bye</span>' : `<span class="mut">${esc(x.g.vs || '')}</span>${x.g.state === 'LIVE' ? ` <span class="nw">${esc(when)}</span>` : ` <span class="dim nw">${esc(w.pill ? x.g.kick || '' : w.t)}</span>`}`;
  return `${pill}${txt}`;
}
// TB-06: a D/ST's model number (pre-game model, or the live D/ST model once its game is on) in the Market column, tagged as model output
const mdOf = x => x.model || (x.pos === 'D/ST' && x.liveModel) || null;
function mktCell(x) {
  const md = mdOf(x), m = x.mkt;
  if (md) return `<span class="cmk" title="${x.model ? 'Fantasy Live\'s D/ST model' : 'Fantasy Live\'s live D/ST model'}: model output, not a market price">${f1(md.mean)}</span> <i class="pb-tag">model</i>`;
  if (!m) return '<span class="dim">–</span>';
  const thin = m.quality === 'thin';
  return `<span class="cmk pb-mk" data-mkp="${esc(x.id)}" title="${esc(mktTip(m))} Select for the breakdown.">${f1(m.mean)}</span>${thin ? '<span class="pb-thin" title="Thin market: few or wide prices behind this projection">~</span>' : ''}`;
}
function rangeCell(x, max) {
  const b = bandOf(mdOf(x) || x.mkt), q = barPos(b, max);
  if (!q) return '';
  return `<span class="pb-bar" title="Likely range (P10 to P90): ${f1(b.lo)} to ${f1(b.hi)}${mdOf(x) ? ', model output' : ''}" aria-label="likely range ${f1(b.lo)} to ${f1(b.hi)}"><i style="left:${q.l}%;width:${q.w}%"></i>${q.m != null ? `<b style="left:${q.m}%"></b>` : ''}</span>`;
}
function pctCell(r, over) {
  if (over && r && !r.hit) return '<span class="dim">–</span>';   // a finished game: only a line already hit is worth showing
  if (!r) return '<span class="dim">–</span>';
  const q = fairOf(r), soft = q.wide || (q.src && q.src !== 'mid' && q.src !== 'settled' && q.src !== 'hit');
  return `<span class="${soft ? 'dim' : 'cmk'}" title="${esc(chanceTxt(r))}">${r.hit ? '✓' : pct(q.p)}</span>`;
}
function rowH(x, max) {
  const st = x.g.state, live = st === 'LIVE' || st === 'FINAL', pj = projOf(x), y = yardsItem(itemsOf(x), x.pos);
  const inj = x.inj && x.inj !== 'ACTIVE' ? `<span class="inj" title="${esc(String(x.inj).replace(/_/g, ' ').toLowerCase())}">${esc(x.inj[0])}</span>` : '';
  return `<tr class="pb-r${st === 'LIVE' ? ' on' : ''}${st === 'FINAL' || st === 'BYE' ? ' done' : ''}" ${RB} data-pid="${esc(x.id)}">
    <td class="pb-slot">${esc(x.bench ? 'BN' : x.slotName)}</td>
    <td class="pb-p"><span class="pb-pn"><b class="ell">${esc(x.n)}</b>${inj}<span class="pb-meta">${esc(x.pos)} · ${esc(x.g.ab)}</span></span></td>
    <td class="pb-g">${gameCell(x)}</td>
    <td class="r pb-pts">${live ? `<span class="pts">${f1(x.act)}</span>` : '<span class="pts dim">–</span>'}</td>
    <td class="r">${pj != null ? f1(pj) : '<span class="dim">–</span>'}</td>
    <td class="r nw">${mktCell(x)}</td>
    <td class="pb-rg">${rangeCell(x, max)}</td>
    <td class="r">${pctCell(tdRung(itemsOf(x)), st === 'FINAL')}</td>
    <td class="pb-y nw">${y ? `<span class="dim">${esc(y.label.replace(/\s*yds$/i, ''))}</span> ${esc(y.line)} ${pctCell(y.rung, st === 'FINAL')}` : '<span class="dim">–</span>'}</td>
    <td class="r">${disNum(x.dis)}</td><td></td></tr>`;
}
function boardH(who, team, st, bn, max) {
  const srt = pf.sort, k = srt && SORTK[srt.key];
  const ord = xs => (k ? sortRows(xs, k, srt.dir) : xs);
  const th = ([key, lab, al, tip]) => key ? `<th class="${al}" scope="col" aria-sort="${ariaSort(srt, key)}"><button class="pb-th${srt && srt.key === key ? ' on' : ''}" data-psort="${key}" title="${esc(tip)}">${esc(lab)}${srt && srt.key === key ? (srt.dir === 'asc' ? ' ▴' : ' ▾') : ''}</button></th>` : `<th class="${al}" scope="col">${esc(lab)}</th>`;
  const grp = (lab, n) => `<tr class="pb-grp"><th colspan="${COLS.length + 1}" scope="rowgroup">${lab} <span class="dim">${n}</span></th></tr>`;
  const tot = team && team.act != null ? `<span class="mut sm">Pts <b class="pts">${f1(team.act)}</b> · Proj <b>${f1(team.live)}</b></span>` : '';
  return `<section class="card pb ${who}" aria-label="${esc(team ? team.name : '')}"><div class="pb-h"><h2 class="${who === 'me' ? 'cme' : 'copp'}">${esc(team ? team.name : '')}</h2>${tot}</div>
    <div class="pb-scroll"><table class="pbt"><colgroup><col class="c-slot"><col class="c-p"><col class="c-g"><col class="c-pts"><col class="c-pj"><col class="c-mk"><col class="c-rg"><col class="c-td"><col class="c-y"><col class="c-dis"><col class="c-fill"></colgroup>
    <thead><tr>${COLS.map(th).join('')}<th aria-hidden="true"></th></tr></thead><tbody>
    ${st.length ? grp('Starters', st.length) + ord(st).map(x => rowH(x, max)).join('') : ''}${bn.length ? grp('Bench', bn.length) + ord(bn).map(x => rowH(x, max)).join('') : ''}</tbody></table></div></section>`;
}

const STATKEY = { TD: o => o.td, 'Rec yds': o => o.recYds, 'Rush yds': o => o.rushYds, 'Pass yds': o => o.passYds, Catches: o => o.rec, 'Pass TD': o => o.passTd };
export function renderPlayers() {
  const el = $('vPlayers');
  if (!S) { setH(el, `<div class="card empty">${emptyMsg('players')}</div>`); return; }
  // a free agent's page does not need a team of mine: it is handled before the "pick your team" message
  if (selPlayer != null && (S.me || S.byeTeam || faSel === selPlayer)) {
    const p = allPlayers().find(x => x.id === selPlayer);
    if (faSel === selPlayer) faSeen();
    // async: a failure must not escape as an unhandled rejection on every snapshot; it is logged once per message (BR-08)
    if (p) return renderPlayer(el, p).catch(e => logOnce('player page', e));
    if (faSel === selPlayer) {
      const fp = S.faPlayer, gone = fp && fp.id === faSel && fp.gone;   // gone: he left the list before any data arrived; else his data comes with the next snapshot
      setH(el, `<nav class="pp-crumb" aria-label="Breadcrumb"><button id="pBack" class="pp-back">← Free agents</button></nav><div class="card empty${gone ? ' gone' : ''}">${gone ? 'This player is no longer available: he was added to a roster or dropped off ESPN\'s list.' : 'Loading player…'}</div>`);
      $('pBack').onclick = () => { setSelPlayer(null); setView('fa'); };
      return;
    }
    setH(el, `<div class="card empty gone"><div>This player is no longer on a roster in this league.</div><div style="margin-top:12px"><button id="pBack">← All players</button></div></div>`);
    $('pBack').onclick = () => { setSelPlayer(null); renderPlayers(); window.scrollTo(0, boardY); };
    return;
  }
  const mine = S.me || S.byeTeam;   // TB-10: a bye shows my roster alone
  if (!mine) { setH(el, `<div class="card empty">${emptyMsg('players')}</div>`); return; }
  const P = allPlayers();
  closeFa();
  const q = pf.q.trim().toLowerCase(), keep = x => (pf.who === 'all' || (pf.who === 'live' ? x.g.state === 'LIVE' : x.who === pf.who)) && (!q || `${x.full || x.n} ${x.pos} ${x.g.ab}`.toLowerCase().includes(q));
  const shown = P.filter(x => (x.who === 'me' || x.who === 'op') && keep(x));
  // one scale for every range bar on the page, so two players can be compared by eye
  const max = Math.max(10, ...shown.map(x => { const b = bandOf(mdOf(x) || x.mkt); return b ? b.hi : 0; })) * 1.05;
  const board = (who, team) => { const st = shown.filter(x => x.who === who && !x.bench), bn = shown.filter(x => x.who === who && x.bench); return st.length || bn.length ? boardH(who, team, st, bn, max) : ''; };
  const bye = !S.me && !!S.byeTeam;
  if (bye && pf.who === 'op') pf.who = 'all';
  const body = board('me', mine) + (bye ? '' : board('op', S.op)), seg = (k, lbl) => `<button class="seg${pf.who === k ? ' on' : ''}" data-pf="${k}"${SEG(pf.who === k)}>${lbl}</button>`;
  setH(el, `<div class="pv-h"><h1>Players</h1><span class="mut">${bye ? 'Your roster. Select a player for his page; select a column to sort.' : 'Everyone in this matchup. Select a player for his page; select a column to sort.'}</span>${termH('How to read this', READ_TIP)}</div>
    ${bye && S.tbd ? `<div class="card sm mut pb-bye">Week ${esc(S.week)}'s matchup is not set yet. These are your players' Week ${esc(S.week)} games and projections, with the lineup as it is set now.</div>` : bye ? '<div class="card sm mut pb-bye">Your team has no matchup this week (a bye), so these points count in no matchup of yours. Your players\' NFL games, props and projections are still shown. Click a matchup on the Matchup tab to look at another team.</div>' : ''}
    <div class="pfbar"><span class="segs">${seg('all', 'All')}${seg('me', viewingOther(S) && S.me ? esc(S.me.name) : 'Mine')}${bye ? '' : seg('op', viewingOther(S) && S.op ? esc(S.op.name) : 'Opponent')}${seg('live', 'Live now')}</span><label class="vh" for="pfQ">Search players</label><input id="pfQ" type="search" placeholder="Search by name, position or team" value="${esc(pf.q)}" autocomplete="off"><span class="sm mut pb-leg"><span class="pb-thin">~</span> thin market · bar = likely range (P10–P90) · TD % and yards = Kalshi price</span></div>
    ${body ? `<div class="pboards">${body}</div>` : '<div class="card empty">No players match.</div>'}`);
  el.onclick = e => {
    const b = e.target.closest('[data-pf]'); if (b) { pf.who = b.dataset.pf; renderPlayers(); return; }
    const h = e.target.closest('[data-psort]'); if (h) { pf.sort = nextSort(pf.sort, h.dataset.psort, ['slot', 'name']); renderPlayers(); }
  };
  el.oninput = e => { if (e.target.id === 'pfQ') { pf.q = e.target.value; renderPlayers(); } };
  /* league players are reachable by clicking them in other matchups */
}
// "This week": one primary number. Before kickoff nothing has been scored, so it is the projection the lists rank the player by, labelled
// with what it is (market, D/ST model or ESPN); once the game is live or over, the points scored, with "scored + rest of game" under it.
// ESPN's number and the live projection are small secondary numbers; the likely range is a bar (P10 to P90) with ESPN's number as a tick.
function rangeBarH(b, marks, model) {
  if (!b) return '';
  const max = Math.max(b.hi, ...marks.map(x => x.v || 0)) * 1.12 || 1, q = barPos(b, max), at = v => (Math.max(0, Math.min(1, v / max)) * 100).toFixed(1) + '%';
  return `<div class="ph-bar" title="Likely range (P10 to P90)${model ? ', model output' : ''}: 80% of simulated outcomes fall between ${f1(b.lo)} and ${f1(b.hi)}">
    <div class="ph-trk"><i style="left:${q.l}%;width:${q.w}%"></i>${q.m != null ? `<b style="left:${q.m}%"></b>` : ''}${marks.filter(x => x.v != null).map(x => `<u class="${x.cls}" style="left:${at(x.v)}" title="${esc(x.l)} ${f1(x.v)}"></u>`).join('')}</div>
    <div class="ph-scale sm"><span class="dim">likely range</span> <b>${f1(b.lo)}</b><span class="dim"> to </span><b>${f1(b.hi)}</b>${marks.filter(x => x.v != null).map(x => ` <span class="${x.cls}-k">${esc(x.l)} ${f1(x.v)}</span>`).join('')}</div></div>`;
}
function heroH(p, isFa) {
  const m = p.mkt, md = p.model, st = p.g && p.g.state;
  const thin = m && m.quality === 'thin' ? '<i class="mtag thin" title="Few or wide market prices behind this projection">thin market</i>' : '';
  if (st !== 'PRE') {
    const band = bandOf(p.liveModel || m), rest = Math.max(0, (p.live || 0) - (p.act || 0));
    const sub = st === 'LIVE' ? `<span class="mut">${f1(p.act)} scored + ${f1(rest)} rest of game = </span><b title="${esc(liveTip(p))}">${p.liveSrc === 'model' ? 'Live D/ST model' : 'Proj'} ${f1(p.live)}</b>` : st === 'FINAL' ? '<span class="mut">Final</span>' : '<span class="mut">No game this week</span>';
    return `<div class="ph ph-live">
      <div class="ph-lead"><div class="ph-ovl">${st === 'BYE' ? 'Bye week' : 'Fantasy pts'}</div><div class="pts ph-big">${st === 'BYE' ? '–' : f1(p.act)}</div></div>
      <div class="ph-side ph-sub"><span>${sub}</span></div>
      <div class="ph-side"><span>ESPN <b>${f1(p.proj)}</b></span>${m ? `<span data-mkp="${esc(p.id)}" ${RB} class="mkl" title="${esc(mktTip(m))} Select for the breakdown.">Market <b class="cmk">${f1(m.mean)}</b></span>${thin}` : ''}</div>
      ${st === 'LIVE' ? rangeBarH(band, [{ v: p.proj, l: 'ESPN', cls: 'ph-espn' }], !!p.liveModel) : ''}
    </div>`;
  }
  const partial = m && (m.tdOnly || (m.mktShare != null && m.mktShare < 0.5)), b = md || m;
  const [lab, val, cls, tip] = md ? ['Model projection', md.mean, 'cmk', 'Fantasy Live\'s D/ST model, not a market price: the opponent\'s score comes from Kalshi, sacks and takeaways from ESPN, scored with your league settings.']
    : m ? [partial ? 'ESPN + part priced by Kalshi' : 'Market projection', m.mean, partial ? '' : 'cmk', mktTip(m) + ' Select for the breakdown.']
      : p.wx && !p.out ? ['ESPN projection with weather', p.live, '', `ESPN projects ${f1(p.proj)}; ${wxWord(p.wx.k)} takes ${wxPct(p.wx.m)} for a ${p.pos} (${WX_SRC}).`]
      : ['ESPN projection', p.live, '', p.out ? 'Listed out: projected 0.' : 'ESPN\'s projection for this week. No usable betting-market prices for this player right now.'];
  const row = S.fa && isFa ? [...(S.fa.rows || []), ...(S.fa.dst || [])].find(x => x.id === p.id) : null, u = row && S.myId != null ? upWords(row.up, true) : null;
  return `<div class="ph">
    <div class="ph-lead${m && !md ? ' mkl' : ''}"${m && !md ? ` data-mkp="${esc(p.id)}" ${RB}` : ''} title="${esc(tip)}"><div class="ph-ovl">${esc(lab)}</div><div class="pts ph-big ${cls}">${f1(val)}</div></div>
    <div class="ph-side">${b ? `<span>ESPN <b>${f1(p.proj)}</b></span><span class="ph-rng" title="P10–P90: 80% of simulated outcomes fall in this range">likely ${f1(b.p10 ?? b.floor)}–${f1(b.p90 ?? b.ceil)}</span>` : ''}${thin}
      ${u ? `<span class="ph-chip ${u.cls}" title="${esc(u.tip)}"><b>${u.d}</b> ${u.who}${u.tag}</span>` : ''}</div>
    ${b ? rangeBarH(bandOf(b), [{ v: p.proj, l: 'ESPN', cls: 'ph-espn' }], !!md) : ''}
  </div>`;
}
async function renderPlayer(el, p) {
  const id = p.id;
  const bad = x => !x || x.error, stale = x => x && x.fail && Date.now() - x.t >= RETRY_MS;
  if (id > 0 && (!bios[id] || stale(bios[id]))) {
    bios[id] = bios[id] && bios[id].fail ? { ...bios[id], t: Date.now() } : { loading: true };   // a retry keeps the plain state line up
    window.fl.player(id).then(b => { bios[id] = bad(b) ? { fail: true, t: Date.now(), error: (b && b.error) || 'no answer' } : b; }, e => { bios[id] = { fail: true, t: Date.now(), error: String(e && e.message || e) }; })
      .then(() => { if (bios[id].fail) retryLater(id); })
      .then(() => { if (view === 'players' && selPlayer === id) renderPlayers(); });
  }
  const b = bios[id] || {};
  const g = (S.games || []).find(x => x.home.ab === p.g.ab || x.away.ab === p.g.ab);
  const items = (S.propsById || {})[id] || [];
  const col = b.color || C('ini-bg');
  const bx = p.box || {};
  const info = [['HT/WT', b.height && `${b.height}, ${b.weight}`], ['Age', b.age], ['Born', b.dob], ['Exp', b.exp], ['College', b.college], ['Draft', b.draft], ['Birthplace', b.birth], ['Status', b.status]].filter(x => x[1]);
  // SH-11: every rung says how much it has traded; a quote nobody has traded against yet is tagged, so it does not read like a liquid one
  const volCell = (m, off) => (off ? '' : Number(m.vol) === 0 ? '<span class="mtag" title="Market makers quote this line, but no contract has traded yet">no trades yet</span>' : `<span class="mut sm">${volH(m)}</span>`);
  const ladder = it => {
    const sl = isSleeper(it);
    // the box-score stat is compared with the line only for league-neutral stats, never for Sleeper-scored points
    const cur = !sl && p.box && STATKEY[it.label] ? STATKEY[it.label](p.box) : null;
    return `<div class="card lad${sl ? ' sleeper' : ''}"><div class="h"><span${sl ? ` title="${esc(itemTitle(it))}"` : ''}>${esc(itemLabel(it))}${sl ? ' <i class="mtag" title="' + esc(itemTitle(it)) + '">not your scoring</i>' : ''}</span><span>${ageH(it.asOf, S.t, 'props', p.g && p.g.state === 'LIVE')}${cur != null ? ` Now <b style="color:var(--tx)">${cur}</b>` : ''}</span></div>
      <table><thead><tr><th>Line</th><th class="r" title="Fair price: midpoint of bid and ask, or the last trade where nobody quotes both sides">Chance</th><th class="r" title="${esc(chgCol(it)[1])}">Change <span class="dim sm">${chgCol(it)[0]}</span></th><th class="r" title="The price to buy Yes now">Yes ask</th><th class="r" title="The price to buy No now">No ask</th><th class="r" style="width:26%" title="Contracts traded on this line (Polymarket: dollars). A tight quote that has never traded is tagged.">${sl || cur == null ? 'Volume' : 'Progress'}</th></tr></thead><tbody>
      ${it.ladder.map(m => { const off = settledRung(m), pm = m.venue === 'Polymarket' || !m.ticker; const need = m.strike != null ? m.strike + 0.5 : null; const prog = cur != null && need && !m.hit ? Math.min(1, cur / need) : null;
        const tk = m.ticker ? `role="button" tabindex="0" data-tk="${esc(m.ticker)}" data-lbl="${esc((b.name || p.n) + ' · ' + itemLabel(it) + ' ' + m.line)}"` : '';
        return `<tr class="${m.hit && !sl ? 'hitrow' : m.miss ? 'missrow' : ''} ${tk ? 'clk2' : ''}" ${tk}><td><b>${esc(m.line)}</b>${pm ? ' <span class="chip venue" title="A Polymarket price: there is no Kalshi chart for it">Polymarket</span>' : ''}</td><td class="r ct"><span class="pct">${m.hit && !sl ? '✓' : chanceH(m)}</span></td><td class="r">${chgH(m, { off })}</td><td class="r">${yesH(m, off)}</td><td class="r">${noH(m, off)}</td><td class="r">${sl ? `<span class="mut sm">${volH(m)}</span>` : prog != null ? `<span class="pbar"><i style="width:${Math.round(prog * 100)}%"></i></span> <span class="sm mut">${cur}/${need}</span>` : m.hit ? '<span class="hit">Hit</span>' : volCell(m, off)}</td></tr>`; }).join('')}
      </tbody></table></div>`;
  };
  const isFa = p.who === 'fa' || (p.fromFa && faSel === p.id), isDst = p.pos === 'D/ST';
  const nm = b.name || p.full || p.n, facts = info.map(([k, v]) => `${k} ${v}`).join(' · ');
  const teamH = `<span class="${p.who === 'me' ? 'cme' : p.who === 'op' ? 'copp' : 'mut'}">${p.who === 'me' && (S.me || S.byeTeam) ? esc((S.me || S.byeTeam).name) : p.who === 'op' && S.op ? esc(S.op.name) : esc(p.team || '')}</span>`;
  setH(el, `<nav class="pp-crumb" aria-label="Breadcrumb"><button id="pBack" class="pp-back">← ${isFa ? 'Free agents' : 'Players'}</button><span class="dim" aria-hidden="true">/</span><span class="pp-cur" aria-current="page">${esc(nm)}</span></nav>
    ${p.gone ? `<div class="al warn fa-gone"><b>${esc(p.full || p.n)} is no longer available.</b> He was added to a roster or dropped off ESPN's list of available players. The numbers below are the last ones read and no longer update.</div>` : ''}
    <header class="card bio pp-h" style="border-left:4px solid ${esc(col)}">
      ${b.head || p.head ? `<img class="pp-hs" src="${esc(b.head || p.head)}" alt="${esc(nm)}">` : '<span class="pp-hs" aria-hidden="true"></span>'}
      <div class="pp-id"><h1>${esc(nm)}</h1><div class="sm">${esc([b.jersey, b.pos || p.pos, b.team || p.g.ab].filter(Boolean).join(' · '))} · ${teamH} · ${p.bench ? 'Bench' : esc(p.slotName)}${p.inj && p.inj !== 'ACTIVE' ? ` · <span class="inj">${esc(p.inj)}</span>` : ''}</div></div>
      <div class="pp-facts sm dim">${facts ? esc(facts) : ''}${b.loading ? 'Loading bio…' : b.fail ? '<span data-fail="bio">The bio is not available right now. It loads by itself once ESPN answers.</span>' : ''}</div>
      ${b.teamLogo ? `<img src="${esc(b.teamLogo)}" alt="" class="pp-logo">` : ''}
    </header>
    <div class="pp-week">
      <div class="card pp-hero">
        <div class="h"><span>This week</span></div>
        ${heroH(p, isFa)}
        <div class="pp-stat">${stat(p)}</div>
        ${bx.line || p.brk ? '' : '<div class="dim sm" style="margin-top:6px">No stats yet</div>'}
        <div class="h" style="margin-top:18px"><span>${esc(b.statsTitle || 'Season stats')}</span></div>
        <div class="sgrid">${(b.stats || []).map(x => `<div><div class="mut sm">${esc(x.name)}</div><div class="pts" style="font-size:24px">${esc(x.v)}</div>${x.rank ? `<div class="dim sm">${esc(x.rank)} in NFL</div>` : ''}</div>`).join('') || '<span class="mut">–</span>'}</div>
      </div>
      <div class="card pp-game">${g ? gamecast(g, 'p') : '<div class="mut">No game this week.</div>'}</div>
    </div>
    ${isDst && (isFa || p.model || p.liveModel) ? `<h2 class="side-h pv-sec">D/ST model <span class="mut sm">this week's projection and the Kalshi prices behind it</span></h2>${dstModelH(p)}` : ''}
    ${projCard(p, () => { if (selPlayer === p.id) renderPlayers(); }, S.t)}
    ${vsEspnH(p)}
    <h2 class="side-h pv-sec">Kalshi props <span class="mut sm">select a line for its price chart</span></h2>
    ${skipLine(p)}
    ${items.length ? `<div class="two">${items.map(ladder).join('')}</div>` : `<div class="card mut">Kalshi has no props listed for ${esc(p.n)} right now.</div>`}
    <div id="xpc">${xpCardH(logs[id])}</div>
    <h2 class="side-h pv-sec">Game log <span class="mut sm">fantasy points in your league's scoring</span></h2>
    <div class="card" id="glog">${glogHtml(id, p)}</div>`);
  if (!logs[id] || stale(logs[id])) loadLog(id, p);
  $('pBack').onclick = () => { if (isFa) { setSelPlayer(null); setView('fa'); return; } setSelPlayer(null); renderPlayers(); window.scrollTo(0, boardY); };
}

/* ---------- game log ---------- */
const logs = {}, RETRY_MS = 30000;
// a quiet snapshot stream does not re-render the page, so a failure schedules one re-render of it (which then retries) 30 s later
const retryLater = id => setTimeout(() => { if (view === 'players' && selPlayer === id) renderPlayers(); }, RETRY_MS + 100);
// A failed lookup is kept only as a marker with its time: it is tried again by itself when the page renders, at most once every 30 s
// (no Retry button: the app updates silently), and the plain state line stays up while it is tried again.
function loadLog(id, p) {
  logs[id] = logs[id] && logs[id].fail ? { ...logs[id], t: Date.now() } : { loading: true };
  const done = v => { logs[id] = !v || v.error ? { fail: true, t: Date.now(), error: (v && v.error) || 'no answer', rows: [] } : v; const el2 = $('glog'); if (el2 && selPlayer === id) { setH(el2, glogHtml(id, p)); const x = $('xpc'); if (x) setH(x, xpCardH(logs[id])); } if (logs[id].fail) retryLater(id); };
  window.fl.gamelog(id).then(done, e => done({ error: String(e && e.message || e) }));
}
function glogHtml(id, p) {
  const L = logs[id];
  if (!L || L.loading) return '<div class="mut">Loading game log…</div>';
  if (L.fail || L.error) return `<div class="mut" data-fail="log" title="${esc(L.error)}">The game log is not available right now. It loads by itself once ESPN answers.</div>`;
  const qb = (L.pos || p.pos) === 'QB', kd = ['K', 'D/ST'].includes(L.pos || p.pos);
  const v = x => x == null ? '<span class="dim">–</span>' : (Math.round(x * 10) / 10);
  const head = qb ? ['CMP/ATT', 'YDS', 'TD', 'INT', 'CAR', 'YDS', 'TD'] : kd ? [] : ['REC', 'YDS', 'TD', 'TAR', 'CAR', 'YDS', 'TD'];
  // K and D/ST rows show the scoring breakdown text when the row has one
  const brkOf = r => { if (!r.brk) return ''; if (typeof r.brk === 'string') return r.brk; const it = Array.isArray(r.brk) ? r.brk : r.brk.items || []; return it.map(i => `${i.text ?? i.l ?? ''}${typeof i.pts === 'number' ? ` ${i.pts > 0 ? '+' : ''}${Math.round(i.pts * 10) / 10}` : ''}`.trim()).filter(Boolean).join(' · '); };
  const showBrk = kd && L.rows.some(r => brkOf(r)), none = r => /^(DNP|BYE|–)$/.test(r.opp);
  const cells = r => qb ? [r.cmp != null ? `${r.cmp}/${r.att}` : null, r.passYds, r.passTd, r.int, r.car, r.rushYds, r.rushTd] : kd ? [] : [r.rec, r.recYds, r.recTd, r.tgt, r.car, r.rushYds, r.rushTd];
  // TB-07: this week's row while his game is on is a game in progress, marked so
  const liveWk = r => p.g && p.g.state === 'LIVE' && S && Number(r.wk) === Number(S.week);
  const played = L.rows.filter(r => r.fpts != null), hasXp = !kd && L.rows.some(r => r.xp != null);
  const max = Math.max(1, ...played.map(r => r.fpts));
  return `<div class="sm mut" style="margin-bottom:8px">Season <b style="color:var(--tx)">${f1(L.total)}</b> pts${L.avg != null ? ` · avg <b style="color:var(--tx)">${f1(L.avg)}</b>` : ''}${L.owned != null ? ` · ${f1(L.owned)}% rostered` : ''}</div>
  <table class="glog"><thead><tr><th>WK</th><th>OPP</th>${head.map(h => `<th class="r">${h}</th>`).join('')}${showBrk ? '<th>Scoring</th>' : ''}<th class="r" title="ESPN's projection that week">Proj</th><th class="r">Pts</th>${hasXp ? `<th class="r" title="Expected points: what that week's targets, carries and pass attempts were worth in your league's scoring (model output; ${XP_SRC})">Exp</th>` : ''}<th class="gl-bar"></th></tr></thead><tbody>
  ${L.rows.map(r => `<tr class="${none(r) ? 'dim' : ''}"><td>${esc(r.wk)}${liveWk(r) ? ' <span class="tlive" title="This game is in progress: the points so far, not a finished game">live</span>' : ''}</td><td>${esc(r.opp)}</td>${cells(r).map(c => `<td class="r">${typeof c === 'string' ? esc(c) : v(c)}</td>`).join('')}${showBrk ? `<td class="sm mut">${esc(brkOf(r))}</td>` : ''}<td class="r mut">${v(r.proj)}</td><td class="r"><b>${r.fpts != null ? f1(r.fpts) : '<span class="dim">–</span>'}</b></td>${hasXp ? `<td class="r mut">${r.xp != null ? f1(r.xp) : '<span class="dim">–</span>'}</td>` : ''}<td>${r.fpts != null ? `<span class="gbar"><i style="width:${Math.max(2, Math.round(r.fpts / max * 100))}%;background:${r.proj != null && r.fpts >= r.proj ? 'var(--up)' : 'var(--dn)'}"></i></span>` : ''}</td></tr>`).join('')}
  </tbody></table>`;
}
