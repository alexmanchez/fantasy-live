// helpers for the fix-b scenarios: assertions that read the real DOM, snapshot builders, theme switching.
const L = require('../r2-designer/lib.js');
const U2 = require('../build-u2/lib.js');
const clone = o => JSON.parse(JSON.stringify(o));
let seqN = 90000, fails = 0, passes = 0;
const stamp = (s, t) => { s.seq = ++seqN; s.t = t == null ? Date.now() : t; return s; };
function ok(ctx, name, cond, extra) { if (cond) passes++; else fails++; ctx.log((cond ? 'PASS ' : 'FAIL ') + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); }
const done = ctx => { ctx.log(`RESULT ${passes} passed, ${fails} failed, ${ctx.errors.length} console errors`); if (ctx.errors.length) ctx.log(JSON.stringify(ctx.errors.slice(0, 5))); };
async function init(ctx) { await ctx.js("localStorage.setItem('fl.tour','1')"); await ctx.reload(); await ctx.sleep(300); }
module.exports = { L, U2, clone, stamp, ok, done, init };
