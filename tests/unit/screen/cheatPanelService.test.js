'use strict';
// The F8 cheat panel button of the application and `opentranslator cheats` share
// src/services/cheatPanel.js: status, install and remove for RPG Maker and Godot.
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
global.ROOT = path.resolve(__dirname, '../../..');
global.log = () => {};
const Panel = require('../../../src/services/cheatPanel');

let pass = 0, fail = 0;
function check(name, fn) {
  try { fn(); pass++; console.log('  ok   ' + name); } catch (e) { fail++; console.log('  FAIL ' + name + '\n       ' + e.message); }
}
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'ot-cheat-panel-'));
function rpgGame() {
  const dir = fs.mkdtempSync(path.join(temp, 'mz-'));
  fs.mkdirSync(path.join(dir, 'js', 'plugins'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'js', 'plugins.js'), 'var $plugins =\n[\n{"name":"Other","status":true,"description":"","parameters":{}}\n];\n');
  return dir;
}

check('RPG Maker: status, install and remove go through one service', () => {
  const dir = rpgGame();
  assert.strictEqual(Panel.run(dir, 'status').installed, false);
  const installed = Panel.run(dir, 'install');
  assert.strictEqual(installed.ok, true, JSON.stringify(installed));
  assert.strictEqual(installed.engine, 'rpgmaker');
  assert.strictEqual(Panel.run(dir, 'status').installed, true);
  assert.strictEqual(Panel.run(dir, 'remove').ok, true);
  assert.strictEqual(Panel.run(dir, 'status').installed, false);
});

check('Godot: a folder with a pack gets the Godot panel', () => {
  const dir = fs.mkdtempSync(path.join(temp, 'godot-'));
  const head = Buffer.alloc(100); head.write('GDPC', 0, 'ascii'); [2, 4, 4, 0].forEach((v, i) => head.writeUInt32LE(v, 4 + i * 4));
  fs.writeFileSync(path.join(dir, 'game.pck'), head);
  fs.writeFileSync(path.join(dir, 'game.exe'), 'MZ');
  const installed = Panel.run(dir, 'install');
  assert.strictEqual(installed.engine, 'godot', JSON.stringify(installed));
  assert.strictEqual(Panel.run(dir, 'status').installed, true);
  Panel.run(dir, 'remove');
  assert.strictEqual(Panel.run(dir, 'status').installed, false);
});

check('a running game is not changed; an unsupported folder says so', () => {
  const dir = rpgGame();
  const refused = Panel.run(dir, 'install', { running: () => [1234] });
  assert.strictEqual(refused.ok, false); assert.strictEqual(refused.status, 'GAME_RUNNING');
  assert.strictEqual(Panel.run(dir, 'status').installed, false);
  const other = fs.mkdtempSync(path.join(temp, 'other-'));
  assert.strictEqual(Panel.run(other, 'status').status, 'UNSUPPORTED');
  assert.throws(() => Panel.run(dir, 'erase'));
});

try { fs.rmSync(temp, { recursive: true, force: true }); } catch { /* ignore */ }
console.log(`pass=${pass} fail=${fail}`);
process.exitCode = fail ? 1 : 0;
