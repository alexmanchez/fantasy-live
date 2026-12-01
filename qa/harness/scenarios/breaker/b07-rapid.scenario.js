module.exports = async ctx => {
  const { base, clone } = require('./lib')(ctx);
  const files = ctx.snaps();
  const snapAt = i => { const s = ctx.load(files[i % files.length]); s.t = Date.now(); return s; };
  await ctx.send(snapAt(files.length - 1)); await ctx.sleep(500);
  // (a) 50 tab switches while snapshots stream
  ctx.errors.length = 0;
  const t0 = Date.now(); let max = 0;
  const tabs = ['#nPlayers', '#nMarket', '#nSeason', '#nMatch'];
  for (let i = 0; i < 50; i++) {
    ctx.win.webContents.send('data', snapAt(i * 3));
    const a = Date.now(); await ctx.js(`document.querySelector('${tabs[i % 4]}').click()`); max = Math.max(max, Date.now() - a);
    if (i % 5 === 0) await ctx.sleep(20);
  }
  await ctx.sleep(600);
  ctx.log('(a) 50 tab switches + 50 snapshots: wall ms', Date.now() - t0, 'max single click ms', max, 'errors', ctx.errors.length, JSON.stringify(ctx.errors.slice(0, 3)));
  ctx.log('   visible views:', await ctx.js("['vMatch','vPlayers','vMarket','vSeason'].map(i=>i+':'+!document.getElementById(i).classList.contains('hid')).join(' ')"), 'nav on:', await ctx.js("[...document.querySelectorAll('.nav .seg.on')].map(b=>b.id).join(',')"));
  // (b) modals while data arrives
  await ctx.click('#nMatch');
  await ctx.click('#bSet'); await ctx.sleep(200);
  for (let i = 0; i < 5; i++) { await ctx.send(snapAt(i)); }
  ctx.log('(b) settings modal survives snapshots:', await ctx.exists('.dlg'), 'modal hid class:', await ctx.js("document.getElementById('modal').className"));
  // Escape key
  await ctx.js("document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))"); await ctx.sleep(100);
  ctx.log('   after Escape modal hidden?', await ctx.js("document.getElementById('modal').classList.contains('hid')"));
  // switch tab while modal open (programmatically; overlay blocks mouse?)
  const topEl = await ctx.js("(()=>{const r=document.getElementById('nPlayers').getBoundingClientRect();const e=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return e.id||e.className})()");
  ctx.log('   element at Players tab position while modal open:', topEl);
  await ctx.js("document.getElementById('sCancel').click()");
  // market-chart modal race: open A (slow), open B (fast)
  ctx.mock.mhist = t => t.endsWith('SLOW') ? Array.from({ length: 30 }, (_, i) => [Date.now() - (30 - i) * 60000, 0.2 + i / 100]) : Array.from({ length: 30 }, (_, i) => [Date.now() - (30 - i) * 60000, 0.7 - i / 100]);
  const origH = ctx.mock.mhist;
  // delay only first call: emulate with mock.delay toggling
  await ctx.click('#nPlayers'); await ctx.sleep(300); await ctx.click('.pcard'); await ctx.sleep(500);
  const tks = await ctx.js("[...document.querySelectorAll('[data-tk]')].slice(0,2).map(e=>e.dataset.tk+'|'+e.dataset.lbl)");
  ctx.log('   data-tk found on player page:', JSON.stringify(tks));
  ctx.mock.delay = 1500;
  await ctx.js("document.querySelectorAll('[data-tk]')[0].dispatchEvent(new MouseEvent('click',{bubbles:true}))"); await ctx.sleep(100);
  await ctx.js("document.getElementById('mClose').click()"); await ctx.sleep(100);
  ctx.mock.delay = 0;
  await ctx.js("document.querySelectorAll('[data-tk]')[1].dispatchEvent(new MouseEvent('click',{bubbles:true}))"); await ctx.sleep(2200);
  ctx.log('   modal title now:', JSON.stringify(await ctx.text('#modal h2')), 'sub:', JSON.stringify(await ctx.text('#modal .mut.sm')), 'calls mhist:', JSON.stringify(ctx.calls.filter(c=>c.ch==='mhist').map(c=>c.args[0])));
  await ctx.shot('b07-modal-race');
  await ctx.js("document.getElementById('mClose') && document.getElementById('mClose').click()");
  // (c) bio never resolves / errors
  await ctx.click('#nPlayers'); await ctx.sleep(200);
  ctx.mock.player = id => ({ error: 'ESPN athlete returned 500' });
  ctx.mock.gamelog = id => ({ error: 'Not signed in', rows: [] });
  const ids = await ctx.js("[...document.querySelectorAll('.pcard')].map(e=>e.dataset.pid)");
  await ctx.js(`document.querySelector('.pcard[data-pid="${ids[0]}"]').click()`); await ctx.sleep(500);
  ctx.log('(c) player page with bio error:', JSON.stringify((await ctx.text('#vPlayers')||'').replace(/\s+/g,' ').slice(0,200)));
  await ctx.shot('b07-bio-error');
  ctx.mock.player = id => ({ id, name: 'Mock Player OK', jersey: '#1', pos: 'WR', stats: [] });
  ctx.mock.gamelog = id => ({ rows: [], pos: 'WR', total: 1 });
  await ctx.click('#pBack'); await ctx.sleep(200);
  await ctx.js(`document.querySelector('.pcard[data-pid="${ids[0]}"]').click()`); await ctx.sleep(500);
  ctx.log('   retry after main recovers (same player): name shown ->', JSON.stringify((await ctx.text('#vPlayers h1')||'')), ' game log text:', JSON.stringify((await ctx.text('#glog')||'').slice(0,60)), 'player calls:', ctx.calls.filter(c=>c.ch==='player').length, 'gamelog calls:', ctx.calls.filter(c=>c.ch==='gamelog').length);
  // never resolves
  ctx.mock.delay = 100000;
  await ctx.click('#pBack'); await ctx.sleep(100);
  await ctx.js(`document.querySelector('.pcard[data-pid="${ids[1]}"]').click()`); await ctx.sleep(1500);
  ctx.log('   bio hangs: page text:', JSON.stringify((await ctx.text('#vPlayers')||'').replace(/\s+/g,' ').slice(0,140)), 'back button:', await ctx.exists('#pBack'));
  ctx.mock.delay = 0;
  // (d) spam range buttons / theme toggle / resize
  await ctx.click('#nMatch'); await ctx.sleep(300);
  ctx.errors.length = 0;
  for (let i = 0; i < 40; i++) { await ctx.js(`(document.querySelectorAll('.rg')[${i % 3}]||{click(){}}).click(); document.getElementById('thFlip').click();`); }
  ctx.log('(d) range+theme spam x40: errors', ctx.errors.length, 'theme now', await ctx.js("document.documentElement.dataset.theme||'dark'"), 'ls theme', await ctx.js("localStorage.getItem('fl.theme')"));
  ctx.errors.length = 0;
  const sizes = [[980, 640], [1400, 900], [1000, 700], [2000, 900], [1100, 600], [1500, 940]];
  for (let k = 0; k < 4; k++) for (const [w, h] of sizes) { ctx.win.setContentSize(w, h); ctx.win.webContents.send('data', snapAt(k)); await ctx.sleep(40); }
  await ctx.sleep(500);
  ctx.log('   resize while streaming x24: errors', ctx.errors.length, JSON.stringify(ctx.errors.slice(0,2)));
};
