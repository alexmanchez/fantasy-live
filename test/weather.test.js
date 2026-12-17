// Game weather: weather.js (stadiums, the Open-Meteo reading, the material conditions, the per-position factors), where the factor is
// applied (liveproj.js, the ESPN parts of the D/ST model in dstproj.js) and the renderer's words (wx.js) and tiebreaker rule (gameday.js).
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { pathToFileURL } = require('url');
const WX = require('../weather');
const LP = require('../liveproj');
const DST = require('../dstproj');
const rend = f => import(pathToFileURL(path.join(__dirname, '..', 'src', 'renderer', f)).href);

const H = 3600000, KICK = Date.UTC(2026, 11, 20, 18, 0, 0);
// an hourly series around kickoff: each value is the hour ending at its time
const series = c => { const time = Array.from({ length: 48 }, (_, i) => KICK / 1000 - 12 * 3600 + i * 3600); return { time, ...Object.fromEntries(Object.keys(c).map(k => [k, time.map(t => (typeof c[k] === 'function' ? c[k](t) : c[k]))])) }; };
const calm = { temperature_2m: 55, wind_speed_10m: 6, rain: 0, showers: 0, snowfall: 0 };

test('stadium: every team has one, a neutral site and an unknown team have none, Kalshi codes are understood', () => {
  assert.strictEqual(Object.keys(WX.STADIUMS).length, 32);
  for (const [ab, s] of Object.entries(WX.STADIUMS)) { assert.ok(s[0] > 24 && s[0] < 49 && s[1] < -70 && s[1] > -123, ab); assert.ok(['open', 'dome', 'retract'].includes(s[2]), ab); }
  assert.strictEqual(WX.stadium('GB').roof, 'open');
  assert.strictEqual(WX.stadium('LAR').roof, 'dome');       // SoFi counts as indoors, as in the study (ESPN calls it outdoors)
  assert.strictEqual(WX.stadium('DAL').roof, 'retract');
  assert.strictEqual(WX.stadium('GB', true), null);
  assert.strictEqual(WX.stadium('XYZ'), null);
  assert.deepStrictEqual(WX.stadium('JAC'), WX.stadium('JAX'));
});

test('wanted: only outdoor games that are not over and kick off within six days, one per game', () => {
  const now = KICK - 2 * H;
  const g = (home, o = {}) => ({ home, kickTs: KICK, state: 'pre', neutral: false, ...o });
  const w = WX.wanted([g('GB'), g('GB'), g('DET'), g('DAL'), g('BUF', { state: 'post' }), g('KC', { kickTs: now + 8 * 86400000 }), g('PIT', { neutral: true }), g('CHI', { state: 'in', kickTs: now - H })], now);
  assert.deepStrictEqual(w.map(p => p.key.split('|')[0]), ['CHI', 'GB']);
  const u = WX.url(w);
  assert.match(u, /^https:\/\/api\.open-meteo\.com\/v1\/forecast\?latitude=41\.8623,44\.5013&longitude=-87\.6167,-88\.0622&/);
  assert.match(u, /temperature_unit=fahrenheit&wind_speed_unit=mph&precipitation_unit=mm&timeformat=unixtime/);
});

test('reading: rain and snow are summed over kickoff to 3 h 15 min later, temperature and wind are averaged', () => {
  const r = WX.reading(series({ ...calm, rain: 2, showers: 0.5, snowfall: 0.5, temperature_2m: 18, wind_speed_10m: 22 }), KICK);
  assert.deepStrictEqual(r, { temp: 18, wind: 22, rain: 8.1, snow: 0.6 });   // 3.25 h x 2.5 mm; 3.25 h x 0.5 cm = 0.64 in
  // rain that falls only before kickoff does not count
  const before = WX.reading(series({ ...calm, rain: t => (t <= KICK / 1000 ? 9 : 0) }), KICK);
  assert.strictEqual(before.rain, 0);
  // a series that ends before the game is no reading
  assert.strictEqual(WX.reading(series(calm), KICK + 40 * H), null);
  assert.strictEqual(WX.reading(null, KICK), null);
});

test('parse: one object for one place, an array for several, a missing place is left out', () => {
  const pts = [{ key: 'A', kickTs: KICK }, { key: 'B', kickTs: KICK }];
  assert.deepStrictEqual(Object.keys(WX.parse([{ hourly: series(calm) }, {}], pts)), ['A']);
  assert.deepStrictEqual(Object.keys(WX.parse({ hourly: series(calm) }, [pts[0]])), ['A']);
});

