'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ot-recovery-evidence-'));
const BackupManager = require('../../../src/core/backup/backupManager');
const source = fs.readFileSync(path.resolve(__dirname, '../../../src/core/gameService.js'), 'utf8');
function service(adapterResult) {
  const mocks = {
    './detection/strategyPlanner': {}, './backup/transactionJournal': {},
    './detection/engineDetector': { detect: async () => ({ engine: 'fixture' }) },
    './detection/engineRegistry': { resolveAdapter: () => ({ rollback: async () => adapterResult }) },
    './translationPipeline': class {}, './jobs/jobSystem': {}, './running/ownedProcessRegistry': {},
    './backup/gameMutationLock': require('../../../src/core/backup/gameMutationLock'),
    './backup/backupManager': BackupManager, './backup/writtenRecord': require('../../../src/core/backup/writtenRecord'), './jobs/selfTest': {}, './jobs/diagnosticBundle': {}, './quality/translationMemory': {},
  };
  const context = { module: { exports: {} }, require: name => {
    if (name === 'fs') return fs;
    if (name === 'path') return path;
    if (name === 'child_process') return {};
    if (!(name in mocks)) throw new Error('Unexpected dependency: ' + name);
    return mocks[name];
  } };
  vm.runInNewContext(source, context);
  return context.module.exports;
}
let pass = 0, fail = 0;
async function test(name, fn) {
  try { await fn(); pass++; console.log('ok ' + name); }
  catch (error) { fail++; console.error('FAIL ' + name + ': ' + error.message); }
}
(async () => {
  for (const flag of ['verified', 'isPerfectRestore', 'clean', 'restored']) {
    await test('explicit ' + flag + '=false cannot become a clean restoration', async () => {
      const adapterResult = { success: true, [flag]: false, restoredFiles: ['dialogue.json'] };
      const result = await service(adapterResult).rollback(root);
      assert.strictEqual(result.ok, false, 'An explicit integrity failure must reach the caller');
      assert.strictEqual(result.clean, false);
      assert.strictEqual(result.restored, false);
      assert.strictEqual(result.status, 'ROLLBACK_UNCONFIRMED');
      assert.strictEqual(result.adapterResult, adapterResult, 'Keep the actual evidence for diagnosis');
    });
  }
  await test('verified perfect restoration remains successful', async () => {
    const result = await service({ success: true, verified: true, isPerfectRestore: true }).rollback(root);
    assert.strictEqual(result.ok, true); assert.strictEqual(result.clean, true);
  });
  await test('explicit adapter failure remains failed', async () => {
    const result = await service({ success: false, verified: true }).rollback(root);
    assert.strictEqual(result.ok, false); assert.strictEqual(result.status, 'ROLLBACK_FAILED');
  });
})().finally(() => { console.log(`pass=${pass} fail=${fail}`); process.exitCode = fail ? 1 : 0; });
