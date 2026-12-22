'use strict';
// The in-game cheat panel (F8) for RPG Maker MV/MZ and Godot 4, shared by the
// CLI (`opentranslator cheats`) and the application (game window, launch).
// Unity Mono games get no panel, only walking speed with Ctrl.
const fs = require('fs');
const path = require('path');

function engineOf(game) {
  if (['js', path.join('www', 'js')].some(dir => fs.existsSync(path.join(game, dir, 'plugins.js')))) return 'rpgmaker';
  try { if (require('../engines/godot/embeddedPck').listPacks(game).length) return 'godot'; } catch { /* not Godot */ }
  if (require('../engines/unity/installSpeed').assemblyOf(game)) return 'unity';
  return null;
}

function installer(engine) {
  if (engine === 'unity') return require('../engines/unity/installSpeed');
  return engine === 'godot' ? require('../engines/godot/installCheats') : require('../engines/rpgmaker/installCheats');
}

// action: status | install | remove. `running` lists the game's processes (install/remove refuse while it runs).
function run(game, action = 'status', { key, speed, running } = {}) {
  if (!['install', 'remove', 'status'].includes(action)) throw new Error('action must be install, remove or status');
  const engine = engineOf(game);
  if (!engine) return { ok: false, status: 'UNSUPPORTED', error: 'Cheat panel is available for RPG Maker MV/MZ, Godot 4 and Unity (Mono) games.' };
  const Cheats = installer(engine);
  if (action === 'status') return { ok: true, engine, ...Cheats.status(game) };
  const pids = running ? running(game) : [];
  if (pids.length) return { ok: false, engine, status: 'GAME_RUNNING', pids };
  if (action === 'remove') {
    const removed = Cheats.uninstall(game);
    return { ok: !removed?.error, engine, ...removed, ...Cheats.status(game) };
  }
  const installed = engine === 'unity' ? Cheats.install(game, { speed }) : engine === 'godot' ? Cheats.install(game) : Cheats.install(game, null, { key });
  return { ok: installed.installed === true, engine, ...installed, status: Cheats.status(game) };
}

module.exports = { run, engineOf };
