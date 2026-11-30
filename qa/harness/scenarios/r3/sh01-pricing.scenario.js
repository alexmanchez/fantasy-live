// Round 3 verifier, SH2-01: what a 5c/64c book and a 3c/99c book show on screen and which rung is the headline chip.
// Uses the tester's snapshot builder (qa/harness/scenarios/r2-sharp/lib.js) only to build input; every number below is read from the DOM.
const L = require('../r2-sharp/lib.js');
module.exports = async ctx => {
  await ctx.js("localStorage.setItem('fl.tour','1')"); await ctx.reload();
  const { M } = L;
  const mkt = (ser, n, b, a, l, prev) => ({ ticker: `${ser}-26NOV30CARTB-CARDWALLER88-${n}`, yes_sub_title: `Darren Waller: ${n}+`, floor_strike: n - 0.5, status: 'active', result: '', yes_bid_dollars: String(b), yes_ask_dollars: String(a), last_price_dollars: l == null ? '0' : String(l), previous_price_dollars: prev == null ? '0' : String(prev), volume_fp: '500' });
  const scen = async (name, defs) => {
    const { s, g } = L.base(ctx);
    const rows = defs.map(([n, b, a, l, pv]) => M.propRow(mkt('KXNFLRECYDS', n, b, a, l, pv), 'KXNFLRECYDS', 'Rec yds')).filter(Boolean);
    const items = M.pickProps(rows, { full: 'Darren Waller', pos: 'TE', g: { ab: 'CAR', state: 'PRE' }, box: null });
    L.putStarter(s, g, items); s.seq = (scen.n = (scen.n || 500000) + 1); await ctx.send(s); await ctx.sleep(1200);
    const it = items.find(i => i.ser === 'KXNFLRECYDS');
    ctx.log(`--- ${name}`);
    for (const r of it.ladder) ctx.log(`   rung ${r.line}: book ${r.bid}/${r.ask} last ${r.last} -> p ${r.p == null ? 'null' : Math.round(r.p * 100) + '%'} ${r.src || ''}${r.wide ? ' WIDE' : ''}`);
    ctx.log(`   main chip (node): line ${it.main && it.main.line} p ${it.main && it.main.p != null ? Math.round(it.main.p * 100) + '%' : null} ${it.main && it.main.src}${it.main && it.main.wide ? ' WIDE' : ''}`);
    ctx.log('   matchup props strip: ' + ((await ctx.text('#props')) || '').replace(/\s+/g, ' ').slice(0, 220));
    await ctx.click('#nPlayers'); await ctx.sleep(350);
    await ctx.js(`document.querySelector('[data-pid="2576925"]').click()`); await ctx.sleep(1000);
    const rowsT = await ctx.js(`[...document.querySelectorAll('.card.lad')].map(c=>c.querySelector('.h').innerText+' :: '+[...c.querySelectorAll('tbody tr')].map(r=>[...r.children].map(x=>x.innerText.trim()).join(' | ')).join(' ## '))`);
    rowsT.slice(0, 2).forEach(t => ctx.log('   player ladder: ' + t.replace(/\s+/g, ' ')));
    await ctx.shot(name.replace(/[^a-z0-9]+/gi, '-').toLowerCase(), { full: true });
    await ctx.click('#nMatch'); await ctx.sleep(250);
  };
  await scen('A 5c-64c and 3c-99c books next to a tight 41 percent line', [[60, .05, .64, .20, .20], [80, .40, .42, .41, .41], [100, .03, .99, .02, .02]]);
  await scen('B only bad books: 5c-64c, 3c-99c, 15c-45c', [[60, .05, .64, .20, .20], [100, .03, .99, .02, .02], [120, .15, .45, .20, .20]]);
  await scen('C one-sided and empty: bid only, no last', [[60, .40, 0, .90, .90], [100, .03, .99, 0, 0]]);
  ctx.log(`RESULT consoleErrors=${ctx.errors.length}`); if (ctx.errors.length) ctx.log(JSON.stringify(ctx.errors.slice(0, 5)));
};
