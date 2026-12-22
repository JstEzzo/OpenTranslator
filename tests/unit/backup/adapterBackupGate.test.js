'use strict';
// Audit 2026-12-05 (F02/F07): adapters that write game files must stop when
// their backup fails, and a rollback that names a session must restore only
// that session. Before the fix, Cocos2d-x, Cocos Creator, Defold, GameMaker,
// Unreal and Electron (unpacked) ignored a failed backup and wrote anyway,
// and their rollback restored the newest session of an earlier translation.
// Synthetic folders only; no real game is touched.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'opent-backup-gate-'));
let failures = 0;
let passes = 0;
async function check(name, fn) {
  try { await fn(); passes++; console.log('  ok   ' + name); }
  catch (error) { failures++; console.log('  FAIL ' + name + '\n       ' + error.message); }
}
function folder(name, files) {
  const dir = path.join(root, name);
  for (const [relative, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, relative)), { recursive: true });
    fs.writeFileSync(path.join(dir, relative), content);
  }
  return dir;
}
const read = (dir, relative) => fs.readFileSync(path.join(dir, relative), 'utf8');
const failingBackup = () => ({ success: false, backupId: '', sessionId: '', count: 0, error: 'synthetic disk full' });

const cases = [
  ['cocos2dx', require('../../../src/engines/cocos/cocos2dxAdapter'), 'lang.json', { file: 'lang.json', key: 'hello', format: 'json' }],
  ['cocos_creator', require('../../../src/engines/cocos/cocosCreatorAdapter'), 'i18n.json', { file: 'i18n.json', key: 'hello' }],
  ['defold', require('../../../src/engines/defold/defoldAdapter'), 'text.json', { file: 'text.json', key: 'hello' }],
  ['gamemaker', require('../../../src/engines/gamemaker/gameMakerAdapter'), 'lang.json', { file: 'lang.json', key: 'hello', format: 'json' }],
  ['generic', require('../../../src/engines/generic/genericAdapter'), 'lang.json', { file: 'lang.json', key: 'hello', keys: ['hello'] }],
];

