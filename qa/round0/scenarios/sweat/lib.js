// helpers shared by the Sweat scenarios
const clone = o => JSON.parse(JSON.stringify(o));
// Turn game idx (default: the first game) of a snapshot into a live game with full situation data.
function goLive(s, id, o = {}) {
  const g = s.games.find(x => x.id === id) || s.games[0];
  g.state = 'in'; g.half = !!o.half; g.stName = o.stName || (o.half ? 'STATUS_HALFTIME' : 'STATUS_IN_PROGRESS'); g.stDesc = o.stDesc || '';
  g.period = o.period || 3; g.clock = o.clock || '8:41'; g.clockSec = o.clockSec != null ? o.clockSec : 521;
  g.detail = o.detail || `${g.clock} - ${g.period > 4 ? 'OT' : ['', '1st', '2nd', '3rd', '4th'][g.period]}`;
  g.mine = true;
  g.away.score = o.as != null ? o.as : 13; g.home.score = o.hs != null ? o.hs : 17;
  const poss = o.poss === 'home' ? g.home : g.away;
  g.sit = { dd: o.dd != null ? o.dd : '2nd & 7 at CLE 22', sdd: '', poss: o.noPoss ? null : poss.id, possText: o.possText != null ? o.possText : 'CLE 22', down: 2, dist: 7, red: !!o.red, last: o.last || 'D.Watson pass short left to J.Cooper for 6 yards (T.Smith).', driveStart: o.driveStart || 'LV 40', driveDesc: o.driveDesc || '4 plays, 38 yards, 2:10' };
  g.klive = o.klive === null ? null : { away: g.away.score, home: g.home.score, clock: g.clock, quarter: g.period, status: o.half ? 'halftime' : 'live', review: false, toA: 2, toH: 3, down: 2, yfd: 7, goal: false, pos: 78, possHome: o.poss === 'home', last: o.last || 'D.Watson pass short left to J.Cooper for 6 yards (T.Smith).', lastTs: Date.now() - 20000, upd: Date.now() - 3000, ...(o.klive || {}) };
  if (o.drive !== undefined) g.drive = o.drive; else g.drive = mkDrive(g, o);
  g.drives = o.drives || mkDrives(g, 6);
  return g;
}
// plays are in "away end-zone = 0" coordinates like main.js P()
function mkDrive(g, o = {}) {
  const n = o.nplays || 5, away = o.poss !== 'home', start = o.dstart != null ? o.dstart : (away ? 40 : 60);
  const dir = away ? 1 : -1; const plays = []; let y = start;
  for (let i = 0; i < n; i++) { const gain = (o.gains || [])[i] != null ? o.gains[i] : 6 + (i % 3) * 3; const e = Math.max(0, Math.min(100, y + dir * gain)); plays.push({ s: y, e, y: gain, t: `Player${i} ${gain < 0 ? 'sacked for loss of ' + (-gain) : 'rush for ' + gain} yards (Tackler${i}).`, ty: 'Rush', dd: `${1 + i % 4}${['st', 'nd', 'rd', 'th'][i % 4]} & ${10 - i} at ${y < 50 ? 'LV ' + y : 'CLE ' + (100 - y)}`, sc: false }); y = e; }
  return { id: 'D' + n, team: String(away ? g.away.id : g.home.id), ab: away ? g.away.ab : g.home.ab, logo: (away ? g.away : g.home).logo, away, desc: `${n} plays, ${Math.abs(y - start)} yards`, result: '', isScore: false, q: g.period, startText: 'LV 40', endText: '', start, plays, live: o.driveLive !== false };
}
function mkDrives(g, n) {
  const out = [];
  for (let i = 0; i < n; i++) { const away = i % 2 === 0; const t = away ? g.away : g.home; out.push({ id: 'D' + i, ab: t.ab, logo: t.logo, away, desc: `${5 + i} plays, ${20 + i * 7} yards, ${2 + i}:10`, result: i % 3 === 0 ? 'Touchdown' : i % 3 === 1 ? 'Punt' : 'Field Goal', isScore: i % 3 !== 1, q: 1 + (i >> 1), startText: 'LV 25', endText: 'CLE 30', n: 5 + i }); }
  return out;
}
// feed item in the exact shape main.js unshifts
let _fid = 0;
function feedItem(s, who, o = {}) {
  const P = who === 'op' ? s.op.S : s.me.S; const p = o.player || P.find(x => x.pos === (o.pos || 'WR')) || P[0];
  return { t: o.t || Date.now(), id: p.id, n: p.n, pos: p.pos, ab: p.g.ab, head: p.head, d: o.d != null ? o.d : 1.2, act: p.act, tid: (who === 'op' ? s.op : s.me).id, team: (who === 'op' ? s.op : s.me).name, tot: (who === 'op' ? s.op : s.me).act, oppName: (who === 'op' ? s.me : s.op).name, oppTot: (who === 'op' ? s.me : s.op).act, mine: who === 'me', opp: who === 'op', play: o.play != null ? o.play : 'Mock play ' + (++_fid) };
}
module.exports = { clone, goLive, mkDrive, mkDrives, feedItem };
