'use strict';
// Audit 2026-12-19: rules found by reading 41,000 parameters of 1,800 public
// RPG Maker plugins. Synthetic plugins only.
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const A = require('../../../src/engines/rpgmaker/pluginAnnotations');
const Plugins = require('../../../src/engines/rpgmaker/pluginTextData');
const GameKeys = require('../../../src/engines/rpgmaker/gameKeys');

let pass = 0, fail = 0;
function check(name, fn) {
  try { fn(); pass++; console.log('  ok  ', name); } catch (error) { fail++; console.error('FAIL', name, error); }
}

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ot-plugin-rules-'));
fs.mkdirSync(path.join(root, 'js', 'plugins'), { recursive: true });
const NOTE = 'First "quoted" line\nsecond line';
const parameters = {
  Description: JSON.stringify(NOTE), txtAlign_1: 'left', 'Show Help': 'true', 'Text Alignment': 'center', Title_1: 'Harbor',
  '用语-锁定的选项名': '未解锁', '说明内容-1': JSON.stringify('港口的故事'), '标题窗口显示名': '画廊', '节点名称': '节点甲', '描述内容对齐方式': '左对齐',
  'オートセーブ名称': 'オートセーブ', commandLoad: 'ロード', healPlus: '%1が%2回復した！', skillTag: '速度追撃',
  menuCommand: '旅に出る', otherCommand: 'ワープ',
  Styles: JSON.stringify([JSON.stringify({ StyleName: '青いスタイル', StyleHelp: '青い画面です' })]),
};
fs.writeFileSync(path.join(root, 'js', 'plugins.js'), 'var $plugins =\n' + JSON.stringify([{ name: 'Rules', status: true, description: '', parameters }]) + ';\n');
fs.writeFileSync(path.join(root, 'js', 'plugins', 'Rules.js'), `/*:
 * @param Description
 * @type note
 * @param 说明内容-1
 * @type note
 * @param menuCommand
 * @type combo
 * @option ワープ
 * @param otherCommand
 * @type combo
 * @option ワープ
 * @param Styles
 * @type struct<Style>[]
 */
/*~struct~Style:
 * @param StyleName
 * @type string
 * @param StyleHelp
 * @type string
 */
const style = params.Styles.find(item => item.StyleName === params.chosen);
`);
const rows = Plugins.extract(root, { gameKeys: new Set() }), values = new Set(rows.map(row => row.original));

try {
  check('a note stored as a JSON string is translated decoded and stored encoded again', () => {
    const row = rows.find(item => item.original === NOTE);
    assert.ok(row, 'the text has no outer quotes and a real line break');
    Plugins.commit(Plugins.prepare(root, rows, new Map([[row.id, 'Linha com "aspas"\nsegunda']])));
    const saved = Plugins.load(root).plugins[0].parameters;
    assert.strictEqual(JSON.parse(saved.Description), 'Linha com "aspas"\nsegunda');
    assert.strictEqual(saved.txtAlign_1, 'left');
  });
  check('appearance and on/off values are not text', () => {
    for (const value of ['left', 'center', 'true']) assert.ok(!values.has(value), value);
    assert.ok(values.has('Harbor'));
  });
  check('Chinese field names: terms, options and descriptions yes, node names and layout no', () => {
    for (const value of ['未解锁', '港口的故事', '画廊']) assert.ok(values.has(value), value);
    for (const value of ['节点甲', '左对齐']) assert.ok(!values.has(value), value);
  });
  check('a weak name counts when the value is a phrase; a tag never does', () => {
    for (const value of ['オートセーブ', 'ロード', '%1が%2回復した！']) assert.ok(values.has(value), value);
    assert.ok(!values.has('速度追撃'));
  });
  check('combo: a phrase the author typed is text, one of its own options is a choice', () => {
    assert.ok(values.has('旅に出る'));
    assert.ok(!values.has('ワープ'));
  });
  check('a name the plugin searches by is a key, the text beside it is translated', () => {
    assert.ok(!values.has('青いスタイル'));
    assert.ok(values.has('青い画面です'));
    const keys = GameKeys.collect(root, [], Plugins.load(root).plugins);
    assert.ok(keys.has('青いスタイル'));
    assert.deepStrictEqual([...A.lookupFields('info[e.name] = run(e); if (actor.name === other) {} if (row.caption === x) {}')], ['name']);
  });
  check('a list tested with includes is compared text, also when the method name is hidden', () => {
    const found = GameKeys.comparedLiterals("if (['', 'Unset'][_0x1f(0xd3)](a)) b = ['one', 'two'].includes(c); ['Yes', 'No'].forEach(d);");
    assert.deepStrictEqual(found, ['Unset', 'one', 'two']);
  });
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}
console.log(`pass=${pass} fail=${fail}`);
if (fail) process.exitCode = 1;
