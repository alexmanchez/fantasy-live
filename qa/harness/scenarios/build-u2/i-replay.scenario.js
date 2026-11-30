// Replays 40 real (older-format) snapshots in order, with a 1 s step: zero console errors expected.
module.exports = async ctx => {
  const files = ctx.snaps(); const step = Math.max(1, Math.floor(files.length / 40)); const pick = files.filter((_, i) => i % step === 0).slice(0, 40);
  await ctx.js("localStorage.setItem('fl.tour','1')"); await ctx.reload();
  let n = 0;
  for (const f of pick) { const s = ctx.load(f); s.t = Date.now(); s.seq = ++n; await ctx.send(s); await ctx.sleep(250); }
  ctx.log('replayed', n, 'snapshots; hero:', JSON.stringify((await ctx.text('#hero')).slice(0, 60)));
  ctx.log(ctx.errors.length === 0 ? 'PASS zero console errors' : 'FAIL ' + JSON.stringify(ctx.errors.slice(0, 5)));
  await ctx.shot('i-replay-end');
};
