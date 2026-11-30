// Builds test/fixtures/d-four-live.json from the sanitised snapshot-live.json: four of my games are in progress.
const fs = require('fs'), path = require('path');
const F = path.resolve(__dirname, '..', '..', '..', '..', 'test', 'fixtures');
const s = JSON.parse(fs.readFileSync(path.join(F, 'snapshot-live.json'), 'utf8'));
let n = 0;
for (const g of s.games.filter(x => x.mine)) {
  if (n >= 4) break;
  Object.assign(g, { state: 'in', detail: '4:12 - 2nd', period: 2, clockSec: 252, half: false, stName: 'STATUS_IN_PROGRESS' });
  g.away.score = 10 + n * 3; g.home.score = 7 + n * 4;
  g.sit = { dd: '2nd & 7 at ' + g.home.ab + ' 35', sdd: '', poss: g.home.id, possText: g.home.ab + ' 35', red: false, last: 'Pass complete for 6 yards', driveStart: '', driveDesc: '' };
  for (const side of [s.me, s.op]) for (const p of [...side.S, ...(side.bn || [])]) if (p.g.gid === g.id) { p.g.state = 'LIVE'; p.g.clock = '4:12 - 2nd'; }
  n++;
}
for (const side of [s.me, s.op]) { side.liveN = side.S.filter(p => p.g.state === 'LIVE').length; side.leftN = side.S.filter(p => p.g.state === 'PRE').length; side.doneN = side.S.filter(p => p.g.state === 'FINAL').length; }
fs.writeFileSync(path.join(F, 'd-four-live.json'), JSON.stringify(s));
console.log('live games', s.games.filter(g => g.state === 'in').length);
