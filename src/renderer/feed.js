/* Point-updates feed and the rolling Big Plays ticker. */

import { wpMove } from './gameday.js';
import { setH, $, esc, f1, RB, SEG, wpPct } from './core.js';
import { S, viewingOther } from './state.js';
import { reduced } from './motion.js';

/* ---------- point-change feed ---------- */
let feedMode = 'match';
// When a change happened: the game clock it was seen at ("Q2 4:12"), else the time of day. Never an age, so nothing ticks (DS-08).
export const whenH = x => esc(x.clk || (x.t ? new Date(x.t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : ''));
// What stands under a player's name. `play` is only present when the text fits this player and this change (a negative change with its
// interception or fumble shows that play). With no play: a catch-up item (points from a stretch nobody watched) says so, a touchdown that
// was taken back says so, only a `corr` item is called a stat correction, a D/ST losing points reads as points or yards allowed, and an
// `unmatched` change shows nothing. Returns { txt, tip, note } (note: not a play text).
export function feedNote(x) {
  if (x.catchup) return { txt: 'while you were away', tip: 'These points were scored while the app was not reading the scores (asleep, offline or closed)', note: true };
  if (x.rev) return { txt: 'touchdown taken back', tip: x.play || 'The touchdown was taken off the board', note: true };
  if (x.corr) return { txt: 'stat correction', tip: 'ESPN changed this player\'s stats without a new play', note: true };
  if (x.allowed) return { txt: 'points or yards allowed', tip: 'A defense loses points as it gives up points and yards', note: true };
  if (x.unmatched || !x.play) return null;
  return { txt: x.play, tip: x.play, note: false };
}
const playLine = x => { const n = feedNote(x); return n ? `<div class="sm fp${n.note ? ' mut' : ''}" title="${esc(n.tip)}">${esc(n.txt)}</div>` : ''; };
export function renderFeed() {
  const el = $('feed'); if (!el) return;
  // "This matchup" is the matchup on screen: mine (the items' own mine / opp flags), or the one being viewed (its two team ids)
  const ids = viewingOther(S) && S.op ? [S.me.id, S.op.id] : null;
  const side = x => ids ? (x.tid === ids[0] ? 'mine' : x.tid === ids[1] ? 'opp' : '') : x.mine ? 'mine' : x.opp ? 'opp' : '';
  const FM = (S.feed || []).filter(side), F = feedMode === 'league' ? (S.feed || []) : FM;
  // the running matchup score under an item only in League mode, where it says which matchup the item belongs to: in "This matchup"
  // the scorebug already shows that score
  // ESPN's win chance before and after a change of the matchup on screen (gameday.js wpMove: from the reading before the change to the
  // reading that holds it, only when no other play of this matchup is in that reading)
  const wpH = x => { if (!side(x)) return ''; const m = wpMove(x, FM, S.hist); if (!m) return ''; return `<div class="fwp ${m.to > m.from ? 'wu' : 'wd'}" title="${esc(`ESPN's win chance for ${ids ? S.me.name : 'you'} before and after this change`)}"><span class="sb-src">ESPN WIN</span> ${wpPct(m.from, false)} → <b>${wpPct(m.to, false)}</b></div>`; };
  // keep the reader's place: if they've scrolled down, new updates arriving on top must not push the list. The first row in view is the
  // anchor (data-k): after the write it is put back at the same offset, also at the 300-row cap where the list's height hardly changes
  // (RG-03); the growth in height is the fallback when that row is gone.
  const fe0 = el.querySelector('.feed'), st0 = fe0 ? fe0.scrollTop : 0, sh0 = fe0 ? fe0.scrollHeight : 0, mode0 = el.dataset.mode;
  let ak = null, ay = 0;
  if (fe0 && st0 > 2) { const top0 = fe0.getBoundingClientRect().top; for (const r of fe0.querySelectorAll('.fi')) { const y = r.getBoundingClientRect().bottom - top0; if (y > 0) { ak = r.dataset.k; ay = r.getBoundingClientRect().top - top0; break; } } }
  setH(el, `<div class="h"><span>Live feed</span><span class="segs"><button class="seg fm ${feedMode === 'match' ? 'on' : ''}" data-f="match"${SEG(feedMode === 'match')}>This matchup</button><button class="seg fm ${feedMode === 'league' ? 'on' : ''}" data-f="league"${SEG(feedMode === 'league')}>League</button></span></div>
    <div class="feed" role="list" aria-label="Point updates">${F.slice(0, 300).map(x => `<div class="fi ${side(x)}" role="listitem" data-k="${esc(x.t + '|' + x.id)}">${x.head ? `<img src="${esc(x.head)}" alt="" data-pid="${esc(x.id)}">` : '<div class="ph2 fph" aria-hidden="true"></div>'}<div class="fb"><div><b class="lnk" ${RB} data-pid="${esc(x.id)}">${esc(x.n)}</b> <span class="mut sm">${esc(x.pos)} · ${esc(x.ab)} · ${esc(x.team)}</span></div>${playLine(x)}</div><div class="fd"><b class="${x.d >= 0 ? 'up' : 'dn'}">${x.d >= 0 ? '+' : ''}${f1(x.d)}</b><div class="dim sm">${f1(x.act)} pts · <span class="fclk">${whenH(x)}</span></div>${wpH(x)}</div>${feedMode === 'league' && x.tot != null && x.oppTot != null ? `<div class="ftot" ${RB} data-mu="${esc(x.tid)}"><span class="${side(x) === 'mine' ? 'cme' : side(x) === 'opp' ? 'copp' : ''}">${esc(x.team)}</span> <b>${f1(x.tot)}</b> <span class="dim">–</span> <b>${f1(x.oppTot)}</b> <span class="mut">${esc(x.oppName)}</span></div>` : ''}</div>`).join('') || '<div class="mut sm pad8">Scoring changes show up here the moment ESPN posts them.</div>'}</div>`);
  const fe1 = el.querySelector('.feed');
  if (fe1) {
    const an = ak != null ? [...fe1.querySelectorAll('.fi')].find(r => r.dataset.k === ak) : null;
    if (mode0 !== feedMode) fe1.scrollTop = 0;
    else if (an) fe1.scrollTop += (an.getBoundingClientRect().top - fe1.getBoundingClientRect().top) - ay;
    else if (st0 > 2) fe1.scrollTop = st0 + (fe1.scrollHeight - sh0);
  }
  el.dataset.mode = feedMode;
  el.querySelectorAll('.fm').forEach(b => b.onclick = () => { feedMode = b.dataset.f; renderFeed(); });
}

/* ---------- rolling "big plays" ticker (ESPN-style crawl) ---------- */
// A conveyor of items, rendered from the queue TK.q with setH (keyed by id so scrolled-off items just disappear).
// The frame loop only moves the track with a transform; item widths are measured once per render, never per frame.
// Live updates change what comes next (new plays jump the queue) and patch the items already on screen.
const TK = { q: [], list: [], byK: new Map(), cur: 0, cycW: 0, lapMax: 0, pending: [], seen: new Set(), newIds: new Set(), primed: false, off: 0, last: 0, hover: false, focus: false, running: false, vw: 0, uid: 0, wired: false, tr: null };
const TK_PER_TEAM = 5;                                      // up to 5 per team = 10 in rotation
const TK_SPEED = 0.06;                                      // px per ms (~60 px/s)
const TK_MAX_AGE = 30 * 60000;                              // older plays drop out once newer ones exist
const tickerCls = x => `tci ${x.mine ? 'mine' : x.opp ? 'opp' : ''} ${TK.newIds.has(x.k) ? 'new' : ''}`;
function tickerInner(x) {
  const note = feedNote(x), txt = note ? note.txt.slice(0, 120) : '';
  return `${x.head ? `<img src="${esc(x.head)}" alt="">` : ''}
    <div class="tcb"><div class="tcl1"><b class="tn">${esc(x.n)}</b> <span class="tteam">${esc(x.team)}</span>${x.tot != null ? ` <span class="tt">${f1(x.tot)}–${f1(x.oppTot)}</span>` : ''} <span class="tag">${x.mine ? 'YOUR PLAYER' : x.opp ? 'OPPONENT' : ''}</span><span class="tago">${whenH(x)}</span></div>
    ${txt ? `<div class="tcl2" title="${esc(note.tip)}">${esc(txt)}</div>` : ''}</div>
    <div class="tpts ${x.d >= 0 ? 'up' : 'dn'}">${x.d >= 0 ? '+' : ''}${f1(x.d)}<span>pts</span></div>`;
}
// Merge repeat entries for the same play (ESPN often posts one play in several small updates),
// drop plays older than 30 minutes when newer ones exist, then keep the most recent per team, newest first.
function tickerPlays(feed) {
  const merged = [], byKey = new Map(), now = Date.now();
  for (const x of feed) {                                   // feed is newest-first
    if (!(x.mine || x.opp)) continue;                       // only my matchup
    const k = x.id + '|' + (x.play || ('t' + Math.floor(x.t / 60000)));
    const m = byKey.get(k);
    if (m) { m.d += x.d; continue; }                        // older update of the same play: fold in its points
    const c = { ...x, k }; byKey.set(k, c); merged.push(c);
  }
  const recent = merged.filter(x => now - x.t <= TK_MAX_AGE), pool = recent.length ? recent : merged;
  const pick = side => {
    const all = pool.filter(x => (side === 'mine' ? x.mine : x.opp) && Math.abs(x.d) >= 0.05);
    const big = all.filter(x => Math.abs(x.d) >= 1);        // prefer meaningful plays
    return (big.length >= 3 ? big : all).slice(0, TK_PER_TEAM);
  };
  return [...pick('mine'), ...pick('opp')].sort((a, b) => b.t - a.t);
}
const head = `<div class="tkh"><span>FANTASY</span>BIG PLAYS</div>`;
function drawTicker() {
  const tk = $('ticker2'); if (!tk) return;
  if (!TK.q.length) { TK.tr = null; setH(tk, `${head}<div class="tview"><div class="tempty">${TK.list.length ? '' : `No point updates in ${viewingOther(S) ? 'this' : 'your'} matchup yet. New scoring plays will roll here.`}</div></div>`); return; }
  const before = tk._h;
  setH(tk, `${head}<div class="tview" tabindex="0" role="region" aria-label="Big plays ticker"><div class="ttrack" data-ks>${TK.q.map(e => {
    if (e.sp) return `<div class="tsp" id="${e.id}" style="width:${e.w}px"></div>`;
    const x = TK.byK.get(e.k) || e.x; e.x = x;
    return `<div class="${tickerCls(x)}" id="${e.id}" data-k="${esc(e.k)}" ${RB} data-pid="${esc(x.id)}">${tickerInner(x)}</div>`;
  }).join('')}</div></div>`);
  TK.tr = tk.querySelector('.ttrack');
  if (tk._h !== before) measureTicker();
}
function measureTicker() {
  const tr = TK.tr; if (!tr) return;
  const v = tr.parentElement; TK.vw = v ? v.clientWidth : 0;
  const kids = tr.children;
  for (let i = 0; i < kids.length && i < TK.q.length; i++) TK.q[i].w = kids[i].offsetWidth;
}
function tickerNext() {
  while (TK.pending.length) { const k = TK.pending.shift(); if (TK.byK.has(k)) return TK.byK.get(k); }  // fresh plays first
  while (TK.cur < TK.list.length) { const x = TK.list[TK.cur++]; if (!TK.q.some(e => e.k === x.k)) return x; }   // never the same play twice on the bar (a fresh play was just shown ahead of the lap)
  return null;                                              // end of a lap
}
const trackW = () => TK.q.reduce((a, e) => a + e.w, 0);
// A fresh play shouldn't wait behind an end-of-lap gap: shrink a trailing spacer so it enters next.
function tickerMakeRoom() {
  const last = TK.q[TK.q.length - 1];
  if (!last || !last.sp) return;
  const left = trackW() - last.w + TK.off;
  if (left >= TK.vw) TK.q.pop(); else last.w = Math.max(40, TK.vw + 40 - left);
}
// Keep the track filled past the right edge. Each lap ends with a spacer so a lap is at least a bar
// plus its widest item long: with only a play or two, the same play never shows twice at once.
function tickerFill() {
  let guard = 0;
  while (guard++ < 30 && TK.list.length) {
    if (TK.q.length && trackW() + TK.off > TK.vw + 80) break;
    const x = tickerNext();
    if (!x) { TK.q.push({ id: 'tk' + ++TK.uid, sp: true, w: Math.max(120, TK.vw + TK.lapMax - TK.cycW) }); TK.cur = 0; TK.cycW = 0; TK.lapMax = 0; drawTicker(); continue; }
    const e = { id: 'tk' + ++TK.uid, k: x.k, x, w: 0 };
    TK.q.push(e); drawTicker(); TK.cycW += e.w; TK.lapMax = Math.max(TK.lapMax, e.w);
  }
}
const paused = () => TK.hover || TK.focus || document.hidden;
function ensureLoop() { if (!TK.running && TK.q.length && !paused()) { TK.running = true; TK.last = 0; requestAnimationFrame(tickerLoop); } }
function tickerLoop(ts) {
  if (!TK.q.length || paused() || !TK.tr) { TK.running = false; return; }
  const dt = TK.last ? Math.min(100, ts - TK.last) : 16; TK.last = ts;
  TK.off -= dt * TK_SPEED;
  let gone = false;
  while (TK.q.length && TK.q[0].w + TK.off <= 0) { TK.off += TK.q.shift().w; gone = true; }   // recycle whatever has scrolled off the left
  if (gone) drawTicker();
  tickerFill();
  if (TK.tr) TK.tr.style.transform = `translateX(${TK.off}px)`;
  requestAnimationFrame(tickerLoop);
}
function wireTicker(tk) {
  TK.wired = true;
  tk.addEventListener('mouseenter', () => { TK.hover = true; });
  tk.addEventListener('mouseleave', () => { TK.hover = false; ensureLoop(); });
  tk.addEventListener('focusin', () => { TK.focus = true; });
  tk.addEventListener('focusout', () => { TK.focus = false; ensureLoop(); });
  document.addEventListener('visibilitychange', ensureLoop);
  window.addEventListener('resize', () => { measureTicker(); });
  document.addEventListener('flmotion', () => { if (S) renderTicker(); });
}
// reduced motion: the same items as a plain row that scrolls by hand, no crawl
function drawStaticTicker(F) {
  const tk = $('ticker2');
  setH(tk, `${head}<div class="tview tview-static" tabindex="0" role="region" aria-label="Big plays ticker">${F.length ? `<div class="ttrack">${F.map(x => `<div class="${tickerCls(x)}" data-k="${esc(x.k)}" ${RB} data-pid="${esc(x.id)}">${tickerInner(x)}</div>`).join('')}</div>` : `<div class="tempty">No point updates in ${viewingOther(S) ? 'this' : 'your'} matchup yet. New scoring plays will show here.</div>`}</div>`);
}
// Settings > Display: "Show the Big Plays ticker" (on by default). Off removes the bar and the space reserved for it (theme.js sets the attribute before first paint).
export const tickerOn = () => document.documentElement.dataset.ticker !== 'off';
export function setTickerOn(on) {
  try { if (on) localStorage.removeItem('fl.ticker'); else localStorage.setItem('fl.ticker', '0'); } catch {}
  if (on) delete document.documentElement.dataset.ticker; else document.documentElement.dataset.ticker = 'off';
  if (S) renderTicker();
}
export function renderTicker() {
  const tk = $('ticker2'); if (!tk || !S) return;
  if (!tickerOn()) { TK.q = []; TK.pending = []; TK.off = 0; TK.cur = 0; TK.tr = null; setH(tk, ''); return; }
  if (!TK.wired) wireTicker(tk);
  const F = tickerPlays(S.feed || []);
  if (reduced()) { TK.q = []; TK.pending = []; TK.off = 0; TK.cur = 0; TK.tr = null; TK.list = F; TK.byK = new Map(F.map(x => [x.k, x])); drawStaticTicker(F); return; }
  const first = !TK.primed; TK.primed = true;
  for (const x of F) if (!TK.seen.has(x.k)) {
    TK.seen.add(x.k);
    if (!first && !x.catchup) { TK.newIds.add(x.k); TK.pending.push(x.k); setTimeout(() => { TK.newIds.delete(x.k); if (reduced()) drawStaticTicker(TK.list); else drawTicker(); }, 60000); }
  }
  TK.list = F; TK.byK = new Map(F.map(x => [x.k, x]));
  if (!F.length) { TK.q = []; TK.pending = []; TK.off = 0; TK.cur = 0; drawTicker(); return; }
  if (TK.pending.length) tickerMakeRoom();
  drawTicker(); tickerFill(); ensureLoop();
}

