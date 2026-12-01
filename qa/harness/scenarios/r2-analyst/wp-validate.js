// R2 analyst: own win model (league[].wp = Phi(diff / sqrt(sum (0.5*rem+2.5)^2))) vs ESPN winProb over the Sunday-night fixtures,
// scored against the final result in the last fixture. Also recomputes the model from first principles.
const fs = require('fs'), path = require('path');
const dir = path.join(__dirname, '../../../fixtures/live');
const files = fs.readdirSync(dir).filter(f => f.endsWith('.json')).sort();
const snaps = files.map(f => JSON.parse(fs.readFileSync(path.join(dir, f))));
const last = snaps[snaps.length - 1];
const outcome = {}; // key h.id-a.id -> 1 if home wins, .5 tie
for (const m of last.league) { const d = m.h.act - m.a.act; outcome[m.h.id + '-' + m.a.id] = d > 0 ? 1 : d < 0 ? 0 : .5; }
console.log('matchups', last.league.length, 'finals?', last.league.every(m => m.h.S.every(p => p.g.state === 'FINAL' || p.g.state === 'BYE')), 'outcomes', JSON.stringify(outcome));
let nA = 0, bm = 0, be = 0, ae = 0, abs = 0; const rows = [];
for (const s of snaps) for (const m of s.league) {
  if (m.h.winProb == null) continue;
  const k = m.h.id + '-' + m.a.id, y = outcome[k]; if (y == null) continue;
  const mw = m.wp, ew = m.h.winProb;
  // skip trivial (both ~0/1)
  nA++; bm += (mw - y) ** 2; be += (ew - y) ** 2; abs += Math.abs(mw - ew); rows.push({ k, mw, ew, y, t: s.t, act: [m.h.act, m.a.act], live: [m.h.live, m.a.live] });
}
console.log('obs', nA, 'Brier model', (bm / nA).toFixed(4), 'Brier ESPN', (be / nA).toFixed(4), 'mean |model-ESPN|', (abs / nA).toFixed(3));
// worst disagreements at mid-probabilities
const mid = rows.filter(r => r.ew > .1 && r.ew < .9 || r.mw > .1 && r.mw < .9);
console.log('rows where either is between 10% and 90%:', mid.length, ' mean |diff|', (mid.reduce((a, r) => a + Math.abs(r.mw - r.ew), 0) / (mid.length || 1)).toFixed(3));
const bucket = {};
for (const r of rows) { const b = Math.min(9, Math.floor(r.ew * 10)); const o = bucket[b] || (bucket[b] = { n: 0, ew: 0, mw: 0, y: 0 }); o.n++; o.ew += r.ew; o.mw += r.mw; o.y += r.y; }
console.log('ESPN-bucket   n  meanESPN meanModel realised');
for (const b of Object.keys(bucket)) { const o = bucket[b]; console.log(('0.' + b + '-').padEnd(12), String(o.n).padStart(4), (o.ew / o.n).toFixed(3).padStart(8), (o.mw / o.n).toFixed(3).padStart(9), (o.y / o.n).toFixed(3).padStart(8)); }
// examples of big disagreement
rows.sort((a, b) => Math.abs(b.mw - b.ew) - Math.abs(a.mw - a.ew));
for (const r of rows.slice(0, 6)) console.log('big diff', r.k, 'model', r.mw.toFixed(3), 'ESPN', r.ew, 'act', r.act.map(x => x.toFixed(1)).join('/'), 'live', r.live.map(x => x.toFixed(1)).join('/'), 'outcome', r.y);
// pregame model SD for a normal lineup: 10 starters, proj ~12 each
const pre = Math.sqrt(10) * (0.5 * 12 + 2.5); console.log('pregame team SD (10 starters x 12 pts):', pre.toFixed(1), ' margin SD', (pre * Math.SQRT2).toFixed(1), ' vs seasonsim default weekly team SD 24 -> margin 34');
// K and D/ST
console.log('K/DST 9.5 proj SD', 0.5 * 9.5 + 2.5, 'vs real ~4 ; QB 20 proj', 0.5 * 20 + 2.5, 'vs real ~7.5; WR 14', 0.5 * 14 + 2.5, 'vs real ~7-8');
