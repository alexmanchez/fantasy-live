/* Actual vs expected fantasy points: the words, chips and the player-page card for player.ep (ep.js in the main process; the data is
   ffopportunity's, by ffverse, CC BY-SA 4.0, rescored with the league's settings). Used by the Free agents tab, the player page and the
   Compare dialog. Every string here says what the number is: model output from the player's workload over a handful of games, never a
   guarantee. "Expected" is always the workload number, "scored" the points from the same stats. */

import { esc, f1 } from './core.js';
import { termH } from './pop.js';

export const XP_SRC = 'ffopportunity (ffverse), CC BY-SA 4.0';
const s1 = x => (x > 0 ? '+' : x < 0 ? '−' : '') + f1(Math.abs(x));
const thruTxt = thru => (thru ? ` The data runs through Week ${thru}; the newest week is usually a few days behind.` : '');

export const xpTip = thru => 'Model output: expected points are what an average player would have scored from the same targets, carries and pass attempts '
  + '(down, distance, field position, depth of target), in your league\'s scoring. "Scored" uses the same stats, so fumbles, return scores and bonuses are in neither number. '
  + 'Buy low: over his last 4 games he scored at least 2.5 points a game and 25% under a workload worth 7 or more. Above workload is the mirror image. '
  + `A handful of games, not a guarantee.${thruTxt(thru)} Source: ${XP_SRC}.`;

// the stretch a summary's headline talks about: the recent games when there are any, else the season
const recent = ep => (ep ? ep.l || ep : null);
export const xpExp = ep => { const r = recent(ep); return r ? r.exp : null; };
const span = ep => (ep.l ? `his last ${ep.l.g === 1 ? 'game' : ep.l.g + ' games'}` : `${ep.g === 1 ? 'his one game' : 'his ' + ep.g + ' games'} this season`);
const wks = l => (l.from === l.to ? `Wk ${l.from}` : `Wk ${l.from}–${l.to}`);

// One sentence for a tooltip: what he scored against what the workload was worth.
export function xpSay(ep) {
  const r = recent(ep); if (!r) return '';
  return `Over ${span(ep)} he scored ${f1(r.act)} a game from a workload worth ${f1(r.exp)} (${s1(r.d)}).`;
}
// "Buy low" / "Above workload" chip for a flagged player; '' otherwise.
export function xpChip(ep, thru) {
  if (!ep || !ep.flag) return '';
  const buy = ep.flag === 'buy';
  return `<span class="xchip ${buy ? 'buy' : 'hot'}" title="${esc(`${buy ? 'The volume is there and the points have not come yet.' : 'More points than his chances usually bring: touchdowns or long plays that tend not to repeat.'} ${xpSay(ep)} ${xpTip(thru)}`)}">${buy ? 'Buy low' : 'Above workload'}</span>`;
}
// The Free agents column: expected points a game lately, and scored minus expected.
export function xpCell(ep) {
  const r = recent(ep); if (!r) return '<span class="dim">–</span>';
  return `<span title="${esc(xpSay(ep))}"><b>${f1(r.exp)}</b> <span class="${r.d > 0.05 ? 'up' : r.d < -0.05 ? 'dn' : 'mut'} xp-d">${s1(r.d)}</span></span>`;
}
// One line for the Compare dialog and the Free agents rail.
export function xpLine(ep, thru) {
  const r = recent(ep); if (!r) return '';
  return `${ep.l ? `last ${ep.l.g} (${esc(wks(ep.l))})` : 'season'}: scored <b>${f1(r.act)}</b> a game, workload worth <b>${f1(r.exp)}</b> <span class="${r.d > 0.05 ? 'up' : r.d < -0.05 ? 'dn' : 'mut'}">${s1(r.d)}</span>${xpChip(ep, thru)}`;
}

