/* Sidebar game cards, the small SVG field, field position (spot), Kalshi live-data helpers and the Around the NFL list. */

import { consensus } from './gameday.js';
import { setH, $, esc, f1, BALL, half, sgn, ORD, RB, pct, isDelayed, pausedH, clockQ } from './core.js';
import { gameWxH, roofTxt } from './wx.js';
import { S, viewingOther, selGame, view } from './state.js';
import { gcField } from './gamecast.js';
import { DRAG, gameOrder } from './layout.js';
import { GC } from './gcengine.js';
import { driveHasBall, endWord } from './gcplay.js';
import { fairOf, chanceH, chgH } from './markets.js';
import { termH } from './pop.js';

export function spot(g) {
  const K = g.klive;
  if (K && K.pos != null && K.possHome != null) {
    const dir = K.possHome ? -1 : 1;
    const gain = K.goal ? (dir > 0 ? 100 : 0) : K.yfd ? Math.min(100, Math.max(0, K.pos + dir * K.yfd)) : null;
    return { pos: K.pos, dir, gain, possHome: K.possHome, possAway: !K.possHome };
  }
  const s = g.sit || {};
  const m = /([A-Z]{2,3})\s+(\d{1,2})/.exec(s.possText || '') || /at ([A-Z]{2,3}) (\d{1,2})/.exec(s.dd || '');
  let pos = null;
  if (m) { const n = Number(m[2]); pos = m[1] === g.away.ab ? n : m[1] === g.home.ab ? 100 - n : null; }
  else if (/\b50\b/.test(s.possText || s.dd || '')) pos = 50;
  // neither source gives a ball position: use where the last play of the current drive ended
  const D = g.drive, lp = D && D.plays && D.plays.length ? D.plays[D.plays.length - 1] : null;
  let fromDrive = false;
  if (pos == null && lp) { const e = lp.e != null ? lp.e : lp.s; if (typeof e === 'number' && isFinite(e)) { pos = e; fromDrive = true; } }
  if (pos == null) return null;
  const hasPoss = String(s.poss) === String(g.home.id) || String(s.poss) === String(g.away.id);
  // GC-07: ESPN sends no possession right after a kickoff; the live drive may still say who has the ball (gcplay.js driveHasBall)
  const byDrive = fromDrive || driveHasBall(D, pos);
  const possHome = hasPoss ? String(s.poss) === String(g.home.id) : byDrive && D.away === false, possAway = hasPoss ? String(s.poss) === String(g.away.id) : byDrive && D.away === true;
  const dir = possHome ? -1 : possAway ? 1 : 0;
  let gain = null;
  if (dir && s.dist > 0) gain = /goal/i.test(s.dd || '') ? (dir > 0 ? 100 : 0) : Math.min(100, Math.max(0, pos + dir * s.dist));
  return { pos, dir, gain, possHome, possAway };
}

