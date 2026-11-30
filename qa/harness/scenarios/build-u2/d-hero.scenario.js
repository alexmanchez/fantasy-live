// T-10: one projection per team; per-team status; final result.
const { mk } = require('./lib');
module.exports = async ctx => {
  const { snap, ck, both, done } = mk(ctx);
  await ctx.js("localStorage.setItem('fl.tour','1')"); await ctx.reload();
  const states = (t, arr) => t.S.forEach((x, i) => { x.g = { ...x.g, state: arr[i % arr.length] }; });
  const live = (o = {}) => {
    const s = snap(); const { me, op } = s;
    states(me, ['LIVE', 'LIVE', 'PRE', 'FINAL']); states(op, ['LIVE', 'FINAL', 'FINAL', 'FINAL']);
    me.liveN = 2; me.leftN = 1; op.liveN = 1; op.leftN = 0;
    for (const t of [me, op]) { t.espn = 100.0; t.live = 100.0; t.mktN = 0; t.mktOf = 9; t.mkt = null; t.mktAsOf = null; }
    me.act = 60.2; op.act = 70.1;
    return o.f ? (o.f(s), s) : s;
  };
  const sub = () => ctx.text('#hero .subrow');
  await ctx.send(live({ f: s => { s.op.espn = s.op.live = 108.4; } })); await ctx.sleep(400);
  let t = await sub();
  ck('ESPN only: headline per team with source label', (t.match(/Projected/g) || []).length === 3 || /Projected\s*100\.0\s*ESPN/.test(t.replace(/\n/g, ' ')), t.replace(/\n/g, ' | '));
  ck('ESPN only: no clock-based, no market', !/Clock-based/i.test(t) && !/Market/.test(t));
  ck('lead text', /Need\s*8\.4\s*more than projected/.test(t.replace(/\n/g, ' ')), t.replace(/\n/g, ' | '));
  ck('status per team', /You: 2 playing, 1 to play · Opp: 1 playing/.test(await ctx.text('#hero .status')), await ctx.text('#hero .status'));
  await both('d-hero-espn');
  await ctx.send(live({ f: s => { s.me.live = 101.3; s.op.live = 100.04; } })); await ctx.sleep(400);
  t = await sub();
  ck('clock differs: shown for me only', (t.match(/Clock-based/g) || []).length === 1 && /Clock-based\s*101\.3/.test(t.replace(/\n/g, ' ')), t.replace(/\n/g, ' | '));
  await ctx.send(live({ f: s => { s.me.mktN = 2; s.me.mkt = 97.5; s.me.mktAsOf = Date.now() - 125000; } })); await ctx.sleep(400);
  t = await sub();
  ck('market 2/9 shown with coverage', /Market\s*97\.5\s*\(2\/9 starters priced\)/.test(t.replace(/\n/g, ' ')), t.replace(/\n/g, ' | '));
  const title = await ctx.js("document.querySelector('#hero .pj2.bl').title");
  ck('market title has age', /2 minutes old/.test(title), title);
  ck('market hidden when mktN is 0 for the other team', (t.match(/Market/g) || []).length === 1);
  await both('d-hero-market');
  await ctx.send(snap()); await ctx.sleep(400);
  t = await ctx.text('#hero');
  ck('all final: result line, no Need', /Final: you lost by 17\.9/.test(t) && !/Need/.test(t), '');
  await ctx.send(snap({ focusId: 9999 })); await ctx.sleep(300);
  ck('all final, not mine: names', /Final: Team Piper beat Team Sanchez by 17\.9/.test(await ctx.text('#hero')), await ctx.text('#hero .subrow'));
  const w = snap(); w.me.act = 130.5; w.op.act = 126.3; await ctx.send(w); await ctx.sleep(300);
  ck('all final, I won', /Final: you won by 4\.2/.test(await ctx.text('#hero')));
  const x = snap(); x.me.rec = '<img src=x onerror=1>'; x.me.streak = 'W<b>3'; await ctx.send(x); await ctx.sleep(300);
  ck('rec and streak escaped', (await ctx.count('#hero img[src="x"]')) === 0 && (await ctx.count('#hero .rc b')) === 0);
  done();
};
