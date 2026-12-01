// Round 2 Breaker: leaf-by-leaf malformed-data fuzzing of the snapshot (wrong type at every leaf), plus a hand-made list of shape attacks on the new fields.
// logOnce() in the renderer suppresses repeated identical messages, so each distinct error is reported with the FIRST path that triggered it.
module.exports = async ctx => {
  const L = require('./lib')(ctx);
  const { clone, live, newer, probe, txt } = L;
  await L.skipTour();
  const JUNK = [null, 'zz', 7, {}, []];
  const leaves = (o, path, out, depth) => {
    if (depth > 5) return;
    if (Array.isArray(o)) { o.slice(0, depth < 2 ? 3 : 1).forEach((x, i) => leaves(x, path.concat(i), out, depth + 1)); if (o.length) out.push(path.concat('*arr*')); return; }
    if (o && typeof o === 'object') { for (const k of Object.keys(o)) leaves(o[k], path.concat(k), out, depth + 1); return; }
    out.push(path);
  };
  const setp = (root, p, v) => { let o = root; for (let i = 0; i < p.length - 1; i++) { o = o[p[i]]; if (o == null) return false; } const k = p[p.length - 1]; if (k === '*arr*') { return false; } o[k] = v; return true; };
  const seen = new Map(); let total = 0, delivered = 0;
  const msgs = () => ctx.errors.map(e => `${e.message.slice(0, 100)} @${e.src}:${e.line}`);
  async function fuzz(label, base, view, roots) {
    await ctx.click(view); await ctx.sleep(150);
    const send = s => ctx.win.webContents.send('data', s);
    const ok = clone(base);
    const lv = []; leaves(base, [], lv, 0);
    const paths = lv.filter(p => p[p.length - 1] !== '*arr*' && (!roots || roots.includes(p[0])));
    ctx.log(`FUZZ ${label} (${view}): ${paths.length} leaf paths x ${JUNK.length} junk values`);
    let bad = 0;
    for (const p of paths) for (const j of JUNK) {
      const s = clone(base); if (!setp(s, p, j === null ? null : clone(j))) continue; s.t = Date.now(); s.seq = L.nextSeq(); total++;
      const n0 = ctx.errors.length; send(s); await ctx.sleep(35);
      const g = clone(ok); g.t = Date.now(); g.seq = L.nextSeq(); send(g); await ctx.sleep(30);
      const fresh = msgs().slice(n0);
      for (const m of fresh) if (!seen.has(m)) { seen.set(m, `${label}/${view} ${p.join('.')} = ${JSON.stringify(j)}`); bad++; }
    }
    // after all that: does the page still render the good snapshot fully?
    await ctx.sleep(300);
    ctx.log(`   done: new distinct errors ${bad}; hero ok=${/\d+\.\d/.test(await txt('#hero'))} rows=${await ctx.count('#h2h tbody tr')} games=${await ctx.count('.gwrap')}`);
  }
  const g = live(), nw = newer(); nw.seq = L.nextSeq();
  await ctx.send(L.prep(g)); await ctx.sleep(400);
  await fuzz('live', g, '#nMatch', ['me', 'op', 'games', 'sources', 'teams', 'league', 'alerts', 'swings', 'byGame', 'propsById', 'props', 'feed', 'hist', 'standings', 'errors', 'auth', 'stale', 'needTeam', 'bye', 'myId', 'focusId', 'week', 'leagueName', 'wp', 'playoff', 'seasonYear', 'leagueId']);
  await fuzz('live', g, '#nPlayers', ['me', 'op', 'propsById', 'league']);
  // Projections tab: pick a snapshot where players carry mkt; make sure one player is selected
  await fuzz('live', g, '#nMarket', ['me', 'op', 'propsById']);
  // season (current format, pregame)
  await ctx.send(nw); await ctx.sleep(400);
  await fuzz('pregame', nw, '#nSeason', ['season', 'standings', 'teams', 'myId']);
  await fuzz('pregame', nw, '#nMatch', ['season', 'standings', 'teams', 'sources', 'league', 'hist', 'feed']);
  ctx.log(`FUZZ total mutations ${total}; distinct error messages ${seen.size}`);
  for (const [m, w] of seen) ctx.log('  ERR', m, '<=', w);
  ctx.log('final errors list size', ctx.errors.length);
};
