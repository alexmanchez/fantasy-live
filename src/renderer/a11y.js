/* Keyboard access.
   - Everything that is clickable but not a <button> carries role="button" tabindex="0" (core.js RB); one delegated handler turns Enter
     and Space on them into a click, the way a real button does.
   - The view tabs are a real tablist: only the selected tab is in the Tab order (roving tabindex, state.js setView), Left / Right move
     to the previous / next tab and open it, Home / End to the first / last.
   - A .segs group of toggle buttons (core.js SEG) is one Tab stop: the pressed button; arrow keys move between the buttons.
   - The skip link (first Tab stop) jumps past the header and the matchup strip: to the lineups on Matchup, else to the view itself. */

const visible = el => !!el && el.getClientRects().length > 0;

export function skipTarget() {
  const h2h = document.getElementById('h2h');
  if (visible(h2h)) return h2h;
  return [...document.querySelectorAll('#content > [role="tabpanel"]')].find(visible) || document.getElementById('content');
}

export function initA11y() {
  document.addEventListener('keydown', e => {
    if (e.defaultPrevented) return;
    const t = e.target;
    if (!t || !t.matches) return;
    if (t.matches('[role="tab"]') && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) {
      const tabs = [...t.closest('[role="tablist"]').querySelectorAll('[role="tab"]')], i = tabs.indexOf(t);
      const j = e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : (i + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
      e.preventDefault(); tabs[j].click(); tabs[j].focus();
      return;
    }
    // a .segs group of toggle buttons is one Tab stop (core.js SEG): Left / Right / Home / End move between its buttons
    if (t.matches('.segs > button') && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) {
      const bs = [...t.parentElement.querySelectorAll(':scope > button')].filter(b => !b.disabled), i = bs.indexOf(t);
      const j = e.key === 'Home' ? 0 : e.key === 'End' ? bs.length - 1 : Math.max(0, Math.min(bs.length - 1, i + (e.key === 'ArrowRight' ? 1 : -1)));
      e.preventDefault(); bs[j].focus();
      return;
    }
    if ((e.key !== 'Enter' && e.key !== ' ') || !t.matches('[role="button"]')) return;
    e.preventDefault(); t.click();
  });
  document.addEventListener('click', e => {
    const a = e.target.closest && e.target.closest('[data-skip]'); if (!a) return;
    e.preventDefault();
    const el = skipTarget();
    if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1');
    el.focus({ preventScroll: true }); el.scrollIntoView({ block: 'start' });
  });
}
