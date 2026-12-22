'use strict';
// The checks a translated line goes through, one rule at a time: each case has
// one thing wrong and the exact answer expected, next to a correct line that
// must pass. Planted defects in these rules passed every other suite.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'ot-text-rules-'));
global.DATA_DIR = temp;
const QA = require('../../../src/core/quality/qaEngine');
const Quality = require('../../../src/core/quality/translationQuality');
const review = require('../../../src/core/quality/lineReview');
let pass = 0, fail = 0;
const check = (name, fn) => {
  try { fn(); pass++; console.log('ok ' + name); } catch (error) { fail++; console.log('FAIL ' + name + ': ' + error.message); }
};
const errors = (original, translated, options) => QA.validate(original, translated, options).qaErrors;
const has = (list, pattern) => assert.ok(list.some(item => pattern.test(item)), 'expected ' + pattern + ' in ' + JSON.stringify(list));
const A = '⟦OT_VAR_0⟧', B = '⟦OT_VAR_1⟧';

check('a correct line passes with nothing to say', () => {
  assert.deepStrictEqual(QA.validate(`Give ${A} the key`, `Dê a chave a ${A}`), { qaStatus: 'pass', qaErrors: [], qaWarnings: [] });
});
check('an empty translation is an error, an empty original is not', () => {
  has(errors('The door is locked', '  '), /Tradução vazia/);
  assert.deepStrictEqual(errors('', ''), []);
});
check('a lost marker and a swapped marker are told apart', () => {
  has(errors(`${A} and ${B}`, `${A} e`), /esperado 2, encontrado 1/);
  has(errors(`${A} here`, `${B} aqui`), /Token corrompido/);
});
check('a required code is counted, in its own form or as a marker', () => {
  const token = (id, raw) => ({ id, token: `⟦OT_VAR_${id}⟧`, type: 'VAR', raw });
  const twice = { expectedTokens: [token(0, '\\V[1]'), token(1, '\\V[1]')] };
  assert.deepStrictEqual(errors('\\V[1] of \\V[1]', '\\V[1] de \\V[1]', twice), []);
  has(errors('\\V[1] of \\V[1]', 'só \\V[1]', twice), /aparece 1 de 2/);
  has(errors('\\V[1] keys', 'chaves', { expectedTokens: [token(0, '\\V[1]')] }), /ausente/);
  has(errors('A key', 'Uma chave', { expectedTokens: ['@name'] }), /'@name'.*ausente/);
});
check('a broken character is an error only when the translation brought it', () => {
  has(errors('Hello there', 'Ol\uFFFD'), /corrupção de encoding/);
  const kept = QA.validate('Bad \uFFFD text', 'Texto \uFFFD ruim');
  assert.ok(!kept.qaErrors.some(item => /encoding/.test(item)));
  has(kept.qaWarnings, /já presente no original/);
});
check('a sentence that came back equal is a warning, a short name is not', () => {
  has(QA.validate('The old mill is closed', 'The old mill is closed').qaWarnings, /idêntico/);
  assert.strictEqual(QA.validate('Mira Vale', 'Mira Vale').qaStatus, 'pass');
});
check('a line repeated by the translator is refused, one repeated by the game is not', () => {
  assert.deepStrictEqual(Quality.inspect('Attack', 'Ataque ataque', 'pt').issues.includes('REPEATED_SHORT_LABEL'), true);
  assert.strictEqual(Quality.inspect('Key', 'Chave mestra', 'pt').valid, true);
  assert.strictEqual(Quality.inspect('Go go go', 'Vai vai vai', 'pt').valid, true);
});
check('values that are not text are refused', () => {
  assert.deepStrictEqual(Quality.inspect('Key', null, 'pt').issues, ['INVALID_TRANSLATION_TYPE']);
  assert.deepStrictEqual(Quality.inspect(undefined, 'Chave', 'pt').issues, ['INVALID_TRANSLATION_TYPE']);
});
check('a dropped sentence is refused, a complete one passes', () => {
  assert.ok(Quality.inspect('門が開いた。皆が逃げた。王は残った。', 'O portão abriu.', 'pt').issues.includes('MISSING_SENTENCE'));
  assert.strictEqual(Quality.inspect('門が開いた。皆が逃げた。', 'O portão abriu. Todos fugiram.', 'pt').valid, true);
});
check('the leading symbol the game reads is put back once', () => {
  assert.strictEqual(Quality.normalize('%target', 'alvo', 'pt'), '%alvo');
  assert.strictEqual(Quality.normalize('%target', '%alvo', 'pt'), '%alvo');
});

const texts = [
  { id: 'a', file: 'Items.json', original: 'Silver \\V[1] lantern', tokens: [{ id: 0, token: A, type: 'VAR', raw: '\\V[1]', extra: 'x' }] },
  { id: 'b', file: 'Items.json', original: 'Wooden bridge over the river' }, { id: 'c', original: '   ' }, { id: 'd', original: 'EV001' },
  { id: 'e', original: '\\n[2]The gate is open', clean: 'The gate is open' }];
check('the list keeps what was written, why a line waits, and leaves out what is not text', () => {
  assert.strictEqual(review.saveReview('empty', { texts: [{ id: 'c', original: ' ' }], translations: new Map(), tl: 'pt' }), null);
  review.saveReview('g', { texts, translations: new Map([['a', 'Lanterna \\V[1] de prata']]), reasons: new Map([['b', 'motivo']]), dismissed: new Set(['a', 'd']), sl: 'en', tl: 'pt-BR' });
  const { rows } = review.loadReview('g');
  assert.deepStrictEqual(rows, [
    { id: 'a', file: 'Items.json', source: 'Silver \\V[1] lantern', translated: 'Lanterna \\V[1] de prata', tokens: [{ id: 0, token: A, type: 'VAR', raw: '\\V[1]' }] },
    { id: 'b', file: 'Items.json', source: 'Wooden bridge over the river', translated: null, reason: 'motivo' },
    { id: 'e', file: '', source: 'The gate is open', translated: null, reason: 'sem tradução', original: '\\n[2]The gate is open' }]);
});
check('the last lines are reused only for the same language', () => {
  assert.strictEqual(review.previousLines('g', 'pt_br').size, 3);
  assert.strictEqual(review.previousLines('g', 'es'), null);
  assert.strictEqual(review.previousLines('none', 'pt-BR'), null);
});
check('a correction is refused with its own reason', () => {
  const correct = (id, source, translated, game = 'g') => review.correct(game, { id, source, translated });
  assert.strictEqual(correct('a', texts[0].original, 'x', 'none').code, 'NO_REVIEW');
  assert.strictEqual(correct('a', 'another text', 'x').code, 'LINE_NOT_FOUND');
  assert.ok(correct('a', texts[0].original, 'Lanterna de prata').issues.includes('GAME_CODES_CHANGED'));
  review.saveReview('ja', { texts: [{ id: 'j', original: '古い橋を渡る' }], translations: new Map(), sl: 'ja', tl: 'pt-BR' });
  assert.deepStrictEqual(correct('j', '古い橋を渡る', '古い橋をわたる', 'ja').issues, ['STILL_SOURCE_LANGUAGE']);
  assert.strictEqual(correct('j', '古い橋を渡る', 'Atravessar a ponte velha', 'ja').ok, true);
  assert.deepStrictEqual(correct('b', texts[1].original, 'Ponte de madeira sobre o rio'), { ok: true, lines: 1 });
});

fs.rmSync(temp, { recursive: true, force: true });
console.log(`pass=${pass} fail=${fail}`);
process.exitCode = fail ? 1 : 0;
