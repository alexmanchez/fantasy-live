// Golden-master scenario for the renderer module split (package G): visits every view with a fixed snapshot and a
// frozen Date.now, saves a normalised HTML dump per step. Run once before and once after the change, then diff the folders.
//   node_modules/electron/dist/electron.exe qa/harness/run.js --scenario=qa/harness/scenarios/build-g/golden.scenario.js \
//     --snap=qa/fixtures/live/snap-232136.json --out=qa/shots/build-g/before
const fs = require('fs');
const path = require('path');
const outArg = (process.argv.find(a => a.startsWith('--out=')) || '--out=qa/shots/build-g/tmp').slice(6);
const OUT = path.resolve(__dirname, '..', '..', '..', '..', outArg);

const NORMALISE = `(() => {
  const c = document.body.cloneNode(true);
  c.querySelectorAll('script, .ptip').forEach(n => n.remove());
  c.querySelectorAll('#ticker2').forEach(n => { n.innerHTML = ''; });
  c.querySelectorAll('.conf').forEach(n => { n.innerHTML = ''; });
  c.querySelectorAll('canvas').forEach(n => { n.removeAttribute('width'); n.removeAttribute('height'); n.removeAttribute('style'); });
  c.querySelectorAll('img').forEach(n => n.removeAttribute('style'));
  return { raw: document.body.innerHTML.length, html: c.innerHTML.replace(/></g, '>\\n<'), theme: document.documentElement.dataset.theme || 'dark' };
})()`;

