// shared helpers for the Sweat scenarios
const clone = o => JSON.parse(JSON.stringify(o));
// turn extra games of the fixture into live games (copies sit/klive/drive/drives of the one real live game)
const BASE_SRC = (() => { const fs = require('fs'), p = 'C:/Users/user/FantasyLive/qa/fixtures/live/'; const f = fs.readdirSync(p).filter(x => x.endsWith('.json')).sort().pop(); return JSON.parse(fs.readFileSync(p + f, 'utf8')).games.find(g => g.state === 'in'); })();
function live4(s, ids, SRC) {
  const src = SRC || BASE_SRC;
  ids = ids || ['401873079', '401873080', '401873081', '401873082'];
  const out = [src.id];
  for (const g of s.games) if (ids.includes(g.id)) {
    Object.assign(g, { state: 'in', detail: src.detail, period: src.period, clock: src.clock, clockSec: src.clockSec, stName: src.stName, stDesc: src.stDesc, half: false,
      sit: clone(src.sit), klive: clone(src.klive), drive: clone(src.drive), drives: clone(src.drives), kalshi: clone(src.kalshi), pm: clone(src.pm), mine: true });
    g.klive.pos = 30 + Math.floor(Math.random() * 40);
    out.push(g.id);
  }
  for (const side of [s.me, s.op]) for (const p of [...side.S, ...side.bn]) if (ids.includes(p.g.gid)) { p.g.state = 'LIVE'; p.g.frac = 0.4; }
  return out;
}
const live = s => s.games.find(g => g.state === 'in');
module.exports = { clone, live4, live };
