// One-off generator for the smoke-test fixtures. Reads the newest real snapshot in qa/fixtures/live (gitignored)
// and writes sanitised copies next to this file. Fantasy team names become "Team A".."Team L"; NFL names stay.
// Run: node test/fixtures/sanitize.js   (prints the replaced names to the console only, never to a file)
'use strict';
const fs = require('fs');
const path = require('path');
const LIVE = path.join(__dirname, '..', '..', 'qa', 'fixtures', 'live');
const OUT = __dirname;

const files = fs.readdirSync(LIVE).filter(f => f.endsWith('.json')).sort();
const src = JSON.parse(fs.readFileSync(path.join(LIVE, files[files.length - 1]), 'utf8'));
const snap = JSON.parse(JSON.stringify(src));

// 1. collect fantasy team names (and abbreviations), in season-id order so the letters are stable
const names = new Map(); // original name -> letter
const addName = n => { if (typeof n === 'string' && n && !names.has(n)) names.set(n, String.fromCharCode(65 + names.size)); };
for (const id of Object.keys(src.season.names || {}).sort((a, b) => a - b)) addName(src.season.names[id]);
const teamObjs = [src.me, src.op, ...src.league.flatMap(m => [m.h, m.a]), ...src.standings, ...src.season.standings];
for (const t of teamObjs) addName(t && t.name);
for (const f of src.feed) { addName(f.team); addName(f.oppName); }
const repl = new Map([...names].map(([n, l]) => [n, 'Team ' + l]));

// 2. replace every occurrence of every name, longest first, in every string of the snapshot
const sorted = [...repl.keys()].sort((a, b) => b.length - a.length);
const scrub = s => { for (const n of sorted) s = s.split(n).join(repl.get(n)); return s; };
const walk = v => {
  if (typeof v === 'string') return scrub(v);
  if (Array.isArray(v)) return v.map(walk);
  if (v && typeof v === 'object') { const o = {}; for (const k of Object.keys(v)) o[k] = k === 'owners' ? [] : walk(v[k]); return o; }
  return v;
};
const out = walk(snap);

// 3. the remaining fantasy-only fields
out.leagueName = 'Test League';
out.errors = [];
const blankLogos = o => { if (o && typeof o === 'object' && 'logo' in o) o.logo = ''; return o; };
for (const t of [out.me, out.op, ...out.league.flatMap(m => [m.h, m.a]), ...out.standings, ...out.season.standings]) blankLogos(t);
for (const k of Object.keys(out.season.logos || {})) out.season.logos[k] = '';
for (const [t, o] of [[out.me, src.me], [out.op, src.op]]) if (t && o.abbrev) t.abbrev = 'T' + names.get(o.name);
out.hist = out.hist.slice(-120);
out.feed = out.feed.slice(0, 20);

const write = (f, o) => fs.writeFileSync(path.join(OUT, f), JSON.stringify(o));
write('snapshot-live.json', out);

// 4. derived fixtures
const signed = { t: out.t, errors: [], needLogin: true, games: out.games };
write('snapshot-signedout.json', signed);
const fin = JSON.parse(JSON.stringify(out));
for (const g of fin.games) { g.state = 'post'; g.detail = 'Final'; g.clock = '0:00'; g.half = false; }
const finish = list => (list || []).forEach(p => { if (p.g) { p.g.state = 'FINAL'; p.g.clock = 'Final'; } });
for (const t of [fin.me, fin.op, ...fin.league.flatMap(m => [m.h, m.a])]) if (t) { finish(t.S); finish(t.bn); }
write('snapshot-final.json', fin);

// 5. leak check: no original team name may survive anywhere in the sanitised output
const text = JSON.stringify(out) + JSON.stringify(fin) + JSON.stringify(signed);
const leaks = [...names.keys()].filter(n => text.includes(n));
const COMMON = new Set(['skills', 'league']);
const words = new Set([...names.keys()].flatMap(n => n.split(/[^A-Za-z']+/)).filter(w => w.length >= 5).map(w => w.toLowerCase()));
const wordHits = [...words].filter(w => !COMMON.has(w) && new RegExp('\b' + w + '\b', 'i').test(text));
console.log('replaced fantasy names (' + names.size + '):');
for (const [n, l] of names) console.log('  ' + n + ' -> Team ' + l);
console.log('full-name leaks: ' + leaks.length + (leaks.length ? ' ' + JSON.stringify(leaks) : ''));
console.log('5+ letter words still present (NFL-or-common words expected here): ' + JSON.stringify(wordHits));
if (leaks.length) process.exitCode = 1;
