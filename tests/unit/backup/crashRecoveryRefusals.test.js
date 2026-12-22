'use strict';
// What crash recovery must refuse to do: touch a file outside the game, trust
// a damaged copy, or delete the only good copy. Planted defects in
// applyTransaction.js passed every other suite. Synthetic files, mock journal.
const assert = require('assert');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const TX = require('../../../src/core/backup/applyTransaction');
const temp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ot-crash-refusals-')));
const sha = text => crypto.createHash('sha256').update(text).digest('hex');
let pass = 0, fail = 0, number = 0;
const check = async (name, fn) => {
  try { await fn(); pass++; console.log('ok ' + name); } catch (error) { fail++; console.log('FAIL ' + name + ': ' + error.message); }
};
function crashed(change = () => {}) {
  const game = path.join(temp, 'game' + number++), backupDir = path.join(game, '.ot_tx_backup', 'tx1');
  fs.mkdirSync(backupDir, { recursive: true });
  for (const name of ['a.json', 'b.json']) fs.writeFileSync(path.join(backupDir, name), 'original ' + name);
  fs.writeFileSync(path.join(game, 'a.json'), 'half written');
  fs.writeFileSync(path.join(game, 'b.json'), 'original b.json');
  const record = { id: 'tx1', gamePath: game, backupDir, files: ['a.json', 'b.json'].map(name => ({ relativePath: name, originalHash: sha('original ' + name) })) };
  const calls = [];
  const journal = { listUnfinished: () => [record], setRolledBack: id => calls.push('rolledBack ' + id), setFailed: id => calls.push('failed ' + id), setBackupRemoved: id => calls.push('removed ' + id) };
  const made = { game, backupDir, record, calls, journal, read: name => fs.readFileSync(path.join(game, name), 'utf8') };
  change(made);
  return made;
}

(async () => {
  await check('a half-written file goes back, an untouched one is left, and the copy is removed at the end', () => {
    const c = crashed();
    const [result] = TX.recoverInterrupted({ journal: c.journal });
    assert.strictEqual(result.status, 'RECOVERED');
    assert.deepStrictEqual([result.restored, result.unchanged, result.failed], [['a.json'], ['b.json'], []]);
    assert.strictEqual(c.read('a.json'), 'original a.json');
    assert.ok(!fs.existsSync(c.backupDir));
    assert.deepStrictEqual(c.calls, ['rolledBack tx1', 'removed tx1']);
  });
  await check('a damaged copy is not written, and is kept', () => {
    const c = crashed(made => fs.writeFileSync(path.join(made.backupDir, 'a.json'), 'damaged'));
    const [result] = TX.recoverInterrupted({ journal: c.journal });
    assert.strictEqual(result.status, 'RECOVERY_FAILED');
    assert.match(result.failed[0].error, /does not match the original hash/);
    assert.strictEqual(c.read('a.json'), 'half written');
    assert.ok(fs.existsSync(c.backupDir));
    assert.deepStrictEqual(c.calls, ['failed tx1']);
  });
  await check('a file without a recorded hash is not guessed', () => {
    const c = crashed(made => { delete made.record.files[0].originalHash; });
    assert.match(TX.recoverInterrupted({ journal: c.journal })[0].failed[0].error, /no original hash/);
    assert.strictEqual(c.read('a.json'), 'half written');
  });
  await check('a recorded path outside the game is never written', () => {
    const outside = path.join(temp, 'outside.json');
    fs.writeFileSync(outside, 'of someone else');
    const c = crashed(made => { made.record.files = [{ relativePath: '../outside.json', originalHash: sha('evil') }]; fs.writeFileSync(path.join(made.backupDir, '..', 'outside.json'), 'evil'); });
    const [result] = TX.recoverInterrupted({ journal: c.journal });
    assert.strictEqual(result.status, 'RECOVERY_FAILED');
    assert.match(result.failed[0].error, /escapes/);
    assert.strictEqual(fs.readFileSync(outside, 'utf8'), 'of someone else');
  });
  await check('a copy outside the game, or none, is reported and never used or removed', () => {
    const elsewhere = path.join(temp, 'elsewhere'); fs.mkdirSync(elsewhere); fs.writeFileSync(path.join(elsewhere, 'a.json'), 'original a.json');
    for (const [backupDir, reason] of [[elsewhere, /outside the game/], [null, /no copy/]]) {
      const c = crashed(made => { made.record.backupDir = backupDir; });
      const [result] = TX.recoverInterrupted({ journal: c.journal });
      assert.strictEqual(result.status, 'NO_USABLE_COPY'); assert.match(result.reason, reason);
      assert.strictEqual(c.read('a.json'), 'half written');
    }
    assert.ok(fs.existsSync(path.join(elsewhere, 'a.json')));
  });
  await check('unreadable journal records are reported', () => {
    const corrupt = [{ file: 'x.json' }];
    const journal = { listUnfinished: () => Object.assign([], { corrupt }) };
    assert.strictEqual(TX.recoverInterrupted({ journal }).corrupt, corrupt);
    const lines = [];
    assert.strictEqual(TX.recoverAtStartup({ journal, lock: {}, log: (level, text) => lines.push(level + ' ' + text) }).corrupt, corrupt);
    assert.ok(lines.some(line => /^error .*x\.json/.test(line)));
  });
  await check('without an adapter, the rollback uses the copy, checks it and refuses paths outside', async () => {
    const c = crashed();
    const good = await TX.rollback(c.game, {}, { files: ['a.json'], backupDir: c.backupDir }, null);
    assert.deepStrictEqual([good.ok, good.restored], [true, 1]);
    assert.strictEqual(c.read('a.json'), 'original a.json');
    const outside = path.join(temp, 'outside2.json'); fs.writeFileSync(outside, 'of someone else');
    fs.writeFileSync(path.join(c.backupDir, '..', 'outside2.json'), 'evil');
    const bad = await TX.rollback(c.game, {}, { files: ['../outside2.json', 'none.json'], backupDir: c.backupDir }, null);
    assert.deepStrictEqual([bad.ok, bad.failed], [false, ['../outside2.json', 'none.json']]);
    assert.strictEqual(fs.readFileSync(outside, 'utf8'), 'of someone else');
    const none = await TX.rollback(c.game, {}, { files: ['a.json'] }, null);
    assert.deepStrictEqual([none.attempted, none.ok], [false, false]);
  });
  fs.rmSync(temp, { recursive: true, force: true });
  console.log(`pass=${pass} fail=${fail}`);
  process.exitCode = fail ? 1 : 0;
})();
