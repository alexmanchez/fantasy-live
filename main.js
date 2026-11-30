// Fantasy Live: standalone desktop viewer. Pulls ESPN Fantasy, ESPN NFL scoreboard,
// Kalshi and Polymarket directly. No AI / no tokens at runtime.
const { app, BrowserWindow, ipcMain, session, Notification, shell, Menu } = require('electron');
const path = require('path');
const MP = require('./mktproj');
const net = require('./net');
const fs = require('fs'), fsp = fs.promises;

// Keep the data folder stable (a packaged build named "Fantasy Live" would otherwise use a different one).
app.setPath('userData', path.join(app.getPath('appData'), 'fantasy-live'));
if (process.platform === 'win32') app.setAppUserModelId('com.fantasylive.app');

const PART = 'persist:espn';
const DEF = { leagueId: 1330096, season: 0, teamId: 0, refresh: 1, espn_s2: '', swid: '', notify: true };   // season 0 = auto (current NFL season)
let cfg = { ...DEF };
let win = null, loginWin = null, timer = null, busy = false, again = false, prevSnap = null, seq = 0, epoch = 0;
let proMap = null, proSp = null, stCache = null, lastH = null;
let scoreC = null, nflC = null, kalC = null, fantasyErr = null, curSwid = null, lastCk = { s2: '', swid: '' }, seasonTried = 0;
const lastAct = {}; const feed = []; let focusTid = null; let scoreW = null; const sxById = {};
const pmCache = {};

const SLOT = { 0: 'QB', 2: 'RB', 4: 'WR', 6: 'TE', 16: 'D/ST', 17: 'K', 23: 'FLEX', 20: 'BN', 21: 'IR' };
const POS = { 1: 'QB', 2: 'RB', 3: 'WR', 4: 'TE', 5: 'K', 16: 'D/ST' };
const ELIG = { 0: [1], 2: [2], 4: [3], 6: [4], 16: [16], 17: [5], 23: [2, 3, 4] };
const PRO = { 1: 'ATL', 2: 'BUF', 3: 'CHI', 4: 'CIN', 5: 'CLE', 6: 'DAL', 7: 'DEN', 8: 'DET', 9: 'GB', 10: 'TEN', 11: 'IND', 12: 'KC', 13: 'LV', 14: 'LAR', 15: 'MIA', 16: 'MIN', 17: 'NE', 18: 'NO', 19: 'NYG', 20: 'NYJ', 21: 'PHI', 22: 'ARI', 23: 'PIT', 24: 'LAC', 25: 'SF', 26: 'SEA', 27: 'TB', 28: 'WSH', 29: 'CAR', 30: 'JAX', 33: 'BAL', 34: 'HOU' };
const KAL = { JAX: 'JAC', WSH: 'WAS' };
const BRK = { 89: ['PA 0', 1], 90: ['PA 1-6', 1], 91: ['PA 7-13', 1], 92: ['PA 14-17', 1], 123: ['PA 22-27', 1], 124: ['PA 28-34', 1], 125: ['PA 35-45', 1], 126: ['PA 46+', 1],
  128: ['YA <100', 1], 129: ['YA 100-199', 1], 130: ['YA 200-299', 1], 131: ['YA 300-349', 1], 132: ['YA 350-399', 1], 133: ['YA 400-449', 1], 134: ['YA 450-499', 1], 135: ['YA 500-549', 1], 136: ['YA 550+', 1],
  99: ['Sack'], 95: ['INT'], 96: ['Fum rec'], 97: ['Blocked kick'], 98: ['Safety'], 93: ['Blk kick TD'], 94: ['Def TD'], 101: ['KR TD'], 102: ['PR TD'], 103: ['INT TD'], 104: ['Fum ret TD'],
  198: ['FG 50-59'], 201: ['FG 60+'], 74: ['FG 50+'], 77: ['FG 40-49'], 80: ['FG 0-39'], 85: ['Missed FG'], 86: ['PAT'], 88: ['Missed PAT'] };
const CNT = { 198: 74, 201: 74 };
function breakdown(pos, a) {
  if (!a || !['K', 'D/ST'].includes(pos)) return null;
  const st = a.stats || {}, ap = a.appliedStats || {};
  const items = [];
  for (const [k, pts] of Object.entries(ap)) {
    const id = Number(k), lab = BRK[id]; if (!lab) continue;
    const tier = lab[1] === 1;
    if (!pts && !tier) continue;
    if (tier && !pts) continue;
    const n = tier ? 1 : (st[CNT[id] || id] || (pts ? 1 : 0));
    items.push({ l: lab[0], n: tier ? null : n, pts });
  }
  let head = '';
  if (pos === 'D/ST') {
    head = `${st[120] ?? 0} PA · ${st[127] ?? 0} YDS allowed`;
    if (!items.some(i => /^PA/.test(i.l))) items.unshift({ l: `PA ${st[120] ?? 0}`, n: null, pts: 0 });
    if (!items.some(i => /^YA/.test(i.l))) items.splice(1, 0, { l: `YA ${st[127] ?? 0}`, n: null, pts: 0 });
  } else head = `FG ${st[83] || 0}/${st[84] || 0} · PAT ${st[86] || 0}/${st[87] || 0}`;
  return { head, items };
}
const kc = ab => KAL[ab] || ab;

const ud = (...p) => path.join(app.getPath('userData'), ...p);
const LOG = (...a) => { try { fs.appendFileSync(ud('main.log'), new Date().toISOString() + ' ' + a.join(' ') + '\n'); } catch {} };

// ---------- config ----------
// cfg.season is always the effective season (the code below and the season/game-log functions read it);
// seasonSetting is what the user chose (0 = auto) and is what gets saved and returned by cfg:get.
let seasonSetting = 0;
const autoSeason = () => { const d = new Date(); return d.getMonth() >= 5 ? d.getFullYear() : d.getFullYear() - 1; };   // June to December: this year, else last year
const applySeason = () => { cfg.season = seasonSetting || autoSeason(); };
applySeason();
const asNum = v => (typeof v === 'string' && v.trim() !== '' ? Number(v) : v);
// Returns only the valid fields of a settings object (unknown keys, cookie keys and bad values are dropped).
function cfgPatch(c) {
  const o = {};
  if (!c || typeof c !== 'object') return o;
  const leagueId = asNum(c.leagueId), season = asNum(c.season), teamId = asNum(c.teamId), refresh = asNum(c.refresh);
  if (Number.isInteger(leagueId) && leagueId > 0) o.leagueId = leagueId;
  if (Number.isInteger(season) && (season === 0 || (season >= 2018 && season <= new Date().getFullYear() + 1))) o.season = season;
  if (Number.isInteger(teamId) && teamId >= 0) o.teamId = teamId;
  if (typeof refresh === 'number' && Number.isFinite(refresh)) o.refresh = Math.min(60, Math.max(1, Math.round(refresh)));
  if (typeof c.notify === 'boolean') o.notify = c.notify;
  return o;
}
function applyCfg(p) {
  if ('season' in p) { seasonSetting = p.season; delete p.season; }
  Object.assign(cfg, p); applySeason();
}
function loadCfg() {
  cfg = { ...DEF }; seasonSetting = 0;
  try {
    const j = JSON.parse(fs.readFileSync(ud('config.json'), 'utf8'));
    applyCfg(cfgPatch(j));
    for (const k of ['espn_s2', 'swid']) if (typeof j[k] === 'string') cfg[k] = j[k];   // legacy manual cookies, never sent to the renderer
  } catch {}
  if (Number(cfg.refresh) >= 10) cfg.refresh = 1;
  applySeason();
}
const pubCfg = () => ({ leagueId: cfg.leagueId, season: seasonSetting, seasonEffective: cfg.season, teamId: cfg.teamId, refresh: cfg.refresh, notify: cfg.notify });
let cfgIO = Promise.resolve();
function saveCfg() { const body = JSON.stringify({ ...cfg, season: seasonSetting }, null, 2); cfgIO = cfgIO.then(() => fsp.writeFile(ud('config.json'), body)).catch(() => {}); }
// The point feed is rebuilt from score changes, so persist it (and the last-seen points) per week:
// a restart keeps the Big Plays ticker and point updates instead of starting empty, and points
// scored while the app was closed still show up as one update on the next tick.
let feedWeek = null, feedSaved = 0, feedPrimed = true, feedIO = Promise.resolve(); const FEED_MAX = 500;   // league-wide point updates kept (newest first)
function feedRestore(week) {
  feed.length = 0; for (const k in lastAct) delete lastAct[k];
  try {
    const j = JSON.parse(fs.readFileSync(ud('feed.json'), 'utf8'));
    if (j && j.week === week && j.league === cfg.leagueId && j.season === cfg.season) { feed.push(...(j.feed || []).slice(0, FEED_MAX)); Object.assign(lastAct, j.lastAct || {}); }
  } catch {}
  feedWeek = week;
}
function feedSave() {
  const body = JSON.stringify({ week: feedWeek, league: cfg.leagueId, season: cfg.season, feed, lastAct });
  feedIO = feedIO.then(() => fsp.writeFile(ud('feed.json'), body)).catch(() => {});
}

const erf = x => { const s = Math.sign(x); x = Math.abs(x); const t = 1 / (1 + 0.3275911 * x); const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x); return s * y; };
const phi = z => 0.5 * (1 + erf(z / Math.SQRT2));
const short = n => { const p = String(n).split(' '); return p.length > 1 && !/D\/ST/.test(n) ? p[0][0] + '. ' + p.slice(1).join(' ') : n; };
const num = v => (v == null || v === '' ? null : Number(v));

const getJSON = net.getJSON;

async function espnCookies() {
  try {
    const all = await session.fromPartition(PART).cookies.get({});
    const pick = n => all.filter(c => c.name === n && /espn\.com$/.test(c.domain.replace(/^\./, ''))).map(c => c.value)[0];
    lastCk = { s2: pick('espn_s2') || cfg.espn_s2, swid: pick('SWID') || cfg.swid };
  } catch {}
  return lastCk;
}

// ---------- NFL scoreboard ----------
const team = x => ({ id: x.team.id, ab: x.team.abbreviation, name: x.team.shortDisplayName || x.team.name, loc: x.team.location, color: '#' + (x.team.color || '444444'), alt: '#' + (x.team.alternateColor || '888888'), logo: x.team.logo, score: Number(x.score || 0), rec: (x.records && x.records[0] && x.records[0].summary) || '', ls: (x.linescores || []).map(l => l.value) });
async function loadNFL() {
  const d = await getJSON('https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard', {}, 12000, 1);
  return (d.events || []).map(e => {
    const c = e.competitions[0], st = e.status || c.status, s = c.situation || {};
    const h = c.competitors.find(x => x.homeAway === 'home'), a = c.competitors.find(x => x.homeAway === 'away');
    const prob = s.lastPlay && s.lastPlay.probability;
    return {
      id: e.id, date: e.date, state: st.type.state, detail: st.type.shortDetail, period: st.period, clock: st.displayClock, clockSec: st.clock,
      half: st.type.name === 'STATUS_HALFTIME', stName: st.type.name, stDesc: st.type.description, home: team(h), away: team(a),
      sit: { dd: s.downDistanceText || '', sdd: s.shortDownDistanceText || '', poss: s.possession || null, possText: s.possessionText || '', down: s.down, dist: s.distance, red: !!s.isRedZone, last: (s.lastPlay && s.lastPlay.text) || '', driveStart: (s.lastPlay && s.lastPlay.drive && s.lastPlay.drive.start && s.lastPlay.drive.start.text) || '', driveDesc: (s.lastPlay && s.lastPlay.drive && s.lastPlay.drive.description) || '' },
      espnHomeWP: prob ? prob.homeWinPercentage : null,
      tv: ((c.broadcasts || [])[0] || {}).names ? c.broadcasts[0].names[0] : ''
    };
  });
}
function fracLeft(g) {
  if (!g) return 0;
  if (g.state === 'pre') return 1;
  if (g.state === 'post') return 0;
  if (g.half) return 0.5;
  const p = g.period || 1, cs = typeof g.clockSec === 'number' ? g.clockSec : 900;
  if (p > 4) return 0.02;
  return Math.max(0.01, ((4 - p) * 900 + cs) / 3600);
}

