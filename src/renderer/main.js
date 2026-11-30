/* Fantasy Live renderer entry: wires the snapshot feed, the top bar and the document-level listeners, then starts the feature modules in the original script order. */

import './gcengine.js';
import { setH, $, logOnce } from './core.js';
import { S, setS, setSelPlayer, setView, setSelGame } from './state.js';
import { render, focusTeam, initMatchup } from './matchup.js';
import { initFieldTip } from './games.js';
import { initGamecast } from './gamecast.js';
import { recordLive, renderMarket, openMarket } from './markets.js';
import { checkCelebrations } from './celebrations.js';
import { initLayout } from './layout.js';
import { openSettings, initTheme } from './settings.js';
import { initOnboarding, refreshLive } from './onboarding.js';
import { initMktView } from './mktview.js';
import { renderStatus, initStatus, noteArrival } from './status.js';
import { refreshAgeLabels } from './feed.js';

document.addEventListener('error', e => { if (e.target && e.target.tagName === 'IMG') e.target.style.visibility = 'hidden'; }, true);

/* A snapshot is only re-rendered when something a widget shows has changed: the counters and timestamps that change on every
   tick (seq, buildMs, t, per-source lastOk) are not part of the key. Time-dependent labels refresh from the 1 s timer below. */
const keyOf = d => JSON.stringify({ ...d, seq: 0, buildMs: 0, t: 0, sources: d.sources && Object.fromEntries(Object.entries(d.sources).map(([k, s]) => [k, s && { ok: s.ok, backoff: s.backoff, err: s.err }])) });
let lastKey = '', lastSeq = null, lastRender = 0;
function paint(k) {
  try { recordLive(S); } catch (e) { logOnce('recordLive', e); }
  const ok = render();
  lastRender = Date.now();
  if (ok) lastKey = k;
  try { checkCelebrations(); } catch (e) { logOnce('celebrations', e); }
}
window.fl.onData(d => {
  if (d.seq != null && lastSeq != null && d.seq < lastSeq) return;
  if (d.seq != null) lastSeq = d.seq;
  noteArrival(); setS(d);
  try { renderStatus(); } catch (e) { logOnce('status', e); }
  const k = keyOf(d);
  if (k !== lastKey) paint(k);
});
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
  const mk = e.target.closest('[data-mkp]'); if (mk) { e.stopPropagation(); if (window.mktView) window.mktView.select(Number(mk.dataset.mkp)); $('modal').classList.add('hid'); setH($('modal'), ''); setView('market'); return; }
  const t = e.target.closest('[data-pid]'); if (t) { setSelPlayer(Number(t.dataset.pid)); $('modal').classList.add('hid'); setH($('modal'), ''); setView('players'); return; }
  const g = e.target.closest('[data-gid]'); if (g && !e.target.closest('#market') && !e.target.closest('.gcast')) { setSelGame(g.dataset.gid); setView('match'); renderMarket(); setTimeout(() => $('market').scrollIntoView({ behavior: 'smooth', block: 'start' }), 30); }
}, true);
window.addEventListener('resize', () => S && renderMarket());
// Once a second, without a render: source status and "No data for N seconds", relative-time labels, and the onboarding/stale messages that count seconds.
// Once a minute a full render also runs, for labels that depend on the clock (kickoff phases, "WARMING UP" and so on).
setInterval(() => {
  try { renderStatus(); if (!S || !S.me || S.stale) refreshLive(); refreshAgeLabels(); } catch (e) { logOnce('timer', e); }
  if (S && Date.now() - lastRender > 60000) paint(lastKey);
}, 1000);

initOnboarding();
initFieldTip();
initGamecast();
initLayout();
initMktView();
initMatchup();
initStatus();
