// CM2-02 Settings team select, feed wording (unmatched vs correction), DS2-06 error banner, DS2-02 ticker switch and size, DS-17 reset confirmation.
const { L, U2, clone, stamp, ok, done, init } = require('./lib.js');
module.exports = async ctx => {
  await init(ctx);
  await ctx.resize(1500, 940);
  const { snap, fresh } = U2.mk(ctx);
  const sendS = async o => { await ctx.send(snap(o)); await ctx.sleep(500); };
  const setVal = (id, v, ev = 'input') => ctx.js(`(()=>{const e=document.getElementById('${id}'); e.value=${JSON.stringify(String(v))}; e.dispatchEvent(new Event('${ev}',{bubbles:true}));})()`);
  const team = () => ctx.js(`(()=>{const s=document.getElementById('sTeam'); return {disabled:s.disabled, value:s.value, opts:[...s.options].map(o=>o.textContent), hint:document.getElementById('sTeamH').textContent.trim()}})()`);
  ctx.mock.cfg.teamId = 9;
  await sendS({});
  // CM2-02
  await ctx.click('#bSet'); await ctx.sleep(500);
  let t = await team(); ok(ctx, 'settings: team list present and enabled', !t.disabled && t.opts.length > 3 && t.value === '9', { n: t.opts.length, v: t.value });
  await setVal('sLeague', 4242); await ctx.sleep(200);
  t = await team(); ok(ctx, 'league edited: team select reset to Detect, disabled, note shown', t.disabled && t.value === '0' && t.opts.length === 1 && /Detect/.test(t.opts[0]) && /Pick your team after the new league loads/.test(t.hint), t);
  await setVal('sLeague', 1330096); await ctx.sleep(200);
  t = await team(); ok(ctx, 'league edit reverted: team list is back and selected', !t.disabled && t.value === '9' && t.opts.length > 3, { v: t.value, n: t.opts.length });
  await setVal('sSeason', 2025, 'change'); await ctx.sleep(200);
  t = await team(); ok(ctx, 'season edited: team select reset and disabled', t.disabled && t.value === '0', t);
  await setVal('sSeason', 0, 'change'); await ctx.sleep(100);
  await setVal('sLeague', 4242); await ctx.sleep(100);
  await ctx.shot('02-settings-league-edited');
  ctx.calls.length = 0; await ctx.click('#sSave'); await ctx.sleep(500);
  const set = ctx.calls.find(c => c.ch === 'cfg:set');
  ok(ctx, 'Save sends teamId 0 together with the new league', set && set.args[0].leagueId === 4242 && set.args[0].teamId === 0, set && set.args[0]);
  // signed out / no team names: never "Team <number>"
  ctx.mock.cfg.teamId = 3; ctx.mock.cfg.leagueId = 1330096;
  await ctx.send(L.fixture(ctx, 'snapshot-signedout.json')); await ctx.sleep(500);
  await ctx.click('#bSet'); await ctx.sleep(500);
  t = await team(); ok(ctx, 'signed out with a saved team id: only Detect offered, no "Team 3", hint shown', t.opts.length === 1 && !/Team \d/.test(t.opts.join(' ')) && t.hint.length > 0 && !t.disabled, t);
  ctx.calls.length = 0; await ctx.click('#sSave'); await ctx.sleep(300);
  ok(ctx, 'signed out: Save with nothing changed does not reset the saved team', !ctx.calls.some(c => c.ch === 'cfg:set'), ctx.calls.map(c => c.ch));
  ctx.mock.cfg.teamId = 9;

  // DS2-02 ticker: size, switch, persistence
  await sendS({ feed: [fresh({ id: 1, n: 'A One', d: 2.5, play: 'A.One 12 yard pass' }), fresh({ id: 2, n: 'B Two', d: 1.2, play: 'B.Two run' })] }); await ctx.sleep(800);
  let m = await ctx.js(`({h:document.getElementById('ticker2').getBoundingClientRect().height, pad:getComputedStyle(document.body).paddingBottom})`);
  ok(ctx, 'ticker is 40 px high, body reserves 44 px', Math.round(m.h) === 40 && m.pad === '44px', m);
  await ctx.click('#bSet'); await ctx.sleep(500);
  ok(ctx, 'Settings has the ticker switch, on by default', await ctx.js(`document.getElementById('sTicker').checked`));
  await ctx.js(`document.getElementById('sTicker').click()`); await ctx.click('#sSave'); await ctx.sleep(500);
  m = await ctx.js(`({disp:getComputedStyle(document.getElementById('ticker2')).display, pad:getComputedStyle(document.body).paddingBottom, attr:document.documentElement.dataset.ticker, ls:localStorage.getItem('fl.ticker')})`);
  ok(ctx, 'ticker off: bar hidden and body padding gone', m.disp === 'none' && m.pad === '0px' && m.attr === 'off' && m.ls === '0', m);
  await ctx.reload(); await ctx.sleep(300); await sendS({});
  m = await ctx.js(`({disp:getComputedStyle(document.getElementById('ticker2')).display, pad:getComputedStyle(document.body).paddingBottom})`);
  ok(ctx, 'ticker stays off after a reload', m.disp === 'none' && m.pad === '0px', m);
  await ctx.click('#bSet'); await ctx.sleep(500); await ctx.js(`document.getElementById('sTicker').click()`); await ctx.click('#sSave'); await ctx.sleep(500);
  await sendS({ feed: [fresh({ id: 1, n: 'A One', d: 2.5, play: 'A.One 12 yard pass' })] }); await ctx.sleep(500);
  m = await ctx.js(`({disp:getComputedStyle(document.getElementById('ticker2')).display, ls:localStorage.getItem('fl.ticker')})`);
  ok(ctx, 'ticker back on', m.disp !== 'none' && m.ls === null, m);

  // DS-17 reset confirmation: no reload without a yes
  await ctx.js(`window.__mark = 1; localStorage.setItem('fl.layout','x')`);
  await ctx.click('#bSet'); await ctx.sleep(500); await ctx.click('#sLay'); await ctx.sleep(300);
  let r = await ctx.js(`({mark:window.__mark, txt:document.getElementById('sLayRow').textContent.trim(), ls:localStorage.getItem('fl.layout')})`);
  ok(ctx, 'Reset widget layout asks first, nothing reset yet', r.mark === 1 && /Reset the widget layout/.test(r.txt) && r.ls === 'x', r);
  await ctx.click('#sLayNo'); await ctx.sleep(200);
  r = await ctx.js(`({mark:window.__mark, has:!!document.getElementById('sLay'), ls:localStorage.getItem('fl.layout')})`);
  ok(ctx, 'Keep my layout cancels', r.mark === 1 && r.has && r.ls === 'x', r);
  await ctx.click('#sCancel'); await ctx.sleep(200); await ctx.js(`localStorage.removeItem('fl.layout')`);

  // feed wording
  await sendS({ feed: [
    fresh({ id: 11, n: 'Unmatched Guy', d: 6.4, play: '', unmatched: true, t: Date.now() - 3000 }),
    fresh({ id: 12, n: 'Corr Guy', d: -2, play: '', corr: true, t: Date.now() - 4000 }),
    fresh({ id: 13, n: 'Real Guy', d: 3, play: 'R.Guy 30 yard pass', t: Date.now() - 5000 })] });
  const rows = await ctx.js(`[...document.querySelectorAll('#feed .fi')].map(e=>e.textContent.replace(/\\s+/g,' ').trim())`);
  const un = rows.find(x => /Unmatched Guy/.test(x)), co = rows.find(x => /Corr Guy/.test(x));
  ok(ctx, 'unmatched item: no play text and no "stat correction"', un && !/stat correction/.test(un) && !/yard/.test(un), un);
  ok(ctx, 'corr item says stat correction', co && /stat correction/.test(co), co);
  const tk = await ctx.js(`[...document.querySelectorAll('#ticker2 .tci')].map(e=>e.textContent.replace(/\\s+/g,' ').trim())`);
  ok(ctx, 'ticker: unmatched shows no correction label', !tk.filter(x => /Unmatched Guy/.test(x)).some(x => /stat correction/.test(x)), tk.filter(x => /Unmatched/.test(x)));

  // DS2-06 error banner
  await sendS({ errors: ['ESPN fantasy request failed: HTTP 429', 'Kalshi: timeout'] });
  const b = await ctx.text('#banner');
  ok(ctx, 'banner: plain wording, last data, retry text', /ESPN is limiting requests/.test(b) && /Kalshi is slow to respond/.test(b) && /Showing the last data we have\. Retrying automatically\./.test(b) && !/HTTP 429/.test(b) && /Retry now/.test(b), b);
  ctx.calls.length = 0; await ctx.click('#banner [data-fl="retry"]'); await ctx.sleep(300);
  ok(ctx, 'Retry now calls window.fl.refresh()', ctx.calls.some(c => c.ch === 'refresh'), ctx.calls.map(c => c.ch));
  await ctx.shot('02-error-banner');
  await sendS({ errors: ['Something odd happened'] });
  ok(ctx, 'banner: unknown pattern is shown as sent', /Something odd happened\./.test(await ctx.text('#banner')));
  done(ctx);
};
