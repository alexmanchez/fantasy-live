/* Red-zone strip: one line under the matchup strip while a game with players of the matchup on screen has the offense inside the 20.
   It says which team has the ball where, and names the players the drive can score for or against (the offense with the ball, the defense facing it); selecting it opens the game. An optional short tone
   (Settings, off by default; synthesised here, no file) plays once when a game enters the red zone, never for the first snapshot. */

import { setH, $, esc, RB } from './core.js';
import { S, view, viewingOther } from './state.js';
import { mg } from './games.js';
import { redZone } from './gameday.js';

export function rzSoundOn() { try { return localStorage.getItem('fl.rzSound') === '1'; } catch { return false; } }
export function setRzSound(on) { try { localStorage.setItem('fl.rzSound', on ? '1' : '0'); } catch {} }

let seen = null, ac = null;
function chirp() {
  try {
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    ac = ac || new AC();
    const t = ac.currentTime, g = ac.createGain(); g.connect(ac.destination);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.12, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.42);
    for (const [f, at] of [[660, 0], [880, 0.14]]) { const o = ac.createOscillator(); o.type = 'sine'; o.frequency.value = f; o.connect(g); o.start(t + at); o.stop(t + at + 0.26); }
  } catch {}
}
export function renderRedzone() {
  const el = $('rz'); if (!el) return;
  const d = S, on = !!d && !!d.me && (view === 'match' || view === 'players' || view === 'market');
  const rows = on ? redZone((d.games || []).map(mg), d.byGame) : [];
  const ids = new Set(rows.map(r => String(r.gid)));
  if (seen && rzSoundOn() && [...ids].some(id => !seen.has(id))) chirp();
  if (d && d.me) seen = ids;
  el.classList.toggle('hid', !rows.length);
  const other = d && viewingOther(d), A = other ? esc(d.me.name) : 'yours', B = other ? esc(d.op.name) : 'theirs';
  const names = a => a.map(esc).join(', ');
  setH(el, rows.map(r => `<div class="rzr ${r.me.length && r.op.length ? 'both' : r.me.length ? 'mine' : 'opp'} clk2" ${RB} data-gid="${esc(r.gid)}" aria-label="${esc(`Red zone: ${r.ab} ${r.dd}. Open this game`)}"><span class="rzt">RED ZONE</span><span class="rzd"><b>${esc(r.ab)}</b> ${esc(r.dd)}</span>${r.me.length ? `<span class="rzp"><span class="cme">${A}:</span> ${names(r.me)}</span>` : ''}${r.op.length ? `<span class="rzp"><span class="copp">${B}:</span> ${names(r.op)}</span>` : ''}</div>`).join(''));
}
