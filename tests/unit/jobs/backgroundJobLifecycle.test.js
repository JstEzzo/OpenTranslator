'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
fs.mkdirSync(path.resolve(__dirname, '../../../scratch'), { recursive: true });
const vm = require('vm');
const temp = fs.mkdtempSync(path.resolve(__dirname, '../../../scratch/job-test-'));
global.ROOT = temp;
const jobs = require('../../../src/core/jobs/jobSystem');
const BackupManager = require('../../../src/core/backup/backupManager');
let pass = 0, fail = 0;
async function test(name, fn) { try { await fn(); pass++; console.log('ok ' + name); } catch (e) { fail++; console.error('FAIL ' + name, e); } }
function service(result, shuttingDown = false) {
  const tracked = [];
  const pipeline = { run: async (gamePath, options) => typeof result === 'function' ? result(gamePath, options) : result };
  const mocks = {
    './detection/strategyPlanner': {}, './backup/transactionJournal': {}, './detection/engineDetector': { detect: async () => ({ engine: 'fixture' }) },
    './detection/engineRegistry': { resolveAdapter: () => ({ backupManager: new BackupManager({ backupDirName: '.opent_fixture_backup' }) }) },
    './translationPipeline': class { constructor() { return pipeline; } }, './jobs/jobSystem': jobs,
    './backup/gameMutationLock': require('../../../src/core/backup/gameMutationLock'), './backup/applyTransaction': { recoverInterrupted: () => [] },
    './running/ownedProcessRegistry': {}, './jobs/jobCancellation': require('../../../src/core/jobs/jobCancellation'), './backup/backupManager': BackupManager, './backup/writtenRecord': require('../../../src/core/backup/writtenRecord'), './jobs/selfTest': {}, './jobs/diagnosticBundle': {}, './quality/translationMemory': {},
    './jobs/shutdownCoordinator': { isShuttingDown: () => shuttingDown, trackOperation: p => { tracked.push(p); return p; } },
  };
  const context = { module: { exports: {} }, require: name => name === 'fs' ? fs : name === 'path' ? path : name === 'child_process' ? {} : mocks[name] };
  vm.runInNewContext(fs.readFileSync(path.resolve(__dirname, '../../../src/core/gameService.js'), 'utf8'), context);
  return { instance: context.module.exports, tracked };
}
(async () => {
  await test('background translation job completes and persists its real state', async () => {
    const { instance, tracked } = service({ success: true, totalStrings: 3 });
    const result = await instance.startTranslationJob(temp); assert(result.ok); assert.strictEqual(tracked.length, 1); await tracked[0];
    const job = jobs.getJob(result.jobId); assert.strictEqual(job.state, 'COMPLETED'); assert.strictEqual(job.progress, 100);
    assert(jobs.loadCheckpoint(result.jobId).result.success);
  });
  await test('background translation failure persists FAILED instead of rejecting unobserved', async () => {
    const { instance, tracked } = service({ success: false, error: 'provider down' });
    const result = await instance.startTranslationJob(temp); await tracked[0];
    const job = jobs.getJob(result.jobId); assert.strictEqual(job.state, 'FAILED'); assert(job.errors.includes('provider down'));
  });
  await test('verified extraction can finish without certifying whole-game coverage', async () => {
    const certificate = {
      universeUnknown: true, universeSource: 'EXTRACTED_ONLY', pendingCount: 0, failedCount: 0,
      coveredTexts: 733, translatableTexts: 733, verificationStatus: 'VERIFIED',
      verification: { missing: 0, present: 722 }, runtimeRequired: false,
    };
    const result = { success: false, status: 'INCOMPLETE', totalStrings: 733, appliedCount: 705, certificate };
    const { instance, tracked } = service(result);
    const started = await instance.startTranslationJob(temp);
    await tracked[0];
    const job = jobs.getJob(started.jobId);
    assert.strictEqual(job.state, 'COMPLETED');
    assert.strictEqual(job.resultStatus, 'EXTRACTED_TEXTS_APPLIED');
    assert.strictEqual(job.appliedCount, 705);
    assert.strictEqual(jobs.loadCheckpoint(job.id).result.status, 'INCOMPLETE');
    const pending = service({ ...result, certificate: { ...certificate, pendingCount: 1 } });
    const next = await pending.instance.startTranslationJob(temp);
    await pending.tracked[0];
    assert.strictEqual(jobs.getJob(next.jobId).state, 'FAILED');
  });
  await test('cancelling stops only the chosen job, before anything is written', async () => {
    const Cancellation = require('../../../src/core/jobs/jobCancellation');
    const other = fs.mkdtempSync(path.resolve(__dirname, '../../../scratch/job-test-'));
    const written = [];
    const { instance, tracked } = service(async gamePath => {
      for (let i = 0; i < 20; i++) {
        if (Cancellation.isCancelled()) return { success: false, status: 'CANCELLED', appliedCount: 0 };
        await new Promise(resolve => setTimeout(resolve, 10));
      }
      written.push(gamePath);
      return { success: true, totalStrings: 1, appliedCount: 1 };
    });
    const first = await instance.startTranslationJob(temp), second = await instance.startTranslationJob(other);
    await new Promise(resolve => setTimeout(resolve, 30));
    assert.strictEqual(instance.cancelTranslationJob(first.jobId).ok, true);
    await Promise.all(tracked);
    assert.strictEqual(jobs.getJob(first.jobId).state, 'CANCELLED');
    assert.strictEqual(jobs.getJob(second.jobId).state, 'COMPLETED');
    assert.deepStrictEqual(written, [fs.realpathSync(other)]);
    assert.strictEqual(instance.cancelTranslationJob(first.jobId).ok, false);
    assert.strictEqual(instance.getJob(first.jobId).job.resumable, true);
    fs.rmSync(other, { recursive: true, force: true });
  });
  await test('a job that already writes to the game is not cancelled', async () => {
    let release;
    const { instance, tracked } = service(async (_path, options) => {
      options.onProgress('applying', 0, 0);
      await new Promise(resolve => { release = resolve; });
      return { success: true, totalStrings: 1, appliedCount: 1 };
    });
    const started = await instance.startTranslationJob(temp);
    while (!release) await new Promise(resolve => setTimeout(resolve, 5));
    assert.strictEqual(instance.cancelTranslationJob(started.jobId).ok, false);
    release(); await tracked[0];
    assert.strictEqual(jobs.getJob(started.jobId).state, 'COMPLETED');
  });
  await test('shutdown refuses new jobs', async () => {
    const { instance, tracked } = service({}, true); const result = await instance.startTranslationJob(temp);
    assert.strictEqual(result.ok, false); assert.strictEqual(tracked.length, 0);
  });
  await test('source protection is a terminal skip with no writes or resume', async () => {
    const { instance, tracked } = service({ success: false, status: 'TRANSLATION_SOURCE_ALREADY_MODIFIED',
      error: 'Original package differs from the current package' });
    const started = await instance.startTranslationJob(temp);
    await tracked[0];
    const job = instance.getJob(started.jobId).job;
    assert.strictEqual(job.state, 'SKIPPED');
    assert.strictEqual(job.applyStarted, false);
    assert.strictEqual(job.appliedCount, 0);
    assert.strictEqual(job.resumable, false);
    assert.strictEqual(job.errors.length, 0);
  });
  await test('resumes the same saved job, runs the pipeline and preserves language and provider choices', async () => {
    const prior = service({ success: false, error: 'offline' });
    const first = await prior.instance.startTranslationJob(temp, { sl: 'ja', tl: 'fr', provider: 'google' });
    await prior.tracked[0];
    jobs.memoryJobs.delete(first.jobId);
    const next = service((_gamePath, options) => {
      assert.strictEqual(options.sl, 'ja'); assert.strictEqual(options.tl, 'fr'); assert.strictEqual(options.provider, 'google');
      return { success: true, totalStrings: 3, appliedCount: 2, status: 'PARTIAL' };
    });
    assert(next.instance.listJobs(temp).jobs.find(job => job.id === first.jobId).resumable);
    const resumed = next.instance.resumeTranslationJob(first.jobId);
    assert(resumed.ok); assert.strictEqual(resumed.jobId, first.jobId);
    assert.strictEqual((await next.instance.startTranslationJob(temp)).ok, false);
    // A reopened window finds the running job to follow it again.
    assert.strictEqual(next.instance.listJobs(temp).jobs.find(job => job.id === first.jobId).active, true);
    await next.tracked[0];
    assert.strictEqual(next.instance.listJobs(temp).jobs.find(job => job.id === first.jobId).active, false);
    const final = next.instance.getJob(first.jobId).job;
    assert.strictEqual(final.appliedCount, 2); assert.strictEqual(final.resultStatus, 'PARTIAL');
    assert.strictEqual(final.resumable, false);
  });
  await test('disk resume preserves explicit partial application and dialogue wrapping choices', async () => {
    const prior = service({ success: false, error: 'offline before application' });
    const first = await prior.instance.startTranslationJob(temp, {
      sl: 'ja', tl: 'de', provider: 'google', allowPartial: true, wrapDialogue: false,
    });
    await prior.tracked[0];
    jobs.memoryJobs.delete(first.jobId);
    let received;
    const next = service((_gamePath, options) => {
      received = options;
      return { success: false, error: 'no provider is used in this test' };
    });
    assert.strictEqual(next.instance.resumeTranslationJob(first.jobId).ok, true);
    await next.tracked[0];
    assert.strictEqual(received.allowPartial, true, 'Resume must retain explicit partial-application consent');
    assert.strictEqual(received.wrapDialogue, false, 'Resume must not install a wrapping plugin when it was disabled');
    const defaults = jobs.createJob(temp);
    assert.notStrictEqual(defaults.translationOptions.allowPartial, true, 'Partial application remains opt-in');
    assert.strictEqual(defaults.translationOptions.wrapDialogue, undefined, 'Default wrapping policy must remain unchanged');
  });
  await test('jobs interrupted during application require recovery before restart', async () => {
    const { instance, tracked } = service((_gamePath, options) => {
      options.onProgress('applying', 0, 0);
      return { success: false, error: 'interrupted write' };
    });
    const result = await instance.startTranslationJob(temp);
    await tracked[0];
    assert.strictEqual(instance.resumeTranslationJob(result.jobId).ok, false);
  });
  await test('recovery lists the interrupted session and restores only the selected store', async () => {
    const game = path.join(temp, 'recovery');
    fs.mkdirSync(game);
    const file = path.join(game, 'dialogue.txt');
    fs.writeFileSync(file, 'from engine backup');
    const engine = new BackupManager({ backupDirName: '.opent_fixture_backup' });
    const standard = new BackupManager();
    const { instance, tracked } = service((gamePath, options) => {
      options.onProgress('applying', 0, 0);
      assert(engine.createSessionBackup(gamePath, [file], { sessionId: options.sessionId }).success);
      fs.writeFileSync(file, 'from standard backup');
      assert(standard.createSessionBackup(gamePath, [file], { sessionId: options.sessionId }).success);
      fs.writeFileSync(file, 'interrupted output');
      return { success: false, error: 'interrupted write' };
    });
    const job = await instance.startTranslationJob(game);
    await tracked[0];
    const listing = await instance.listRecoveryBackups(game);
    assert.strictEqual(listing.interruptedCount, 1);
    assert.strictEqual(listing.backups.length, 2);
    assert(listing.backups.every(backup => backup.interrupted && backup.sessionId === job.jobId));
    assert.strictEqual((await instance.rollback(game, { backupStore: 'missing', sessionId: job.jobId })).success, false);
    assert.strictEqual(fs.readFileSync(file, 'utf8'), 'interrupted output');
    const restored = await instance.rollback(game, { backupStore: 'engine', sessionId: job.jobId });
    assert.strictEqual(restored.success, true);
    assert.strictEqual(fs.readFileSync(file, 'utf8'), 'from engine backup');
    assert.strictEqual((await instance.listRecoveryBackups(game)).backups[0].store, 'default');
  });
  await test('a partial translation that applied its validated texts is not listed as interrupted', async () => {
    const game = path.join(temp, 'partial');
    fs.mkdirSync(game);
    const file = path.join(game, 'dialogue.txt');
    fs.writeFileSync(file, 'original');
    const standard = new BackupManager();
    const { instance, tracked } = service((gamePath, options) => {
      options.onProgress('applying', 0, 0);
      assert(standard.createSessionBackup(gamePath, [file], { sessionId: options.sessionId }).success);
      fs.writeFileSync(file, 'partly translated');
      return { success: false, status: 'INCOMPLETE', appliedCount: 3, pendingCount: 2, error: 'Translation incomplete' };
    });
    await instance.startTranslationJob(game, { allowPartial: true });
    await tracked[0];
    const listing = await instance.listRecoveryBackups(game);
    assert.strictEqual(listing.backups.length, 1);
    assert.strictEqual(listing.interruptedCount, 0);
    assert.strictEqual(listing.backups[0].interrupted, false);
  });
})().finally(() => { fs.rmSync(temp, { recursive: true, force: true }); console.log(`pass=${pass} fail=${fail}`); process.exitCode = fail ? 1 : 0; });
