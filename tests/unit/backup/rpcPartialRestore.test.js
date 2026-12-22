'use strict';
// Audit 2026-12-06 (A-15, A-04): the "Restore" button calls the RPC
// rollbackGame. A restore that fails part-way must report what was restored,
// what failed and which session is still recoverable, and must not start a
// second restore from another source (the legacy *_bak_* folder).
// Synthetic RPG Maker MV folder only; state isolated by stateBootstrap.

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

let passes = 0;
let failures = 0;
async function check(name, fn) {
  try { await fn(); passes++; console.log('  ok   ' + name); }
  catch (error) { failures++; console.log('  FAIL ' + name + '\n       ' + error.message); }
}
const sha = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'opent-partial-restore-'));

function makeGame(name) {
  const dir = path.join(root, name);
  fs.mkdirSync(path.join(dir, 'data'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'js'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'Game.exe'), 'synthetic');
  fs.writeFileSync(path.join(dir, 'js', 'rpg_core.js'), 'var x = 1;');
  fs.writeFileSync(path.join(dir, 'data', 'System.json'), '{"gameTitle":"Synthetic"}');
  fs.writeFileSync(path.join(dir, 'data', 'Map001.json'), '{"text":"original one"}');
  fs.writeFileSync(path.join(dir, 'data', 'Map002.json'), '{"text":"original two"}');
  fs.writeFileSync(path.join(global.GL_DIR, name + '.gljson'),
    JSON.stringify({ constArgs: { gameExe: path.join(dir, 'Game.exe') } }));
  return dir;
}

(async () => {
  const BackupManager = require('../../../src/core/backup/backupManager');
  const gameService = require('../../../src/core/gameService');
  const { handlers } = require('../../../src/services/rpcHandlers');

  let serviceCalls = 0;
  const originalRollback = gameService.rollback.bind(gameService);
  gameService.rollback = (...args) => { serviceCalls++; return originalRollback(...args); };

  const originalRename = fs.renameSync;
  const failSecond = () => {
    fs.renameSync = (from, to) => {
      if (String(to).endsWith(path.join('data', 'Map002.json'))) {
        throw Object.assign(new Error('EBUSY: synthetic lock on Map002.json'), { code: 'EBUSY' });
      }
      return originalRename(from, to);
    };
  };

  await check('legacy button: partial restore reports restored, failed and the recoverable session, once', async () => {
    const dir = makeGame('partial');
    const one = path.join(dir, 'data', 'Map001.json');
    const two = path.join(dir, 'data', 'Map002.json');
    const before = { one: sha(one), two: sha(two) };
    const backup = new BackupManager().createSessionBackup(dir, [one, two],
      { sessionId: 'job_1000_aaaaaaaa', engine: 'mv' });
    assert.equal(backup.success, true, backup.error);
    fs.writeFileSync(one, '{"text":"translated one"}');
    fs.writeFileSync(two, '{"text":"translated two"}');
    // A legacy folder that must stay untouched by a failed modern restore.
    fs.mkdirSync(path.join(dir, 'data_bak_1'));
    fs.writeFileSync(path.join(dir, 'data_bak_1', 'Map001.json'), '{"text":"legacy"}');

    serviceCalls = 0;
    failSecond();
    let result;
    try { result = await handlers.rollbackGame({ gameKey: 'partial' }); }
    finally { fs.renameSync = originalRename; }

    assert.equal(serviceCalls, 1, 'gameService.rollback must run exactly once');
    assert.equal(result.ok, false);
    assert.notEqual(result.success, true);
    assert.equal(result.status, 'ROLLBACK_PARTIAL');
    assert.match(result.error, /Map002\.json/);
    assert.deepEqual(result.restoredFiles, ['data/Map001.json']);
    assert.deepEqual(result.failedFiles.map(f => f.file), ['data/Map002.json']);
    assert.equal(result.recoverableSessionId, 'job_1000_aaaaaaaa');
    assert.equal(sha(one), before.one, 'first file restored byte for byte');
    assert.equal(fs.readFileSync(two, 'utf8'), '{"text":"translated two"}', 'second file unchanged');
    assert.equal(fs.existsSync(path.join(dir, '.opent_backup', 'sessions', 'job_1000_aaaaaaaa', 'metadata.json')), true,
      'session kept for a later retry');
    assert.equal(fs.existsSync(path.join(dir, 'data_bak_1')), true, 'legacy backup not consumed');

    // Retrying the named session after the lock is gone finishes the restore.
    const retry = await handlers.rollbackGame({ gameKey: 'partial',
      options: { backupStore: 'default', sessionId: result.recoverableSessionId } });
    assert.equal(retry.success, true, retry.error);
    assert.equal(sha(one), before.one);
    assert.equal(sha(two), before.two);
  });

  await check('named session: partial restore names the session and the failed file', async () => {
    const dir = makeGame('named');
    const one = path.join(dir, 'data', 'Map001.json');
    const two = path.join(dir, 'data', 'Map002.json');
    new BackupManager().createSessionBackup(dir, [one, two], { sessionId: 'job_2000_bbbbbbbb', engine: 'mv' });
    fs.writeFileSync(one, 'x'); fs.writeFileSync(two, 'y');
    serviceCalls = 0;
    failSecond();
    let result;
    try { result = await handlers.rollbackGame({ gameKey: 'named', options: { backupStore: 'default', sessionId: 'job_2000_bbbbbbbb' } }); }
    finally { fs.renameSync = originalRename; }
    assert.equal(serviceCalls, 1);
    assert.equal(result.ok, false);
    assert.equal(result.status, 'ROLLBACK_PARTIAL');
    assert.deepEqual(result.restoredFiles, ['data/Map001.json']);
    assert.equal(result.recoverableSessionId, 'job_2000_bbbbbbbb');
  });

  await check('legacy folder is used only when no modern session exists', async () => {
    const dir = makeGame('legacyonly');
    fs.mkdirSync(path.join(dir, 'data_bak_5'));
    for (const name of ['System.json', 'Map001.json', 'Map002.json']) {
      fs.copyFileSync(path.join(dir, 'data', name), path.join(dir, 'data_bak_5', name));
    }
    const original = sha(path.join(dir, 'data', 'Map001.json'));
    fs.writeFileSync(path.join(dir, 'data', 'Map001.json'), '{"text":"translated"}');
    serviceCalls = 0;
    const result = await handlers.rollbackGame({ gameKey: 'legacyonly' });
    assert.equal(serviceCalls, 1, 'modern restore is tried once, then the legacy folder');
    assert.equal(result.ok, true, result.error);
    assert.equal(result.source, 'legacy');
    assert.equal(sha(path.join(dir, 'data', 'Map001.json')), original);
  });

  gameService.rollback = originalRollback;
  fs.rmSync(root, { recursive: true, force: true });
  console.log(`pass=${passes} fail=${failures}`);
  process.exitCode = failures ? 1 : 0;
})();
