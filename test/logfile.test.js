'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path');
const { logFile } = require('../logfile');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-log-'));
const lines = f => fs.readFileSync(f, 'utf8').split('\n').filter(Boolean);
const sleep = ms => new Promise(r => setTimeout(r, ms));

test('RL-11 / BR-08: a repeated line is written once and counted; the next write after the window carries the count', async () => {
  const f = path.join(dir, 'a.log'), L = logFile(() => f, { windowMs: 60 });
  for (let i = 0; i < 50; i++) L.write('nfl failed: ESPN scores did not answer');
  L.write('kalshi failed');
  assert.strictEqual(lines(f).length, 2);
  await sleep(80);
  L.write('nfl failed: ESPN scores did not answer');
  const out = lines(f);
  assert.strictEqual(out.length, 3);
  assert.match(out[2], /^\d{4}-\d\d-\d\dT[\d:.]+Z nfl failed: ESPN scores did not answer \(\+49 more since \d{4}-/);
});

test('lines with the same key but different detail count as one; flush writes the counts still pending', () => {
  const f = path.join(dir, 'b.log'), L = logFile(() => f, { windowMs: 60000 });
  L.write('espn failed after 10480 ms', 'espn|ETIMEDOUT'); L.write('espn failed after 10511 ms', 'espn|ETIMEDOUT'); L.write('espn failed after 9 ms', 'espn|ECONNRESET');
  assert.strictEqual(lines(f).length, 2);
  L.flush();
  const out = lines(f);
  assert.strictEqual(out.length, 3); assert.match(out[2], /espn failed after 10511 ms \(\+1 more since /);
  L.flush(); assert.strictEqual(lines(f).length, 3, 'nothing pending, nothing written');
});

test('RL-11: the file is rotated to .1 once it passes the size cap', () => {
  const f = path.join(dir, 'c.log'), L = logFile(() => f, { maxBytes: 2000, windowMs: 1 });
  for (let i = 0; i < 100; i++) L.write('line ' + i + ' ' + 'x'.repeat(60));
  assert.ok(fs.existsSync(f + '.1'));
  assert.ok(fs.statSync(f).size <= 2200 && fs.statSync(f + '.1').size <= 2200);
  assert.match(lines(f).pop(), /line 99 /);
});

test('an existing oversized file is rotated on the first write; a bad path never throws', () => {
  const f = path.join(dir, 'd.log'); fs.writeFileSync(f, 'y'.repeat(5000));
  logFile(() => f, { maxBytes: 2000 }).write('first');
  assert.strictEqual(fs.statSync(f + '.1').size, 5000); assert.strictEqual(lines(f).length, 1);
  assert.doesNotThrow(() => logFile(() => path.join(dir, 'no', 'such', 'dir', 'x.log')).write('x'));
});

test('the table of remembered lines is bounded', () => {
  const f = path.join(dir, 'e.log'), L = logFile(() => f, { maxKeys: 10, windowMs: 60000 });
  for (let i = 0; i < 40; i++) L.write('unique ' + i);
  L.write('unique 39'); L.write('unique 0');
  assert.strictEqual(lines(f).length, 41, 'unique 39 is still remembered (counted), unique 0 was forgotten (written again)');
});
