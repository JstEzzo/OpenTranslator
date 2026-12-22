'use strict';
// Godot 4 cheat panel (runtime/ot_cheats.gd), loaded through override.cfg next
// to the executable. The install never touches the game's pack, keeps every
// line of an override.cfg the game already had, is idempotent, and uninstall
// leaves the folder exactly as before. Synthetic game folder only.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Cheats = require('../../../src/engines/godot/installCheats');

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'opent-godot-cheats-'));
let passes = 0, failures = 0;
function check(name, fn) {
  try { fn(); passes++; console.log('  ok   ' + name); }
  catch (error) { failures++; console.log('  FAIL ' + name + '\n       ' + (error.stack || error.message)); }
}
function game(name, override) {
  const dir = path.join(temp, name);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'Game.exe'), Buffer.from('MZ fake'));
  if (override !== undefined) fs.writeFileSync(path.join(dir, 'override.cfg'), override);
  return dir;
}
const snapshot = dir => Object.fromEntries(fs.readdirSync(dir).sort().map(name => [name, fs.statSync(path.join(dir, name)).isFile() ? fs.readFileSync(path.join(dir, name), 'latin1') : 'dir']));

check('install adds one autoload and the script; remove leaves the folder as before', () => {
  const dir = game('fresh');
  const before = snapshot(dir);
  Cheats.install(dir);
  const cfg = fs.readFileSync(path.join(dir, 'override.cfg'), 'utf8');
  assert.equal(cfg, '[autoload]\n' + Cheats.NAME + '="*' + path.resolve(dir, Cheats.FOLDER, 'ot_cheats.gd').replace(/\\/g, '/') + '"\n');
  assert.ok(fs.readFileSync(path.join(dir, Cheats.FOLDER, 'ot_cheats.gd'), 'utf8').startsWith('extends CanvasLayer'));
  assert.equal(Cheats.status(dir).installed, true);
  Cheats.install(dir);
  assert.equal(fs.readFileSync(path.join(dir, 'override.cfg'), 'utf8'), cfg, 'second install changes nothing');
  Cheats.uninstall(dir);
  assert.deepEqual(snapshot(dir), before);
  assert.equal(Cheats.status(dir).installed, false);
});

check('an override.cfg the game already had keeps its lines and comes back byte for byte', () => {
  const original = '[display]\nwindow/size/mode=3\n\n[autoload]\nModLoader="*res://mods/loader.gd"\n';
  const dir = game('existing', original);
  Cheats.install(dir);
  const cfg = fs.readFileSync(path.join(dir, 'override.cfg'), 'utf8');
  assert.ok(cfg.includes('window/size/mode=3') && cfg.includes('ModLoader="*res://mods/loader.gd"') && cfg.includes(Cheats.NAME + '="*'));
  Cheats.uninstall(dir);
  assert.equal(fs.readFileSync(path.join(dir, 'override.cfg'), 'utf8'), original);
});

check('a folder without a game executable is refused', () => {
  const dir = path.join(temp, 'empty');
  fs.mkdirSync(dir);
  assert.throws(() => Cheats.install(dir), /executable not found/);
  assert.deepEqual(fs.readdirSync(dir), []);
});

check('the panel script keeps the safety rules: in-memory locks, own window without pausing, no file writes', () => {
  const source = fs.readFileSync(path.join(__dirname, '../../../src/engines/godot/runtime/ot_cheats.gd'), 'utf8');
  assert.ok(!/FileAccess|DirAccess|ResourceSaver|OS\.execute|OS\.shell_open/.test(source));
  // A native window keeps the game running; only the fallback over the game pauses it, and puts it back.
  assert.ok(/set\("force_native", true\)/.test(source) && /FEATURE_SUBWINDOWS/.test(source));
  const open = source.slice(source.indexOf('func _open()'), source.indexOf('func _close()'));
  assert.ok(open.indexOf('get_tree().paused = true') > open.indexOf('else:'), 'the panel window pauses the game');
  assert.ok(source.includes('get_tree().paused = _paused_before'));
  assert.ok(!/^ +\S/m.test(source.replace(/^#.*$/gm, '')), 'GDScript indented with tabs only');
});

try { fs.rmSync(temp, { recursive: true, force: true }); } catch { /* ignore */ }
console.log(`pass=${passes} fail=${failures}`);
process.exitCode = failures ? 1 : 0;
