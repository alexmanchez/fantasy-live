/* One small popover for plain-language explanations of market terms. A term is <span class="term" role="button" tabindex="0" data-pop="text">:
   a click, or Enter / Space (a11y.js turns those into a click), opens the text under it (tableH: a small table); Esc, a click elsewhere, scrolling or resizing closes it.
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

let tip = null, anchor = null;
function close(refocus) {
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
window.addEventListener('scroll', () => close(false), { passive: true });
window.addEventListener('resize', () => close(false));
