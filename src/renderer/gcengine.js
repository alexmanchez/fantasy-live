/* GameCast field renderer (Sky Cam + Cartridge arcade mode).
   Draws on a <canvas class="gcfx" data-gc> that gamecast.js emits; runs its own requestAnimationFrame loop so the
   1 s snapshot tick never restarts an animation. The renderer only calls GC.set(id, model) with the latest state.
   Field frame: x = 0..100 yards from the away goal line (left), v = 0 (far sideline) .. 1 (near sideline).
   Play animations are choreographed from ESPN play-by-play (start/end spot, type, text); there is no tracking data. */

import { kind, toOff, yardLine, playKey, newPlay, EZ_SPAN, EZ_GAP, ezLayout } from './gcplay.js';

const LW = 1000, FW = 53.33;
const VIEW = { big: { H: 420, hz: -640.5, k: 1040.5, lift: 100 }, mini: { H: 300, hz: -491, k: 777, lift: 76 } }; // logical height + perspective per canvas size
let G = VIEW.big;
let U = 4; // logical units per arcade pixel (set from the canvas size so pixels stay square and chunky)
const opt = { skin: 'cast', players: true };
try { const v = JSON.parse(localStorage.getItem('fl.gc')); if (v && typeof v === 'object' && !Array.isArray(v)) { if (typeof v.players === 'boolean') opt.players = v.players; if (v.skin === 'retro') opt.skin = 'retro'; } else if (v != null) localStorage.removeItem('fl.gc'); } catch (e) {}
if (opt.skin !== 'retro') opt.skin = 'cast';
// reduced motion (the system setting or the switch in Settings): every play is drawn in its final state, nothing animates
const reduced = () => document.documentElement.dataset.motion === 'reduce';
const states = {};
const low = document.createElement('canvas'), lctx = low.getContext('2d');

const SK = {
  retro: { low: true, font: '"Press Start 2P","Courier New",monospace',
    dark: { turf: ['#0f5c2b', '#12702f'], line: '#cfeec4', num: 'rgba(255,255,255,.55)', los: '#4c8dff', fd: '#ffd84a' },
    light: { turf: ['#2fa64a', '#39b755'], line: '#ffffff', num: 'rgba(255,255,255,.8)', los: '#1f5fe0', fd: '#ffe14a' } },
  cast: { persp: true, font: '"Barlow Condensed","Bahnschrift","Segoe UI",sans-serif',
    dark: { turf: ['#155a31', '#18653a'], line: 'rgba(255,255,255,.62)', num: 'rgba(255,255,255,.42)', los: '#4c8dff', fd: '#f5c542' },
    light: { turf: ['#3d9a56', '#46a660'], line: 'rgba(255,255,255,.88)', num: 'rgba(255,255,255,.62)', los: '#2f6bff', fd: '#ffd21f' } }
};
let S = SK.cast, pal = S.dark, dark = true;

const lerp = (a, b, t) => a + (b - a) * t, cl = (t, a, b) => Math.max(0, Math.min(1, (t - a) / (b - a)));
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const ease = t => t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
const q = v => Math.round(v / U) * U;

/* ---------- colors ---------- */
const rgb = h => { const m = /^#?([0-9a-f]{6})$/i.exec(String(h || '').trim()); if (!m) return [120, 120, 120]; const n = parseInt(m[1], 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
const lum = h => { const c = rgb(h).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }); return .2126 * c[0] + .7152 * c[1] + .0722 * c[2]; };
const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
const hex = h => /^#[0-9a-f]{6}$/i.test(String(h || '')) ? h : '#777777';
// Pick each team's jersey from its two colors so both read on the turf and differ from each other; trim is the other color.
function kits(m) {
  const lt = lum(pal.turf[1]);
  const vis = c => { const l = lum(c); return l > lt ? (l + .05) / (lt + .05) : (lt + .05) / (l + .05) * .35; };
  const cand = t => [[hex(t.color), hex(t.alt)], [hex(t.alt), hex(t.color)]];
  let best = null;
  for (const A of cand(m.away)) for (const B of cand(m.home)) { const sc = Math.min(vis(A[0]), vis(B[0]), contrast(A[0], B[0]) * 1.4); if (!best || sc > best.sc) best = { sc, A, B }; }
  let A = best.A, B = best.B;
  if (contrast(A[0], B[0]) < 1.35) A = ['#ffffff', vis(hex(m.away.color)) > vis(hex(m.away.alt)) ? hex(m.away.color) : hex(m.away.alt)]; // road whites
  const ez = (t, k) => { const c = hex(t.color), a = hex(t.alt); return { j: k[0], h: k[1], ez: c, ezt: contrast(a, c) >= 2.2 ? a : (lum(c) > .45 ? '#10151c' : '#ffffff') }; };
  return [ez(m.away, A), ez(m.home, B)];
}

/* ---------- projection ---------- */
function P(yd, v, h) {
  h = h || 0; const u = (yd + 10) / 120;
  if (S.persp) { const sc = 1 / (1 + .42 * (1 - v)), y = G.hz + G.k * sc; return { x: 500 + (u - .5) * 984 * sc, y: y - h * G.lift * sc, gy: y, sc }; }
  const y = 24 + v * (G.H - 48); return { x: 16 + u * 968, y: Math.max(14, y - h * G.lift * .76), gy: y, sc: 1 };
}
// paint something flat on the turf: local +x runs along (ax yards, av widths), local +y along (bx, bv); units are yards
function onTurf(c, yd, v, alongYd, alongV, fn) {
  const o = P(yd, v), dx = P(yd + 1, v), dv = P(yd, v + 1 / FW);
  const ex = [dx.x - o.x, dx.gy - o.gy], ev = [dv.x - o.x, dv.gy - o.gy];
  // text advance direction and its "down" direction (90° clockwise on the ground)
  const a = alongYd ? [ex[0] * alongYd, ex[1] * alongYd] : [ev[0] * alongV, ev[1] * alongV];
  const d = alongYd ? [ev[0] * alongYd, ev[1] * alongYd] : [-ex[0] * alongV, -ex[1] * alongV];
  c.save(); c.transform(a[0], a[1], d[0], d[1], o.x, o.gy); fn(); c.restore();
}

