// SW: ticker steady-state visibility, feed scroll jump, clean celebration queue, stale-timer overlap after click-dismiss
const L = require('./lib');
module.exports = async ctx => {
  const base = L.clone(ctx.load(ctx.snaps().pop()));
  let feed = [];
  const mk = () => { const s = L.clone(base); s.t = Date.now(); L.goLive(s, s.games[0].id); s.feed = [...feed]; return s; };
  const push = async (items, wait = 300) => { feed = [...items, ...feed]; await ctx.send(mk()); await ctx.sleep(wait); };
  const S = base.me.S;
  const cnt = () => ctx.count('.celeb');
  // (a) ticker steady state
  for (let i = 0; i < 8; i++) feed.push(L.feedItem(base, i % 2 ? 'op' : 'me', { d: 2 + i, t: Date.now() - (8 - i) * 60000, play: 'Seed ' + i, player: S[i] }));
  await ctx.send(mk()); await ctx.sleep(800);
  await ctx.js(`TK.off = -1500`); await ctx.sleep(300);
  const g = () => ctx.js(`(()=>{const v=document.querySelector('#ticker2 .tview').getBoundingClientRect(); const it=document.querySelector('#ticker2 .tset .tci').getBoundingClientRect(); const it2=document.querySelectorAll('#ticker2 .tset')[1].querySelector('.tci').getBoundingClientRect(); return {viewL:Math.round(v.left), viewR:Math.round(v.right), off:Math.round(TK.off), w:TK.w, firstItemL:Math.round(it.left), firstItemR:Math.round(it.right), copy2L:Math.round(it2.left), firstText:document.querySelector('#ticker2 .tset .tci .tcl2').textContent}})()`);
  const vis = () => ctx.js(`(()=>{const v=document.querySelector('#ticker2 .tview').getBoundingClientRect(); return [...document.querySelectorAll('#ticker2 .tci')].filter(e=>{const r=e.getBoundingClientRect(); return r.right>v.left && r.left<v.right}).map(e=>e.querySelector('.tcl2').textContent)})()`);
  ctx.log('visible items before:', JSON.stringify(await vis()));
  const pre = await g(); ctx.log('before new item', JSON.stringify(pre));
  await push([L.feedItem(base, 'me', { d: 7.1, play: 'BRAND NEW TD', player: S[0], t: Date.now() })], 100);
  const post = await g(); ctx.log('after new item', JSON.stringify(post));
  ctx.log('visible items after:', JSON.stringify(await vis()));
  const waitS = Math.max(0, (post.copy2L - post.viewR) / 60);
  ctx.log(`new item is off-screen; its next on-screen appearance is its 2nd copy at x=${post.copy2L} (view right edge ${post.viewR}); at 60 px/s that is ~${waitS.toFixed(0)} s away`);
  ctx.log('shot', await ctx.shot('05-ticker-steady'));

  // (b) feed scroll jump
  await ctx.js(`document.querySelector('#feed .feed').scrollTop = 300`); await ctx.sleep(100);
  const topText = () => ctx.js(`(()=>{const f=document.querySelector('#feed .feed'); const fr=f.getBoundingClientRect(); const e=[...f.querySelectorAll('.fi')].find(x=>x.getBoundingClientRect().bottom>fr.top+5); return {scrollTop:f.scrollTop, firstVisible:e&&e.querySelector('.fp')?e.querySelector('.fp').textContent:''}})()`);
  for (let i = 0; i < 12; i++) feed.push(L.feedItem(base, 'me', { d: 1.2, play: 'older ' + i, player: S[i % S.length], t: Date.now() - 600000 - i * 1000 }));
  await ctx.send(mk()); await ctx.sleep(200); await ctx.js(`document.querySelector('#feed .feed').scrollTop = 300`); await ctx.sleep(100);
  const b1 = await topText(); ctx.log('feed reading position before new item', JSON.stringify(b1));
  await push([L.feedItem(base, 'me', { d: 3.1, play: 'NEWEST ITEM', player: S[1], t: Date.now() })], 200);
  const b2 = await topText(); ctx.log('feed reading position after new item', JSON.stringify(b2));

  // (c) clean queue of 3
  await ctx.reload(); feed = []; await ctx.send(mk()); await ctx.sleep(500);
  const t0 = Date.now(); const ev = [];
  await push([0, 1, 2].map(i => L.feedItem(base, 'me', { d: 6.2 + i, play: `TD number ${i + 1} TOUCHDOWN`, player: S[i], t: Date.now() + i })), 50);
  let last = -1;
  for (let i = 0; i < 70; i++) { const n = await cnt(); const txt = await ctx.js(`[...document.querySelectorAll('.celeb .cpts b')].map(e=>e.textContent).join(',')`); const key = n + ':' + txt; if (key !== last) { ev.push([Date.now() - t0, n, txt]); last = key; } await ctx.sleep(400); }
  ctx.log('(c) clean queue of 3, no clicks: [ms, #overlays, points shown]', JSON.stringify(ev));

  // (d) click-dismiss first, then watch for overlap when its stale 6.5s timer fires
  await ctx.reload(); feed = []; await ctx.send(mk()); await ctx.sleep(500);
  const t1 = Date.now(); const ev2 = [];
  await push([0, 1, 2].map(i => L.feedItem(base, 'me', { d: 6.2 + i, play: `TD number ${i + 1} TOUCHDOWN`, player: S[i], t: Date.now() + i })), 700);
  await ctx.click('.celeb'); // user dismisses #1 immediately
  last = -1;
  for (let i = 0; i < 75; i++) { const n = await cnt(); const txt = await ctx.js(`[...document.querySelectorAll('.celeb .cpts b')].map(e=>e.textContent).join(',')`); const key = n + ':' + txt; if (key !== last) { ev2.push([Date.now() - t1, n, txt]); last = key; } await ctx.sleep(400); }
  ctx.log('(d) user clicks #1 away at ~0.7 s: [ms, #overlays, points shown]', JSON.stringify(ev2));
  ctx.log('errors', JSON.stringify(ctx.errors));
};
