/* Season tab: simulated standings, schedule and bracket. */

import { setH, $, esc, f1, fmt1, fmt0, pc, ORD, SEG } from './core.js';
import { S } from './state.js';
import { emptyMsg } from './onboarding.js';

/* ---------- season: projected standings, schedule, bracket ---------- */
let selWeek = null;
const rec = (w, l, t) => `${w}-${l}${t ? '-' + t : ''}`;
const pct = r => (r.w + 0.5 * (r.t || 0)) / Math.max(1, r.w + r.l + (r.t || 0));
export function renderSeason() {
  const el = $('vSeason'), Z = S && S.season;
  if (!Z) { setH(el, `<div class="card empty">${emptyMsg('season')}</div>`); return; }
  const myId = S.myId, N = Z.names, playoffs = Z.phase === 'playoffs', mine = id => myId != null && id === myId;
  // one hue, four strengths: playoffs, bye, final and title odds read as steps of the same bar
const pcT = p => `${p >= 0.995 ? '>99' : p < 0.005 && p > 0 ? '<1' : Math.round(p * 100)}%`;
const bar = (p, o) => `<span class="sbar"><i style="width:${Math.round(p * 100)}%;opacity:${o}"></i></span><b>${pcT(p)}</b>`;
  const st = Z.standings;
  // one sentence per reason the odds are degraded (seasonsim.js sets degraded)
  const DEGRADED = { 'no NFL schedule': 'Playoff odds are paused until the NFL schedule loads: the numbers below are from the last good run.',
    'playoff weeks beyond the NFL schedule': 'Some playoff weeks are past the NFL schedule ESPN has published: those weeks reuse the projections of the last scheduled week.' };
  const notes = [Z.degraded && !Z.complete ? esc(DEGRADED[Z.degraded] || `Playoff odds are approximate: ${Z.degraded}.`) : '', Z.seedNote ? `This league seeds by ${esc(Z.seedNote)}: odds are approximate.` : ''].filter(Boolean).map(x => `<div class="al warn" style="margin-bottom:10px">${x}</div>`).join('');
  const seedRule = `${Z.divs ? 'division winners first, then ' : ''}by record, then points for; head-to-head and division tiebreaks are not modelled`;
  const cur = [...st].sort((a, b) => pct(b) - pct(a) || b.pf - a.pf);
  const curTbl = `<div class="card"><div class="h"><span>${playoffs ? 'Final regular-season standings' : 'Current standings'}</span><span class="sm hsub">${playoffs ? 'as they ended' : `after Week ${Z.cur - 1}`} · ties count half · broken by points for</span></div>
    <table class="stbl"><thead><tr><th>#</th><th>Team</th><th class="r">W-L-T</th><th class="r">GB</th><th class="r">PF</th><th class="r">PA</th><th class="r">Strk</th></tr></thead><tbody>
    ${cur.map((r, i) => `<tr class="${mine(r.id) ? 'me-row' : ''} ${i === Z.nPO - 1 ? 'cut' : ''}"><td>${i + 1}</td><td><span class="tnm">${tlogo(Z, r.id)}<span class="ell">${esc(r.name)}</span></span></td><td class="r nw"><b>${rec(r.w, r.l, r.t)}</b></td><td class="r mut">${r.gb ? r.gb : '–'}</td><td class="r">${fmt1(r.pf)}</td><td class="r mut">${fmt1(r.pa)}</td><td class="r ${r.streak && r.streak[0] === 'W' ? 'up' : 'dn'}">${esc(r.streak || '')}</td></tr>`).join('')}</tbody></table></div>`;
  if (!Z.sims) { setH(el, `<div class="pv-h"><h1>Season</h1><span class="mut">Simulated standings, playoff odds and the bracket.</span></div>${notes}<div class="two">${curTbl}</div>`); return; }
  // The record column is the average over the simulated seasons, to one decimal. Rounded to whole games it turned a coin flip into a
  // promise: 7.51 wins read "8-6" below the cut line while 7.41 read "7-7" above it. The playoff odds split by this week's result
  // (r.now, "with a win / a loss") say why two such teams sit where they do.
  const projRec = r => playoffs ? rec(r.w, r.l, r.t) : `${f1(r.projW)}-${f1(r.projL)}${r.projT >= 0.05 ? '-' + f1(r.projT) : ''}`;
  const projTip = r => playoffs ? '' : `Average record over ${Z.sims.toLocaleString()} simulated seasons, not a prediction of one result`;
  const split = !playoffs && Z.nPO && st.some(r => r.now);
  const ifH = r => { const w = r.now; if (!w) return '<span class="mut">–</span>'; const v = x => x == null ? '<span class="mut">–</span>' : `<b>${pcT(x)}</b>`; return `<span title="${esc(`${pcT(w.p)} to win this week's matchup`)}">${v(w.poW)} <span class="mut">/</span> ${v(w.poL)}</span>`; };
  const table = `<div class="card"><div class="h"><span>${playoffs ? 'Playoff odds' : 'Projected final standings'}</span><span class="sm hsub">${Z.sims.toLocaleString()} simulated seasons · ${Z.nPO ? `top ${Z.nPO} make playoffs` : 'no playoffs: the best record takes the title'} · ${playoffs ? 'seeded' : 'ordered by average simulated seed: each season is seeded'} ${seedRule}</span></div>
    <div class="tscroll"><table class="stbl"><thead><tr><th>#</th><th>Team</th><th class="r">Now</th><th class="r nw">${playoffs ? 'Final' : 'Avg record'}</th><th class="r">Projected PF</th>${Z.nPO ? `<th>Playoffs</th>${split ? '<th class="nw" title="Chance to make the playoffs if the team wins this week\'s matchup / if it loses">If win / lose</th>' : ''}<th>Bye</th><th>Final</th>` : ''}<th>Title</th></tr></thead><tbody>
    ${st.map((r, i) => `<tr class="${mine(r.id) ? 'me-row' : ''} ${i === Z.nPO - 1 ? 'cut' : ''}"><td>${i + 1}</td><td><span class="tnm">${tlogo(Z, r.id)}<span class="ell">${esc(r.name)}</span></span></td><td class="r nw">${rec(r.w, r.l, r.t)}</td><td class="r nw" title="${esc(projTip(r))}"><b>${projRec(r)}</b></td><td class="r mut">${fmt0(r.projPF)}</td>${Z.nPO ? `<td class="nw">${bar(r.po, 1)}</td>${split ? `<td class="nw">${ifH(r)}</td>` : ''}<td class="nw">${bar(r.bye, .75)}</td><td class="nw">${bar(r.fin, .55)}</td>` : ''}<td class="nw">${bar(r.champ, .4)}</td></tr>`).join('')}
    </tbody></table></div></div>`;
  const me = st.find(r => mine(r.id));
  // in the playoffs the seeds are fixed: a "where you finish" card would only show the regular-season seed at 100%
  const seedDist = me && !playoffs ? `<div class="card"><div class="h"><span>${esc(me.name)} · where you finish</span><span class="sm hsub">avg seed ${f1(me.seed)}</span></div>
    <div class="sdist" style="grid-template-columns:repeat(${me.seedDist.length},1fr)">${me.seedDist.map((p, i) => `<div class="${i < Z.nPO ? 'in' : ''}"><div class="sdb"><i style="height:${Math.max(2, Math.round(p * 100 / Math.max(...me.seedDist) * 100) / 100 * 100)}%"></i></div><b>${Math.round(p * 100)}%</b><span class="mut sm">${ORD(i + 1)}</span></div>`).join('')}</div></div>` : '';
  const wks = Object.keys(Z.weeks).map(Number).sort((a, b) => a - b);
  if (!wks.includes(selWeek)) selWeek = wks[0];
  const sched = wks.length ? `<div class="card"><div class="h"><span>Remaining schedule · predicted scores</span></div>
    <div class="segs tabs tabs-wk">${wks.map(w => `<button class="seg ${w === selWeek ? 'on' : ''}" data-wk="${w}"${SEG(w === selWeek)}>Week ${w}${w === Z.cur ? ' · live' : ''}</button>`).join('')}</div>
    <table class="schtbl"><tbody>${(Z.weeks[selWeek] || []).map(f => { const m = mine(f.h) || mine(f.a);
      const side = (id, mean, p, act) => `<div class="mrow"><span>${tlogo(Z, id)}<span class="ell ${p >= .5 ? '' : 'mut'}">${esc(N[id])}</span></span><span class="nw">${act ? `<span class="mut sm">${f1(act)} now · </span>` : ''}<b class="pts">${f1(mean)}</b> <span class="${p >= .5 ? '' : 'mut'}" style="display:inline-block;width:42px;text-align:right">${pc(p)}%</span></span></div>`;
      return `<tr class="${m ? 'me-row' : ''}"><td>${side(f.h, f.hm, f.p, f.hact)}${side(f.a, f.am, 1 - f.p, f.aact)}<span class="wpt${m ? (mine(f.a) ? ' rev' : '') : ' neu'}" style="display:block;margin-top:4px"><i style="width:${pc(f.p)}%"></i></span></td></tr>`; }).join('')}</tbody></table></div>` : '';
  let br = '';
  if (Z.bracket) {
    const B = Z.bracket, seedOf = id => B.seeds.indexOf(id) + 1;
    // a finished game shows its real score; a game in progress its points so far beside the projection; a future game the projection
    const gm = g => { const fav = g.p >= .5 ? g.a : g.b; const row = (id, m, p, sc) => `<div class="bt ${id === fav ? 'win' : ''} ${mine(id) ? 'mine' : ''}"><span class="btn"><span class="seed">${seedOf(id)}</span><span class="ell">${esc(N[id])}</span></span><span>${g.done ? (sc != null ? `<b>${f1(sc)}</b> ` : '') + `<span class="mut sm">${id === fav ? 'won' : ''}</span>` : `${g.live && sc != null ? `<b>${f1(sc)}</b> <span class="mut sm">now · proj ${f1(m)}</span>` : `<b>${f1(m)}</b>`} <span class="mut sm">${pc(p)}%</span>`}</span></div>`; return `<div class="bg">${row(g.a, g.am, g.p, g.as)}${row(g.b, g.bm, 1 - g.p, g.bs)}</div>`; };
    const byes = B.byes || [], cols = B.rounds.length + 1 + (byes.length ? 1 : 0);
    br = `<div class="card"><div class="h"><span>${playoffs ? 'Playoff bracket' : 'Predicted playoff bracket'}</span><span class="sm hsub">${Z.complete ? 'final scores' : `${playoffs ? 'finished games show final scores, the rest predicted scores' : 'seeds by average simulated finish · predicted scores'} · favorite advances`}${Z.reseed ? ' · reseeded each round' : ''}</span></div>
      <div class="bracket" style="grid-template-columns:repeat(${cols},minmax(0,1fr))">
        ${byes.length ? `<div class="bcol"><div class="bh">Byes</div>${byes.map(id => `<div class="bg"><div class="bt ${mine(id) ? 'mine' : ''}"><span class="btn"><span class="seed">${seedOf(id)}</span><span class="ell">${esc(N[id])}</span></span><span class="mut sm">bye</span></div></div>`).join('')}</div>` : ''}
        ${B.rounds.map(r => `<div class="bcol"><div class="bh">${esc(r.name)}</div>${r.games.map(gm).join('')}</div>`).join('')}
        <div class="bcol"><div class="bh">Champion</div><div class="bg champ"><div class="bt win ${mine(B.champ) ? 'mine' : ''}"><span class="btn"><span class="seed">${seedOf(B.champ)}</span><span class="ell">${esc(N[B.champ])}</span></span><span>🏆</span></div></div></div>
      </div></div>`;
  }
  const sdTxt = Z.sdMin === Z.sdMax ? `±${Z.sd}` : `about ±${Z.sd} (${Z.sdMin}-${Z.sdMax} by team)`;
  const wk = Z.roundLen > 1 ? `${Z.roundLen}-week playoff rounds use the sum of the weekly means and the weekly spread × √${Z.roundLen}. ` : '';
  const sdWhy = Z.sdTeams ? `${Z.sdTeams} of ${st.length} teams use their own spread from at least 6 weeks of scores, the rest use 24` : 'every team uses 24 until it has 6 weeks of scores';
  // after the championship: the champion, the final standings and the bracket with real scores; nothing is simulated any more
  if (Z.complete && Z.bracket) {
    setH(el, `<div class="pv-h"><h1>Season</h1><span class="mut">The season is over.</span></div>${notes}<div class="card"><div class="h"><span>Season complete</span></div><div class="champ-line" style="display:flex;gap:8px;align-items:center;font-size:18px">Champion: <span class="tnm">${tlogo(Z, Z.bracket.champ)}<b class="ell${mine(Z.bracket.champ) ? ' me' : ''}">${esc(N[Z.bracket.champ] || '?')}</b></span> 🏆</div></div><div class="two seas1">${curTbl}</div>${br}`);
    return;
  }
  setH(el, `<div class="pv-h"><h1>Season</h1><span class="mut">Simulated standings, playoff odds and the bracket.</span></div>${notes}<div class="two seas1">${curTbl}${table}</div><div class="two">${seedDist}${sched}</div>${br}
    <p class="foot mut sm">How these odds are made: ${Z.sims.toLocaleString()} simulated seasons. A team's weekly score is the best lineup its league slots allow from its current roster, ${Z.weekly ? "using ESPN's projection for each week still to come" : "using ESPN's rest-of-season projections per game"} (byes zeroed), plus random week-to-week noise of ${sdTxt} points (${sdWhy}). ${Z.mktN ? `This week, ${Z.mktN} starter${Z.mktN === 1 ? '' : 's'} who ${Z.mktN === 1 ? 'has' : 'have'} not kicked off use the market-implied projection (Kalshi props) instead of ESPN's. ` : ''}Players listed out miss this week only; players on IR or suspended miss the rest of the season. ${wk}${playoffs ? 'Finished playoff games are real results and the round in progress uses live scores. ' : 'This week uses live scores and ESPN\'s live projections. '}Not modelled: head-to-head and division tiebreaks, trades, waiver moves and injured players returning.</p>`);
  el.querySelectorAll('[data-wk]').forEach(b => b.onclick = () => { selWeek = Number(b.dataset.wk); renderSeason(); });
}

function tlogo(Z, id) { const u = Z.logos[id], nm = Z.names[id] || '?', ini = esc(nm.split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase()); return u ? `<img class="tav" src="${esc(u)}" alt="" data-ini="${ini}" data-cls="tav ini">` : `<span class="tav ini" aria-hidden="true">${ini}</span>`; }
