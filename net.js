// Request scheduler behind getJSON: per-host queues with a concurrency cap, exponential backoff after
// HTTP 429/503 (honouring Retry-After), de-duplication of identical in-flight GETs and a request timeout.
// One slot per host is reserved for prio >= 1 requests (prio 0 may use cap - 1), and a 429/503 on a prio-0 request
// only pauses prio-0 traffic to that host (until0), while one on a prio >= 1 request pauses the whole host (until).
// A connection-level failure (fetch rejected: DNS, refused, reset, connect timeout) or a timeout is retried once after a short random
// pause, in the same queue slot: every request here is an idempotent GET. HTTP answers (4xx/5xx) are never retried; 429/503 back off.
// The retry is for blips: once a host's last opts.retryWhileFails calls in a row have failed it is skipped, so an outage costs no extra time.
// Only a failure of the host counts here (no connection, timeout, unreadable body, 5xx, 429): any other HTTP answer (404 for a series
// not listed yet, 400, 401, 403) proves the host is up, so it re-arms the retry like a success and is counted apart (h4xx), never as a
// failure in the stats or in hostState (RL-02). The error itself still carries its status for the caller.
// Every error keeps what is known about its cause: e.code (ENOTFOUND, ECONNRESET, UND_ERR_CONNECT_TIMEOUT, ETIMEDOUT, ...), e.ms (how long
// the failed attempt took) and e.tries.
// Pure Node (global fetch), no Electron, so it can be unit-tested with a stubbed fetch.
const opts = { baseBackoffMs: 2000, maxBackoffMs: 60000, maxRetryAfterMs: 300000, timeoutMs: 12000, retries: 1, retryMinMs: 150, retryMaxMs: 450, retryWhileFails: 2 };
const CAPS = [[/kalshi\.com$/, 2], [/polymarket\.com$/, 2], [/espn(cdn)?\.com$/, 4]];
const capFor = host => (CAPS.find(c => c[0].test(host)) || [null, 4])[1];
const hosts = new Map(), inflight = new Map();

