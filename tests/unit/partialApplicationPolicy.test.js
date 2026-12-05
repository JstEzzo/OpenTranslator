'use strict';
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'ot-partial-policy-'));
global.ROOT = temp; global.DATA_DIR = path.join(temp, 'state');
global.CFG_PATH = path.join(global.DATA_DIR, 'openT.json'); global.log = () => {};
let Pipeline = require('../../src/core/translationPipeline');
if (process.env.OT_PARTIAL_POLICY_MUTATION) {
  const Module = require('module');
  const filename = require.resolve('../../src/core/translationPipeline');
  const source = fs.readFileSync(filename, 'utf8');
  const mutated = process.env.OT_PARTIAL_POLICY_MUTATION === 'default-allows-partial'
    ? source.replace('options.allowPartial !== true && remainingBeforeApply > 0', 'options.allowPartial === false && remainingBeforeApply > 0')
    : source.replace('if (options.allowPartial !== true && remainingPending.length > 0) {', 'if (options.allowPartial !== true && remainingPending.length > 0) { await adapter.apply(targetDir, texts, translations, options);');
  assert.notStrictEqual(mutated, source, 'The requested mutation must actually alter the tested module');
  const injected = new Module(filename, module);
  injected.filename = filename; injected.paths = module.paths; injected._compile(mutated, filename);
  Pipeline = injected.exports;
}
const translator = require('../../src/translation/translator');
const memory = require('../../src/core/translationMemory');
const cache = require('../../src/services/cache');
const originalTranslate = translator.translateBatch;
let pass = 0, fail = 0;
async function test(name, fn) { try { await fn(); pass++; console.log('ok ' + name); } catch (e) { fail++; console.error('FAIL ' + name + ': ' + e.message); } }
const source = { first: 'A traveler has arrived at the village entrance.', second: 'There is an old tower deep inside the forest.' };
async function runCase(name, allowPartial, rateLimited = false) {
  const game = path.join(temp, name); fs.mkdirSync(game);
  const file = path.join(game, 'dialogue.json'); fs.writeFileSync(file, JSON.stringify(source));
  const before = fs.readFileSync(file);
  translator.translateBatch = async texts => {
    const first = texts.find(t => t.original === source.first);
    return Object.assign(new Map(first ? [[first.id, 'O viajante chegou à entrada da aldeia.']] : []), { rateLimited });
  };
  const adapter = require('../../src/core/engineRegistry').get('generic');
  const originalApply = adapter.apply; let applyCalls = 0;
  adapter.apply = async (...args) => { applyCalls++; return originalApply.apply(adapter, args); };
  let result;
  try {
    result = await new Pipeline().run(game, {
      sl: 'en', tl: 'pt', engine: 'google', allowPartial,
      allowNetworkFallback: false, allowProviderFallback: false, sessionId: name,
    });
  } finally { adapter.apply = originalApply; }
  if (process.env.OT_TEST_DIAGNOSTICS === '1') console.error(JSON.stringify({ name, result }));
  return { result, file, before, game, applyCalls };
}
(async () => {
  await test('normal mode keeps the file unchanged when a provider leaves pending text without rate limit', async () => {
    const { result, file, before } = await runCase('normal', false);
    assert(fs.readFileSync(file).equals(before), 'Normal mode must not write a partial translation');
    assert.strictEqual(result.appliedCount, 0); assert.strictEqual(result.pending, 1);
    assert.strictEqual(result.partialAvailable, true);
  });
  await test('explicit partial mode applies approved text and preserves pending source', async () => {
    const { result, file } = await runCase('partial', true);
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.strictEqual(data.first, 'O viajante chegou à entrada da aldeia.');
    assert.strictEqual(data.second, source.second); assert.strictEqual(result.pending, 1);
    assert.strictEqual(result.certificate.verification.missing, 0);
  });
  await test('omitting partial consent keeps the source unchanged', async () => {
    const { result, file, before, applyCalls } = await runCase('default', undefined);
    assert.strictEqual(applyCalls, 0, 'Default policy must never invoke the writer for incomplete translations');
    assert(fs.readFileSync(file).equals(before)); assert.strictEqual(result.appliedCount, 0);
  });
  await test('rate-limited normal mode returns before invoking the writer', async () => {
    const { result, file, before, applyCalls } = await runCase('rate', false, true);
    assert.strictEqual(result.status, 'INCOMPLETE_RATE_LIMITED');
    assert.strictEqual(applyCalls, 0, 'Reporting rate limit is insufficient if a write already occurred');
    assert(fs.readFileSync(file).equals(before)); assert.strictEqual(result.appliedCount, 0);
  });
})().finally(() => {
  translator.translateBatch = originalTranslate; cache.closeDb(); if (memory.db?.open) memory.db.close();
  console.log(`pass=${pass} fail=${fail}`); process.exitCode = fail ? 1 : 0;
});
