'use strict';
// Audit 2026-12-15: the translate summary names the OpenTranslator plugins a
// game carries and whether each is the current one.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { status } = require('../../../src/core/running/runtimePlugins');

let pass = 0, fail = 0;
function check(name, fn) {
  try { fn(); pass++; console.log('  ok  ', name); }
  catch (error) { fail++; console.log('  FAIL', name, '\n       ', error.message); }
}
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ot-plugins-'));
const templates = path.join(root, 'templates');
fs.mkdirSync(templates);
fs.writeFileSync(path.join(templates, 'OpenTranslatorTextWrap.js'), '/* OpenTranslator: v2 */');
fs.writeFileSync(path.join(templates, 'OpenTranslatorCheats.js'), '/* OpenTranslator: cheats */');
const game = path.join(root, 'game');
const plugins = path.join(game, 'www', 'js', 'plugins');
fs.mkdirSync(plugins, { recursive: true });
fs.writeFileSync(path.join(plugins, 'OpenTranslatorTextWrap.js'), '/* OpenTranslator: v1 */');
fs.writeFileSync(path.join(plugins, 'OpenTranslatorCheats.js'), '/* OpenTranslator: cheats */');
fs.writeFileSync(path.join(plugins, 'OtherPlugin.js'), '');

check('each OpenTranslator plugin in the game is listed as current or old', () => {
  const found = status(game, templates).sort((a, b) => a.name.localeCompare(b.name));
  assert.deepStrictEqual(found, [{ name: 'OpenTranslatorCheats', state: 'current' }, { name: 'OpenTranslatorTextWrap', state: 'old' }]);
});
check('a game with no plugin folder lists nothing', () => {
  assert.deepStrictEqual(status(path.join(root, 'none'), templates), []);
});
fs.rmSync(root, { recursive: true, force: true });
console.log(`pass=${pass} fail=${fail}`);
process.exitCode = fail ? 1 : 0;
