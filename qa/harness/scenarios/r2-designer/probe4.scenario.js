// Round 2 probe 4: feed + ticker duplication, all-final hero (loss and win), collapsed Final group contents, Players empty-props text,
// 1280 header, hero density numbers, refresh/reset confirm.
const L = require('./lib.js');
module.exports = async ctx => {
  const th = process.env.TH || 'dark';
  await ctx.resize(1500, 940); await ctx.js("localStorage.setItem('fl.tour','1')"); await ctx.reload(); await L.setTheme(ctx, th);
  const f = L.fixture(ctx, 'u2-feed.json'); await ctx.send(f); await ctx.sleep(3000);
  ctx.log('FEED fixture', JSON.stringify(await ctx.js(`({feed:document.getElementById('feed').innerText.replace(/\\n/g,' | ').slice(0,420), ticker:document.getElementById('ticker2').innerText.replace(/\\n/g,' | ').slice(0,300), tickerH:Math.round(document.getElementById('ticker2').getBoundingClientRect().height)})`)));
  ctx.log(await ctx.shot(`1500-${th}-40-feed-ticker`));
  // all final: loss and win
  const lose = L.allFinal(ctx); await ctx.send(lose); await ctx.sleep(1500);
  ctx.log('ALLFINAL loss hero', (await ctx.text('#hero')).replace(/\n/g, ' | '));
  const win = L.allFinal(ctx); win.me.act = 140.2; win.me.live = 140.2; await ctx.send(win); await ctx.sleep(1500);
  ctx.log('ALLFINAL win hero', (await ctx.text('#hero')).replace(/\n/g, ' | '));
  ctx.log('ALLFINAL strip', (await ctx.text('#strip')).replace(/\n/g, ' | ').slice(0, 200), '| side head', (await ctx.text('#w-games')).replace(/\n/g, ' | ').slice(0, 160));
  ctx.log(await ctx.shot(`1500-${th}-41-allfinal-win`));
  // collapsed Final group
  await ctx.send(L.live1(ctx)); await ctx.sleep(1500);
  ctx.log('FINAL group toggle', JSON.stringify(await ctx.js(`(()=>{const b=document.querySelector('#gFin, .gfin, [data-fin], .gFinBtn')||[...document.querySelectorAll('#games *')].find(e=>/^Final \\(/.test(e.textContent.trim())&&e.children.length<3);return b?{tag:b.tagName,cls:b.className,id:b.id,role:b.getAttribute('role'),expanded:b.getAttribute('aria-expanded'),h:Math.round(b.getBoundingClientRect().height),w:Math.round(b.getBoundingClientRect().width)}:null})()`)));
  await ctx.js(`(()=>{const b=[...document.querySelectorAll('#games *')].find(e=>/^Final \\(/.test(e.textContent.trim())&&e.children.length<3);b.click()})()`); await ctx.sleep(700);
  ctx.log('FINAL expanded rows', JSON.stringify(await ctx.js(`[...document.querySelectorAll('#games .gfr')].slice(0,3).map(e=>({text:e.innerText.replace(/\\n/g,' | '),tag:e.tagName,role:e.getAttribute('role'),tab:e.getAttribute('tabindex'),h:Math.round(e.getBoundingClientRect().height)}))`)));
  ctx.log('FINAL rows count', await ctx.count('#games .gfr'));
  // players: empty props text
  await ctx.click('#nPlayers'); await ctx.sleep(900);
  const pt = await ctx.text('#vPlayers'); ctx.log('PLAYERS "No Kalshi props" count', (pt.match(/No Kalshi props/g) || []).length, 'cards', await ctx.count('.pcard'), 'sec headings', await ctx.js(`[...document.querySelectorAll('#vPlayers .pv-sec')].map(e=>e.textContent).join(' / ')`));
  ctx.log('PLAYERS player-count by group', await ctx.js(`[...document.querySelectorAll('#vPlayers .pgrid')].map(g=>g.children.length).join(',')`));
  // hero density
  await ctx.click('#nMatch'); await ctx.sleep(500);
  ctx.log('HERO dots title', JSON.stringify(await ctx.js(`[...document.querySelectorAll('#hero [title]')].slice(0,6).map(e=>[e.className.toString().slice(0,14),e.title.slice(0,50)])`)));
  ctx.log('HERO dot shapes', JSON.stringify(await ctx.js(`[...new Set([...document.querySelectorAll('#hero .dots i, #hero .pdot, #hero .ds i, #hero [class*=dot] i')].map(e=>{const c=getComputedStyle(e);return e.className+':'+c.borderRadius+':'+c.width+'x'+c.height}))].slice(0,8)`)));
  // 1280: header
  await ctx.resize(1280, 720); await ctx.sleep(600);
  ctx.log('1280 header', JSON.stringify(await ctx.js(`({srcLabels:getComputedStyle(document.querySelector('.sdl')||document.body).display, srcBtnLabel:document.getElementById('srcBtn').getAttribute('aria-label'), thName:getComputedStyle(document.getElementById('thName')).display, youChip:getComputedStyle(document.getElementById('youChip')).display, stripScrolls:document.getElementById('strip').scrollWidth>document.getElementById('strip').clientWidth, hero:Math.round(document.getElementById('hero').getBoundingClientRect().height), h2hTop:Math.round(document.getElementById('h2h').getBoundingClientRect().top+scrollY), chartShown:!!document.querySelector('#wpsvg svg')})`)));
  ctx.log('console errors', JSON.stringify(ctx.errors));
};
