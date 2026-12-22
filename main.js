// Fantasy Live: standalone desktop viewer. Pulls ESPN Fantasy, ESPN NFL scoreboard,
// Kalshi and Polymarket directly. No AI / no tokens at runtime.
const { app, BrowserWindow, ipcMain, session, Notification, shell, Menu, powerMonitor, net: enet } = require('electron');
const path = require('path');
const MP = require('./mktproj');
const MPR = require('./mktprice');
const PH = require('./projhist');
const net = require('./net');
const SIM = require('./seasonsim');
const FA = require('./freeagents');
const DIS = require('./disagree');
const ACC = require('./acclog');
const DST = require('./dstproj');
const LP = require('./liveproj');
const { logFile } = require('./logfile');
const G = require('./guards');
// one main.log line of counts (props, market projections, kickoff prices, Kalshi live, Polymarket, free agents, weekly projections) when they change
const covLog = (t => (snap, now) => { try { const l = t(snap, now); if (l) LOG(l); } catch {} })(require('./coverage').tracker());
const GST = require('./gamestats');
const DRV = require('./drives');
const UPD = require('./update');
const WX = require('./weather');
const TS = require('./textsize');
const EP = require('./ep');
const fs = require('fs'), fsp = fs.promises;

// Keep the data folder stable (a packaged build named "Fantasy Live" would otherwise use a different one).
app.setPath('userData', path.join(app.getPath('appData'), 'fantasy-live'));
if (process.platform === 'win32') app.setAppUserModelId('com.fantasylive.app');

const PART = 'persist:espn';
// leagueId 0 = no league yet: the welcome panel asks for it (CO-04). Versions before 1.1 defaulted to the owner's league and saved it only
// when a setting was changed, so a user of such a version (a config.json without leagueId, or none but data files from an earlier run)
// keeps LEGACY_LEAGUE; see loadCfg.
const DEF = { leagueId: 0, season: 0, refresh: 1, espn_s2: '', swid: '', notify: true, textSize: 1 };   // season 0 = auto (current NFL season)
const LEGACY_LEAGUE = 1330096;
let cfg = { ...DEF };
let win = null, loginWin = null, timer = null, busy = false, again = false, prevSnap = null, seq = 0, epoch = 0;
let proMap = null, proSp = null, stCache = null, lastH = null;
// The week switcher (IPC `week`): the fantasy week the user asked to look at, when it is the one after ESPN's current week; null = ESPN's
// own week. Never saved: a restart is back on the current week, and it clears itself once ESPN has moved on to that week (weekView).
let viewWeek = null;
let scoreC = null, nflC = null, kalC = null, fantasyErr = null, curSwid = null, lastCk = { s2: '', swid: '' }, seasonTried = 0;
const lastAct = {}; const feed = []; let focusTid = null; let scoreW = null; const sxById = {}, eligById = {}, actById = {};
// player id -> ESPN game id of the live game in which the market prices nothing more for him (mktproj.marketDone); rebuilt every tick from
// the focused matchup's roster, read by the next assembleFantasy (liveproj: no more points expected, player.done = 'market'; LD-01)
let mktDone = {};
const pmCache = {};

const POS = { 1: 'QB', 2: 'RB', 3: 'WR', 4: 'TE', 5: 'K', 16: 'D/ST' };
const PRO = { 1: 'ATL', 2: 'BUF', 3: 'CHI', 4: 'CIN', 5: 'CLE', 6: 'DAL', 7: 'DEN', 8: 'DET', 9: 'GB', 10: 'TEN', 11: 'IND', 12: 'KC', 13: 'LV', 14: 'LAR', 15: 'MIA', 16: 'MIN', 17: 'NE', 18: 'NO', 19: 'NYG', 20: 'NYJ', 21: 'PHI', 22: 'ARI', 23: 'PIT', 24: 'LAC', 25: 'SF', 26: 'SEA', 27: 'TB', 28: 'WSH', 29: 'CAR', 30: 'JAX', 33: 'BAL', 34: 'HOU' };
const KAL = { JAX: 'JAC', WSH: 'WAS' };
// K and D/ST scoring breakdown: the league's scoring items (when loaded) give the true count of each item.
const breakdown = (pos, a) => SIM.breakdown(pos, a, stCache && stCache.v.settings && stCache.v.settings.scoringSettings && stCache.v.settings.scoringSettings.scoringItems);
const kc = ab => KAL[ab] || ab;

const ud = (...p) => path.join(app.getPath('userData'), ...p);
// main.log and renderer.log: a repeated line is counted instead of written again, and each file is capped at 1 MB with one .1 (logfile.js).
const mainLog = logFile(() => ud('main.log')), rendLog = logFile(() => ud('renderer.log'));
const LOG = (...a) => { mainLog.write(a.join(' ')); };
const LOGK = (key, ...a) => { mainLog.write(a.join(' '), key); };   // key: what counts as "the same line" when the text carries a varying detail (elapsed ms)

// ---------- config ----------
// cfg.season is always the effective season (the code below and the season/game-log functions read it);
// seasonSetting is what the user chose (0 = auto) and is what gets saved and returned by cfg:get.
let seasonSetting = 0;
const autoSeason = () => { const d = new Date(); return d.getMonth() >= 5 ? d.getFullYear() : d.getFullYear() - 1; };   // June to December: this year, else last year
// seasonBack: season is on auto and ESPN has no league for the auto season yet (404 before anything loaded), so the previous season is
// shown (CO-12). Only for this run and this league: a restart, or a change of league or season, tries the current season again.
let seasonBack = false;
const applySeason = () => { cfg.season = seasonSetting || autoSeason() - (seasonBack ? 1 : 0); };
applySeason();
const asNum = v => (typeof v === 'string' && v.trim() !== '' ? Number(v) : v);
// Returns only the valid fields of a settings object (unknown keys, cookie keys and bad values are dropped).
function cfgPatch(c) {
  const o = {};
  if (!c || typeof c !== 'object') return o;
  const leagueId = asNum(c.leagueId), season = asNum(c.season), teamId = asNum(c.teamId), refresh = asNum(c.refresh);
  if (Number.isSafeInteger(leagueId) && leagueId > 0 && leagueId < 1e12) o.leagueId = leagueId;
  if (Number.isInteger(season) && (season === 0 || (season >= 2018 && season <= new Date().getFullYear() + 1))) o.season = season;
  if (Number.isInteger(teamId) && teamId >= 0) o.teamId = teamId;
  if (typeof refresh === 'number' && Number.isFinite(refresh)) o.refresh = Math.min(60, Math.max(1, Math.round(refresh)));
  if (typeof c.notify === 'boolean') o.notify = c.notify;
  if (TS.valid(c.textSize) != null) o.textSize = TS.valid(c.textSize);   // AC-01: one of the five Text size steps (textsize.js)
  return o;
}
// Who "my team" is. An explicit pick is cfg.pick = { leagueId, season, swid, teamId } and counts only while the league, the effective
// season and the signed-in account (SWID, decoded and lower-cased) all still match and the team exists in the league. A bare cfg.teamId
// from an older config.json is migrated into a pick once the league has loaded (see assembleFantasy), then removed.
const normSwid = v => { let x = String(v || ''); try { x = decodeURIComponent(x); } catch {} return x.toLowerCase(); };
// The pick remembers which account made it as a short hash, so the ESPN account id itself is never written to config.json.
const acctKey = s => (s ? require('crypto').createHash('sha256').update(s).digest('hex').slice(0, 16) : '');
const curSwidN = () => acctKey(normSwid(lastCk.swid || cfg.swid));
function pickTeam(teams) {   // the picked team id, or 0 when there is no valid pick (teams: the loaded league's teams by id, or null while unknown)
  const k = cfg.pick, sw = curSwidN();
  if (!k || !sw || k.leagueId !== cfg.leagueId || k.season !== cfg.season || k.swid !== sw) return 0;
  return !teams || teams[k.teamId] ? k.teamId : 0;
}
function applyCfg(p) {
  if ('season' in p || ('leagueId' in p && p.leagueId !== cfg.leagueId)) seasonBack = false;
  if ('season' in p) { seasonSetting = p.season; delete p.season; }
  const tid = p.teamId; delete p.teamId;
  Object.assign(cfg, p); applySeason();
  if (tid === 0) { delete cfg.pick; delete cfg.teamId; }
  else if (tid > 0) { cfg.pick = { leagueId: cfg.leagueId, season: cfg.season, swid: curSwidN(), teamId: tid }; delete cfg.teamId; }
}
let cfgNotice = '';   // shown once in snap.errors
const CK_KEYS = ['espn_s2', 'swid'];   // legacy manual cookies of old versions: read from config.json only, never copied into config.json.bak
function readCfgFile(f) {
  const j = JSON.parse(fs.readFileSync(ud(f), 'utf8'));
  if (!j || typeof j !== 'object' || Array.isArray(j)) throw new Error('not an object');
  return j;
}
// "<leagueId>:<account hash>" of every league this ESPN account has loaded (newest last, at most SEEN_MAX). A 401/403 for one of them reads
// as an expired sign-in ('expired'), not as "this account is not a member" (CO-11). Hashes only, like cfg.pick.
const SEEN_MAX = 20, seenKey = () => `${cfg.leagueId}:${curSwidN()}`;
function noteLeagueOk() {
  const k = seenKey(); if (!cfg.leagueId || k.endsWith(':')) return;
  const L = Array.isArray(cfg.seen) ? cfg.seen : [];
  if (L[L.length - 1] === k) return;
  cfg.seen = [...L.filter(x => x !== k), k].slice(-SEEN_MAX); saveCfg();
}
const leagueSeen = () => Array.isArray(cfg.seen) && cfg.seen.includes(seenKey());
// AL-06: with no readable config.json (nor backup), the user is taken for a pre-1.1 user of LEGACY_LEAGUE only on evidence of that league:
// the league id at the head of the last snapshot (last.json, "leagueId") or of the point feed (feed.json, "league") that an earlier run
// left. Any other leftover file (main.log, a deleted or broken settings file of another league) starts with no league.
function legacyEvidence() {
  for (const [f, k] of [['last.json', 'leagueId'], ['feed.json', 'league']]) {
    let head = '';
    try { const fd = fs.openSync(ud(f), 'r'); try { const b = Buffer.alloc(4096); head = b.toString('utf8', 0, fs.readSync(fd, b, 0, 4096, 0)); } finally { fs.closeSync(fd); } } catch { continue; }
    const m = new RegExp('"' + k + '":(\\d+)').exec(head);
    if (m) return Number(m[1]) === LEGACY_LEAGUE;
  }
  return false;
}
function loadCfg() {
  cfg = { ...DEF }; seasonSetting = 0; seasonBack = false;
  let j = null, seen = false;
  for (const f of ['config.json', 'config.json.bak']) {
    try { j = readCfgFile(f); if (f !== 'config.json') for (const k of CK_KEYS) delete j[k]; break; }   // the backup never brings a cookie back
    catch (e) { if (!(e && e.code === 'ENOENT')) seen = true; }
  }
  // CO-04: no default league for a new user. A config.json without the field is from a version that defaulted to LEGACY_LEAGUE: that
  // user keeps it (written out at once, so the choice is recorded). With none (or an unreadable one) only on evidence of that league (AL-06).
  const unreadable = !j && seen; let persist = !j;   // first run: record "no league yet", so a later start does not take this user for a pre-1.1 one
  if (j ? !('leagueId' in j) : legacyEvidence()) { j = { ...(j || {}), leagueId: LEGACY_LEAGUE }; persist = true; }
  if (j) {
    applyCfg(cfgPatch({ ...j, teamId: undefined }));
    if (Array.isArray(j.seen)) cfg.seen = j.seen.filter(x => typeof x === 'string' && /^\d{1,12}:[0-9a-f]{16}$/.test(x)).slice(-SEEN_MAX);
    for (const k of CK_KEYS) if (typeof j[k] === 'string') cfg[k] = j[k];   // legacy manual cookies, never sent to the renderer
    const pk = j.pick;
    if (pk && Number.isInteger(pk.leagueId) && Number.isInteger(pk.season) && Number.isInteger(pk.teamId) && pk.teamId > 0 && typeof pk.swid === 'string') cfg.pick = { leagueId: pk.leagueId, season: pk.season, swid: pk.swid, teamId: pk.teamId };
    const legacy = Number(j.teamId); if (!cfg.pick && Number.isInteger(legacy) && legacy > 0) cfg.teamId = legacy;
  }
  if (unreadable) cfgNotice = 'Settings file was unreadable and has been reset';
  if (Number(cfg.refresh) >= 10) cfg.refresh = 1;
  applySeason();
  if (persist) saveCfg();
}
const appVersion = () => (typeof app.getVersion === 'function' ? app.getVersion() : require('./package.json').version);
const pubCfg = () => ({ version: appVersion(), update: updC, leagueId: cfg.leagueId, season: seasonSetting, seasonEffective: cfg.season, teamId: pickTeam(stCache && stCache.v && stCache.v.teams && Object.fromEntries(stCache.v.teams.map(t => [t.id, 1]))), refresh: cfg.refresh, notify: cfg.notify, textSize: cfg.textSize });
let cfgIO = Promise.resolve();
// Atomic write: temp file, then rename over config.json; the previous good file is kept as config.json.bak first, without its cookie
// fields (the backup is a fallback for settings and must never hold or bring back a sign-in).
function saveCfg() {
  const body = JSON.stringify({ ...cfg, season: seasonSetting }, null, 2);
  cfgIO = cfgIO.then(async () => {
    const f = ud('config.json'), tmp = f + '.tmp';
    await fsp.writeFile(tmp, body);
    try { const old = JSON.parse(await fsp.readFile(f, 'utf8')); for (const k of CK_KEYS) delete old[k]; await fsp.writeFile(f + '.bak', JSON.stringify(old, null, 2)); } catch {}
    await fsp.rename(tmp, f);
  }).catch(() => {});
  return cfgIO;
}
// Sign out: no cookie may stay on disk in either settings file. config.json was just saved with empty cookie fields; a backup written
// by an older version (a plain copy) is rewritten without them, or deleted when it cannot be read.
function scrubCfgFiles() {
  cfgIO = cfgIO.then(async () => {
    for (const n of ['config.json.bak', 'config.json.tmp']) {
      const f = ud(n); let txt;
      try { txt = await fsp.readFile(f, 'utf8'); } catch { continue; }
      try {
        const j = JSON.parse(txt);
        if (n.endsWith('.bak') && j && typeof j === 'object' && !Array.isArray(j)) { if (CK_KEYS.some(k => k in j)) { for (const k of CK_KEYS) delete j[k]; await fsp.writeFile(f, JSON.stringify(j, null, 2)); } continue; }
      } catch {}
      await fsp.unlink(f).catch(() => {});
    }
  }).catch(() => {});
  return cfgIO;
}
// The point feed is rebuilt from score changes, so persist it (and the last-seen points) per week:
// a restart keeps the Big Plays ticker and point updates instead of starting empty, and points
// scored while the app was closed still show up as one quiet catch-up update on the next tick.
// feedReadAt: read time of the fantasy scores the feed last compared against; feedFirst: no comparison yet since feedRestore;
// feedCatchup: the latest comparison was a catch-up (a gap in the readings), so nothing in it is announced.
let feedWeek = null, feedSaved = 0, feedPrimed = true, feedIO = Promise.resolve(), feedReadAt = null, feedFirst = false, feedCatchup = false; const FEED_MAX = 500;   // league-wide point updates kept (newest first)
function feedRestore(week) {
  feed.length = 0; for (const k in lastAct) delete lastAct[k];
  try {
    const j = JSON.parse(fs.readFileSync(ud('feed.json'), 'utf8'));
    if (j && j.week === week && j.league === cfg.leagueId && j.season === cfg.season) { feed.push(...(Array.isArray(j.feed) ? j.feed : []).filter(x => x && typeof x === 'object').slice(0, FEED_MAX)); Object.assign(lastAct, j.lastAct && typeof j.lastAct === 'object' ? j.lastAct : {}); }
  } catch {}
  feedWeek = week; feedFirst = true; feedReadAt = null;
}
// ---------- persistence (RL-04) ----------
// Every file the app rewrites goes through atomicWrite: the new content to <file>.tmp, then a rename over the file, so a crash or a power
// cut mid-write leaves the old file or the new one, never half of one. bak: the previous file is first renamed to <file>.bak (one copy kept).
async function atomicWrite(f, body, bak) {
  const tmp = f + '.tmp';
  await fsp.writeFile(tmp, body);
  if (bak) await fsp.rename(f, f + '.bak').catch(() => {});
  await fsp.rename(tmp, f);
}
// ---------- who was closer: market vs ESPN vs actual (acclog.js), accuracy.json ----------
// A season of readings is not to be lost: accuracy.json is written atomically with one .bak; a file that does not parse is renamed to
// accuracy.json.bad (and logged) and the .bak is read instead, or, when that does not parse either, the store starts empty: an empty store
// never overwrites a record that could still be repaired by hand.
let accS = null, accTimer = null, accIO = Promise.resolve(), accSum = null, accSumKey = '';
function accStore() {
  if (accS) return accS;
  const f = ud('accuracy.json');
  for (const n of [f, f + '.bak']) {
    try {
      accS = ACC.clean(JSON.parse(fs.readFileSync(n, 'utf8')));
      if (n !== f) { try { fs.renameSync(f, f + '.bad'); } catch {} LOG('accuracy.json unreadable: kept as accuracy.json.bad, read from accuracy.json.bak'); }   // the next save must not turn the bad file into the .bak
      return accS;
    }
    catch (e) { if (n === f && e && e.code === 'ENOENT') break; }
  }
  if (fs.existsSync(f)) { try { fs.renameSync(f, f + '.bad'); LOG('accuracy.json unreadable: kept as accuracy.json.bad, starting a new record'); } catch {} }
  return (accS = ACC.empty());
}
// Readings change with every price move before kickoff: at most one write every 30 s, off the tick.
function accSave() {
  accSum = null;
  if (accTimer) return;
  accTimer = setTimeout(() => { accTimer = null; const body = JSON.stringify(accS); accIO = accIO.then(() => atomicWrite(ud('accuracy.json'), body, true)).catch(() => {}); }, 30000);
  if (accTimer.unref) accTimer.unref();
}
function accScore(ctx) {
  const key = ctx.season + '|' + ctx.leagueId;
  if (!accSum || accSumKey !== key) { accSum = ACC.score(accStore(), ctx); accSumKey = key; }
  return accSum;
}

// feed.json: atomic, and only when its content changed since the last write (RL-05: an idle week rewrote the same bytes every 10 s).
let feedBody = '';
function feedSave() {
  const body = JSON.stringify({ week: feedWeek, league: cfg.leagueId, season: cfg.season, feed, lastAct });
  if (body === feedBody) return;
  feedBody = body;
  feedIO = feedIO.then(() => atomicWrite(ud('feed.json'), body)).catch(() => {});
}

const phi = require('./mathutil').Phi;   // the shared helper (FT-17)
const short = n => { const p = String(n).split(' '); return p.length > 1 && !/D\/ST/.test(n) ? p[0][0] + '. ' + p.slice(1).join(' ') : n; };
const num = v => (v == null || v === '' ? null : Number(v));

const getJSON = net.getJSON;

// Watchdog limits: a hung cookie read or loop run is given up after cookieMs / its loop limit, and a snapshot build never holds `busy` past busyMs.
// Every request already has its own timeout, so a loop's limit only has to catch a promise that never settles: it is sized above the
// longest legitimate run of that loop (requests in sequence x (2 attempts x timeout + retry pause)), so a slow run is never abandoned
// and restarted on top of itself. loopMs is the default for a loop without its own limit.
// The ESPN loops first wait for the cookie read (up to cookieMs), so their limits include it (RL-08).
const WD = { cookieMs: 15000, loopMs: 15000, busyMs: 30000, loops: { nfl: 30000, kalshi: 22000, meta: 40000 + 15000, score: 60000 + 15000, fa: 200000 } };
const T_NFL = 6000, T_KAL = 7000, T_META = 8000, T_SCORE = 7000;   // per-attempt timeouts of the loop requests
const within = (p, ms, what) => { let t; return Promise.race([p, new Promise((_, rej) => { t = setTimeout(() => rej(Object.assign(new Error(what + ' timed out'), { wd: true })), ms); })]).finally(() => clearTimeout(t)); };
// The cookie jar is read once and kept until a cookie of the ESPN session changes (cookies 'changed' event), the sign-in window closes
// or the user signs out (ckDirty), with a re-read every CK_MAX_MS as a backstop: not 3 to 4 cross-process reads a second.
const CK_MAX_MS = 60000;
let ckAt = 0, ckGen = 0, ckBusy = null;
const ckDirty = () => { ckAt = 0; ckGen++; };
async function espnCookies() {
  if (ckAt && Date.now() - ckAt < CK_MAX_MS) return lastCk;
  if (!ckBusy) {
    const gen = ckGen;
    ckBusy = (async () => {
      try {
        const all = await within(session.fromPartition(PART).cookies.get({}), WD.cookieMs, 'cookie read');
        const pick = n => all.filter(c => c.name === n && G.espnCookieDomain(c.domain)).map(c => c.value)[0];
        lastCk = { s2: pick('espn_s2') || cfg.espn_s2, swid: pick('SWID') || cfg.swid };
        if (gen === ckGen) ckAt = Date.now();   // a change during the read: this value may be the old one, read again next time
      } catch {}
    })().finally(() => { ckBusy = null; });
  }
  await ckBusy;
  return lastCk;
}

