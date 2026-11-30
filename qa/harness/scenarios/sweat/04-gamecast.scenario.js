const { clone, live } = require('./_lib');
module.exports = async ctx => {
  const B = ctx.base(); B.t = Date.now();
  const send = async (mut, name, opt = {}) => { const s = clone(B); s.t = Date.now() + (ctx._n = (ctx._n || 0) + 1); const g = live(s); mut(g, s); await ctx.send(s); await ctx.sleep(opt.wait || 900); if (name) ctx.log('shot', name, await ctx.shot(name)); return g; };
  const spotOf = () => ctx.js(`(()=>{const g=S.games.find(x=>x.id==='401873086'); const sp=spot(mg(g)); const gc=document.querySelector('#market .gcstats'); return {sp, ball:gc?gc.innerText.split(String.fromCharCode(10)).join(' | '):null, errs:0}})()`);
  const pl = (s, e, t, ty, o = {}) => ({ s, e, y: e - s, t, ty, dd: o.dd || '1st & 10 at LV 20', sc: !!o.sc });
  // 0 baseline (real) + arcade skin
  await send(() => {}, '04-00-real-skycam'); ctx.log('real spot', JSON.stringify(await spotOf()));
  await ctx.js(`GC.setOpt('skin','retro')`); await send(() => {}, '04-01-real-arcade');
  await ctx.js(`GC.setOpt('skin','cast')`);
  // 1 away red zone goal-to-go (away poss moving right), klive
  await send(g => { g.sit.red = true; g.sit.dd = 'Goal to go at CLE 6'; Object.assign(g.klive, { pos: 94, possHome: false, goal: true, down: 1, yfd: 6 }); g.drive.away = true; }, '04-02-away-goal'); ctx.log('away goal', JSON.stringify(await spotOf()));
  // 2 home red zone, goal to go (home poss moving left)
  await send(g => { g.sit.red = true; g.sit.dd = 'Goal to go at LV 4'; Object.assign(g.klive, { pos: 4, possHome: true, goal: true, down: 2, yfd: 4 }); g.drive.away = false; g.drive.team = g.home.id; g.drive.ab = g.home.ab; }, '04-03-home-goal'); ctx.log('home goal', JSON.stringify(await spotOf()));
  // 3 klive null -> ESPN text fallback
  await send(g => { delete g.klive; g.sit.poss = g.home.id; g.sit.possText = 'LV 35'; g.sit.dd = '2nd & 7 at LV 35'; g.sit.red = false; }, '04-04-klive-null'); ctx.log('klive null', JSON.stringify(await spotOf()));
  // 3b ESPN text 'OWN 25' form / 50 / no poss
  for (const [pt, dd] of [['50', '1st & 10 at 50'], ['OWN 25', '1st & 10 at OWN 25'], ['', '']]) { await send(g => { delete g.klive; g.sit.poss = g.home.id; g.sit.possText = pt; g.sit.dd = dd; }, null); ctx.log('fallback', JSON.stringify(pt), JSON.stringify(await spotOf())); }
  // 4 drive with 22 plays incl negative plays, penalty, sack
  await send(g => {
    const plays = []; let y = 25;
    for (let i = 0; i < 22; i++) { const gain = i % 7 === 3 ? -6 : (i % 5) * 3 + 2; const ne = Math.max(1, Math.min(99, y + gain)); plays.push(pl(y, ne, i % 7 === 3 ? 'F.Mendoza sacked at LV ' + ne + ' for ' + gain + ' yards' : `A.Jeanty rush to the right for ${gain} yards`, i % 7 === 3 ? 'Sack' : 'Rush', { dd: `${(i % 4) + 1}${['st', 'nd', 'rd', 'th'][i % 4]} & 10 at LV ${y}` })); y = ne; }
    g.drive = { id: 'D22', team: g.away.id, ab: g.away.ab, logo: g.away.logo, away: true, desc: '22 plays', result: '', isScore: false, q: 4, startText: 'LV 25', endText: '', start: 25, live: true, plays: plays.slice(-18) };
    g.drives = [...g.drives, { id: 'D22', ab: g.away.ab, logo: g.away.logo, away: true, desc: '22 plays', result: '', isScore: false, q: 4, startText: 'LV 25', endText: '', n: 22 }];
    g.klive = { ...B.games.find(x => x.state === 'in').klive, pos: y, possHome: false, down: 3, yfd: 7, goal: false };
  }, '04-05-drive22');
  ctx.log('plays rows displayed (live cap 18):', await ctx.js(`document.querySelectorAll('#market .prow').length`), 'drive list rows', await ctx.count('#market .drow'));
  // select drive -> replay -> back to live
  await ctx.js(`document.querySelector('#market .drow[data-gcd="D22"]').click()`); await ctx.sleep(600);
  ctx.log('after select drive: viewing banner', await ctx.text('#market .viewing'), 'rows', await ctx.count('#market .prow'));
  await ctx.click('#market [data-gcr]'); await ctx.sleep(1500); ctx.log('shot replay', await ctx.shot('04-06-replay-drive'));
  await ctx.click('#market .viewing .seg'); await ctx.sleep(500);
  ctx.log('back to live: banner present?', await ctx.exists('#market .viewing'), 'gcDrive', await ctx.js('JSON.stringify(gcDrive)'));
  // 5 halftime, end of quarter, OT, final
  await send(g => { g.half = true; g.stName = 'STATUS_HALFTIME'; g.detail = 'Halftime'; g.period = 2; g.clock = '0:00'; g.clockSec = 0; if (g.klive) { g.klive.quarter = 2; g.klive.clock = '0:00'; g.klive.down = null; g.klive.pos = null; } g.sit = { ...g.sit, dd: '', possText: '', poss: null, red: false, last: 'END OF 2ND QUARTER' }; }, '04-07-halftime');
  await send(g => { g.period = 5; g.detail = '10:00 - OT'; g.clock = '10:00'; g.klive.quarter = 5; g.klive.clock = '10:00'; }, '04-08-ot'); ctx.log('ot header', await ctx.text('#market .bfc'), '| filters', await ctx.js(`[...document.querySelectorAll('#market .dtabs .seg')].map(b=>b.textContent).join(',')`));
  await send(g => { g.state = 'post'; g.detail = 'Final/OT'; delete g.klive; }, '04-09-final-while-watching'); ctx.log('final: canvases', await ctx.count('canvas.gcfx'), 'bfc', await ctx.text('#market .bfc'));
  // 6 kind() classification of odd texts
  const K = await ctx.js(`[
    ['Penalty','PENALTY on NE-J.Doe, Offensive Pass Interference, 10 yards, enforced at NE 20 - NO PLAY.'],
    ['Pass Reception','The Replay Official reviewed the pass completion ruling. Pass complete reversed to incomplete.'],
    ['Rush','K.Walker up the middle for 3 yards. FUMBLES, recovered by DEN-A.Smith, returned for 40 yards, TOUCHDOWN'],
    ['Pass Incompletion','Pass incomplete deep right. PENALTY on DEF, defensive holding, automatic first down'],
    ['Timeout','Timeout #1 by DEN at 04:32.'],
    ['Pass Reception','J.Doe pass short left to S.Moore for 8 yards. Sack avoided.'],
    ['Rush','Kneel down by P.Mahomes to KC 30 for -1 yards.'],
    ['Punt','AJ Cole punts 49 yards to CLE 40, fair catch'],
  ].map(([ty,t])=>ty+' / '+t.slice(0,50)+' => '+GC.kind({ty,t}))`); ctx.log('kind()', JSON.stringify(K));
  ctx.log('done');
};
