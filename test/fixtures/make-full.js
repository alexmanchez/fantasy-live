// Writes snapshot-full.json: the snapshot main.js builds from the synthetic world in world.js (invented players, "Team A".."Team L",
// one live, one upcoming and one final game, a bye). Run after a change to what buildSnapshot emits: node test/fixtures/make-full.js
// test/fixture-shape.test.js fails until the fixture has the build's shape again (RL-05).
'use strict';
const fs = require('fs'), path = require('path');
const { buildFull, keyPaths } = require('./world');
(async () => {
  const s = await buildFull();
  fs.writeFileSync(path.join(__dirname, 'snapshot-full.json'), JSON.stringify(s) + '\n');
  console.log('snapshot-full.json:', keyPaths(s).size, 'key paths');
})().catch(e => { console.error(e); process.exit(1); });