/* ---------- play choreography (offense frame: offense always drives toward o = 100) ---------- */
function prep(pl, m, dir) {
  const O = x => toOff(x, dir);
  const t = pl.t || '', ty = (pl.ty || '') + ' ' + t, T = pl.ty || '';
  const s = O(pl.s), e0 = O(pl.e == null ? pl.s : pl.e);
  const X = (ab, n) => { const x = yardLine(ab, n, m.away.ab, m.home.ab); return x == null ? null : O(x); };
  const k = kind(pl);
  const td = !!pl.sc && /touchdown/i.test(ty);
  const lane = /\bleft\b/i.test(t) ? .2 : /\bright\b/i.test(t) ? .8 : /middle/i.test(t) ? .5 : (t.length % 2 ? .38 : .62);
  const deep = /\bdeep\b/i.test(t);
  const a = { k, s, e: e0, lane, td, txt: t, y: Number.isFinite(pl.y) ? pl.y : Math.round(e0 - s), dur: 1.2 };   // GC-04: 0 yards is a real value, not a missing one
  const mfd = /&\s*(\d+)/.exec(pl.dd || ''); a.fd = mfd ? s + Number(mfd[1]) : null; if (a.fd != null && a.fd >= 100) a.fd = null;
  const m2 = / to (?:the )?([A-Z]{2,3}) (-?\d+|end ?zone)/i.exec(t);
  if (k === 'kick') {
    const m1 = /from (?:the )?([A-Z]{2,3}) (\d+)/.exec(t);
    let from = m1 ? X(m1[1], m1[2]) : null; if (from == null || from < 40 || from > 100) from = 65;
    let land = m2 ? X(m2[1], m2[2]) : null; if (land == null || land >= from) land = Math.min(clamp(e0, -5, 100), 5);
    a.s = from; a.land = land; a.tb = /touchback/i.test(t); a.e = a.tb ? land : clamp(e0, -5, 100); if (a.e < land - 12) a.e = land;
    a.spot = clamp(e0, 0, 100); a.ret = Math.round(a.e - land); a.fd = null; a.dur = 3.2; a.lane = .5;
  } else if (k === 'punt') {
    const mp = /punts (\d+) yards?/i.exec(t);
    let land = m2 ? X(m2[1], m2[2]) : null; if (land == null || land <= s) land = mp ? s + Number(mp[1]) : e0;
    a.land = clamp(land, s + 5, 108); a.e = Math.abs(e0 - s) < 1 ? a.land : clamp(e0, -5, 108); a.y = mp ? Number(mp[1]) : Math.round(a.land - s); a.dur = 3.0; a.lane = .5;
  } else if (k === 'fg') {
    a.good = !!pl.sc || (/good/i.test(ty) && !/no good|missed|blocked/i.test(ty)); a.dur = 2.2; a.lane = .5;
  } else if (k === 'inc') { a.air = Math.min(deep ? 24 : 8, 106 - s); a.e = s; a.dur = 2.0; }
  else if (k === 'int') { a.air = Math.min(clamp(Math.abs(e0 - s), 6, 40), 106 - s); a.dur = 2.2; }
  else if (k === 'pass') {
    if (td && e0 >= 97) a.e = 104;
    const g = a.e - s;
    a.air = g <= 1 ? 1 : deep ? Math.max(Math.min(g, 15), g * .78) : Math.min(g, Math.max(3, g * .45), 10);
    if (td && (deep || g < 15)) a.air = Math.max(1, g - 1);
    a.dur = 1.9 + a.air * .03;
  } else if (k === 'rush') { if (td && e0 >= 97) a.e = 104; a.dur = 1.6; }
  else if (k === 'sack') a.dur = 1.4;
  a.first = a.fd != null && a.e >= a.fd && !td && (k === 'pass' || k === 'rush');
  return a;
}

function ballAt(p, a) {
  const qb = p.s - 6;
  if (p.k === 'kick') {
    if (a < .55) { const f = a / .55; return { yd: lerp(p.s, p.land, f), v: lerp(.5, .42, f), h: 4 * f * (1 - f) * 1.45, who: 'air' }; }
    const r = cl(a, .55, 1); return { yd: lerp(p.land, p.e, ease(r)), v: .42 + Math.sin(r * Math.PI * 2) * .13 * (1 - r) + .08 * r, h: 0, who: p.tb ? 'dead' : 'ret' };
  }
  if (p.k === 'pen' || p.k === 'move' || p.k === 'none') return { yd: lerp(p.s, p.e, ease(a)), v: .5, h: 0, who: 'dead' };
  if (p.k === 'punt') {
    if (a < .1) return { yd: lerp(p.s, p.s - 13, a / .1), v: .5, h: .12, who: 'air' };
    if (a < .2) return { yd: p.s - 13, v: .5, h: 0, who: 'qb' };
    if (a < .65) { const f = cl(a, .2, .65); return { yd: lerp(p.s - 13, p.land, f), v: lerp(.5, .44, f), h: 4 * f * (1 - f) * 1.4, who: 'air' }; }
    const r = cl(a, .65, 1); return { yd: lerp(p.land, p.e, ease(r)), v: .44 + Math.sin(r * 5) * .06, h: 0, who: 'dead' };
  }
  if (p.k === 'fg') {
    if (a < .12) return { yd: lerp(p.s, p.s - 7, a / .12), v: .5, h: 0, who: 'snap' };
    if (a < .25) return { yd: p.s - 7, v: .5, h: 0, who: 'dead' };
    const f = cl(a, .25, 1); return { yd: lerp(p.s - 7, 113, f), v: lerp(.5, p.good ? .5 : .68, f), h: 4 * f * (1 - f) * .9 + .45 * f, who: 'air' };
  }
  if (a < .12) return { yd: lerp(p.s, qb, a / .12), v: .5, h: 0, who: 'snap' };
  if (p.k === 'pass' || p.k === 'inc' || p.k === 'int') {
    if (a < .3) return { yd: qb - cl(a, .12, .3), v: .5, h: 0, who: 'qb' };
    const cy = p.s + p.air;
    if (a < .75) { const f = cl(a, .3, .75); return { yd: lerp(qb - 1, cy, f), v: lerp(.5, p.lane, f), h: 4 * f * (1 - f) * Math.min(1.25, .3 + p.air / 26), who: 'air' }; }
    const r = cl(a, .75, 1);
    if (p.k === 'inc') return { yd: cy + 3 * r, v: p.lane, h: Math.abs(Math.sin(r * 9)) * .18 * (1 - r), who: 'dead' };
    if (p.k === 'int') return { yd: cy - 2 * r, v: p.lane, h: 0, who: 'def' };
    return { yd: lerp(cy, p.e, ease(r)), v: p.lane, h: 0, who: 'wr' };
  }
  if (p.k === 'rush') {
    if (a < .25) return { yd: qb, v: lerp(.5, .57, cl(a, .12, .25)), h: 0, who: 'qb' };
    const r = cl(a, .25, 1); return { yd: lerp(qb, p.e, ease(r)), v: lerp(.57, p.lane, Math.min(1, r * 1.6)), h: 0, who: 'rb' };
  }
  const r = cl(a, .12, 1); return { yd: lerp(qb, p.e, r), v: .5 + Math.sin(r * 9) * .03, h: 0, who: 'qb' }; // sack
}

