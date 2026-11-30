// Malformed-data fuzz: each mutation is applied to a clean snapshot; reports uncaught errors and whether widgets after the throw stopped updating.
module.exports = async ctx => {
  const B = () => { const s = ctx.base(); s.t = Date.now(); return s; };
  const XSS = '<img src=x id=pwn onerror=alert(1)>"\'><b id=pwnb>x</b>';
  const live = s => s.games.find(g => g.state === 'in');
  const post = s => s.games.find(g => g.state === 'post' && g.kalshi);
  const M = {
    'game.sit=null': s => { live(s).sit = null; },
    'game.sit deleted (post game)': s => { delete post(s).sit; },
    'game.home.logo=null': s => { live(s).home.logo = null; },
    'game.home=null': s => { live(s).home = null; },
    'game.away.color=red (non-hex)': s => { live(s).away.color = 'red'; },
    'game.away.color=injection': s => { live(s).away.color = '"/><script>1</script><rect fill="'; },
    'game.away.color=undefined': s => { delete live(s).away.color; },
    'game.date=null': s => { live(s).date = null; },
    'game.detail=null': s => { live(s).detail = null; },
    'game.state=weird': s => { live(s).state = 'suspended'; },
    'game.kalshi={} (no sides)': s => { post(s).kalshi = {}; },
    'game.kalshi.away=null': s => { post(s).kalshi = { ticker: 't', suffix: 's', away: null, home: null }; },
    'game.pm={} ': s => { post(s).pm = {}; },
    'game.pm.spread no px': s => { const g = post(s); g.pm = { away: .5, home: .5, spread: { q: 'x', px: [], outs: [] } }; },
    'game.klive no clock/quarter': s => { live(s).klive = { away: 3, home: 10 }; },
    'game.klive.pos set, possHome null': s => { live(s).klive = { away: 3, home: 10, clock: '1:00', quarter: 5, pos: 30, possHome: null }; },
    'game.drive empty plays': s => { live(s).drive = { id: 'd', plays: [], live: true, away: true, desc: null }; },
    'game.drive plays w/ null s/e, state in': s => { const g = live(s); g.half = false; g.klive = { away: 3, home: 10, clock: '1:00', quarter: 2, pos: 30, possHome: true, down: 1, yfd: 10 }; g.drive = { id: 'd', live: true, away: true, plays: [{ s: null, e: null, y: null, t: XSS, dd: XSS, sc: false }] }; },
    'game.drives=[{plays empty}]': s => { live(s).drives = [{ id: 1, ab: null, logo: null, away: true, desc: null, result: null, q: null, startText: null, n: 0 }]; },
    'game.team.name HTML': s => { const g = live(s); g.home.name = XSS; g.away.ab = XSS; g.home.loc = XSS; },
    'game.sit.last HTML': s => { const g = live(s); g.half = false; g.sit.last = XSS; g.sit.dd = XSS; },
    'games=null': s => { s.games = null; },
    'games[0]=null': s => { s.games[0] = null; },
    'me.name=null': s => { s.me.name = null; },
    'me.S[0].g=null': s => { s.me.S[0].g = null; },
    'me.S[0].n HTML': s => { s.me.S[0].n = XSS; s.me.S[0].full = XSS; s.me.S[0].head = '" onerror="alert(1)'; },
    'me.S[0].slotName=undefined': s => { delete s.me.S[0].slotName; },
    'me.S[0].brk items=null': s => { s.me.S[0].brk = { head: 'x', items: null }; },
    'me.S[0].box.line=XSS': s => { s.me.S[0].box = { line: XSS }; },
    'me.S=undefined': s => { delete s.me.S; },
    'me.bn undefined': s => { delete s.me.bn; delete s.op.bn; },
    'op=null (me present)': s => { s.op = null; },
    'me.S empty []': s => { s.me.S = []; },
    'me.S dup ids across rosters': s => { s.op.S[0].id = s.me.S[0].id; s.op.S[1].id = s.me.S[0].id; },
    'me.S[0].id=-16001 (D/ST)': s => { s.me.S[0].id = -16001; },
    'me.winProb=null': s => { s.me.winProb = null; },
    'hist=null': s => { s.hist = null; },
    'hist=[{}]': s => { s.hist = [{}, { wp: null }, { t: 'x', wp: 'y' }]; },
    'alerts html XSS': s => { s.alerts = [{ lvl: 'red', html: XSS }]; },
    'alerts=null': s => { s.alerts = null; },
    'swings x.g=null': s => { s.swings = [{ ...s.me.S[0], who: 'me', rem: 5, g: null }]; },
    'extra null': s => { s.extra = null; },
    'feed=[{}]': s => { s.feed = [{}]; },
    'feed item XSS + null head': s => { s.feed = [{ t: Date.now(), id: 1, n: XSS, pos: XSS, ab: XSS, team: XSS, d: 7, act: 7, tot: 1, oppTot: null, play: XSS, head: null, mine: true }]; },
    'feed item d=null': s => { s.feed = [{ t: Date.now(), id: 1, n: 'x', d: null, act: null, mine: true }]; },
    'league=[{h:null}]': s => { s.league = [{ h: null, a: null }]; },
    'league side no S': s => { delete s.league[0].h.S; },
    'standings=null (league present)': s => { s.standings = null; },
    'standings missing, league present': s => { delete s.standings; },
    'props={me:null,op:[]}': s => { s.props = { me: null, op: [] }; },
    'props item empty ladder': s => { s.props.me[0].items = [{ label: 'TD', main: null, ladder: [], hit: null }]; s.propsById[s.props.me[0].id] = s.props.me[0].items; },
    'props item no ladder': s => { s.props.me[0].items = [{ label: 'TD', main: { line: '1+', last: null, prev: null, ticker: null } }]; },
    'props label XSS': s => { s.props.me[0].items[0].label = XSS; s.props.me[0].items[0].main.line = XSS; s.props.me[0].n = XSS; s.props.me[0].items[0].main.ticker = '"><b id=pwnb>'; },
    'propsById=null': s => { s.propsById = null; },
    'byGame gid missing': s => { s.byGame.zzz = { gid: 'zzz', net: 5, me: [], op: [] }; },
    'byGame entry me=null': s => { const k = Object.keys(s.byGame)[0]; s.byGame[k].me = null; },
    'season partial {standings:[]}': s => { s.season = { standings: [], weeks: {}, names: {}, logos: {}, sims: 1, nPO: 6, cur: 1 }; },
    'season bracket ids unknown': s => { s.season.bracket.champ = 999; s.season.bracket.seeds = []; },
    'season.logos missing': s => { delete s.season.logos; },
    'season team name XSS': s => { s.season.standings[0].name = XSS; s.season.names[s.season.standings[0].id] = XSS; },
    'week undefined, me present': s => { delete s.week; },
    'myId mismatched': s => { s.myId = 12345; },
    'focusId other team': s => { s.focusId = s.league[1].h.id; },
    'playoff=0': s => { s.playoff = 0; },
    'errors=null': s => { s.errors = null; },
    'errors XSS': s => { s.errors = [XSS]; },
    'team colour numeric': s => { live(s).home.color = 12; },
  };
  const rows = [];
  for (const view of ['#nMatch', '#nPlayers', '#nSeason']) {
    await ctx.click(view); await ctx.send(B()); await ctx.sleep(150);
    for (const [name, fn] of Object.entries(M)) {
      if (view !== '#nMatch' && !/me\.|season|league|props|dup|D\/ST|op=|games|feed|standings|week/.test(name)) continue;
      const clean = B(); await ctx.send(clean); await ctx.sleep(30);
      const n0 = ctx.errors.length; const s = B();
      try { fn(s); } catch (e) { rows.push(`${view} ${name}: MUTATION SETUP FAILED ${e.message}`); continue; }
      await ctx.send(s); await ctx.sleep(60);
      const probe = await ctx.js(`({pwn:!!document.getElementById('pwn'), pwnb:!!document.getElementById('pwnb'), hero:document.getElementById('hero').innerText.length, h2h:document.getElementById('h2h').innerText.length, games:document.querySelectorAll('#games .gc').length, tick:document.getElementById('ticker').innerText.length})`);
      const errs = ctx.errors.slice(n0).map(e => e.message.replace(/\s+/g, ' ').slice(0, 130) + ' @' + e.line);
      rows.push(`${view.padEnd(10)} ${name.padEnd(40)} ${errs.length ? 'THROW: ' + [...new Set(errs)].join(' || ') : 'ok'} ${probe.pwn || probe.pwnb ? ' !!INJECTED-DOM!!' : ''} ${errs.length ? 'h2h=' + probe.h2h + ' games=' + probe.games + ' tick=' + probe.tick : ''}`);
      await ctx.send(B()); await ctx.sleep(30);
      const rec = await ctx.js(`document.getElementById('h2h').innerText.length`);
      if (errs.length && !rec && view === '#nMatch') rows.push('   -> NO RECOVERY after clean snapshot');
    }
  }
  rows.forEach(r => ctx.log(r));
};
