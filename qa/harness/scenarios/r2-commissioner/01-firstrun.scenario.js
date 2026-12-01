// R2 Commissioner: the whole first-run journey for a leaguemate, driven through the DOM.
// node_modules/electron/dist/electron.exe qa/harness/run.js --scenario=qa/harness/scenarios/r2-commissioner/01-firstrun.scenario.js --out=qa/shots/r2-commissioner
const J = x => JSON.stringify(x);
module.exports = async ctx => {
  const base = ctx.load('qa/fixtures/new/' + require('fs').readdirSync('qa/fixtures/new').filter(f => f.endsWith('.json')).sort().pop());
  const clone = o => JSON.parse(JSON.stringify(o));
  const T = (base.teams || []).slice(0, 12).map((t, i) => ({ id: t.id, name: 'Team ' + String.fromCharCode(65 + i), abbrev: 'T' + t.id, logo: '' }));
  const nm = id => (T.find(t => t.id === id) || {}).name;
  const rename = s => { // strip real names from the snapshot: replace by Team A.. everywhere in league/standings/me/op
    const map = Object.fromEntries((base.teams || []).map((t, i) => [t.id, 'Team ' + String.fromCharCode(65 + i)]));
    const fix = x => { if (x && typeof x === 'object') { if (typeof x.id === 'number' && x.id < 100 && map[x.id] && typeof x.name === 'string' && !x.pos && !x.slotName) { x.name = map[x.id]; if ('logo' in x) x.logo = ''; } for (const k in x) fix(x[k]); } };
    fix(s); s.leagueName = 'Test League';
    for (const f of s.feed || []) { f.team = map[f.tid] || 'Team'; f.oppName = 'Opponent'; }
    for (const g of s.league || []) for (const k of ['h', 'a']) { g[k].name = map[g[k].id]; g[k].logo = ''; }
    for (const k of ['me', 'op']) if (s[k]) { s[k].name = map[s[k].id]; s[k].logo = ''; }
    return s;
  };
  const ok = rename(clone(base)); ok.t = Date.now();
  const mine = ok.myId;
  const hero = async () => (await ctx.text('#hero') || '').replace(/\s+/g, ' ').slice(0, 260);
  const ban = async () => (await ctx.text('#banner') || '').replace(/\s+/g, ' ').trim();
  const calls = () => ctx.calls.filter(c => ['cfg:set', 'login', 'logout', 'focus'].includes(c.ch)).map(c => c.ch + ' ' + J(c.args));
  const settle = async (ms = 300) => ctx.sleep(ms);
  const sel = async id => ctx.js(`(()=>{const e=document.getElementById('${id}');return e?(e.tagName==='SELECT'?e.options[e.selectedIndex].text:e.value):null})()`);
  const setVal = (id, v) => ctx.js(`(()=>{const e=document.getElementById('${id}');e.value=${J(v)};e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));})()`);

  // ---- A. signed out ----
  await ctx.js("localStorage.removeItem('fl.tour')"); await ctx.reload();
  await ctx.send({ t: Date.now(), seq: 1, errors: [], needLogin: true, auth: 'signedOut', leagueId: 1330096, seasonYear: 2026, games: [], sources: { espn: { ok: true }, nfl: { ok: true }, kalshi: { ok: true }, pm: { ok: true } } });
  await settle();
  ctx.log('A signed-out hero:', await hero());
  ctx.log('A banner:', J(await ban()), ' header Sign-in button visible:', await ctx.js("getComputedStyle(document.getElementById('bLogin')).display"), ' chip:', J(await ctx.text('#youChip')));
  for (const tab of ['#nPlayers', '#nMarket', '#nSeason']) { await ctx.click(tab); await settle(120); ctx.log('A', tab, J((await ctx.text('.pview:not(.hid)') || '').replace(/\s+/g, ' ').slice(0, 120))); }
  await ctx.click('#nMatch'); await settle(120);
  ctx.log('A shot', await ctx.shot('a-signedout'));
  // league id edit: invalid, cancel, valid
  await ctx.click('[data-fl="lgEdit"]'); await settle(120);
  ctx.log('A edit open: input value', await ctx.js("document.getElementById('onbLg').value"), 'focused', await ctx.js("document.activeElement.id"));
  await setVal('onbLg', '0'); await ctx.click('[data-fl="lgSave"]'); await settle(120);
  ctx.log('A save 0 ->', J((await ctx.text('.onb-lg') || '').replace(/\s+/g, ' ')), J(await ctx.text('#onbLgH')), 'calls', calls().length);
  await setVal('onbLg', '12.5'); await ctx.click('[data-fl="lgSave"]'); await settle(120);
  ctx.log('A save 12.5 ->', J(await ctx.text('#onbLgH')), 'calls', J(calls()));
  await setVal('onbLg', '1330096'); await ctx.click('[data-fl="lgSave"]'); await settle(120);
  ctx.log('A save same id ->', await hero().then(h => h.slice(0, 40)), 'calls', J(calls()));
  await ctx.click('[data-fl="lgEdit"]'); await setVal('onbLg', '4242'); await ctx.click('[data-fl="lgSave"]'); await settle(200);
  ctx.log('A save 4242 -> shown id text:', J((await ctx.text('.onb-lg') || '').replace(/\s+/g, ' ')), 'calls', J(calls()));
  ctx.log('A (no new snapshot yet) a second edit shows value:'); await ctx.click('[data-fl="lgEdit"]'); ctx.log('   ', await ctx.js("document.getElementById('onbLg').value")); await ctx.click('[data-fl="lgCancel"]');
  // leaguemate pushes snapshot with the new league id (as main would) -> "shown" clears
  await ctx.send({ t: Date.now(), seq: 2, errors: [], needLogin: true, auth: 'signedOut', leagueId: 4242, seasonYear: 2026, games: [] }); await settle();
  ctx.log('A after snapshot leagueId=4242:', J((await ctx.text('.onb-lg') || '').replace(/\s+/g, ' ')));
  // Enter / Escape keys inside the field
  await ctx.click('[data-fl="lgEdit"]'); await ctx.js("(()=>{const i=document.getElementById('onbLg');i.value='777';i.dispatchEvent(new Event('input',{bubbles:true}));i.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));})()"); await settle(200);
  ctx.log('A Enter in field -> calls tail', J(calls().slice(-1)));
  await ctx.click('[data-fl="lgEdit"]'); await ctx.js("document.getElementById('onbLg').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))"); await settle(100);
  ctx.log('A Escape -> editor closed:', !(await ctx.exists('#onbLg')));
  // Sign-in button
  await ctx.click('[data-fl="login"]'); ctx.log('A Sign in click -> calls', J(calls().slice(-1)));

  // ---- B. wrong account ----
  const nm2 = { t: Date.now(), seq: 3, errors: ['This ESPN account is not a member of league 1330096'], needLogin: false, auth: 'notMember', leagueId: 1330096, seasonYear: 2026, games: [], sources: ok.sources, stale: false, needTeam: false, bye: false };
  await ctx.send(nm2); await settle();
  ctx.log('B notMember hero:', await hero()); ctx.log('B banner:', J(await ban())); ctx.log('B shot', await ctx.shot('b-notmember'));
  for (const tab of ['#nPlayers', '#nMarket', '#nSeason']) { await ctx.click(tab); await settle(100); ctx.log('B', tab, J((await ctx.text('.pview:not(.hid)') || '').replace(/\s+/g, ' ').slice(0, 130))); }
  await ctx.click('#nMatch');
  await ctx.click('[data-fl="switch"]'); await settle(150); ctx.log('B Switch account -> calls', J(calls().slice(-2)));
  await ctx.click('[data-fl="league"]'); await settle(300); ctx.log('B Change league -> dialog open:', await ctx.exists('.dlg.set'), 'focus:', await ctx.js('document.activeElement.id'));
  await ctx.click('#sCancel'); await settle(150);

  // ---- C. league not found / other error ----
  await ctx.send({ ...nm2, seq: 4, errors: ['League 1330096 was not found for season 2026'], auth: 'leagueNotFound' }); await settle();
  ctx.log('C 404 hero:', await hero()); ctx.log('C banner:', J(await ban())); ctx.log('C shot', await ctx.shot('c-notfound'));
  await ctx.send({ ...nm2, seq: 5, errors: ['ESPN returned an error (500)'], auth: 'error' }); await settle();
  ctx.log('C2 error banner:', J(await ban()), 'hero:', await hero());

  // ---- D. needTeam picker ----
  const nt = rename(clone(ok)); nt.seq = 6; nt.myId = null; nt.needTeam = true; delete nt.me; delete nt.op; delete nt.alerts; delete nt.swings; delete nt.byGame; delete nt.props; delete nt.propsById; delete nt.focusId; delete nt.hist; delete nt.wp;
  await ctx.send(nt); await settle(400);
  ctx.log('D picker hero:', await hero()); ctx.log('D banner:', J(await ban()), ' chip:', J(await ctx.text('#youChip')));
  ctx.log('D buttons:', await ctx.count('.onb-team'), 'strip text:', J((await ctx.text('#strip') || '').replace(/\s+/g, ' ').slice(0, 100)));
  ctx.log('D shot', await ctx.shot('d-picker', { full: false }));
  for (const tab of ['#nPlayers', '#nMarket', '#nSeason']) { await ctx.click(tab); await settle(100); ctx.log('D', tab, J((await ctx.text('.pview:not(.hid)') || '').replace(/\s+/g, ' ').slice(0, 130))); }
  await ctx.click('#nMatch');
  ctx.log('D tour started during picker?', await ctx.js("!document.getElementById('tour').classList.contains('hid')"));
  // view another matchup while still needing a team
  await ctx.click('#strip [data-mu]'); await settle(200); ctx.log('D strip click -> focus call', J(calls().slice(-1)));
  const nt2 = clone(nt); nt2.seq = 7; nt2.focusId = ok.league[1].h.id; nt2.me = clone(ok.league[1].h); nt2.op = clone(ok.league[1].a); nt2.me.name = nm(nt2.me.id); nt2.op.name = nm(nt2.op.id); nt2.hist = []; nt2.wp = 0.5; nt2.alerts = []; nt2.swings = []; nt2.byGame = {};
  // me/op in a snapshot are the "pack" shape; reuse the real one from base but relabel
  const real = clone(ok); nt2.me = clone(real.op); nt2.op = clone(real.me); nt2.me.name = 'Team X'; nt2.op.name = 'Team Y'; nt2.focusId = nt2.me.id; nt2.alerts = real.alerts; nt2.swings = real.swings; nt2.byGame = real.byGame; nt2.hist = real.hist; nt2.wp = 0.4; nt2.props = real.props; nt2.propsById = real.propsById;
  await ctx.send(nt2); await settle(400);
  ctx.log('D2 viewing with myId null: viewing bar:', J((await ctx.text('#viewing') || '').replace(/\s+/g, ' ')), ' back button:', await ctx.exists('#viewing [data-mu]'), ' banner:', J(await ban()));
  ctx.log('D2 hero head:', (await hero()).slice(0, 160)); ctx.log('D2 gTitle:', J(await ctx.text('#gTitle')), ' insights head:', J((await ctx.text('#insights') || '').replace(/\s+/g, ' ').slice(0, 120)));
  ctx.log('D2 alerts in page (should be hidden):', await ctx.count('#insights .al.red, #insights .al.warn'));
  ctx.log('D2 shot', await ctx.shot('d2-viewing-noteam'));
  nt.seq = 7.5; await ctx.send(nt); await settle(200);
  // pick a team
  const pickId = T[8].id; await ctx.js(`document.querySelector('.onb-team[data-id="${pickId}"]').click()`); await settle(300);
  ctx.log('D3 pick -> calls', J(calls().slice(-1)), ' hero:', (await hero()).slice(0, 80), ' buttons disabled:', await ctx.js("[...document.querySelectorAll('.onb-team')].every(b=>b.disabled)"));
  // main pushes a snapshot with the team set
  const picked = rename(clone(ok)); picked.seq = 8; picked.myId = mine; await ctx.send(picked); await settle(500);
  ctx.log('E picked: chip', J(await ctx.text('#youChip')), ' hero head', (await hero()).slice(0, 80), ' tour visible', await ctx.js("!document.getElementById('tour').classList.contains('hid')"));
  ctx.log('E tour text:', J((await ctx.text('#tour') || '').replace(/\s+/g, ' ')));
  ctx.log('E shot tour', await ctx.shot('e-tour1'));
  for (let i = 0; i < 4; i++) { await ctx.click('#tour [data-fl="tourNext"]'); await settle(120); }
  ctx.log('E tour done, hidden:', await ctx.js("document.getElementById('tour').classList.contains('hid')"), 'fl.tour', await ctx.js("localStorage.getItem('fl.tour')"));
  await ctx.reload(); await ctx.send(picked); await settle(500);
  ctx.log('E tour after reload (should not show):', await ctx.js("!document.getElementById('tour').classList.contains('hid')"));

  // ---- F. Settings: every control ----
  await ctx.click('#bSet'); await settle(400);
  ctx.mock.cfg.teamId = 0;
  ctx.log('F settings open; fields: league', await sel('sLeague'), 'season', await sel('sSeason'), 'team', await sel('sTeam'), 'celeb', await sel('sCeleb'), 'notify', await ctx.js("document.getElementById('sNot').checked"));
  ctx.log('F team options:', J(await ctx.js("[...document.getElementById('sTeam').options].map(o=>o.text)")));
  ctx.log('F season options:', J(await ctx.js("[...document.getElementById('sSeason').options].map(o=>o.text)")));
  ctx.log('F shot', await ctx.shot('f-settings'));
  const n0 = ctx.calls.length;
  await ctx.click('#sSave'); await settle(200); ctx.log('F Save untouched -> calls:', J(ctx.calls.slice(n0).map(c => c.ch + ' ' + J(c.args))));
  await ctx.click('#bSet'); await settle(300);
  await setVal('sLeague', ''); await ctx.click('#sSave'); await settle(100); ctx.log('F empty league -> error:', J(await ctx.text('#sErr')), 'dialog still open', await ctx.exists('.dlg.set'));
  await setVal('sLeague', '-5'); await ctx.click('#sSave'); await settle(100); ctx.log('F -5 ->', J(await ctx.text('#sErr')));
  await setVal('sLeague', '1.5'); await ctx.click('#sSave'); await settle(100); ctx.log('F 1.5 ->', J(await ctx.text('#sErr')));
  await setVal('sLeague', '99999999999999999999'); await ctx.click('#sSave'); await settle(150); ctx.log('F 20 digits -> calls', J(ctx.calls.slice(n0).map(c => c.ch + ' ' + J(c.args))), 'err', J(await ctx.text('#sErr')), 'open', await ctx.exists('.dlg.set'));
  if (await ctx.exists('.dlg.set')) await ctx.click('#sCancel');
  ctx.mock.cfg.leagueId = 1330096; ctx.mock.cfg.teamId = 0;
  await ctx.click('#bSet'); await settle(300);
  await setVal('sLeague', '4242'); await setVal('sSeason', '2025'); await ctx.js("(()=>{const e=document.getElementById('sTeam');e.selectedIndex=3;e.dispatchEvent(new Event('change',{bubbles:true}))})()");
  await ctx.js("document.getElementById('sNot').click()"); await setVal('sCeleb', 'off');
  const n1 = ctx.calls.length; await ctx.click('#sSave'); await settle(200);
  ctx.log('F Save league 4242, season 2025, team #3, notify off ->', J(ctx.calls.slice(n1).map(c => c.ch + ' ' + J(c.args))));
  ctx.log('F celeb mode saved:', await ctx.js("localStorage.getItem('fl.celeb')"), ' dialog closed:', !(await ctx.exists('.dlg.set')));
  // Cancel path discards
  await ctx.click('#bSet'); await settle(300); await setVal('sLeague', '555'); const n2 = ctx.calls.length; await ctx.click('#sCancel'); await settle(100); ctx.log('F Cancel -> calls', J(ctx.calls.slice(n2).map(c => c.ch)));
  await ctx.click('#bSet'); await settle(300); await ctx.js("document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))"); await settle(150); ctx.log('F Escape closes dialog:', !(await ctx.exists('.dlg.set')));
  // sign out confirm flow
  await ctx.click('#bSet'); await settle(300); await ctx.click('#sOut'); await settle(100);
  ctx.log('F sign-out confirm text:', J((await ctx.text('#sAcct') || '').replace(/\s+/g, ' ')), 'focus', await ctx.js('document.activeElement.id'));
  await ctx.click('#sOutNo'); await settle(100); ctx.log('F keep signed in ->', J((await ctx.text('#sAcct') || '').replace(/\s+/g, ' ')));
  await ctx.click('#sOut'); await ctx.click('#sOutYes'); await settle(200); ctx.log('F sign out -> calls', J(calls().slice(-1)));
  // Settings while signed out: team select
  await ctx.send({ t: Date.now(), seq: 20, errors: [], needLogin: true, auth: 'signedOut', leagueId: 1330096, seasonYear: 2026, games: [] }); await settle();
  await ctx.click('#bSet'); await settle(300);
  ctx.log('F signed-out settings: account row', J((await ctx.text('#sAcct') || '').replace(/\s+/g, ' ')), 'team options', J(await ctx.js("[...document.getElementById('sTeam').options].map(o=>o.text)")));
  ctx.mock.cfg.teamId = 77; await ctx.click('#sCancel'); await ctx.click('#bSet'); await settle(300);
  ctx.log('F cfg.teamId=77 (not in list) options', J(await ctx.js("[...document.getElementById('sTeam').options].map(o=>o.text)")), 'selected', await sel('sTeam'));
  await ctx.click('#sCancel');
  ctx.log('calls total ipc:', ctx.calls.map(c => c.ch).join(','));
};
