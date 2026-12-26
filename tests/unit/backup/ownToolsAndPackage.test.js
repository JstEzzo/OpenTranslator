'use strict';
// Our own tools change game files after a translation. That is no new version
// of the game, and a package must work, and tell nothing, on another computer.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const BackupManager = require('../../../src/core/backup/backupManager');
const Written = require('../../../src/core/backup/writtenRecord');
const Package = require('../../../src/services/translationPackage');
const Layer = require('../../../src/engines/godot/godotRuntimeLayer');
const Cheats = require('../../../src/engines/godot/installCheats');
const Speed = require('../../../src/engines/unity/installSpeed');
const Adapter = require('../../../src/engines/rpgmaker/rpgMakerAdapter');

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'opent-own-tools-')), out = path.join(temp, 'out');
fs.mkdirSync(out);
const managers = [new BackupManager()];
function game(name, files) {
  const root = path.join(temp, name);
  for (const [rel, content] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true }); fs.writeFileSync(path.join(root, rel), content); }
  return root;
}
function translate(root, files) {
  const made = managers[0].createSessionBackup(root, Object.keys(files).map(rel => path.join(root, rel)), { engine: 'x' });
  assert.equal(made.success, true, made.error);
  for (const [rel, content] of Object.entries(files)) fs.writeFileSync(path.join(root, rel), content);
  Written.record(root, managers, '');
}
const names = root => Package.changedFiles(root, managers, []);

(async () => {
  let pass = 0, fail = 0;
  const check = async (name, fn) => {
    try { await fn(); pass++; console.log('ok ' + name); } catch (error) { fail++; console.log('FAIL ' + name + ' ' + error.stack); }
  };
  await check('the Godot cheats and text layer are not a new version of the game', async () => {
    const root = game('godot', { 'Game.exe': 'x', 'Game.pck': 'pack', 'override.cfg': '[display]\nwindow/size=1\n' });
    translate(root, { 'Game.pck': 'translated', 'override.cfg': '[display]\nwindow/size=1\n' });
    Cheats.install(root);
    assert.deepEqual(Written.changedSince(root, managers), []);
    Layer.install(root);
    assert.deepEqual(Written.changedSince(root, managers), []);
    fs.appendFileSync(path.join(root, 'override.cfg'), 'window/size=2\n');
    assert.deepEqual(Written.changedSince(root, managers), ['override.cfg'], 'a change of somebody else is still seen');
  });
  await check('a Godot package leaves out the file that names folders of this computer', async () => {
    const root = game('godot-package', { 'Game.exe': 'x', 'Game.pck': 'pack', 'override.cfg': '[display]\n' });
    translate(root, { 'Game.pck': 'translated', 'override.cfg': '[display]\n' });
    Cheats.install(root);
    assert.deepEqual(names(root), ['Game.pck']);
    Layer.install(root);
    Layer.writeTranslations(root, [['a', 'b']]);
    const made = await Package.create({ gameDir: root, managers, folder: out });
    assert.equal(made.code, 'NEEDS_THIS_FOLDER');
    assert.deepEqual(fs.readdirSync(out), []);
  });
  await check('the Unity speed is not a new version, and its library goes in the package', async () => {
    const dll = 'Game_Data/Managed/Assembly-CSharp.dll';
    const root = game('unity', { 'Game.exe': 'x', [dll]: 'code' });
    translate(root, { [dll]: 'translated' });
    const file = path.join(root, dll), at = name => path.join(path.dirname(file), Speed.NAME + name);
    const before = Written.hash(file);
    fs.copyFileSync(file, at('.original'));
    fs.writeFileSync(file, 'translated ' + Speed.NAME);
    fs.writeFileSync(at('.dll'), 'helper'); fs.writeFileSync(at('.txt'), '2');
    fs.writeFileSync(at('.json'), JSON.stringify({ before, after: Written.hash(file) }));
    assert.deepEqual(Written.changedSince(root, managers), []);
    assert.deepEqual(names(root), [dll, 'Game_Data/Managed/OpenTranslatorSpeed.dll', 'Game_Data/Managed/OpenTranslatorSpeed.txt']);
    fs.writeFileSync(file, 'new version');
    assert.deepEqual(Written.changedSince(root, managers), [dll]);
  });
  await check('a real RPG Maker translation puts the table of the text layer in the package', async () => {
    const root = game('mv', { 'js/plugins.js': 'var $plugins =\n[\n{"name":"Other","status":true,"description":"","parameters":{}}\n];\n',
      'data/System.json': JSON.stringify({ gameTitle: 'Synthetic', elements: [''], skillTypes: [''], weaponTypes: [''], armorTypes: [''], equipTypes: [''], terms: { basic: [], commands: [], params: [], messages: {} }, currencyUnit: 'G' }),
      'js/plugins/Other.js': "this.addCommand('Breed','breed');this.drawText('Choose a partner',0,0);" });
    const adapter = new Adapter(), { texts } = await adapter.extract(root, {});
    const applied = await adapter.apply(root, texts, new Map(texts.map(text => [text.id, 'pt ' + text.protectedText])), { sessionId: 'package', tl: 'pt-BR' });
    assert.equal(applied.success, true);
    fs.writeFileSync(path.join(root, 'opentranslator', 'captured.json'), '["seen"]');
    fs.writeFileSync(path.join(root, 'opentranslator', 'screen.json'), '{}');
    const files = Package.changedFiles(root, [adapter.backupManager], []);
    assert.ok(files.includes('opentranslator/runtime.json') && files.includes('js/plugins/OpenTranslatorRuntime.js'), files.join());
    assert.ok(!files.some(rel => /captured|screen/.test(rel)), files.join());
  });
  console.log(`pass=${pass} fail=${fail}`);
  process.exitCode = fail ? 1 : 0;
  fs.rmSync(temp, { recursive: true, force: true });
})();
