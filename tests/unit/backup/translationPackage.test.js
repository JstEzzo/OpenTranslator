'use strict';
// The package holds what the translation changed, nothing of the user and
// nothing of the original game. Invented files; Python opens the ZIP.
const assert = require('assert');
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const BackupManager = require('../../../src/core/backup/backupManager');
const Written = require('../../../src/core/backup/writtenRecord');
const Package = require('../../../src/services/translationPackage');

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'opent-package-'));
const game = path.join(temp, 'game'), out = path.join(temp, 'out');
fs.mkdirSync(out);
const put = (rel, content) => { fs.mkdirSync(path.dirname(path.join(game, rel)), { recursive: true }); fs.writeFileSync(path.join(game, rel), content); };
const PYTHON = path.resolve(__dirname, '../../../resources/renpy/python/python.exe');
function open(zip) {
  const code = 'import zipfile,sys,json;z=zipfile.ZipFile(sys.argv[1]);assert z.testzip() is None;print(json.dumps({i.filename:[i.flag_bits,z.read(i).hex() if i.file_size<100000 else i.file_size] for i in z.infolist()}))';
  return JSON.parse(execFileSync(PYTHON, ['-I', '-c', code, zip], { encoding: 'utf8', maxBuffer: 1 << 26 }));
}

(async () => {
  let pass = 0, fail = 0;
  const check = async (name, fn) => {
    try { await fn(); pass++; console.log('ok ' + name); } catch (error) { fail++; console.log('FAIL ' + name + ' ' + error.stack); }
  };
  const manager = new BackupManager();
  const create = options => Package.create({ gameDir: game, managers: [manager], folder: out, title: 'Jogo: ação?', ...options });
  put('data/one.json', 'one'); put('data/same.json', 'same'); put('データ/二.json', 'two'); put('js/plugins.js', 'var $plugins = [];');
  put('save/file1.sav', 'my progress'); put('Game.exe', 'the game'); put('img/title.png', 'picture');
  await check('a game never translated is refused', async () => {
    assert.equal((await create()).code, 'NOTHING_TRANSLATED');
    assert.deepEqual(fs.readdirSync(out), []);
  });
  // More than 100 files: the list of sessions shows only the first 100.
  const many = Array.from({ length: 130 }, (_, i) => `data/map${i}.json`);
  for (const rel of many) put(rel, 'original ' + rel);
  const all = ['data/one.json', 'data/same.json', 'データ/二.json', 'js/plugins.js', ...many];
  const made = manager.createSessionBackup(game, all.map(rel => path.join(game, rel)), { engine: 'rpgmaker', createdFiles: ['js/plugins/OpenTranslatorRuntime.js', 'opentranslator/runtime.json'] });
  assert.equal(made.success, true, made.error);
  put('data/one.json', 'um'); put('データ/二.json', 'dois');
  put('js/plugins.js', 'var $plugins = [{"name":"OpenTranslatorCheats","status":true}];');
  put('js/plugins/OpenTranslatorRuntime.js', 'runtime'); put('js/plugins/OpenTranslatorCheats.js', 'cheats');
  put('opentranslator/runtime.json', '{}'); put('opentranslator/captured.json', '["what the player saw"]');
  for (const rel of many) put(rel, 'traduzido ' + rel);
  Written.record(game, [manager], '');
  await check('it holds every changed file, whole, and nothing else', async () => {
    const result = await create({ pictures: [path.join(game, 'img', 'title.png')] });
    assert.equal(result.ok, true, result.error);
    assert.equal(path.basename(result.path), 'Jogo_ ação_ - tradução.zip');
    const files = open(result.path);
    const names = Object.keys(files).filter(name => !/README/.test(name)).sort();
    assert.deepEqual(names, ['data/one.json', 'データ/二.json', 'img/title.png', 'js/plugins.js', 'js/plugins/OpenTranslatorCheats.js',
      'js/plugins/OpenTranslatorRuntime.js', 'opentranslator/runtime.json', ...many].sort());
    assert.equal(result.files, names.length);
    for (const name of names) assert.equal(files[name][1], fs.readFileSync(path.join(game, name)).toString('hex'), name);
    assert.ok(Object.values(files).every(([flags]) => flags & 0x800), 'names are marked as UTF-8');
  });
  await check('an earlier package is not replaced, and no partial file stays', async () => {
    await create();
    assert.equal(fs.readdirSync(out).length, 2);
    assert.ok(fs.readdirSync(out).every(name => name.endsWith('.zip')));
  });
  await check('a big file is stored without being held in memory', async () => {
    put('data/one.json', Buffer.alloc(65 * 1024 * 1024, 7));
    Written.record(game, [manager], '');
    const result = await create();
    assert.equal(open(result.path)['data/one.json'][1], 65 * 1024 * 1024);
  });
  await check('a game updated after the translation is refused, and so is a folder inside the game', async () => {
    assert.equal((await create({ folder: path.join(game, 'data') })).code, 'INSIDE_GAME');
    put('data/map3.json', 'new version');
    assert.equal((await create()).code, 'GAME_FILES_CHANGED');
  });
  console.log(`pass=${pass} fail=${fail}`);
  process.exitCode = fail ? 1 : 0;
  fs.rmSync(temp, { recursive: true, force: true });
})();