// ---------- Kalshi ----------
async function loadKalshi() {
  const q = '/events?series_ticker=KXNFLGAME&status=open&with_nested_markets=true&limit=100';
  let d;
  try { d = await getJSON('https://api.elections.kalshi.com/trade-api/v2' + q, {}, 12000, 1); }
  catch { d = await getJSON('https://external-api.kalshi.com/trade-api/v2' + q, {}, 12000, 1); }
  return d.events || [];
}
function kalshiFor(g, events) {
  const pair = kc(g.away.ab) + kc(g.home.ab);
  const ev = events.filter(e => String(e.event_ticker).replace(/^KXNFLGAME-\d\d[A-Z]{3}\d\d/, '') === pair)
    .sort((a, b) => String(a.event_ticker).localeCompare(String(b.event_ticker)))[0];
  if (!ev) return null;
  const side = ab => {
    const m = (ev.markets || []).find(x => String(x.ticker).split('-').pop() === kc(ab));
    if (!m) return null;
    const last = num(m.last_price_dollars), prev = num(m.previous_price_dollars);
    return { ticker: m.ticker, last, prev, bid: num(m.yes_bid_dollars), ask: num(m.yes_ask_dollars), noAsk: num(m.no_ask_dollars), vol: num(m.volume_fp != null ? m.volume_fp : m.volume), vol24: num(m.volume_24h_fp), oi: num(m.open_interest_fp) };
  };
  return { ticker: ev.event_ticker, suffix: String(ev.event_ticker).replace(/^KXNFLGAME-/, ''), away: side(g.away.ab), home: side(g.home.ab) };
}

// ---------- Kalshi spread / total ladders -> market line + implied final score ----------
// Each strike is a yes/no market ("CLE wins by over 7.5", "Over 41.5 points"); the 50% crossing of the ladder is the market's median.
const lineCache = {}, lineQueued = {};
let lineQ = Promise.resolve();
const kmid = m => {
  const b = num(m.yes_bid_dollars), a = num(m.yes_ask_dollars), l = num(m.last_price_dollars);
  if (b > 0 && a > 0 && a < 1 && a - b <= 0.1) return (b + a) / 2;
  if (l > 0) return l;
  return b > 0 && a > 0 ? (b + a) / 2 : null;
};
// pts: [[x, P(value > x)]] -> x where P crosses 50% (null if the ladder never brackets it)
function ladderMedian(pts) {
  pts = pts.filter(p => p[0] != null && p[1] != null).sort((a, b) => a[0] - b[0]);
  let lo = 1;
  for (const p of pts) { lo = Math.min(lo, p[1]); p[1] = lo; }
  for (let i = 1; i < pts.length; i++) {
    const [x0, p0] = pts[i - 1], [x1, p1] = pts[i];
    if (p0 >= 0.5 && p1 < 0.5) return x0 + (x1 - x0) * (p0 - 0.5) / (p0 - p1);
  }
  return null;
}
function linesFromEvents(spreadMs, totalMs, awayK, homeK) {
  const sp = [];
  for (const m of spreadMs || []) {
    const team = (String(m.ticker).split('-').pop().match(/^[A-Z]+/) || [''])[0], x = num(m.floor_strike), p = kmid(m);
    if (x == null || p == null) continue;
    if (team === homeK) sp.push([x, p]);            // P(home margin > x)
    else if (team === awayK) sp.push([-x, 1 - p]);  // P(home margin > -x) ~ 1 - P(away wins by more than x)
  }
  const margin = ladderMedian(sp);
  const total = ladderMedian((totalMs || []).map(m => [num(m.floor_strike), kmid(m)]));
  const v = { margin, total, away: null, home: null };
  if (margin != null && total != null) { v.home = Math.max(0, (total + margin) / 2); v.away = Math.max(0, (total - margin) / 2); }
  return margin == null && total == null ? null : v;
}
async function linesForGame(suffix, awayK, homeK) {
  const ev = async ser => {
    const d = await getJSON(`https://api.elections.kalshi.com/trade-api/v2/events/${ser}-${suffix}?with_nested_markets=true`, {}, 10000);
    return (d.event && d.event.markets && d.event.markets.length) ? d.event.markets : (d.markets || []);
  };
  const s = await ev('KXNFLSPREAD').catch(e => { if (e.status === 429) throw e; return []; });
  await new Promise(r => setTimeout(r, 150));
  const t = await ev('KXNFLTOTAL').catch(e => { if (e.status === 429) throw e; return []; });
  return linesFromEvents(s, t, awayK, homeK);
}
let lineBackoff = 0;
function linesCached(g) {
  const k = g.kalshi; if (!k || !k.suffix || g.state === 'post') return null;
  const c = lineCache[k.suffix], ttl = g.state === 'in' ? 30000 : 300000;
  if ((!c || Date.now() - c.t > ttl) && !lineQueued[k.suffix] && Date.now() > lineBackoff) {
    lineQueued[k.suffix] = 1;
    lineQ = lineQ.then(() => linesForGame(k.suffix, kc(g.away.ab), kc(g.home.ab)))
      .then(v => { lineCache[k.suffix] = { t: Date.now(), v }; })
      .catch(e => { if (e && e.status === 429) lineBackoff = Date.now() + 60000; lineCache[k.suffix] = { t: Date.now(), v: c ? c.v : null }; })
      .then(() => new Promise(r => setTimeout(r, 200)))
      .finally(() => { delete lineQueued[k.suffix]; });
  }
  return c ? c.v : null;
}

// ---------- Polymarket ----------
async function pmFor(g) {
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date(g.date));
  const key = g.id;
  const c = pmCache[key];
  if (c && Date.now() - c.t < 45000) return c.v;
  const variants = [...new Set([[g.away.ab, g.home.ab], [kc(g.away.ab), kc(g.home.ab)]].map(p => p.join('|')))].map(s => s.split('|'));
  let v = null;
  for (const [a, h] of variants) {
    try {
      const d = await getJSON(`https://gamma-api.polymarket.com/events?slug=nfl-${a.toLowerCase()}-${h.toLowerCase()}-${day}`, {}, 8000);
      const ev = Array.isArray(d) ? d[0] : null;
      if (!ev) continue;
      const m = (ev.markets || []).find(x => x.sportsMarketType === 'moneyline') || (ev.markets || [])[0];
      if (!m) continue;
      const outs = JSON.parse(m.outcomes || '[]'), px = JSON.parse(m.outcomePrices || '[]').map(Number);
      let ai = outs.findIndex(o => o === g.away.name), hi = outs.findIndex(o => o === g.home.name);
      if (ai < 0 || hi < 0) { ai = 0; hi = 1; }
      let toks = []; try { toks = JSON.parse(m.clobTokenIds || '[]'); } catch {}
      const sp = (ev.markets || []).filter(x => x.sportsMarketType === 'spreads' && !x.closed).map(x => ({ q: x.question, px: JSON.parse(x.outcomePrices || '[]').map(Number), outs: JSON.parse(x.outcomes || '[]') })).sort((a, b) => Math.abs(a.px[0] - 0.5) - Math.abs(b.px[0] - 0.5))[0];
      const tot = (ev.markets || []).filter(x => x.sportsMarketType === 'totals' && !x.closed).map(x => ({ q: x.question, px: JSON.parse(x.outcomePrices || '[]').map(Number), outs: JSON.parse(x.outcomes || '[]') })).sort((a, b) => Math.abs(a.px[0] - 0.5) - Math.abs(b.px[0] - 0.5))[0];
      const flip = ai === 1;
      v = { away: px[ai], home: px[hi], slug: ev.slug, closed: !!m.closed, tokAway: toks[ai], tokHome: toks[hi], vol: Number(m.volumeNum || m.volume || 0), ch1h: m.oneHourPriceChange != null ? Number(m.oneHourPriceChange) * (flip ? -1 : 1) : null, spread: sp || null, total: tot || null };
      break;
    } catch {}
  }
  pmCache[key] = { t: Date.now(), v };
  return v;
}

// ---------- Kalshi player props ----------
const PROP_SERIES = [['KXNFLTD', 'TD'], ['KXNFLRECYDS', 'Rec yds'], ['KXNFLRSHYDS', 'Rush yds'], ['KXNFLPASSYDS', 'Pass yds'], ['KXNFLREC', 'Catches'], ['KXNFLPASSTDS', 'Pass TD'], ['KXNFLFFPTS', 'Fantasy pts']];  // FFPTS: one 'Over x' line per player incl. K & D/ST, Sleeper full-PPR scoring
const propCache = {};
const norm = s => String(s || '').toLowerCase().replace(/d\/st/g, 'dst').replace(/\b(jr|sr|ii|iii|iv|v)\b/g, '').replace(/[^a-z]/g, '');
async function propsForGame(suffix, ttl = 60000) {
  const c = propCache[suffix];
  if (c && Date.now() - c.t < ttl) return c.v;
  const out = [];
  for (const [ser, label] of PROP_SERIES) {
    try {
      const d = await getJSON(`https://api.elections.kalshi.com/trade-api/v2/events/${ser}-${suffix}?with_nested_markets=true`, {}, 10000);
      const ms = (d.event && d.event.markets && d.event.markets.length) ? d.event.markets : (d.markets || []);
      for (const m of ms) {
        const sub = String(m.yes_sub_title || '');
        const i = sub.lastIndexOf(':');
        if (i < 0) continue;
        const name = sub.slice(0, i).trim(), line = sub.slice(i + 1).trim();
        const bid = num(m.yes_bid_dollars), ask = num(m.yes_ask_dollars);
        let last = num(m.last_price_dollars), prev = num(m.previous_price_dollars);
        if (!(last > 0) && bid != null && ask != null && ask > 0) last = (bid + ask) / 2;
        if (!(prev > 0)) prev = null;
        out.push({ ser, label, name, key: norm(name), seg: String(m.ticker).split('-').slice(-2, -1)[0] || '', line, strike: num(m.floor_strike), last, prev, ask: num(m.yes_ask_dollars), bid: num(m.yes_bid_dollars), status: m.status, result: m.result || '', ticker: m.ticker });
      }
    } catch (e) { if (e.status === 429) break; }
    await new Promise(r => setTimeout(r, 120));
  }
  propCache[suffix] = { t: Date.now(), v: out };
  return out;
}
function pickProps(markets, p) {
  const key = norm(p.full), isDst = p.pos === 'D/ST';
  const mine = markets.filter(m => isDst ? ((m.seg.startsWith(kc(p.g.ab)) && /DST/.test(m.seg)) || (key && m.key.endsWith(key))) : m.key === key);
  const items = [];
  for (const [ser, label] of PROP_SERIES) {
    const ms = mine.filter(m => m.ser === ser).sort((a, b) => (a.strike || 0) - (b.strike || 0));
    if (!ms.length) continue;
    const hit = ms.filter(m => m.status === 'finalized' && m.result === 'yes' || (m.last != null && m.last >= 0.99));
    const open = ms.filter(m => m.status === 'active' && !(m.last != null && m.last >= 0.99));
    let main = open.slice().sort((a, b) => Math.abs((a.last ?? .5) - 0.5) - Math.abs((b.last ?? .5) - 0.5))[0];
    const ladder = ms.map(m => ({ line: m.line, strike: m.strike, last: m.last, prev: m.prev, ask: m.ask, bid: m.bid, status: m.status, hit: (m.status === 'finalized' && m.result === 'yes') || (m.last != null && m.last >= 0.99), miss: m.status === 'finalized' && m.result === 'no', ticker: m.ticker }));
    items.push({ ser, label, main: main ? { line: main.line, last: main.last, prev: main.prev, ask: main.ask, ticker: main.ticker } : null, hit: hit.length ? hit[hit.length - 1].line : null, ladder });
  }
  return items;
}

