// T-08: viewing another matchup (bar, wording, no advice, back button), and with myId null.
const { mk } = require('./lib');
module.exports = async ctx => {
  const { base, snap, ck, both, done } = mk(ctx);
  await ctx.js("localStorage.setItem('fl.tour','1')"); await ctx.reload();
  const mine = snap({ alerts: [{ lvl: 'warn', html: 'Lineup advice: start <b>Someone</b> instead.' }] });
  await ctx.send(mine); await ctx.sleep(400);
  ck('own matchup: no viewing bar', (await ctx.text('#viewing')) === '');
  ck('own matchup: Your games', (await ctx.text('#gTitle')) === 'Your games');
  ck('own matchup: advice shown', /Lineup advice/.test(await ctx.text('#insights')));
  ck('own matchup: insights say You', /You need|Projected to win/.test(await ctx.text('#insights')));
  const other = snap({ alerts: mine.alerts, focusId: mine.op.id });
  await ctx.send(other); await ctx.sleep(400);
  const bar = await ctx.text('#viewing');
  ck('viewing bar names both teams', bar.includes(other.me.name) && bar.includes(other.op.name) && /Viewing/.test(bar), bar);
  ck('back button present', await ctx.exists('#viewing button[data-mu]'));
  ck('games heading uses team name', (await ctx.text('#gTitle')) === other.me.name + "'s games", await ctx.text('#gTitle'));
  ck('no advice for a team that is not mine', !/Lineup advice/.test(await ctx.text('#insights')));
  const ins = await ctx.text('#insights');
  ck('insights never say you/your', !/\byou\b|\byour\b/i.test(ins), ins.replace(/\n/g, ' | '));
  ck('hero status uses names', !/\bYou:|\bOpp:/.test(await ctx.text('#hero .status')), await ctx.text('#hero .status'));
  ck('league subtitle', /click a matchup to view it/.test(await ctx.text('#league')));
  await both('c-viewing-other');
  const n0 = ctx.calls.filter(c => c.ch === 'focus').length;
  await ctx.click('#viewing button');
  const fc = ctx.calls.filter(c => c.ch === 'focus');
  ck('back button calls focus(myId)', fc.length === n0 + 1 && fc[fc.length - 1].args[0] === other.myId, JSON.stringify(fc.slice(-1)));
  await ctx.send(snap({ alerts: mine.alerts })); await ctx.sleep(300);
  ck('bar gone after returning', (await ctx.text('#viewing')) === '' && (await ctx.text('#gTitle')) === 'Your games');
  // myId null
  const nt = snap({ needTeam: true, myId: null, focusId: base.me.id });
  await ctx.send(nt); await ctx.sleep(400);
  const b2 = await ctx.text('#viewing');
  ck('myId null: bar shown', /Viewing/.test(b2), b2);
  ck('myId null: no back button', !(await ctx.exists('#viewing button')));
  ck('myId null: no "your/you" in games heading', !/your/i.test(await ctx.text('#gTitle')));
  await both('c-viewing-noteam');
  done();
};
