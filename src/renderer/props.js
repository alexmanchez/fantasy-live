/* Player props table on the Matchup page. */

import { setH, $, esc, f1, RB, clockQ } from './core.js';
import { S, viewingOther } from './state.js';
import { chanceH, chanceTxt, chgH, chgName, chgPts, itemLabel, itemTitle, isSleeper, settledRung } from './markets.js';

// One prop chip: the line closest to 50% with its fair chance. A click or Enter/Space opens the chart with the whole ladder.
export function propChip(p, it) {
  const m = it.main, sl = isSleeper(it);
  const tk = (m && m.ticker) || ((it.ladder || []).find(r => r.ticker) || {}).ticker;
  const d = chgPts(m), lad = (it.ladder || []).map(x => `${x.line} ${chanceTxt(x)}${x.venue === 'Polymarket' ? ' (Polymarket)' : ''}`).join(' · ');
  const tip = `${itemLabel(it)}: ${lad}${m && d != null ? ` · ${d >= 0 ? '+' : '−'}${Math.abs(d)} pts vs ${chgName(m)}` : ''}${sl ? ` · ${itemTitle(it)}` : ''}. Click for the chart and the full ladder.`;
  return `<span class="prop clk2" ${tk ? `role="button" tabindex="0" data-tk="${esc(tk)}" data-lbl="${esc(p.n + ' · ' + itemLabel(it) + (m ? ' ' + m.line : ''))}"` : ''} title="${esc(tip)}"><span class="mut"${sl ? ` title="${esc(itemTitle(it))}"` : ''}>${esc(itemLabel(it))}</span> ${m ? `<b>${esc(m.line)}</b> <b class="cmk">${chanceH(m)}</b> ${chgH(m, { off: settledRung(m) })}` : ''}${it.hit && !sl ? ` <span class="hit">✓ ${esc(it.hit)}</span>` : ''}</span>`;
}
// A row's prop items live once in the snapshot, in propsById (a row made by an older build or a test may still carry its own items).
const itemsOf = p => (S.propsById || {})[p.id] || p.items || [];
function propRows(list) {
  return list.map(p => `<tr><td style="width:230px"><span class="slot">${esc(p.slot)}</span>${p.head ? `<img class="hs" src="${esc(p.head)}" alt="">` : ''}<b class="lnk" ${RB} data-pid="${esc(p.id)}">${esc(p.n)}</b><br><span class="mut sm" style="margin-left:38px">${esc(p.ab)} · ${p.state === 'LIVE' ? esc(clockQ(p.clock || 'live')) : p.state === 'PRE' ? esc(p.kick) : 'final'} · ${f1(p.act)} pts</span>${p.box && p.box.line ? `<br><span class="sm" style="margin-left:38px">${esc(p.box.line)}</span>` : ''}</td><td><div class="chips" style="margin:0">${itemsOf(p).map(it => propChip(p, it)).join('')}</div></td></tr>`).join('');
}
export function renderProps() {
  const el = $('props'), P = S.props;
  if (!P) { setH(el, ''); return; }
  const who = viewingOther(S) ? `${esc(S.me.name)}'s starters` : 'Your starters';
  setH(el, `<div class="h"><span>Player props · Kalshi</span><span class="sm hsub">line closest to 50% · chance = fair price · select a prop for its chart and ladder · ✓ = already hit</span></div>
    ${P.me.length ? `<div class="sub-h cme">${who}</div><table class="pr">${propRows(P.me)}</table>` : `<div class="mut">No Kalshi props listed for ${viewingOther(S) ? `${esc(S.me.name)}'s` : 'your'} starters right now.</div>`}
    ${P.op.length ? `<div class="sub-h copp" style="margin-top:12px">${esc(S.op.name)}</div><table class="pr">${propRows(P.op)}</table>` : ''}`);
}
