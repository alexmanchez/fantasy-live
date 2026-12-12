'use strict';
// mathutil.js: the one copy of erf / Phi / rng / hash / cholesky the models share (FT-17).
const test = require('node:test');
const assert = require('node:assert');
const U = require('../mathutil');

test('erf and Phi match known values', () => {
  assert.ok(Math.abs(U.erf(0)) < 1e-9); assert.ok(Math.abs(U.erf(1) - 0.8427007929) < 2e-7); assert.ok(Math.abs(U.erf(-1) + 0.8427007929) < 2e-7);
  assert.ok(Math.abs(U.Phi(0) - 0.5) < 1e-9); assert.ok(Math.abs(U.Phi(1.96) - 0.9750021) < 2e-7); assert.ok(Math.abs(U.Phi(-1.6448536) - 0.05) < 2e-7);
});

test('rng is seeded (same seed, same numbers, all in [0, 1)) and hash is stable', () => {
  const a = U.rng(U.hash('x')), b = U.rng(U.hash('x')), c = U.rng(U.hash('y'));
  const A = Array.from({ length: 50 }, a), B = Array.from({ length: 50 }, b), C = Array.from({ length: 50 }, c);
  assert.deepStrictEqual(A, B); assert.notDeepStrictEqual(A, C); assert.ok(A.every(x => x >= 0 && x < 1));
  assert.strictEqual(U.hash(''), 2166136261); assert.strictEqual(U.hash('a'), 0xe40c292c);
});

test('cholesky: L Lᵀ = A for a correlation matrix, null when A is not positive definite', () => {
  const A = [[1, 0.7, 0.3], [0.7, 1, 0.35], [0.3, 0.35, 1]], L = U.cholesky(A);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) assert.ok(Math.abs(L[i].reduce((s, x, k) => s + x * L[j][k], 0) - A[i][j]) < 1e-12);
  assert.strictEqual(U.cholesky([[1, 1.2], [1.2, 1]]), null);
});
