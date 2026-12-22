'use strict';
// Audit 2026-12-06 (.ot_tx_backup retention): the transaction copy made
// before writing is the only copy a crash recovery can use, so the journal
// records where it is. A process killed between two writes is recovered by a
// NEW process from that copy, checked by SHA-256. After a commit the copy is
// removed only when the adapter's session backup holds every original with
// the same hash; otherwise it stays. Synthetic folders only.

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const repo = path.resolve(__dirname, '../../..');
const TX = require('../../../src/core/backup/applyTransaction');
const { TransactionJournal } = require('../../../src/core/backup/transactionJournal');
const BackupManager = require('../../../src/core/backup/backupManager');

let passes = 0;
let failures = 0;
async function check(name, fn) {
  try { await fn(); passes++; console.log('  ok   ' + name); }
  catch (error) { failures++; console.log('  FAIL ' + name + '\n       ' + error.message); }
}
const sha = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const shaText = text => crypto.createHash('sha256').update(text, 'utf8').digest('hex');
const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'opent-tx-backup-'));

function game(name) {
  const dir = path.join(root, name);
  fs.mkdirSync(path.join(dir, 'data'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'data', 'a.json'), '{"text":"Open the gate"}');
  fs.writeFileSync(path.join(dir, 'data', 'b.json'), '{"text":"Return home"}');
  return dir;
}
const FILES = ['data/a.json', 'data/b.json'];

// Runs a transaction in a child process whose adapter writes a.json, reports
// it, and then waits forever; the parent kills it before b.json is written.
async function crashBetweenWrites(dir, journalDir) {
  const script = path.join(root, 'crash-child-' + path.basename(dir) + '.js');
  fs.writeFileSync(script, `
    const fs = require('fs'); const path = require('path');
    const TX = require(${JSON.stringify(path.join(repo, 'src/core/backup/applyTransaction'))});
    const { TransactionJournal } = require(${JSON.stringify(path.join(repo, 'src/core/backup/transactionJournal'))});
    const dir = ${JSON.stringify(dir)};
    TX.applyTransaction({
      gameDir: dir, texts: [], translations: new Map(),
      journal: new TransactionJournal(${JSON.stringify(journalDir)}),
      options: { filesToBackup: ${JSON.stringify(FILES)} },
      adapter: { apply: async () => {
        fs.writeFileSync(path.join(dir, 'data/a.json'), '{"text":"Abra o portao"}');
        process.stdout.write('WROTE_FIRST\\n');
        await new Promise(() => setInterval(() => {}, 1000));
      } },
    });
  `);
  const child = spawn(process.execPath, ['--require', path.join(repo, 'tests/stateBootstrap.js'), script],
    { cwd: repo, stdio: ['ignore', 'pipe', 'pipe'] });
  let stderr = '';
  child.stderr.on('data', chunk => { stderr += chunk; });
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('child never wrote: ' + stderr)), 20000);
    child.stdout.on('data', chunk => {
      if (String(chunk).includes('WROTE_FIRST')) { clearTimeout(timer); resolve(); }
    });
    child.on('exit', code => { clearTimeout(timer); reject(new Error('child exited early ' + code + ': ' + stderr)); });
  });
  child.removeAllListeners('exit');
  const exited = new Promise(resolve => child.on('exit', resolve));
  child.kill('SIGKILL');
  await exited;
  return child.pid;
}

// Adapter that keeps its own session backup, as the transactional Cocos
// adapters do, and reports the hashes of what it wrote.
function sessionAdapter(alterCopy = false) {
  const backupManager = new BackupManager({ backupDirName: '.opent_fixture_backup' });
  return {
    backupManager,
    apply: async (dir, texts, translations, options) => {
      const made = backupManager.createSessionBackup(dir, FILES.map(f => path.join(dir, f)), { sessionId: options.sessionId });
      if (!made.success) return { success: false, error: made.error };
      if (alterCopy) fs.writeFileSync(path.join(made.sessionBackupDir, 'original', 'data', 'b.json'), 'altered');
      const fileHashes = [];
      for (const relative of FILES) {
        const text = '{"text":"translated ' + relative + '"}';
        fs.writeFileSync(path.join(dir, relative), text);
        fileHashes.push({ path: relative, hash: shaText(text) });
      }
      return { success: true, fileHashes };
    },
  };
}

