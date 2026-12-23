'use strict';
// Audit 2026-12-10: on a real MZ game the remaining source-language text on
// screen came from actor names (always skipped), plugin command text
// arguments and plugin parameters (no schema), while translated element names
// broke a plugin that looked them up by text. Synthetic project only.
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const Native = require('../../../src/engines/rpgmaker/nativeTextData');
const Plugins = require('../../../src/engines/rpgmaker/pluginTextData');

let pass = 0, fail = 0;
function check(name, fn) {
  try { fn(); pass++; console.log('  ok  ', name); } catch (error) { fail++; console.error('FAIL', name, error); }
}

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ot-rpgm-plugintext-'));
const data = path.join(root, 'data'), pluginDir = path.join(root, 'js', 'plugins');
fs.mkdirSync(data, { recursive: true });
fs.mkdirSync(pluginDir, { recursive: true });
const write = (file, value) => fs.writeFileSync(path.join(data, file), JSON.stringify(value));
write('System.json', { gameTitle: 'Synthetic', elements: ['', 'Fire', 'Ice', 'Wind'], skillTypes: ['', 'Magic'], weaponTypes: [''],
  armorTypes: [''], equipTypes: [''], terms: { basic: [], commands: [], params: [], messages: {} }, currencyUnit: 'G' });
write('Actors.json', [null, { id: 1, name: 'Hero', nickname: '', profile: '' }, { id: 2, name: 'Rival', nickname: '', profile: '' }]);
write('Skills.json', [null, { id: 1, name: 'Ice Lance', description: '', note: '<damageElement: Ice>', message1: '', message2: '' }]);
const list = [
  { code: 357, indent: 0, parameters: ['Popup', 'ShowPopup', 'popup', { Text: 'Treasure found!', ElementName: 'Fire', SrcEventIdOrName: 'Chest', Mode: 'fade', name: 'popupA' }] },
  { code: 657, indent: 0, parameters: ['Text = Treasure found!'] },
  { code: 122, indent: 0, parameters: [5, 5, 0, 4, '"Rival"'] },
  { code: 355, indent: 0, parameters: ['if ($gameVariables.value(5) === "Wind") {}'] },
  { code: 0, indent: 0, parameters: [] },
];
write('Map001.json', { displayName: '', note: '', events: [null, { id: 1, name: 'Chest', note: '', pages: [{ list }] }] });
fs.writeFileSync(path.join(pluginDir, 'Popup.js'), `/*:
 * @command ShowPopup
 * @arg Text
 * @type string
 * @arg ElementName
 * @type string
 * @arg SrcEventIdOrName
 * @type string
 * @arg Mode
 * @type select
 * @option fade
 * @arg name
 * @type string
 */`);
fs.writeFileSync(path.join(pluginDir, 'Menu.js'), `/*:
 * @param Labels
 * @type struct<Labels>
 * @param Background
 * @type file
 * @dir img/pictures
 * @param Quests
 * @type struct<Quest>[]
 * @param Text
 * @type struct<Words>
 * @param okKey
 * @type struct<Lang>
 * @param SceneChoiceYes
 * @type string
 */
/*~struct~Labels:
 * @param MenuText
 * @type string
 * @param ConfirmText
 * @type multiline_string
 * @param SwitchId
 * @type switch
 */
/*~struct~Words:
 * @param UseItem
 * @type string
 */
/*~struct~Lang:
 * @param jp
 * @type string
 */
/*~struct~Quest:
 * @param Title
 * @type string
 * @param DetailNote
 * @type multiline_string
 * @param ListScript
 * @type multiline_string
 * @param DoneStateText
 * @type string
 * @param Place
 * @type string
 * @param Tag
 * @type string
 * @param VariableId
 * @type variable
 */`);
fs.writeFileSync(path.join(pluginDir, 'FontLoad.js'), `/*:
 * @param list
 * @type struct<Font>[]
 */
/*~struct~Font:
 * @param name
 * @type string
 */`);
const plugins = [
  { name: 'Popup', status: true, description: '', parameters: {} },
  { name: 'Menu', status: true, description: '', parameters: {
    Labels: JSON.stringify({ MenuText: 'Quests', ConfirmText: 'Accept this quest?', SwitchId: '3' }),
    Background: 'Quest Board',
    Quests: JSON.stringify([JSON.stringify({ Title: 'Find the cat', VariableId: '4', DetailNote: 'The cat ran\nto the forest.', ListScript: 'return list.filter(x => x)', DoneStateText: 'Completed', Place: 'Old Forest', Tag: 'forest quest' })]), SceneChoiceYes: 'Watch',
    Text: JSON.stringify({ UseItem: 'Use' }), okKey: JSON.stringify({ jp: 'Confirm' }) } },
  { name: 'FontLoad', status: true, description: '', parameters: { list: JSON.stringify([JSON.stringify({ name: 'Rounded Sans' })]) } },
];
fs.writeFileSync(path.join(root, 'js', 'plugins.js'), 'var $plugins =\n' + JSON.stringify(plugins) + ';\n');