// 11 on each side, always. t: 0 = offense (drive team), 1 = defense.
const OL = [.41, .455, .5, .545, .59], WR = [[.1, 18], [.9, 15], [.26, 11], [.68, 8]];
const DL = [.43, .477, .523, .57], LB = [.34, .5, .66], CB = [[.1, 18], [.9, 15]], SF = [.31, .69];
const RING = [[1.2, -.05], [1.6, .05], [-.4, -.085], [-.2, .085], [2.6, -.02], [3, .1], [3.2, -.11], [2.2, .15], [3.8, 0], [4.4, -.07], [4.4, .08]];
function formation(s) {
  const o = [];
  OL.forEach(v => o.push({ yd: s - 1.3, v, t: 0 }));
  o.push({ yd: s - 6, v: .5, t: 0 }, { yd: s - 6, v: .575, t: 0 });
  WR.forEach(w => o.push({ yd: s - 1.3, v: w[0], t: 0 }));
  DL.forEach(v => o.push({ yd: s + 1.3, v, t: 1 }));
  LB.forEach(v => o.push({ yd: s + 5, v, t: 1 }));
  CB.forEach(c => o.push({ yd: s + 6, v: c[0], t: 1 }));
  SF.forEach(v => o.push({ yd: s + 14, v, t: 1 }));
  return o;
}
function players(p, a, b) {
  const o = [];
  if (p.k === 'pen' || p.k === 'move' || p.k === 'none') return formation(lerp(p.s, p.e, ease(a)));
  if (p.k === 'kick') {
    const run = ease(cl(a, 0, .92));
    for (let i = 0; i < 10; i++) { const v = .07 + i * (.86 / 9), k = a > .55 ? .5 * cl(a, .55, 1) : 0; o.push({ yd: lerp(p.s + 1, Math.max(b.yd + 2 + RING[i][0], p.e + 1.5 + RING[i][0]), run), v: lerp(v, clamp(b.v + RING[i][1], .04, .96), k), t: 1 }); }
    o.push({ yd: p.s + 6 - 4 * run, v: .5, t: 1 }); // kicker trails the play
    const carry = b.who === 'ret';
    o.push({ yd: carry ? b.yd : p.land, v: carry ? b.v : .42, t: 0, has: carry });
    [[16, .3], [18, .6], [24, .14], [26, .45], [26, .82], [33, .25], [33, .58], [36, .75], [40, .4], [42, .62]].forEach((d, i) => o.push({ yd: lerp(d[0], Math.min(d[0], Math.max(p.e, 5) + 3 + i * 1.4), cl(a, .3, 1)), v: d[1], t: 0 }));
    return o;
  }
  if (p.k === 'fg') {
    const s = p.s;
    [.38, .42, .46, .5, .54, .58, .62].forEach(v => o.push({ yd: s - 1.2, v, t: 0 }));
    o.push({ yd: s - 1.8, v: .33, t: 0 }, { yd: s - 1.8, v: .67, t: 0 }, { yd: s - 7, v: .52, t: 0 }, { yd: s - 8.5 + 2 * cl(a, .1, .3), v: .47, t: 0 });
    [.36, .4, .44, .48, .52, .56, .6, .64].forEach(v => o.push({ yd: s + 1.2 - 1.2 * cl(a, .1, .4), v, t: 1 }));
    o.push({ yd: s + 4, v: .3, t: 1 }, { yd: s + 4, v: .7, t: 1 }, { yd: s + 9, v: .5, t: 1 });
    return o;
  }
  const s = p.s, e = ease(a), punt = p.k === 'punt', run = p.k === 'rush';
  OL.forEach(v => o.push({ yd: s - 1.3 + (run ? 3 * e : punt ? 10 * cl(a, .3, 1) : -1.2 * e), v, t: 0 }));
  const qbHas = b.who === 'qb';
  o.push({ yd: qbHas ? b.yd : punt ? s - 13 : run ? s - 6 : s - 7, v: qbHas ? b.v : .5, t: 0, has: qbHas && !punt });
  if (run && b.who === 'rb') o.push({ yd: b.yd, v: b.v, t: 0, has: true }); else o.push({ yd: s - 6 + (run ? 0 : 1.5 * e), v: .575, t: 0 });
  let ti = -1; if (p.k === 'pass' || p.k === 'inc' || p.k === 'int') { let bd = 9; WR.forEach((w, i) => { const d = Math.abs(w[0] - p.lane); if (d < bd) { bd = d; ti = i; } }); }
  WR.forEach((w, i) => {
    if (i === ti) {
      if (b.who === 'wr') o.push({ yd: b.yd, v: b.v, t: 0, has: true });
      else { const f = cl(a, 0, .75); o.push({ yd: lerp(s - 1.3, s + p.air - (p.k === 'pass' ? 0 : 1.5), f), v: lerp(w[0], p.lane + (p.k === 'pass' ? 0 : .03), f), t: 0 }); }
    } else o.push({ yd: Math.min(108, s - 1.3 + (p.k === 'sack' ? w[1] * .5 : punt ? (p.land - s) * .8 * cl(a, .2, .8) : w[1]) * (punt ? 1 : e)), v: w[0], t: 0 });
  });
  let n = 0;
  const to = (yd, v, k) => { const r = RING[n++ % RING.length]; return { yd: clamp(lerp(yd, b.yd + r[0], k), -8, 109), v: clamp(lerp(v, b.v + r[1], k), .03, .97), t: 1 }; };
  if (punt) {
    DL.forEach(v => o.push({ yd: s + 1.3 - 6 * cl(a, 0, .3), v, t: 1 }));
    LB.forEach(v => o.push({ yd: s + 5 + (p.land - s - 12) * cl(a, .2, .9), v, t: 1 }));
    CB.forEach(c => o.push({ yd: s + 6 + (p.land - s - 9) * cl(a, .15, .8), v: c[0] + (c[0] < .5 ? .03 : -.03), t: 1 }));
    o.push({ yd: p.land - 10, v: .35, t: 1 }, { yd: a > .65 ? b.yd : p.land, v: a > .65 ? b.v : .44, t: 1, has: a > .65 });
    return o;
  }
  DL.forEach(v => o.push(to(s + 1.3, v, (p.k === 'sack' ? .95 : .5) * e)));
  LB.forEach(v => o.push(to(s + 5, v, (p.td ? .45 : .72) * e)));
  CB.forEach((c, i) => {
    const k = cl(a, .7, 1) * (p.td ? .5 : .8), yd = s + 6 + c[1] * .85 * e, r = RING[n++ % RING.length];
    const pick = p.k === 'int' && b.who === 'def' && Math.abs(c[0] - p.lane) < .45 && (i === 0) === (p.lane < .5);
    o.push(pick ? { yd: b.yd, v: b.v, t: 1, has: true } : { yd: clamp(lerp(yd, b.yd + r[0], k), -8, 109), v: clamp(lerp(c[0], b.v + r[1], k), .03, .97), t: 1 });
  });
  SF.forEach(v => o.push(to(s + 14 + 3 * Math.sin(e * 3), v, (p.td ? .4 : .6) * cl(a, .3, 1))));
  return o;
}

