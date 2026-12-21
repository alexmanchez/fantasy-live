/* Season tab: one standings table (now and simulated), where you finish, your path, the schedule and the bracket. */

import { setH, $, esc, f1, pc, ORD, SEG } from './core.js';
import { S } from './state.js';
import { emptyMsg } from './onboarding.js';
import { termH } from './pop.js';
import { myPath, pfInt, simPct, titleFav, playoffPath } from './boards.js';

/* ---------- season: standings now and simulated, schedule, bracket ---------- */
let selWeek = null;
const rec = (w, l, t) => `${w}-${l}${t ? '-' + t : ''}`;
const pct = r => (r.w + 0.5 * (r.t || 0)) / Math.max(1, r.w + r.l + (r.t || 0));
// AC-04: every chance on the tab in the app's one percent rule; a simulated 0 or 1 that is not settled reads "<1%" / ">99%" (simPct)
const sure = (r, k) => !!(r && r.sure && r.sure.includes(k));
// one hue, four strengths: playoffs, bye, final and title odds read as steps of the same bar
const bar = (p, o, ok) => `<span class="sbar"><i style="width:${Math.round(p * 100)}%;opacity:${o}"></i></span><b>${simPct(p, ok)}</b>`;
// a team's weakest notes: a footnote under the page, not a banner (C4); a paused run stays a warning, since every number is old
const DEGRADED = { 'no NFL schedule': 'Playoff odds are paused until the NFL schedule loads: the numbers below are from the last good run.',
  'playoff weeks beyond the NFL schedule': 'Some playoff weeks are past the NFL schedule ESPN has published, so those weeks reuse the projections of the last scheduled week.' };

