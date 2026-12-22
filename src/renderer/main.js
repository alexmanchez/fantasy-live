/* Fantasy Live renderer entry: wires the snapshot feed, the top bar and the document-level listeners, then starts the feature modules. */

import './gcengine.js';
import { $, logOnce } from './core.js';
import { S, setS, setSelPlayer, setView, setSelGame } from './state.js';
import { render, focusTeam, initMatchup } from './matchup.js';
import { initFieldTip, initGames } from './games.js';
import { initGamecast } from './gamecast.js';
import { recordLive, renderMarket, openMarket } from './markets.js';
import { checkCelebrations } from './celebrations.js';
import { initLayout } from './layout.js';
import { openSettings, initTheme } from './settings.js';
import { initOnboarding, refreshLive } from './onboarding.js';
import { initMktView } from './mktview.js';
import { initFreeAgents } from './freeagents.js';
import { renderStatus, initStatus, noteArrival } from './status.js';
import { closeDialog } from './dialog.js';
import { initA11y } from './a11y.js';
import { initMotion } from './motion.js';
import { initCouch } from './couch.js';
import { openCompare, suggestedPair } from './startsit.js';

// a team logo that fails to load becomes its initials; any other broken image is hidden
document.addEventListener('error', e => {
  const im = e.target; if (!im || im.tagName !== 'IMG') return;
  if (im.dataset.ini) { const sp = document.createElement('span'); sp.className = im.dataset.cls || 'ini'; sp.setAttribute('aria-hidden', 'true'); sp.textContent = im.dataset.ini; im.replaceWith(sp); return; }
  im.style.visibility = 'hidden';
}, true);

/* A snapshot is only re-rendered when something a widget shows has changed: the counters and timestamps that change on every
   tick (seq, buildMs, t, per-source lastOk) are not part of the key. Time-dependent labels refresh from the 1 s timer below.
   The one exception is how old Kalshi's live feed is: it is in the key as fresh or not, so the KALSHI LIVE tag goes the moment it passes 20 s. */
const keyOf = d => JSON.stringify({ ...d, seq: 0, buildMs: 0, t: 0, kfresh: (Array.isArray(d.games) ? d.games : []).map(g => { const K = g && g.klive, ts = K && (K.upd != null ? K.upd : K.lastTs); return Number.isFinite(ts) && d.t - ts <= 20000 ? 1 : 0; }).join(''), sources: d.sources && Object.fromEntries(Object.entries(d.sources).map(([k, s]) => [k, s && { ok: s.ok, backoff: s.backoff, err: s.err }])) });
let lastKey = '', lastSeq = null, lastRender = 0;
function paint(k) {
  try { recordLive(S); } catch (e) { logOnce('recordLive', e); }
  const ok = render();
  lastRender = Date.now();
  if (ok) lastKey = k;
  try { checkCelebrations(); } catch (e) { logOnce('celebrations', e); }
}
// The main process sends each snapshot as one JSON string (parsing it here is about five times cheaper than the structured copy an
// object gets on its way through the preload bridge); the QA and smoke harnesses send plain objects, which are taken as they are.
// seq only goes up within one run of the app, so a slightly lower one is a late duplicate and is dropped; a much lower one is a new
// sequence (the main process or a test harness started over) and is shown.
const SEQ_LATE = 5;
window.fl.onData(d => {
  if (typeof d === 'string') { try { d = JSON.parse(d); } catch (e) { logOnce('snapshot', e); return; } }
  if (!d || typeof d !== 'object') return;
  if (d.seq != null && lastSeq != null && d.seq < lastSeq && lastSeq - d.seq <= SEQ_LATE) return;
  if (d.seq != null) lastSeq = d.seq;
  noteArrival(); setS(d);
  try { renderStatus(); } catch (e) { logOnce('status', e); }
  const k = keyOf(d);
  if (k !== lastKey) paint(k);
});
initMotion();
$('bLogin').onclick = () => window.fl.login();
$('bFs').onclick = () => window.fl.fullscreen();
if (/Mac/.test(navigator.platform || '')) $('bFs').title = 'Full screen (Control-Command-F)';
initTheme();
$('bSet').onclick = () => openSettings();
$('nMatch').onclick = () => setView('match');
$('nPlayers').onclick = () => { setSelPlayer(null); setView('players'); };
$('nSeason').onclick = () => setView('season');
$('nMarket').onclick = () => setView('market');
$('nFA').onclick = () => setView('fa');
// start / sit compare (startsit.js): the Lineups card's button, the lineup alerts' suggested swap as the first pair
document.addEventListener('click', e => { if (e.target.closest && e.target.closest('#tCmp')) openCompare(suggestedPair(S)); });
document.addEventListener('click', e => {
  const mu = e.target.closest('[data-mu]'); if (mu) { focusTeam(Number(mu.dataset.mu)); return; }
  const ext = e.target.closest('[data-ext]'); if (ext) { e.stopPropagation(); window.fl.open(ext.dataset.ext); return; }
  const tk = e.target.closest('[data-tk]'); if (tk) { e.stopPropagation(); openMarket(tk.dataset.tk, tk.dataset.lbl || ''); return; }
  const mk = e.target.closest('[data-mkp]'); if (mk) { e.stopPropagation(); if (window.mktView) window.mktView.select(Number(mk.dataset.mkp)); closeDialog(false); setView('market'); return; }
  const t = e.target.closest('[data-pid]'); if (t) { setSelPlayer(Number(t.dataset.pid)); closeDialog(false); setView('players'); return; }
  const g = e.target.closest('[data-gid]'); if (g && !e.target.closest('#market') && !e.target.closest('.gcast')) { setSelGame(g.dataset.gid); setView('match'); renderMarket(); setTimeout(() => $('market').scrollIntoView({ behavior: 'smooth', block: 'start' }), 30); }
}, true);
window.addEventListener('resize', () => { S && renderMarket(); setHeaderH(); });
// the sticky section nav sits under the header: tell the stylesheet how tall the header is
const setHeaderH = () => document.documentElement.style.setProperty('--hh', document.querySelector('.top').offsetHeight + 'px');
setHeaderH();
// Once a second, without a render: source status and the "Not updating" state, and the start-up messages (no age label ticks).
// Once a minute a full render also runs, for labels that depend on the clock (kickoff phases, "WARMING UP" and so on).
setInterval(() => {
  try { renderStatus(); if (!S || !S.me) refreshLive(); } catch (e) { logOnce('timer', e); }
  if (S && Date.now() - lastRender > 60000) paint(lastKey);
}, 1000);

initA11y();
initOnboarding();
initFieldTip();
initGames();
initGamecast();
initLayout();
initMktView();
initFreeAgents();
initMatchup();
initStatus();
initCouch();
