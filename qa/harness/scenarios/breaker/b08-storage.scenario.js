module.exports = async ctx => {
  const { base, clone } = require('./lib')(ctx);
  const cases = [
    ['fl.layout bad JSON', { 'fl.layout': '{not json' }],
    ['fl.layout array', { 'fl.layout': '[1,2,3]' }],
    ['fl.layout col -> number', { 'fl.layout': JSON.stringify({ 'c-left': 5 }) }],
    ['fl.layout col -> null', { 'fl.layout': JSON.stringify({ 'c-left': null }) }],
    ['fl.layout unknown ids', { 'fl.layout': JSON.stringify({ 'c-left': ['nope', 'w-h2h'], 'zzz': ['w-lg'] }) }],
    ['fl.layout widget into itself', { 'fl.layout': JSON.stringify({ 'c-left': ['c-left'] }) }],
    ['fl.layout ancestor into descendant', { 'fl.layout': JSON.stringify({ 'c-left': ['vMatch'] }) }],
    ['fl.layout moves hero card into column', { 'fl.layout': JSON.stringify({ 'c-right': ['hero', 'c-left'] }) }],
    ['fl.layout widgets all in c-side, others empty', { 'fl.layout': JSON.stringify({ 'c-side': ['w-h2h','w-ins','w-lg','w-market','w-props','w-feed','w-games','w-nfl'], 'c-left': [], 'c-right': [] }) }],
    ['fl.gameOrder = {}', { 'fl.gameOrder': '{}' }],
    ['fl.gameOrder = 5', { 'fl.gameOrder': '5' }],
    ['fl.gameOrder = "abc"', { 'fl.gameOrder': '"abc"' }],
    ['fl.gameOrder = [null, {}, 7]', { 'fl.gameOrder': '[null,{},7]' }],
    ['fl.gc = "5"', { 'fl.gc': '"5"' }],
    ['fl.gc = {skin:"retro",players:"x"}', { 'fl.gc': '{"skin":"retro","players":"x"}' }],
    ['fl.gc = [1]', { 'fl.gc': '[1]' }],
    ['fl.gc bad JSON', { 'fl.gc': '{{' }],
    ['fl.theme = junk', { 'fl.theme': 'purple' }],
    ['fl.theme = {"x":1}', { 'fl.theme': '{"x":1}' }],
    ['showWP = garbage', { 'showWP': 'maybe' }],
  ];
  for (const [name, kv] of cases) {
    await ctx.js("localStorage.clear()");
    for (const k in kv) await ctx.js(`localStorage.setItem(${JSON.stringify(k)}, ${JSON.stringify(kv[k])})`);
    ctx.errors.length = 0;
    await ctx.reload();
    const s = clone(base); s.t = Date.now(); await ctx.send(s); await ctx.sleep(500);
    await ctx.send(Object.assign(clone(base), { t: Date.now() + 1, feed: [] })); await ctx.sleep(300);
    const errs = ctx.errors.map(e => `${e.message.slice(0, 90)} @${e.src}:${e.line}`);
    ctx.log(`[${name}] errors=${errs.length}${errs.length ? ' :: ' + [...new Set(errs)].slice(0, 3).join(' || ') : ''} | games=${await ctx.count('.gwrap')} h2h=${await ctx.count('#h2h tr')} ticker=${await ctx.count('#ticker .tk')} theme=${await ctx.js("document.documentElement.dataset.theme||'dark'")} widgetsInCols=${await ctx.js("[...document.querySelectorAll('.wcol')].map(c=>c.id+':'+c.querySelectorAll(':scope > .wdg').length).join(',')")}`);
    if (/hero card|all in c-side/.test(name)) ctx.log('   shot', await ctx.shot('b08-' + name.replace(/\W+/g, '_').slice(0, 30)));
  }
  await ctx.js("localStorage.clear()"); await ctx.reload();
};
