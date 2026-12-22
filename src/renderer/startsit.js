/* Start / sit compare: a dialog (dialog.js) that puts two or three of my players who have not kicked off side by side: ESPN's projection,
   the market-implied one with its likely range (P10 to P90) as bars on one shared scale, market minus ESPN, and the game's Kalshi lines.
   The verdict line is the market's view through Fantasy Live's model (gameday.js startSit) and stays silent when the numbers do not carry
   it. Under it, when a game has material weather (or one player is indoors and the other is not), one line applies the weather study's
   tiebreaker rule to ESPN's numbers (gameday.js weatherCall). Only data already in the snapshot; the dialog follows new snapshots while it is open. Opened from the Lineups card ("Compare"). */

import { setH, $, esc, f1, sgn } from './core.js';
import { S, viewingOther } from './state.js';
import { openDialog, dialogOpen } from './dialog.js';
import { startSit, weatherCall } from './gameday.js';
import { xpLine, xpTip } from './xp.js';
import { condLabel, readingTxt, roofWord, isMaterial, wxPct, wxWord, WX_SRC } from './wx.js';

const MAX = 3;
let sel = [], isOpen = false;

// my players who can still be compared: not kicked off, not out (starters first, then the bench)
export function candidates(d) {
  if (!d || !d.me || viewingOther(d)) return [];
  return [...(d.me.S || []), ...(d.me.bn || [])].filter(x => x && x.g && x.g.state === 'PRE' && !x.out);
}
export const compareBtnH = d => (candidates(d).length >= 2 ? `<button class="seg" id="tCmp" aria-haspopup="dialog" title="Compare two or three of your players who have not kicked off">Compare players</button>` : '');

