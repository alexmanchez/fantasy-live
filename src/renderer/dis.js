/* Market vs ESPN: the words and chips for player.dis (disagree.js in the main process) and the season scorecard snap.acc (acclog.js).
   Used by the Projections tab, the Free agents tab and the lineup advice on the Matchup page. Every string here says it is model output:
   a market-implied projection compared with ESPN's projection in the league's own scoring, never a guarantee. */

import { esc, f1 } from './core.js';

const s1 = x => (x > 0 ? '+' : x < 0 ? '−' : '') + f1(Math.abs(x));

export const DIS_TIP = 'Model output: the market-implied projection (from Kalshi prices) minus ESPN\'s projection, both in your league\'s scoring. '
  + 'A player is flagged when the gap is at least 2 points and 15% of ESPN\'s number, the market prices most of his points well, and his game has not kicked off. '
  + 'Stats Kalshi does not price (turnovers, bonuses) are ESPN\'s in both numbers, so the gap understates the difference. One week of market opinion, not a guarantee.';

// "Market higher" / "Market lower" chip for a flagged gap; '' when the gap is not flagged. withNum adds the gap itself.
export function disChip(dis, withNum) {
  if (!dis || !dis.flag) return '';
  const up = dis.flag === 'up';
  return `<span class="dchip${dis.big ? ' big' : ''}" title="${esc(DIS_TIP)}"><span aria-hidden="true">${up ? '▲' : '▼'}</span> Market ${dis.big ? 'much ' : ''}${up ? 'higher' : 'lower'}${withNum ? ' ' + s1(dis.d) : ''}</span>`;
}

// Which priced stat is behind most of the gap, as a sentence ('' when the main process found none).
export function disWhy(dis) {
  const w = dis && dis.why;
  if (!w) return '';
  const u = w.kind === 'cont' ? x => String(Math.round(x)) : x => f1(x);
  return `Mostly ${esc(String(w.label).toLowerCase())}: market ${u(w.mkt)}, ESPN ${u(w.espn)} (${s1(w.pts)} pts).`;
}

// One line under the two projections on a player's Projections page.
export function disLine(dis) {
  if (!dis) return '';
  const why = disWhy(dis);
  if (dis.flag) return `<div class="sm dline">${disChip(dis, true)} <span class="mut">than ESPN in your league's scoring. ${why}</span></div>`;
  if (dis.thin && Math.abs(dis.d) >= 2) return `<div class="sm dline mut">The market number is ${s1(dis.d)} from ESPN's, but too few or too wide prices are behind it to flag the difference.</div>`;
  return why && Math.abs(dis.d) >= 1 ? `<div class="sm dline mut">${why}</div>` : '';
}

// The market's side of the lineup advice (alerts kind 'swap' with mktD, and kind 'mktswap'); strings are escaped here.
const num = x => (Number.isFinite(Number(x)) ? f1(Number(x)) : '–');
export function swapMktNote(a) {
  if (!Number.isFinite(a.mktD)) return '';
  if (a.mktD >= 1.5) return ` The market agrees (+${num(a.mktD)}).`;
  if (a.mktD > -0.5) return ` The market has them about level (${s1(a.mktD)}), so this one is close.`;
  return ` The market has it the other way: <b>${esc(a.over)}</b> by ${num(-a.mktD)}.`;
}
export function mktSwapText(a) {
  const e = Number(a.espnD);
  const espn = !Number.isFinite(e) ? '' : Math.abs(e) < 0.05 ? ' ESPN has them level.' : e > 0 ? ` ESPN has them only ${num(e)} apart.` : ` ESPN has <b>${esc(a.over)}</b> ahead by ${num(-e)}.`;
  return `The market projects <b>${esc(a.n)}</b> (${num(a.pts)}) above <b>${esc(a.over)}</b> (${num(a.overPts)})${a.slot ? ` at ${esc(a.slot)}` : ''}: +${num(a.d)}.${espn} Market-implied projections, not a guarantee; neither has kicked off.`;
}

