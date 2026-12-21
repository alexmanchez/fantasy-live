// Turns a real snapshot into smoke-test fixtures without any league data (TQ-08). Fantasy team names become "Team A".."Team L",
// abbreviations (also in free-agent D/ST `owner` fields) "TA".."TL", every fantasy team logo is blanked (only ESPN's NFL team logos
// stay), owners are dropped, the league becomes "Test League" / 111111. NFL names, plays and markets stay.
// Then a self-check reads the output and FAILS (exit code 1, nothing written) when any real team name, abbreviation, a word of 4+
// letters from a team or league name, the league id, a GUID or a fantasy logo URL is left. It prints counts only, never a name.
//
// Run: node test/fixtures/sanitize.js [--in=<snapshot.json>] [--out=<folder>]
//   defaults: the newest snapshot in qa/fixtures/live (gitignored) and this folder (snapshot-live / -signedout / -final.json).
'use strict';
const fs = require('fs');
const path = require('path');

const LEAGUE_ID = 111111, LEAGUE_NAME = 'Test League';
const NFL_LOGO = /^https:\/\/a\.espncdn\.com\/i\/teamlogos\//;       // ESPN's NFL team logos: public, kept
const FANTASY_LOGO = /mystique-api\.fantasy\.espn\.com|\/lm-static\//i;  // uploaded logos, default logos, logo packs
const GUID = /\{[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}\}/i;
const NFL_CODES = new Set('ARI ATL BAL BUF CAR CHI CIN CLE DAL DEN DET GB HOU IND JAX JAC KC LV LAC LAR MIA MIN NE NO NYG NYJ PHI PIT SF SEA TB TEN WSH WAS'.split(' '));
const reEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const word = w => new RegExp('(^|[^A-Za-z0-9])' + reEsc(w) + '(?![A-Za-z0-9])', 'g');   // a word boundary that also works next to "'" and digits
const count = (text, re) => (text.match(re) || []).length;

// The real strings of a snapshot: team names (with the letter of each team), abbreviations, league name and id.
function collect(src) {
  const names = new Map(), abbr = new Map();   // real -> replacement
  const teams = [...(src.teams || [])].sort((a, b) => a.id - b.id);
  const letterOf = new Map(teams.map((t, i) => [t.id, String.fromCharCode(65 + i)]));
  let next = teams.length;
  const letter = id => { if (!letterOf.has(id)) letterOf.set(id, String.fromCharCode(65 + next++)); return letterOf.get(id); };
  const addTeam = (id, name, ab) => {
    const l = id != null ? letter(id) : null;
    if (typeof name === 'string' && name.trim() && !names.has(name)) names.set(name, 'Team ' + (l || String.fromCharCode(65 + next++)));
    if (typeof ab === 'string' && ab.trim() && !abbr.has(ab)) abbr.set(ab, 'T' + (l || String.fromCharCode(65 + next++)));
  };
  for (const t of teams) addTeam(t.id, t.name, t.abbrev);
  for (const [id, n] of Object.entries((src.season && src.season.names) || {})) addTeam(Number(id), n);
  const sides = [src.me, src.op, ...(src.league || []).flatMap(m => [m && m.h, m && m.a]), ...(src.standings || []), ...((src.season && src.season.standings) || [])];
  for (const t of sides) if (t) addTeam(t.id, t.name, t.abbrev);
  for (const f of src.feed || []) { addTeam(null, f.team); addTeam(null, f.oppName); }
  // any other `owner` value (a D/ST's fantasy owner) is an abbreviation too
  (function walk(v, k) {
    if (typeof v === 'string') { if (k === 'owner' && v.trim() && !abbr.has(v)) addTeam(null, null, v); return; }
    if (v && typeof v === 'object') for (const [kk, x] of Object.entries(v)) walk(x, kk);
  })(src, '');
  const league = typeof src.leagueName === 'string' && src.leagueName.trim() ? src.leagueName : null;
  return { names, abbr, league, leagueId: src.leagueId };
}

function sanitize(src) {
  const R = collect(src);
  const n = { names: 0, abbr: 0, logos: 0, owners: 0, guid: 0 };
  const byLen = [...R.names.keys(), ...(R.league ? [R.league] : [])].sort((a, b) => b.length - a.length);
  const nameTo = s => (s === R.league ? LEAGUE_NAME : R.names.get(s));
  // abbreviations as whole words in free text (an abbreviation that is also an NFL team code is replaced only as a whole value)
  const abWords = [...R.abbr.keys()].filter(a => !NFL_CODES.has(a.toUpperCase())).sort((a, b) => b.length - a.length);
  const scrub = s => {
    let o = s;
    for (const x of byLen) if (o.includes(x)) { o = o.split(x).join(nameTo(x)); n.names++; }
    for (const a of abWords) if (word(a).test(o)) { o = o.replace(word(a), (_m, p) => p + R.abbr.get(a)); n.abbr++; }
    if (GUID.test(o)) { o = o.replace(new RegExp(GUID.source, 'gi'), ''); n.guid++; }
    return o;
  };
  const walk = (v, k, parent) => {
    if (typeof v === 'string') {
      if ((k === 'abbrev' || k === 'owner') && R.abbr.has(v)) { n.abbr++; return R.abbr.get(v); }
      if (FANTASY_LOGO.test(v) || ((k === 'logo' || parent === 'logos') && v && !NFL_LOGO.test(v))) { n.logos++; return ''; }
      return scrub(v);
    }
    if (Array.isArray(v)) return v.map(x => walk(x, k, parent));
    if (v && typeof v === 'object') {
      const o = {};
      for (const kk of Object.keys(v)) {
        if (kk === 'owners') { n.owners++; o[kk] = []; continue; }
        o[R.names.has(kk) ? R.names.get(kk) : kk] = walk(v[kk], kk, k);
      }
      return o;
    }
    return v;
  };
  const out = walk(JSON.parse(JSON.stringify(src)), '', '');
  if ('leagueName' in out) out.leagueName = LEAGUE_NAME;
  if ('leagueId' in out) out.leagueId = LEAGUE_ID;
  out.errors = [];
  if (Array.isArray(out.hist)) out.hist = out.hist.slice(-120);
  if (Array.isArray(out.feed)) out.feed = out.feed.slice(0, 20);
  return { out, R, n };
}

