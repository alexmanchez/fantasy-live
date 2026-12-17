// The app's logo: a striped sunset behind a palm tree and a football, over a teal and a hot-pink line, on a navy tile.
// logo({ variant, theme, tile, mono, size }) returns one SVG (viewBox 512):
//   variant 'full'  sun with its stripes, the palm, the ball with laces and tip band (48 px and up)
//           'small' the same picture with fewer, heavier parts (16 to 32 px, where fronds and laces turn to mush)
//           'mono'  palm, ball and sun stripes in one colour (`mono`), no tile
//   theme   'dark' (Primetime, navy tile) or 'light' (Daylight, cream tile).
// Pure Node, no dependencies; build/make-icon.js rasterises it.
const r = n => Math.round(n * 10) / 10;
const d = pts => 'M' + pts.map(p => r(p[0]) + ' ' + r(p[1])).join(' L') + ' Z';
function cubic(p0, p1, p2, p3, t) { const u = 1 - t; return [0, 1].map(i => u*u*u*p0[i] + 3*u*u*t*p1[i] + 3*u*t*t*p2[i] + t*t*t*p3[i]); }
const quad = (a, c, b, t) => [0, 1].map(i => (1-t)*(1-t)*a[i] + 2*(1-t)*t*c[i] + t*t*b[i]);

// the ball: a pointed lens, tip to tip along x, in its own frame
function ball(L, H, n = 40) {
  const a = [[-L, 0], [-L*0.72, -H*0.62], [-L*0.44, -H], [0, -H]], b = [[0, -H], [L*0.44, -H], [L*0.72, -H*0.62], [L, 0]];
  const up = [];
  for (let i = 0; i <= n; i++) up.push(cubic(...a, i / n));
  for (let i = 1; i <= n; i++) up.push(cubic(...b, i / n));
  return [...up, ...up.slice(1, -1).reverse().map(([x, y]) => [x, -y])];
}

// one palm frond: a spine from the crown over `ctrl` to the tip, leaflets as swept saw teeth, longer on the side that hangs
function frond(o, ctrl, tip, w, teeth) {
  const at = t => quad(o, ctrl, tip, t), N = teeth * 2, A = [], B = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N, p = at(t), q = at(Math.min(1, t + 0.01)), e = at(Math.max(0, t - 0.01));
    let tx = q[0] - e[0], ty = q[1] - e[1]; const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl;
    let nx = -ty, ny = tx; if (ny < 0) { nx = -nx; ny = -ny; }                           // the normal that points down
    const env = Math.pow(Math.sin(Math.PI * (0.1 + 0.9 * t)), 0.8) * (1 - 0.25 * t);    // widest before the middle, a point at the tip
    const out = i % 2 ? 1 : 0.28, sweep = i % 2 ? w * 0.75 * env : 0;
    A.push([p[0] + nx * w * env * out + tx * sweep, p[1] + ny * w * env * out + ty * sweep]);
    B.push([p[0] - nx * w * 0.5 * env * out + tx * sweep, p[1] - ny * w * 0.5 * env * out + ty * sweep]);
  }
  return d([...A, ...B.reverse()]);
}

const PAL = {
  dark:  { tile: '#04132d', tile2: '#020b1e', ink: '#04132d', cream: '#f6ede3', teal: '#12d3ee', pink: '#ff3d9a', rim: ['#16d8f2', '#6a4fd0', '#ff3d9a'] },
  light: { tile: '#fbf5ec', tile2: '#f1e7d8', ink: '#0b1c38', cream: '#fbf5ec', teal: '#12c4e0', pink: '#ff3d9a', rim: ['#ffffff', '#efe4d3', '#dccdb6'] },
};
const SUN = [[0, '#ff9a1f'], [0.22, '#ff6a2e'], [0.42, '#f6385c'], [0.62, '#e62e8f'], [0.8, '#a23aa8'], [0.94, '#4a48b4'], [1, '#2f4fc0']];

