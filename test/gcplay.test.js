'use strict';
// GameCast play reading (src/renderer/gcplay.js): the kind of each play-by-play row and the yard-line / direction helpers.
// The module is an ES module with no DOM, loaded here with import().
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { pathToFileURL } = require('url');
const load = () => import(pathToFileURL(path.join(__dirname, '..', 'src', 'renderer', 'gcplay.js')).href);
const XP = ' T.Bass extra point is GOOD, Center-R.Ferguson, Holder-T.Doman.';

test('kind: ordinary plays', async () => {
  const { kind } = await load();
  const k = (t, ty = '') => kind({ t, ty });
  assert.strictEqual(k('(Shotgun) J.Allen pass short right to K.Shakir to MIA 30 for 12 yards (J.Holland).', 'Pass Reception'), 'pass');
  assert.strictEqual(k('J.Allen pass incomplete deep left to K.Shakir.', 'Pass Incompletion'), 'inc');
  assert.strictEqual(k('J.Cook up the middle to BUF 40 for 3 yards (J.Phillips).', 'Rush'), 'rush');
  assert.strictEqual(k('J.Cook left tackle to BUF 31 for 2 yards.'), 'rush');
  assert.strictEqual(k('T.Tagovailoa sacked at MIA 32 for -7 yards (G.Rousseau).', 'Sack'), 'sack');
  assert.strictEqual(k('(Shotgun) PENALTY on BUF-D.Dawkins, False Start, 5 yards, enforced at BUF 40 - No Play.', 'Penalty'), 'pen');
  assert.strictEqual(k('J.Allen pass short left to K.Shakir for 9 yards. PENALTY on BUF, Offensive Holding, 10 yards - No Play.', 'Penalty'), 'pen', 'the type wins over the text');
  assert.strictEqual(k('J.Bailey punts 44 yards to BUF 18, fair catch by K.Shakir.', 'Punt'), 'punt');
  assert.strictEqual(k('T.Bass kicks 65 yards from BUF 35 to end zone, Touchback.', 'Kickoff'), 'kick');
  assert.strictEqual(k('T.Bass 42 yard field goal is GOOD, Center-R.Ferguson, Holder-T.Doman.', 'Field Goal Good'), 'fg');
  assert.strictEqual(k('J.Allen pass deep right intended for K.Shakir INTERCEPTED by J.Holland at MIA 20.', 'Pass Interception Return'), 'int');
  assert.strictEqual(k('J.Cook up the middle to BUF 40 for 3 yards. FUMBLES (J.Phillips), RECOVERED by MIA-J.Holland at BUF 41.', 'Fumble Recovery (Opponent)'), 'rush', 'a fumble after a run still animates as the run');
});

test('kind: a touchdown animates as its play even when the text carries the conversion (SW-01, FT-03)', async () => {
  const { kind } = await load();
  const k = (t, ty = '') => kind({ t, ty });
  assert.strictEqual(k('J.Cook up the middle for 5 yards, TOUCHDOWN.' + XP, 'Rushing Touchdown'), 'rush');
  assert.strictEqual(k('J.Allen pass short right to K.Shakir for 12 yards, TOUCHDOWN.' + XP, 'Passing Touchdown'), 'pass');
  assert.strictEqual(k('J.Allen pass short right to K.Shakir for 12 yards, TOUCHDOWN.' + XP), 'pass', 'also with no play type');
  assert.strictEqual(k('J.Cook left end for 2 yards, TOUCHDOWN. TWO-POINT CONVERSION ATTEMPT. J.Allen pass to K.Shakir is complete. ATTEMPT SUCCEEDS.', 'Rushing Touchdown'), 'rush');
  assert.strictEqual(k('T.Tagovailoa pass short left intended for T.Hill INTERCEPTED by J.Holland at MIA 30. J.Holland for 30 yards, TOUCHDOWN.' + XP, 'Interception Return Touchdown'), 'int', 'pick-six');
  assert.strictEqual(k('T.Tagovailoa sacked at MIA 32 for -7 yards (G.Rousseau). FUMBLES (G.Rousseau), RECOVERED by BUF-E.Oliver at MIA 30. E.Oliver for 30 yards, TOUCHDOWN.' + XP, 'Fumble Return Touchdown'), 'sack', 'sack-fumble returned for a touchdown');
  assert.strictEqual(k('J.Bailey punts 50 yards to BUF 20. K.Shakir for 80 yards, TOUCHDOWN.' + XP, 'Punt Return Touchdown'), 'punt');
  assert.strictEqual(k('J.Sanders kicks 65 yards from MIA 35 to BUF 0. K.Shakir for 100 yards, TOUCHDOWN.' + XP, 'Kickoff Return Touchdown'), 'kick');
});