const native = Native.extract(root);
const pluginRows = Plugins.extract(root, { gameKeys: native.gameKeys });
const byValue = new Map([...native.texts, ...pluginRows].map(row => [row.original, row]));

try {
  check('actor names are translated', () => {
    assert.ok(byValue.has('Hero'));
    assert.ok(byValue.has('Rival'), 'a script that only stores the name does not make it a key');
  });
  check('a shown plugin command argument is extracted, its keys are not', () => {
    assert.strictEqual(byValue.get('Treasure found!')?.category, 'event.pluginText');
    for (const key of ['Chest', 'fade', 'popupA']) assert.ok(!byValue.has(key), key);
  });
  check('names the game looks up by text keep their source value', () => {
    assert.ok(!byValue.has('Fire'), 'element named in a plugin command argument');
    assert.ok(!byValue.has('Ice'), 'element named in a skill note tag');
    assert.ok(!byValue.has('Wind'), 'element compared in a script');
    assert.ok(byValue.has('Magic'), 'a type nothing looks up is translated');
  });
  check('plugin parameters declared as text are extracted through structs and lists', () => {
    for (const value of ['Quests', 'Accept this quest?', 'Find the cat', 'The cat ran\nto the forest.', 'Completed', 'Use', 'Confirm', 'Old Forest', 'Watch']) assert.strictEqual(byValue.get(value)?.nativeKind, 'pluginParameter', value);
    for (const value of ['Quest Board', '3', '4', 'Rounded Sans', 'return list.filter(x => x)', 'forest quest']) assert.ok(!byValue.has(value), value);
  });
  check('translated plugin text is written back inside the encoded parameters', () => {
    const translations = new Map([[byValue.get('Accept this quest?').id, 'Aceitar esta missão?'], [byValue.get('Find the cat').id, 'Encontre o gato']]);
    Plugins.commit(Plugins.prepare(root, pluginRows, translations));
    const source = fs.readFileSync(path.join(root, 'js', 'plugins.js'), 'utf8');
    const saved = JSON.parse(source.slice(source.indexOf('['), source.lastIndexOf(']') + 1));
    const menu = saved.find(plugin => plugin.name === 'Menu').parameters;
    assert.strictEqual(JSON.parse(menu.Labels).ConfirmText, 'Aceitar esta missão?');
    assert.strictEqual(JSON.parse(menu.Labels).SwitchId, '3');
    assert.strictEqual(JSON.parse(JSON.parse(menu.Quests)[0]).Title, 'Encontre o gato');
    assert.strictEqual(menu.Background, 'Quest Board');
  });
  check('a plugin command text is written back in place', () => {
    const row = byValue.get('Treasure found!');
    Native.apply(root, [row], new Map([[row.id, 'Tesouro encontrado!']]));
    const args = JSON.parse(fs.readFileSync(path.join(data, 'Map001.json'), 'utf8')).events[1].pages[0].list[0].parameters[3];
    assert.deepStrictEqual(args, { Text: 'Tesouro encontrado!', ElementName: 'Fire', SrcEventIdOrName: 'Chest', Mode: 'fade', name: 'popupA' });
  });
check('a translation that looks like a setting is found again after writing', () => {
  const again = fs.mkdtempSync(path.join(os.tmpdir(), 'ot-rpgm-reread-'));
  fs.cpSync(root, again, { recursive: true });
  const map = path.join(again, 'data', 'Map001.json'), json = JSON.parse(fs.readFileSync(map, 'utf8'));
  json.events[1].pages[0].list[0].parameters[3].Text = 'true';
  fs.writeFileSync(map, JSON.stringify(json));
  fs.writeFileSync(path.join(again, 'js', 'plugins.js'), 'var $plugins = ' + JSON.stringify([{ name: 'Menu', status: true, parameters: { SceneChoiceYes: 'MaxHP_1' } }]) + ';');
  const originals = verify => [...Native.extract(again, { verify }).texts, ...Plugins.extract(again, { verify })].map(row => row.original);
  for (const value of ['true', 'MaxHP_1']) {
    assert(!originals(false).includes(value), value + ' is not a text to translate');
    assert(originals(true).includes(value), value + ' written by us must be found');
  }
  fs.rmSync(again, { recursive: true, force: true });
});
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}

console.log(`pass=${pass} fail=${fail}`);
if (fail) process.exitCode = 1;
