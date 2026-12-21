'use strict';
// "Does the real league get the data the features need?" One main.log line of counts (never a name), written when the counts change,
// at most every 2 minutes (test-quality audit, section 5.1: a feature that silently falls back shows as a zero in the first log the owner
// sends). Pure: main.js hands it each snapshot it writes to last.json (every 30 s) and logs the line it returns. test/coverage.test.js.

const LIVE_STATES = new Set(['PRE', 'LIVE']);

// counts from one snapshot
function counts(s) {
  const sides = [s && s.me, s && s.op].filter(Boolean);
  const starters = sides.flatMap(sd => sd.S || []).filter(p => p && !p.out && p.g && LIVE_STATES.has(p.g.state));
  const all = sides.flatMap(sd => [...(sd.S || []), ...(sd.bn || [])]).filter(p => p && p.g);
  const state = new Map(all.map(p => [String(p.id), p.g.state]));
  const props = (s && s.propsById) || {};
  const mkt = { good: 0, thin: 0, espn: 0 };
  for (const p of starters) mkt[p.mkt && p.mkt.quality === 'good' ? 'good' : p.mkt ? 'thin' : 'espn']++;
  let rungs = 0, kick = 0;
  for (const [id, items] of Object.entries(props)) if (state.get(id) === 'LIVE') for (const it of items || []) for (const r of it.ladder || []) {
    if (!r || r.src === 'settled' || r.src === 'box') continue;
    rungs++; if (r.chgBase === 'kickoff') kick++;
  }
  const games = (s && s.games) || [], live = games.filter(g => g.state === 'in'), open = games.filter(g => g.state !== 'post');
  const kl = live.filter(g => g.klive);
  const fa = s && s.fa;
  return {
    starters: starters.length, mkt,
    props: starters.filter(p => (props[p.id] || []).length).length,
    kick, rungs,
    live: live.length, klive: kl.length, noDown: kl.filter(g => g.klive.down == null).length,
    open: open.length, pm: open.filter(g => g.pm).length,
    fa: fa && Array.isArray(fa.rows) ? { rows: fa.rows.length, priced: fa.rows.filter(r => r.mkt).length, dst: (fa.dst || []).length, models: (fa.dst || []).filter(d => d.model).length } : null,
    weekly: s && s.season ? !!s.season.weekly : null
  };
}

function line(c) {
  return 'coverage: ' + [
    `${c.starters} starters to play, market projections ${c.mkt.good} good / ${c.mkt.thin} thin / ${c.mkt.espn} ESPN, props for ${c.props}`,
    `kickoff prices on ${c.kick} of ${c.rungs} live rungs`,
    `Kalshi live data for ${c.klive} of ${c.live} live games${c.noDown ? ` (no down on ${c.noDown})` : ''}`,
    `Polymarket for ${c.pm} of ${c.open} open games`,
    c.fa ? `free agents ${c.fa.rows} rows (${c.fa.priced} priced), ${c.fa.dst} D/ST (${c.fa.models} modelled)` : 'free agents not loaded',
    c.weekly == null ? 'season sim not run' : `season sim ${c.weekly ? 'on' : 'WITHOUT'} weekly projections`
  ].join('; ');
}

// A tracker: call it with each snapshot; it returns the line when the counts changed since the last line (and 2 minutes have passed),
// else null.
function tracker(minMs = 120000) {
  let last = '', at = 0;
  return (snap, now = Date.now()) => {
    if (!snap || now - at < minMs) return null;
    const l = line(counts(snap));
    if (l === last) return null;
    last = l; at = now; return l;
  };
}

module.exports = { counts, line, tracker };
