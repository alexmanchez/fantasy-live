/* Touchdown and big-play celebrations. */

import { setH, esc, f1 } from './core.js';
import { S } from './state.js';
import { gameOfAb } from './matchup.js';
import { bios } from './players.js';
import { reduced } from './motion.js';
import { jersey } from './jerseys.js';

/* ---------- celebrations ---------- */
/* mode (localStorage fl.celeb): 'all' = my players and the opponent's, 'mine' = only my players, 'off' = none */
const MODES = ['all', 'mine', 'off'];
export function getCelebMode() { try { const v = localStorage.getItem('fl.celeb'); if (MODES.includes(v)) return v; if (v != null) localStorage.removeItem('fl.celeb'); } catch {} return 'all'; }
export function setCelebMode(m) { if (!MODES.includes(m)) return; try { localStorage.setItem('fl.celeb', m); } catch {} if (m === 'off') { celebQ.length = 0; if (cur) cur.close(); } }

const SEEN_MAX = 1000, MAX_AGE_MS = 60000, QUEUE_MAX = 4;
// Several celebrations that arrive together share BUDGET_MS of screen time (each at least MIN_MS), so a busy window never hides the score for long.
const BUDGET_MS = 12000, MIN_MS = 2500;
const seenFeed = new Set(); let feedPrimed = false; const celebQ = []; let cur = null, burstEnd = 0;
// A celebration needs a matched play and points gained (td / play are set by the main process only when the text fits that player), never a
// stat correction, an unmatched change, a catch-up item, a touchdown that was taken back or a kicker's extra point. The passer of a
// touchdown pass (scorer === false) gets the small "TD PASS" toast unless the scorer of the same play is celebrated: then he is a line on that card.
function kindOf(x) {
  if (x.corr || x.unmatched || x.catchup || x.allowed || x.rev || x.kind === 'xp' || !(x.d > 0)) return null;
  if (x.td === true && x.pos !== 'K') return x.scorer === false ? 'TD PASS' : x.pos === 'D/ST' ? 'DEFENSE TD!' : 'TOUCHDOWN!';
  if (!x.play) return null;
  if (x.pos === 'K' && x.d >= 3) return 'FIELD GOAL!';
  if (x.d >= 4) return 'BIG PLAY!';
  return null;
}
// My events outrank the opponent's; within a side a touchdown outranks its passer, then field goals and big plays.
const RANK = { 'TOUCHDOWN!': 30, 'DEFENSE TD!': 30, 'TD PASS': 20, 'FIELD GOAL!': 10, 'BIG PLAY!': 10 };
const rankOf = x => (x.mine ? 100 : 0) + (RANK[x.kind] || 0);
const playOf = x => x.playId || x.playKey || (x.t + ':' + x.id);       // one celebration per play, whoever is on it
const alsoOf = x => ({ n: x.n, d: x.d, opp: !x.mine, what: x.kind === 'TD PASS' ? 'TD pass' : x.td ? 'touchdown' : x.pos === 'K' ? 'kick' : '' });
const donePlay = new Map();   // play -> the highest rank already queued or shown for it
export function checkCelebrations() {
  const feed = S && S.feed;
  if (!Array.isArray(feed)) return;                       // never prime from a snapshot that has no feed: a restored feed would look new
  const mode = getCelebMode(), now = Date.now(), fresh = [], rows = new Map();
  for (const x of feed) {
    const k = x.t + ':' + x.id; rows.set(k, x);
    if (seenFeed.has(k)) continue;
    seenFeed.add(k); fresh.push(x);
  }
  if (seenFeed.size > SEEN_MAX) { let n = seenFeed.size - SEEN_MAX / 2; for (const k of seenFeed) { if (n-- <= 0) break; seenFeed.delete(k); } }
  if (!feedPrimed) { feedPrimed = true; return; }
  if (mode === 'off') return;
  // a touchdown that was taken back before its turn came is not celebrated
  for (let i = celebQ.length - 1; i >= 0; i--) { const q = celebQ[i], r = rows.get(q.t + ':' + q.id); if (RANK[q.kind] >= 20 && (!r || r.td !== true)) celebQ.splice(i, 1); }
  for (const x of fresh.reverse()) {                      // feed is newest first: queue oldest first
    if (!(x.mine || (x.opp && mode === 'all')) || now - x.t > MAX_AGE_MS) continue;
    const kind = kindOf(x);
    if (!kind) continue;
    const c = { ...x, kind, pk: playOf(x), also: [] }; c.rank = rankOf(c);
    const q = celebQ.findIndex(e => e.pk === c.pk);
    if (q >= 0) {   // the same play is already waiting: one card, led by the higher-ranked player, the other as a line on it
      const e = celebQ[q];
      if (c.rank > e.rank) { c.also = [alsoOf(e), ...e.also]; celebQ[q] = c; donePlay.set(c.pk, c.rank); } else e.also.push(alsoOf(c));
      continue;
    }
    if ((donePlay.get(c.pk) || 0) >= c.rank) continue;    // already shown for this play (a later, bigger event of the same play still gets its turn)
    donePlay.set(c.pk, c.rank);
    if (donePlay.size > SEEN_MAX) donePlay.delete(donePlay.keys().next().value);
    celebQ.push(c);
  }
  celebQ.sort((a, b) => b.rank - a.rank || a.t - b.t);
  if (celebQ.length > QUEUE_MAX) celebQ.length = QUEUE_MAX;   // the lowest-ranked wait no longer: mine are kept ahead of the opponent's
  if (cur && celebQ.length) cur.hurry();
  if (!cur && celebQ.length) start();
}
function start() {
  const now = Date.now(); if (!(burstEnd > now)) burstEnd = now + BUDGET_MS;
  const n = celebQ.length, max = n > 1 ? Math.max(MIN_MS, (burstEnd - now) / n) : Infinity;
  celebrate(celebQ.shift(), max).catch(() => { cur = null; });
}
// what the celebration shows and for how long; el closes on click, after ms, or sooner when another one is waiting (hurry)
function stage(el, ms, fade) {
  let closed = false, endAt = Date.now() + ms, timer = null;
  const done = () => {
    if (closed) return; closed = true; clearTimeout(timer);
    const next = () => { el.remove(); cur = null; if (celebQ.length) start(); };
    if (fade) { el.classList.add('out'); setTimeout(next, 450); } else next();
  };
  timer = setTimeout(done, ms);
  cur = { close: done, hurry() { if (!closed && endAt - Date.now() > MIN_MS) { clearTimeout(timer); endAt = Date.now() + MIN_MS; timer = setTimeout(done, MIN_MS); } } };
  el.onclick = done;
}
const alsoH = x => (x.also || []).map(a => `<div class="calso">${a.opp ? 'Opponent: ' : '+ '}<b>${esc(a.n)}</b>${a.what ? ' ' + esc(a.what) : ''} ${a.d >= 0 ? '+' : ''}${f1(a.d)}</div>`).join('');
// reduced motion: a short toast in the corner instead of the full-screen animation
function toast(x, max) {
  const el = document.createElement('div');
  el.className = 'celeb-toast ' + (x.opp ? 'bad' : 'good'); el.setAttribute('role', 'status'); el.dataset.kind = x.kind;
  setH(el, `<b>${esc(x.kind)}</b> <span>${esc(x.n)} ${x.d >= 0 ? '+' : ''}${f1(x.d)} pts</span>${alsoH(x)}<div class="sm">${esc(x.team)} <b>${f1(x.tot ?? 0)}</b> – <b>${f1(x.oppTot ?? 0)}</b> ${esc(x.oppName || '')}</div>`);
  document.body.appendChild(el);
  stage(el, Math.min(4000, max), false);
}
/* The full-screen card: a striped sunset between two palms (the app's own mark), the scorer in his team's jersey with his ESPN headshot
   (a helmet when there is none, as for a defense), arms going up, then the word painted across. Colours are fixed in both themes. */
