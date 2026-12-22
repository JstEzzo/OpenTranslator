'use strict';
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ot-target-language-'));
global.ROOT = root; global.DATA_DIR = path.join(root, 'state');
global.CFG_PATH = path.join(global.DATA_DIR, 'openT.json'); global.log = () => {};
const service = require('../../../src/core/gameService');
const translator = require('../../../src/translation/translator');
const cache = require('../../../src/services/cache');
const memory = require('../../../src/core/quality/translationMemory');
const originalTranslate = translator.translateBatch;
async function settled(game) {
  const deadline = Date.now() + 5000;
  while (service.activeTranslationJobs.has(game)) {
    if (Date.now() > deadline) throw new Error('Fixture job did not settle');
    await new Promise(resolve => setImmediate(resolve));
  }
}
let pass = 0, fail = 0;
async function test(name, fn) { try { await fn(); pass++; console.log('ok ' + name); } catch (e) { fail++; console.error('FAIL ' + name + ': ' + e.message); } }
(async () => {
  await test('targetLang alias selects the same provider language before and after disk resume', async () => {
    const game = path.join(root, 'alias'); fs.mkdirSync(game);
    const file = path.join(game, 'dialogue.json');
    fs.writeFileSync(file, JSON.stringify({ text: 'A traveler arrives near the northern village.' }));
    const observed = [];
    translator.translateBatch = async (_rows, _sl, tl) => { observed.push(tl); throw new Error('Fixture provider unavailable'); };
    const started = await service.startTranslationJob(game, { sl: 'en', targetLang: 'fr', provider: 'google', allowNetworkFallback: false });
    await settled(game);
    assert.strictEqual(service.getJob(started.jobId).job.state, 'FAILED');
    require('../../../src/core/jobs/jobSystem').memoryJobs.delete(started.jobId);
    assert.strictEqual(service.resumeTranslationJob(started.jobId).ok, true);
    await settled(game);
    assert.deepStrictEqual(observed, ['fr', 'fr'], 'First execution and resumed job must select French');
    assert.strictEqual(service.getJob(started.jobId).job.targetLang, 'fr');
    assert.strictEqual(JSON.parse(fs.readFileSync(file, 'utf8')).text, 'A traveler arrives near the northern village.');
  });
  await test('explicit tl takes precedence in persisted task metadata and provider input', async () => {
    const game = path.join(root, 'precedence'); fs.mkdirSync(game);
    const file = path.join(game, 'dialogue.json');
    fs.writeFileSync(file, JSON.stringify({ text: 'An old sailor waits at the southern gate.' }));
    const observed = [];
    translator.translateBatch = async (_rows, _sl, tl) => { observed.push(tl); throw new Error('Fixture provider unavailable'); };
    const started = await service.startTranslationJob(game, { sl: 'en', tl: 'fr', targetLang: 'de', provider: 'google', allowNetworkFallback: false });
    await settled(game);
    const job = service.getJob(started.jobId).job;
    assert.deepStrictEqual(observed, ['fr']);
    assert.strictEqual(job.targetLang, 'fr', 'Task metadata must describe the language actually selected');
    assert.strictEqual(job.translationOptions.tl, 'fr');
  });
})().finally(() => {
  translator.translateBatch = originalTranslate; cache.closeDb(); if (memory.db?.open) memory.db.close();
  console.log(`pass=${pass} fail=${fail}`); process.exitCode = fail ? 1 : 0;
});
