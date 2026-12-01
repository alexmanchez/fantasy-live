// Feed / ticker / celebrations
const { clone } = require('./_lib');
module.exports = async ctx => {
  const B = ctx.base(); B.t = Date.now();
  const me = B.me.S.filter(p => p.pos !== 'D/ST' && p.pos !== 'K'), op = B.op.S.filter(p => p.pos !== 'D/ST' && p.pos !== 'K');
  const K = B.me.S.find(p => p.pos === 'K'), DST = B.me.S.find(p => p.pos === 'D/ST');
  let T = Date.now();
  const mk = (p, d, play, who = 'mine', dt = 0) => ({ t: T + dt, id: p.id, n: p.n, pos: p.pos, ab: p.g.ab, head: p.head, d, act: p.act + d, tid: who === 'mine' ? B.me.id : B.op.id, team: who === 'mine' ? B.me.name : B.op.name, tot: 100 + d, oppName: who === 'mine' ? B.op.name : B.me.name, oppTot: 90, mine: who === 'mine', opp: who === 'opp', play });
  const celebCount = () => ctx.js(`document.querySelectorAll('.celeb').length`);
  const hook = () => ctx.js(`(()=>{ window.__cel=[]; new MutationObserver(ms=>{for(const m of ms)for(const n of m.addedNodes) if(n.classList&&n.classList.contains('celeb')) window.__cel.push({t:Date.now(), word:n.querySelector('.cword')?.innerText.split(String.fromCharCode(10)).join(' / '), cls:n.className, pts:n.querySelector('.cpts b')?.innerText, who:n.querySelector('.cfoot b')?.innerText});}).observe(document.body,{childList:true}); })()`);
  await hook();
  // ---- A: first snapshot empty feed (errors), then restored 30-item feed (restart case)
  const old = []; for (let i = 0; i < 30; i++) old.push(mk(me[i % me.length], i % 3 === 0 ? 6.4 : i % 3 === 1 ? 4.2 : 0.9, i % 3 === 0 ? 'T.Hill 20 yard pass, TOUCHDOWN' : 'Rush for 5 yards', 'mine', -3600000 - i * 60000));
  const empty = { t: Date.now(), errors: ['ESPN Fantasy: espn returned 503'], needLogin: false, games: B.games, feed: undefined };
  await ctx.send(empty); await ctx.sleep(300);
  const full = clone(B); full.t = Date.now(); full.feed = old;
  await ctx.send(full); await ctx.sleep(600);
  ctx.log('A restart after error-first: celebQ length', await ctx.js(`celebQ.length`), 'on screen', await celebCount(), 'seen', await ctx.js(`JSON.stringify(window.__cel.map(c=>c.word))`));
  ctx.log('A shot', await ctx.shot('03A-restart-flood'));
  // clean slate: reload page
  await ctx.reload();
  // ---- B: proper priming (first snap with feed) then new items
  await hook();
  const f0 = clone(B); f0.feed = old.slice(0, 5); f0.t = Date.now(); await ctx.send(f0); await ctx.sleep(500);
  ctx.log('B primed: celebQ', await ctx.js(`celebQ.length`), 'cel', await ctx.js(`window.__cel.length`));
  // false positives: stat correction +5.6 for WR (not TD), kicker XP w/ TD play text, D/ST, 3 TDs at once
  T = Date.now();
  const items = [
    mk(me[0], 5.6, 'M.Thomas pass complete to K.Allen for 12 yards to the DAL 40. (stat correction on earlier play)', 'mine'),   // false TD
    mk(K, 1, 'T.Hill 7 yard pass to J.Doe, TOUCHDOWN. Extra point pending', 'mine', 10),               // kicker XP w/ TD text
    mk(DST, 2, 'Punt 40 yards, TOUCHDOWN nullified by penalty', 'mine', 20),
    mk(me[1], 7.3, 'J.Doe rush for 3 yards TOUCHDOWN', 'mine', 30),
    mk(me[2], 6.7, 'A.Smith 40 yard pass TOUCHDOWN', 'mine', 40),
    mk(op[0], 6.2, 'Opp TD', 'opp', 50),
    mk(me[3], -2, 'Fumble lost', 'mine', 60),
    mk(me[4], 4.1, 'long play text '.repeat(30), 'mine', 70),
  ];
  const f1 = clone(f0); f1.t = Date.now(); f1.feed = items.slice().sort((a, b) => b.t - a.t).concat(f0.feed); await ctx.send(f1); await ctx.sleep(500);
  ctx.log('B 8 new items: celebQ remaining', await ctx.js(`celebQ.length`), 'shown so far', await ctx.js(`JSON.stringify(window.__cel.map(c=>c.word+' '+c.pts+' '+c.who))`));
  ctx.log('B shot celeb', await ctx.shot('03B-celebration-first'));
  // timing: click dismiss on first celebration, then see whether celebQ pops again from stale timer
  const t0 = Date.now();
  await ctx.js(`document.querySelector('.celeb').click()`);
  await ctx.sleep(700);
  const s1 = await ctx.js(`({n:document.querySelectorAll('.celeb').length, q:celebQ.length, cel:window.__cel.length, on:celebOn})`);
  ctx.log('B after click-dismiss +0.7s', JSON.stringify(s1));
  // wait until the original 6.5 s timer of celeb #1 would fire (6.5s after creation) and watch overlaps
  let maxOverlap = 0, log = [];
  for (let i = 0; i < 40; i++) { await ctx.sleep(500); const n = await ctx.js(`document.querySelectorAll('.celeb:not(.out)').length`); maxOverlap = Math.max(maxOverlap, n); log.push(n); }
  ctx.log('B overlap samples (every 0.5s)', log.join(''), 'max simultaneous active', maxOverlap, 'celebs created', await ctx.js(`window.__cel.length`), 'queue', await ctx.js(`celebQ.length`));
  ctx.log('celebs all', JSON.stringify(await ctx.js('window.__cel.map(c=>c.word.split(String.fromCharCode(10)).join(" ")+" "+c.pts+" "+c.who+" "+c.cls)')));
  const seq=[]; for(let i=0;i<30;i++){ const ks=await ctx.js('[...document.querySelectorAll("#ticker2 .tci")].map(e=>(e.querySelector(".tn")||{}).innerText+":"+(e.querySelector(".tpts")||{}).innerText.split(String.fromCharCode(10))[0])'); const k=ks.join(' | '); if(seq[seq.length-1]!==k) seq.push(k); await ctx.sleep(1000);} ctx.log('ticker sequence over 30s', JSON.stringify(seq));
  // ticker
  ctx.log('ticker items', JSON.stringify(await ctx.js(`[...document.querySelectorAll('#ticker2 .tci')].map(e=>e.innerText.split(String.fromCharCode(10)).join(' / ').slice(0,110))`)));
  ctx.log('ticker shot', await ctx.shot('03C-ticker'));
  ctx.log('feed text 1st items', JSON.stringify(await ctx.js(`[...document.querySelectorAll('#feed .fi')].slice(0,10).map(e=>e.innerText.split(String.fromCharCode(10)).join(' / ').slice(0,100))`)));
  ctx.log('ticker direct innerHTML writes: static grep in app.js lines 1002,1013,1051');
};
