// Inventory check for the renderer module split (package G). Plain node:  node qa/harness/scenarios/build-g/inventory.js
// Reads the ORIGINAL app.js / gamecast.js / mktview.js from git (git show HEAD:<file>, read-only) and src/renderer/*.js, then checks that
//  - every top-level function and const/let name of the originals exists exactly once in the new tree,
//  - every original top-level function / declaration / statement has the same text in the new tree after whitespace is removed
//    (statements that became init*() bodies are matched there),
//  and prints every line that had to change (setters, init wrappers, imports/exports).
// It parses with the acorn that ships inside node, so it re-runs itself with --expose-internals when needed.
let acorn;
try { acorn = require('internal/deps/acorn/acorn/dist/acorn'); }
catch { const r = require('child_process').spawnSync(process.execPath, ['--expose-internals', __filename, ...process.argv.slice(2)], { stdio: 'inherit' }); process.exit(r.status === null ? 1 : r.status); }
const cp = require('child_process');
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..', '..', '..', '..');
const NEW = path.join(ROOT, 'src', 'renderer');

const git = f => cp.execFileSync('git', ['show', 'HEAD:' + f], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 });
const parse = (src, type) => acorn.parse(src, { ecmaVersion: 'latest', sourceType: type, locations: true });
const ws = s => s.replace(/\s+/g, '');
const lineNorm = l => l.trim().replace(/\s+/g, ' ').replace(/^export /, '');
const patNames = (p, o = []) => { if (!p) return o; if (p.type === 'Identifier') o.push(p.name); else if (p.type === 'ObjectPattern') p.properties.forEach(x => patNames(x.value || x.argument, o)); else if (p.type === 'ArrayPattern') p.elements.forEach(e => patNames(e, o)); else if (p.type === 'AssignmentPattern') patNames(p.left, o); else if (p.type === 'RestElement') patNames(p.argument, o); return o; };

// items of a file: functions, declarators (one per declarator) and other statements, each with its source text
function items(src, type, iife) {
  const ast = parse(src, type);
  let body = ast.body;
  if (iife) body = body.find(s => s.type === 'ExpressionStatement' && s.expression.type === 'CallExpression').expression.callee.body.body;
  const out = [];
  for (const s0 of body) {
    if (s0.type === 'ExpressionStatement' && s0.directive) continue;
    const s = (s0.type === 'ExportNamedDeclaration' && s0.declaration) ? s0.declaration : s0;
    if (s.type === 'ImportDeclaration') continue;
    if (s.type === 'FunctionDeclaration') out.push({ kind: 'function', name: s.id.name, text: src.slice(s.start, s.end), line: s.loc.start.line });
    else if (s.type === 'VariableDeclaration') for (const d of s.declarations) out.push({ kind: s.kind, name: patNames(d.id).join(','), text: src.slice(d.start, d.end), line: d.loc.start.line });
    else out.push({ kind: 'stmt', name: null, text: src.slice(s.start, s.end), line: s.loc.start.line, node: s });
  }
  return out;
}
// statements inside init*() functions of the new tree, plus the whole body (for former IIFEs)
function initBodies(src) {
  const ast = parse(src, 'module'), out = [];
  for (const s0 of ast.body) {
    const s = s0.type === 'ExportNamedDeclaration' && s0.declaration ? s0.declaration : s0;
    if (s.type === 'FunctionDeclaration' && /^init[A-Z]/.test(s.id.name)) {
      for (const b of s.body.body) out.push({ fn: s.id.name, text: src.slice(b.start, b.end) });
      out.push({ fn: s.id.name, whole: true, text: src.slice(s.body.start + 1, s.body.end - 1) });
    }
  }
  return out;
}

const ORIG = [['app.js', false, 'app'], ['gamecast.js', true, 'gc'], ['mktview.js', true, 'mkt']];
const files = fs.readdirSync(NEW).filter(f => f.endsWith('.js')).sort();
const tree = {};
for (const f of files) { const src = fs.readFileSync(path.join(NEW, f), 'utf8'); tree[f] = { src, items: items(src, 'module', false), inits: initBodies(src) }; }
const universeOf = f => f === 'gcengine.js' ? 'gc' : f === 'mktview.js' ? 'mkt' : 'app';

let fail = 0;
const bad = m => { fail++; console.log('FAIL ' + m); };
const origLines = [], newLines = [];
const changed = [];