test('flags: only the four material conditions, at the study\'s thresholds', () => {
  const f = o => WX.flags({ temp: 50, wind: 5, rain: 0, snow: 0, ...o });
  assert.deepStrictEqual(f({}), []);
  assert.deepStrictEqual(f({ rain: 5.9, wind: 19, temp: 21, snow: 0.4 }), []);
  assert.deepStrictEqual(f({ rain: 6 }), ['rain']);
  assert.deepStrictEqual(f({ snow: 0.5 }), ['snow']);
  assert.deepStrictEqual(f({ wind: 20 }), ['wind']);
  assert.deepStrictEqual(f({ temp: 20 }), ['cold']);
  assert.deepStrictEqual(f({ rain: 7, wind: 25, temp: 10 }), ['rain', 'wind', 'cold']);
});

test('view: the roof indoors, the reading with its flags outdoors, nothing without a reading or at a neutral site', () => {
  assert.deepStrictEqual(WX.view('DET', false, null), { roof: 'dome' });
  assert.deepStrictEqual(WX.view('HOU', false, { temp: 5, wind: 30, rain: 9, snow: 0 }), { roof: 'retract' });
  assert.strictEqual(WX.view('GB', false, null), null);
  assert.strictEqual(WX.view('GB', true, { temp: 5, wind: 30, rain: 0, snow: 0 }), null);
  assert.deepStrictEqual(WX.view('GB', false, { temp: 5, wind: 30, rain: 0, snow: 0 }), { roof: 'open', temp: 5, wind: 30, rain: 0, snow: 0, k: ['wind', 'cold'] });
});

test('mult: the study\'s table; several conditions use the largest effect and are never added together', () => {
  const wx = k => ({ roof: 'open', k });
  assert.deepStrictEqual(WX.mult('QB', wx(['rain'])), { m: 0.734, k: 'rain' });
  assert.deepStrictEqual(WX.mult('RB', wx(['snow'])), { m: 1.064, k: 'snow' });
  assert.deepStrictEqual(WX.mult('TE', wx(['wind', 'cold'])), { m: 0.828, k: 'wind' });
  assert.deepStrictEqual(WX.mult('QB', wx(['wind', 'cold'])), { m: 0.821, k: 'cold' });
  assert.deepStrictEqual(WX.mult('K', wx(['rain', 'snow'])), { m: 0.670, k: 'snow' });
  assert.deepStrictEqual(WX.mult('D/ST', wx(['rain', 'wind'])), { m: 1.153, k: 'rain' });
  assert.strictEqual(WX.mult('D/ST', wx(['cold'])), null);   // no reliable effect in the study
  assert.strictEqual(WX.mult('QB', wx([])), null);
  assert.strictEqual(WX.mult('QB', { roof: 'dome' }), null);
  assert.strictEqual(WX.mult('QB', null), null);
});

test('the projection rule: the factor scales ESPN\'s projection for the part still to come, never points already scored', () => {
  const pre = { state: 'PRE', frac: 1 }, live = { state: 'LIVE', frac: 0.5 };
  assert.deepStrictEqual(LP.playerLive({ pos: 'QB', act: 0, proj: 20, g: pre, wx: 0.734 }), { live: 20 * 0.734, src: 'espn', wx: true });
  assert.deepStrictEqual(LP.playerLive({ pos: 'QB', act: 0, proj: 20, g: pre }), { live: 20, src: 'espn' });
  assert.deepStrictEqual(LP.playerLive({ pos: 'QB', act: 0, proj: 20, g: pre, wx: 0.734, out: true }), { live: 0, src: 'espn' });
  assert.deepStrictEqual(LP.playerLive({ pos: 'WR', act: 8, proj: 10, g: live, wx: 0.8 }), { live: 8 + 10 * 0.5 * 0.8, src: 'live', wx: true });
  assert.deepStrictEqual(LP.playerLive({ pos: 'WR', act: 8, proj: 10, g: { state: 'FINAL' }, wx: 0.8 }), { live: 8, src: 'final' });
});

test('the D/ST model: the factor scales ESPN\'s sacks and takeaways only; the market parts and ESPN\'s own figures stay', () => {
  const w = { 99: 1, 95: 2, 96: 2, 105: 6, 89: 10, 90: 7, 91: 4, 92: 1, 121: 1, 122: 0, 123: -1, 124: -4, 125: -4 };
  const st = { 99: 2.4, 95: 0.8, 96: 0.6, 105: 0.1, 120: 20 };
  const o = { name: 'Test D/ST', st, w, implied: 20, espn: 6 };
  const a = DST.project(o), b = DST.project({ ...o, wx: 1.153 });
  const part = (m, k) => m.parts.find(p => p.key === k);
  assert.strictEqual(a.wx, undefined);
  assert.strictEqual(b.wx, 1.153);
  assert.strictEqual(part(b, 'pa').pts, part(a, 'pa').pts);
  assert.strictEqual(part(b, 'td').pts, part(a, 'td').pts);
  assert.ok(Math.abs(part(b, 'sack').pts - 2.4 * 1.153) < 0.006);
  assert.ok(Math.abs(part(b, 'to').pts - 2.8 * 1.153) < 0.006);
  assert.strictEqual(part(b, 'sack').espn, 2.4);          // ESPN's own figure for the part
  assert.strictEqual(part(b, 'sack').wx, true);
  assert.ok(Math.abs(b.mean - a.mean - 5.2 * 0.153) < 0.11);
});

