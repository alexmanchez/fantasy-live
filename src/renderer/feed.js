/* Point-updates feed and the rolling Big Plays ticker. */

import { setH, $, esc, f1 } from './core.js';
import { S } from './state.js';

/* ---------- point-change feed ---------- */
let feedMode = 'match';
export function renderFeed() {
  const el = $('feed'); if (!el) return;
  const F = (S.feed || []).filter(x => feedMode === 'league' || x.mine || x.opp);
  const ago = t => { const s2 = Math.round((Date.now() - t) / 1000); return s2 < 60 ? s2 + 's' : s2 < 3600 ? Math.round(s2 / 60) + 'm' : Math.floor(s2 / 3600) + 'h ' + Math.round(s2 % 3600 / 60) + 'm'; };
  // keep the reader's place: if they've scrolled down, new updates arriving on top must not push the list
  const fe0 = el.querySelector('.feed'), st0 = fe0 ? fe0.scrollTop : 0, sh0 = fe0 ? fe0.scrollHeight : 0, mode0 = el.dataset.mode;
  setH(el, `<div class="h"><span>Point updates</span><span class="segs"><button class="seg fm ${feedMode === 'match' ? 'on' : ''}" data-f="match">My matchup</button><button class="seg fm ${feedMode === 'league' ? 'on' : ''}" data-f="league">League</button></span></div>
    <div class="feed">${F.slice(0, 300).map(x => `<div class="fi ${x.mine ? 'mine' : x.opp ? 'opp' : ''}">${x.head ? `<img src="${esc(x.head)}" alt="" data-pid="${x.id}">` : '<div class="ph2" style="width:34px;height:34px"></div>'}<div class="fb"><div><b class="lnk" data-pid="${x.id}">${esc(x.n)}</b> <span class="mut sm">${esc(x.pos)} · ${esc(x.ab)} · ${esc(x.team)}</span></div>${x.play ? `<div class="sm fp">${esc(x.play)}</div>` : ''}</div><div class="fd"><b class="${x.d >= 0 ? 'g' : 'p'}">${x.d >= 0 ? '+' : ''}${f1(x.d)}</b><div class="dim sm">${f1(x.act)} pts · ${ago(x.t)}</div></div>${x.tot != null ? `<div class="ftot" data-mu="${x.tid}"><span class="${x.mine ? 'g' : x.opp ? 'p' : ''}">${esc(x.team)}</span> <b>${f1(x.tot)}</b> <span class="dim">–</span> <b>${f1(x.oppTot)}</b> <span class="mut">${esc(x.oppName)}</span></div>` : ''}</div>`).join('') || '<div class="mut sm" style="padding:8px 0">Scoring changes show up here the moment ESPN posts them.</div>'}</div>`);
  const fe1 = el.querySelector('.feed');
  if (fe1) { if (mode0 !== feedMode) fe1.scrollTop = 0; else if (st0 > 2) fe1.scrollTop = st0 + (fe1.scrollHeight - sh0); }
  el.dataset.mode = feedMode;
  el.querySelectorAll('.fm').forEach(b => b.onclick = () => { feedMode = b.dataset.f; renderFeed(); });
  updateTicker();
}