// ---------- NFL scoreboard ----------
const team = x => ({ id: x.team.id, ab: x.team.abbreviation, name: x.team.shortDisplayName || x.team.name, loc: x.team.location, color: G.hexColor(x.team.color, '#444444'), alt: G.hexColor(x.team.alternateColor, '#888888'), logo: x.team.logo, score: Number(x.score || 0), rec: (x.records && x.records[0] && x.records[0].summary) || '', ls: (x.linescores || []).map(l => l.value) });
// ESPN serves the same public NFL data from two hosts. Its CDN sometimes refuses one of them outright (403 "Access Denied", nothing to
// do with the fantasy sign-in), so on a 403 try the other host and stay on whichever one answered. The same when the host stops
// answering (RL-03): once NFL_DOWN_AFTER calls in a row could not connect or timed out, the failing call tries the other host once (one
// attempt, no retry: at most one extra request per call while both are down). nflDown counts those calls on the current host.
const NFL_HOSTS = ['site.api.espn.com', 'site.web.api.espn.com'], NFL_DOWN_AFTER = 2;
let nflHost = 0, nflDown = 0;
async function nflJSON(path, ms, prio) {
  const url = i => `https://${NFL_HOSTS[i]}/apis/site/v2/sports/football/nfl/${path}`;
  const used = nflHost;
  try { const d = await getJSON(url(used), {}, ms, prio); if (nflHost === used) nflDown = 0; return d; }
  catch (e) {
    const down = !!(e && (e.net || e.timeout));
    if (down && nflHost === used) nflDown++;
    if (!e || !(e.status === 403 || (down && nflDown >= NFL_DOWN_AFTER))) throw e;
    const alt = (used + 1) % NFL_HOSTS.length;   // the other host than the one that just refused (a slower caller must not go back to it)
    let d;
    try { d = await getJSON(url(alt), {}, ms, prio, down ? { retry: false } : null); }
    catch (e2) { if (down) throw e; throw e2; }   // both hosts down: report the first host's failure
    if (nflHost !== alt) LOG('nfl', NFL_HOSTS[used], down ? `not answering (${errCode(e)}), now using` : 'returned 403, now using', NFL_HOSTS[alt]);
    nflHost = alt; nflDown = 0;
    return d;
  }
}
async function loadNFL() {
  // the week switcher: the scoreboard of the week looked at (fantasy weeks 1 to 18 are the NFL's regular-season weeks)
  const d = await nflJSON(stCache && stCache.ahead ? `scoreboard?seasontype=2&week=${stCache.v.scoringPeriodId}` : 'scoreboard', T_NFL, 1);
  return (d.events || []).map(e => {
    const c = e.competitions[0], st = e.status || c.status, s = c.situation || {};
    const h = c.competitors.find(x => x.homeAway === 'home'), a = c.competitors.find(x => x.homeAway === 'away');
    const prob = s.lastPlay && s.lastPlay.probability;
    return {
      id: e.id, date: e.date, wk: (e.week && e.week.number) || (d.week && d.week.number) || null, stype: (e.season && e.season.type) || (d.season && d.season.type) || null, state: st.type.state, detail: st.type.shortDetail, period: st.period, clock: st.displayClock, clockSec: st.clock,
      half: st.type.name === 'STATUS_HALFTIME', stName: st.type.name, stDesc: st.type.description, home: team(h), away: team(a),
      sit: { dd: s.downDistanceText || '', sdd: s.shortDownDistanceText || '', poss: s.possession || null, possText: s.possessionText || '', down: s.down, dist: s.distance, red: !!s.isRedZone, last: (s.lastPlay && s.lastPlay.text) || '', driveStart: (s.lastPlay && s.lastPlay.drive && s.lastPlay.drive.start && s.lastPlay.drive.start.text) || '', driveDesc: (s.lastPlay && s.lastPlay.drive && s.lastPlay.drive.description) || '' },
      espnHomeWP: prob ? prob.homeWinPercentage : null,
      tv: ((c.broadcasts || [])[0] || {}).names ? c.broadcasts[0].names[0] : '',
      neutral: !!c.neutralSite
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
  // floor of a few seconds (an untimed down can still come): the spread of what is left shrinks with this (liveproj.playerSd), so the
  // win chance runs on to 0 or 1 with the clock instead of jumping at the whistle (AS-02)
  return Math.max(0.002, ((4 - p) * 900 + cs) / 3600);
}

// The game clock of a game in progress as the feed shows it ("Q2 4:12", "OT 3:05", "Half"); null when the game is not in progress.
function gameClock(g) {
  if (!g || g.state !== 'in') return null;
  if (g.half || /half/i.test(g.detail || '')) return 'Half';
  const p = g.period || 1;
  return `${p > 4 ? 'OT' : 'Q' + p}${g.clock ? ' ' + g.clock : ''}`;
}

// ---------- Kalshi ----------
// The game list: one host (the unverified second host of 1.1 to 1.2 never rescued a run in 16 days of logs and was removed, RL-07).
// SH-17: more than one page of open game events (limit=100) follows Kalshi's cursor, at most KAL_PAGES pages. A later page is one attempt
// (no retry) and is asked only while the run is inside KAL_BUDGET_MS, so a slow link cannot push the run past its watchdog (RL-08); a later
// page that fails keeps the events already read (the games on it lose their prices until the next run, as before).
async function loadKalshi() {
  const q = 'https://api.elections.kalshi.com/trade-api/v2/events?series_ticker=KXNFLGAME&status=open&with_nested_markets=true&limit=100';
  const t0 = Date.now(), d = await getJSON(q, {}, T_KAL, 1);
  let ev = d.events || [], cur = d.cursor;
  for (let i = 1; cur && i < KAL_PAGES && Date.now() - t0 + T_KAL < KAL_BUDGET_MS; i++) {
    try { const n = await getJSON(`${q}&cursor=${encodeURIComponent(cur)}`, {}, T_KAL, 1, { retry: false }); ev = ev.concat((n && n.events) || []); cur = n && n.cursor; }
    catch (e) { LOGK('kalpage', 'kalshi game list: page', i + 1, 'failed', '(' + errCode(e) + ')'); break; }
  }
  return ev;
}
const KAL_PAGES = 4, KAL_BUDGET_MS = 18000;   // under WD.loops.kalshi
// Pure market logic (pricing rule, event matching, props, Polymarket parsing) lives in mktprice.js; see its MARKET CONTRACT.
const { kalshiFor, norm, PROP_SERIES, pickProps } = MPR;

// ---------- Kalshi spread / total ladders -> market line + implied final score ----------
// Each strike is a yes/no market ("CLE wins by over 7.5", "Over 41.5 points"); the 50% crossing of the ladder is the market's median.
const lineCache = {}, lineQueued = {};
let lineQ = Promise.resolve();
async function linesForGame(suffix, awayK, homeK) {
  const ev = async ser => {
    const d = await getJSON(`https://api.elections.kalshi.com/trade-api/v2/events/${ser}-${suffix}?with_nested_markets=true`, {}, 10000);
    return (d.event && d.event.markets && d.event.markets.length) ? d.event.markets : (d.markets || []);
  };
  let failed = 0, last = null;
  const soft = e => { if (e.status === 429) throw e; failed++; last = e; return []; };
  const s = await ev('KXNFLSPREAD').catch(soft);
  await new Promise(r => setTimeout(r, 150));
  const t = await ev('KXNFLTOTAL').catch(soft);
  if (failed === 2) throw last;   // both reads failed: keep the last good ladders (with their real age) instead of wiping them
  return MPR.linesFromEvents(s, t, awayK, homeK, Date.now());
}
let lineBackoff = 0;
// lineCache entry: { t: when the ladders were read (kept when a refresh fails, so asOf never lies), tried: last attempt, v }
function linesCached(g) {
  const k = g.kalshi; if (!k || !k.suffix || g.state === 'post') return null;
  const c = lineCache[k.suffix], ttl = g.state === 'in' ? 30000 : 300000;
  if ((!c || Date.now() - c.tried > ttl) && !lineQueued[k.suffix] && Date.now() > lineBackoff) {
    lineQueued[k.suffix] = 1;
    lineQ = lineQ.then(() => linesForGame(k.suffix, MPR.kc(g.away.ab), MPR.kc(g.home.ab)))
      .then(v => { lineCache[k.suffix] = { t: Date.now(), tried: Date.now(), v }; })
      .catch(e => { if (e && e.status === 429) lineBackoff = Date.now() + 60000; lineCache[k.suffix] = { t: c ? c.t : 0, tried: Date.now(), v: c ? c.v : null }; })
      .then(() => new Promise(r => setTimeout(r, 200)))
      .finally(() => { delete lineQueued[k.suffix]; });
  }
  return c ? MPR.applyScore(c.v, g) : null;
}

// ---------- Polymarket ----------
// pmCache entry: { t: when the value was read (kept when a refresh fails, so its age never lies), tried: last attempt, retryAt, v }
async function pmFor(g) {
  const key = g.id;
  const c = pmCache[key], now = Date.now();
  if (c && now - c.tried < 45000) return c.v;
  // The slug date is the Eastern game day, or the UTC day for late kickoffs; the Kalshi team code (JAC, WAS) is tried first.
  const et = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date(g.date)), utc = new Date(g.date).toISOString().slice(0, 10);
  const days = [...new Set([et, utc])];
  const pairs = [...new Set([[MPR.kc(g.away.ab), MPR.kc(g.home.ab)], [g.away.ab, g.home.ab]].map(p => p.join('|')))].map(s => s.split('|'));
  const kl = g.kalshi && lineCache[g.kalshi.suffix] && lineCache[g.kalshi.suffix].v;
  let v = null, failed = null;
  search: for (const [a, h] of pairs) for (const day of days) {
    try {
      const d = await getJSON(`https://gamma-api.polymarket.com/events?slug=nfl-${a.toLowerCase()}-${h.toLowerCase()}-${day}`, {}, 8000);
      const ev = Array.isArray(d) ? d[0] : null;
      if (!ev) continue;
      v = MPR.pmGame(ev, g, kl);   // null when the outcomes cannot be matched to the two teams: better no line than swapped sides
      failed = null;
      break search;
    } catch (e) { failed = e; if (e && e.backoff) break search; }
  }
  if (failed) {   // a request failed and nothing was found: keep the previous value with its own time, retry after the cooldown
    pmCache[key] = { t: c ? c.t : 0, tried: Date.now(), retryAt: Date.now() + ((failed && failed.retryInMs) || 0), v: c ? c.v : null };
    return pmCache[key].v;
  }
  pmCache[key] = { t: Date.now(), tried: Date.now(), retryAt: 0, v };
  return v;
}

// ---------- Kalshi player props ----------
// propCache entry: { t: oldest series time (what the age shown is based on), tried: last attempt, retryAt: no retry before this (cooldown),
// series: { [ser]: { t, rows } } the last good rows of each series, v: all rows flat, each with asOf = its series time }.
// A series is replaced only when its own request succeeded: a 429 or any failure never wipes or shrinks good data.
// miss: { [ser]: not asked again before this time }: a series Kalshi answers 404 for is not listed yet (most of them, days before a game);
// it is asked again after PROP_MISS_MS, PROP_MISS_NEAR_MS within 3 hours of kickoff (RL-01). Kept in the entry, so evicted with it.
const propCache = {}, PROP_MISS_MS = 900000, PROP_MISS_NEAR_MS = 120000, H3 = 3 * 3600000;
async function propsForGame(suffix, ttl = 60000, kickMs = null) {
  const c = propCache[suffix];
  if (c && Date.now() - (c.tried == null ? c.t : c.tried) < ttl) return c.v;
  const series = { ...(c && c.series) }, miss = { ...(c && c.miss) };
  let cool = 0;
  for (const [ser, label] of PROP_SERIES) {
    if (miss[ser] > Date.now()) continue;
    delete miss[ser];
    try {
      const d = await getJSON(`https://api.elections.kalshi.com/trade-api/v2/events/${ser}-${suffix}?with_nested_markets=true`, {}, 10000);
      const ms = (d.event && d.event.markets && d.event.markets.length) ? d.event.markets : (d.markets || []);
      const rows = [];
      for (const m of ms) { const row = MPR.propRow(m, ser, label); if (row) rows.push(row); }
      series[ser] = { t: Date.now(), rows };
    } catch (e) {
      if (e && (e.status === 429 || e.status === 503 || e.backoff)) { cool = (e.retryInMs || 60000); break; }
      if (e && e.status === 404) miss[ser] = Date.now() + (kickMs > 0 && kickMs - Date.now() < H3 ? PROP_MISS_NEAR_MS : PROP_MISS_MS);
    }
    await new Promise(r => setTimeout(r, 120));
  }
  const have = Object.values(series), now = Date.now();
  const v = have.length || !c ? have.flatMap(x => x.rows.map(r => ({ ...r, asOf: x.t }))) : c.v;   // an entry without series (never fetched by this code) keeps its rows
  propCache[suffix] = { t: have.length ? Math.min(...have.map(x => x.t)) : (c ? c.t : 0), tried: now, retryAt: cool ? now + cool : 0, series, miss, v };
  return v;
}

// ---------- Kalshi prop prices at kickoff (the baseline of a live prop's change) ----------
// kickC[suffix] = { map: { [ticker]: { bid, ask, last } | null }, busy, retryAt, t }. A kickoff price never changes, so a ticker is asked for
// once (null = Kalshi had no book for it in the two hours before kickoff): one batch request of up to 50 tickers, minute candles of the
// two hours before kickoff, started from the tick and never awaited. Asked only for the rungs of rostered players, from two minutes after kickoff.
const kickC = {};
function kickBaseCached(suffix, kickMs, tickers) {
  const now = Date.now(), c = kickC[suffix] || (kickC[suffix] = { map: {}, busy: false, retryAt: 0, t: now });
  c.t = now;
  if (c.busy || now < c.retryAt || !(kickMs > 0) || now < kickMs + 120000) return c.map;
  const want = [...new Set(tickers)].filter(t => !(t in c.map) && G.okTicker(t)).slice(0, 50);
  if (!want.length) return c.map;
  c.busy = true;
  const k = Math.floor(kickMs / 1000);
  getJSON(`https://api.elections.kalshi.com/trade-api/v2/markets/candlesticks?market_tickers=${want.join(',')}&start_ts=${k - 7200}&end_ts=${k}&period_interval=1`, {}, 12000)
    .then(d => { if (!d || !Array.isArray(d.markets)) throw new Error('no markets'); const got = MPR.kickBase(d, kickMs); for (const t of want) c.map[t] = got[t] || null; })
    .catch(e => { c.retryAt = Date.now() + ((e && e.retryInMs) || 60000); })
    .finally(() => { c.busy = false; });
  return c.map;
}

// ---------- Polymarket player props ----------
// Props sit in a separate event: <game slug>-player-props. Books are thin, so we only keep markets with a real, tight two-sided
// quote (bid > 0, spread <= 10c): anytime TD (v), and the yards / catches / passing-TD / 2+ TD lines (lines), which join the Kalshi
// ladder of the same stat as extra rungs (mktproj.js weighs a rung by how tight its quote is).
const pmPropCache = {}, pmPropBusy = {};
async function pmPropsFor(slug) {
  const d = await getJSON(`https://gamma-api.polymarket.com/events?slug=${encodeURIComponent(slug + '-player-props')}`, {}, 8000);
  const ev = Array.isArray(d) ? d[0] : null, out = MPR.pmTdFrom(ev);
  pmPropCache[slug] = { t: Date.now(), tried: Date.now(), retryAt: 0, v: out, lines: MPR.pmLinesFrom(ev) };   // lines: yards, catches, passing TDs, 2+ TDs
  return out;
}
// A failed refresh keeps the previous quotes and their own time (t); `tried` and retryAt only pace the next attempt.
function pmPropsCached(slug, live) {
  const c = pmPropCache[slug], now = Date.now();
  if ((!c || now - (c.tried || c.t) > (live ? 20000 : 90000)) && now >= (c ? c.retryAt || 0 : 0) && !pmPropBusy[slug]) {
    pmPropBusy[slug] = 1;
    pmPropsFor(slug).catch(e => { const k = pmPropCache[slug]; pmPropCache[slug] = { t: k ? k.t : 0, tried: Date.now(), retryAt: Date.now() + ((e && e.retryInMs) || 0), v: k ? k.v : null, lines: k ? k.lines : null }; }).finally(() => { delete pmPropBusy[slug]; });
  }
  return c ? c.v : null;
}

// ---------- background (non-blocking) caches ----------
const pmBusy = {};
function pmCached(g) {
  const c = pmCache[g.id];
  if ((!c || Date.now() - c.tried > 45000) && Date.now() >= (c ? c.retryAt || 0 : 0) && !pmBusy[g.id]) { pmBusy[g.id] = 1; pmFor(g).catch(() => {}).finally(() => { delete pmBusy[g.id]; }); }
  return c && c.v ? { ...c.v, asOf: c.t } : null;   // asOf: when this value was read (a failed refresh keeps the value and its time)
}
let propQ = Promise.resolve();
const propQueued = {};
// Props for games in progress refresh every 15 s so live market projections track in-game prices; before kickoff the pace follows the
// time to kickoff (propTtl, RL-01): every 60 s within 3 hours, 5 minutes within 24 hours, 15 minutes beyond (7 Kalshi calls per game,
// queued serially to stay clear of 429s). Without a known kickoff, 60 s as before.
// slow: a game nobody in the focused matchup plays in (free agents only) refreshes every 5 minutes before kickoff (or the slower pace
// above), every minute once live.
function propTtl(live, slow, kickMs, now = Date.now()) {
  if (live) return slow ? 60000 : 15000;
  const left = kickMs > 0 ? kickMs - now : 0;
  const ramp = left > 24 * 3600000 ? 900000 : left > H3 ? 300000 : 60000;
  return Math.max(slow ? 300000 : 60000, ramp);
}
function propsCached(suffix, live, slow, kickMs) {
  const c = propCache[suffix], ttl = propTtl(live, slow, kickMs);
  if ((!c || (Date.now() - (c.tried == null ? c.t : c.tried) > ttl && Date.now() >= (c.retryAt || 0))) && !propQueued[suffix]) {
    propQueued[suffix] = 1;
    propQ = propQ.then(() => propsForGame(suffix, ttl, kickMs)).catch(() => {}).finally(() => { delete propQueued[suffix]; });
  }
  return c ? c.v : null;
}

// ---------- live box scores ----------
const boxCache = {}, boxBusy = {}, driveCache = {}, drivesCache = {}, drivesAt = {};   // drivesAt: when each game's drive list was last read
const statsCache = {};   // game stats tabs (gamestats.js), from the same summary; the last good reading is kept when a later one fails or is empty
async function boxFor(g) {
  const c = boxCache[g.id];
  const ttl = g.state === 'post' ? 600000 : 9000;
  if (c && Date.now() - c.t < ttl) return c.v;
  const out = {};
  try {
    const d = await nflJSON(`summary?event=${g.id}`, 10000);
    try {
      const dv = d.drives || {};
      const all = [...(dv.previous || [])];
      if (dv.current && !all.some(x => x.id === dv.current.id)) all.push(dv.current);
      // drives.js puts every spot in the field frame (GC-01: ESPN measures some from the team that has the ball after the play)
      const list = all.map(dr => DRV.conv(dr, g));
      const cur = dv.current ? DRV.conv(dv.current, g) : list[list.length - 1];
      if (cur) driveCache[g.id] = { ...cur, plays: cur.plays.slice(-18), live: !!dv.current && !cur.result };
      // the last good list is kept when a later reading has none (GC-06: a final game keeps its drives)
      if (list.length || !drivesCache[g.id]) { drivesCache[g.id] = list; drivesAt[g.id] = Date.now(); }
    } catch {}
    { const gs = GST.parse(d, g); if (gs && (!GST.empty(gs) || !statsCache[g.id])) statsCache[g.id] = gs; }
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
    team: a.team && a.team.displayName, teamAb: a.team && a.team.abbreviation, teamLogo: a.team && a.team.logos && a.team.logos[0] && a.team.logos[0].href, color: G.hexColor(a.team && a.team.color),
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
  const d = await getJSON(`https://api.elections.kalshi.com/trade-api/v2/live_data/${ms.type || 'football_game'}/milestone/${ms.id}`, {}, 8000, 0.5);   // ahead of props and ladders in Kalshi's low-priority lane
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
// ESPN's projection for every week still to come, per rostered player, in the league's scoring ({ playerId: { week: points } }): the
// season simulation scores each remaining week from that week's own projection. One kona_player_info request for the rostered ids,
// kept 10 minutes per league, season and week; a failure keeps the last reading (or none: the simulation then falls back to the
// rest-of-season figure per game) and never stops the simulation.
let weeklyC = null;
async function weeklyProj(B, d) {
  const sp = d && d.scoringPeriodId, ids = [...new Set(((d && d.teams) || []).flatMap(t => ((t.roster && t.roster.entries) || []).map(e => e.playerPoolEntry && e.playerPoolEntry.player && e.playerPoolEntry.player.id)).filter(Number.isInteger))].sort((a, b) => a - b);
  const key = `${cfg.leagueId}|${cfg.season}|${sp}|${ids.join(',')}`;
  if (!ids.length || !lastH) return null;
  if (weeklyC && weeklyC.key === key && Date.now() - weeklyC.t < 600000) return weeklyC.v;
  try {
    // The stats are asked for by id (SIM.weeklyFilter). With `filterIds` alone a real league answers with this week's entries only (the
    // public league-defaults endpoint sends every week, which is how this went unnoticed): every week to come then fell back to the
    // one rest-of-season figure per game and the bracket showed the same score in every round.
    const r = await getJSON(`${B}?scoringPeriodId=${sp}&view=kona_player_info`, { ...lastH, 'x-fantasy-filter': JSON.stringify(SIM.weeklyFilter(ids, cfg.season, sp)) }, 20000);
    const v = SIM.weeklyParse(r, cfg.season, sp);
    LOG(`weekly projections: ${Object.keys(v).length} of ${ids.length} players, ${Object.values(v).filter(m => Object.keys(m).some(w => Number(w) > sp)).length} with a week after ${sp}`);
    weeklyC = { key, t: Date.now(), v };
    return v;
  } catch (e) {
    if (Date.now() - (failLogged.weekly || 0) >= 600000) { failLogged.weekly = Date.now(); LOG('weekly projections err', e && e.message); }
    return weeklyC && weeklyC.key === key ? weeklyC.v : null;
  }
}
// This week's matchups as the season simulation sees them (DIS.simSides): every league starter who has not kicked off counts with the
// market-implied projection (Kalshi props, league scoring) when it passes the gate of the disagreement flags, else ESPN's. Runs when a
// simulation is launched (every 2 minutes), from cached props only: games outside the focused matchup are polled on the slow schedule
// (every 5 minutes before kickoff). The projections are memoised on their inputs (MP.projectFull).
function simMarket(ms, nfl, kal) {
  try {
    const byAb = {}; for (const g of nfl || []) { byAb[g.home.ab] = g; byAb[g.away.ab] = g; }
    const memo = {};
    return DIS.simSides(ms, p => {
      const g = p.g.gid ? byAb[p.g.ab] : schedGame(p.g, kal, memo), v = g && g.kalshi && propsCached(g.kalshi.suffix, false, true, kickOf(g));
      const it = v ? pickProps(v, p) : [];
      if (!it.length) return null;
      return MP.projectFull(it, { w: scoreW, slot: p.slot, pos: p.pos, act: p.act, proj: p.proj, frac: p.g.frac, a: sxById[p.id] && sxById[p.id].a, pr: sxById[p.id] && sxById[p.id].pr }).r;
    });
  } catch (e) { LOG('sim market err', e && e.stack); return ms; }
}
async function seasonSim(liveMs) {
  if (!lastH) return null;
  // no NFL schedule (the pro-schedule fetch failed): every week would look like a bye, so keep the previous result and flag it (with none yet, simulate() returns a flagged stub)
  if (!SIM.hasSchedule(proMap) && seasonCache) return { ...seasonCache, degraded: 'no NFL schedule' };
  const B = `https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/seasons/${cfg.season}/segments/0/leagues/${cfg.leagueId}`;
  const d = await getJSON(`${B}?view=mMatchup&view=mSettings&view=mRoster&view=mTeam&view=mStatus`, lastH, 20000);
  const P = SIM.capPeriod(d);   // AL-01: the same effective week as the rest of the app
  const dd = P.over ? { ...d, scoringPeriodId: P.sp, status: { ...d.status, currentMatchupPeriod: P.mp } } : d;
  return SIM.simulate({ d: dd, liveMs, proMap, log: LOG, weekly: await weeklyProj(B, dd) });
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
  const rows = SIM.logRows({ stats, season: cfg.season, proId, proMap, sp: proSp || (stCache && stCache.v.scoringPeriodId), pos: POS[p.defaultPositionId], scoringItems: stCache && stCache.v.settings && stCache.v.settings.scoringSettings && stCache.v.settings.scoringSettings.scoringItems });
  const seasonTot = stats.find(x => x.seasonId === Number(cfg.season) && x.scoringPeriodId === 0 && x.statSourceId === 0 && x.statSplitTypeId === 0);
  const v = { rows, pos: POS[p.defaultPositionId] || '', total: seasonTot ? seasonTot.appliedTotal : rows.reduce((s, r) => s + (r.fpts || 0), 0), avg: seasonTot ? seasonTot.appliedAverage : null, owned: p.ownership ? p.ownership.percentOwned : null };
  // expected points per week (ep.js): row.xp expected and row.xa actual from the same stats, and the summary for the page
  const epP = epOn() && v.pos ? EP.find(epS, { full: p.fullName, pos: v.pos, ab: (proMap && proMap[proId] && proMap[proId].ab) || PRO[proId] || '' }) : null;
  if (epP) {
    const w = epW(v.pos), by = {};
    for (const r of EP.weeks(epP, w)) by[r.wk] = r;
    for (const r of rows) if (by[r.wk]) { r.xp = by[r.wk].exp; r.xa = by[r.wk].act; }
    v.ep = EP.summary(epP, w, epS.thru);
  }
  logCache[id] = { t: Date.now(), v };
  return v;
}
const mhCache = {};
async function marketCandles(ticker) {
  if (!G.okTicker(ticker)) return [];   // the ticker goes into the request path: only a well-formed Kalshi ticker is ever fetched or cached
  if (!mhCache[ticker] && Object.keys(mhCache).length >= CACHE_MAX_N) sweepCaches();
  const c = mhCache[ticker];
  if (c && Date.now() - c.t < 30000) return c.v;
  const series = String(ticker).split('-')[0];
  const now = Math.floor(Date.now() / 1000);
  let v = [];
  for (const [span, per] of [[8 * 3600, 1], [3 * 86400, 60]]) {
    try {
      const d = await getJSON(`https://api.elections.kalshi.com/trade-api/v2/series/${series}/markets/${ticker}/candlesticks?start_ts=${now - span}&end_ts=${now}&period_interval=${per}`, {}, 12000);
      v = (d.candlesticks || []).map(MPR.candle).filter(Boolean);
      if (v.length) v[0][7] = { kind: 'first', ts: v[0][0], p: v[0][1], window: span <= 8 * 3600 ? '8h' : '3d' };   // what a chart's change is measured against
      if (v.length > 3) break;
    } catch {}
  }
  mhCache[ticker] = { t: Date.now(), v };
  return v;
}

// ---------- market history (for chart) ----------
// Two readings per venue and side, both from the venue's own price history (so the chart covers the life of the market, not only the
// time this app has been open): "fine" = minute by minute over the last hours (refreshed every 90 s), "long" = hourly since the market
// opened (refreshed every 15 min). MPR.joinHist makes one line of them. A reading that fails keeps its last good value.
//   Kalshi: candlesticks, period 1 or 60 minutes, at most 5000 candles per request (90 days of hours is 2160).
//   Polymarket: data-api v2 prices-history (the CLOB endpoint was retired, HTTP 410): token_id, start/end (epoch s, at most 15 days
//   apart) or interval=max, bucket_seconds.
const histCache = {}, HIST_FINE_MS = 90000, HIST_LONG_MS = 900000, HIST_LONG_S = 90 * 86400;
const kalHistUrl = (t, start, now, per) => `https://api.elections.kalshi.com/trade-api/v2/series/KXNFLGAME/markets/${t}/candlesticks?start_ts=${start}&end_ts=${now}&period_interval=${per}`;
const pmHistUrl = (tok, q) => `https://data-api.polymarket.com/v2/prices-history?token_id=${encodeURIComponent(tok)}&${q}`;
async function histTier(g, prev, kUrl, pUrl) {
  const v = { kalshi: { away: [], home: [] }, pm: { away: [], home: [] } };
  const k = g.kalshi, pm = g.pm, jobs = [];
  for (const side of ['away', 'home']) {
    const t = k && k[side] && k[side].ticker, tok = pm && (side === 'away' ? pm.tokAway : pm.tokHome);
    if (prev) { v.kalshi[side] = prev.kalshi[side]; v.pm[side] = prev.pm[side]; }
    if (t && G.okTicker(t)) jobs.push(getJSON(kUrl(t), {}, 12000).then(d => { v.kalshi[side] = (d.candlesticks || []).map(MPR.candle).filter(Boolean).map(x => [x[0], x[1]]); }).catch(() => {}));
    if (tok && /^\d{1,90}$/.test(String(tok))) jobs.push(getJSON(pUrl(tok), {}, 12000).then(d => { v.pm[side] = MPR.pmHist(d); }).catch(() => {}));
  }
  await Promise.all(jobs);
  return v;
}
async function marketHistory(g) {
  const key = g.id, c = histCache[key] || (histCache[key] = { t: 0, v: null, fine: null, long: null, lt: 0 });
  if (c.v && Date.now() - c.t < HIST_FINE_MS) return c.v;
  if (c.busy) return c.busy;
  c.busy = (async () => {
    const now = Math.floor(Date.now() / 1000), kick = Math.floor(new Date(g.date).getTime() / 1000);
    const k0 = isFinite(kick) ? kick : now;
    const start = Math.max(now - 10 * 3600, Math.min(k0 - 2 * 3600, now - 6 * 3600));
    const wantLong = !c.long || Date.now() - c.lt >= HIST_LONG_MS;
    const [fine, long] = await Promise.all([
      histTier(g, c.fine, t => kalHistUrl(t, start, now, 1), tok => pmHistUrl(tok, `start=${start}&end=${now}&bucket_seconds=60`)),
      wantLong ? histTier(g, c.long, t => kalHistUrl(t, now - HIST_LONG_S, now, 60), tok => pmHistUrl(tok, 'interval=max&bucket_seconds=3600')) : c.long]);
    if (wantLong) c.lt = Date.now();
    c.fine = fine; c.long = long;
    const v = { kalshi: {}, pm: {} };
    for (const src of ['kalshi', 'pm']) for (const side of ['away', 'home']) v[src][side] = MPR.joinHist(long[src][side], fine[src][side]);
    c.v = v; c.t = Date.now();
    return v;
  })().finally(() => { delete c.busy; });
  return c.busy;
}

// ---------- ESPN Fantasy ----------
// Network half: runs in the background loops, never in the tick. Results land in stCache / proMap / scoreC.
const espnHeaders = ck => ({ Cookie: `espn_s2=${ck.s2}; SWID=${ck.swid}`, 'x-fantasy-source': 'kona', 'x-fantasy-platform': 'kona-PROD' });
const espnBase = () => `https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/seasons/${cfg.season}`;
const incomplete = () => Object.assign(new Error('ESPN returned incomplete data'), { incomplete: true });
// The league as every reader sees it (stCache.v): ESPN's own week (`real`), or with the week switcher on the week after it, the same
// way capPeriod moves a finished season back to its last week. `next` is the week the switcher can offer (null: none), `ahead` says the
// league is being looked at a week ahead: the scores, the free agents and the NFL scoreboard are then asked for that week.
function weekView(c) {
  const nx = c.over ? null : SIM.viewPeriod(c.real, c.real.scoringPeriodId + 1);
  const p = viewWeek != null && nx && nx.sp === viewWeek ? nx : null;
  if (!p) viewWeek = null;
  c.next = nx ? nx.sp : null; c.ahead = !!p;
  c.v = p ? { ...c.real, scoringPeriodId: p.sp, status: { ...c.real.status, currentMatchupPeriod: p.mp } } : c.real;
  return c;
}
async function fetchFantasyMeta(ck) {
  const ep = epoch, H = espnHeaders(ck), G = espnBase(), B = `${G}/segments/0/leagues/${cfg.leagueId}`;
  const v = await getJSON(`${B}?view=mStatus&view=mSettings&view=mTeam`, H, T_META, 1);
  if (ep !== epoch) return;
  if (!v || !Array.isArray(v.teams) || !v.teams.length) throw incomplete();   // a 200 with the wrong shape is a failure: the last good data stays
  // AL-01: past the league's last week (week 18, the off-season, a past season) every reader of the league uses its final week and the
  // matchup period that holds it, so the last game shows its real final score; `over` says the season is over (snap.seasonOver).
  const P = SIM.capPeriod(v), vv = P.over ? { ...v, scoringPeriodId: P.sp, status: { ...v.status, currentMatchupPeriod: P.mp } } : v;
  lastH = H; stCache = weekView({ t: Date.now(), real: vv, over: P.over }); noteLeagueOk();
  const sp = stCache.v.scoringPeriodId;
  if (!proMap || proSp !== sp) {
    try {
      const ps = await getJSON(`${G}?view=proTeamSchedules_wl`, H, T_META, 1);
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
  // A week ahead (the week switcher) ESPN's schedule carries no lineups yet (they come with the current scoring period only), so the
  // teams' rosters are asked for with it (mRoster: the lineup as it is set now, with that week's projections).
  const st = stCache.v, sp = st.scoringPeriodId, ahead = !!stCache.ahead;
  const d = await getJSON(`${espnBase()}/segments/0/leagues/${cfg.leagueId}?scoringPeriodId=${sp}&view=mScoreboard&view=mMatchupScore${ahead ? '&view=mRoster' : ''}`, espnHeaders(ck), T_SCORE, 1);
  if (ep !== epoch || !stCache) return;
  if (stCache.v.scoringPeriodId !== sp) { LOOPS.score.rerun = true; return; }   // the week was switched while this was on its way: ask again for the week now wanted
  const mp = (st.status && st.status.currentMatchupPeriod) || sp, inPeriod = x => (x && Array.isArray(x.schedule) ? x.schedule : []).some(m => m.matchupPeriodId === mp);
  if (!d || !Array.isArray(d.schedule) || (!ahead && !inPeriod(d) && scoreC && inPeriod(scoreC.d))) throw incomplete();
  scoreC = { t: Date.now(), sp, st, d, over: !!stCache.over, ahead };
}
// ---------- free agents ----------
// faC: { t, sp, rows } the available skill players and kickers (best projected first, per position) plus every D/ST, parsed by freeagents.js.
// Refreshed by its own loop every 10 minutes (5 while games are live; F5 refreshes it now), and at once when the league, the account or
// the fantasy week changes (fantasyRun): the responses are about 3 MB together. Only the positions the league's lineup can hold are asked
// for (FA.requests). A failure keeps the last good list and is reported on the Free agents tab only (faErr), never as a stale league.
//
// The list is always kept, but its Kalshi markets are only polled while somebody looks: the renderer says so over IPC `faview` when the
// Free agents tab (or a free agent's page) comes up and once a minute while it stays up, and `faopen` counts too. For FA_WARM_MS after
// the last such call the view is "warm": rebuilt every 4 s and it keeps the prop, team-total and spread/total caches of the games only
// free agents play in fresh. Otherwise it is "cold": rebuilt once a minute from whatever is already cached (the focused matchup's games),
// with no request made for it.
let faC = null, faView = null, faErr = null, faCtx = null, faOpenId = null;   // faCtx: the lookups of the last build; faOpenId: the free agent whose page is open (IPC faopen)
let faSeen = 0, faPace = 150;   // faSeen: ms of the last faview / faopen; faPace: ms between two player-pool requests
const FA_WARM_MS = 300000, FA_COLD_MS = 60000;
const faWarm = now => now - faSeen < FA_WARM_MS;
const lineupCounts = () => (stCache && stCache.v.settings && stCache.v.settings.rosterSettings && stCache.v.settings.rosterSettings.lineupSlotCounts) || null;
const pause = ms => new Promise(r => setTimeout(r, ms));
async function fetchFreeAgents(ck) {
  const ep = epoch;
  if (!stCache) return;
  const sp = stCache.v.scoringPeriodId, H = espnHeaders(ck), url = `${espnBase()}/segments/0/leagues/${cfg.leagueId}?scoringPeriodId=${sp}&view=kona_player_info`;
  const rows = [], seen = new Set();
  for (const { slots, limit, avail } of FA.requests(lineupCounts())) {
    const d = await getJSON(url, { ...H, 'x-fantasy-filter': JSON.stringify(FA.filter({ season: cfg.season, sp, slots, limit, avail })) }, 15000);
    if (ep !== epoch) return;
    if (!d || !Array.isArray(d.players)) throw incomplete();
    for (const pe of d.players) { const r = FA.parse(pe, sp, cfg.season); if (r && !seen.has(r.id)) { seen.add(r.id); rows.push(r); } }
    await pause(faPace);
  }
  faC = { t: Date.now(), sp, rows };
}
// Kalshi team-total ladders and the D/ST-touchdown market of one game, for the D/ST model (dstproj.js). Same pacing as the spread/total
// ladders (one serial queue, 5 minutes before kickoff); a part that fails keeps its last good value.
const dstMkt = {}, dstQueued = {};
async function dstMarketsFor(suffix) {
  const ev = async ser => {
    const d = await getJSON(`https://api.elections.kalshi.com/trade-api/v2/events/${ser}-${suffix}?with_nested_markets=true`, {}, 10000);
    return (d.event && d.event.markets && d.event.markets.length) ? d.event.markets : (d.markets || []);
  };
  let last = null;
  const soft = e => { if (e && (e.status === 429 || e.backoff)) throw e; last = e; return null; };
  const tt = await ev('KXNFLTEAMTOTAL').catch(soft);
  await pause(150);
  const td = await ev('KXNFLDSTTD').catch(soft);
  if (tt == null && td == null) throw last;
  return { tt, td };
}
function dstMktCached(g) {
  const k = g.kalshi; if (!k || !k.suffix || g.state !== 'pre') return null;
  const c = dstMkt[k.suffix];
  if ((!c || Date.now() - c.tried > 300000) && !dstQueued[k.suffix] && Date.now() > lineBackoff) {
    dstQueued[k.suffix] = 1;
    lineQ = lineQ.then(() => dstMarketsFor(k.suffix))
      .then(({ tt, td }) => {
        const v = DST.marketsFrom(tt || [], td || []), old = c && c.v;
        if (tt == null && old) v.totals = old.totals;   // that request failed: the last good ladder stays
        if (td == null && old) v.td = old.td;
        dstMkt[k.suffix] = { t: Date.now(), tried: Date.now(), v };
      })
      .catch(e => { if (e && (e.status === 429 || e.backoff)) lineBackoff = Date.now() + 60000; dstMkt[k.suffix] = { t: c ? c.t : 0, tried: Date.now(), v: c ? c.v : null }; })
      .then(() => pause(200))
      .finally(() => { delete dstQueued[k.suffix]; });
  }
  return c && c.v ? { ...c.v, asOf: c.t } : null;
}
// An upcoming game the scoreboard does not show yet (it only switches to the new week a day or two after the fantasy week does) is known
// from the pro schedule alone: its Kalshi event is matched from the two teams and the kickoff date, so early-week props and projections
// work for free agents and for rostered players alike. memo: one object per build.
function schedGame(g, kal, memo) {
  const sc = g && g.sched; if (!sc || g.state !== 'PRE') return null;
  const k = sc.away + '@' + sc.home;
  if (!(k in memo)) { const G = { id: 'sched-' + k, date: new Date(sc.date).toISOString(), state: 'pre', home: { ab: sc.home, score: 0 }, away: { ab: sc.away, score: 0 } }; G.kalshi = kalshiFor(G, kal); memo[k] = G.kalshi ? G : null; }
  return memo[k];
}
// snap.fa: rebuilt at most every 4 s while warm (see above), once a minute while cold. The simulations behind the rows are memoised on
// their inputs (mktproj.projectFull, dstproj.project), so a rebuild costs a few ms unless prices moved.
function buildFA(F, nfl, nflByAb, kal) {
  const pos = FA.positions(lineupCounts());
  if (!faC || faC.sp !== F.sp) return { t: null, week: F.sp, loading: !faErr, err: faErr, pos, rows: [], dst: [] };
  const now = Date.now(), warm = faWarm(now);
  // LD-06: while a game is on, the view is rebuilt every 4 s even when cold (no request is made for it: only cached prices and the live
  // league data), so a rostered D/ST's points match the lineup's
  const liveNow = nfl.some(g => g.state === 'in');
  const mine = F.myId == null ? null : F.ms.flatMap(m => [m.h, m.a]).find(s => s && s.id === F.myId);
  if (faView && faView.src === faC && faView.myId === F.myId && faView.warm === warm && faView.nS === (mine ? mine.S.length + mine.bn.length : 0) && now - faView.t < (warm || liveNow ? 4000 : FA_COLD_MS)) return { ...faView.v, err: faErr };
  const byId = {}, sched = {}; for (const g of nfl) byId[g.id] = g;
  const gameFor = g => (g.gid ? byId[g.gid] || null : schedGame(g, kal, sched));
  // Warm: at most one stale game per build joins each Kalshi queue, so the games only free agents play in refresh one after another
  // (all of them within about a minute) and never hold up the faster refresh of the focused matchup's games.
  // Cold: nothing is requested. A cached price is used while it is recent enough to stand for "now" (3 minutes live, 20 before kickoff).
  const budget = { props: 1, lines: 1 }, asked = {}, askedL = {};
  const recent = (c, live) => !!c && !!c.v && now - c.t < (live ? 180000 : 1200000);
  // My lineup, whatever matchup is on screen. Each starter is valued inside FA.view by the engine and the ladders the free agents get
  // (the market projections on the roster objects only exist for the focused matchup, so they are not used here).
  // TB-01: the bench travels too (with el, the starting slots each player may fill), so the comparison is with my best lineup.
  const mineP = p => ({ id: p.id, n: p.n, pid: p.pid, slot: p.slot, slotName: p.slotName, state: p.g.state, el: p.el, out: p.out,
    calc: { full: p.full, pos: p.pos, out: p.out, act: p.act, proj: p.proj, slot: p.slot, a: sxById[p.id] && sxById[p.id].a, pr: sxById[p.id] && sxById[p.id].pr, g: p.g } });
  const starters = mine ? mine.S.map(mineP) : [], bench = mine ? mine.bn.map(mineP) : [];
  // a lineup slot the league has but nobody is in is worth 0: anyone eligible for it is a pure gain
  const counts = mine && lineupCounts();
  if (counts) for (const [k, n] of Object.entries(counts)) {
    const slot = Number(k); if (slot === 20 || slot === 21 || !(n > 0)) continue;
    for (let i = mine.S.filter(p => p.slot === slot).length; i < n; i++) starters.push({ id: null, n: '', pid: null, slot, slotName: FA.slotName(slot), state: 'PRE', val: 0, empty: true });
  }
  const ctx = { rows: faC.rows, sp: F.sp, w: scoreW, scoringItems: stCache && stCache.v.settings && stCache.v.settings.scoringSettings && stCache.v.settings.scoringSettings.scoringItems,
    gameOf: id => proGame(id, nflByAb, F.sp, now),
    propsOf: g => {
      const G = gameFor(g); if (!G || !G.kalshi) return null;
      const k = G.kalshi.suffix, c = propCache[k], live = G.state === 'in';
      if (k in asked) return asked[k];
      const stale = !c || now - (c.tried == null ? c.t : c.tried) > (live ? 60000 : 300000);
      return (asked[k] = warm && (!stale || budget.props-- > 0) ? propsCached(k, live, true, kickOf(G)) : recent(c, live) ? c.v : null);
    },
    dstOf: g => {
      const G = gameFor(g); if (!G || !G.kalshi) return null;
      const k = G.kalshi.suffix, fresh = c => !!c && now - c.tried <= 300000;
      const go = k in askedL ? askedL[k] : (askedL[k] = warm && ((fresh(dstMkt[k]) && fresh(lineCache[k])) || budget.lines-- > 0));
      const mk = go ? dstMktCached(G) : recent(dstMkt[k]) ? { ...dstMkt[k].v, asOf: dstMkt[k].t } : null, ln = go ? linesCached(G) : recent(lineCache[k]) ? lineCache[k].v : null;
      if (!mk && !ln) return null;
      return { totals: mk ? mk.totals : {}, td: mk ? mk.td : null, implied: ln && ln.home != null && ln.away != null ? { [G.home.ab]: ln.home, [G.away.ab]: ln.away } : null, asOf: mk ? mk.asOf : ln.asOf };
    },
    oppOf: g => { const G = gameFor(g); return G ? (G.home.ab === g.ab ? G.away.ab : G.home.ab) : null; },
    wxOf: g => (g.gid && byId[g.gid] ? byId[g.gid].wx || null : null),
    // LD-06: a rostered player's points come from the league data the lineups use (live scores), not from the 5-10 minute player list
    actOf: id => actById[id] || null,
    epOf: (r, g) => epFor(r.id, r.full, r.pos, g && g.ab),
    kc: MPR.kc, teams: F.teams, myId: F.myId, starters, bench };
  const v = FA.view(ctx);
  faCtx = ctx;
  const out = { t: faC.t, week: F.sp, loading: false, pos, rows: v.rows, dst: v.dst };
  faView = { t: now, src: faC, myId: F.myId, warm, nS: mine ? mine.S.length + mine.bn.length : 0, v: out };
  return { ...out, err: faErr };
}


// The NFL game a pro team plays in fantasy week `sp`, from the live scoreboard when it has that game, else from the pro schedule.
function proGame(proId, nflByAb, sp, now) {
  const ab = (proMap[proId] && proMap[proId].ab) || PRO[proId] || '';
  // The NFL scoreboard keeps showing last week's finished games for a day or two after the fantasy week has rolled over. A game from
  // another week is not this player's game: using it marked every starter FINAL with 0 points before the new week had kicked off.
  const g0 = nflByAb[ab], g = g0 && (g0.stype == null || g0.stype === 2) && (g0.wk == null || g0.wk === sp) ? g0 : null;
  if (g) {
    const home = g.home.ab === ab, o = home ? g.away : g.home;
    // RL-13: ESPN sends a postponed game as 'post'. It has not been played: its players keep their projection (a cancelled game is final).
    const ppd = g.state === 'post' && /POSTPONED/.test(g.stName || '');
    const state = g.state === 'pre' || ppd ? 'PRE' : g.state === 'post' ? 'FINAL' : 'LIVE';
    const kick = new Date(g.date).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' });
    const G = { ab, gid: g.id, state, frac: ppd ? 1 : fracLeft(g), kick, kickTs: new Date(g.date).getTime(), vs: (home ? 'vs ' : '@') + o.ab, clock: g.detail, ...(ppd ? { ppd: true } : {}) };
    if (state === 'LIVE') {   // for the live D/ST model: the opponent's score now and, when fresh spread/total ladders are cached, its implied final score
      G.oppPts = Number(o.score) || 0;
      const lc = g.kalshi && lineCache[g.kalshi.suffix], ln = lc && lc.v && now - lc.t < 120000 ? MPR.applyScore(lc.v, g) : null, f = ln && (home ? ln.away : ln.home);
      if (f != null) G.oppFinal = f;
    }
    return G;
  }
  // MC-10: no pro schedule for this team (the schedule request failed, or a player with no NFL team): unknown is not a bye. The player
  // keeps his projection (frac 1) with no kickoff and no alert, until the scoreboard or a later schedule read knows his game.
  if (!proMap || !proMap[proId]) return { ab, gid: null, state: 'PRE', frac: 1, vs: '', kick: '', unk: true };
  const pg = (proMap[proId].games[sp] || proMap[proId].games[String(sp)] || [])[0];
  if (!pg) return { ab, gid: null, state: 'BYE', frac: 0, vs: 'bye', kick: '' };
  const hrs = (now - pg.date) / 3.6e6;
  const state = hrs < 0 ? 'PRE' : hrs > 3.4 ? 'FINAL' : 'LIVE';
  const op = proMap[pg.homeProTeamId === proId ? pg.awayProTeamId : pg.homeProTeamId];
  return { ab, gid: null, state, frac: state === 'PRE' ? 1 : state === 'FINAL' ? 0 : Math.max(0.05, 1 - hrs / 3.15), kick: new Date(pg.date).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' }), kickTs: new Date(pg.date).getTime(), vs: (pg.homeProTeamId === proId ? 'vs ' : '@') + (op ? op.ab : '?'),
    sched: op ? { date: pg.date, home: pg.homeProTeamId === proId ? ab : op.ab, away: pg.homeProTeamId === proId ? op.ab : ab } : null };
}
// W-L, and -T only when the team has a tie
const recOf = t => `${t.w}-${t.l}${t.t > 0 ? '-' + t.t : ''}`;
// Sync half: turns the last good ESPN data plus the current NFL games into the league model. Runs every tick.
function assembleFantasy(raw, ck, nflByAb) {
  const { st, d, sp } = raw;
  const mp = (st.status && st.status.currentMatchupPeriod) || sp;
  if (!proMap) proMap = {};
  const swid = normSwid(ck.swid);
  const teams = {};
  for (const t of st.teams) teams[t.id] = { id: t.id, name: (t.name || `${t.location || ''} ${t.nickname || ''}`).trim(), abbrev: t.abbrev, logo: G.teamLogo(t.logo), w: t.record.overall.wins, l: t.record.overall.losses, pf: t.record.overall.pointsFor, pa: t.record.overall.pointsAgainst, t: t.record.overall.ties || 0, streak: t.record.overall.streakType ? (t.record.overall.streakType === 'WIN' ? 'W' : t.record.overall.streakType === 'LOSS' ? 'L' : 'T') + t.record.overall.streakLength : '', owners: t.owners || [] };
  // AL-11: two teams with the same name are told apart by their manager's ESPN display name (mTeam members, already fetched; shown in
  // the picker, never logged), only for those teams
  const nameN = {}; for (const t of Object.values(teams)) nameN[t.name] = (nameN[t.name] || 0) + 1;
  for (const t of Object.values(teams)) if (nameN[t.name] > 1) { const m = (st.members || []).find(x => x && t.owners.length && String(x.id).toLowerCase() === String(t.owners[0]).toLowerCase()); if (m && typeof m.displayName === 'string' && m.displayName) t.mgr = m.displayName.slice(0, 40); }
  // my team: a valid explicit pick (this league, season and account, team exists), else the team owned by the signed-in SWID, else none.
  // AL-07: a login that manages more than one team (a commissioner running an orphan team) is asked which one is theirs (owned).
  const owned = swid ? Object.keys(teams).filter(id => teams[id].owners.some(o => String(o).toLowerCase() === swid)).map(Number) : [];
  const byOwner = owned.length === 1 ? owned[0] : null;
  if (cfg.teamId != null) {   // legacy bare teamId: kept only when this account itself owns that team; otherwise dropped (the picker asks)
    const lt = Number(cfg.teamId); delete cfg.teamId;
    if (swid && teams[lt] && owned.includes(lt) && !pickTeam(teams)) cfg.pick = { leagueId: cfg.leagueId, season: cfg.season, swid: curSwidN(), teamId: lt };
    saveCfg();
  }
  const pk = pickTeam(teams);
  const myId = pk || (byOwner != null ? byOwner : null);
  // AL-02: the app follows head-to-head points leagues. ESPN's scoringSettings.scoringType names the kind (a missing one is taken as
  // H2H_POINTS); for any other kind (total points, categories, roto) no matchup is drawn from points the league does not score (ltype).
  // AL-10: before the draft (draftDetail.drafted false) there are no lineups to show (predraft: { at: draft time in ms, or null }).
  const stype = st.settings && st.settings.scoringSettings && st.settings.scoringSettings.scoringType;
  const ltype = typeof stype === 'string' && stype && stype !== 'H2H_POINTS' ? stype : null;
  const dd = st.draftDetail, dAt = st.settings && st.settings.draftSettings && Number(st.settings.draftSettings.date);
  const predraft = dd && dd.drafted === false ? { at: dAt > 0 ? dAt : null } : null;
  const now = Date.now();
  // The week switcher (raw.ahead): the week after ESPN's current one. Nothing has been scored in it (a player's points are 0, never the
  // current week's `appliedStatTotal`), the lineups are the teams' rosters as they are set now (d.teams, mRoster) when the schedule
  // carries none, and a projection the roster lacks comes from the weekly projections the season simulation already reads.
  const ahead = !!raw.ahead, rosterOf = {}, wkProj = ahead && weeklyC ? weeklyC.v : null;
  if (ahead) for (const t of Array.isArray(d.teams) ? d.teams : []) if (t && t.roster && Array.isArray(t.roster.entries)) rosterOf[t.id] = t.roster.entries;

  const gameOf = proId => proGame(proId, nflByAb, sp, now);
  const pick = MP.pickStats;
  // the league's starting slots (not bench 20, not IR 21): player.el lists the ones each player may fill (the renderer's best-lineup recap)
  const lc = (st.settings && st.settings.rosterSettings && st.settings.rosterSettings.lineupSlotCounts) || {};
  const startSlots = Object.keys(lc).map(Number).filter(k => k !== 20 && k !== 21 && Number(lc[k]) > 0);
  scoreW = MP.weightsFrom(st.settings);
  const dstW = DST.weights(st.settings && st.settings.scoringSettings && st.settings.scoringSettings.scoringItems);
  const pl = e => {
    const pe = e.playerPoolEntry || {}, p = pe.player || {}, s = p.stats || [];
    const a = s.find(x => x.scoringPeriodId === sp && x.statSourceId === 0);
    const pr = s.find(x => x.scoringPeriodId === sp && x.statSourceId === 1);
    const act = a ? a.appliedTotal : ahead ? 0 : (pe.appliedStatTotal || 0);
    const wp = !pr && wkProj && wkProj[p.id] ? wkProj[p.id][sp] : null;
    const proj = pr ? pr.appliedTotal : typeof wp === 'number' ? wp : 0;
    const g = gameOf(p.proTeamId);
    const out = ['OUT', 'INJURY_RESERVE', 'SUSPENSION'].includes(p.injuryStatus);
    // the one projection rule (liveproj.js); a D/ST in progress uses the live D/ST model
    // weather (weather.js): the factor of this position in this game, applied to the part of ESPN's projection still to come
    const wm = g.gid && (g.state === 'PRE' || g.state === 'LIVE') ? WX.mult(POS[p.defaultPositionId], nflByAb[g.ab] && nflByAb[g.ab].wx) : null;
    // the market's reading that he is done for the day (mktDone, set by the market projections of the last tick; a market signal only)
    const mDone = g.state === 'LIVE' && g.gid != null && mktDone[p.id] === g.gid && !out;
    const { live, src: liveSrc, model: liveModel, wx: wxOn, done } = LP.playerLive({ pos: POS[p.defaultPositionId], out, done: mDone, act, proj, g, name: p.fullName, wx: wm ? wm.m : null, dst: g.state === 'LIVE' && p.defaultPositionId === 16 ? { w: dstW, ap: a && a.appliedStats, ast: a && a.stats, st: pr && pr.stats } : null });
    const brk = breakdown(POS[p.defaultPositionId], a);
    sxById[p.id] = { a: pick(a), pr: pick(pr) };
    if (a) actById[p.id] = a;   // this week's stat line as the league data has it (free agents' rostered D/STs read it: LD-06)
    if (Array.isArray(p.eligibleSlots)) eligById[p.id] = p.eligibleSlots;   // ESPN's own slot list: the lineup alerts match IDP slots through it
    return { id: p.id, brk, n: short(p.fullName || '?'), full: p.fullName || '?', pid: p.defaultPositionId, pos: POS[p.defaultPositionId] || FA.posFromSlots(p.eligibleSlots), slot: e.lineupSlotId, slotName: FA.slotName(e.lineupSlotId), el: startSlots.filter(k => FA.canPlay(k, p.defaultPositionId, p.eligibleSlots)), act, proj, live, liveSrc, ...(liveModel ? { liveModel } : {}), ...(wxOn ? { wx: wm } : {}), ...(done ? { done } : {}), rem: Math.max(0, live - act), g, out, inj: p.injuryStatus || '', head: p.id > 0 ? `https://a.espncdn.com/i/headshots/nfl/players/full/${p.id}.png` : `https://a.espncdn.com/i/teamlogos/nfl/500/${(proMap[p.proTeamId] && proMap[p.proTeamId].ab || PRO[p.proTeamId] || '').toLowerCase()}.png` };
  };
  const side = s => {
    if (!s) return null;
    const own = (s.rosterForCurrentScoringPeriod || s.rosterForMatchupPeriod || {}).entries || [];
    const ents = own.length || !ahead ? own : rosterOf[s.teamId] || [];
    const P = ents.map(pl), S = P.filter(x => x.slot !== 20 && x.slot !== 21);
    const sum = k => S.reduce((a, x) => a + x[k], 0);
    // starting slots the league has and this lineup leaves empty (ESPN sends no entry for an empty slot; MC-04)
    const empty = [];
    for (const k of startSlots) { const n = Number(lc[k]) - S.filter(x => x.slot === k).length; for (let i = 0; i < n; i++) empty.push({ slot: k, slotName: FA.slotName(k) }); }
    return { id: s.teamId, P, S, bn: P.filter(x => x.slot === 20), empty, act: s.totalPointsLive != null && !ahead ? s.totalPointsLive : sum('act'), sumAct: sum('act'), live: 0, espnProj: s.totalProjectedPointsLive, winProb: s.winProbability,
      varr: S.reduce((a, x) => a + LP.playerSd(x) ** 2, 0),   // liveproj.playerSd: shrinks with the clock (AS-02), a live D/ST from its model (AS-05)
      leftN: S.filter(x => x.g.state === 'PRE').length, liveN: S.filter(x => x.g.state === 'LIVE').length, doneN: S.filter(x => x.g.state === 'FINAL' || x.g.state === 'BYE').length };
  };
  // A matchup period may span several scoring periods (two-week playoff rounds, two-week matchups): scheduleSettings.matchupPeriods
  // maps it to its NFL weeks. In a week before the last one, each side gets one more week of its current starters' ESPN projection and
  // one week of spread (the Season tab's sd, else 24) per week still to come, so the matchup is never decided after its first week.
  const ss = (st.settings && st.settings.scheduleSettings) || {}, mpW = ss.matchupPeriods && ss.matchupPeriods[mp];
  const mpWeeks = Array.isArray(mpW) && mpW.length ? mpW.map(Number) : [sp], restN = mpWeeks.filter(w => w > sp).length;
  const restSd = (seasonCache && seasonCache.sd) || 24;
  const rest = s => { if (!s || !restN) return; const wk = s.S.reduce((t, x) => t + (x.out ? 0 : Number(x.proj) || 0), 0); s.restN = restN; s.restMean = restN * wk; s.live += s.restMean; s.varr += restN * restSd * restSd; };
  const ms = (d.schedule || []).filter(m => m.matchupPeriodId === mp).map(m => {
    const h = side(m.home), a = side(m.away);
    if (h) h.act = Math.max(h.act, h.sumAct); if (a) a.act = Math.max(a.act, a.sumAct);
    if (h) h.live = LP.teamLive(h.S, h.act); if (a) a.live = LP.teamLive(a.S, a.act);   // the one team "projected" total
    rest(h); rest(a);
    let wp = 0.5, sd = 0;
    // a step only when nothing is left to play: a small spread late in a game still gives a chance, so the number runs on to 0 or 1 (AS-02)
    if (h && a) { sd = Math.sqrt(h.varr + a.varr); const diff = h.live - a.live; wp = sd < 1e-3 ? (diff > 0 ? 1 : diff < 0 ? 0 : 0.5) : phi(diff / sd); }
    return { h, a, wp, sd, tier: m.playoffTierType };
  });
  // A week ahead my team may have no matchup yet (ESPN sets a playoff round once the round before it is final): my roster still
  // travels, alone, like a team on a bye, and `tbd` says the opponent is not known yet.
  let tbd = false;
  if (ahead && myId != null && !ms.some(m => (m.h && m.h.id === myId) || (m.a && m.a.id === myId)) && rosterOf[myId]) {
    const h = side({ teamId: myId }); h.live = LP.teamLive(h.S, h.act); ms.push({ h, a: null, wp: 0.5, sd: 0 }); tbd = true;
  }
  // playoffTeamCount 0 is a league without playoffs (only a missing count defaults to 6)
  return { sp, mp, mpWeeks, restN, teams, myId, owned: !pk && owned.length > 1 ? owned : null, ltype, predraft, ms: ltype || predraft ? [] : ms, over: !!raw.over, ahead, tbd, regN: ss.matchupPeriodCount, playoff: typeof ss.playoffTeamCount === 'number' ? ss.playoffTeamCount : 6, leagueName: (st.settings && st.settings.name) || '' };
}

// ---------- point-change feed: the play behind a change ----------
const reEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// The play itself: the final ruling of a reversed play, without tackler lists "(…)" / "[…]" and "Tackled by …" tails,
// so a defender who made the tackle is never taken for the ball carrier.
function playCore(text) {
  let t = String(text || '');
  const rv = [...t.matchAll(/\b(?:reversed|overturned)\b[^.]*\.\s*/gi)].pop();
  if (rv && t.slice(rv.index + rv[0].length).trim().length > 3) t = t.slice(rv.index + rv[0].length);
  return t.replace(/\([^)]*\)|\[[^\]]*\]/g, ' ').replace(/\btackled by\b[\s\S]*?(?=\b(?:penalty|fumbles?|touchdown|recovered|intercepted)\b|$)/gi, ' ').replace(/\s+/g, ' ').trim();
}
// Is this player named in the text? "F.Last" (NFL style) or the full name (Kalshi style); a bare last name only when no other first
// name or initial stands in front of it ("DaQuan Jones" and "D.Jones" are not "Aaron Jones").
function nameIn(p, core) {
  const parts = String(p.full || '').replace(/\s+(jr|sr|ii|iii|iv|v)\.?$/i, '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return false;
  const B = "(?<![A-Za-z.'-])", E = "(?![A-Za-z'-])", last = parts[parts.length - 1];
  if (parts.length < 2) return last.length > 1 && new RegExp(B + reEsc(last) + E, 'i').test(core);
  const tail = [...new Set([parts.slice(1).join(' '), last])].map(reEsc).join('|'), f = parts[0];
  // ESPN writes "F.Last", or two or three letters when a team has two such players ("Bi.Robinson", "DK.Metcalf") (MC-08)
  const ini = [...new Set([f.slice(0, 3), f.slice(0, 2), f[0]])].map(reEsc).join('|');
  if (new RegExp(`${B}(?:${reEsc(f)}\\s+|(?:${ini})\\.\\s?)(?:${tail})${E}`, 'i').test(core)) return true;
  if (last.length < 2) return false;
  for (const m of core.matchAll(new RegExp(B + reEsc(last) + E, 'g'))) if (!/[A-Z][A-Za-z.'-]*\s+$/.test(core.slice(0, m.index))) return true;
  return false;
}
// What happened on a play, read from its own text (used to fit a play to a point change).
function playFacts(text) {
  const c = playCore(text), rec = /\brecovered by ([A-Z]{2,3})-/i.exec(c);
  return { core: c, inc: /\bincomplete\b/i.test(c), int: /\bintercept/i.test(c), sack: /\bsack/i.test(c), fum: /\bfumble/i.test(c), rec: rec ? rec[1].toUpperCase() : null,
    still: /\bkneel|\bspike/i.test(c), loss: /\bfor -\d+ yards?\b|\bloss of \d+/i.test(c), td: /\btouchdown\b/i.test(c), safety: /\bsafety\b/i.test(c), block: /\bblock/i.test(c),
    punt: /\bpunts?\b/i.test(c), kick: /\bkicks\b|\bkickoff\b/i.test(c), kgood: /(?:field goal|extra point)[^.]*\bgood\b/i.test(c) && !/no good/i.test(c), kmiss: /(?:field goal|extra point)[^.]*(?:no good|missed|blocked)/i.test(c),
    fg: /field goal[^.]*\bgood\b/i.test(c) && !/no good/i.test(c), noPlay: /\bno play\b/i.test(c), fair: /\bfair catch\b/i.test(c) };
}
// Does this play explain a change of this sign for this player? d = 0 or undefined: only "is the play about him".
// Offense: no incompletion, interception, sack, kneel or spike for a positive change; a negative change needs a turnover, a loss or a miss.
// D/ST: its team must be the one acting. A positive change needs a defensive or return play that is not the other team's (off = the team on
// offense when known; "RECOVERED by BUF-…" names the team); a negative one is the other offense scoring, and only when the offense is known.
function playMatches(p, text, g, d, off) {
  const f = playFacts(text);
  if (p.pos === 'D/ST') {
    const ab = p.g.ab, def = f.sack || f.int || f.safety || f.block || (f.fum && (f.rec || /recover/i.test(f.core))), ret = f.td && (f.punt || f.kick) && !f.block;
    if (d < 0) return !!off && off !== ab && (f.td || f.fg) && !f.int && !(f.fum && f.rec === ab) && !f.noPlay;
    if (!def && !ret) return false;
    if (f.fum && f.rec) return f.rec === ab;
    if (!off) return true;
    return f.kick && !f.punt ? off === ab : off !== ab;   // a kickoff belongs to the receiving team's drive; everything else to the offense's
  }
  if (!nameIn(p, f.core)) return false;
  if (!d) return true;
  if (p.pos === 'K') return d > 0 ? f.kgood : f.kmiss;
  if (d < 0) return f.int || f.fum || f.loss || f.still || f.sack || f.safety;
  if (f.inc || f.int || f.sack || f.still || f.fair) return false;
  const rcv = /\bpass\b.*?\bto\s+(.+?)\s+for\b/i.exec(f.core), catcher = !!rcv && nameIn(p, rcv[1]);
  if (f.loss && !catcher) return false;   // a run for a loss never adds points; a catch for a loss still adds the reception (MC-07)
  return playSized(f, d, catcher, f.td && !!tdRole(p, text));
}
// Can a play of this size carry this gain (MC-02)? The most the play can be worth to anyone on it in the league's scoring: its longest
// "for N yards" at the largest yard weight, a reception (for its receiver), a touchdown (and a two-point try) when the text has one, plus
// PLAY_SLACK for a yardage bonus or the rounding of a split update (3 more on a touchdown play: long-touchdown bonuses). A gain above that
// waits for its own play (feedSettle). The scorer or the passer of a touchdown also needs a gain of at least half the smaller part of it
// (its yards or its touchdown): a few tenths are not that touchdown. With no yards in the text only a gain of 4+ on a non-scoring play
// is turned down.
const PLAY_SLACK = 2;
function playSized(f, d, catcher, ownTd) {
  const w = scoreW || {}, n = (id, def) => (typeof w[id] === 'number' ? w[id] : def);
  const yds = [...f.core.matchAll(/\bfor (-?\d+) yards?\b/gi)].map(m => Number(m[1])), yd = yds.length ? Math.max(0, ...yds) : /\bfor no gain\b/i.test(f.core) ? 0 : null;
  const perYd = Math.max(n(3, 0.04), n(24, 0.1), n(42, 0.1)), rec = Math.max(0, n(53, 1)), tdPts = Math.max(n(4, 4), n(25, 6), n(43, 6));
  if (yd == null) return f.td || d < 4;
  const yPart = yd * perYd + (catcher ? rec : 0), hi = yPart + (f.td ? tdPts + 3 : 0) + (/two-point|2-pt|2pt/i.test(f.core) ? 2 : 0) + PLAY_SLACK;
  if (d > hi) return false;
  return !ownTd || d >= Math.min(yd * Math.min(n(3, 0.04), n(24, 0.1)) + (catcher ? rec : 0), Math.min(n(4, 4), n(25, 6))) / 2 - 0.05;
}
// Per game a ring of the last RING_MAX distinct plays (Kalshi live, ESPN last play, the latest scoring plays of the drive list) with the
// time each was first seen. Kalshi and ESPN word the same play differently: a text from the other source with the same yards and spot
// within SAME_PLAY_MS is kept as a second wording of that play (`alts`), not as a new play. A points change is matched to the newest play
// within PLAY_WINDOW that fits it, so it still finds its play after the next snap replaced the "last play".
const RING_MAX = 12, PLAY_WINDOW = 180000, SAME_PLAY_MS = 120000, FEED_GAP_MS = 90000, OVERTURN_MS = 600000;
// ringSeen: per game every text ever added (insertion order, at most RING_SEEN_MAX): a play seen once never comes back as new, so a
// scoring play of the drive list that fell out of the ring is not re-added and stamped "now" (MC-01). Evicted with playRing.
const playRing = {}, ringBox = {}, ringSeen = {}, RING_SEEN_MAX = 600; let ringSeq = 0;
function playSig(text) {
  const c = playCore(text);
  const y = /\bfor (-?\d+) yards?\b/i.exec(c) || (/\bfor no gain\b/i.test(c) ? [0, '0'] : null) || /\bpunts (\d+) yards?\b/i.exec(c) || /\b(\d+)[- ]yard field goal\b/i.exec(c);
  const at = /\b([A-Z]{2,3}) (\d{1,2})\b/.exec(c) || (/\b(?:the )?50\b/.test(c) ? [0, 'MID', '50'] : null);
  return y && at ? `${y[1]}@${at[1]}${at[2]}` : null;
}
// src: 'k' Kalshi, 'e' ESPN (default). off: abbreviation of the team on offense for that play, when known.
function ringAdd(gid, text, t, src = 'e', off = null) {
  text = String(text || '').trim(); if (!text) return;
  const r = playRing[gid] || (playRing[gid] = []), seen = ringSeen[gid] || (ringSeen[gid] = new Set());
  if (seen.has(text)) { seen.delete(text); seen.add(text); return; }   // kept as the most recent, so a text still being read is never evicted
  seen.add(text); if (seen.size > RING_SEEN_MAX) seen.delete(seen.values().next().value);
  const sig = playSig(text);
  const same = sig && r.find(x => x.sig === sig && x.src !== src && Math.abs(t - x.t) <= SAME_PLAY_MS && !(x.alts && x.alts.some(a => a.src === src)));
  if (same) { (same.alts || (same.alts = [])).push({ text, src }); if (same.off == null) same.off = off; return; }
  r.push({ text, t, src, sig, off, n: ++ringSeq, k: `${gid}|${t}|${ringSeq}` }); if (r.length > RING_MAX) r.shift();
}
// The offense on a play: the drive that holds this exact text.
function offOf(gid, text) {
  const L = drivesCache[gid] || [];
  for (let i = L.length - 1; i >= 0; i--) if (L[i].ab && L[i].plays.some(pl => pl.t === text)) return L[i].ab;
  return null;
}
function ringUpdate(g, now) {
  const kl = g.klive, sit = g.sit || {};
  // possession right after a play is the offense of that play unless the ball changed hands on it
  const keeps = t => !/intercept|fumble|punt|kick|field goal|touchdown|safety|downs/i.test(t || '');
  const kOff = kl && kl.last && kl.possHome != null && keeps(kl.last) ? (kl.possHome ? g.home.ab : g.away.ab) : null;
  const eOff = sit.last && sit.poss != null && keeps(sit.last) && g.home && g.away ? (String(sit.poss) === String(g.home.id) ? g.home.ab : String(sit.poss) === String(g.away.id) ? g.away.ab : null) : null;
  ringAdd(g.id, kl && kl.last, kl && kl.lastTs && kl.lastTs <= now ? kl.lastTs : now, 'k', kOff);
  ringAdd(g.id, sit.last, now, 'e', (sit.last && offOf(g.id, String(sit.last).trim())) || eOff);
  // Scoring plays from the drive list cover a touchdown whose "last play" was replaced before it was seen. Their real time is not known:
  // only when the list was being read all along (the previous read under FEED_GAP_MS ago) is a new one stamped now; after a gap or on
  // the first read they are old plays and are kept only so that they are not taken for new ones later.
  const bt = drivesAt[g.id] || 0, was = ringBox[g.id]; ringBox[g.id] = bt || was;
  const old = !!bt && (!was || bt - was > FEED_GAP_MS);
  const sc = []; for (const dr of drivesCache[g.id] || []) for (const pl of dr.plays) if (pl.sc) sc.push([pl.t, dr.ab]);
  for (const [t, ab] of sc.slice(-3)) ringAdd(g.id, t, old ? now - PLAY_WINDOW - 1 : now, 'e', ab || null);
}
// The newest play within the window that fits this change: { e: ring entry, text: the wording that names the player } or null.
function matchPlay(p, g, now, d) {
  const r = (g && playRing[g.id]) || [];
  for (let i = r.length - 1; i >= 0; i--) {
    const e = r[i]; if (now - e.t > PLAY_WINDOW || now < e.t - 5000) continue;
    if (e.off == null && p.pos === 'D/ST') e.off = offOf(g.id, e.text) || (e.alts || []).map(a => offOf(g.id, a.text)).find(Boolean) || null;
    for (const text of [e.text, ...(e.alts || []).map(a => a.text)]) if (playMatches(p, text, g, d, e.off)) return { e, text };
  }
  return null;
}
// 'scorer' | 'passer' | null: who the player is on a touchdown play ("J.Allen pass short to K.Shakir for 12 yards, TOUCHDOWN. ...extra point...").
// Only the final ruling before TOUCHDOWN counts, so the kicker named in the extra-point sentence is never a scorer and a touchdown that
// was reversed is not one. A D/ST scores on a defensive or return touchdown by its own team.
function tdRole(p, text, g, off) {
  const core = playCore(text), i = core.search(/\btouchdown\b/i); if (i < 0) return null;
  if (p.pos === 'D/ST') return playMatches(p, text, g, 1, off) ? 'scorer' : null;
  const head = core.slice(0, i), m = /^(.*?)\bpass\b.*?\bto\s+(.+?)\s+for\b/i.exec(head);
  if (m) return nameIn(p, m[2]) ? 'scorer' : nameIn(p, m[1]) ? 'passer' : null;
  return nameIn(p, head) ? 'scorer' : null;
}
// One league point change -> a feed item (or an update of an earlier one). c: { tid, team, tot, oppName, oppTot, mine, opp }.
// catchup: the change covers a stretch that was not watched (see FEED_GAP_MS): it is listed without a play and never as a touchdown.
function feedChange(p, d, g, c, now, catchup) {
  const base = { t: now, id: p.id, n: p.n, pos: p.pos, ab: p.g.ab, head: p.head, d, act: p.act, tid: c.tid, team: c.team, tot: c.tot, oppName: c.oppName, oppTot: c.oppTot, mine: c.mine, opp: c.opp };
  if (catchup) { feed.unshift({ ...base, play: '', catchup: true }); return; }
  base.clk = gameClock(g);
  const upd = (it, add) => { it.d += add; it.act = p.act; it.tot = c.tot; it.oppTot = c.oppTot; };
  let m = matchPlay(p, g, now, d);
  // A touchdown taken back (review, stat change): the points leave the touchdown's own row, which stops being a touchdown.
  const tdRow = d <= -4 ? feed.findIndex(x => x.id === p.id && x.td && now - x.t <= OVERTURN_MS && x.d + d > -0.05) : -1;
  if (tdRow >= 0 && (!m || m.e.k === feed[tdRow].playId)) {
    const it = feed[tdRow]; upd(it, d); delete it.td; delete it.scorer; it.rev = true;
    if (Math.abs(it.d) < 0.05) feed.splice(tdRow, 1);
    return;
  }
  if (!m) {   // no play of its own: an opposite-sign change within 60 s (stat correction flip-flop) folds into the earlier item
    // A row with a play takes only a trim of under a point and stays that play (MC-06); a D/ST play row never takes one (a sack row hit by
    // points allowed: that is its own row). A row still waiting for its play keeps waiting.
    const flip = feed.findIndex(x => x.id === p.id && !x.catchup && now - x.t <= 60000 && x.d * d < 0);
    if (flip >= 0 && (!feed[flip].play || (p.pos !== 'D/ST' && Math.abs(d) < 1))) {
      const it = feed[flip]; upd(it, d); if (!it.play && !it.unmatched) it.corr = true;
      if (it.td && it.d < 4) { delete it.td; delete it.scorer; }
      if (Math.abs(it.d) < 0.05) feed.splice(flip, 1);
      return;
    }
  }
  const key = m ? `${m.e.k}|${p.id}` : null;
  const prior = key && feed.find(x => x.playKey === key && now - x.t <= PLAY_WINDOW);
  if (prior) {   // one row per player per play: later points for the same play join it; long after, the change has no play of its own
    if (prior.td || now - prior.t <= 60000) { upd(prior, d); if (Math.abs(prior.d) < 0.05) feed.splice(feed.indexOf(prior), 1); else tdMark(prior, p, g, m.e.off, now); return; }
    m = null;
  }
  const play = m ? m.text : '';
  const isTd = !!m && /\btouchdown\b/i.test(playCore(play)), role = isTd && d > 0 ? tdRole(p, play, g, m.e.off) : null;
  const td = !!role && d >= 4 && p.pos !== 'K';
  const allowed = !m && d < 0 && p.pos === 'D/ST';
  // ESPN often scores a play before any source words it: a change with no play waits FEED_SETTLE_MS for its text (feedSettle), a loss as
  // much as a gain (an interception or a missed kick is scored before its text, MC-05), and is called a stat correction only if none came.
  // A D/ST losing points reads as points allowed meanwhile.
  const wait = !m;
  feed.unshift({ ...base, play,
    ...(td ? { td: true, scorer: role === 'scorer' } : {}), ...(isTd && p.pos === 'K' ? { kind: 'xp' } : {}), ...(allowed ? { allowed: true } : m ? {} : { unmatched: true }),
    ...(m ? { playKey: key, playId: m.e.k } : {}) });
  if (wait) { feedPend.push({ it: feed[0], p: { id: p.id, pos: p.pos, full: p.full, n: p.n, g: { ab: p.g.ab } }, g, seq: ringSeq }); if (feedPend.length > FEED_PEND_MAX) feedEnd(feedPend.shift().it); }
}
// A row on a touchdown play that now holds 4+ points for the scorer or the passer becomes that touchdown (td, scorer) once: its text
// arrived after its points (feedSettle), or its yards were posted before the touchdown and the touchdown joined the row. `st` is when
// that happened, so the renderer celebrates it once, as new, then (GC-03).
function tdMark(it, p, g, off, now) {
  if (it.td || it.rev || !(it.d >= 4) || p.pos === 'K' || !it.play || !/\btouchdown\b/i.test(playCore(it.play))) return;
  const role = tdRole(p, it.play, g, off); if (!role) return;
  it.td = true; it.scorer = role === 'scorer'; it.st = now;
}
// Changes still waiting for their play (see feedChange). Run after the play ring was read: a play that now fits is attached to the row
// (or the row joins the one that play already has); after FEED_SETTLE_MS a change under 2 points (a loss included) is a stat correction,
// a larger gain stays unmatched and a D/ST's loss stays points allowed.
const FEED_SETTLE_MS = 90000, FEED_PEND_MAX = 120, feedPend = [];
const feedEnd = it => { if (it.unmatched && !it.play && it.d < 2) { delete it.unmatched; it.corr = true; } };   // no play came
function feedSettle(now) {
  for (let i = feedPend.length - 1; i >= 0; i--) {
    const { it, p, g, seq } = feedPend[i], at = feed.indexOf(it);
    if (at < 0 || !(it.unmatched || it.allowed) || it.corr || it.play || Math.abs(it.d) < 0.05) { feedPend.splice(i, 1); continue; }
    const m = matchPlay(p, g, now, it.d);
    if (m && m.e.n > seq) {   // only a play first seen after the change: an older one was already turned down for it
      const key = `${m.e.k}|${p.id}`, prior = feed.find(x => x !== it && x.playKey === key);
      if (prior) { prior.d += it.d; feed.splice(at, 1); tdMark(prior, p, g, m.e.off, now); }
      else {
        delete it.unmatched; delete it.allowed; it.play = m.text; it.playKey = key; it.playId = m.e.k;
        if (/\btouchdown\b/i.test(playCore(m.text)) && p.pos === 'K') it.kind = 'xp';
        else tdMark(it, p, g, m.e.off, now);
      }
      feedPend.splice(i, 1);
    } else if (now - it.t > FEED_SETTLE_MS) {
      feedEnd(it); feedPend.splice(i, 1);
    }
  }
}

// ---------- history ----------
// One series per (season, league, team, week). Points are appended to a .jsonl file asynchronously; when the
// in-memory series passes HIST_MAX the older half is thinned and the file is rewritten on a debounce.
const HIST_MAX = 4000, HIST_SEND = 600, HIST_DENSE = 300;
const histPath = key => ud('history', key + '.jsonl');
function readHist(key) {
  const out = [];
  try { for (const l of fs.readFileSync(histPath(key), 'utf8').split('\n')) if (l) { try { const pt = JSON.parse(l); if (pt && typeof pt === 'object' && Number.isFinite(pt.t)) out.push(pt); } catch {} } } catch {}
  if (!out.length) { try { const j = JSON.parse(fs.readFileSync(ud('history', key + '.json'), 'utf8')); if (Array.isArray(j)) out.push(...j.filter(pt => pt && typeof pt === 'object' && Number.isFinite(pt.t))); } catch {} }   // pre-1.1 format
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
    if (!histRw[key]) histRw[key] = setTimeout(() => { delete histRw[key]; const body = (histMem[key] || []).map(p => JSON.stringify(p)).join('\n') + '\n'; histQueue(key, () => atomicWrite(histPath(key), body)); }, 5000);
  } else histQueue(key, async () => { await fsp.mkdir(ud('history'), { recursive: true }); await fsp.appendFile(histPath(key), JSON.stringify(pt) + '\n'); });
  return h;
}
// What the renderer gets: at most about HIST_SEND points, the recent ones dense.
function histForSnap(h) {
  if (h.length <= HIST_SEND) return h;
  return [...thin(h.slice(0, h.length - HIST_DENSE), HIST_SEND - HIST_DENSE), ...h.slice(h.length - HIST_DENSE)];
}

// ---------- projection history ("through the game", projhist.js) ----------
// Recorded: every roster player's market projection and what it is made of, one point per change (at most one every 20 s), kept in
// memory per fantasy week (projMem[key][playerId]) and appended to history\proj-<key>.jsonl off the tick. Rebuilt: for the time the app
// was not open, the player's Kalshi ladders re-priced from Kalshi's batch candlesticks (at most 100 markets and 10,000 candles a
// request: hourly since the markets opened, minute by minute from an hour before kickoff), only when his chart is asked for (IPC
// `projhist`), cached per player (projRb).
const projMem = {}, projRb = {};
const projPath = key => ud('history', 'proj-' + key + '.jsonl');
function projSeries(key) {
  if (projMem[key]) return projMem[key];
  for (const k in projMem) delete projMem[k];   // one week at a time
  const by = projMem[key] = {};
  try {
    for (const l of fs.readFileSync(projPath(key), 'utf8').split('\n')) {
      if (!l) continue;
      try { const pt = JSON.parse(l), id = pt && pt.id; if (id == null || !Number.isFinite(pt.t) || !Number.isFinite(pt.mean)) continue; delete pt.id; PH.push(by[id] || (by[id] = []), pt); } catch {}
    }
  } catch {}
  return by;
}
function projRecord(key, roster, t) {
  const by = projSeries(key), lines = [];
  for (const p of roster) {
    const pt = PH.point(p, t);
    if (pt && PH.push(by[p.id] || (by[p.id] = []), pt)) lines.push(JSON.stringify({ id: p.id, ...pt }));
  }
  if (lines.length) histQueue('proj:' + key, async () => { await fsp.mkdir(ud('history'), { recursive: true }); await fsp.appendFile(projPath(key), lines.join('\n') + '\n'); });
}
const KAL_V2 = 'https://api.elections.kalshi.com/trade-api/v2';
// Candles of many markets: { [ticker]: MPR.candle rows }. `per` minutes; the requests are sized to Kalshi's limits.
async function batchCandles(tks, start, end, per) {
  const out = {}, periods = Math.max(1, Math.ceil((end - start) / (per * 60))), n = Math.max(1, Math.min(100, Math.floor(9500 / periods)));
  for (let i = 0; i < tks.length; i += n) {
    const d = await getJSON(`${KAL_V2}/markets/candlesticks?market_tickers=${tks.slice(i, i + n).join(',')}&start_ts=${start}&end_ts=${end}&period_interval=${per}`, {}, 15000);
    for (const mk of (d && d.markets) || []) out[mk.market_ticker] = (mk.candlesticks || []).map(MPR.candle).filter(Boolean);
  }
  return out;
}
async function projHistory(id) {
  const snap = prevSnap, roster = snap && snap.me ? [...snap.me.S, ...snap.op.S, ...snap.me.bn, ...snap.op.bn, ...(snap.faPlayer ? [snap.faPlayer] : [])] : [];
  const p = roster.find(x => x.id === id);
  if (!p || !p.g) return null;
  const key = `${cfg.season}-${cfg.leagueId}-w${snap.week}`, rec = (projMem[key] && projMem[key][id]) || [];
  const kick = p.g.kickTs, base = { kick: Number.isFinite(kick) ? kick : null, state: p.g.state };
  const items = (snap.propsById && snap.propsById[id]) || [], tks = PH.tickers(items).filter(G.okTicker).slice(0, 150);
  if (!tks.length || !Number.isFinite(kick) || p.pos === 'K' || p.pos === 'D/ST') return { ...base, pts: rec };
  const c = projRb[id] || (projRb[id] = { t: 0, v: null, long: null, lt: 0 });
  const now = Date.now(), live = p.g.state === 'LIVE', done = p.g.state === 'FINAL';
  c.seen = now;
  if (c.busy) return c.v ? { ...base, pts: PH.merge(rec, c.v), rebuilt: true } : c.busy;
  if (!c.v || (!c.final && now - c.t > (live ? 120000 : 900000))) {
    c.busy = (async () => {
      const ep = epoch, to = Math.min(now, kick + 4.5 * 3600000), fine0 = kick - 3600000, sec = x => Math.floor(x / 1000);
      try {
        if (!c.long || (now < fine0 && now - c.lt > 1800000)) { c.long = await batchCandles(tks, sec(kick - 6 * 86400000), sec(Math.min(now, fine0)), 60); c.lt = now; }
        const fine = now > fine0 ? await batchCandles(tks, sec(fine0), sec(to), 1) : {};
        if (ep !== epoch) return null;
        const candles = {};
        for (const tk of tks) candles[tk] = MPR.joinHist(c.long[tk], fine[tk]);
        const first = Math.min(...Object.values(candles).map(a => (a.length ? a[0][0] : Infinity)));
        const times = Number.isFinite(first) ? PH.grid(first, kick, to) : [], sx = sxById[id];
        const opt = { w: scoreW, slot: p.slot, pos: p.pos, proj: p.proj, pr: sx && sx.pr };
        const v = [];
        for (let i = 0; i < times.length; i += 25) {   // in slices, so a long rebuild never holds the tick
          v.push(...PH.rebuild({ items, candles, times: times.slice(i, i + 25), kick, end: null, playedNow: live ? 1 - (p.g.frac == null ? 1 : p.g.frac) : null, nowT: now, opt }));
          await new Promise(r => setImmediate(r));
        }
        c.v = v; c.t = Date.now(); c.final = done;
      } catch (e) { if (!c.v) c.v = []; c.t = Date.now() - (live ? 60000 : 600000); if (Date.now() - (failLogged.projhist || 0) >= 600000) { failLogged.projhist = Date.now(); LOG('projection history err', e && e.message); } }
      finally { delete c.busy; }
      return { ...base, pts: PH.merge((projMem[key] && projMem[key][id]) || [], c.v || []), rebuilt: true };
    })();
    if (!c.v) return c.busy;
  }
  return { ...base, pts: PH.merge(rec, c.v), rebuilt: true };
}

// ---------- source health ----------
// A source is "failing" (sources[n].ok === false: red dot, banner, and for ESPN snap.stale) only after a sustained period without a
// success: FAIL[n].n runs in a row failed AND FAIL[n].ms passed since the first of them. One failed request, or a few, is silent: the
// loop simply tries again (and net.js already retried the connection once). The limits follow the loop intervals (scores 2 to 10 s,
// Kalshi 4 s, a failed run can take up to about 15 s). The one exception is ESPN answering 401/403/404: that is an answer about the
// sign-in or the league, not a blip, and shows at once.
const NAMES = { espn: 'ESPN', nfl: 'ESPN scores', kalshi: 'Kalshi', pm: 'Polymarket', github: 'GitHub', weather: 'Open-Meteo' };
const GROUP = { espn: /^lm-api-reads\.fantasy\.espn\.com$/, nfl: /^site(\.web)?\.api\.espn\.com$/, kalshi: /kalshi\.com$/, pm: /polymarket\.com$/ };
const FAIL = { espn: { n: 3, ms: 45000 }, nfl: { n: 3, ms: 45000 }, kalshi: { n: 3, ms: 60000 }, pm: { n: 3, ms: 60000 } };
const sustained = (n, fails, since) => fails >= FAIL[n].n && !!since && Date.now() - since >= FAIL[n].ms;
const SRC = { espn: { ok: true, lastOk: null, err: null, fails: 0, failAt: 0 }, nfl: { ok: true, lastOk: null, err: null, fails: 0, failAt: 0 }, kalshi: { ok: true, lastOk: null, err: null, fails: 0, failAt: 0 } };
const failLogged = {};
const authFail = e => !!e && (e.status === 401 || e.status === 403 || e.status === 404);
// What is known about a failure, for main.log: the cause code of a connection failure (ENOTFOUND, ECONNRESET, UND_ERR_CONNECT_TIMEOUT, ...), else the HTTP status.
const errCode = e => (e && (e.code || (e.status ? 'HTTP ' + e.status : e.incomplete ? 'INCOMPLETE' : e.backoff ? 'COOLDOWN' : ''))) || 'UNKNOWN';
const online = () => { try { return !enet || typeof enet.isOnline !== 'function' || enet.isOnline(); } catch { return true; } };
// Short plain-English reason for a failed request (never a URL). It says what is known: "No internet connection" only when the
// system itself reports being offline; otherwise what happened to the connection to that one service.
function plain(n, e) {
  const st = e && e.status, who = NAMES[n], code = (e && e.code) || '';
  if (e && e.incomplete) return `${who} returned incomplete data`;
  if (e && e.unreadable) return `${who} sent data that could not be read`;
  if (e && e.net) {
    if (!online()) return 'No internet connection';
    if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') return `${who} could not be found (DNS lookup failed)`;
    if (code === 'UND_ERR_CONNECT_TIMEOUT' || code === 'ETIMEDOUT') return `${who} did not answer`;
    if (code === 'ECONNREFUSED') return `${who} refused the connection`;
    if (code === 'ECONNRESET' || code === 'UND_ERR_SOCKET' || code === 'EPIPE') return `The connection to ${who} was dropped`;
    if (/CERT|SSL|TLS/.test(code)) return `The secure connection to ${who} failed`;
    return `Could not connect to ${who}`;
  }
  if (e && e.timeout) return `${who} timed out`;
  if (st === 429 || (e && e.backoff)) return `${who} is limiting requests (429)`;
  if (st === 503) return `${who} is temporarily unavailable (503)`;
  if ((st === 401 || st === 403) && n === 'espn') return `ESPN did not accept this sign-in (${st})`;
  if (st === 403) return `${who} blocked the request (403)`;
  if (st === 404) return `${who} could not find this league or season (404)`;
  return st ? `${who} returned an error (${st})` : `${who} could not be reached`;
}
// One line per failure in main.log with its cause; the same failure of the same source is counted, not repeated (see logfile.js).
function logFail(what, txt, e) {
  const c = errCode(e);
  LOGK(`${what}|${c}|${txt}`, what, 'failed:', txt, `[${c}${e && e.tries > 1 ? ', ' + e.tries + ' tries' : ''}${e && e.ms != null ? ', ' + e.ms + ' ms' : ''}${online() ? '' : ', system offline'}]`, e && e.message ? '(' + e.message + ')' : '');
}
const srcOk = n => { const s = SRC[n]; if (!s.ok) LOG(n, 'recovered after', Math.round((Date.now() - s.failAt) / 1000), 's'); s.ok = true; s.lastOk = Date.now(); s.err = null; s.fails = 0; s.failAt = 0; };
function srcFail(n, e) {
  const s = SRC[n]; s.fails++; if (!s.failAt) s.failAt = Date.now();
  const txt = plain(n, e);
  logFail(n, txt, e);
  if (!sustained(n, s.fails, s.failAt)) return;
  if (s.ok) LOG(n, 'is failing:', txt, `(${s.fails} runs in a row)`);
  s.ok = false; s.err = txt;
}
function sourceView(n) {
  const hs = net.hostState(); let backoff = false, okAt = null, errAt = 0, last = null;
  for (const h in hs) if (GROUP[n].test(h)) {
    const x = hs[h]; backoff = backoff || x.backoff;
    if (x.lastOk > okAt) okAt = x.lastOk;
    if (x.lastErrAt > errAt) { errAt = x.lastErrAt; last = x; }
  }
  if (n === 'pm') {   // no loop of its own: judged from its requests, with the same "sustained" rule
    const ok = !(errAt > (okAt || 0) && sustained('pm', last.fails, last.failSince));
    return { ok, lastOk: okAt, err: ok ? null : plain('pm', { ...last.lastErr, backoff }), backoff };
  }
  const s = SRC[n];
  return { ok: s.ok, lastOk: s.lastOk, err: s.err, backoff };
}

// ---------- background refreshers ----------
// Every slow source refreshes on its own loop and writes a cache; the tick only assembles cached values.
// go() starts a run now (a run already in flight is repeated once it ends); timers only run once startLoops() was called.
// run(alive): alive() turns false once the watchdog gave the run up, so a run that comes back late does not write over newer data.
let loopsOn = false;
function mkLoop(run, delay, name = 'loop', wdMs = () => WD.loopMs, onHang = null) {
  const L = { busy: false, rerun: false, timer: null, p: null, id: 0 };
  L.go = () => {
    if (L.busy) { L.rerun = true; return L.p; }
    clearTimeout(L.timer); L.busy = true;
    const id = ++L.id;
    L.p = (async () => {
      try { await within(run(() => L.id === id), wdMs(), name + ' refresh'); }
      catch (e) { L.id++; LOG('refresh error:', e && e.message); if (onHang && e && e.wd) try { onHang(Object.assign(e, { timeout: true, code: 'EWATCHDOG' })); } catch {} }
      L.busy = false;
      if (L.rerun) { L.rerun = false; return L.go(); }
      if (loopsOn) L.timer = setTimeout(L.go, delay());
    })();
    return L.p;
  };
  return L;
}
const anyLive = () => !!(nflC && nflC.v.some(g => g.state === 'in'));
// Quiet: the scoreboard is loaded, no game is on and none kicks off within 3 hours (mid-week, Monday night to Thursday afternoon).
// The scoreboard, the fantasy scores and the Kalshi game list then refresh every QUIET_MS instead of every 10 / 10 / 4 s (RL-01);
// 3 hours ahead of a kickoff they are back to the game-day pace, so no live update is ever slower.
const QUIET_MS = 30000;
const quiet = (now = Date.now()) => !!(nflC && nflC.v.length && nflC.v.every(g => g.state === 'post' || (g.state === 'pre' && kickOf(g) - now > H3)));
const haveCookies = ck => !!(ck.s2 && ck.swid);
// ESPN has two loops (league meta, scoreboard), each with its own run of failures: espnBad[key] = { e, fails, failAt }. The source is
// failing while either has failed for a sustained period (a good scoreboard must not hide a league payload that stays bad), or at once
// when ESPN answers 401/403/404. lastOk is the last success of either. fantasyErr is only set while the source is failing.
const espnBad = {};
function espnSettle() {
  const s = SRC.espn, bad = Object.values(espnBad).find(b => authFail(b.e) || sustained('espn', b.fails, b.failAt));
  if (bad) { const txt = plain('espn', bad.e); if (s.ok) LOG('espn is failing:', txt, `(${bad.fails} runs in a row)`); fantasyErr = { status: bad.e.status || 0 }; s.ok = false; s.err = txt; }
  else { if (!s.ok) LOG('espn recovered'); fantasyErr = null; s.ok = true; s.err = null; }
}
const espnFailed = (key, e) => { const b = espnBad[key] || (espnBad[key] = { fails: 0, failAt: Date.now() }); b.fails++; b.e = e; logFail('espn ' + key, plain('espn', e), e); espnSettle(); };
const fantasyRun = (fn, key) => async alive => {
  const ck = await espnCookies(); if (!haveCookies(ck) || !cfg.leagueId) return;   // no league yet (CO-04): nothing to ask ESPN
  const ep = epoch, sp0 = stCache && stCache.v.scoringPeriodId;
  try {
    await fn(ck);
    if (ep !== epoch || !alive()) return;
    delete espnBad[key]; SRC.espn.lastOk = Date.now(); espnSettle();
    // No free-agent list for this league and week (first load, league or account switch, the week rolled over): fetch it now, not at the
    // loop's next turn up to 10 minutes away. A list that keeps failing stays on the loop's own 30 s retry.
    if (key === 'meta' && stCache && (!faC || faC.sp !== stCache.v.scoringPeriodId) && !LOOPS.fa.busy && (!faErr || sp0 !== stCache.v.scoringPeriodId)) LOOPS.fa.go();
  } catch (e) {
    if (ep !== epoch || !alive()) return;
    // CO-12: season on auto and ESPN has no such league for the auto season (404 before anything loaded): the commissioner may not have
    // renewed it yet, so try the previous season once. A 404 there too is reported as "league not found" for both seasons.
    if (e && e.status === 404 && !seasonSetting && !seasonBack && !stCache) { seasonBack = true; applySeason(); resetLeagueData(`no league for ${cfg.season + 1} yet, trying ${cfg.season}`); return; }
    espnFailed(key, e);
  }
};
const LOOPS = {
  nfl: mkLoop(async alive => {
    try { const v = await loadNFL(); if (!alive()) return; nflC = { t: Date.now(), v }; srcOk('nfl'); } catch (e) { if (alive()) srcFail('nfl', e); }
  }, () => (anyLive() ? 2000 : quiet() ? QUIET_MS : 10000), 'nfl', () => WD.loops.nfl, e => srcFail('nfl', e)),
  kalshi: mkLoop(async alive => {
    try { const v = await loadKalshi(); if (!alive()) return; kalC = { t: Date.now(), v }; srcOk('kalshi'); } catch (e) { if (alive()) srcFail('kalshi', e); }
  }, () => (quiet() ? QUIET_MS : 4000), 'kalshi', () => WD.loops.kalshi, e => srcFail('kalshi', e)),
  // league meta: every minute; after a failure again in 5 s (15 s once it keeps failing), so one failed request does not leave the league a minute behind
  meta: mkLoop(fantasyRun(fetchFantasyMeta, 'meta'), () => { const b = espnBad.meta; return !b || authFail(b.e) ? 60000 : b.fails <= FAIL.espn.n ? 5000 : 15000; }, 'meta', () => WD.loops.meta, e => espnFailed('meta', e)),
  score: mkLoop(fantasyRun(fetchFantasyScore, 'score'), () => (anyLive() ? 2000 : quiet() ? QUIET_MS : 10000), 'score', () => WD.loops.score, e => espnFailed('score', e)),
  // free agents: 6 player-pool requests; quick retries only until the first list for this week has loaded
  fa: mkLoop(async () => {
    const ck = await espnCookies(); if (!haveCookies(ck) || !stCache || !cfg.leagueId) return;
    const ep = epoch;
    try { await fetchFreeAgents(ck); if (ep === epoch) faErr = null; }
    catch (e) { if (ep === epoch) faErr = plain('espn', e); logFail('free agents', plain('espn', e), e); }
  }, () => (faC && stCache && faC.sp === stCache.v.scoringPeriodId ? (anyLive() ? 300000 : 600000) : faErr ? 30000 : 5000), 'free agents', () => WD.loops.fa)
};
// ---------- new version check (RL-04, CO-16) ----------
// GitHub's latest release of this app, through net.getJSON on its own slow timer (30 s after start, then every 6 hours), never in the tick.
// updC = { v, url } while a newer release exists, else null. A failed check is logged once and changes nothing (no banner, no source dot).
const UPD_FIRST_MS = 30000, UPD_EVERY_MS = 6 * 3600000;
let updC = null, updTimer = null;
async function checkUpdate() {
  try { updC = await UPD.check(getJSON, appVersion()); if (updC) LOGK('update ' + updC.v, 'new version available:', updC.v); }
  catch (e) { LOGK('update check failed', 'update check failed:', plain('github', e)); }
  return updC;
}
const updLoop = (ms = UPD_EVERY_MS) => { clearTimeout(updTimer); updTimer = setTimeout(async () => { if (!loopsOn) return; await checkUpdate(); updLoop(); }, ms); if (updTimer.unref) updTimer.unref(); };
// ---------- game weather (weather.js) ----------
// One Open-Meteo request for every outdoor game of the scoreboard that is still to be played or under way, through net.getJSON on its
// own slow timer (never in the tick): 20 s after start, then every 30 minutes, every 10 while a game is on or kicks off within 3 hours.
// wxC[key] = { t, v: { temp, wind, rain, snow } } per game (WX.keyOf). A failed read keeps the last reading, is retried in 5 minutes and
// is logged once; a reading older than WX_KEEP_MS is no longer shown. Weather is an extra: it has no source dot and never an error line.
const WX_FIRST_MS = 20000, WX_EVERY_MS = 1800000, WX_SOON_MS = 600000, WX_RETRY_MS = 300000, WX_KEEP_MS = 3 * 3600000;
const wxC = {}; let wxTimer = null;
const kickOf = g => new Date(g.date).getTime();
async function loadWeather() {
  const now = Date.now(), games = nflC ? nflC.v : [];
  const pts = WX.wanted(games.map(g => ({ home: g.home.ab, kickTs: kickOf(g), state: g.state, neutral: g.neutral })), now);
  if (!pts.length) return games.length ? WX_EVERY_MS : 30000;   // no scoreboard yet: look again soon
  const soon = games.some(g => g.state === 'in' || (g.state === 'pre' && kickOf(g) - now < 3 * 3600000));
  try {
    const v = WX.parse(await getJSON(WX.url(pts), {}, 15000), pts);
    for (const k of Object.keys(v)) wxC[k] = { t: now, v: v[k] };
    LOGK('weather ok', 'weather:', Object.keys(v).length, 'of', pts.length, 'outdoor games read');
    return soon ? WX_SOON_MS : WX_EVERY_MS;
  } catch (e) { LOGK('weather failed', 'weather read failed:', plain('weather', e)); return WX_RETRY_MS; }
}
const wxLoop = (ms = WX_FIRST_MS) => { clearTimeout(wxTimer); wxTimer = setTimeout(async () => { if (!loopsOn) return; let next = WX_RETRY_MS; try { next = await loadWeather(); } catch {} wxLoop(next); }, ms); if (wxTimer.unref) wxTimer.unref(); };
// A game's weather for the snapshot (game.wx): the roof for an indoor stadium, the reading for an outdoor one, null when unknown or over.
function wxOf(g, now) {
  if (g.state === 'post') return null;
  const c = wxC[WX.keyOf(g.home.ab, kickOf(g))];
  return WX.view(g.home.ab, g.neutral, c && now - c.t < WX_KEEP_MS ? c.v : null);
}
// ---------- expected fantasy points (ep.js; ffopportunity's weekly file) ----------
// One CSV file per season (about 4 MB), published on GitHub by ffverse and updated a few days after each NFL week. It is read through
// net.js on its own slow timer (never in the tick): 25 s after start, then every 12 hours; the parsed store is kept in ep.json so a
// restart inside those 12 hours makes no request. A failed read keeps the last store, is retried in 30 minutes and is logged once.
// Like the weather it is an extra: no source dot, never an error line. A season the file does not exist for (404) simply has none.
const EP_FIRST_MS = 25000, EP_EVERY_MS = 12 * 3600000, EP_RETRY_MS = 1800000;
let epS = null, epTimer = null, epWC = null;
const epMemo = new Map();
async function loadEp() {
  const season = Number(cfg.season), now = Date.now();
  if (!season) return 60000;
  if (!epS || epS.season !== season) {
    let d = null;
    try { d = EP.clean(JSON.parse(await fsp.readFile(ud('ep.json'), 'utf8'))); } catch {}
    if (d && d.season === season) { epS = d; epMemo.clear(); }
  }
  if (epS && epS.season === season && now - epS.t >= 0 && now - epS.t < EP_EVERY_MS) return Math.max(60000, EP_EVERY_MS - (now - epS.t));
  try {
    const v = EP.parse(await getJSON(EP.url(season), { Accept: 'text/csv' }, 60000, 0, { text: true }), season);
    v.t = now; epS = v; epMemo.clear();
    LOGK('ep ok', 'expected points:', v.players.length, 'players through week', v.thru);
    fsp.writeFile(ud('ep.json'), JSON.stringify(v)).catch(() => {});
    if (!busy) tick();
    return EP_EVERY_MS;
  } catch (e) { LOGK('ep failed', 'expected points read failed:', e && e.status ? `GitHub returned ${e.status}` : e && (e.net || e.timeout || e.backoff || e.unreadable) ? plain('github', e) : (e && e.message) || 'unknown'); return EP_RETRY_MS; }
}
const epLoop = (ms = EP_FIRST_MS) => { clearTimeout(epTimer); epTimer = setTimeout(async () => { if (!loopsOn) return; let next = EP_RETRY_MS; try { next = await loadEp(); } catch {} epLoop(next); }, ms); if (epTimer.unref) epTimer.unref(); };
const epOn = () => !!epS && epS.season === Number(cfg.season);
// The league's points per stat for a position (ep.js weights), rebuilt when the league settings object changes.
function epW(pos) {
  const items = (stCache && stCache.v.settings && stCache.v.settings.scoringSettings && stCache.v.settings.scoringSettings.scoringItems) || null;
  if (!epWC || epWC.items !== items) epWC = { items, by: {} };
  return epWC.by[pos] || (epWC.by[pos] = EP.weights(items, pos));
}
// A player's actual-vs-expected summary (player.ep) or null: memoised per player, scoring and team, so the tick only looks it up.
function epFor(id, full, pos, ab) {
  if (!epOn() || !(pos === 'QB' || pos === 'RB' || pos === 'WR' || pos === 'TE')) return null;
  const w = epW(pos), key = `${id}|${ab}|${w.key}`;
  if (epMemo.has(key)) return epMemo.get(key);
  if (epMemo.size >= 4000) epMemo.clear();
  const p = EP.find(epS, { full, pos, ab }), v = p ? EP.summary(p, w, epS.thru) : null;
  epMemo.set(key, v);
  return v;
}
const kickAll = () => Promise.all([LOOPS.nfl.go(), LOOPS.kalshi.go(), LOOPS.meta.go(), LOOPS.score.go()]);
let sweepTimer = null, statTimer = null, healthTimer = null;
const startLoops = () => {
  loopsOn = true; kickAll(); LOOPS.fa.go(); updLoop(UPD_FIRST_MS); wxLoop(); epLoop();
  sweepTimer = setInterval(sweepCaches, 600000); statTimer = setInterval(logNetStats, 60000); healthTimer = setInterval(logHealth, HEALTH_MS);
  for (const t of [sweepTimer, statTimer, healthTimer]) if (t.unref) t.unref();
};
// Once a minute, and only for a minute in which a request failed or had to be retried: per host how many requests worked, failed and
// were retried, with the median and slowest time. This is what tells a blip from an outage in main.log. HTTP answers that only refuse one
// request (404 for a prop series not listed yet, net.js h4xx) are not failures: they never cause the line, and show on it as "4xx N".
// Every minute's counts also add up into the hourly health line.
function logNetStats() {
  const st = net.takeStats(), bad = Object.entries(st).filter(([, x]) => x.fail || x.retried);
  for (const [h, x] of Object.entries(st)) { const a = health.req[h] || (health.req[h] = { ok: 0, fail: 0, h4xx: 0 }); a.ok += x.ok; a.fail += x.fail; a.h4xx += x.h4xx || 0; }
  if (bad.length) LOG('net 60s:', bad.map(([h, x]) => `${h} ok ${x.ok} failed ${x.fail} retried ${x.retried}${x.h4xx ? ' 4xx ' + x.h4xx : ''}${x.p50 != null ? ` p50 ${x.p50} ms max ${x.max} ms` : ''}`).join('; '));
}
// ---------- health line (once an hour) and quit line ----------
// Counts only, no names: uptime, memory (RSS, JS heap), requests per host in the hour (ok / failed / 4xx answers), snapshot build time
// (p50 / max) and the size of the last snapshot. With the quit line ("quit: <reason>, up N min") a restart can be explained from main.log.
const HEALTH_MS = 3600000, health = { build: [], req: {} }, bootAt = Date.now();
let snapKB = 0;
const upMin = () => Math.round((Date.now() - bootAt) / 60000);
function healthLine() {
  const m = process.memoryUsage(), b = health.build.slice().sort((x, y) => x - y), mb = v => Math.round(v / 1048576);
  const req = Object.entries(health.req).map(([h, x]) => `${h} ${x.ok}/${x.fail}${x.h4xx ? '/' + x.h4xx + ' 4xx' : ''}`).join(', ') || 'none';
  health.build = []; health.req = {};
  return `health: up ${upMin()} min, rss ${mb(m.rss)} MB, heap ${mb(m.heapUsed)} MB, build p50 ${b.length ? b[b.length >> 1] : '-'} ms max ${b.length ? b[b.length - 1] : '-'} ms, snapshot ${snapKB} KB, requests ok/failed ${req}`;
}
const logHealth = () => LOG(healthLine());
let quitWhy = '';
const noteQuit = why => { if (!quitWhy) quitWhy = why; };
// After the system wakes up or comes back online: refresh everything now instead of waiting out each loop's timer (league meta up to a
// minute, free agents up to ten). The first attempts may still fail while the network comes up; the loops then retry by themselves.
function wake(why) {
  if (!loopsOn) return;
  LOG('wake:', why);
  ckDirty();
  // failures from before the pause say nothing about now: each source gets its full grace period again
  for (const s of Object.values(SRC)) { s.fails = 0; s.failAt = 0; }
  for (const b of Object.values(espnBad)) { b.fails = 0; b.failAt = Date.now(); }
  setTimeout(() => { if (loopsOn) { tick(true); if (!faC || Date.now() - faC.t > 300000) LOOPS.fa.go(); } }, 1500);
}
let wasOnline = true;
const watchOnline = () => { const on = online(); if (on && !wasOnline) wake('back online'); wasOnline = on; };

// ---------- cache bounds ----------
// Nothing here is persisted. Every cache is bounded by one of three rules, applied every 10 minutes:
//   per NFL game (keyed by ESPN event id): boxCache, statsCache, driveCache, drivesCache, kliveCache, histCache, pmCache, playRing, ringSeen
//       -> dropped once the game is no longer on the scoreboard (at most one week of games, about 16);
//   per Kalshi event / Polymarket slug: lineCache, propCache, kickC (kickoff prices of the rostered players' rungs), dstMkt, pmPropCache, msCache
//       -> dropped when not asked for in CACHE_IDLE_MS (anything still shown is asked for at least every 5 minutes);
//   per player or ticker the user opened: bioCache, logCache, mhCache, projRb (a player's rebuilt projection history: 10 minutes after
//       his chart was last asked for)
//       -> dropped when older than CACHE_IDLE_MS / 10 minutes, and never more than CACHE_MAX_N entries.
// wxC (one weather reading per outdoor game, weather.js) drops a reading two days after it was taken.
// epS (the expected-points store, ep.js) is one object per season, replaced every 12 hours; epMemo (one summary per player seen) is cleared with it and at 4000 entries.
// weeklyC (each rostered player's weekly projections for the season simulation) is one entry, replaced every 10 minutes and cleared with the league.
// projMem (recorded projection history) holds one fantasy week: at most PH.MAX_PTS points for each player of the matchups looked at.
// histMem (win-probability series) drops series with no point in CACHE_IDLE_MS (re-read from disk if wanted again); sxById (per-player
// stat lines), actById (per-player raw stat line this week) and eligById (per-player ESPN eligibleSlots) are rebuilt when the fantasy week changes. Bounded elsewhere: feed (FEED_MAX), lastAct (cleared each week), net.js hosts
// (a fixed handful), the *Busy / *Queued maps (deleted when their request ends), the log files (logfile.js).
const CACHE_IDLE_MS = 6 * 3600000, CACHE_MAX_N = 300;
let sweptSp = null;
function sweepCaches() {
  const now = Date.now(), at = c => (c && (c.tried || c.t)) || 0;
  const idle = (o, ms) => { for (const k in o) if (now - at(o[k]) > ms) delete o[k]; };
  const cap = (o, n) => { const ks = Object.keys(o); if (ks.length > n) ks.sort((a, b) => at(o[a]) - at(o[b])).slice(0, ks.length - n).forEach(k => delete o[k]); };
  if (nflC && nflC.v.length) {
    const on = new Set(nflC.v.map(g => String(g.id)));
    for (const o of [boxCache, statsCache, driveCache, drivesCache, kliveCache, histCache, pmCache, playRing, ringSeen]) for (const k in o) if (!on.has(k)) delete o[k];
  }
  for (const o of [lineCache, propCache, kickC, dstMkt, pmPropCache, msCache]) idle(o, CACHE_IDLE_MS);
  idle(wxC, 2 * 86400000);
  idle(bioCache, CACHE_IDLE_MS); idle(logCache, 600000); idle(mhCache, 600000);
  for (const k in projRb) if (!projRb[k].busy && now - (projRb[k].seen || 0) > 600000) delete projRb[k];
  for (const o of [bioCache, logCache, mhCache]) cap(o, CACHE_MAX_N);
  for (const k in histMem) { const h = histMem[k], last = h[h.length - 1]; if (!histRw[k] && (!last || now - last.t > CACHE_IDLE_MS)) delete histMem[k]; }
  const sp = scoreC ? scoreC.sp : null;
  if (sp !== sweptSp) { if (sweptSp != null) for (const o of [sxById, eligById, actById]) for (const k in o) delete o[k]; sweptSp = sp; }
}

// Forget everything that belongs to the previous league, season or account (league/season change, logout, account switch).
function resetLeagueData(why) {
  epoch++;
  if (loopsOn) epLoop(5000);   // another season has its own expected-points file (the same season makes no request)
  stCache = null; viewWeek = null; proMap = null; proSp = null; seasonCache = null; weeklyC = null; scoreC = null; lastH = null; fantasyErr = null; faC = null; faView = null; faErr = null; faCtx = null; faOpenId = null;
  for (const k in espnBad) delete espnBad[k];
  feed.length = 0; feedPend.length = 0; feedWeek = null; feedPrimed = false; focusTid = null; prevSnap = null;
  for (const o of [lastAct, histMem, logCache, sxById, eligById, actById, projMem, projRb]) for (const k in o) delete o[k];
  for (const k in histRw) { clearTimeout(histRw[k]); delete histRw[k]; }
  Object.assign(SRC.espn, { ok: true, lastOk: null, err: null, fails: 0, failAt: 0 });
  LOG('league data reset:', why);
}

// ---------- snapshot ----------
// SNAPSHOT CONTRACT (fields added or changed by the reliability package; all other fields are unchanged):
//   transport  IPC 'data' carries the snapshot as ONE JSON STRING (JSON.stringify(snap)); the renderer parses it (it also accepts an object,
//              which is what the QA and smoke harnesses send). A structured copy of the object cost the renderer about 40 ms a second.
//   seq        number, increases by one per snapshot BUILT (one per tick). A build that equals the last snapshot sent in everything except
//              seq, t, buildMs and sources.*.lastOk is not sent, but at least one snapshot goes out every HEARTBEAT_MS (5 s), so the renderer
//              can tell "nothing changed" from "the app stopped". seq may therefore skip numbers; it never goes back within one run of the
//              app, so the renderer drops a snapshot whose seq is a little lower than the last one shown (a far lower one is a new run).
//   buildMs    how long the snapshot took to assemble in the main process.
//   leagueId   the league id in use. seasonYear: the season in use (cfg 0 = auto). (snap.season is still the Monte Carlo object.)
//   sources    { espn, nfl, kalshi, pm }, each { ok: boolean, lastOk: ms timestamp | null, err: short plain-English string | null, backoff: boolean }.
//              espn = ESPN Fantasy (league data), nfl = ESPN scoreboard, kalshi = Kalshi game prices, pm = Polymarket.
//              ok turns false only when the source has been failing for a sustained period (see FAIL: 3 runs in a row and 45 to 60 s
//              without a success), or at once when ESPN answers 401/403/404; a single failed request changes nothing here. err is set
//              only while ok is false and is never a URL. backoff is true while requests to that service are paused after HTTP 429/503.
//   auth       'ok' | 'signedOut' (no cookies) | 'notMember' (cookies present, ESPN answers 401/403) | 'leagueNotFound' (404) | 'noLeague' | 'expired'
//              | 'error' (another failure and no last good data). needLogin === (auth === 'signedOut').
//   stale      true when the league part is served from last good data because ESPN is failing (sources.espn.ok === false, so sustained).
//              snap.league, standings, me/op, feed, season stay populated from that last good data.
//   teams      [{ id, name, abbrev, logo }] whenever the league has loaded. logo (also me/op/league/season) is '' unless ESPN serves it (guards.js teamLogo).
//   myId       the valid pick (cfg.pick: this league, season and account, team exists), else the team owned by the signed-in ESPN account, else null (never a default).
//   needTeam   true when the league loaded but myId is null. Then me/op/alerts/swings/props/byGame are only present for a matchup picked
//              from the strip (focusId); league, standings, games, season and feed (mine/opp false) are still populated.
//   bye        true when myId is set and that team has no opponent this matchup period (me/op are absent unless another matchup is focused).
//   errors     short human strings worth a banner (auth problems, or the err of a source that is failing, i.e. whose ok is false).
//   hist       win-probability points for the focused matchup, at most about 600 (older points thinned, recent dense).
// Round 2 additions (nothing removed or renamed):
//   cfg:get teamId   the valid explicit pick's team id or 0 (a pick counts only for the same league, season and signed-in account); cfg:set {teamId: N > 0}
//              stores a pick for the current league/season/account, {teamId: 0} clears it ("detect from my login").
//   feed[]     each item: play (the text of the play that fits the change, seen within 3 min, or ''), playKey (that play for that player) and
//              playId (that play, shared by every player on it; the Kalshi and the ESPN wording of one play are one play), both only when matched.
//              Flags: td:true + scorer:boolean (a touchdown of at least 4 points for the scorer or the passer of that play; scorer is false for the
//              passer; a D/ST scores on its own defensive or return touchdown), kind:'xp' (a kicker on a touchdown play, never td). st: when a row
//              became a touchdown after it was first sent (its text came after its points, or the touchdown joined its yards); the renderer
//              celebrates it then, once. A play fits only when its name, its kind and its size fit the change (playMatches, playSized).
//              With no fitting play exactly one of: unmatched:true (waiting up to 90 s for its play, a loss as much as a gain; after that a gain
//              of 2+ points), corr:true (no play came in 90 s and under 2 points, a loss included), allowed:true (a negative D/ST change: points or
//              yards allowed), catchup:true (the change covers a gap: the scores were not read for 90 s or more, or it is
//              the first comparison after a restart; never a play, never td, never announced). A negative change with a fitting play (interception,
//              lost fumble, loss, missed kick) carries that play and none of these flags. rev:true: a touchdown that was taken back (td removed).
//              Only the two sides of a real matchup have items (a team on a playoff bye has none). t is the tick's time (snap.t), the time of the
//              snap.hist point that already holds the change.
//              A later change to the same player and play within a minute (any time for a touchdown) updates the item's d / act / tot in place
//              (its t is unchanged); a row whose points all came off is removed.
//              clk: the game clock when the change was seen ("Q2 4:12", "OT 3:05", "Half"), or null (game not in progress, or a catch-up item);
//              the renderer shows it, or the time of day of t, never an age.
//   player.mktSkip   [{ label, line, p, reason }] priced prop ladders the projection did not use ('only one price point' | 'quote too wide' | 'implausible' | 'prices only cover the low end');
//              present on a roster player even when player.mkt is absent. See also the MARKET CONTRACT in mktprice.js.
//   props rung.src   'mid' | 'last' | 'ask' | 'bid' | 'settled' | 'box'; rung.miss also for a final game whose box score did not reach the strike.
//   props      { me, op }: one row per starter who has prop items, { id, n, pos, slot, head, ab, state, clock, kick, act, box }. The items themselves
//              are NOT repeated here: they are propsById[id] (the same arrays used to travel twice, about 120 KB a second).
//   season     adds assumptions (plain sentence on who is left out of the lineup), degraded ('playoff weeks beyond the NFL schedule' when set),
//              rounds may differ in length (bracket.rounds[].name carries each round's weeks). Any-league additions (w4a): divs ({ teamId: divisionId },
//              only when division winners are seeded first), complete (true once the championship is decided: every bracket game is real),
//              bracket game as / bs (real score of a decided game, points so far of one in progress) and live (game in progress); nPO 0 = no playoffs.
//   week       the NFL week (scoring period). matchupPeriod: the fantasy matchup period (keys of the win-chance history). mpWeeks: the NFL
//              weeks of that matchup period; weeksLeft: how many come after this one (>0: the matchup is not over even when every starter
//              is done; side.live and the win chance then include one week of ESPN's projection of the current starters per week left).
//              Never past the league's last week (status.finalScoringPeriod, SIM.capPeriod): after it, week / matchupPeriod are that last
//              week's, and seasonOver is true (the game shown is the last one, with its final score). round: the playoff round of the focused
//              matchup ('Quarterfinal' … 'Championship', 'Round of 16', 'Consolation'; SIM.roundOf), null in the regular season.
//   season.standings[].sure  the odds of that row that are settled ('po', 'bye', 'fin', 'champ'): only those may print 0% / 100%.
//   player.slotName  from the one slot table (freeagents.js SLOTS): every ESPN slot has a label, an unknown id is "Slot N".
//   player.el  (me/op rosters) the league's starting slot ids (lineupSlotCounts, not bench or IR) this player may fill (FA.canPlay): the
//              renderer's "points left on the bench" recap (bench.js) finds the best lineup with it. [] when the league sends no slot counts.
//   me/op rec  W-L, plus -T when the team has a tie. playoff: playoffTeamCount (0 = no playoffs).
//   gamelog rows for a K or D/ST add brk { head, items:[{ l, n, pts, text }] } when the weekly entry has appliedStats.
//   fa         free agents (freeagents.js): { t (ms the ESPN list was read, null while loading), week, loading, err (plain string | null),
//              pos (the positions the league's lineup can hold, e.g. ['QB','RB','WR','TE','K','D/ST'], or null when unknown), rows, dst }.
//              rows = available skill players and kickers, dst = every D/ST (status 'T' + owner when rostered). Each row: best (the headline
//              number) and src ('market' Kalshi prop ladders | 'model' D/ST model | 'espn' | 'final' | 'bye'), espn, avg, own, ownChg, status
//              ('FA' | 'W' waivers | 'T'), vs, kick, kickTs (kickoff ms, AM-02), clock, mkt { mean, p10, p90, quality, cov, asOf },
//              model { mean, p10, p90, src, opp, oppPts, tdSrc, tdP, asOf } (D/ST only; the parts, tiers and ladder travel only in faPlayer),
//              up { d, n, slot, val, empty?, bye?, bench?, espn?, mixed? } vs the player of MY best lineup (starters and bench who have not
//              kicked off, TB-01) he would push out, whatever matchup is focused (an empty lineup slot or a starter on bye counts as 0;
//              bench: that player sits on my bench now, slot is the one he would fill). up.espn: one side had no market number, so both sides are
//              ESPN's projection; up.mixed: the two numbers are of different kinds and ESPN's was missing.
//              The rows are rebuilt every 4 s only while the Free agents tab or a free agent's page is or was just on screen (IPC faview,
//              faopen) or a game is on; otherwise once a minute from cached prices, with no Kalshi request made for them. A rostered D/ST's
//              points come from the league data the lineups use (LD-06).
//   faPlayer   the free agent (or D/ST) whose page is open (IPC faopen(id); null closes): a full player object like a roster player, with fa { status, owner },
//              mkt (incl. det) or model (full: parts, tiers, ladder [{ x, p, src, wide, fit? }]); his prop items are in propsById. Absent when none
//              is open. { id, gone: true } when that player is no longer in the list (added by someone, or out of ESPN's top N).
//   alerts     lineup alerts as data, never HTML (the renderer writes the sentence and escapes the strings): [{ lvl: 'red' | 'warn', kind, n, ... }],
//              kind 'bye' | 'out' { n, slot } (a starter on bye / ruled out), 'swap' { n, pts, over, overPts, slot, d } (a bench player projects
//              more than a starter he can replace; any slot incl. RB/WR, WR/TE and OP), 'inj' { n, inj } (a starter with an injury tag).
// December 2026 audit additions:
//   player.live / side.live   the ONE "projected" number (liveproj.js): final or bye = points scored; not kicked off = ESPN's projection (0 when out);
//              in progress = points so far + ESPN's projection x the share of the game left; a D/ST in progress = the live D/ST model
//              (dstproj.projectLive). side.live = the sum over the starters. player.liveSrc says which: 'final' | 'bye' | 'espn' | 'live' | 'model';
//              a D/ST in progress also carries liveModel { mean, p10, p90, oppNow, oppPts, oppSrc, banked, pa, ya, toCome }.
//              A D/ST of me/op that has not kicked off carries model: the full D/ST model (dstproj.js, as faPlayer.model) once the
//              free-agent list is loaded (TB-06); model output, never ESPN's number.
//              side.espn is ESPN's own live team projection and is only ever shown under ESPN's name.
//   player.g   in progress: + oppPts (the opponent's score now) and oppFinal (its final score implied by the cached Kalshi spread/total, when fresh).
//   fa rows    src also 'partial' (mostly ESPN: only touchdown ladders, or under half of the points to come, are priced; mkt.tdOnly / mkt.mktShare say which)
//              and 'live' (in progress, no market: the app's estimate, not ESPN's). A D/ST in progress is 'model' with
//              model { mean, p10, p90, live: true, oppPts, oppSrc }.
// Round 3 wave 1 (projections):
//   player.live  a starter ruled OUT whose game is in progress counts his points so far only (as before kickoff, 0); so does player.done
//              'market' (present only then): in a game in progress every unreached rung of his Kalshi ladders is at the floor (no bid,
//              ask 1-2c; mktproj.marketDone), so the market prices nothing more. A market reading, never injury news; he gets no player.mkt then.
//   side.sd / snap.wp  each player's spread is liveproj.playerSd: (0.5 x full-game projection + 2.5) x sqrt(share of the game left), a live
//              D/ST's from its model's P10-P90; the win chance is a step only when no spread is left, so it runs on to 0 or 1 with the clock.
//   byeTeam    TB-10: only when bye and no matchup is focused, my roster alone { id, name, abbrev, logo, rec, act, live, S, bn } (players as
//              in me.S, with props, mkt and dis), so Players and Projections show it; its points count in no matchup this period.
//   me/op empty  [{ slot, slotName }] the league's starting slots this lineup leaves empty ([] when none, or when the league sends no slot counts).
//   alerts     kind 'empty' { slot, n?, id?, pts? }: a starting slot of mine is empty while the week is being played; n / id / pts name the
//              best bench player who may fill it and has not kicked off (absent when there is none).
// Market vs ESPN (disagree.js, acclog.js):
//   player.dis  { d, pct, flag: 'up' | 'down' | null, big, thin, why?: { label, kind, mkt, espn, pts } }: the market-implied projection minus ESPN's
//              projection, league scoring, only before kickoff and never for a player who is out. flag: the gap is at least 2 points and 15% of
//              ESPN's number and the market projection can carry it (quality 'good', not touchdown ladders alone, at least half of the points
//              priced); big: 4 points and 25%; thin: the market number is the weak one (never flagged). why: the priced stat behind most of the
//              gap (roster players and faPlayer only). Free-agent rows carry dis too (without why). Model output: always labelled as such.
//   alerts     kind 'swap' adds id / overId and, when both players have a flag-grade market projection, mktD (the market's lead of the bench
//              player over the starter; negative = the market has it the other way). kind 'mktswap' { n, pts, over, overPts, slot, d, espnD }:
//              the market projects a bench player at least 2 points above a starter he can replace and ESPN's projections alone did not
//              say so (pts / overPts / d are market numbers, espnD is ESPN's lead for the same pair).
//   acc        the season's scorecard { n, mkt, espn, tie, maeMkt, maeEspn, weeks, flagged: { n, mkt, espn, tie } }: of the players whose last
//              reading before kickoff was logged and whose game is final, how often the market number / ESPN's was closer to the points scored
//              (thin readings and ones taken over 24 h before kickoff are left out). Kept in accuracy.json; absent before a league is set.
//   errors     also 'Settings file was unreadable and has been reset' (once) and 'Fantasy Live had a problem reading the latest data' (a failed build repeats the last good snapshot with this appended).
//   auth       also 'noLeague' (signed in, no league chosen yet: there is no default league, CO-04) and 'expired' (ESPN answers 401/403 for a
//              league this account has loaded before: the sign-in has expired, CO-11; 'notMember' only for a league it never loaded).
//              leagueId is null while no league is chosen. seasonAuto: the season setting is "auto". seasonBack: season on auto, ESPN had no
//              league for the auto season, so seasonYear is the season before (CO-12); with auth 'leagueNotFound' both seasons were tried.
//   player.g   ppd: true for a game ESPN lists as postponed: state 'PRE', frac 1, the projection kept (a cancelled game is 'FINAL'; RL-13).
//   update     { v, url } when GitHub has a newer release than this app (update.js; checked at start and every 6 h); absent otherwise.
//   game.drive / game.drives  every play's s / e is in the field frame (yards from the away goal line; drives.js). drives (the list, no plays)
//              is also sent for a final game whose list was read while it was on the scoreboard (GC-06); drive (the current one) only live.
// Weather (weather.js; Open-Meteo forecast by stadium, read every 30 minutes):
//   game.wx    absent when unknown (neutral site, no reading yet, game over). { roof: 'dome' | 'retract' } indoors.
//              { roof: 'open', temp (°F), wind (mph, sustained), rain (mm over the game), snow (inches over the game), k } outdoors:
//              k lists the material conditions that hold ('rain' 6 mm+, 'snow' 0.5 in+, 'wind' 20 mph+, 'cold' 20°F or colder), [] otherwise.
// Round 3 wave 4 (other league types, the team picker):
//   leagueType  present only for a league that is not head-to-head points (ESPN scoringSettings.scoringType, e.g. 'TOTAL_POINTS',
//              'H2H_CATEGORY', 'ROTO'): no matchup is drawn (me/op absent, bye false, season null, no feed items); teams, standings and fa stay.
//   predraft   { at: draft time in ms | null } while the league has not drafted (draftDetail.drafted false): the same, no matchup or simulation.
//   ownTeams   [teamId, ...] when the signed-in login manages more than one team and there is no valid pick: myId is null and needTeam true,
//              the picker offers these teams only.
//   teams[].mgr  the manager's ESPN display name, only for a team whose name another team of the league shares (never logged).
//   fa.unlisted  ['defensive players' | 'punters' | 'head coaches'] the league's lineup holds but the free-agent list does not fetch.
//   player.g.unk  true when the player's NFL schedule is unknown (the pro-schedule read failed, or no NFL team): state 'PRE', frac 1, no
//              kickoff, never 'BYE' (MC-10).
//   player.wx  { m, k }: the weather factor applied to this player's ESPN-based number (player.live, a free agent's best with src 'espn'
//              or 'live', the ESPN parts of a D/ST model) and the condition behind it. player.proj and every market number are never adjusted.
//              Absent when nothing applies. The lineup alert 'swap' compares the app's projection (weather included) on both sides.
// Expected points (ep.js; ffopportunity's weekly file, read every 12 hours, usually one week behind):
//   ep         { thru }: the newest NFL week the file covers. Absent until the file has been read for this season.
//   player.ep  { g, act, exp, d, tdA, tdE, thru, l?: { g, act, exp, d, tdA, tdE, from, to }, flag?: 'buy' | 'hot' } on roster players, free-agent
//              rows and faPlayer (QB, RB, WR, TE the file knows): points per game actually scored and expected from the workload, both in
//              the league's scoring from the same stats (fumbles, return scores and bonuses in neither), d = act - exp, touchdown totals;
//              l is the last 4 games within the last 6 weeks of data. Model output from a public model: always labelled as such.
//   gamelog    rows carry xp (expected) and xa (actual from the same stats) for the weeks the file has, and the result carries ep (as above).
async function buildSnapshot() {
  const t0 = Date.now();
  const snap = { seq: ++seq, t: t0, errors: cfgNotice ? [cfgNotice] : [], needLogin: false, auth: 'ok', stale: false, needTeam: false, bye: false, leagueId: cfg.leagueId || null, seasonYear: cfg.season, seasonAuto: !seasonSetting, seasonBack };
  cfgNotice = '';
  const nfl = (nflC ? nflC.v : []).map(g => ({ ...g })), kal = kalC ? kalC.v : [];
  const nLive = nfl.filter(g => g.state === 'in').length, kliveTtl = Math.max(2500, 500 * nLive);
  const nflByAb = {};
  for (const g of nfl) { nflByAb[g.home.ab] = g; nflByAb[g.away.ab] = g; const wx = wxOf(g, t0); if (wx) g.wx = wx; g.kalshi = kalshiFor(g, kal); if (g.kalshi) g.kalshi.asOf = kalC.t; if (g.state === 'in' || (g.state === 'pre' && new Date(g.date) - Date.now() < 900000)) g.klive = kliveCached(g, kliveTtl); }

  const driveRows = g => drivesCache[g.id].map(x => ({ id: x.id, ab: x.ab, logo: x.logo, away: x.away, desc: x.desc, result: x.result, isScore: x.isScore, q: x.q, startText: x.startText, endText: x.endText, n: x.plays.length }));
  for (const g of nfl) if (g.state === 'in') { const c = boxCache[g.id]; if ((!c || Date.now() - c.t > 8000) && !boxBusy[g.id]) { boxBusy[g.id] = 1; boxFor(g).catch(() => {}).finally(() => { delete boxBusy[g.id]; }); } if (driveCache[g.id]) g.drive = driveCache[g.id]; if (drivesCache[g.id]) g.drives = driveRows(g); }
    // GC-06: a final game keeps its drive list (the plays come over the drive IPC) for as long as the game is on the scoreboard
    else if (g.state === 'post' && drivesCache[g.id] && drivesCache[g.id].length) g.drives = driveRows(g);
  for (const g of nfl) if (g.state !== 'pre') ringUpdate(g, t0);
  feedSettle(t0);
  const ck = await espnCookies();
  if (curSwid && ck.swid && ck.swid !== curSwid) resetLeagueData('account changed');
  if (ck.swid) curSwid = ck.swid;
  let F = null;
  if (!haveCookies(ck)) snap.auth = 'signedOut';
  else if (!cfg.leagueId) snap.auth = 'noLeague';
  else {
    const st = fantasyErr && fantasyErr.status;
    if (st === 401 || st === 403) snap.auth = leagueSeen() ? 'expired' : 'notMember';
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
    snap.week = F.sp; snap.matchupPeriod = F.mp; snap.mpWeeks = F.mpWeeks; snap.weeksLeft = F.restN; snap.leagueName = F.leagueName; snap.myId = F.myId; snap.needTeam = F.myId == null;
    snap.teams = Object.values(T).map(t => ({ id: t.id, name: t.name, abbrev: t.abbrev, logo: t.logo, ...(t.mgr ? { mgr: t.mgr } : {}) }));
    if (F.owned) snap.ownTeams = F.owned;
    if (F.ltype) snap.leagueType = F.ltype;
    if (F.predraft) snap.predraft = F.predraft;
    // AL-01: ESPN is past the league's last week (the matchup shown is the last real one, with its final score). TB-03 / DC-07: the
    // playoff round of the focused matchup ('Quarterfinal' … 'Championship', 'Consolation'; null in the regular season).
    snap.seasonOver = F.over;
    // The week switcher: weekNav = { cur: ESPN's current week, next: the week after it that can be looked at } (absent when there is
    // none: the league's last week, a finished season). ahead: this snapshot shows that next week (snap.week is it); nothing has been
    // played in it, so it has no point feed and no "if this week plays out". tbd: my matchup of that week is not set yet (byeTeam is my roster).
    if (stCache && stCache.next != null) snap.weekNav = { cur: stCache.real.scoringPeriodId, next: stCache.next };
    if (F.ahead) { snap.ahead = true; if (F.tbd) snap.tbd = true; }
    snap.round = my && my.h && my.a ? SIM.roundOf({ mp: F.mp, regN: F.regN, nPO: F.playoff, tier: my.tier && my.tier !== 'NONE' ? my.tier : F.ms.some(m => m.tier === 'WINNERS_BRACKET') ? 'CONSOLATION' : my.tier, pair: [my.h.id, my.a.id], bracket: seasonCache && seasonCache.bracket }) : null;
    if (my && my.h && my.a) {
      const meHome = my.h.id === fid, me = meHome ? my.h : my.a, op = meHome ? my.a : my.h;
      const wp = meHome ? my.wp : 1 - my.wp;
      const pack = (s) => ({ id: s.id, name: T[s.id].name, abbrev: T[s.id].abbrev, logo: T[s.id].logo, rec: recOf(T[s.id]), streak: T[s.id].streak, act: s.act, live: s.live, espn: s.espnProj, leftN: s.leftN, liveN: s.liveN, doneN: s.doneN, sd: Math.sqrt(s.varr), S: s.S, bn: s.bn, empty: s.empty, winProb: s.winProb });
      snap.me = pack(me); snap.op = pack(op); snap.wp = wp;
      const key = `${cfg.season}-${cfg.leagueId}-${fid}-w${F.mp}-espn`;
      snap.hist = me.winProb != null ? histForSnap(pushHist(key, { t: snap.t, wp: me.winProb, me: me.act, op: op.act })) : [];

      // lineup alerts: data only (the renderer writes the sentence and escapes every string); see the SNAPSHOT CONTRACT
      const alerts = [];
      for (const s of me.S) if (s.g.state === 'BYE' || (s.out && s.g.state === 'PRE')) alerts.push({ lvl: 'red', kind: s.g.state === 'BYE' ? 'bye' : 'out', n: s.n, slot: s.slotName });
      const used = new Set();
      for (const s of me.S.filter(x => x.g.state === 'PRE').sort((a, b) => a.live - b.live)) {
        const best = me.bn.filter(b => b.g.state === 'PRE' && !b.out && !used.has(b.id) && FA.canPlay(s.slot, b.pid, eligById[b.id]) && b.live > s.live + 1.5).sort((a, b) => b.live - a.live)[0];
        if (best) { used.add(best.id); alerts.push({ lvl: 'warn', kind: 'swap', id: best.id, overId: s.id, n: best.n, pts: best.live, over: s.n, overPts: s.live, slot: s.slotName, d: best.live - s.live }); }
      }
      for (const s of me.S) if (s.inj && !s.out && s.inj !== 'ACTIVE' && s.g.state === 'PRE') alerts.push({ lvl: 'warn', kind: 'inj', n: s.n, inj: s.inj });
      // an empty starting slot scores nothing (MC-04): named while the week is still being played, with the best bench player who may
      // fill it and has not kicked off (n / id / pts; absent when nobody can)
      if ([...me.S, ...me.bn].some(x => x.g.state === 'PRE' || x.g.state === 'LIVE')) for (const e of me.empty) {
        const best = me.bn.filter(b => b.g.state === 'PRE' && !b.out && !used.has(b.id) && FA.canPlay(e.slot, b.pid, eligById[b.id])).sort((a, b) => b.live - a.live)[0];
        if (best) used.add(best.id);
        alerts.push({ lvl: 'red', kind: 'empty', slot: e.slotName, ...(best ? { n: best.n, id: best.id, pts: best.live } : {}) });
      }
      snap.alerts = alerts;
      snap.swings = [...me.S.map(x => ({ ...x, who: 'me' })), ...op.S.map(x => ({ ...x, who: 'op' }))].filter(x => x.rem > 0.2).sort((a, b) => b.rem - a.rem).slice(0, 6);

      // per-game net for root-for
      const byGame = {};
      for (const [who, s] of [['me', me], ['op', op]]) for (const p of s.S) {
        const g = p.g.gid && nflByAb[p.g.ab]; if (!g) continue;
        relevant.add(g.id);
        const o = byGame[g.id] || (byGame[g.id] = { gid: g.id, net: 0, me: [], op: [] });
        o[who].push({ id: p.id, n: p.n, act: p.act, live: p.live, rem: p.rem, pos: p.pos, ab: p.g.ab });
        o.net += (who === 'me' ? 1 : -1) * p.rem;
      }
      snap.byGame = byGame;
    }
    const slim = p => ({ id: p.id, brk: p.brk, n: p.n, full: p.full, pos: p.pos, slotName: p.slotName, act: p.act, proj: p.proj, live: p.live, liveSrc: p.liveSrc, ...(p.wx ? { wx: p.wx } : {}), g: p.g, head: p.head, out: p.out, inj: p.inj, box: p.box });
    const sideOut = sd => ({ id: sd.id, name: T[sd.id].name, logo: T[sd.id].logo, rec: recOf(T[sd.id]), streak: T[sd.id].streak, act: sd.act, live: sd.live, espn: sd.espnProj, winProb: sd.winProb, S: sd.S.map(slim), bn: sd.bn.map(slim) });
    snap.league = F.ms.filter(m => m.h && m.a).map(m => ({ h: sideOut(m.h), a: sideOut(m.a), wp: m.wp }));
    // point-change feed across the whole league
    const realM = F.ms.find(m => m.h && m.a && (m.h.id === F.myId || m.a.id === F.myId));
    const opId = realM ? (realM.h.id === F.myId ? realM.a.id : realM.h.id) : null;
    if (!F.ahead && feedWeek !== F.sp) feedRestore(F.sp);   // per NFL week: a two-week matchup starts each week's player points from zero
    const mOf = {}; for (const m of F.ms) if (m.h && m.a) { mOf[m.h.id] = [m.h, m.a]; mOf[m.a.id] = [m.a, m.h]; }
    // A change seen after a gap in the readings (sleep, outage: more than FEED_GAP_MS between two reads of the scores) or in the first
    // comparison after a restore covers plays nobody watched: it is a catch-up item, with no play guessed and nothing announced.
    const readAt = scoreC ? scoreC.t : t0;
    const catchup = feedFirst || (feedReadAt != null && readAt - feedReadAt > FEED_GAP_MS);
    feedCatchup = false;
    // A side with no opponent this period (a playoff bye) has no matchup row: its points matter to nobody (MC-09). An item is stamped with
    // the tick's time t0, the time of the win-chance reading (snap.hist) that already holds this change (gameday.js wpMove, AS-03).
    // (a week looked at ahead has no points yet: the feed, its saved file and the last readings stay those of the current week)
    if (!F.ahead) for (const m of F.ms) for (const sd of [m.h, m.a]) if (sd) for (const p of sd.S) {
      const prev = lastAct[p.id];
      if (prev != null && feedPrimed && m.h && m.a && Math.abs(p.act - prev) >= 0.05) {
        feedChange(p, p.act - prev, nflByAb[p.g.ab], { tid: sd.id, team: T[sd.id].name, tot: sd.act, oppName: T[mOf[sd.id][1].id].name, oppTot: mOf[sd.id][1].act, mine: sd.id === F.myId, opp: sd.id === opId }, t0, catchup);
        if (catchup) feedCatchup = true;
      }
      lastAct[p.id] = p.act;
    }
    if (!F.ahead) { feedPrimed = true; feedFirst = false; feedReadAt = readAt; }
    if (feed.length > FEED_MAX) feed.length = FEED_MAX;
    snap.feed = F.ahead ? [] : feed;
    if (!F.ahead && Date.now() - feedSaved > 10000) { feedSaved = Date.now(); feedSave(); }
    const ls = SIM.liveStandings(T, F.ahead ? [] : F.ms, seasonCache || { regN: F.regN, cur: F.mp }, seasonCache && Object.fromEntries(seasonCache.standings.map(r => [r.id, r.t || 0])));
    snap.standings = ls.rows; snap.standingsOff = ls.off;
    snap.playoff = F.playoff;
    if (!F.ltype && !F.predraft && (!seasonCache || Date.now() - seasonCache.t > 120000) && !seasonBusy && Date.now() - seasonTried > 20000) {
      seasonBusy = true; seasonTried = Date.now();
      const ep = epoch;
      seasonSim(F.ahead ? null : simMarket(F.ms, nfl, kal)).then(v => { if (v && ep === epoch) seasonCache = v; }).catch(e => { if (Date.now() - (failLogged.season || 0) >= 60000) { failLogged.season = Date.now(); LOG('season err', e && e.message); } }).finally(() => { seasonBusy = false; });
    }
    snap.season = F.ltype || F.predraft ? null : seasonCache;
    snap.bye = !!(F.myId != null && !realM && !F.ltype && !F.predraft);
    // TB-10: my team has no opponent this period (a playoff bye): my roster still travels, alone, so Players and Projections can show it
    // (its players' NFL games this week, which do not count in any matchup of mine)
    const mySide = snap.bye && !snap.me ? F.ms.flatMap(m => [m.h, m.a]).find(sd => sd && sd.id === F.myId) : null;
    if (mySide) snap.byeTeam = { id: mySide.id, name: T[mySide.id].name, abbrev: T[mySide.id].abbrev, logo: T[mySide.id].logo, rec: recOf(T[mySide.id]), act: mySide.act, live: mySide.live, S: mySide.S, bn: mySide.bn };
  }

  // Polymarket for games that matter (or live games if not logged in)
  const pmGames = nfl.filter(g => (relevant.size ? relevant.has(g.id) : g.state === 'in')).slice(0, 12);
  for (const g of pmGames) g.pm = pmCached(g);
  for (const g of pmGames) if (g.kalshi) g.kalshi = { ...g.kalshi, lines: linesCached(g) };
  snap.games = nfl.map(g => ({ ...g, mine: relevant.has(g.id) }));

  // player props for your starters (and theirs); on a bye (TB-10) for my roster alone
  const sides = snap.me ? [snap.me, snap.op] : snap.byeTeam ? [snap.byeTeam] : null;
  if (sides) {
    const byAb = {}; for (const g of nfl) { byAb[g.home.ab] = g; byAb[g.away.ab] = g; }
    // A player's game: the scoreboard game when it is this week's (p.g.gid), else the upcoming game from the pro schedule with its Kalshi
    // event (early in the week the scoreboard still holds last week's finished games: those are nobody's game, box score included).
    const schedMemo = {}, gOf = p => (p.g.gid ? byAb[p.g.ab] : schedGame(p.g, kal, schedMemo));
    const roster = [...sides.flatMap(sd => sd.S), ...sides.flatMap(sd => sd.bn)];
    const starterGames = [...new Set(sides.flatMap(sd => sd.S).map(p => gOf(p)).filter(Boolean))];
    const allGames = [...new Set(roster.map(p => gOf(p)).filter(Boolean))];
    // box scores: starters' games first, bench games too (live/final only)
    const boxGames = [...starterGames, ...allGames.filter(g => !starterGames.includes(g))].filter(g => g.state !== 'pre');
    const boxes = boxGames.map(g => { const c = boxCache[g.id]; const ttl = g.state === 'post' ? 600000 : 8000; if ((!c || Date.now() - c.t > ttl) && !boxBusy[g.id]) { boxBusy[g.id] = 1; boxFor(g).catch(() => {}).finally(() => { delete boxBusy[g.id]; }); } return c ? c.v : {}; });
    const box = Object.assign({}, ...boxes);
    for (const p of roster) if (box[p.id]) p.box = box[p.id];
    // live games first so their refresh isn't stuck behind pre-game ones in the queue
    const propGames = [...new Set([...starterGames, ...allGames])].filter(g => g.kalshi).sort((a, b) => (b.state === 'in') - (a.state === 'in'));
    const mk = {};
    for (const g of propGames) { const v = propsCached(g.kalshi.suffix, g.state === 'in', false, kickOf(g)); if (v) mk[g.kalshi.suffix] = v; }
    snap.propsById = {};
    // once a game has started its props are measured against their kickoff price (kickBaseCached), before that against 24 hours ago
    const kbOf = {}, kbWant = {};
    for (const p of roster) {
      const g = gOf(p); if (!g || !g.kalshi || !mk[g.kalshi.suffix]) continue;
      const k = g.kalshi.suffix, on = g.state !== 'pre';
      if (on && !(k in kbOf)) { kbOf[k] = (kickC[k] && kickC[k].map) || {}; kbWant[k] = { g, tk: [] }; }
      const it = pickProps(mk[k], p, on ? kbOf[k] : null); if (it.length) snap.propsById[p.id] = it;
      if (on) for (const i of it) for (const r of i.ladder) if (r.ticker && r.status === 'active' && !(r.ticker in kbOf[k])) kbWant[k].tk.push(r.ticker);
    }
    for (const k in kbWant) if (kbWant[k].tk.length || kickC[k]) kickBaseCached(k, new Date(kbWant[k].g.date).getTime(), kbWant[k].tk);
    // Polymarket anytime-TD: added as a second '1+' rung on the TD ladder (the engine averages same-line rungs)
    const pmp = {};
    for (const g of propGames.concat(allGames)) if (g.pm && g.pm.slug && !pmp[g.id]) pmp[g.id] = pmPropsCached(g.pm.slug, g.state === 'in') || {};
    snap.pmTdN = 0;
    const pmUsed = new Set();
    for (const p of roster) {
      const g = gOf(p), q = g && pmp[g.id] && pmp[g.id][norm(p.full)];
      if (!q || p.pos === 'K' || p.pos === 'D/ST') continue;
      const items = snap.propsById[p.id] || (snap.propsById[p.id] = []);
      let td = items.find(i => i.ser === 'KXNFLTD');
      if (!td) { td = { ser: 'KXNFLTD', label: 'TD', main: null, hit: null, ladder: [], pmOnly: true }; items.push(td); }
      td.ladder = td.ladder.concat([MPR.pmTdRung(q, g.pm.slug)]);
      snap.pmTdN++;
      pmUsed.add(p.id);
    }
    // Polymarket's other lines (yards, catches, passing TDs, 2+ TDs), each a rung of the same stat's ladder, in strike order
    for (const p of roster) {
      const g = gOf(p), c = g && g.pm && g.pm.slug && pmPropCache[g.pm.slug], ls = c && c.lines && c.lines[norm(p.full)];
      if (!ls || !ls.length || p.pos === 'K' || p.pos === 'D/ST') continue;
      const items = snap.propsById[p.id] || (snap.propsById[p.id] = []);
      for (const q of ls) {
        let it = items.find(i => i.ser === q.ser);
        if (!it) { const lab = MPR.PROP_SERIES.find(x => x[0] === q.ser); it = { ser: q.ser, label: lab ? lab[1] : q.ser, main: null, hit: null, ladder: [], pmOnly: true }; items.push(it); }
        it.ladder = it.ladder.concat([MPR.pmTdRung(q, g.pm.slug)]).sort((a, b) => (a.strike || 0) - (b.strike || 0));
      }
      pmUsed.add(p.id);
    }
    // market-implied projections (Kalshi ladders -> distribution -> league scoring); see mktproj.js
    const doneNext = {};
    for (const p of roster) {
      const it = snap.propsById[p.id];
      // kept while his ladders are not in this tick's data (a refresh in flight), dropped once his game is no longer live
      if (!it && mktDone[p.id] != null && p.g.state === 'LIVE' && mktDone[p.id] === p.g.gid) doneNext[p.id] = p.g.gid;
      if (!it || p.pos === 'K' || p.pos === 'D/ST' || p.out || !['PRE', 'LIVE'].includes(p.g.state)) continue;
      // every unreached rung of his ladders at the floor in a live game: the market prices nothing more (LD-01). No market projection
      // then (it would fall back to ESPN's pre-game rate); liveproj counts only his points so far from the next build on.
      if (p.g.state === 'LIVE' && p.g.gid != null && MP.marketDone(it, { a: sxById[p.id] && sxById[p.id].a })) { doneNext[p.id] = p.g.gid; continue; }
      try {
        const { r, skip } = MP.projectFull(it, { w: scoreW, slot: p.slot, pos: p.pos, act: p.act, proj: p.proj, frac: p.g.frac, a: sxById[p.id] && sxById[p.id].a, pr: sxById[p.id] && sxById[p.id].pr });
        const g = gOf(p), pc = g && g.kalshi && propCache[g.kalshi.suffix], pmc = g && g.pm && g.pm.slug && pmPropCache[g.pm.slug];
        // asOf: the oldest price time behind this projection (the series' own read times, Polymarket's too when its TD rung is in the ladder)
        const ts = [...it.map(i => i.asOf), !it.some(i => i.asOf) && pc && pc.t, pmUsed.has(p.id) && pmc && pmc.t].filter(x => x);
        if (r) p.mkt = { ...r, asOf: ts.length ? Math.min(...ts) : null };
        if (skip.length) p.mktSkip = skip;
      } catch (e) { LOG('mkt err', e && e.stack); }
    }
    mktDone = doneNext;
    // projection history: one point per player whose numbers changed (projhist.js); a finished game closes its series
    try { projRecord(`${cfg.season}-${cfg.leagueId}-w${F.sp}`, roster, snap.t); } catch (e) { LOG('proj hist err', e && e.stack); }
    // market vs ESPN (disagree.js): the gap per player and, for my lineup, what the market adds to the lineup advice
    for (const p of roster) { const dis = DIS.gap({ mkt: p.mkt, espn: p.proj, state: p.g.state, out: p.out }); if (dis) p.dis = dis; }
    if (Array.isArray(snap.alerts)) {
      const byId = Object.fromEntries([...snap.me.S, ...snap.me.bn].map(p => [p.id, p]));
      const espnSwaps = snap.alerts.filter(a => a.kind === 'swap');
      for (const a of espnSwaps) { const v = DIS.swapView(byId[a.id], byId[a.overId]); if (v != null) a.mktD = v; }
      snap.alerts.push(...DIS.swaps({ starters: snap.me.S, bench: snap.me.bn, canPlay: (slot, pid, id) => FA.canPlay(slot, pid, eligById[id]), espnSwaps }));
    }
    for (const s of sides) {
      const fit = s.S.filter(p => p.mkt);
      s.mktN = fit.length; s.mkt = s.S.reduce((a, p) => a + (p.mkt ? p.mkt.mean : p.live), 0);
      s.mktOf = s.S.filter(p => !p.out && ['PRE', 'LIVE'].includes(p.g.state)).length;   // starters still to play or playing: "market (N of mktOf)"
      s.mktAsOf = fit.length ? Math.min(...fit.map(p => p.mkt.asOf || Infinity)) : null;
      if (s.mktAsOf === Infinity) s.mktAsOf = null;
    }
    const build = side => side.S.map(p => {
      const g = gOf(p);
      if (!g || !g.kalshi || !mk[g.kalshi.suffix]) return null;
      const items = snap.propsById[p.id] || [];
      return items.length ? { id: p.id, n: p.n, pos: p.pos, slot: p.slotName, head: p.head, ab: p.g.ab, state: p.g.state, clock: p.g.clock, kick: p.g.kick, act: p.act, box: p.box || null } : null;   // items: propsById[id]
    }).filter(Boolean);
    if (snap.me) snap.props = { me: build(snap.me), op: build(snap.op) };
  }

  // free agents and D/ST projections (see freeagents.js); built after the roster's market projections so "vs your starter" can use them
  if (F) { try {
    snap.fa = buildFA(F, nfl, nflByAb, kal);
    // AL-08: positions of the league's lineup the free-agent list does not fetch yet (IDP slots 8-15, punter 18, head coach 19), said on the tab
    { const lc = lineupCounts() || {}, has = ks => ks.some(k => Number(lc[k]) > 0), un = [];
      if (has([8, 9, 10, 11, 12, 13, 14, 15])) un.push('defensive players'); if (has([18])) un.push('punters'); if (has([19])) un.push('head coaches');
      if (un.length && snap.fa) snap.fa.unlisted = un; }
    // TB-06: a D/ST in the matchup that has not kicked off carries the D/ST model the Free agents tab ranks it by (the full model, with
    // its parts, tiers and ladder, for its player page); one in progress already carries liveModel
    if (faCtx && sides) for (const p of sides.flatMap(sd => [...sd.S, ...sd.bn])) {
      if (p.pos !== 'D/ST' || p.g.state !== 'PRE') continue;
      const pl = FA.player(faCtx, p.id);
      if (pl && pl.p.model) p.model = pl.p.model;
    }
    // the free agent whose page is open travels as a full player (with his prop ladders), so the Players page and the Projections tab show him live
    const pl = faOpenId != null && faCtx ? FA.player(faCtx, faOpenId) : null;
    if (pl) { snap.faPlayer = pl.p; if (pl.items.length && !(snap.propsById && snap.propsById[pl.p.id])) (snap.propsById || (snap.propsById = {}))[pl.p.id] = pl.items; }
    else if (faOpenId != null && !snap.fa.loading) snap.faPlayer = { id: faOpenId, gone: true };   // he left the list while his page was open: the page keeps its last data and says so
  } catch (e) { if (Date.now() - (failLogged.faView || 0) >= 60000) { failLogged.faView = Date.now(); LOG('free agents view error', e && e.stack); } } }

  // actual vs expected points (ep.js): a small summary per roster player; snap.ep says how far the data goes
  if (epOn()) { try {
    snap.ep = { thru: epS.thru };
    if (snap.me) for (const s of [snap.me, snap.op]) for (const p of [...s.S, ...s.bn]) { const e = epFor(p.id, p.full, p.pos, p.g && p.g.ab); if (e) p.ep = e; }
  } catch (e) { if (Date.now() - (failLogged.ep || 0) >= 60000) { failLogged.ep = Date.now(); LOG('expected points error', e && e.stack); } } }

  // who was closer (acclog.js): the last reading before kickoff of every player with both numbers, settled when his game is final
  if (F && cfg.leagueId) { try {
    const ctx = { season: cfg.season, leagueId: cfg.leagueId, week: F.sp };
    const ps = [];
    if (sides) for (const p of sides.flatMap(sd => [...sd.S, ...sd.bn])) ps.push({ id: p.id, n: p.n, pos: p.pos, state: p.g.state, act: p.act, mkt: p.mkt && p.mkt.mean, espn: p.proj, dis: p.dis, kt: p.g.kickTs, out: p.out });
    if (snap.fa) for (const x of snap.fa.rows || []) ps.push({ id: x.id, n: x.n, pos: x.pos, state: x.state, act: x.act, mkt: x.mkt && x.mkt.mean, espn: x.espn, dis: x.dis, kt: x.kickTs, out: x.out });
    // AM-05: every roster of the league settles too, so a reading taken while its matchup was on screen settles at the final whatever
    // matchup is focused then (these entries carry no market number: they never start or change a reading)
    for (const m of F.ms) for (const sd of [m.h, m.a]) if (sd) for (const p of sd.P) ps.push({ id: p.id, n: p.n, pos: p.pos, state: p.g.state, act: p.act, out: p.out });
    if (ACC.track(accStore(), ctx, ps, t0)) accSave();
    snap.acc = accScore(ctx);
  } catch (e) { if (Date.now() - (failLogged.acc || 0) >= 60000) { failLogged.acc = Date.now(); LOG('accuracy log error', e && e.stack); } } }

  snap.sources = { espn: sourceView('espn'), nfl: sourceView('nfl'), kalshi: sourceView('kalshi'), pm: sourceView('pm') };
  if (snap.auth === 'notMember') snap.errors.push(`This ESPN account is not a member of league ${cfg.leagueId}`);
  else if (snap.auth === 'expired') snap.errors.push('Your ESPN sign-in has expired');
  else if (snap.auth === 'leagueNotFound') snap.errors.push(`League ${cfg.leagueId} was not found for season ${cfg.season}${seasonBack ? ` or ${cfg.season + 1}` : ''}`);
  for (const n of ['espn', 'nfl', 'kalshi', 'pm']) {
    const s = snap.sources[n];
    if (s.ok || !s.err || (n === 'espn' && (snap.auth !== 'ok' || !haveCookies(ck)))) continue;
    snap.errors.push(s.err);   // ok is false only after a sustained failure (see FAIL): a short one never reaches the banner
  }
  if (updC) snap.update = updC;
  snap.buildMs = Date.now() - t0;
  if (health.build.length < 4000) health.build.push(snap.buildMs);
  return snap;
}

// Desktop notifications for my matchup. Quiet by design: nothing on a catch-up tick (the changes are old news), nothing while the window
// has the focus (the app itself shows the play), one notification per tick at most (several players are named in one), no more than one
// every NOTE_GAP_MS, and a lead change at most once every LEAD_GAP_MS.
const NOTE_GAP_MS = 20000, LEAD_GAP_MS = 300000; let noteAt = 0, leadAt = 0;
function notifyChanges(prev, cur, now = Date.now()) {
  if (!cfg.notify || cur.myId == null || !prev || !cur.me || !prev.me || !Notification.isSupported()) return;
  if (cur.focusId !== cur.myId || prev.focusId !== cur.myId) return;
  if (cur.ahead || prev.ahead || cur.week !== prev.week) return;   // the week switcher: another week's points are not a change
  if (cur.t - prev.t > 60000) return;   // the app was asleep or stuck: no burst of notifications for everything that happened meanwhile
  if (feedCatchup) return;
  if (win && !win.isDestroyed() && typeof win.isFocused === 'function' && win.isFocused()) return;
  const before = {};
  for (const s of [prev.me, prev.op]) for (const p of s.S) before[p.id] = p.act;
  const ups = [];
  for (const [who, s] of [['me', cur.me], ['op', cur.op]]) for (const p of s.S) {
    const b = before[p.id];
    if (b != null && p.act - b >= 3.9) ups.push({ who, n: p.n, d: p.act - b });
  }
  const pd = prev.me.act - prev.op.act, cd = cur.me.act - cur.op.act;
  const lead = pd * cd < 0 && now - leadAt >= LEAD_GAP_MS ? (cd > 0 ? '📈 You took the lead' : '📉 You fell behind') : '';
  if ((!ups.length && !lead) || now - noteAt < NOTE_GAP_MS) return;
  const score = `${cur.me.name} ${cur.me.act.toFixed(1)} – ${cur.op.act.toFixed(1)} ${cur.op.name}`;
  const name = u => `${u.who === 'me' ? '' : cur.op.name + ': '}${u.n} +${u.d.toFixed(1)}`;
  const mine = ups.filter(u => u.who === 'me'), first = mine[0] || ups[0];
  const title = lead || (ups.length === 1 ? `${first.who === 'me' ? '🏈' : '⚠️'} ${name(first)}` : `${mine.length ? '🏈' : '⚠️'} ${ups.length} scoring updates`);
  const body = (lead && ups.length) || ups.length > 1 ? `${ups.map(name).join(', ')}\n${score}` : score;
  noteAt = now; if (lead) leadAt = now;
  try { new Notification({ title, body, silent: false }).show(); } catch {}
}

// A forced tick (F5, focus change, login closed, settings saved) starts every refresher now and builds a snapshot
// from what is cached; it never runs two snapshot builds at once. A follow-up snapshot goes out when the refreshes land.
// What goes over IPC: the snapshot as one JSON string, and only when it differs from the last one sent (seq, t, buildMs and the sources'
// lastOk change on every tick and are left out of the comparison) or HEARTBEAT_MS have passed. See "transport" and "seq" in the SNAPSHOT CONTRACT.
const HEARTBEAT_MS = 5000;
// last.json: at most every 30 s and only when the snapshot changed since the last write (writtenKey; RL-05), atomically.
let lastWrite = 0, lastIO = Promise.resolve(), sentKey = '', sentAt = 0, fresh = false, writtenKey = '';   // fresh: the page has just (re)loaded and has nothing yet
function sendSnap(snap, force) {
  const now = Date.now(), live = !!(win && !win.isDestroyed());
  let dueWrite = now - lastWrite > 30000;
  if (!live && !dueWrite) return;
  const keep = { seq: snap.seq, t: snap.t, buildMs: snap.buildMs, sources: snap.sources };
  snap.seq = 0; snap.t = 0; snap.buildMs = 0;
  if (keep.sources) snap.sources = Object.fromEntries(Object.entries(keep.sources).map(([k, v]) => [k, { ...v, lastOk: null }]));
  let key; try { key = JSON.stringify(snap); } finally { Object.assign(snap, keep); }
  const send = live && (force || key !== sentKey || now - sentAt >= HEARTBEAT_MS);
  if (dueWrite && key === writtenKey) { lastWrite = now; dueWrite = false; }
  if (!send && !dueWrite) return;
  const body = JSON.stringify(snap);
  snapKB = Math.round(body.length / 1024);
  if (dueWrite) { lastWrite = now; writtenKey = key; lastIO = lastIO.then(() => atomicWrite(ud('last.json'), body)).catch(() => {}); covLog(snap, now); }
  if (send) { sentKey = key; sentAt = now; win.webContents.send('data', body); }
}
async function tick(force) {
  if (force) kickAll().then(() => { if (busy) again = true; else tick(); });
  if (busy) { if (force) again = true; return; }
  busy = true;
  clearTimeout(timer);
  try {
    const snap = await within(buildSnapshot(), WD.busyMs, 'snapshot build');
    notifyChanges(prevSnap, snap);
    prevSnap = snap;
    watchOnline();
    sendSnap(snap, fresh);
    fresh = false;
  } catch (e) {
    LOG('tick error', e && e.stack);
    // never a blank snapshot: repeat the last good one with the error appended (nothing at all before the first good one)
    if (prevSnap && win && !win.isDestroyed()) { sentKey = ''; win.webContents.send('data', JSON.stringify({ ...prevSnap, seq: ++seq, t: Date.now(), errors: [...(prevSnap.errors || []), 'Fantasy Live had a problem reading the latest data'] })); }
  } finally {
    busy = false;
    if (again) { again = false; setImmediate(tick); }
    else timer = setTimeout(tick, Math.max(1, Number(cfg.refresh) || 1) * 1000);
  }
}

// The sign-in window may only visit ESPN / Disney sign-in hosts; the main window may only show index.html.
// Both rules live in guards.js: exact hosts or sub-domains for sign-in, and exactly this app's own index.html for the main window.
const okLoginUrl = G.okLoginUrl, isAppPage = G.appPageGuard(__dirname);
// Nothing the app shows needs a browser permission (camera, microphone, location, notifications, ...): every request is refused, for
// the app page and for the ESPN sign-in pages and whatever they embed. Desktop notifications come from the main process, not from a page.
function denyPermissions(ses) {
  if (!ses || typeof ses.setPermissionRequestHandler !== 'function') return;
  ses.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
  ses.setPermissionCheckHandler(() => false);
  if (typeof ses.setDevicePermissionHandler === 'function') ses.setDevicePermissionHandler(() => false);
}

function openLogin() {
  if (loginWin && !loginWin.isDestroyed()) { loginWin.focus(); return; }
  loginWin = new BrowserWindow({ width: 520, height: 760, parent: win, title: 'Sign in to ESPN', backgroundColor: '#ffffff', webPreferences: { partition: PART, contextIsolation: true, nodeIntegration: false, sandbox: true, webviewTag: false } });
  loginWin.setMenuBarVisibility(false);
  const guard = (e, url) => { if (okLoginUrl(url)) return; e.preventDefault(); let h = '?'; try { h = new URL(url).hostname; } catch {} LOGK('login refused ' + h, 'sign-in window: refused to leave ESPN for', h); };
  loginWin.webContents.on('will-navigate', guard);
  loginWin.webContents.on('will-redirect', guard);
  loginWin.webContents.setWindowOpenHandler(({ url }) => { if (okLoginUrl(url) && loginWin) loginWin.loadURL(url); return { action: 'deny' }; });
  loginWin.loadURL(cfg.leagueId ? `https://fantasy.espn.com/football/league?leagueId=${cfg.leagueId}` : 'https://www.espn.com/login');
  loginWin.on('closed', () => { loginWin = null; ckDirty(); tick(true); });
}

// The only way a link leaves the app: this app's GitHub releases page or a page under it, or a prop line's page on Kalshi or
// Polymarket (guards.js externalPage), opened as the URL parser reads it. Anything else is dropped and logged.
function openExternal(u) {
  const ok = G.externalPage(u);
  if (!ok) { LOGK('open refused', 'refused to open a link outside the allowed sites'); return false; }
  shell.openExternal(ok); return true;
}
// goneRule(times of earlier reloads, now) -> { at: the reload times to keep, ms: delay of this reload, or null for none }
const GONE_PAUSE_MS = 120000, GONE_HOUR = 6;
let goneAt = [], goneTimer = null;
function goneRule(at, now) {
  const hour = at.filter(t => now - t < 3600000);
  if (hour.length >= GONE_HOUR) return { at: hour, ms: null };
  const fast = hour.filter(t => now - t < 60000).length < 3;
  return { at: [...hour, now + (fast ? 0 : GONE_PAUSE_MS)], ms: fast ? 500 : GONE_PAUSE_MS };
}
function createWindow() {
  win = new BrowserWindow({
    width: 1500, height: 940, minWidth: 980, minHeight: 640, backgroundColor: '#0a0b0d', title: 'Fantasy Live',
    // run from the source folder the window would show Electron's own icon (the installed app carries its icon in the .exe; build/ is not packaged)
    ...(app.isPackaged ? {} : { icon: path.join(__dirname, 'build', process.platform === 'win32' ? 'icon.ico' : 'icon.png') }),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, partition: PART }
  });
  win.setMenuBarVisibility(false);
  win.loadFile('index.html');
  win.webContents.on('did-finish-load', () => { fresh = true; tick(); });
  win.webContents.on('will-navigate', (e, url) => { if (!isAppPage(url)) e.preventDefault(); });
  // Electron 35+ form: one event object whose `level` is 'debug' | 'info' | 'warning' | 'error' (the positional arguments are removed in 47).
  // An error that repeats on every snapshot is written once and counted (logfile.js), not appended to renderer.log every second.
  win.webContents.on('console-message', e => { if (e && (e.level === 'warning' || e.level === 'error')) rendLog.write(`${e.message} @${e.sourceId}:${e.lineNumber}`); });
  if (typeof win.on === 'function') win.on('session-end', () => noteQuit('Windows session ending'));
  // A crashed renderer is reloaded: at once up to 3 times in a minute; past that, once more after GONE_PAUSE_MS (a passing cause, such as
  // a short memory spike, must not leave the window dead until a restart), and never more than GONE_HOUR reloads an hour (RL-06).
  win.webContents.on('render-process-gone', (_e, d) => {
    rendLog.write('gone ' + JSON.stringify(d), 'gone ' + Date.now());
    if (!d || d.reason === 'clean-exit') return;
    if (goneTimer) return;   // a reload after the pause is already on its way
    const r = goneRule(goneAt, Date.now());
    goneAt = r.at;
    if (r.ms == null) { LOG('renderer gone again (' + d.reason + '): not reloading, ' + GONE_HOUR + ' reloads in the last hour'); return; }
    const reload = () => { if (win && !win.isDestroyed()) win.webContents.reload(); };
    if (r.ms <= 1000) { LOG('renderer gone (' + d.reason + '): reloading the window'); setTimeout(reload, r.ms); return; }
    LOG('renderer gone (' + d.reason + '): 3 reloads in the last minute, reloading the window in ' + Math.round(r.ms / 60000) + ' min');
    goneTimer = setTimeout(() => { goneTimer = null; reload(); }, r.ms);
    if (goneTimer.unref) goneTimer.unref();
  });
  win.webContents.setWindowOpenHandler(({ url }) => { openExternal(url); return { action: 'deny' }; });
  win.webContents.on('before-input-event', (e, i) => {
    if (i.type !== 'keyDown') return;
    if (i.key === 'F11') { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); }
    if (i.key === 'F5') { tick(true); e.preventDefault(); }
    if (i.key === 'F12') win.webContents.toggleDevTools();
    // Ctrl / Cmd + "+", "-", "0": the Text size setting one step up, down, back to 100% (AC-01; Chromium's own page zoom is not used,
    // the preload multiplies this factor into its window-width zoom)
    const d = TS.keyDir(i, process.platform);
    if (d != null) { setTextSize(TS.step(cfg.textSize, d)); e.preventDefault(); }
  });
}
// The Text size setting: saved in config.json and sent to the preload, which applies it (preload.js fitZoom).
function setTextSize(v) {
  if (TS.valid(v) == null) return;
  if (v !== cfg.textSize) { cfg.textSize = v; saveCfg(); }
  if (win && !win.isDestroyed()) win.webContents.send('textSize', cfg.textSize);
}

// The macOS menu: app (About, Hide, Quit), Edit (clipboard roles), View (refresh, text size, full screen, developer tools), Window.
function macMenu() {
  return [
    { role: 'appMenu' },
    { role: 'editMenu' },
    { label: 'View', submenu: [
      { label: 'Refresh', accelerator: 'CmdOrCtrl+R', click: () => { LOOPS.fa.go(); tick(true); } },
      { type: 'separator' },
      // the keys themselves are handled in before-input-event (which also stops the menu's own accelerator from firing twice)
      { label: 'Larger Text', accelerator: 'CmdOrCtrl+Plus', click: () => setTextSize(TS.step(cfg.textSize, 1)) },
      { label: 'Smaller Text', accelerator: 'CmdOrCtrl+-', click: () => setTextSize(TS.step(cfg.textSize, -1)) },
      { label: 'Actual Text Size', accelerator: 'CmdOrCtrl+0', click: () => setTextSize(1) },
      { type: 'separator' },
      { role: 'togglefullscreen' },
      { role: 'toggleDevTools' }
    ] },
    { role: 'windowMenu' }
  ];
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win && !win.isDestroyed()) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); } });
  app.whenReady().then(() => {
    loadCfg();
    // Windows: no menu bar (F5 / F11 / F12 are handled in createWindow). macOS needs an application menu for Cmd+Q and for
    // Cmd+C / Cmd+V / Cmd+A in text fields (the ESPN sign-in form): without one, paste does nothing there.
    Menu.setApplicationMenu(process.platform === 'darwin' && typeof Menu.buildFromTemplate === 'function' ? Menu.buildFromTemplate(macMenu()) : null);
    LOG('started v' + (typeof app.getVersion === 'function' ? app.getVersion() : '?'), 'electron', process.versions.electron || '?', process.platform);
    // Inside Electron an uncaught error is logged and the app keeps running (the default is a raw error dialog). Not under plain node (the unit tests).
    if (process.versions.electron) {
      process.on('uncaughtException', e => LOG('uncaught exception', e && e.stack));
      process.on('unhandledRejection', e => LOG('unhandled rejection', e && (e.stack || e)));
      app.on('before-quit', () => { LOG('quit:', quitWhy || 'asked to quit (menu, keyboard or system)', '·', healthLine()); mainLog.flush(); rendLog.flush(); });
    }
    if (powerMonitor && typeof powerMonitor.on === 'function') { powerMonitor.on('resume', () => wake('system resumed')); powerMonitor.on('suspend', () => LOG('system suspending')); powerMonitor.on('shutdown', () => noteQuit('system shutting down')); }
    denyPermissions(session.fromPartition(PART)); denyPermissions(session.defaultSession);
    // Uploaded team logos need the ESPN sign-in (guards.js okTeamLogoUrl): send it with those image requests and no others.
    const wr = session.fromPartition(PART).webRequest;
    if (wr && typeof wr.onBeforeSendHeaders === 'function') wr.onBeforeSendHeaders({ urls: G.LOGO_FILTER }, (d, cb) => {
      const h = d.requestHeaders || {};
      const key = Object.keys(h).find(k => k.toLowerCase() === 'cookie'), had = key ? String(h[key]) : '';
      if (!G.okTeamLogoUrl(d.url) || /(^|;\s*)espn_s2=/.test(had)) return cb({ requestHeaders: h });
      espnCookies().then(ck => {
        if (!ck || !haveCookies(ck)) return cb({ requestHeaders: h });
        const out = { ...h }; if (key) delete out[key];
        out.Cookie = `${had ? had + '; ' : ''}espn_s2=${ck.s2}; SWID=${ck.swid}`;
        cb({ requestHeaders: out });
      }, () => cb({ requestHeaders: h }));
    });
    session.fromPartition(PART).cookies.on('changed', (_e, c, _cause, removed) => {
      if (c && (c.name === 'espn_s2' || c.name === 'SWID')) ckDirty();
      if (!removed && c.name === 'espn_s2' && loginWin && !loginWin.isDestroyed()) setTimeout(() => { if (loginWin && !loginWin.isDestroyed()) loginWin.close(); }, 2500);
    });
    // Every IPC channel answers only the main window's top frame showing index.html (guards.js okIpcSender, SR-11). Under plain node
    // (the unit tests call the handlers directly) there is no window to compare with, so the check applies inside Electron only.
    const H = (ch, fn) => ipcMain.handle(ch, !process.versions.electron ? fn : (e, ...a) => {
      if (G.okIpcSender(e, win, isAppPage)) return fn(e, ...a);
      LOGK('ipc refused ' + ch, 'IPC refused: not from the app page', ch); return null;
    });
    H('refresh', () => { LOOPS.fa.go(); return tick(true); });
    // Ids from the renderer are checked before they are used as a cache key or in a request (guards.js); a bad one gets the empty answer.
    H('drive', (_e, gid, id) => { const k = G.okKey(gid), L = k && Object.hasOwn(drivesCache, k) && Array.isArray(drivesCache[k]) ? drivesCache[k] : []; return L.find(x => x.id === id) || null; });
    // Game stats tabs: the summary boxFor already reads (its own 9 s / 10 min cache, never in the tick). Before kickoff there is nothing to show.
    H('gstats', async (_e, gid) => {
      const k = G.okKey(gid), g = k && nflC ? nflC.v.find(x => String(x.id) === k) : null;
      if (!g) return null;
      if (g.state === 'pre') return { pre: true };
      try { await boxFor(g); } catch {}
      return Object.hasOwn(statsCache, k) ? statsCache[k] : null;
    });
    // The week switcher: `w` is ESPN's current week (back to it) or the one after it; anything else changes nothing. The league is
    // re-read for that week at once (scores with rosters, the NFL scoreboard, free agents); the page keeps the week it shows until then.
    H('week', (_e, w) => {
      if (!stCache || !Number.isInteger(w)) return false;
      const want = w === stCache.real.scoringPeriodId ? null : w === stCache.next ? w : undefined;
      if (want === undefined) return false;
      if (want === viewWeek) return true;
      viewWeek = want; weekView(stCache); LOG('week view:', stCache.ahead ? `next week (${stCache.v.scoringPeriodId})` : 'current week');
      LOOPS.score.go(); LOOPS.nfl.go(); LOOPS.fa.go();
      return true;
    });
    H('focus', (_e, tid) => { focusTid = Number(tid) || null; tick(true); });
    H('gamelog', async (_e, id) => { try { const n = G.intId(id); if (!n) return { error: 'bad id', rows: [] }; return await gameLog(n); } catch (e) { return { error: e.message, rows: [] }; } });
    H('faopen', (_e, id) => { faOpenId = id == null ? null : G.intId(id); if (faOpenId != null) faSeen = Date.now(); if (!busy) tick(); });
    // the Free agents tab or a free agent's page is on screen (sent when it comes up and once a minute while it stays up): keeps the view warm
    H('faview', () => { const was = faWarm(Date.now()); faSeen = Date.now(); if (!was && !busy) tick(); });
    H('mhist', async (_e, t) => { try { return G.okTicker(t) ? await marketCandles(t) : []; } catch { return []; } });
    H('projhist', async (_e, id) => { try { const n = G.intId(id); return n ? await projHistory(n) : null; } catch { return null; } });
    H('player', async (_e, id) => { try { const n = G.posInt(id); if (!n) return { error: 'bad id' }; return await athleteBio(n); } catch (e) { return { error: e.message }; } });
    H('history', async (_e, gid) => { const k = G.okKey(gid), g = k && prevSnap && (prevSnap.games || []).find(x => String(x.id) === k); return g ? marketHistory(g) : null; });
    H('login', () => openLogin());
    H('logout', async () => {
      await session.fromPartition(PART).clearStorageData();
      cfg.espn_s2 = ''; cfg.swid = ''; saveCfg(); const scrubbed = scrubCfgFiles(); curSwid = null; lastCk = { s2: '', swid: '' }; ckDirty();
      resetLeagueData('logout');
      feedBody = ''; fsp.unlink(ud('feed.json')).catch(() => {});
      tick(true);
      await scrubbed;   // the reply means: no cookie is left in config.json or config.json.bak
    });
    H('cfg:get', () => pubCfg());
    H('cfg:set', (_e, c) => {
      const before = [cfg.leagueId, cfg.season, cfg.textSize];
      applyCfg(cfgPatch(c));
      if (cfg.textSize !== before[2]) setTextSize(cfg.textSize);
      if (cfg.leagueId !== before[0] || cfg.season !== before[1]) resetLeagueData('league or season changed');
      saveCfg(); tick(true); return pubCfg();
    });
    H('fullscreen', () => win && win.setFullScreen(!win.isFullScreen()));
    H('open', (_e, u) => openExternal(u));
    createWindow();
    startLoops();
  });
  app.on('window-all-closed', () => { noteQuit('window closed'); app.quit(); });
}
