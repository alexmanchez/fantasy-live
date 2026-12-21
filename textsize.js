'use strict';
// Text size (AC-01): the user's own zoom, multiplied into the automatic window-width zoom of the preload (preload.js fitZoom).
// Stored in config.json as `textSize`, set from Settings > Display or with Ctrl / Cmd + "+", "−" and "0". Pure, test/textsize.test.js.
const TEXT_SIZES = [0.9, 1, 1.15, 1.3, 1.5];

// a valid stored value, else null (only the five steps are accepted)
const valid = v => { const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v; return typeof n === 'number' && TEXT_SIZES.some(s => Math.abs(s - n) < 1e-9) ? TEXT_SIZES.find(s => Math.abs(s - n) < 1e-9) : null; };

// the next size up (dir 1), down (-1) or back to 100% (0); stays at the ends
function step(cur, dir) {
  if (dir === 0) return 1;
  const c = valid(cur) || 1, i = TEXT_SIZES.indexOf(c);
  return TEXT_SIZES[Math.max(0, Math.min(TEXT_SIZES.length - 1, i + (dir > 0 ? 1 : -1)))];
}

// A key press (Electron's before-input-event `input`) that changes the text size: 1 larger, -1 smaller, 0 actual size, else null.
// Ctrl on Windows and Linux, Cmd on macOS; "=" and "+" (main row or keypad) enlarge, "-" shrinks, "0" resets. Not with Alt.
function keyDir(i, platform) {
  if (!i || i.type !== 'keyDown' || i.alt) return null;
  if (!(platform === 'darwin' ? i.meta : i.control)) return null;
  const k = i.key, c = i.code || '';
  if (k === '=' || k === '+' || c === 'NumpadAdd' || c === 'Equal') return 1;
  if (k === '-' || k === '_' || c === 'NumpadSubtract' || c === 'Minus') return -1;
  if (k === '0' || c === 'Digit0' || c === 'Numpad0') return 0;
  return null;
}

module.exports = { TEXT_SIZES, valid, step, keyDir };
