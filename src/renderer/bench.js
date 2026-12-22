/* Points left on the bench: one line at the top of the Lineups card once every player of the focused team (starters and bench) is final.
   The best lineup is gameday.js bestLineup (final points only, the league's slot rules through player.el); nothing is shown before that,
   and nothing is guessed from live or projected points. A season total would need every week's roster, which the snapshot does not carry. */

import { esc, f1, scorePair } from './core.js';
import { viewingOther } from './state.js';
import { bestLineup } from './gameday.js';

export function benchH(d) {
  if (!d || !d.me) return '';
  const r = bestLineup(d.me.S, d.me.bn); if (!r) return '';
  const mine = !viewingOther(d), who = mine ? 'You' : esc(d.me.name), tip = 'From final points only: the highest total any legal lineup of this roster could have scored this week, under the league\'s lineup slots.';
  if (!(r.left > 0)) return `<div class="bnr ok" title="${esc(tip)}"><span class="bnr-h">Bench check</span><span>${who} started the best possible lineup: <b>${f1(r.scored)}</b>. Nothing left on the bench.</span></div>`;
  // every margin is the difference of the two numbers printed beside it (scorePair, RG-02)
  const sw = r.swaps.map(s => { const q = scorePair(s.inPts, s.outPts); return `<span class="bnr-sw"><b>${esc(s.inN)}</b> (${q.a}) over <b>${esc(s.outN)}</b> (${q.b})${s.slot ? ` at ${esc(s.slot)}` : ''}: <b class="up">+${q.m}</b></span>`; }).join('');
  const t = scorePair(r.best, r.scored);
  return `<div class="bnr" title="${esc(tip)}"><span class="bnr-h">Bench check</span><span>Best possible lineup <b>${t.a}</b>, ${mine ? 'you' : 'they'} scored <b>${t.b}</b>: <b class="bnr-left">${t.m}</b> left on the bench.</span>${sw ? `<span class="bnr-sws">${sw}</span>` : ''}</div>`;
}