// ---------- Polymarket player props (anytime TD only) ----------
// Props sit in a separate event: <game slug>-player-props. Books are thin, so we only keep
// anytime-TD markets with a real, tight two-sided quote (bid > 0, spread <= 10c).
const pmPropCache = {}, pmPropBusy = {};
async function pmPropsFor(slug) {
  const out = {};
  const d = await getJSON(`https://gamma-api.polymarket.com/events?slug=${encodeURIComponent(slug + '-player-props')}`, {}, 8000);
  const ev = Array.isArray(d) ? d[0] : null;
  for (const m of (ev && ev.markets) || []) {
    if (m.sportsMarketType !== 'anytime_touchdowns' || m.closed) continue;
    const q = String(m.question || ''), i = q.indexOf(':');
    if (i < 0) continue;
    const bid = Number(m.bestBid), ask = Number(m.bestAsk);
    if (!(bid > 0) || !(ask > bid) || ask - bid > 0.10) continue;
    out[norm(q.slice(0, i))] = { bid, ask };
  }
  pmPropCache[slug] = { t: Date.now(), v: out };
  return out;
}
function pmPropsCached(slug, live) {
  const c = pmPropCache[slug];
  if ((!c || Date.now() - c.t > (live ? 20000 : 90000)) && !pmPropBusy[slug]) { pmPropBusy[slug] = 1; pmPropsFor(slug).catch(() => {}).finally(() => { delete pmPropBusy[slug]; }); }
  return c ? c.v : null;
}

// ---------- background (non-blocking) caches ----------
const pmBusy = {};
function pmCached(g) {
  const c = pmCache[g.id];
  if ((!c || Date.now() - c.t > 45000) && !pmBusy[g.id]) { pmBusy[g.id] = 1; pmFor(g).catch(() => {}).finally(() => { delete pmBusy[g.id]; }); }
  return c ? c.v : null;
}
let propQ = Promise.resolve();
const propQueued = {};
// Props for games in progress refresh every 15 s so live market projections track in-game prices;
// everything else every 60 s (6 Kalshi calls per game, queued serially to stay clear of 429s).
function propsCached(suffix, live) {
  const c = propCache[suffix], ttl = live ? 15000 : 60000;
  if ((!c || Date.now() - c.t > ttl) && !propQueued[suffix]) {
    propQueued[suffix] = 1;
    propQ = propQ.then(() => propsForGame(suffix, ttl)).catch(() => {}).finally(() => { delete propQueued[suffix]; });
  }
  return c ? c.v : null;
}

// ---------- live box scores ----------
const boxCache = {}, boxBusy = {}, driveCache = {}, drivesCache = {};
async function boxFor(g) {
  const c = boxCache[g.id];
  const ttl = g.state === 'post' ? 600000 : 9000;
  if (c && Date.now() - c.t < ttl) return c.v;
  const out = {};
  try {
    const d = await getJSON(`https://site.api.espn.com/apis/site/v2/sports/football/nfl/summary?event=${g.id}`, {}, 10000);
    try {
      const dv = d.drives || {};
      const all = [...(dv.previous || [])];
      if (dv.current && !all.some(x => x.id === dv.current.id)) all.push(dv.current);
      const conv = dr => {
        const tid = String(dr.team && dr.team.id), away = tid === String(g.away.id);
        const P = y => y == null ? null : (away ? 100 - y : y);
        const plays = (dr.plays || []).filter(pl => pl.start && pl.end && pl.start.yardsToEndzone != null && !/timeout|end (of )?(quarter|period|half|game)|two-minute/i.test(((pl.type && pl.type.text) || '') + ' ' + (pl.text || '')))
          .map(pl => ({ s: P(pl.start.yardsToEndzone), e: P(pl.end.yardsToEndzone), y: pl.statYardage || 0, t: (pl.text || '').trim(), ty: (pl.type && pl.type.text) || '', dd: pl.start.downDistanceText || '', sc: !!pl.scoringPlay }));
        const st = dr.start || {};
        return { id: dr.id, team: tid, ab: (dr.team && dr.team.abbreviation) || '', logo: dr.team && dr.team.logos && dr.team.logos[0] && dr.team.logos[0].href, away, desc: dr.description || '', result: dr.displayResult || '', isScore: !!dr.isScore, q: st.period && st.period.number, startText: st.text || '', endText: (dr.end && dr.end.text) || '', start: st.yardLine != null && plays.length ? plays[0].s : null, plays };
      };
      const list = all.map(conv);
      const cur = dv.current ? conv(dv.current) : list[list.length - 1];
      if (cur) driveCache[g.id] = { ...cur, plays: cur.plays.slice(-18), live: !!dv.current && !cur.result };
      drivesCache[g.id] = list;
    } catch {}
    for (const t of (d.boxscore && d.boxscore.players) || []) for (const cat of t.statistics || []) {
      const L = cat.labels || [];
      for (const a of cat.athletes || []) {
        const id = Number(a.athlete && a.athlete.id); if (!id) continue;
        const o = out[id] || (out[id] = { id });
        const v = k => { const i = L.indexOf(k); return i < 0 ? null : a.stats[i]; };
        const n = k => { const x = v(k); return x == null ? 0 : Number(String(x).replace(/,/g, '')) || 0; };
        if (cat.name === 'passing') { o.catt = v('C/ATT'); o.passYds = n('YDS'); o.passTd = n('TD'); o.int = n('INT'); }
        if (cat.name === 'rushing') { o.car = n('CAR'); o.rushYds = n('YDS'); o.rushTd = n('TD'); o.rushLong = n('LONG'); }
        if (cat.name === 'receiving') { o.rec = n('REC'); o.recYds = n('YDS'); o.recTd = n('TD'); o.tgt = n('TGTS'); o.recLong = n('LONG'); }
        if (cat.name === 'fumbles') { o.fumLost = n('LOST'); }
        if (cat.name === 'kicking') { o.fg = v('FG'); o.xp = v('XP'); }
      }
    }
    for (const o of Object.values(out)) {
      const parts = [];
      if (o.catt) parts.push(`${o.catt}, ${o.passYds} YDS${o.passTd ? ', ' + o.passTd + ' TD' : ''}${o.int ? ', ' + o.int + ' INT' : ''}`);
      if (o.rec != null) parts.push(`${o.rec} REC, ${o.recYds} YDS${o.recTd ? ', ' + o.recTd + ' TD' : ''}${o.tgt != null ? ' (' + o.tgt + ' TGT)' : ''}`);
      if (o.fg) parts.push(`FG ${o.fg}${o.xp ? ', XP ' + o.xp : ''}`);
      if (o.car) parts.push(`${o.car} CAR, ${o.rushYds} YDS${o.rushTd ? ', ' + o.rushTd + ' TD' : ''}`);
      o.td = (o.rushTd || 0) + (o.recTd || 0);
      o.line = parts.join(' · ');
    }
  } catch { const v = c ? c.v : {}; boxCache[g.id] = { t: Date.now(), v }; return v; }   // refresh the cache time on failure: no retry every tick
  boxCache[g.id] = { t: Date.now(), v: out };
  return out;
}

// ---------- athlete bio ----------
const bioCache = {};
async function athleteBio(id) {
  const c = bioCache[id];
  if (c && Date.now() - c.t < 1800000) return c.v;
  const d = await getJSON(`https://site.web.api.espn.com/apis/common/v3/sports/football/nfl/athletes/${id}`, {}, 10000);
  const a = d.athlete || d;
  const v = {
    id, name: a.displayName, jersey: a.displayJersey || (a.jersey ? '#' + a.jersey : ''), pos: a.position && a.position.displayName, posAb: a.position && a.position.abbreviation,
    team: a.team && a.team.displayName, teamAb: a.team && a.team.abbreviation, teamLogo: a.team && a.team.logos && a.team.logos[0] && a.team.logos[0].href, color: a.team && a.team.color ? '#' + a.team.color : '',
    head: a.headshot && a.headshot.href, height: a.displayHeight, weight: a.displayWeight, age: a.age, dob: a.displayDOB, exp: a.displayExperience, college: a.college && a.college.name, draft: a.displayDraft, birth: a.displayBirthPlace,
    status: a.status && a.status.name,
    stats: ((a.statsSummary && a.statsSummary.statistics) || []).map(x => ({ name: x.displayName, abbr: x.abbreviation, v: x.displayValue, rank: x.rankDisplayValue })),
    statsTitle: a.statsSummary && a.statsSummary.displayName
  };
  bioCache[id] = { t: Date.now(), v };
  return v;
}

// ---------- Kalshi live game data ----------
const msCache = {}, kliveCache = {}, kliveBusy = {};
async function kalshiLive(g) {
  const k = g.kalshi; if (!k || !k.ticker) return null;
  let ms = msCache[k.ticker];
  if (!ms || (!ms.id && Date.now() - ms.t > 300000)) {
    try {
      const d = await getJSON(`https://api.elections.kalshi.com/trade-api/v2/milestones?limit=5&related_event_ticker=${k.ticker}`, {}, 10000);
      const m = (d.milestones || []).find(x => x.type === 'football_game') || (d.milestones || [])[0];
      ms = msCache[k.ticker] = m ? { id: m.id, type: m.type, home: m.details && m.details.home_team_id, away: m.details && m.details.away_team_id, t: Date.now() } : { t: Date.now() };
    } catch { return null; }
  }
  if (!ms.id) return null;
  const d = await getJSON(`https://api.elections.kalshi.com/trade-api/v2/live_data/${ms.type || 'football_game'}/milestone/${ms.id}`, {}, 8000);
  const x = (d.live_data && d.live_data.details) || {};
  const si = x.situation || {};
  let pos = null;
  if (si.yardline != null && si.side_team_id) pos = si.side_team_id === ms.away ? si.yardline : 100 - si.yardline;
  return { away: x.away_points, home: x.home_points, clock: x.clock, quarter: x.quarter, status: x.status, review: !!x.is_under_review, toA: x.away_timeouts_remaining, toH: x.home_timeouts_remaining,
    down: si.down, yfd: si.yfd, goal: !!si.goal_to_go, pos, possHome: si.possession_team_id ? si.possession_team_id === ms.home : null,
    last: x.last_play ? (x.last_play.source_description || x.last_play.description) : '', lastTs: x.last_play ? x.last_play.occurence_ts * 1000 : null, upd: x.last_updated_ts ? x.last_updated_ts * 1000 : null };
}
function kliveCached(g, ttl = 2500) {
  const c = kliveCache[g.id];
  if ((!c || Date.now() - c.t > ttl) && !kliveBusy[g.id]) { kliveBusy[g.id] = 1; kalshiLive(g).then(v => { kliveCache[g.id] = { t: Date.now(), v }; }).catch(() => { kliveCache[g.id] = { t: Date.now(), v: c ? c.v : null }; }).finally(() => { delete kliveBusy[g.id]; }); }
  return c ? c.v : null;
}

