/* Shared mutable state: the latest snapshot, the current view and the selections. Other modules read these live bindings and change them through the setters. */

import { $ } from './core.js';
import { renderMarket } from './markets.js';
import { renderPlayers } from './players.js';
import { renderSeason } from './season.js';

export let S = null;
export function setS(v) { S = v; }

export let view = 'match', selPlayer = null;
export function setSelPlayer(v) { selPlayer = v; }

export function setView(v) { view = v; $('vMatch').classList.toggle('hid', v !== 'match'); $('vPlayers').classList.toggle('hid', v !== 'players'); $('vSeason').classList.toggle('hid', v !== 'season'); const vm = $('vMarket'), nm = $('nMarket'); if (vm) vm.classList.toggle('hid', v !== 'market'); if (nm) nm.classList.toggle('on', v === 'market'); if (v === 'market' && S && window.mktView) window.mktView.render(); $('nMatch').classList.toggle('on', v === 'match'); $('nPlayers').classList.toggle('on', v === 'players'); $('nSeason').classList.toggle('on', v === 'season'); if (v === 'players' && S) renderPlayers(); if (v === 'season' && S) renderSeason(); window.scrollTo(0, 0); if (v === 'match' && S) renderMarket(); }

export let selGame = null;
export function setSelGame(v) { selGame = v; }

/* true while the Matchup page shows a matchup that is not my own team's (or no team is mine yet): wording must not say "you" */
export const viewingOther = d => !!(d && d.me && d.focusId != null && d.focusId !== d.myId);