export function renderSeason() {
  const el = $('vSeason'), Z = S && S.season;
  if (!Z) { setH(el, `<div class="card empty">${emptyMsg('season')}</div>`); return; }
  const myId = S.myId, N = Z.names, playoffs = Z.phase === 'playoffs', mine = id => myId != null && id === myId;
  const st = Z.standings, sims = Z.sims ? Z.sims.toLocaleString('en-US') : '';
  const paused = Z.degraded === 'no NFL schedule' && !Z.complete;
  const warn = paused ? `<div class="al warn" style="margin-bottom:10px">${esc(DEGRADED[Z.degraded])}</div>` : '';
  const foot = [Z.degraded && !Z.complete && !paused ? esc(DEGRADED[Z.degraded] || `Playoff odds are approximate: ${Z.degraded}.`) : '', Z.seedNote ? `This league seeds by ${esc(Z.seedNote)}: odds are approximate.` : ''].filter(Boolean);
  const seedRule = `${Z.divs ? 'division winners first, then ' : ''}by record, then points for; head-to-head and division tiebreaks are not modelled`;
  const cur = [...st].sort((a, b) => pct(b) - pct(a) || b.pf - a.pf), nowRank = new Map(cur.map((r, i) => [r.id, i + 1]));
  const gb = st.some(r => r.gb);   // the GB column only when some team is games back (C4)
  const nowTh = `<th class="r" title="Rank in the current standings">Rk</th><th class="r">W-L-T</th>${gb ? '<th class="r">GB</th>' : ''}<th class="r">PF</th><th class="r">PA</th><th class="r sp-end">Strk</th>`;
  const nowTd = r => `<td class="r mut">${nowRank.get(r.id)}</td><td class="r nw"><b>${rec(r.w, r.l, r.t)}</b></td>${gb ? `<td class="r mut">${r.gb || '–'}</td>` : ''}<td class="r">${pfInt(r.pf)}</td><td class="r mut">${pfInt(r.pa)}</td><td class="r sp-end ${r.streak && r.streak[0] === 'W' ? 'up' : 'dn'}">${esc(r.streak || '')}</td>`;
  const nowCols = 5 + (gb ? 1 : 0);
  const nowSub = `${playoffs || Z.complete ? 'final regular season' : `after Week ${Z.cur - 1}`}`;
  const team = r => `<td class="r mut">%I%</td><td><span class="tnm">${tlogo(Z, r.id)}<span class="ell">${esc(r.name)}</span></span></td>`;
  const rowCls = (r, i) => `${mine(r.id) ? 'me-row' : ''} ${i === Z.nPO - 1 ? 'cut' : ''}`;

  // standings only (no simulation yet, or the season is over)
  const nowOnly = () => `<div class="card sst"><div class="h"><span>${playoffs || Z.complete ? 'Final regular-season standings' : 'Current standings'}</span><span class="sm hsub">${nowSub} · ties count half · broken by points for</span></div>
    <div class="tscroll"><table class="stbl sst-t"><thead><tr><th class="r">#</th><th>Team</th>${nowTh}</tr></thead><tbody>
    ${cur.map((r, i) => `<tr class="${rowCls(r, i)}">${team(r).replace('%I%', i + 1)}${nowTd(r)}</tr>`).join('')}</tbody></table></div></div>`;
  const H = sub => `<div class="pv-h"><h1>Season</h1><span class="mut">${sub}</span></div>`;
  if (!Z.sims) { setH(el, `${H('Standings now. The simulated odds appear once the season simulation has run.')}${warn}${nowOnly()}${footH(foot)}`); return; }

  // The record column is the average over the simulated seasons, to one decimal. Rounded to whole games it turned a coin flip into a
  // promise: 7.51 wins read "8-6" below the cut line while 7.41 read "7-7" above it. The playoff odds split by this week's result
  // (r.now, "with a win / a loss") say why two such teams sit where they do.
  const projRec = r => playoffs ? rec(r.w, r.l, r.t) : `${f1(r.projW)}-${f1(r.projL)}${r.projT >= 0.05 ? '-' + f1(r.projT) : ''}`;
  const projTip = playoffs ? '' : `Average record over ${sims} simulated seasons, not a projection of one result`;
  const split = !playoffs && Z.nPO && st.some(r => r.now);
  const ifH = r => { const w = r.now; if (!w) return '<span class="mut">–</span>'; const v = x => x == null ? '<span class="mut">–</span>' : `<b>${simPct(x)}</b>`; return `<span title="${esc(`${simPct(w.p)} to win this week's matchup`)}">${v(w.poW)} <span class="mut">/</span> ${v(w.poL)}</span>`; };
  const method = `${sims} simulated seasons. ${Z.nPO ? `The top ${Z.nPO} make the playoffs` : 'No playoffs: the best record takes the title'}; ${playoffs ? 'seeded' : 'rows are ordered by average simulated seed, and each season is seeded'} ${seedRule}.`;
  const simCols = 2 + (Z.nPO ? 3 + (split ? 1 : 0) : 0) + 1;
  const table = `<div class="card sst"><div class="h"><span>Standings${playoffs ? ' and playoff odds' : ''}</span><span class="sm hsub">${Z.nPO ? `top ${Z.nPO} make it` : 'no playoffs'} · dashed line = playoff cut · ${termH('how the order is made', method)}</span></div>
    <div class="tscroll"><table class="stbl sst-t"><thead>
      <tr class="sst-g"><th colspan="2"></th><th colspan="${nowCols}" class="sp-end">Now <span class="dim">· ${esc(nowSub)}</span></th><th colspan="${simCols}">Simulated <span class="dim">· ${esc(sims)} seasons</span></th></tr>
      <tr><th class="r">#</th><th>Team</th>${nowTh}<th class="r nw">${playoffs ? 'Final' : 'Avg record'}</th><th class="r">Proj PF</th>${Z.nPO ? `<th>Playoffs</th>${split ? '<th class="nw" title="Chance to make the playoffs if the team wins this week\'s matchup / if it loses">If win / lose</th>' : ''}<th>Bye</th><th title="Chance to reach the final">Reach final</th>` : ''}<th>Title</th></tr></thead><tbody>
    ${st.map((r, i) => `<tr class="${rowCls(r, i)}">${team(r).replace('%I%', i + 1)}${nowTd(r)}<td class="r nw" title="${esc(projTip)}"><b>${projRec(r)}</b></td><td class="r mut">${pfInt(r.projPF)}</td>${Z.nPO ? `<td class="nw">${bar(r.po, 1, sure(r, 'po'))}</td>${split ? `<td class="nw">${ifH(r)}</td>` : ''}<td class="nw">${bar(r.bye, .75, sure(r, 'bye'))}</td><td class="nw">${bar(r.fin, .55, sure(r, 'fin'))}</td>` : ''}<td class="nw">${bar(r.champ, .4, sure(r, 'champ'))}</td></tr>`).join('')}
    </tbody></table></div></div>`;

  const me = st.find(r => mine(r.id));
  // in the playoffs the seeds are fixed: a "where you finish" card would only show the regular-season seed at 100%
  const seedDist = me && !playoffs ? `<div class="card"><div class="h"><span>${esc(me.name)} · where you finish</span><span class="sm hsub">avg seed ${f1(me.seed)}</span></div>
    <div class="sdist" style="grid-template-columns:repeat(${me.seedDist.length},1fr)">${me.seedDist.map((p, i) => `<div class="${i < Z.nPO ? 'in' : ''}"><div class="sdb"><i style="height:${Math.max(2, Math.round(p * 100 / Math.max(...me.seedDist) * 100) / 100 * 100)}%"></i></div><b>${p > 0 ? simPct(p) : '–'}</b><span class="mut sm">${ORD(i + 1)}</span></div>`).join('')}</div></div>` : '';
  // in the playoffs "Your path" is this round and the next, from the bracket (TB-03); my live chance comes from the snapshot's model
  const live = S.me && S.op && S.me.id === myId ? { opp: S.op.id, p: S.wp } : null;
  const path = me ? (playoffs ? poPathH(Z, me, live) : pathH(Z, me, split)) : '';
  const wks = Object.keys(Z.weeks).map(Number).sort((a, b) => a - b);
  if (!wks.includes(selWeek)) selWeek = wks[0];
  const sched = wks.length ? `<div class="card"><div class="h"><span>Remaining schedule · projected scores</span><span class="sm hsub">model output · win chance on the right</span></div>
    <div class="segs tabs tabs-wk">${wks.map(w => `<button class="seg ${w === selWeek ? 'on' : ''}" data-wk="${w}"${SEG(w === selWeek)}>Week ${w}${w === Z.cur ? ' · live' : ''}</button>`).join('')}</div>
    <table class="schtbl"><tbody>${(Z.weeks[selWeek] || []).map(f => { const m = mine(f.h) || mine(f.a);
      const side = (id, mean, p, act) => `<div class="mrow"><span>${tlogo(Z, id)}<span class="ell ${p >= .5 ? '' : 'mut'}">${esc(N[id])}</span></span><span class="nw">${act ? `<span class="mut sm">${f1(act)} now · </span>` : ''}<b class="pts">${f1(mean)}</b> <span class="${p >= .5 ? '' : 'mut'}" style="display:inline-block;width:42px;text-align:right">${simPct(p, f.done)}</span></span></div>`;
      return `<tr class="${m ? 'me-row' : ''}"><td>${side(f.h, f.hm, f.p, f.hact)}${side(f.a, f.am, 1 - f.p, f.aact)}<span class="wpt${m ? (mine(f.a) ? ' rev' : '') : ' neu'}" style="display:block;margin-top:4px"><i style="width:${pc(f.p)}%"></i></span></td></tr>`; }).join('')}</tbody></table></div>` : '';
  const br = bracketH(Z, playoffs, mine);
  const sdTxt = Z.sdMin === Z.sdMax ? `±${Z.sd}` : `about ±${Z.sd} (${Z.sdMin}-${Z.sdMax} by team)`;
  const wk = Z.roundLen > 1 ? `${Z.roundLen}-week playoff rounds use the sum of the weekly means and the weekly spread × √${Z.roundLen}. ` : '';
  const sdWhy = Z.sdTeams ? `${Z.sdTeams} of ${st.length} teams use their own spread from at least 6 weeks of scores, the rest use 24` : 'every team uses 24 until it has 6 weeks of scores';
  // after the championship: the champion, the final standings and the bracket with real scores; nothing is simulated any more
  if (Z.complete && Z.bracket) {
    setH(el, `${H('The season is over.')}<div class="card"><div class="h"><span>Season complete</span></div><div class="champ-line" style="display:flex;gap:8px;align-items:center;font-size:18px">Champion: <span class="tnm">${tlogo(Z, Z.bracket.champ)}<b class="ell${mine(Z.bracket.champ) ? ' me' : ''}">${esc(N[Z.bracket.champ] || '?')}</b></span> 🏆</div></div><div class="seas-row">${nowOnly()}</div>${br}${footH(foot)}`);
    return;
  }
  // DC-07: in the playoffs the round in progress leads: your path and the bracket above the (settled) regular-season table
  const left = !playoffs && (seedDist || path) ? `<div class="seas-l">${seedDist}${path}</div>` : '';
  const top = playoffs ? `${path}${br}` : '';
  setH(el, `${H(playoffs ? `Your path, the playoff bracket and the standings, with odds from ${sims} simulated seasons.` : `Standings now and over ${sims} simulated seasons, your path and the bracket.`)}${warn}${top}<div class="seas-grid${left && sched ? '' : ' one'}">${table}${left}${sched ? `<div class="seas-sch">${sched}</div>` : ''}</div>${playoffs ? '' : br}
    ${footH(foot)}<p class="foot mut sm">How these odds are made: ${sims} simulated seasons. A team's weekly score is the best lineup its league slots allow from its current roster, ${Z.weekly ? "using ESPN's projection for each week still to come" : "using ESPN's rest-of-season projections per game"} (byes zeroed), plus random week-to-week noise of ${sdTxt} points (${sdWhy}). ${Z.mktN ? `This week, ${Z.mktN} starter${Z.mktN === 1 ? '' : 's'} who ${Z.mktN === 1 ? 'has' : 'have'} not kicked off use the market-implied projection (Kalshi props) instead of ESPN's. ` : ''}Players listed out miss this week only; players on IR or suspended miss the rest of the season. ${wk}${playoffs ? 'Finished playoff games are real results and the round in progress uses live scores. ' : 'This week uses live scores and ESPN\'s live projections. '}Not modelled: head-to-head and division tiebreaks, trades, waiver moves and injured players returning.</p>`);
  el.querySelectorAll('[data-wk]').forEach(b => b.onclick = () => { selWeek = Number(b.dataset.wk); renderSeason(); });
}

const footH = xs => (xs.length ? `<p class="foot dim sm seas-note">${xs.join(' ')}</p>` : '');

// "Your path": my remaining games from the simulated schedule, then what they add up to (model output)
function pathH(Z, me, split) {
  const rows = myPath(Z.weeks, me.id, Z.names);
  const game = r => `<div class="yp-r"><span class="yp-w">Wk ${r.wk}</span><span class="tnm yp-o">${tlogo(Z, r.opp)}<span class="ell">vs ${esc(r.oppName)}</span></span><span class="nw mut sm">${f1(r.me)} – ${f1(r.them)}</span><span class="sbar yp-b"><i style="width:${pc(r.p)}%"></i></span><b class="yp-p">${simPct(r.p, r.done)}</b></div>`;
  const w = me.now;
  const odds = Z.nPO ? `<div class="yp-odds"><span>Playoffs <b>${simPct(me.po, sure(me, 'po'))}</b></span><span>Bye <b>${simPct(me.bye, sure(me, 'bye'))}</b></span><span>Final <b>${simPct(me.fin, sure(me, 'fin'))}</b></span><span>Title <b>${simPct(me.champ, sure(me, 'champ'))}</b></span></div>
    ${split && w && w.poW != null ? `<div class="sm mut">${simPct(w.poW) === simPct(w.poL) ? 'Your playoff place doesn\'t depend on this week.' : `Win this week and the playoff chance is <b class="tx2">${simPct(w.poW)}</b>; lose and it is <b class="tx2">${simPct(w.poL)}</b>.`}</div>` : ''}` : '';
  if (!rows.length && !odds) return '';
  return `<div class="card yp"><div class="h"><span>Your path</span><span class="sm hsub">projected score and win chance · model output</span></div>
    ${rows.length ? rows.map(game).join('') : '<div class="mut sm">No regular-season games left.</div>'}${odds}</div>`;
}

// "Your path" in the playoffs (TB-03): this round (a bye, or the game with its score and my chance), the next round's likely opponent and
// my final and title odds. The chances are model output: this round's from the live model (the scorebug's), the rest simulated.
function poPathH(Z, me, live) {
  const P = playoffPath(Z, me.id, live), N = Z.names;
  if (!P) return '';
  const nm = id => `<span class="tnm yp-o">${tlogo(Z, id)}<span class="ell">vs ${esc(N[id] || '?')}</span></span>`;
  const chance = p => p == null ? '<span></span><span></span>' : `<span class="sbar yp-b"><i style="width:${pc(p)}%"></i></span><b class="yp-p">${simPct(p)}</b>`;
  const row = r => {
    const lab = `<span class="yp-w">${esc(r.round)}<span class="mut sm"> · ${esc(r.wk || '')}</span></span>`;
    if (r.kind === 'bye') {
      const nx = P.rows.find(x => x.kind === 'next' || (x.kind === 'game' && x !== r));
      return `<div class="yp-r">${lab}<span class="yp-o"><b>Bye</b>${r.now && nx && nx.alt != null ? `<span class="mut sm ell">&nbsp;· you play the winner of ${esc(N[nx.opp] || '?')} – ${esc(N[nx.alt] || '?')} next</span>` : ''}</span><span></span><span></span><span></span></div>`;
    }
    if (r.kind === 'game') {
      const sc = r.done ? `<b>${r.won ? 'Won' : 'Lost'}</b> ${f1(r.act)} – ${f1(r.oppAct)}` : r.live && r.act != null ? `${f1(r.act)} – ${f1(r.oppAct)} now · proj ${f1(r.me)} – ${f1(r.them)}` : `proj ${f1(r.me)} – ${f1(r.them)}`;
      return `<div class="yp-r">${lab}${nm(r.opp)}<span class="nw mut sm">${sc}</span>${r.done ? '<span></span><span></span>' : chance(r.p)}</div>`;
    }
    const who = `${esc(N[r.opp] || '?')}${r.alt != null ? ` <span class="mut sm">(${simPct(r.altP)}) or ${esc(N[r.alt] || '?')}</span>` : ''}`;
    return `<div class="yp-r">${lab}<span class="tnm yp-o">${tlogo(Z, r.opp)}<span class="ell">if you advance: vs ${who}</span></span><span class="nw mut sm">${r.me != null ? `proj ${f1(r.me)} – ${f1(r.them)}` : ''}</span>${chance(r.p)}</div>`;
  };
  const end = P.missed ? '<div class="mut sm">Missed the playoffs: consolation games only.</div>' : P.out ? '<div class="mut sm">Out of the title race.</div>' : '';
  const odds = P.missed ? '' : `<div class="yp-odds"><span>Final <b>${simPct(me.fin, sure(me, 'fin'))}</b></span><span>Title <b>${simPct(me.champ, sure(me, 'champ'))}</b></span><span class="sm">over ${esc(Z.sims.toLocaleString('en-US'))} simulated seasons</span></div>`;
  return `<div class="card yp po"><div class="h"><span>Your path</span><span class="sm hsub">this round and the next · chances are model output</span></div>${P.rows.map(row).join('')}${end}${odds}</div>`;
}

function bracketH(Z, playoffs, mine) {
  if (!Z.bracket) return '';
  const B = Z.bracket, N = Z.names, seedOf = id => B.seeds.indexOf(id) + 1;
  // a finished game shows its real score; a game in progress its points so far beside the projection; a future game the projection
  const gm = g => { const fav = g.p >= .5 ? g.a : g.b; const row = (id, m, p, sc) => `<div class="bt ${id === fav ? 'win' : ''} ${mine(id) ? 'mine' : ''}"><span class="btn"><span class="seed">${seedOf(id)}</span><span class="ell">${esc(N[id])}</span></span><span>${g.done ? (sc != null ? `<b>${f1(sc)}</b> ` : '') + `<span class="mut sm">${id === fav ? 'won' : ''}</span>` : `${g.live && sc != null ? `<b>${f1(sc)}</b> <span class="mut sm">now · proj ${f1(m)}</span>` : `<b>${f1(m)}</b>`} <span class="mut sm">${simPct(p, g.done)}</span>`}</span></div>`; return `<div class="bg">${row(g.a, g.am, g.p, g.as)}${row(g.b, g.bm, 1 - g.p, g.bs)}</div>`; };
  // TB-09: the trophy only on a decided season. Before that the last column is the title-odds favourite of the simulation, which need
  // not be the team the bracket advances game by game.
  const fav = Z.complete ? null : titleFav(Z.standings), favRow = fav && Z.standings.find(r => r.id === fav.id);
  const byes = B.byes || [], cols = B.rounds.length + (Z.complete || fav ? 1 : 0) + (byes.length ? 1 : 0);
  const col = (h, body) => `<div class="bcol"><div class="bh">${esc(h)}</div><div class="bgs">${body}</div></div>`;
  return `<div class="card"><div class="h"><span>${playoffs ? 'Playoff bracket' : 'Projected playoff bracket'}</span><span class="sm hsub">${Z.complete ? 'final scores' : `${playoffs ? 'finished games show final scores, a game in progress its score now, the rest projected scores' : 'seeds by average simulated finish · projected scores'} · the favorite of each game advances`}${Z.reseed ? ' · reseeded each round' : ''}</span></div>
    <div class="bracket sbr" style="grid-template-columns:repeat(${cols},minmax(0,1fr))">
      ${byes.length ? col('Byes', byes.map(id => `<div class="bg"><div class="bt ${mine(id) ? 'mine' : ''}"><span class="btn"><span class="seed">${seedOf(id)}</span><span class="ell">${esc(N[id])}</span></span><span class="mut sm">bye</span></div></div>`).join('')) : ''}
      ${B.rounds.map(r => col(r.name, r.games.map(gm).join(''))).join('')}
      ${Z.complete ? col('Champion', `<div class="bg champ"><div class="bt win ${mine(B.champ) ? 'mine' : ''}"><span class="btn"><span class="seed">${seedOf(B.champ)}</span><span class="ell">${esc(N[B.champ])}</span></span><span>🏆</span></div></div>`)
        : fav ? col('Title favourite', `<div class="bg"><div class="bt ${mine(fav.id) ? 'mine' : ''}"><span class="btn"><span class="seed">${seedOf(fav.id)}</span><span class="ell">${esc(N[fav.id])}</span></span><span><b>${simPct(fav.p, sure(favRow, 'champ'))}</b> <span class="mut sm">title</span></span></div></div>`) : ''}
    </div></div>`;
}

function tlogo(Z, id) { const u = Z.logos[id], nm = Z.names[id] || '?', ini = esc(nm.split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase()); return u ? `<img class="tav" src="${esc(u)}" alt="" data-ini="${ini}" data-cls="tav ini">` : `<span class="tav ini" aria-hidden="true">${ini}</span>`; }
