/* Game stats tabs of the GameCast: Leaders, Team stats, Box score and Scoring for one NFL game. The numbers are ESPN's (main process,
   gamestats.js), asked for only while one of these tabs is open and refreshed quietly; the last good reading stays on screen. */

import { esc, ORD, SEG } from './core.js';
import { S, viewingOther } from './state.js';

export const GS_TABS = [['cast', 'GameCast'], ['leaders', 'Leaders'], ['team', 'Team stats'], ['box', 'Box score'], ['scoring', 'Scoring']];
let tab = 'cast';
export const gsTab = () => tab;
export const setGsTab = t => { tab = GS_TABS.some(x => x[0] === t) ? t : 'cast'; };
const boxSide = {};   // per game: which team's box score is open ('a' away, 'h' home)
export const setBoxSide = (gid, s) => { boxSide[gid] = s === 'h' ? 'h' : 'a'; };

export const tabsH = () => `<div class="segs gstabs" aria-label="Game views">${GS_TABS.map(([k, t]) => `<button class="seg ${k === tab ? 'on' : ''}" data-gst="${k}"${SEG(k === tab)}>${t}</button>`).join('')}</div>`;

// One reading per game. A live game is read again every 10 s while a stats tab is open, a final one every 2 minutes, a miss after 10 s.
const cache = {};
function need(g, redraw) {
  const c = cache[g.id] || (cache[g.id] = { v: null, at: 0, busy: false, miss: false });
  const ttl = !c.v || g.state === 'in' ? 10000 : 120000;
  if (!c.busy && Date.now() - c.at > ttl && window.fl && window.fl.gstats) {
    c.busy = true; c.at = Date.now();
    const land = v => { c.busy = false; if (v && !v.error && !v.pre && Array.isArray(v.team)) { c.v = v; c.miss = false; } else c.miss = true; redraw(); };
    window.fl.gstats(g.id).then(land, () => land(null));
  }
  return c;
}

const logo = t => (t.logo ? `<img src="${esc(t.logo)}" alt="">` : '');
const head = (g, both) => `<div class="gsh"><span class="gsh-t">${logo(g.away)}<b>${esc(g.away.ab)}</b>${both ? '<i class="gsk a"></i>' : ''}</span><span class="gsh-t r">${both ? '<i class="gsk h"></i>' : ''}<b>${esc(g.home.ab)}</b>${logo(g.home)}</span></div>`;
const none = t => `<div class="gsnone mut">${t}</div>`;
const ini = n => String(n || '').replace(/^[A-Z]\.\s*/, '').slice(0, 2).toUpperCase() || '–';

function leadersH(g, v) {
  if (!v.leaders.length) return none('No leaders yet. They show up after the first few plays.');
  const side = (x, r) => x ? `<div class="gsl-p${r ? ' r' : ''}">${x.img ? `<img class="gsl-i" src="${esc(x.img)}" alt="" data-ini="${esc(ini(x.n))}" data-cls="gsl-i ini">` : `<span class="gsl-i ini" aria-hidden="true">${esc(ini(x.n))}</span>`}<b class="gsl-v">${esc(x.v || '–')}</b><div class="gsl-n"><b>${esc(x.n)}</b> <span class="mut">${esc(x.pos)}</span>${x.sub ? `<div class="mut sm">${esc(x.sub)}</div>` : ''}</div></div>`
    : `<div class="gsl-p${r ? ' r' : ''}"><span class="gsl-i ini" aria-hidden="true">–</span><b class="gsl-v dim">–</b><div class="gsl-n mut">None</div></div>`;
  return head(g) + v.leaders.map(l => `<div class="gsl">${side(l.a)}<div class="gsl-c">${esc(l.label)}</div>${side(l.h, true)}</div>`).join('');
}

