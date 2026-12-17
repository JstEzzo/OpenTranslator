'use strict';
// Audit 2026-12-14: save files are copied outside the game folder before a
// translation is written, and only the last copies are kept. Synthetic files only.
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const SaveBackup = require('../../src/core/saveBackup');
let pass = 0, fail = 0;
function check(name, fn) { try { fn(); pass++; console.log('  ok  ', name); } catch (e) { fail++; console.error('FAIL', name, e); } }
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ot-saves-'));
const game = path.join(tmp, 'game'), data = path.join(tmp, 'data');
fs.mkdirSync(path.join(game, 'www', 'save'), { recursive: true });
fs.writeFileSync(path.join(game, 'www', 'save', 'file1.rpgsave'), 'one');
fs.writeFileSync(path.join(game, 'Save01.rvdata2'), 'two');
fs.writeFileSync(path.join(game, 'Game.exe'), 'not a save');
check('MV and Ace saves are found; other files are not', () => {
  assert.deepStrictEqual(SaveBackup.listSaves(game).map(f => f.replace(/\\/g, '/')).sort(), ['Save01.rvdata2', 'www/save/file1.rpgsave']);
});
check('copies go outside the game and only the last ones stay', () => {
  let last;
  for (let i = 0; i < SaveBackup.KEEP + 2; i++) last = SaveBackup.backup(game, data, new Date(Date.UTC(2026, 0, 1, 0, 0, i)));
  assert.strictEqual(last.copied, 2);
  assert.ok(!last.dir.startsWith(game));
  assert.strictEqual(fs.readFileSync(path.join(last.dir, 'www', 'save', 'file1.rpgsave'), 'utf8'), 'one');
  assert.strictEqual(fs.readdirSync(path.dirname(last.dir)).length, SaveBackup.KEEP);
});
check('a game without saves copies nothing', () => {
  const empty = path.join(tmp, 'empty'); fs.mkdirSync(empty);
  assert.strictEqual(SaveBackup.backup(empty, data).copied, 0);
});
fs.rmSync(tmp, { recursive: true, force: true });
console.log(`pass=${pass} fail=${fail}`);
if (fail) process.exitCode = 1;