/* ---------- drawing ---------- */
function quad(c, y0, y1, fill) {
  if (S.low) { const a = P(y0, 0), b = P(y1, 1); c.fillStyle = fill; c.fillRect(q(a.x), q(a.y), q(b.x) - q(a.x), q(b.y) - q(a.y)); return; }
  const a = P(y0, 0), b = P(y1, 0), d = P(y1, 1), e = P(y0, 1); c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.lineTo(d.x, d.y); c.lineTo(e.x, e.y); c.closePath(); c.fillStyle = fill; c.fill();
}
function vline(c, yd, w, col, v0, v1) {
  v0 = v0 == null ? 0 : v0; v1 = v1 == null ? 1 : v1; const a = P(yd, v0), b = P(yd, v1);
  if (S.low) { c.fillStyle = col; c.fillRect(q(a.x - w / 2), q(a.y), Math.max(U, q(w)), q(b.y) - q(a.y)); return; }
  c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.strokeStyle = col; c.lineWidth = w; c.stroke();
}
const imgs = {};
function logo(url) {
  if (!url) return null; let i = imgs[url];
  if (!i) { i = imgs[url] = new Image(); i.onload = () => { i.ok = true; for (const k in states) states[k].dirty = true; }; i.onerror = () => { i.bad = true; }; i.src = url; }
  return i.ok ? i : null;
}

// The ink box of a string at the current font, from an alphabetic baseline and a left-aligned origin: what is painted, not
// the advance box, so a label can be centred on its letters whatever font the machine falls back to.
function ink(c, s) {
  const t = c.measureText(s), n = v => Number.isFinite(v) ? v : 0;
  let l = -n(t.actualBoundingBoxLeft), r = n(t.actualBoundingBoxRight), up = n(t.actualBoundingBoxAscent), dn = n(t.actualBoundingBoxDescent);
  if (!(r > l)) { l = 0; r = t.width; } // a blank string or a missing metric: fall back to the advance
  return { l, r, up, dn, adv: t.width };
}
// End zone name (Sky Cam), centred between the end line and the goal line and between the sidelines. Each letter is laid on
// the turf at its own spot, so the name follows the perspective of the field instead of taking the scale of the middle of
// the end zone for its whole length. "Centred between the sidelines" is meant as it looks: the far half of the field is
// drawn shorter, so the name sits where the gap to the far sideline and the gap to the near one are the same on screen.
function ezName(c, name, yd, dir, col) {
  const ch = Array.from(name.trim()); if (!ch.length) return;
  c.save(); c.font = '800 7.4px ' + S.font; c.textAlign = 'left'; c.textBaseline = 'alphabetic'; c.fillStyle = col; c.globalAlpha = .95;
  const box = ink(c, name), g = ch.map(x => ink(c, x)), L = ezLayout(g, EZ_SPAN, EZ_GAP), y = (box.up - box.dn) / 2;
  const h = L.w / 2 / FW, y0 = P(yd, 0).gy, y1 = P(yd, 1).gy; let lo = h, hi = 1 - h;
  for (let i = 0; i < 24 && hi > lo; i++) { const m = (lo + hi) / 2; if (P(yd, m - h).gy - y0 < y1 - P(yd, m + h).gy) lo = m; else hi = m; }
  const mid = (lo + hi) / 2;
  ch.forEach((x, i) => { if (x.trim()) onTurf(c, yd, mid + dir * L.at[i] / FW, 0, dir, () => { c.scale(L.sx, 1); c.fillText(x, -g[i].adv / 2, y); }); });
  c.restore();
}
// text centred on its ink at (x, y), both ways
function inkText(c, s, x, y) {
  c.save(); c.textAlign = 'left'; c.textBaseline = 'alphabetic'; const b = ink(c, s); c.fillText(s, x - (b.l + b.r) / 2, y + (b.up - b.dn) / 2); c.restore();
}