const hostOf = h => { let s = hosts.get(h); if (!s) hosts.set(h, s = { active: 0, queue: [], until: 0, until0: 0, active0: 0, backoff: 0, lastOk: null, lastErrAt: 0, lastErr: null, fails: 0, failSince: 0, n: { ok: 0, fail: 0, retried: 0, h4xx: 0, ms: [] } }); return s; };
// a failure of the host itself, as opposed to an HTTP answer that only refuses this one request
const hostFail = e => !!(e.net || e.timeout || e.unreadable || !e.status || e.status >= 500 || e.status === 429);
const coolUntil = (s, prio) => (prio >= 1 ? s.until : Math.max(s.until, s.until0));
const cooling = (s, prio) => Date.now() < coolUntil(s, prio);
function coolErr(host, s, prio) {
  const e = new Error(`${host} is rate limiting requests`);
  e.status = 429; e.backoff = true; e.retryInMs = Math.max(0, coolUntil(s, prio) - Date.now());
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

// The cause of a rejected fetch: undici wraps the socket error ("fetch failed") one or two levels deep.
function causeCode(c) {
  for (let x = c, i = 0; x && i < 4; x = x.cause, i++) if (typeof x.code === 'string' && x.code) return x.code;
  return (c && c.name && c.name !== 'Error' && c.name !== 'TypeError' ? c.name : '') || 'UNKNOWN';
}
async function request(host, url, headers, ms, text) {
  const ac = new AbortController(), t0 = Date.now();
  let timer;
  const timeout = new Promise((_, rej) => { timer = setTimeout(() => { ac.abort(); const e = new Error(`${host} timed out`); e.timeout = true; e.code = 'ETIMEDOUT'; rej(e); }, ms); });
  const work = (async () => {
    let r;
    try { r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 FantasyLive/1.0', Accept: 'application/json', ...headers }, signal: ac.signal }); }
    catch (c) { const e = new Error(`${host} could not be reached`); e.net = true; e.code = causeCode(c); e.cause = c; throw e; }
    if (!r.ok) { const e = new Error(`${host} returned ${r.status}`); e.status = r.status; e.retryAfterMs = retryAfterMs(r); throw e; }
    try { return text ? await r.text() : await r.json(); }
    catch (c) {   // an HTML error page, or a body cut off half way: the service answered, but not with data
      const cut = causeCode(c), e = new Error(`${host} returned unreadable data`);
      e.unreadable = true; e.code = cut === 'SyntaxError' || cut === 'UNKNOWN' ? 'EBADJSON' : cut; e.cause = c; throw e;
    }
  })();
  try { return await Promise.race([work, timeout]); }
  catch (e) { e.ms = Date.now() - t0; throw e; }
  finally { clearTimeout(timer); work.catch(() => {}); }
}

async function exec(host, s, j) {
  const t0 = Date.now();
  try {
    let v;
    for (let tries = 1; ; tries++) {
      try { v = await request(host, j.url, j.headers, j.ms, j.text); break; }
      catch (e) {
        e.tries = tries;
        if (!(e.net || e.timeout) || tries > (j.retry ? opts.retries : 0) || s.fails >= opts.retryWhileFails || cooling(s, j.prio)) throw e;
        s.n.retried++;
        await new Promise(r => setTimeout(r, opts.retryMinMs + Math.random() * Math.max(0, opts.retryMaxMs - opts.retryMinMs)));
      }
    }
    s.backoff = 0; s.lastOk = Date.now(); s.fails = 0; s.failSince = 0;
    s.n.ok++; if (s.n.ms.length < 500) s.n.ms.push(Date.now() - t0);
    return v;
  } catch (e) {
    if (!hostFail(e)) { s.fails = 0; s.failSince = 0; s.n.h4xx++; throw e; }
    s.lastErrAt = Date.now(); s.lastErr = { status: e.status || 0, timeout: !!e.timeout, net: !!e.net, unreadable: !!e.unreadable, code: e.code || null };
    s.fails++; if (!s.failSince) s.failSince = s.lastErrAt;
    s.n.fail++;
    if (e.status === 429 || e.status === 503) {
      s.backoff = s.backoff ? Math.min(s.backoff * 2, opts.maxBackoffMs) : opts.baseBackoffMs;
      // Retry-After: 0 (or a date already past) is not "no cooldown": the service is still refusing, so the usual backoff applies
      const wait = e.retryAfterMs > 0 ? Math.min(e.retryAfterMs, opts.maxRetryAfterMs) : s.backoff;
      if (j.prio >= 1) s.until = Date.now() + wait; else s.until0 = Date.now() + wait;
      e.backoff = true; e.retryInMs = wait;
      const keep = [];
      for (const q of s.queue.splice(0)) { if (j.prio >= 1 || q.prio < 1) q.reject(coolErr(host, s, q.prio)); else keep.push(q); }
      s.queue.push(...keep);
    }
    throw e;
  }
}
function pump(host, s) {
  const cap = capFor(host);
  while (s.queue.length) {
    const j = s.queue[0], low = j.prio < 1;
    if (s.active >= cap || (low && s.active0 >= cap - 1)) return;
    s.queue.shift();
    if (cooling(s, j.prio)) { j.reject(coolErr(host, s, j.prio)); continue; }
    s.active++; if (low) s.active0++;
    exec(host, s, j).then(j.resolve, j.reject).finally(() => { s.active--; if (low) s.active0--; pump(host, s); });
  }
}
function schedule(url, headers, ms, prio, retry, text) {
  const host = new URL(url).host, s = hostOf(host);
  return new Promise((resolve, reject) => {
    if (cooling(s, prio)) return reject(coolErr(host, s, prio));
    let i = s.queue.length;
    while (i > 0 && s.queue[i - 1].prio < prio) i--;
    s.queue.splice(i, 0, { url, headers, ms, prio, retry, text, resolve, reject });
    pump(host, s);
  });
}

// prio (optional): higher runs first when a host's queue is backed up (a fraction such as 0.5 runs ahead of 0 but stays in the low lane).
// ms is the timeout of one attempt, so with the one retry a call can take up to 2 x ms + opts.retryMaxMs. o.retry === false: no retry.
// o.text === true: the body is returned as text instead of parsed JSON (a CSV file; send a fitting Accept header), same queue and rules.
function getJSON(url, headers = {}, ms = opts.timeoutMs, prio = 0, o = null) {
  const text = !!(o && o.text), key = url + '\n' + JSON.stringify(headers) + (text ? '\ntext' : '');
  const f = inflight.get(key);
  if (f) return f;
  const p = schedule(url, headers, ms, prio, !(o && o.retry === false), text).finally(() => { inflight.delete(key); });
  inflight.set(key, p);
  return p;
}

function hostState() {
  const now = Date.now(), o = {};
  for (const [h, s] of hosts) o[h] = { active: s.active, queued: s.queue.length, backoff: now < Math.max(s.until, s.until0), cooldownMs: Math.max(0, Math.max(s.until, s.until0) - now), cooldown0Ms: Math.max(0, s.until0 - now), lastOk: s.lastOk, lastErrAt: s.lastErrAt || null, lastErr: s.lastErr, fails: s.fails, failSince: s.failSince || null };
  return o;
}
// Per-host counters since the last call (for one log line a minute): { host: { ok, fail, retried, h4xx, p50, max } }; hosts with no traffic are left out.
function takeStats() {
  const o = {};
  for (const [h, s] of hosts) {
    const n = s.n; if (!(n.ok || n.fail || n.retried || n.h4xx)) continue;
    const ms = n.ms.sort((a, b) => a - b);
    o[h] = { ok: n.ok, fail: n.fail, retried: n.retried, h4xx: n.h4xx, p50: ms.length ? ms[ms.length >> 1] : null, max: ms.length ? ms[ms.length - 1] : null };
    s.n = { ok: 0, fail: 0, retried: 0, h4xx: 0, ms: [] };
  }
  return o;
}
const reset = () => { hosts.clear(); inflight.clear(); };

module.exports = { getJSON, hostState, takeStats, opts, reset };
