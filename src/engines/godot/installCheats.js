"use strict";
// Cheat panel for Godot 4 games (runtime/ot_cheats.gd). Godot loads
// `override.cfg` next to the executable, the mechanism mods use; one autoload
// line there loads our script from <game>/opentranslator_cheats. The game's
// pack is never read or changed. `uninstall` removes only our line and folder;
// an override.cfg the game already had keeps every other line.
const fs = require('fs'), path = require('path');
const { replaceFile } = require('../../utils/replaceFile');
const { engineMajor } = require('./embeddedPck');

const NAME = 'OpenTranslatorCheats';
const FOLDER = 'opentranslator_cheats';
const SCRIPT_SOURCE = path.join(__dirname, 'runtime', 'ot_cheats.gd');

const folder = game => path.join(game, FOLDER);
const scriptPath = game => path.join(folder(game), 'ot_cheats.gd');
const overridePath = game => path.join(game, 'override.cfg');
const godotPath = file => path.resolve(file).replace(/\\/g, '/');
const ours = line => line.startsWith(NAME + '=');

// The game's executable folder: where Godot looks for override.cfg.
function isGodotGame(game) {
  try {
    return fs.readdirSync(game).some(name => /\.(?:exe|x86_64|pck)$/i.test(name));
  } catch { return false; }
}

function line(game) {
  return `${NAME}="*${godotPath(scriptPath(game))}"`;
}

function withLine(source, entry) {
  const lines = source ? String(source).split(/\r?\n/).filter(text => !ours(text)) : [];
  const header = lines.findIndex(text => text.trim() === '[autoload]');
  if (header >= 0) lines.splice(header + 1, 0, entry);
  else lines.push(...(lines.length && lines.at(-1).trim() ? [''] : []), '[autoload]', entry);
  return lines.join('\n').replace(/\n*$/, '\n');
}

function status(game) {
  const cfg = fs.existsSync(overridePath(game)) ? fs.readFileSync(overridePath(game), 'utf8') : '';
  return { installed: fs.existsSync(scriptPath(game)) && cfg.split(/\r?\n/).some(ours), folder: folder(game), key: 'F8', speedKey: 'F7' };
}

// Files the install writes, for a translation backup: [existing, created].
function plan(game) {
  const existing = [], created = [];
  (fs.existsSync(overridePath(game)) ? existing : created).push(overridePath(game));
  created.push(scriptPath(game));
  return { existing, created };
}

function install(game) {
  if (!isGodotGame(game)) throw new Error('Godot game executable not found in ' + game);
  const major = engineMajor(game);
  if (major && major < 4) throw Object.assign(new Error('The cheat panel only runs on Godot 4; this game uses Godot ' + major), { code: 'CHEATS_UNSUPPORTED_VERSION' });
  fs.mkdirSync(folder(game), { recursive: true });
  replaceFile(scriptPath(game), fs.readFileSync(SCRIPT_SOURCE));
  const cfg = overridePath(game);
  const existing = fs.existsSync(cfg) ? fs.readFileSync(cfg, 'utf8') : null;
  const next = withLine(existing, line(game));
  if (next !== existing) replaceFile(cfg, next);
  return { installed: true, ...status(game) };
}

function uninstall(game) {
  const cfg = overridePath(game);
  if (fs.existsSync(cfg)) {
    const rest = fs.readFileSync(cfg, 'utf8').split(/\r?\n/).filter(text => !ours(text));
    const meaningful = rest.filter(text => text.trim() && text.trim() !== '[autoload]');
    if (meaningful.length) {
      // Drop an [autoload] header we left empty.
      const kept = rest.filter((text, i) => !(text.trim() === '[autoload]' &&
        !rest.slice(i + 1).find(next => next.trim() && !next.trim().startsWith('['))?.includes('=')));
      replaceFile(cfg, kept.join('\n').replace(/\n*$/, '\n'));
    } else fs.rmSync(cfg, { force: true });
  }
  fs.rmSync(folder(game), { recursive: true, force: true });
  return { removed: true, ...status(game) };
}

module.exports = { NAME, FOLDER, install, uninstall, status, plan, withLine, isGodotGame };
