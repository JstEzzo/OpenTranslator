'use strict';
// Audit 2026-12-15: translating a game that was already translated took the
// translation as the source, and needed a manual rollback first. A new
// translation undoes every earlier session, newest first. Synthetic folder.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const BackupManager = require('../../../src/core/backup/backupManager');
const gameService = require('../../../src/core/gameService');

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ot-restore-prev-'));
  const file = path.join(dir, 'data.json');
  fs.writeFileSync(file, '"original"');
  const manager = new BackupManager();
  const wait = () => new Promise(resolve => setTimeout(resolve, 25));
  // First translation, then a second one over it (no rollback in between).
  assert.strictEqual(manager.createSessionBackup(dir, [file], { sessionId: 'job_1_aaaaaaaa', engine: 'rpgmaker' }).success, true);
  fs.writeFileSync(file, '"first translation"');
  await wait();
  assert.strictEqual(manager.createSessionBackup(dir, [file], { sessionId: 'job_2_bbbbbbbb', engine: 'rpgmaker' }).success, true);
  fs.writeFileSync(file, '"second translation"');

  const result = await gameService.restorePreviousTranslations(dir, null);
  assert.strictEqual(result.ok, true, result.error);
  assert.deepStrictEqual(result.restored, ['job_2_bbbbbbbb', 'job_1_aaaaaaaa']);
  assert.strictEqual(fs.readFileSync(file, 'utf8'), '"original"');
  assert.strictEqual(manager.listSessions(dir).length, 0);
  console.log('  ok   every earlier translation is undone, newest first, back to the original');

  const again = await gameService.restorePreviousTranslations(dir, null);
  assert.deepStrictEqual(again, { ok: true, restored: [] });
  console.log('  ok   a game never translated is left as it is');
  console.log('pass=2 fail=0');
})().catch(error => { console.error(error); console.log('pass=0 fail=1'); process.exit(1); });
