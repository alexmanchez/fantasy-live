const fs = require('fs'), path = require('path');
module.exports = async ctx => {
  const f = ctx.snaps().find(p => JSON.parse(fs.readFileSync(p, 'utf8')).season);
  const b = ctx.load(f); b.t = Date.now();
  const clone = o => JSON.parse(JSON.stringify(o));
  const show = async (name, mut) => {
    const s = clone(b); mut(s); s.t = Date.now(); await ctx.send(s); await ctx.click('#nSeason'); await ctx.sleep(500);
    const t = await ctx.text('#vSeason');
    ctx.log('==', name, 'len', t.length, 'bracket card:', /Predicted playoff bracket/.test(t), 'Title col header:', /Title/.test(t));
    ctx.log(name, 'shot', await ctx.shot('04-' + name, { full: true }));
    await ctx.click('#nMatch'); return t;
  };
  await show('base', s => {});
  const t8 = await show('po8', s => { s.season.nPO = 8; s.season.bracket = null; s.season.standings.forEach((r, i) => { r.bye = 0; r.fin = 0; r.champ = i === 0 ? 1 : 0; }); });
  await show('po4', s => { s.season.nPO = 4; s.season.bracket = null; });
  await show('over', s => { s.season.cur = 16; s.season.weeks = {}; s.season.bracket = clone(b.season.bracket); s.season.standings.forEach(r => { r.projL = r.w + r.l - 1 - r.projW; }); });
  ctx.log('over: "Current standings" label:', await ctx.js(`[...document.querySelectorAll('#vSeason .h span')].map(e=>e.textContent).filter(t=>/after Week|Remaining/.test(t)).join(' | ')`));
  await show('long14', s => {
    const nm = 'The Absolutely Unbelievably Long Fantasy Team Name Number ';
    const extra = [13, 14].map(i => ({ ...clone(s.season.standings[0]), id: 100 + i, name: nm + i, w: 0, l: 11 }));
    s.season.standings.push(...extra); extra.forEach(e => { s.season.names[e.id] = e.name; s.season.logos[e.id] = ''; });
    s.season.standings.forEach((r, i) => { if (i < 4) { r.name = nm + i; s.season.names[r.id] = r.name; } });
    s.season.standings.forEach(r => { r.seedDist = Array.from({ length: 14 }, (_, i) => i === 3 ? .5 : .5 / 13); });
  });
  ctx.log('14-team seed labels:', await ctx.js(`1`));
};
