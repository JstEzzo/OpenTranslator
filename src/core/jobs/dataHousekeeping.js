'use strict';
// Every translation leaves a job, a checkpoint, a receipt and write records in
// data/. Nothing removed them, so the folders only grew. At startup, after the
// recovery of interrupted writes, only what can still be used is kept:
//  - the last KEEP of each game, and its last job that wrote something
//    (verify and report read it);
//  - anything unfinished, unreadable or changed in the last day.
// Records of a game whose folder no longer exists are not kept. A game on a
// drive that is not connected now is not "gone".
const fs = require('node:fs');
const path = require('node:path');

const KEEP = 3;
const DAY = 24 * 60 * 60 * 1000;
const ENDED = new Set(['COMPLETED', 'SKIPPED', 'ROLLED_BACK', 'CANCELLED']);
const PARTIAL = new Set(['INCOMPLETE', 'PARTIAL', 'INCOMPLETE_RATE_LIMITED', 'EXTRACTED_TEXTS_APPLIED']);

const names = dir => { try { return fs.readdirSync(dir); } catch { return []; } };
const gone = game => typeof game === 'string' && path.isAbsolute(game) &&
  fs.existsSync(path.parse(game).root) && !fs.existsSync(game);
function readAll(dir, pattern) {
  return names(dir).filter(name => pattern.test(name)).flatMap(name => {
    const file = path.join(dir, name);
    try { return [{ file, changed: fs.statSync(file).mtimeMs, data: JSON.parse(fs.readFileSync(file, 'utf8')) }]; }
    catch { return []; } // unreadable: kept, it may be the only trace of a problem
  });
}
// rows: newest first. Answers the ones nobody needs any more.
function expired(rows, gameOf, needed, now) {
  const seen = new Map();
  return rows.filter(row => {
    const game = String(gameOf(row.data) || '');
    const position = seen.get(game) || 0;
    seen.set(game, position + 1);
    if (now - row.changed < DAY || needed(row.data)) return false;
    return gone(game) || position >= KEEP;
  });
}

function run({ dataDir, now = Date.now(), remove = file => fs.rmSync(file, { force: true }) }) {
  const out = { jobs: 0, receipts: 0, transactions: 0 };
  const drop = (file, kind) => { try { remove(file); out[kind]++; } catch { /* in use: next start */ } };

  const jobsDir = path.join(dataDir, 'jobs');
  const newest = (a, b) => String(b.data.createdAt || '').localeCompare(String(a.data.createdAt || ''));
  const jobs = readAll(jobsDir, /^job_\d+_[a-f0-9]{8}\.json$/).sort(newest);
  const lastWritten = new Map();
  for (const { data } of jobs) if (Number(data.appliedCount) > 0 && !lastWritten.has(data.gameDir)) lastWritten.set(data.gameDir, data.id);
  // Stopped while writing: the recovery list needs it.
  const stoppedWriting = job => job.applyStarted && !ENDED.has(job.state) &&
    !(job.state === 'FAILED' && PARTIAL.has(job.resultStatus) && Number(job.appliedCount) > 0);
  for (const { file } of expired(jobs, job => job.gameDir,
    job => stoppedWriting(job) || (lastWritten.get(job.gameDir) === job.id && !gone(job.gameDir)), now)) {
    const checkpoint = file.replace(/\.json$/, '_checkpoint.json');
    if (fs.existsSync(checkpoint)) drop(checkpoint, 'jobs');
    drop(file, 'jobs');
  }
  const known = new Set(names(jobsDir));
  const old = file => { try { return now - fs.statSync(file).mtimeMs >= DAY; } catch { return false; } };
  for (const name of names(jobsDir)) {
    const id = /^(job_\d+_[a-f0-9]{8})_checkpoint\.json$/.exec(name)?.[1];
    if (id && !known.has(id + '.json') && old(path.join(jobsDir, name))) drop(path.join(jobsDir, name), 'jobs');
  }
  const receiptsDir = path.join(dataDir, 'receipts');
  for (const name of names(receiptsDir)) {
    const id = /^(job_\d+_[a-f0-9]{8})\.json\.gz$/.exec(name)?.[1];
    if (id && !known.has(id + '.json') && old(path.join(receiptsDir, name))) drop(path.join(receiptsDir, name), 'receipts');
  }

  // Only finished records leave; staged, committing and failed ones are what recovery works from.
  const records = readAll(path.join(dataDir, 'transactions'), /^tx_\d+_[a-f0-9]+\.json$/).sort(newest);
  for (const { file } of expired(records, tx => tx.gamePath,
    tx => !['committed', 'rolled_back'].includes(tx.status), now)) drop(file, 'transactions');
  return out;
}

function runAtStartup({ dataDir, log = () => {} }) {
  try {
    const out = run({ dataDir });
    const images = require('../images/imageTranslationService').tidyFiles();
    const total = out.jobs + out.receipts + out.transactions + images.removed;
    if (total) log('info', `[Data] ${total} old files without use removed (jobs ${out.jobs}, receipts ${out.receipts}, write records ${out.transactions}, pictures ${images.removed}).`);
    return { ...out, images };
  } catch (error) {
    log('warn', '[Data] Old files could not be checked: ' + error.message);
    return null;
  }
}

module.exports = { run, runAtStartup, KEEP };
