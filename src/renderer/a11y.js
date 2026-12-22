/* Keyboard access.
   - Everything that is clickable but not a <button> carries role="button" tabindex="0" (core.js RB); one delegated handler turns Enter
     and Space on them into a click, the way a real button does.
   - The view tabs are a real tablist: only the selected tab is in the Tab order (roving tabindex, state.js setView), Left / Right move
     to the previous / next tab and open it, Home / End to the first / last.
   - A .segs group of toggle buttons (core.js SEG) is one Tab stop: the pressed button; arrow keys move between the buttons.
   - A long list is one Tab stop (AC-09; LISTS below): the league strip, the lineups, each props table, the drive list, the live feed, the
     game cards and the Big Plays ticker. Tab and Shift+Tab leave the list for the next part of the page and enter a list at the item last
     focused in it (else its first); the arrow keys, Home and End move between the items inside. The items keep their own tabindex in the
     HTML (morphdom patches them every second), so nothing has to be re-applied after a render: the Tab key itself is steered here.
   - The skip links (first Tab stops) jump past the header and the matchup strip: to the lineups on Matchup, else to the view itself; the
     second to your game cards. */

const visible = el => !!el && el.getClientRects().length > 0;

export function skipTarget(kind) {
  if (kind === 'games') { const g = document.getElementById('games'), first = g && tabbables(g)[0]; if (first) return first; if (visible(g)) return document.getElementById('w-games'); }
  const h2h = document.getElementById('h2h');
  if (visible(h2h)) return h2h;
  return [...document.querySelectorAll('#content > [role="tabpanel"]')].find(visible) || document.getElementById('content');
}

const LISTS = ['#strip', '#h2h table.h2h', '#props table.pr', '.dlist', '#feed .feed', '#games', '#ticker2 .tview'].join(',');
const STOPS = 'a[href],button,input,select,textarea,[tabindex]';
const canTab = e => e.tabIndex >= 0 && !e.disabled && visible(e) && !e.closest('[inert]');
function tabbables(root) { return [...root.querySelectorAll(STOPS)].filter(canTab); }
// the outermost list an element is in (or is), or null
function listOf(el) { let r = null; for (let a = el && el.closest && el.closest(LISTS); a; a = a.parentElement && a.parentElement.closest(LISTS)) r = a; return r; }
const items = R => tabbables(R).filter(e => e !== R);
const lastIn = new WeakMap();   // list root -> the item last focused in it
function entry(R) {
  const m = lastIn.get(R);
  if (m && m.isConnected && R.contains(m) && canTab(m)) return m;
  if (canTab(R)) return R;   // a list that is a stop itself (the ticker: focus pauses it)
  return items(R)[0] || null;
}
// Tab / Shift+Tab from `from`: the next stop outside its list, and when that stop is in a list, the list's entry item. null = leave it to the browser.
function tabTarget(from, back) {
  const all = tabbables(document), R = listOf(from);
  let i = all.indexOf(R && !canTab(from) ? R : from);
  if (i < 0 && R) i = all.findIndex(e => R.contains(e) || e === R);
  if (i < 0) return null;
  let j = i;
  do { j += back ? -1 : 1; } while (j >= 0 && j < all.length && R && (all[j] === R || R.contains(all[j])));
  if (j < 0 || j >= all.length) return R ? all[back ? all.length - 1 : 0] : null;
  const R2 = listOf(all[j]);
  if (!R2) return R ? all[j] : null;
  return entry(R2);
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
    if (e.key === 'Tab' && !e.altKey && !e.ctrlKey && !e.metaKey && !t.closest('#modal, #tour, #couch')) {
      const n = tabTarget(t, e.shiftKey);
      if (n && n !== t) { e.preventDefault(); n.focus(); }
      return;
    }
    // inside a list: arrow keys, Home and End move between its items (not in a toggle group or a field, which use them themselves)
    if (['ArrowDown', 'ArrowUp', 'ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(e.key) && !e.altKey && !e.ctrlKey && !e.metaKey && !t.matches('input, select, textarea, [role="tab"], .segs > button')) {
      const R = listOf(t); if (!R) return;
      const it = items(R); if (!it.length) return;
      const i = it.indexOf(t), fwd = e.key === 'ArrowDown' || e.key === 'ArrowRight';
      const j = e.key === 'Home' ? 0 : e.key === 'End' ? it.length - 1 : i < 0 ? (fwd ? 0 : -1) : Math.max(0, Math.min(it.length - 1, i + (fwd ? 1 : -1)));
      if (j < 0) return;
      e.preventDefault(); it[j].focus(); it[j].scrollIntoView({ block: 'nearest', inline: 'nearest' });
      return;
    }
    if ((e.key !== 'Enter' && e.key !== ' ') || !t.matches('[role="button"]')) return;
    e.preventDefault(); t.click();
  });
  // remember the item last focused in each list; the first time an item of a list takes focus it is told how the list works
  document.addEventListener('focusin', e => {
    const R = listOf(e.target); if (!R || e.target === R) return;
    lastIn.set(R, e.target);
    if (!e.target.hasAttribute('aria-describedby')) e.target.setAttribute('aria-describedby', 'roveHint');
  });
  document.addEventListener('click', e => {
    const a = e.target.closest && e.target.closest('[data-skip]'); if (!a) return;
    e.preventDefault();
    const el = skipTarget(a.dataset.skip);
    if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1');
    el.focus({ preventScroll: true }); el.scrollIntoView({ block: 'start' });
  });
}
