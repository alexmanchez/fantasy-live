'use strict';
// The fixture sanitizer (test/fixtures/sanitize.js, TQ-08): a snapshot with invented "real-looking" league data comes out with no team
// name, abbreviation (also in D/ST owner fields), league name or id, GUID or fantasy logo left, and its self-check catches each kind
// of leak when one is planted (the old check used '\b' in a string, a backspace, and could never fire).
const test = require('node:test');
const assert = require('node:assert');
const SAN = require('./fixtures/sanitize');
const FULL = require('./fixtures/snapshot-full.json');

// invented names, none of them real: two words each, one with an apostrophe, one abbreviation that is also an NFL team code (DAL)
const NAMES = ['Gridiron Wolverines', 'Mudville Nine', "Kowalski's Krakens", 'Saturday Sharks', 'Bayou Bandits', 'Tundra Titans', 'Prairie Pilots',
  'Harbor Herons', 'Canyon Coyotes', 'Rooftop Ravens', 'Quarry Quails', 'Orchard Owls'];
const ABBR = ['GRDW', 'MUDV', 'KOWK', 'SATS', 'BAYB', 'DAL', 'PRAP', 'HARH', 'CANC', 'ROOF', 'QUAR', 'ORCH'];
const LOGO = i => `https://mystique-api.fantasy.espn.com/apis/v1/domains/lm/images/0a1b2c3d-1111-4222-8333-${String(444455556600 + i)}`;
function realish() {
  const L = i => 'ABCDEFGHIJKL'.indexOf(i);
  const walk = (v, k) => {
    if (typeof v === 'string') {
      if ((k === 'abbrev' || k === 'owner') && /^T[A-L]$/.test(v)) return ABBR[L(v[1])];
      if (k === 'logo' && v === '') return '';
      return v.replace(/Team ([A-L])\b/g, (_m, x) => NAMES[L(x)]);
    }
    if (Array.isArray(v)) return v.map(x => walk(x, k));
    if (v && typeof v === 'object') { const o = {}; for (const [kk, x] of Object.entries(v)) o[kk] = walk(x, kk); return o; }
    return v;
  };
  const s = walk(JSON.parse(JSON.stringify(FULL)), '');
  s.leagueName = 'Sunday Funday Invitational'; s.leagueId = 987654;
  s.teams.forEach((t, i) => { t.logo = i % 3 ? LOGO(i) : 'https://g.espncdn.com/lm-static/ffl/images/default_logos/' + i + '.svg'; t.owners = ['{AAAAAAAA-1111-2222-3333-444444444444}']; });
  if (s.me) s.me.logo = LOGO(1);
  if (s.season) s.season.logos = Object.fromEntries(s.teams.map(t => [t.id, t.logo]));
  s.feed = [...(s.feed || []), { id: 'x1', team: NAMES[0], oppName: NAMES[1], text: `${NAMES[0]} (${ABBR[0]}) took the lead over ${NAMES[1]}`, d: 6 }];
  return s;
}

test('sanitize: no team name, abbreviation, league string, GUID or fantasy logo survives; NFL data stays', () => {
  const src = realish();
  // the synthetic input really carries what the sanitizer must remove
  const raw = JSON.stringify(src);
  assert.ok(NAMES.every(n => raw.includes(n)) && raw.includes('"owner":"GRDW"') && raw.includes('mystique-api') && raw.includes('Sunday Funday'));
  const { out, R } = SAN.sanitize(src);
  assert.strictEqual(R.names.size, 12); assert.strictEqual(R.abbr.size, 12);
  const txt = JSON.stringify(out);
  assert.deepStrictEqual(SAN.leakCheck(src, [txt]), {}, 'the self-check finds nothing');
  for (const n of NAMES) assert.ok(!txt.toLowerCase().includes(n.toLowerCase()), n);
  for (const a of ABBR.filter(a => a !== 'DAL')) assert.ok(!new RegExp('(^|[^A-Za-z0-9])' + a + '(?![A-Za-z0-9])').test(txt), a);
  assert.ok(!/"(abbrev|owner)":"DAL"/.test(txt), 'an abbreviation that is an NFL code is replaced where it is a fantasy value');
  assert.ok(!/mystique|lm-static|Sunday Funday|987654|\{AAAAAAAA/i.test(txt));
  assert.deepStrictEqual(out.teams.map(t => [t.name, t.abbrev, t.logo]), out.teams.map((_t, i) => ['Team ' + 'ABCDEFGHIJKL'[i], 'T' + 'ABCDEFGHIJKL'[i], '']));
  assert.strictEqual(out.leagueName, SAN.LEAGUE_NAME); assert.strictEqual(out.leagueId, SAN.LEAGUE_ID);
  assert.ok(out.fa.dst.some(d => d.owner === 'TA'), 'a D/ST owner becomes the team\'s new abbreviation');
  assert.ok(out.teams.every(t => Array.isArray(t.owners) && !t.owners.length));
  // NFL data is untouched: game team codes, NFL logos, player names
  assert.deepStrictEqual(out.games.map(g => [g.away.ab, g.home.ab, g.away.logo]), FULL.games.map(g => [g.away.ab, g.home.ab, g.away.logo]));
  assert.deepStrictEqual(out.me.S.map(p => p.n), FULL.me.S.map(p => p.n));
});

test('sanitize: the self-check fires on each kind of leak', () => {
  const src = realish(), { out } = SAN.sanitize(src), ok = JSON.stringify(out);
  const plant = (s, kind) => { const f = SAN.leakCheck(src, [ok, s]); assert.ok(f[kind] > 0, `${kind}: ${JSON.stringify(f)}`); };
  plant('{"x":"gridiron wolverines"}', 'team name');                      // any case
  plant('{"x":"the KOWK lineup"}', 'abbreviation');                       // a word, not only a whole value
  plant('{"abbrev":"DAL"}', 'abbreviation as a value');
  plant('{"x":"won by the Krakens!"}', 'word of a team or league name');  // a 4+ letter word on its own (a real word boundary)
  plant('{"x":"Funday"}', 'word of a team or league name');
  plant('{"x":"Sunday Funday Invitational"}', 'league name');
  plant('{"leagueId":987654}', 'league id');
  plant('{"u":"https://fantasy.espn.com/football/league?leagueId=987654"}', 'league id');
  plant('{"logo":"https://mystique-api.fantasy.espn.com/apis/v1/domains/lm/images/x"}', 'fantasy logo URL');
  plant('{"o":"{AAAAAAAA-1111-2222-3333-444444444444}"}', 'GUID');
  // a word that the snapshot also uses for NFL data may stay as often as it appears there, not more
  const nfl = FULL.games[0].home.name;
  if (nfl && nfl.length >= 4) assert.deepStrictEqual(SAN.leakCheck({ ...src, teams: [{ id: 1, name: nfl + ' Fans', abbrev: 'ZZZZ' }] }, [ok]), {});
});
