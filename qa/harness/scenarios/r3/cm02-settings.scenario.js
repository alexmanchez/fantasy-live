// Round 3 verifier, CM2-02: Settings team dropdown and the exact cfg:set payload, independent cases.
const F = require('../fix-b/lib.js');   // snapshot builders only
let fails = 0;
module.exports = async ctx => {
  await F.init(ctx); await ctx.resize(1500, 940);
  const chk = (name, cond, extra) => { if (!cond) fails++; ctx.log((cond ? 'PASS ' : 'FAIL ') + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); };
  const setVal = (id, v, ev = 'input') => ctx.js(`(()=>{const e=document.getElementById('${id}'); e.value=${JSON.stringify(String(v))}; e.dispatchEvent(new Event('${ev}',{bubbles:true}));})()`);
  const team = () => ctx.js(`(()=>{const s=document.getElementById('sTeam'); return {disabled:s.disabled, value:s.value, opts:[...s.options].map(o=>o.textContent), hint:document.getElementById('sTeamH').textContent.trim()}})()`);
  const open = async () => { await ctx.click('#bSet'); await ctx.sleep(450); };
  const payload = () => { const c = ctx.calls.find(x => x.ch === 'cfg:set'); return c ? c.args[0] : null; };
  const save = async () => { ctx.calls.length = 0; await ctx.click('#sSave'); await ctx.sleep(400); return payload(); };
  const live = () => F.clone(F.L.four(ctx));
  const send = async s => { s.seq = (send.n = (send.n || 800000) + 1); s.t = Date.now(); await ctx.send(s); await ctx.sleep(450); };
  const teams = live().teams; ctx.log('teams in snapshot: ' + teams.length + ' ids ' + teams.slice(0, 4).map(t => t.id).join(','));
  ctx.mock.cfg.leagueId = 1330096; ctx.mock.cfg.season = 0; ctx.mock.cfg.teamId = 0;
  await send(live());

  // C1 pick a team, no other change: payload carries only teamId
  await open(); let t = await team(); chk('C1 list present, Detect selected', t.opts.length > 3 && t.value === '0' && !t.disabled, { n: t.opts.length });
  await setVal('sTeam', teams[2].id, 'change');
  let p = await save(); chk('C1 pick a team: payload is exactly {teamId: picked}', p && Object.keys(p).join() === 'teamId' && p.teamId === Number(teams[2].id), p);
  ctx.mock.cfg.teamId = Number(teams[2].id);
  // C2 pick then edit league: teamId must be 0, never the picked id
  await open(); await setVal('sTeam', teams[3].id, 'change'); await setVal('sLeague', 777, 'input'); await ctx.sleep(150); t = await team();
  chk('C2 picked a team, then edited league: select is Detect+disabled', t.disabled && t.value === '0' && t.opts.length === 1, t);
  p = await save(); chk('C2 payload: new league with teamId 0', p && p.leagueId === 777 && p.teamId === 0, p);
  ctx.mock.cfg.leagueId = 1330096; ctx.mock.cfg.teamId = Number(teams[2].id);
  // C3 season auto -> explicit year equal to the current effective season: what is sent
  const yr = new Date().getFullYear();
  await open(); await setVal('sSeason', yr, 'change'); p = await save();
  chk('C3 season auto -> ' + yr + ' (same effective season): payload', !!p, p); ctx.log('INFO C3 note: teamId in payload=' + (p && p.teamId) + (p && p.teamId === 0 ? ' (clears the saved pick although the effective season did not change if the current NFL season is ' + yr + ')' : ''));
  ctx.mock.cfg.season = 0; ctx.mock.cfg.teamId = Number(teams[2].id);
  // C4 league and notify together; league + season + team
  await open(); await setVal('sLeague', 555); await ctx.js(`document.getElementById('sNot').click()`); p = await save();
  chk('C4 league + notify: teamId 0 included', p && p.leagueId === 555 && p.teamId === 0 && p.notify === false, p); ctx.mock.cfg.leagueId = 1330096; ctx.mock.cfg.notify = true;
  await open(); await setVal('sLeague', 556); await setVal('sSeason', yr - 1, 'change'); p = await save();
  chk('C4b league + season: one payload with teamId 0', p && p.leagueId === 556 && p.season === yr - 1 && p.teamId === 0, p); ctx.mock.cfg.leagueId = 1330096; ctx.mock.cfg.season = 0;
  // C5 invalid league inputs: no cfg:set, error shown, dropdown state
  for (const v of ['', '0', '-5', '12.5']) {
    await open(); await setVal('sLeague', v); await ctx.sleep(100); t = await team(); p = await save(); const err = (await ctx.text('#sErr')) || '';
    ctx.log(`INFO C5 league "${v}": team select disabled=${t.disabled} opts=${t.opts.length}; payload=${JSON.stringify(p)}; error="${err.trim()}"`);
    chk('C5 league "' + v + '": no teamId=0 sent for an invalid league', !p || (p.teamId === undefined) || (Number.isInteger(p.leagueId) && p.leagueId > 0), p);
    await ctx.click('#sCancel').catch(() => {}); await ctx.sleep(150);
  }
  // C6 league edited then reverted, then Save: nothing sent
  await open(); await setVal('sLeague', 999); await setVal('sLeague', 1330096); await ctx.sleep(100); t = await team(); p = await save();
  chk('C6 edited then reverted: list back, Save sends nothing', !t.disabled && t.opts.length > 3 && p === null, { disabled: t.disabled, n: t.opts.length, p });
  // C7 cancel after editing: nothing sent
  await open(); await setVal('sLeague', 12345); ctx.calls.length = 0; await ctx.click('#sCancel'); await ctx.sleep(300);
  chk('C7 Cancel after a league edit sends nothing', !ctx.calls.some(c => c.ch === 'cfg:set'));
  // C8 league not loaded: snapshot with no teams (loading / error) while c.teamId = 5
  ctx.mock.cfg.teamId = 5;
  const noTeams = live(); noTeams.teams = []; await send(noTeams);
  await open(); t = await team(); chk('C8 league not loaded: only Detect, no raw "Team 5", hint shown', t.opts.length === 1 && !/Team \d/.test(t.opts.join()) && t.hint.length > 0 && !t.disabled, t);
  p = await save(); chk('C8 Save untouched sends nothing (saved pick kept)', p === null, p);
  await open(); await setVal('sLeague', 4242); t = await team(); p = await save();
  chk('C8b not loaded + league edited: teamId 0 with new league', p && p.leagueId === 4242 && p.teamId === 0, { t: t.opts, p }); ctx.mock.cfg.leagueId = 1330096;
  const noKey = live(); delete noKey.teams; await send(noKey);
  await open(); t = await team(); chk('C8c snapshot without a teams field: no crash, Detect only', t.opts.length === 1, t); await ctx.click('#sCancel'); await ctx.sleep(150);
  // C9 signed out
  ctx.mock.cfg.teamId = 3;
  await send(F.L.fixture ? F.L.fixture(ctx, 'snapshot-signedout.json') : live());
  await open(); t = await team(); chk('C9 signed out: only Detect, no "Team 3"', t.opts.length === 1 && !/Team \d/.test(t.opts.join()), t);
  await setVal('sLeague', 31337); p = await save(); chk('C9b signed out + league edited: teamId 0', p && p.leagueId === 31337 && p.teamId === 0, p); ctx.mock.cfg.leagueId = 1330096;
  // C10 team names with markup and very long names
  const evil = live(); evil.teams = evil.teams.map((x, i) => i === 0 ? { ...x, name: '<img src=x onerror=alert(1)>' + 'N'.repeat(80) } : x); await send(evil);
  await open(); t = await team(); chk('C10 markup in a team name is text, not an element', t.opts[1].startsWith('<img') && !(await ctx.js(`!!document.querySelector('#sTeam img')`)), t.opts[1].slice(0, 30)); await ctx.click('#sCancel'); await ctx.sleep(150);
  // C11 the select must not stay enabled+stale when the window is re-opened after a save with a new league (reads fresh cfg)
  ctx.mock.cfg.leagueId = 4242; ctx.mock.cfg.teamId = 0; await send(noTeams); await open(); t = await team();
  chk('C11 reopen after league change (cfg:get now 4242, teams not loaded): only Detect', t.opts.length === 1 && !t.disabled, t); await ctx.click('#sCancel'); await ctx.sleep(150);
  // C12 viewing/needTeam snapshot: list present, Detect selected, picking works
  ctx.mock.cfg.leagueId = 1330096; const nt = F.clone(F.L.fixture ? F.L.fixture(ctx, 'snapshot-needteam.json') : live()); await send(nt);
  await open(); t = await team(); ctx.log('INFO C12 needTeam snapshot: select ' + JSON.stringify({ n: t.opts.length, v: t.value, hint: t.hint }));
  await ctx.shot('cm02-settings-needteam'); await ctx.click('#sCancel');
  ctx.log(`RESULT fails=${fails} consoleErrors=${ctx.errors.length}`); if (ctx.errors.length) ctx.log(JSON.stringify(ctx.errors.slice(0, 5)));
};
