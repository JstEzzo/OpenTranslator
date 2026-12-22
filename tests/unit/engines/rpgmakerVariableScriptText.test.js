'use strict';
// Audit 2026-12-13: a quest panel in the main menu stayed in Japanese. The
// game stored the quest text with "Control Variables" (code 122) whose script
// operand is one string literal ('...\n...'); the menu shows that variable.
// That exact shape is text and is translated; other scripts and literals the
// game compares in a condition stay. Synthetic game only.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'opent-variable-script-'));
if (!global.DATA_DIR) { global.DATA_DIR = path.join(temp, 'state'); fs.mkdirSync(global.DATA_DIR); }
global.ROOT = global.ROOT || path.resolve(__dirname, '../../..');
global.log = global.log || (() => {});

const Native = require('../../../src/engines/rpgmaker/nativeTextData');
let passes = 0, failures = 0;
async function check(name, fn) {
  try { await fn(); passes++; console.log('  ok   ' + name); }
  catch (error) { failures++; console.log('  FAIL ' + name + '\n       ' + (error.stack || error.message)); }
}

const set = (variable, script) => ({ code: 122, indent: 0, parameters: [variable, variable, 0, 4, script] });

function makeGame() {
  const root = path.join(temp, 'game');
  fs.mkdirSync(path.join(root, 'data'), { recursive: true });
  fs.mkdirSync(path.join(root, 'js', 'plugins'), { recursive: true });
  fs.writeFileSync(path.join(root, 'js', 'plugins.js'), 'var $plugins =\n[\n];\n');
  const write = (file, value) => fs.writeFileSync(path.join(root, 'data', file), JSON.stringify(value));
  write('System.json', { gameTitle: 'T', variables: ['', '', ''], switches: [''] });
  write('CommonEvents.json', [null, { id: 1, name: '', list: [
    set(19, "'家へ行こう！\\nすぐに'"),
    set(20, '"買い物に行く";'),
    set(21, "'状態A'"),
    set(22, '$gameVariables.value(3) + "円"'),
    set(23, "`残り${n}回`"),
    set(24, "'12345'"),
    // Audit 2026-12-14: the game builds a picture name from this variable; a
    // translated value named a missing file and the screen went black.
    set(25, "'ranked'"),
    { code: 355, indent: 0, parameters: ['var name = "pictures/H_" + $gameVariables.value(25) + "_1";'] },
    { code: 111, indent: 0, parameters: [12, "$gameVariables.value(21) === '状態A'"] },
    { code: 0, indent: 0, parameters: [] }
  ] }]);
  return root;
}

(async () => {
  const root = makeGame();
  const result = Native.extract(root);
  const found = result.texts.filter(text => text.nativeKind === 'variableScript');

  await check('text stored in a variable the game code reads stays as it is', () => {
    assert.ok(!found.some(text => text.original === 'ranked'));
    assert.ok(result.gameKeys.readVariables.has(25));
  });

  await check('one plain string literal stored in a variable is text; code, templates, numbers and compared text are not', () => {
    assert.deepEqual(found.map(text => text.original).sort(), ['家へ行こう！\nすぐに', '買い物に行く'].sort());
    assert.ok(found.every(text => text.category === 'event.variableText'));
  });

  await check('the translation goes back as a literal with the same quote, escapes kept, and re-extracts unchanged', () => {
    const translations = new Map(found.map(text => [text.id,
      text.original.includes('\n') ? "Vamos para a casa d'ela!\nJá" : 'Ir às "compras"']));
    const applied = Native.apply(root, found, translations);
    assert.equal(applied.count, 2);
    const list = JSON.parse(fs.readFileSync(path.join(root, 'data', 'CommonEvents.json'), 'utf8'))[1].list;
    assert.equal(list[0].parameters[4], "'Vamos para a casa d\\'ela!\\nJá'");
    assert.equal(list[1].parameters[4], '"Ir às \\"compras\\""');
    assert.equal(Function('return ' + list[0].parameters[4])(), "Vamos para a casa d'ela!\nJá");
    assert.equal(list[2].parameters[4], "'状態A'");
    assert.equal(list[3].parameters[4], '$gameVariables.value(3) + "円"');
    const again = Native.extract(root).texts.filter(text => text.nativeKind === 'variableScript').map(text => text.original).sort();
    assert.deepEqual(again, ['Ir às "compras"', "Vamos para a casa d'ela!\nJá"].sort());
  });

  await check('a script changed after extraction is refused', () => {
    const stale = [{ ...found[0], original: '別の文', currentOriginal: '別の文' }];
    assert.throws(() => Native.apply(root, stale, new Map([[stale[0].id, 'x']])), /Variable script source changed/);
  });

  await check('a translated word ending in a period is text, names with dots or underscores are code', () => {
    const { looksTechnical } = require('../../../src/engines/rpgmaker/pluginAnnotations');
    assert.equal(looksTechnical('Sim.'), false);
    assert.equal(looksTechnical('OK.'), false);
    assert.equal(looksTechnical('Scene.Map'), true);
    assert.equal(looksTechnical('Scene_Map'), true);
    assert.equal(looksTechnical('v1'), true);
  });

  try { fs.rmSync(temp, { recursive: true, force: true }); } catch { /* the state database may still be open */ }
  console.log(`pass=${passes} fail=${failures}`);
  process.exitCode = failures ? 1 : 0;
})();
