// Matchup market panel, game card, player ladder, modal. Uses the pinned live snapshot snap-225801 (LV @ CLE in Q4).
// run: node_modules/electron/dist/electron.exe qa/harness/run.js --scenario=qa/harness/scenarios/sharp/market.scenario.js --out=qa/shots/sharp --snap=qa/fixtures/live/snap-225801.json
module.exports = async ctx => {
  const s = ctx.base(); s.t = Date.now();
  await ctx.send(s); await ctx.sleep(2500);
  const gid = '401873086';
  await ctx.js(`document.querySelector('#games [data-gid="${gid}"]').click()`); await ctx.sleep(1200);
  ctx.log('shot', await ctx.shot('m01-market-panel'));
  ctx.log('MARKET TABLE:\n' + (await ctx.js(`[...document.querySelectorAll('#market table')].pop().innerText`)));
  ctx.log('GAME CARD .mk:\n' + (await ctx.js(`(document.querySelector('#games [data-gid="${gid}"] .mk')||{}).innerText`)));
  // chart legend + hover
  ctx.log('LEGEND:', JSON.stringify(await ctx.text('#market .leg')));
  // props row on Matchup
  ctx.log('PROPS ROWS:\n' + (await ctx.text('#props')));
  // player page ladder
  await ctx.click('#nPlayers'); await ctx.sleep(400);
  await ctx.js(`document.querySelector('[data-pid="4870653"]').click()`); await ctx.sleep(1200);
  ctx.log('shot', await ctx.shot('m02-player-ladders', { full: true }));
  ctx.log('LADDER:' + (await ctx.js('[...document.querySelectorAll(".card.lad")].map(c=>c.innerText.split(String.fromCharCode(10)).join(" | ")).join(String.fromCharCode(10))')));
  // click Poly 1+ row (ticker undefined)
  const rows = await ctx.js(`[...document.querySelectorAll('.card.lad tr[data-tk]')].filter(r=>r.dataset.tk==='undefined').length`);
  ctx.log('rows with data-tk="undefined":', rows);
  ctx.calls.length = 0;
  await ctx.js(`(document.querySelector('.card.lad tr[data-tk="undefined"]')||{click(){}}).click()`); await ctx.sleep(800);
  ctx.log('modal text:', JSON.stringify(await ctx.text('#modal')), ' ipc after click:', JSON.stringify(ctx.calls.map(c => c.ch + ':' + c.args)));
  ctx.log('shot', await ctx.shot('m03-poly-row-modal'));
  await ctx.js(`document.getElementById('mClose')&&document.getElementById('mClose').click()`);
  // modal for a real rung: header/legend
  await ctx.js(`document.querySelector('.card.lad tr[data-tk$="-110"]').click()`); await ctx.sleep(900);
  ctx.log('modal 110+:', JSON.stringify(await ctx.text('#modal')));
  ctx.log('shot', await ctx.shot('m04-modal-110'));
  await ctx.js(`document.getElementById('mClose')&&document.getElementById('mClose').click()`);
  // Daylight theme
  await ctx.click('#nMatch'); await ctx.sleep(300);
  await ctx.click('#thFlip'); await ctx.sleep(600);
  await ctx.js(`document.querySelector('#games [data-gid="${gid}"]').click()`); await ctx.sleep(900);
  ctx.log('shot', await ctx.shot('m05-daylight-market', { full: true }));
  ctx.log('errors', JSON.stringify(ctx.errors));
};
