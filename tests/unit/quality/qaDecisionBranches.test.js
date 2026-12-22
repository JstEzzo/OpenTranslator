'use strict';
const assert = require('assert');
let QA = require('../../../src/core/quality/qaEngine');
if (process.env.OT_QA_MUTATION) {
  const fs = require('fs'), Module = require('module');
  const filename = require.resolve('../../../src/core/quality/qaEngine');
  const source = fs.readFileSync(filename, 'utf8');
  const forced = process.env.OT_QA_MUTATION === 'force-pass' ? 'pass' : 'fail';
  const changed = source.replace('return { qaStatus, qaErrors, qaWarnings };', `return { qaStatus: '${forced}', qaErrors, qaWarnings };`);
  assert.notStrictEqual(changed, source);
  const injected = new Module(filename, module); injected.filename = filename; injected.paths = module.paths;
  injected._compile(changed, filename); QA = injected.exports;
}
let pass = 0, fail = 0;
function test(name, fn) { try { fn(); pass++; console.log('ok ' + name); } catch (e) { fail++; console.error('FAIL ' + name + ': ' + e.message); } }
const cases = [
  ['empty translation', 'Hello traveler', '', {}, 'fail'],
  ['lost protected token', 'Hello ⟦OT_VAR_0⟧', 'Olá', {}, 'fail'],
  ['changed protected token', 'Hello ⟦OT_VAR_0⟧', 'Olá ⟦OT_VAR_1⟧', {}, 'fail'],
  ['lost required raw escape', 'Value', 'Valor', {expectedTokens:[{token:'⟦OT_VAR_0⟧',raw:'\\V[1]'}]}, 'fail'],
  ['preserved required raw escape', 'Value \\V[1]', 'Valor \\V[1]', {expectedTokens:[{token:'⟦OT_VAR_0⟧',raw:'\\V[1]'}]}, 'pass'],
  ['introduced reversed braces', 'Hello traveler', 'Olá }{', {}, 'fail'],
  ['inherited unbalanced braces', 'Hello {', 'Olá {', {}, 'warn'],
  ['unbalanced brackets', 'Hello traveler', 'Olá [', {}, 'warn'],
  ['modified URL', 'Help https://example.test/help', 'Ajuda', {}, 'warn'],
  ['missing numeric value', 'Gold: 100', 'Ouro', {}, 'warn'],
  ['introduced encoding replacement', 'Hello traveler', 'Olá �', {}, 'fail'],
  ['inherited encoding replacement', 'Old �', 'Antigo �', {}, 'warn'],
  ['excessive output length', 'Short text', 'Uma frase traduzida com uma extensão completamente diferente da origem.', {}, 'warn'],
];
for (const [name,original,translated,options,expected] of cases) {
  test(name, () => assert.strictEqual(QA.validate(original, translated, options).qaStatus, expected));
}
for (const [name,metrics,expected] of [
  ['critical coverage',{totalTexts:10,coveredTexts:2,pendingTexts:8,appliedCount:2},'FAILED_COVERAGE'],
  ['partial coverage',{totalTexts:10,coveredTexts:9,pendingTexts:1,appliedCount:9},'PARTIAL_COVERAGE'],
  ['zero writes despite available output',{totalTexts:10,coveredTexts:10,pendingTexts:0,appliedCount:0},'FAILED_COVERAGE'],
  ['complete written session',{totalTexts:10,coveredTexts:10,pendingTexts:0,appliedCount:10},'COMPLETED_COVERAGE'],
]) test(name, () => assert.strictEqual(QA.validateSession(metrics).status, expected));
console.log(`pass=${pass} fail=${fail}`); process.exitCode = fail ? 1 : 0;
