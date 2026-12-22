'use strict';
// An item name the game looks up by its text keeps "name"; the translation goes
// to "otDisplayName", which menus draw. Lookups still see the original name.
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), vm = require('node:vm');
global.ROOT = path.resolve(__dirname, '../../..');
const Native = require('../../../src/engines/rpgmaker/nativeTextData');

let pass = 0, fail = 0;
function check(name, fn) { try { fn(); pass++; console.log('  ok   ' + name); } catch (e) { fail++; console.log('  FAIL ' + name + '\n       ' + e.message); } }
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'ot-display-names-'));

function game() {
  const dir = fs.mkdtempSync(path.join(temp, 'mz-'));
  fs.mkdirSync(path.join(dir, 'data')); fs.mkdirSync(path.join(dir, 'js', 'plugins'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'js', 'plugins.js'), 'var $plugins =\n[\n{"name":"Finder","status":true,"description":"","parameters":{}}\n];\n');
  // The plugin finds the lantern by its exact name.
  fs.writeFileSync(path.join(dir, 'js', 'plugins', 'Finder.js'), 'var lantern = $dataItems.find(function (i) { return i && i.name === "ランタン"; });');
  fs.writeFileSync(path.join(dir, 'data', 'System.json'), JSON.stringify({ gameTitle: 'T', variables: [''], switches: [''] }));
  fs.writeFileSync(path.join(dir, 'data', 'Items.json'), JSON.stringify([null,
    { id: 1, name: 'ランタン', description: '明かり', note: '' }, { id: 2, name: 'ポーション', description: '回復', note: '' }]));
  return dir;
}

check('a looked-up name becomes a display-only text; other names stay normal fields', () => {
  const rows = Native.extract(game()).texts.filter(t => t.file === 'Items.json' && t.keys[1] === 'name');
  const kinds = Object.fromEntries(rows.map(t => [t.original, t.nativeKind]));
  assert.equal(kinds['ランタン'], 'displayName');
  assert.equal(kinds['ポーション'], 'field');
});

check('apply keeps "name" and writes "otDisplayName"; the re-read finds the translation', () => {
  const dir = game();
  const texts = Native.extract(dir).texts.filter(t => t.file === 'Items.json');
  const tr = new Map(texts.map(t => [t.id, { 'ランタン': 'Lanterna', 'ポーション': 'Poção', '明かり': 'Luz', '回復': 'Cura' }[t.original]]));
  Native.apply(dir, texts, tr);
  const items = JSON.parse(fs.readFileSync(path.join(dir, 'data', 'Items.json'), 'utf8'));
  assert.equal(items[1].name, 'ランタン');
  assert.equal(items[1].otDisplayName, 'Lanterna');
  assert.equal(items[2].name, 'Poção');
  const reread = Native.extract(dir, { verify: true }).texts.map(t => t.original);
  assert.ok(reread.includes('Lanterna'));
});

check('menus draw the translation and give the original name back afterwards', () => {
  const drawn = [];
  const sandbox = { Window_Base: function () {}, Window_Message: undefined };
  sandbox.Window_Base.prototype.drawItemName = function (item) { drawn.push(item.name); };
  vm.runInNewContext(fs.readFileSync(path.join(global.ROOT, 'resources', 'templates', 'OpenTranslatorTextWrap.js'), 'utf8'), sandbox);
  const item = { name: 'ランタン', otDisplayName: 'Lanterna' };
  sandbox.Window_Base.prototype.drawItemName.call({}, item, 0, 0, 100);
  sandbox.Window_Base.prototype.drawItemName.call({}, { name: 'Poção' }, 0, 0, 100);
  assert.deepEqual(drawn, ['Lanterna', 'Poção']);
  assert.equal(item.name, 'ランタン');
});

check('the re-read finds applied names even when the translation matches a game key or starts with "*"', () => {
  const dir = game();
  fs.writeFileSync(path.join(dir, 'data', 'System.json'), JSON.stringify({ gameTitle: 'T', variables: ['', '※デバッグ'], switches: ['', '毒'] }));
  fs.writeFileSync(path.join(dir, 'data', 'States.json'), JSON.stringify([null, { id: 1, name: '毒', description: '', note: '' }]));
  // A plugin compares the English word "Poison", which is also what the state name becomes.
  fs.writeFileSync(path.join(dir, 'js', 'plugins', 'Finder.js'), 'if (state === "Poison") {} var lantern = $dataItems.find(function (i) { return i && i.name === "ランタン"; });');
  // An item whose own name is no key, translated into one ("Poison").
  fs.writeFileSync(path.join(dir, 'data', 'Items.json'), JSON.stringify([null, { id: 1, name: '薬', description: '', note: '' }]));
  const texts = Native.extract(dir).texts.filter(t => ['System.json', 'States.json', 'Items.json'].includes(t.file) && t.original !== 'T');
  const words = { '※デバッグ': '*Depuração', '毒': 'Poison', '薬': 'Poison' };
  Native.apply(dir, texts, new Map(texts.map(t => [t.id, words[t.original]])));
  const reread = Native.extract(dir, { verify: true }).texts.map(t => t.original);
  assert.ok(reread.includes('*Depuração'), 'name starting with "*"');
  assert.equal(reread.filter(t => t === 'Poison').length, 3, 'state, switch and item names equal to a game key');
});

try { fs.rmSync(temp, { recursive: true, force: true }); } catch { /* ignore */ }
console.log(`pass=${pass} fail=${fail}`);
process.exitCode = fail ? 1 : 0;
