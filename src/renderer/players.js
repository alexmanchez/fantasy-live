/* Players page: list, player page, bios and game log. */

import { setH, $, C, esc, f1, pc, arrow } from './core.js';
import { S, view, selPlayer, setSelPlayer } from './state.js';
import { mktTip, pts, stat } from './matchup.js';
import { gamecast } from './gamecast.js';
import { emptyMsg } from './onboarding.js';

/* ---------- players page ---------- */
export const bios = {};
export function allPlayers() {
  if (!S || !S.me) return [];
  const tag = (arr, who, bench) => arr.map(x => ({ ...x, who, bench }));
  const base = [...tag(S.me.S, 'me', false), ...tag(S.me.bn || [], 'me', true), ...tag(S.op.S, 'op', false), ...tag(S.op.bn || [], 'op', true)];
  const seen = new Set(base.map(x => x.id));
  for (const m of S.league || []) for (const sd of [m.h, m.a]) for (const [arr, bn] of [[sd.S, false], [sd.bn || [], true]]) for (const x of arr) if (!seen.has(x.id)) { seen.add(x.id); base.push({ ...x, who: 'lg', team: sd.name, bench: bn }); }
  return base;
}
const STATKEY = { TD: o => o.td, 'Rec yds': o => o.recYds, 'Rush yds': o => o.rushYds, 'Pass yds': o => o.passYds, Catches: o => o.rec, 'Pass TD': o => o.passTd };
export function renderPlayers() {
  const el = $('vPlayers');
  if (!S || !S.me) { setH(el, `<div class="card empty">${emptyMsg('players')}</div>`); return; }
  const P = allPlayers();
  if (selPlayer != null) { const p = P.find(x => x.id === selPlayer); if (p) return renderPlayer(el, p); setSelPlayer(null); }
  const card = x => {
    const it = (S.propsById || {})[x.id] || [];
    const mini = it.filter(i => i.main).slice(0, 3).map(i => `<span class="prop sm2 clk2" data-tk="${esc(i.main.ticker)}" data-lbl="${esc(x.n + ' · ' + i.label + ' ' + i.main.line)}"><span class="mut">${esc(i.label)}</span> <b>${esc(i.main.line)}</b> <b class="g">${pc(i.main.last)}¢</b></span>`).join('');
    return `<div class="pcard" data-pid="${x.id}">${x.head ? `<img src="${esc(x.head)}" alt="">` : `<div class="ph2"></div>`}<div class="pcb"><div><b>${esc(x.n)}</b> <span class="mut sm">${esc(x.slotName)} · ${esc(x.pos)} · ${esc(x.g.ab)}</span></div>
      <div class="sm">${stat(x)}</div><div class="chips" style="margin-top:6px">${mini || '<span class="dim sm">No Kalshi props listed</span>'}</div></div><div class="pcp">${pts(x)}</div></div>`;
  };
  const sec = (title, who) => `<div class="side-h" style="margin:14px 2px 8px">${esc(title)}</div><div class="pgrid">${P.filter(x => x.who === who && !x.bench).map(card).join('')}</div>
    <div class="mut sm" style="margin:10px 2px 6px">Bench</div><div class="pgrid">${P.filter(x => x.who === who && x.bench).map(card).join('')}</div>`;
  setH(el, sec(S.me.name, 'me') + sec(S.op.name, 'op'));
  /* league players are reachable by clicking them in other matchups */
}
async function renderPlayer(el, p) {
  const id = p.id;
  if (!bios[id] && id > 0) { bios[id] = { loading: true }; window.fl.player(id).then(b => { bios[id] = b || {}; if (view === 'players' && selPlayer === id) renderPlayers(); }); }
  const b = bios[id] || {};
  const g = (S.games || []).find(x => x.home.ab === p.g.ab || x.away.ab === p.g.ab);
  const items = (S.propsById || {})[id] || [];
  const col = b.color || C('ini-bg');
  const bx = p.box || {};
  const info = [['HT/WT', b.height && `${b.height}, ${b.weight}`], ['Age', b.age], ['Born', b.dob], ['Exp', b.exp], ['College', b.college], ['Draft', b.draft], ['Birthplace', b.birth], ['Status', b.status]].filter(x => x[1]);
  const ladder = it => {
    const cur = p.box && STATKEY[it.label] ? STATKEY[it.label](p.box) : null;
    return `<div class="card lad"><div class="h"><span>${esc(it.label)}</span><span>${cur != null ? `Now <b style="color:var(--tx)">${cur}</b>` : ''}</span></div>
      <table><thead><tr><th>Line</th><th class="r">Chance</th><th class="r">Change</th><th class="r"></th><th class="r"></th><th class="r" style="width:30%">Progress</th></tr></thead><tbody>
      ${it.ladder.map(m => { const d = m.last != null && m.prev != null ? Math.round((m.last - m.prev) * 100) : 0; const need = m.strike != null ? m.strike + 0.5 : null; const prog = cur != null && need ? Math.min(1, cur / need) : null;
        return `<tr class="${m.hit ? 'hitrow' : m.miss ? 'missrow' : ''} clk2" data-tk="${esc(m.ticker)}" data-lbl="${esc((b.name || p.n) + ' · ' + it.label + ' ' + m.line)}"><td><b>${esc(m.line)}</b></td><td class="r ct"><span class="pct">${m.hit ? '✓' : m.last != null ? pc(m.last) + '%' : '–'}</span></td><td class="r">${m.hit ? '' : arrow(d)}</td><td class="r">${m.hit || m.miss ? '' : `<span class="yes">Yes ${m.ask != null ? pc(m.ask) + '¢' : '–'}</span>`}</td><td class="r">${m.hit || m.miss ? '' : `<span class="no">No ${m.bid != null ? (100 - pc(m.bid)) + '¢' : '–'}</span>`}</td><td class="r">${prog != null ? `<span class="pbar"><i style="width:${Math.round(prog * 100)}%"></i></span> <span class="sm mut">${cur}/${need}</span>` : m.hit ? '<span class="hit">Hit</span>' : ''}</td></tr>`; }).join('')}
      </tbody></table></div>`;
  };
  setH(el, `<div style="margin:2px 0 12px"><button id="pBack">← All players</button></div>
    <div class="card bio" style="border-top:4px solid ${esc(col)}">
      <div class="bio-top">${b.head || p.head ? `<img class="bhs" src="${esc(b.head || p.head)}" alt="">` : ''}
        <div style="min-width:0"><div class="mut">${esc(b.jersey || '')} · ${esc(b.pos || p.pos)} · ${esc(b.team || p.g.ab)}</div><h1 style="margin:2px 0 6px;font-size:30px">${esc(b.name || p.full || p.n)}</h1>
          <div class="sm"><span class="${p.who === 'me' ? 'g' : p.who === 'op' ? 'p' : 'mut'}">${p.who === 'me' ? esc(S.me.name) : p.who === 'op' ? esc(S.op.name) : esc(p.team || '')}</span> · ${p.bench ? 'Bench' : esc(p.slotName)}${p.inj && p.inj !== 'ACTIVE' ? ` · <span class="inj">${esc(p.inj)}</span>` : ''}</div></div>
        ${b.teamLogo ? `<img src="${esc(b.teamLogo)}" alt="" style="width:72px;height:72px;margin-left:auto">` : ''}</div>
      <div class="bio-grid">${info.map(([k, v]) => `<div><span class="mut sm">${esc(k)}</span><div>${esc(v)}</div></div>`).join('')}${b.loading ? '<div class="mut">Loading bio…</div>' : ''}</div>
    </div>
    <div class="card tw" style="margin-top:14px">
      <div class="twl">
        <div class="h"><span>This week</span></div>
        <div style="display:flex;gap:26px;align-items:flex-end"><div><div class="mut sm">Fantasy pts</div><div class="pts" style="font-size:52px">${f1(p.act)}</div></div><div><div class="mut sm">ESPN proj</div><div class="pts" style="font-size:30px">${f1(p.proj)}</div></div><div><div class="mut sm">Live proj</div><div class="pts" style="font-size:30px">${f1(p.live)}</div></div>${p.mkt ? `<div data-mkp="${p.id}" style="cursor:pointer" title="${esc(mktTip(p.mkt))} Click for the breakdown."><div class="mut sm">Market proj</div><div class="pts bl" style="font-size:30px">${f1(p.mkt.mean)} <span class="sm dim" style="font:11.5px Inter,sans-serif">${f1(p.mkt.floor)}–${f1(p.mkt.ceil)}</span></div></div>` : ''}</div>
        <div style="margin-top:12px">${stat(p)}</div>
        ${bx.line || p.brk ? '' : '<div class="dim sm" style="margin-top:6px">No stats yet</div>'}
        <div class="h" style="margin-top:18px"><span>${esc(b.statsTitle || 'Season stats')}</span></div>
        <div class="sgrid">${(b.stats || []).map(x => `<div><div class="mut sm">${esc(x.name)}</div><div class="pts" style="font-size:24px">${esc(x.v)}</div>${x.rank ? `<div class="dim sm">${esc(x.rank)} in NFL</div>` : ''}</div>`).join('') || '<span class="mut">–</span>'}</div>
      </div>
      <div class="twr">${g ? gamecast(g, 'p') : '<div class="mut">No game this week.</div>'}</div>
    </div>
    <div class="side-h" style="margin:16px 2px 8px">Kalshi props <span class="mut sm" style="font-weight:400">· click any line for its price chart</span></div>
    ${items.length ? `<div class="two">${items.map(ladder).join('')}</div>` : `<div class="card mut">Kalshi has no props listed for ${esc(p.n)} right now.</div>`}
    <div class="side-h" style="margin:16px 2px 8px">Game log <span class="mut sm" style="font-weight:400">· fantasy points in your league's scoring</span></div>
    <div class="card" id="glog">${glogHtml(id, p)}</div>`);
  if (!logs[id]) { logs[id] = { loading: true }; window.fl.gamelog(id).then(v => { logs[id] = v || { rows: [] }; const el2 = $('glog'); if (el2 && selPlayer === id) setH(el2, glogHtml(id, p)); }); }
  $('pBack').onclick = () => { setSelPlayer(null); renderPlayers(); window.scrollTo(0, 0); };
}

