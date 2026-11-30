/* Keyboard access for everything that is clickable but not a <button>. Such elements carry role="button" tabindex="0"
   (core.js RB); this one delegated handler turns Enter and Space on them into a click, the way a real button does. */

export function initA11y() {
  document.addEventListener('keydown', e => {
    if ((e.key !== 'Enter' && e.key !== ' ') || e.defaultPrevented) return;
    const t = e.target;
    if (!t || !t.matches || !t.matches('[role="button"]')) return;
    e.preventDefault(); t.click();
  });
}
