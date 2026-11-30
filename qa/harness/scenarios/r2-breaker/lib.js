// shared helpers for the Round 2 Breaker scenarios (renderer side)
const path = require('path');
const ROOT = path.resolve(__dirname, '..', '..', '..', '..');
const U1 = require(path.join(ROOT, 'qa', 'harness', 'scenarios', 'build-u1', 'lib.js'));
const clone = o => JSON.parse(JSON.stringify(o));
module.exports = ctx => {
  let seq = 100000;
  const live = () => { const s = U1.liveSnap(ctx); const n = Date.now(); const so = { ok: true, lastOk: n, err: null, backoff: false };
    Object.assign(s, { auth: 'ok', stale: false, needTeam: false, bye: false, leagueId: 1330096, seasonYear: 2026, buildMs: 20, sources: { espn: { ...so }, nfl: { ...so }, kalshi: { ...so }, pm: { ...so } }, teams: (s.standings || []).map(t => ({ id: t.id, name: t.name, abbrev: t.abbrev || '', logo: t.logo || '' })) });
    if (s.myId == null && s.me) s.myId = s.me.id; if (s.focusId == null && s.me) s.focusId = s.me.id; return s; };                       // live NFL game, upgraded to the current market fields
  const newer = f => ctx.load(path.join(ROOT, 'qa', 'fixtures', 'new', f || 'snap-155426.json')); // current format, pregame
  const fx = f => ctx.load(path.join(ROOT, 'test', 'fixtures', f));
  const prep = s => { s = clone(s); s.t = Date.now(); s.seq = ++seq; if (s.sources) for (const k in s.sources) if (s.sources[k]) s.sources[k].lastOk = Date.now(); return s; };
  const send = async (s, wait = 150) => { await ctx.send(s); if (wait) await ctx.sleep(wait); };
  const sendP = async (s, wait) => send(prep(s), wait);
  const skipTour = async () => { await ctx.js("localStorage.setItem('fl.tour','1')"); await ctx.reload(); };
  const norm = t => (t || '').replace(/\s+/g, ' ').trim();
  const txt = async sel => norm(await ctx.text(sel));
  // run fn, report new console errors
  const probe = async (name, fn) => {
    const n0 = ctx.errors.length; let thrown = null;
    try { await fn(); } catch (e) { thrown = e.message; }
    const errs = [...new Set(ctx.errors.slice(n0).map(e => `${e.message.slice(0, 110)} @${e.src}:${e.line}`))];
    ctx.log(`[${name}] errors=${errs.length}${errs.length ? ' :: ' + errs.slice(0, 3).join(' || ') : ''}${thrown ? ' THROWN ' + thrown : ''}`);
    return errs;
  };
  return { ...U1, clone, live, newer, fx, prep, send, sendP, skipTour, norm, txt, probe, nextSeq: () => ++seq, ROOT };
};