function drawField(c, m, K) {
  c.clearRect(0, 0, LW, G.H);
  if (S.persp) { const a = P(-10, 1), b = P(110, 1); c.fillStyle = dark ? 'rgba(0,0,0,.45)' : 'rgba(16,21,28,.16)'; c.beginPath(); c.ellipse(500, a.y + 7, (b.x - a.x) / 2, 13, 0, 0, 7); c.fill(); }
  quad(c, -10, 0, K[0].ez); quad(c, 100, 110, K[1].ez);
  for (let i = 0; i < 10; i++) quad(c, i * 10, i * 10 + 10, pal.turf[i % 2]);
  if (S.persp) {
    const g = c.createLinearGradient(0, P(0, 0).y, 0, P(0, 1).y); g.addColorStop(0, 'rgba(0,0,0,.26)'); g.addColorStop(.55, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(255,255,255,.05)');
    quad(c, -10, 110, g);
    // end zones painted like the real thing: white border, team name along the end line, in perspective
    [[-5, 0, -1], [105, 1, 1]].forEach(z => { const T = z[1] ? m.home : m.away; ezName(c, String(T.name || T.ab || '').toUpperCase(), z[0], z[2], K[z[1]].ezt); });
    const lg = logo(m.home.logo);
    if (lg) onTurf(c, 50, .5, 1, 0, () => { c.globalAlpha = dark ? .5 : .62; c.drawImage(lg, -7, -7, 14, 14); });
  }
  for (let y = 0; y <= 100; y += 5) { const big = y % 10 === 0; if (S.low && !big) continue; vline(c, y, big ? (y % 50 === 0 ? 3.6 : y === 0 || y === 100 ? 5 : 2.6) : 1.4, y === 0 || y === 100 ? '#ffffff' : pal.line); }
  if (!S.low) {
    for (let y = 1; y < 100; y++) if (y % 5) { vline(c, y, 1.3, pal.line, .355, .375); vline(c, y, 1.3, pal.line, .625, .645); vline(c, y, 1.3, pal.line, 0, .018); vline(c, y, 1.3, pal.line, .982, 1); }
    const a = P(-10, 0), b = P(110, 0), d = P(110, 1), e = P(-10, 1); c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.lineTo(d.x, d.y); c.lineTo(e.x, e.y); c.closePath(); c.strokeStyle = '#ffffff'; c.globalAlpha = .9; c.lineWidth = 3.2; c.stroke(); c.globalAlpha = 1;
    // yard numbers painted on the turf (far row reads upside down, as on a real field)
    for (let y = 10; y < 100; y += 10) { const n = String(y > 50 ? 100 - y : y);
      [[.8, 1], [.2, -1]].forEach(r => onTurf(c, y, r[0], r[1], 0, () => { c.font = '800 5.6px ' + S.font; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = pal.num; c.fillText(n, 0, 0); })); }
    // pylons
    [[0, 0], [0, 1], [-10, 0], [-10, 1], [100, 0], [100, 1], [110, 0], [110, 1]].forEach(k => { const p = P(k[0], k[1]); c.fillStyle = '#ff7a1a'; c.fillRect(p.x - 2.2 * p.sc, p.y - 9 * p.sc, 4.4 * p.sc, 9 * p.sc); });
  }
}
function goalposts(c) {
  [-10, 110].forEach(yd => {
    if (S.low) { const a = P(yd, .5 - .058), b = P(yd, .5 + .058); c.fillStyle = '#ffd84a'; c.fillRect(q(a.x) - (yd < 0 ? 0 : U), q(a.y), U, q(b.y) - q(a.y) + U); c.fillRect(q(a.x) - (yd < 0 ? U : 0) - (yd < 0 ? 0 : U), q((a.y + b.y) / 2), 2 * U, U); return; }
    const base = P(yd, .5), cb = P(yd, .5, .24), l = P(yd, .5 - .058, .24), r = P(yd, .5 + .058, .24), lt = P(yd, .5 - .058, .72), rt = P(yd, .5 + .058, .72);
    c.fillStyle = 'rgba(0,0,0,.4)'; c.beginPath(); c.ellipse(base.x, base.y, 6 * base.sc, 2.6 * base.sc, 0, 0, 7); c.fill();
    c.strokeStyle = '#f5d142'; c.lineCap = 'round'; c.lineWidth = 4.5; c.beginPath(); c.moveTo(base.x, base.y); c.lineTo(cb.x, cb.y); c.stroke();
    c.lineWidth = 3.4; c.beginPath(); c.moveTo(l.x, l.y); c.lineTo(r.x, r.y); c.moveTo(l.x, l.y); c.lineTo(lt.x, lt.y); c.moveTo(r.x, r.y); c.lineTo(rt.x, rt.y); c.stroke(); c.lineCap = 'butt';
  });
}
function retroText(c, m, K) {
  c.textAlign = 'center'; c.textBaseline = 'middle';
  for (let y = 10; y < 100; y += 10) { const n = String(y > 50 ? 100 - y : y); [.83, .17].forEach(v => { const k = P(y, v); c.fillStyle = pal.num; c.font = '400 ' + 4 * U + 'px ' + S.font; c.fillText(n, k.x, k.y); }); }
  [[-5, 0, -1], [105, 1, 1]].forEach(z => { const k = P(z[0], .5), T = z[1] ? m.home : m.away; c.save(); c.translate(k.x, k.y); c.rotate(z[2] * Math.PI / 2); c.fillStyle = K[z[1]].ezt; c.font = '400 ' + 5 * U + 'px ' + S.font; inkText(c, String(T.ab || ''), 0, 0); c.restore(); });
}
function marks(c, los, fd) {
  if (S.persp) { c.save(); c.shadowBlur = 14; }
  if (fd != null && fd > 0 && fd < 100) { if (S.persp) c.shadowColor = pal.fd; vline(c, fd, S.low ? U : 4.6, pal.fd); }
  if (los != null) { if (S.persp) c.shadowColor = pal.los; vline(c, los, S.low ? U : 4.6, pal.los); }
  if (S.persp) c.restore();
}
// Drive trail: one bar per play, styled by play type (see the key under the field).
//   run = solid white · pass = dashed sky blue · penalty = yellow dots · kick/punt = thin white dots · loss/sack = red · score = gold · incomplete = ring
//   The colours are fixed (never the team's jersey: a black or dark green one vanished on the turf) and match the key (`.gckey` in styles.css).
const TRAIL = { run: '#ffffff', pass: '#6fd8ff' };
function trail(c, st, D, n, K) {
  st.hits = [];
  if (!D || !D.plays) return;
  const lanes = S.persp ? [.895, .94, .985] : [.89, .935, .98];
  const first = D.plays.find(pl => kind(pl) !== 'kick'), start = first ? first.s : D.plays.length ? D.plays[D.plays.length - 1].e : D.start;
  if (start != null && (first || n >= D.plays.length)) { if (S.low) { const d = P(start, 0), e = P(start, 1); c.fillStyle = 'rgba(255,255,255,.7)'; for (let y = q(d.y); y < e.y; y += 2 * U) c.fillRect(q(d.x), y, U, U); } else { c.setLineDash([7, 7]); vline(c, start, 2, 'rgba(255,255,255,.75)'); c.setLineDash([]); } }
  for (let i = 0; i < n && i < D.plays.length; i++) {
    const pl = D.plays[i], k = kind(pl), v = lanes[i % 3], e = pl.e == null ? pl.s : pl.e;
    if (k === 'kick' || k === 'none') continue;
    const a = P(Math.min(pl.s, e), v), b = P(Math.max(pl.s, e), v), zero = Math.abs(e - pl.s) < .5;
    const loss = (D.away ? e - pl.s : pl.s - e) < -.5 && k !== 'punt' && k !== 'fg';
    const fill = pl.sc ? '#f5c542' : k === 'pen' ? '#ffd400' : k === 'int' || loss ? '#ff4d4d' : k === 'punt' || k === 'fg' ? '#ffffff' : k === 'pass' ? TRAIL.pass : TRAIL.run;
    const dash = k === 'pass' || k === 'int' ? [11, 7] : k === 'pen' ? [1, 9] : k === 'punt' || k === 'fg' ? [1, 7] : null, thin = k === 'punt' || k === 'fg';
    if (S.low) {
      const x0 = q(a.x), w = Math.max(U, q(b.x) - x0), y = q(a.y);
      c.fillStyle = '#10140f'; c.fillRect(x0 - U, y - U, w + 2 * U, 3 * U); c.fillStyle = fill;
      if (zero) c.fillRect(x0, y, U, U); else if (!dash) c.fillRect(x0, y, w, U);
      else { const on = k === 'pass' || k === 'int' ? 2 : 1, per = k === 'pass' || k === 'int' ? 3 : 2; for (let i2 = 0; i2 * U < w - .01; i2++) if (i2 % per < on) c.fillRect(x0 + i2 * U, y, U, U); }
    } else if (zero) { c.beginPath(); c.arc(a.x, a.y, 4.2, 0, 7); c.fillStyle = 'rgba(0,0,0,.6)'; c.fill(); c.strokeStyle = k === 'pen' ? '#ffd400' : 'rgba(255,255,255,.9)'; c.lineWidth = 2.2; c.stroke(); }
    else {
      c.lineCap = 'round'; c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.strokeStyle = 'rgba(0,0,0,.7)'; c.lineWidth = 13; c.stroke();
      c.lineCap = dash && dash[0] > 1 ? 'butt' : 'round'; if (dash) c.setLineDash(dash); c.strokeStyle = fill; c.lineWidth = thin ? 4 : 7; c.stroke(); c.setLineDash([]); c.lineCap = 'butt';
      if (k === 'int') { const x = dirEnd(D, pl, a, b); c.strokeStyle = '#ff4d4d'; c.lineWidth = 2.6; c.beginPath(); c.moveTo(x - 5, a.y - 5); c.lineTo(x + 5, a.y + 5); c.moveTo(x + 5, a.y - 5); c.lineTo(x - 5, a.y + 5); c.stroke(); }
    }
    st.hits.push({ x0: a.x - 7, x1: b.x + 7, y: a.y, i, tip: (pl.dd ? pl.dd + ' — ' : '') + pl.t });
  }
}
const dirEnd = (D, pl, a, b) => ((pl.e == null ? pl.s : pl.e) >= pl.s) ? b.x : a.x;
function drawPlayer(c, x, yd, v, kit, has, moving, clock) {
  const p = P(yd, v);
  if (S.low) {
    const px = q(p.x), py = q(p.y), f = moving ? Math.floor(clock * 7 + v * 9) % 2 : 0;
    c.fillStyle = 'rgba(0,0,0,.35)'; c.fillRect(px - 2 * U, py + U, 4 * U, U);
    c.fillStyle = kit.h; c.fillRect(px - U, py - 3 * U, 2 * U, U);
    c.fillStyle = kit.j; c.fillRect(px - U - (f ? U : 0), py - 2 * U, 3 * U, 2 * U);
    c.fillStyle = '#1b1b1b'; c.fillRect(px - U + (f ? U : 0), py, U, U); if (!f) c.fillRect(px, py, U, U);
    if (has) { c.fillStyle = '#fff'; c.fillRect(px - U, py - 5 * U, 2 * U, U); }
    return;
  }
  const r = 8.4 * p.sc; c.fillStyle = 'rgba(0,0,0,.35)'; c.beginPath(); c.ellipse(p.x + 1.5, p.y + 5 * p.sc, r, r * .5, 0, 0, 7); c.fill();
  if (has) { c.beginPath(); c.arc(p.x, p.y, r + 6 * p.sc, 0, 7); c.fillStyle = 'rgba(245,197,66,.38)'; c.fill(); }
  c.beginPath(); c.arc(p.x, p.y, r, 0, 7); c.fillStyle = kit.j; c.fill(); c.lineWidth = 2.4; c.strokeStyle = contrast(kit.h, kit.j) > 1.6 ? kit.h : (lum(kit.j) > .4 ? '#12161c' : '#ffffff'); c.stroke();
}
function drawBall(c, g, at, h, air, a, hidden) {
  if (S.low) {
    c.fillStyle = 'rgba(0,0,0,.45)'; c.fillRect(q(g.x) - U, q(g.gy) + U, 2 * U, U); if (hidden) return;
    c.fillStyle = '#8f4a1e'; c.fillRect(q(at.x) - U, q(at.y) - U, 2 * U, 2 * U); c.fillStyle = '#fff'; c.fillRect(q(at.x) - U, q(at.y) - U, U, U); return;
  }
  const sh = 1 - Math.min(.6, h * .4); c.fillStyle = 'rgba(0,0,0,.4)'; c.beginPath(); c.ellipse(g.x, g.gy + 3, 12 * g.sc * sh, 5 * g.sc * sh, 0, 0, 7); c.fill();
  if (hidden) return;
  const k = g.sc * (1 + h * .35); c.save(); c.translate(at.x, at.y); c.rotate(air ? -.5 + a * 1.2 : 0); c.beginPath(); c.ellipse(0, 0, 12.5 * k, 7.4 * k, 0, 0, 7); c.fillStyle = '#8a4b1c'; c.fill(); c.strokeStyle = '#fff'; c.lineWidth = 1.8; c.stroke(); c.beginPath(); c.moveTo(-5 * k, 0); c.lineTo(5 * k, 0); c.stroke(); c.restore();
}
function label(c, txt) {
  if (!txt) return; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.font = S.low ? '400 20px ' + S.font : '700 34px ' + S.font; const w = c.measureText(txt).width + 44, cy = S.persp ? G.H * .6 : G.H / 2;
  c.fillStyle = 'rgba(0,0,0,.62)'; c.beginPath(); c.roundRect(500 - w / 2, cy - 29, w, 58, S.low ? 0 : 10); c.fill(); c.fillStyle = '#fff'; c.fillText(txt, 500, cy + 1);
}
function callout(c, p, g, tp, post) {
  const y = p.y, sy = (y > 0 ? '+' : '') + y;
  if (S.low) {
    const t = p.td ? 'TOUCHDOWN' : p.k === 'fg' ? (p.good ? 'FIELD GOAL' : 'NO GOOD') : p.k === 'sack' ? 'SACK' : p.k === 'int' ? 'INTERCEPTION' : p.tb ? 'TOUCHBACK' : p.first ? '1ST DOWN' : '';
    if (!t || (Math.floor(tp * 3.2) % 2 && tp < post - .5)) return;
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = '400 ' + (t.length > 10 ? 36 : 46) + 'px ' + S.font; const w = c.measureText(t).width + 56;
    const cy = G.H / 2; c.fillStyle = '#0a0a0a'; c.fillRect(500 - w / 2, cy - 50, w, 100); c.strokeStyle = '#fff'; c.lineWidth = 5; c.strokeRect(500 - w / 2 + 8, cy - 42, w - 16, 84);
    c.fillStyle = p.k === 'sack' || p.k === 'int' || (p.k === 'fg' && !p.good) ? '#ff5a5a' : p.td || p.k === 'fg' ? '#ffd84a' : '#fff'; c.fillText(t, 500, cy + 2); return;
  }
  const t = p.td ? 'TOUCHDOWN' + (p.k === 'pass' || p.k === 'rush' ? ' · ' + Math.abs(y) + ' YD' : '') : p.k === 'fg' ? (p.good ? 'FIELD GOAL GOOD' : 'NO GOOD')
    : p.k === 'sack' ? 'SACK ' + sy : p.k === 'inc' ? 'INCOMPLETE' : p.k === 'int' ? 'INTERCEPTED' : p.k === 'kick' ? (p.tb ? 'TOUCHBACK' : Math.max(0, p.ret) + ' YD RETURN')
    : p.k === 'punt' ? p.y + ' YD PUNT' : p.k === 'pen' ? 'PENALTY' : p.k === 'pass' || p.k === 'rush' ? sy + ' YD' + (p.first ? ' · 1ST DOWN' : '') : '';
  if (!t) return;
  const pop = Math.min(1, tp / .22), bad = p.k === 'sack' || p.k === 'int' || (p.k === 'fg' && !p.good), gold = p.td || (p.k === 'fg' && p.good);
  c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = '700 34px ' + S.font;
  const w = c.measureText(t).width + 36, x = clamp(g.x, w / 2 + 12, 988 - w / 2), yy = Math.max(40, g.y - 48 - 8 * (1 - pop));
  c.globalAlpha = pop; c.fillStyle = gold ? '#f5c542' : bad ? '#c62f2f' : 'rgba(8,12,18,.88)'; c.beginPath(); c.roundRect(x - w / 2, yy - 24, w, 48, 10); c.fill();
  c.fillStyle = gold ? '#10151c' : '#fff'; c.fillText(t, x, yy + 1); c.globalAlpha = 1;
}

function draw(cv, st, clock) {
  const m = st.m; if (!m) return;
  G = m.mini ? VIEW.mini : VIEW.big;
  S = SK[opt.skin] || SK.cast; dark = document.documentElement.dataset.theme !== 'light'; pal = dark ? S.dark : S.light;
  const ctx = cv.getContext('2d'), c = S.low ? lctx : ctx;
  const K = kits(m);
  const cur = st.cur, p = cur && cur.a, dir = cur ? cur.dir : (m.sp && m.sp.dir) || 0;
  const PRE = cur ? cur.pre : 0, POST = cur ? cur.post : 0;
  const ph = !cur ? 'idle' : st.t < PRE ? 'pre' : st.t < PRE + p.dur ? 'act' : 'post';
  const a = ph === 'act' ? (st.t - PRE) / p.dur : ph === 'post' ? 1 : 0, tp = cur ? st.t - PRE - p.dur : 0;
  const F = (o, v) => dir > 0 ? [o, v] : [100 - o, 1 - v];
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height);
  if (S.low) { const lw = Math.round(LW / U), lh = Math.round(G.H / U); if (low.width !== lw || low.height !== lh) { low.width = lw; low.height = lh; } }
  c.setTransform((S.low ? low.width : cv.width) / LW, 0, 0, (S.low ? low.height : cv.height) / G.H, 0, 0);
  drawField(c, m, K);
  const D = m.drive, live = m.state === 'in', showP = opt.players && !m.mini;
  let b = null, ps = null, los = null, fd = null;
  if (cur) {
    b = ballAt(p, Math.min(a, .999999)); if (showP) ps = players(p, a, b);
    const scrim = p.k !== 'kick';
    if (scrim && !(p.td && ph === 'post')) { los = F(p.s, 0)[0]; fd = p.fd != null ? F(p.fd, 0)[0] : null; }
    if (p.td && ph === 'post') { const z = dir > 0 ? [100, 110] : [-10, 0]; if (S.low) { if (Math.floor(tp * 5) % 2 === 0) quad(c, z[0], z[1], '#ffd84a'); } else quad(c, z[0], z[1], 'rgba(245,197,66,' + (.25 + .3 * Math.abs(Math.sin(tp * 6))) + ')'); }
  } else if (live && m.sp) {
    los = m.sp.pos; fd = m.sp.gain;
    if (m.red && dir) { const z = dir > 0 ? [80, 100] : [0, 20]; quad(c, z[0], z[1], 'rgba(255,45,45,.2)'); }
    if (showP && dir) ps = formation(dir > 0 ? los : 100 - los);
  }
  marks(c, los, fd);
  trail(c, st, D && (D.live || cur) ? D : null, cur ? cur.i + (ph === 'post' ? 1 : 0) : D ? D.plays.length : 0, K);
  if (ps && dir) {
    const off = K[(dir > 0) === true ? 0 : 1], def = K[dir > 0 ? 1 : 0];
    // kickoffs: "offense" is the receiving (drive) team, which is what dir already encodes
    ps.map(x => { const f = F(x.yd, x.v); return { yd: f[0], v: f[1], t: x.t, has: x.has }; }).sort((x, y) => x.v - y.v)
      .forEach(x => drawPlayer(c, x, x.yd, x.v, x.t ? def : off, x.has, ph === 'act', clock));
  }
  if (!S.low) {
    if (cur && ph !== 'pre' && b && /^(pass|inc|int|kick|punt|fg)$/.test(p.k)) { // flight trace stays on the field
      const a0 = p.k === 'kick' ? 0 : p.k === 'punt' ? .2 : p.k === 'fg' ? .25 : .3, a1 = p.k === 'kick' ? .55 : p.k === 'punt' ? .65 : p.k === 'fg' ? 1 : .75, top = Math.min(a, a1);
      if (top > a0) [1, 0].forEach(up => { c.beginPath(); for (let i = 0; i <= 24; i++) { const s = ballAt(p, Math.min(lerp(a0, top, i / 24), a1 - 1e-6)), f = F(s.yd, s.v), k = P(f[0], f[1], up ? s.h : 0); i ? c.lineTo(k.x, k.y) : c.moveTo(k.x, k.y); }
        if (up) { c.strokeStyle = 'rgba(255,255,255,.92)'; c.lineWidth = 3.2; c.stroke(); } else { c.setLineDash([7, 7]); c.strokeStyle = 'rgba(0,0,0,.4)'; c.lineWidth = 2.6; c.stroke(); c.setLineDash([]); } });
    }
    goalposts(c);
  } else goalposts(c);
  let g = null;
  if (cur && b) { const f = F(b.yd, b.v); g = P(f[0], f[1]); const at = P(f[0], f[1], b.h), air = b.who === 'air' && ph === 'act';
    if (!(p.k === 'fg' && ph === 'post')) drawBall(c, g, at, b.h, air, a, !!ps && !air && b.who !== 'snap' && b.who !== 'dead'); }
  else if (live && m.sp) { g = P(m.sp.pos, .5); drawBall(c, g, g, 0, false, 0, false);
    if (dir && !S.low && !ps) { const ax = g.x + dir * 26; c.beginPath(); c.moveTo(ax, g.y - 10); c.lineTo(ax + dir * 14, g.y); c.lineTo(ax, g.y + 10); c.closePath(); c.fillStyle = 'rgba(255,255,255,.8)'; c.fill(); } }
  if (S.low) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.imageSmoothingEnabled = false; ctx.drawImage(low, 0, 0, cv.width, cv.height); ctx.setTransform(cv.width / LW, 0, 0, cv.height / G.H, 0, 0);
    ctx.fillStyle = 'rgba(0,0,0,.09)'; for (let y = 0; y < G.H; y += U) ctx.fillRect(0, y + U * .75, LW, U * .25); retroText(ctx, m, K); }
  if (cur && ph === 'post' && g) callout(ctx, p, g, tp, POST);
  if (!cur && !(live && m.sp)) label(ctx, m.label);
}

