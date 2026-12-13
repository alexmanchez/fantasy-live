// Generates the app icon and logo files from build/logo.js (vector source):
//   build/icon.ico       Windows: 16, 24, 32 (small mark) + 48, 64, 128, 256 (full mark), PNG-compressed entries
//   build/icon.png       macOS (electron-builder makes the .icns from it): 1024 px, full mark
//   build/icon.svg, build/icon-light.svg, build/glyph-mono.svg   vector masters (Primetime, Daylight, one colour)
//   src/renderer/img/mark-dark.svg, mark-light.svg               the top-bar mark (small mark, both themes)
// Rasterised by Electron's own Chromium, so the neon blur matches the SVG:  npx electron build/make-icon.js
// (Linux without a display: xvfb-run -a npx electron build/make-icon.js)
const fs = require('fs'), path = require('path');
const { app, BrowserWindow } = require('electron');
const { logo } = require('./logo.js');

const ROOT = path.join(__dirname, '..');
const out = (rel, data) => { fs.mkdirSync(path.dirname(path.join(ROOT, rel)), { recursive: true }); fs.writeFileSync(path.join(ROOT, rel), data); };

// which drawing each pixel size uses: below 48 px the detailed outline is unreadable, so the filled halves
const art = s => s <= 32 ? logo({ variant: 'small' }) : logo({ stroke: s <= 64 ? 22 : 15 });

async function rasterise(win, svg, size) {
  // draw at 4x then let Chromium downscale for clean anti-aliasing at small sizes
  const big = Math.min(1024, size * 4);
  await win.webContents.executeJavaScript(`new Promise(res => {
    const img = new Image(); img.onload = () => {
      const c = document.createElement('canvas'); c.width = c.height = ${big};
      const x = c.getContext('2d'); x.drawImage(img, 0, 0, ${big}, ${big});
      const d = document.createElement('canvas'); d.width = d.height = ${size};
      const y = d.getContext('2d'); y.imageSmoothingQuality = 'high'; y.drawImage(c, 0, 0, ${size}, ${size});
      window.__png = d.toDataURL('image/png'); res();
    };
    img.src = 'data:image/svg+xml;base64,' + ${JSON.stringify(Buffer.from(svg).toString('base64'))};
  })`);
  const url = await win.webContents.executeJavaScript('window.__png');
  return Buffer.from(url.split(',')[1], 'base64');
}

function ico(entries) {
  const head = Buffer.alloc(6); head.writeUInt16LE(1, 2); head.writeUInt16LE(entries.length, 4);
  let off = 6 + 16 * entries.length;
  const dir = entries.map(([s, png]) => {
    const e = Buffer.alloc(16);
    e[0] = s >= 256 ? 0 : s; e[1] = e[0]; e.writeUInt16LE(1, 4); e.writeUInt16LE(32, 6);
    e.writeUInt32LE(png.length, 8); e.writeUInt32LE(off, 12); off += png.length;
    return e;
  });
  return Buffer.concat([head, ...dir, ...entries.map(e => e[1])]);
}

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, width: 64, height: 64, webPreferences: { offscreen: true } });
  await win.loadURL('data:text/html,<html><body></body></html>');
  const entries = [];
  for (const s of [16, 24, 32, 48, 64, 128, 256]) entries.push([s, await rasterise(win, art(s), s)]);
  out('build/icon.ico', ico(entries));
  out('build/icon.png', await rasterise(win, logo({}), 1024));
  out('build/icon.svg', logo({}));
  out('build/icon-light.svg', logo({ theme: 'light' }));
  out('build/glyph-mono.svg', logo({ variant: 'mono', tile: false }));
  out('src/renderer/img/mark-dark.svg', logo({ variant: 'small' }));
  out('src/renderer/img/mark-light.svg', logo({ variant: 'small', theme: 'light' }));
  console.log('icon.ico', entries.map(e => e[0] + ':' + e[1].length).join(' '));
  app.quit();
});
