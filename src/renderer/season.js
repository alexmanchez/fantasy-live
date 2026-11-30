/* Season tab: simulated standings, schedule and bracket. */

import { setH, $, esc, f1, pc } from './core.js';
import { S } from './state.js';

/* ---------- season: projected standings, schedule, bracket ---------- */
let selWeek = null;
export function renderSeason() {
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

function tlogo(Z, id) { const u = Z.logos[id]; const nm = Z.names[id] || '?'; return u ? `<img class="tav" src="${esc(u)}" alt="">` : `<span class="tav ini">${esc(nm.split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase())}</span>`; }
