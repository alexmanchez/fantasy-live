/* Touchdown and big-play celebrations. */

import { setH, esc, f1 } from './core.js';
import { S } from './state.js';
import { gameOfAb } from './matchup.js';
import { bios } from './players.js';

/* ---------- celebrations ---------- */
const seenFeed = new Set(); let feedPrimed = false; const celebQ = []; let celebOn = false;
export function checkCelebrations() {
  const F = (S && S.feed) || [];
  for (const x of F) {
    const k = x.t + ':' + x.id;
    if (seenFeed.has(k)) continue;
    seenFeed.add(k);
    if (!feedPrimed) continue;
    if (!(x.mine || x.opp)) continue;
    const td = /TOUCHDOWN/i.test(x.play || '') || (x.pos !== 'K' && x.d >= 5.5);
    let kind = null;
    if (td) kind = x.pos === 'D/ST' ? 'DEFENSE TD!' : 'TOUCHDOWN!';
    else if (x.pos === 'K' && x.d >= 3) kind = 'FIELD GOAL!';
    else if (x.d >= 4) kind = 'BIG PLAY!';
    if (kind) celebQ.push({ ...x, kind });
  }
  feedPrimed = true;
  if (!celebOn && celebQ.length) celebrate(celebQ.shift());
}
export async function celebrate(x) {
  celebOn = true;
  const g = S && gameOfAb ? gameOfAb(x.ab) : null;
  const team = g ? (g.home.ab === x.ab ? g.home : g.away) : null;
  x.col = (team && team.color) || '#c8102e'; x.alt = (team && team.alt) || '#ffffff';
  if (x.jersey == null && x.id > 0) { try { const b = bios[x.id] && !bios[x.id].loading ? bios[x.id] : await Promise.race([window.fl.player(x.id), new Promise(r => setTimeout(() => r(null), 900))]); if (b && b.jersey) { bios[x.id] = bios[x.id] && !bios[x.id].loading ? bios[x.id] : b; x.jersey = String(b.jersey).replace('#', ''); } } catch {} }
  const good = !x.opp;
  const el = document.createElement('div');
  el.className = 'celeb ' + (good ? 'good' : 'bad');
  const words = x.kind.split(' ');
  const conf = good ? Array.from({ length: 70 }, (_, i) => `<i style="left:${Math.random() * 100}%;background:${['#00c27a', '#f5c542', '#4c8dff', '#ffffff', '#ff4d79'][i % 5]};animation-delay:${(Math.random() * 0.8).toFixed(2)}s;animation-duration:${(2.2 + Math.random() * 1.8).toFixed(2)}s;transform:rotate(${Math.round(Math.random() * 360)}deg)"></i>`).join('') : '';
  setH(el, `<div class="cbg"></div><div class="conf">${conf}</div>
    <div class="ccard">
      <div class="cpts"><div><b>${x.d >= 0 ? '+' : ''}${(Math.round(x.d * 100) / 100).toFixed(2)}</b><span>POINTS</span></div><p>${esc(x.play || x.n)}</p></div>
      <div class="cstage">
        <svg class="splash" viewBox="0 0 400 320"><path d="M200 22c38 0 52 30 84 26s62 10 66 46-20 44-6 76 18 74-24 88-56 30-104 24-70 22-104-4-30-56-56-86-26-62 6-92 48-24 70-52 34-26 64-26z" fill="${esc(x.col)}"/>${Array.from({ length: 9 }, (_, i) => `<circle cx="${40 + ((i * 97) % 320)}" cy="${30 + ((i * 61) % 260)}" r="${6 + (i % 4) * 4}" fill="${esc(x.col)}" opacity=".9"/>`).join('')}</svg>
        <div class="cword">${(x.kind === 'TOUCHDOWN!' ? ['TOUCH', 'DOWN!'] : words).map((w, i) => `<span style="animation-delay:${0.15 + i * 0.2}s">${esc(w)}</span>`).join('')}</div>
        <div class="cplayer">
          ${x.head ? `<img class="chead" src="${esc(x.head)}" alt="">` : ''}
          <svg class="cbody" viewBox="0 0 220 150"><path d="M38 40 Q70 18 110 22 Q150 18 182 40 L210 92 L176 104 L168 84 L166 150 L54 150 L52 84 L44 104 L10 92 Z" fill="${esc(x.col)}" stroke="#111" stroke-width="4" stroke-linejoin="round"/><path d="M14 84 L42 96 M206 84 L178 96" stroke="${esc(x.alt)}" stroke-width="7"/><path d="M84 24 Q110 44 136 24" fill="none" stroke="${esc(x.alt)}" stroke-width="6"/><text x="110" y="118" text-anchor="middle" font-family="Barlow Condensed,Impact,sans-serif" font-weight="800" font-size="64" fill="${esc(x.alt)}" stroke="#111" stroke-width="2">${esc(x.jersey || '')}</text></svg>
        </div>
      </div>
      <div class="cfoot"><b>${esc(x.n)}</b> <span>${esc(x.pos)} · ${esc(x.ab)}</span><div>${esc(x.team)} <b>${f1(x.tot ?? 0)}</b> – <b>${f1(x.oppTot ?? 0)}</b> ${esc(x.oppName || '')}</div></div>
    </div>`);
  document.body.appendChild(el);
  const done = () => { el.classList.add('out'); setTimeout(() => { el.remove(); celebOn = false; if (celebQ.length) celebrate(celebQ.shift()); }, 450); };
  el.onclick = done;
  setTimeout(done, good ? 6500 : 4500);
}
