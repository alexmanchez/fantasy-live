module.exports = async ctx => {
  const b = ctx.base(); b.t = Date.now();
  // D/ST and K labels via stat() in H2H
  const d = b.me.S.find(x => x.pos === 'D/ST'), k = b.me.S.find(x => x.pos === 'K');
  d.g.state = 'FINAL'; k.g.state = 'FINAL';
  d.brk = { head: '20 PA · 301 YDS allowed', items: [{ l: 'PA 20', n: null, pts: 0 }, { l: 'YA 300-349', n: null, pts: -1 }, { l: 'Sack', n: 1, pts: 1 }, { l: 'Safety', n: 2, pts: 4 }, { l: 'Fum rec', n: 2, pts: 2 }, { l: 'INT', n: 3, pts: 6 }, { l: 'Def TD', n: 2, pts: 12 }, { l: 'Blocked kick', n: 2, pts: 4 }] };
  k.brk = { head: 'FG 5/6 · PAT 2/2', items: [{ l: 'FG 40-49', n: 2, pts: 8 }, { l: 'FG 0-39', n: 3, pts: 9 }, { l: 'Missed FG', n: 2, pts: -2 }, { l: 'PAT', n: 2, pts: 2 }] };
  await ctx.send(b); await ctx.sleep(500);
  const txt = await ctx.js(`[...document.querySelectorAll('.brk')].map(e=>e.innerText.split(String.fromCharCode(10)).join(' / '))`);
  ctx.log('BRK text:', JSON.stringify(txt));
  ctx.log('shot', await ctx.shot('03a-brk', { full: true }));
  // game log: K, D/ST, QB, bye, traded, no games
  await ctx.click('#nPlayers'); await ctx.sleep(300);
  const rows = (n, f) => Array.from({ length: n }, (_, i) => f(i));
  ctx.mock.gamelog = id => id === d.id ? { pos: 'D/ST', total: 88.5, avg: 8.9, owned: 61.2, rows: rows(18, i => i === 8 ? { wk: 9, opp: 'BYE', played: false, fpts: null, proj: null } : i < 11 ? { wk: i + 1, opp: 'NYG', played: true, fpts: i - 2, proj: 7 } : { wk: i + 1, opp: '@DAL', played: false, fpts: null, proj: 7 }) }
    : id === k.id ? { pos: 'K', total: 99, avg: 9, owned: null, rows: rows(18, i => i < 11 ? { wk: i + 1, opp: 'NYG', played: true, fpts: 9, proj: 8 } : { wk: i + 1, opp: 'DAL', played: false, fpts: null, proj: 8 }) }
    : { pos: 'WR', total: 0, avg: null, owned: 0, rows: rows(18, i => ({ wk: i + 1, opp: 'BYE', played: false, fpts: null, proj: null })) };
  for (const [nm, p] of [['dst', d], ['k', k]]) {
    await ctx.js(`document.querySelector('.pcard[data-pid="${p.id}"]').click()`); await ctx.sleep(900);
    ctx.log(nm, 'glog headers:', JSON.stringify(await ctx.js(`[...document.querySelectorAll('#glog th')].map(e=>e.textContent)`)), 'summary:', JSON.stringify((await ctx.text('#glog')).slice(0, 80)));
    ctx.log(nm, 'shot', await ctx.shot('03b-glog-' + nm, { full: true }));
    await ctx.click('#pBack'); await ctx.sleep(200);
  }
  // no games / empty
  const wr = b.me.S.find(x => x.pos === 'WR');
  await ctx.js(`document.querySelector('.pcard[data-pid="${wr.id}"]').click()`); await ctx.sleep(900);
  ctx.log('empty log summary:', JSON.stringify((await ctx.text('#glog')).slice(0, 120)));
  ctx.log('players on page (only 2 rosters):', await ctx.js(`(()=>{return 0})()`));
};
