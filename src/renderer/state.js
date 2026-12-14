/* Shared mutable state: the latest snapshot, the current view and the selections. Other modules read these live bindings and change them through the setters. */

import { $ } from './core.js';
import { renderMarket } from './markets.js';
import { renderPlayers } from './players.js';
import { renderSeason } from './season.js';
import { renderFA } from './freeagents.js';

export let S = null;
export function setS(v) { S = v; }

export let view = 'match', selPlayer = null;
export function setSelPlayer(v) { selPlayer = v; if (faSel != null && v !== faSel) closeFa(); }   // another player's page (or the list) replaces the free agent's

const TABS = [['match', 'nMatch', 'vMatch'], ['players', 'nPlayers', 'vPlayers'], ['market', 'nMarket', 'vMarket'], ['fa', 'nFA', 'vFA'], ['season', 'nSeason', 'vSeason']];
export function setView(v) {
  // a free agent's page lives on the Players and Projections tabs: leaving them closes it
  if (v !== 'players' && v !== 'market' && faSel != null) { if (selPlayer === faSel) selPlayer = null; closeFa(); }
  view = v;
  // a free agent's page is shown in the Players panel, but the tab he was opened from (Free agents) stays the highlighted one (T6)
  const hl = v === 'players' && faSel != null && selPlayer === faSel ? 'fa' : v;
  for (const [k, n, b] of TABS) { const nb = $(n), vb = $(b); if (vb) vb.classList.toggle('hid', v !== k); if (nb) { nb.classList.toggle('on', hl === k); nb.setAttribute('aria-selected', hl === k ? 'true' : 'false'); nb.tabIndex = hl === k ? 0 : -1; } }
  // the league matchup strip picks the matchup on screen: it belongs to the views that show one, not over Season or Free agents (DS2-18).
  // There it keeps its height but shows nothing (class idle, tabs.css), so the page below does not jump when the tab changes (T2).
  { const st = $('strip'); if (st) { const idle = v === 'season' || v === 'fa'; st.classList.toggle('idle', idle); st.toggleAttribute('inert', idle); if (idle) st.setAttribute('aria-hidden', 'true'); else st.removeAttribute('aria-hidden'); } }
  if (v === 'market' && S && window.mktView) window.mktView.render();
  if (v === 'players' && S) renderPlayers();
  if (v === 'season' && S) renderSeason();
  if (v === 'fa') renderFA();
  window.scrollTo(0, 0);
  { const c = $('content'); if (c) c.scrollTop = 0; }   // in the command center the content area scrolls, not the window
  if (v === 'match' && S) renderMarket();
}

/* the free agent whose player page is open (his full data then arrives as S.faPlayer); null when none */
export let faSel = null;
export function setFaSel(v) { faSel = v; }
/* closes the open free agent's page for the main process too (IPC faopen(null)): it stops building and sending him */
export function closeFa() { if (faSel == null) return; faSel = null; try { window.fl.faopen(null); } catch { /* no bridge (tests) */ } }

export let selGame = null;
export function setSelGame(v) { selGame = v; }

/* true while the Matchup page shows a matchup that is not my own team's (or no team is mine yet): wording must not say "you" */
export const viewingOther = d => !!(d && d.me && d.focusId != null && d.focusId !== d.myId);
