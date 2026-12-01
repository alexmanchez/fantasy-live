// shared helpers for Breaker scenarios
const clone = o => JSON.parse(JSON.stringify(o));
module.exports = ctx => {
  const base = ctx.base();
  const run = async (name, mutate, opts = {}) => {
    const s = clone(base); s.t = Date.now();
    const n0 = ctx.errors.length;
    try { mutate(s); } catch (e) { ctx.log('MUTATE FAIL', name, e.message); }
    await ctx.send(s); await ctx.sleep(opts.wait || 250);
    if (opts.view) { await ctx.click(opts.view); await ctx.sleep(300); }
    const errs = ctx.errors.slice(n0).map(e => `${e.message.slice(0, 110)} @${e.src}:${e.line}`);
    const hero = ((await ctx.text('#hero')) || '').replace(/\s+/g, ' ').slice(0, 60);
    ctx.log(`[${name}] errors=${errs.length}${errs.length ? ' :: ' + errs.slice(0, 3).join(' || ') : ''} | hero="${hero}" | games=${await ctx.count('.gwrap')} lineupRows=${await ctx.count('#h2h tbody tr')} strip=${await ctx.count('.sm3')} standingsRows=${await ctx.count('#standings tbody tr')} ticker=${await ctx.count('#ticker .tk')}`);
    if (opts.shot) ctx.log('  shot', await ctx.shot(opts.shot));
    // recover
    const r = clone(base); r.t = Date.now(); await ctx.send(r); await ctx.sleep(200);
    return errs;
  };
  return { base, clone, run };
};
