'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
fs.mkdirSync(path.resolve(__dirname, '../../../scratch'), { recursive: true });
const { backupGameData, restoreGameData } = require('../../../src/core/backup/legacyGameRestore');
let pass = 0, fail = 0;
// The restore button of the app, with an invented game of the library.
async function testOperation() {
  global.log = () => {};
  const { handlers } = require('../../../src/services/rpcHandlers');
  const root = fs.mkdtempSync(path.resolve(__dirname, '../../../scratch/restore-button-')), load = handlers.loadGames;
  try {
    for (const broken of [false, true]) {
      const dir = path.join(root, broken ? 'broken' : 'good');
      fs.mkdirSync(path.join(dir, 'data'), { recursive: true });
      fs.mkdirSync(path.join(dir, 'js', 'plugins', 'sub'), { recursive: true });
      fs.writeFileSync(path.join(dir, 'game.exe'), ''); fs.writeFileSync(path.join(dir, 'data', 'Actors.json'), 'ORIGINAL');
      fs.writeFileSync(path.join(dir, 'js', 'plugins.js'), 'PLUGINS'); fs.writeFileSync(path.join(dir, 'js', 'plugins', 'sub', 'a.js'), 'A');
      const bak = backupGameData(path.join(dir, 'data'));
      const later = path.join(dir, 'data_bak_99999999999999999'), cut = path.join(dir, 'data_bak_1.partial');
      for (const folder of [later, cut]) { fs.mkdirSync(folder); fs.writeFileSync(path.join(folder, 'Actors.json'), 'NOT THE ORIGINAL'); }
      if (broken) fs.writeFileSync(path.join(bak, 'Actors.json'), 'DAMAGED');
      fs.writeFileSync(path.join(dir, 'data', 'Actors.json'), 'TRANSLATED'); fs.writeFileSync(path.join(dir, 'js', 'plugins.js'), 'CHANGED');
      handlers.loadGames = () => ({ games: { g: { constArgs: { gameExe: path.join(dir, 'game.exe') } } } });
      const r = await handlers.restoreOriginalData({ gameKey: 'g' });
      const now = fs.readFileSync(path.join(dir, 'data', 'Actors.json'), 'utf8');
      if (broken) { assert.strictEqual(r.ok, false); assert.strictEqual(now, 'TRANSLATED'); assert(fs.existsSync(bak)); }
      else {
        assert.strictEqual(r.ok, true, r.error); assert.strictEqual(now, 'ORIGINAL');
        assert.deepStrictEqual(fs.readdirSync(path.join(dir, 'data')), ['Actors.json']);
        assert.strictEqual(fs.readFileSync(path.join(dir, 'js', 'plugins.js'), 'utf8'), 'PLUGINS');
        assert(fs.existsSync(later + '.restored') && fs.existsSync(cut), 'the other copies are kept');
        assert.strictEqual((await handlers.restoreOriginalData({ gameKey: 'g' })).ok, false, 'a second restore has nothing to do');
      }
      pass++; console.log('ok restore button, ' + (broken ? 'damaged copy' : 'good copy'));
    }
  } finally { handlers.loadGames = load; fs.rmSync(root, { recursive: true, force: true }); }
}
const root = fs.mkdtempSync(path.resolve(__dirname, '../../../scratch/restore-test-'));
function game() {
  const dir = fs.mkdtempSync(path.join(root, 'game-'));
  fs.mkdirSync(path.join(dir, 'data', 'empty'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'js', 'plugins'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'data', 'Actors.json'), 'ORIGINAL');
  fs.writeFileSync(path.join(dir, 'index.html'), '<head></head>');
  fs.writeFileSync(path.join(dir, 'js', 'plugins.js'), 'PLUGINS');
  fs.writeFileSync(path.join(dir, 'js', 'plugins', 'existing.js'), 'PLUGIN');
  return dir;
}
function test(name, fn) { try { fn(); pass++; console.log('ok ' + name); } catch (e) { fail++; console.error('FAIL ' + name, e); } }
try {
  test('round trip restores data, HTML, plugins and empty directories; retains original backup', () => {
    const dir = game(); fs.writeFileSync(path.join(dir, 'CheatOverlay.js'), 'USER OVERLAY');
    const bak = backupGameData(path.join(dir, 'data'));
    fs.writeFileSync(path.join(dir, 'data', 'Actors.json'), 'TRANSLATED');
    fs.writeFileSync(path.join(dir, 'index.html'), 'INJECTED'); fs.writeFileSync(path.join(dir, 'CheatOverlay.js'), 'NEW');
    const r = restoreGameData(bak); assert.strictEqual(r.ok, true); assert.strictEqual(r.verified, true);
    assert.strictEqual(fs.readFileSync(path.join(dir, 'data', 'Actors.json'), 'utf8'), 'ORIGINAL');
    assert.strictEqual(fs.readFileSync(path.join(dir, 'index.html'), 'utf8'), '<head></head>');
    assert.strictEqual(fs.readFileSync(path.join(dir, 'CheatOverlay.js'), 'utf8'), 'USER OVERLAY');
    assert(fs.existsSync(path.join(dir, 'data', 'empty'))); assert(fs.existsSync(r.backupPreservedAt));
    assert(!fs.existsSync(path.join(dir, 'data', 'plugins.js_bak')));
    assert(!fs.existsSync(path.join(dir, 'data', '.ot_backup_manifest.json')));
  });
  test('corrupt original backup is rejected before replacing live data', () => {
    const dir = game(); const bak = backupGameData(path.join(dir, 'data'));
    fs.writeFileSync(path.join(bak, 'Actors.json'), 'CORRUPT');
    fs.writeFileSync(path.join(dir, 'data', 'Actors.json'), 'CURRENT');
    const r = restoreGameData(bak); assert.strictEqual(r.ok, false);
    assert.strictEqual(fs.readFileSync(path.join(dir, 'data', 'Actors.json'), 'utf8'), 'CURRENT'); assert(fs.existsSync(bak));
  });
  test('corruption during restore copy leaves live data untouched', () => {
    const dir = game(); const bak = backupGameData(path.join(dir, 'data')); const copy = fs.copyFileSync;
    fs.writeFileSync(path.join(dir, 'data', 'Actors.json'), 'CURRENT');
    try {
      fs.copyFileSync = (src, dst) => { copy(src, dst); if (String(dst).includes('.ot_restore_')) fs.writeFileSync(dst, 'CORRUPT'); };
      assert.strictEqual(restoreGameData(bak).ok, false);
      assert.strictEqual(fs.readFileSync(path.join(dir, 'data', 'Actors.json'), 'utf8'), 'CURRENT');
    } finally { fs.copyFileSync = copy; }
  });
  test('invalid backup name does not delete the target directory', () => {
    const dir = game(); assert.strictEqual(restoreGameData(path.join(dir, 'data')).ok, false);
    assert.strictEqual(fs.readFileSync(path.join(dir, 'data', 'Actors.json'), 'utf8'), 'ORIGINAL');
  });
  test('new injected overlay removed when no previous overlay existed', () => {
    const dir = game(); const bak = backupGameData(path.join(dir, 'data'));
    fs.writeFileSync(path.join(dir, 'CheatOverlay.js'), 'INJECTED');
    assert.strictEqual(restoreGameData(bak).ok, true); assert(!fs.existsSync(path.join(dir, 'CheatOverlay.js')));
  });
  test('partial HTML copy failure preserves recovery data and does not claim success', () => {
    const dir = game(); const bak = backupGameData(path.join(dir, 'data')); const copy = fs.copyFileSync;
    try {
      fs.copyFileSync = (src, dst) => { if (path.basename(src) === 'index.html') throw new Error('disk failure'); copy(src, dst); };
      const r = restoreGameData(bak); assert.strictEqual(r.ok, false); assert(fs.existsSync(bak));
      assert(fs.existsSync(r.previousDataPreservedAt));
    } finally { fs.copyFileSync = copy; }
  });
  test('a copy cut short is never offered for restoring', () => {
    const dir = game(), write = fs.writeFileSync;
    try {
      fs.writeFileSync = (file, ...rest) => { if (String(file).endsWith('.ot_backup_manifest.json')) throw new Error('power cut'); return write(file, ...rest); };
      assert.throws(() => backupGameData(path.join(dir, 'data')), /power cut/);
    } finally { fs.writeFileSync = write; }
    assert.deepStrictEqual(fs.readdirSync(dir).filter(name => /_bak_\d+$/.test(name)), []);
  });
  test('an old copy without its list is refused when files are missing', () => {
    const dir = game(), bak = path.join(dir, 'data_bak_1700000000000');
    fs.writeFileSync(path.join(dir, 'data', 'Map001.json'), 'MAP');
    fs.mkdirSync(bak); fs.writeFileSync(path.join(bak, 'Actors.json'), 'ORIGINAL');
    const r = restoreGameData(bak);
    assert.strictEqual(r.ok, false); assert.match(r.error, /Map001/);
    assert.strictEqual(fs.readFileSync(path.join(dir, 'data', 'Map001.json'), 'utf8'), 'MAP'); assert(fs.existsSync(bak));
  });
  test('restoring an old copy without its list keeps the replaced data', () => {
    const dir = game(), bak = path.join(dir, 'data_bak_1700000000000');
    fs.cpSync(path.join(dir, 'data'), bak, { recursive: true });
    fs.writeFileSync(path.join(dir, 'data', 'Actors.json'), 'TRANSLATED');
    const r = restoreGameData(bak);
    assert.strictEqual(r.ok, true, r.error); assert.strictEqual(r.verified, false);
    assert.strictEqual(fs.readFileSync(path.join(dir, 'data', 'Actors.json'), 'utf8'), 'ORIGINAL');
    assert.strictEqual(fs.readFileSync(path.join(r.previousDataPreservedAt, 'Actors.json'), 'utf8'), 'TRANSLATED');
  });
} finally { fs.rmSync(root, { recursive: true, force: true }); }
testOperation().catch(e => { fail++; console.error('FAIL restore button', e); }).finally(() => {
console.log(`pass=${pass} fail=${fail}`); process.exitCode = fail ? 1 : 0;
});