export function field(g) {
  const W = 360, H = 84, ez = 28, fw = W - 2 * ez, X = y => ez + fw * y / 100;
  let s = `<svg class="field" viewBox="0 0 ${W} ${H}">`;
  for (let i = 0; i < 10; i++) s += `<rect x="${X(i * 10)}" y="0" width="${fw / 10}" height="${H}" fill="${i % 2 ? '#1d5f35' : '#216a3b'}"/>`;
  s += `<rect x="0" y="0" width="${ez}" height="${H}" fill="${esc(g.away.color)}"/><rect x="${W - ez}" y="0" width="${ez}" height="${H}" fill="${esc(g.home.color)}"/>`;
  s += `<text transform="translate(${ez / 2 + 4},${H / 2}) rotate(-90)" text-anchor="middle" font-size="12" font-weight="800" fill="rgba(255,255,255,.85)" letter-spacing="2">${esc(g.away.ab)}</text>`;
  s += `<text transform="translate(${W - ez / 2 - 4},${H / 2}) rotate(90)" text-anchor="middle" font-size="12" font-weight="800" fill="rgba(255,255,255,.85)" letter-spacing="2">${esc(g.home.ab)}</text>`;
  for (let y = 0; y <= 100; y += 10) s += `<line x1="${X(y)}" x2="${X(y)}" y1="0" y2="${H}" stroke="rgba(255,255,255,${y === 50 ? .55 : .3})" stroke-width="${y % 50 === 0 ? 1.4 : .8}"/>`;
  for (let y = 5; y < 100; y += 10) for (const yy of [8, H - 8]) s += `<line x1="${X(y)}" x2="${X(y)}" y1="${yy - 2}" y2="${yy + 2}" stroke="rgba(255,255,255,.25)"/>`;
  for (let y = 10; y < 100; y += 10) s += `<text x="${X(y)}" y="${H - 14}" text-anchor="middle" font-size="8" fill="rgba(255,255,255,.35)" font-weight="700">${y > 50 ? 100 - y : y}</text>`;
  if (g.state === 'in') {
    const sp = spot(g);
    if (sp) {
      const rz = liveDown(g.sit && g.sit.down) && sp.dir && (sp.dir > 0 ? sp.pos >= 80 : sp.pos <= 20);   // GC-02: no red zone without a down in play
      if (rz) {
        const x0 = sp.dir > 0 ? X(80) : X(0), x1 = sp.dir > 0 ? X(100) : X(20);
        const ezx = sp.dir > 0 ? W - ez : 0;
        s += `<defs><linearGradient id="rzg${esc(g.id)}" x1="${sp.dir > 0 ? 0 : 1}" x2="${sp.dir > 0 ? 1 : 0}" y1="0" y2="0"><stop offset="0" stop-color="#ff2d2d" stop-opacity=".08"/><stop offset="1" stop-color="#ff2d2d" stop-opacity=".55"/></linearGradient></defs>`;
        s += `<rect class="rzpulse" x="${x0}" y="0" width="${x1 - x0}" height="${H}" fill="url(#rzg${esc(g.id)})"/>`;
        s += `<rect class="rzpulse" x="${ezx + 1}" y="1" width="${ez - 2}" height="${H - 2}" fill="none" stroke="#ff2d2d" stroke-width="2.5"/>`;
        s += `<text x="${(x0 + x1) / 2}" y="13" text-anchor="middle" font-size="8.5" font-weight="800" letter-spacing="1.5" fill="#ffd0d0">RED ZONE</text>`;
      }
      const D = g.drive;
      if (D && D.plays && D.plays.length && D.live) {
        const tcol = D.away ? g.away.color : g.home.color;
        const n = D.plays.length, top = 18, bot = H - 22, lane = Math.min(5.2, (bot - top) / n), th = Math.max(2.2, lane * 0.72);
        if (D.start != null) s += `<line x1="${X(D.start)}" x2="${X(D.start)}" y1="${top - 4}" y2="${top + n * lane + 2}" stroke="#fff" stroke-width="1.2" stroke-dasharray="2 2" opacity=".8"/>`;
        D.plays.forEach((pl, i) => {
          const y = top + i * lane, a0 = X(pl.s), a1 = X(pl.e ?? pl.s), w = Math.abs(a1 - a0);
          const neg = pl.y < 0, zero = Math.abs(pl.s - (pl.e ?? pl.s)) < 0.5;
          const fill = pl.sc ? '#f5c542' : neg ? '#ff4d4d' : zero ? 'rgba(255,255,255,.55)' : esc(tcol);
          const tip = esc(`${pl.dd ? pl.dd + ' — ' : ''}${pl.t}`);
          s += zero ? `<circle class="pl" data-tip="${tip}" cx="${a0}" cy="${y + th / 2}" r="${th / 1.6}" fill="${fill}" stroke="#fff" stroke-width=".5"/>`
            : `<rect class="pl" data-tip="${tip}" x="${Math.min(a0, a1)}" y="${y}" width="${Math.max(1.5, w)}" height="${th}" rx="${th / 2}" fill="${fill}" stroke="#fff" stroke-width=".6"/>`;
        });
        const tot = D.start != null ? Math.round((sp.pos - D.start) * sp.dir) : null;
        const lbl = `${tot != null ? (tot >= 0 ? '+' : '') + tot + ' yd drive · ' : ''}${esc((D.desc || '').split(',')[0])}`;
        s += `<rect x="${W / 2 - 64}" y="${H - 20}" width="128" height="12" rx="6" fill="rgba(0,0,0,.6)"/><text x="${W / 2}" y="${H - 11}" text-anchor="middle" font-size="8.5" font-weight="700" fill="#fff">${lbl}</text>`;
      } else if (!D) {
      const dm = /([A-Z]{2,3})\s+(\d{1,2})/.exec(g.sit.driveStart || '');
      let ds = null; if (dm) { const n = Number(dm[2]); ds = dm[1] === g.away.ab ? n : dm[1] === g.home.ab ? 100 - n : null; } else if (/\b50\b/.test(g.sit.driveStart || '')) ds = 50;
      if (ds != null && sp.dir && Math.abs(ds - sp.pos) <= 100) {
        const tcol = sp.dir > 0 ? g.away.color : g.home.color;
        const a0 = X(ds), a1 = X(sp.pos), yb = H / 2 + 14;
        s += `<line x1="${a0}" x2="${a0}" y1="${yb - 7}" y2="${yb + 7}" stroke="#fff" stroke-width="1.5" opacity=".8"/>`;
        s += `<rect x="${Math.min(a0, a1)}" y="${yb - 3.5}" width="${Math.max(1, Math.abs(a1 - a0))}" height="7" rx="3.5" fill="${esc(tcol)}" stroke="#fff" stroke-width=".8" opacity=".95"/>`;
        const yds = Math.round((sp.pos - ds) * sp.dir);
        s += `<rect x="${(a0 + a1) / 2 - 62}" y="${yb + 8}" width="124" height="12" rx="6" fill="rgba(0,0,0,.55)"/>`;
        s += `<text x="${(a0 + a1) / 2}" y="${yb + 17}" text-anchor="middle" font-size="8.5" font-weight="700" fill="#fff">${yds >= 0 ? '+' : ''}${yds} yd drive${g.sit.driveDesc ? ' · ' + esc(g.sit.driveDesc.split(',')[0]) : ''}</text>`;
      }
      }
      if (sp.gain != null) s += `<line x1="${X(sp.gain)}" x2="${X(sp.gain)}" y1="0" y2="${H}" stroke="#f5c542" stroke-width="2"/>`;
      s += `<line x1="${X(sp.pos)}" x2="${X(sp.pos)}" y1="0" y2="${H}" stroke="#4c8dff" stroke-width="2"/>`;
      if (sp.dir) { const ax = X(sp.pos) + sp.dir * 14; s += `<path d="M${ax},${H / 2 - 5} L${ax + sp.dir * 7},${H / 2} L${ax},${H / 2 + 5}Z" fill="rgba(255,255,255,.8)"/>`; }
      s += BALL(X(sp.pos), H / 2 - 2, 1.25);
    } else s += `<text x="${W / 2}" y="${H / 2 + 4}" text-anchor="middle" font-size="12" fill="#fff" font-weight="600">${esc(clockQ(g.detail))}</text>`;
  } else {
    s += `<rect x="${W / 2 - 70}" y="${H / 2 - 13}" width="140" height="24" rx="6" fill="rgba(0,0,0,.45)"/><text x="${W / 2}" y="${H / 2 + 3}" text-anchor="middle" font-size="12" fill="#fff" font-weight="600">${esc(g.state === 'post' ? g.detail : 'Kickoff ' + new Date(g.date).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' }))}</text>`;
  }
  return s + '</svg>';
}

