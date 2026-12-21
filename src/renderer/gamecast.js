/* GameCast view: the canvas field wrapper, drive list and play controls (the engine itself is gcengine.js). */

import { esc, ORD, RB, PR, SEG, clockQ } from './core.js';
import { view, selPlayer } from './state.js';
import { spot, field, toPips, kl, mg, renderGames } from './games.js';
import { renderMarket } from './markets.js';
import { renderPlayers } from './players.js';
import { GC } from './gcengine.js';
import { endWord } from './gcplay.js';
import { gsTab, setGsTab, setBoxSide, tabsH, statsPanel } from './gstats.js';

/* ---------- GameCast (big field + drive panel) ---------- */
let gcDrive = {}; const driveFetch = {};
// GC-12: every overtime period has its own name (OT, 2OT, ...) and the line score's OT cell sums them
const otName = q => q > 5 ? `${q - 4}OT` : q > 4 ? 'OT' : ORD(q);
// Big field: a canvas that gcengine.js animates on its own frame loop. We only hand it the latest state here.
export function gcField(id, G, viewing, mini, pre) {
  if (!window.GC) return field(G);
  const t = x => ({ ab: x.ab, name: x.name, color: x.color, alt: x.alt, logo: x.logo });
  const sp = G.state === 'in' ? spot(G) : null, D = G.drive;
  const key = (mini ? 'c' : pre || 'g') + id;
  GC.set(key, { away: t(G.away), home: t(G.home), state: G.state, viewing: !!viewing, mini: !!mini, red: !!(G.sit && G.sit.red),
    sp: sp ? { pos: sp.pos, dir: sp.dir || 0, gain: sp.gain } : null,
    label: G.state === 'in' ? clockQ(G.detail) : G.state === 'post' ? G.detail : 'Kickoff ' + new Date(G.date).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' }),
    drive: D && D.plays && D.plays.length ? { id: D.id, away: !!D.away, start: D.start, live: !!D.live, plays: D.plays } : null });
  const o = GC.opt;
  // the wrapper sets the size; the canvas is absolutely placed so its pixel size can never feed back into layout
  // (sizing is inline as well as in styles.css so a missing stylesheet rule can't let the canvas grow)
  const cv = `<div class="gcbox${mini ? ' mini' : ''}" style="position:relative;overflow:hidden;aspect-ratio:1000/${mini ? 300 : 420}"><canvas class="gcfx" id="gcfx-${esc(key)}" data-gc="${esc(key)}" style="position:absolute;inset:0;width:100%;height:100%"></canvas></div>`;
  if (mini) return cv;
  return `${cv}
    <div class="gcopt"><span class="gckey" title="Each bar on the field is one play of this drive. Hover a bar for the play, click it to watch it."><span><i></i>Run</span><span><i class="pa"></i>Pass</span><span><i class="pe"></i>Penalty</span><span><i class="ki"></i>Kick</span><span><i class="lo"></i>Loss</span><span><i class="sc"></i>Score</span></span><span class="segs"><button class="seg ${o.skin !== 'retro' ? 'on' : ''}" data-gcskin="cast"${SEG(o.skin !== 'retro')}>Sky Cam</button><button class="seg ${o.skin === 'retro' ? 'on' : ''}" data-gcskin="retro"${SEG(o.skin === 'retro')}>Arcade</button></span><button class="seg ${o.players ? 'on' : ''}" data-gcpl="1"${PR(o.players)} title="Players are a stylized formation, not real tracking">Players</button></div>`;
}
// pre = canvas key prefix: 'g' on the Matchup tab, 'p' on a player page (both can be in the DOM at once)
export function gamecast(g, pre = 'g') {
  const G0 = mg(g), K = kl(g);
  const selId = gcDrive[g.id];
  let G = G0, viewing = null;
  const selD = selId && (g.drives || []).find(d => d.id === selId);
  if (selD) {
    const fk = g.id + ':' + selId + ':' + (selD.n || 0); // refetch when an in-progress drive gains a play
    const sk = g.id + ':' + selId;   // last good copy of this drive, shown while a newer one loads
    if (!driveFetch[fk]) {
      driveFetch[fk] = { loading: true };
      const land = v => { const ok = v && Array.isArray(v.plays); driveFetch[fk] = ok ? v : { failed: true }; if (ok) driveFetch[sk] = v; renderMarket(); };
      window.fl.drive(g.id, selId).then(land, () => land(null));
    }
    const full = driveFetch[fk].loading && driveFetch[sk] ? driveFetch[sk] : driveFetch[fk];
    if (full && full.plays) {
      viewing = full;
      const last = full.plays[full.plays.length - 1];
      G = { ...G0, state: 'in', drive: { ...full, live: true }, klive: last ? { ...(G0.klive || {}), pos: last.e, possHome: !full.away, yfd: 0, goal: false } : G0.klive, sit: { ...G0.sit, red: false } };
    }
  }
  const failed = !!(selD && !viewing && (driveFetch[g.id + ':' + selId + ':' + (selD.n || 0)] || {}).failed);
  const sp = G.state === 'in' ? spot(G) : null;
  const toN = t => K && G0.state === 'in' ? (t === G0.away ? K.toA : K.toH) : null;
  const sc = t => `<div class="bft"><img src="${esc(t.logo)}" alt=""><div><div class="ab">${esc(t.ab)}</div><div class="rec">${esc(t.rec)}</div>${toN(t) != null ? `<div class="tos" title="Timeouts left: ${toN(t)}"><span class="tol">TIMEOUTS</span> ${toPips(toN(t))}</div>` : ''}</div></div>`;
  const ls = (t) => { const a = t.ls || []; return [0, 1, 2, 3].map(i => `<td>${a[i] != null ? a[i] : ''}</td>`).join('') + `<td>${a.slice(4).some(v => v != null) ? a.slice(4).reduce((x, y) => x + (Number(y) || 0), 0) : ''}</td><td><b>${G0.state === 'pre' ? '' : t.score}</b></td>`; };
  const cur = G0.drive;
  const ballOn = (() => { const p = sp ? sp.pos : null; if (p == null) return '–'; return p === 50 ? '50' : p < 50 ? `${G0.away.ab} ${p}` : `${G0.home.ab} ${100 - p}`; })();
  const dd = (G0.sit.dd || '').split(' at ')[0];
  const resultTxt = viewing ? (viewing.result || 'In progress') : cur && cur.result ? cur.result : G0.state === 'in' ? 'In progress' : G0.state === 'post' ? endWord(G0) : '–';
  const drives = (g.drives || []).slice().reverse();
  const dfilter = gcFilter[g.id] || 'all';
  const dl = drives.filter(d => dfilter === 'all' || (dfilter === 'score' && d.isScore) || (dfilter === 'q' + d.q));
  const qs = [...new Set(drives.map(d => d.q).filter(Boolean))].sort();
  return `<div class="bigfield gcast${window.GC && GC.opt.skin === 'retro' ? ' arc' : ''}" data-gcg="${esc(g.id)}" data-gck="${pre}"${pre === 'p' ? ' style="margin:0"' : ''}>
    <div class="bfh">${sc(G0.away)}<div class="bfs"><span class="bfn">${G0.state === 'pre' ? '' : G0.away.score}</span>${sp && sp.possAway && !viewing ? '<span class="poss">●</span>' : ''}<div class="bfc">${G0.state === 'in' ? `<span class="tlive">${esc(clockQ(G0.detail))}</span>` : G0.state === 'post' ? endWord(G0) : esc(new Date(G0.date).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' }))}<div class="mut sm">${esc(G0.tv || '')}</div></div>${sp && sp.possHome && !viewing ? '<span class="poss">●</span>' : ''}<span class="bfn">${G0.state === 'pre' ? '' : G0.home.score}</span></div>${sc(G0.home).replace('class="bft"', 'class="bft r"')}</div>
    ${tabsH()}
    ${gsTab() !== 'cast' ? statsPanel(G0, gcRedraw) : `<div class="gcgrid">
      <div>
        ${failed ? `<div class="viewing bad" role="alert">Couldn't load that drive. <button class="seg" data-gcd="">Back to live</button></div>` : ''}
        ${viewing ? `<div class="viewing">Viewing drive: <b>${esc(viewing.ab)}</b> · ${esc(viewing.desc)} · ${esc(viewing.result || 'in progress')} <button class="seg" data-gcd="">Back to live</button></div>` : ''}
        ${gcField(g.id, G, viewing, false, pre)}
        <div class="gcstats">
          <div><span>Down</span><b>${esc(viewing ? '–' : dd || '–')}</b></div>
          <div><span>Ball on</span><b>${esc(ballOn)}</b></div>
          <div><span>${viewing ? 'Drive' : 'This drive'}</span><b>${esc((viewing || cur || {}).desc || '–')}</b></div>
          <div><span>Result</span><b class="${/Touchdown|Field Goal|TD|FG/i.test(resultTxt) ? 'gold' : ''}">${esc(resultTxt)}</b></div>
        </div>
        ${G0.state === 'in' && G0.sit.last && !viewing ? `<div class="lastplay"><span class="mut sm">LAST PLAY</span><div>${esc(G0.sit.last)}</div></div>` : ''}
      </div>
      <div class="gcside">
        <table class="lsc"><thead><tr><th></th><th>1</th><th>2</th><th>3</th><th>4</th><th>OT</th><th>T</th></tr></thead><tbody>
          <tr><td><b>${esc(G0.away.ab)}</b></td>${ls(G0.away)}</tr><tr><td><b>${esc(G0.home.ab)}</b></td>${ls(G0.home)}</tr></tbody></table>
        <div class="segs dtabs"><button class="seg ${dfilter === 'all' ? 'on' : ''}" data-gcf="all"${SEG(dfilter === 'all')}>All drives</button><button class="seg ${dfilter === 'score' ? 'on' : ''}" data-gcf="score"${SEG(dfilter === 'score')}>Scoring</button>${qs.map(q => `<button class="seg ${dfilter === 'q' + q ? 'on' : ''}" data-gcf="q${q}"${SEG(dfilter === 'q' + q)}>${otName(q)}</button>`).join('')}</div>
        <div class="dlist">${dl.map((d, i) => `<div class="drow ${d.id === selId ? 'on' : ''} ${d.isScore ? 'score' : ''}" ${RB} aria-expanded="${d.id === selId}" data-gcd="${esc(d.id)}">${d.logo ? `<img src="${esc(d.logo)}" alt="">` : ''}<div><b>${esc(d.ab)}</b> <span class="mut">${esc(d.desc)}</span><div class="sm"><span class="${d.isScore ? 'gold' : 'mut'}">${esc(d.result || (i === 0 && G0.state === 'in' ? 'In progress' : ''))}</span> <span class="dim">· ${d.q > 4 ? otName(d.q) : ORD(d.q || 1) + ' Qtr'} · ${esc(d.startText)}${d.endText ? ' → ' + esc(d.endText) : ''}</span></div></div><span class="dchev">${d.id === selId ? '▾' : '▸'}</span></div>${d.id === selId ? drivePlays(g.id, viewing, failed) : ''}`).join('') || `<div class="mut sm">${G0.state === 'post' ? 'No drive list for this game.' : G0.state === 'in' ? 'The first drive shows up as soon as it starts.' : 'Drives show up once the game starts.'}</div>`}</div>
      </div>
    </div>`}
  </div>`;
}
// Every play of the selected drive; clicking one animates it on the field.
const gcPlay = {};
function drivePlays(gid, full, failed) {
  if (failed) return `<div class="dplays"><div class="mut sm">Couldn't load that drive.</div></div>`;
  if (!full || !full.plays) return '<div class="dplays"><div class="mut sm">Loading plays…</div></div>';
  if (!full.plays.length) return '<div class="dplays"><div class="mut sm">No plays recorded for this drive.</div></div>';
  const cls = pl => { const k = window.GC ? GC.kind(pl) : ''; return pl.sc ? 'sc' : k === 'pen' ? 'pe' : k === 'sack' || k === 'int' || pl.y < 0 ? 'lo' : k === 'pass' || k === 'inc' ? 'pa' : k === 'kick' || k === 'punt' || k === 'fg' ? 'ki' : ''; };
  return `<div class="dplays"><div class="dplh"><span class="mut sm">${full.plays.length} play${full.plays.length === 1 ? '' : 's'} · click one to watch it</span><button class="seg" data-gcr="1">▶ Replay drive</button></div>
    ${full.plays.map((pl, i) => `<div class="prow ${gcPlay[gid] === i ? 'on' : ''}" ${RB} data-gcp="${i}"><span class="gckey"><i class="${cls(pl)}"></i></span><div><b>${esc(pl.dd || pl.ty || 'Play')}</b><div class="sm mut">${esc(pl.t)}</div></div></div>`).join('')}</div>`;
}
const gcFilter = {};
// GameCast controls work wherever the component is shown (Matchup tab or a player page)
function gcRedraw() { renderMarket(); if (view === 'players' && selPlayer != null) renderPlayers(); }

