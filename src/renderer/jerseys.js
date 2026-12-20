/* The 32 NFL home jerseys as three colours each, for the touchdown celebration: `body` (the jersey), `num` (the number) and `trim`
   (collar, sleeve stripes, paint streaks). Keyed by ESPN's abbreviation, with the other spelling where two are in use. Pure. */

const J = {
  ARI: ['#97233F', '#FFFFFF', '#000000'], ATL: ['#101820', '#FFFFFF', '#A71930'], BAL: ['#241773', '#FFFFFF', '#9E7C0C'],
  BUF: ['#00338D', '#FFFFFF', '#C60C30'], CAR: ['#101820', '#FFFFFF', '#0085CA'], CHI: ['#0B162A', '#FFFFFF', '#C83803'],
  CIN: ['#101820', '#FFFFFF', '#FB4F14'], CLE: ['#311D00', '#FFFFFF', '#FF3C00'], DAL: ['#041E42', '#FFFFFF', '#869397'],
  DEN: ['#FB4F14', '#FFFFFF', '#002244'], DET: ['#0076B6', '#FFFFFF', '#B0B7BC'], GB: ['#203731', '#FFFFFF', '#FFB612'],
  HOU: ['#03202F', '#FFFFFF', '#A71930'], IND: ['#002C5F', '#FFFFFF', '#A2AAAD'], JAX: ['#006778', '#FFFFFF', '#D7A22A'],
  KC: ['#E31837', '#FFFFFF', '#FFB81C'], LV: ['#101820', '#A5ACAF', '#A5ACAF'], LAC: ['#0080C6', '#FFFFFF', '#FFC20E'],
  LAR: ['#003594', '#FFFFFF', '#FFD100'], MIA: ['#008E97', '#FFFFFF', '#FC4C02'], MIN: ['#4F2683', '#FFFFFF', '#FFC62F'],
  NE: ['#002244', '#FFFFFF', '#C60C30'], NO: ['#101820', '#D3BC8D', '#D3BC8D'], NYG: ['#0B2265', '#FFFFFF', '#A71930'],
  NYJ: ['#125740', '#FFFFFF', '#FFFFFF'], PHI: ['#004C54', '#FFFFFF', '#A5ACAF'], PIT: ['#101820', '#FFFFFF', '#FFB612'],
  SF: ['#AA0000', '#FFFFFF', '#B3995D'], SEA: ['#002244', '#FFFFFF', '#69BE28'], TB: ['#D50A0A', '#FFFFFF', '#34302B'],
  TEN: ['#0C2340', '#FFFFFF', '#4B92DB'], WSH: ['#5A1414', '#FFB612', '#FFB612']
};
J.WAS = J.WSH; J.JAC = J.JAX; J.LA = J.LAR; J.OAK = J.LV; J.SD = J.LAC;
export const TEAMS = Object.keys(J);

const HEX = /^#[0-9a-f]{6}$/i;
// relative luminance and contrast ratio (WCAG) of two #rrggbb colours
function lum(h) {
  const c = [1, 3, 5].map(i => { const v = parseInt(h.slice(i, i + 2), 16) / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
export function contrast(a, b) { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }

// The jersey of team `ab`. An abbreviation that is not in the table is drawn from ESPN's two team colours (`col`, `alt`), the number in
// white or navy when the second colour would not read on the first.
export function jersey(ab, col, alt) {
  const j = J[String(ab || '').toUpperCase()];
  if (j) return { body: j[0], num: j[1], trim: j[2] };
  const body = HEX.test(col || '') ? col : '#c8102e', trim = HEX.test(alt || '') ? alt : '#ffffff';
  const num = contrast(body, trim) >= 3 ? trim : contrast(body, '#ffffff') >= 3 ? '#ffffff' : '#0a1030';
  return { body, num, trim };
}
