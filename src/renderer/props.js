/* Player props table on the Matchup page. */

import { setH, $, esc, f1, pc, arrow } from './core.js';
import { S } from './state.js';

function propRows(list) {
  return list.map(p => `<tr><td style="width:230px"><span class="slot">${esc(p.slot)}</span>${p.head ? `<img class="hs" src="${esc(p.head)}" alt="">` : ''}<b class="lnk" data-pid="${p.id}">${esc(p.n)}</b><br><span class="mut sm" style="margin-left:38px">${esc(p.ab)} · ${p.state === 'LIVE' ? esc(p.clock || 'live') : p.state === 'PRE' ? esc(p.kick) : 'final'} · ${f1(p.act)} pts</span>${p.box && p.box.line ? `<br><span class="sm" style="margin-left:38px">${esc(p.box.line)}</span>` : ''}</td><td><div class="chips" style="margin:0">${p.items.map(it => {
    const m = it.main, d = m && m.last != null && m.prev != null ? Math.round((m.last - m.prev) * 100) : 0;
    const lad = it.ladder.map(x => `${x.line} ${x.last != null ? pc(x.last) + '¢' : '–'}`).join(' · ');
    return `<span class="prop clk2" ${m && m.ticker ? `data-tk="${esc(m.ticker)}" data-lbl="${esc(p.n + ' · ' + it.label + ' ' + m.line)}"` : ''} title="${esc(it.label + ': ' + lad)}"><span class="mut">${esc(it.label)}</span> ${m ? `<b>${esc(m.line)}</b> <b class="g">${m.last != null ? pc(m.last) + '¢' : '–'}</b> ${arrow(d)}` : ''}${it.hit ? ` <span class="hit">✓ ${esc(it.hit)}</span>` : ''}</span>`;
  }).join('')}</div></td></tr>`).join('');
}
export function renderProps() {
  const el = $('props'), P = S.props;
  if (!P) { setH(el, ''); return; }
  setH(el, `<div class="h"><span>Player props · Kalshi</span><span class="sm" style="text-transform:none;letter-spacing:0">line closest to 50¢ · hover for the full ladder · ✓ = already hit</span></div>
    ${P.me.length ? `<div class="sub-h g">Your starters</div><table class="pr">${propRows(P.me)}</table>` : '<div class="mut">No Kalshi props listed for your starters right now.</div>'}
    ${P.op.length ? `<div class="sub-h p" style="margin-top:12px">${esc(S.op.name)}</div><table class="pr">${propRows(P.op)}</table>` : ''}`);
}
