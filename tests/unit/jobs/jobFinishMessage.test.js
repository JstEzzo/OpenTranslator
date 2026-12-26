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

const ROOT = path.resolve(__dirname, '../../..');
const APP = require('../../screenSource').screenSource();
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
    const { JobSystem } = require('../../../src/core/jobs/jobSystem');
    const jobs = new JobSystem({ jobsDir: path.join(dir, 'jobs') });
    const job = jobs.createJob(dir, { targetLang: 'pt' });
    assert.ok(job && job.id, 'job created');
    jobs.updateProgress(job.id, 'failed', 3798, 3974, { resultStatus: 'INCOMPLETE', appliedCount: 3798, pendingCount: 129, coveragePercent: 97, partialAvailable: false,
      pendingByReason: { 'recusado pela checagem: MISSING_PROTECTED_TOKEN': 70 } });
    const saved = jobs.getJob(job.id);
    assert.strictEqual(saved.pendingCount, 129);
    assert.strictEqual(saved.coveragePercent, 97);
    assert.strictEqual(saved.partialAvailable, false);
    assert.deepStrictEqual(saved.pendingByReason, { 'recusado pela checagem: MISSING_PROTECTED_TOKEN': 70 });
    // The window reads jobs from this listing (listTranslationJobs) after a restart too.
    const listed = jobs.listRecentJobs().find(j => j.id === job.id);
    assert.deepStrictEqual(listed && listed.pendingByReason, { 'recusado pela checagem: MISSING_PROTECTED_TOKEN': 70 });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
// Audit 2026-12-21: the message named no reason for the pending texts, and
// in a Portuguese window it stayed in English because it starts with the
// game's name, which the phrase map cannot match.
const reasons = { 'recusado pela checagem: MISSING_PROTECTED_TOKEN': 48, 'recusado pela checagem: REPEATED_TRANSLATION': 13,
  'recusado pela checagem: REPEATED_SENTENCE': 4, 'os serviços devolveram igual ao original': 30, 'sem tradução': 20, 'serviço em pausa (bloqueio)': 14 };
const partial = { state: 'FAILED', resultStatus: 'INCOMPLETE', outcome: 'APPLIED', appliedCount: 3798, pendingCount: 129,
  coveragePercent: 97, gameName: 'Synthetic', pendingByReason: reasons };
check('the message gives the three biggest reasons for pending texts, joining kinds of the same reason', () => {
  const told = jobFinishMessage(partial);
  assert.match(told.text, /Why texts are pending: 48 the translator dropped game codes, 30 services returned it unchanged, 20 no translation, 31 for other reasons\./);
});
check('in a Portuguese window the message is in Portuguese', () => {
  global.window = { OT_I18N: { lang: 'pt' } };
  try {
    const told = jobFinishMessage(partial);
    assert.strictEqual(told.title, 'Tradução concluída');
    assert.match(told.text, /^Synthetic: 3798 textos traduzidos e gravados no jogo; 129 textos pendentes ficam no idioma original \(97% coberto\)\. Conferido no disco\./);
    assert.match(told.text, /Motivos dos pendentes: 48 o tradutor apagou códigos do jogo, 30 os serviços devolveram igual ao original, 20 sem tradução, 31 por outros motivos\./);
    assert.strictEqual(jobFinishMessage({ state: 'CANCELLED' }).title, 'Tradução cancelada');
  } finally {
    delete global.window;
  }
});
check('the game service hands the pipeline reasons to the job on both finish paths', () => {
  const service = fs.readFileSync(path.join(ROOT, 'src', 'core', 'gameService.js'), 'utf8');
  assert.strictEqual(service.split('pendingByReason: res.pendingReasons?.byReason').length - 1, 2);
});
check('no reasons are added when nothing is pending', () => {
  const told = jobFinishMessage({ ...partial, pendingCount: 0 });
  assert.ok(!/pending:/.test(told.text));
});
check('the message says what a paid AI would have charged, in both languages', () => {
  const aiCost = { low: { model: 'Cheap', usd: 0.004 }, high: { model: 'Best', usd: 1234.5 } };
  for (const job of [partial, { state: 'COMPLETED', resultStatus: 'COMPLETED', appliedCount: 5 }, { state: 'COMPLETED', resultStatus: 'EXTRACTED_TEXTS_APPLIED', appliedCount: 5, total: 5 }]) {
    assert.match(jobFinishMessage({ ...job, aiCost }).text, /less than US\$0\.01 \(Cheap\) to US\$1,234\.50 \(Best\) for these texts\. This is an estimate\.$/);
    assert.ok(!/paid AI/.test(jobFinishMessage(job).text));
  }
  global.window = { OT_I18N: { lang: 'pt' } };
  try { assert.match(jobFinishMessage({ ...partial, aiCost }).text, /menos de US\$ 0,01 \(Cheap\) a US\$ 1\.234,50 \(Best\)\. É uma estimativa\.$/); }
  finally { delete global.window; }
});
console.log(`pass=${pass} fail=${fail}`);
process.exitCode = fail ? 1 : 0;
