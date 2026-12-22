"use strict";
// Audit 2026-12-14: RPG Maker MV/MZ text that is not in the data files (built
// by plugins or scripts while the game runs) stayed in the original language;
// it was the most common complaint. This layer adds a plugin of ours
// (resources/templates/OpenTranslatorRuntime.js) that records the text the
// game draws and shows translations from opentranslator/runtime.json. Game
// data files are not touched by it; rollback removes the plugin.
const fs = require('fs'), path = require('path'), crypto = require('crypto');

const NAME = 'OpenTranslatorRuntime';
const FOLDER = 'opentranslator';
const TEMPLATE = path.resolve(__dirname, '../../../resources/templates/' + NAME + '.js');

// MV keeps the game in www/; MZ in the game folder itself.
function webRoot(game) {
  return fs.existsSync(path.join(game, 'www', 'js', 'plugins.js')) ? path.join(game, 'www') : game;
}
const folder = game => path.join(webRoot(game), FOLDER);

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, '')); } catch { return fallback; }
}

function plan(game) {
  const root = webRoot(game), index = path.join(root, 'js', 'plugins.js');
  if (!fs.existsSync(index)) return null;
  const text = fs.readFileSync(index, 'utf8');
  const start = text.indexOf('['), end = text.lastIndexOf(']');
  if (start < 0 || end < start) throw new Error('Unsupported RPG Maker plugin index');
  const plugins = JSON.parse(text.slice(start, end + 1));
  if (!Array.isArray(plugins)) throw new Error('RPG Maker plugin index must contain an array');
  const file = path.join(root, 'js', 'plugins', NAME + '.js');
  if (fs.existsSync(file) && !fs.readFileSync(file, 'utf8').startsWith('/* OpenTranslator:')) {
    throw new Error('Refusing to overwrite a plugin not owned by OpenTranslator');
  }
  const table = path.join(folder(game), 'runtime.json');
  return { index, file, text, start, end, plugins, table, created: !fs.existsSync(file), tableCreated: !fs.existsSync(table) };
}

// Our plugin goes last, so it wraps whatever the game's plugins installed.
function install(game, prepared) {
  const update = prepared || plan(game);
  if (!update) return { installed: false, reason: 'No supported plugin index found' };
  const plugins = update.plugins.filter(item => item.name !== NAME);
  plugins.push({ name: NAME, status: true, description: 'OpenTranslator runtime text layer', parameters: {} });
  fs.mkdirSync(path.dirname(update.file), { recursive: true });
  fs.writeFileSync(update.file, fs.readFileSync(TEMPLATE, 'utf8'), 'utf8');
  const current = fs.readFileSync(update.index, 'utf8');
  const start = current.indexOf('['), end = current.lastIndexOf(']');
  fs.writeFileSync(update.index, current.slice(0, start) + JSON.stringify(plugins, null, 2) + current.slice(end + 1), 'utf8');
  return { installed: true, files: [update.file, update.index] };
}

const idFor = text => 'rpgm-runtime:' + crypto.createHash('sha1').update(text).digest('hex').slice(0, 16);

// Codes out ("\\N[1]" is drawn as the name), one space between words.
const plain = text => String(text).replace(/\\[A-Za-z]+(?:\[[^\]]*\]|<[^>]*>)?|\\./g, ' ').replace(/[\s\u3000]+/g, ' ').trim();
const isTarget = (text, target) => Boolean(target) && require('../../core/quality/scriptDetector').looksLikeTargetLanguage(plain(text), target);

// Audit 2026-12-19: while a translated game runs, what it draws is mostly our
// own translation. Once that translation was undone nothing said so any more,
// and 1,417 Portuguese lines were sent to be translated again. Before an undo,
// the recorded text that the translated files hold (whole or a drawn piece of
// it), or that is in the target language, is dropped.
function forgetOwnText(game, ownTexts, target = '') {
  const file = path.join(folder(game), 'captured.json'), captured = readJson(file, null);
  if (!Array.isArray(captured)) return { kept: 0, dropped: 0 };
  const own = new Set(ownTexts.map(plain)), all = [...own].join('\n');
  const kept = captured.filter(text => {
    if (typeof text !== 'string') return false;
    const value = plain(text);
    return value && !own.has(value) && !(value.length >= 4 && all.includes(value)) && !isTarget(text, target);
  });
  if (kept.length !== captured.length) fs.writeFileSync(file, JSON.stringify(kept, null, 1), 'utf8');
  return { kept: kept.length, dropped: captured.length - kept.length };
}

// Captured text that the data files do not already hold, as OpenTranslator
// rows. `known` is every text extracted from the files (original or
// translated), so text the files cover is not translated twice. With
// `applied`, a row shows its translation, which the post-apply check reads.
function texts(game, { known = new Set(), applied = false, target = '' } = {}) {
  const captured = readJson(path.join(folder(game), 'captured.json'), []);
  const table = readJson(path.join(folder(game), 'runtime.json'), {}) || {};
  const shown = new Set(Object.values(table));
  const sources = new Set([...(Array.isArray(captured) ? captured : []), ...Object.keys(table)]);
  const rows = [];
  for (const original of sources) {
    if (typeof original !== 'string' || !original.trim()) continue;
    if (!Object.prototype.hasOwnProperty.call(table, original) && (known.has(original) || shown.has(original) || isTarget(original, target))) continue;
    const value = applied && typeof table[original] === 'string' && table[original] ? table[original] : original;
    rows.push({ id: idFor(original), file: FOLDER + '/captured.json', key: original, format: 'rpgm_runtime',
      nativeKind: 'runtime', original: value, clean: value, sourceText: original,
      context: 'Text drawn by the running game (not in the data files)' });
  }
  return rows;
}

function writeTable(game, entries) {
  fs.mkdirSync(folder(game), { recursive: true });
  const file = path.join(folder(game), 'runtime.json');
  const table = readJson(file, {}) || {};
  let count = 0;
  for (const [original, translated] of entries) {
    if (typeof original !== 'string' || typeof translated !== 'string' || !translated.trim()) continue;
    table[original] = translated;
    count++;
  }
  fs.writeFileSync(file, JSON.stringify(table, null, 1), 'utf8');
  return { count, file };
}

// After a rollback took the plugin away, the captured text and table go too.
function cleanup(game) {
  const root = webRoot(game);
  if (fs.existsSync(path.join(root, 'js', 'plugins', NAME + '.js'))) return false;
  fs.rmSync(folder(game), { recursive: true, force: true });
  return true;
}

module.exports = { NAME, FOLDER, plan, install, texts, forgetOwnText, writeTable, cleanup, webRoot, idFor };
