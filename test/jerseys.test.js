const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const load = () => import(pathToFileURL(path.join(__dirname, '..', 'src', 'renderer', 'jerseys.js')).href);
const NFL = 'ARI ATL BAL BUF CAR CHI CIN CLE DAL DEN DET GB HOU IND JAX KC LV LAC LAR MIA MIN NE NO NYG NYJ PHI PIT SF SEA TB TEN WSH'.split(' ');

test('jerseys: every NFL team has a jersey whose number reads on it', async () => {
  const { jersey, contrast } = await load();
  assert.strictEqual(NFL.length, 32);
  for (const ab of NFL) {
    const j = jersey(ab, '#123456', '#654321');
    assert.notStrictEqual(j.body.toLowerCase(), '#123456', ab + ' comes from the table, not from the fallback');
    for (const k of ['body', 'num', 'trim']) assert.match(j[k], /^#[0-9A-F]{6}$/i, ab + ' ' + k);
    assert.ok(contrast(j.body, j.num) >= 3, `${ab}: number ${j.num} on ${j.body}`);
  }
});

test('jerseys: both spellings of a team give the same jersey, in any case', async () => {
  const { jersey } = await load();
  assert.deepStrictEqual(jersey('WAS'), jersey('WSH'));
  assert.deepStrictEqual(jersey('JAC'), jersey('JAX'));
  assert.deepStrictEqual(jersey('kc'), jersey('KC'));
});

test('jerseys: an unknown team is drawn from ESPN\'s colours, and the number never disappears into the jersey', async () => {
  const { jersey, contrast } = await load();
  assert.deepStrictEqual(jersey('XYZ', '#112233', '#ffcc00'), { body: '#112233', num: '#ffcc00', trim: '#ffcc00' });
  const dark = jersey('XYZ', '#101010', '#181818');
  assert.strictEqual(dark.num, '#ffffff');
  const light = jersey('XYZ', '#f4f4f4', '#ffffff');
  assert.ok(contrast(light.body, light.num) >= 3);
  const none = jersey('', 'javascript:x', null);
  assert.match(none.body, /^#[0-9a-f]{6}$/i);
  assert.match(none.trim, /^#[0-9a-f]{6}$/i);
});
