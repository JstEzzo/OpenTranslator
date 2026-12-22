'use strict';
// Audit 2026-12-06: Google returned protection markers slightly changed in
// 48 of 205 texts of a real job, and every one was rejected. Like XUnity
// AutoTranslator, a distorted marker that matches exactly one place is put
// back; an ambiguous or missing one still fails. Synthetic strings only.
const assert = require('assert');
const CodeProtector = require('../../../src/core/quality/codeProtector');

let pass = 0, fail = 0;
function check(name, fn) {
  try { fn(); pass++; console.log('ok ' + name); } catch (error) { fail++; console.log('FAIL ' + name + ' ' + error.message); }
}
const B = String.fromCharCode(92);
const source = B + 'C[2]Ghost' + B + 'C[0] appeared!';
const { tokens } = new CodeProtector().protect(source, 'rpgmaker');
const [a, b] = tokens.map(t => t.token.slice(1, -1));
const restore = text => new CodeProtector().restore(text, tokens);

check('exact markers are restored as before', () => {
  const r = restore(tokens[0].token + 'Fantasma' + tokens[1].token + ' apareceu!');
  assert.strictEqual(r.valid, true);
  assert.strictEqual(r.restoredText, B + 'C[2]Fantasma' + B + 'C[0] apareceu!');
});
check('spaces inside, other brackets and lower case are healed', () => {
  const r = restore('⟦ ' + a + ' ⟧Fantasma[' + b.toLowerCase() + '] apareceu!');
  assert.strictEqual(r.valid, true, r.missingTokens.join());
  assert.strictEqual(r.restoredText, B + 'C[2]Fantasma' + B + 'C[0] apareceu!');
});
check('underscores turned into spaces are healed without eating the text around', () => {
  const r = restore(a.replace(/_/g, ' ') + ' Fantasma ' + b + ' apareceu!');
  assert.strictEqual(r.valid, true);
  assert.strictEqual(r.restoredText, B + 'C[2] Fantasma ' + B + 'C[0] apareceu!');
});
check('a marker number is not matched inside a longer number', () => {
  const r = restore('⟦' + a + '0⟧Fantasma⟦' + b + '⟧ apareceu!');
  assert.strictEqual(r.valid, false);
});
check('a missing marker still fails', () => {
  assert.strictEqual(restore('Fantasma apareceu!').valid, false);
});
check('a distorted marker found twice is ambiguous and fails', () => {
  assert.strictEqual(restore('[' + a + '] Fantasma [' + a + '] ' + tokens[1].token).valid, false);
});
console.log(`pass=${pass} fail=${fail}`);
process.exitCode = fail ? 1 : 0;