function logo({ variant = 'full', theme = 'dark', tile = true, mono = '#ffffff', size = 512 } = {}) {
  const P = PAL[theme], small = variant === 'small', isMono = variant === 'mono';
  const id = variant[0] + theme[0];
  const ink = isMono ? mono : P.ink, cream = isMono ? '#000' : P.cream;   // in mono, "cream" parts are knocked out by the mask

  // sun
  const S = small ? { x: 236, y: 232, r: 196 } : { x: 244, y: 250, r: 200 };
  const lines = small ? [[300, 14], [352, 20]] : [[124, 2], [152, 2], [192, 2.5], [232, 3], [272, 4], [306, 7], [338, 10], [368, 13]];
  const stripes = lines.map(([y, h]) => `<rect x="0" y="${r(y - h/2)}" width="512" height="${h}"/>`).join('');

  // palm: trunk leaning right, fronds from the crown
  const C = [160, 178];
  const trunkW = small ? [30, 18] : [17, 8];
  const trunk = (() => {
    const a = [112, 400], c = [132, 290], L = [], R = [];
    for (let i = 0; i <= 16; i++) { const t = i / 16, p = quad(a, c, C, t), w = trunkW[0] + (trunkW[1] - trunkW[0]) * t; L.push([p[0] - w/2, p[1]]); R.push([p[0] + w/2, p[1]]); }
    return d([...L, ...R.reverse()]);
  })();
  const FULL = [[[62, -74], [128, -8], 22, 12], [[-52, -84], [-108, -36], 21, 11], [[22, -84], [80, -86], 19, 10], [[-8, -72], [-46, -106], 18, 9],
       [[-84, -52], [-116, 38], 22, 12], [[82, -34], [104, 54], 21, 11], [[-72, -4], [-74, 100], 19, 10], [[52, 6], [36, 96], 18, 9], [[-30, 20], [-26, 84], 15, 7]];
  const F = small ? FULL.slice(0, 7).map(([c, t, w]) => [c, t, w * 1.55, 4]) : FULL;   // heavier fronds with a few big leaflets
  const palm = `<path d="${trunk}"/>` + F.map(([c, t, w, n]) => `<path d="${frond(C, [C[0] + c[0], C[1] + c[1]], [C[0] + t[0], C[1] + t[1]], w, n)}"/>`).join('')
    + `<circle cx="${C[0]}" cy="${C[1]}" r="${small ? 20 : 10}"/>`;

  // ball, in its own frame (x along the long axis), then tilted
  const L = 182, H = 102, B = ball(L, H);
  const rim = small ? 20 : 9;                                              // width of the light edge along the top of the ball
  const inner = d(B.map(([x, y]) => [x * 0.985 + rim * 0.6, y + rim]));
  const laces = small
    ? `<rect x="-78" y="-52" width="150" height="24" rx="4"/>` + [-52, -3, 46].map(x => `<rect x="${x - 12}" y="-78" width="24" height="76" rx="4"/>`).join('')
    : `<rect x="-76" y="-44" width="158" height="10" rx="2"/>` + [-58, -28, 2, 32, 62].map(x => `<rect x="${x - 6}" y="-63" width="12" height="48" rx="2"/>`).join('');
  const band = small ? '' : `<path d="M98 -120 Q180 -40 150 70 L126 76 Q140 -30 60 -120 Z" clip-path="url(#bi${id})"/>`;
  const ballG = (body, light) => `<g transform="translate(302 296) rotate(-28)">
     <path d="${d(B)}" fill="none" stroke="${ink}" stroke-width="${small ? 0 : 9}" stroke-linejoin="round"/>
     <path d="${d(B)}" fill="${light}"/><path d="${inner}" fill="${body}" clip-path="url(#bo${id})"/>
     <g fill="${light}">${band}${laces}</g></g>`;

  // the two lines: parallel, rising to the right; everything under the teal one is tile
  const m = -0.286, y = (yc, x) => yc + m * (x - 256);
  const bar = (yc, h) => d([[0, y(yc - h/2, 0)], [512, y(yc - h/2, 512)], [512, y(yc + h/2, 512)], [0, y(yc + h/2, 0)]]);
  const T = small ? [384, 38] : [372, 21], K = small ? [438, 34] : [411, 19];
  const ground = d([[0, y(T[0] - T[1]/2 - (small ? 8 : 7), 0)], [512, y(T[0] - T[1]/2 - (small ? 8 : 7), 512)], [512, 512], [0, 512]]);

  const inset = small ? 10 : 16, rx = small ? 106 : 108, sw = small ? 16 : 7;
  const box = (g, extra = '') => `<rect x="${inset + g}" y="${inset + g}" width="${512 - 2*(inset + g)}" height="${512 - 2*(inset + g)}" rx="${rx - g}" ${extra}/>`;
  const defs = `
   <clipPath id="t${id}">${tile ? box(sw / 2) : '<rect width="512" height="512"/>'}</clipPath>
   <clipPath id="s${id}"><circle cx="${S.x}" cy="${S.y}" r="${S.r}"/></clipPath>
   <clipPath id="bo${id}"><path d="${d(B)}"/></clipPath>
   <clipPath id="bi${id}"><path d="${inner}"/></clipPath>
   <linearGradient id="sg${id}" gradientUnits="userSpaceOnUse" x1="0" y1="${S.y - S.r}" x2="0" y2="${S.y + S.r * 0.78}">${SUN.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join('')}</linearGradient>
   <linearGradient id="tg${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${P.tile}"/><stop offset="1" stop-color="${P.tile2}"/></linearGradient>
   <linearGradient id="rg${id}" x1="0" y1="0.1" x2="1" y2="0.9">${P.rim.map((c, i) => `<stop offset="${i / 2}" stop-color="${c}"/>`).join('')}</linearGradient>`;

  if (isMono) {
    // one colour: sun as its lower stripes, palm and ball solid, laces and the ball's edge cut out
    const bars = [[232, 9], [262, 11], [292, 13], [322, 15]].map(([yy, h]) => `<rect x="0" y="${yy}" width="512" height="${h}"/>`).join('');
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="${size}" height="${size}"><defs>${defs}
   <mask id="k${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="512" height="512"><rect width="512" height="512" fill="#fff"/>
     <g transform="translate(302 296) rotate(-28)"><path d="${d(B)}" fill="none" stroke="#000" stroke-width="26" stroke-linejoin="round"/><path d="${d(B)}" fill="#000"/></g><path d="${ground}" fill="#000"/></mask>
   <mask id="l${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="512" height="512"><rect width="512" height="512" fill="#fff"/><g transform="translate(302 296) rotate(-28)" fill="#000">${band}${laces}</g><path d="${ground}" fill="#000"/></mask></defs>
   <g fill="${mono}"><g mask="url(#k${id})"><g clip-path="url(#s${id})">${bars}<path d="M0 0H512V${S.y - 52}H0Z" opacity="0"/></g>
     <circle cx="${S.x}" cy="${S.y}" r="${S.r - 6}" fill="none" stroke="${mono}" stroke-width="12" stroke-dasharray="${r(Math.PI * (S.r - 6) * 0.62)} 2000" transform="rotate(-176 ${S.x} ${S.y})"/>${palm}</g>
     <g mask="url(#l${id})"><g transform="translate(302 296) rotate(-28)"><path d="${d(B)}"/></g></g>
     <path d="${bar(T[0], T[1])}"/><path d="${bar(K[0], K[1])}"/></g></svg>`;
  }

  const tileSvg = tile ? box(0, `fill="url(#tg${id})"`) : '';
  const rimSvg = tile ? box(sw / 2, `fill="none" stroke="url(#rg${id})" stroke-width="${sw}"`) : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="${size}" height="${size}"><defs>${defs}</defs>${tileSvg}
  <g clip-path="url(#t${id})">
   <circle cx="${S.x}" cy="${S.y}" r="${S.r}" fill="url(#sg${id})"/>
   <g clip-path="url(#s${id})" fill="${theme === 'dark' ? P.tile : P.cream}">${stripes}</g>
   <g fill="${PAL.dark.ink}">${palm}</g>
   ${ballG(PAL.dark.ink, PAL.dark.cream)}
   <path d="${ground}" fill="${tile ? `url(#tg${id})` : 'none'}"/>
   <path d="${bar(T[0], T[1])}" fill="${P.teal}"/><path d="${bar(K[0], K[1])}" fill="${P.pink}"/>
  </g>${rimSvg}</svg>`;
}
module.exports = { logo };
