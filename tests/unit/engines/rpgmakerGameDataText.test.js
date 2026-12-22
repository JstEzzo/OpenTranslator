'use strict';
// Audit 2026-12-13: text a player saw stayed in Japanese after translation:
//   * plugin data files in data/ (gallery titles and categories, status labels);
//   * map names (cheat panel teleport list, map name plugins);
//   * MV plugin commands (code 356) that show choices: "Cmd 4 label=1|label=2";
//   * one-kanji labels in plugin code ('高').
// Asset names, record references, compared text and non-display commands stay.
// Synthetic game only.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'opent-game-data-'));
if (!global.DATA_DIR) { global.DATA_DIR = path.join(temp, 'state'); fs.mkdirSync(global.DATA_DIR); }
global.ROOT = global.ROOT || path.resolve(__dirname, '../../..');
global.log = global.log || (() => {});

const Native = require('../../../src/engines/rpgmaker/nativeTextData');
const Script = require('../../../src/engines/rpgmaker/pluginScriptText');
let passes = 0, failures = 0;
async function check(name, fn) {
  try { await fn(); passes++; console.log('  ok   ' + name); }
  catch (error) { failures++; console.log('  FAIL ' + name + '\n       ' + (error.stack || error.message)); }
}

const CHOICES_PLUGIN = [
  'Game_Interpreter.prototype.pluginCommand = function (command, args) {',
  "  if (command !== 'ShowPick') return;",
  "  var items = args[1].split('|').map(function (t) { return t.split('=')[0]; });",
  '  $gameMessage.setChoices(items, 0, -1);',
  '};'
].join('\n');
const PICTURE_PLUGIN = [
  'Game_Interpreter.prototype.pluginCommand = function (command, args) {',
  "  if (command === 'ShowModel') { ImageManager.loadPicture(args[0]); $gameMessage.add(args[0]); }",
  '};'
].join('\n');
const OPTION_PLUGIN = "var LEVELS = [{ label: '高', q: 1 }, { label: '低', q: 0 }]; var KANA = ['あ', 'い']; var pair = p.a + 'と' + p.b; t = t.replace(/\\\\AB/g, p.a + 'や' + p.b); var obj = n + 'を';";

function game(name) {
  const dir = path.join(temp, name), www = path.join(dir, 'www');
  fs.mkdirSync(path.join(www, 'js', 'plugins'), { recursive: true });
  fs.mkdirSync(path.join(www, 'data'), { recursive: true });
  fs.mkdirSync(path.join(www, 'audio', 'bgm'), { recursive: true });
  fs.writeFileSync(path.join(www, 'audio', 'bgm', '朝の曲.ogg'), '');
  const write = (file, value) => fs.writeFileSync(path.join(www, 'data', file), JSON.stringify(value));
  write('System.json', { gameTitle: 'T', variables: [''], switches: [''] });
  write('MapInfos.json', [null, { id: 1, name: '自宅の居間', order: 1, parentId: 0 }, { id: 2, name: '秘密の部屋', order: 2, parentId: 0 }]);
  const list = [
    { code: 356, indent: 0, parameters: ['ShowPick 4 ソースと胡椒=1|卵とマヨネーズ=2 shuffle'] },
    { code: 356, indent: 0, parameters: ['ShowModel 立ち絵の素体'] },
    { code: 355, indent: 0, parameters: ["if ($dataMapInfos[2].name === '秘密の部屋') {}"] },
    { code: 0, indent: 0, parameters: [] }
  ];
  write('Map001.json', { displayName: '', events: [null, { id: 1, pages: [{ list }] }] });
  write('Gallery.json', { scenes: [
    { title: '夜の散歩', category: '自宅', bgm: { name: '朝の曲' }, image: '絵の名前' },
    { title: '朝の曲', category: '公園' }
  ] });
  write('Errand.json', { patterns: [{ a: 'バター', b: '小麦粉' }], decoyPool: ['お酢とお塩'], start: 'ラベル名' });
  const params = { Options: { slot1: 'item|持ち物|icon_bag|持っているアイテムを見る', phaseNames: '朝,昼,夜', standImage: '立ち絵' } };
  fs.writeFileSync(path.join(www, 'js', 'plugins.js'), 'var $plugins =\n[\n' + ['Pick', 'Model', 'Options'].map(n =>
    JSON.stringify({ name: n, status: true, description: '', parameters: params[n] || {} })).join(',\n') + '\n];\n');
  fs.writeFileSync(path.join(www, 'js', 'plugins', 'Pick.js'), CHOICES_PLUGIN);
  fs.writeFileSync(path.join(www, 'js', 'plugins', 'Model.js'), PICTURE_PLUGIN);
  fs.writeFileSync(path.join(www, 'js', 'plugins', 'Options.js'), OPTION_PLUGIN);
  return { dir, www };
}

