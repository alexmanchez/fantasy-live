// Package F: first run, team picker, settings, honest states. Asserts through the DOM and ctx.calls; logs PASS/FAIL lines.
const src = (o = {}) => ({ ok: true, lastOk: Date.now(), err: null, backoff: false, ...o });
module.exports = async ctx => {
  const base = ctx.base(); let seq = 100;
  const sources = () => ({ espn: src(), nfl: src(), kalshi: src(), pm: src() });
  const teams = (base.standings || []).map(s => ({ id: s.id, name: s.name, abbrev: '', logo: '' }));
  const healthy = () => ({ ...JSON.parse(JSON.stringify(base)), seq: ++seq, t: Date.now(), auth: 'ok', needLogin: false, stale: false, needTeam: false, bye: false, leagueId: 1330096, seasonYear: 2026, sources: sources(), teams, errors: [] });
  const noLeague = s => { for (const k of ['me', 'op', 'wp', 'alerts', 'swings', 'byGame', 'props', 'propsById', 'hist', 'league', 'feed', 'standings', 'season', 'extra', 'focusId', 'myId']) delete s[k]; return s; };
  let bad = 0;
  const ck = (name, ok, extra) => { if (!ok) bad++; ctx.log((ok ? 'PASS ' : 'FAIL ') + name + (extra ? ' :: ' + extra : '')); };
  const both = async name => { await ctx.sleep(500); await ctx.shot(name + '-dark'); await ctx.click('#thFlip'); await ctx.sleep(700); ck(name + ' light theme applied', (await ctx.js('document.documentElement.dataset.theme')) === 'light'); await ctx.shot(name + '-light'); await ctx.click('#thFlip'); await ctx.sleep(100); };
  const key = (k, sel) => ctx.js(`(()=>{const t=${sel ? `document.querySelector(${JSON.stringify(sel)})` : 'document.body'}; t.dispatchEvent(new KeyboardEvent('keydown',{key:${JSON.stringify(k)},bubbles:true,cancelable:true}));})()`);
  const overflow = () => ctx.js('document.documentElement.scrollWidth > document.documentElement.clientWidth');
  const calls = ch => ctx.calls.filter(c => c.ch === ch);
  const lastCall = ch => { const c = calls(ch); return c.length ? JSON.stringify(c[c.length - 1].args[0]) : null; };
  const hid = id => ctx.js(`document.getElementById('${id}').classList.contains('hid')`);
  const bcls = () => ctx.js("document.getElementById('banner').className");

  // 1. signed out welcome (tour must NOT show)
  const so = noLeague({ ...healthy(), auth: 'signedOut', needLogin: true });
  await ctx.send(so); await ctx.sleep(400);
  ck('welcome shows', /Welcome to Fantasy Live/.test(await ctx.text('#hero')));
  ck('welcome has sign-in button', await ctx.exists('#hero [data-fl="login"]'));
  ck('no red banner when signed out', (await ctx.text('#banner')) === '');
  ck('league id row shown', /1330096/.test(await ctx.text('#hero')));
  ck('tour hidden while signed out', await hid('tour'));
  for (const [w, h] of [[980, 640], [1500, 940]]) { await ctx.resize(w, h); await ctx.sleep(300); ck(`welcome no h-overflow ${w}`, !(await overflow())); await both(`01-welcome-${w}`); }
  // 2. league id edit
  await ctx.click('#hero [data-fl="lgEdit"]'); await ctx.sleep(150);
  ck('edit input appears', await ctx.exists('#onbLg'));
  await ctx.js("(()=>{const i=document.getElementById('onbLg'); i.value='555123'; i.dispatchEvent(new Event('input',{bubbles:true}));})()");
  await ctx.sleep(1300);
  ck('typing survives re-render', (await ctx.js("document.getElementById('onbLg').value")) === '555123');
  await ctx.shot('02-leagueedit-dark');
  await ctx.click('#hero [data-fl="lgSave"]'); await ctx.sleep(200);
  ck('cfg:set only leagueId', lastCall('cfg:set') === '{"leagueId":555123}', lastCall('cfg:set'));
  ck('shows new id optimistically', /555123/.test(await ctx.text('#hero')));
  await ctx.click('#hero [data-fl="lgEdit"]'); await ctx.js("(()=>{const i=document.getElementById('onbLg'); i.value='0'; i.dispatchEvent(new Event('input',{bubbles:true}));})()");
  const n0 = calls('cfg:set').length; await ctx.click('#hero [data-fl="lgSave"]'); await ctx.sleep(150);
  ck('invalid id rejected inline', calls('cfg:set').length === n0 && /digits only/.test(await ctx.text('#hero')));
  await key('Escape', '#onbLg'); await ctx.sleep(100);
  ck('Esc cancels editor', !(await ctx.exists('#onbLg')));

  // 3. notMember / leagueNotFound / error
  await ctx.resize(1500, 940);
  const nm = noLeague({ ...healthy(), auth: 'notMember', errors: ['ESPN says no'] }); await ctx.send(nm); await ctx.sleep(300);
  const bt = await ctx.text('#banner');
  ck('notMember text + buttons', /isn't in league 1330096/.test(bt) && /Switch account/.test(bt) && /Change league/.test(bt), bt);
  await both('03-notmember');
  const nf = noLeague({ ...healthy(), auth: 'leagueNotFound', leagueId: 42 }); await ctx.send(nf); await ctx.sleep(300);
  ck('leagueNotFound text', /League 42 wasn't found for 2026/.test(await ctx.text('#banner')) && (await ctx.exists('#banner [data-fl="league"]')));
  await both('04-leaguenotfound');
  const er = noLeague({ ...healthy(), auth: 'error', errors: ['ESPN returned an error'] }); await ctx.send(er); await ctx.sleep(300);
  ck('error text', /ESPN returned an error\s+Retrying automatically\./.test((await ctx.text('#banner')).replace(/\s+/g, ' ')), await ctx.text('#banner'));
  await both('05-error');
  await ctx.click('#nPlayers'); await ctx.sleep(100); ctx.log('Players empty (error):', JSON.stringify(await ctx.text('#vPlayers')));
  await ctx.click('#nSeason'); await ctx.sleep(100); ctx.log('Season empty (error):', JSON.stringify(await ctx.text('#vSeason')));
  await ctx.click('#nMatch');
  await ctx.send({ ...nm, seq: ++seq }); await ctx.sleep(200); await ctx.click('#banner [data-fl="league"]'); await ctx.sleep(300);
  ck('Change league opens settings focused on league id', (await ctx.exists('#sLeague')) && (await ctx.js('document.activeElement && document.activeElement.id')) === 'sLeague', (await ctx.exists('#sLeague')) + ' ' + (await ctx.js('document.activeElement.id||document.activeElement.tagName')) + ' ' + JSON.stringify(await ctx.text('#modal')).slice(0,80));
  await key('Escape'); await ctx.sleep(150);

  // 4. needTeam picker
  const nt = noLeague({ ...healthy(), needTeam: true }); nt.league = base.league; nt.standings = base.standings; nt.season = base.season;
  await ctx.send(nt); await ctx.sleep(400);
  ck('picker headline', /Which team is yours\?/.test(await ctx.text('#hero')));
  ck('picker lists every team', (await ctx.count('#hero .onb-team')) === teams.length, String(await ctx.count('#hero .onb-team')));
  ck('picker explains why', /doesn't own a team/.test(await ctx.text('#hero')));
  ck('picker offers switch + league', (await ctx.exists('#hero [data-fl="switch"]')) && (await ctx.exists('#hero [data-fl="league"]')));
  ck('no You chip while needTeam', (await ctx.text('#youChip')) === '');
  for (const [w, h] of [[980, 640], [1500, 940]]) { await ctx.resize(w, h); await ctx.sleep(300); ck(`picker no h-overflow ${w}`, !(await overflow())); await both(`06-picker-${w}`); }
  await ctx.click('#hero .onb-team:nth-child(3)'); await ctx.sleep(200);
  const pickedId = teams[2].id;
  ck('cfg:set only teamId', lastCall('cfg:set') === JSON.stringify({ teamId: pickedId }), lastCall('cfg:set'));
  await ctx.send({ ...healthy(), myId: pickedId }); await ctx.sleep(400);
  ck('You chip shows', /^You: /.test(await ctx.text('#youChip')), await ctx.text('#youChip'));
  ck('hero is a matchup again', await ctx.exists('#hero h1'));
  await both('07-youchip');
  await ctx.resize(980, 640); await ctx.sleep(300); ck('chip header no h-overflow 980', !(await overflow())); await ctx.shot('07b-youchip-980'); await ctx.resize(1500, 940);

  // tour (shown once per profile; it starts on the first healthy snapshot above)
  ck('tour shown after first successful load', !(await hid('tour')));
  ck('tour step 1', /1 of 4 · Matchup/i.test(await ctx.text('#tour')), await ctx.text('#tour'));
  await both('11-tour1');
  await ctx.click('#tour [data-fl="tourNext"]'); await ctx.sleep(100); ck('Next -> Players', /2 of 4 · Players/i.test(await ctx.text('#tour')));
  await key('Enter'); await ctx.sleep(100); ck('Enter -> Market', /3 of 4 · Market/i.test(await ctx.text('#tour')));
  await key('Enter'); await ctx.sleep(100); ck('Enter -> Season', /4 of 4 · Season/i.test(await ctx.text('#tour')) && /Done/.test(await ctx.text('#tour')));
  await ctx.shot('11b-tour4');
  await ctx.click('#tour [data-fl="tourNext"]'); await ctx.sleep(100);
  ck('Done closes tour', (await hid('tour')) && !(await ctx.count('.tour-on')));
  await ctx.reload(); await ctx.sleep(500); await ctx.send(healthy()); await ctx.sleep(400);
  ck('tour does not return after reload', await hid('tour'));
  await ctx.click('#bSet'); await ctx.sleep(250); await ctx.click('#sTour'); await ctx.sleep(200);
  ck('Show the tour again', !(await hid('tour')));
  await key('Escape'); await ctx.sleep(100); ck('Esc skips tour', await hid('tour'));
  await ctx.click('#bSet'); await ctx.sleep(250); await ctx.click('#sTour'); await ctx.sleep(200);
  await ctx.click('#tour [data-fl="tourSkip"]'); await ctx.sleep(100); ck('Skip closes tour', await hid('tour'));


  // 5. bye
  const bye = { ...noLeague({ ...healthy() }), bye: true, myId: pickedId }; bye.league = base.league; bye.standings = base.standings;
  await ctx.send(bye); await ctx.sleep(300);
  ck('bye text', /has no matchup this week/.test(await ctx.text('#hero')) && /strip/.test(await ctx.text('#hero')), await ctx.text('#hero'));
  await ctx.click('#nPlayers'); await ctx.sleep(100); ck('players bye text', /no matchup this week/.test(await ctx.text('#vPlayers')), await ctx.text('#vPlayers'));
  await ctx.click('#nMatch');
  await both('08-bye');

  // 6. stale note
  const st = { ...healthy(), stale: true }; st.sources.espn = src({ ok: false, lastOk: Date.now() - 40000, err: 'ESPN is not responding' });
  await ctx.send(st); await ctx.sleep(300);
  ck('stale note', /ESPN isn't responding\. Showing data from \d+ seconds? ago\./.test(await ctx.text('#banner')), await ctx.text('#banner'));
  ck('stale note is not red', (await bcls()) === 'note');
  ck('stale keeps hero data', await ctx.exists('#hero h1'));
  await both('09-stale');

  // 7. T-02: error -> healthy clears the banner; old seq ignored
  await ctx.send({ ...healthy(), errors: ['ESPN Fantasy: something failed'] }); await ctx.sleep(250);
  ck('red banner while failing', (await bcls()) === 'err' && /something failed/.test(await ctx.text('#banner')));
  await ctx.send(healthy()); await ctx.sleep(250);
  ck('banner cleared when healthy', (await ctx.text('#banner')) === '' && (await bcls()) === '');
  await ctx.send({ ...healthy(), seq: 5, errors: ['stale packet'] }); await ctx.sleep(250);
  ck('out-of-order snapshot dropped', (await ctx.text('#banner')) === '');

  // 8. loading states
  await ctx.send(noLeague({ ...healthy() })); await ctx.sleep(300);
  ck('loading text', /Loading your matchup/.test(await ctx.text('#hero')));
  await ctx.sleep(15500);
  ck('slow loading text', /Still loading\. ESPN may be slow\./.test(await ctx.text('#hero')), await ctx.text('#hero'));
  await ctx.send(healthy()); await ctx.sleep(300);

  // 9. settings (Esc/Enter belong to the dialog while it is open)
  await ctx.click('#bSet'); await ctx.sleep(300);
  ck('settings has no refresh field', !(await ctx.exists('#sRef')) && !/Refresh every/.test(await ctx.text('#modal')));
  ck('dialog aria', await ctx.js("(()=>{const d=document.querySelector('#modal .dlg');return d.getAttribute('role')==='dialog'&&d.getAttribute('aria-modal')==='true'&&!!document.getElementById(d.getAttribute('aria-labelledby'))})()"));
  ck('labels bound', await ctx.js("[...document.querySelectorAll('#modal label')].every(l=>l.htmlFor&&document.getElementById(l.htmlFor))"));
  ck('focus on first field', (await ctx.js('document.activeElement.id')) === 'sLeague');
  ck('team select from teams', (await ctx.count('#sTeam option')) >= teams.length + 1, String(await ctx.count('#sTeam option')));
  ck('account shows signed in', /Signed in/.test(await ctx.text('#sAcct')));
  await both('10-settings');
  await ctx.click('#sOut'); await ctx.sleep(100);
  ck('sign out needs confirm', /Sign out of ESPN on this computer\?/.test(await ctx.text('#sAcct')) && !calls('logout').length);
  await ctx.shot('10b-signout-confirm');
  await ctx.click('#sOutNo'); await ctx.sleep(100);
  await ctx.click('#sNot'); await ctx.click('#sSave'); await ctx.sleep(250);
  ck('save sends only notify', lastCall('cfg:set') === '{"notify":false}', lastCall('cfg:set'));
  ck('dialog closed + focus back on Settings', (await hid('modal')) && (await ctx.js('document.activeElement.id')) === 'bSet');
  await ctx.click('#bSet'); await ctx.sleep(250); await key('Escape'); await ctx.sleep(150);
  ck('Esc closes settings', await hid('modal'));
  await ctx.click('#bSet'); await ctx.sleep(250); await ctx.js("document.getElementById('modal').click()"); await ctx.sleep(150);
  ck('backdrop closes settings', await hid('modal'));
  const n1 = calls('cfg:set').length; await ctx.click('#bSet'); await ctx.sleep(250); await ctx.click('#sSave'); await ctx.sleep(150);
  ck('untouched Save sends nothing', calls('cfg:set').length === n1);

  ctx.log('renderer errors:', JSON.stringify(ctx.errors));
  ctx.log(bad ? `${bad} FAILURES` : 'ALL PASS');
};
