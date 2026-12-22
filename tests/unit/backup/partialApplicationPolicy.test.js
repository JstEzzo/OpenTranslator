'use strict';
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'ot-partial-policy-'));
global.ROOT = temp; global.DATA_DIR = path.join(temp, 'state');
global.CFG_PATH = path.join(global.DATA_DIR, 'openT.json'); global.log = () => {};
let Pipeline = require('../../../src/core/translationPipeline');
if (process.env.OT_PARTIAL_POLICY_MUTATION) {
  const Module = require('module');
  const filename = require.resolve('../../../src/core/translationPipeline');
  const source = fs.readFileSync(filename, 'utf8');
  const mutated = process.env.OT_PARTIAL_POLICY_MUTATION === 'default-allows-partial'
    ? source.replace('options.allowPartial !== true && remainingBeforeApply > 0', 'options.allowPartial === false && remainingBeforeApply > 0')
    : source.replace('if (options.allowPartial !== true && remainingPending.length > 0) {', 'if (options.allowPartial !== true && remainingPending.length > 0) { await adapter.apply(targetDir, texts, translations, options);');
  assert.notStrictEqual(mutated, source, 'The requested mutation must actually alter the tested module');
  const injected = new Module(filename, module);
  injected.filename = filename; injected.paths = module.paths; injected._compile(mutated, filename);
  Pipeline = injected.exports;
}
const translator = require('../../../src/translation/translator');
const memory = require('../../../src/core/quality/translationMemory');
const cache = require('../../../src/services/cache');
const originalTranslate = translator.translateBatch;
let pass = 0, fail = 0;
async function test(name, fn) { try { await fn(); pass++; console.log('ok ' + name); } catch (e) { fail++; console.error('FAIL ' + name + ': ' + e.message); } }
const source = { first: 'A traveler has arrived at the village entrance.', second: 'There is an old tower deep inside the forest.' };
async function runCase(name, allowPartial, rateLimited = false, rejectSecond = false) {
  const game = path.join(temp, name); fs.mkdirSync(game);
  const file = path.join(game, 'dialogue.json'); fs.writeFileSync(file, JSON.stringify(source));
  const before = fs.readFileSync(file);
  let calls = 0;
  translator.translateBatch = async texts => {
    calls++;
    const first = texts.find(t => t.original === source.first);
    const second = rejectSecond && calls === 1 ? texts.find(t => t.original === source.second) : null;
    // Audit 2026-12-09: a response that drops a sentence is rejected by QA (MISSING_SENTENCE).
    return Object.assign(new Map(first ? [[first.id, 'O viajante chegou à entrada da aldeia.']] : []), { rateLimited,
      rejectedTranslations: second ? [{ id: second.id, issues: ['MISSING_SENTENCE'] }] : [] });
  };
  const adapter = require('../../../src/core/detection/engineRegistry').get('generic');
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
  // Audit 2026-12-09: 39 of 4023 lines rejected as MISSING_SENTENCE made a
  // --allow-partial job apply nothing at all.
  await test('partial mode applies approved text when QA rejects another line (MISSING_SENTENCE)', async () => {
    const { result, file } = await runCase('qa-partial', true, false, true);
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.notStrictEqual(result.status, 'FAILED_QA', JSON.stringify(result.error));
    assert.strictEqual(data.first, 'O viajante chegou à entrada da aldeia.');
    assert.strictEqual(data.second, source.second); assert.strictEqual(result.pending, 1);
  });
  await test('normal mode still writes nothing when QA rejects a line', async () => {
    const { result, file, before, applyCalls } = await runCase('qa-normal', false, false, true);
    assert.strictEqual(applyCalls, 0); assert(fs.readFileSync(file).equals(before));
    assert.strictEqual(result.appliedCount, 0);
  });
  // Audit 2026-12-09: a response still in the source script (kana/kanji left
  // behind) was written to the game while counted as pending, so appliedCount
  // exceeded coveredTexts and the job ended FAILED_QA after writing.
  // The second run serves both lines from the translation cache (the case of a
  // real game): dropping the cached one must not make translatedNow negative.
  for (const run of ['still-source', 'still-source-cached']) await test('partial mode keeps a response still in the source language out of the game (' + run + ')', async () => {
    const game = path.join(temp, run); fs.mkdirSync(game);
    const ja = { first: '村の入口に旅人が着いた。', second: '森の奥に古い塔がある。' };
    const file = path.join(game, 'dialogue.json'); fs.writeFileSync(file, JSON.stringify(ja));
    translator.translateBatch = async texts => new Map(texts.map(t => [t.id,
      t.original === ja.first ? 'Um viajante chegou à entrada da aldeia.' : 'Há uma torre velha no 森の奥.']));
    const result = await new Pipeline().run(game, { sl: 'ja', tl: 'pt', engine: 'google', allowPartial: true,
      allowNetworkFallback: false, allowProviderFallback: false, sessionId: run });
    if (run.endsWith('cached')) assert.ok(result.certificate.cacheHits >= 1 || result.certificate.alreadyTranslated >= 1, 'second run uses the cache');
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.strictEqual(data.first, 'Um viajante chegou à entrada da aldeia.');
    assert.strictEqual(data.second, ja.second, 'half-translated line is not written');
    assert.notStrictEqual(result.status, 'FAILED_QA', JSON.stringify(result.error));
    assert.strictEqual(result.pending, 1);
  });
})().finally(() => {
  translator.translateBatch = originalTranslate; cache.closeDb(); if (memory.db?.open) memory.db.close();
  console.log(`pass=${pass} fail=${fail}`); process.exitCode = fail ? 1 : 0;
});
