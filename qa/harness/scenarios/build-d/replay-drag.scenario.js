// Replays every captured live snapshot (zero console errors expected), then checks drag and drop of widgets and game cards and that the layout survives a reload.
const L = require('./lib.js');
const fs = require('fs');
let bad = 0;
const ck = (ctx, n, ok, x) => { if (!ok) bad++; ctx.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined ? ' :: ' + x : '')); };
module.exports = async ctx => {
  await ctx.js("localStorage.setItem('fl.tour','1')"); await ctx.reload(); await ctx.resize(1500, 940);
  const files = ctx.snaps(); let n = 0;
  for (const f of files) { const s = L.wrap(L.U1.upgrade(ctx.load(f))); s.t = Date.now(); await ctx.send(s); n++; }
  ctx.log('replayed snapshots:', n, 'console errors so far:', ctx.errors.length);
  ck(ctx, 'replay of all live snapshots has zero console errors', ctx.errors.length === 0, JSON.stringify(ctx.errors.slice(0, 3)));
  await ctx.send(L.liveN(ctx, 4)); await ctx.sleep(1200);
  const drag = (sel, dy) => ctx.js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); const r = e.getBoundingClientRect(); const x = r.left + 30, y = r.top + 12; e.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: x, clientY: y })); document.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: x + 10, clientY: y + 20 })); document.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: x + 10, clientY: y + ${dy} })); return 0; })()`);
  const drop = () => ctx.js("document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0 })); 0");
  // widget: move the live feed below Around the NFL
  const nfl = await ctx.js("Math.round(document.getElementById('w-nfl').getBoundingClientRect().bottom)");
  await drag('#w-feed .h', nfl - 40); await ctx.sleep(200);
  ck(ctx, 'dragging a widget header starts a drag', await ctx.js("document.body.classList.contains('is-dragging')"));
  await drop(); await ctx.sleep(600);
  const lay = await ctx.js("localStorage.getItem('fl.layout')");
  ck(ctx, 'widget layout saved', !!lay && JSON.parse(lay)['c-side'].indexOf('w-feed') > JSON.parse(lay)['c-side'].indexOf('w-nfl'), lay);
  // game card: drag the first live card down
  await ctx.send(L.liveN(ctx, 4)); await ctx.sleep(900);
  const g0 = await ctx.js("[...document.querySelectorAll('#games > .gwrap')].map(e => e.dataset.wg).join(',')");
  await drag('#games > .gwrap .gc', 900); await ctx.sleep(200);
  ck(ctx, 'dragging a game card starts a drag', await ctx.js("document.body.classList.contains('is-dragging')"));
  await drop(); await ctx.sleep(700);
  const g1 = await ctx.js("[...document.querySelectorAll('#games > .gwrap')].map(e => e.dataset.wg).join(',')");
  ck(ctx, 'game order changed and was saved', g0 !== g1 && !!(await ctx.js("localStorage.getItem('fl.gameOrder')")), g0 + ' -> ' + g1);
  await ctx.reload(); await ctx.send(L.liveN(ctx, 4)); await ctx.sleep(1200);
  const after = await ctx.js("[...document.querySelectorAll('#c-side > .wdg')].map(e => e.id).join(',')");
  ck(ctx, 'saved widget layout survives a reload', after.indexOf('w-feed') > after.indexOf('w-nfl'), after);
  const g2 = await ctx.js("[...document.querySelectorAll('#games > .gwrap')].map(e => e.dataset.wg).join(',')");
  ck(ctx, 'saved game order survives a reload', g2 === g1, g2);
  ctx.log(bad ? 'FAILED ' + bad : 'ALL PASS', 'console errors:', JSON.stringify(ctx.errors));
};
