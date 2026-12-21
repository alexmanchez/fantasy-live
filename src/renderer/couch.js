/* Couch mode: a ten-foot view of the matchup on screen for a TV across the room. F9 (or Settings) turns it on; Esc or F9 leaves.
   body.couch plus its own layer (#couch) drawn by renderCouch from the same snapshot: the two scores very large, ESPN's win chance on
   one wide bar with the app's model as a labelled tick, who is playing now on each side with points, the last few point changes, and
   the red-zone rows. No tables and no small text. Nothing else on the page is changed, so leaving it puts the normal or the command-center
   (body.cmd) layout back as it was. Motion follows reduced(): no transition on the bar, no pulsing dot. */

import { setH, $, esc, f1, wpPct, wpW, scorePair, clockQ } from './core.js';
import { S, viewingOther } from './state.js';
import { mg } from './games.js';
import { redZone } from './gameday.js';
import { feedNote } from './feed.js';
import { dialogOpen, closeDialog } from './dialog.js';

export const couchOn = () => document.body.classList.contains('couch');

function layer() {
  let el = $('couch');
  if (!el) {
    el = document.createElement('div');
    el.id = 'couch'; el.className = 'couch-l hid'; el.tabIndex = -1;
    el.setAttribute('role', 'region'); el.setAttribute('aria-label', 'Couch mode');
    document.body.appendChild(el);
  }
  return el;
}
let back = null;   // the element that had focus before couch mode: it gets it back on the way out
export function setCouch(on) {
  if (on === couchOn()) return;
  const el = layer();
  if (on) {
    if (dialogOpen()) closeDialog(false);
    back = document.activeElement;
    document.body.classList.add('couch'); el.classList.remove('hid');
    renderCouch(); el.focus({ preventScroll: true });
  } else {
    document.body.classList.remove('couch'); el.classList.add('hid'); setH(el, '');
    if (back && back.isConnected && back.focus) back.focus({ preventScroll: true });
    back = null;
    window.dispatchEvent(new Event('resize'));   // the page was hidden under the layer: let the charts and the sticky scorebug measure again
  }
}
export const toggleCouch = () => setCouch(!couchOn());

