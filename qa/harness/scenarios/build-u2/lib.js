// Shared helpers for the U2 scenarios.
const src = (o = {}) => ({ ok: true, lastOk: Date.now(), err: null, backoff: false, ...o });
exports.src = src;
exports.mk = (ctx, file) => {
  const base = file ? ctx.load(file) : ctx.base(); let seq = 1000;
  const sources = () => ({ espn: src(), nfl: src(), kalshi: src(), pm: src() });
  const teams = (base.standings || []).map(s => ({ id: s.id, name: s.name, abbrev: '', logo: '' }));
  const snap = (o = {}) => ({ ...JSON.parse(JSON.stringify(base)), seq: ++seq, t: Date.now(), auth: 'ok', needLogin: false, stale: false, needTeam: false, bye: false, leagueId: 1330096, seasonYear: 2026, sources: sources(), teams, errors: [], feed: [], ...o });
  let bad = 0;
  const ck = (name, ok, extra) => { if (!ok) bad++; ctx.log((ok ? 'PASS ' : 'FAIL ') + name + (extra ? ' :: ' + extra : '')); };
  const both = async name => { await ctx.sleep(300); await ctx.shot(name + '-dark'); await ctx.click('#thFlip'); await ctx.sleep(500); await ctx.shot(name + '-light'); await ctx.click('#thFlip'); await ctx.sleep(100); };
  const fresh = (o = {}) => ({ t: Date.now() - 2000, id: 4242, n: 'Test Back', pos: 'RB', ab: 'DAL', head: '', d: 1, act: 5, tid: 9, team: 'Team A', tot: 50, oppName: 'Team B', oppTot: 40, mine: true, opp: false, play: '', ...o });
  return { base, snap, ck, both, fresh, sources, done: () => { ctx.log(bad ? 'FAILED ' + bad : 'ALL PASS'); ctx.log('console errors:', JSON.stringify(ctx.errors)); } };
};
