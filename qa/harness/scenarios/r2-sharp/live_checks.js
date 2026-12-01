// node qa/harness/scenarios/r2-sharp/live_checks.js   (uses the saved public API responses of 2026-11-30 in qa/shots/r2-sharp)
const D = 'C:/Users/user/FantasyLive/qa/shots/r2-sharp/', M = require('../../../../mktprice.js'), P = require('../../../../mktproj.js');
const j = f => require(D + f);
const g = { id: '401873094', date: '2026-12-01T01:15Z', state: 'pre', away: { ab: 'CAR', name: 'Panthers', loc: 'Carolina', score: 0 }, home: { ab: 'TB', name: 'Buccaneers', loc: 'Tampa Bay', score: 0 } };
const k = M.kalshiFor(g, j('kalshi_events.json').events);
console.log('kalshiFor:', JSON.stringify(k, (key, v) => typeof v === 'number' ? Math.round(v * 1000) / 1000 : v));
const sp = (j('kalshi_spread.json').event || {}).markets || j('kalshi_spread.json').markets, tt = (j('kalshi_total.json').event || {}).markets || j('kalshi_total.json').markets;
console.log('spread mkts', sp.length, 'total mkts', tt.length, 'sample', JSON.stringify(sp[0]).slice(0, 600));
const L = M.linesFromEvents(sp, tt, 'CAR', 'TB', Date.now());
console.log('lines', JSON.stringify(L));
const pmev = j('pm_event_utc.json')[0];
const pm = M.pmGame(pmev, g, L);
console.log('pm', JSON.stringify({ ...pm, spread: pm.spread && { q: pm.spread.q, p: pm.spread.p, line: pm.spread.line, team: pm.spread.team, vol: pm.spread.vol }, total: pm.total && { q: pm.total.q, p: pm.total.p, line: pm.total.line, vol: pm.total.vol } }));
const rows = [];
for (const ser of ['KXNFLTD', 'KXNFLRECYDS']) {
  const f = ser === 'KXNFLTD' ? 'kalshi_td.json' : 'kalshi_recyds.json'; const d = j(f); const ms = (d.event && d.event.markets) || d.markets;
  for (const m of ms) { const r = M.propRow(m, ser, ser); if (r) rows.push(r); }
}
console.log('prop rows', rows.length, 'players', new Set(rows.map(r => r.key)).size);
// stats on pricing
let n = 0, bad = { lastNotQuoted: 0, wide: 0, crossed: 0, bidZeroAskLow: 0, none: 0, lastOnly: 0, ph: 0 };
for (const r of rows) { n++; const f = M.fair(r); if (f.p == null) bad.none++; else if (f.src === 'last') bad.lastOnly++; if (f.wide) bad.wide++; if (r.bid > r.ask) bad.crossed++; if (!(r.bid > 0) && r.ask != null) bad.bidZeroAskLow++; }
console.log('rungs', n, JSON.stringify(bad));
const raw = j('kalshi_recyds.json'); const ms0 = (raw.event && raw.event.markets) || raw.markets; console.log('sample market keys', Object.keys(ms0[0]).join(','));
console.log(JSON.stringify(ms0[0]));
console.log('---- last-only rungs');
for (const r of rows) { const f = M.fair(r); if (f.src === 'last') console.log(r.ser, r.name, r.line, 'bid', r.bid, 'ask', r.ask, 'last', r.last, '=>', f.p, 'vol', r.vol); }
console.log('---- TD ladder shape');
const byP = {}; for (const r of rows.filter(r => r.ser === 'KXNFLTD')) (byP[r.name] = byP[r.name] || []).push(r.line + '@' + r.bid + '/' + r.ask + '/' + r.last);
for (const [n, v] of Object.entries(byP)) console.log(n.padEnd(22), v.join('  '));
console.log('---- rec yds count per player'); const c = {}; for (const r of rows.filter(r => r.ser === 'KXNFLRECYDS')) c[r.name] = (c[r.name] || 0) + 1; console.log(JSON.stringify(c));
console.log('---- projection engine on the live (pre-game) ladders');
const names = [...new Set(rows.map(r => r.name))].filter(n => !/D\/ST/.test(n));
for (const nm of names) {
  const team = rows.find(r => r.name === nm).seg.slice(0, 2) === 'CA' ? 'CAR' : 'TB';
  const items = M.pickProps(rows, { full: nm, pos: 'WR', g: { ab: rows.find(r => r.name === nm).seg.startsWith('CAR') ? 'CAR' : 'TB', state: 'PRE' }, box: null });
  const r = P.project(items, { act: 0, proj: 9, frac: 1, w: null });
  const td = items.find(i => i.ser === 'KXNFLTD');
  console.log(nm.padEnd(20), r ? `mean ${r.mean} p10-p90 ${r.p10}-${r.p90} q=${r.quality} cov=` + r.coverage.map(c => `${c.key}:${c.src}:${c.n}${c.reason ? '(' + c.reason + ')' : ''}`).join(',') : 'null (no stat fitted)', '| TD', td ? td.ladder.map(l => l.line + '=' + Math.round(l.p * 1000) / 10).join(' ') : '-');
}
console.log('---- phantom change: rungs whose last == prev (nothing traded since the baseline) but chg != 0');
{ let tot = 0, ph = 0, big = 0, ex = [];
  for (const r of rows) { if (r.prev == null) continue; const f = M.fair(r); if (f.p == null) continue; tot++; const d = Math.round((f.p - r.prev) * 100); if (r.last === r.prev && d !== 0) { ph++; if (Math.abs(d) >= 2) { big++; if (ex.length < 6) ex.push(`${r.name} ${r.line} bid ${r.bid} ask ${r.ask} last ${r.last} prev ${r.prev} p ${f.p} chg ${d}`); } } }
  console.log({ rungsWithPrev: tot, phantom: ph, phantomAtLeast2pts: big }); ex.forEach(x => console.log('  ', x)); }
console.log('asymmetric rounding:', Math.round(-0.005 * 100), Math.round(0.005 * 100), Math.round((0.185 - 0.19) * 1000) / 1000 * 100);
