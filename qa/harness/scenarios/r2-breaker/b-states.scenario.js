// Round 2 Breaker: snapshot-state combinations the renderer could be confused by.
module.exports = async ctx => {
  const L = require('./lib')(ctx);
  const { clone, live, newer, fx, prep, send, sendP, probe, txt } = L;
  await L.skipTour();
  const good = live();
  const snapshot = async tag => {
    const v = await ctx.js(`(()=>{const t=id=>{const e=document.getElementById(id);return e?e.innerText.replace(/\\s+/g,' ').trim():null};return JSON.stringify({banner:t('banner'),hero:(t('hero')||'').slice(0,110),viewing:t('viewing'),chip:t('youChip'),strip:document.querySelectorAll('#strip [data-mu]').length,rows:document.querySelectorAll('#h2h tbody tr').length,games:document.querySelectorAll('.gwrap').length,upd:t('upd'),dots:[...document.querySelectorAll('#srcStatus .sd')].map(x=>x.className.replace('sd ','')).join(','),tourVisible:!document.getElementById('tour').classList.contains('hid')})})()`);
    ctx.log(`  <${tag}>`, v);
  };
  const st = (name, mut, view) => probe(name, async () => { const s = clone(good); mut(s); await sendP(s, 350); if (view) { await ctx.click(view); await ctx.sleep(250); } await snapshot(name); if (view) await ctx.click('#nMatch'); });

  await sendP(good, 500); await snapshot('good');
  // 1 needTeam + focused matchup
  await st('needTeam + focused matchup', s => { s.needTeam = true; s.myId = null; s.focusId = s.me.id; });
  await ctx.shot('01-needteam-focused');
  await st('needTeam + focused, Players tab', s => { s.needTeam = true; s.myId = null; }, '#nPlayers');
  await st('needTeam, no me/op (picker)', s => { s.needTeam = true; s.myId = null; delete s.me; delete s.op; delete s.alerts; delete s.swings; delete s.props; delete s.byGame; delete s.propsById; delete s.focusId; });
  await ctx.shot('02-picker');
  ctx.log('  picker buttons', await ctx.count('.onb-team'));
  await st('needTeam, teams empty', s => { s.needTeam = true; s.myId = null; delete s.me; delete s.op; s.teams = []; });
  await st('needTeam, teams undefined', s => { s.needTeam = true; s.myId = null; delete s.me; delete s.op; delete s.teams; });
  await st('needTeam, 600 teams', s => { s.needTeam = true; s.myId = null; delete s.me; delete s.op; s.teams = Array.from({ length: 600 }, (_, i) => ({ id: i + 1, name: 'Team number ' + i, abbrev: 'T', logo: '' })); });
  await st('needTeam, teams names null/number/obj/dup ids', s => { s.needTeam = true; s.myId = null; delete s.me; delete s.op; s.teams = [{ id: 1, name: null }, { id: 2, name: 12345 }, { id: 3, name: { a: 1 } }, { id: 3, name: 'dup' }, { id: 'x', name: 'string id' }, { name: 'no id' }, null, 7]; });
  await st('needTeam, picker then pick (team chosen) then snapshot w/ myId', s => { s.needTeam = true; s.myId = null; delete s.me; delete s.op; });
  const p0 = await ctx.count('.onb-team'); if (p0) { await ctx.click('.onb-team'); await ctx.sleep(300); ctx.log('  picked: setCfg calls', JSON.stringify(ctx.calls.filter(c => /cfg/.test(c.ch)).slice(-1)), 'hero', (await txt('#hero')).slice(0, 80)); }
  // 2 bye + stale, bye + me
  await st('bye + stale', s => { s.bye = true; s.stale = true; s.sources.espn = { ok: false, lastOk: Date.now() - 90000, err: 'ESPN timed out', backoff: false }; delete s.me; delete s.op; delete s.alerts; delete s.swings; delete s.props; delete s.byGame; delete s.propsById; });
  await st('bye with me present (viewing other)', s => { s.bye = true; s.focusId = s.me.id + 1; });
  // 3 auth error + last good data; notMember + data; leagueNotFound + data
  for (const a of ['error', 'notMember', 'leagueNotFound']) await st('auth ' + a + ' + last good data', s => { s.auth = a; s.errors = ['x']; });
  await st('auth signedOut + data present', s => { s.auth = 'signedOut'; s.needLogin = true; });
  await st('needLogin true but auth ok', s => { s.needLogin = true; });
  await st('auth junk string / null', s => { s.auth = '<b>x</b>'; });
  await st('auth null', s => { s.auth = null; });
  // 4 sources
  await st('sources all failing', s => { for (const k in s.sources) s.sources[k] = { ok: false, lastOk: Date.now() - 600000, err: 'No internet connection', backoff: false }; s.errors = ['No internet connection']; });
  await ctx.click('#srcBtn'); await ctx.sleep(200); ctx.log('  popover', (await txt('#srcPop')).slice(0, 300)); await ctx.shot('03-sources-failing'); await ctx.js("document.body.click()");
  await st('sources: backoff + lastOk null', s => { for (const k in s.sources) s.sources[k] = { ok: true, lastOk: null, err: null, backoff: true }; });
  await st('sources: entries null / missing pm / wrong types', s => { s.sources = { espn: null, nfl: 5, kalshi: 'x', pm: undefined }; });
  await st('sources: err html + 5000 chars', s => { s.sources.kalshi = { ok: false, lastOk: 'yesterday', err: '<img src=x onerror=alert(1)>' + 'A'.repeat(5000), backoff: 'yes' }; });
  await ctx.click('#srcBtn'); await ctx.sleep(200); const pop = await ctx.js("(()=>{const p=document.getElementById('srcPop');if(!p)return null;const r=p.getBoundingClientRect();return {w:r.width,h:r.height,right:r.right,bottom:r.bottom,iw:innerWidth,ih:innerHeight,img:document.querySelectorAll('#srcPop img').length}})()"); ctx.log('  popover geometry with 5000-char err', JSON.stringify(pop)); await ctx.shot('04-popover-long'); await ctx.js("document.body.click()");
  await st('sources: lastOk in the future / negative / huge', s => { s.sources.espn.lastOk = Date.now() + 1e9; s.sources.nfl.lastOk = -5; s.sources.kalshi.lastOk = 1e18; });
  await st('sources: undefined entirely', s => { delete s.sources; });
  // 5 seq handling: backwards, reset to 1, strings
  const base = prep(good); base.seq = 5000;
  await send(base, 300); const heroA = (await txt('#hero')).slice(0, 40);
  const b2 = prep(good); b2.seq = 1; b2.me.name = 'AFTER RESTART TEAM'; b2.me.act = 99.9; await send(b2, 400);
  ctx.log('seq 5000 then seq 1 (simulated app restart, window stays open): hero shows new data?', /AFTER RESTART/.test(await txt('#hero')), '| later seq 2..4 also dropped?');
  for (let i = 2; i <= 4; i++) { const b = prep(good); b.seq = i; b.me.name = 'AFTER RESTART TEAM'; await send(b, 150); }
  ctx.log('   after seq 2,3,4: shows new data?', /AFTER RESTART/.test(await txt('#hero')), ' no-data text:', JSON.stringify(await txt('#upd')));
  await ctx.sleep(16500); ctx.log('   16 s later upd=', JSON.stringify(await txt('#upd')), '(drops are silent unless nothing is accepted for 15 s; the header then claims No data while snapshots are arriving)');
  const b3 = prep(good); b3.seq = 5001; await send(b3, 300); ctx.log('   seq 5001 accepted again: upd=', JSON.stringify(await txt('#upd')));
  for (const [lbl, v] of [['string', '7'], ['NaN', null], ['negative', -3], ['huge', 1e300], ['float', 5001.5], ['obj', {}]]) {
    const b = prep(good); b.seq = v; b.me.name = 'SEQ ' + lbl; await send(b, 150);
    ctx.log(`   seq=${JSON.stringify(v)} (${lbl}): accepted=`, /SEQ /.test(await txt('#hero')));
  }
  const h1 = prep(good); h1.seq = 9e15; await send(h1, 200);
  const h2 = prep(good); h2.seq = 9001; h2.me.name = 'AFTER HUGE'; await send(h2, 200); ctx.log('   after seq=9e15 a normal seq 9001 accepted?', /AFTER HUGE/.test(await txt('#hero')), '(one corrupt/huge seq freezes the UI until reload)');
  await ctx.reload(); await ctx.js("localStorage.setItem('fl.tour','1')");
  // 6 old-format mixed with new
  const old = clone(ctx.base()); old.t = Date.now();
  await sendP(good, 300); await snapshot('new');
  const o1 = clone(old); o1.t = Date.now(); await send(o1, 400); await snapshot('old format (no seq/sources/auth)');
  await sendP(good, 300); await snapshot('new again');
  for (let i = 0; i < 6; i++) { await send(i % 2 ? sendOld() : prep(good), 120); }
  function sendOld() { const o = clone(old); o.t = Date.now(); return o; }
  await ctx.sleep(300); await snapshot('after 6 alternating old/new');
  ctx.log('  status dots flicker? last dots=', await ctx.js("[...document.querySelectorAll('#srcStatus .sd')].length"));
  // 7 combos: stale + needTeam + bye + auth error all true
  await st('everything true', s => { s.stale = true; s.needTeam = true; s.bye = true; s.auth = 'error'; s.needLogin = true; s.errors = ['a', 'b', 'c']; });
  await st('errors = non-array / huge / html', s => { s.errors = '<b>x</b>'; });
  await st('errors array of objects/null', s => { s.errors = [null, { m: 1 }, 5, '<u>ok</u>']; });
  await st('errors 200 long strings', s => { s.errors = Array.from({ length: 200 }, (_, i) => 'Error number ' + i + ' ' + 'x'.repeat(50)); });
  await ctx.shot('05-many-errors');
  await sendP(good, 400); await snapshot('recovered');
  ctx.log('total errors:', ctx.errors.length, JSON.stringify([...new Set(ctx.errors.map(e => e.message.slice(0, 110) + ' @' + e.src + ':' + e.line))].slice(0, 12)));
};
