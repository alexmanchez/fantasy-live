// R2 analyst helper: current-format live snapshot whose p.mkt is recomputed by the REAL new engine (mktproj.js) from the fixture ladders.
const path = require('path');
const ROOT = path.resolve(__dirname, '..', '..', '..', '..');
const D = require('../build-d/lib.js');
const MP = require(path.join(ROOT, 'mktproj.js'));
const W = MP.weightsFrom(null);
const BOXMAP = { passYds: 3, passTd: 4, rushYds: 24, rushTd: 25, recYds: 42, recTd: 43, rec: 53 };
function mkA(p) { const st = {}, ap = {}; const b = p.box || {}; for (const [k, id] of Object.entries(BOXMAP)) if (b[k] != null) { st[id] = b[k]; ap[id] = b[k] * (W[id] || 0); } return { st, ap }; }
function remk(s) {
  for (const side of [s.me, s.op]) {
    for (const p of side.S) {
      delete p.mkt;
      const it = s.propsById && s.propsById[p.id];
      if (!it || p.pos === 'K' || p.pos === 'D/ST' || p.out || !['PRE', 'LIVE'].includes(p.g.state)) continue;
      const r = MP.project(it, { w: W, slot: p.slot, pos: p.pos, act: p.act, proj: p.proj, frac: p.g.frac, a: mkA(p), pr: null });
      if (r) p.mkt = { ...r, asOf: s.t - 12000 };
    }
    const fit = side.S.filter(p => p.mkt);
    side.mktN = fit.length; side.mkt = side.S.reduce((a, p) => a + (p.mkt ? p.mkt.mean : p.live), 0);
    side.mktOf = side.S.filter(p => !p.out && ['PRE', 'LIVE'].includes(p.g.state)).length;
    side.mktAsOf = fit.length ? Math.min(...fit.map(p => p.mkt.asOf)) : null;
  }
  return s;
}
module.exports = { D, MP, remk, live: ctx => { const s = remk(D.live1(ctx)); return s; } };
