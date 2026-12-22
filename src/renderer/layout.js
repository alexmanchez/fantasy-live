/* Drag and drop widgets and game cards (layout saved per computer). */

import { $ } from './core.js';
import { S } from './state.js';
import { renderGames } from './games.js';
import { renderMarket } from './markets.js';

/* ---------- drag & drop widgets (saved per computer) ---------- */
export const DRAG = { on: false, el: null, kind: null };
function lsGet(k) { try { const v = localStorage.getItem(k); return v == null ? null : JSON.parse(v); } catch { lsDrop(k); return null; } }
function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }
function lsDrop(k) { try { localStorage.removeItem(k); } catch {} }
const isId = v => typeof v === 'string' && v.length > 0 && v.length < 80;
// Saved values are untrusted: anything of the wrong type is ignored and removed from storage.
export function gameOrder() {
  const v = lsGet('fl.gameOrder');
  if (v == null) return [];
  if (!Array.isArray(v) || !v.every(isId)) { lsDrop('fl.gameOrder'); return []; }
  return v.slice(0, 200);
}
// only known widgets (.wdg with an id) may be moved, and only into known columns (.wcol)
function cleanLayout(L) {
  if (!L || typeof L !== 'object' || Array.isArray(L)) return null;
  const cols = new Set([...document.querySelectorAll('.wcol')].map(c => c.id)), wdg = new Set([...document.querySelectorAll('.wdg[id]')].map(w => w.id)), seen = new Set(), out = {};
  for (const [cid, ids] of Object.entries(L)) {
    if (!cols.has(cid) || !Array.isArray(ids)) continue;
    out[cid] = ids.filter(id => isId(id) && wdg.has(id) && !seen.has(id) && seen.add(id));
  }
  return out;
}
// 'fl.layout3': the default order of the Matchup page changed again in 1.3 ("What you need" directly under the lineups, the league
// scoreboard card gone, the three-column command center), so an arrangement saved before that starts over once; old keys are removed.
const LAY = 'fl.layout3';
function applyLayout() {
  lsDrop('fl.layout'); lsDrop('fl.layout2');
  const raw = lsGet(LAY); if (raw == null) return;
  const L = cleanLayout(raw);
  if (!L || !Object.keys(L).length) { lsDrop(LAY); return; }
  if (JSON.stringify(L) !== JSON.stringify(raw)) lsSet(LAY, L);
  for (const [cid, ids] of Object.entries(L)) { const c = $(cid); for (const id of ids) c.appendChild($(id)); }
  let n = 0; for (const cid of ['c-left', 'c-right']) { const c = $(cid); if (c) for (const w of c.querySelectorAll(':scope > .wdg')) w.style.order = ++n; }
}
// RG-01: Settings > Reset widget layout. The keys are named here only: the widget layout (LAY and the older keys) and the game-card order.
export function resetLayout() { for (const k of [LAY, 'fl.layout', 'fl.layout2', 'fl.gameOrder']) lsDrop(k); }
function saveLayout() {
  const L = {}; for (const c of document.querySelectorAll('.wcol')) L[c.id] = [...c.querySelectorAll(':scope > .wdg')].map(w => w.id);
  lsSet(LAY, L); applyLayout();
}
// the element the dragged one should go before; in a grid with several columns (compact multi-game cards) the pointer's x counts too
function afterEl(container, y, sel, x) {
  const els = [...container.querySelectorAll(sel)].filter(e => e !== DRAG.el && e !== DRAG.ph);
  const cols = x != null && getComputedStyle(container).gridTemplateColumns.split(' ').length > 1;
  for (const e of els) { const r = e.getBoundingClientRect(); if (cols ? (y < r.top || (y < r.bottom && x < r.left + r.width / 2)) : y < r.top + r.height / 2) return e; }
  return null;
}
function flip(container, sel, mutate) {
  const els = [...container.querySelectorAll(sel)];
  const before = new Map(els.map(e => [e, e.getBoundingClientRect().top]));
  mutate();
  for (const e of els) {
    const b = before.get(e), a = e.getBoundingClientRect().top;
    if (b == null || Math.abs(b - a) < 1) continue;
    e.style.transition = 'none'; e.style.transform = `translateY(${b - a}px)`;
    requestAnimationFrame(() => { e.style.transition = 'transform .18s ease'; e.style.transform = ''; });
  }
}

function startDrag(p, e) {
  const el = p.el, r = el.getBoundingClientRect();
  DRAG.on = true; DRAG.el = el; DRAG.kind = p.kind; DRAG.dx = e.clientX - r.left; DRAG.dy = e.clientY - r.top;
  const ph = document.createElement('div'); ph.className = 'dph'; ph.style.height = r.height + 'px';
  if (p.kind === 'wdg') ph.classList.add('wdg'); else ph.classList.add('gwrap');
  DRAG.home = { parent: el.parentElement, next: el.nextSibling };
  el.parentElement.insertBefore(ph, el); DRAG.ph = ph;
  const ghost = el.cloneNode(true); ghost.classList.add('dghost'); ghost.style.width = r.width + 'px'; ghost.style.left = r.left + 'px'; ghost.style.top = r.top + 'px';
  ghost.querySelectorAll('[id]').forEach(n => n.removeAttribute('id')); ghost.removeAttribute('id');
  document.body.appendChild(ghost); DRAG.ghost = ghost;
  el.style.display = 'none';
  document.body.classList.add('is-dragging');
  const sel = window.getSelection && window.getSelection(); if (sel) sel.removeAllRanges();
}

let scrollTimer = null;

