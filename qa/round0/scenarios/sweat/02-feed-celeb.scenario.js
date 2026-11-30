// SW: point-updates feed, bottom ticker, celebrations
const L = require('./lib');
module.exports = async ctx => {
  const real = ctx.snaps().map(f => ctx.load(f));
  const base = L.clone(real[real.length - 1]);
  let feed = [];
  const mk = () => { const s = L.clone(base); s.t = Date.now(); L.goLive(s, s.games[0].id); s.feed = [...feed]; return s; };
  const push = async (items, wait = 300) => { feed = [...items, ...feed]; await ctx.send(mk()); await ctx.sleep(wait); };
  const rd = () => ctx.js(`(()=>{const c=[...document.querySelectorAll('.celeb')]; return c.map(e=>({cls:e.className, word:(e.querySelector('.cword')||{}).innerText, pts:(e.querySelector('.cpts')||{}).innerText.replace(/\\n/g,' | '), foot:(e.querySelector('.cfoot')||{}).innerText.replace(/\\n/g,' | ')}))})()`);
  const dismissAll = async () => { for (let i = 0; i < 8; i++) { const n = await ctx.js(`(()=>{const c=document.querySelectorAll('.celeb'); c.forEach(e=>e.click()); return c.length})()`); if (!n) break; await ctx.sleep(700); } };
  const S = base.me.S, byPos = p => S.find(x => x.pos === p);
  const now = Date.now();
  feed = [];
  for (let i = 0; i < 6; i++) feed.push(L.feedItem(base, i % 2 ? 'op' : 'me', { d: 1.5 + i, t: now - (6 - i) * 90000, play: 'Seed play ' + i, player: S[i] }));
  await ctx.send(mk()); await ctx.sleep(1200);
  ctx.log('--- ticker geometry before new item');
  const geo = () => ctx.js(`(()=>{const v=document.querySelector('#ticker2 .tview').getBoundingClientRect(); const sets=document.querySelectorAll('#ticker2 .tset'); const items=[...sets[0].children].map(e=>{const r=e.getBoundingClientRect(); return {n:e.querySelector('.tn').textContent+' '+(e.querySelector('.tcl2')||{}).textContent.slice(0,14), l:Math.round(r.left), r:Math.round(r.right)}}); return {viewL:Math.round(v.left), viewR:Math.round(v.right), off:Math.round(TK.off), w:TK.w, first:items.slice(0,3), cnt:items.length}})()`);
  ctx.log(JSON.stringify(await geo()));
  await ctx.sleep(4000);
  const g1 = await geo(); ctx.log('after 4s crawl', JSON.stringify(g1));
  await ctx.js(`window.__an={}; document.addEventListener('animationstart',e=>{window.__an[e.animationName]=(window.__an[e.animationName]||0)+1},true)`);
  await push([L.feedItem(base, 'me', { d: 7.1, play: 'NEW PLAY 1 for the flagship TD', player: byPos('WR'), t: Date.now() })], 100);
  const g2 = await geo(); ctx.log('right after 1 new item', JSON.stringify(g2));
  await ctx.sleep(2500); ctx.log('2.5s later', JSON.stringify(await geo()));
  await push([L.feedItem(base, 'op', { d: 2.2, play: 'NEW PLAY 2', player: base.op.S[0], t: Date.now() })], 400);
  ctx.log('animations started (tnew restarts):', JSON.stringify(await ctx.js('window.__an')), 'items flagged new:', await ctx.count('#ticker2 .tci.new'), 'of', await ctx.count('#ticker2 .tset:first-child .tci'));
  await dismissAll();
  ctx.log('shot ticker', await ctx.shot('02-ticker'));

  const long = 'X'.repeat(600) + ' <img src=x onerror=alert(1)> & "quotes"';
  await push([
    L.feedItem(base, 'me', { d: -4.2, play: 'Stat correction: rush yards removed', player: byPos('RB') }),
    L.feedItem(base, 'me', { d: 0.0499, play: 'tiny', player: byPos('TE') }),
    L.feedItem(base, 'op', { d: 3.3, play: long, player: base.op.S[1] }),
  ], 400);
  await ctx.js(`document.querySelector('.fm[data-f=league]').click()`); await ctx.sleep(200);
  ctx.log('feed first 3 rows', JSON.stringify(await ctx.js(`[...document.querySelectorAll('#feed .fi')].slice(0,3).map(e=>e.innerText.replace(/\\n/g,' | ').slice(0,200))`)));
  ctx.log('feed row height of long-play row', await ctx.js(`Math.round(document.querySelectorAll('#feed .fi')[0].getBoundingClientRect().height)`), 'feed container', JSON.stringify(await ctx.js(`(()=>{const f=document.querySelector('#feed .feed'); const c=getComputedStyle(f); return {h:Math.round(f.getBoundingClientRect().height), oy:c.overflowY, mh:c.maxHeight, sh:f.scrollHeight}})()`)));
  ctx.log('ticker play text length for first ticker item', JSON.stringify(await ctx.js(`document.querySelector('#ticker2 .tci .tcl2').textContent.length`)));
  const many = Array.from({ length: 40 }, (_, i) => L.feedItem(base, i % 2 ? 'op' : 'me', { d: (i % 5) + 0.3, play: 'bulk ' + i, player: S[i % S.length], t: Date.now() + i }));
  await push(many, 600);
  ctx.log('feed rows after 40 at once', await ctx.count('#feed .fi'), 'celebrations visible:', JSON.stringify((await rd()).length));
  await dismissAll();

  const cases = [
    ['A non-TD +7.0 (60-yd catch, no score)', { d: 7.0, play: 'D.Watson pass deep right to J.Cooper for 60 yards to the CLE 5.', player: byPos('WR') }],
    ['B +0.3 yds RB while last play (someone elses) is a TD', { d: 0.3, play: 'D.Watson pass to J.Cooper for 9 yards, TOUCHDOWN.', player: byPos('RB') }],
    ['C -4.0 correction, play text has TOUCHDOWN', { d: -4.0, play: 'D.Watson pass to J.Cooper for 9 yards, TOUCHDOWN.', player: byPos('WR') }],
    ['D kicker +1 XP, last play text = TD', { d: 1.0, play: 'Cooper 9 yd pass, TOUCHDOWN', player: byPos('K') }],
    ['E QB passing TD +4.6, play text = extra point', { d: 4.6, play: 'Andre Szmyt extra point is GOOD.', player: byPos('QB') }],
    ['F real rush TD +6.4 text TD', { d: 6.4, play: 'N.Chubb 1 yard rush, TOUCHDOWN.', player: byPos('RB') }],
    ['G D/ST +10 (kickoff PA/YA tier points)', { d: 10, play: 'Kickoff', player: S.find(x => x.pos === 'D/ST') }],
    ['H 2-pt conv +2.0', { d: 2.0, play: 'TWO-POINT CONVERSION ATTEMPT. J.Cooper rush is GOOD', player: byPos('RB') }],
    ['I opponent TD +6.1', { who: 'op', d: 6.1, play: 'J.Smith 5 yard pass, TOUCHDOWN', player: base.op.S[2] }],
    ['J player of NEITHER team +8 TD', { d: 8, play: 'X TOUCHDOWN', player: byPos('WR'), neither: true }],
  ];
  for (const [name, o] of cases) {
    const it = L.feedItem(base, o.who || 'me', { ...o, t: Date.now() });
    if (o.neither) { it.mine = false; it.opp = false; }
    await push([it], 700);
    const r = await rd(); ctx.log(name.padEnd(56), '=>', JSON.stringify(r.map(x => ({ cls: x.cls.replace('celeb ', ''), word: x.word && x.word.replace(/\n/g, ' '), pts: x.pts }))));
    if (name.startsWith('A')) ctx.log('shot A', await ctx.shot('03-celeb-nonTD-A'));
    if (name.startsWith('I')) ctx.log('shot I', await ctx.shot('04-celeb-opp-I'));
    await dismissAll();
  }
  const t0 = Date.now();
  await push([0, 1, 2].map(i => L.feedItem(base, 'me', { d: 6 + i, play: `TD number ${i + 1} TOUCHDOWN`, player: S[i], t: Date.now() + i })), 100);
  const seen = []; let cur = '';
  for (let i = 0; i < 60; i++) { const r = await rd(); const w = r.map(x => x.pts.split('|')[1] + '').join(','); if (w && w !== cur) { cur = w; seen.push([Date.now() - t0, w, r.length]); } await ctx.sleep(500); }
  ctx.log('queue of 3 TDs (no clicks): [ms since push, text, #overlays]', JSON.stringify(seen));
  await dismissAll();
  await push([L.feedItem(base, 'me', { d: 6.5, play: 'TOUCHDOWN click test', player: S[0], t: Date.now() })], 1200);
  const a = await ctx.count('.celeb'); await ctx.click('.celeb'); await ctx.sleep(300); const b = await ctx.count('.celeb'); await ctx.sleep(400); const c = await ctx.count('.celeb');
  ctx.log('click dismiss: before/300ms/700ms', a, b, c);
  await push([L.feedItem(base, 'me', { d: 6.5, play: 'TOUCHDOWN overlap test', player: S[1], t: Date.now() })], 900);
  await ctx.js(`document.getElementById('bSet').click()`); await ctx.sleep(300);
  ctx.log('what is under settings button during celebration:', await ctx.js(`(()=>{const r=document.getElementById('bSet').getBoundingClientRect(); const e=document.elementFromPoint(r.left+5,r.top+5); return e.closest('.celeb')?'celeb overlay blocks it':e.id||e.tagName})()`));
  await dismissAll();
  await ctx.click('#nSeason'); await ctx.sleep(300);
  await push([L.feedItem(base, 'me', { d: 6.5, play: 'TOUCHDOWN on season tab', player: S[2], t: Date.now() })], 900);
  ctx.log('celebration while on Season tab:', JSON.stringify((await rd()).map(x => x.word)));
  await dismissAll(); await ctx.click('#nMatch');
  ctx.log('errors', JSON.stringify(ctx.errors));
};
