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

// Audit 2026-12-23: some games load their plugins by a script of their own and
// have no js/plugins.js. They are still MV/MZ: index.html and the engine's core.
const isOpenRoot = dir => fs.existsSync(path.join(dir, 'index.html')) && ['rpg_core.js', 'rmmz_core.js'].some(name => fs.existsSync(path.join(dir, 'js', name)));
const isRoot = dir => fs.existsSync(path.join(dir, 'js', 'plugins.js')) || isOpenRoot(dir);
// The folder with index.html, js and data, or null when it is not MV/MZ.
// MV keeps the game in www/; MZ in the game folder itself.
function findRoot(game) { return [path.join(game, 'www'), game].find(isRoot) || null; }
function webRoot(game) { return findRoot(game) || game; }
const MAIN_TAG = /<script\b[^>]*\bsrc\s*=\s*["']js\/main\.js["'][^>]*>/i;
const OWN_TAG = '<script type="text/javascript" src="js/' + NAME + '.js"></script>';
const pluginFiles = root => [path.join(root, 'js', 'plugins', NAME + '.js'), path.join(root, 'js', NAME + '.js')];
function refuseForeign(file) {
  if (fs.existsSync(file) && !fs.readFileSync(file, 'utf8').startsWith('/* OpenTranslator:')) {
    throw new Error('Refusing to overwrite a plugin not owned by OpenTranslator');
  }
}
const folder = game => path.join(webRoot(game), FOLDER);

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, '')); } catch { return fallback; }
}

function plan(game) {
  const root = webRoot(game), index = path.join(root, 'js', 'plugins.js');
  if (!fs.existsSync(index)) {
    // Loaded by index.html itself, just before the game starts.
    const page = path.join(root, 'index.html');
    if (!isOpenRoot(root) || !MAIN_TAG.test(fs.readFileSync(page, 'utf8'))) return null;
    const file = path.join(root, 'js', NAME + '.js'), table = path.join(folder(game), 'runtime.json');
    refuseForeign(file);
    return { page, file, table, created: !fs.existsSync(file), tableCreated: !fs.existsSync(table) };
  }
  const text = fs.readFileSync(index, 'utf8');
  const start = text.indexOf('['), end = text.lastIndexOf(']');
  if (start < 0 || end < start) throw new Error('Unsupported RPG Maker plugin index');
  const plugins = JSON.parse(text.slice(start, end + 1));
  if (!Array.isArray(plugins)) throw new Error('RPG Maker plugin index must contain an array');
  const file = path.join(root, 'js', 'plugins', NAME + '.js');
  refuseForeign(file);
  const table = path.join(folder(game), 'runtime.json');
  return { index, file, text, start, end, plugins, table, created: !fs.existsSync(file), tableCreated: !fs.existsSync(table) };
}

// Our plugin goes last, so it wraps whatever the game's plugins installed.
function install(game, prepared) {
  const update = prepared || plan(game);
  if (!update) return { installed: false, reason: 'No supported plugin index found' };
  // What was measured on the screen belongs to the texts written before.
  fs.rmSync(path.join(folder(game), 'screen.json'), { force: true });
  if (update.page) {
    fs.writeFileSync(update.file, fs.readFileSync(TEMPLATE, 'utf8'), 'utf8');
    const html = fs.readFileSync(update.page, 'utf8');
    if (!html.includes(OWN_TAG)) fs.writeFileSync(update.page, html.replace(MAIN_TAG, tag => OWN_TAG + tag), 'utf8');
    return { installed: true, files: [update.file, update.page] };
  }
  const plugins = update.plugins.filter(item => item.name !== NAME);
  plugins.push({ name: NAME, status: true, description: 'OpenTranslator runtime text layer', parameters: {} });
  fs.mkdirSync(path.dirname(update.file), { recursive: true });
  fs.writeFileSync(update.file, fs.readFileSync(TEMPLATE, 'utf8'), 'utf8');
  const current = fs.readFileSync(update.index, 'utf8');
  const start = current.indexOf('['), end = current.lastIndexOf(']');
  fs.writeFileSync(update.index, current.slice(0, start) + JSON.stringify(plugins, null, 2) + current.slice(end + 1), 'utf8');
  return { installed: true, files: [update.file, update.index] };
}

// What the game measured on its own screen, or null when nobody opened it yet.
function screenReport(game) {
  const report = readJson(path.join(folder(game), 'screen.json'), null);
  return report && Array.isArray(report.issues) && report.checked > 0 ? report : null;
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
    if (require('../../translation/uiTerms').lookup(value, target)) return true;
    // One Latin word inside a line proves nothing: "Continue" is also Portuguese.
    const piece = value.length >= 4 && !/^[\p{Script=Latin}\p{M}\p{P}]+$/u.test(value) && all.includes(value);
    return value && !own.has(value) && !piece && !isTarget(text, target);
  });
  if (kept.length !== captured.length) fs.writeFileSync(file, JSON.stringify(kept, null, 1), 'utf8');
  return { kept: kept.length, dropped: captured.length - kept.length };
}

// Captured text that the data files do not already hold, as OpenTranslator
// rows. `known` is every text extracted from the files (original or
// translated), so text the files cover is not translated twice. With
// `applied`, a row shows its translation, which the post-apply check reads.
// `candidates` are texts of plugin code, translated before they are first drawn.
function texts(game, { known = new Set(), applied = false, target = '', candidates = [] } = {}) {
  const captured = readJson(path.join(folder(game), 'captured.json'), []);
  const table = readJson(path.join(folder(game), 'runtime.json'), {}) || {};
  const shown = new Set(Object.values(table));
  const sources = new Set([...(Array.isArray(captured) ? captured : []), ...Object.keys(table), ...candidates]);
  // A candidate the data files also hold somewhere else is still drawn from its own place.
  // Read back: one whose translation is the same text is not in the table, and still counts.
  const always = new Set(applied ? candidates : candidates.filter(text => !isTarget(text, target) && !shown.has(text)));
  // "Continue  \u203a": the layer builds it from "Continue". Sent whole, a service gave
  // it back unchanged, and that answer hid the translation of the word.
  const direct = new Set(candidates), { lookup } = require('../../translation/uiTerms');
  const decorated = text => {
    // Read back: what was written to the table is looked for, whatever the files hold now.
    if (direct.has(text) || (applied && Object.prototype.hasOwnProperty.call(table, text))) return false;
    const core = text.replace(/^[^\p{L}\\{}]+|[^\p{L}\\{}]+$/gu, '');
    return core !== text && (direct.has(core) || Boolean(lookup(core, target)));
  };
  const rows = [];
  for (const original of sources) {
    if (typeof original !== 'string' || !original.trim() || decorated(original)) continue;
    if (!always.has(original) && !Object.prototype.hasOwnProperty.call(table, original) && (known.has(original) || shown.has(original) || isTarget(original, target))) continue;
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
  if (pluginFiles(root).some(file => fs.existsSync(file))) return false;
  fs.rmSync(folder(game), { recursive: true, force: true });
  return true;
}

module.exports = { NAME, FOLDER, screenReport, plan, install, texts, forgetOwnText, writeTable, cleanup, findRoot, webRoot, idFor };