for (const [file, iife, uni] of ORIG) {
  const src = git(file);
  const its = items(src, 'script', iife);
  const pool = [];
  for (const f of files) if (universeOf(f) === uni) tree[f].items.forEach(i => pool.push({ ...i, file: f }));
  const poolInit = [];
  for (const f of files) if (universeOf(f) === uni) tree[f].inits.forEach(i => poolInit.push({ ...i, file: f }));
  let names = 0, same = 0, differ = 0, stmts = 0;
  for (const it of its) {
    if (it.name) {
      names += it.name.split(',').length;
      for (const n of it.name.split(',')) {
        const hits = pool.filter(p => p.name && p.name.split(',').includes(n) && p.kind !== 'stmt');
        if (hits.length !== 1) { bad(`${file}: top-level name ${n} appears ${hits.length} times in the new tree`); continue; }
      }
      const hit = pool.find(p => p.name && p.name.split(',').includes(it.name.split(',')[0]) && p.kind !== 'stmt');
      if (!hit) continue;
      // a declaration in the new tree may group several declarators: compare per declarator by its text
      if (ws(hit.text) === ws(it.text)) same++;
      else { differ++; changed.push({ where: `${file}:${it.line} ${it.name} -> ${hit.file}`, a: it.text, b: hit.text }); }
    } else {
      stmts++;
      const w = ws(it.text);
      let m = pool.find(p => p.kind === 'stmt' && ws(p.text) === w) || poolInit.find(p => !p.whole && ws(p.text) === w);
      if (!m && it.node && it.node.expression && it.node.expression.type === 'CallExpression' && it.node.expression.callee.type === 'ArrowFunctionExpression') { // IIFE -> init function body
        const body = it.node.expression.callee.body, inner = ws(src.slice(body.start + 1, body.end - 1));
        m = poolInit.find(p => p.whole && ws(p.text) === inner);
        if (m) m = { ...m, note: 'IIFE became ' + m.fn + '()' };
      }
      if (m) { same++; if (m.note) console.log(`note ${file}:${it.line} ${m.note}`); continue; }
      // closest statement: the longest common prefix (whitespace removed) with the original
      const pre = p => { const x = ws(p.text); let i = 0; while (i < x.length && i < w.length && x[i] === w[i]) i++; return i; };
      const cands = [...pool.filter(p => p.kind === 'stmt'), ...poolInit.filter(p => !p.whole)].map(p => [pre(p), p]).sort((a, b) => b[0] - a[0]);
      const cand = cands.length && cands[0][0] >= 20 ? cands[0][1] : null;
      differ++;
      if (cand) changed.push({ where: `${file}:${it.line} statement -> ${cand.file}${cand.fn ? ' ' + cand.fn + '()' : ''}`, a: it.text, b: cand.text });
      else bad(`${file}:${it.line} top-level statement not found in the new tree: ${it.text.slice(0, 80)}`);
    }
  }
  console.log(`${file}: ${its.length} top-level items (${names} declared names, ${stmts} statements): ${same} identical after whitespace, ${differ} with changed lines`);
  src.split('\n').forEach(l => origLines.push([file, l]));
}
for (const f of files) tree[f].src.split('\n').forEach(l => newLines.push([f, l]));

// every changed item: list the lines that differ
console.log('\n=== items whose text changed (lines that had to change) ===');
for (const c of changed) {
  const A = c.a.split('\n').map(lineNorm), B = c.b.split('\n').map(lineNorm);
  const onlyA = A.filter(l => l && !B.includes(l)), onlyB = B.filter(l => l && !A.includes(l));
  console.log(`\n# ${c.where}`);
  onlyA.forEach(l => console.log('  - ' + l));
  onlyB.forEach(l => console.log('  + ' + l));
}

// lines present only on one side across the whole tree (imports and exports aside)
const cnt = ls => { const m = new Map(); for (const [, l] of ls) { const n = lineNorm(l); if (n) m.set(n, (m.get(n) || 0) + 1); } return m; };
const oc = cnt(origLines), nc = cnt(newLines);
const added = [], removed = [];
for (const [l, n] of nc) if (!oc.has(l) && !/^import /.test(l)) added.push(l);
for (const [l] of oc) if (!nc.has(l)) removed.push(l);
console.log('\n=== lines only in the new tree (not counting import lines) ===');
added.forEach(l => console.log('  + ' + l.slice(0, 200)));
console.log('\n=== lines only in the originals ===');
removed.forEach(l => console.log('  - ' + l.slice(0, 200)));

// leftovers
for (const f of ['app.js', 'gamecast.js', 'mktview.js']) if (fs.existsSync(path.join(ROOT, f))) bad(`${f} still exists`);
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
if (/src="(app|gamecast|mktview)\.js"/.test(html)) bad('index.html still loads an old script');
console.log('\n' + (fail ? fail + ' FAILURES' : 'inventory OK') + ' | modules: ' + files.map(f => `${f} ${tree[f].src.split('\n').length - 1}`).join(', '));
process.exit(fail ? 1 : 0);
