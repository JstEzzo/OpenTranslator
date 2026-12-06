'use strict';
// Audit 2026-12-06: a translation that wrote 3798 texts and left 129 pending
// ended with no message on screen when it was started from the command line,
// and as "Translation incomplete" with a technical reason when it was
// followed. The app now tells the end of every job, and the job record keeps
// the pending count the message needs.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.resolve(__dirname, '../..');
const APP = fs.readFileSync(path.join(ROOT, 'ui', 'app.js'), 'utf8');
let pass = 0, fail = 0;
function check(name, fn) {
  try { fn(); pass++; console.log('ok ' + name); } catch (error) { fail++; console.log('FAIL ' + name + ' ' + error.message); }
}

const start = APP.indexOf('function jobFinishMessage(job) {');
const end = APP.indexOf('// Tells the end of jobs', start);
const jobFinishMessage = new Function(APP.slice(start, end) + '\nreturn jobFinishMessage;')();

check('a job that wrote its texts and left some pending reads as finished, with both counts', () => {
  const told = jobFinishMessage({ state: 'FAILED', resultStatus: 'INCOMPLETE', outcome: 'APPLIED', appliedCount: 3798,
    pendingCount: 129, coveragePercent: 97, gameName: 'Synthetic' });
  assert.strictEqual(told.kind, 'success');
  assert.strictEqual(told.title, 'Translation finished');
  assert.match(told.text, /Synthetic: 3798 texts translated and written to the game; 129 texts pending stay in the original language \(97% covered\)/);
});
check('a completed job says how many texts were written', () => {
  const told = jobFinishMessage({ state: 'COMPLETED', resultStatus: 'COMPLETED', appliedCount: 12, pendingCount: 0 });
  assert.strictEqual(told.kind, 'success');
  assert.match(told.text, /12 texts translated and written to the game\./);
});
check('a write that failed verification is not called finished', () => {
  assert.strictEqual(jobFinishMessage({ state: 'FAILED', outcome: null, appliedCount: 5 }), null);
});
check('nothing written is not called finished', () => {
  assert.strictEqual(jobFinishMessage({ state: 'FAILED', outcome: null, appliedCount: 0, pendingCount: 30 }), null);
});
check('cancelled and skipped jobs are told as such', () => {
  assert.strictEqual(jobFinishMessage({ state: 'CANCELLED' }).title, 'Translation cancelled');
  assert.strictEqual(jobFinishMessage({ state: 'SKIPPED' }).title, 'Translation skipped');
});
check('the app watches every job from startup and does not tell one twice', () => {
  const ready = APP.indexOf('log("info", "OpenTranslator ready");');
  assert.ok(APP.slice(ready, ready + 200).includes('watchJobs();'), 'watcher starts with the page');
  const watcher = APP.slice(APP.indexOf('async function watchJobs()'), APP.indexOf('function openEdit('));
  assert.ok(watcher.includes('rpc("listTranslationJobs", {})') && watcher.includes('announcedJobs.has(job.id)'));
  const follow = APP.slice(APP.indexOf('async function followJob(jobId)'), APP.indexOf('function showJobRunning()'));
  assert.ok(follow.includes('announcedJobs.add(fim.job.id)') && follow.includes('jobFinishMessage(fim.job)'));
});
check('the job record keeps the pending count and coverage', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ot-jobfields-'));
  global.ROOT = ROOT;
  global.DATA_DIR = dir;
  try {
    const { JobSystem } = require('../../src/core/jobSystem');
    const jobs = new JobSystem({ jobsDir: path.join(dir, 'jobs') });
    const job = jobs.createJob(dir, { targetLang: 'pt' });
    assert.ok(job && job.id, 'job created');
    jobs.updateProgress(job.id, 'failed', 3798, 3974, { resultStatus: 'INCOMPLETE', appliedCount: 3798, pendingCount: 129, coveragePercent: 97, partialAvailable: false });
    const saved = jobs.getJob(job.id);
    assert.strictEqual(saved.pendingCount, 129);
    assert.strictEqual(saved.coveragePercent, 97);
    assert.strictEqual(saved.partialAvailable, false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
console.log(`pass=${pass} fail=${fail}`);
process.exitCode = fail ? 1 : 0;