test('kind: none only when the play itself is an extra point, a two-point try, a kneel or a spike', async () => {
  const { kind } = await load();
  const k = (t, ty = '') => kind({ t, ty });
  assert.strictEqual(k('T.Bass extra point is GOOD, Center-R.Ferguson, Holder-T.Doman.', 'Extra Point Good'), 'none');
  assert.strictEqual(k('TWO-POINT CONVERSION ATTEMPT. J.Allen pass to K.Shakir is complete. ATTEMPT SUCCEEDS.', 'Two-point pass'), 'none');
  assert.strictEqual(k('TWO-POINT CONVERSION ATTEMPT. J.Cook rushes up the middle. ATTEMPT FAILS.'), 'none');
  assert.strictEqual(k('J.Allen kneels to BUF 44 for -1 yards.', 'Rush'), 'none');
  assert.strictEqual(k('J.Allen spiked the ball to stop the clock.', 'Pass Incompletion'), 'none');
});

test('kind: a reversed play is its final ruling', async () => {
  const { kind, finalText, playHead } = await load();
  const rev = 'J.Allen pass short right to K.Shakir for 12 yards, TOUCHDOWN. The Replay Official reviewed the pass completion ruling, and the play was REVERSED. J.Allen pass incomplete short right to K.Shakir.';
  assert.strictEqual(kind({ t: rev, ty: 'Pass Incompletion' }), 'inc');
  assert.strictEqual(kind({ t: rev }), 'inc');
  assert.strictEqual(finalText(rev), 'J.Allen pass incomplete short right to K.Shakir.');
  const up = 'J.Cook up the middle to MIA 1 for 4 yards. The Replay Official reviewed the short of the goal line ruling, and the play was REVERSED. J.Cook up the middle for 5 yards, TOUCHDOWN.' + XP;
  assert.strictEqual(kind({ t: up, ty: 'Rushing Touchdown' }), 'rush');
  assert.strictEqual(playHead(up), 'J.Cook up the middle for 5 yards, ');
  assert.strictEqual(finalText('J.Cook rushed. The ruling was reversed.'), 'J.Cook rushed. The ruling was reversed.', 'nothing after the reversal: keep the text');
});

test('yard lines and direction', async () => {
  const { toOff, yardLine } = await load();
  assert.strictEqual(yardLine('MIA', 32, 'MIA', 'BUF'), 32, "the away team's side counts from the away goal line");
  assert.strictEqual(yardLine('BUF', '18', 'MIA', 'BUF'), 82);
  assert.strictEqual(yardLine('BUF', 'end zone', 'MIA', 'BUF'), 103);
  assert.strictEqual(yardLine('MIA', 'endzone', 'MIA', 'BUF'), -3);
  assert.strictEqual(yardLine('KC', 20, 'MIA', 'BUF'), null);
  assert.strictEqual(yardLine('MIA', 'x', 'MIA', 'BUF'), null);
  assert.strictEqual(toOff(30, 1), 30, 'away offense drives toward 100 already');
  assert.strictEqual(toOff(30, -1), 70, 'home offense is mirrored');
});

test('newPlay: counts plays, so an edited previous text or an identical repeat still animates the new play (SW-13)', async () => {
  const { newPlay, playKey } = await load();
  const p = (s, e, t) => ({ s, e, t }), prev = pl => ({ n: pl.length, last: playKey(pl[pl.length - 1]), spot: pl[pl.length - 1].s + '|' + pl[pl.length - 1].e });
  const a = [p(25, 30, 'run'), p(30, 42, 'pass')];
  assert.strictEqual(newPlay(a, null), -1, 'first look: nothing is new');
  assert.strictEqual(newPlay(a, prev(a)), -1);
  assert.strictEqual(newPlay([...a, p(42, 45, 'run 2')], prev(a)), 2);
  assert.strictEqual(newPlay([a[0], p(30, 42, 'pass ** Injury Update: K.Shakir has returned'), p(42, 45, 'run 2')], prev(a)), 2, 'previous text edited in the same update');
  const inc = [p(25, 25, 'pass incomplete')];
  assert.strictEqual(newPlay([...inc, p(25, 25, 'pass incomplete')], prev(inc)), 1, 'two identical plays in a row');
  // capped list (same length): the old last play moved up one place
  assert.strictEqual(newPlay([a[1], p(42, 45, 'run 2')], prev(a)), 1);
  assert.strictEqual(newPlay([p(30, 42, 'pass, edited'), p(42, 45, 'run 2')], prev(a)), 1);
  assert.strictEqual(newPlay([a[0], p(30, 42, 'pass, edited')], prev(a)), -1, 'only the text of the last play changed: not a new play');
});
