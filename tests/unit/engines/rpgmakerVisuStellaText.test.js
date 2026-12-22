'use strict';
// Audit 2026-12-13: on a real MZ game with VisuStella plugins, side chatter,
// visual text windows, event labels, proximity messages and plugin vocabulary
// stayed in the source language: those plugins put the type in the name
// ("text:json", "SParamVocab2:str") and read text from comment blocks.
// Synthetic project only.
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const Native = require('../../../src/engines/rpgmaker/nativeTextData');
const Plugins = require('../../../src/engines/rpgmaker/pluginTextData');

let pass = 0, fail = 0;
function check(name, fn) {
  try { fn(); pass++; console.log('  ok  ', name); } catch (error) { fail++; console.error('FAIL', name, error); }
}

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ot-rpgm-visu-'));
const data = path.join(root, 'data'), pluginDir = path.join(root, 'js', 'plugins');
fs.mkdirSync(data, { recursive: true });
fs.mkdirSync(pluginDir, { recursive: true });
const write = (file, value) => fs.writeFileSync(path.join(data, file), JSON.stringify(value));
write('System.json', { gameTitle: 'Synthetic', elements: [''], skillTypes: [''], weaponTypes: [''], armorTypes: [''], equipTypes: [''],
  terms: { basic: [], commands: [], params: [], messages: {} }, currencyUnit: 'G' });
const list = [
  { code: 357, indent: 0, parameters: ['Chatter', 'Add', 'Add chatter', { 'text:json': JSON.stringify('Hey, how is it going?\nFine.'), 'sfxName:str': 'Cursor Beep', 'Duration:num': '120' }] },
  { code: 108, indent: 0, parameters: ['<Label>'] },
  { code: 408, indent: 0, parameters: ['Old Well'] },
  { code: 408, indent: 0, parameters: ['</Label>'] },
  { code: 108, indent: 0, parameters: ['<Page Condition>'] },
  { code: 408, indent: 0, parameters: ['Switch 5 is ON'] },
  { code: 408, indent: 0, parameters: ['</Page Condition>'] },
  { code: 0, indent: 0, parameters: [] },
];
write('Map001.json', { displayName: '', note: '', events: [null, { id: 1, name: 'Well', note: '', pages: [{ list }] }] });
fs.writeFileSync(path.join(pluginDir, 'Chatter.js'), `/*:
 * @command Add
 * @arg text:json
 * @type note
 * @arg sfxName:str
 * @type file
 * @arg Duration:num
 * @type number
 */`);
fs.writeFileSync(path.join(pluginDir, 'Core.js'), `/*:
 * @param Param:struct
 * @type struct<Param>
 * @param Commands:arraystruct
 * @type struct<Command>[]
 */
/*~struct~Param:
 * @param SParamVocab2:str
 * @param Formula:func
 * @type note
 * @param ShownList:arraystr
 * @type combo[]
 * @option MAT
 * @param Location:str
 * @text Location text
 * @type select
 * @param Subtitle:str
 * @param Keyboard:str
 */
/*~struct~Command:
 * @param Symbol:str
 * @param TextStr:str
 * @param ShowJS:func
 * @type note
 */`);
const plugins = [
  { name: 'Chatter', status: true, description: '', parameters: {} },
  { name: 'Core', status: true, description: '', parameters: {
    'Param:struct': JSON.stringify({ 'SParamVocab2:str': 'Recovery', 'Formula:func': JSON.stringify('return a.atk * 4'),
      'ShownList:arraystr': JSON.stringify(['MAT', 'Luck']), 'LocationText:str': 'Where to go', 'Location:str': 'bottom', 'Subtitle:str': 'Subtitle', 'SubtitleText:str': 'A quiet tale' }),
    'jsQuickFunc:arraystruct': JSON.stringify([JSON.stringify({ 'FunctionName:str': 'Example', 'CodeJS:json': '""' })]),
    'Commands:arraystruct': JSON.stringify([JSON.stringify({ 'Symbol:str': 'options', 'TextStr:str': 'Untitled', 'ShowJS:func': JSON.stringify('return true') }), JSON.stringify({ 'Symbol:str': 'newGame', 'TextStr:str': 'New Game', 'ShowJS:func': JSON.stringify('return true') })]) } },
];
fs.writeFileSync(path.join(root, 'js', 'plugins.js'), 'var $plugins =\n' + JSON.stringify(plugins) + ';\n');

