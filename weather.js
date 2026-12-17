'use strict';
// Game weather: which conditions matter for fantasy scoring, and by how much.
//
// Source of the numbers: the Fantasy Points weather study (regular-season games 2001 to Week 13 of 2026, "Weather Impact at a Glance").
// Only the four conditions the study calls material are flagged; everything milder (light rain, light snow, wind under 20 mph, cold
// above 20°F, heat) is left alone, because the study finds those effects small or not statistically reliable:
//   rain  heavy rain: 6 mm or more (about a quarter-inch) over the game
//   snow  heavy snow: half an inch or more over the game
//   wind  sustained wind (not gusts) of 20 mph or more, averaged over the game
//   cold  an average temperature of 20°F or colder
// MULT is the study's percent change in fantasy points per position, as a multiplier. When several conditions hold, the one with the
// largest effect on that position is used: the study says not to add the downgrades together.
// D/ST: the study finds a reliable boost only in heavy rain (+15.3%) and in wind of 15+ mph (+5.3%); here the wind boost is applied
// from the flagged 20 mph, so a number never moves without a badge that says why.
//
// The multipliers are applied to ESPN-based projections only (liveproj.js, the ESPN parts of the D/ST model). Market-implied
// projections are never touched: a prop price already includes the forecast.
//
// Readings come from Open-Meteo's free forecast API (no key; https://open-meteo.com, CC BY 4.0), one request for every outdoor game,
// made by main.js through net.getJSON on its own slow timer. Pure module: no Electron, no network. Tested by test/weather.test.js.

const T = { RAIN_MM: 6, SNOW_IN: 0.5, WIND_MPH: 20, COLD_F: 20, GAME_H: 3.25, AHEAD_MS: 6 * 86400000 };

const MULT = {
  rain: { QB: 0.734, RB: 0.928, WR: 0.792, TE: 0.917, K: 0.821, 'D/ST': 1.153 },
  snow: { QB: 0.749, RB: 1.064, WR: 0.850, TE: 0.681, K: 0.670 },
  wind: { QB: 0.872, RB: 1.009, WR: 0.891, TE: 0.828, K: 0.867, 'D/ST': 1.053 },
  cold: { QB: 0.821, RB: 0.977, WR: 0.853, TE: 0.963, K: 0.868 },
};
const ORDER = ['rain', 'snow', 'wind', 'cold'];

// Home stadiums of the 2026 season by ESPN team abbreviation: [latitude, longitude, roof]. roof: 'open' | 'dome' (fixed roof; SoFi's
// roof with open sides counts, as in the study) | 'retract' (a retractable roof: whether it is open is not known before the game, and
// it is closed in bad weather, so these games are treated as indoors). ESPN's own venue.indoor flag is not used: it calls SoFi outdoors.
const STADIUMS = {
  ARI: [33.5276, -112.2626, 'retract'], ATL: [33.7554, -84.4008, 'retract'], BAL: [39.2780, -76.6227, 'open'], BUF: [42.7738, -78.7870, 'open'],
  CAR: [35.2258, -80.8528, 'open'], CHI: [41.8623, -87.6167, 'open'], CIN: [39.0955, -84.5161, 'open'], CLE: [41.5061, -81.6995, 'open'],
  DAL: [32.7473, -97.0945, 'retract'], DEN: [39.7439, -105.0201, 'open'], DET: [42.3400, -83.0456, 'dome'], GB: [44.5013, -88.0622, 'open'],
  HOU: [29.6847, -95.4107, 'retract'], IND: [39.7601, -86.1639, 'retract'], JAX: [30.3239, -81.6373, 'open'], KC: [39.0489, -94.4839, 'open'],
  LV: [36.0909, -115.1833, 'dome'], LAC: [33.9535, -118.3392, 'dome'], LAR: [33.9535, -118.3392, 'dome'], MIA: [25.9580, -80.2389, 'open'],
  MIN: [44.9736, -93.2575, 'dome'], NE: [42.0909, -71.2643, 'open'], NO: [29.9511, -90.0812, 'dome'], NYG: [40.8135, -74.0745, 'open'],
  NYJ: [40.8135, -74.0745, 'open'], PHI: [39.9008, -75.1675, 'open'], PIT: [40.4468, -80.0158, 'open'], SF: [37.4033, -121.9694, 'open'],
  SEA: [47.5952, -122.3316, 'open'], TB: [27.9759, -82.5033, 'open'], TEN: [36.1665, -86.7713, 'open'], WSH: [38.9076, -76.8645, 'open'],
};
const ALIAS = { JAC: 'JAX', WAS: 'WSH', LA: 'LAR' };

const num = x => (x != null && x !== '' && isFinite(Number(x)) ? Number(x) : null);
const r1 = x => Math.round(x * 10) / 10;

// The stadium of a game by its home team; null for a neutral-site game (London, Munich, ...) or an unknown team: no weather is better
// than another city's.
function stadium(homeAb, neutral) {
  if (neutral) return null;
  const s = STADIUMS[ALIAS[homeAb] || homeAb];
  return s ? { lat: s[0], lon: s[1], roof: s[2] } : null;
}

// One key per game and kickoff: a rescheduled game gets a new reading.
const keyOf = (homeAb, kickTs) => `${ALIAS[homeAb] || homeAb}|${Math.round(Number(kickTs) / 60000)}`;