// The self-check. `texts` are the JSON texts that would be written. Returns the problems as counts by kind (never the strings).
function leakCheck(src, texts, R = collect(src)) {
  const all = texts.join('\n'), lower = all.toLowerCase(), found = {};
  const hit = (kind, k = 1) => { if (k > 0) found[kind] = (found[kind] || 0) + k; };
  for (const x of R.names.keys()) hit('team name', count(lower, new RegExp(reEsc(x.toLowerCase()), 'g')));
  if (R.league) hit('league name', count(lower, new RegExp(reEsc(R.league.toLowerCase()), 'g')));
  for (const a of R.abbr.keys()) {
    if (NFL_CODES.has(a.toUpperCase())) hit('abbreviation as a value', count(all, new RegExp('"(abbrev|owner)":"' + reEsc(a) + '"', 'g')));
    else hit('abbreviation', count(all, word(a)));
  }
  if (R.leagueId != null && String(R.leagueId) !== String(LEAGUE_ID)) hit('league id', count(all, new RegExp('(leagueId"?\\s*[:=]\\s*"?|leagues/)' + reEsc(String(R.leagueId)) + '(?![0-9])', 'g')));
  hit('GUID', count(all, new RegExp(GUID.source, 'gi')));
  hit('fantasy logo URL', count(all, new RegExp(FANTASY_LOGO.source, 'gi')));
  // every word of 4+ letters of a team or league name: it may stay only as often as the snapshot has it outside the fantasy strings
  // (an NFL player or a common word), never more
  const real = [...R.names.keys(), ...(R.league ? [R.league] : [])], abs = [...R.abbr.keys()];
  const fantasy = s => real.some(x => s.includes(x)) || abs.some(a => s === a || word(a).test(s)) || FANTASY_LOGO.test(s);
  const pub = JSON.stringify(src, (_k, v) => (typeof v === 'string' && fantasy(v) ? '' : v)).toLowerCase();
  const toks = new Set(real.flatMap(x => x.toLowerCase().split(/[^a-z0-9']+/)).filter(w => w.replace(/'/g, '').length >= 4));
  for (const w of ['team', 'test', 'league']) toks.delete(w);   // the replacement words themselves
  const perFile = texts.map(t => t.toLowerCase());
  for (const w of toks) { const re = word(w), p = count(pub, re); for (const t of perFile) if (count(t, re) > p) { hit('word of a team or league name'); break; } }
  return found;
}

function main() {
  const arg = k => { const a = process.argv.find(x => x.startsWith('--' + k + '=')); return a ? a.slice(k.length + 3) : null; };
  let inFile = arg('in');
  if (!inFile) {
    const LIVE = path.join(__dirname, '..', '..', 'qa', 'fixtures', 'live');
    const files = fs.readdirSync(LIVE).filter(f => f.endsWith('.json')).sort();
    inFile = path.join(LIVE, files[files.length - 1]);
  }
  const OUT = path.resolve(arg('out') || __dirname);
  const src = JSON.parse(fs.readFileSync(inFile, 'utf8'));
  const { out, R, n } = sanitize(src);

  // derived fixtures
  const signed = { t: out.t, errors: [], needLogin: true, games: out.games };
  const fin = JSON.parse(JSON.stringify(out));
  for (const g of fin.games || []) { g.state = 'post'; g.detail = 'Final'; g.clock = '0:00'; g.half = false; }
  const finish = list => (list || []).forEach(p => { if (p.g) { p.g.state = 'FINAL'; p.g.clock = 'Final'; } });
  for (const t of [fin.me, fin.op, ...(fin.league || []).flatMap(m => [m.h, m.a])]) if (t) { finish(t.S); finish(t.bn); }
  const files = { 'snapshot-live.json': out, 'snapshot-signedout.json': signed, 'snapshot-final.json': fin };
  const texts = Object.values(files).map(o => JSON.stringify(o));

  console.log(`real strings found: ${R.names.size} team names, ${R.abbr.size} abbreviations, league name ${R.league ? 'yes' : 'no'}`);
  console.log(`replaced: ${n.names} strings with a team or league name, ${n.abbr} abbreviations, ${n.logos} fantasy logos blanked, ${n.owners} owner lists, ${n.guid} GUIDs`);
  const leaks = leakCheck(src, texts, R);
  if (Object.keys(leaks).length) {
    console.error('LEAK CHECK FAILED, nothing written: ' + Object.entries(leaks).map(([k, v]) => `${k} x${v}`).join(', '));
    process.exitCode = 1; return;
  }
  fs.mkdirSync(OUT, { recursive: true });
  for (const [f, o] of Object.entries(files)) fs.writeFileSync(path.join(OUT, f), JSON.stringify(o));
  console.log('leak check passed (0 real names, abbreviations, league strings, GUIDs or fantasy logos); wrote ' + Object.keys(files).join(', ') + ' to ' + OUT);
}

if (require.main === module) main();
module.exports = { sanitize, leakCheck, collect, LEAGUE_ID, LEAGUE_NAME };
