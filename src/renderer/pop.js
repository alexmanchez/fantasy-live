/* One small popover for plain-language explanations of market terms. A term is <span class="term" role="button" tabindex="0" data-pop="text">:
   a click, or Enter / Space (a11y.js turns those into a click), opens the text under it (tableH: a small table); Esc, a click elsewhere, scrolling or resizing closes it.
   While it is open it follows its term (RG-07): a render that changes the term's text re-fills it (the scorebug's "Projected" table keeps up
   with the snapshot), a render that resets aria-expanded gets it back, a term that is removed closes it, and scrolling any container that
   holds the term (the command center's columns scroll, not the window) closes it.
   The listeners are registered when this module loads, so they run before the page's other capture handlers and a term inside a
   clickable card does not also open the card. */

import { setH, esc } from './core.js';

// stop = false: not a Tab stop of its own (a term repeated on every row whose text is also reachable elsewhere; DS-07); still opens on click.
export const termH = (label, text, cls = '', title = '', stop = true) => `<span class="term${cls ? ' ' + cls : ''}" role="button" tabindex="${stop ? 0 : -1}" data-pop="${esc(text)}" aria-expanded="false"${title ? ` title="${esc(title)}"` : ''}>${esc(label)}</span>`;

// A term whose popover is a small table instead of a sentence. spec = { cols: [heading…], rows: [{ l: label, c: [cell…], k: row class
// ('pt-mk' = market), tag: small tag after the label }], notes: [footnote…] }; every string is escaped here. data-pop keeps the same
// content as one plain sentence.
const plainT = s => [...s.rows.map(r => `${r.l}${r.tag ? ' (' + r.tag + ')' : ''}: ${r.c.map((v, i) => v === '' || v == null ? '' : `${s.cols.length > 1 ? s.cols[i] + ' ' : ''}${v}`).filter(Boolean).join(', ')}.`), ...(s.notes || [])].join(' ');
export const tableH = (label, spec, cls = '') => `<span class="term${cls ? ' ' + cls : ''}" role="button" tabindex="0" data-pop="${esc(plainT(spec))}" data-popt="${esc(JSON.stringify(spec))}" aria-expanded="false">${esc(label)}</span>`;
function tableBody(s) {
  return `<table class="popt"><thead><tr><th></th>${s.cols.map(c => `<th scope="col">${esc(c)}</th>`).join('')}</tr></thead><tbody>${s.rows.map(r => `<tr${r.k ? ` class="${esc(r.k)}"` : ''}><th scope="row">${esc(r.l)}${r.tag ? ` <i class="mtag thin">${esc(r.tag)}</i>` : ''}</th>${r.c.map(v => `<td>${esc(v ?? '')}</td>`).join('')}</tr>`).join('')}</tbody></table>${(s.notes || []).map(n => `<div class="popn">${esc(n)}</div>`).join('')}`;
}
function body(a) {
  if (a.dataset.popt) { try { const s = JSON.parse(a.dataset.popt); if (s && Array.isArray(s.cols) && Array.isArray(s.rows)) return tableBody(s); } catch { /* fall back to the sentence */ } }
  return esc(a.dataset.pop);
}

let tip = null, anchor = null, watch = null, shown = '';
const key = a => (a.dataset.popt || '') + '\u0000' + (a.dataset.pop || '');
function follow() {
  if (!anchor) return;
  if (!anchor.isConnected) { close(false); return; }
  if (key(anchor) !== shown) { shown = key(anchor); setH(tip, body(anchor)); }
  if (anchor.getAttribute('aria-expanded') !== 'true') anchor.setAttribute('aria-expanded', 'true');
  if (anchor.getAttribute('aria-describedby') !== 'flpop') anchor.setAttribute('aria-describedby', 'flpop');
}
function close(refocus) {
  if (watch) { watch.disconnect(); watch = null; }
  if (tip) tip.remove();
  tip = null;
  if (anchor) { anchor.setAttribute('aria-expanded', 'false'); anchor.removeAttribute('aria-describedby'); if (refocus && anchor.isConnected) anchor.focus(); }
  anchor = null;
}
function open(a) {
  close(false);
  anchor = a;
  tip = document.createElement('div'); tip.id = 'flpop'; tip.className = 'flpop'; tip.setAttribute('role', 'tooltip');
  setH(tip, body(a));
  document.body.appendChild(tip);
  a.setAttribute('aria-expanded', 'true'); a.setAttribute('aria-describedby', 'flpop');
  shown = key(a);
  // the page re-renders every second: watch the term (its text and state) and the page (the term being removed) while the popover is open
  watch = new MutationObserver(follow);
  watch.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-pop', 'data-popt', 'aria-expanded', 'aria-describedby'] });
  const r = a.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
  tip.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left)) + 'px';
  tip.style.top = (r.bottom + 6 + h > innerHeight ? Math.max(8, r.top - h - 6) : r.bottom + 6) + 'px';
}
document.addEventListener('click', e => {
  const t = e.target.closest && e.target.closest('.term[data-pop]');
  if (t) { e.preventDefault(); e.stopImmediatePropagation(); if (t === anchor) close(false); else open(t); return; }
  if (tip && !e.target.closest('#flpop')) close(false);
}, true);
document.addEventListener('keydown', e => { if (tip && e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); close(true); } }, true);
// scrolling the window or any container that holds the term (a command-center column, a lineup card) closes it; another container's
// scroll (the feed keeping its place as updates arrive) does not
document.addEventListener('scroll', e => { if (!tip) return; const t = e.target; if (t === document || t === document.documentElement || (t.contains && anchor && t.contains(anchor))) close(false); }, { capture: true, passive: true });
window.addEventListener('resize', () => close(false));