const side = (d, x) => {
  const ids = viewingOther(d) && d.op ? [d.me.id, d.op.id] : null;
  return ids ? (x.tid === ids[0] ? 'mine' : x.tid === ids[1] ? 'opp' : '') : x.mine ? 'mine' : x.opp ? 'opp' : '';
};
// how many player rows fit under the scores with the feed below: measured after each draw (fitRows), so a row is never cut in half;
// the rest are counted ("and 2 more playing")
let ROWS = 5;
function nowH(t) {
  const live = (t.S || []).filter(x => x.g && x.g.state === 'LIVE').sort((a, b) => (b.rem || 0) - (a.rem || 0));
  if (live.length) return live.slice(0, ROWS).map(x => `<div class="cz-p"><span class="cz-pn">${esc(x.n)}</span><span class="cz-pc">${esc(clockQ(x.g.clock || 'live'))}</span><b class="cz-pp">${f1(x.act)}</b></div>`).join('') + (live.length > ROWS ? `<div class="cz-more">and ${live.length - ROWS} more playing</div>` : '');
  const next = (t.S || []).filter(x => x.g && x.g.state === 'PRE').sort((a, b) => (a.g.kickTs || 0) - (b.g.kickTs || 0));
  if (next.length) return `<div class="cz-idle">Nobody playing right now</div><div class="cz-p"><span class="cz-pn">Next: ${esc(next[0].n)}</span><span class="cz-pc">${esc(next[0].g.kick)}</span></div>`;
  return `<div class="cz-idle">All done this week</div>`;
}
export function renderCouch() {
  if (!couchOn()) return;
  ROWS = 5; draw();
  // fewer rows until each column fits its box (one or two passes at most)
  for (let i = 0; i < 5 && ROWS > 1 && [...layer().querySelectorAll('.cz-col')].some(c => c.scrollHeight > c.clientHeight + 1); i++) { ROWS--; draw(); }
}
function draw() {
  const el = layer(), d = S;
  const exit = `<div class="cz-exit">Esc or F9 to leave couch mode</div>`;
  if (!d || !d.me || !d.op) { setH(el, `<div class="cz-empty">No matchup to show yet.</div>${exit}`); return; }
  const me = d.me, op = d.op, mine = !viewingOther(d), all = [...me.S, ...op.S];
  const anyLive = all.some(x => x.g.state === 'LIVE'), allDone = !(d.weeksLeft > 0) && all.length > 0 && all.every(x => x.g.state === 'FINAL' || x.g.state === 'BYE');
  const state = anyLive ? 'LIVE' : allDone ? 'FINAL' : all.some(x => x.g.state === 'FINAL') ? 'IN PROGRESS' : 'UPCOMING';
  // the hero's rules: the app's percent rule, never 0% / 100% while the matchup is open (RG-04); scores tied only to the cent and printed
  // with two decimals when one would show them alike (scorePair, RG-02)
  const wp0 = me.winProb != null ? me.winProb : null, w = wp0 != null ? wpPct(wp0, allDone) : null, wo = wp0 != null ? wpPct(1 - wp0, allDone) : null;
  const mw = !allDone && typeof d.wp === 'number' && isFinite(d.wp) ? wpPct(d.wp, false) : null;
  const sc = scorePair(me.act, op.act), lead = sc.lead;
  const win = w == null ? '' : `<div class="cz-wp"><div class="cz-wpn"><span><b class="cme">${w}</b> <span class="cz-src">ESPN win chance</span></span>${mw != null ? `<span class="cz-mdl"><span class="cz-src">MODEL</span> <b>${mw}</b></span>` : ''}<span><b class="copp">${wo}</b></span></div><div class="cz-bar" role="img" aria-label="${esc(`ESPN's win chance: ${mine ? 'you' : me.name} ${w}, ${mine ? 'opponent' : op.name} ${wo}${mw != null ? `. Fantasy Live's model: ${mw}` : ''}`)}"><i style="width:${wpW(wp0)}%"></i>${mw != null ? `<u style="left:${wpW(d.wp)}%"></u>` : ''}</div></div>`;
  const rz = redZone((d.games || []).map(mg), d.byGame).map(r => `<div class="cz-rz ${r.me.length && r.op.length ? 'both' : r.me.length ? 'mine' : 'opp'}"><span class="cz-rzt">RED ZONE</span><b>${esc(r.ab)}</b> <span>${esc(r.dd)}</span>${r.me.length ? `<span><span class="cme">${mine ? 'Yours' : esc(me.name)}:</span> ${r.me.map(esc).join(', ')}</span>` : ''}${r.op.length ? `<span><span class="copp">${mine ? 'Theirs' : esc(op.name)}:</span> ${r.op.map(esc).join(', ')}</span>` : ''}</div>`).join('');
  const feed = (d.feed || []).filter(x => x && side(d, x) && !x.catchup && Math.abs(x.d) >= 0.05).slice(0, 2).map(x => {
    const n = feedNote(x), up = x.d > 0, s = side(d, x);
    return `<div class="cz-f"><b class="cz-fd ${up ? 'up' : 'dn'}">${up ? '+' : '−'}${f1(Math.abs(x.d))}</b><b class="cz-fn ${s === 'mine' ? 'cme' : 'copp'}">${esc(x.n)}</b><span class="cz-ft">${n ? esc(n.txt) : ''}</span>${x.clk ? `<span class="cz-fc">${esc(clockQ(x.clk))}</span>` : ''}</div>`;
  }).join('');
  setH(el, `<div class="cz">
    <div class="cz-top"><span class="cz-st ${state === 'LIVE' ? 'live' : ''}"><i></i>${state}</span><span class="cz-wk">Week ${esc(d.week)}</span></div>
    <div class="cz-sc">
      <div class="cz-tm"><div class="cz-nm cme">${esc(me.name)}</div><div class="cz-n ${lead >= 0 ? 'lead' : ''}">${sc.a}</div></div>
      <div class="cz-vs">–</div>
      <div class="cz-tm r"><div class="cz-nm copp">${esc(op.name)}</div><div class="cz-n ${lead <= 0 ? 'lead' : ''}">${sc.b}</div></div>
    </div>
    ${win}
    ${rz ? `<div class="cz-rzs">${rz}</div>` : ''}
    <div class="cz-cols">
      <div class="cz-col"><div class="cz-h cme">${mine ? 'Your players' : esc(me.name)} · now</div>${nowH(me)}</div>
      <div class="cz-col"><div class="cz-h copp">${mine ? 'Their players' : esc(op.name)} · now</div>${nowH(op)}</div>
    </div>
    ${feed ? `<div class="cz-feed"><div class="cz-h">Latest</div>${feed}</div>` : ''}
    ${exit}</div>`);
}
export function initCouch() {
  window.addEventListener('resize', () => { if (couchOn()) renderCouch(); });
  document.addEventListener('keydown', e => {
    if (e.key === 'F9') { e.preventDefault(); toggleCouch(); return; }
    if (e.key === 'Escape' && couchOn() && !dialogOpen()) { e.preventDefault(); setCouch(false); }
  });
}
