'use strict';
// Each reason to refuse a backup or a restore, one at a time. Every refusal
// must name its own reason and leave the game and the backup as they were, so
// a guard that stops working is noticed even when a later one also refuses.
// Planted defects in backupManager.js passed every other suite. Synthetic files.
const assert = require('assert');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const BackupManager = require('../../../src/core/backup/backupManager');
const temp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ot-backup-refusals-')));
const manager = new BackupManager();
const sha = text => crypto.createHash('sha256').update(text).digest('hex');
let pass = 0, fail = 0, number = 0;
const check = (name, fn) => {
  try { fn(); pass++; console.log('ok ' + name); } catch (error) { fail++; console.log('FAIL ' + name + ': ' + error.message); }
};
function snapshot(dir, base = dir, found = {}) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) snapshot(file, base, found);
    else if (entry.isFile()) found[path.relative(base, file).replace(/\\/g, '/')] = sha(fs.readFileSync(file));
  }
  return found;
}
// A game with two files, a session that saved them, and then a translation
// that changed both and created a third.
function translated(sessionId = 'job_one') {
  const game = path.join(temp, 'game' + number++);
  fs.mkdirSync(path.join(game, 'data'), { recursive: true });
  fs.writeFileSync(path.join(game, 'data', 'a.json'), 'original a');
  fs.writeFileSync(path.join(game, 'b.json'), 'original b');
  const made = manager.createSessionBackup(game, [path.join(game, 'data', 'a.json'), path.join(game, 'b.json')], { sessionId, createdFiles: ['data/new.json'] });
  assert.strictEqual(made.success, true, made.error);
  fs.writeFileSync(path.join(game, 'data', 'a.json'), 'traduzido a');
  fs.writeFileSync(path.join(game, 'b.json'), 'traduzido b');
  fs.writeFileSync(path.join(game, 'data', 'new.json'), 'novo');
  const session = path.join(game, '.opent_backup', 'sessions', sessionId);
  const manifest = path.join(session, 'metadata.json');
  return { game, session, manifest, edit(change) {
    const metadata = JSON.parse(fs.readFileSync(manifest, 'utf8')); change(metadata); fs.writeFileSync(manifest, JSON.stringify(metadata));
  } };
}
function refused(game, ref, reason) {
  const before = snapshot(temp);
  const result = manager.restoreSessionBackup(game, ref);
  assert.strictEqual(result.success, false, 'the restore was accepted');
  assert.match(String(result.error), reason);
  assert.strictEqual(result.restoredCount, 0);
  assert.deepStrictEqual(snapshot(temp), before, 'something was written');
}
const one = { sessionId: 'job_one' };

