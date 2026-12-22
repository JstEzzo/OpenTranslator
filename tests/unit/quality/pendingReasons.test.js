'use strict';
// Audit 2026-12-14: a job said only "1,124 pending". Each pending text now
// has one reason in the result: the check that refused it, or why the
// coverage audit counts it as not translated.
const assert = require('assert'), path = require('path');
global.ROOT = path.resolve(__dirname, '../../..');
global.log = () => {};
const { summarizePendingReasons } = require('../../../src/core/translationPipeline');

let pass = 0, fail = 0;
function check(name, fn) { try { fn(); pass++; console.log('  ok   ' + name); } catch (e) { fail++; console.log('  FAIL ' + name + '\n       ' + e.message); } }

check('each pending text gets one reason, counted by kind', () => {
  const coverage = { uncoveredIds: ['a', 'b', 'c', 'd'], uncoveredReasons: {
    a: 'sem tradução', b: 'tradução ainda em japanese (origem japanese)',
    c: 'recusado pela checagem: MISSING_SENTENCE, REPEATED_SENTENCE', d: 'os serviços devolveram igual ao original' } };
  const firstRejections = new Map([['a', ['MISSING_GAME_CODE']]]);
  const texts = new Map(['a', 'b', 'c', 'd'].map(id => [id, { id, file: 'Map001.json' }]));
  const summary = summarizePendingReasons(coverage, firstRejections, texts);
  assert.strictEqual(summary.total, 4);
  assert.deepStrictEqual(summary.byReason, {
    'recusado pela checagem: MISSING_GAME_CODE': 1,
    'tradução ainda em idioma de origem': 1,
    'recusado pela checagem: MISSING_SENTENCE': 1,
    'os serviços devolveram igual ao original': 1,
  });
  assert.deepStrictEqual(summary.items[0], { id: 'a', file: 'Map001.json', reason: 'recusado pela checagem: MISSING_GAME_CODE' });
});

check('nothing pending, nothing to report', () => {
  assert.deepStrictEqual(summarizePendingReasons({ uncoveredIds: [], uncoveredReasons: {} }, new Map(), new Map()),
    { total: 0, byReason: {}, items: [] });
});

console.log(`pass=${pass} fail=${fail}`);
process.exitCode = fail ? 1 : 0;