(async () => {
  await check('plugin data, map names, display commands and one-kanji labels are offered; references stay', () => {
    const g = game('extract');
    const texts = Native.extract(g.dir).texts;
    const values = texts.map(t => t.original);
    for (const wanted of ['夜の散歩', '自宅', '公園', '自宅の居間', 'ソースと胡椒', '卵とマヨネーズ', 'バター', '小麦粉', 'お酢とお塩']) assert.ok(values.includes(wanted), wanted);
    assert.ok(!values.includes('ラベル名'));
    const params = require('../../../src/engines/rpgmaker/pluginTextData').extract(g.dir, { gameKeys: Native.extract(g.dir).gameKeys }).map(row => row.original);
    assert.deepEqual(params, ['持ち物', '持っているアイテムを見る', '朝', '昼', '夜']);
    // bgm name and image (asset/record keys), a title equal to an asset name,
    // a map name the game compares, a non-display command and its keyword.
    for (const kept of ['朝の曲', '絵の名前', '秘密の部屋', '立ち絵の素体', 'shuffle']) assert.ok(!values.includes(kept), kept);
    const script = Script.extract(g.dir).map(row => row.original);
    assert.deepEqual(script, ['高', '低', 'と', 'や']);
  });

  await check('translate writes every place, the re-read finds them, rollback restores the bytes', async () => {
    const Rpg = require('../../../src/engines/rpgmaker/rpgMakerAdapter');
    const g = game('apply');
    const files = ['data/Map001.json', 'data/Gallery.json', 'data/MapInfos.json', 'js/plugins/Options.js'].map(f => path.join(g.www, f));
    const before = files.map(f => fs.readFileSync(f));
    const adapter = new Rpg();
    const texts = (await adapter.extract(g.dir)).texts;
    const pick = text => texts.find(t => t.original === text);
    const tr = new Map([[pick('ソースと胡椒').id, 'Molho e pimenta'], [pick('自宅').id, 'Casa'], [pick('自宅の居間').id, 'Sala de casa'],
      [pick('高').id, 'Alto'], [pick('夜の散歩').id, 'Passeio à noite'], [pick('と').id, 'e'], [pick('バター').id, 'Manteiga'], [pick('持ち物').id, 'Itens'], [pick('昼').id, 'Tarde, depois']]);
    const applied = await adapter.apply(g.dir, texts, tr, { sessionId: 'job_1_gamedata0', cheats: false });
    assert.equal(applied.success, true, applied.error);
    const map = JSON.parse(fs.readFileSync(files[0], 'utf8'));
    // MV splits plugin commands at spaces: the label keeps its words with no-break spaces.
    assert.equal(map.events[1].pages[0].list[0].parameters[0], 'ShowPick 4 Molho e pimenta=1|卵とマヨネーズ=2 shuffle');
    assert.equal(map.events[1].pages[0].list[1].parameters[0], 'ShowModel 立ち絵の素体');
    assert.deepEqual(JSON.parse(fs.readFileSync(files[1], 'utf8')).scenes[0], { title: 'Passeio à noite', category: 'Casa', bgm: { name: '朝の曲' }, image: '絵の名前' });
    assert.equal(JSON.parse(fs.readFileSync(files[2], 'utf8'))[1].name, 'Sala de casa');
    assert.ok(fs.readFileSync(files[3], 'utf8').includes("label: 'Alto'"));
    assert.ok(fs.readFileSync(files[3], 'utf8').includes("p.a + ' e ' + p.b"));
    const options = JSON.parse(fs.readFileSync(path.join(g.www, 'js', 'plugins.js'), 'utf8').replace(/^[^\[]*/, '').replace(/;\s*$/, ''))[2].parameters;
    assert.equal(options.slot1, 'item|Itens|icon_bag|持っているアイテムを見る');
    assert.equal(options.phaseNames, '朝,Tarde\u3001 depois,夜');
    assert.equal(options.standImage, '立ち絵');
    const reread = new Map((await adapter.extract(g.dir, { verifyTargetLocale: true })).texts.map(t => [t.id, t.original]));
    assert.equal(reread.get(pick('ソースと胡椒').id), 'Molho e pimenta');
    assert.equal(reread.get(pick('自宅').id), 'Casa');
    assert.equal(reread.get(pick('持ち物').id), 'Itens');
    assert.equal(reread.get(pick('バター').id), 'Manteiga');
    assert.equal(reread.get(pick('と').id), ' e ');
    const restored = await adapter.rollback(g.dir, { sessionId: 'job_1_gamedata0' });
    assert.equal(restored.success, true, restored.error);
    files.forEach((f, i) => assert.deepEqual(fs.readFileSync(f), before[i], f));
  });

  await check('a command label keeps the command shape when the answer holds | or =', () => {
    assert.equal(Native.setCommandPiece('Cmd 1 あ=1|い=2', 2, 1, 'い', 'a|b = c'), 'Cmd 1 あ=1|a｜b ＝ c=2');
    assert.equal(Native.setCommandPiece('Cmd 1 あ=1', 2, 0, 'う', 'x'), null);
  });

  try { fs.rmSync(temp, { recursive: true, force: true }); } catch { /* the state database may still be open */ }
  console.log(`pass=${passes} fail=${failures}`);
  process.exitCode = failures ? 1 : 0;
})();
