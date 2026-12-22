'use strict';
const assert = require('assert');
const Validator = require('../../../src/core/quality/placeholderIntegrityValidator');
let pass = 0, fail = 0;
function test(name, fn) { try { fn(); pass++; console.log('ok ' + name); } catch (e) { fail++; console.error('FAIL ' + name + ': ' + e.message); } }
test('preserves each repeated named variable', () => {
  const result = Validator.validate('{player} greets {player}.', '{player} cumprimenta.');
  assert.strictEqual(result.valid, false);
  assert.deepStrictEqual(result.missingTokens, ['{player}']);
});
test('preserves the number of repeated printf arguments', () => {
  const result = Validator.validate('%1$s / %1$s', '%1$s');
  assert.strictEqual(result.valid, false); assert.deepStrictEqual(result.missingTokens, ['%1$s']);
});
test('preserves repeated RPG Maker escapes', () => {
  const result = Validator.validate('Gold: \\V[1] / \\V[1]', 'Ouro: \\V[1]');
  assert.strictEqual(result.valid, false); assert(result.missingTokens.includes('\\V[1]'));
});
test('keeps valid mixed engine tokens', () => {
  const result = Validator.validate('Hello {player}: %s <b>text</b> \\V[1]', 'Olá {player}: %s <b>texto</b> \\V[1]');
  assert.strictEqual(result.valid, true); assert.deepStrictEqual(result.missingTokens, []);
});
test('named placeholders may be reordered without losing occurrences', () => {
  const result = Validator.validate('{first} meets {second} and {first}', '{second} encontra {first} e {first}');
  assert.strictEqual(result.valid, true);
});
test('ordinary text without placeholders remains valid', () => {
  assert.strictEqual(Validator.validate('A traveler arrives.', 'Um viajante chega.').valid, true);
});
console.log(`pass=${pass} fail=${fail}`); process.exitCode = fail ? 1 : 0;