/* ---------- state + loop ---------- */
function item(m, p, i, fast) { const dir = m.drive.away ? 1 : -1, a = prep(p, m, dir); return { a, i, dir, pre: fast ? .3 : .7, post: a.td ? 2.8 : fast ? .8 : 1.6, speed: fast ? 1.5 : 1, fast }; }
// explicit requests from the drive list: animate one play, or the whole drive
function show(id, from, to, fast) {
  const st = states[id], D = st && st.m && st.m.drive; if (!D) return;
  try {
    st.queue = reduced() ? [] : D.plays.slice(from, to).map((p, j) => item(st.m, p, from + j, fast)); st.cur = null; st.dirty = true;
    // reduced motion (GC-10): the clicked play (the last one of a replay) is drawn at once in its final state and stays until the next live play
    const i = Math.min(D.plays.length, to == null ? D.plays.length : to) - 1;
    if (reduced() && i >= from) { const x = item(st.m, D.plays[i], i, false); st.cur = { ...x, still: true }; st.t = x.pre + x.a.dur; }
  } catch (e) { st.queue = []; st.cur = null; }
  wake();
}
// A live play waits at most this long to be drawn: one that arrived while its tab or card was hidden is stale by the time the field shows again.
const AUTO_MAX_MS = 20000;
function set(id, m) {
  const st = states[id] || (states[id] = { queue: [], cur: null, t: 0, hits: [] });
  const D = m.drive, plays = (D && D.plays) || [];
  const dk = D ? D.id + '|' + (m.viewing ? 'v' : 'l') : 'none';
  // Only ever the newest live play: it replaces whatever is still waiting (plays that came in while the field was hidden are never
  // replayed one after another). A clicked play or "Replay drive" (show) is the only way to queue more than one.
  const latest = () => { const i = plays.length - 1, x = item(m, plays[i], i, false); st.queue = x.a.k !== 'none' && !reduced() ? [{ ...x, auto: Date.now() }] : st.queue.filter(q => !q.auto); if (st.cur && st.cur.still) st.cur = null; };
  try {
    if (st.dk !== dk) {
      const first = st.dk === undefined; st.queue = []; st.cur = null;
      // once when the field first appears or a new drive starts, then one per new play
      if (!m.viewing && D && D.live && plays.length && !(first && m.mini)) latest();
      st.dk = dk;
    } else if (plays.length && !m.viewing && newPlay(plays, st.prev) >= 0) latest();
  } catch (e) { st.queue = []; st.cur = null; }
  const lp = plays[plays.length - 1];
  st.prev = lp ? { n: plays.length, last: playKey(lp), spot: lp.s + '|' + lp.e } : null;
  const sig = JSON.stringify(m); if (sig !== st.sig) { st.sig = sig; st.dirty = true; }
  st.m = m;
  wake();
}
let lastT = 0, clock = 0, warned = false, sizeKey = '';
let looping = false;
// The loop runs only while something animates or needs a redraw: set(), show(), a resize or the window becoming visible wake it,
// and it stops itself after a frame in which no visible canvas had anything to do.
function wake() { if (!looping && !document.hidden) { looping = true; lastT = 0; requestAnimationFrame(frame); } }
function frame(now) {
  if (document.hidden) { looping = false; return; }       // no frames for a hidden window; visibilitychange restarts the loop
  const dt = Math.min(.05, (now - lastT) / 1000 || 0); lastT = now; clock += dt;
  const list = document.querySelectorAll('canvas.gcfx');
  const sk = opt.skin + opt.players + (document.documentElement.dataset.theme || '');
  let busy = false;
  for (const cv of list) {
    const st = states[cv.dataset.gc]; if (!st || !st.m) continue;
    // size from the wrapper, never from the canvas itself, and cap it: a canvas's pixel size must not be able to feed back into layout
    const cw = Math.min(1600, (cv.parentElement || cv).clientWidth), dpr = Math.min(2, Math.ceil(window.devicePixelRatio || 1)); if (!cw) { if (st.cur) { st.cur = null; st.dirty = true; } continue; }   // hidden tab or card: nothing is consumed, and a half-shown play is not resumed later
    const H = (st.m.mini ? VIEW.mini : VIEW.big).H, retro = opt.skin === 'retro';
    const lw = Math.max(120, Math.round(cw / 3)), lh = Math.round(lw * H / LW); // arcade: one game pixel = 3 screen pixels
    const w = retro ? lw * 3 * dpr : Math.round(cw * dpr), h = retro ? lh * 3 * dpr : Math.round(w * H / LW);
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; st.dirty = true; }
    st.U = retro ? LW / lw : 4; st.H = H;
    if (sk !== sizeKey || cv !== st.cv) { st.dirty = true; st.cv = cv; }
    const next = () => { while (st.queue.length) { const x = st.queue.shift(); if (!x.auto || Date.now() - x.auto <= AUTO_MAX_MS) { st.cur = x; st.t = 0; return; } } };
    if (!st.cur) next();
    if (st.cur && !st.cur.still) { st.t += dt * st.cur.speed; if (st.t > st.cur.pre + st.cur.a.dur + st.cur.post) { st.cur = null; st.dirty = true; next(); } }
    if (!st.cur && !st.dirty) continue;
    st.dirty = false;
    U = st.U;
    try { draw(cv, st, reduced() ? 0 : clock); } catch (e) { st.cur = null; st.queue = []; if (!warned) { warned = true; console.error('GameCast draw failed', e); } }
    if (st.cur && !st.cur.still) busy = true;
  }
  sizeKey = sk;
  if (busy) requestAnimationFrame(frame); else looping = false;
}
wake();
document.addEventListener('visibilitychange', wake);
window.addEventListener('resize', wake);
// clicking a play bar on the big field animates that play (cards keep their click-to-open behavior)
document.addEventListener('click', e => {
  const cv = e.target; if (!cv.classList || !cv.classList.contains('gcfx')) return;
  const st = states[cv.dataset.gc]; if (!st || !st.m || st.m.mini) return;
  const h = window.GC.hit(e); if (h) show(cv.dataset.gc, h.i, h.i + 1, false);
});

