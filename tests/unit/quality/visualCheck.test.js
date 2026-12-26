'use strict';
// The visual check said PASS for everything without looking at anything.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const { check } = require('../../../src/core/quality/visualQAEngine');
const Runtime = require('../../../src/engines/rpgmaker/runtimeLayer');

let pass = 0, fail = 0;
async function it(name, fn) {
  try { await fn(); pass++; console.log('ok ' + name); } catch (error) { fail++; console.log('FAIL ' + name + ' ' + error.stack); }
}
const good = { translated: true, review: { available: true, pending: 0, tl: 'pt-BR' }, leftovers: async () => ({ ok: true, total: 0 }), screen: { checked: 40, issues: [] } };

(async () => {
  await it('a game nobody looked at is not approved', async () => {
    const report = await check('x');
    assert.equal(report.status, 'NOT_CHECKED');
    assert.ok(Object.values(report.checks).every(item => item.status === 'NOT_CHECKED' && item.reason));
  });
  await it('one part that was not checked is enough to withhold the approval', async () => {
    const english = { ...good.review, sl: 'en' }, letters = async () => ({ ok: true, total: 0, check: 'extracted' });
    for (const sl of ['en', 'auto', undefined]) assert.equal((await check('x', { ...good, review: { ...english, sl }, leftovers: letters })).checks.leftovers.reason, 'ONLY_ASIAN_LETTERS');
    assert.equal((await check('x', { ...good, review: { ...english, sl: 'ja' }, leftovers: letters })).status, 'PASS');
    assert.equal((await check('x', good)).status, 'PASS');
    assert.equal((await check('x', { ...good, screen: false })).checks.fit.reason, 'OPEN_THE_GAME');
    for (const missing of [{ screen: false }, { screen: null }, { review: null }, { translated: false }, { leftovers: async () => ({ ok: false }) },
      { review: { ...good.review, tl: 'ja' } }]) assert.equal((await check('x', { ...good, ...missing })).status, 'NOT_CHECKED', JSON.stringify(missing));
  });
  await it('each defect asks for attention', async () => {
    for (const wrong of [{ changed: ['a'] }, { review: { ...good.review, pending: 2 } }, { leftovers: async () => ({ ok: true, total: 1 }) },
      { screen: { checked: 3, issues: [{ kind: 'cut', text: 'a', percent: 0 }] } }]) assert.equal((await check('x', { ...good, ...wrong })).status, 'ATTENTION', JSON.stringify(wrong));
  });
  await it('the plugin records what was squeezed or cut, and the check reads it', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'opent-visual-'));
    try {
      class Window_Base { convertEscapeCharacters(text) { return text; } }
      class Bitmap { measureTextWidth(text) { return text.length * 10; } drawText() {} }
      const timers = [], window = { addEventListener() {} };
      vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../../../resources/templates/OpenTranslatorRuntime.js'), 'utf8'), {
        Window_Base, Bitmap, window, require, process: { mainModule: { filename: path.join(root, 'index.html') } }, setInterval: fn => timers.push(fn) });
      assert.equal(Runtime.screenReport(root), null);
      const bitmap = new Bitmap();
      bitmap.drawText('Continuar', 0, 0, 200);
      bitmap.drawText('Configurações', 0, 0, 65);
      bitmap.drawText('Configurações', 0, 0, 65);
      bitmap.drawText('Ouro 125', 0, 0, 5);
      window.OpenTranslatorScreen.checked('Uma descrição enorme', 'cut', 0);
      timers.forEach(fn => fn());
      const screen = Runtime.screenReport(root);
      assert.deepEqual(screen, { checked: 3, issues: [{ kind: 'squeezed', text: 'Configurações', percent: 50 }, { kind: 'cut', text: 'Uma descrição enorme', percent: 0 }] });
      const { fit } = (await check(root, { ...good, screen })).checks;
      assert.deepEqual([fit.status, fit.measured, fit.cut, fit.squeezed], ['ATTENTION', 3, 1, 1]);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  console.log(`pass=${pass} fail=${fail}`);
  process.exitCode = fail ? 1 : 0;
})();
