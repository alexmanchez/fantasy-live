/* Shared mutable state: the latest snapshot, the current view and the selections. Other modules read these live bindings and change them through the setters. */

import { $ } from './core.js';
import { renderMarket } from './markets.js';
import { renderPlayers } from './players.js';
import { renderSeason } from './season.js';
import { renderFA } from './freeagents.js';

export let S = null;
export function setS(v) { S = v; }

export let view = 'match', selPlayer = null;
export function setSelPlayer(v) { selPlayer = v; }

const TABS = [['match', 'nMatch', 'vMatch'], ['players', 'nPlayers', 'vPlayers'], ['market', 'nMarket', 'vMarket'], ['fa', 'nFA', 'vFA'], ['season', 'nSeason', 'vSeason']];
export function setView(v) {
  view = v;
  for (const [k, n, b] of TABS) { const nb = $(n), vb = $(b); if (vb) vb.classList.toggle('hid', v !== k); if (nb) { nb.classList.toggle('on', v === k); nb.setAttribute('aria-selected', v === k ? 'true' : 'false'); } }
  if (v === 'market' && S && window.mktView) window.mktView.render();
  if (v === 'players' && S) renderPlayers();
  if (v === 'season' && S) renderSeason();
  if (v === 'fa') renderFA();
  window.scrollTo(0, 0);
  if (v === 'match' && S) renderMarket();
}

/* the free agent whose player page is open (his full data then arrives as S.faPlayer); null when none */
export let faSel = null;
export function setFaSel(v) { faSel = v; }

export let selGame = null;
export function setSelGame(v) { selGame = v; }

/* true while the Matchup page shows a matchup that is not my own team's (or no team is mine yet): wording must not say "you" */
export const viewingOther = d => !!(d && d.me && d.focusId != null && d.focusId !== d.myId);