module.exports = async ctx => {
  fs.mkdirSync(OUT, { recursive: true });
  const lens = {};
  const mark = [];
  const dump = async name => {
    await ctx.sleep(450);
    const r = await ctx.js(NORMALISE);
    fs.writeFileSync(path.join(OUT, name + '.html'), r.html);
    lens[name] = { bodyInnerHTML: r.raw, normalised: r.html.length, theme: r.theme };
    await ctx.shot(name);
    ctx.log(name, r.raw, r.html.length);
  };
  const clickJs = async (expr, label) => { const ok = await ctx.js('(() => { const e = ' + expr + '; if (!e) return false; e.click(); return true; })()'); await ctx.sleep(120); if (!ok) mark.push('MISSING ' + label); return ok; };
  const click = async sel => { const ok = await ctx.click(sel); if (!ok) mark.push('MISSING ' + sel); return ok; };
  ctx.mock.drive = () => ({ ab: 'AAA', desc: '4 plays, 75 yds', result: 'Touchdown', away: false, start: 25, live: false, plays: [{ s: 25, e: 40, y: 15, t: 'Rush up the middle for 15 yards', dd: '1st & 10 at AAA 25', ty: 'Rush' }, { s: 40, e: 40, y: 0, t: 'Pass incomplete deep right', dd: '1st & 10 at AAA 40', ty: 'Pass Incompletion' }, { s: 40, e: 60, y: 20, t: 'Pass complete for 20 yards', dd: '2nd & 10 at AAA 40', ty: 'Pass Reception' }, { s: 60, e: 100, y: 40, t: 'Pass complete for 40 yards, TOUCHDOWN', dd: '1st & 10 at BBB 40', ty: 'Passing Touchdown', sc: 1 }] });
  const s = ctx.base();
  const T = s.t;
  ctx.mock.mhist = () => Array.from({ length: 120 }, (_, i) => [T - (120 - i) * 60000, 0.35 + 0.2 * Math.sin(i / 9) + i / 600, 0.33 + 0.2 * Math.sin(i / 9) + i / 600, 0.37 + 0.2 * Math.sin(i / 9) + i / 600, 100 + i]);
  ctx.mock.history = () => ({ kalshi: { away: Array.from({ length: 90 }, (_, i) => [T - (90 - i) * 120000, 0.45 + 0.15 * Math.sin(i / 7)]), home: Array.from({ length: 90 }, (_, i) => [T - (90 - i) * 120000, 0.55 - 0.15 * Math.sin(i / 7)]) }, pm: { away: Array.from({ length: 45 }, (_, i) => [T - (45 - i) * 240000, 0.46 + 0.14 * Math.sin(i / 3.5)]), home: Array.from({ length: 45 }, (_, i) => [T - (45 - i) * 240000, 0.54 - 0.14 * Math.sin(i / 3.5)]) } });
  await ctx.js(`Date.now = () => ${T}; 0`);
  await ctx.send(s);
  await ctx.sleep(900);
  await dump('01-matchup');

  await click('#tWP'); await dump('02-wp-hidden'); await click('#tWP'); await dump('03-wp-shown');
  await click('.wpr:nth-child(1)'); await dump('04-wp-range-1h');
  await click('#market .rg:nth-child(2)'); await dump('05-market-range-3h');
  await click('#tBench'); await dump('06-bench-shown');
  await click('.fm[data-f="league"]'); await dump('07-feed-league');
  await click('.gcast [data-gcskin="retro"]'); await dump('08-gc-arcade');
  await click('.gcast [data-gcskin="cast"]'); await click('.gcast [data-gcpl]'); await dump('09-gc-players-toggle');
  await click('.gcast .drow'); await dump('10-gc-drive-open');
  await click('.gcast .prow'); await dump('11-gc-play');
  await click('.gcast [data-gcr]'); await dump('12-gc-replay');
  await click('.gcast [data-gcf="score"]'); await dump('13-gc-filter-scoring');
  await click('.gcast .viewing [data-gcd]'); await dump('14-gc-back-to-live');
  await click('.sm3:not(.mine)'); await dump('15-strip-focus-other');
  await click('#games .gwrap .gc'); await dump('16-game-card-click');
  await click('#market .tabs .seg:last-child'); await dump('17-market-select-game');
  await click('#props .prop[data-tk]'); await ctx.sleep(500); await dump('18-prop-modal');
  await click('#mClose'); await dump('19-prop-modal-closed');

  await click('#nPlayers'); await dump('20-players-list');
  await clickJs("[...document.querySelectorAll('.pcard')].find(c => c.querySelector('[data-tk]'))", 'pcard with props'); await ctx.sleep(500); await dump('21-player-page');
  await clickJs("document.querySelector('#vPlayers tr[data-tk]')", 'player ladder row'); await ctx.sleep(500); await dump('22-player-prop-modal');
  await click('#mClose');
  await click('#pBack'); await dump('23-players-back');
  await click('#nMarket'); await dump('24-market-tab');
  await clickJs("document.querySelectorAll('#vMarket [data-mkp]')[1]", 'market player 2'); await dump('25-market-select-player');
  await click('#mMath'); await dump('26-market-math');
  await click('#nSeason'); await dump('27-season');
  await click('#vSeason [data-wk]:nth-child(2)'); await dump('28-season-week2');
  await click('#nMatch'); await dump('29-back-to-matchup');

  await click('#bSet'); await ctx.sleep(300); await dump('30-settings');
  await click('#sCel'); await ctx.sleep(1300); await dump('31-celebration');
  await click('.celeb'); await ctx.sleep(700);
  await click('#bSet'); await ctx.sleep(300); await click('#sCancel'); await dump('32-settings-closed');

  await click('#thFlip'); await dump('33-light-theme-matchup');
  await click('#nPlayers'); await click('.pcard'); await ctx.sleep(500); await dump('34-light-player-page');
  await click('#nMarket'); await dump('35-light-market');
  await click('#nMatch'); await click('#thFlip'); await dump('36-dark-again');

  await ctx.resize(1100, 800); await dump('37-resized'); await ctx.resize(1500, 940);

  const snaps = ctx.snaps(), i = snaps.indexOf(path.resolve(__dirname, '..', '..', '..', 'fixtures', 'live', 'snap-232136.json'));
  if (i >= 0 && snaps[i + 1]) { const n = ctx.load(snaps[i + 1]); await ctx.send(n); await dump('38-next-snapshot'); }
  await ctx.send({ t: T, errors: ['Example error one', 'Example error two'], needLogin: false, games: s.games.map(g => ({ ...g, mine: false })) });
  await dump('39-errors-no-league');
  await ctx.send({ t: T, errors: [], needLogin: true, games: s.games.map(g => ({ ...g, mine: false })) });
  await dump('40-signed-out');
  await click('#nPlayers'); await dump('41-signed-out-players');
  await click('#nSeason'); await dump('42-signed-out-season');
  await click('#nMarket'); await dump('43-signed-out-market');

  fs.writeFileSync(path.join(OUT, 'lengths.json'), JSON.stringify(lens, null, 1));
  ctx.log('missing selectors:', JSON.stringify(mark));
  ctx.log('ipc calls:', ctx.calls.map(c => c.ch).join(','));
  ctx.log('renderer errors:', ctx.errors.length);
};
