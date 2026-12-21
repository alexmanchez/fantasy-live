// Writes test/fixtures/live-states.json from a real game-day snapshot (TQ-04, TQ-05): the SHAPE of what the app really sends, never a
// value that could name anyone. It records
//   paths  every key path whose last key the renderer reads (a property name used in src/renderer/*.js), with the player lists
//          (me.S[], op.bn[], league[].h.S[], swings[], ...) folded into one "<player>" and props.me[] / props.op[] into "props.<side>[]"
//          (one row renderer draws them all);
//   nulls  the paths that were null on that day (a stoppage's klive.down, a prop rung without a price, a game without Polymarket ...);
//   enums  for a short list of enum keys (src, chgBase, status, liveSrc, quality, kind, roof, inj, state, ...) the values seen, each
//          checked against a pattern of plain words: names, ids and numbers are never written.
// test/fixture-coverage.test.js then requires snapshot-full.json (the synthetic world) to hold every one of them.
// Run on the owner's PC: node test/fixtures/live-states.js "%APPDATA%\fantasy-live\last.json"   (then review the diff: shapes only)
'use strict';
const fs = require('fs'), path = require('path');

const ENUM_KEYS = new Set(['src', 'chgBase', 'chgKind', 'status', 'liveSrc', 'quality', 'kind', 'roof', 'inj', 'state', 'venue', 'lvl', 'phase', 'auth', 'oppSrc', 'tdSrc', 'volUnit', 'slotName', 'pos']);
const PLAIN = /^[A-Za-z][A-Za-z_ ()/+-]{0,23}$/;
const SKIP = /^(\.feed\[\]\.(n|team|oppName|head|play)|\.teams\[\]|\.season\.names)/;   // free text next to an enum key name: never an enum

function fold(p) {
  return p.replace(/^(me|op)\.(S|bn)\[\]/, '<player>').replace(/^league\[\]\.(h|a)\.(S|bn)\[\]/, '<player>').replace(/^(swings|redZone)\[\]/, '<player>')
    .replace(/^props\.(me|op)\[\]/, 'props.<side>[]').replace(/^league\[\]\.(h|a)\./, 'league[].<side>.').replace(/^(me|op)\./, '<side>.')
    .replace(/^games\[\]\.(away|home)\./, 'games[].<team>.').replace(/\.(away|home)\./g, '.<team>.');
}
// key paths with array items as "[]" and numeric keys as "#", like world.js keyPaths; also the type of every leaf
function walk(v, pre, out, key) {
  const t = v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v;
  const e = out.get(pre) || { types: new Set(), vals: new Set(), key };
  e.types.add(t); out.set(pre, e);
  if (t === 'array') for (const x of v) walk(x, pre + '[]', out, key);
  else if (t === 'object') for (const k of Object.keys(v)) { const kk = /^-?\d+$/.test(k) ? '#' : k; if (!/^[A-Za-z_$#][A-Za-z0-9_$]*$/.test(kk)) continue; walk(v[k], (pre ? pre + '.' : '') + kk, out, kk); }
  else if ((t === 'string' || t === 'boolean') && ENUM_KEYS.has(key)) e.vals.add(String(v));
  return out;
}
function shape(snap) {
  const raw = walk(snap, '', new Map(), ''), out = new Map();
  for (const [p, e] of raw) {
    if (!p) continue;
    const f = fold(p), o = out.get(f) || { types: new Set(), vals: new Set(), key: e.key };
    for (const t of e.types) o.types.add(t); for (const v of e.vals) o.vals.add(v); out.set(f, o);
  }
  return out;
}
// property names the renderer reads
function rendererKeys(root) {
  const dir = path.join(root, 'src', 'renderer'), keys = new Set();
  for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.js'))) {
    const s = fs.readFileSync(path.join(dir, f), 'utf8');
    for (const m of s.matchAll(/\.([A-Za-z_$][\w$]*)/g)) keys.add(m[1]);
    for (const m of s.matchAll(/\[['"]([A-Za-z_$][\w$]*)['"]\]/g)) keys.add(m[1]);
    for (const m of s.matchAll(/\{\s*([A-Za-z_$][\w$]*(?:\s*(?::\s*[A-Za-z_$][\w$]*)?(?:\s*=\s*[^,}]+)?\s*,\s*[A-Za-z_$][\w$]*)*)[^}]*\}\s*=/g)) for (const k of m[1].split(',')) keys.add(k.split(/[:=]/)[0].trim());
  }
  return keys;
}

function build(snap, root) {
  const S = shape(snap), R = rendererKeys(root);
  const names = new Set([...(snap.teams || []).flatMap(t => [t.name, t.abbrev]), snap.leagueName].filter(Boolean));
  const last = p => p.split('.').pop().replace(/\[\]$/g, '').replace(/\[\]/g, '');
  const paths = [...S.keys()].filter(p => R.has(last(p)) || last(p) === '#').sort();
  const nulls = [...S].filter(([, e]) => e.types.has('null')).map(([p]) => p).sort();
  const enums = {};
  for (const [p, e] of S) {
    if (!ENUM_KEYS.has(e.key) || SKIP.test(p)) continue;
    const v = [...e.vals].filter(x => PLAIN.test(x) && !names.has(x)).sort();
    if (v.length) enums[p] = v;
  }
  return { paths, nulls, enums };
}

if (require.main === module) {
  const f = process.argv[2];
  if (!f) { console.error('usage: node test/fixtures/live-states.js <snapshot.json> [out.json]'); process.exit(2); }
  const out = process.argv[3] || path.join(__dirname, 'live-states.json');
  const r = build(JSON.parse(fs.readFileSync(f, 'utf8')), path.join(__dirname, '..', '..'));
  fs.writeFileSync(out, JSON.stringify(r, null, 1) + '\n');
  console.log(`${out}: ${r.paths.length} paths, ${r.nulls.length} null paths, ${Object.keys(r.enums).length} enum paths`);
}
module.exports = { build, shape, fold, rendererKeys, ENUM_KEYS };
