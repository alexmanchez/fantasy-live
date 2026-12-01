// GameCast: play classification (penalties, reversals), failed / null drive load, ball position fallback.
const { init, stamp, four, clone } = require('./lib');
module.exports = async ctx => {
  await init(ctx); await ctx.resize(1920, 1080);
  const R = (n, v) => ctx.log(n.padEnd(66), JSON.stringify(v));
  const cases = [
    ['Penalty type, text says pass + NO PLAY', { ty: 'Penalty', t: 'Offensive Pass Interference, 10 yards, enforced. NO PLAY.' }, 'pen'],
    ['Pass Reception, text ends "PENALTY ... NO PLAY"', { ty: 'Pass Reception', t: 'J.Allen pass short left to K.Shakir for 8 yards. PENALTY on BUF-Holding, 10 yards, enforced at BUF 30 - No Play.' }, 'pen'],
    ['Pass Reception reversed to incomplete', { ty: 'Pass Reception', t: 'J.Allen pass deep right to X for 25 yards. The Replay Official reviewed the pass and the ruling was reversed. J.Allen pass incomplete deep right.' }, 'inc'],
    ['Pass Incompletion reversed to a catch', { ty: 'Pass Incompletion', t: 'J.Allen pass incomplete deep right. The Replay Official reviewed the pass and the ruling on the field was reversed. J.Allen pass complete deep right to X for 25 yards.' }, 'pass'],
    ['Rush reversed: fumble overturned', { ty: 'Rush', t: 'J.Cook up the middle for 4 yards, FUMBLES. The play was overturned. J.Cook up the middle for 4 yards.' }, 'rush'],
    ['Sack', { ty: 'Sack', t: 'J.Allen sacked at BUF 20 for -7 yards' }, 'sack'],
    ['Pass Interception Return', { ty: 'Pass Interception Return', t: 'J.Allen pass deep INTERCEPTED by X at KC 10.' }, 'int'],
    ['Kickoff', { ty: 'Kickoff', t: 'T.Bass kicks 65 yards from BUF 35 to end zone, Touchback.' }, 'kick'],
    ['Official timeout', { ty: 'Timeout', t: 'Timeout #1 by KC at 04:12.' }, null],
    ['Two-minute warning', { ty: 'Two-minute warning', t: 'Two-minute warning' }, 'none'],
    ['Pass with "rush" in text', { ty: 'Pass Reception', t: 'J.Allen pass short to X for 6 yards, pass rush pressure' }, 'pass']
  ];
  for (const [n, pl, want] of cases) { const got = await ctx.js(`window.GC.kind(${JSON.stringify(pl)})`); ctx.log((got === want || want === null ? 'ok  ' : 'DIFF') + ' kind', n.padEnd(52), 'got', JSON.stringify(got), 'want', JSON.stringify(want)); }

  // failed / null drive: select a drive with drive IPC returning null, then the live view
  ctx.mock.drive = () => null;
  const s = four(ctx); stamp(s); const g = s.games.find(x => x.state === 'in');
  g.drives = [{ id: 'd9', ab: g.home.ab, logo: '', away: false, desc: '5 plays, 30 yards', result: 'Punt', isScore: false, q: 1, startText: 'IND 25', endText: 'IND 45', n: 5 }];
  g.drive = { id: 'd10', team: g.home.id, ab: g.home.ab, away: false, desc: '2 plays', result: '', live: true, start: 30, plays: [{ s: 30, e: 35, y: 5, t: 'A.Back rush for 5 yards', ty: 'Rush', dd: '1st & 10 at IND 30', sc: false }, { s: 35, e: 40, y: 5, t: 'A.Back rush for 5 yards', ty: 'Rush', dd: '2nd & 5 at IND 35', sc: false }] };
  await ctx.send(s); await ctx.sleep(600);
  await ctx.click('#games .gc[data-gid="' + g.id + '"]'); await ctx.sleep(1200);
  const hasDrive = await ctx.exists('[data-gcd="d9"]');
  R('drive list row present after opening the game', hasDrive);
  if (hasDrive) {
    await ctx.click('[data-gcd="d9"]'); await ctx.sleep(1500);
    R('after clicking a drive whose load returns null', await ctx.js(`({viewing:(document.querySelector('.viewing')||{}).textContent||null, plays:(document.querySelector('.dplays')||{}).textContent||null})`));
    ctx.log('shot', await ctx.shot('06-drive-failed'));
  }
  // ball position fallback: no klive, possText empty
  const s2 = four(ctx); stamp(s2); const g2 = s2.games.find(x => x.state === 'in'); delete g2.klive; g2.sit.possText = ''; g2.sit.dd = ''; g2.drive = clone(g.drive);
  await ctx.send(s2); await ctx.sleep(800);
  R('no klive, empty possText: "Ball on" stat', await ctx.js(`[...document.querySelectorAll('.gcstats div')].map(e=>e.textContent.replace(/\s+/g,' ').trim())`));
  ctx.log('errors', JSON.stringify(ctx.errors));
};
