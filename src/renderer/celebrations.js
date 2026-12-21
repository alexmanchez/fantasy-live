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
// Several celebrations that arrive together share BUDGET_MS of screen time (each at least MIN_MS), so a busy window never hides the score for long.
const BUDGET_MS = 12000, MIN_MS = 2500;
// seenFeed: feed row (t:id) -> the rank of what it could be celebrated as when last seen (0: nothing). A row is new again when that rank
// grows: its play text arrived after its points and made it a touchdown or a big play (GC-03); donePlay still allows one per play.
const seenFeed = new Map(); let feedPrimed = false; const celebQ = []; let cur = null, burstEnd = 0;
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
    const k = x.t + ':' + x.id, r = RANK[kindOf(x)] || 0; rows.set(k, x);
    if (seenFeed.has(k) && seenFeed.get(k) >= r) continue;
    seenFeed.set(k, r); fresh.push(x);
  }
  if (seenFeed.size > SEEN_MAX) { let n = seenFeed.size - SEEN_MAX / 2; for (const k of [...seenFeed.keys()]) { if (n-- <= 0) break; seenFeed.delete(k); } }
  if (!feedPrimed) { feedPrimed = true; return; }
  if (mode === 'off') return;
  // a touchdown that was taken back before its turn came is not celebrated
  for (let i = celebQ.length - 1; i >= 0; i--) { const q = celebQ[i], r = rows.get(q.t + ':' + q.id); if (RANK[q.kind] >= 20 && (!r || r.td !== true)) celebQ.splice(i, 1); }
  for (const x of fresh.reverse()) {                      // feed is newest first: queue oldest first
    if (!(x.mine || (x.opp && mode === 'all')) || now - (x.st || x.t) > MAX_AGE_MS) continue;   // st: when it became a touchdown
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
// What a screen reader hears (AC-11): one sentence in the page's polite live region (#announce), the same words as the toast. The
// full-screen animation itself is aria-hidden.
const sayH = x => `${x.kind} ${x.n} ${x.d >= 0 ? '+' : ''}${f1(x.d)} points.${(x.also || []).map(a => ` ${a.opp ? 'Opponent' : 'Also'}: ${a.n}${a.what ? ' ' + a.what : ''} ${a.d >= 0 ? '+' : ''}${f1(a.d)}.`).join('')} ${x.team || ''} ${f1(x.tot ?? 0)} to ${f1(x.oppTot ?? 0)} ${x.oppName || ''}.`.replace(/\s+/g, ' ').trim();
function announce(x) { const a = document.getElementById('announce'); if (a) setH(a, esc(sayH(x))); }
// what the celebration shows and for how long; el closes on click, on Esc (AC-11), after ms, or sooner when another one is waiting (hurry)
function stage(el, ms, fade) {
  let closed = false, endAt = Date.now() + ms, timer = null;
  // on window, capture: ahead of every document-level Esc handler (an open dialog, a popover, couch mode), so Esc closes only this
  const onKey = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); done(); } };
  window.addEventListener('keydown', onKey, true);
  const done = () => {
    if (closed) return; closed = true; clearTimeout(timer); window.removeEventListener('keydown', onKey, true);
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
  el.className = 'celeb-toast ' + (x.opp ? 'bad' : 'good'); el.setAttribute('aria-hidden', 'true'); el.dataset.kind = x.kind;   // read out through #announce
  setH(el, `<b>${esc(x.kind)}</b> <span>${esc(x.n)} ${x.d >= 0 ? '+' : ''}${f1(x.d)} pts</span>${alsoH(x)}<div class="sm">${esc(x.team)} <b>${f1(x.tot ?? 0)}</b> – <b>${f1(x.oppTot ?? 0)}</b> ${esc(x.oppName || '')}</div>`);
  document.body.appendChild(el);
  announce(x);
  stage(el, Math.min(4000, max), false);
}
export async function celebrate(x, max = Infinity) {
  cur = { close() {}, hurry() {} };
  if (reduced() || x.kind === 'TD PASS') return toast(x, max);
  const g = S && gameOfAb ? gameOfAb(x.ab) : null;
  const team = g ? (g.home.ab === x.ab ? g.home : g.away) : null;
  x.col = (team && team.color) || '#c8102e'; x.alt = (team && team.alt) || '#ffffff';
  if (x.jersey == null && x.id > 0) { try { const b = bios[x.id] && !bios[x.id].loading ? bios[x.id] : await Promise.race([window.fl.player(x.id), new Promise(r => setTimeout(() => r(null), 900))]); if (b && b.jersey) { bios[x.id] = bios[x.id] && !bios[x.id].loading ? bios[x.id] : b; x.jersey = String(b.jersey).replace('#', ''); } } catch {} }
  const good = !x.opp;
  const el = document.createElement('div');
  el.className = 'celeb ' + (good ? 'good' : 'bad'); el.dataset.kind = x.kind; el.setAttribute('aria-hidden', 'true');
  const words = x.kind.split(' ');
  const conf = good ? Array.from({ length: 70 }, (_, i) => `<i style="left:${Math.random() * 100}%;background:${['#00c27a', '#f5c542', '#4c8dff', '#ffffff', '#ff4d79'][i % 5]};animation-delay:${(Math.random() * 0.8).toFixed(2)}s;animation-duration:${(2.2 + Math.random() * 1.8).toFixed(2)}s;transform:rotate(${Math.round(Math.random() * 360)}deg)"></i>`).join('') : '';
  setH(el, `<div class="cbg"></div><div class="conf">${conf}</div>
    <div class="ccard">
      <div class="cpts"><div><b>${x.d >= 0 ? '+' : ''}${f1(x.d)}</b><span>POINTS</span></div><p>${esc(x.play || x.n)}</p></div>
      <div class="cstage">
        <svg class="splash" viewBox="0 0 400 320"><path d="M200 22c38 0 52 30 84 26s62 10 66 46-20 44-6 76 18 74-24 88-56 30-104 24-70 22-104-4-30-56-56-86-26-62 6-92 48-24 70-52 34-26 64-26z" fill="${esc(x.col)}"/>${Array.from({ length: 9 }, (_, i) => `<circle cx="${40 + ((i * 97) % 320)}" cy="${30 + ((i * 61) % 260)}" r="${6 + (i % 4) * 4}" fill="${esc(x.col)}" opacity=".9"/>`).join('')}</svg>
        <div class="cword">${(x.kind === 'TOUCHDOWN!' ? ['TOUCH', 'DOWN!'] : words).map((w, i) => `<span style="animation-delay:${0.15 + i * 0.2}s">${esc(w)}</span>`).join('')}</div>
        <div class="cplayer">
          ${x.head ? `<img class="chead" src="${esc(x.head)}" alt="">` : ''}
          <svg class="cbody" viewBox="0 0 220 150"><path d="M38 40 Q70 18 110 22 Q150 18 182 40 L210 92 L176 104 L168 84 L166 150 L54 150 L52 84 L44 104 L10 92 Z" fill="${esc(x.col)}" stroke="#111" stroke-width="4" stroke-linejoin="round"/><path d="M14 84 L42 96 M206 84 L178 96" stroke="${esc(x.alt)}" stroke-width="7"/><path d="M84 24 Q110 44 136 24" fill="none" stroke="${esc(x.alt)}" stroke-width="6"/><text x="110" y="118" text-anchor="middle" font-family="Barlow Condensed,Impact,sans-serif" font-weight="800" font-size="64" fill="${esc(x.alt)}" stroke="#111" stroke-width="2">${esc(x.jersey || '')}</text></svg>
        </div>
      </div>
      <div class="cfoot"><b>${esc(x.n)}</b> <span>${esc(x.pos)} · ${esc(x.ab)}</span>${alsoH(x)}<div>${esc(x.team)} <b>${f1(x.tot ?? 0)}</b> – <b>${f1(x.oppTot ?? 0)}</b> ${esc(x.oppName || '')}</div></div>
    </div>`);
  document.body.appendChild(el);
  announce(x);
  stage(el, Math.min(good ? 6500 : 4500, max), true);
}
