/* The one modal helper: Settings, the chart modal and anything else that opens in #modal.
   role="dialog" aria-modal, the label bound with aria-labelledby, focus moves in, Tab stays inside, Esc and a click on the
   backdrop close it, and focus goes back to the control that opened it. */

import { setH, $ } from './core.js';

const FOCUSABLE = 'button, input, select, textarea, a[href], [tabindex]:not([tabindex="-1"])';
let cur = null;

const focusable = dlg => [...dlg.querySelectorAll(FOCUSABLE)].filter(x => !x.disabled && x.offsetParent !== null);

function onKey(e) {
  if (!cur) return;
  if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeDialog(); return; }
  if (e.key !== 'Tab') return;
  const f = focusable(cur.dlg);
  if (!f.length) { e.preventDefault(); return; }
  const first = f[0], last = f[f.length - 1], at = document.activeElement, inside = cur.dlg.contains(at);
  if (e.shiftKey && (at === first || !inside)) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && (at === last || !inside)) { e.preventDefault(); first.focus(); }
}

export const dialogOpen = () => !!cur;

/* html is the .dlg markup. labelledBy is the id of its heading. focus is the id of the control to focus first (default: the first one).
   Returns { el, close }. */
export function openDialog(html, { labelledBy, focus, onClose } = {}) {
  const m = $('modal'), opener = cur ? cur.opener : document.activeElement;
  if (cur) { cur.onClose = null; closeDialog(false); }
  m.classList.remove('hid');
  setH(m, html);
  const dlg = m.querySelector('.dlg');
  dlg.setAttribute('role', 'dialog'); dlg.setAttribute('aria-modal', 'true');
  if (labelledBy) dlg.setAttribute('aria-labelledby', labelledBy);
  cur = { dlg, opener, onClose };
  m.onmousedown = e => { cur && (cur.down = e.target === m); };
  m.onclick = e => { if (e.target === m && cur && cur.down) closeDialog(); };
  document.addEventListener('keydown', onKey, true);
  const f = (focus && $(focus)) || focusable(dlg)[0];
  if (f) f.focus();
  document.dispatchEvent(new Event('fldialog'));
  return { el: dlg, close: closeDialog };
}

export function closeDialog(restore = true) {
  const m = $('modal');
  if (!cur) { m.classList.add('hid'); return; }
  const { opener, onClose } = cur;
  cur = null;
  document.removeEventListener('keydown', onKey, true);
  m.onclick = m.onmousedown = null;
  m.classList.add('hid'); setH(m, '');
  if (onClose) onClose();
  document.dispatchEvent(new Event('fldialog'));
  if (restore && opener && opener.isConnected && opener.focus) opener.focus();
}