window.GC = {
  opt, set,
  setOpt(k, v) { opt[k] = v; try { localStorage.setItem('fl.gc', JSON.stringify(opt)); } catch (e) {} },
  kind, prep,   // prep: a play's choreography, for tests
  play(id, i) { show(id, i, i + 1, false); },
  replay(id) { show(id, 0, undefined, true); },
  hits(id) { return (states[id] || {}).hits || []; },
  peek(id) { const st = states[id] || {}; return { looping, queued: (st.queue || []).length, playing: st.cur ? st.cur.i : null }; },   // for tests: is the loop running, what waits, which play index animates
  hit(e) { // the play bar under the pointer, if any
    const cv = e.target, st = states[cv.dataset.gc]; if (!st || !st.hits) return null;
    const r = cv.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * LW, y = (e.clientY - r.top) / r.height * (st.H || 420);
    for (let i = st.hits.length - 1; i >= 0; i--) { const h = st.hits[i]; if (x >= h.x0 && x <= h.x1 && Math.abs(y - h.y) <= 9) return h; }
    return null;
  },
  tip(e) { const h = this.hit(e), st = states[e.target.dataset.gc]; e.target.style.cursor = h && st && !st.m.mini ? 'pointer' : ''; return h ? h.tip + (st && !st.m.mini ? '  (click to watch)' : '') : null; }
};
export const GC = window.GC;
