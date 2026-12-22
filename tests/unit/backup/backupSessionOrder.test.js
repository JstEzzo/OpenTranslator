'use strict';
// Audit 2026-12-06 (A-04): "restore the newest session" must follow the
// recorded creation time, not the alphabetical order of session folders.
// A named restore selects exactly that session. Restored bytes are checked by
// SHA-256. Synthetic folders only.

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const BackupManager = require('../../../src/core/backup/backupManager');

let passes = 0;
let failures = 0;
function check(name, fn) {
  try { fn(); passes++; console.log('  ok   ' + name); }
  catch (error) { failures++; console.log('  FAIL ' + name + '\n       ' + error.message); }
}
const sha = value => crypto.createHash('sha256').update(value).digest('hex');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'opent-session-order-'));

// Two sessions of the same file: the first run saved "v0" (the original), the
// second, later run saved "v1". "session_..." sorts after "job_..." even
// though here it is the OLDER one.
function game(name, { olderId, newerId, olderTime, newerTime, dropCreatedAt = false }) {
  const dir = path.join(root, name);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'text.json');
  const manager = new BackupManager();
  fs.writeFileSync(file, 'v0');
  assert.equal(manager.createSessionBackup(dir, [file], { sessionId: olderId }).success, true);
  fs.writeFileSync(file, 'v1');
  assert.equal(manager.createSessionBackup(dir, [file], { sessionId: newerId }).success, true);
  fs.writeFileSync(file, 'v2');
  for (const [id, time] of [[olderId, olderTime], [newerId, newerTime]]) {
    const meta = path.join(dir, '.opent_backup', 'sessions', id, 'metadata.json');
    const data = JSON.parse(fs.readFileSync(meta, 'utf8'));
    if (dropCreatedAt) delete data.createdAt; else data.createdAt = new Date(time).toISOString();
    fs.writeFileSync(meta, JSON.stringify(data));
  }
  return { dir, file, manager };
}

check('newest by createdAt, even when its name sorts first', () => {
  const g = game('created', { olderId: 'session_1700000000000_aaaaaa', newerId: 'job_1800000000000_bbbbbbbb',
    olderTime: 1700000000000, newerTime: 1800000000000 });
  const result = g.manager.restoreSessionBackup(g.dir, {});
  assert.equal(result.success, true, result.error);
  assert.equal(result.sessionId, 'job_1800000000000_bbbbbbbb');
  assert.equal(sha(fs.readFileSync(g.file)), sha('v1'));
  const second = g.manager.restoreSessionBackup(g.dir, {});
  assert.equal(second.sessionId, 'session_1700000000000_aaaaaa');
  assert.equal(sha(fs.readFileSync(g.file)), sha('v0'), 'two restores in a row reach the original');
});

check('named restore selects exactly that session', () => {
  const g = game('named', { olderId: 'session_1700000000000_cccccc', newerId: 'job_1800000000000_dddddddd',
    olderTime: 1700000000000, newerTime: 1800000000000 });
  const result = g.manager.restoreSessionBackup(g.dir, { sessionId: 'session_1700000000000_cccccc' });
  assert.equal(result.success, true, result.error);
  assert.equal(result.sessionId, 'session_1700000000000_cccccc');
  assert.equal(sha(fs.readFileSync(g.file)), sha('v0'));
  assert.equal(fs.existsSync(path.join(g.dir, '.opent_backup', 'sessions', 'job_1800000000000_dddddddd')), true,
    'the other session is untouched');
});

check('older backups without createdAt fall back to the stamp in the session name', () => {
  const g = game('stamp', { olderId: 'session_1700000000000_eeeeee', newerId: 'job_1800000000000_ffffffff',
    dropCreatedAt: true });
  const result = g.manager.restoreSessionBackup(g.dir, {});
  assert.equal(result.success, true, result.error);
  assert.equal(result.sessionId, 'job_1800000000000_ffffffff');
});

check('order that cannot be established lists the candidates and changes nothing', () => {
  const g = game('ambiguous', { olderId: 'manual-a', newerId: 'manual-b', dropCreatedAt: true });
  const result = g.manager.restoreSessionBackup(g.dir, {});
  assert.equal(result.success, false);
  assert.equal(result.code, 'AMBIGUOUS_BACKUP_SESSION');
  assert.deepEqual(result.candidates.map(c => c.sessionId).sort(), ['manual-a', 'manual-b']);
  assert.equal(fs.readFileSync(g.file, 'utf8'), 'v2', 'no file restored');
});

check('a single session is restored even without any time', () => {
  const dir = path.join(root, 'single');
  fs.mkdirSync(dir);
  const file = path.join(dir, 'a.txt');
  fs.writeFileSync(file, 'orig');
  const manager = new BackupManager();
  manager.createSessionBackup(dir, [file], { sessionId: 'manual-only' });
  const meta = path.join(dir, '.opent_backup', 'sessions', 'manual-only', 'metadata.json');
  const data = JSON.parse(fs.readFileSync(meta, 'utf8')); delete data.createdAt; fs.writeFileSync(meta, JSON.stringify(data));
  fs.writeFileSync(file, 'changed');
  const result = manager.restoreSessionBackup(dir, {});
  assert.equal(result.success, true, result.error);
  assert.equal(sha(fs.readFileSync(file)), sha('orig'));
});

fs.rmSync(root, { recursive: true, force: true });
console.log(`pass=${passes} fail=${failures}`);
process.exitCode = failures ? 1 : 0;
