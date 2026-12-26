'use strict';
// Audit 2026-12-21: correcting one line in the app. Synthetic game, mock
// translations, no network.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'opent-line-review-'));
global.ROOT = path.resolve(__dirname, '../../..');
global.DATA_DIR = path.join(temp, 'state');
fs.mkdirSync(global.DATA_DIR, { recursive: true });
const logs = [];
global.log = (level, message) => logs.push(level + ' ' + message);

const translator = require('../../../src/translation/translator');
let asked = 0;
translator.translateBatch = async () => { asked++; return new Map(); };
const gameService = require('../../../src/core/gameService');

const game = path.join(temp, 'game');
fs.mkdirSync(path.join(game, 'data'), { recursive: true });
fs.mkdirSync(path.join(game, 'js', 'plugins'), { recursive: true });
fs.writeFileSync(path.join(game, 'data', 'System.json'), JSON.stringify({ gameTitle: 'A traveler arrives at the village.', terms: { messages: {} } }));
const LANTERN = 'Silver lantern of \\V[1] old mills';
fs.writeFileSync(path.join(game, 'data', 'Items.json'), JSON.stringify([null, { id: 1, name: LANTERN, description: '' }, { id: 2, name: LANTERN, description: '' }, { id: 3, name: 'Wooden bridge over the river', description: '' }]));
fs.writeFileSync(path.join(game, 'js', 'plugins.js'), 'var $plugins =\n[]\n;\n');
fs.writeFileSync(path.join(game, 'js', 'rmmz_core.js'), '// synthetic');
fs.writeFileSync(path.join(game, 'index.html'), '<html><head><title>x</title></head></html>');
fs.writeFileSync(path.join(game, 'package.json'), '{"main":"index.html"}');
const names = () => JSON.parse(fs.readFileSync(path.join(game, 'data', 'Items.json'), 'utf8')).slice(1).map(item => item.name);

async function run(options) {
  const started = await gameService.startTranslationJob(game, { sl: 'en', tl: 'pt', allowPartial: true, ...options });
  if (!started.ok) return started;
  for (;;) {
    const { job, active } = gameService.getJob(started.jobId).job ? { job: gameService.getJob(started.jobId).job, active: gameService.getJob(started.jobId).job.active } : {};
    if (!active) return job;
    await new Promise(resolve => setTimeout(resolve, 20));
  }
}

