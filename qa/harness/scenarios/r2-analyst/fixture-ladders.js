// R2 analyst: run the NEW engine over every real ladder in qa/fixtures (old and new format) and compare with the stored old-engine p.mkt.
const fs = require('fs'), path = require('path');
const MP = require('../../../../mktproj.js');
const W = MP.weightsFrom(null);
// ESPN actual-stat map rebuilt from the snapshot box score (sxById is not in the snapshot)
const BOXMAP = { passYds: 3, passTd: 4, rushYds: 24, rushTd: 25, recYds: 42, recTd: 43, rec: 53 };
function mkA(p) { const st = {}, ap = {}; const b = p.box || {}; for (const [k, id] of Object.entries(BOXMAP)) if (b[k] != null) { st[id] = b[k]; ap[id] = b[k] * (W[id] || 0); } return { st, ap }; }
const rows = []; const seen = new Set();
for (const d of ['live', 'new', 'old']) {
  const dir = path.join(__dirname, '../../../fixtures', d);
  for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.json'))) {
    let s; try { s = JSON.parse(fs.readFileSync(path.join(dir, f))); } catch { continue; }
    const P = s.propsById || {};
    for (const side of [s.me, s.op]) for (const p of (side && side.S) || []) {
      const it = P[p.id]; if (!it || !it.length) continue;
      const sig = d + p.id + JSON.stringify(it).length + (p.g && p.g.frac);
      if (seen.has(sig)) continue; seen.add(sig);
      const r = MP.project(it, { w: W, slot: p.slot, pos: p.pos, act: p.act, proj: p.proj, frac: p.g && p.g.frac, a: mkA(p), pr: null });
      rows.push({ d, f, n: p.n, pos: p.pos, st: p.g && p.g.state, frac: p.g && p.g.frac, act: p.act, proj: p.proj, live: p.live, oldMkt: p.mkt && p.mkt.mean, oldLo: p.mkt && p.mkt.floor, oldHi: p.mkt && p.mkt.ceil, items: it.map(i => i.ser.replace('KXNFL', '') + ':' + (i.ladder || []).length).join(' '), r });
    }
  }
}
console.log('distinct player-ladder states', rows.length);
let lost = 0, kept = 0;
for (const x of rows) { if (x.r) kept++; else lost++; }
console.log('new engine returns a projection:', kept, ' returns null (falls back to ESPN):', lost);
const byD = {}; for (const x of rows) { const k = x.d; byD[k] = byD[k] || { n: 0, nul: 0, hadOld: 0, oldButNullNew: 0 }; byD[k].n++; if (!x.r) byD[k].nul++; if (x.oldMkt != null) byD[k].hadOld++; if (x.oldMkt != null && !x.r) byD[k].oldButNullNew++; }
console.log(byD);
for (const x of rows.filter(x => x.oldMkt != null || x.r).slice(0, 400)) {
  if (x.d === 'new') continue;
  console.log(x.d, x.f.slice(5, 11), x.n.padEnd(10), x.pos, x.st, 'fr' + (x.frac ?? '').toString().slice(0, 4), 'act', (x.act ?? 0).toFixed(1), 'proj', (x.proj ?? 0).toFixed(1), '|', x.items, '| old', x.oldMkt != null ? `${x.oldMkt}[${x.oldLo},${x.oldHi}]` : '-', '| new', x.r ? `${x.r.mean}[${x.r.floor},${x.r.ceil}] ${x.r.quality} ${x.r.coverage.map(c => c.key + ':' + c.src + c.n + (c.reason ? '(' + c.reason + ')' : '')).join(',')}` : 'null');
}
