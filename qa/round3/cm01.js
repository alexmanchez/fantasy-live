'use strict';
// CM2-01 independent verification (node, main.js with mocks).  Run: node qa/round3/cm01.js
const L = require('./lib'), fs = require('fs'), crypto = require('crypto'); const { M, league, set, get, sleep } = L;
const A = '{AAAA-1111}', B = '{BBBB-2222}';
const out = []; const rec = (name, got, want) => { const pass = JSON.stringify(got) === JSON.stringify(want); out.push(`${pass ? 'PASS' : 'FAIL'}  ${name}  got=${JSON.stringify(got)} want=${JSON.stringify(want)}`); };
const L100 = league({ owners: [[A], [B], ['{C}'], ['{D}']] });
const L200 = league({ owners: [['{x}'], ['{y}'], ['{z}'], ['{w}'], [A], ['{v}']] });
const L300 = league({ owners: [['{x}'], ['{y}'], ['{z}'], ['{w}']] });
const LCO = league({ owners: [[A, B], ['{y}'], ['{z}'], ['{w}']] });
const LMULTI = league({ owners: [[A], ['{y}'], [A], ['{w}']] });
const F = { 100: L100, 200: L200, 300: L300, 400: LCO, 500: LMULTI, default: L100 };
const snap = async () => { const s = await L.load(); return { myId: s.myId === undefined ? 'undef' : s.myId, needTeam: s.needTeam }; };
const h = s => crypto.createHash('sha256').update(s).digest('hex').slice(0, 16);
(async () => {
  const cf = L.cfgFile();
  fs.writeFileSync(cf, JSON.stringify({ leagueId: 100, season: 0, teamId: 3 })); M.loadCfg(); L.fresh(F, A);
  rec('legacy teamId=3, account owns team 1', (await snap()).myId, 1);
  fs.writeFileSync(cf, JSON.stringify({ leagueId: 300, season: 0, teamId: 3 })); M.loadCfg(); L.fresh(F, B);
  rec('legacy teamId=3, account owns NOTHING in league 300 (want picker)', await snap(), { myId: null, needTeam: true });
  fs.writeFileSync(cf, JSON.stringify({ leagueId: 100, season: 0, teamId: 3 })); M.loadCfg(); L.fresh(F, B);
  L.set({ leagueId: 300 });
  rec('legacy teamId=3 (league 100), user switches to league 300 before first load, owns nothing (want picker)', await snap(), { myId: null, needTeam: true });
  fs.writeFileSync(cf, JSON.stringify({ leagueId: 100, season: 0, teamId: 3 })); M.loadCfg(); L.fresh(F, A);
  L.set({ leagueId: 200 });
  rec('legacy teamId=3 league 100 -> 200 before load, A owns 5 (want 5)', (await snap()).myId, 5);
  fs.writeFileSync(cf, JSON.stringify({ leagueId: 100, season: 0, teamId: 3 })); M.loadCfg(); L.fresh(F, '');   // signed out at first
  await M.buildSnapshot(); rec('legacy teamId, signed out: cfg:get teamId', get().teamId, 0);
  L.st.cookies = L.ck('{NOBODY}'); rec('legacy teamId, then a non-member signs in (want picker)', await snap(), { myId: null, needTeam: true });

  set({ leagueId: 100, teamId: 0 }); await L.as(F, A); set({ teamId: 3 });
  rec('pick 3', (await snap()).myId, 3);
  set({ leagueId: 200 }); rec('league change: cfg:get teamId', get().teamId, 0); rec('league change: myId (A owns 5)', (await snap()).myId, 5);
  set({ leagueId: 300 }); rec('league 300: needTeam', await snap(), { myId: null, needTeam: true });
  set({ leagueId: 100 }); rec('back to 100: pick 3 returns', (await snap()).myId, 3);
  const eff = M.getCfg().season; set({ season: eff - 1 }); rec('season change: pick ignored (A owns 1)', (await snap()).myId, 1);
  set({ season: eff }); rec('season back to explicit same year: pick valid', (await snap()).myId, 3);
  set({ season: 0 });
  set({ season: eff - 1, teamId: 2 }); rec('season+teamId in one call', (await snap()).myId, 2);
  set({ season: 0 }); rec('season reset to auto: pick made for eff-1 ignored', (await snap()).myId, 1);
  set({ teamId: 0 });

  set({ leagueId: 100 }); await L.as(F, A); set({ teamId: 3 }); await snap();
  L.st.cookies = []; let s = await M.buildSnapshot(); rec('signed out: [auth, myId]', [s.auth, s.myId], ['signedOut', undefined]);
  rec('signed out: cfg:get teamId', get().teamId, 0);
  L.st.cookies = L.ck(B); await L.load(); rec('B signs in (owns 2): myId', (await snap()).myId, 2);
  rec('B: cfg:get teamId', get().teamId, 0);
  await L.handlers['logout'](); await sleep(50);
  L.st.cookies = L.ck(B); await L.load(); rec('after real logout handler, B signs in: myId', (await snap()).myId, 2);
  await L.as(F, A); set({ teamId: 3 }); await snap();
  L.st.cookies = L.ck('{NOBODY}'); await L.load(); rec('A picked 3, non-member signs in: needTeam', await snap(), { myId: null, needTeam: true });
  L.st.cookies = L.ck(A); await L.load(); rec('A back: pick 3 valid again', (await snap()).myId, 3);

  set({ teamId: 99 }); rec('pick 99 (nonexistent), A owns 1', (await snap()).myId, 1); set({ teamId: 0 });
  await L.as(F, '{NOBODY}'); set({ teamId: 99 }); rec('pick 99, account owns none', await snap(), { myId: null, needTeam: true });
  rec('cfg:get teamId with nonexistent pick', get().teamId, 0);

  set({ leagueId: 400, teamId: 0 }); await L.as(F, A); rec('co-owned: A', (await snap()).myId, 1);
  L.st.cookies = L.ck(B); await L.load(); rec('co-owned: B', (await snap()).myId, 1);
  set({ teamId: 2 }); rec('B picks 2 in co-owned league', (await snap()).myId, 2);
  L.st.cookies = L.ck(A); await L.load(); rec('A after B picked 2: A unaffected', (await snap()).myId, 1);
  set({ teamId: 0 });
  set({ leagueId: 500 }); await L.as(F, A); rec('A owns teams 1 and 3: default', (await snap()).myId, 1);
  set({ teamId: 3 }); rec('A picks 3', (await snap()).myId, 3); set({ teamId: 0 });

  set({ leagueId: 100, teamId: 0 }); await L.as(F, A); set({ teamId: 3 }); await snap();
  for (const v of ['{aaaa-1111}', '%7BAAAA-1111%7D', '%7baaaa-1111%7d', '{AaAa-1111}']) { L.st.cookies = L.ck(v); await L.load(); rec('swid spelling ' + v + ' keeps pick', (await snap()).myId, 3); }
  L.st.cookies = L.ck('AAAA-1111'); await L.load(); rec('swid without braces (different id string)', (await snap()).myId, 1);
  L.st.cookies = L.ck('%E0%A4%A'); await L.load(); rec('swid malformed percent-encoding: no throw', await snap(), { myId: null, needTeam: true });

  const base = { leagueId: 100, season: 0 }, es = M.getCfg().season;
  const tries = {
    'pick with raw swid string (not hash)': { ...base, pick: { leagueId: 100, season: es, swid: '{aaaa-1111}', teamId: 3 } },
    'pick with empty swid': { ...base, pick: { leagueId: 100, season: es, swid: '', teamId: 3 } },
    'pick teamId as string': { ...base, pick: { leagueId: 100, season: es, swid: h('{aaaa-1111}'), teamId: '3' } },
    'pick negative teamId': { ...base, pick: { leagueId: 100, season: es, swid: h('{aaaa-1111}'), teamId: -1 } },
    'pick is array': { ...base, pick: [1, 2, 3] }, 'pick is number': { ...base, pick: 3 }, 'pick null': { ...base, pick: null },
    'pick __proto__': JSON.parse('{"leagueId":100,"season":0,"pick":{"__proto__":{"teamId":3},"leagueId":100}}'),
    'pick for another account hash': { ...base, pick: { leagueId: 100, season: es, swid: h('{bbbb-2222}'), teamId: 3 } },
    'pick for league 200 only': { ...base, pick: { leagueId: 200, season: es, swid: h('{aaaa-1111}'), teamId: 3 } },
    'pick valid': { ...base, pick: { leagueId: 100, season: es, swid: h('{aaaa-1111}'), teamId: 3 } },
    'pick valid with extra keys': { ...base, pick: { leagueId: 100, season: es, swid: h('{aaaa-1111}'), teamId: 3, swidRaw: 'x' } }
  };
  for (const [k, v] of Object.entries(tries)) {
    fs.writeFileSync(cf, JSON.stringify(v)); fs.rmSync(cf + '.bak', { force: true });
    try { M.loadCfg(); L.fresh(F, A); const r = await snap(); rec('hand-edited: ' + k, r.myId, /valid/.test(k) ? 3 : 1); } catch (e) { out.push('FAIL  hand-edited: ' + k + ' THREW ' + e.message); }
  }
  fs.writeFileSync(cf, JSON.stringify({ ...base, teamId: 4, pick: { leagueId: 200, season: es, swid: h('{aaaa-1111}'), teamId: 6 } })); M.loadCfg(); L.fresh(F, A);
  rec('config with pick(league 200) AND bare teamId=4; A owns 1 in 100', (await snap()).myId, 1);

  fs.writeFileSync(cf, JSON.stringify({ leagueId: 100, season: 0 })); M.loadCfg(); await L.as(F, A); set({ teamId: 3 }); await snap(); await sleep(200);
  const raw = fs.readFileSync(cf, 'utf8'); out.push('config.json as written:\n' + raw);
  rec('config.json: raw account id or cookie present', [/AAAA|aaaa-1111/i.test(raw), /secret-s2/.test(raw)], [false, false]);
  rec('config.json espn_s2/swid values', [JSON.parse(raw).espn_s2, JSON.parse(raw).swid], ['', '']);
  const s2 = await M.buildSnapshot(); rec('snapshot has cookie/account id', [/secret-s2/.test(JSON.stringify(s2)), /aaaa-1111/i.test(JSON.stringify(s2))], [false, false]);
  rec('cfg:get has cookie/account id', /secret|aaaa/i.test(JSON.stringify(get())), false);

  set({ teamId: 0 }); await L.as(F, A); L.st.cookies = L.ck(B);   // B signed in, app has not yet ticked
  set({ teamId: 4 });
  const rB = await snap(); out.push('INFO race: B signs in, pick of 4 made before the first tick; B sees myId=' + rB.myId + ' (B owns 2)');
  L.st.cookies = L.ck(A); await L.load(); const rA = await snap(); out.push('INFO race: A signs back in; myId=' + rA.myId + ' (A owns 1; 4 would mean the pick leaked to A)');
  console.log(out.join('\n')); process.exit(0);
})().catch(e => { console.log(out.join('\n')); console.log('CRASH', e); process.exit(1); });
