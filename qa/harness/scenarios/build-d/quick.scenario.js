const { liveSnap } = require('../build-u1/lib.js');
module.exports = async ctx => {
  const s = liveSnap(ctx); await ctx.send(s); await ctx.sleep(1500);
  ctx.log('theme', await ctx.js(`document.documentElement.dataset.theme||'dark'`));
  ctx.log('strip h', await ctx.js(`document.getElementById('strip').getBoundingClientRect().height`));
  ctx.log(await ctx.shot('quick', {}));
};
