// R2 analyst: for every distinct stat ladder in qa/fixtures (propsById + props.me/op), does the new engine fit it or fall back to ESPN, and why?
const fs = require('fs'), path = require('path');
const MP = require('../../../../mktproj.js');
const W = MP.weightsFrom(null);
const seen = new Map();
for (const d of ['live', 'new', 'old']) {
  const dir = path.join(__dirname, '../../../fixtures', d);
  for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.json'))) {
    let s; try { s = JSON.parse(fs.readFileSync(path.join(dir, f))); } catch { continue; }
    const srcs = [];
    for (const [id, it] of Object.entries(s.propsById || {})) srcs.push(['propsById', id, it]);
    for (const side of ['me', 'op']) for (const e of ((s.props || {})[side]) || []) srcs.push(['props', e.id, e.items]);
    for (const [k, id, items] of srcs) for (const it of items || []) {
      if (!it.ladder || !it.ladder.length) continue;
      const sig = it.ser + JSON.stringify(it.ladder.map(m => [m.line, m.bid, m.ask, m.last, m.hit]));
      if (seen.has(sig)) continue;
      seen.set(sig, { d, f, k, id, it });
    }
  }
}
const res = {}, rows = [];
for (const { d, f, it } of seen.values()) {
  const r = MP.project([it], { w: W, frac: 1, act: 0, proj: 0, a: { st: {}, ap: {} }, pr: null });
  const cov = r ? r.coverage[0] : null;
  const sc = MP._t.scan(it.ladder, 'cont', it.ser, 0);
  // classify without project(): use the coverage if present, otherwise nulls are "no fit/none"
  const inf = r ? r.coverage.map(c => c.src + ':' + (c.reason || 'ok')) : ['null'];
  const key = it.ser.replace('KXNFL', '') + ' ' + inf.join();
  res[key] = (res[key] || 0) + 1;
  rows.push({ d, f, ser: it.ser, rungs: it.ladder.length, nInf: sc.nInf, out: inf.join(), q: r && r.quality });
}
console.log('distinct ladders:', seen.size);
console.log(res);
// rung count distribution
const rc = {}; for (const r of rows) { const k = r.ser.replace('KXNFL', '') + ' nInf=' + Math.min(r.nInf, 6); rc[k] = (rc[k] || 0) + 1; }
console.log(rc);
