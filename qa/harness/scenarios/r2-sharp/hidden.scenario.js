// Does the new "two informative rungs" rule hide information, and is that said on screen?
//   A: one liquid Kalshi TD 1+ rung (4.5c wide book) and nothing else   B: the same plus a Polymarket 1+ quote   C: 1+ hit, only 2+ left
const L = require('./lib');
module.exports = async ctx => {
  await ctx.js("localStorage.setItem('fl.tour','1')"); await ctx.reload();
  const T = sel => ctx.text(sel).then(t => (t || '').replace(/\s+/g, ' '));
  const mkt = (ser, n, b, a, l, x = {}) => ({ ticker: `${ser}-26NOV30CARTB-CARDWALLER88-${n}`, yes_sub_title: `Darren Waller: ${n}+`, floor_strike: n - 0.5, status: 'active', result: '', yes_bid_dollars: String(b), yes_ask_dollars: String(a), last_price_dollars: String(l), previous_price_dollars: String(l), volume_fp: '9000', ...x });
  for (const [name, rowsDef, poly] of [['A single TD rung', [['KXNFLTD', 1, .04, .05, .05]], null], ['B single TD rung + Polymarket', [['KXNFLTD', 1, .04, .05, .05]], { bid: .05, ask: .08 }]]) {
    const { s, g } = L.base(ctx), M = L.M;
    const rows = rowsDef.map(([ser, n, b, a, l]) => M.propRow(mkt(ser, n, b, a, l), ser, ser));
    const items = M.pickProps(rows, { full: 'Darren Waller', pos: 'TE', g: { ab: 'CAR', state: 'PRE' }, box: null });
    if (poly) items.find(i => i.ser === 'KXNFLTD').ladder.push(M.pmTdRung({ ...poly, vol: 800 }));
    const p = L.putStarter(s, g, items);
    await ctx.send(s); await ctx.sleep(900);
    ctx.log('=== ' + name + ' | p.mkt present:', !!p.mkt, p.mkt ? `mean ${p.mkt.mean} quality ${p.mkt.quality} coverage ${JSON.stringify(p.mkt.coverage)}` : '');
    ctx.log('hero:', (await T('#hero')).match(/Market.{0,60}/) || 'no market line in hero');
    ctx.log('props chips:', await T('#props'));
    await ctx.click('#nMarket'); await ctx.sleep(500);
    const t = await T('#vMarket'); ctx.log('projections tab (first 700):', t.slice(0, 700));
    ctx.log('any "ESPN only/no market" explanation on Projections tab?', /no market|not priced|too few|fewer than|only one/i.test(t));
    await ctx.click('#nMatch'); await ctx.sleep(200);
  }
  ctx.log('errors', JSON.stringify(ctx.errors));
};