// What the gap means, in one plain sentence (the card's verdict). Silent wording when nothing is flagged.
function verdict(ep) {
  const r = recent(ep);
  if (ep.flag === 'buy') return `<b>Scoring below his workload.</b> Over ${span(ep)} his chances were worth ${f1(r.exp)} a game and he scored ${f1(r.act)}. The volume is there; players in this spot usually score more going forward.`;
  if (ep.flag === 'hot') return `<b>Scoring above his workload.</b> Over ${span(ep)} he scored ${f1(r.act)} a game from chances worth ${f1(r.exp)}. That takes touchdowns or long plays, which tend not to repeat at this rate.`;
  if (ep.l && ep.l.g < 3) return `Only ${ep.l.g === 1 ? 'one recent game' : ep.l.g + ' recent games'} in the data, too few to read anything into.`;
  if (r.exp < 7) return `A small workload lately (worth ${f1(r.exp)} a game), so the gap says little.`;
  return `Scoring about what his workload is worth (${s1(r.d)} a game over ${span(ep)}).`;
}
const tile = (lab, a, e, d) => `<div class="xp-t"><div class="sm mut">${lab}</div><div class="xp-n"><span><b class="pts">${a}</b> <span class="sm mut">scored</span></span><span><b class="pts xp-e">${e}</b> <span class="sm mut">expected</span></span>${d}</div></div>`;
const dH = d => `<span class="xp-dl ${d > 0.05 ? 'up' : d < -0.05 ? 'dn' : 'mut'}">${s1(d)}</span>`;

/**
 * The player page's "Actual vs expected" section, from the game-log answer (L.ep the summary, L.rows[].xp / .xa the weeks).
 * '' while there is nothing to show (no data for this player, a kicker or a defense).
 */
export function xpCardH(L) {
  const ep = L && L.ep; if (!ep) return '';
  const rows = (L.rows || []).filter(r => r.xp != null), max = Math.max(1, ...rows.map(r => Math.max(r.xp, r.xa || 0)));
  const h = v => Math.max(0, Math.min(100, (v / max) * 100)).toFixed(1) + '%';
  const col = r => `<div class="xp-c" title="Week ${esc(r.wk)} ${esc(r.opp || '')}: scored ${f1(r.xa)}, expected ${f1(r.xp)}"><div class="xp-b"><i style="height:${h(Math.max(0, r.xa))}"></i><u style="bottom:${h(r.xp)}"></u></div><span class="sm dim">${esc(r.wk)}</span></div>`;
  const say = `Points per week, scored against expected. ${rows.map(r => `Week ${r.wk}: ${f1(r.xa)} scored, ${f1(r.xp)} expected`).join('. ')}.`;
  return `<h2 class="side-h pv-sec">Actual vs expected <span class="mut sm">what his targets, carries and pass attempts were worth · through Week ${esc(ep.thru)}</span></h2>
    <div class="card xp">
      <div class="xp-ts">
        ${ep.l ? tile(`Last ${ep.l.g === 1 ? 'game' : ep.l.g + ' games'} <span class="dim">${esc(wks(ep.l))} · per game</span>`, f1(ep.l.act), f1(ep.l.exp), dH(ep.l.d)) : ''}
        ${tile(`Season <span class="dim">${ep.g} game${ep.g === 1 ? '' : 's'} · per game</span>`, f1(ep.act), f1(ep.exp), dH(ep.d))}
        ${tile('Touchdowns <span class="dim">season</span>', esc(ep.tdA), f1(ep.tdE), dH(ep.tdA - ep.tdE))}
      </div>
      <div class="xp-say">${xpChip(ep, ep.thru)} ${verdict(ep)}</div>
      ${rows.length > 1 ? `<div class="xp-wk" role="img" aria-label="${esc(say)}">${rows.map(col).join('')}</div>
      <div class="sm mut xp-key"><i class="xp-ka"></i> scored <u class="xp-ke"></u> expected <span class="dim">· by week, your league's scoring</span></div>` : ''}
      <div class="sm mut xp-src">Model output, not a projection for this week. ${termH('How this is worked out', xpTip(ep.thru))} · Expected points: ${esc(XP_SRC)}.</div>
    </div>`;
}