function teamH(g, v) {
  if (!v.team.length) return none('No team stats yet.');
  const row = r => {
    const a = r.an > 0 ? r.an : 0, h = r.hn > 0 ? r.hn : 0, tot = a + h;
    const bar = tot > 0 ? `<i class="a" style="width:${(a / tot * 100).toFixed(1)}%"></i><i class="h" style="width:${(h / tot * 100).toFixed(1)}%"></i>` : '<i class="z"></i>';
    return `<div class="gst"><b class="gst-v">${esc(r.a)}</b><span class="gst-l">${esc(r.label)}</span><b class="gst-v r">${esc(r.h)}</b><div class="gst-b" aria-hidden="true">${bar}</div></div>`;
  };
  const main = v.team.filter(r => r.main), more = v.team.filter(r => !r.main);
  return head(g, true) + `<div class="gstg">${main.map(row).join('')}</div>${more.length ? `<div class="gs-sub">More</div><div class="gstg">${more.map(row).join('')}</div>` : ''}`;
}

function boxH(g, v) {
  const sd = boxSide[g.id] === 'h' ? 'h' : 'a', cats = v.box[sd] || [];
  const bg = S && S.byGame && S.byGame[g.id], mine = new Set(((bg && bg.me) || []).map(p => String(p.id))), opp = new Set(((bg && bg.op) || []).map(p => String(p.id)));
  const tag = id => mine.has(id) ? ` <span class="who cme">${S && viewingOther(S) ? 'TEAM' : 'YOU'}</span>` : opp.has(id) ? ' <span class="who copp">OPP</span>' : '';
  const pick = `<div class="segs gsbx-t">${[['a', g.away], ['h', g.home]].map(([k, t]) => `<button class="seg ${k === sd ? 'on' : ''}" data-gsb="${k}"${SEG(k === sd)}>${t.logo ? `<img class="nlg" src="${esc(t.logo)}" alt="">` : ''}${esc(t.name || t.ab)}</button>`).join('')}</div>`;
  if (!cats.length) return pick + none('No player stats yet.');
  return pick + `<div class="gsbx">${cats.map(c => `<div class="gsbx-c"><table class="gsbt"><thead><tr><th>${esc(c.title)}</th>${c.labels.map(l => `<th class="r">${esc(l)}</th>`).join('')}</tr></thead><tbody>
    ${c.rows.map(r => `<tr><td><b>${esc(r.n)}</b>${tag(r.id)}</td>${r.s.map(x => `<td class="r">${esc(x)}</td>`).join('')}</tr>`).join('')}
    ${c.tot && c.rows.length > 1 ? `<tr class="tot"><td>Team</td>${c.tot.map(x => `<td class="r">${esc(x)}</td>`).join('')}</tr>` : ''}</tbody></table></div>`).join('')}</div>`;
}

function scoringH(g, v) {
  if (!v.scoring.length) return none(g.state === 'post' ? 'No scoring plays listed for this game.' : 'No score yet.');
  let q = null, out = '';
  for (const p of v.scoring) {
    if (p.q !== q) { q = p.q; out += `<div class="gs-sub">${q == null ? 'Scoring' : q > 4 ? 'Overtime' : ORD(q) + ' quarter'}</div>`; }
    const t = p.away ? g.away : g.home;
    out += `<div class="gss"><span class="gss-l">${logo(t)}</span><div class="gss-t"><b>${esc(t.ab)}</b> <span class="chip gss-k">${esc(p.ty)}</span> <span class="mut sm">${esc(p.clk)}</span><div class="sm">${esc(p.t)}</div></div><div class="gss-s"><span class="${p.away ? 'on' : ''}">${esc(g.away.ab)} <b>${p.as}</b></span><span class="${p.away ? '' : 'on'}">${esc(g.home.ab)} <b>${p.hs}</b></span></div></div>`;
  }
  return out;
}

// The panel for the open stats tab. redraw is called when a reading lands.
export function statsPanel(g, redraw) {
  if (g.state === 'pre') return `<div class="gspanel">${none('Game stats show up once the game starts.')}</div>`;
  const c = need(g, redraw), v = c.v;
  if (!v) return `<div class="gspanel">${none(c.miss ? 'Game stats are not available right now. They show up on their own.' : 'Loading game stats…')}</div>`;
  const body = tab === 'leaders' ? leadersH(g, v) : tab === 'team' ? teamH(g, v) : tab === 'box' ? boxH(g, v) : scoringH(g, v);
  return `<div class="gspanel gs-${tab}">${body}<div class="gs-src mut sm">Stats from ESPN</div></div>`;
}