// The season scorecard: how often the market number was closer to the points scored than ESPN's (AM-01 / AC-05). Counts and the sample
// always; a side is named only when acclog.js says the split passes its significance rule (acc.call: a two-sided sign test at p < 0.05
// over at least 3 weeks), otherwise "too early to call". A percentage is printed only with a call.
export function accH(acc) {
  if (!acc || typeof acc !== 'object') return '';
  const head = `<div class="side-h" style="margin:14px 10px 4px">Who has been closer</div>`;
  const how = 'For every player with both numbers, the app keeps the last market projection and ESPN projection it saw before kickoff, then compares both with the points he scored. Only games the app saw before kickoff and again after the final are counted. A side is named only when the split could hardly be chance (a sign test, p under 0.05) over at least 3 weeks.';
  if (!(acc.n > 0)) return `${head}<div class="sm mut acc" title="${esc(how)}">Nothing logged yet. This fills in as games finish, for games the app was open before.</div>`;
  const pg = n => `${n} player-game${n === 1 ? '' : 's'}`, wk = `${acc.weeks} week${acc.weeks === 1 ? '' : 's'}`;
  const tie = acc.tie ? `, ${acc.tie} tied` : '';
  const pc = (a, n) => Math.round(a / n * 100) + '%';
  const callN = acc.mkt + acc.espn;
  const main = acc.call
    ? `<div>${acc.call === 'mkt' ? 'Market' : 'ESPN'} closer for <b>${acc.call === 'mkt' ? acc.mkt : acc.espn}</b> of <b>${callN}</b> player-games (${pc(acc.call === 'mkt' ? acc.mkt : acc.espn, callN)})${acc.call === 'mkt' ? `, ESPN for ${acc.espn}` : `, the market for ${acc.mkt}`}${tie}.</div>`
    : `<div>So far it's about even: market closer for <b>${pg(acc.mkt)}</b>, ESPN for <b>${acc.espn}</b>${tie}. <span class="dim">Too early to call (${wk}).</span></div>`;
  const f = acc.flagged || {};
  const flag = !(f.n > 0) ? `<div>No flagged gap has finished yet.</div>`
    : f.call ? `<div>Flagged gaps: <b>${f.call === 'mkt' ? f.mkt : f.espn}</b> of <b>${f.mkt + f.espn}</b> went ${f.call === 'mkt' ? 'the market\'s' : 'ESPN\'s'} way.</div>`
    : `<div>Flagged gaps: ${f.mkt} went the market's way, ${f.espn} ESPN's${f.tie ? `, ${f.tie} tied` : ''}. <span class="dim">Too few to judge.</span></div>`;
  return `${head}<div class="sm mut acc" title="${esc(how)}">${main}
    <div>Average miss: market <b>${f1(acc.maeMkt)}</b>, ESPN <b>${f1(acc.maeEspn)}</b> pts.</div>${flag}<div class="dim">This season: ${pg(acc.n)} over ${wk}. Model check, your league's scoring.</div></div>`;
}

// Order for a list of players: flagged gaps first (largest first), then the other well-priced gaps, then everyone else as they came.
export function disOrder(xs) {
  const rank = x => (x.dis && x.dis.flag ? 0 : x.dis && !x.dis.thin ? 1 : 2);
  return xs.map((x, i) => [x, i]).sort((a, b) => rank(a[0]) - rank(b[0]) || (rank(a[0]) < 2 ? Math.abs(b[0].dis.d) - Math.abs(a[0].dis.d) : 0) || a[1] - b[1]).map(a => a[0]);
}

// Market minus ESPN as one table cell (Players board, Free agents list): the number, in a chip when the gap is flagged, muted when it is
// not, faint with a reason when too few or too wide prices are behind it; a dash without a gap.
export function disNum(dis) {
  if (!dis || !Number.isFinite(dis.d)) return '<span class="dim">–</span>';
  const v = s1(dis.d);
  if (dis.flag) return `<span class="dchip${dis.big ? ' big' : ''}" title="${esc(DIS_TIP)}"><span aria-hidden="true">${dis.flag === 'up' ? '▲' : '▼'}</span> ${v}</span>`;
  return `<span class="${dis.thin ? 'dim' : 'mut'}"${dis.thin ? ' title="Too few or too wide prices behind the market number to flag this difference"' : ''}>${v}</span>`;
}
