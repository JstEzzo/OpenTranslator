'use strict';
// Audit 2026-12-19: Unity Localization lines have named variables and quoted
// tags; they went to the services unprotected. And a text whose language the
// adapter read from the game keeps that language.
const assert = require('assert');
const CodeProtector = require('../../../src/core/quality/codeProtector');
const { assignSourceLanguages } = require('../../../src/core/quality/scriptDetector');
const protector = new CodeProtector('unity');
let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log('  ok   ' + name); };
for (const text of ['Hi {Name}, see <link="a b">this</link>.', '{0:N2} of {n:plural:one day|{} days}', '<color=#fff>A</color> <sprite="s" index=1>']) {
  check('variables and tags are protected and come back: ' + text, () => {
    const { protectedText, tokens } = protector.protect(text, 'unity');
    assert(!/[{}<>]/.test(protectedText), protectedText);
    assert.strictEqual(protector.restore(protectedText, tokens).restoredText, text);
  });
}
check('a comparison sign is not a tag', () => {
  assert.strictEqual(protector.protect('1 < 2 and 3 > 2', 'unity').protectedText, '1 < 2 and 3 > 2');
});
check('the language the game declares wins over the guess', () => {
  const rows = [{ clean: 'Hello', sourceLanguage: 'en' }, { clean: '\u6751\u4eba', sourceLanguage: 'zh-Hant' },
    { clean: '\u306f\u3044', sourceLanguage: 'Japanese' }, { clean: 'Hello' }];
  assignSourceLanguages(rows);
  assert.deepStrictEqual(rows.map(row => row.sl), ['en', 'zh-TW', 'ja', undefined]);
});
console.log(`pass=${passed} fail=0`);
