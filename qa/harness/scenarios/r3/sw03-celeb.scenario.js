// Round 3 verifier, SW2-03/04: renderer celebrations for feed items built by the REAL main.js feedChange (qa/round3/gen-feed.js -> feed-cases.json).
// Counts celebration/toast elements created (MutationObserver) per case. Run: electron qa/harness/run.js --scenario=<this> --out=qa/shots/r3
const F = require('../fix-b/lib.js'); const path = require('path'), fs = require('fs');
const CASES = JSON.parse(fs.readFileSync(path.resolve(__dirname, '..', '..', '..', 'round3', 'feed-cases.json'), 'utf8'));
let seq = 900000, fails = 0;
module.exports = async ctx => {
  await ctx.resize(1500, 940);
  const chk = (name, cond, extra) => { if (!cond) fails++; ctx.log((cond ? 'PASS ' : 'FAIL ') + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); };
  const fresh = async (mode, reduced) => {
    await ctx.js("localStorage.setItem('fl.tour','1'); localStorage.setItem('fl.celeb','" + (mode || 'all') + "');" + (reduced ? "localStorage.setItem('fl.motion','reduce');" : "localStorage.removeItem('fl.motion');"));
    await ctx.reload(); await ctx.sleep(300);
    await ctx.js(`window.__cel=[]; new MutationObserver(ms=>{for(const m of ms)for(const n of m.addedNodes){ if(n.nodeType===1&&(n.classList.contains('celeb')||n.classList.contains('celeb-toast'))) window.__cel.push({cls:n.className, txt:(n.innerText||'').replace(/\\s+/g,' ').slice(0,90), t:Date.now()}); }}).observe(document.body,{childList:true}); 0`);
  };
  const send = async (items, shift = 0) => {
    const s = F.clone(F.L.four(ctx)); s.seq = ++seq; s.t = Date.now();
    const base = Date.now() - 4000;
    s.feed = items.map(x => ({ ...x, t: base + x.t - Math.min(0, ...items.map(y => y.t)) + shift }));
    await ctx.send(s); await ctx.sleep(300);
  };
  const pump = async (ms) => { const end = Date.now() + ms; while (Date.now() < end) { await ctx.js(`(()=>{const c=document.querySelector('.celeb'); if(c) c.click(); const t=document.querySelector('.celeb-toast'); if(t) t.click(); 0})()`); await ctx.sleep(250); } };
  const celebs = () => ctx.js('window.__cel');
  const play = async (name, mode, reduced) => {
    await fresh(mode, reduced);
    await send([]);                                   // primes the renderer's feed (first snapshot never celebrates)
    await send(CASES[name]); await pump(2600);
    const r = await celebs(); ctx.log(`   ${name} [${mode || 'all'}${reduced ? ',reduced' : ''}] -> ${r.length ? r.map(c => c.cls.replace('celeb ', 'FULL-').replace('celeb-toast ', 'TOAST-') + ' "' + c.txt + '"').join(' | ') : 'nothing'}`); return r;
  };
  const full = r => r.filter(c => /^celeb /.test(c.cls) && !/toast/.test(c.cls)).length, toast = r => r.filter(c => /toast/.test(c.cls)).length;
  let r;
  r = await play('A_rush_td_plus_xp'); chk('A rushing TD + XP: 1 full celebration, kicker never', full(r) === 1 && toast(r) === 0 && !/Bass/.test(JSON.stringify(r)), { full: full(r), toast: toast(r) });
  r = await play('B_pass_td_both_mine'); chk('B pass TD, passer and scorer mine: exactly 1 full celebration (scorer)', full(r) === 1, { full: full(r), toast: toast(r) });
  ctx.log(`INFO B: also ${toast(r)} toast(s) for the passer in the same play`); chk('B2 no second toast on top of the scorer celebration (spec: toast only when scorer is not celebrated)', toast(r) === 0, { toast: toast(r) });
  r = await play('C_pass_td_only_passer_mine'); chk('C passer only: a small toast, no full-screen', full(r) === 0 && toast(r) === 1 && /TD PASS/.test(JSON.stringify(r)), { full: full(r), toast: toast(r) });
  r = await play('C2_pass_td_scorer_mine_passer_opp'); chk('C2 scorer mine, passer opp: mine full; the opp passer toast is not a 2nd full', full(r) === 1, { full: full(r), toast: toast(r) });
  r = await play('D_two_point'); chk('D two-point conversion: nothing', r.length === 0, r);
  r = await play('E_dst_pick_six_with_team_in_text'); chk('E D/ST TD (team in text): DEFENSE TD', full(r) === 1 && /DEFENSE TD/.test(JSON.stringify(r)), r);
  r = await play('E2_dst_fumble_return_no_team_in_text'); chk('E2 D/ST TD when the text has no team name: nothing (never matched)', r.length === 0, r); ctx.log('INFO E2: a defensive touchdown with no team name in the ESPN text produces no celebration and an "unmatched" feed row');
  r = await play('F_two_steps'); chk('F points in two steps: one celebration', full(r) === 1, { full: full(r) });
  r = await play('G_overturned_within_60s'); chk('G overturned within 60 s: item folded away, nothing shown (feed was never sent with it)', r.length === 0);
  r = await play('G2_overturned_after_60s'); ctx.log('INFO G2 phantom item (td flag, d=0): celebrations=' + r.length);
  await ctx.js(`document.querySelectorAll('.celeb,.celeb-toast').forEach(e=>e.remove())`);
  const rows = await ctx.js(`(()=>{const o=[]; document.querySelectorAll('#feed .fi, .fi, .fp, .tcl2, .tk2').forEach(e=>o.push(e.innerText.replace(/\\s+/g,' ').slice(0,100))); return o.slice(0,6)})()`);
  ctx.log('INFO G2 feed/ticker text: ' + JSON.stringify(rows)); await ctx.shot('sw03-g2-phantom');
  r = await play('H_late_after_next_plays'); chk('H TD points after two later plays: celebrates once', full(r) === 1, { full: full(r) });
  r = await play('I_points_before_text'); chk('I points before text: no celebration, no "stat correction" wording', r.length === 0);
  r = await play('J_unmatched_6pts_opp_and_mine'); chk('J unmatched +6: no celebration', r.length === 0);
  // modes
  r = await play('C2_pass_td_scorer_mine_passer_opp', 'off'); chk('mode off: nothing', r.length === 0, r);
  r = await play('A_rush_td_plus_xp', 'mine'); chk('mode mine: my TD still celebrates', full(r) === 1);
  r = await play('A_rush_td_plus_xp', 'all', true); chk('reduced motion: toast only', full(r) === 0 && toast(r) === 1, { full: full(r), toast: toast(r) });
  // repeated identical snapshot, and same item resent with a later snapshot: no repeat
  await fresh('all'); await send([]); await send(CASES.A_rush_td_plus_xp); await pump(1500); await send(CASES.A_rush_td_plus_xp); await send(CASES.A_rush_td_plus_xp); await pump(1500); r = await celebs();
  chk('resent feed (same items) does not celebrate again', full(r) === 1, { full: full(r) });
  // an item whose points grew (0.5 -> 6.5 merged) keeps its time: no second celebration
  // restored feed on first snapshot: nothing
  await fresh('all'); await send(CASES.A_rush_td_plus_xp); await pump(1500); r = await celebs(); chk('first snapshot already holding a fresh TD (restart): no celebration', r.length === 0, { n: r.length });
  // two different TDs 3 s apart, both mine: queue shows both, in order
  await fresh('all'); await send([]);
  const two = [...CASES.A_rush_td_plus_xp.filter(x => x.td).map(x => ({ ...x, t: 0, playKey: 'g1|1|X1' })), ...CASES.C2_pass_td_scorer_mine_passer_opp.filter(x => x.td && x.scorer).map(x => ({ ...x, t: 3000 }))];
  await send(two); await pump(4000); r = await celebs(); chk('two TDs 3 s apart by two players: 2 full celebrations queued', full(r) === 2, r.map(c => c.txt));
  ctx.log(`RESULT fails=${fails} consoleErrors=${ctx.errors.length}`); if (ctx.errors.length) ctx.log(JSON.stringify(ctx.errors.slice(0, 5)));
};
