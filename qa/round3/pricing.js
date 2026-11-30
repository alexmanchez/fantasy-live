'use strict';
// SH2-01 independent check of mktprice.fair() and of the headline ("main") chip choice.  Run: node qa/round3/pricing.js
const fs = require('fs'), path = require('path'); const root = path.resolve(__dirname, '..', '..');
const M = require(path.join(root, 'mktprice.js'));
const c = x => (x == null ? null : x / 100);
// ---- grid
const st = { cases: 0, twoSidedValid: 0, outOfQuote: 0, midOver30: 0, pOutside01: 0, src: {}, wideMid: 0, nullWithLast: 0, lastOutsideQuoteUnclamped: 0 };
let worstJump = { j: 0 }; const ex = [];
const lasts = [null, 1, 3, 10, 20, 35, 50, 65, 80, 95, 99];
for (let b = -1; b <= 99; b++) for (let a = -1; a <= 100; a++) for (const l of lasts) {
  const bid = b < 0 ? null : c(b), ask = a < 0 ? null : c(a), last = c(l);
  const f = M.fair({ bid, ask, last }); st.cases++;
  st.src[f.src] = (st.src[f.src] || 0) + 1;
  if (f.p != null && (f.p <= 0 || f.p > 1)) st.pOutside01++;
  const hasB = bid != null && bid > 0, valid = hasB && ask != null && ask > 0 && ask < 1;
  if (valid) { st.twoSidedValid++; const lo = Math.min(bid, ask), hi = Math.max(bid, ask); if (f.p != null && (f.p < lo - 1e-9 || f.p > hi + 1e-9)) { st.outOfQuote++; if (ex.length < 6) ex.push(`bid ${b} ask ${a} last ${l} -> ${f.p} ${f.src}`); } }
  if (f.src === 'mid' && valid && Math.abs(ask - bid) > 0.3 + 1e-9) st.midOver30++;
  if (f.src === 'mid' && f.wide) st.wideMid++;
  if (f.p == null && last != null && last > 0) st.nullWithLast++;
}
console.log('GRID', JSON.stringify(st)); if (ex.length) console.log('  out-of-quote examples', ex);
// cliff: adjacent ask values for the same bid/last
for (let b = 1; b <= 60; b++) for (const l of [1, 5, 20, 50, 80, 95]) for (let a = b + 1; a < 99; a++) {
  const f1 = M.fair({ bid: c(b), ask: c(a), last: c(l) }), f2 = M.fair({ bid: c(b), ask: c(a + 1), last: c(l) }); if (f1.p == null || f2.p == null) continue;
  const j = Math.abs(f1.p - f2.p); if (j > worstJump.j) worstJump = { j: Math.round(j * 100), bid: b, ask1: a, ask2: a + 1, last: l, p1: f1.p, s1: f1.src, p2: f2.p, s2: f2.src };
}
console.log('CLIFF (largest change in p when the ask moves 1c, same bid and last):', JSON.stringify(worstJump));
// named books
const named = [['5c/64c last 20c', { bid: .05, ask: .64, last: .2 }], ['3c/99c last 2c', { bid: .03, ask: .99, last: .02 }], ['3c/99c no last', { bid: .03, ask: .99 }], ['2c/99c last 50', { bid: .02, ask: .99, last: .5 }], ['10c/90c last 40', { bid: .1, ask: .9, last: .4 }],
  ['11c/91c last 40', { bid: .11, ask: .91, last: .4 }], ['11c/89c last 40', { bid: .11, ask: .89, last: .4 }], ['15c/45c (30c wide) last 20', { bid: .15, ask: .45, last: .2 }], ['15c/46c (31c wide) last 20', { bid: .15, ask: .46, last: .2 }], ['30c/60c', { bid: .3, ask: .6, last: .5 }],
  ['bid only 40c, last 90', { bid: .4, last: .9 }], ['ask only 20c last 5', { ask: .2, last: .05 }], ['0/11c last .21', { bid: 0, ask: .11, last: .21 }], ['crossed 60/40 last 50', { bid: .6, ask: .4, last: .5 }], ['1c/99c last 0.5', { bid: .01, ask: .99, last: .005 }]];