const native = Native.extract(root);
const pluginRows = Plugins.extract(root, { gameKeys: native.gameKeys });
const byValue = new Map([...native.texts, ...pluginRows].map(row => [row.original, row]));

try {
  check('a ":json" plugin command text is extracted decoded, files and numbers are not', () => {
    assert.strictEqual(byValue.get('Hey, how is it going?\nFine.')?.category, 'event.pluginText');
    assert.ok(!byValue.has('Cursor Beep'));
    assert.ok(!byValue.has('120'));
  });
  check('a comment block shown as text is extracted, configuration blocks are not', () => {
    assert.strictEqual(byValue.get('Old Well')?.category, 'event.commentText');
    assert.ok(!byValue.has('Switch 5 is ON'));
    assert.ok(![...byValue.keys()].some(value => /^<\/?(Label|Page Condition)>$/.test(value)));
  });
  check('typed plugin parameters: vocabulary and command text yes, symbols and code no', () => {
    assert.strictEqual(byValue.get('Recovery')?.nativeKind, 'pluginParameter');
    assert.strictEqual(byValue.get('New Game')?.nativeKind, 'pluginParameter');
    for (const value of ['newGame', 'return true', 'return a.atk * 4']) assert.ok(!byValue.has(value), value);
  });
  check('settings and "not set" values stay: choice lists, function names, Untitled, Subtitle', () => {
    for (const value of ['MAT', 'Luck', 'bottom', 'Example', 'Untitled', 'Subtitle']) assert.ok(!byValue.has(value), value);
    assert.ok(byValue.has('Where to go') && byValue.has('A quiet tale'), 'real text next to them is still extracted');
  });
  check('a subtitle the game really has is text', () => {
    const { isUnsetDefault } = require('../../../src/engines/rpgmaker/pluginAnnotations');
    assert.strictEqual(isUnsetDefault('Subtitle:str', 'The Lost Harbor'), false);
    assert.strictEqual(isUnsetDefault('saveTitle', 'Untitled'), false, 'only for the plugins with typed names');
  });
  check('translations are written back encoded the way the plugin stores them', () => {
    const chatter = byValue.get('Hey, how is it going?\nFine.'), label = byValue.get('Old Well');
    Native.apply(root, [chatter, label], new Map([[chatter.id, 'Ei, como vai?\nBem.'], [label.id, 'Poço Velho']]));
    const saved = JSON.parse(fs.readFileSync(path.join(data, 'Map001.json'), 'utf8')).events[1].pages[0].list;
    assert.strictEqual(JSON.parse(saved[0].parameters[3]['text:json']), 'Ei, como vai?\nBem.');
    assert.strictEqual(saved[0].parameters[3]['sfxName:str'], 'Cursor Beep');
    assert.strictEqual(saved[2].parameters[0], 'Poço Velho');
    assert.strictEqual(saved[3].parameters[0], '</Label>');
    const vocab = byValue.get('Recovery'), command = byValue.get('New Game');
    Plugins.commit(Plugins.prepare(root, pluginRows, new Map([[vocab.id, 'Recuperação'], [command.id, 'Novo Jogo']])));
    const source = fs.readFileSync(path.join(root, 'js', 'plugins.js'), 'utf8');
    const core = JSON.parse(source.slice(source.indexOf('['), source.lastIndexOf(']') + 1)).find(plugin => plugin.name === 'Core').parameters;
    assert.strictEqual(JSON.parse(core['Param:struct'])['SParamVocab2:str'], 'Recuperação');
    const first = JSON.parse(JSON.parse(core['Commands:arraystruct'])[1]);
    assert.deepStrictEqual([first['Symbol:str'], first['TextStr:str']], ['newGame', 'Novo Jogo']);
  });
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}
console.log(`pass=${pass} fail=${fail}`);
if (fail) process.exitCode = 1;
