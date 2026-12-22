'use strict';
// data/ keeps what can still be used and nothing else: old jobs, receipts and
// write records leave; anything unfinished, damaged or needed to undo stays.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');

const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'opent-housekeeping-')));
global.DATA_DIR = path.join(root, 'data');
const { run } = require('../../../src/core/jobs/dataHousekeeping');
const Images = require('../../../src/core/images/imageTranslationService');
const records = require('../../../src/core/images/imageRecords').images(global.DATA_DIR);
const hash = value => crypto.createHash('sha256').update(value).digest('hex');
const OLD = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000);

let passes = 0, failures = 0;
function check(name, fn) {
  try { fn(); passes++; console.log('  ok   ' + name); }
  catch (error) { failures++; console.log('  FAIL ' + name + '\n       ' + error.message); }
}
function put(relative, value, recent = false) {
  const file = path.join(global.DATA_DIR, relative);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value));
  if (!recent) fs.utimesSync(file, OLD, OLD);
  return file;
}
const has = relative => fs.existsSync(path.join(global.DATA_DIR, relative));

try {
  const game = path.join(root, 'Game'), missing = path.join(root, 'Deleted game');
  fs.mkdirSync(path.join(game, 'img'), { recursive: true });
  const id = n => 'job_17900000000' + String(n).padStart(2, '0') + '_0000000' + (n % 10);
  const job = (n, extra = {}, recent) => {
    put(`jobs/${id(n)}.json`, { id: id(n), gameDir: game, state: 'COMPLETED', createdAt: new Date(1790000000000 + n * 1000).toISOString(), ...extra }, recent);
    put(`jobs/${id(n)}_checkpoint.json`, {}, recent);
    put(`receipts/${id(n)}.json.gz`, 'receipt', recent);
  };
  job(1);
  job(2, { state: 'FAILED', applyStarted: true });             // stopped while writing
  job(3, { appliedCount: 5 });                                  // last one that wrote
  job(4); job(5); job(6); job(7);
  job(8, { gameDir: missing });
  job(9, { gameDir: missing }, true);                           // today
  job(10, { gameDir: 'Q:\\unplugged drive\\Game' });
  put('jobs/job_1790000000099_00000000.json', '{broken');
  put('receipts/job_1790000000098_00000000.json.gz', 'receipt of no job');
  const tx = (n, status, gamePath = game) => put(`transactions/tx_17900000000${n}_aaaaaaaaaaaa.json`,
    { id: 'x', gamePath, status, createdAt: new Date(1790000000000 + n * 1000).toISOString() });
  tx(11, 'committed'); tx(12, 'rolled_back'); tx(13, 'committed'); tx(14, 'committed');
  tx(15, 'committed', missing); tx(16, 'committing', missing); tx(17, 'failed', missing); tx(18, 'staged', missing);
  put('transactions/tx_1790000000019_aaaaaaaaaaaa.json', '{broken');

  run({ dataDir: global.DATA_DIR });
  const jobs = n => has(`jobs/${id(n)}.json`) && has(`jobs/${id(n)}_checkpoint.json`) && has(`receipts/${id(n)}.json.gz`);
  const none = n => !has(`jobs/${id(n)}.json`) && !has(`jobs/${id(n)}_checkpoint.json`) && !has(`receipts/${id(n)}.json.gz`);
  const writes = n => has(`transactions/tx_17900000000${n}_aaaaaaaaaaaa.json`);

  check('the last three jobs of a game stay with checkpoint and receipt; older ones leave', () => {
    assert.ok(jobs(5) && jobs(6) && jobs(7));
    assert.ok(none(1) && none(4));
  });
  check('the last job that wrote and a job stopped while writing stay', () => assert.ok(jobs(3) && jobs(2)));
  check('a deleted game leaves; one from today or on a missing drive stays', () => {
    assert.ok(none(8));
    assert.ok(jobs(9) && jobs(10));
  });
  check('a damaged job stays; a receipt of no job leaves', () => {
    assert.ok(has('jobs/job_1790000000099_00000000.json'));
    assert.ok(!has('receipts/job_1790000000098_00000000.json.gz'));
  });
  check('only finished write records leave', () => {
    assert.ok(!writes(11) && !writes(15));
    assert.ok(writes(12) && writes(13) && writes(14), 'the last three');
    assert.ok(writes(16) && writes(17) && writes(18) && writes(19), 'recovery still has its records');
  });

  // Pictures: names people can read, and the way back survives the move.
  const file = path.join(game, 'img', 'Title.png');
  fs.writeFileSync(file, 'translated');
  const preview = crypto.randomUUID(), unused = crypto.randomUUID();
  const row = records.save({ id: hash(file), file, game, sha256: hash('original'), state: 'APPLIED',
    appliedHash: hash('translated'), preview, previewHash: hash('translated') });
  const damaged = records.save({ ...row, id: hash('other'), file: path.join(game, 'img', 'Other.png'), preview: null });
  put(`image-translation/${row.id}-${row.sha256}.backup`, 'original');
  put(`image-translation/${damaged.id}-${damaged.sha256}.backup`, 'not the original');
  put(`image-translation/${preview}.png`, 'translated');
  put(`image-translation/${preview}.mask.png`, 'mask');
  put(`image-translation/${unused}.png`, 'nobody uses it');
  put(`image-translation/${row.id}-${row.sha256}.source.png`, 'decrypted copy');
  Images.tidyFiles();
  const cache = path.join(global.DATA_DIR, 'image-translation');

  check('backups and previews get readable names; unused copies leave', () => {
    assert.match(fs.readdirSync(path.join(cache, 'backups', 'Game')).join(), /^Title [a-f0-9]{8}-[a-f0-9]{8}\.backup$/);
    assert.equal(fs.readdirSync(path.join(cache, 'previews')).length, 2);
    assert.deepEqual(fs.readdirSync(cache).filter(name => /^[a-f0-9-]{36}/.test(name)), [`${damaged.id}-${damaged.sha256}.backup`]);
  });
  check('a backup that does not match its hash is not touched', () => {
    assert.equal(fs.readFileSync(path.join(cache, `${damaged.id}-${damaged.sha256}.backup`), 'utf8'), 'not the original');
  });
  check('preview, diagnostic and undo work after the move', () => {
    assert.equal(Images.image(row.id, true), 'data:image/png;base64,' + Buffer.from('translated').toString('base64'));
    assert.equal(Images.diagnostic(row.id, 'mask'), 'data:image/png;base64,' + Buffer.from('mask').toString('base64'));
    Images.apply(row.id, true, null, true);
    assert.equal(fs.readFileSync(file, 'utf8'), 'original');
  });
  check('a second run finds nothing more to do', () => {
    assert.deepEqual(run({ dataDir: global.DATA_DIR }), { jobs: 0, receipts: 0, transactions: 0 });
    assert.deepEqual(Images.tidyFiles(), { moved: 0, removed: 0 });
  });
} finally { fs.rmSync(root, { recursive: true, force: true }); }

console.log(`dataHousekeeping pass=${passes} fail=${failures}`);
process.exitCode = failures ? 1 : 0;
