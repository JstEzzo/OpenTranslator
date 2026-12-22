'use strict';
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), vm = require('vm');
const classifierPath = require.resolve('../../../src/core/quality/displayTextClassifier');
// Revert-to-verify uses a captured baseline in a separate process, without touching working files.
if (process.env.OT_CLASSIFIER_BASELINE) {
  const sandbox = { module: { exports: {} } };
  vm.runInNewContext(fs.readFileSync(process.env.OT_CLASSIFIER_BASELINE, 'utf8'), sandbox);
  require.cache[classifierPath] = { id: classifierPath, filename: classifierPath, loaded: true, exports: sandbox.module.exports };
}
const { classifyDisplayText } = require(classifierPath);
const Classifier = require('../../../src/core/quality/textClassifier');
const Generic = require('../../../src/engines/generic/genericAdapter');
const labels = ['こんにちは', '继续游戏', '게임시작', 'เริ่มเกม', 'متابعة', 'Продолжить', 'Opções', 'Configuración'];
let pass = 0, fail = 0;
async function test(name, fn) { try { await fn(); pass++; console.log('ok ' + name); } catch (e) { fail++; console.error('FAIL ' + name + ': ' + e.message); } }
(async () => {
  for (const [index, label] of labels.entries()) {
    await test('unspaced Unicode label ' + index + ' is available for translation', () => {
      assert.strictEqual(classifyDisplayText(label).display, true, 'A non-ASCII label is not evidence of code');
      assert.strictEqual(Classifier.classify(label, { engine: 'generic', key: 'label' }).translatable, true);
    });
  }
  for (const value of ['res://scene.json', '_private_field', 'return', 'console.log(42)']) {
    await test('technical value remains excluded: ' + value, () => {
      assert.strictEqual(Classifier.classify(value, { engine: 'generic', key: 'label' }).translatable, false);
    });
  }
  await test('technical field context still excludes non-Latin identifiers', () => {
    assert.strictEqual(Classifier.classify('内部変数', { engine: 'generic', key: 'variable' }).translatable, false);
  });
  await test('real generic JSON extraction retains all Unicode labels without changing its source', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ot-unicode-labels-'));
    const file = path.join(root, 'labels.json');
    fs.writeFileSync(file, JSON.stringify({ labels, variable: '内部変数' }));
    const before = fs.readFileSync(file);
    const result = await new Generic().extract(root);
    assert.strictEqual(result.success, true);
    assert.deepStrictEqual(result.texts.map(row => row.original), labels);
    assert(fs.readFileSync(file).equals(before), 'Extraction must be read-only');
  });
})().finally(() => { console.log(`pass=${pass} fail=${fail}`); process.exitCode = fail ? 1 : 0; });
