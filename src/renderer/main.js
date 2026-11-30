/* Fantasy Live renderer entry: wires the snapshot feed, the top bar and the document-level listeners, then starts the feature modules in the original script order. */

import './gcengine.js';
import { setH, $ } from './core.js';
import { S, setS, setSelPlayer, setView, setSelGame } from './state.js';
import { render, setOpenMu, focusTeam } from './matchup.js';
import { initFieldTip } from './games.js';
import { initGamecast } from './gamecast.js';
import { recordLive, renderMarket, openMarket } from './markets.js';
import { checkCelebrations } from './celebrations.js';
import { initLayout } from './layout.js';
import { openSettings, initTheme } from './settings.js';
import { initOnboarding, refreshLive } from './onboarding.js';
import { initMktView } from './mktview.js';

document.addEventListener('error', e => { if (e.target && e.target.tagName === 'IMG') e.target.style.visibility = 'hidden'; }, true);
let lastKey = '', lastSeq = null;
window.fl.onData(d => { if (d.seq != null && lastSeq != null && d.seq < lastSeq) return; if (d.seq != null) lastSeq = d.seq; const k = JSON.stringify({ ...d, t: 0 }); setS(d); if (k === lastKey) return; lastKey = k; recordLive(d); render(); try { checkCelebrations(); } catch {} });
$('bLogin').onclick = () => window.fl.login();
$('bFs').onclick = () => window.fl.fullscreen();
initTheme();
$('bSet').onclick = () => openSettings();
$('nMatch').onclick = () => setView('match');
$('nPlayers').onclick = () => { setSelPlayer(null); setView('players'); };
$('nSeason').onclick = () => setView('season');
if ($('nMarket')) $('nMarket').onclick = () => setView('market');
document.addEventListener('click', e => {
  const mu = e.target.closest('[data-mu]'); if (mu) { focusTeam(Number(mu.dataset.mu)); return; }
  const tk = e.target.closest('[data-tk]'); if (tk) { e.stopPropagation(); openMarket(tk.dataset.tk, tk.dataset.lbl || ''); return; }
  const mk = e.target.closest('[data-mkp]'); if (mk) { e.stopPropagation(); if (window.mktView) window.mktView.select(Number(mk.dataset.mkp)); setOpenMu(null); $('modal').classList.add('hid'); setH($('modal'), ''); setView('market'); return; }
  const t = e.target.closest('[data-pid]'); if (t) { setSelPlayer(Number(t.dataset.pid)); setOpenMu(null); $('modal').classList.add('hid'); setH($('modal'), ''); setView('players'); return; }
  const g = e.target.closest('[data-gid]'); if (g && !e.target.closest('#market') && !e.target.closest('.gcast')) { setSelGame(g.dataset.gid); setView('match'); renderMarket(); setTimeout(() => $('market').scrollIntoView({ behavior: 'smooth', block: 'start' }), 30); }
}, true);
window.addEventListener('resize', () => S && renderMarket());
// No "updated Xs ago" timer: the app just stays live. Only say something if snapshots stop arriving (F5 still forces a refresh).
setInterval(() => { const stale = S && Date.now() - S.t > 15000, el = $('upd'); el.textContent = stale ? 'Reconnecting…' : ''; refreshLive(); el.title = stale ? 'No fresh data for ' + Math.round((Date.now() - S.t) / 1000) + ' seconds. The app keeps retrying; press F5 to force a refresh.' : ''; }, 1000);

initOnboarding();
initFieldTip();
initGamecast();
initLayout();
initMktView();