export function initGamecast() {
  document.addEventListener('click', e => {
    const box = e.target.closest('.gcast'); if (!box) return;
    const gid = box.dataset.gcg, key = (box.dataset.gck || 'g') + gid;
    const st = e.target.closest('[data-gst]'); if (st) { setGsTab(st.dataset.gst); gcRedraw(); return; }
    const sb = e.target.closest('[data-gsb]'); if (sb) { setBoxSide(gid, sb.dataset.gsb); gcRedraw(); return; }
    const pp = e.target.closest('[data-gcp]'); if (pp && window.GC) { gcPlay[gid] = Number(pp.dataset.gcp); GC.play(key, gcPlay[gid]); gcRedraw(); return; }
    const rp = e.target.closest('[data-gcr]'); if (rp && window.GC) { gcPlay[gid] = null; GC.replay(key); gcRedraw(); return; }
    const d = e.target.closest('[data-gcd]'); if (d) { gcDrive[gid] = d.dataset.gcd && d.dataset.gcd !== gcDrive[gid] ? d.dataset.gcd : null; gcPlay[gid] = null; for (const k in driveFetch) if (k.startsWith(gid + ':') && driveFetch[k].failed) delete driveFetch[k]; gcRedraw(); return; }
    const f = e.target.closest('[data-gcf]'); if (f) { gcFilter[gid] = f.dataset.gcf; gcRedraw(); return; }
    const k = e.target.closest('[data-gcskin]'); if (k && window.GC) { GC.setOpt('skin', k.dataset.gcskin); gcRedraw(); renderGames(); return; }
    const pb = e.target.closest('[data-gcpl]'); if (pb && window.GC) { GC.setOpt('players', !GC.opt.players); gcRedraw(); }
  });
}
