module.exports = async ctx => {
  const { base, clone } = require('./lib')(ctx);
  const s = clone(base); s.t = Date.now(); await ctx.send(s); await ctx.sleep(500);
  const now = Date.now();
  ctx.mock.mhist = t => /-1$/.test(t) ? Array.from({ length: 30 }, (_, i) => [now - (30 - i) * 60000, 0.15 + i / 200]) : Array.from({ length: 30 }, (_, i) => [now - (30 - i) * 60000, 0.85 - i / 200]);
  await ctx.click('#nPlayers'); await ctx.sleep(300); await ctx.click('.pcard'); await ctx.sleep(500);
  ctx.mock.delay = 1500;
  await ctx.js("document.querySelectorAll('[data-tk]')[0].dispatchEvent(new MouseEvent('click',{bubbles:true}))"); await ctx.sleep(100);
  await ctx.js("document.getElementById('mClose').click()"); await ctx.sleep(50);
  ctx.mock.delay = 0;
  await ctx.js("document.querySelectorAll('[data-tk]')[1].dispatchEvent(new MouseEvent('click',{bubbles:true}))"); await ctx.sleep(300);
  const pathB = await ctx.js("(document.querySelector('#modal path[stroke]')||{}).getAttribute && document.querySelector('#modal svg path:last-of-type') && document.querySelector('#modal svg path').getAttribute('d').slice(0,60)");
  ctx.log('modal B title', JSON.stringify(await ctx.text('#modal h2')), 'path after B loaded:', pathB, 'leg', JSON.stringify((await ctx.text('#modal .leg')||'').slice(0,30)));
  await ctx.sleep(2000);
  const pathB2 = await ctx.js("document.querySelector('#modal svg path') && document.querySelector('#modal svg path').getAttribute('d').slice(0,60)");
  ctx.log('after A late response: title', JSON.stringify(await ctx.text('#modal h2')), 'path:', pathB2, 'leg', JSON.stringify((await ctx.text('#modal .leg')||'').slice(0,30)));
  await ctx.shot('b07b-modal-race');
  await ctx.js("document.getElementById('mClose').click()");
  // clicking a Polymarket-only rung (no ticker)
  const r = clone(base); r.t = Date.now();
  const mp = r.props.me[0]; mp.items = [{ ser: 'KXNFLTD', label: 'TD', main: null, hit: null, ladder: [{ line: '1+', strike: 0.5, bid: 0.3, ask: 0.35, last: null, status: 'active', venue: 'Polymarket' }], pmOnly: true }]; r.propsById[mp.id] = mp.items;
  await ctx.send(r); await ctx.sleep(300);
  ctx.mock.mhist = t => [];
  await ctx.click('#nPlayers'); await ctx.sleep(200);
  await ctx.js(`document.querySelector('.pcard[data-pid="${mp.id}"]').click()`); await ctx.sleep(500);
  ctx.log('PM-only rung rows data-tk attr:', await ctx.js("[...document.querySelectorAll('tr[data-tk]')].map(e=>JSON.stringify(e.getAttribute('data-tk'))).join(',')"));
  const n0 = ctx.calls.length;
  await ctx.js("document.querySelector('tr[data-tk]').dispatchEvent(new MouseEvent('click',{bubbles:true}))"); await ctx.sleep(500);
  ctx.log('click on PM-only rung -> modal:', JSON.stringify((await ctx.text('#modal')||'').replace(/\s+/g,' ')), 'ipc:', JSON.stringify(ctx.calls.slice(n0).map(c => c.ch + '(' + JSON.stringify(c.args[0]) + ')')));
  await ctx.shot('b07b-pm-rung');
  await ctx.js("document.getElementById('mClose').click()");
  // bio error on a fresh player
  ctx.mock.player = id => ({ error: 'athletes returned 500' });
  ctx.mock.gamelog = id => ({ error: 'lm-api-reads.fantasy.espn.com returned 503', rows: [] });
  await ctx.click('#pBack'); await ctx.sleep(100);
  const ids = await ctx.js("[...document.querySelectorAll('.pcard')].map(e=>e.dataset.pid)");
  await ctx.js(`document.querySelector('.pcard[data-pid="${ids[3]}"]').click()`); await ctx.sleep(600);
  ctx.log('bio error shown to user?', JSON.stringify((await ctx.text('#vPlayers')||'').replace(/\s+/g,' ').slice(0,260)));
  await ctx.shot('b07b-bio-error');
  ctx.mock.player = id => ({ id, name: 'RECOVERED', jersey: '#9', pos: 'WR', stats: [] }); ctx.mock.gamelog = id => ({ rows: [], pos: 'WR', total: 5 });
  await ctx.click('#pBack'); await ctx.sleep(200);
  await ctx.js(`document.querySelector('.pcard[data-pid="${ids[3]}"]').click()`); await ctx.sleep(600);
  ctx.log('after main recovers, reopen same player: h1=', JSON.stringify(await ctx.text('#vPlayers h1')), 'glog=', JSON.stringify((await ctx.text('#glog')||'').slice(0,70)));
  // player disappears while on page
  const t2 = clone(base); t2.t = Date.now(); const pid = Number(ids[3]);
  for (const sd of [t2.me, t2.op]) { sd.S = sd.S.filter(p => p.id !== pid); sd.bn = sd.bn.filter(p => p.id !== pid); }
  await ctx.send(t2); await ctx.sleep(400);
  ctx.log('player dropped mid-view: page now shows grid?', await ctx.exists('.pgrid'), 'back btn?', await ctx.exists('#pBack'), 'selected h1:', JSON.stringify(await ctx.text('#vPlayers h1')));
};
