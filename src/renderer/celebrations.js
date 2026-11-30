/* Touchdown and big-play celebrations. */

import { setH, esc, f1 } from './core.js';
import { S } from './state.js';
import { gameOfAb } from './matchup.js';
import { bios } from './players.js';
import { reduced } from './motion.js';

/* ---------- celebrations ---------- */
/* mode (localStorage fl.celeb): 'all' = my players and the opponent's, 'mine' = only my players, 'off' = none */
const MODES = ['all', 'mine', 'off'];
export function getCelebMode() { try { const v = localStorage.getItem('fl.celeb'); if (MODES.includes(v)) return v; if (v != null) localStorage.removeItem('fl.celeb'); } catch {} return 'all'; }
export function setCelebMode(m) { if (!MODES.includes(m)) return; try { localStorage.setItem('fl.celeb', m); } catch {} if (m === 'off') { celebQ.length = 0; if (cur) cur.close(); } }

const SEEN_MAX = 1000, MAX_AGE_MS = 60000, QUEUE_MAX = 4;
const seenFeed = new Set(); let feedPrimed = false; const celebQ = []; let cur = null;
// A celebration needs a matched play (td / play are set by the main process only when the text is about that player), never a stat correction,
// an unmatched change or a kicker's extra point. The passer of a touchdown pass (scorer === false) gets the small "TD PASS" toast, and only
// when the scorer is not also celebrated for the same play.
function kindOf(x) {
  if (x.corr || x.unmatched || x.kind === 'xp') return null;
  if (x.td === true && x.pos !== 'K') return x.scorer === false ? 'TD PASS' : x.pos === 'D/ST' ? 'DEFENSE TD!' : 'TOUCHDOWN!';
  if (!x.play) return null;
  if (x.pos === 'K' && x.d >= 3) return 'FIELD GOAL!';
  if (x.d >= 4) return 'BIG PLAY!';
  return null;
}
const donePlay = new Set();   // playKey|id already celebrated, and playKey of every full-screen touchdown
export function checkCelebrations() {
  const feed = S && S.feed;
  if (!Array.isArray(feed)) return;                       // never prime from a snapshot that has no feed: a restored feed would look new
  const mode = getCelebMode(), now = Date.now(), fresh = [];
  for (const x of feed) {
    const k = x.t + ':' + x.id;
    if (seenFeed.has(k)) continue;
    seenFeed.add(k); fresh.push(x);
  }
  if (seenFeed.size > SEEN_MAX) { let n = seenFeed.size - SEEN_MAX / 2; for (const k of seenFeed) { if (n-- <= 0) break; seenFeed.delete(k); } }
  if (!feedPrimed) { feedPrimed = true; return; }
  if (mode === 'off') return;
  const scorers = new Set(feed.filter(x => x.playKey && x.td === true && x.scorer !== false && x.pos !== 'K').map(x => x.playKey + (x.mine ? 'm' : 'o')));
  for (const x of fresh.reverse()) {                      // feed is newest first: queue oldest first
    if (!(x.mine || (x.opp && mode === 'all')) || now - x.t > MAX_AGE_MS) continue;
    const kind = kindOf(x);
    if (!kind) continue;
    const who = x.playKey ? x.playKey + '|' + x.id : null;
    if (who && donePlay.has(who)) continue;
    if (kind === 'TD PASS' && x.playKey && scorers.has(x.playKey + (x.mine ? 'm' : 'o'))) continue;
    if ((kind === 'TOUCHDOWN!' || kind === 'DEFENSE TD!') && x.playKey) { if (donePlay.has(x.playKey)) continue; donePlay.add(x.playKey); }   // one full-screen celebration per play
    if (who) donePlay.add(who);
    if (donePlay.size > SEEN_MAX) donePlay.delete(donePlay.values().next().value);
    celebQ.push({ ...x, kind }); if (celebQ.length > QUEUE_MAX) celebQ.shift();
  }
  if (!cur && celebQ.length) start();
}
const start = () => celebrate(celebQ.shift()).catch(() => { cur = null; });
// reduced motion: a short toast in the corner instead of the full-screen animation
function toast(x) {
  const el = document.createElement('div');
  el.className = 'celeb-toast ' + (x.opp ? 'bad' : 'good'); el.setAttribute('role', 'status');
  setH(el, `<b>${esc(x.kind)}</b> <span>${esc(x.n)} ${x.d >= 0 ? '+' : ''}${f1(x.d)} pts</span><div class="sm">${esc(x.team)} <b>${f1(x.tot ?? 0)}</b> – <b>${f1(x.oppTot ?? 0)}</b> ${esc(x.oppName || '')}</div>`);
  document.body.appendChild(el);
  let closed = false, timer = null;
  const done = () => { if (closed) return; closed = true; clearTimeout(timer); el.remove(); cur = null; if (celebQ.length) start(); };
  cur = { close: done };
  el.onclick = done; timer = setTimeout(done, 4000);
}
export async function celebrate(x) {
  cur = { close() {} };
  if (reduced() || x.kind === 'TD PASS') return toast(x);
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
  let timer = null, closed = false;
  const done = () => {
    if (closed) return; closed = true; clearTimeout(timer);
    el.classList.add('out');
    setTimeout(() => { el.remove(); cur = null; if (celebQ.length) start(); }, 450);
  };
  cur = { close: done };
  el.onclick = done;
  timer = setTimeout(done, good ? 6500 : 4500);
}
