'use strict';
// Audit 2026-12-06 (A-10): detection must explain its evidence and must not
// be fooled by a folder name. An "Engine" folder alone is not Unreal; an .exe
// beside a *_Data folder is not Unity without a Unity marker; an unreadable
// subfolder is skipped with a warning instead of failing the whole detection.
// Synthetic folders only.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const EngineDetector = require('../../../src/core/detection/engineDetector');

let passes = 0;
let failures = 0;
async function check(name, fn) {
  try { await fn(); passes++; console.log('  ok   ' + name); }
  catch (error) { failures++; console.log('  FAIL ' + name + '\n       ' + error.message); }
}
const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'opent-detect-evidence-'));
function tree(name, files) {
  const dir = path.join(root, name);
  for (const [relative, content] of Object.entries(files)) {
    const full = path.join(dir, relative);
    if (content === null) { fs.mkdirSync(full, { recursive: true }); continue; }
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content);
  }
  return dir;
}

(async () => {
  await check('an Engine folder without Unreal layout is not Unreal', async () => {
    const dir = tree('engine-folder-only', {
      'Launcher.exe': 'MZ', 'Engine/readme.txt': 'notes', 'scenario/start.txt': 'Hello',
    });
    const result = await EngineDetector.detect(dir);
    assert.notEqual(result.engine, 'unreal', JSON.stringify(result.evidence));
    assert.ok(result.warnings.some(w => /Engine found without Unreal layout/.test(w)), JSON.stringify(result.warnings));
  });

  await check('a packaged Unreal game is Unreal and names its evidence', async () => {
    const dir = tree('unreal-packaged', {
      'MyGame.exe': 'MZ', 'Engine/Binaries/ThirdParty/readme.txt': 'x', 'MyGame/Content/Paks/MyGame-WindowsNoEditor.pak': 'pak',
    });
    const result = await EngineDetector.detect(dir);
    assert.equal(result.engine, 'unreal');
    assert.ok(result.evidence.some(e => e.includes('MyGame/Content/Paks')), JSON.stringify(result.evidence));
  });

  await check('a .uproject is Unreal evidence by itself', async () => {
    const dir = tree('unreal-project', { 'Sample.uproject': '{}', 'Content/readme.txt': 'x' });
    const result = await EngineDetector.detect(dir);
    assert.equal(result.engine, 'unreal');
    assert.ok(result.evidence.some(e => e.includes('Sample.uproject')), JSON.stringify(result.evidence));
  });

  await check('another engine with an engine folder keeps its own engine', async () => {
    const dir = tree('gamemaker-with-engine', { 'data.win': 'FORM', 'Game.exe': 'MZ', 'engine/config.txt': 'x' });
    const result = await EngineDetector.detect(dir);
    assert.equal(result.engine, 'gamemaker', JSON.stringify(result.evidence));
  });

  await check('an .exe beside a *_Data folder without Unity markers is not Unity', async () => {
    const dir = tree('exe-data-only', { 'Game.exe': 'MZ', 'Game_Data/notes.txt': 'x' });
    const result = await EngineDetector.detect(dir);
    assert.notEqual(result.engine, 'unity', JSON.stringify(result.evidence));
  });

  await check('an .exe beside a *_Data folder with a Unity marker is Unity, and the marker is named', async () => {
    const dir = tree('exe-data-unity', { 'Game.exe': 'MZ', 'Game_Data/globalgamemanagers': 'x' });
    const result = await EngineDetector.detect(dir);
    assert.equal(result.engine, 'unity');
    assert.ok(result.evidence.some(e => e.includes('globalgamemanagers')), JSON.stringify(result.evidence));
  });

  await check('an unreadable subfolder is skipped with a warning and detection continues', async () => {
    const dir = tree('unreadable-sub', { 'readme.txt': 'x', 'a_locked/a.txt': 'x', 'Game/data.win': 'FORM', 'Game/Game.exe': 'MZ' });
    const locked = path.join(dir, 'a_locked');
    const original = fs.readdirSync;
    fs.readdirSync = function (target, ...rest) {
      if (path.resolve(String(target)) === locked) {
        const error = new Error('EACCES: permission denied, scandir ' + target);
        error.code = 'EACCES';
        throw error;
      }
      return original.call(this, target, ...rest);
    };
    let result;
    try { result = await EngineDetector.detect(dir); } finally { fs.readdirSync = original; }
    assert.equal(result.engine, 'gamemaker', JSON.stringify(result));
    assert.ok(result.evidence.some(e => e.includes('Game')), JSON.stringify(result.evidence));
  });

  fs.rmSync(root, { recursive: true, force: true });
  console.log(`pass=${passes} fail=${failures}`);
  process.exitCode = failures ? 1 : 0;
})();
