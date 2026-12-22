'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const temporary = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'opent-construct-tx-'));
global.DATA_DIR = path.join(temporary, 'state');

const Pipeline = require('../../../src/core/translationPipeline');
const Construct = require('../../../src/engines/construct/constructAdapter');
const journal = require('../../../src/core/backup/transactionJournal');
const { applyTransaction } = require('../../../src/core/backup/applyTransaction');

async function run() {
  const game = path.join(temporary, 'Projeto 日本');
  fs.mkdirSync(game);
  const first = path.join(game, 'lang.json');
  const second = path.join(game, 'locale.json');
  const marker = path.join(game, 'c3runtime.js');
  fs.writeFileSync(marker, '// Construct fixture marker');
  const adapter = new Construct();
  const pipeline = new Pipeline();
  const glossaryPath = path.join(temporary, 'glossary.json');
  const terms = [
    { term: 'Open the gate', translation: 'Abra o portão' },
    { term: 'Return to the station', translation: 'Volte para a estação' }
  ];
  fs.writeFileSync(glossaryPath, JSON.stringify(terms));
  // The glossary covers every text, so no provider request is made.
  const options = { sl: 'en', tl: 'pt-BR', provider: 'google', allowProviderFallback: false, allowNetworkFallback: false, glossaryPath };

  // A legacy snapshot must never win over the interrupted operation's backup.
  fs.writeFileSync(first, '{"menu":"Old first"}');
  fs.writeFileSync(second, '{"locale":"en","strings":{"dialogue":"Old second"}}');
  assert.equal(adapter.backupManager.createBackup(game, [first, second],
    { engine: 'construct', sessionId: 'previous' }).success, true);
  const originalFirst = '{"menu":"Open the gate","version":"v1"}\r\n';
  const originalSecond = '{"locale":"en","strings":{"dialogue":"Return to the station"}}\n';
  fs.writeFileSync(first, originalFirst);
  fs.writeFileSync(second, originalSecond);

  const write = fs.writeFileSync;
  let firstFileWasWritten = false;
  let injected = false;
  let failed;
  try {
    fs.writeFileSync = function (destination, ...args) {
      if (destination === first) firstFileWasWritten = true;
      if (destination === second) {
        assert.equal(firstFileWasWritten, true);
        assert.equal(JSON.parse(fs.readFileSync(first, 'utf8')).menu, terms[0].translation);
        injected = true;
        throw Object.assign(new Error('simulated second Construct write failure'), { code: 'ENOSPC' });
      }
      return write.call(fs, destination, ...args);
    };
    failed = await pipeline.run(game, { ...options, sessionId: 'interrupted' });
  } finally {
    fs.writeFileSync = write;
  }
  assert.equal(injected, true);
  assert.equal(failed.status, 'FAILED_ROLLED_BACK');
  assert.equal(failed.transactionInfo?.used, true);
  assert.equal(failed.rollback?.adapterResult?.isPerfectRestore, true);
  assert.equal(journal.getTransaction(failed.transactionInfo.journalId).status, 'rolled_back');
  assert.equal(fs.readFileSync(first, 'utf8'), originalFirst);
  assert.equal(fs.readFileSync(second, 'utf8'), originalSecond);
  assert.equal(fs.readFileSync(marker, 'utf8'), '// Construct fixture marker');

  const succeeded = await pipeline.run(game, { ...options, sessionId: 'successful' });
  assert.equal(succeeded.transactionInfo?.status, 'COMMITTED');
  assert.equal(succeeded.appliedCount, 2);
  assert.equal(succeeded.certificate?.verification?.verified, true);
  assert.equal(journal.getTransaction(succeeded.transactionInfo.journalId).status, 'committed');
  assert.equal(JSON.parse(fs.readFileSync(first, 'utf8')).menu, terms[0].translation);
  assert.equal(JSON.parse(fs.readFileSync(second, 'utf8')).strings.dialogue, terms[1].translation);
  assert.equal((await adapter.rollback(game, { sessionId: 'successful' })).isPerfectRestore, true);
  assert.equal(fs.readFileSync(first, 'utf8'), originalFirst);
  assert.equal(fs.readFileSync(second, 'utf8'), originalSecond);

  const incorrectRollback = {
    async apply() {
      fs.writeFileSync(first, '{"menu":"Changed before failure"}');
      return { success: false, error: 'Controlled apply failure' };
    },
    async rollback() {
      fs.writeFileSync(first, '{"menu":"Wrong old snapshot"}');
      return { success: true };
    }
  };
  const unconfirmed = await applyTransaction({ adapter: incorrectRollback, gameDir: game,
    texts: [], translations: new Map(), options: { filesToBackup: ['lang.json'] } });
  assert.equal(unconfirmed.status, 'FAILED_ROLLBACK_UNCONFIRMED');
  assert.deepEqual(unconfirmed.rollback.mismatches, ['lang.json']);
  assert(journal.listUnfinished().some(record => record.id === unconfirmed.journalId));
  console.log('pass=3 fail=0');
}

run().catch(error => {
  console.error(error);
  process.exitCode = 1;
}).finally(() => {
  require('../../../src/services/cache').closeDb();
  const memory = require('../../../src/core/quality/translationMemory');
  if (memory.db?.open) memory.db.close();
  fs.rmSync(temporary, { recursive: true, force: true });
});