/**
 * The outdoor games worth a forecast: not final, in an open stadium, kicking off within AHEAD_MS (or under way).
 * @param games [{ home: ab, kickTs, state: 'pre' | 'in' | 'post', neutral }]
 * @returns [{ key, lat, lon, kickTs }] without duplicates, sorted by key (a stable request URL)
 */
function wanted(games, now) {
  const out = new Map();
  for (const g of games || []) {
    if (!g || g.state === 'post' || !isFinite(g.kickTs)) continue;
    if (g.kickTs - now > T.AHEAD_MS || now - g.kickTs > 6 * 3600000) continue;
    const s = stadium(g.home, g.neutral);
    if (!s || s.roof !== 'open') continue;
    const key = keyOf(g.home, g.kickTs);
    if (!out.has(key)) out.set(key, { key, lat: s.lat, lon: s.lon, kickTs: g.kickTs });
  }
  return [...out.values()].sort((a, b) => (a.key < b.key ? -1 : 1));
}

// The Open-Meteo request for those games (one call, several coordinates; hourly values in °F, mph, mm of rain, cm of snow, unix time).
function url(pts) {
  const days = Math.min(8, Math.max(2, Math.ceil(T.AHEAD_MS / 86400000) + 2));
  return 'https://api.open-meteo.com/v1/forecast?latitude=' + pts.map(p => p.lat).join(',') + '&longitude=' + pts.map(p => p.lon).join(',') +
    '&hourly=temperature_2m,rain,showers,snowfall,wind_speed_10m&temperature_unit=fahrenheit&wind_speed_unit=mph&precipitation_unit=mm' +
    `&timeformat=unixtime&timezone=GMT&past_days=1&forecast_days=${days}`;
}

/**
 * One game's conditions from an hourly series, over kickoff to GAME_H hours later (the study's game window).
 * Rain and snow are sums (an hourly value is the amount of the hour that ends at its time; hours that overlap the window count by
 * their share); temperature and wind are the means of the readings inside the window.
 * @returns { temp (°F), wind (mph), rain (mm), snow (inches) } or null when the series does not cover the game
 */
function reading(h, kickTs) {
  const t = h && h.time; if (!Array.isArray(t) || !t.length) return null;
  const a = kickTs / 1000, b = a + T.GAME_H * 3600;
  let rain = 0, snow = 0, cover = 0, ts = 0, ws = 0, n = 0;
  for (let i = 0; i < t.length; i++) {
    const end = Number(t[i]), start = end - 3600, ov = Math.max(0, Math.min(end, b) - Math.max(start, a)) / 3600;
    if (ov > 0) { cover += ov; rain += ov * ((num(h.rain && h.rain[i]) || 0) + (num(h.showers && h.showers[i]) || 0)); snow += ov * (num(h.snowfall && h.snowfall[i]) || 0); }
    if (end >= a && end <= b + 900) { const te = num(h.temperature_2m && h.temperature_2m[i]), w = num(h.wind_speed_10m && h.wind_speed_10m[i]); if (te != null && w != null) { ts += te; ws += w; n++; } }
  }
  if (cover < T.GAME_H - 0.01 || !n) return null;
  return { temp: Math.round(ts / n), wind: Math.round(ws / n), rain: r1(rain), snow: r1(snow / 2.54) };
}

// The whole answer: { key: reading } for the games that were asked for (the API answers one object for one place, else an array in order).
function parse(resp, pts) {
  const arr = Array.isArray(resp) ? resp : [resp], out = {};
  (pts || []).forEach((p, i) => { const r = reading(arr[i] && arr[i].hourly, p.kickTs); if (r) out[p.key] = r; });
  return out;
}

// Which material conditions a reading holds, largest first in ORDER; [] for an ordinary day.
function flags(r) {
  if (!r) return [];
  const f = [];
  if (r.rain >= T.RAIN_MM) f.push('rain');
  if (r.snow >= T.SNOW_IN) f.push('snow');
  if (r.wind >= T.WIND_MPH) f.push('wind');
  if (r.temp <= T.COLD_F) f.push('cold');
  return f;
}

/**
 * What a game carries in the snapshot (game.wx), or null when nothing is known:
 *   { roof: 'dome' | 'retract' }                                indoors: said once, no numbers
 *   { roof: 'open', temp, wind, rain, snow, k: [...flags] }     outdoors with a reading; k is [] on an ordinary day
 */
function view(homeAb, neutral, r) {
  const s = stadium(homeAb, neutral); if (!s) return null;
  if (s.roof !== 'open') return { roof: s.roof };
  return r ? { roof: 'open', temp: r.temp, wind: r.wind, rain: r.rain, snow: r.snow, k: flags(r) } : null;
}

/**
 * The weather multiplier of a position in a game: { m, k } with k the condition behind it, or null when nothing applies
 * (indoors, an ordinary day, a position the study has no number for).
 */
function mult(pos, wx) {
  if (!wx || !Array.isArray(wx.k) || !wx.k.length) return null;
  let best = null;
  for (const k of ORDER) {
    if (!wx.k.includes(k)) continue;
    const m = MULT[k][pos];
    if (m != null && (!best || Math.abs(m - 1) > Math.abs(best.m - 1))) best = { m, k };
  }
  return best && best.m !== 1 ? best : null;
}

module.exports = { T, MULT, STADIUMS, stadium, keyOf, wanted, url, reading, parse, flags, view, mult };