/* ---------- rolling "big plays" ticker (ESPN-style crawl) ---------- */
// The crawl is a conveyor: items scroll left forever; when one leaves the left edge it is removed
// and the next play in rotation is appended on the right. Live updates only change what comes next
// (new plays jump the queue) and patch text of items already on screen, so the scroll never jumps.
const TK = { off: 0, last: 0, hover: false, list: [], byK: new Map(), cur: 0, cycW: 0, lapMax: 0, pending: [], seen: new Set(), newIds: new Set(), running: false, primed: false };
const TK_PER_TEAM = 5;                                      // up to 5 per team = 10 in rotation
const TK_SPEED = 0.06;                                      // px per ms (~60 px/s)
function tickerAgo(t) { const a = Math.round((Date.now() - t) / 60000); return a < 1 ? 'now' : a < 60 ? a + 'm ago' : Math.floor(a / 60) + 'h ago'; }
function tickerCls(x) { return `tci ${x.mine ? 'mine' : x.opp ? 'opp' : ''} ${TK.newIds.has(x.k) ? 'new' : ''}`; }
function tickerInner(x) {
  return `${x.head ? `<img src="${esc(x.head)}" alt="">` : ''}
    <div class="tcb"><div class="tcl1"><b class="tn">${esc(x.n)}</b> <span class="tteam">${esc(x.team)}</span>${x.tot != null ? ` <span class="tt">${f1(x.tot)}–${f1(x.oppTot)}</span>` : ''} <span class="tag">${x.mine ? 'YOUR PLAYER' : x.opp ? 'OPPONENT' : ''}</span><span class="tago">${tickerAgo(x.t)}</span></div>
    <div class="tcl2">${esc((x.play || '').slice(0, 120))}</div></div>
    <div class="tpts ${x.d >= 0 ? 'g' : 'p'}">${x.d >= 0 ? '+' : ''}${f1(x.d)}<span>PTS</span></div>`;
}
// Merge repeat entries for the same play (ESPN often posts one play in several small updates,
// and stat corrections re-send the same play text), then keep the most recent per team.
function tickerPlays(feed) {
  const merged = [], byKey = new Map();
  for (const x of feed) {                                   // feed is newest-first
    if (!(x.mine || x.opp)) continue;                       // only my matchup
    const k = x.id + '|' + (x.play || ('t' + Math.floor(x.t / 60000)));
    const m = byKey.get(k);
    if (m) { m.d += x.d; continue; }                        // older update of the same play: fold in its points
    const c = { ...x, k }; byKey.set(k, c); merged.push(c);
  }
  const pick = side => {
    const all = merged.filter(x => (side === 'mine' ? x.mine : x.opp) && Math.abs(x.d) >= 0.05);
    const big = all.filter(x => Math.abs(x.d) >= 1);        // prefer meaningful plays
    return (big.length >= 3 ? big : all).slice(0, TK_PER_TEAM);
  };
  return [...pick('mine'), ...pick('opp')].sort((a, b) => b.t - a.t);
}
function updateTicker() {
  const tk = $('ticker2'); if (!tk || !S) return;
  const F = tickerPlays(S.feed || []);
  const first = !TK.primed; TK.primed = true;
  if (!F.length) {                                          // nothing to roll at all: keep the bar, say why
    TK.list = []; TK.byK.clear(); TK.pending = []; TK.off = 0;
    setH(tk, `<div class="tkh"><span>FANTASY</span>BIG PLAYS</div><div class="tview"><div class="tempty">No point updates in your matchup yet. New scoring plays will roll here.</div></div>`);
    return;
  }
  for (const x of F) if (!TK.seen.has(x.k)) {
    TK.seen.add(x.k);
    if (!first) { TK.newIds.add(x.k); TK.pending.push(x.k); setTimeout(() => TK.newIds.delete(x.k), 60000); }
  }
  TK.list = F; TK.byK = new Map(F.map(x => [x.k, x]));
  if (!tk.querySelector('.ttrack')) {
    tk.innerHTML = `<div class="tkh"><span>FANTASY</span>BIG PLAYS</div><div class="tview"><div class="ttrack"></div></div>`;
    const v = tk.querySelector('.tview');
    v.addEventListener('mouseenter', () => TK.hover = true); v.addEventListener('mouseleave', () => TK.hover = false);
    TK.off = 0; TK.cur = 0; TK.cycW = 0; TK.lapMax = 0; TK.pending = [];
  }
  if (TK.pending.length) tickerMakeRoom();
  // refresh items already on screen (points, score, "5m ago") in place
  for (const el of tk.querySelectorAll('.tci[data-k]')) {
    const x = TK.byK.get(el.dataset.k); if (!x) continue;
    const cls = tickerCls(x), html = tickerInner(x);
    if (el.className !== cls) el.className = cls;
    if (el._h !== html) { el.innerHTML = html; el._h = html; }
  }
  tickerFill();
  if (!TK.running) { TK.running = true; TK.last = 0; requestAnimationFrame(tickerLoop); }
}
function tickerNext() {
  while (TK.pending.length) { const k = TK.pending.shift(); if (TK.byK.has(k)) return TK.byK.get(k); }  // fresh plays first
  if (TK.cur >= TK.list.length) return null;                // end of a lap
  return TK.list[TK.cur++];
}
// A fresh play shouldn't wait behind an end-of-lap gap: shrink a trailing spacer so it enters next.
function tickerMakeRoom() {
  const tr = document.querySelector('#ticker2 .ttrack'), view = document.querySelector('#ticker2 .tview');
  if (!tr || !view) return;
  const vw = view.clientWidth, last = tr.lastElementChild;
  if (!last || last.className !== 'tsp') return;
  const left = last.offsetLeft + TK.off;
  if (left >= vw) last.remove(); else last.style.width = Math.max(40, vw + 40 - left) + 'px';
}
// Keep the track filled past the right edge. Each lap ends with a spacer so a lap is at least a bar
// plus its widest item long: with only a play or two, the same play never shows twice at once.
function tickerFill() {
  const tr = document.querySelector('#ticker2 .ttrack'), view = document.querySelector('#ticker2 .tview');
  if (!tr || !view || !TK.list.length) return;
  const vw = view.clientWidth;
  let guard = 0;
  while (guard++ < 40) {
    const last = tr.lastElementChild;
    const right = last ? last.offsetLeft + last.offsetWidth + TK.off : 0;
    if (right > vw + 80) break;
    const x = tickerNext();
    if (!x) {                                               // lap done: pad to a full bar width, then start over
      const sp = document.createElement('div'); sp.className = 'tsp';
      sp.style.width = Math.max(120, vw + TK.lapMax - TK.cycW) + 'px';
      tr.appendChild(sp); TK.cur = 0; TK.cycW = 0; TK.lapMax = 0; continue;
    }
    const el = document.createElement('div');
    el.className = tickerCls(x); el.dataset.k = x.k; el.dataset.pid = x.id;
    el.innerHTML = el._h = tickerInner(x);
    tr.appendChild(el); TK.cycW += el.offsetWidth; TK.lapMax = Math.max(TK.lapMax, el.offsetWidth);
  }
}
function tickerLoop(ts) {
  const tr = document.querySelector('#ticker2 .ttrack');
  if (!tr) { TK.running = false; return; }
  const dt = TK.last ? Math.min(100, ts - TK.last) : 16; TK.last = ts;
  if (!TK.hover) TK.off -= dt * TK_SPEED;
  const f = tr.firstElementChild;                           // recycle whatever has scrolled off the left
  if (f && f.offsetWidth + TK.off <= 0) { TK.off += f.offsetWidth; f.remove(); }
  tickerFill();
  tr.style.transform = `translateX(${TK.off}px)`;
  requestAnimationFrame(tickerLoop);
}
