/* Season tab: simulated standings, schedule and bracket. */

import { setH, $, esc, f1, pc, ORD } from './core.js';
import { S } from './state.js';
import { emptyMsg } from './onboarding.js';

/* ---------- season: projected standings, schedule, bracket ---------- */
let selWeek = null;
const NW = 'white-space:nowrap';
const rec = (w, l, t) => `${w}-${l}${t ? '-' + t : ''}`;
const pct = r => (r.w + 0.5 * (r.t || 0)) / Math.max(1, r.w + r.l + (r.t || 0));
const SUB = 'text-transform:none;letter-spacing:0';
export function renderSeason() {
  const el = $('vSeason'), Z = S && S.season;
  if (!Z) { setH(el, `<div class="card empty">${emptyMsg('season')}</div>`); return; }
  const myId = S.myId, N = Z.names, playoffs = Z.phase === 'playoffs', mine = id => myId != null && id === myId;
  const bar = (p, col) => `<span class="sbar"><i style="width:${Math.round(p * 100)}%;background:${col}"></i></span><b>${p >= 0.995 ? '>99' : p < 0.005 && p > 0 ? '<1' : Math.round(p * 100)}%</b>`;
  const st = Z.standings;
  const notes = [Z.degraded ? `Playoff odds are paused: ${esc(Z.degraded)} is loaded, so the numbers below are from the last good run.` : '', Z.seedNote ? `This league seeds by ${esc(Z.seedNote)}: odds are approximate.` : ''].filter(Boolean).map(x => `<div class="al warn" style="margin-bottom:10px">${x}</div>`).join('');
  const cur = [...st].sort((a, b) => pct(b) - pct(a) || b.pf - a.pf);
  const curTbl = `<div class="card"><div class="h"><span>${playoffs ? 'Final regular-season standings' : 'Current standings'}</span><span class="sm" style="${SUB}">${playoffs ? 'as they ended' : `after Week ${Z.cur - 1}`} · ties count half · broken by points for</span></div>
    <table class="stbl"><thead><tr><th>#</th><th>Team</th><th class="r">W-L-T</th><th class="r">GB</th><th class="r">PF</th><th class="r">PA</th><th class="r">Strk</th></tr></thead><tbody>
    ${cur.map((r, i) => `<tr class="${mine(r.id) ? 'me-row' : ''} ${i === Z.nPO - 1 ? 'cut' : ''}"><td>${i + 1}</td><td>${tlogo(Z, r.id)}${esc(r.name)}</td><td class="r" style="${NW}"><b>${rec(r.w, r.l, r.t)}</b></td><td class="r mut">${r.gb ? r.gb : '–'}</td><td class="r">${(Math.round(r.pf * 10) / 10).toFixed(1)}</td><td class="r mut">${r.pa != null ? (Math.round(r.pa * 10) / 10).toFixed(1) : '–'}</td><td class="r ${r.streak && r.streak[0] === 'W' ? 'g' : 'p'}">${esc(r.streak || '')}</td></tr>`).join('')}</tbody></table></div>`;
  if (!Z.sims) { setH(el, `${notes}<div class="two">${curTbl}</div>`); return; }
  const proj = r => playoffs ? rec(r.w, r.l, r.t) : `${f1(r.projW)}-${f1(r.projL)}${r.projT >= 0.05 ? '-' + f1(r.projT) : ''}`;
  const table = `<div class="card"><div class="h"><span>${playoffs ? 'Playoff odds' : 'Projected final standings'}</span><span class="sm" style="${SUB}">${Z.sims.toLocaleString()} simulated seasons · top ${Z.nPO} make playoffs · seeded by record, then points for; head-to-head and division tiebreaks are not modelled</span></div>
    <div style="overflow-x:auto"><table class="stbl"><thead><tr><th>#</th><th>Team</th><th class="r">Now</th><th class="r">${playoffs ? 'Final' : 'Proj'}</th><th class="r">Proj PF</th><th>Playoffs</th><th>Bye</th><th>Final</th><th>Title</th></tr></thead><tbody>
    ${st.map((r, i) => `<tr class="${mine(r.id) ? 'me-row' : ''} ${i === Z.nPO - 1 ? 'cut' : ''}"><td>${i + 1}</td><td style="${NW}">${tlogo(Z, r.id)}${esc(r.name)}</td><td class="r" style="${NW}">${rec(r.w, r.l, r.t)}</td><td class="r" style="${NW}"><b>${proj(r)}</b></td><td class="r mut">${Math.round(r.projPF)}</td><td>${bar(r.po, 'var(--me)')}</td><td>${bar(r.bye, 'var(--chart-a)')}</td><td>${bar(r.fin, 'var(--gold)')}</td><td>${bar(r.champ, '#c084fc')}</td></tr>`).join('')}
    </tbody></table></div></div>`;
  const me = st.find(r => mine(r.id));
  const seedDist = me ? `<div class="card"><div class="h"><span>${esc(me.name)} · where you finish</span><span class="sm" style="${SUB}">avg seed ${f1(me.seed)}</span></div>
    <div class="sdist" style="grid-template-columns:repeat(${me.seedDist.length},1fr)">${me.seedDist.map((p, i) => `<div class="${i < Z.nPO ? 'in' : ''}"><div class="sdb"><i style="height:${Math.max(2, Math.round(p * 100 / Math.max(...me.seedDist) * 100) / 100 * 100)}%"></i></div><b>${Math.round(p * 100)}%</b><span class="mut sm">${ORD(i + 1)}</span></div>`).join('')}</div></div>` : '';
  const wks = Object.keys(Z.weeks).map(Number).sort((a, b) => a - b);
  if (!wks.includes(selWeek)) selWeek = wks[0];
  const sched = wks.length ? `<div class="card"><div class="h"><span>Remaining schedule · predicted scores</span></div>
    <div class="segs tabs" style="margin-bottom:10px">${wks.map(w => `<button class="seg ${w === selWeek ? 'on' : ''}" data-wk="${w}">Week ${w}${w === Z.cur ? ' · live' : ''}</button>`).join('')}</div>
    <table><tbody>${(Z.weeks[selWeek] || []).map(f => { const m = mine(f.h) || mine(f.a);
      const side = (id, mean, p, act) => `<div class="mrow"><span>${tlogo(Z, id)}<span class="${p >= .5 ? '' : 'mut'}">${esc(N[id])}</span></span><span>${act ? `<span class="mut sm">${f1(act)} now · </span>` : ''}<b class="pts">${f1(mean)}</b> <span class="${p >= .5 ? 'g' : 'mut'}" style="display:inline-block;width:42px;text-align:right">${pc(p)}%</span></span></div>`;
      return `<tr class="${m ? 'me-row' : ''}"><td>${side(f.h, f.hm, f.p, f.hact)}${side(f.a, f.am, 1 - f.p, f.aact)}<span class="wpt" style="display:block;margin-top:4px"><i style="width:${pc(f.p)}%"></i></span></td></tr>`; }).join('')}</tbody></table></div>` : '';
  let br = '';
  if (Z.bracket) {
    const B = Z.bracket, seedOf = id => B.seeds.indexOf(id) + 1;
    const gm = g => { const fav = g.p >= .5 ? g.a : g.b; const row = (id, m, p) => `<div class="bt ${id === fav ? 'win' : ''} ${mine(id) ? 'mine' : ''}"><span><span class="seed">${seedOf(id)}</span>${esc(N[id])}</span><span><b>${f1(m)}</b> <span class="mut sm">${g.done ? (id === fav ? 'won' : '') : pc(p) + '%'}</span></span></div>`; return `<div class="bg">${row(g.a, g.am, g.p)}${row(g.b, g.bm, 1 - g.p)}</div>`; };
    const byes = B.byes || [], cols = B.rounds.length + 1 + (byes.length ? 1 : 0);
    br = `<div class="card"><div class="h"><span>${playoffs ? 'Playoff bracket' : 'Predicted playoff bracket'}</span><span class="sm" style="${SUB}">${playoffs ? 'finished rounds are real results · ' : 'most likely seeds · '}predicted scores · favorite advances</span></div>
      <div class="bracket" style="grid-template-columns:repeat(${cols},1fr)">
        ${byes.length ? `<div class="bcol"><div class="bh">Byes</div>${byes.map(id => `<div class="bg"><div class="bt ${mine(id) ? 'mine' : ''}"><span><span class="seed">${seedOf(id)}</span>${esc(N[id])}</span><span class="mut sm">bye</span></div></div>`).join('')}</div>` : ''}
        ${B.rounds.map(r => `<div class="bcol"><div class="bh">${esc(r.name)}</div>${r.games.map(gm).join('')}</div>`).join('')}
        <div class="bcol"><div class="bh">Champion</div><div class="bg champ"><div class="bt win ${mine(B.champ) ? 'mine' : ''}"><span><span class="seed">${seedOf(B.champ)}</span>${esc(N[B.champ])}</span><span>🏆</span></div></div></div>
      </div></div>`;
  }
  const sdTxt = Z.sdMin === Z.sdMax ? `±${Z.sd}` : `about ±${Z.sd} (${Z.sdMin}-${Z.sdMax} by team)`;
  const wk = Z.roundLen > 1 ? `${Z.roundLen}-week playoff rounds use the sum of the weekly means and the weekly spread × √${Z.roundLen}. ` : '';
  const sdWhy = Z.sdTeams ? `${Z.sdTeams} of ${st.length} teams use their own spread from at least 6 weeks of scores, the rest use 24` : 'every team uses 24 until it has 6 weeks of scores';
  setH(el, `${notes}<div class="two">${curTbl}${table}</div><div class="two" style="margin-top:14px">${seedDist}${sched}</div><div style="margin-top:14px">${br}</div>
    <p class="foot mut sm">How these odds are made: ${Z.sims.toLocaleString()} simulated seasons. A team's weekly score is the best lineup its league slots allow from its current roster, using ESPN's rest-of-season projections per game (byes zeroed, players who are out, suspended or on IR removed), plus random week-to-week noise of ${sdTxt} points (${sdWhy}). ${wk}${playoffs ? 'Finished playoff games are real results and the round in progress uses live scores. ' : 'This week uses live scores and ESPN\'s live projections. '}Not modelled: head-to-head and division tiebreaks, trades, waiver moves and injured players returning.</p>`);
  el.querySelectorAll('[data-wk]').forEach(b => b.onclick = () => { selWeek = Number(b.dataset.wk); renderSeason(); });
}

function tlogo(Z, id) { const u = Z.logos[id]; const nm = Z.names[id] || '?'; return u ? `<img class="tav" src="${esc(u)}" alt="">` : `<span class="tav ini">${esc(nm.split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase())}</span>`; }
