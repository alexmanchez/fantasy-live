// Adversarial ladders through the real pickProps / fair / project, then DOM assertions on every surface.
const L = require('./lib');
module.exports = async ctx => {
  await ctx.js("localStorage.setItem('fl.tour','1')"); await ctx.reload();
  const { s, g } = L.base(ctx), M = L.M;
  const mkt = (ser, n, b, a, l, prev, extra = {}) => ({ ticker: `${ser}-26NOV30CARTB-CARDWALLER88-${n}`, yes_sub_title: `Darren Waller: ${n}+`, floor_strike: n - 0.5, status: 'active', result: '',
    yes_bid_dollars: String(b), yes_ask_dollars: String(a), last_price_dollars: l == null ? '0' : String(l), previous_price_dollars: prev == null ? '0' : String(prev), volume_fp: '500', ...extra });
  const defs = [
    [10, .78, .79, .79, .79], [20, .62, .55, .58, .58], [30, 0, .11, .21, .21], [40, .02, .99, .30, .30], [50, .05, .60, .21, .21], [60, 0, 1, 0, 0],
    [70, .5, .6, .5, .5, { status: 'finalized', result: 'yes' }], [80, 0, .01, 0, .3, { status: 'finalized', result: 'no' }], [90, .99, 1, .99, .96], [100, .03, .99, .02, .02],
    [110, .185 - .18, .185, .185, .18], [120, .40, .41, .41, .42], [130, .395, .405, .40, .41],
  ];
  const rows = defs.map(([n, b, a, l, pv, x]) => M.propRow(mkt('KXNFLRECYDS', n, b, a, l, pv, x), 'KXNFLRECYDS', 'Rec yds')).filter(Boolean);
  rows.push(...[[1, .39, .41, .40, .40], [2, .01, .03, .02, .02]].map(([n, b, a, l, pv]) => M.propRow(mkt('KXNFLTD', n, b, a, l, pv), 'KXNFLTD', 'TD')));
  rows.push(...[[8, .45, .55, .5, .5], [10, .30, .40, .35, .35]].map(([n, b, a, l, pv]) => M.propRow({ ...mkt('KXNFLFFPTS', n, b, a, l, pv), yes_sub_title: `Darren Waller: ${n}+` }, 'KXNFLFFPTS', 'Fantasy pts')));
  const items = M.pickProps(rows, { full: 'Darren Waller', pos: 'TE', g: { ab: 'CAR', state: 'PRE' }, box: null });
  const td = items.find(i => i.ser === 'KXNFLTD'); td.ladder = td.ladder.concat([M.pmTdRung({ bid: .50, ask: .56, vol: 1200 })]);
  L.putStarter(s, g, items);
  await ctx.send(s); await ctx.sleep(1500);
  const T = sel => ctx.text(sel).then(t => (t || '').replace(/\s+/g, ' '));
  ctx.log('NODE fair for each rec-yds rung:'); for (const r of items.find(i => i.ser === 'KXNFLRECYDS').ladder) ctx.log('  ', r.line, `bid ${r.bid} ask ${r.ask} last ${r.last} prev ${r.prev}`, '=> p', r.p, r.src, r.wide ? 'wide' : '', 'chg', r.chg, r.hit ? 'HIT' : '', r.miss ? 'MISS' : '');
  ctx.log('PROPS chips:', await T('#props'));
  await ctx.click('#nPlayers'); await ctx.sleep(400);
  await ctx.js(`document.querySelector('[data-pid="2576925"]').click()`); await ctx.sleep(1200);
  ctx.log('PLAYER LADDERS rows:');
  const rowsT = await ctx.js(`[...document.querySelectorAll('.card.lad')].map(c=>c.querySelector('.h').innerText+' :: '+[...c.querySelectorAll('tbody tr')].map(r=>[...r.children].map(x=>x.innerText.trim()).join(' | ')).join(' ## '))`);
  rowsT.forEach(t => ctx.log(t));
  ctx.log('shot', await ctx.shot('adv-player', { full: true }));
  // chart modal ladder table
  ctx.calls.length = 0;
  await ctx.js(`document.querySelector('.card.lad tr[data-tk$="-30"]').click()`); await ctx.sleep(1200);
  ctx.log('MODAL:', await T('#modal'));
  ctx.log('modal ipc:', JSON.stringify(ctx.calls.map(c => c.ch + ':' + JSON.stringify(c.args)).slice(0, 4)));
  ctx.log('shot', await ctx.shot('adv-modal'));
  await ctx.js(`document.getElementById('mClose')&&document.getElementById('mClose').click()`); await ctx.sleep(300);
  await ctx.click('#nMarket'); await ctx.sleep(800);
  ctx.log('PROJECTIONS:', (await T('#vMarket')).slice(0, 1800));
  ctx.log('shot', await ctx.shot('adv-projections', { full: true }));
  ctx.log('errors', JSON.stringify(ctx.errors));
};
