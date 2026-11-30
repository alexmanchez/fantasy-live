// Shared helpers for the build-u1 scenarios: load a live (older-format) snapshot and upgrade it to the new market contract
// with the real pure functions from mktprice.js, then mutate it into the cases under test.
const path = require('path');
const ROOT = path.resolve(__dirname, '..', '..', '..', '..');
const M = require(path.join(ROOT, 'mktprice.js'));
const clone = o => JSON.parse(JSON.stringify(o));
const LIVE = path.join(ROOT, 'qa', 'fixtures', 'live');

function upgradeRung(m, venue) {
  const f = M.fair(m), prev = m.prev;
  const chg = f.p != null && prev != null && prev > 0 ? Math.round((f.p - prev) * 1000) / 1000 : null;
  return { ...m, venue: m.venue || venue || 'Kalshi', p: f.p, src: f.src, wide: f.wide, chg, chgBase: m.venue === 'Polymarket' ? '1h' : 'prevClose', vol: m.vol == null ? 1000 : m.vol, volUnit: m.venue === 'Polymarket' ? 'usd' : 'contracts' };
}
function upgradeItem(it) {
  const ladder = it.ladder.map(m => upgradeRung(m));
  const open = ladder.filter(r => r.status === 'active' && !r.hit && r.p != null).sort((a, b) => Math.abs(a.p - 0.5) - Math.abs(b.p - 0.5));
  const mn = open[0];
  return { ...it, ...(it.ser === 'KXNFLFFPTS' ? { scoring: 'sleeper-ppr' } : {}), ladder, main: mn ? { line: mn.line, last: mn.last, prev: mn.prev, ask: mn.ask, ticker: mn.ticker, p: mn.p, src: mn.src, wide: mn.wide } : null };
}
function upgrade(s) {
  s = clone(s);
  for (const g of s.games || []) {
    if (g.kalshi) {
      for (const sd of ['away', 'home']) if (g.kalshi[sd]) g.kalshi[sd] = { ...M.withFair(g.kalshi[sd], g.kalshi[sd].prev), chgBase: 'prevClose', volContracts: g.kalshi[sd].vol, volUnit: 'contracts' };
      if (g.kalshi.lines) { const L = g.kalshi.lines; g.kalshi.lines = { margin: M.kmid ? Math.round(L.margin * 2) / 2 : L.margin, total: Math.round(L.total * 2) / 2, away: Math.round(L.away * 2) / 2, home: Math.round(L.home * 2) / 2, kind: 'median', asOf: s.t, clamped: false }; }
    }
    if (g.pm) {
      const fp = (p) => ({ p, src: 'mid', wide: false, bid: p - 0.005, ask: p + 0.005 });
      g.pm = { ...g.pm, closed: !!g.pm.closed, chg: g.pm.ch1h == null ? null : g.pm.ch1h, chgBase: '1h', fair: { away: fp(g.pm.away), home: fp(g.pm.home) },
        spread: g.pm.spread ? { ...g.pm.spread, p: g.pm.spread.px[0], bid: g.pm.spread.px[0] - .005, ask: g.pm.spread.px[0] + .005, vol: 12345, line: -20.5, team: 'away' } : null,
        total: g.pm.total ? { ...g.pm.total, p: g.pm.total.px[0], bid: g.pm.total.px[0] - .005, ask: g.pm.total.px[0] + .005, vol: 8000, line: 60.5, team: null } : null };
    }
  }
  for (const id of Object.keys(s.propsById || {})) s.propsById[id] = s.propsById[id].map(upgradeItem);
  const byId = s.propsById || {};
  for (const side of ['me', 'op']) for (const p of (s.props && s.props[side]) || []) if (byId[p.id]) p.items = byId[p.id];
  return s;
}
function liveSnap(ctx) {
  const f = path.join(LIVE, 'snap-222825.json');
  const s = upgrade(ctx.load(f));
  const shift = Date.now() - s.t; s.t = Date.now();
  for (const g of s.games) if (g.kalshi && g.kalshi.lines) g.kalshi.lines.asOf = s.t - 5000;
  for (const g of s.games) if (g.klive) { if (g.klive.upd) g.klive.upd += shift; if (g.klive.lastTs) g.klive.lastTs += shift; }
  return s;
}
const liveGame = s => s.games.find(g => g.state === 'in');
const firstWithProps = s => { for (const side of ['me', 'op']) for (const p of s.props[side]) if (s.propsById[p.id] && s.propsById[p.id].length) return p; return null; };
module.exports = { M, clone, upgrade, liveSnap, liveGame, firstWithProps, upgradeRung, LIVE };