test('renderer wx.js: the tooltip percentages are the factors of weather.js', async () => {
  const R = await rend('wx.js');
  for (const k of Object.keys(WX.MULT)) {
    assert.deepStrictEqual(Object.keys(R.PCT[k]).sort(), Object.keys(WX.MULT[k]).sort(), k);
    for (const p of Object.keys(WX.MULT[k])) assert.strictEqual(R.PCT[k][p], Math.round((WX.MULT[k][p] - 1) * 100), `${k} ${p}`);
  }
  assert.strictEqual(R.wxPct(0.828), '−17%');
  assert.strictEqual(R.wxPct(1.153), '+15%');
  assert.strictEqual(R.condLabel('wind', { wind: 24 }), 'Wind 24 mph');
  assert.strictEqual(R.condLabel('cold', { temp: 14 }), '14°F');
  assert.strictEqual(R.readingTxt({ roof: 'open', temp: 14, wind: 24, rain: 0, snow: 0, k: [] }), '14°F, wind 24 mph, no rain or snow');
  assert.strictEqual(R.gameWxH({ wx: { roof: 'open', temp: 50, wind: 8, rain: 1, snow: 0, k: [] } }), '');   // an ordinary day: no badge
  assert.strictEqual(R.gameWxH({ wx: { roof: 'dome' } }), '');
  assert.strictEqual(R.roofTxt({ wx: { roof: 'dome' } }), ' · Dome');
  const h = R.gameWxH({ wx: { roof: 'open', temp: 14, wind: 24, rain: 0, snow: 0, k: ['wind', 'cold'] } });
  assert.match(h, /Wind 24 mph/); assert.match(h, /14°F/);
  assert.strictEqual(R.playerWxH({ pos: 'QB' }), '');
  assert.match(R.playerWxH({ pos: 'TE', proj: 14.2, wx: { m: 0.828, k: 'wind' } }), /TE −17% on ESPN&#39;s projection \(14\.2\)/);
});

test('weatherCall: weather decides only inside the study\'s window (25% with a material condition, 10% for a roof)', async () => {
  const G = await rend('gameday.js');
  const row = (id, espn, wx) => ({ id, espn, x: { id, n: 'P' + id, proj: espn, wx } });
  const none = () => null;
  assert.strictEqual(G.weatherCall([row(1, 14), row(2, 13)], none), null);                       // no weather in play
  assert.strictEqual(G.weatherCall([row(1, 14, { m: 0.8, k: 'rain' })], none), null);            // one player
  // 14.2 vs 13.5 is 5% apart: inside the window, and the wind (TE −17%) puts the other man ahead
  let c = G.weatherCall([row(2, 13.5), row(1, 14.2, { m: 0.828, k: 'wind' })], none);
  assert.strictEqual(c.a, 1); assert.strictEqual(c.b, 2); assert.strictEqual(c.win, 0.25); assert.strictEqual(c.tie, true); assert.strictEqual(c.flip, true);
  assert.ok(Math.abs(c.adj[1] - 14.2 * 0.828) < 1e-9); assert.strictEqual(c.adj[2], 13.5);
  // 20 vs 12 is 40% apart: weather is not the decider even in heavy rain
  c = G.weatherCall([row(1, 20, { m: 0.734, k: 'rain' }), row(2, 12)], none);
  assert.strictEqual(c.tie, false); assert.strictEqual(c.extreme, true); assert.strictEqual(c.flip, false);
  // indoors against an ordinary outdoor day: the 10% window, and the one indoors is named
  const roofs = { 1: { roof: 'open', k: [] }, 2: { roof: 'dome' } };
  c = G.weatherCall([row(1, 10.5), row(2, 10)], x => roofs[x.id]);
  assert.strictEqual(c.win, 0.10); assert.strictEqual(c.tie, true); assert.strictEqual(c.dome, 2); assert.strictEqual(c.extreme, false);
  assert.strictEqual(G.weatherCall([row(1, 10.5), row(2, 10)], x => ({ roof: 'dome' })), null);   // both indoors
  assert.strictEqual(G.weatherCall([row(1, 10.5), row(2, 10)], x => (x.id === 1 ? null : { roof: 'dome' })), null);   // one unknown
});
