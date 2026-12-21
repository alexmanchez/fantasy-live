'use strict';
// coverage.js: the counts-only main.log line that shows whether the real league gets what the features need (test-quality audit 5.1).
const test = require('node:test');
const assert = require('node:assert');
const C = require('../coverage');
const FULL = require('./fixtures/snapshot-full.json');
const clone = o => JSON.parse(JSON.stringify(o));

test('coverage counts: starters to play, market projections by quality, props, kickoff prices, Kalshi live, Polymarket, free agents', () => {
  const c = C.counts(FULL), sides = [FULL.me, FULL.op];
  const st = sides.flatMap(s => s.S).filter(p => !p.out && ['PRE', 'LIVE'].includes(p.g.state));
  assert.strictEqual(c.starters, st.length);
  assert.strictEqual(c.mkt.good + c.mkt.thin + c.mkt.espn, st.length);
  assert.strictEqual(c.mkt.good, st.filter(p => p.mkt && p.mkt.quality === 'good').length);
  assert.ok(c.mkt.thin > 0 && c.mkt.espn > 0, JSON.stringify(c.mkt));
  assert.ok(c.rungs > 0 && c.kick > 0 && c.kick <= c.rungs, 'a started game\'s rungs, most with a kickoff price');
  assert.deepStrictEqual([c.live, c.klive, c.noDown], [2, 2, 1], 'two live games with Kalshi live data, one at a stoppage');
  assert.strictEqual(c.pm, FULL.games.filter(g => g.state !== 'post' && g.pm).length);
  assert.strictEqual(c.fa.rows, FULL.fa.rows.length); assert.strictEqual(c.fa.priced, FULL.fa.rows.filter(r => r.mkt).length);
  assert.strictEqual(c.weekly, false);
  // a settled rung is not a rung that needs a kickoff price
  const s = clone(FULL), live = new Set([...s.me.S, ...s.me.bn, ...s.op.S, ...s.op.bn].filter(p => p.g.state === 'LIVE').map(p => String(p.id)));
  const before = C.counts(s).rungs;
  for (const [id, items] of Object.entries(s.propsById)) if (live.has(id)) for (const it of items) for (const r of it.ladder || []) r.src = 'settled';
  assert.ok(before > 0); assert.strictEqual(C.counts(s).rungs, 0);
});

test('coverage line: counts only, no names; zeros are visible', () => {
  const l = C.line(C.counts(FULL));
  assert.match(l, /^coverage: \d+ starters to play, market projections \d+ good \/ \d+ thin \/ \d+ ESPN, props for \d+; kickoff prices on \d+ of \d+ live rungs; Kalshi live data for 2 of 2 live games \(no down on 1\); Polymarket for \d+ of \d+ open games; free agents \d+ rows \(\d+ priced\), \d+ D\/ST \(\d+ modelled\); season sim WITHOUT weekly projections$/);
  for (const t of FULL.teams) assert.ok(!l.includes(t.name), t.name);
  for (const p of [...FULL.me.S, ...FULL.op.S]) assert.ok(!l.includes(p.n));
  const empty = C.line(C.counts({ season: { weekly: true } }));
  assert.match(empty, /0 starters to play.*kickoff prices on 0 of 0.*free agents not loaded; season sim on weekly projections/);
  assert.match(C.line(C.counts({})), /season sim not run/);
});

test('coverage tracker: a line when the counts change, at most every 2 minutes, never the same line twice', () => {
  const t = C.tracker(), s = clone(FULL);
  assert.ok(t(s, 1000000));
  assert.strictEqual(t(s, 1000000 + 300000), null, 'unchanged');
  s.games.find(g => g.klive && g.klive.down != null).klive.down = null;
  assert.strictEqual(t(s, 1000000 + 60000), null, 'changed, but under 2 minutes after the last line');
  assert.match(t(s, 1000000 + 130000), /no down on 2/, 'changed and 2 minutes on: the new counts');
  assert.strictEqual(t(s, 1000000 + 400000), null);
  assert.strictEqual(t(null, 2000000), null);
});
