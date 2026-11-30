// node qa/harness/scenarios/r2-sharp/fixture_stats.js : how often do the pricing edge cases occur in the real captured snapshots?
const fs = require('fs'), path = require('path'), M = require('../../../../mktprice.js');
const dirs = ['live', 'new'].map(d => path.join('C:/Users/user/FantasyLive/qa/fixtures', d));
const st = { rungs: 0, twoSided: 0, wide: 0, wideGt50: 0, lastSrc: 0, lastNotATrade: 0, none: 0, crossed: 0, bid0AskBelowLast: 0, bidLe5AskGe90: 0, exact10: 0, noPrev: 0 };
const ex = {}; const seen = new Set();
for (const d of dirs) for (const f of fs.readdirSync(d).filter(x => x.endsWith('.json'))) {
  let s; try { s = JSON.parse(fs.readFileSync(path.join(d, f), 'utf8')); } catch { continue; }
  for (const [pid, items] of Object.entries(s.propsById || {})) for (const it of items) for (const r of it.ladder || []) {
    if (r.venue === 'Polymarket' || r.status !== 'active') continue;
    const key = r.ticker + '|' + r.bid + '|' + r.ask + '|' + r.last; if (seen.has(key)) continue; seen.add(key);
    st.rungs++;
    const f2 = M.fair(r), sp = r.ask - r.bid;
    if (f2.src === 'mid') st.twoSided++;
    if (f2.wide) st.wide++;
    if (f2.wide && sp > 0.5) { st.wideGt50++; (ex.wide = ex.wide || []).push(`${r.ticker} ${r.bid}/${r.ask} last ${r.last} -> ${f2.p}`); }
    if (f2.src === 'last') { st.lastSrc++; if (r.last != null && f2.p !== r.last) { st.lastNotATrade++; (ex.ln = ex.ln || []).push(`${r.ticker} ${r.bid}/${r.ask} last ${r.last} -> ${f2.p}`); } }
    if (f2.p == null) st.none++;
    if (r.bid > r.ask) st.crossed++;
    if (r.bid > 0 && r.bid <= 0.05 && r.ask >= 0.9) { st.bidLe5AskGe90++; (ex.junk = ex.junk || []).push(`${r.ticker} ${r.bid}/${r.ask} last ${r.last} -> ${f2.p} ${f2.src}${f2.wide ? ' wide' : ''}`); }
    if (Math.abs(sp - 0.1) < 1e-9) st.exact10++;
    if (r.prev == null) st.noPrev++;
  }
}
console.log(JSON.stringify(st));
for (const [k, v] of Object.entries(ex)) console.log(k, v.length, v.slice(0, 5));
console.log('---- chosen "main" chip rung per prop item (recomputed with fair()), real snapshots');
{ let items = 0, mainWide = 0, mainWide50 = 0, mainLast = 0, exs = [], nonMono = 0, ladders = 0; const seen2 = new Set();
  for (const d of dirs) for (const f of fs.readdirSync(d).filter(x => x.endsWith('.json'))) {
    let s; try { s = JSON.parse(fs.readFileSync(path.join(d, f), 'utf8')); } catch { continue; }
    for (const [pid, its] of Object.entries(s.propsById || {})) for (const it of its) {
      const lad = (it.ladder || []).filter(r => r.venue !== 'Polymarket').map(r => ({ ...r, f: M.fair(r) })).filter(r => r.status === 'active' && !r.hit && r.f.p != null);
      if (!lad.length) continue;
      const sig = pid + it.ser + lad.map(r => r.bid + '/' + r.ask + '/' + r.last).join(','); if (seen2.has(sig)) continue; seen2.add(sig);
      items++; ladders++;
      const m = lad.slice().sort((a, b) => Math.abs(a.f.p - .5) - Math.abs(b.f.p - .5))[0];
      if (m.f.wide) mainWide++; if (m.f.wide && m.ask - m.bid > .5) { mainWide50++; if (exs.length < 5) exs.push(`${m.ticker} ${m.bid}/${m.ask} last ${m.last} -> ${m.f.p}`); } if (m.f.src === 'last') mainLast++;
      const sorted = lad.slice().sort((a, b) => (a.strike || 0) - (b.strike || 0)); let bad = false; for (let i = 1; i < sorted.length; i++) if (sorted[i].f.p > sorted[i - 1].f.p + 1e-9) bad = true; if (bad) nonMono++;
    } }
  console.log({ distinctItemStates: items, mainWide, mainWideOver50c: mainWide50, mainLast, ladderNonMonotone: nonMono }); exs.forEach(x => console.log('  ', x)); }
{ let n = 0, b2 = 0, b5 = 0, cause = { wideInvolved: 0, lastInvolved: 0, bothTight: 0 }; const seen3 = new Set();
  for (const d of dirs) for (const f of fs.readdirSync(d).filter(x => x.endsWith('.json'))) {
    let s; try { s = JSON.parse(fs.readFileSync(path.join(d, f), 'utf8')); } catch { continue; }
    for (const [pid, its] of Object.entries(s.propsById || {})) for (const it of its) {
      if (it.ser === 'KXNFLFFPTS') continue;
      const lad = (it.ladder || []).filter(r => r.venue !== 'Polymarket' && r.status === 'active').map(r => ({ ...r, f: M.fair(r) })).filter(r => r.f.p != null).sort((a, b) => (a.strike || 0) - (b.strike || 0));
      const sig = pid + it.ser + lad.map(r => r.bid + '/' + r.ask + '/' + r.last).join(','); if (seen3.has(sig)) continue; seen3.add(sig); n++;
      let w = 0, wr = null; for (let i = 1; i < lad.length; i++) { const d2 = lad[i].f.p - lad[i - 1].f.p; if (d2 > w) { w = d2; wr = [lad[i - 1], lad[i]]; } }
      if (w >= .02) { b2++; const [a, b] = wr; if (a.f.wide || b.f.wide) cause.wideInvolved++; else if (a.f.src === 'last' || b.f.src === 'last') cause.lastInvolved++; else cause.bothTight++; }
      if (w >= .05) b5++;
    } }
  console.log('non-monotone Chance column (excl. Sleeper pts), distinct states:', { states: n, violationAtLeast2pts: b2, atLeast5pts: b5, cause });
}
{ let ex10 = 0, ex10wide = 0, half = 0, halfOdd = 0, ex = []; const seen4 = new Set();
  for (const d of dirs) for (const f of fs.readdirSync(d).filter(x => x.endsWith('.json'))) {
    let s; try { s = JSON.parse(fs.readFileSync(path.join(d, f), 'utf8')); } catch { continue; }
    for (const its of Object.values(s.propsById || {})) for (const it of its) for (const r of it.ladder || []) {
      if (r.venue === 'Polymarket' || r.status !== 'active' || !(r.bid > 0) || !(r.ask > 0)) continue;
      const k = r.ticker + r.bid + r.ask; if (seen4.has(k)) continue; seen4.add(k);
      const f2 = M.fair(r), bc = Math.round(r.bid * 100), ac = Math.round(r.ask * 100);
      if (ac - bc === 10) { ex10++; if (f2.wide) ex10wide++; }
      if ((ac + bc) % 2 === 1) { half++; const disp = Math.round(f2.p * 100), want = Math.floor((ac + bc) / 2) + 1; if (disp !== want) { halfOdd++; if (ex.length < 4) ex.push(`${r.bid}/${r.ask} -> shows ${disp}%, exact mid ${(ac + bc) / 2}c`); } }
    } }
  console.log('real two-sided quotes: exactly-10c-wide', ex10, 'flagged wide', ex10wide, '| half-cent mids', half, 'shown one point lower than round-half-up', halfOdd, ex);
}
