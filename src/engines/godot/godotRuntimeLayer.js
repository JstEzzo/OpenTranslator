"use strict";
// Audit 2026-12-13: Godot 4 games that encrypt their resource pack (PCK) could
// not be translated: the text is only readable with the game's key. This
// layer does not read or change the pack. Godot loads `override.cfg` next to
// the executable (the mechanism mods use), and through it a small script of
// ours (runtime/ot_runtime.gd) that:
//   - records the text the game shows on screen (opentranslator/captured.json);
//   - registers our translations (opentranslator/translations.json) as a Godot
//     Translation, so the game's own controls display them.
// Everything we add lives in <game>/opentranslator plus one autoload line in
// override.cfg; `uninstall` removes both and restores an override.cfg the
// game already had.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { replaceFile } = require('../../utils/replaceFile');

const FOLDER = 'opentranslator';
const AUTOLOAD = 'OpenTranslatorRuntime';
const { engineMajor } = require('./embeddedPck');
// The same layer in the language of each generation; Godot 1 has the one of 2.
const SCRIPTS = { 1: 'ot_runtime2.gd', 2: 'ot_runtime2.gd', 3: 'ot_runtime3.gd' };
const scriptSource = game => path.join(__dirname, 'runtime', SCRIPTS[engineMajor(game)] || 'ot_runtime.gd');

const folder = game => path.join(game, FOLDER);
const overridePath = game => path.join(game, 'override.cfg');
const originalOverride = game => path.join(folder(game), 'override.cfg.original');
const scriptPath = game => path.join(folder(game), 'ot_runtime.gd');
const godotPath = file => path.resolve(file).replace(/\\/g, '/');

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, '')); } catch { return fallback; }
}

function autoloadLine(game) {
  return `${AUTOLOAD}="*${godotPath(scriptPath(game))}"`;
}

// Adds our autoload to an override.cfg text, keeping everything else.
function withAutoload(source, line) {
  const lines = String(source || '').split(/\r?\n/).filter(text => !text.startsWith(AUTOLOAD + '='));
  const header = lines.findIndex(text => text.trim() === '[autoload]');
  if (header >= 0) lines.splice(header + 1, 0, line);
  else lines.push(...(lines.length && lines.at(-1).trim() ? [''] : []), '[autoload]', line);
  return lines.join('\n').replace(/\n*$/, '\n');
}

function status(game) {
  const cfg = fs.existsSync(overridePath(game)) ? fs.readFileSync(overridePath(game), 'utf8') : '';
  const installed = fs.existsSync(scriptPath(game)) && cfg.split(/\r?\n/).some(line => line.startsWith(AUTOLOAD + '='));
  const captured = readJson(path.join(folder(game), 'captured.json'), []);
  const translations = readJson(path.join(folder(game), 'translations.json'), {});
  return { installed, folder: folder(game), captured: Array.isArray(captured) ? captured.length : 0,
    translations: translations && typeof translations === 'object' ? Object.keys(translations).length : 0,
    lastRun: readJson(path.join(folder(game), 'status.json'), null) };
}

function install(game) {
  fs.mkdirSync(folder(game), { recursive: true });
  replaceFile(scriptPath(game), fs.readFileSync(scriptSource(game)));
  const cfg = overridePath(game);
  const existing = fs.existsSync(cfg) ? fs.readFileSync(cfg, 'utf8') : null;
  if (existing !== null && !existing.split(/\r?\n/).some(line => line.startsWith(AUTOLOAD + '=')) && !fs.existsSync(originalOverride(game))) {
    replaceFile(originalOverride(game), existing);
  }
  replaceFile(cfg, withAutoload(existing, autoloadLine(game)));
  return { installed: true, ...status(game) };
}

function uninstall(game) {
  const cfg = overridePath(game);
  if (fs.existsSync(originalOverride(game))) {
    replaceFile(cfg, fs.readFileSync(originalOverride(game)));
  } else if (fs.existsSync(cfg)) {
    const rest = fs.readFileSync(cfg, 'utf8').split(/\r?\n/).filter(line => !line.startsWith(AUTOLOAD + '='));
    const meaningful = rest.filter(line => line.trim() && line.trim() !== '[autoload]');
    if (meaningful.length) replaceFile(cfg, rest.join('\n'));
    else fs.rmSync(cfg, { force: true });
  }
  fs.rmSync(folder(game), { recursive: true, force: true });
  return { removed: true, ...status(game) };
}

const idFor = text => 'godot-runtime:' + crypto.createHash('sha1').update(text).digest('hex').slice(0, 16);

// The captured texts as OpenTranslator rows. With `applied`, each row shows
// the text the game now displays (its translation when there is one), which
// is what the post-apply check compares.
function texts(game, { applied = false } = {}) {
  const captured = readJson(path.join(folder(game), 'captured.json'), []);
  const translations = readJson(path.join(folder(game), 'translations.json'), {});
  const known = new Set(Array.isArray(captured) ? captured.filter(text => typeof text === 'string') : []);
  for (const key of Object.keys(translations || {})) known.add(key);
  return [...known].filter(text => text.trim()).map(original => {
    const shown = applied && typeof translations[original] === 'string' && translations[original] ? translations[original] : original;
    return { id: idFor(original), file: FOLDER + '/captured.json', format: 'godot_runtime', original: shown, clean: shown,
      sourceText: original, context: 'Text shown by the running game' };
  });
}

// Rows for text found on disk (scripts) that only the layer translates.
function staticTexts(game, originals, { applied = false } = {}) {
  const translations = applied ? readJson(path.join(folder(game), 'translations.json'), {}) : {};
  return [...originals].map(original => {
    const shown = typeof translations[original] === 'string' && translations[original] ? translations[original] : original;
    return { id: idFor(original), file: FOLDER + '/translations.json', format: 'godot_runtime', engine: 'godot', original: shown, clean: shown,
      sourceText: original, context: 'Text in the scripts of the game' };
  });
}

// Merges translations ({original: translation}) into translations.json; the
// running game picks the file up within a second.
function writeTranslations(game, entries) {
  fs.mkdirSync(folder(game), { recursive: true });
  const file = path.join(folder(game), 'translations.json');
  const current = readJson(file, {});
  let count = 0;
  for (const [original, translated] of entries) {
    if (typeof original !== 'string' || typeof translated !== 'string' || !translated.trim()) continue;
    current[original] = translated;
    count++;
  }
  replaceFile(file, JSON.stringify(current, null, 1));
  return { count, file };
}

module.exports = { FOLDER, AUTOLOAD, install, uninstall, status, texts, staticTexts, writeTranslations, withAutoload, idFor };
