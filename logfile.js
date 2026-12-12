// Append-only log file with two guards, used for main.log and renderer.log:
//   - a line that repeats (same key) within `windowMs` is counted, not written; the next time it is written it carries the count
//     ("(+41 more since 2026-12-07T13:27:02.113Z)"), and flush() writes the counts still pending (called on quit);
//   - when the file passes `maxBytes` it is renamed to <file>.1 (replacing the previous .1) and a new file is started.
// Pure Node (sync appends of single short lines), tested by test/logfile.test.js. Never throws.
const fs = require('fs');

function logFile(pathOf, o = {}) {
  const maxBytes = o.maxBytes || 1048576, windowMs = o.windowMs || 600000, maxKeys = o.maxKeys || 300;
  const seen = new Map();   // key -> { t: when the line was last written, n: repeats since, msg }
  let size = -1;
  const iso = t => new Date(t).toISOString();
  function append(line) {
    try {
      const f = pathOf();
      if (size < 0) { try { size = fs.statSync(f).size; } catch { size = 0; } }
      if (size > maxBytes) { try { fs.renameSync(f, f + '.1'); } catch {} size = 0; }
      fs.appendFileSync(f, line);
      size += Buffer.byteLength(line);
    } catch {}
  }
  // msg: the line (no timestamp); key: what makes two lines "the same" (default: the whole line)
  function write(msg, key = msg) {
    const now = Date.now(), r = seen.get(key);
    if (r && now - r.t < windowMs) { r.n++; r.msg = msg; return false; }
    append(`${iso(now)} ${msg}${r && r.n ? ` (+${r.n} more since ${iso(r.t)})` : ''}\n`);
    seen.delete(key); seen.set(key, { t: now, n: 0, msg });
    if (seen.size > maxKeys) for (const [k, v] of seen) { if (seen.size <= maxKeys) break; if (v.n) append(`${iso(now)} ${v.msg} (+${v.n} more since ${iso(v.t)})\n`); seen.delete(k); }
    return true;
  }
  function flush() {
    const now = Date.now();
    for (const v of seen.values()) if (v.n) { append(`${iso(now)} ${v.msg} (+${v.n} more since ${iso(v.t)})\n`); v.n = 0; v.t = now; }
  }
  return { write, flush };
}

module.exports = { logFile };
