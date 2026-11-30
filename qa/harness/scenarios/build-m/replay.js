// node qa/harness/scenarios/build-m/replay.js [OLD_MKTPROJ=path]   (default: HEAD's mktproj.js written to the OS temp dir)
// Replays every snapshot in qa/fixtures/live through the old engine (HEAD) and the new pickProps + engine, offline.
// Fixtures hold the processed ladders (propsById), so the raw Kalshi rows are rebuilt from them: where the old code had
// replaced a missing last trade by a mid, the fixture cannot tell, so "src changed" is a lower bound.
const fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process');
const root = path.join(__dirname, '..', '..', '..', '..');
const oldPath = process.argv[2] || path.join(os.tmpdir(), 'mktproj.head.js');
if (!process.argv[2]) fs.writeFileSync(oldPath, cp.execSync('git show HEAD:mktproj.js', { cwd: root }));
const OLD = require(oldPath), NEW = require(path.join(root, 'mktproj.js')), M = require(path.join(root, 'mktprice.js'));
const dir = path.join(root, 'qa', 'fixtures', 'live');
const W = { 3: 0.04, 4: 4, 24: 0.1, 25: 6, 42: 0.1, 43: 6, 53: 1 };
const pct = (a, f) => { const s = a.slice().sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(f * s.length))]; };
const tot = { snaps: 0, players: 0, rungs: 0, srcLabel: 0, dropped: 0, pMoved: 0, newlyPriced: 0, hitOldTrueNewFalse: 0, hitNewTrueOldFalse: 0, hitOld: 0, hitNew: 0, itemHitOld: 0, itemHitNew: 0, projOld: 0, projNew: 0, projNull: 0, espnStat: 0, fitStat: 0, thin: 0, good: 0, sleeperHitOld: 0, sleeperHitNew: 0 };
const meansOld = [], meansNew = [], overBound = [], reasons = {};
let maxOld = null, maxNew = null;
const files = fs.readdirSync(dir).filter(f => f.endsWith('.json'));
for (const f of files) {
  let s; try { s = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch { continue; }
  if (!s.propsById) continue;
  tot.snaps++;
  const players = {};
  for (const side of [s.me, s.op]) if (side) for (const p of [...(side.S || []), ...(side.bn || [])]) players[p.id] = p;
  for (const id of Object.keys(s.propsById)) {
    const p = players[id]; if (!p) continue;
    const old = s.propsById[id];
    tot.players++;
    // rebuild raw rows -> new pickProps
    const rows = [], pmItems = [];
    for (const it of old) for (const m of it.ladder) {
      if (m.venue === 'Polymarket' || !m.ticker) { pmItems.push({ ser: it.ser, m }); continue; }
      rows.push({ ser: it.ser, label: it.label, name: p.full, key: M.norm(p.full), seg: String(m.ticker).split('-').slice(-2, -1)[0] || '', line: m.line, strike: m.strike, last: m.last, prev: m.prev, ask: m.ask, bid: m.bid, status: m.status, result: m.status === 'finalized' ? (m.miss ? 'no' : m.hit ? 'yes' : '') : '', ticker: m.ticker, vol: null });
    }
    const gAb = p.g.ab;
    const nw = M.pickProps(rows, { full: p.full, pos: p.pos, g: p.g, box: p.box });
    for (const { ser, m } of pmItems) {
      let it = nw.find(i => i.ser === ser); if (!it) { it = { ser, label: 'TD', main: null, hit: null, ladder: [] }; nw.push(it); }
      it.ladder.push(M.pmTdRung({ bid: m.bid, ask: m.ask }));
    }
    // rung-level comparison, by ticker (Polymarket rungs by order)
    for (const it of old) {
      const ni = nw.find(i => i.ser === it.ser); if (!ni) continue;
      const S = { KXNFLTD: 'count', KXNFLREC: 'count', KXNFLPASSTDS: 'count' }[it.ser] || 'cont';
      it.ladder.forEach((m, i) => {
        const n = ni.ladder.find(x => (m.ticker ? x.ticker === m.ticker : x.venue === 'Polymarket' && x.bid === m.bid));
        if (!n) return;
        tot.rungs++;
        const ro = OLD._t.rung(m, S, it.ser), rn = NEW._t.rung({ ...n, hit: false }, S, it.ser);
        if (ro && rn && ro.src !== rn.src) tot.srcLabel++;
        if (ro && !rn) tot.dropped++;
        if (!ro && rn) tot.newlyPriced++;
        if (ro && rn && Math.abs(ro.p - rn.p) > 0.01) tot.pMoved++;
        if (m.hit) { tot.hitOld++; if (it.ser === 'KXNFLFFPTS') tot.sleeperHitOld++; }
        if (n.hit) { tot.hitNew++; if (it.ser === 'KXNFLFFPTS') tot.sleeperHitNew++; }
        if (m.hit && !n.hit) tot.hitOldTrueNewFalse++;
        if (!m.hit && n.hit) tot.hitNewTrueOldFalse++;
      });
      if (it.hit) tot.itemHitOld++;
      if (ni.hit) tot.itemHitNew++;
    }
    // projections
    if (p.pos === 'K' || p.pos === 'D/ST' || p.out || !['PRE', 'LIVE'].includes(p.g.state)) continue;
    const opt = { w: W, slot: p.slot, pos: p.pos, act: p.act, proj: p.proj, frac: p.g.frac };
    let ro = null, rn = null;
    try { ro = OLD.project(old, opt); } catch {}
    try { rn = NEW.project(nw, opt); } catch (e) { console.error('new engine threw', e.message); }
    if (ro) { tot.projOld++; meansOld.push(ro.mean); if (!maxOld || ro.mean > maxOld.mean) maxOld = { mean: ro.mean, n: p.n, snap: f }; }
    if (rn) {
      tot.projNew++; meansNew.push(rn.mean); if (!maxNew || rn.mean > maxNew.mean) maxNew = { mean: rn.mean, n: p.n, snap: f };
      rn.quality === 'thin' ? tot.thin++ : tot.good++;
      for (const c of rn.coverage) { c.src === 'espn' ? tot.espnStat++ : tot.fitStat++; if (c.reason) reasons[c.reason.replace(/\d+(\.\d+)?/g, 'N')] = (reasons[c.reason.replace(/\d+(\.\d+)?/g, 'N')] || 0) + 1; }
      for (const st of rn.det.stats) { const B = NEW.BOUNDS[st.key]; if (st.exp > B.max || st.exp - st.cur > B.maxMean * 1.05 + 0.5) overBound.push(`${p.n} ${st.key} exp ${st.exp}`); }
    } else tot.projNull++;
  }
}
const r1 = x => Math.round(x * 10) / 10;
console.log('snapshots', tot.snaps, '| player-ladders', tot.players, '| rungs compared', tot.rungs);
console.log('rungs whose price source label changed (mid/last/wide):', tot.srcLabel, '| priced before, no price now (bare ask / empty book):', tot.dropped, '| unpriced before, priced now:', tot.newlyPriced, '| price moved by more than 1c:', tot.pMoved);
console.log('hit flags (rungs): old', tot.hitOld, 'new', tot.hitNew, '| old true -> new false:', tot.hitOldTrueNewFalse, '| old false -> new true:', tot.hitNewTrueOldFalse, '| item-level hit: old', tot.itemHitOld, 'new', tot.itemHitNew, '| Sleeper FFPTS hit old', tot.sleeperHitOld, 'new', tot.sleeperHitNew);
console.log('projections computed: old', tot.projOld, 'new', tot.projNew, '(new returns null when no stat has 2+ informative rungs:', tot.projNull, ')');
console.log('projected mean  old: max', r1(Math.max(...meansOld)), 'p99', r1(pct(meansOld, 0.99)), 'median', r1(pct(meansOld, 0.5)), '| new: max', r1(Math.max(...meansNew)), 'p99', r1(pct(meansNew, 0.99)), 'median', r1(pct(meansNew, 0.5)));
console.log('max old', JSON.stringify(maxOld && { mean: maxOld.mean }), 'max new', JSON.stringify(maxNew && { mean: maxNew.mean }));
console.log('stats fitted from market', tot.fitStat, '| stats left to ESPN', tot.espnStat, '| quality good', tot.good, 'thin', tot.thin, '| ESPN-fallback reasons', JSON.stringify(reasons));
console.log('stat expectations above the physical bounds:', overBound.length, overBound.slice(0, 5).join('; '));
