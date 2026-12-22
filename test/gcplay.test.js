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

// RL-06: more of the play-by-play wording ESPN sends (the GameCast's input had no coverage beyond the cases above)
test('kind: touchdowns whose text carries the try, in every form ESPN writes it', async () => {
  const { kind, playHead } = await load();
  const k = (t, ty = '') => kind({ t, ty });
  const TWO_OK = ' TWO-POINT CONVERSION ATTEMPT. J.Cook rushes up the middle. ATTEMPT SUCCEEDS.', TWO_NO = ' TWO-POINT CONVERSION ATTEMPT. J.Allen pass to D.Kincaid is incomplete. ATTEMPT FAILS.';
  const XP_NO = ' T.Bass extra point is No Good, Wide Right, Center-R.Ferguson, Holder-T.Doman.', XP_BLK = ' T.Bass extra point is BLOCKED (J.Phillips), Center-R.Ferguson, Holder-T.Doman.';
  for (const tail of [XP, XP_NO, XP_BLK, TWO_OK, TWO_NO, ' (T.Bass kick)', '']) {
    assert.strictEqual(k('(Shotgun) J.Allen pass deep middle to D.Kincaid for 28 yards, TOUCHDOWN.' + tail, 'Passing Touchdown'), 'pass', tail);
    assert.strictEqual(k('J.Cook right end for 9 yards, TOUCHDOWN.' + tail, 'Rushing Touchdown'), 'rush', tail);
    assert.strictEqual(k('J.Allen scrambles left end for 6 yards, TOUCHDOWN.' + tail), 'rush', 'a scramble with no play type: ' + tail);
  }
  assert.strictEqual(playHead('J.Cook right end for 9 yards, TOUCHDOWN.' + TWO_OK), 'J.Cook right end for 9 yards, ', 'the try is not part of the play');
  assert.strictEqual(k('T.Bass 51 yard field goal is GOOD, Center-R.Ferguson, Holder-T.Doman.', 'Field Goal Good'), 'fg');
  assert.strictEqual(k('T.Bass 55 yard field goal is No Good, Wide Left, Center-R.Ferguson, Holder-T.Doman.', 'Field Goal Missed'), 'fg');
  assert.strictEqual(k('T.Bass 48 yard field goal is BLOCKED (Z.Sieler), RECOVERED by MIA-J.Phillips at MIA 40. J.Phillips for 60 yards, TOUCHDOWN.', 'Blocked Field Goal Touchdown'), 'fg');
});

test('kind: penalties, declined or enforced, with or without a play', async () => {
  const { kind } = await load();
  const k = (t, ty = '') => kind({ t, ty });
  assert.strictEqual(k('PENALTY on MIA-J.Holland, Defensive Pass Interference, 32 yards, enforced at BUF 40 - No Play.', 'Penalty'), 'pen');
  assert.strictEqual(k('(Shotgun) J.Allen pass deep left to K.Shakir for 30 yards. PENALTY on BUF-D.Dawkins, Offensive Holding, 10 yards, enforced at BUF 35 - No Play.'), 'pen', 'no play type: "No Play" in the text');
  assert.strictEqual(k('Delay of Game, 5 yards, enforced at BUF 20 - No Play.', 'Penalty'), 'pen');
  assert.strictEqual(k('J.Cook left guard to BUF 38 for 3 yards (J.Phillips). PENALTY on MIA-Z.Sieler, Unnecessary Roughness, 15 yards, enforced at BUF 38.', 'Rush'), 'rush', 'a penalty added to a run still animates the run');
  assert.strictEqual(k('J.Allen pass short middle to D.Kincaid to BUF 45 for 8 yards. PENALTY on MIA-J.Holland, Defensive Holding, declined.', 'Pass Reception'), 'pass', 'a declined penalty: the play stands');
});