const gameOf = x => (S.games || []).find(g => String(g.id) === String(x.g.gid)) || (S.games || []).find(g => g.home.ab === x.g.ab || g.away.ab === x.g.ab);
function linesH(x) {
  const g = gameOf(x), L = g && g.kalshi && g.kalshi.lines; if (!L) return '';
  const home = g.home.ab === x.g.ab, tt = home ? L.home : L.away, mg = L.margin == null ? null : home ? L.margin : -L.margin;
  const bits = [tt != null ? `${esc(x.g.ab)} team total <b>${f1(tt)}</b>` : '', L.total != null ? `game total <b>${f1(L.total)}</b>` : '', mg != null ? `spread ${esc(x.g.ab)} <b>${sgn(-mg)}</b>` : ''].filter(Boolean);
  return bits.length ? `<div class="ss-g"><span class="ss-src">KALSHI</span> ${bits.join(' · ')}</div>` : '';
}
// the game's weather under a player: badges for material conditions with what they do to his ESPN number, or the roof, or nothing
function wxH(x) {
  const g = gameOf(x), wx = g && g.wx; if (!wx) return '';
  if (wx.roof !== 'open') return `<div class="ss-g ss-wx"><span class="ss-src">WEATHER</span> ${esc(roofWord(wx))}: indoors</div>`;
  if (!isMaterial(wx)) return '';
  const w = x.wx;
  return `<div class="ss-g ss-wx" title="${esc(`Forecast for the game: ${readingTxt(wx)}. ${WX_SRC}.`)}"><span class="ss-src">WEATHER</span> ${wx.k.map(k => `<i class="wxb wx-${esc(k)}">${esc(condLabel(k, wx))}</i>`).join('')}${w ? ` ESPN <b>${f1(x.proj)}</b> becomes <b>${f1(x.live)}</b> <span class="mut">(${esc(x.pos)} ${esc(wxPct(w.m))} in ${esc(wxWord(w.k))})</span>` : ` <span class="mut">no adjustment for a ${esc(x.pos)}</span>`}</div>`;
}
// what his recent workload was worth next to what he scored (xp.js; model output from past games, not a projection for this week)
function workH(x) {
  if (!x.ep) return '';
  const thru = S.ep && S.ep.thru;
  return `<div class="ss-g ss-xp" title="${esc(xpTip(thru))}"><span class="ss-src">WORKLOAD</span> ${xpLine(x.ep, thru)}</div>`;
}
// the weather study's tiebreaker rule, in one sentence (weatherCall is the data)
function weatherH(rows) {
  const c = weatherCall(rows, x => { const g = gameOf(x); return g && g.wx; }); if (!c) return '';
  const A = rows.find(r => r.id === c.a), B = rows.find(r => r.id === c.b), lbl = `<span class="ss-src">WEATHER · TIEBREAKER</span>`, pct = v => Math.round(v * 100);
  const gapTxt = `ESPN has <b>${esc(A.x.n)}</b> ${f1(A.espn)} and <b>${esc(B.x.n)}</b> ${f1(B.espn)}, ${c.gap < 0.005 ? 'level' : `${pct(c.gap)}% apart`}`;
  if (c.dome != null) {
    const D = c.dome === A.id ? A : B;
    return `<div class="ss-v ss-wv">${lbl} ${gapTxt}. ${c.tie ? `That is close enough for the roof to count: <b>${esc(D.x.n)}</b> plays indoors, a small plus (most for WRs and kickers).` : `That is more than a roof decides (about ${pct(c.win)}%).`}</div>`;
  }
  const adjTxt = `with the weather it is ${f1(c.adj[A.id])} against ${f1(c.adj[B.id])}`;
  return `<div class="ss-v ss-wv">${lbl} ${gapTxt}. ${c.tie
    ? `In conditions like these weather can decide a call this close (within about ${pct(c.win)}%): ${adjTxt}${c.flip ? `, which puts <b>${esc(B.x.n)}</b> ahead` : `, still <b>${esc(A.x.n)}</b>`}.`
    : `That is more than weather usually decides (about ${pct(c.win)}% in conditions like these), so treat it as a tiebreaker only; ${adjTxt}.`} <span class="mut">Market projections are not adjusted for weather; the prices may already reflect the forecast.</span></div>`;
}
const pos = (v, lo, hi) => Math.max(0, Math.min(100, ((v - lo) / (hi - lo)) * 100));
function rowH(r, lo, hi) {
  const x = r.x, m = r.mkt;
  const bar = `<div class="ss-bar" aria-hidden="true">${m ? `<i class="ss-rg" style="left:${pos(m.p10, lo, hi).toFixed(1)}%;width:${Math.max(0.6, pos(m.p90, lo, hi) - pos(m.p10, lo, hi)).toFixed(1)}%"></i><u class="ss-mk" style="left:${pos(m.mean, lo, hi).toFixed(1)}%"></u>` : ''}${r.espn != null ? `<s class="ss-es" style="left:${pos(r.espn, lo, hi).toFixed(1)}%"></s>` : ''}</div>`;
  const say = `${x.n}: ESPN ${r.espn != null ? f1(r.espn) : 'none'}${m ? `, market ${f1(m.mean)}, likely range ${f1(m.p10)} to ${f1(m.p90)}${m.thin ? ', thin market' : ''}` : ', no market projection'}`;
  return `<div class="ss-row" role="group" aria-label="${esc(say)}">
    <div class="ss-who"><b>${esc(x.n)}</b> <span class="mut">${esc(x.pos)} · ${esc(x.slotName === 'BN' ? 'bench' : 'starting at ' + x.slotName)} · ${esc(x.g.vs)} · ${esc(x.g.kick)}</span></div>
    <div class="ss-nums"><span><span class="ss-l">ESPN</span> <b>${r.espn != null ? f1(r.espn) : '–'}</b></span><span class="cmk"><span class="ss-l">Market</span> <b>${m ? f1(m.mean) : '–'}</b>${m && m.thin ? ' <i class="mtag thin" title="Few or wide market prices behind this projection">thin market</i>' : ''}</span><span><span class="ss-l">Likely range</span> ${m ? `${f1(m.p10)}–${f1(m.p90)}` : '–'}</span><span><span class="ss-l">Market − ESPN</span> ${r.diff != null ? `<b class="${r.diff > 0 ? 'up' : r.diff < 0 ? 'dn' : ''}">${r.diff > 0 ? '+' : r.diff < 0 ? '−' : ''}${f1(Math.abs(r.diff))}</b>` : '–'}</span></div>
    ${bar}${linesH(x)}${wxH(x)}${workH(x)}</div>`;
}
const nameOf = (rows, id) => { const r = rows.find(q => q.id === id); return r ? r.x.n : ''; };
function verdictH(v, rows) {
  const lbl = `<span class="ss-src">MARKET VIEW · MODEL</span>`;
  if (rows.length < 2) return `<div class="ss-v mut">Pick two or three players to compare.</div>`;
  if (v.kind === 'nodata') return `<div class="ss-v">${lbl} Not enough market data to call it: ${rows.some(r => !r.mkt) ? 'at least one of them has no market projection' : 'at least one market projection is thin'}. ESPN's numbers are above.</div>`;
  if (v.kind === 'close') { const [A, B] = rows.slice().sort((a, b) => b.mkt.mean - a.mkt.mean); return `<div class="ss-v">${lbl} Too close to call: the market sees no clear edge between ${esc(A.x.n)} and ${esc(B.x.n)}.</div>`; }
  return `<div class="ss-v">${lbl} <b>${esc(nameOf(rows, v.a))}</b> outscores <b>${esc(nameOf(rows, v.b))}</b> in about <b>${Math.round(v.p * 100)}%</b> of cases. Fantasy Live's model on the market projections (a normal curve per player from his likely range, the two treated as independent), not a guarantee.</div>`;
}
function bodyH() {
  const c = candidates(S), byId = new Map(c.map(x => [x.id, x]));
  sel = sel.filter(id => byId.has(id));
  const pick = c.map(x => { const on = sel.includes(x.id), dis = !on && sel.length >= MAX; return `<label class="ss-pk${on ? ' on' : ''}${dis ? ' off' : ''}"><input type="checkbox" data-ss="${esc(x.id)}"${on ? ' checked' : ''}${dis ? ' disabled' : ''}> ${esc(x.n)} <span class="mut">${esc(x.pos)}${x.slotName === 'BN' ? ' · bench' : ''}</span></label>`; }).join('');
  const r = startSit(sel.map(id => byId.get(id)));
  const scale = `<div class="ss-ax" aria-hidden="true"><span>${f1(r.lo)}</span><span class="ss-key"><i class="ss-rg"></i> likely range (market, P10–P90) <u class="ss-mk"></u> market <s class="ss-es"></s> ESPN</span><span>${f1(r.hi)}</span></div>`;
  return `<fieldset class="ss-pks"><legend>Players who have not kicked off (up to ${MAX})</legend>${pick}</fieldset>
    ${r.rows.length ? `<div class="ss-rows">${r.rows.map(q => rowH(q, r.lo, r.hi)).join('')}${scale}</div>` : ''}
    <div aria-live="polite">${verdictH(r.verdict, r.rows)}${r.rows.length >= 2 ? weatherH(r.rows) : ''}</div>`;
}
export function openCompare(ids) {
  const c = candidates(S); if (c.length < 2) return;
  sel = (ids || []).filter(id => c.some(x => x.id === id)).slice(0, MAX);
  isOpen = true;
  const dlg = openDialog(`<div class="dlg wide ss"><div class="dlg-h"><h2 id="ssTitle">Compare players</h2><button id="ssClose">Close</button></div><div id="ssBody">${bodyH()}</div></div>`, { labelledBy: 'ssTitle', onClose: () => { isOpen = false; } });
  dlg.el.addEventListener('change', e => {
    const id = e.target && e.target.dataset && e.target.dataset.ss; if (id == null) return;
    const n = Number(id); sel = e.target.checked ? [...sel.filter(v => v !== n), n].slice(-MAX) : sel.filter(v => v !== n);
    refreshCompare();
    const f = $('ssBody').querySelector(`[data-ss="${CSS.escape(id)}"]`); if (f) f.focus();
  });
  dlg.el.addEventListener('click', e => { if (e.target.closest('#ssClose')) dlg.close(); });
}
// a new snapshot while the dialog is open: same players, fresh numbers
export function refreshCompare() { if (isOpen && dialogOpen() && $('ssBody') && S) setH($('ssBody'), bodyH()); }
// the swap the lineup alerts suggest, as the dialog's first pair
export function suggestedPair(d) {
  const a = ((d && d.alerts) || []).find(x => x && (x.kind === 'swap' || x.kind === 'mktswap') && x.id != null && x.overId != null);
  return a ? [a.id, a.overId] : [];
}
