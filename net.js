// Request scheduler behind getJSON: per-host queues with a concurrency cap, exponential backoff after
// HTTP 429/503 (honouring Retry-After), de-duplication of identical in-flight GETs and a request timeout.
// Pure Node (global fetch), no Electron, so it can be unit-tested with a stubbed fetch.
const opts = { baseBackoffMs: 2000, maxBackoffMs: 60000, maxRetryAfterMs: 300000, timeoutMs: 12000 };
const CAPS = [[/kalshi\.com$/, 2], [/polymarket\.com$/, 2], [/espn(cdn)?\.com$/, 4]];
const capFor = host => (CAPS.find(c => c[0].test(host)) || [null, 4])[1];
const hosts = new Map(), inflight = new Map();

const hostOf = h => { let s = hosts.get(h); if (!s) hosts.set(h, s = { active: 0, queue: [], until: 0, backoff: 0, lastOk: null, lastErrAt: 0, lastErr: null }); return s; };
const cooling = s => Date.now() < s.until;
function coolErr(host, s) {
  const e = new Error(`${host} is rate limiting requests`);
  e.status = 429; e.backoff = true; e.retryInMs = Math.max(0, s.until - Date.now());
  return e;
}
function retryAfterMs(r) {
  const v = r.headers && r.headers.get && r.headers.get('retry-after');
  if (!v) return null;
  const n = Number(v);
  if (Number.isFinite(n)) return Math.max(0, n * 1000);
  const d = Date.parse(v);
  return Number.isFinite(d) ? Math.max(0, d - Date.now()) : null;
}

async function request(host, url, headers, ms) {
  const ac = new AbortController();
  let timer;
  const timeout = new Promise((_, rej) => { timer = setTimeout(() => { ac.abort(); const e = new Error(`${host} timed out`); e.timeout = true; rej(e); }, ms); });
  const work = (async () => {
    let r;
    try { r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 FantasyLive/1.0', Accept: 'application/json', ...headers }, signal: ac.signal }); }
    catch (c) { const e = new Error(`${host} could not be reached`); e.net = true; e.cause = c; throw e; }
    if (!r.ok) { const e = new Error(`${host} returned ${r.status}`); e.status = r.status; e.retryAfterMs = retryAfterMs(r); throw e; }
    return r.json();
  })();
  try { return await Promise.race([work, timeout]); }
  finally { clearTimeout(timer); work.catch(() => {}); }
}

async function exec(host, s, j) {
  try {
    const v = await request(host, j.url, j.headers, j.ms);
    s.backoff = 0; s.lastOk = Date.now();
    return v;
  } catch (e) {
    s.lastErrAt = Date.now(); s.lastErr = { status: e.status || 0, timeout: !!e.timeout, net: !!e.net };
    if (e.status === 429 || e.status === 503) {
      s.backoff = s.backoff ? Math.min(s.backoff * 2, opts.maxBackoffMs) : opts.baseBackoffMs;
      const wait = e.retryAfterMs != null ? Math.min(e.retryAfterMs, opts.maxRetryAfterMs) : s.backoff;
      s.until = Date.now() + wait;
      e.backoff = true; e.retryInMs = wait;
      for (const q of s.queue.splice(0)) q.reject(coolErr(host, s));
    }
    throw e;
  }
}
function pump(host, s) {
  while (s.active < capFor(host) && s.queue.length) {
    const j = s.queue.shift();
    if (cooling(s)) { j.reject(coolErr(host, s)); continue; }
    s.active++;
    exec(host, s, j).then(j.resolve, j.reject).finally(() => { s.active--; pump(host, s); });
  }
}
function schedule(url, headers, ms, prio) {
  const host = new URL(url).host, s = hostOf(host);
  return new Promise((resolve, reject) => {
    if (cooling(s)) return reject(coolErr(host, s));
    let i = s.queue.length;
    while (i > 0 && s.queue[i - 1].prio < prio) i--;
    s.queue.splice(i, 0, { url, headers, ms, prio, resolve, reject });
    pump(host, s);
  });
}

// prio (optional): higher runs first when a host's queue is backed up.
function getJSON(url, headers = {}, ms = opts.timeoutMs, prio = 0) {
  const key = url + '\n' + JSON.stringify(headers);
  const f = inflight.get(key);
  if (f) return f;
  const p = schedule(url, headers, ms, prio).finally(() => { inflight.delete(key); });
  inflight.set(key, p);
  return p;
}

function hostState() {
  const now = Date.now(), o = {};
  for (const [h, s] of hosts) o[h] = { active: s.active, queued: s.queue.length, backoff: now < s.until, cooldownMs: Math.max(0, s.until - now), lastOk: s.lastOk, lastErrAt: s.lastErrAt || null, lastErr: s.lastErr };
  return o;
}
const reset = () => { hosts.clear(); inflight.clear(); };

module.exports = { getJSON, hostState, opts, reset };