function endDrag(e) {
  clearInterval(scrollTimer);
  if (e && e.type === 'pointercancel') { cancelDrag(); return; }
  if (DRAG.pending && !DRAG.on) { DRAG.pending = null; return; }
  if (!DRAG.on) return;
  const { el, ph, ghost } = DRAG;
  const r = ph.getBoundingClientRect();
  ghost.style.transition = 'left .16s ease, top .16s ease, transform .16s ease, box-shadow .16s ease';
  ghost.style.left = r.left + 'px'; ghost.style.top = r.top + 'px'; ghost.style.transform = 'none'; ghost.style.boxShadow = 'none';
  setTimeout(() => {
    ph.parentElement.insertBefore(el, ph); ph.remove(); ghost.remove(); el.style.display = '';
    document.body.classList.remove('is-dragging');
    document.querySelectorAll('.wcol').forEach(c => c.classList.remove('drop-target'));
    if (DRAG.kind === 'game') lsSet('fl.gameOrder', [...$('games').querySelectorAll(':scope > .gwrap')].map(x => x.dataset.wg));
    else saveLayout();
    DRAG.on = false; DRAG.el = DRAG.ph = DRAG.ghost = DRAG.pending = DRAG.home = null; DRAG.justDragged = Date.now();
    if (S) { $('games')._h = null; renderGames(); renderMarket(); }
  }, 170);
}

// a cancelled pointer (touch scroll takeover, device change) puts everything back where it was and saves nothing
function cancelDrag() {
  if (!DRAG.on) { DRAG.pending = null; return; }
  const { el, ph, ghost, home } = DRAG;
  ph.remove(); ghost.remove(); el.style.display = '';
  if (home && home.parent.isConnected) home.parent.insertBefore(el, home.next && home.next.parentElement === home.parent ? home.next : null);
  document.body.classList.remove('is-dragging');
  document.querySelectorAll('.wcol').forEach(c => c.classList.remove('drop-target'));
  DRAG.on = false; DRAG.el = DRAG.ph = DRAG.ghost = DRAG.pending = DRAG.home = null;
}

function scrollerAt(e) {
  if (!document.body.classList.contains('cmd')) return window;
  const col = DRAG.kind === 'game' ? $('games').closest('.wcol') : document.elementsFromPoint(e.clientX, e.clientY).map(x => x.closest && x.closest('.wcol')).find(Boolean);
  return col && col.scrollHeight > col.clientHeight + 1 ? col : window;
}

export function initLayout() {
  document.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    // widgets: grab the header (title row); buttons and links in it still click
    const h = e.target.closest('.wdg .h, .wdg .side-h');
    if (h && !e.target.closest('button, a, input, select, [data-pid], [data-tk], [data-gid]')) { const w = h.closest('.wdg'); if (!w) return; DRAG.pending = { el: w, kind: 'wdg', x: e.clientX, y: e.clientY }; return; }
    // game cards: grab anywhere on the card; a plain click still opens the game / player / prop
    const g = e.target.closest('#games > .gwrap');
    if (g) DRAG.pending = { el: g, kind: 'game', x: e.clientX, y: e.clientY };
  });
  // a drag must never start a text selection or the browser's own drag image (the faded copy of selected text)
  for (const ev of ['selectstart', 'dragstart']) document.addEventListener(ev, e => { if (DRAG.pending || DRAG.on) e.preventDefault(); });
  document.addEventListener('pointermove', e => {
    if (DRAG.pending && !DRAG.on) { if (Math.hypot(e.clientX - DRAG.pending.x, e.clientY - DRAG.pending.y) < 5) return; startDrag(DRAG.pending, e); }
    if (!DRAG.on) return;
    DRAG.ghost.style.left = (e.clientX - DRAG.dx) + 'px'; DRAG.ghost.style.top = (e.clientY - DRAG.dy) + 'px';
    const ph = DRAG.ph;
    if (DRAG.kind === 'game') {
      const c = $('games'); const a = afterEl(c, e.clientY, ':scope > .gwrap, :scope > .dph', e.clientX);
      if ((a && ph.nextSibling !== a) || (!a && c.lastElementChild !== ph)) flip(c, ':scope > .gwrap', () => { if (a) c.insertBefore(ph, a); else c.appendChild(ph); });
    } else {
      const col = document.elementsFromPoint(e.clientX, e.clientY).map(x => x.closest && x.closest('.wcol')).find(Boolean) || ph.parentElement;
      document.querySelectorAll('.wcol').forEach(c => c.classList.toggle('drop-target', c === col));
      const a = afterEl(col, e.clientY, ':scope > .wdg');
      if (ph.parentElement !== col || (a && ph.nextSibling !== a) || (!a && col.lastElementChild !== ph)) flip(col, ':scope > .wdg', () => { if (a) col.insertBefore(ph, a); else col.appendChild(ph); });
    }
    // auto-scroll near the edges: of the window, or in the command center (where the columns scroll and the page does not) of the column
    // under the pointer, so a widget can be dragged to a part of a column that is off screen (RG-10)
    clearInterval(scrollTimer);
    const sc = scrollerAt(e), r = sc === window ? { top: 0, bottom: window.innerHeight } : sc.getBoundingClientRect();
    const edge = 70, v = e.clientY < r.top + edge ? -14 : e.clientY > r.bottom - edge ? 14 : 0;
    if (v) scrollTimer = setInterval(() => sc.scrollBy(0, v), 16);
  });
  document.addEventListener('pointerup', endDrag);
  document.addEventListener('pointercancel', endDrag);
  window.addEventListener('blur', endDrag);
  // swallow the click that follows a drag on a game card
  window.addEventListener('click', e => { if ((DRAG.on || (DRAG.justDragged && Date.now() - DRAG.justDragged < 400))) { e.stopPropagation(); e.preventDefault(); } }, true);
  applyLayout();
}
