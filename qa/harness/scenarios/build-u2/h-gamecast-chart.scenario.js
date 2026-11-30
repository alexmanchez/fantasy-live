// T-43 GameCast classifier + failed drive; T-59 chart gap, T-60 crosshair, drag cancel (BR-33).
const { mk } = require('./lib');
module.exports = async ctx => {
  const liveFile = ctx.snaps().find(f => { const g = ctx.load(f).games.find(g => g.state === 'in' && g.drives && g.drives.length); return !!g; });
  const { snap, ck, both, done } = mk(ctx, liveFile);
  await ctx.js("localStorage.setItem('fl.tour','1')"); await ctx.reload();
  const kind = (ty, t) => ctx.js(`import('./src/renderer/gcengine.js').then(m => m.GC.kind({ ty: ${JSON.stringify(ty)}, t: ${JSON.stringify(t)} }))`);
  ck('penalty type with "pass" text is a penalty', (await kind('Penalty', 'PENALTY on LV-X, Illegal Forward Pass, 5 yards, enforced at LV 30. No Play. J.Doe pass short left')) === 'pen');
  ck('"No Play" text is not a completed pass', (await kind('Pass Reception', 'No Play. PENALTY on KC-Y, Offensive Holding, 10 yards')) === 'pen', await kind('Pass Reception', 'No Play. PENALTY on KC-Y, Offensive Holding, 10 yards'));
  ck('penalty type with "rush"/"kicks" text', (await kind('Penalty', 'PENALTY on LV-X, Running Into the Kicker, 5 yards. punts 45 yards')) === 'pen');
  ck('plain completion still a pass', (await kind('Pass Reception', 'J.Doe pass short left to X for 12 yards')) === 'pass');
  ck('plain run still a rush', (await kind('Rush', 'J.Run left end for 4 yards')) === 'rush');
  ck('reversed play animates as its final ruling (incomplete)', (await kind('Pass Reception', 'J.Doe pass short left to X for 12 yards. The Replay Official reviewed the pass completion ruling, and the play was REVERSED. J.Doe pass incomplete short left.')) === 'inc');
  ck('upheld play unchanged', (await kind('Pass Reception', 'J.Doe pass short left to X for 12 yards. The Replay Official reviewed the pass completion ruling, and the play was upheld.')) === 'pass');
  // failed drive
  const s = snap(); await ctx.send(s); await ctx.sleep(500);
  ctx.mock.drive = () => null;
  const gid = s.games.find(g => g.state === 'in' && g.drives && g.drives.length).id;
  await ctx.js(`(document.querySelector('[data-gid="${gid}"]')||{click(){}}).click(); 0`); await ctx.sleep(700);
  ck('gamecast is on screen', await ctx.exists('.gcast'));
  await ctx.click('.dlist .drow[data-gcd]'); await ctx.sleep(900);
  ck('failed drive: message and Back to live', /Couldn't load that drive\./.test(await ctx.text('.gcast')) && await ctx.exists('.gcast .viewing.bad [data-gcd]'), (await ctx.text('.gcast .viewing') || '').slice(0, 80));
  ck('failed drive: no empty "Viewing drive" banner', !/Viewing drive/.test(await ctx.text('.gcast')));
  await ctx.shot('h-gc-failed');
  await ctx.click('.gcast .viewing.bad [data-gcd]'); await ctx.sleep(500);
  ck('Back to live clears the failure', !(await ctx.exists('.gcast .viewing')) && !(await ctx.exists('.dplays')));
  ctx.mock.drive = (g, id) => ({ id, ab: 'LV', desc: '2 plays', result: 'Punt', away: true, plays: [{ t: 'J.Doe pass short left to X for 12 yards', ty: 'Pass Reception', s: 30, e: 42, y: 12 }, { t: 'PENALTY on LV-X, Offensive Holding, 10 yards. No Play. J.Doe pass deep', ty: 'Penalty', s: 42, e: 32, y: -10 }] });
  await ctx.click('.dlist .drow[data-gcd]'); await ctx.sleep(900);
  ck('good drive shows plays; penalty row uses the penalty key', await ctx.count('.dplays .prow') === 2 && await ctx.exists('.dplays .prow i.pe'), '');
  // chart gap + crosshair
  const now = Date.now(); const hist = []; for (let i = 0; i < 20; i++) hist.push({ t: now - 3 * 3600000 + i * 30000, wp: 0.4 + i / 100, me: 10 + i, op: 12 + i }); for (let i = 0; i < 20; i++) hist.push({ t: now - 600000 + i * 30000, wp: 0.6 - i / 100, me: 40 + i, op: 30 + i });
  const live = snap({ hist }); live.me.S.forEach(x => { x.g = { ...x.g, state: 'LIVE' }; });
  await ctx.send(live); await ctx.sleep(600);
  const subpaths = await ctx.js("[...document.querySelectorAll('#wpsvg path')].map(p => (p.getAttribute('d').match(/M/g) || []).length)");
  ck('win chart breaks its line across the long gap (2 subpaths per line)', subpaths[0] === 2 && subpaths[1] === 2, JSON.stringify(subpaths));
  await both('h-chart-gap');
  // crosshair keeps its nodes between snapshots and tracks a time
  await ctx.js("(() => { const svg = document.querySelector('#wpsvg svg'); const r = svg.getBoundingClientRect(); svg.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: r.left + r.width * 0.9, clientY: r.top + 60 })); return 0; })()"); await ctx.sleep(300);
  ck('hover shows crosshair + tooltip', (await ctx.count('#wpsvg .hvx')) === 3 && await ctx.exists('#wpsvg .ctip'));
  await ctx.js("window.__n = document.querySelector('#wpsvg .hvx'); 0");
  const l2 = JSON.parse(JSON.stringify(live)); l2.seq += 1; l2.me.act += 1; l2.hist = hist.concat([{ t: now - 1000, wp: 0.5, me: 60, op: 50 }]); await ctx.send(l2); await ctx.sleep(400);
  ck('crosshair node is the same element after a data change (not rebuilt)', await ctx.js("document.querySelector('#wpsvg .hvx') === window.__n"));
  await ctx.shot('h-chart-hover');
  await ctx.js("(() => { const svg = document.querySelector('#wpsvg svg'); svg.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: document.body })); return 0; })()"); await ctx.sleep(300);
  ck('mouse leaves: crosshair gone', (await ctx.count('#wpsvg .hvx')) === 0 && !(await ctx.exists('#wpsvg .ctip')));
  // resize: chart follows container width
  const w1 = await ctx.js("document.querySelector('#wpsvg svg').getAttribute('width')");
  await ctx.resize(1000, 800); await ctx.sleep(500);
  const w2 = await ctx.js("document.querySelector('#wpsvg svg').getAttribute('width')");
  ck('chart width follows the container on resize', Number(w2) < Number(w1), w1 + ' -> ' + w2);
  await ctx.resize(1500, 940); await ctx.sleep(300);
  // drag cancel: unfreezes
  await ctx.js(`(() => { const h = document.querySelector('#w-feed .h'); h.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: 500, clientY: 200 })); document.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: 560, clientY: 260 })); return 0; })()`); await ctx.sleep(150);
  ck('drag started', await ctx.js("document.body.classList.contains('is-dragging')"));
  await ctx.js("document.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true })); 0"); await ctx.sleep(200);
  ck('pointercancel ends the drag cleanly', !(await ctx.js("document.body.classList.contains('is-dragging')")) && !(await ctx.exists('.dghost')) && !(await ctx.exists('.dph')) && (await ctx.js("getComputedStyle(document.getElementById('w-feed')).display")) !== 'none');
  ck('and nothing was saved', (await ctx.js("localStorage.getItem('fl.layout')")) === null);
  done();
};
