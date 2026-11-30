/* Shared helpers: DOM patching, formatting, theme colors and SVG constants. */

/* flicker-free DOM updates: only patch what changed */
const KEEP = new Set(['cv', 'wpcv', 'mcv', 'mcv2']);
export function setH(el, html) {
  if (!el) return;
  if (el._h === html) return;
  el._h = html;
  if (typeof morphdom !== 'function') { el.innerHTML = html; return; }
  const top = el;
  morphdom(el, '<div>' + html + '</div>', { childrenOnly: true,
    onBeforeElUpdated: (from, to) => { if (from.tagName === 'CANVAS' && from.id && from.id === to.id) return false; if (from !== top && from.id && KEEP.has(from.id) && from.childNodes.length && !to.childNodes.length) return false; if (from.isEqualNode && from.isEqualNode(to)) return false; return true; },
    onBeforeNodeDiscarded: n => !(n.classList && n.classList.contains('celeb')) });
}
/* Fantasy Live renderer */
export const $ = id => document.getElementById(id);
/* theme colors for SVG attributes (presentation attributes can't use var()); cached per theme */
const _tc = {};
export const C = k => { const t = document.documentElement.dataset.theme || 'dark', m = _tc[t] || (_tc[t] = {}); return m[k] || (m[k] = getComputedStyle(document.documentElement).getPropertyValue('--' + k).trim()); };
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const f1 = n => (Math.round((n || 0) * 10) / 10).toFixed(1);
export const pc = p => Math.round((p || 0) * 100);
export const arrow = d => d > 0 ? `<span class="chg g">▲${Math.abs(d)}</span>` : d < 0 ? `<span class="chg p">▼${Math.abs(d)}</span>` : `<span class="chg mut">–</span>`;

export const BALL = (x, y, s = 1) => `<g transform="translate(${x},${y}) scale(${s})"><ellipse cx="0" cy="5.5" rx="7" ry="1.6" fill="rgba(0,0,0,.35)"/><ellipse rx="7.2" ry="4.4" fill="#8b4a1c" stroke="#4a2408" stroke-width=".8"/><path d="M-4.6 -2.2 A7 4 0 0 1 -4.6 2.2 M4.6 -2.2 A7 4 0 0 0 4.6 2.2" stroke="#f2e6d8" stroke-width=".6" fill="none"/><line x1="-2.6" x2="2.6" y1="0" y2="0" stroke="#fff" stroke-width=".8"/><path d="M-1.6 -1.1v2.2M0 -1.1v2.2M1.6 -1.1v2.2" stroke="#fff" stroke-width=".6"/></g>`;
export const TILE = `<svg width="30" height="30" viewBox="0 0 24 24"><ellipse cx="12" cy="12" rx="9" ry="5.6" transform="rotate(-35 12 12)" fill="#8b4a1c" stroke="#4a2408"/><path d="M8.6 14.6l6.8-5.2M10.4 11.8l1.2 1.4M11.7 10.8l1.2 1.4M13 9.8l1.2 1.4" stroke="#fff" stroke-width="1.1" stroke-linecap="round"/></svg>`;

export const money = v => v == null ? '–' : v >= 1e6 ? '$' + (v / 1e6).toFixed(1) + 'M' : v >= 1e3 ? '$' + Math.round(v / 1e3) + 'K' : '$' + Math.round(v);

export const half = v => (Math.round(v * 2) / 2).toFixed(1);
export const sgn = v => { const h = Math.round(v * 2) / 2; return h === 0 ? 'PK' : (h > 0 ? '+' : '−') + Math.abs(h).toFixed(1); };

export const ORD = n => n + (['th', 'st', 'nd', 'rd'][n] || 'th');
