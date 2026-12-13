// The app's logo: a football split along its axis, teal half (you) and hot-pink half (them), neon on a dark tile.
// logo({ variant, theme, tile, mono, stroke }) returns one SVG (viewBox 512):
//   variant 'full'  outline ball with bands, lace ticks and the live dot (48 px and up)
//           'small' two filled halves, no detail (16 to 32 px, where the outline turns to mush)
//           'mono'  the full outline in one colour (`mono`), no tile, no glow
//   theme   'dark' (Primetime) or 'light' (Daylight); stroke = outline width in 512 units (thicker for 48/64 px).
// Pure Node, no dependencies; build/make-icon.js rasterises it.
const r = n => Math.round(n * 10) / 10;
function cubic(p0, p1, p2, p3, t) { const u = 1 - t; return [0, 1].map(i => u*u*u*p0[i] + 3*u*u*t*p1[i] + 3*u*t*t*p2[i] + t*t*t*p3[i]); }
// upper outer arc of the ball (tip to tip), local frame, x along the axis
function arc(L, H, n = 40) {
  const a = [[-L, 0], [-L*0.74, -H*0.58], [-L*0.46, -H], [0, -H]], b = [[0, -H], [L*0.46, -H], [L*0.74, -H*0.58], [L, 0]];
  const pts = [];
  for (let i = 0; i <= n; i++) pts.push(cubic(...a, i / n));
  for (let i = 1; i <= n; i++) pts.push(cubic(...b, i / n));
  return pts;
}
// half of the ball above y=-g (sign -1 = upper/teal, +1 = lower/pink), as a closed polygon
function half(L, H, g, sign) {
  const pts = arc(L, H).filter(p => p[1] <= -g);
  // exact crossing points with y=-g at both ends
  const all = arc(L, H, 400); let x0, x1;
  for (let i = 1; i < all.length; i++) {
    const [p, q] = [all[i-1], all[i]];
    if ((p[1] + g) * (q[1] + g) <= 0 && p[1] !== q[1]) { const t = (-g - p[1]) / (q[1] - p[1]); const x = p[0] + t*(q[0]-p[0]); if (x0 === undefined) x0 = x; else x1 = x; }
  }
  const poly = [[x0, -g], ...pts, [x1, -g]];
  return poly;
}
const poly2d = pts => 'M' + pts.map(p => r(p[0]) + ' ' + r(p[1])).join(' L') + ' Z';

const PAL = {
  dark:  { teal: '#00F0FF', pink: '#FF1A8B', t1: '#1c1f29', t2: '#090b11', rimT: '#5d6272', rimB: '#4a2238', glow: 0.85 },
  light: { teal: '#00BFD3', pink: '#F0157F', t1: '#ffffff', t2: '#eceff4', rimT: '#ffffff', rimB: '#cdd2db', glow: 0.35 },
};

function logo({ variant = 'full', theme = 'dark', tile = true, mono = '#ffffff', size = 512, stroke = 15 } = {}) {
  const P = PAL[theme];
  const small = variant === 'small', isMono = variant === 'mono';
  // ball geometry in a 512 box; small variant is bigger and filled
  const L = small ? 214 : 190, H = small ? 124 : 118, g = small ? 13 : 9 + (stroke - 15) / 2, s = stroke;
  const up = half(L, H, g, -1);                       // y < 0 half
  const dn = up.map(([x, y]) => [-x, -y]);            // point-mirrored lower half
  const cT = isMono ? mono : P.teal, cP = isMono ? mono : P.pink;
  const id = variant[0] + theme[0];
  const bands = (pts, col, sign) => {
    // thick bars across the half near each tip, clipped to the half
    const B = [[-0.56, 24], [0.56, 24]].map(([f, w]) => `<rect x="${r(f*L - w/2)}" y="${sign < 0 ? -H - 20 : 0}" width="${w}" height="${H + 20}" fill="${col}"/>`).join('');
    return `<g clip-path="url(#h${sign < 0 ? 'u' : 'd'}${id})">${B}</g>`;
  };
  const ticks = (sign, col) => {
    const xs = sign < 0 ? [-34, -4, 26, 56] : [-14, 16, 46, 76];
    return xs.map(x => `<line x1="${x}" y1="${sign * g}" x2="${x}" y2="${sign * (g + 36)}" stroke="${col}" stroke-width="${s * 0.8}" stroke-linecap="round"/>`).join('');
  };
  // live dot on the teal half's outer arc
  const dotX = -0.3 * L, dotP = arc(L, H, 200).reduce((a, p) => Math.abs(p[0] - dotX) < Math.abs(a[0] - dotX) ? p : a);
  const dot = [dotP[0], dotP[1] + 30];
  let art;
  if (small) {
    art = `
      <path d="${poly2d(up)}" fill="${cT}"/>
      <path d="${poly2d(dn)}" fill="${cP}"/>`;
  } else {
    const strokeHalf = (pts, col, mask) => `<path d="${poly2d(pts)}" fill="none" stroke="${col}" stroke-width="${s}" stroke-linejoin="round"${mask ? ` mask="url(#m${id})"` : ''}/>`;
    art = `
      ${strokeHalf(up, cT, true)}${bands(up, cT, -1)}${ticks(-1, cT)}
      <circle cx="${r(dot[0])}" cy="${r(dot[1])}" r="17" fill="${cT}"/>
      ${strokeHalf(dn, cP, false)}${bands(dn, cP, 1)}${ticks(1, cP)}`;
  }
  const defs = `
   <clipPath id="hu${id}"><path d="${poly2d(up)}"/></clipPath>
   <clipPath id="hd${id}"><path d="${poly2d(dn)}"/></clipPath>
   <mask id="m${id}" maskUnits="userSpaceOnUse" x="-300" y="-300" width="600" height="600"><rect x="-300" y="-300" width="600" height="600" fill="#fff"/><circle cx="${r(dotP[0])}" cy="${r(dotP[1])}" r="30" fill="#000"/></mask>
   <linearGradient id="tile${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${P.t1}"/><stop offset="1" stop-color="${P.t2}"/></linearGradient>
   <linearGradient id="rim${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${P.rimT}"/><stop offset="1" stop-color="${P.rimB}"/></linearGradient>
   <linearGradient id="gl${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="${theme === 'dark' ? 0.07 : 0.5}"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
   <filter id="glow${id}" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="${small ? 10 : 9}"/></filter>`;
  const ballG = inner => `<g transform="translate(256 ${small ? 256 : 258}) rotate(-45)">${inner}</g>`;
  const glow = isMono || !P.glow ? '' : `<g filter="url(#glow${id})" opacity="${P.glow}">${ballG(art)}</g>`;
  const rx = small ? 104 : 108, inset = small ? 12 : 16;
  const tileSvg = !tile ? '' : `
   <rect x="${inset}" y="${inset}" width="${512 - 2*inset}" height="${512 - 2*inset}" rx="${rx}" fill="url(#tile${id})"/>
   <rect x="${inset}" y="${inset}" width="${512 - 2*inset}" height="${(512 - 2*inset) * 0.45}" rx="${rx}" fill="url(#gl${id})"/>
   <rect x="${inset + 3}" y="${inset + 3}" width="${512 - 2*inset - 6}" height="${512 - 2*inset - 6}" rx="${rx - 3}" fill="none" stroke="url(#rim${id})" stroke-width="${small ? 10 : 6}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="${size}" height="${size}"><defs>${defs}</defs>${tileSvg}${glow}${ballG(art)}</svg>`;
}
module.exports = { logo };