(async () => {
  let pass = 0, fail = 0;
  const check = async (name, fn) => {
    try { await fn(); pass++; console.log('ok ' + name); } catch (error) { fail++; console.log('FAIL ' + name + ' ' + error.stack); }
  };
  await check('without a list, applying corrections is refused before the game is touched', async () => {
    const before = names();
    assert.equal((await gameService.lineReview(game, { action: 'list' })).available, false);
    assert.equal((await run({ reuseReview: true })).ok, false);
    assert.deepEqual(names(), before);
  });
  let lantern;
  await check('a translation leaves a list with the original and the written text', async () => {
    const job = await run({ provider: 'mock', mockTranslations: true });
    assert.ok(job.appliedCount >= 3, JSON.stringify(job.errors) + logs.slice(-6).join('\n'));
    assert.ok(job.aiCost?.lines >= 1 && job.aiCost.high.usd > job.aiCost.low.usd, JSON.stringify([job.aiCost, job.state, job.resultStatus]) + 'the job says what a paid AI would have charged');
    const list = await gameService.lineReview(game, { action: 'list', filter: 'all' });
    lantern = list.rows.find(row => row.source === LANTERN);
    assert.ok(lantern && lantern.translated === names()[0], 'the list holds what the game holds');
    assert.ok(lantern.codes.includes('\\V[1]'));
  });
  await check('a correction that loses a game code, or repeats the original, is refused', async () => {
    const send = translated => gameService.lineReview(game, { action: 'correct', id: lantern.id, source: LANTERN, translated });
    const lost = await send('Lanterna de prata dos velhos moinhos');
    assert.equal(lost.code, 'REJECTED');
    assert.ok(lost.codes.includes('\\V[1]'));
    assert.deepEqual((await send(LANTERN)).issues, ['SAME_AS_SOURCE']);
    assert.equal((await send('  ')).code, 'INVALID_TEXT');
  });
  const FIXED = 'Lanterna de prata de \\V[1] velhos moinhos';
  await check('a saved correction is written to every equal line, and nothing else changes', async () => {
    const before = names();
    const saved = await gameService.lineReview(game, { action: 'correct', id: lantern.id, source: LANTERN, translated: FIXED });
    assert.deepEqual(saved, { ok: true, lines: 2 });
    assert.equal((await gameService.lineReview(game, { action: 'list' })).waiting, 2);
    assert.deepEqual(names(), before, 'saving alone does not write to the game');
    asked = 0;
    const job = await run({ reuseReview: true, provider: 'multi' });
    assert.ok(job.appliedCount >= 3, JSON.stringify(job.errors));
    assert.equal(asked, 0, 'no translation service is asked');
    assert.equal(job.aiCost, undefined, 'writing corrections is not a translation');
    assert.deepEqual(names(), [FIXED, FIXED, before[2]]);
    assert.equal((await gameService.lineReview(game, { action: 'list' })).waiting, 0);
  });
  await check('a new full translation keeps the correction', async () => {
    await run({ provider: 'mock', mockTranslations: true });
    assert.equal(names()[0], FIXED);
  });
  const review = params => gameService.lineReview(game, params);
  const target = { id: null, source: LANTERN };
  await check('undoing one change brings back the text the line had before it, and only that line', async () => {
    target.id = lantern.id;
    const before = names();
    assert.equal((await review({ action: 'undo', ...target })).ok, true);
    assert.deepEqual(names(), before, 'nothing is written before Apply');
    assert.equal((await review({ action: 'list' })).waiting, 2);
    await run({ reuseReview: true, provider: 'multi' });
    assert.deepEqual(names(), [lantern.translated, lantern.translated, before[2]]);
    assert.equal((await review({ action: 'list', filter: 'corrected' })).total, 0, 'the change is forgotten');
    assert.equal((await review({ action: 'undo', ...target })).code, 'NOTHING_TO_UNDO');
  });
  await check('an undone correction does not return in a new full translation', async () => {
    await run({ provider: 'mock', mockTranslations: true });
    assert.equal(names()[0], lantern.translated);
  });
  await check('a second correction still undoes to the text before the first', async () => {
    await review({ action: 'correct', ...target, translated: FIXED });
    await run({ reuseReview: true, provider: 'multi' });
    await review({ action: 'correct', ...target, translated: FIXED + ' antigos' });
    await run({ reuseReview: true, provider: 'multi' });
    assert.equal(names()[0], FIXED + ' antigos');
    await review({ action: 'undo', ...target });
    await run({ reuseReview: true, provider: 'multi' });
    assert.equal(names()[0], lantern.translated);
  });
  await check('a change undone before it was written leaves nothing waiting', async () => {
    await review({ action: 'correct', ...target, translated: FIXED });
    await review({ action: 'undo', ...target });
    assert.equal((await review({ action: 'list' })).waiting, 0);
  });
  await check('one line goes back to the original, is not pending and stays so in a new translation', async () => {
    const before = names();
    const pending = (await review({ action: 'list' })).pending;
    await review({ action: 'keepOriginal', ...target });
    for (const options of [{ reuseReview: true, provider: 'multi' }, { provider: 'mock', mockTranslations: true }]) {
      const job = await run(options);
      assert.deepEqual(names(), [LANTERN, LANTERN, before[2]]);
      assert.ok((job.pendingCount || 0) <= pending, 'the kept line is not pending');
      const list = await review({ action: 'list' });
      assert.ok(list.pending <= pending);
      assert.equal(list.waiting, 0);
    }
    assert.equal((await review({ action: 'list', filter: 'corrected' })).total, 2, 'it stays in the list, so it can be undone');
    await review({ action: 'undo', ...target });
    await run({ reuseReview: true, provider: 'multi' });
    assert.deepEqual(names(), before);
  });
  await check('the original game can still be restored', async () => {
    const back = await gameService.restorePreviousTranslations(game, new (require('../../../src/engines/rpgmaker/rpgMakerAdapter'))());
    assert.equal(back.ok, true, back.error);
    assert.equal(names()[0], LANTERN);
  });
  console.log(`pass=${pass} fail=${fail}`);
  process.exitCode = fail ? 1 : 0;
  try { fs.rmSync(temp, { recursive: true, force: true }); } catch (_) { /* state.db still open */ }
})();
