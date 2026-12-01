/* Source-status indicator in the header: four dots (ESPN, NFL, Kalshi, Polymarket), a popover with plain-English detail, and the "No data" state when snapshots stop arriving. */

import { setH, $, esc } from './core.js';
import { S } from './state.js';

const SRC = [
  ['espn', 'ESPN', 'ESPN Fantasy (your league: scores and lineups)'],
  ['nfl', 'NFL', 'ESPN scoreboard (NFL games and plays)'],
  ['kalshi', 'Kalshi', 'Kalshi (game and player prices)'],
  ['pm', 'Polymarket', 'Polymarket (game prices)']
];
const STALE_MS = 30000, NODATA_MS = 15000;
let open = false, lastArrival = Date.now();

export const noteArrival = () => { lastArrival = Date.now(); };
const age = t => { const s = Math.max(0, Math.round((Date.now() - t) / 1000)); return s < 60 ? s + 's' : s < 3600 ? Math.round(s / 60) + 'm' : Math.round(s / 3600) + 'h'; };

function stateOf(s) {
  if (!s || s.ok === false) return 'bad';
  if (s.backoff || s.lastOk == null || Date.now() - s.lastOk > STALE_MS) return 'warn';
  return 'ok';
}
function detail(s, st) {
  if (!s) return 'No information yet';
  const when = s.lastOk != null ? `Last updated ${age(s.lastOk)} ago` : 'Not updated yet';
  if (st === 'bad') return `${when}. ${String(s.err || 'Not responding').replace(/[.\s]+$/, '')}.`;
  if (s.backoff) return `${when}. Paused for a moment because the service asked us to slow down.`;
  return st === 'warn' ? `${when}. Slower than usual.` : when;
}

export function renderStatus() {
  const el = $('srcStatus'); if (!el) return;
  const silent = Date.now() - lastArrival, noData = S && silent > NODATA_MS;
  const upd = $('upd');
  if (upd) { setH(upd, noData ? `No data for ${Math.round(silent / 1000)} seconds` : ''); upd.title = noData ? 'Snapshots have stopped arriving. The app keeps retrying; press F5 to force a refresh.' : ''; upd.classList.toggle('upd-bad', !!noData); }
  const src = S && S.sources;
  if (!src) { setH(el, ''); return; }
  const rows = SRC.map(([k, lbl, long]) => { const s = src[k], st = stateOf(s); return { k, lbl, long, s, st, d: detail(s, st) }; });
  const worst = rows.some(r => r.st === 'bad') ? 'bad' : rows.some(r => r.st === 'warn') ? 'warn' : 'ok';
  const word = { ok: 'Up to date', warn: 'Slow', bad: 'Not responding' };
  setH(el, `<button class="srcs ${worst}" id="srcBtn" aria-expanded="${open}" aria-controls="srcPop" aria-label="Data sources: ${worst === 'ok' ? 'all up to date' : worst === 'warn' ? 'some are slow' : 'some are not responding'}. Click for details.">${rows.map(r => `<span class="sd ${r.st}" title="${esc(r.lbl)}: ${esc(r.d)}"><i></i><span class="sdl">${r.lbl}</span></span>`).join('')}</button>`
    + (open ? `<div class="srcpop" id="srcPop" role="dialog" aria-label="Data sources"><div class="srcpop-h">Data sources</div>${rows.map(r => `<div class="srcrow"><span class="sd ${r.st}"><i></i></span><div><b>${esc(r.long)}</b><div class="sm ${r.st === 'bad' ? 'dn' : 'mut'}">${word[r.st]}. ${esc(r.d)}</div></div></div>`).join('')}</div>` : ''));
}

export function initStatus() {
  document.addEventListener('click', e => {
    const btn = e.target.closest('#srcBtn');
    if (btn) { open = !open; renderStatus(); return; }
    if (open && !e.target.closest('#srcPop')) { open = false; renderStatus(); }
  });
  document.addEventListener('keydown', e => { if (open && e.key === 'Escape') { open = false; renderStatus(); const b = $('srcBtn'); if (b) b.focus(); } });
}
