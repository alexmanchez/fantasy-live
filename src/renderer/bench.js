/* Points left on the bench: one line at the top of the Lineups card once every player of the focused team (starters and bench) is final.
   The best lineup is gameday.js bestLineup (final points only, the league's slot rules through player.el); nothing is shown before that,
   and nothing is guessed from live or projected points. A season total would need every week's roster, which the snapshot does not carry. */

import { esc, f1 } from './core.js';
import { viewingOther } from './state.js';
import { bestLineup } from './gameday.js';

export function benchH(d) {
  if (!d || !d.me) return '';
  const r = bestLineup(d.me.S, d.me.bn); if (!r) return '';
  const mine = !viewingOther(d), who = mine ? 'You' : esc(d.me.name), tip = 'From final points only: the highest total any legal lineup of this roster could have scored this week, under the league\'s lineup slots.';
  if (!(r.left > 0)) return `<div class="bnr ok" title="${esc(tip)}"><span class="bnr-h">Bench check</span><span>${who} started the best possible lineup: <b>${f1(r.scored)}</b>. Nothing left on the bench.</span></div>`;
  const sw = r.swaps.map(s => `<span class="bnr-sw"><b>${esc(s.inN)}</b> (${f1(s.inPts)}) over <b>${esc(s.outN)}</b> (${f1(s.outPts)})${s.slot ? ` at ${esc(s.slot)}` : ''}: <b class="up">+${f1(s.inPts - s.outPts)}</b></span>`).join('');
  return `<div class="bnr" title="${esc(tip)}"><span class="bnr-h">Bench check</span><span>Best possible lineup <b>${f1(r.best)}</b>, ${mine ? 'you' : 'they'} scored <b>${f1(r.scored)}</b>: <b class="bnr-left">${f1(r.left)}</b> left on the bench.</span>${sw ? `<span class="bnr-sws">${sw}</span>` : ''}</div>`;
}
