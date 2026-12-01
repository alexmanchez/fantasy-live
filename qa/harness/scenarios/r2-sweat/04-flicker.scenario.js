// Wasted re-renders / flicker: replay one live snapshot 10x at 1 Hz with only seq, t, buildMs and sources.lastOk changing,
// and watch DOM mutations per region. Then the same with a one-field change, and idle (no snapshots).
const { init, stamp, four, clone } = require('./lib');
module.exports = async ctx => {
  await init(ctx); await ctx.resize(1920, 1080);
  const base = four(ctx); stamp(base);
  const g = base.games.find(x => x.state === 'in'); g.klive = { away: 10, home: 7, clock: '4:12', quarter: 2, down: 2, yfd: 7, pos: 35, possHome: true, last: 'x', lastTs: Date.now(), upd: Date.now(), toA: 3, toH: 3 };
  base.sources = { espn: { ok: true, lastOk: Date.now(), err: null, backoff: false }, nfl: { ok: true, lastOk: Date.now(), err: null, backoff: false }, kalshi: { ok: true, lastOk: Date.now(), err: null, backoff: false }, pm: { ok: true, lastOk: Date.now(), err: null, backoff: false } };
  await ctx.send(base); await ctx.sleep(1500);
  await ctx.js(`window.__mu = {}; window.__mo = new MutationObserver(rs => { for (const r of rs) { let n = r.target.nodeType === 1 ? r.target : r.target.parentElement; let key = 'other'; const reg = n && n.closest && n.closest('#srcStatus,#upd,#games,#feed,#ticker2,#hero,#w-h2h,#market,#w-props,.strip,#strip,header,.top'); if (reg) key = reg.id || reg.className.toString().split(' ')[0] || reg.tagName; __mu[key] = (__mu[key] || 0) + 1; } }); __mo.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true })`);
  const snapshot = async label => { const m = await ctx.js(`(()=>{const r=window.__mu; window.__mu={}; return r})()`); ctx.log(label.padEnd(40), JSON.stringify(m)); };
  await snapshot('(reset)');
  // A: idle 5 s, no snapshots (timers only)
  await ctx.sleep(5000); await snapshot('A idle 5 s, no snapshots');
  // B: 10 identical snapshots, only seq/t/sources.lastOk change
  const t0 = Date.now(); let paints0 = await ctx.js(`performance.getEntriesByType('measure').length`);
  for (let i = 0; i < 10; i++) { const s = clone(base); stamp(s); s.buildMs = 40 + i; for (const k in s.sources) s.sources[k].lastOk = Date.now(); await ctx.send(s); await ctx.sleep(850); }
  await snapshot('B 10 identical snapshots (10 s)');
  // C: one number changes (ESPN clock) every snapshot
  for (let i = 0; i < 10; i++) { const s = clone(base); stamp(s); s.games.find(x => x.state === 'in').clockSec = 250 - i; await ctx.send(s); await ctx.sleep(850); }
  await snapshot('C 10 snapshots, ESPN clockSec changes');
  // key cost
  const cost = await ctx.js(`(()=>{const o=${JSON.stringify(base).length}; return o})()`);
  ctx.log('snapshot JSON bytes', cost);
  // status dots: title text changes each second
  const t1 = await ctx.js(`document.querySelector('#srcStatus .sd').getAttribute('title')`); await ctx.sleep(2100); const t2 = await ctx.js(`document.querySelector('#srcStatus .sd').getAttribute('title')`);
  ctx.log('status dot title now / 2 s later:', JSON.stringify([t1, t2]));
  ctx.log('errors', JSON.stringify(ctx.errors));
};
