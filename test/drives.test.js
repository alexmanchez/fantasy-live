'use strict';
// drives.js: ESPN's drive list in the field frame (x = yards from the away goal line). ESPN measures some spots from the team that has
// the ball AFTER the play (GC-01); the rows below are shaped like real ESPN rows (synthetic players) with the yardsToEndzone values
// ESPN sent for them.
const test = require('node:test');
const assert = require('node:assert');
const { conv, labelX } = require('../drives');

// BAL at PIT: BAL is away (x counts from BAL's goal line), PIT home
const G = { away: { id: '33', ab: 'BAL' }, home: { id: '23', ab: 'PIT' } };
const pl = (y0, y1, dd, ty, t, sy = 0, extra = {}) => ({ start: { yardsToEndzone: y0, downDistanceText: dd, ...(extra.start || {}) }, end: { yardsToEndzone: y1, ...(extra.end || {}) }, statYardage: sy, type: { text: ty }, text: t, scoringPlay: !!extra.sc });
const drv = (team, result, plays, start = {}) => ({ id: 'd' + Math.random().toString(36).slice(2, 7), team: { id: team === 'BAL' ? '33' : '23', abbreviation: team, logos: [] }, displayResult: result, description: '', start, plays });

test('labelX reads "at BAL 40", "BAL 40" and "at 50" into the field frame', () => {
  assert.strictEqual(labelX('4th & 9 at BAL 40', G), 40);
  assert.strictEqual(labelX('PIT 8', G), 92);
  assert.strictEqual(labelX('2nd & 3 at 50', G), 50);
  assert.strictEqual(labelX('1st & 10', G), null, 'no spot in the text');
  assert.strictEqual(labelX('1st & 10 at KC 20', G), null, 'a team that is not in this game');
  assert.strictEqual(labelX('', G), null);
});

test('GC-01: a punt is read from the receiving team: from the BAL 40 to the BAL 8, not from the PIT 40 to the PIT 8', () => {
  // PIT (home) punts at the BAL 40: ESPN sent start 60 and end 92, both from BAL's side
  const d = conv(drv('PIT', 'Punt', [
    pl(35, 40, '4th & 4 at BAL 35', 'Penalty', '(Shotgun) PENALTY on PIT, Delay of Game, 5 yards, enforced at BLT 35 - No Play.', -5),
    pl(60, 92, '4th & 9 at BAL 40', 'Punt', 'A.Punter punts 32 yards to BLT 8, Center-B.Snapper, out of bounds.', 0)]), G);
  assert.deepStrictEqual([d.plays[0].s, d.plays[0].e], [35, 40], 'the penalty before it: offense frame');
  const p = d.plays[1];
  assert.strictEqual(p.s, 40, 'start: the BAL 40');
  assert.strictEqual(p.e, 8, 'end: the BAL 8');
  assert.ok(p.e < p.s, 'the ball travels toward the BAL goal line (PIT drives toward x = 0)');
});

test('GC-01: a punt without a spot in its text still uses the receiving team\'s side (the rule ESPN follows)', () => {
  const d = conv(drv('PIT', 'Punt', [pl(60, 92, '4th & 9', 'Punt', 'A.Punter punts 32 yards.', 0)]), G);
  assert.deepStrictEqual([d.plays[0].s, d.plays[0].e], [40, 8]);
  // the same for an away team that punts: BAL at its own 30 (ESPN: start 30 from PIT's side), to the PIT 25 (end 75 from PIT's side)
  const b = conv(drv('BAL', 'Punt', [pl(30, 75, '4th & 2', 'Punt', 'C.Punter punts 45 yards.', 0)]), G);
  assert.deepStrictEqual([b.plays[0].s, b.plays[0].e], [30, 75]);
});

test('GC-01: a turnover on downs ends on the same spot (an incompletion is 0 yards, not a 12-yard loss)', () => {
  // PIT (home) incomplete on 4th down at the BAL 44: ESPN sent start 44 (from PIT) and end 56 (from BAL, who has the ball now)
  const d = conv(drv('PIT', 'Downs', [pl(42, 44, '3rd & 1 at BAL 42', 'Rush', 'D.Back up the middle to BLT 44 for -2 yards.', -2), pl(44, 56, '4th & 3 at BAL 44', 'Pass Incompletion', '(Shotgun) E.Passer pass incomplete short right to F.Wide.', 0)]), G);
  assert.deepStrictEqual([d.plays[1].s, d.plays[1].e], [44, 44]);
  assert.deepStrictEqual([d.plays[0].s, d.plays[0].e], [42, 44], 'the play before it: the next play\'s spot confirms the offense frame');
});

