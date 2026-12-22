'use strict';
// Audit 2026-12-06 (A-30): a write cut by a crash is undone when the
// application starts, and before any new write on the same game. Recovery
// runs only under the game's lock: a transaction of a live process is left
// alone, a folder that is not reachable keeps its journal for later, and a
// translation does not start on top of a write that could not be undone.
// A real child process is killed between two writes; synthetic folders only.

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const repo = path.resolve(__dirname, '../../..');
const TX = require('../../../src/core/backup/applyTransaction');
const { TransactionJournal } = require('../../../src/core/backup/transactionJournal');
const defaultJournal = require('../../../src/core/backup/transactionJournal');
const lock = require('../../../src/core/backup/gameMutationLock');

let passes = 0, failures = 0;
async function check(name, fn) {
  try { await fn(); passes++; console.log('  ok   ' + name); }
  catch (error) { failures++; console.log('  FAIL ' + name + '\n       ' + error.message); }
}
const sha = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'opent-startup-recovery-'));
const FILES = ['data/a.json', 'data/b.json'];
const ORIGINAL = { 'data/a.json': '{"text":"Open the gate"}', 'data/b.json': '{"text":"Return home"}' };

function game(name) {
  const dir = path.join(root, name);
  fs.mkdirSync(path.join(dir, 'data'), { recursive: true });
  for (const [rel, text] of Object.entries(ORIGINAL)) fs.writeFileSync(path.join(dir, rel), text);
  return dir;
}
const originalHashes = dir => FILES.map(rel => sha(path.join(dir, rel)));
const expected = FILES.map(rel => crypto.createHash('sha256').update(ORIGINAL[rel]).digest('hex'));

// A child process starts a transaction, writes a.json and is killed before b.json.
async function crashBetweenWrites(dir, journalDir) {
  const script = path.join(root, 'crash-' + path.basename(dir) + '.js');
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
    child.stdout.on('data', chunk => { if (String(chunk).includes('WROTE_FIRST')) { clearTimeout(timer); resolve(); } });
    child.on('exit', code => { clearTimeout(timer); reject(new Error('child exited early ' + code + ': ' + stderr)); });
  });
  child.removeAllListeners('exit');
  const exited = new Promise(resolve => child.on('exit', resolve));
  child.kill('SIGKILL');
  await exited;
}

// A second live process that holds a game's lock until told to stop.
async function holdLock(dir) {
  const script = path.join(root, 'hold-' + path.basename(dir) + '.js');
  fs.writeFileSync(script, `
    const lock = require(${JSON.stringify(path.join(repo, 'src/core/backup/gameMutationLock'))});
    lock.acquire(${JSON.stringify(dir)});
    process.stdout.write('LOCKED\\n');
    setInterval(() => {}, 1000);
  `);
  const child = spawn(process.execPath, ['--require', path.join(repo, 'tests/stateBootstrap.js'), script],
    { cwd: repo, stdio: ['ignore', 'pipe', 'pipe'] });
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('lock holder never started')), 20000);
    child.stdout.on('data', chunk => { if (String(chunk).includes('LOCKED')) { clearTimeout(timer); resolve(); } });
  });
  return async () => { const exited = new Promise(r => child.on('exit', r)); child.kill('SIGKILL'); await exited; };
}