(async () => {
  for (const [name, Adapter, file, shape] of cases) {
    await check(name + ': failed backup leaves the game file untouched', async () => {
      const dir = folder(name + '-gate', { [file]: JSON.stringify({ hello: 'Hello there' }) });
      const before = read(dir, file);
      const adapter = new Adapter();
      adapter.backupManager.createBackup = failingBackup;
      adapter.backupManager.createSessionBackup = failingBackup;
      const text = { id: 't1', original: 'Hello there', clean: 'Hello there', sourceValue: 'Hello there', tokens: [], ...shape };
      const result = await adapter.apply(dir, [text], new Map([['t1', 'Olá']]), { sessionId: 'job_1_aaaaaaaa' });
      assert.equal(result.success, false, 'apply must fail when the backup fails');
      assert.equal(read(dir, file), before, 'game file changed without a backup');
    });

    await check(name + ': rollback for a named session does not restore another session', async () => {
      const dir = folder(name + '-session', { [file]: JSON.stringify({ hello: 'Hello there' }) });
      const adapter = new Adapter();
      // An earlier translation left its own verified session.
      const earlier = adapter.backupManager.createSessionBackup(dir, [path.join(dir, file)], { sessionId: 'job_1_bbbbbbbb' });
      assert.equal(earlier.success, true);
      fs.writeFileSync(path.join(dir, file), JSON.stringify({ hello: 'Olá (tradução anterior)' }));
      const translated = read(dir, file);
      const result = await adapter.rollback(dir, { sessionId: 'job_2_cccccccc' });
      assert.notEqual(result.success, true, 'rollback claimed a session that does not exist');
      assert.equal(read(dir, file), translated, 'rollback restored the earlier session');
      assert.equal(adapter.backupManager.listSessions(dir).length, 1, 'the earlier backup was consumed');
    });

    await check(name + ': apply backs up under the job session and rollback restores it', async () => {
      const dir = folder(name + '-roundtrip', { [file]: JSON.stringify({ hello: 'Hello there' }) });
      const before = read(dir, file);
      const adapter = new Adapter();
      const text = { id: 't1', original: 'Hello there', clean: 'Hello there', sourceValue: 'Hello there', tokens: [], ...shape };
      const applied = await adapter.apply(dir, [text], new Map([['t1', 'Olá']]), { sessionId: 'job_3_dddddddd' });
      assert.equal(applied.success, true, applied.error || 'apply failed');
      assert.notEqual(read(dir, file), before);
      assert.deepEqual(adapter.backupManager.listSessions(dir).map(s => s.sessionId), ['job_3_dddddddd']);
      const restored = await adapter.rollback(dir, { sessionId: 'job_3_dddddddd' });
      assert.equal(restored.success, true, restored.detail || 'rollback failed');
      assert.equal(read(dir, file), before);
    });
  }

  await check('unreal: failed backup stops before any write', async () => {
    const Adapter = require('../../../src/engines/unreal/unrealAdapter');
    const dir = folder('unreal-gate', { 'Game.locres': 'not a locres' });
    const adapter = new Adapter();
    adapter.backupManager.createBackup = failingBackup;
    const text = { id: 'u1', file: 'Game.locres', format: 'locres', namespace: 'ns', key: 'k', original: 'Hi', clean: 'Hi', tokens: [] };
    const result = await adapter.apply(dir, [text], new Map([['u1', 'Oi']]), { sessionId: 'job_4_eeeeeeee' });
    assert.equal(result.success, false);
    assert.match(String(result.error), /backup/i, 'the failure must name the backup');
  });

  await check('electron unpacked: apply is backed up per file and rollback restores it', async () => {
    const Adapter = require('../../../src/engines/electron/electronAdapter');
    const dir = folder('electron-unpacked', { 'resources/app/locales/en.json': JSON.stringify({ menu: { start: 'Start the game' } }) });
    const relative = 'resources/app/locales/en.json';
    const before = read(dir, relative);
    const adapter = new Adapter();
    const extracted = await adapter.extract(dir);
    assert.equal(extracted.success, true);
    const text = extracted.texts[0];
    const applied = await adapter.apply(dir, [text], new Map([[text.id, 'Começar o jogo']]), { sessionId: 'job_5_ffffffff' });
    assert.equal(applied.success, true, applied.error || 'apply failed');
    assert.notEqual(read(dir, relative), before);
    assert.equal(adapter.backupManager.listSessions(dir).length, 1, 'unpacked files were written without a backup session');
    const restored = await adapter.rollback(dir, { sessionId: 'job_5_ffffffff' });
    assert.equal(restored.success, true, restored.error || 'rollback failed');
    assert.equal(read(dir, relative), before);
  });

  await check('electron unpacked: failed backup leaves the files untouched', async () => {
    const Adapter = require('../../../src/engines/electron/electronAdapter');
    const dir = folder('electron-gate', { 'resources/app/locales/en.json': JSON.stringify({ menu: { start: 'Start the game' } }) });
    const relative = 'resources/app/locales/en.json';
    const before = read(dir, relative);
    const adapter = new Adapter();
    adapter.backupManager.createBackup = failingBackup;
    adapter.backupManager.createSessionBackup = failingBackup;
    const text = (await adapter.extract(dir)).texts[0];
    const applied = await adapter.apply(dir, [text], new Map([[text.id, 'Começar o jogo']]), { sessionId: 'job_6_aaaaaaaa' });
    assert.equal(applied.success, false);
    assert.equal(read(dir, relative), before);
  });

  fs.rmSync(root, { recursive: true, force: true });
  console.log(`pass=${passes} fail=${failures}`);
  process.exitCode = failures ? 1 : 0;
})();
