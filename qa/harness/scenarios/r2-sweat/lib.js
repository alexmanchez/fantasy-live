// helpers for the Round 2 Sweat scenarios (reads real DOM; builders reuse build-d wrap)
const L = require('../r2-designer/lib.js');
const clone = o => JSON.parse(JSON.stringify(o));
async function init(ctx) { await ctx.js("localStorage.setItem('fl.tour','1')"); await ctx.reload(); await ctx.sleep(300); }
let seqN = 5000;
const stamp = s => { s.seq = ++seqN; s.t = Date.now(); return s; };
module.exports = { L, clone, init, stamp, four: ctx => L.four(ctx) };