check('a good backup comes back byte for byte, the new file goes away and no folder is left', () => {
  const t = translated();
  const result = manager.restoreSessionBackup(t.game, one);
  assert.strictEqual(result.success, true, result.error);
  assert.strictEqual(result.restoredCount, 2);
  assert.strictEqual(result.isPerfectRestore, true);
  assert.deepStrictEqual(result.removedCreatedFiles, ['data/new.json']);
  assert.deepStrictEqual(snapshot(t.game), { 'data/a.json': sha('original a'), 'b.json': sha('original b') });
  assert.ok(!fs.existsSync(path.join(t.game, '.opent_backup')));
});
check('a folder removed after the translation is made again', () => {
  const t = translated();
  fs.rmSync(path.join(t.game, 'data'), { recursive: true });
  assert.strictEqual(manager.restoreSessionBackup(t.game, one).success, true);
  assert.strictEqual(fs.readFileSync(path.join(t.game, 'data', 'a.json'), 'utf8'), 'original a');
});
check('another session stays after one is restored', () => {
  const t = translated();
  assert.strictEqual(manager.createSessionBackup(t.game, [path.join(t.game, 'b.json')], { sessionId: 'job_two' }).success, true);
  assert.strictEqual(manager.restoreSessionBackup(t.game, one).success, true);
  assert.ok(fs.existsSync(path.join(t.game, '.opent_backup', 'sessions', 'job_two', 'metadata.json')));
});
check('a session is found by its backup id and by its transaction id', () => {
  for (const key of ['backupId', 'transactionId']) {
    const t = translated();
    const id = JSON.parse(fs.readFileSync(t.manifest, 'utf8'))[key];
    assert.strictEqual(manager.restoreSessionBackup(t.game, { [key]: id }).success, true, key);
  }
});
check('a damaged copy is refused before the first file is written', () => {
  const t = translated();
  fs.writeFileSync(path.join(t.session, 'original', 'b.json'), 'estragado');
  refused(t.game, one, /hash does not match: b\.json/);
});
check('a missing copy, or one without a hash, is refused', () => {
  const t = translated();
  fs.unlinkSync(path.join(t.session, 'original', 'b.json'));
  refused(t.game, one, /missing or its hash does not match: b\.json/);
  const u = translated();
  u.edit(metadata => { delete metadata.files[1].sha256; });
  refused(u.game, one, /missing or its hash does not match: b\.json/);
});
check('the backup of another game is refused and not listed', () => {
  const t = translated();
  assert.strictEqual(manager.listSessions(t.game).length, 1);
  t.edit(metadata => { metadata.gamePath = path.join(temp, 'other'); });
  refused(t.game, one, /different game directory/);
  assert.deepStrictEqual(manager.listSessions(t.game), []);
});
check('a session whose manifest has another identity is refused and not listed', () => {
  const t = translated();
  t.edit(metadata => { metadata.sessionId = 'job_other'; });
  refused(t.game, one, /identity mismatch: sessionId/);
  assert.deepStrictEqual(manager.listSessions(t.game), []);
});
check('a session that does not exist is refused, and so is a path instead of a name', () => {
  const t = translated();
  refused(t.game, { sessionId: 'job_none' }, /No matching backup session/);
  for (const sessionId of ['..', '../job_one', 'x/job_one']) refused(t.game, { sessionId }, /Invalid backup session identity/);
});
for (const relative of ['../outside.json', 'data/../../outside.json', path.join(temp, 'outside.json'), '', 7]) {
  check('a manifest path outside the game is refused: ' + (typeof relative === 'string' ? relative.replace(temp, '<temp>') || 'empty' : typeof relative), () => {
    fs.writeFileSync(path.join(temp, 'outside.json'), 'of someone else');
    const t = translated();
    t.edit(metadata => { metadata.files[0].relPath = relative; });
    refused(t.game, one, /Invalid path in backup manifest/);
    assert.deepStrictEqual(manager.listSessions(t.game), []);
    const u = translated();
    u.edit(metadata => { metadata.createdFiles = [relative]; });
    refused(u.game, one, /Invalid path in backup manifest/);
    assert.deepStrictEqual(manager.listSessions(u.game), []);
  });
}
check('a file listed twice, or both saved and created, is refused', () => {
  const t = translated();
  t.edit(metadata => { metadata.files.push(metadata.files[0]); });
  refused(t.game, one, /Duplicate path/);
  const u = translated();
  u.edit(metadata => { metadata.createdFiles = ['b.json']; });
  refused(u.game, one, /conflicts with the backup file plan/);
});
check('lists that are not lists, and a created file that is a folder, are refused', () => {
  const t = translated(); t.edit(metadata => { metadata.files = {}; });
  refused(t.game, one, /Invalid backup file manifest/);
  const u = translated(); u.edit(metadata => { metadata.createdFiles = {}; });
  refused(u.game, one, /Invalid created-file manifest/);
  const v = translated(); v.edit(metadata => { metadata.createdFiles = ['data']; });
  refused(v.game, one, /not a regular file/);
});
check('a folder of the game that became a link to elsewhere is refused', () => {
  const t = translated(), elsewhere = path.join(temp, 'elsewhere' + number++);
  fs.renameSync(path.join(t.game, 'data'), elsewhere);
  fs.symlinkSync(elsewhere, path.join(t.game, 'data'), 'junction');
  refused(t.game, one, /Linked restore path/);
  assert.strictEqual(manager.createSessionBackup(t.game, [path.join(t.game, 'data', 'a.json')], { sessionId: 'job_two' }).success, false);
  assert.strictEqual(fs.readFileSync(path.join(elsewhere, 'a.json'), 'utf8'), 'traduzido a');
});
check('a backup is not made over another, of a missing file, of a folder or of a file outside', () => {
  const t = translated(), before = snapshot(temp);
  const make = (files, info) => { const made = manager.createSessionBackup(t.game, files, info); assert.strictEqual(made.success, false); return made.error; };
  const b = path.join(t.game, 'b.json');
  assert.match(make([b], one), /already exists/);
  assert.match(make([path.join(t.game, 'none.json')], { sessionId: 'x1' }), /source is missing/);
  assert.match(make([path.join(t.game, 'data')], { sessionId: 'x2' }), /regular file/);
  assert.match(make([path.join(temp, 'outside.json')], { sessionId: 'x3' }), /Invalid backup path/);
  assert.match(make([b], { sessionId: 'x4', createdFiles: ['b.json'] }), /new file already exists/);
  assert.match(make([b], { sessionId: '../x5' }), /Invalid backup session identity/);
  assert.deepStrictEqual(snapshot(temp), before);
});

fs.rmSync(temp, { recursive: true, force: true });
console.log(`pass=${pass} fail=${fail}`);
process.exitCode = fail ? 1 : 0;