(async () => {
  await check('a process killed between two writes is recovered by a new process from the recorded copy', async () => {
    const dir = game('crash');
    const journalDir = path.join(root, 'journal-crash');
    const original = Object.fromEntries(FILES.map(f => [f, sha(path.join(dir, f))]));
    const childPid = await crashBetweenWrites(dir, journalDir);
    assert.notEqual(childPid, process.pid);

    // Interrupted state: first file written, second untouched, journal open.
    assert.notEqual(sha(path.join(dir, 'data/a.json')), original['data/a.json']);
    assert.equal(sha(path.join(dir, 'data/b.json')), original['data/b.json']);
    const journal = new TransactionJournal(journalDir);
    const open = journal.listUnfinished();
    assert.equal(open.length, 1);
    assert.equal(open[0].status, 'committing');
    assert.ok(open[0].backupDir && open[0].backupDir.startsWith(path.join(dir, '.ot_tx_backup')));
    assert.deepEqual(open[0].files.map(f => f.originalHash), FILES.map(f => original[f]));

    const results = TX.recoverInterrupted({ journal });
    assert.equal(results.length, 1);
    assert.equal(results[0].status, 'RECOVERED');
    assert.deepEqual(results[0].restored, ['data/a.json']);
    assert.deepEqual(results[0].unchanged, ['data/b.json']);
    for (const f of FILES) assert.equal(sha(path.join(dir, f)), original[f], f + ' must be the original again');
    const record = journal.getTransaction(open[0].id);
    assert.equal(record.status, 'rolled_back');
    assert.ok(record.backupRemoved, 'the journal must say the copy was removed and why');
    assert.equal(fs.existsSync(path.join(dir, '.ot_tx_backup')), false, 'copy removed only after the game matched');

    // A second recovery run finds nothing left to do.
    assert.deepEqual(TX.recoverInterrupted({ journal }), []);
  });

  await check('a copy that no longer matches the original hash is not restored and is kept', async () => {
    const dir = game('tampered');
    const journalDir = path.join(root, 'journal-tampered');
    await crashBetweenWrites(dir, journalDir);
    const journal = new TransactionJournal(journalDir);
    const [open] = journal.listUnfinished();
    fs.writeFileSync(path.join(open.backupDir, 'data', 'a.json'), 'damaged copy');
    const written = sha(path.join(dir, 'data/a.json'));

    const [result] = TX.recoverInterrupted({ journal });
    assert.equal(result.status, 'RECOVERY_FAILED');
    assert.deepEqual(result.failed.map(f => f.file), ['data/a.json']);
    assert.equal(sha(path.join(dir, 'data/a.json')), written, 'the damaged copy must not overwrite the game');
    assert.ok(fs.existsSync(open.backupDir), 'the copy stays for investigation');
    assert.equal(journal.getTransaction(open.id).status, 'failed');
  });

  await check('after a commit the copy is removed only when the session backup holds every original', async () => {
    const dir = game('commit-proven');
    const original = Object.fromEntries(FILES.map(f => [f, sha(path.join(dir, f))]));
    const journal = new TransactionJournal(path.join(root, 'journal-proven'));
    const result = await TX.applyTransaction({ gameDir: dir, texts: [], translations: new Map(), journal,
      adapter: sessionAdapter(), options: { filesToBackup: FILES, sessionId: 'job_100_proven' } });
    assert.equal(result.status, TX.STATUS.COMMITTED, JSON.stringify(result));
    assert.equal(result.txBackup.retained, false, JSON.stringify(result.txBackup));
    assert.equal(result.backupDir, null);
    assert.equal(fs.existsSync(path.join(dir, '.ot_tx_backup')), false);
    for (const f of FILES) {
      assert.equal(sha(path.join(dir, '.opent_fixture_backup', 'sessions', 'job_100_proven', 'original', f)), original[f]);
    }
    assert.ok(journal.getTransaction(result.journalId).backupRemoved);

    // The surviving copy really restores the game.
    const restored = new BackupManager({ backupDirName: '.opent_fixture_backup' }).restoreSessionBackup(dir, { sessionId: 'job_100_proven' });
    assert.equal(restored.success, true, JSON.stringify(restored));
    for (const f of FILES) assert.equal(sha(path.join(dir, f)), original[f]);
  });

  await check('after a commit without a session backup the copy is kept and reported', async () => {
    const dir = game('commit-no-session');
    const journal = new TransactionJournal(path.join(root, 'journal-no-session'));
    const result = await TX.applyTransaction({ gameDir: dir, texts: [], translations: new Map(), journal,
      adapter: { apply: async () => {
        const text = '{"text":"x"}';
        for (const f of FILES) fs.writeFileSync(path.join(dir, f), text);
        return { success: true, fileHashes: FILES.map(f => ({ path: f, hash: shaText(text) })) };
      } },
      options: { filesToBackup: FILES } });
    assert.equal(result.status, TX.STATUS.COMMITTED);
    assert.equal(result.txBackup.retained, true);
    assert.ok(fs.existsSync(path.join(result.backupDir, 'data', 'a.json')));
  });

  await check('after a commit with an altered session copy the transaction copy is kept', async () => {
    const dir = game('commit-altered');
    const journal = new TransactionJournal(path.join(root, 'journal-altered'));
    const result = await TX.applyTransaction({ gameDir: dir, texts: [], translations: new Map(), journal,
      adapter: sessionAdapter(true), options: { filesToBackup: FILES, sessionId: 'job_101_altered' } });
    assert.equal(result.status, TX.STATUS.COMMITTED);
    assert.equal(result.txBackup.retained, true);
    assert.match(result.txBackup.reason, /data\/b\.json/);
    assert.ok(fs.existsSync(path.join(result.backupDir, 'data', 'b.json')));
  });

  fs.rmSync(root, { recursive: true, force: true });
  console.log(`pass=${passes} fail=${failures}`);
  process.exitCode = failures ? 1 : 0;
})();
