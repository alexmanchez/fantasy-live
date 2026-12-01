// Round 2 designer helpers. Reuses the build-d snapshot builders (wrap/live1/liveN/allFinal) only to BUILD input snapshots; every
// assertion in the r2 scenarios reads the real DOM.
const B = require('../build-d/lib.js');
const path = require('path');
const ROOT = B.ROOT;
const clone = B.clone;
const four = ctx => B.wrap(ctx.load(path.join(ROOT, 'test', 'fixtures', 'd-four-live.json')));
const theme = ctx => ctx.js("document.documentElement.getAttribute('data-theme')||'dark'");
async function setTheme(ctx, want) {
  if ((await theme(ctx)) !== want) { await ctx.click('#thFlip'); await ctx.sleep(1100); }
  const got = await theme(ctx); if (got !== want) throw new Error('theme is ' + got + ' wanted ' + want); return got;
}
async function key(ctx, keyCode, mods = []) { const w = ctx.win.webContents; await w.sendInputEvent({ type: 'keyDown', keyCode, modifiers: mods }); if (keyCode === 'Enter') await w.sendInputEvent({ type: 'char', keyCode: '\r' }); if (keyCode === 'Space') await w.sendInputEvent({ type: 'char', keyCode: ' ' }); await w.sendInputEvent({ type: 'keyUp', keyCode, modifiers: mods }); await ctx.sleep(80); }
module.exports = { ...B, four, theme, setTheme, key, clone };
