// Builds CURRENT-format snapshots for the Sharp's Round 2 scenarios from real public API responses saved on 2026-11-30
// (qa/shots/r2-sharp/*.json) run through the real pure modules (mktprice.js, mktproj.js), the way main.js does.
const path = require('path');
const ROOT = path.resolve(__dirname, '..', '..', '..', '..');
const M = require(path.join(ROOT, 'mktprice.js')), P = require(path.join(ROOT, 'mktproj.js'));
const D = path.join(ROOT, 'qa', 'shots', 'r2-sharp') + path.sep;
const j = f => require(D + f);
const clone = o => JSON.parse(JSON.stringify(o));
const mk = f => { const d = j(f); return (d.event && d.event.markets && d.event.markets.length) ? d.event.markets : d.markets; };
const SER = { KXNFLTD: 'kalshi_td.json', KXNFLRECYDS: 'kalshi_recyds.json' };
function realRows() { const rows = []; for (const [ser, f] of Object.entries(SER)) for (const m of mk(f)) { const r = M.propRow(m, ser, ser); if (r) rows.push(r); } return rows; }
function base(ctx) {
  const s = clone(ctx.load(path.join(ROOT, 'qa', 'fixtures', 'new', 'snap-155426.json'))); s.t = Date.now();
  const g = s.games.find(x => x.id === '401873094');
  const k = M.kalshiFor({ ...g, away: { ...g.away }, home: { ...g.home } }, j('kalshi_events.json').events);
  const L = M.linesFromEvents(mk('kalshi_spread.json'), mk('kalshi_total.json'), 'CAR', 'TB', Date.now());
  g.kalshi = { ...k, lines: L };
  g.pm = M.pmGame(j('pm_event_utc.json')[0], g, null); g.mine = true;
  return { s, g };
}
// make Waller (bench in the fixture) a starter of "my team" so props, hero and the Projections tab show him
function putStarter(s, g, items, pid = 2576925, full = 'Darren Waller', pos = 'TE') {
  const src = [...s.me.bn, ...s.op.bn].find(p => p.id === pid);
  const p = clone(src); p.slot = 6; p.slotName = 'TE'; p.who = 'me'; p.out = false; p.g = { ...p.g, state: 'PRE', frac: 1 };
  s.me.S[s.me.S.length - 1] = p;
  s.propsById = { [pid]: items };
  s.props = { me: [{ id: pid, n: p.n, pos, slot: 'TE', head: p.head, ab: 'CAR', state: 'PRE', clock: '', kick: p.g.kick, act: 0, box: null, items }], op: [] };
  const r = P.project(items, { act: p.act, proj: p.proj, frac: 1, w: null, pos, slot: 6 });
  p.mkt = r ? { ...r, asOf: Date.now() - 20000 } : undefined; if (!r) delete p.mkt;
  const fit = s.me.S.filter(q => q.mkt);
  s.me.mktN = fit.length; s.me.mkt = s.me.S.reduce((a, q) => a + (q.mkt ? q.mkt.mean : q.live), 0);
  s.me.mktOf = s.me.S.filter(q => !q.out && ['PRE', 'LIVE'].includes(q.g.state)).length; s.me.mktAsOf = fit.length ? Date.now() - 20000 : null;
  return p;
}
module.exports = { M, P, j, mk, clone, realRows, base, putStarter, ROOT };