test('kind: sacks, interceptions, punts and kick returns', async () => {
  const { kind } = await load();
  const k = (t, ty = '') => kind({ t, ty });
  assert.strictEqual(k('(Shotgun) J.Allen sacked at BUF 25 for -8 yards (sack split by Z.Sieler and C.Wilkins).', 'Sack'), 'sack');
  assert.strictEqual(k('(Shotgun) J.Allen sacked at BUF 25 for -8 yards (Z.Sieler).'), 'sack', 'no play type');
  assert.strictEqual(k('J.Allen sacked at BUF 30 for -5 yards (Z.Sieler). FUMBLES (Z.Sieler), recovered by BUF-D.Dawkins at BUF 28.', 'Sack'), 'sack', 'a sack-fumble the offense keeps');
  assert.strictEqual(k('J.Allen pass short right intended for K.Shakir INTERCEPTED by J.Holland at MIA 35. J.Holland to MIA 48 for 13 yards (K.Shakir).', 'Pass Interception Return'), 'int');
  assert.strictEqual(k('J.Allen pass deep left intended for K.Shakir INTERCEPTED by J.Holland at MIA 2. Touchback.'), 'int', 'no play type');
  assert.strictEqual(k('J.Bailey punts 47 yards to BUF 13, Center-B.Ferguson. K.Shakir to BUF 25 for 12 yards (J.Bailey).', 'Punt'), 'punt');
  assert.strictEqual(k('J.Bailey punts 52 yards to BUF 8, Center-B.Ferguson, out of bounds.'), 'punt');
  assert.strictEqual(k('J.Bailey punts 40 yards to BUF 20, Center-B.Ferguson. K.Shakir MUFFS catch, RECOVERED by MIA-J.Holland at BUF 18.', 'Punt'), 'punt', 'a muffed punt');
  assert.strictEqual(k('J.Bailey punt is BLOCKED by D.Hamlin, Center-B.Ferguson, RECOVERED by BUF-D.Hamlin at MIA 10.', 'Blocked Punt'), 'punt');
  assert.strictEqual(k('T.Bass kicks 65 yards from BUF 35 to MIA 0. D.Achane to MIA 27 for 27 yards (T.Johnson).', 'Kickoff'), 'kick');
  assert.strictEqual(k('T.Bass kicks 60 yards from BUF 35 to MIA 5. D.Achane for 95 yards, TOUCHDOWN.' + XP), 'kick', 'kick return touchdown with no play type');
  assert.strictEqual(k('T.Bass kicks onside 12 yards from BUF 35 to BUF 47. RECOVERED by BUF-D.Dawkins.', 'Kickoff'), 'kick', 'onside kick');
});

test('ezLayout: a name is centred on its ink, fits the span, and a short one is not spread without limit', async () => {
  const { ezLayout, EZ_SPAN, EZ_GAP } = await load();
  // uneven advances and bearings (an "I", a "W", a letter whose ink overhangs its origin)
  const G = { I: { adv: 1.6, l: .3, r: 1.3 }, W: { adv: 5.2, l: .1, r: 5.1 }, J: { adv: 3, l: -.2, r: 2.6 }, E: { adv: 3.4, l: .4, r: 3.1 } };
  for (const name of ['JEW', 'WE', 'IEEJ', 'WEWEWEWEWEWEWEW', 'EIEIEIEIEI', 'WEWEWEWE', 'I']) {
    const g = Array.from(name).map(ch => G[ch]), L = ezLayout(g, EZ_SPAN, EZ_GAP), n = g.length;
    const left = L.at[0] - g[0].adv * L.sx / 2 + g[0].l * L.sx, right = L.at[n - 1] - g[n - 1].adv * L.sx / 2 + g[n - 1].r * L.sx;
    assert.ok(Math.abs(left + right) < 1e-9, name + ': ink is centred');
    assert.ok(Math.abs(right - left - L.w) < 1e-9, name + ': w is the ink width');
    assert.ok(L.w <= EZ_SPAN + 1e-9, name + ': fits the span');
    assert.ok(L.sx > 0 && L.sx <= 1.5, name + ': letters are widened by at most 1.5x');
    for (let i = 1; i < n; i++) {
      const gap = (L.at[i] - g[i].adv * L.sx / 2) - (L.at[i - 1] + g[i - 1].adv * L.sx / 2);
      assert.ok(gap > -1e-9 && gap <= EZ_GAP + 1e-9, name + ': letter spacing within the limit');
    }
  }
  assert.ok(Math.abs(ezLayout(Array.from('WEWEWEWEWEWEWEW').map(ch => G[ch]), EZ_SPAN, EZ_GAP).w - EZ_SPAN) < 1e-9, 'a long name is condensed to exactly the span');
  assert.ok(Math.abs(ezLayout(Array.from('WEWEWEWE').map(ch => G[ch]), EZ_SPAN, EZ_GAP).w - EZ_SPAN) < 1e-9, 'a medium name is spaced out to the span');
  assert.ok(ezLayout([G.J, G.E], EZ_SPAN, EZ_GAP).w < EZ_SPAN, 'a short name stays short');
  assert.deepStrictEqual(ezLayout([], EZ_SPAN, EZ_GAP), { sx: 1, w: 0, at: [] });
});