for (const [k, v] of named) { const f = M.fair(v); console.log('  ', k.padEnd(30), '->', f.p == null ? 'null' : Math.round(f.p * 1000) / 10 + '%', f.src, f.wide ? 'WIDE' : ''); }
// ---- real fixtures
const dirs = ['live', 'new'].map(d => path.join(root, 'qa', 'fixtures', d));
let items = 0, tightMain = 0, wideMain = 0, lastMain = 0, clampMain = 0, nullMain = 0, wideMainOver20 = 0, farFromLast = 0, mainSpreadOver30 = 0, rungs = 0, rungWide = 0, rungWideOver20 = 0, rungSpreadOver30 = 0, rungOver50 = 0;
const seen = new Set(), seenR = new Set(), exM = [];
for (const d of dirs) for (const f of fs.readdirSync(d).filter(x => x.endsWith('.json'))) {
  let s; try { s = JSON.parse(fs.readFileSync(path.join(d, f), 'utf8')); } catch { continue; }
  for (const [pid, its] of Object.entries(s.propsById || {})) for (const it of its) {
    const lad = (it.ladder || []).filter(r => r.venue !== 'Polymarket' && r.status === 'active' && !r.hit && !r.miss).map(r => ({ ...r, f: M.fair(r) })).filter(r => r.f.p != null);
    for (const r of lad) { const k = r.ticker + r.bid + r.ask + r.last; if (seenR.has(k)) continue; seenR.add(k); rungs++; const sp = (r.ask || 0) - (r.bid || 0); if (r.f.wide) { rungWide++; if (sp > .2) rungWideOver20++; } if (r.bid > 0 && r.ask > 0 && sp > .3) rungSpreadOver30++; if (r.bid > 0 && r.ask > 0 && sp > .5) rungOver50++; }
    if (!lad.length) continue;
    const sig = pid + it.ser + lad.map(r => r.bid + '/' + r.ask + '/' + r.last).join(','); if (seen.has(sig)) continue; seen.add(sig); items++;
    const tight = lad.filter(r => r.f.src === 'mid' && !r.f.wide), pool = tight.length ? tight : lad;
    const m = pool.slice().sort((a, b) => Math.abs(a.f.p - .5) - Math.abs(b.f.p - .5))[0], sp = (m.ask || 0) - (m.bid || 0), two = m.bid > 0 && m.ask > 0;
    if (tight.length) tightMain++;
    else { if (m.f.wide) { wideMain++; if (sp > .2) wideMainOver20++; } else if (m.f.src === 'last') lastMain++; else clampMain++; }
    if (two && sp > .3) mainSpreadOver30++;
    if (m.last != null && Math.abs(m.f.p - m.last) > .25) { farFromLast++; if (exM.length < 8) exM.push(`${m.ticker} ${m.bid}/${m.ask} last ${m.last} -> ${m.f.p.toFixed(2)} ${m.f.src}${m.f.wide ? ' WIDE' : ''}`); }
  }
}
console.log('REAL main chip per distinct item-state:', JSON.stringify({ itemStates: items, tightMid: tightMain, noTightRungSoWideMid: wideMain, ofWhichWiderThan20c: wideMainOver20, noTightSoLast: lastMain, noTightSoClampedToBidOrAsk: clampMain, mainWithSpreadOver30c: mainSpreadOver30, mainPriceMoreThan25ptsFromLastTrade: farFromLast }));
console.log('REAL rungs (distinct):', JSON.stringify({ rungs, wideMid: rungWide, wideMidOver20c: rungWideOver20, spreadOver30c: rungSpreadOver30, spreadOver50c: rungOver50 }));
exM.forEach(x => console.log('   far-from-last main:', x));
