module.exports = async ctx => {
  const b = ctx.base(); b.t = Date.now();
  const clone = o => JSON.parse(JSON.stringify(o));
  // A: as-is
  await ctx.send(b); await ctx.click('#nSeason'); await ctx.sleep(700);
  ctx.log('A shot', await ctx.shot('04a-season', { full: true }));
  // B: 8-team playoffs as main.js produces them: bracket null, bye 0, fin 0, title = P[0]
  const B = clone(b); B.season.nPO = 8; B.season.bracket = null; B.playoff = 8;
  B.season.standings.forEach((r, i) => { r.bye = 0; r.fin = 0; r.champ = i === 0 ? 1 : 0; });
  await ctx.send(B); await ctx.sleep(500);
  ctx.log('B shot', await ctx.shot('04b-8team-nobracket', { full: true }));
  ctx.log('B text:', JSON.stringify((await ctx.text('#vSeason')).slice(0, 700)));
  // C: season over (cur = regN+1 = 15) and sims ignore results: weeks empty
  const C = clone(b); C.week = 15; C.season.cur = 15; C.season.weeks = {}; C.season.standings.forEach(r => { r.projL = r.w + r.l + 0 - r.projW; });
  await ctx.send(C); await ctx.sleep(500);
  ctx.log('C text (cur>regN):', JSON.stringify((await ctx.text('#vSeason')).slice(0, 300)), ' remaining schedule card:', JSON.stringify(await ctx.js(`[...document.querySelectorAll('#vSeason .h span:first-child')].map(e=>e.textContent)`)));
  ctx.log('C shot', await ctx.shot('04c-after-regseason', { full: true }));
  // D: 14 teams + long names
  const D = clone(b); const names = D.season.names, logos = D.season.logos;
  const base0 = D.season.standings.slice();
  for (let i = 13; i <= 14; i++) { const r = clone(base0[i % 12]); r.id = 100 + i; r.name = 'The Extremely Long Fantasy Football Team Name Number ' + i; D.season.standings.push(r); names[r.id] = r.name; logos[r.id] = ''; }
  D.season.standings[0].name = names[D.season.standings[0].id] = 'ZZ'.repeat(40);
  D.season.standings.forEach(r => { r.seedDist = r.seedDist.concat([0, 0]); });
  await ctx.send(D); await ctx.sleep(500);
  ctx.log('D shot', await ctx.shot('04d-14teams-long', { full: true }));
  ctx.log('D overflow x:', await ctx.js(`document.documentElement.scrollWidth + ' > ' + document.documentElement.clientWidth`));
  // E: bracket null 4-team etc. light theme
  await ctx.click('#thFlip'); await ctx.sleep(300);
  await ctx.send(b); await ctx.sleep(500);
  ctx.log('E shot', await ctx.shot('04e-light', { full: true }));
  await ctx.click('#thFlip');
  // F: standings widget on matchup page with ties and week 1, odd teams, playoff weeks
  await ctx.click('#nMatch');
  const F = clone(b); F.week = 1; F.standings = F.standings.slice(0, 11); F.standings[0].xw = 10.5; F.standings[1].xw = 10.5;
  await ctx.send(F); await ctx.sleep(500);
  ctx.log('F standings:', JSON.stringify((await ctx.text('#standings')).replace(/\n/g, ' | ').slice(0, 900)));
  const G = clone(b); G.week = 15; G.playoff = 6; // playoff week: main.js still adds to regular-season record
  await ctx.send(G); await ctx.sleep(500);
  ctx.log('G (playoff week 15) standings header:', JSON.stringify((await ctx.text('#standings')).slice(0, 200)));
  ctx.log('G shot', await ctx.shot('04g-standings-playoffweek'));
  ctx.log('errors', JSON.stringify(ctx.errors));
};
