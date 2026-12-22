'use strict';
// Audit 2026-12-14 (black screen after the second day of an MV game):
// - plugin code reads its settings by parameter name (Chronus:
//   getParamString('<name>'), setGameVariableSub('<name>', ...)); those
//   literals are never translated;
// - a plugin finds note tags by name (BMSP_MapFog: map.meta[label + index]);
//   a parameter equal to a note tag name, or to its name without the index, stays;
// - a text with only game codes stays, and a translation that loses a code is refused.
// Synthetic game and plugins only.
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
global.ROOT = path.resolve(__dirname, '../../..');
global.log = global.log || (() => {});
const Native = require('../../../src/engines/rpgmaker/nativeTextData');
const Script = require('../../../src/engines/rpgmaker/pluginScriptText');
const Params = require('../../../src/engines/rpgmaker/pluginTextData');
const Quality = require('../../../src/core/quality/translationQuality');

let pass = 0, fail = 0;
function check(name, fn) { try { fn(); pass++; console.log('  ok   ' + name); } catch (e) { fail++; console.log('  FAIL ' + name + '\n       ' + e.message); } }
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'ot-setting-keys-'));

function game() {
  const dir = fs.mkdtempSync(path.join(temp, 'mv-'));
  fs.mkdirSync(path.join(dir, 'data')); fs.mkdirSync(path.join(dir, 'js', 'plugins'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'js', 'plugins.js'), 'var $plugins =\n[\n' +
    '{"name":"Clock","status":true,"description":"","parameters":{"日変数":"12","時計画像":""}},\n' +
    '{"name":"Fog","status":true,"description":"","parameters":{"Label":"霧","Title":"霧の森"}}\n];\n');
  fs.writeFileSync(path.join(dir, 'js', 'plugins', 'Clock.js'), [
    '/*:ja', ' * @param 日変数', ' * @param 時計画像', ' * @param 月変数', ' */',
    "var file = getParamString('時計画像');",
    "this.setGameVariableSub('日変数', this.getDay.bind(this));",
    "if (isParamExist('月変数')) {}",
    "this.drawText('今日の天気', 0, 0);",
  ].join('\n'));
  fs.writeFileSync(path.join(dir, 'js', 'plugins', 'Fog.js'), [
    '/*:', ' * @param Label', ' * @param Title', ' */',
    "var label = PluginManager.parameters('Fog')['Label'];",
    'while ((label + index) in $dataMap.meta) index++;',
  ].join('\n'));
  fs.writeFileSync(path.join(dir, 'data', 'System.json'), JSON.stringify({ gameTitle: 'T', variables: [''], switches: [''] }));
  fs.writeFileSync(path.join(dir, 'data', 'MapInfos.json'), JSON.stringify([null, { id: 1, name: 'M', parentId: 0, order: 1 }]));
  fs.writeFileSync(path.join(dir, 'data', 'Map001.json'), JSON.stringify({ displayName: '', note: '<霧0:fog1,128>', events: [], data: [] }));
  return dir;
}

check('parameter names in plugin code stay; shown text is still offered', () => {
  const values = Script.extract(game()).map(row => row.original);
  assert.deepEqual(values, ['今日の天気']);
});

check('a parameter equal to a note tag name (without its index) stays; a title is still offered', () => {
  const dir = game();
  const gameKeys = Native.extract(dir).gameKeys;
  assert.ok(gameKeys.has('霧0') && gameKeys.has('霧'), 'note tag and its stem are keys');
  const values = Params.extract(dir, { gameKeys }).map(row => row.original);
  assert.ok(!values.includes('霧'), 'the label stays');
  assert.ok(values.includes('霧の森'), 'the title is text');
});

check('a text with only codes stays; a translation that loses a game code is refused', () => {
  assert.equal(Quality.normalize('\\c[14][%2]', '_____\\c[14] [x] [%2]', 'pt'), '\\c[14][%2]');
  assert.ok(Quality.inspect('\\C[4]Lv\\C[0] up \\C[2]!', '\\C[4]Nv\\C[0] subiu!', 'pt').issues.includes('MISSING_GAME_CODE'));
  assert.deepEqual(Quality.inspect('\\C[4]Lv\\C[0] up', 'subiu \\c[4]Nv\\C[0]', 'pt').issues, [], 'moved codes are fine');
});

try { fs.rmSync(temp, { recursive: true, force: true }); } catch { /* ignore */ }
console.log(`pass=${pass} fail=${fail}`);
process.exitCode = fail ? 1 : 0;
