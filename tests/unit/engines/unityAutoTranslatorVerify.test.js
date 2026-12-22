'use strict';
// AutoTranslator dictionaries keep the source text as the key ("source=shown").
// After apply, verification must read the shown value, not the key, or every
// applied line is reported missing (FAILED_APPLICATION on a correct apply).
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const UnityAdapter = require('../../../src/engines/unity/unityAdapter');
const { verifyApplied } = require('../../../src/core/backup/applyVerifier');

(async () => {
  const game = fs.mkdtempSync(path.join(os.tmpdir(), 'opent-unity-at-'));
  try {
    const dir = path.join(game, 'AutoTranslator', 'Translation', 'en', 'Text');
    fs.mkdirSync(dir, { recursive: true });
    const dict = path.join(dir, 'Dialogue.txt');
    fs.writeFileSync(dict, '#set level 1\n森へ行こう=Let us go to the forest\nお茶をどうぞ\\n熱いよ=Have some tea\\nIt is hot\n', 'utf8');
    // Resize directives are UI paths and commands, never display text.
    fs.writeFileSync(path.join(dir, 'UIResizer.txt'), '/Canvas/Panel/Text=/Canvas/Panel/Text\n/Canvas/Button/Text (TMP)=ChangeFontSizeByPercentage(0.9)\n', 'utf8');

    const adapter = new UnityAdapter();
    const extracted = await adapter.extract(game, { sl: 'ja', includeManagedLiterals: false });
    assert.strictEqual(extracted.success, true, extracted.error);
    assert.ok(!extracted.texts.some(t => /resizer/i.test(t.file)), 'resizer directives must not be extracted');
    const texts = extracted.texts.filter(t => t.format === 'autotranslator');
    assert.deepStrictEqual(texts.map(t => t.clean), ['森へ行こう', 'お茶をどうぞ\\n熱いよ']);

    const wanted = { '森へ行こう': 'Vamos para a floresta', 'お茶をどうぞ\\n熱いよ': 'Tome um chá\\nEstá quente' };
    const translations = new Map(texts.map(t => [t.id, wanted[t.clean]]));
    fs.writeFileSync(dict, '#set level 1\n' + texts.map(t => `${t.clean}=${wanted[t.clean]}\n`).join(''), 'utf8');

    const ok = await verifyApplied({ adapter, targetDir: game, texts, translations,
      options: { sl: 'ja', tl: 'pt-BR', includeManagedLiterals: false } });
    assert.strictEqual(ok.verified, true, JSON.stringify(ok));
    assert.strictEqual(ok.present, 2);

    // A line left with the old value must still be caught.
    fs.writeFileSync(dict, `#set level 1\n${texts[0].clean}=${wanted[texts[0].clean]}\n${texts[1].clean}=Have some tea\\nIt is hot\n`, 'utf8');
    const bad = await verifyApplied({ adapter, targetDir: game, texts, translations,
      options: { sl: 'ja', tl: 'pt-BR', includeManagedLiterals: false } });
    assert.strictEqual(bad.verified, false);
    assert.strictEqual(bad.missing, 1);
    console.log('pass=4 fail=0');
  } finally {
    fs.rmSync(game, { recursive: true, force: true });
  }
})().catch(err => { console.error(err); process.exit(1); });
