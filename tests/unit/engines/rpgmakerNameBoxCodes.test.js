'use strict';
// Audit 2026-12-13: MV/MZ dialogue lines that start with a name box (\N<name>)
// and plugin codes with a number before the argument (\F1[picture], \F2[...])
// came back from Bing whole in Japanese: "1[picture]" travelled as text and
// the free Microsoft endpoint read "<name>" as markup. 1650 of 2430 lines of
// one game stayed pending. Synthetic strings only; no service is called.
const assert = require('node:assert/strict');
const path = require('node:path');
global.ROOT = global.ROOT || path.resolve(__dirname, '../../..');
global.log = global.log || (() => {});
const CodeProtector = require('../../../src/core/quality/codeProtector');
const { bingAngleOut, bingAngleBack } = require('../../../src/translation/translator');

let pass = 0;
const check = (name, fn) => { fn(); pass++; console.log('ok ' + name); };

check('a code with a number before its argument is protected whole', () => {
  const p = new CodeProtector();
  const source = '\\N<花子>\\F1[stand_A_BASE]\\F2[B_nobg]\\AA[2]\\C[2]本文です。\\V[3]';
  const { protectedText, tokens } = p.protect(source, 'rpgmaker');
  assert.ok(!protectedText.includes('stand_A_BASE') && !protectedText.includes('B_nobg') && !protectedText.includes('[2]'), protectedText);
  assert.ok(protectedText.includes('<花子>'), 'the speaker name stays translatable');
  assert.equal(p.restore(protectedText, tokens).restoredText, source);
});

check('text after a code is not swallowed when no bracket follows the number', () => {
  const p = new CodeProtector();
  const { protectedText } = p.protect('\\G100 ゴールド', 'rpgmaker');
  assert.ok(protectedText.includes('100'), protectedText);
});

check('angle brackets travel to Bing as 【】 and come back as <>', () => {
  const swapped = bingAngleOut('X<花子>Y');
  assert.equal(swapped, 'X【花子】Y');
  assert.equal(bingAngleBack('X<花子>Y', swapped, 'X【 Hanako 】 Y'), 'X<Hanako> Y');
  assert.equal(bingAngleOut('sem colchetes'), null);
  assert.equal(bingAngleOut('já tem 【 e <x>'), null, 'a text that already uses 【】 is sent as it is');
});

check('an answer that loses a bracket is treated as unchanged', () => {
  const swapped = bingAngleOut('<花子>こんにちは');
  assert.equal(bingAngleBack('<花子>こんにちは', swapped, 'Hanako Olá'), '<花子>こんにちは');
});

console.log(`pass=${pass} fail=0`);
