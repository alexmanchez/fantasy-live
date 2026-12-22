'use strict';
// TQ-04 / TQ-05: snapshot-full.json (built from the synthetic world, test/fixtures/world.js) must hold the shape of a real game day:
// every key path the renderer reads, the values that are null live (a stoppage's down and distance, a rung without a price, a game
// without Polymarket ...) and the enum values seen live (a started game's props "vs kickoff", a settled rung, a thin projection, a
// bench D/ST on the live model, catch-up and points-allowed feed items ...). The list, test/fixtures/live-states.json, holds shapes and
// plain enum words only; it is written from a real snapshot by test/fixtures/live-states.js. fixture-shape.test.js only compares the
// fixture with the world that made it, so it cannot see a state the world never produces: this test can.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), path = require('path');
const { shape } = require('./fixtures/live-states');
const LIVE = require('./fixtures/live-states.json');
const FULL = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'snapshot-full.json'), 'utf8'));

// What the world does not produce yet, each with the reason. The test fails when one of these becomes covered (remove it then).
const KNOWN_GAPS = {
  nulls: ['feed[].oppTot'],                         // a feed item whose opponent total was unknown (an item restored from an older feed.json)
  enums: {
    'season.phase': ['playoffs'],                   // the world's season is in its last regular week; the playoff fixture is w4a-snapshot-postseason.json
    'props.<side>[].pos': ['D/ST', 'K']             // a kicker or D/ST with prop rows on the Player props card
  }
};

function gaps() {
  const F = shape(FULL);
  const paths = LIVE.paths.filter(p => !F.has(p));
  const nulls = LIVE.nulls.filter(p => !(F.has(p) && F.get(p).types.has('null')));
  const enums = {};
  for (const [p, vals] of Object.entries(LIVE.enums)) { const f = F.get(p), miss = vals.filter(v => !f || !f.vals.has(v)); if (miss.length) enums[p] = miss; }
  return { paths, nulls, enums };
}

test('snapshot-full.json holds every key path, null and enum value of a real game day (TQ-04, TQ-05)', () => {
  assert.ok(LIVE.paths.length > 500 && LIVE.nulls.length > 20 && Object.keys(LIVE.enums).length > 40, 'the list is a real game day\'s');
  assert.deepStrictEqual(gaps(), { paths: [], nulls: KNOWN_GAPS.nulls, enums: KNOWN_GAPS.enums },
    'extend test/fixtures/world.js until snapshot-full.json carries the missing state, then node test/fixtures/make-full.js (or remove a gap that is now covered)');
});

test('the live states that broke this month are in the fixture by name', () => {
  const F = shape(FULL), has = (p, v) => F.has(p) && (v === null ? F.get(p).types.has('null') : F.get(p).vals.has(v));
  assert.ok(has('games[].klive.down', null) && has('games[].klive.yfd', null), 'Kalshi live data at a stoppage: no down or distance');
  assert.ok(has('propsById.#[].main.chgBase', 'kickoff') && has('propsById.#[].ladder[].chgBase', 'kickoff'), 'a started game\'s props measured against kickoff');
  assert.ok(has('propsById.#[].ladder[].src', 'settled') && has('propsById.#[].ladder[].status', 'finalized'), 'a settled rung');
  assert.ok(has('propsById.#[].ladder[].p', null), 'a rung without a price');
  assert.ok(has('<player>.liveSrc', 'model') && has('<player>.liveSrc', 'bye') && has('<player>.liveSrc', 'final'), 'bench and opponent players in every live state');
  assert.ok(has('<player>.mkt.quality', 'thin') && has('fa.rows[].src', 'partial'), 'thin and partial market projections');
  assert.ok(F.has('feed[].catchup') && F.has('feed[].allowed') && has('feed[].kind', 'xp'), 'catch-up, points-allowed and extra-point feed items');
  assert.ok(has('games[].pm', null) && has('games[].pm.fair.<team>.src', 'last'), 'a game without Polymarket, a Polymarket side priced from its last trade');
  assert.ok(has('games[].wx.roof', 'retract') && has('games[].wx.roof', 'dome'));
});

test('live-states.json holds shapes and plain words only', () => {
  const txt = JSON.stringify(LIVE);
  for (const p of [...LIVE.paths, ...LIVE.nulls, ...Object.keys(LIVE.enums)]) assert.match(p, /^[A-Za-z0-9_$<>#.[\]]+$/, p);
  for (const v of Object.values(LIVE.enums).flat()) assert.match(v, /^[A-Za-z][A-Za-z_ ()/+-]{0,23}$/, v);
  assert.ok(!/espn_s2|SWID|https?:|\{[0-9A-F-]{8,}/i.test(txt));
});