test('GC-01: a live drive\'s 4th-down stop before ESPN names the result: the reading that fits the 0 yards', () => {
  const d = conv(drv('PIT', '', [pl(44, 56, '4th & 3', 'Pass Incompletion', 'E.Passer pass incomplete short right.', 0)]), G);
  assert.deepStrictEqual([d.plays[0].s, d.plays[0].e], [44, 44]);
  // a 4th-down conversion keeps the offense frame: 5 yards from the BAL 44 to the BAL 39
  const c = conv(drv('PIT', '', [pl(44, 39, '4th & 3', 'Rush', 'D.Back up the middle to BLT 39 for 5 yards.', 5)]), G);
  assert.deepStrictEqual([c.plays[0].s, c.plays[0].e], [44, 39]);
});

test('GC-01: an interception and a lost fumble end on the other team\'s reading', () => {
  // BAL (away) throws from its own 30 (yardsToEndzone 70); PIT intercepts at the BAL 45 and returns to the BAL 40: end 40 from PIT's side
  const i = conv(drv('BAL', 'Interception', [pl(70, 40, '2nd & 10 at BAL 30', 'Pass Interception Return', 'G.Passer pass deep left intended for H.Wide INTERCEPTED by J.Safety at BAL 45. J.Safety to BLT 40 for 5 yards.', 0)]), G);
  assert.deepStrictEqual([i.plays[0].s, i.plays[0].e], [30, 40]);
  // PIT (home) fumbles at the BAL 20, BAL recovers there: end 80 from BAL's side (BAL at its own 20)
  const f = conv(drv('PIT', 'Fumble', [pl(25, 80, '1st & 10 at BAL 25', 'Fumble Recovery (Opponent)', 'D.Back up the middle to BLT 20 for 5 yards. FUMBLES, RECOVERED by BLT-K.Lineman at BLT 20.', 5)]), G);
  assert.deepStrictEqual([f.plays[0].s, f.plays[0].e], [25, 20]);
  // a fumble the offense keeps stays in the offense frame
  const o = conv(drv('PIT', '', [pl(25, 22, '1st & 10 at BAL 25', 'Fumble Recovery (Own)', 'E.Passer FUMBLES, recovered by PIT-E.Passer at BLT 22.', 3), pl(22, 22, '2nd & 7 at BAL 22', 'Pass Incompletion', 'E.Passer pass incomplete.', 0)]), G);
  assert.deepStrictEqual([o.plays[0].s, o.plays[0].e], [25, 22]);
});

test('GC-01 / GC-11: a kickoff starts at the kicking team\'s 35 and the drive starts where the return ended', () => {
  // PIT (home) receives: ESPN sent start 65 (from BAL, who kicks) and end 70 (from PIT: the PIT 30); its drive text reads "PIT 0"
  const d = conv(drv('PIT', '', [pl(65, 70, '', 'Kickoff', 'L.Kicker kicks 64 yards from BLT 35 to PIT 1. M.Returner to PIT 30 for 29 yards.', 29)], { text: 'PIT 0', yardLine: 0, period: { number: 3 } }), G);
  assert.deepStrictEqual([d.plays[0].s, d.plays[0].e], [35, 70]);
  assert.strictEqual(d.start, 70, 'the drive starts at the PIT 30');
  assert.strictEqual(d.startText, 'PIT 30');
  assert.strictEqual(d.q, 3);
});

test('ordinary scrimmage plays and touchdowns keep the offense frame', () => {
  const d = conv(drv('BAL', 'Touchdown', [pl(75, 68, '1st & 10 at BAL 25', 'Rush', 'N.Back up the middle to BLT 32 for 7 yards.', 7), pl(68, 0, '2nd & 3 at BAL 32', 'Passing Touchdown', 'G.Passer pass deep left to H.Wide for 68 yards, TOUCHDOWN.', 68, { sc: true })], { text: 'BAL 25', yardLine: 25 }), G);
  assert.deepStrictEqual(d.plays.map(p => [p.s, p.e]), [[25, 32], [32, 100]]);
  assert.strictEqual(d.start, 25); assert.strictEqual(d.startText, 'BAL 25'); assert.strictEqual(d.away, true);
  assert.strictEqual(d.plays[1].sc, true);
  // timeouts and period ends are not plays
  const t = conv(drv('BAL', '', [pl(75, 75, '', 'Timeout', 'Timeout #1 by BAL at 06:12.'), pl(75, 70, '1st & 10 at BAL 25', 'Rush', 'N.Back for 5 yards.', 5)]), G);
  assert.strictEqual(t.plays.length, 1);
});
