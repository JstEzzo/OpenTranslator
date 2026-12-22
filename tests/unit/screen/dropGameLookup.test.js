'use strict';
// Audit 2026-12-06: the app window is a browser, so a dropped game reaches the
// UI by name only. The search must find it in the Explorer folder it came
// from, find a shortcut lying directly in a searched folder, accept a dropped
// folder, and never guess the executable of an unclear folder.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'opent-drop-'));
if (!global.DATA_DIR) { global.DATA_DIR = path.join(temp, 'state'); fs.mkdirSync(global.DATA_DIR); }
global.ROOT = global.ROOT || path.resolve(__dirname, '../../..');
global.log = global.log || (() => {});

const { findGameOnDisk, pickGameExecutable } = require('../../../src/core/gameEngine');

let pass = 0;
const check = async (name, fn) => { await fn(); pass++; console.log('ok ' + name); };
const touch = (file, bytes = 'x') => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, bytes); };
const unique = 'OtDropProbe' + process.pid;

(async () => {
  const explorer = path.join(temp, 'Explorer window', 'Spooky Game 1.0');
  touch(path.join(explorer, unique + '.exe'));
  await check('a file dropped from an open Explorer window is found there', async () => {
    const found = await findGameOnDisk(unique + '.exe', { explorerFolders: [explorer] });
    assert.equal(found.length, 1);
    assert.equal(found[0].exePath, path.join(explorer, unique + '.exe'));
  });

  const desktop = path.join(temp, 'desktop');
  touch(path.join(desktop, unique + ' shortcut.lnk'));
  await check('a shortcut lying directly in a searched folder is found', async () => {
    const found = await findGameOnDisk(unique + ' shortcut.lnk', { explorerFolders: [], extraRoots: [desktop] });
    assert.equal(found.length, 1);
    assert.equal(found[0].exePath, path.join(desktop, unique + ' shortcut.lnk'));
  });

  const folder = path.join(desktop, 'Games', unique + ' Folder');
  touch(path.join(folder, 'Game.exe'));
  touch(path.join(folder, 'UnityCrashHandler64.exe'));
  await check('a dropped folder is found as a folder, not as a file', async () => {
    const found = await findGameOnDisk(unique + ' Folder', { directory: true, explorerFolders: [], extraRoots: [desktop] });
    assert.equal(found.length, 1);
    assert.equal(found[0].exePath, folder);
    assert.equal(await findGameOnDisk(unique + ' Folder', { explorerFolders: [], extraRoots: [desktop] }).then(r => r.length), 0);
  });

  await check('names with a folder part are refused', async () => {
    assert.deepStrictEqual(await findGameOnDisk('..\\' + unique + '.exe', { explorerFolders: [explorer] }), []);
    assert.deepStrictEqual(await findGameOnDisk('..', { directory: true, explorerFolders: [explorer] }), []);
  });

  await check('the executable of a game folder is picked only when clear', async () => {
    assert.equal(pickGameExecutable(folder), path.join(folder, 'Game.exe'), 'helpers are skipped, Game.exe wins');
    const single = path.join(temp, 'single');
    touch(path.join(single, 'MyAdventure.exe')); touch(path.join(single, 'unins000.exe'));
    assert.equal(pickGameExecutable(single), path.join(single, 'MyAdventure.exe'));
    const unclear = path.join(temp, 'unclear');
    touch(path.join(unclear, 'Alpha.exe')); touch(path.join(unclear, 'Beta.exe'));
    assert.equal(pickGameExecutable(unclear), null, 'two candidates: the UI asks');
    const web = path.join(temp, 'web');
    touch(path.join(web, 'index.html'));
    assert.equal(pickGameExecutable(web), path.join(web, 'index.html'));
  });

  console.log(`pass=${pass} fail=0`);
})().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => {
  fs.rmSync(temp, { recursive: true, force: true });
});
