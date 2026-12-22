'use strict';
// The link behind a prop line's venue (src/renderer/venuelink.js). ES module, loaded with import().
const test = require('node:test'), assert = require('node:assert');
const path = require('path'), { pathToFileURL } = require('url');
const G = require('../guards');
const load = () => import(pathToFileURL(path.join(__dirname, '..', 'src', 'renderer', 'venuelink.js')).href);

test('a Kalshi rung links to its event page on kalshi.com', async () => {
  const { venueUrl } = await load();
  assert.strictEqual(venueUrl({ venue: 'Kalshi', ticker: 'KXNFLTD-26DEC21KCNE-KCTKELCE87-2' }), 'https://kalshi.com/markets/kxnfltd/kxnfltd-26dec21kcne');
  assert.strictEqual(venueUrl({ ticker: 'KXNFLRECYDS-26DEC21KCNE-KCTKELCE87-60' }), 'https://kalshi.com/markets/kxnflrecyds/kxnflrecyds-26dec21kcne');
});
test('a Polymarket rung links to the game event by its slug', async () => {
  const { venueUrl } = await load();
  assert.strictEqual(venueUrl({ venue: 'Polymarket', ticker: null, slug: 'nfl-kc-ne-2026-12-21' }), 'https://polymarket.com/event/nfl-kc-ne-2026-12-21');
  assert.strictEqual(venueUrl({ venue: 'Polymarket', ticker: null }), null);
});
test('nothing is linked for an odd ticker or slug, and every link passes the main process guard', async () => {
  const { venueUrl } = await load();
  for (const m of [null, {}, { ticker: 'KXNFLTD' }, { ticker: 'kxnfltd-a-b' }, { ticker: 'KXNFLTD-../x' }, { ticker: 7 },
    { venue: 'Polymarket', slug: 'a/b' }, { venue: 'Polymarket', slug: '../x' }, { venue: 'Polymarket', slug: 'A?b' }]) assert.strictEqual(venueUrl(m), null);
  for (const m of [{ ticker: 'KXNFLTD-26DEC21KCNE-KCTKELCE87-2' }, { venue: 'Polymarket', slug: 'nfl-kc-ne-2026-12-21' }]) assert.ok(G.okExternalUrl(venueUrl(m)));
});
