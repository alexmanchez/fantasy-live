/* Source-status indicator in the header: four dots (ESPN, NFL, Kalshi, Polymarket; a name only beside a source that is failing), a popover with plain-English detail, and the "Not updating" state when snapshots stop arriving.
   It says what state each source is in, never how old its data is: the app reconnects by itself. */

import { setH, $, esc } from './core.js';
import { S } from './state.js';

const SRC = [
  ['espn', 'ESPN', 'ESPN Fantasy (your league: scores and lineups)'],
  ['nfl', 'NFL', 'ESPN scoreboard (NFL games and plays)'],
  ['kalshi', 'Kalshi', 'Kalshi (game and player prices)'],
  ['pm', 'Polymarket', 'Polymarket (game prices)']
];
const NODATA_MS = 15000;
let open = false, lastArrival = Date.now();

export const noteArrival = () => { lastArrival = Date.now(); };

// The renderer never second-guesses main's source health (RG-05): no age test of its own (Polymarket, props and the slow loops refresh
// less often than every 30 s). Main's ok already applies the "sustained" rule; backoff is the one short pause it reports. A source that has
// not answered yet and is not failing (at start, or Polymarket with no game to price) is neutral, not "slow".
function stateOf(s) {
  if (!s || s.ok === false) return 'bad';
  if (s.backoff) return 'warn';
  return s.lastOk == null ? 'idle' : 'ok';
}
// One short sentence of state per source: main sets ok to false only after a sustained failure (SNAPSHOT CONTRACT, sources).
function detail(s, st) {
  if (!s) return 'Connecting';
  if (st === 'bad') return `Reconnecting. ${String(s.err || 'Not responding').replace(/[.\s]+$/, '')}.`;
  if (s.backoff) return 'Paused for a moment because the service asked us to slow down.';
  if (st === 'idle') return 'No answer yet';
  return 'Up to date';
}

export function renderStatus() {
  const el = $('srcStatus'); if (!el) return;
  const silent = Date.now() - lastArrival, noData = S && silent > NODATA_MS;
  const upd = $('upd');
  if (upd) { setH(upd, noData ? 'Not updating' : ''); upd.title = noData ? 'The app has stopped receiving data. It keeps trying by itself.' : ''; upd.classList.toggle('upd-bad', !!noData); }
  const src = S && S.sources;
  if (!src) { setH(el, ''); return; }
  const rows = SRC.map(([k, lbl, long]) => { const s = src[k], st = stateOf(s); return { k, lbl, long, s, st, d: detail(s, st) }; });
  const worst = rows.some(r => r.st === 'bad') ? 'bad' : rows.some(r => r.st === 'warn') ? 'warn' : 'ok';
  setH(el, `<button class="srcs ${worst}" id="srcBtn" aria-expanded="${open}" aria-controls="srcPop" aria-label="Data sources: ${worst === 'ok' ? 'all up to date' : worst === 'warn' ? 'some are slow' : 'some are reconnecting'}. Click for details.">${rows.map(r => `<span class="sd ${r.st}" title="${esc(r.lbl)}: ${esc(r.d)}"><i></i>${r.st === 'bad' ? `<span class="sdl">${esc(r.lbl)} reconnecting</span>` : ''}</span>`).join('')}</button>`
    + (open ? `<div class="srcpop" id="srcPop" role="dialog" aria-label="Data sources"><div class="srcpop-h">Data sources</div>${rows.map(r => `<div class="srcrow"><span class="sd ${r.st}"><i></i></span><div><b>${esc(r.long)}</b><div class="sm ${r.st === 'bad' ? 'dn' : 'mut'}">${esc(r.d)}</div></div></div>`).join('')}</div>` : ''));
}

export function initStatus() {
  document.addEventListener('click', e => {
    const btn = e.target.closest('#srcBtn');
    if (btn) { open = !open; renderStatus(); return; }
    if (open && !e.target.closest('#srcPop')) { open = false; renderStatus(); }
  });
  document.addEventListener('keydown', e => { if (open && e.key === 'Escape') { open = false; renderStatus(); const b = $('srcBtn'); if (b) b.focus(); } });
}
