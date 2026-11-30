// Generates build/icon.png and build/icon.ico (football on a dark rounded square). Pure Node: node build/make-icon.js
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const BG1 = [14, 23, 41], BG2 = [6, 12, 24], EDGE = [42, 59, 92];
const LEATHER = [150, 78, 36], LEATHER_D = [96, 48, 22], LACE = [240, 244, 250], ACCENT = [34, 211, 238];

// Colour at normalized point (u, v) in [0,1]^2, or null (transparent).
function shade(u, v) {
  const x = u - 0.5, y = v - 0.5;
  const r = 0.2, hx = 0.5 - 0.02, q = [Math.abs(x) - (hx - r), Math.abs(y) - (hx - r)];
  const d = Math.hypot(Math.max(q[0], 0), Math.max(q[1], 0)) + Math.min(Math.max(q[0], q[1]), 0) - r;
  if (d > 0) return null;
  let c = mix(BG1, BG2, Math.min(1, v * 0.9 + 0.1 * u));
  if (d > -0.018) c = EDGE;
  // football: ellipse rotated -35 degrees
  const a = -35 * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a);
  const px = x * ca + y * sa, py = -x * sa + y * ca;
  const A = 0.33, B = 0.2;
  const e = (px / A) ** 2 + (py / B) ** 2;
  // soft ground glow behind the ball
  c = mix(c, ACCENT, Math.max(0, 1 - ((x / 0.5) ** 2 + (y / 0.5) ** 2)) * 0.08);
  if (e <= 1) {
    const rim = Math.sqrt(e);
    let f = mix(LEATHER, LEATHER_D, Math.pow(rim, 3) * 0.9 + (py > 0 ? 0.15 : 0));
    if (rim > 0.93) f = LEATHER_D;
    // two accent stripes near the tips
    const s = Math.abs(px);
    if ((s > 0.205 && s < 0.225) || (s > 0.245 && s < 0.265)) f = ACCENT;
    // laces: center line plus cross ticks
    if (Math.abs(py) < 0.011 && Math.abs(px) < 0.12) f = LACE;
    for (const t of [-0.09, -0.045, 0, 0.045, 0.09]) if (Math.abs(px - t) < 0.009 && Math.abs(py) < 0.05) f = LACE;
    return f;
  }
  return c;
}

function render(S) {
  const buf = Buffer.alloc(S * S * 4), N = 3;
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    let r = 0, g = 0, b = 0, al = 0;
    for (let sy = 0; sy < N; sy++) for (let sx = 0; sx < N; sx++) {
      const c = shade((i + (sx + 0.5) / N) / S, (j + (sy + 0.5) / N) / S);
      if (c) { r += c[0]; g += c[1]; b += c[2]; al++; }
    }
    const o = (j * S + i) * 4;
    if (al) { buf[o] = r / al; buf[o + 1] = g / al; buf[o + 2] = b / al; buf[o + 3] = Math.round(255 * al / (N * N)); }
  }
  return buf;
}

const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = b => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function chunk(type, data) {
  const t = Buffer.from(type), len = Buffer.alloc(4), crc = Buffer.alloc(4);
  len.writeUInt32BE(data.length); crc.writeUInt32BE(crc32(Buffer.concat([t, data])));
  return Buffer.concat([len, t, data, crc]);
}
function png(S) {
  const raw = render(S), rows = Buffer.alloc((S * 4 + 1) * S);
  for (let j = 0; j < S; j++) raw.copy(rows, j * (S * 4 + 1) + 1, j * S * 4, (j + 1) * S * 4);
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(S, 0); ihdr.writeUInt32BE(S, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(rows, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

const sizes = [256, 128, 64, 48, 32, 24, 16], pngs = sizes.map(png);
const head = Buffer.alloc(6); head.writeUInt16LE(1, 2); head.writeUInt16LE(sizes.length, 4);
let off = 6 + 16 * sizes.length;
const dir = sizes.map((s, i) => {
  const e = Buffer.alloc(16);
  e[0] = s === 256 ? 0 : s; e[1] = e[0]; e.writeUInt16LE(1, 4); e.writeUInt16LE(32, 6);
  e.writeUInt32LE(pngs[i].length, 8); e.writeUInt32LE(off, 12); off += pngs[i].length;
  return e;
});
fs.writeFileSync(path.join(__dirname, 'icon.ico'), Buffer.concat([head, ...dir, ...pngs]));
fs.writeFileSync(path.join(__dirname, 'icon.png'), png(512));