(async () => {
  const journalDir = path.join(root, 'journal');
  const journal = new TransactionJournal(journalDir);
  const crashed = game('Crashed');
  const busy = game('Busy');
  const away = game('Away');
  await crashBetweenWrites(crashed, journalDir);
  await crashBetweenWrites(busy, journalDir);
  await crashBetweenWrites(away, journalDir);
  const moved = away + '-moved';
  fs.renameSync(away, moved);
  const stopHolder = await holdLock(busy);
  const logs = [];
  let first;

  await check('startup: the crashed game is restored to the original bytes', () => {
    assert.notDeepEqual(originalHashes(crashed), expected, 'fixture: the first write happened');
    first = TX.recoverAtStartup({ journal, lock, log: (level, message) => logs.push(level + ' ' + message) });
    const outcome = first.find(r => r.gamePath === crashed);
    assert.equal(outcome.status, 'RECOVERED');
    assert.deepEqual(outcome.restored, ['data/a.json']);
    assert.deepEqual(originalHashes(crashed), expected);
    assert.ok(logs.some(line => /Gravação interrompida desfeita/.test(line)));
  });

  await check('startup: a game locked by a live process is not touched', () => {
    const outcome = first.find(r => r.gamePath === busy);
    assert.equal(outcome.status, 'SKIPPED_BUSY');
    assert.notDeepEqual(originalHashes(busy), expected, 'its files were left as they were');
    assert.ok(journal.listUnfinished().some(r => path.resolve(r.gamePath) === busy), 'its journal is still open');
  });

  await check('startup: an unreachable folder keeps its journal for the next start', () => {
    const outcome = first.find(r => r.gamePath === away);
    assert.equal(outcome.status, 'GAME_MISSING');
    assert.ok(journal.listUnfinished().some(r => path.resolve(r.gamePath) === away));
  });

  await check('next start: the freed game and the folder that came back are recovered', async () => {
    await stopHolder();
    fs.renameSync(moved, away);
    const again = TX.recoverAtStartup({ journal, lock });
    assert.deepEqual(again.map(r => r.status).sort(), ['RECOVERED', 'RECOVERED']);
    assert.deepEqual(originalHashes(busy), expected);
    assert.deepEqual(originalHashes(away), expected);
    assert.equal(journal.listUnfinished().length, 0);
    assert.ok(!fs.existsSync(path.join(crashed, '.ot_tx_backup')), 'copy removed after a verified recovery');
  });

  // Before a new write: the default journal, as the job uses it.
  const service = require('../../../src/core/gameService');
  const pipelineRun = service.pipeline.run;
  await check('before a translation: the interrupted write is undone first', async () => {
    const dir = game('BeforeTranslate');
    await crashBetweenWrites(dir, defaultJournal.storageDir);
    let seen = null;
    service.pipeline.run = async () => { seen = originalHashes(dir); return { success: true, ran: true }; };
    const res = await service.applyTranslation(dir);
    assert.equal(res.ran, true);
    assert.deepEqual(seen, expected, 'the pipeline started on the original files');
  });

  await check('before a translation: a write that cannot be undone blocks it', async () => {
    const dir = game('CopyAltered');
    await crashBetweenWrites(dir, defaultJournal.storageDir);
    const record = defaultJournal.listUnfinished().find(r => path.resolve(r.gamePath) === dir);
    fs.writeFileSync(path.join(record.backupDir, 'data', 'a.json'), 'altered copy');
    let ran = false;
    service.pipeline.run = async () => { ran = true; return { success: true }; };
    const res = await service.applyTranslation(dir);
    assert.equal(ran, false, 'nothing new is written');
    assert.equal(res.success, false);
    assert.equal(res.status, 'INTERRUPTED_WRITE_NOT_RECOVERED');
    assert.match(res.error, /não pôde ser desfeita/);
    assert.ok(fs.existsSync(record.backupDir), 'the copy is kept for investigation');
  });
  service.pipeline.run = pipelineRun;

  await check('RPC getStartupRecovery reports what the start did', () => {
    global.STARTUP_RECOVERY = { checkedAt: '2026-12-06T12:00:00.000Z', results: first };
    const { handlers } = require('../../../src/services/rpcHandlers');
    const r = handlers.getStartupRecovery();
    assert.equal(r.recovered, 1);
    assert.equal(r.skipped, 2);
    assert.equal(r.notRecovered, 0);
    assert.equal(r.results.length, 3);
  });

  await check('server.js runs the recovery before it starts listening', () => {
    const source = fs.readFileSync(path.join(repo, 'server.js'), 'utf8');
    const recovery = source.indexOf('recoverAtStartup(');
    assert.ok(recovery > 0 && recovery < source.indexOf('tryListen(global.PORT)'));
  });

  console.log(`pass=${passes} fail=${failures}`);
  process.exitCode = failures ? 1 : 0;
})().catch(error => { console.error(error); console.log(`pass=${passes} fail=${failures + 1}`); process.exitCode = 1; })
  .finally(() => {
    try { require('../../../src/services/cache').closeDb(); } catch (_) { /* not opened */ }
    setTimeout(() => { try { fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 }); } catch (_) { /* temp only */ } process.exit(process.exitCode); }, 200);
  });