test('GC-05: play text names six teams with other codes than the scoreboard (BLT, CLV, HST, ARZ, LA, WAS, JAC)', async () => {
  const { yardLine } = await load();
  assert.strictEqual(yardLine('BLT', 8, 'BAL', 'PIT'), 8, '"punts 32 yards to BLT 8": the BAL 8');
  assert.strictEqual(yardLine('WAS', 7, 'ATL', 'WSH'), 93, '"kicks 58 yards from ATL 35 to WAS 7"');
  assert.strictEqual(yardLine('HST', 18, 'JAX', 'HOU'), 82);
  assert.strictEqual(yardLine('CLV', 30, 'CLE', 'NYG'), 30);
  assert.strictEqual(yardLine('ARZ', 25, 'SF', 'ARI'), 75);
  assert.strictEqual(yardLine('LA', 40, 'LAR', 'SEA'), 40);
  assert.strictEqual(yardLine('JAC', 20, 'JAX', 'HOU'), 20);
  assert.strictEqual(yardLine('BLT', 8, 'MIA', 'BUF'), null, 'an alias of a team that is not in this game');
  assert.strictEqual(yardLine('WAS', 7, 'WAS', 'NYG'), 7, 'a scoreboard that already uses the text code');
});

test('kind: untyped period ends, timeouts, warnings and notes are not plays; untyped kickoffs and wiped-out touchdowns (GC-13)', async () => {
  const { kind } = await load();
  const k = (t, ty = '') => kind({ t, ty });
  assert.strictEqual(k('END QUARTER 1', 'End Period'), 'none');
  assert.strictEqual(k('End of 3rd quarter.'), 'none');
  assert.strictEqual(k('END GAME', 'End of Game'), 'none');
  assert.strictEqual(k('Timeout #1 by BUF at 06:12.', 'Timeout'), 'none');
  assert.strictEqual(k('Timeout called by BUF.'), 'none');
  assert.strictEqual(k('Two-Minute Warning', 'Two-minute warning'), 'none');
  assert.strictEqual(k('Injury update: K.Shakir has returned to the game.'), 'none');
  assert.strictEqual(k('Charlie Kicker kicks off from NO 35. Touchback.'), 'kick');
  assert.strictEqual(k('J.Allen pass short right to K.Shakir for 12 yards, TOUCHDOWN NULLIFIED by Penalty. PENALTY on BUF-D.Dawkins, Offensive Holding, 10 yards, enforced at MIA 12 - No Play.'), 'pen');
  // what must not change: a timeout or an injury note inside a real play's text, a run to the end zone
  assert.strictEqual(k('J.Allen pass short right to K.Shakir to MIA 30 for 12 yards (J.Holland). MIA challenged the pass completion ruling, and the play was Upheld. The ruling on the field stands. (Timeout #1 at 06:12.)', 'Pass Reception'), 'pass');
  assert.strictEqual(k('(Shotgun) J.Allen pass deep middle to K.Shakir to MIA 40 for 24 yards (J.Holland). ** Injury Update: MIA-J.Holland has returned to the game.', 'Pass Reception'), 'pass');
  assert.strictEqual(k('J.Cook left end to MIA 40 for 5 yards.'), 'rush');
  assert.strictEqual(k('J.Allen pass incomplete to the end zone'), 'inc');
});

test('GC-07: the live drive gives possession only when its last play ended at the ball and kept the ball', async () => {
  const { driveHasBall } = await load();
  const ko = { s: 35, e: 70, y: 29, ty: 'Kickoff', dd: '', t: 'X.Kicker kicks 64 yards from NO 35 to TB 1. Y.Returner to TB 30 for 29 yards.' };
  const D = (plays, o = {}) => ({ live: true, result: '', away: false, plays, ...o });
  assert.strictEqual(driveHasBall(D([ko]), 70), true, 'right after the kickoff: the receiving team');
  assert.strictEqual(driveHasBall(D([ko]), 60), false, 'the ball is somewhere else: this drive is not the one at the ball');
  assert.strictEqual(driveHasBall(D([ko], { live: false }), 70), false, 'a drive that is over');
  assert.strictEqual(driveHasBall(D([ko], { result: 'Touchdown' }), 70), false);
  assert.strictEqual(driveHasBall(D([]), 70), false);
  assert.strictEqual(driveHasBall(null, 70), false);
  const punt = { s: 40, e: 8, y: 32, ty: 'Punt', dd: '4th & 9 at BAL 40', t: 'A.Punter punts 32 yards to BLT 8.' };
  assert.strictEqual(driveHasBall(D([punt]), 8), false, 'a punt hands the ball over');
  assert.strictEqual(driveHasBall(D([{ s: 44, e: 44, y: 0, ty: 'Pass Incompletion', dd: '4th & 3 at JAX 44', t: 'E.Passer pass incomplete.' }]), 44), false, 'a 4th-down play may have');
  assert.strictEqual(driveHasBall(D([{ s: 30, e: 45, y: 0, ty: 'Pass Interception Return', dd: '2nd & 10 at BAL 30', t: 'G.Passer pass INTERCEPTED by J.Safety at BAL 45.' }]), 45), false);
  assert.strictEqual(driveHasBall(D([{ s: 70, e: 66, y: 4, ty: 'Rush', dd: '1st & 10 at TB 30', t: 'N.Back up the middle to TB 34 for 4 yards.' }]), 66), true);
});
