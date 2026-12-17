/* Weather: the words, badges and chips for game.wx and player.wx (weather.js in the main process reads the forecast and applies the
   factors; this module only says what happened). A badge shows only for the conditions the Fantasy Points weather study calls
   material: heavy rain, heavy snow, sustained wind of 20+ mph, 20°F or colder. An indoor stadium is named once, quietly.
   PCT repeats the study's percent change per position for the tooltips; test/weather.test.js pins it to weather.js MULT. */

import { esc, f1 } from './core.js';

export const PCT = {
  rain: { QB: -27, WR: -21, K: -18, TE: -8, RB: -7, 'D/ST': 15 },
  snow: { K: -33, TE: -32, QB: -25, WR: -15, RB: 6 },
  wind: { TE: -17, QB: -13, K: -13, WR: -11, RB: 1, 'D/ST': 5 },
  cold: { QB: -18, WR: -15, K: -13, TE: -4, RB: -2 },
};
const WHAT = { rain: 'Heavy rain (6 mm or more over the game)', snow: 'Heavy snow (half an inch or more over the game)', wind: 'Sustained wind of 20 mph or more', cold: '20°F or colder' };
const WORD = { rain: 'heavy rain', snow: 'heavy snow', wind: 'wind', cold: 'cold' };
const CHIP = { rain: 'Rain', snow: 'Snow', wind: 'Wind', cold: 'Cold' };
export const WX_SRC = 'Fantasy Points weather study; forecast by Open-Meteo';

const sgnPct = v => `${v < 0 ? '−' : '+'}${Math.abs(v)}%`;
// "−17%" for a factor of 0.828
export const wxPct = m => sgnPct(Math.round((m - 1) * 100));
export const wxWord = k => WORD[k] || 'weather';
// "Heavy rain", "Heavy snow", "Wind 24 mph", "14°F"
export const condLabel = (k, wx) => (k === 'rain' ? 'Heavy rain' : k === 'snow' ? 'Heavy snow' : k === 'wind' ? `Wind ${wx.wind} mph` : k === 'cold' ? `${wx.temp}°F` : '');
// what a condition does to each position, largest first: "QB −27%, WR −21%, …"
export const condTip = k => (PCT[k] ? `${WHAT[k]}: ${Object.entries(PCT[k]).map(([p, v]) => `${p} ${sgnPct(v)}`).join(', ')} on ESPN-based projections.` : '');
export const roofWord = wx => (wx && wx.roof === 'dome' ? 'Dome' : wx && wx.roof === 'retract' ? 'Retractable roof' : '');
// the reading in one line: "14°F, wind 24 mph, no rain or snow"
export function readingTxt(wx) {
  if (!wx || wx.roof !== 'open') return roofWord(wx);
  const wet = [wx.rain > 0 ? `${f1(wx.rain)} mm of rain` : '', wx.snow > 0 ? `${f1(wx.snow)} in of snow` : ''].filter(Boolean).join(', ');
  return `${wx.temp}°F, wind ${wx.wind} mph, ${wet || 'no rain or snow'}`;
}
export const isMaterial = wx => !!(wx && Array.isArray(wx.k) && wx.k.length);

// Game card: one badge per material condition; nothing on an ordinary day.
export function gameWxH(g) {
  const wx = g && g.wx; if (!isMaterial(wx)) return '';
  const tip = `Forecast for the game: ${readingTxt(wx)}. ${wx.k.map(condTip).join(' ')} Market projections are not adjusted. ${WX_SRC}.`;
  return `<div class="wxl" title="${esc(tip)}"><span class="vh">Weather: </span>${wx.k.map(k => `<i class="wxb wx-${esc(k)}">${esc(condLabel(k, wx))}</i>`).join('')}<span class="wxn">forecast</span></div>`;
}
// " · Dome" after the kickoff / TV line of a card
export const roofTxt = g => { const w = roofWord(g && g.wx); return w ? ` · ${w}` : ''; };

// ESPN's own number for a player, without the weather factor: his projection before kickoff, points so far + ESPN's projection for the
// time left in progress. For everything that sets ESPN against the market (the Projections tab), where the market is never adjusted.
export const espnOwn = p => (p.g && p.g.state === 'LIVE' ? (p.wx && p.wx.m > 0 ? p.act + (p.live - p.act) / p.wx.m : p.live) : p.proj);

// A player's row: a small chip when a weather factor was applied to his ESPN-based number.
export function playerWxH(x) {
  const w = x && x.wx; if (!w || !w.k) return '';
  return `<i class="wxc wx-${esc(w.k)}" title="${esc(`${WHAT[w.k]}: ${x.pos} ${wxPct(w.m)} on ESPN's projection${x.proj != null ? ` (${f1(x.proj)})` : ''}. ${WX_SRC}.`)}">${esc(CHIP[w.k] || 'Wx')}</i>`;
}