// Kalshi-implied spread and total: medians of the Kalshi ladders (main.js linesCached), margin = home minus away, to half a point.
// One caption line under the win-chance rows; the full lines (implied points per team, Polymarket's own spread and total) are in the
// Markets table of the game.
function klineRows(L, live, g) {
  if (!L || (L.margin == null && L.total == null)) return '';
  const old = isDelayed(L.asOf, S && S.t, 'lines', live);
  const tip = `Median of Kalshi's spread and total markets, to half a point${old ? '; these prices have stopped updating for now' : ''}${live && L.clamped ? '; raised to the live score' : ''}. Not a posted line.`;
  const m2 = L.margin != null ? Math.round(L.margin * 2) : null;
  const sp = m2 == null ? '' : m2 === 0 ? 'Spread <b>even</b>' : `Spread <b>${esc(m2 > 0 ? g.home.ab : g.away.ab)} ${sgn(-Math.abs(L.margin))}</b>`;
  const tot = L.total != null ? `Total <b>${half(L.total)}</b>` : '';
  return `<span class="mcap mline${old ? ' stale' : ''}" style="grid-column:1/-1">${[sp, tot].filter(Boolean).join(' · ')} · ${termH('Kalshi median', tip, 'impl')}</span>`;
}
// Odds cell: a faint fill as wide as the win chance; the favorite's fill is tinted, the underdog's is neutral.
function oddsCell(p, inner, cls = '') {
  if (p == null || isNaN(p)) return `<span class="px${cls}">${inner}</span>`;
  return `<span class="px odds ${p >= .5 ? 'fav' : 'dog'}${cls}" style="--p:${Math.max(0, Math.min(100, Math.round(p * 100)))}%">${inner}</span>`;
}
// Timeouts left for one team: filled dot = still available, hollow = used.
export const toPips = n => { n = Math.max(0, Math.min(3, n)); return `${'●'.repeat(n)}<span class="dim">${'○'.repeat(3 - n)}</span>`; };
function toDots(ab, n) { return n == null ? '' : `<span class="to1"><b>${esc(ab)}</b> ${toPips(n)}</span>`; }
function kpx(side) {
  if (!side || fairOf(side).p == null) return '<span class="mut">–</span>';
  return `<span>${chanceH(side)}</span>${chgH(side, { sfx: 1 })}`;
}
const pmSide = (pm, sd) => (pm && pm.fair && pm.fair[sd]) || { p: pm ? pm[sd] : null };