const NAVY = '#070b22';
// one palm: a leaning trunk and seven fronds from the crown (cx, cy); dir 1 leans right, -1 left
function palmH(cx, cy, dir, s) {
  const F = [[-70, -8, -96, 44], [-48, -44, -84, -10], [-14, -62, -40, -52], [22, -60, 46, -40], [52, -36, 88, 0], [66, 0, 86, 56], [-30, 6, -52, 66]];
  const fr = F.map(([a, b, c, d]) => `<path d="M${cx} ${cy}Q${cx + a * s * dir} ${cy + b * s} ${cx + c * s * dir} ${cy + d * s}Q${cx + a * s * dir * 0.72} ${cy + (b + 16) * s} ${cx} ${cy}Z"/>`).join('');
  return `<path d="M${cx} ${cy}Q${cx - 14 * dir} ${cy + 110} ${cx - 30 * dir} 300" fill="none" stroke="${NAVY}" stroke-width="${9 * s}" stroke-linecap="round"/>${fr}`;
}
const SCENE = `<defs><linearGradient id="cSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0a1030"/><stop offset=".55" stop-color="#2a1458"/><stop offset="1" stop-color="#7a1b6c"/></linearGradient>
  <linearGradient id="cSun" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffb021"/><stop offset=".5" stop-color="#ff5a3c"/><stop offset="1" stop-color="#ff1a8b"/></linearGradient>
  <mask id="cBars"><rect width="520" height="430" fill="#fff"/>${[[168, 3], [184, 4], [201, 6], [220, 8], [242, 10], [266, 13]].map(([y, h]) => `<rect x="100" y="${y}" width="320" height="${h}"/>`).join('')}</mask></defs>
  <rect width="520" height="430" fill="url(#cSky)"/>
  ${[[38, 34], [120, 62], [205, 22], [318, 30], [402, 58], [486, 26], [452, 150], [70, 170]].map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="${1 + (i % 2) * 0.6}" fill="#fff" opacity=".7"/>`).join('')}
  <circle class="csun" cx="260" cy="158" r="130" fill="url(#cSun)" mask="url(#cBars)"/>
  <g fill="${NAVY}">${palmH(70, 128, 1, 1)}${palmH(458, 108, -1, 1.12)}</g>
  <rect y="292" width="520" height="138" fill="${NAVY}"/>
  <path d="M0 292H520" stroke="#00f0ff" stroke-width="3"/><path d="M0 301H520" stroke="#ff1a8b" stroke-width="2" opacity=".85"/><path d="M0 313H520M0 330H520M0 352H520" stroke="#3b2a7a" stroke-width="1.5"/>`;
// paint streaks in the team's colours, behind the player
const streaksH = j => `<g class="cstreaks"><path d="M-10 372L206 236l16 14L-10 410Z" fill="${j.trim}"/><path d="M-10 318L150 226l8 9L-10 340Z" fill="#00f0ff" opacity=".8"/>
  <path d="M530 364L318 232l-15 15L530 408Z" fill="${j.body}"/><path d="M530 306L372 222l-7 10L530 330Z" fill="#ff1a8b" opacity=".85"/>
  ${[[60, 250, 7], [96, 214, 4], [34, 300, 5], [448, 240, 7], [478, 290, 4], [420, 206, 5], [150, 356, 4], [386, 362, 5]].map(([x, y, r], i) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${[j.trim, '#ffb021', j.body, '#00f0ff'][i % 4]}"/>`).join('')}</g>`;
// one raised arm: jersey sleeve, dark undersleeve, taped wrist, glove pointing up. side -1 = the left of the picture
function armH(side, j) {
  const X = v => 260 + side * v;
  return `<g class="carm ${side < 0 ? 'l' : 'r'}"><path d="M${X(74)} 236L${X(122)} 172L${X(104)} 96" fill="none" stroke="#141a3a" stroke-width="30" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M${X(74)} 236L${X(106)} 194" fill="none" stroke="${j.body}" stroke-width="42" stroke-linecap="round"/><path d="M${X(92)} 176L${X(124)} 200" stroke="${j.trim}" stroke-width="6"/>
    <path d="M${X(106)} 112L${X(102)} 96" stroke="#fff" stroke-width="31"/><circle cx="${X(102)}" cy="80" r="19" fill="#f4f6fa"/><rect x="${X(102) - 6 + side * 6}" y="38" width="12" height="40" rx="6" fill="#f4f6fa"/></g>`;
}
function figureH(x, j) {
  const num = esc(String(x.jersey || '').slice(0, 2));
  return `${armH(-1, j)}${armH(1, j)}
    <path d="M226 204h68l-4 26h-60Z" fill="#141a3a"/>
    <path d="M230 210Q260 232 290 210L332 216Q358 222 364 248L352 304L336 430H184L168 304L156 248Q162 222 188 216Z" fill="${j.body}" stroke="${NAVY}" stroke-width="4" stroke-linejoin="round"/>
    <path d="M230 210Q260 236 290 210" fill="none" stroke="${j.trim}" stroke-width="7"/><path d="M166 262l22 8M354 262l-22 8" stroke="${j.trim}" stroke-width="7"/>
    <text x="260" y="322" text-anchor="middle" font-family="Barlow Condensed,Impact,sans-serif" font-weight="800" font-size="92" fill="${j.num}" stroke="${NAVY}" stroke-width="2.5" paint-order="stroke">${num}</text>
    <g class="chelm"><path d="M208 194Q200 104 260 98Q320 104 312 194Q304 216 260 218Q216 216 208 194Z" fill="${j.body}" stroke="${NAVY}" stroke-width="4"/><path d="M254 99h12v46h-12Z" fill="${j.trim}"/>
      <path d="M224 158Q260 142 296 158L292 196Q260 212 228 196Z" fill="#0b0f24"/><path d="M222 172Q260 160 298 172M224 188Q260 178 296 188M260 164V206" fill="none" stroke="#c9d1dc" stroke-width="4.5" stroke-linecap="round"/></g>`;
}
export async function celebrate(x, max = Infinity) {
  cur = { close() {}, hurry() {} };
  if (reduced() || x.kind === 'TD PASS') return toast(x, max);
  const g = S && gameOfAb ? gameOfAb(x.ab) : null;
  const team = g ? (g.home.ab === x.ab ? g.home : g.away) : null;
  const j = jersey(x.ab, team && team.color, team && team.alt);
  const dst = x.pos === 'D/ST';
  if (x.jersey == null && x.id > 0) { try { const b = bios[x.id] && !bios[x.id].loading ? bios[x.id] : await Promise.race([window.fl.player(x.id), new Promise(r => setTimeout(() => r(null), 900))]); if (b && b.jersey) { bios[x.id] = bios[x.id] && !bios[x.id].loading ? bios[x.id] : b; x.jersey = String(b.jersey).replace('#', ''); } } catch {} }
  const good = !x.opp;
  const logo = (team && team.logo) || (dst ? x.head : '');
  const face = !dst && x.head;
  const el = document.createElement('div');
  el.className = 'celeb ' + (good ? 'good' : 'bad') + (face ? '' : ' nohead'); el.dataset.kind = x.kind;
  const words = x.kind === 'TOUCHDOWN!' ? ['TOUCH', 'DOWN!'] : x.kind.split(' ');
  const cc = [j.trim, '#ffb021', '#00f0ff', '#ffffff', '#ff1a8b'];
  const conf = good ? Array.from({ length: 70 }, (_, i) => `<i style="left:${Math.random() * 100}%;background:${cc[i % 5]};animation-delay:${(1 + Math.random() * 0.8).toFixed(2)}s;animation-duration:${(2.2 + Math.random() * 1.8).toFixed(2)}s;transform:rotate(${Math.round(Math.random() * 360)}deg)"></i>`).join('') : '';
  setH(el, `<div class="cbg"></div><div class="conf">${conf}</div>
    <div class="ccard">
      <div class="cstage">
        <svg class="cscene" viewBox="0 0 520 430" aria-hidden="true">${SCENE}${streaksH(j)}</svg>
        ${logo ? `<img class="clogo" src="${esc(logo)}" alt="">` : ''}
        <div class="cfig"><svg viewBox="0 0 520 430" aria-hidden="true">${figureH(x, j)}</svg>${face ? `<img class="chead" src="${esc(x.head)}" alt="">` : ''}</div>
        <svg class="cswoosh" viewBox="0 0 520 430" aria-hidden="true"><path d="M52 420Q250 352 486 366Q300 372 70 428Z" fill="${j.trim}"/><path d="M150 426Q330 384 500 380Q340 392 176 430Z" fill="#ffb021"/></svg>
        <div class="cword${words.join('').length > 9 && x.kind !== 'TOUCHDOWN!' ? ' long' : ''}">${words.map((w, i) => `<span style="animation-delay:${0.95 + i * 0.22}s">${esc(w)}</span>`).join(x.kind === 'TOUCHDOWN!' ? '' : ' ')}</div>
      </div>
      <div class="cpts"><div><b>${x.d >= 0 ? '+' : ''}${(Math.round(x.d * 100) / 100).toFixed(2)}</b><span>POINTS</span></div><p>${esc(x.play || x.n)}</p></div>
      <div class="cfoot"><b>${esc(x.n)}</b> <span>${esc(x.pos)} · ${esc(x.ab)}</span>${alsoH(x)}<div>${esc(x.team)} <b>${f1(x.tot ?? 0)}</b> – <b>${f1(x.oppTot ?? 0)}</b> ${esc(x.oppName || '')}</div></div>
    </div>`);
  // a headshot or logo that does not load is taken out: the helmet stands in for the face
  for (const img of el.querySelectorAll('img')) img.addEventListener('error', () => { if (img.classList.contains('chead')) el.classList.add('nohead'); img.remove(); });
  document.body.appendChild(el);
  stage(el, Math.min(good ? 6500 : 4500, max), true);
}
