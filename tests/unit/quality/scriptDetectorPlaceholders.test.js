'use strict';
// Audit 2026-12-13: a Godot game wrote character names in Japanese inside
// English lines ("{<name>}'s Room"). Any kana made the line "Japanese", so a
// correct translation that kept the placeholder was refused as "still in the
// source language". Scripts are judged on the text outside placeholders.
const assert = require('node:assert/strict');
const { isTranslated } = require('../../../src/core/quality/scriptDetector');
let passes = 0, failures = 0;
function check(name, fn) {
  try { fn(); passes++; console.log('  ok   ' + name); }
  catch (error) { failures++; console.log('  FAIL ' + name + '\n       ' + (error.stack || error.message)); }
}
check('a translation that keeps a Japanese placeholder is covered', () => {
  for (const [source, answer] of [["{ミナ}'s Room", 'Quarto de {ミナ}'], ['Talk to {ミナ:luck} ⟦OT_GODOT_BBCODE_0⟧now', 'Fale com {ミナ:luck} ⟦OT_GODOT_BBCODE_0⟧agora'],
    ['Open <名前> menu', 'Abrir menu <名前>'], ['Use [アイテム] here', 'Use [アイテム] aqui']]) {
    assert.equal(isTranslated(source, answer, { targetLang: 'pt' }).covered, true, source);
  }
});
check('Japanese outside placeholders still counts as untranslated', () => {
  assert.equal(isTranslated('こんにちは', 'こんにちは', { targetLang: 'pt' }).covered, false);
  assert.equal(isTranslated('ミナの部屋', 'Quarto da ミナ', { targetLang: 'pt' }).covered, false);
  assert.equal(isTranslated('{ミナ}', '{ミナ}', { targetLang: 'pt' }).covered, false);
});
check('a face or a name in another script does not make an English line Japanese', () => {
  for (const [source, answer, covered] of [
    ['Is this our lucky day...?(*ﾟーﾟ)', 'Este é o nosso dia de sorte...?(*ﾟーﾟ)', true],
    ["Let's go and find NPC君 today.", 'Vamos procurar o NPC君 hoje.', true],
    ['We all came here (´ω`)', 'Todos nós viemos aqui (´ω`)', true],
    ['Is this our lucky day...?(*ﾟーﾟ)', 'Is this our lucky day...?(*ﾟーﾟ)', false],
    ["Let's go and find NPC君 today.", '今日はNPC君を探しに行こう。', false],
    ['HP を回復する', 'HP を回復', false],
  ]) assert.equal(isTranslated(source, answer, { targetLang: 'pt' }).covered, covered, source + ' -> ' + answer);
});
check('Japanese punctuation kept in a Portuguese line is not Japanese', () => {
  for (const answer of ['Até amanhã・・・', '「Bom dia」', 'Bom～dia'])
    assert.equal(isTranslated('また明日・・・', answer, { targetLang: 'pt' }).covered, true, answer);
  assert.equal(isTranslated('また明日・・・', 'また・・・', { targetLang: 'pt' }).covered, false);
});
console.log(`pass=${passes} fail=${failures}`);
process.exitCode = failures ? 1 : 0;