const fin = x => typeof x === 'number' && isFinite(x);
const clkSec = c => { const m = /^(\d+):(\d\d)$/.exec(String(c || '')); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
// Down and distance as "3&2" from ESPN's text ("3rd & 2 at KC 25"); '' when it has none.
const ddOf = t => { const m = /(\d)(?:st|nd|rd|th)\s*&\s*(\d+|goal)/i.exec(String(t || '')); return m ? m[1] + '&' + m[2].toLowerCase() : ''; };
// When each source's score and down-and-distance last changed, per game (snapshot time): the source that changed last is the newer one.
const seen = {};
function track(g, K) {
  const e = `${g.away.score}-${g.home.score}|${ddOf(g.sit && g.sit.dd)}`, k = `${K.away}-${K.home}|${K.down ? K.down + '&' + (K.goal ? 'goal' : K.yfd) : ''}`;
  const s = seen[g.id] || (seen[g.id] = { e, te: S.t, k, tk: S.t });
  if (s.e !== e) { s.e = e; s.te = S.t; }
  if (s.k !== k) { s.k = k; s.tk = S.t; }
  return s;
}
// Kalshi's live feed, but only when it is fresh (updated within 20 s of this snapshot), not behind ESPN's game clock and not older than ESPN's
// own numbers: never a lower score total than ESPN's, ESPN's down and distance at an equal clock (also when Kalshi has none there),
// and otherwise whichever source changed last.
function freshK(g) {
  const K = g.klive;
  if (!K || K.away == null || K.home == null || g.state !== 'in' || !S) return null;
  const s = fin(S.t) ? track(g, K) : null;
  const ts = K.upd != null ? K.upd : K.lastTs;
  if (!fin(ts) || !fin(S.t) || S.t - ts > 20000) return null;
  const kc = clkSec(K.clock), sameClk = fin(g.period) && fin(K.quarter) && K.quarter === g.period && fin(g.clockSec) && kc != null && kc === g.clockSec;
  if (fin(g.period) && fin(K.quarter)) {
    if (K.quarter < g.period) return null;
    if (K.quarter === g.period && fin(g.clockSec) && kc != null && kc > g.clockSec) return null;
  }
  const ea = Number(g.away.score), eh = Number(g.home.score);
  if (fin(ea) && fin(eh) && K.away + K.home < ea + eh) return null;
  const ed = ddOf(g.sit && g.sit.dd), kd = K.down ? K.down + '&' + (K.goal ? 'goal' : K.yfd) : '';
  const ddDiff = !!ed && !!kd && ed !== kd;
  if (sameClk && ddDiff) return null;
  // Kalshi blanks its situation during a stoppage (timeout, end of a quarter) while ESPN still has the down: at the same clock and score
  // that down is current, so the card is ESPN's. After a score the two differ in score or ESPN has no down either, so this never applies.
  if (sameClk && ed && !kd && K.away === ea && K.home === eh) return null;
  if (s && (K.away !== ea || K.home !== eh || ddDiff) && s.te >= s.tk) return null;
  return K;
}
export function kl(g) {
  const K = freshK(g); if (!K) return null;
  const q = K.quarter > 4 ? 'OT' : ORD(K.quarter || 1);
  const dd = K.down ? `${ORD(K.down)} & ${K.goal ? 'Goal' : K.yfd}` + (K.pos != null ? ` at ${K.pos === 50 ? '50' : K.pos < 50 ? g.away.ab + ' ' + K.pos : g.home.ab + ' ' + (100 - K.pos)}` : '') : '';
  return { ...K, detail: `${K.clock} - ${q}`, dd };
}
// Inside the 20 of the goal the offense attacks (the ball spot and direction come from one source).
const redAt = sp => !!sp && !!sp.dir && (sp.dir > 0 ? sp.pos >= 80 : sp.pos <= 20);
// GC-02: a red zone needs a down in play (1 to 4). After a touchdown both sources keep the try's spot (Kalshi with down null, ESPN with
// down -1 and isRedZone still set) until the kickoff: that is no red zone, and naming the scoring team there was wrong.
const liveDown = d => Number.isInteger(d) && d >= 1 && d <= 4;
// One source per game per snapshot for everything that describes the moment: score, clock, down and distance, possession and red zone.
// Kalshi's live feed when it is fresh (kl): then nothing of ESPN's situation is mixed in, so a down Kalshi does not have yet (right after
// a score) is shown as no down, never as ESPN's old one. Otherwise ESPN's own values and no Kalshi live data. `src` says which.
// The red zone is derived from the ball spot of that source; ESPN's own flag only counts when ESPN gives no spot or direction to check it.
const mgC = new WeakMap();
export function mg(g0) {
  if (mgC.has(g0)) return mgC.get(g0);
  let g = g0;
  if (g0.state === 'in') {
    const K = kl(g0);
    if (K) {
      const poss = K.possHome == null ? null : K.possHome ? g0.home.id : g0.away.id;
      g = { ...g0, src: 'kalshi', detail: g0.half ? g0.detail : K.detail, away: { ...g0.away, score: K.away }, home: { ...g0.home, score: K.home },
        sit: { ...g0.sit, dd: K.dd, sdd: '', poss, possText: '', down: K.down || null, dist: K.goal ? null : K.yfd || null, red: false, last: K.last || g0.sit.last } };
      g.sit.red = liveDown(K.down) && redAt(spot(g));
    } else {
      g = { ...g0, src: 'espn', klive: null, sit: { ...g0.sit } };
      const sp = spot(g);
      g.sit.red = liveDown(g0.sit.down) && (sp && sp.dir ? redAt(sp) : !!g0.sit.red && (!sp || sp.pos <= 20 || sp.pos >= 80));
    }
  } else if (g0.klive) g = { ...g0, klive: null };
  mgC.set(g0, g);
  return g;
}
// my players in one game, as chips: mine solid, the opponent's dashed (shape, not only colour)
function playerChips(bg) {
  if (!bg) return '';
  const chip = (p, op) => `<span class="pc${op ? ' op' : ''}" title="${op ? 'Opponent: ' : ''}${esc(p.n)}">${esc(p.n)} <b>${f1(p.act)}</b>${p.rem > .2 ? ` <span class="mut">→${f1(p.live)}</span>` : ''}</span>`;
  const h = [...bg.me.map(p => chip(p, false)), ...bg.op.map(p => chip(p, true))].join('');
  return h ? `<div class="chips">${h}</div>` : '';
}
// the Kalshi / Polymarket / ESPN win-chance rows and the implied lines
function marketRows(g, live) {
  const k = g.kalshi, pm = g.pm, ew = g.espnHomeWP, now = S && S.t;
  // a venue that has stopped refreshing is dimmed and tagged "delayed": an old price must not look live
  const kOld = isDelayed(k && k.asOf, now, 'kalshi', live), pOld = isDelayed(pm && pm.asOf, now, 'pm', live), kS = kOld ? ' stl' : '', pS = pOld ? ' stl' : '';
  // one headline number from the two markets when both are live two-sided books (gameday.js consensus); each venue keeps its own row
  const cons = consensus(k && k.away && fairOf(k.away), pmSide(pm, 'away'), kOld, pOld);
  // one quiet tag for the whole card when a venue (or Kalshi's spread and total) has stopped refreshing; the numbers are dimmed (C2)
  const lOld = !!(k && k.lines && (k.lines.margin != null || k.lines.total != null)) && isDelayed(k.lines.asOf, now, 'lines', live);
  const paused = pausedH([(kOld || lOld) && k ? 'Kalshi' : '', pOld && pm ? 'Polymarket' : '']);
  return `<div class="mk">
      <span></span><span class="mut sm">${esc(g.away.ab)}</span><span class="mut sm">${esc(g.home.ab)}</span>
      ${cons ? `${termH('Markets', `The average of Kalshi's and Polymarket's fair prices. Shown only while both are live two-sided books; they are ${Math.round(cons.gap * 100)} ${Math.round(cons.gap * 100) === 1 ? 'point' : 'points'} apart now.`, 'src cns')}${oddsCell(cons.p, `<b>${pct(cons.p)}</b>`, ' cns')}${oddsCell(1 - cons.p, `<b>${pct(1 - cons.p)}</b>`, ' cns')}` : ''}
      <span class="src${kS}" title="Kalshi fair price (bid/ask midpoint); arrow = change vs 24h ago">Kalshi</span>${oddsCell(fairOf(k && k.away).p, kpx(k && k.away), kS)}${oddsCell(fairOf(k && k.home).p, kpx(k && k.home), kS)}
      <span class="src${pS}" title="Polymarket fair price">Polymarket</span>${oddsCell(pmSide(pm, 'away').p, `<span>${chanceH(pmSide(pm, 'away'))}</span>`, pS)}${oddsCell(pmSide(pm, 'home').p, `<span>${chanceH(pmSide(pm, 'home'))}</span>`, pS)}
      ${ew != null ? `<span class="src">ESPN</span>${oddsCell(1 - ew, `<b>${pct(1 - ew)}</b>`)}${oddsCell(ew, `<b>${pct(ew)}</b>`)}` : ''}
      ${klineRows(k && k.lines, live, g)}
      ${paused ? `<span class="mcap mdel" style="grid-column:1/-1">${paused}</span>` : ''}
    </div>`;
}
// A live game. dense = the compact multi-game card: score, clock, down and distance, the small field, the last play in full and my players.
function gameCard(g0, dense) {
  const d = S, K = kl(g0);
  const g = mg(g0);
  const bg = d.byGame && d.byGame[g.id];
  const live = g.state === 'in', sp = live ? spot(g) : null;
  const ballA = sp && sp.possAway ? '<span class="poss" title="Has the ball">●</span>' : '', ballH = sp && sp.possHome ? '<span class="poss" title="Has the ball">●</span>' : '';
  const net = bg ? bg.net : 0, sumRem = a => a.reduce((t, p) => t + Math.max(0, p.rem || 0), 0);
  const myRem = bg ? sumRem(bg.me) : 0, opRem = bg ? sumRem(bg.op) : 0;
  // the game on show in GameCast has its field there: its card here carries none (a compact card always keeps its small one)
  const here = !dense && view === 'match' && selGame === g.id && !!document.getElementById('gcfx-g' + g.id);
  const other = viewingOther(d), A = other ? esc(d.me.name) : 'you', B = other ? esc(d.op.name) : 'opp';
  return `<div class="gc ${live ? 'live' : ''}${dense ? ' dense' : ''} clk2" ${RB} data-gid="${esc(g.id)}" aria-label="${esc(`${g.away.ab} ${g.away.score}, ${g.home.ab} ${g.home.score}, ${clockQ(g.detail)}. Open this game`)}">
    <div class="row">
      <div class="t"><img src="${esc(g.away.logo)}" alt=""><div><div class="ab">${esc(g.away.ab)}${ballA}</div><div class="rec">${esc(g.away.rec)}</div></div><div class="sc" style="margin-left:auto">${g.state === 'pre' ? '' : g.away.score}</div></div>
      <div class="clk" data-clk="${K ? 'kalshi' : 'espn'}">${live ? `<span class="tlive">${esc(clockQ(g.detail))}</span>${K ? '<i class="ktag" title="Score and clock from Kalshi\'s live feed">KALSHI LIVE</i>' : ''}` : g.state === 'post' ? endWord(g) : esc(new Date(g.date).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }))}<div class="mut">${esc(((g.tv || '') + roofTxt(g)).replace(/^ · /, ''))}</div></div>
      <div class="t r"><img src="${esc(g.home.logo)}" alt=""><div><div class="ab">${ballH}${esc(g.home.ab)}</div><div class="rec">${esc(g.home.rec)}</div></div><div class="sc" style="margin-right:auto">${g.state === 'pre' ? '' : g.home.score}</div></div>
    </div>
    ${live && (g.sit.dd || g.sit.red || K) ? `<div class="dd"><span><b>${esc(g.sit.dd)}</b>${K && K.review ? ' <span class="rz">UNDER REVIEW</span>' : ''}</span><span>${g.sit.red ? '<span class="rz">RED ZONE</span> ' : ''}${K && !dense ? `<span class="tos" title="Timeouts left: ${esc(g.away.ab)} ${K.toA ?? '?'}, ${esc(g.home.ab)} ${K.toH ?? '?'}">${toDots(g.away.ab, K.toA)} ${toDots(g.home.ab, K.toH)}</span>` : ''}</span></div>` : '<div class="gap8"></div>'}
    ${dense ? '' : gameWxH(g)}
    ${live ? (here ? '' : gcField(g.id, g, null, true)) : field(g)}
    ${dense ? '' : marketRows(g, live)}
    ${live && g.sit.last ? `<div class="lp" title="${esc(g.sit.last)}">Last play: ${esc(String(g.sit.last).trim())}</div>` : ''}
    ${playerChips(bg)}
    ${!dense && bg && g.state !== 'post' && Math.abs(net) > .2 ? `<div class="sm still" title="Projected points left in this game, ${other ? `${esc(d.me.name)}'s vs ${esc(d.op.name)}'s` : 'yours vs theirs'}.">Still to score here: ${A} <b>${f1(myRem)}</b> · ${B} <b>${f1(opRem)}</b> · <b class="${net > 0 ? 'up' : 'dn'}">+${f1(Math.abs(net))} for ${net > 0 ? A : B}</b></div>` : ''}
  </div>`;
}
// A game that has not started: teams, kickoff, the market rows and my players in it.
function upcomingCard(g) {
  const bg = S.byGame && S.byGame[g.id], t = x => `<span class="t"><img src="${esc(x.logo)}" alt=""><b class="ab">${esc(x.ab)}</b><span class="rec">${esc(x.rec)}</span></span>`;
  const when = new Date(g.date).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' });
  return `<div class="gc gc-up clk2" ${RB} data-gid="${esc(g.id)}" aria-label="${esc(`${g.away.ab} at ${g.home.ab}, ${when}. Open this game`)}">
    <div class="gcu">${t(g.away)}<span class="mut">at</span>${t(g.home)}<span class="gcu-k">${esc(when)}${g.tv ? ` · ${esc(g.tv)}` : ''}${esc(roofTxt(g))}</span></div>
    ${gameWxH(g)}${marketRows(g, false)}${playerChips(bg)}
  </div>`;
}
// A finished game: one line with the score and my players' points
function finalRow(g) {
  const bg = S.byGame && S.byGame[g.id], aw = g.away.score > g.home.score, hw = g.home.score > g.away.score;
  const pl = bg ? [...bg.me.map(p => [p, false]), ...bg.op.map(p => [p, true])].map(([p, o]) => `<span class="pc${o ? ' op' : ''}" title="${o ? 'Opponent: ' : ''}${esc(p.n)}">${esc(p.n)} <b>${f1(p.act)}</b></span>`).join('') : '';
  return `<div class="gfr clk2" ${RB} data-gid="${esc(g.id)}" aria-label="${esc(`${endWord(g)}: ${g.away.ab} ${g.away.score}, ${g.home.ab} ${g.home.score}. Open this game`)}"><span class="gfr-s${aw ? ' w' : ''}"><img src="${esc(g.away.logo)}" alt="">${esc(g.away.ab)} <b>${g.away.score}</b></span><span class="gfr-s${hw ? ' w' : ''}"><img src="${esc(g.home.logo)}" alt="">${esc(g.home.ab)} <b>${g.home.score}</b></span><span class="gfr-p">${pl}</span></div>`;
}
// Compact live cards: on by itself once 3 or more of my games are live (full cards would not fit on the first screen); the Compact
// switch overrides that and is remembered ('1' on, '0' off, unset = automatic).
let finUser = null, multiPref = null;
try { const v = localStorage.getItem('fl.multi'); multiPref = v === '1' ? true : v === '0' ? false : null; } catch {}
export function renderGames() {
  const d = S, all = d.games || [];
  const so = g => ({ in: 0, pre: 1, post: 2 }[g.state] ?? 3) * 1e13 + new Date(g.date).getTime();
  let mine = all.filter(g => g.mine);
  if (!d.me) mine = all.filter(g => g.state === 'in');
  // live first, then upcoming, then final; a dragged order only applies inside each group
  const grp = g => ({ in: 0, pre: 1, post: 2 }[g.state] ?? 3);
  const go = gameOrder(); mine.sort((a, b) => { if (grp(a) !== grp(b)) return grp(a) - grp(b); const ia = go.indexOf(String(a.id)), ib = go.indexOf(String(b.id)); if (ia >= 0 || ib >= 0) return (ia < 0 ? 1e9 : ia) - (ib < 0 ? 1e9 : ib); return so(a) - so(b); });
  const live = mine.filter(g => g.state === 'in'), up = mine.filter(g => g.state === 'pre'), fin = mine.filter(g => g.state === 'post'), rest0 = mine.filter(g => grp(g) > 2);
  const multi = live.length >= 3 && multiPref !== false;
  document.body.classList.toggle('multi', multi);
  setH($('gcount'), mine.length ? `${live.length} live · ${up.length} upcoming · ${fin.length} final${live.length >= 3 ? ` <button class="seg" id="gMulti" aria-pressed="${multi}" title="Smaller live cards so all of them fit on the screen">Compact</button>` : ''}` : '');
  const finOpen = finUser ?? (live.length + up.length + rest0.length === 0);
  const card = g => `<div class="gwrap" data-wg="${esc(g.id)}">${g.state === 'in' ? gameCard(g, multi) : g.state === 'pre' ? upcomingCard(g) : gameCard(g, false)}</div>`;
  if (!DRAG.on) setH($('games'), mine.length ? [...live, ...up, ...rest0].map(card).join('') + (fin.length ? `<div class="gfin"><button class="gfin-h" id="gFin" aria-expanded="${finOpen}">Final (${fin.length}) <span aria-hidden="true">${finOpen ? '▾' : '▸'}</span></button>${finOpen ? fin.map(finalRow).join('') : ''}</div>` : '') : `<div class="card empty">No games to show yet.</div>`);
  const rest = all.filter(g => !mine.includes(g)).sort((a, b) => so(a) - so(b));
  setH($('ticker'), rest.map(g => {
    const k = g.kalshi;
    const kp = s => pct(fairOf(s).p), kOld = isDelayed(k && k.asOf, S && S.t, 'kalshi', g.state === 'in');
    return `<div class="tk clk2" ${RB} data-gid="${esc(g.id)}"><div class="tt"><span><img src="${esc(g.away.logo)}" alt="">${esc(g.away.ab)}</span><span><img src="${esc(g.home.logo)}" alt="">${esc(g.home.ab)}</span></div>
      <div class="kp"><b>${g.state === 'pre' ? '' : g.away.score}</b><b>${g.state === 'pre' ? '' : g.home.score}</b></div>
      <div class="kp${kOld ? ' stl' : ''}" title="Kalshi fair price: chance to win${kOld ? '. These prices have stopped updating for now' : ''}"><span>${kp(k && k.away)}</span><span>${kp(k && k.home)}</span></div>
      <div class="mut sm tk-d">${esc(g.state === 'in' ? (clockQ(g.detail) + (g.sit.dd ? ' · ' + g.sit.dd : '')) : g.state === 'post' ? g.detail : new Date(g.date).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' }))}</div></div>`;
  }).join('') || '<div class="mut sm pad8">No other games on right now</div>');
}
export function initGames() {
  document.addEventListener('click', e => {
    if (e.target.closest('#gFin')) { const o = $('gFin').getAttribute('aria-expanded') === 'true'; finUser = !o; renderGames(); return; }
    if (e.target.closest('#gMulti')) { multiPref = !document.body.classList.contains('multi'); try { localStorage.setItem('fl.multi', multiPref ? '1' : '0'); } catch {} renderGames(); }
  });
}

/* ---------- per-play tooltips on the field ---------- */
export function initFieldTip() {
  const tip = document.createElement('div'); tip.className = 'ptip'; tip.style.display = 'none'; document.body.appendChild(tip);
  document.addEventListener('mousemove', e => {
    const t = e.target.closest && e.target.closest('.pl[data-tip]');
    const txt = t ? t.getAttribute('data-tip') : window.GC && e.target.classList && e.target.classList.contains('gcfx') ? GC.tip(e) : null;
    if (!txt) { tip.style.display = 'none'; return; }
    tip.textContent = txt; tip.style.display = '';
    const x = Math.min(window.innerWidth - tip.offsetWidth - 10, e.clientX + 14), y = e.clientY + 16;
    tip.style.left = x + 'px'; tip.style.top = y + 'px';
  });
}