/* ---------- game log ---------- */
const logs = {};
function glogHtml(id, p) {
  const L = logs[id];
  if (!L || L.loading) return '<div class="mut">Loading game log…</div>';
  if (L.error) return `<div class="mut">Couldn't load the game log (${esc(L.error)}).</div>`;
  const qb = (L.pos || p.pos) === 'QB', kd = ['K', 'D/ST'].includes(L.pos || p.pos);
  const v = x => x == null ? '<span class="dim">–</span>' : (Math.round(x * 10) / 10);
  const head = qb ? ['CMP/ATT', 'YDS', 'TD', 'INT', 'CAR', 'YDS', 'TD'] : kd ? [] : ['REC', 'YDS', 'TD', 'TAR', 'CAR', 'YDS', 'TD'];
  const cells = r => qb ? [r.cmp != null ? `${r.cmp}/${r.att}` : null, r.passYds, r.passTd, r.int, r.car, r.rushYds, r.rushTd] : kd ? [] : [r.rec, r.recYds, r.recTd, r.tgt, r.car, r.rushYds, r.rushTd];
  const played = L.rows.filter(r => r.fpts != null);
  const max = Math.max(1, ...played.map(r => r.fpts));
  return `<div class="sm mut" style="margin-bottom:8px">Season <b style="color:var(--tx)">${f1(L.total)}</b> pts${L.avg != null ? ` · avg <b style="color:var(--tx)">${f1(L.avg)}</b>` : ''}${L.owned != null ? ` · ${f1(L.owned)}% rostered` : ''}</div>
  <table class="glog"><thead><tr><th>WK</th><th>OPP</th>${head.map(h => `<th class="r">${h}</th>`).join('')}<th class="r">PROJ</th><th class="r">FPTS</th><th style="width:22%"></th></tr></thead><tbody>
  ${L.rows.map(r => `<tr class="${r.opp === 'BYE' ? 'dim' : ''}"><td>${r.wk}</td><td>${esc(r.opp)}</td>${cells(r).map(c => `<td class="r">${typeof c === 'string' ? c : v(c)}</td>`).join('')}<td class="r mut">${v(r.proj)}</td><td class="r"><b>${r.fpts != null ? f1(r.fpts) : '<span class="dim">–</span>'}</b></td><td>${r.fpts != null ? `<span class="gbar"><i style="width:${Math.max(2, Math.round(r.fpts / max * 100))}%;background:${r.proj != null && r.fpts >= r.proj ? 'var(--me)' : 'var(--opp)'}"></i></span>` : ''}</td></tr>`).join('')}
  </tbody></table>`;
}