// ---------- season projection + Monte Carlo ----------
let seasonCache = null, seasonBusy = false;
function randn() { let u = 0, v = 0; while (!u) u = Math.random(); while (!v) v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
async function seasonSim(liveMs) {
  if (!lastH) return null;
  const B = `https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/seasons/${cfg.season}/segments/0/leagues/${cfg.leagueId}`;
  const d = await getJSON(`${B}?view=mMatchup&view=mSettings&view=mRoster&view=mTeam&view=mStatus`, lastH, 20000);
  const ss = d.settings.scheduleSettings, regN = ss.matchupPeriodCount, nPO = ss.playoffTeamCount || 6;
  const cur = (d.status && d.status.currentMatchupPeriod) || d.scoringPeriodId, sp = d.scoringPeriodId;
  const slots = d.settings.rosterSettings.lineupSlotCounts;
  const LASTWK = 18;
  const teams = {};
  for (const t of d.teams) teams[t.id] = { id: t.id, name: (t.name || `${t.location || ''} ${t.nickname || ''}`).trim(), logo: t.logo || '', w: t.record.overall.wins, l: t.record.overall.losses, pf: t.record.overall.pointsFor, pa: t.record.overall.pointsAgainst, gb: t.record.overall.gamesBack, streak: t.record.overall.streakType ? (t.record.overall.streakType === 'WIN' ? 'W' : t.record.overall.streakType === 'LOSS' ? 'L' : 'T') + t.record.overall.streakLength : '', players: [] };
  const byeIn = (proId, wk) => { const g = proMap && proMap[proId] && (proMap[proId].games[wk] || proMap[proId].games[String(wk)]); return !(g && g.length); };
  for (const t of d.teams) for (const e of (t.roster && t.roster.entries) || []) {
    const p = e.playerPoolEntry.player, st = p.stats || [];
    const ros = st.find(x => x.seasonId === Number(cfg.season) && x.scoringPeriodId === 0 && x.statSourceId === 1 && x.statSplitTypeId === 0);
    let games = 0; for (let w = sp; w <= LASTWK; w++) if (!byeIn(p.proTeamId, w)) games++;
    const per = ros && games ? ros.appliedTotal / games : 0;
    teams[t.id].players.push({ pos: p.defaultPositionId, pro: p.proTeamId, per, inj: e.lineupSlotId === 21 });
  }
  const weekMean = (tid, wk) => {
    const pool = teams[tid].players.filter(x => !x.inj).map(x => ({ pos: x.pos, v: byeIn(x.pro, wk) ? 0 : x.per })).sort((a, b) => b.v - a.v);
    const used = new Set(); let sum = 0;
    const take = (posArr, n) => { for (let i = 0; i < n; i++) { const j = pool.findIndex((x, k) => !used.has(k) && posArr.includes(x.pos)); if (j >= 0) { used.add(j); sum += pool[j].v; } } };
    take([1], slots[0] || 1); take([2], slots[2] || 2); take([3], slots[4] || 2); take([4], slots[6] || 1); take([16], slots[16] || 1); take([5], slots[17] || 1); take([2, 3, 4], slots[23] || 1);
    return sum;
  };
  const SD = 24;
  // remaining regular-season matchups
  const future = [];
  for (const m of d.schedule) {
    if (!m.home || !m.away || m.matchupPeriodId > regN) continue;
    if (m.matchupPeriodId < cur) continue;
    if (m.matchupPeriodId === cur) {
      const lm = liveMs && liveMs.find(x => x.h && x.a && x.h.id === m.home.teamId && x.a.id === m.away.teamId);
      const hm = lm ? (lm.h.espnProj ?? lm.h.live) : weekMean(m.home.teamId, sp), am = lm ? (lm.a.espnProj ?? lm.a.live) : weekMean(m.away.teamId, sp);
      future.push({ wk: cur, h: m.home.teamId, a: m.away.teamId, hm, am, hsd: lm ? Math.max(1, Math.sqrt(lm.h.varr)) : SD, asd: lm ? Math.max(1, Math.sqrt(lm.a.varr)) : SD, hact: lm ? lm.h.act : 0, aact: lm ? lm.a.act : 0, espnWP: m.home.winProbability });
    } else {
      const wk = sp + (m.matchupPeriodId - cur);
      future.push({ wk: m.matchupPeriodId, h: m.home.teamId, a: m.away.teamId, hm: weekMean(m.home.teamId, wk), am: weekMean(m.away.teamId, wk), hsd: SD, asd: SD });
    }
  }
  for (const f of future) f.p = phi((f.hm - f.am) / Math.sqrt(f.hsd * f.hsd + f.asd * f.asd));
  // playoff weeks means
  const poWeeks = [regN + 1, regN + 2, regN + 3].map(mp => sp + (mp - cur));
  const ids = Object.keys(teams).map(Number);
  const poMean = {}; for (const id of ids) poMean[id] = poWeeks.map(w => weekMean(id, w));
  const N = 10000;
  const acc = {}; for (const id of ids) acc[id] = { w: 0, pf: 0, po: 0, bye: 0, fin: 0, champ: 0, seedSum: 0, seeds: new Array(ids.length + 1).fill(0) };
  const sortSeeds = (W, PF) => ids.slice().sort((a, b) => W[b] - W[a] || PF[b] - PF[a]);
  const game = (a, b, r) => { const sa = poMean[a][r] + SD * randn(), sb = poMean[b][r] + SD * randn(); return sa >= sb ? a : b; };
  for (let it = 0; it < N; it++) {
    const W = {}, PF = {};
    for (const id of ids) { W[id] = teams[id].w; PF[id] = teams[id].pf; }
    for (const f of future) {
      const hs = f.hm + f.hsd * randn(), as = f.am + f.asd * randn();
      PF[f.h] += hs; PF[f.a] += as;
      if (hs >= as) W[f.h]++; else W[f.a]++;
    }
    const seeds = sortSeeds(W, PF);
    seeds.forEach((id, i) => { acc[id].seeds[i + 1]++; acc[id].seedSum += i + 1; acc[id].w += W[id]; acc[id].pf += PF[id]; });
    const P = seeds.slice(0, nPO);
    P.forEach((id, i) => { acc[id].po++; if (nPO === 6 && i < 2) acc[id].bye++; });
    let champ;
    if (nPO === 6) {
      const w36 = game(P[2], P[5], 0), w45 = game(P[3], P[4], 0);
      const rest = [w36, w45].sort((a, b) => P.indexOf(a) - P.indexOf(b));
      const f1 = game(P[0], rest[1], 1), f2 = game(P[1], rest[0], 1);
      acc[f1].fin++; acc[f2].fin++; champ = game(f1, f2, 2);
    } else if (nPO === 4) {
      const f1 = game(P[0], P[3], 0), f2 = game(P[1], P[2], 0); acc[f1].fin++; acc[f2].fin++; champ = game(f1, f2, 1);
    } else { champ = P[0]; }
    acc[champ].champ++;
  }
  const standings = ids.map(id => ({ id, name: teams[id].name, logo: teams[id].logo, w: teams[id].w, l: teams[id].l, pf: teams[id].pf, pa: teams[id].pa, gb: teams[id].gb, streak: teams[id].streak,
    projW: acc[id].w / N, projPF: acc[id].pf / N, po: acc[id].po / N, bye: acc[id].bye / N, fin: acc[id].fin / N, champ: acc[id].champ / N, seed: acc[id].seedSum / N,
    seedDist: acc[id].seeds.slice(1).map(x => x / N) })).sort((a, b) => b.projW - a.projW || b.projPF - a.projPF);
  const games = regN - cur + 1;
  for (const r of standings) r.projL = r.w + r.l + games - r.projW;
  // most-likely bracket (by projected standings) with predicted scores
  const S0 = standings.slice(0, nPO).map(x => x.id);
  const pm = (a, b, r) => ({ a, b, am: poMean[a][r], bm: poMean[b][r], p: phi((poMean[a][r] - poMean[b][r]) / (SD * Math.SQRT2)) });
  let bracket = null;
  if (nPO === 6) {
    const r1 = [pm(S0[2], S0[5], 0), pm(S0[3], S0[4], 0)];
    const adv = r1.map(g => g.p >= 0.5 ? g.a : g.b).sort((a, b) => S0.indexOf(a) - S0.indexOf(b));
    const r2 = [pm(S0[0], adv[1], 1), pm(S0[1], adv[0], 1)];
    const fin = r2.map(g => g.p >= 0.5 ? g.a : g.b);
    const r3 = [pm(fin[0], fin[1], 2)];
    bracket = { seeds: S0, rounds: [{ name: `Quarterfinal · Week ${regN + 1}`, games: r1 }, { name: `Semifinal · Week ${regN + 2}`, games: r2 }, { name: `Final · Week ${regN + 3}`, games: r3 }], champ: r3[0].p >= 0.5 ? r3[0].a : r3[0].b };
  }
  const weeks = {};
  for (const f of future) (weeks[f.wk] = weeks[f.wk] || []).push(f);
  return { t: Date.now(), cur, regN, nPO, sims: N, sd: SD, standings, weeks, bracket, names: Object.fromEntries(ids.map(id => [id, teams[id].name])), logos: Object.fromEntries(ids.map(id => [id, teams[id].logo])) };
}

// ---------- player game log (league scoring) ----------
const logCache = {};
async function gameLog(id) {
  const c = logCache[id];
  if (c && Date.now() - c.t < 120000) return c.v;
  if (!lastH) throw new Error('Not signed in');
  const B = `https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/seasons/${cfg.season}/segments/0/leagues/${cfg.leagueId}`;
  const filt = { players: { filterIds: { value: [Number(id)] }, filterStatsForTopScoringPeriodIds: { value: 20, additionalValue: ['00' + cfg.season, '10' + cfg.season] } } };
  const d = await getJSON(`${B}?view=kona_playercard`, { ...lastH, 'x-fantasy-filter': JSON.stringify(filt) });
  const pe = (d.players || [])[0];
  if (!pe) return { rows: [] };
  const p = pe.player, proId = p.proTeamId, stats = p.stats || [];
  const rows = [];
  for (let wk = 1; wk <= 18; wk++) {
    const a = stats.find(x => x.seasonId === Number(cfg.season) && x.scoringPeriodId === wk && x.statSourceId === 0 && x.statSplitTypeId === 1);
    const pr = stats.find(x => x.seasonId === Number(cfg.season) && x.scoringPeriodId === wk && x.statSourceId === 1 && x.statSplitTypeId === 1);
    const pg = proMap && proMap[proId] && ((proMap[proId].games[wk] || proMap[proId].games[String(wk)] || [])[0]);
    let opp = 'BYE';
    if (pg) { const home = pg.homeProTeamId === proId; const o = proMap[home ? pg.awayProTeamId : pg.homeProTeamId]; opp = (home ? '' : '@') + (o ? o.ab : '?'); }
    const st = (a && a.stats) || {};
    const g = k => st[k] != null ? st[k] : null;
    rows.push({ wk, opp, played: !!a, fpts: a ? a.appliedTotal : null, proj: pr ? pr.appliedTotal : null,
      cmp: g(1), att: g(0), passYds: g(3), passTd: g(4), int: g(20), car: g(23), rushYds: g(24), rushTd: g(25), rec: g(53), recYds: g(42), recTd: g(43), tgt: g(58) });
  }
  const seasonTot = stats.find(x => x.seasonId === Number(cfg.season) && x.scoringPeriodId === 0 && x.statSourceId === 0 && x.statSplitTypeId === 0);
  const v = { rows, pos: POS[p.defaultPositionId] || '', total: seasonTot ? seasonTot.appliedTotal : rows.reduce((s, r) => s + (r.fpts || 0), 0), avg: seasonTot ? seasonTot.appliedAverage : null, owned: p.ownership ? p.ownership.percentOwned : null };
  logCache[id] = { t: Date.now(), v };
  return v;
}
const mhCache = {};
async function marketCandles(ticker) {
  const c = mhCache[ticker];
  if (c && Date.now() - c.t < 30000) return c.v;
  const series = String(ticker).split('-')[0];
  const now = Math.floor(Date.now() / 1000);
  let v = [];
  for (const [span, per] of [[8 * 3600, 1], [3 * 86400, 60]]) {
    try {
      const d = await getJSON(`https://api.elections.kalshi.com/trade-api/v2/series/${series}/markets/${ticker}/candlesticks?start_ts=${now - span}&end_ts=${now}&period_interval=${per}`, {}, 12000);
      v = (d.candlesticks || []).map(x => [x.end_period_ts * 1000, num(x.price && (x.price.close_dollars ?? x.price.previous_dollars)), num(x.yes_bid && x.yes_bid.close_dollars), num(x.yes_ask && x.yes_ask.close_dollars), num(x.volume_fp)]);
      if (v.filter(x => x[1] != null).length > 3) break;
    } catch {}
  }
  mhCache[ticker] = { t: Date.now(), v };
  return v;
}

// ---------- market history (for chart) ----------
const histCache = {};
async function marketHistory(g) {
  const key = g.id, c = histCache[key];
  if (c && Date.now() - c.t < 90000) return c.v;
  const now = Math.floor(Date.now() / 1000), kick = Math.floor(new Date(g.date).getTime() / 1000);
  const start = Math.max(now - 3 * 86400, Math.min(kick - 2 * 3600, now - 6 * 3600));
  const live = g.state !== 'pre';
  const period = live && now - start <= 10 * 3600 ? 1 : 60;
  const v = { kalshi: { away: [], home: [] }, pm: { away: [], home: [] } };
  const k = g.kalshi;
  for (const side of ['away', 'home']) {
    const t = k && k[side] && k[side].ticker;
    if (!t) continue;
    try {
      const d = await getJSON(`https://api.elections.kalshi.com/trade-api/v2/series/KXNFLGAME/markets/${t}/candlesticks?start_ts=${start}&end_ts=${now}&period_interval=${period}`, {}, 12000);
      v.kalshi[side] = (d.candlesticks || []).map(x => [x.end_period_ts * 1000, num(x.price && (x.price.close_dollars ?? x.price.previous_dollars))]).filter(x => x[1] != null);
    } catch {}
  }
  const pm = g.pm;
  for (const side of ['away', 'home']) {
    const tok = pm && (side === 'away' ? pm.tokAway : pm.tokHome);
    if (!tok) continue;
    try {
      const d = await getJSON(`https://clob.polymarket.com/prices-history?market=${tok}&startTs=${start}&endTs=${now}&fidelity=${period}`, {}, 12000);
      v.pm[side] = (d.history || []).map(x => [x.t * 1000, Number(x.p)]);
    } catch {}
  }
  histCache[key] = { t: Date.now(), v };
  return v;
}

// ---------- ESPN Fantasy ----------
// Network half: runs in the background loops, never in the tick. Results land in stCache / proMap / scoreC.
const espnHeaders = ck => ({ Cookie: `espn_s2=${ck.s2}; SWID=${ck.swid}`, 'x-fantasy-source': 'kona', 'x-fantasy-platform': 'kona-PROD' });
const espnBase = () => `https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/seasons/${cfg.season}`;
async function fetchFantasyMeta(ck) {
  const ep = epoch, H = espnHeaders(ck), G = espnBase(), B = `${G}/segments/0/leagues/${cfg.leagueId}`;
  const v = await getJSON(`${B}?view=mStatus&view=mSettings&view=mTeam`, H, 12000, 1);
  if (ep !== epoch) return;
  lastH = H; stCache = { t: Date.now(), v };
  const sp = v.scoringPeriodId;
  if (!proMap || proSp !== sp) {
    try {
      const ps = await getJSON(`${G}?view=proTeamSchedules_wl`, H, 12000, 1);
      if (ep !== epoch) return;
      proMap = {};
      for (const t of ps.settings.proTeams) proMap[t.id] = { ab: String(t.abbrev).toUpperCase(), games: t.proGamesByScoringPeriod || {} };
      proSp = sp;
    } catch { proMap = proMap || {}; }
  }
}
async function fetchFantasyScore(ck) {
  const ep = epoch;
  if (!stCache) await fetchFantasyMeta(ck);
  if (ep !== epoch || !stCache) return;
  const sp = stCache.v.scoringPeriodId;
  const d = await getJSON(`${espnBase()}/segments/0/leagues/${cfg.leagueId}?scoringPeriodId=${sp}&view=mScoreboard&view=mMatchupScore`, espnHeaders(ck), 12000, 1);
  if (ep !== epoch) return;
  scoreC = { t: Date.now(), sp, st: stCache.v, d };
}
// Sync half: turns the last good ESPN data plus the current NFL games into the league model. Runs every tick.
function assembleFantasy(raw, ck, nflByAb) {
  const { st, d, sp } = raw;
  const mp = (st.status && st.status.currentMatchupPeriod) || sp;
  if (!proMap) proMap = {};
  let swid = ck.swid || ''; try { swid = decodeURIComponent(swid); } catch {}
  swid = swid.toLowerCase();
  const teams = {};
  for (const t of st.teams) teams[t.id] = { id: t.id, name: (t.name || `${t.location || ''} ${t.nickname || ''}`).trim(), abbrev: t.abbrev, logo: t.logo || '', w: t.record.overall.wins, l: t.record.overall.losses, pf: t.record.overall.pointsFor, pa: t.record.overall.pointsAgainst, streak: t.record.overall.streakType ? (t.record.overall.streakType === 'WIN' ? 'W' : t.record.overall.streakType === 'LOSS' ? 'L' : 'T') + t.record.overall.streakLength : '', owners: t.owners || [] };
  // my team: the configured id if it exists in this league, else the team owned by the signed-in SWID, else none
  const byOwner = swid ? Object.keys(teams).find(id => teams[id].owners.some(o => String(o).toLowerCase() === swid)) : null;
  const myId = teams[Number(cfg.teamId)] ? Number(cfg.teamId) : (byOwner != null ? Number(byOwner) : null);
  const now = Date.now();

  const gameOf = proId => {
    const ab = (proMap[proId] && proMap[proId].ab) || PRO[proId] || '';
    const g = nflByAb[ab];
    if (g) {
      const home = g.home.ab === ab, o = home ? g.away : g.home;
      const state = g.state === 'pre' ? 'PRE' : g.state === 'post' ? 'FINAL' : 'LIVE';
      const kick = new Date(g.date).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' });
      return { ab, gid: g.id, state, frac: fracLeft(g), kick, kickTs: new Date(g.date).getTime(), vs: (home ? 'vs ' : '@') + o.ab, clock: g.detail };
    }
    const pg = proMap[proId] && ((proMap[proId].games[sp] || proMap[proId].games[String(sp)] || [])[0]);
    if (!pg) return { ab, gid: null, state: 'BYE', frac: 0, vs: 'bye', kick: '' };
    const hrs = (now - pg.date) / 3.6e6;
    const state = hrs < 0 ? 'PRE' : hrs > 3.4 ? 'FINAL' : 'LIVE';
    const op = proMap[pg.homeProTeamId === proId ? pg.awayProTeamId : pg.homeProTeamId];
    return { ab, gid: null, state, frac: state === 'PRE' ? 1 : state === 'FINAL' ? 0 : Math.max(0.05, 1 - hrs / 3.15), kick: new Date(pg.date).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' }), vs: (pg.homeProTeamId === proId ? 'vs ' : '@') + (op ? op.ab : '?') };
  };
  const pick = o => { if (!o) return null; const st = {}, ap = {}; for (const id of MP.STAT_IDS) { if (o.stats && o.stats[id] != null) st[id] = o.stats[id]; if (o.appliedStats && o.appliedStats[id] != null) ap[id] = o.appliedStats[id]; } return { st, ap }; };
  scoreW = MP.weightsFrom(st.settings);
  const pl = e => {
    const pe = e.playerPoolEntry || {}, p = pe.player || {}, s = p.stats || [];
    const a = s.find(x => x.scoringPeriodId === sp && x.statSourceId === 0);
    const pr = s.find(x => x.scoringPeriodId === sp && x.statSourceId === 1);
    const act = a ? a.appliedTotal : (pe.appliedStatTotal || 0);
    const proj = pr ? pr.appliedTotal : 0;
    const g = gameOf(p.proTeamId);
    const out = ['OUT', 'INJURY_RESERVE', 'SUSPENSION'].includes(p.injuryStatus);
    let live;
    if (g.state === 'BYE' || g.state === 'FINAL') live = act;
    else if (g.state === 'PRE') live = out ? 0 : proj;
    else live = act + proj * g.frac;
    const brk = breakdown(POS[p.defaultPositionId], a);
    sxById[p.id] = { a: pick(a), pr: pick(pr) };
    return { id: p.id, brk, n: short(p.fullName || '?'), full: p.fullName || '?', pid: p.defaultPositionId, pos: POS[p.defaultPositionId] || '', slot: e.lineupSlotId, slotName: SLOT[e.lineupSlotId] || '', act, proj, live, rem: Math.max(0, live - act), g, out, inj: p.injuryStatus || '', head: p.id > 0 ? `https://a.espncdn.com/i/headshots/nfl/players/full/${p.id}.png` : `https://a.espncdn.com/i/teamlogos/nfl/500/${(proMap[p.proTeamId] && proMap[p.proTeamId].ab || PRO[p.proTeamId] || '').toLowerCase()}.png` };
  };
  const side = s => {
    if (!s) return null;
    const ents = (s.rosterForCurrentScoringPeriod || s.rosterForMatchupPeriod || {}).entries || [];
    const P = ents.map(pl), S = P.filter(x => x.slot !== 20 && x.slot !== 21);
    const sum = k => S.reduce((a, x) => a + x[k], 0);
    return { id: s.teamId, P, S, bn: P.filter(x => x.slot === 20), act: s.totalPointsLive != null ? s.totalPointsLive : sum('act'), sumAct: sum('act'), live: sum('live'), espnProj: s.totalProjectedPointsLive, winProb: s.winProbability,
      varr: S.reduce((a, x) => a + (x.rem > 0 ? Math.pow(0.5 * x.rem + 2.5, 2) : 0), 0),
      leftN: S.filter(x => x.g.state === 'PRE').length, liveN: S.filter(x => x.g.state === 'LIVE').length, doneN: S.filter(x => x.g.state === 'FINAL' || x.g.state === 'BYE').length };
  };
  const ms = (d.schedule || []).filter(m => m.matchupPeriodId === mp).map(m => {
    const h = side(m.home), a = side(m.away);
    if (h) h.act = Math.max(h.act, h.sumAct); if (a) a.act = Math.max(a.act, a.sumAct);
    if (h) h.live = h.live + (h.act - h.sumAct); if (a) a.live = a.live + (a.act - a.sumAct);
    let wp = 0.5, sd = 0;
    if (h && a) { sd = Math.sqrt(h.varr + a.varr); const diff = h.live - a.live; wp = sd < 0.5 ? (diff > 0 ? 1 : diff < 0 ? 0 : 0.5) : phi(diff / sd); }
    return { h, a, wp, sd };
  });
  return { sp, mp, teams, myId, ms, playoff: (st.settings && st.settings.scheduleSettings && st.settings.scheduleSettings.playoffTeamCount) || 6, leagueName: (st.settings && st.settings.name) || '' };
}

// Does this play text refer to this player? (last name; for a D/ST the team name or abbreviation plus a defensive or special-teams play)
const reEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function playMatches(p, text, g) {
  const has = w => !!w && new RegExp('\\b' + reEsc(String(w)) + '\\b', 'i').test(text);
  if (p.pos === 'D/ST') {
    const t = g && (g.home.ab === p.g.ab ? g.home : g.away);
    return [p.full.replace(/\s*D\/ST$/i, '').trim(), t && t.name, t && t.loc, p.g.ab].some(has) && /sack|intercept|fumble|safety|block|punt|kick|return|touchdown|turnover|recover/i.test(text);
  }
  const last = p.full.replace(/\s+(jr|sr|ii|iii|iv|v)\.?$/i, '').trim().split(/\s+/).pop();
  return last.length > 1 && has(last);
}

// ---------- history ----------
// One series per (season, league, team, week). Points are appended to a .jsonl file asynchronously; when the
// in-memory series passes HIST_MAX the older half is thinned and the file is rewritten on a debounce.
const HIST_MAX = 4000, HIST_SEND = 600, HIST_DENSE = 300;
const histPath = key => ud('history', key + '.jsonl');
function readHist(key) {
  const out = [];
  try { for (const l of fs.readFileSync(histPath(key), 'utf8').split('\n')) if (l) { try { out.push(JSON.parse(l)); } catch {} } } catch {}
  if (!out.length) { try { const j = JSON.parse(fs.readFileSync(ud('history', key + '.json'), 'utf8')); if (Array.isArray(j)) out.push(...j); } catch {} }   // pre-1.1 format
  return out;
}
const histMem = {}, histIO = {}, histRw = {};
const histQueue = (key, fn) => { histIO[key] = (histIO[key] || Promise.resolve()).then(fn).catch(() => {}); };
const thin = (h, keep) => { if (h.length <= keep) return h; const k = Math.ceil(h.length / keep); return h.filter((_, i) => i % k === 0); };
function pushHist(key, pt) {
  const h = histMem[key] || (histMem[key] = readHist(key));
  const last = h[h.length - 1];
  if (last && pt.wp === last.wp && pt.me === last.me && pt.op === last.op && pt.t - last.t < 60000) return h;
  h.push(pt);
  if (h.length > HIST_MAX) {
    const old = thin(h.slice(0, h.length - HIST_DENSE * 4), HIST_MAX / 4);
    h.splice(0, h.length, ...old, ...h.slice(h.length - HIST_DENSE * 4));
    if (!histRw[key]) histRw[key] = setTimeout(() => { delete histRw[key]; const body = (histMem[key] || []).map(p => JSON.stringify(p)).join('\n') + '\n'; histQueue(key, () => fsp.writeFile(histPath(key), body)); }, 5000);
  } else histQueue(key, async () => { await fsp.mkdir(ud('history'), { recursive: true }); await fsp.appendFile(histPath(key), JSON.stringify(pt) + '\n'); });
  return h;
}
// What the renderer gets: at most about HIST_SEND points, the recent ones dense.
function histForSnap(h) {
  if (h.length <= HIST_SEND) return h;
  return [...thin(h.slice(0, h.length - HIST_DENSE), HIST_SEND - HIST_DENSE), ...h.slice(h.length - HIST_DENSE)];
}

// ---------- source health ----------
const NAMES = { espn: 'ESPN', nfl: 'ESPN scores', kalshi: 'Kalshi', pm: 'Polymarket' };
const GROUP = { espn: /^lm-api-reads\.fantasy\.espn\.com$/, nfl: /^site\.api\.espn\.com$/, kalshi: /kalshi\.com$/, pm: /polymarket\.com$/ };
const SRC = { espn: { ok: true, lastOk: null, err: null }, nfl: { ok: true, lastOk: null, err: null }, kalshi: { ok: true, lastOk: null, err: null } };
const failLogged = {};
// Short plain-English reason for a failed request (never a URL).
function plain(n, e) {
  const st = e && e.status, who = NAMES[n];
  if (e && e.net) return 'No internet connection';
  if (e && e.timeout) return `${who} timed out`;
  if (st === 429 || (e && e.backoff)) return `${who} is limiting requests (429)`;
  if (st === 503) return `${who} is temporarily unavailable (503)`;
  if (st === 401 || st === 403) return `ESPN did not accept this sign-in (${st})`;
  if (st === 404) return `${who} could not find this league or season (404)`;
  return st ? `${who} returned an error (${st})` : `${who} could not be reached`;
}
const srcOk = n => { const s = SRC[n]; s.ok = true; s.lastOk = Date.now(); s.err = null; };
function srcFail(n, e) {
  const s = SRC[n]; s.ok = false; s.err = plain(n, e);
  if (Date.now() - (failLogged[n] || 0) >= 60000) { failLogged[n] = Date.now(); LOG(n, 'failed:', s.err, e && e.message ? '(' + e.message + ')' : ''); }
}
function sourceView(n) {
  const hs = net.hostState(); let backoff = false, okAt = null, errAt = 0, lastErr = null;
  for (const h in hs) if (GROUP[n].test(h)) {
    const x = hs[h]; backoff = backoff || x.backoff;
    if (x.lastOk > okAt) okAt = x.lastOk;
    if (x.lastErrAt > errAt) { errAt = x.lastErrAt; lastErr = x.lastErr; }
  }
  if (n === 'pm') { const ok = !(errAt > (okAt || 0)); return { ok, lastOk: okAt, err: ok ? null : plain('pm', { ...lastErr, backoff }), backoff }; }
  const s = SRC[n];
  return { ok: s.ok, lastOk: s.lastOk, err: s.err, backoff };
}

// ---------- background refreshers ----------
// Every slow source refreshes on its own loop and writes a cache; the tick only assembles cached values.
// go() starts a run now (a run already in flight is repeated once it ends); timers only run once startLoops() was called.
let loopsOn = false;
function mkLoop(run, delay) {
  const L = { busy: false, rerun: false, timer: null, p: null };
  L.go = () => {
    if (L.busy) { L.rerun = true; return L.p; }
    clearTimeout(L.timer); L.busy = true;
    L.p = (async () => {
      try { await run(); } catch (e) { LOG('refresh error', e && e.message); }
      L.busy = false;
      if (L.rerun) { L.rerun = false; return L.go(); }
      if (loopsOn) L.timer = setTimeout(L.go, delay());
    })();
    return L.p;
  };
  return L;
}
const anyLive = () => !!(nflC && nflC.v.some(g => g.state === 'in'));
const haveCookies = ck => !!(ck.s2 && ck.swid);
const fantasyRun = fn => async () => {
  const ck = await espnCookies(); if (!haveCookies(ck)) return;
  const ep = epoch;
  try { await fn(ck); if (ep === epoch) { fantasyErr = null; srcOk('espn'); } }
  catch (e) { if (ep === epoch) { fantasyErr = { status: e.status || 0 }; srcFail('espn', e); } }
};
const LOOPS = {
  nfl: mkLoop(async () => {
    try { nflC = { t: Date.now(), v: await loadNFL() }; srcOk('nfl'); } catch (e) { srcFail('nfl', e); }
  }, () => (anyLive() ? 2000 : 10000)),
  kalshi: mkLoop(async () => {
    try { kalC = { t: Date.now(), v: await loadKalshi() }; srcOk('kalshi'); } catch (e) { srcFail('kalshi', e); }
  }, () => 4000),
  meta: mkLoop(fantasyRun(fetchFantasyMeta), () => 60000),
  score: mkLoop(fantasyRun(fetchFantasyScore), () => (anyLive() ? 2000 : 10000))
};
const kickAll = () => Promise.all([LOOPS.nfl.go(), LOOPS.kalshi.go(), LOOPS.meta.go(), LOOPS.score.go()]);
const startLoops = () => { loopsOn = true; kickAll(); };

// Forget everything that belongs to the previous league, season or account (league/season change, logout, account switch).
function resetLeagueData(why) {
  epoch++;
  stCache = null; proMap = null; proSp = null; seasonCache = null; scoreC = null; lastH = null; fantasyErr = null;
  feed.length = 0; feedWeek = null; feedPrimed = false; focusTid = null; prevSnap = null;
  for (const o of [lastAct, histMem, logCache, sxById]) for (const k in o) delete o[k];
  for (const k in histRw) { clearTimeout(histRw[k]); delete histRw[k]; }
  Object.assign(SRC.espn, { ok: true, lastOk: null, err: null });
  LOG('league data reset:', why);
}

// ---------- snapshot ----------
// SNAPSHOT CONTRACT (fields added or changed by the reliability package; all other fields are unchanged):
//   seq        number, increases by one per snapshot; drop any snapshot whose seq is lower than the last one shown.
//   buildMs    how long the snapshot took to assemble in the main process.
//   leagueId   the league id in use. seasonYear: the season in use (cfg 0 = auto). (snap.season is still the Monte Carlo object.)
//   sources    { espn, nfl, kalshi, pm }, each { ok: boolean, lastOk: ms timestamp | null, err: short plain-English string | null, backoff: boolean }.
//              espn = ESPN Fantasy (league data), nfl = ESPN scoreboard, kalshi = Kalshi game prices, pm = Polymarket.
//              backoff is true while requests to that service are paused after HTTP 429/503. err is never a URL.
//   auth       'ok' | 'signedOut' (no cookies) | 'notMember' (cookies present, ESPN answers 401/403) | 'leagueNotFound' (404)
//              | 'error' (another failure and no last good data). needLogin === (auth === 'signedOut').
//   stale      true when the league part is served from last good data because ESPN is failing; sources.espn.lastOk says how old.
//              snap.league, standings, me/op, feed, season stay populated from that last good data.
//   teams      [{ id, name, abbrev, logo }] whenever the league has loaded.
//   myId       the configured team id if it exists in this league, else the team owned by the signed-in ESPN account, else null (never a default).
//   needTeam   true when the league loaded but myId is null. Then me/op/alerts/swings/props/byGame are only present for a matchup picked
//              from the strip (focusId); league, standings, games, season and feed (mine/opp false) are still populated.
//   bye        true when myId is set and that team has no opponent this matchup period (me/op are absent unless another matchup is focused).
//   errors     short human strings worth a banner (auth problems, or a source that has been failing for 30 s or more).
//   hist       win-probability points for the focused matchup, at most about 600 (older points thinned, recent dense).
async function buildSnapshot() {
  const t0 = Date.now();
  const snap = { seq: ++seq, t: t0, errors: [], needLogin: false, auth: 'ok', stale: false, needTeam: false, bye: false, leagueId: cfg.leagueId, seasonYear: cfg.season };
  const nfl = (nflC ? nflC.v : []).map(g => ({ ...g })), kal = kalC ? kalC.v : [];
  const nLive = nfl.filter(g => g.state === 'in').length, kliveTtl = Math.max(2500, 500 * nLive);
  const nflByAb = {};
  for (const g of nfl) { nflByAb[g.home.ab] = g; nflByAb[g.away.ab] = g; g.kalshi = kalshiFor(g, kal); if (g.state === 'in' || (g.state === 'pre' && new Date(g.date) - Date.now() < 900000)) g.klive = kliveCached(g, kliveTtl); }

  for (const g of nfl) if (g.state === 'in') { const c = boxCache[g.id]; if ((!c || Date.now() - c.t > 8000) && !boxBusy[g.id]) { boxBusy[g.id] = 1; boxFor(g).catch(() => {}).finally(() => { delete boxBusy[g.id]; }); } if (driveCache[g.id]) g.drive = driveCache[g.id]; if (drivesCache[g.id]) g.drives = drivesCache[g.id].map(x => ({ id: x.id, ab: x.ab, logo: x.logo, away: x.away, desc: x.desc, result: x.result, isScore: x.isScore, q: x.q, startText: x.startText, endText: x.endText, n: x.plays.length })); }
  const ck = await espnCookies();
  if (curSwid && ck.swid && ck.swid !== curSwid) resetLeagueData('account changed');
  if (ck.swid) curSwid = ck.swid;
  let F = null;
  if (!haveCookies(ck)) snap.auth = 'signedOut';
  else {
    const st = fantasyErr && fantasyErr.status;
    if (st === 401 || st === 403) snap.auth = 'notMember';
    else if (st === 404) snap.auth = 'leagueNotFound';
    else if (fantasyErr && !scoreC) snap.auth = 'error';
    if (scoreC) {
      try { F = assembleFantasy(scoreC, ck, nflByAb); }
      catch (e) { if (Date.now() - (failLogged.assemble || 0) >= 60000) { failLogged.assemble = Date.now(); LOG('assemble error', e && e.stack); } snap.errors.push('ESPN data could not be read'); }
    }
  }
  snap.needLogin = snap.auth === 'signedOut';
  snap.stale = !!(F && !SRC.espn.ok);

  const relevant = new Set();
  if (F) {
    const T = F.teams;
    const fid = (focusTid && F.ms.some(m => (m.h && m.h.id === focusTid) || (m.a && m.a.id === focusTid))) ? focusTid : F.myId;
    snap.focusId = fid;
    const my = fid == null ? null : F.ms.find(m => (m.h && m.h.id === fid) || (m.a && m.a.id === fid));
    snap.week = F.mp; snap.leagueName = F.leagueName; snap.myId = F.myId; snap.needTeam = F.myId == null;
    snap.teams = Object.values(T).map(t => ({ id: t.id, name: t.name, abbrev: t.abbrev, logo: t.logo }));
    if (my && my.h && my.a) {
      const meHome = my.h.id === fid, me = meHome ? my.h : my.a, op = meHome ? my.a : my.h;
      const wp = meHome ? my.wp : 1 - my.wp;
      const pack = (s) => ({ id: s.id, name: T[s.id].name, abbrev: T[s.id].abbrev, logo: T[s.id].logo, rec: `${T[s.id].w}-${T[s.id].l}`, streak: T[s.id].streak, act: s.act, live: s.live, espn: s.espnProj, leftN: s.leftN, liveN: s.liveN, doneN: s.doneN, sd: Math.sqrt(s.varr), S: s.S, bn: s.bn, winProb: s.winProb });
      snap.me = pack(me); snap.op = pack(op); snap.wp = wp;
      const key = `${cfg.season}-${cfg.leagueId}-${fid}-w${F.mp}-espn`;
      snap.hist = me.winProb != null ? histForSnap(pushHist(key, { t: snap.t, wp: me.winProb, me: me.act, op: op.act })) : [];

      // alerts
      const alerts = [];
      for (const s of me.S) if (s.g.state === 'BYE' || (s.out && s.g.state === 'PRE')) alerts.push({ lvl: 'red', html: `<b>${s.n}</b> (${s.slotName}) is ${s.g.state === 'BYE' ? 'on bye' : 'OUT'} and in your lineup. Swap him before kickoff.` });
      const used = new Set();
      for (const s of me.S.filter(x => x.g.state === 'PRE').sort((a, b) => a.live - b.live)) {
        const best = me.bn.filter(b => b.g.state === 'PRE' && !b.out && !used.has(b.id) && (ELIG[s.slot] || []).includes(b.pid) && b.proj > s.live + 1.5).sort((a, b) => b.proj - a.proj)[0];
        if (best) { used.add(best.id); alerts.push({ lvl: 'warn', html: `Start <b>${best.n}</b> (${best.proj.toFixed(1)}) over <b>${s.n}</b> (${s.live.toFixed(1)}) at ${s.slotName}: +${(best.proj - s.live).toFixed(1)}. Neither has kicked off.` }); }
      }
      for (const s of me.S) if (s.inj && !s.out && s.inj !== 'ACTIVE' && s.g.state === 'PRE') alerts.push({ lvl: 'warn', html: `<b>${s.n}</b> is listed ${s.inj.toLowerCase()}. Check the inactives about 90 minutes before kickoff.` });
      snap.alerts = alerts;
      snap.swings = [...me.S.map(x => ({ ...x, who: 'me' })), ...op.S.map(x => ({ ...x, who: 'op' }))].filter(x => x.rem > 0.2).sort((a, b) => b.rem - a.rem).slice(0, 6);

      // per-game net for root-for
      const byGame = {};
      for (const [who, s] of [['me', me], ['op', op]]) for (const p of s.S) {
        const g = nflByAb[p.g.ab]; if (!g) continue;
        relevant.add(g.id);
        const o = byGame[g.id] || (byGame[g.id] = { gid: g.id, net: 0, me: [], op: [] });
        o[who].push({ id: p.id, n: p.n, act: p.act, live: p.live, rem: p.rem, pos: p.pos, ab: p.g.ab });
        o.net += (who === 'me' ? 1 : -1) * p.rem;
      }
      snap.byGame = byGame;
    }
    const slim = p => ({ id: p.id, brk: p.brk, n: p.n, full: p.full, pos: p.pos, slotName: p.slotName, act: p.act, proj: p.proj, live: p.live, g: p.g, head: p.head, out: p.out, inj: p.inj, box: p.box });
    const sideOut = sd => ({ id: sd.id, name: T[sd.id].name, logo: T[sd.id].logo, rec: `${T[sd.id].w}-${T[sd.id].l}`, streak: T[sd.id].streak, act: sd.act, live: sd.live, espn: sd.espnProj, winProb: sd.winProb, S: sd.S.map(slim), bn: sd.bn.map(slim) });
    snap.league = F.ms.filter(m => m.h && m.a).map(m => ({ h: sideOut(m.h), a: sideOut(m.a), wp: m.wp }));
    // point-change feed across the whole league
    const realM = F.ms.find(m => m.h && m.a && (m.h.id === F.myId || m.a.id === F.myId));
    const opId = realM ? (realM.h.id === F.myId ? realM.a.id : realM.h.id) : null;
    if (feedWeek !== F.mp) feedRestore(F.mp);
    const mOf = {}; for (const m of F.ms) if (m.h && m.a) { mOf[m.h.id] = [m.h, m.a]; mOf[m.a.id] = [m.a, m.h]; }
    for (const m of F.ms) for (const sd of [m.h, m.a]) if (sd) for (const p of sd.S) {
      const prev = lastAct[p.id];
      if (prev != null && feedPrimed && Math.abs(p.act - prev) >= 0.05) {
        const g = nflByAb[p.g.ab], kl = g && g.klive, d = p.act - prev, now = Date.now();
        const play = [kl && kl.last, g && g.sit.last].find(x => x && playMatches(p, x, g)) || '';
        const oppTot = mOf[sd.id] ? mOf[sd.id][1].act : null;
        const flip = feed.findIndex(x => x.id === p.id && now - x.t <= 60000 && x.d * d < 0);
        if (flip >= 0) {   // an opposite-sign change within 60 s (stat correction flip-flop) folds into the earlier item
          const it = feed[flip]; it.d += d; it.act = p.act; it.tot = sd.act; it.oppTot = oppTot; it.corr = true;
          if (Math.abs(it.d) < 0.05) feed.splice(flip, 1);
        } else feed.unshift({ t: now, id: p.id, n: p.n, pos: p.pos, ab: p.g.ab, head: p.head, d, act: p.act, tid: sd.id, team: T[sd.id].name, tot: sd.act, oppName: mOf[sd.id] ? T[mOf[sd.id][1].id].name : '', oppTot, mine: sd.id === F.myId, opp: sd.id === opId, play, ...(play && /touchdown/i.test(play) ? { td: true } : {}), ...(play ? {} : { corr: true }) });
      }
      lastAct[p.id] = p.act;
    }
    feedPrimed = true;
    if (feed.length > FEED_MAX) feed.length = FEED_MAX;
    snap.feed = feed;
    if (Date.now() - feedSaved > 10000) { feedSaved = Date.now(); feedSave(); }
    const rec = {};
    for (const id in T) rec[id] = { id: Number(id), name: T[id].name, w: T[id].w, l: T[id].l, pf: T[id].pf, pa: T[id].pa || 0, xw: T[id].w };
    for (const m of F.ms) { if (!m.h || !m.a) continue; const hw = m.h.live > m.a.live ? 1 : m.h.live < m.a.live ? 0 : 0.5; rec[m.h.id].xw += hw; rec[m.a.id].xw += 1 - hw; rec[m.h.id].pf += m.h.live; rec[m.a.id].pf += m.a.live; rec[m.h.id].pa += m.a.live; rec[m.a.id].pa += m.h.live; }
    snap.standings = Object.values(rec).sort((a, b) => b.xw - a.xw || b.pf - a.pf);
    snap.playoff = F.playoff;
    if ((!seasonCache || Date.now() - seasonCache.t > 120000) && !seasonBusy && Date.now() - seasonTried > 20000) {
      seasonBusy = true; seasonTried = Date.now();
      const ep = epoch;
      seasonSim(F.ms).then(v => { if (v && ep === epoch) seasonCache = v; }).catch(e => { if (Date.now() - (failLogged.season || 0) >= 60000) { failLogged.season = Date.now(); LOG('season err', e && e.message); } }).finally(() => { seasonBusy = false; });
    }
    snap.season = seasonCache;
    snap.bye = !!(F.myId != null && !realM);
  }

  // Polymarket for games that matter (or live games if not logged in)
  const pmGames = nfl.filter(g => (relevant.size ? relevant.has(g.id) : g.state === 'in')).slice(0, 12);
  for (const g of pmGames) g.pm = pmCached(g);
  for (const g of pmGames) if (g.kalshi) g.kalshi = { ...g.kalshi, lines: linesCached(g) };
  snap.games = nfl.map(g => ({ ...g, mine: relevant.has(g.id) }));

  // player props for your starters (and theirs)
  if (snap.me) {
    const byAb = {}; for (const g of nfl) { byAb[g.home.ab] = g; byAb[g.away.ab] = g; }
    const roster = [...snap.me.S, ...snap.op.S, ...snap.me.bn, ...snap.op.bn];
    const starterGames = [...new Set([...snap.me.S, ...snap.op.S].map(p => byAb[p.g.ab]).filter(Boolean))];
    const allGames = [...new Set(roster.map(p => byAb[p.g.ab]).filter(Boolean))];
    // box scores: starters' games first, bench games too (live/final only)
    const boxGames = [...starterGames, ...allGames.filter(g => !starterGames.includes(g))].filter(g => g.state !== 'pre');
    const boxes = boxGames.map(g => { const c = boxCache[g.id]; const ttl = g.state === 'post' ? 600000 : 8000; if ((!c || Date.now() - c.t > ttl) && !boxBusy[g.id]) { boxBusy[g.id] = 1; boxFor(g).catch(() => {}).finally(() => { delete boxBusy[g.id]; }); } return c ? c.v : {}; });
    const box = Object.assign({}, ...boxes);
    for (const p of roster) if (box[p.id]) p.box = box[p.id];
    // live games first so their refresh isn't stuck behind pre-game ones in the queue
    const propGames = [...new Set([...starterGames, ...allGames])].filter(g => g.kalshi).sort((a, b) => (b.state === 'in') - (a.state === 'in'));
    const mk = {};
    for (const g of propGames) { const v = propsCached(g.kalshi.suffix, g.state === 'in'); if (v) mk[g.kalshi.suffix] = v; }
    snap.propsById = {};
    for (const p of roster) { const g = byAb[p.g.ab]; if (g && g.kalshi && mk[g.kalshi.suffix]) { const it = pickProps(mk[g.kalshi.suffix], p); if (it.length) snap.propsById[p.id] = it; } }
    // Polymarket anytime-TD: added as a second '1+' rung on the TD ladder (the engine averages same-line rungs)
    const pmp = {};
    for (const g of propGames.concat(allGames)) if (g.pm && g.pm.slug && !pmp[g.id]) pmp[g.id] = pmPropsCached(g.pm.slug, g.state === 'in') || {};
    snap.pmTdN = 0;
    for (const p of roster) {
      const g = byAb[p.g.ab], q = g && pmp[g.id] && pmp[g.id][norm(p.full)];
      if (!q || p.pos === 'K' || p.pos === 'D/ST') continue;
      const items = snap.propsById[p.id] || (snap.propsById[p.id] = []);
      let td = items.find(i => i.ser === 'KXNFLTD');
      if (!td) { td = { ser: 'KXNFLTD', label: 'TD', main: null, hit: null, ladder: [], pmOnly: true }; items.push(td); }
      td.ladder = td.ladder.concat([{ line: '1+', strike: 0.5, bid: q.bid, ask: q.ask, last: null, status: 'active', venue: 'Polymarket' }]);
      snap.pmTdN++;
    }
    // market-implied projections (Kalshi ladders -> distribution -> league scoring); see mktproj.js
    for (const p of roster) {
      const it = snap.propsById[p.id];
      if (!it || p.pos === 'K' || p.pos === 'D/ST' || p.out || !['PRE', 'LIVE'].includes(p.g.state)) continue;
      try {
        const r = MP.projectCached(it, { w: scoreW, act: p.act, proj: p.proj, frac: p.g.frac, a: sxById[p.id] && sxById[p.id].a, pr: sxById[p.id] && sxById[p.id].pr });
        const g = byAb[p.g.ab], pc = g && g.kalshi && propCache[g.kalshi.suffix];
        if (r) p.mkt = { ...r, asOf: pc ? pc.t : null };
      } catch (e) { LOG('mkt err', e && e.stack); }
    }
    for (const s of [snap.me, snap.op]) { s.mktN = s.S.filter(p => p.mkt).length; s.mkt = s.S.reduce((a, p) => a + (p.mkt ? p.mkt.mean : p.live), 0); }
    const build = side => side.S.map(p => {
      const g = byAb[p.g.ab];
      if (!g || !g.kalshi || !mk[g.kalshi.suffix]) return null;
      const items = snap.propsById[p.id] || [];
      return items.length ? { id: p.id, n: p.n, pos: p.pos, slot: p.slotName, head: p.head, ab: p.g.ab, state: p.g.state, clock: p.g.clock, kick: p.g.kick, act: p.act, box: p.box || null, items } : null;
    }).filter(Boolean);
    snap.props = { me: build(snap.me), op: build(snap.op) };
  }

  snap.sources = { espn: sourceView('espn'), nfl: sourceView('nfl'), kalshi: sourceView('kalshi'), pm: sourceView('pm') };
  if (snap.auth === 'notMember') snap.errors.push(`This ESPN account is not a member of league ${cfg.leagueId}`);
  else if (snap.auth === 'leagueNotFound') snap.errors.push(`League ${cfg.leagueId} was not found for season ${cfg.season}`);
  const now = Date.now();
  for (const n of ['espn', 'nfl', 'kalshi', 'pm']) {
    const s = snap.sources[n];
    if (s.ok || !s.err || (n === 'espn' && (snap.auth !== 'ok' || !haveCookies(ck)))) continue;
    if (now - (s.lastOk || 0) >= 30000) snap.errors.push(s.err);   // a short failure is shown as "stale", not as a banner
  }
  snap.buildMs = Date.now() - t0;
  return snap;
}

function notifyChanges(prev, cur) {
  if (!cfg.notify || cur.myId == null || !prev || !cur.me || !prev.me || !Notification.isSupported()) return;
  if (cur.focusId !== cur.myId || prev.focusId !== cur.myId) return;
  const before = {};
  for (const s of [prev.me, prev.op]) for (const p of s.S) before[p.id] = p.act;
  const fire = (title, body) => { try { new Notification({ title, body, silent: false }).show(); } catch {} };
  for (const [who, s] of [['me', cur.me], ['op', cur.op]]) for (const p of s.S) {
    const b = before[p.id];
    if (b != null && p.act - b >= 3.9) fire(who === 'me' ? `🏈 ${p.n} +${(p.act - b).toFixed(1)}` : `⚠️ ${cur.op.name}: ${p.n} +${(p.act - b).toFixed(1)}`, `${cur.me.name} ${cur.me.act.toFixed(1)} – ${cur.op.act.toFixed(1)} ${cur.op.name}`);
  }
  const pd = prev.me.act - prev.op.act, cd = cur.me.act - cur.op.act;
  if (pd * cd < 0) fire(cd > 0 ? '📈 You took the lead' : '📉 You fell behind', `${cur.me.name} ${cur.me.act.toFixed(1)} – ${cur.op.act.toFixed(1)} ${cur.op.name}`);
}

// A forced tick (F5, focus change, login closed, settings saved) starts every refresher now and builds a snapshot
// from what is cached; it never runs two snapshot builds at once. A follow-up snapshot goes out when the refreshes land.
let lastWrite = 0, lastIO = Promise.resolve();
async function tick(force) {
  if (force) kickAll().then(() => { if (busy) again = true; else tick(); });
  if (busy) { if (force) again = true; return; }
  busy = true;
  clearTimeout(timer);
  try {
    const snap = await buildSnapshot();
    notifyChanges(prevSnap, snap);
    prevSnap = snap;
    if (Date.now() - lastWrite > 30000) { lastWrite = Date.now(); const body = JSON.stringify(snap); lastIO = lastIO.then(() => fsp.writeFile(ud('last.json'), body)).catch(() => {}); }
    if (win && !win.isDestroyed()) win.webContents.send('data', snap);
  } catch (e) {
    LOG('tick error', e && e.stack);
    if (win && !win.isDestroyed()) win.webContents.send('data', { seq: ++seq, t: Date.now(), errors: [String(e.message || e)], games: [] });
  } finally {
    busy = false;
    if (again) { again = false; setImmediate(tick); }
    else timer = setTimeout(tick, Math.max(1, Number(cfg.refresh) || 1) * 1000);
  }
}

// The sign-in window may only visit ESPN / Disney sign-in hosts; the main window may only show index.html.
const okLoginUrl = u => { try { const x = new URL(u); return x.protocol === 'https:' && /(^|\.)(espn\.com|go\.com|disney[a-z]*\.com)$/.test(x.hostname); } catch { return false; } };
const isAppPage = u => { try { const x = new URL(u); return x.protocol === 'file:' && /\/index\.html$/.test(x.pathname); } catch { return false; } };

function openLogin() {
  if (loginWin && !loginWin.isDestroyed()) { loginWin.focus(); return; }
  loginWin = new BrowserWindow({ width: 520, height: 760, parent: win, title: 'Sign in to ESPN', backgroundColor: '#ffffff', webPreferences: { partition: PART } });
  loginWin.setMenuBarVisibility(false);
  const guard = (e, url) => { if (!okLoginUrl(url)) e.preventDefault(); };
  loginWin.webContents.on('will-navigate', guard);
  loginWin.webContents.on('will-redirect', guard);
  loginWin.webContents.setWindowOpenHandler(({ url }) => { if (okLoginUrl(url) && loginWin) loginWin.loadURL(url); return { action: 'deny' }; });
  loginWin.loadURL(`https://fantasy.espn.com/football/league?leagueId=${cfg.leagueId}`);
  loginWin.on('closed', () => { loginWin = null; tick(true); });
}

function createWindow() {
  win = new BrowserWindow({
    width: 1500, height: 940, minWidth: 980, minHeight: 640, backgroundColor: '#0a0b0d', title: 'Fantasy Live',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, partition: PART }
  });
  win.setMenuBarVisibility(false);
  win.loadFile('index.html');
  win.webContents.on('did-finish-load', () => tick());
  win.webContents.on('will-navigate', (e, url) => { if (!isAppPage(url)) e.preventDefault(); });
  // Electron 33 signature (level, message, line, sourceId); Electron 35+ deprecates it in favour of a single details event.
  win.webContents.on('console-message', (_e, level, message, line, src) => { if (level >= 2) try { fs.appendFileSync(ud('renderer.log'), `${new Date().toISOString()} ${message} @${src}:${line}\n`); } catch {} });
  win.webContents.on('render-process-gone', (_e, d) => { try { fs.appendFileSync(ud('renderer.log'), 'gone ' + JSON.stringify(d) + '\n'); } catch {} });
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('before-input-event', (e, i) => {
    if (i.type !== 'keyDown') return;
    if (i.key === 'F11') { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); }
    if (i.key === 'F5') { tick(true); e.preventDefault(); }
    if (i.key === 'F12') win.webContents.toggleDevTools();
  });
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win && !win.isDestroyed()) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); } });
  app.whenReady().then(() => {
    loadCfg();
    Menu.setApplicationMenu(null);
    session.fromPartition(PART).cookies.on('changed', (_e, c, _cause, removed) => {
      if (!removed && c.name === 'espn_s2' && loginWin && !loginWin.isDestroyed()) setTimeout(() => { if (loginWin && !loginWin.isDestroyed()) loginWin.close(); }, 2500);
    });
    ipcMain.handle('refresh', () => tick(true));
    ipcMain.handle('drive', (_e, gid, id) => { const L = drivesCache[gid] || []; return L.find(x => x.id === id) || null; });
    ipcMain.handle('focus', (_e, tid) => { focusTid = Number(tid) || null; tick(true); });
    ipcMain.handle('gamelog', async (_e, id) => { try { return await gameLog(id); } catch (e) { return { error: e.message, rows: [] }; } });
    ipcMain.handle('mhist', async (_e, t) => { try { return await marketCandles(t); } catch { return []; } });
    ipcMain.handle('player', async (_e, id) => { try { return await athleteBio(Number(id)); } catch (e) { return { error: e.message }; } });
    ipcMain.handle('history', async (_e, gid) => { const g = prevSnap && (prevSnap.games || []).find(x => x.id === gid); return g ? marketHistory(g) : null; });
    ipcMain.handle('login', () => openLogin());
    ipcMain.handle('logout', async () => {
      await session.fromPartition(PART).clearStorageData();
      cfg.espn_s2 = ''; cfg.swid = ''; saveCfg(); curSwid = null; lastCk = { s2: '', swid: '' };
      resetLeagueData('logout');
      fsp.unlink(ud('feed.json')).catch(() => {});
      tick(true);
    });
    ipcMain.handle('cfg:get', () => pubCfg());
    ipcMain.handle('cfg:set', (_e, c) => {
      const before = [cfg.leagueId, cfg.season];
      applyCfg(cfgPatch(c));
      if (cfg.leagueId !== before[0] || cfg.season !== before[1]) resetLeagueData('league or season changed');
      saveCfg(); tick(true); return pubCfg();
    });
    ipcMain.handle('fullscreen', () => win && win.setFullScreen(!win.isFullScreen()));
    ipcMain.handle('open', (_e, u) => { if (/^https:\/\//.test(u)) shell.openExternal(u); });
    createWindow();
    startLoops();
  });
  app.on('window-all-closed', () => app.quit());
}
