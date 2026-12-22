'use strict';
const assert = require('assert');
const Validator = require('../../../src/core/quality/placeholderIntegrityValidator');
let pass = 0, fail = 0;
function test(name, fn) { try { fn(); pass++; console.log('ok ' + name); } catch (e) { fail++; console.error('FAIL ' + name + ': ' + e.message); } }
const invalid = [null, undefined, 17, true, [], {}];
for (const [index, value] of invalid.entries()) {
  test('rejects non-text source ' + index, () => {
    assert.strictEqual(Validator.validate(value, 'Uma frase traduzida.').valid, false);
  });
  test('rejects non-text translation ' + index, () => {
    assert.strictEqual(Validator.validate('A sentence without variables.', value).valid, false);
  });
}
test('accepts structurally valid ordinary text', () => {
  assert.strictEqual(Validator.validate('Hello {player}', 'Olá {player}').valid, true);
});
test('empty strings are structurally valid when both sides are empty', () => {
  assert.strictEqual(Validator.validate('', '').valid, true);
});
console.log(`pass=${pass} fail=${fail}`); process.exitCode = fail ? 1 : 0;
