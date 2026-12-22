/* Page zoom and the command center (RG-06, AC-01). The preload zooms the page by a step for the window width (1, 1.15 from 1900 window
   px, 1.4 from 2400) times the user's Text size; this module holds the same steps (keep them in step with preload.js) and decides when the
   Matchup page is the three-column command center (body.cmd). Pure, test/zoom.test.js.

   The command center used to switch on at 1800 CSS px. CSS width = window px / zoom, and the zoom steps make it fall at each step (a 1900 px
   window is 1652 CSS px, a 2400 px one 1714), so widening a window switched it on and off four times. Decided on window pixels instead,
   with two rules that only ever turn it on as the window grows, so it switches once:
   - the window, at 100% text, is at least 1800 px wide (1500 in full screen), the old thresholds;
   - at this width and every wider one the page keeps at least CMD_MIN CSS px (1700; 1500 in full screen, as before), so a large Text size
     gives the columns up until the window is wide enough for them.
   At 100% text that is from a 1955 px window (1700 CSS px after the 1.15 step; a maximised 1920 window stays stacked, as before) and from
   1500 px in full screen. */

export const zoomFor = w => (w >= 2400 ? 1.4 : w >= 1900 ? 1.15 : 1);
const STEPS = [1900, 2400];
export const CMD_MIN = 1700, CMD_MIN_FS = 1500;

// wpx: window content width in pixels (innerWidth x page zoom); user: the Text size factor; fs: full screen
export function cmdOn(wpx, user = 1, fs = false) {
  const u = user > 0 ? user : 1;
  if (wpx / u < (fs ? 1500 : 1800)) return false;
  const need = fs ? CMD_MIN_FS : CMD_MIN;
  // the CSS width is lowest at the start of each zoom step: check this width and every step above it
  return [wpx, ...STEPS.filter(s => s > wpx)].every(w => w / (zoomFor(w) * u) >= need - 0.5);
}
