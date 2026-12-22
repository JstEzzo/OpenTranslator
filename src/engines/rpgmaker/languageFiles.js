'use strict';
// Audit 2026-12-19: some MV/MZ games bring their own translations in one file
// per language (i18n/en.json, i18n/ja.json ...) that a plugin puts over the
// data files while the game runs. Translating the data files then showed
// nothing to who plays in one of those languages, and started from the
// author's language although a finished English text was there. The texts of
// one language file are translated in place; the player chooses that language.
//
// A language file is an object with a "strings" dictionary (original text ->
// text shown) and optional "system", "db" and "overrides" dictionaries. Only
// values change: the keys are how the plugin finds each text.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { load: loadPluginIndex } = require('./pluginTextData');
const { dataDirectory, divide, normalize } = require('./nativeTextData');
const TranslationRegistry = require('./translationRegistry');
const { replaceFile } = require('../../utils/replaceFile');

const SECTIONS = ['system', 'db', 'strings', 'overrides'];
const CODE = /^([a-z]{2,3}(?:[-_][a-z0-9]{2,8})?)\.json$/i;
const isObject = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const parse = file => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
const webRoot = game => fs.existsSync(path.join(game, 'www', 'js', 'plugins.js')) ? path.join(game, 'www') : game;

function folders(root, game) {
  let plugins = [];
  try { plugins = (loadPluginIndex(game)?.plugins || []).filter(plugin => plugin && plugin.status); } catch { return []; }
  const found = new Set();
  for (const plugin of plugins) {
    for (const value of Object.values(plugin.parameters || {})) {
      if (typeof value !== 'string' || !/^[\w./-]{1,80}$/.test(value)) continue;
      const folder = path.resolve(root, value), relative = path.relative(root, folder);
      if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) continue;
      try { if (fs.statSync(folder).isDirectory()) found.add(folder); } catch { /* not a folder */ }
    }
  }
  return [...found];
}

const size = data => SECTIONS.reduce((sum, name) => sum + (isObject(data[name]) ? Object.keys(data[name]).length : 0), 0);

// The folder, its languages and the one to translate: the language asked for,
// then English, Japanese, the fullest. One with under 80% of the fullest
// file's texts is unfinished and is not used.
function find(game, { sl } = {}) {
  const root = webRoot(game);
  for (const folder of folders(root, game)) {
    const languages = [];
    for (const name of fs.readdirSync(folder)) {
      const match = CODE.exec(name);
      if (!match) continue;
      try {
        const data = parse(path.join(folder, name));
        if (isObject(data) && isObject(data.strings)) languages.push({ code: match[1], file: path.join(folder, name), data, count: size(data) });
      } catch { /* not a language file */ }
    }
    if (languages.length < 2) continue;
    const most = Math.max(...languages.map(item => item.count));
    const full = languages.filter(item => item.count >= most * 0.8).sort((a, b) => b.count - a.count);
    if (!most) continue;
    const base = code => String(code || '').toLowerCase().split(/[-_]/)[0];
    const chosen = [sl, 'en', 'ja'].map(code => code && full.find(item => base(item.code) === base(code))).find(Boolean) || full[0];
    let terms = [];
    // Names the author marked to stay the same in every language.
    try { terms = parse(path.join(folder, '_protected.json')).tokens.filter(term => typeof term === 'string' && term.trim()); } catch { /* none */ }
    return { root, folder, languages, chosen, terms };
  }
  return null;
}

function extract(game, options = {}) {
  const found = find(game, options);
  if (!found) return TranslationRegistry.extract(game, dataDirectory(game), options);
  const { chosen } = found, file = path.relative(game, chosen.file).replace(/\\/g, '/');
  const texts = [];
  for (const section of SECTIONS) {
    if (!isObject(chosen.data[section])) continue;
    for (const [key, value] of Object.entries(chosen.data[section])) {
      if (typeof value !== 'string' || !/\p{L}/u.test(value) || (section === 'system' && key === 'gameTitle')) continue;
      // Lines were broken for the width of that language; ours are broken again.
      texts.push({ id: `rpgm-language:${file}:${section}:${key}`, file, keys: [section, key], original: value, clean: normalize(value),
        format: 'rpgm_language', nativeKind: 'language', category: section === 'strings' || section === 'overrides' ? 'event.dialogue' : 'database.field',
        sourceLanguage: chosen.code, sourceFile: chosen.file });
    }
  }
  // The author's spellings of one text, brought together by the plugin before it looks the text up.
  const spelling = Object.assign({}, ...found.languages.map(item => isObject(item.data.normalize) ? item.data.normalize : {}));
  const { data } = chosen, has = (section, key) => typeof data[section]?.[key] === 'string' && data[section][key] !== '';
  const inStrings = line => !/\p{L}/u.test(line) || has('strings', line) || has('strings', spelling[line]);
  // Whether a text of the data files is shown from the language file instead.
  const covers = text => {
    const stem = path.basename(text.file || '', '.json'), keys = text.keys || [];
    if (stem === 'System') return has('system', keys.join('.'));
    if (keys.length === 2 && has('db', `${stem}:${keys[0]}:${keys[1]}`)) return true;
    return (stem === 'CommonEvents' || /^Map\d+$/.test(stem)) && (text.sourceLines || [text.original]).every(line => inStrings(String(line)));
  };
  return { texts, covers, terms: found.terms, file: chosen.file,
    stringTables: { chosen: chosen.code, languages: Object.fromEntries(found.languages.map(item => [item.code, item.count])) } };
}

// A message window breaks lines by itself (TextWrap); menu descriptions and
// system texts keep the number of lines they had.
const layout = (text, value) => text.room ? divide(normalize(value), TranslationRegistry.lineCount(text, normalize(value))).join('\n')
  : text.keys[0] === 'strings' || text.keys[0] === 'overrides' ? normalize(value)
  : divide(normalize(value), text.original.split('\n').length).join('\n');

function apply(game, texts, translations) {
  const byFile = new Map();
  let count = 0;
  for (const text of texts) {
    const translated = translations.get(text.id);
    if (typeof translated !== 'string' || !translated.trim() || normalize(translated) === text.clean) continue;
    if (!byFile.has(text.file)) {
      const target = path.resolve(game, text.file), relative = path.relative(game, target);
      if (relative.startsWith('..') || path.isAbsolute(relative)) throw new Error('Unexpected language file path');
      const raw = fs.readFileSync(target, 'utf8');
      byFile.set(text.file, { target, raw, data: parse(target) });
    }
    const { data } = byFile.get(text.file), key = text.keys.at(-1);
    const holder = text.keys.slice(0, -1).reduce((node, step) => node?.[step], data);
    if (holder?.[key] !== text.original) throw new Error('Language file changed before application');
    holder[key] = layout(text, translated);
    count++;
  }
  const modifiedFiles = [], fileHashes = {};
  for (const { target, raw, data } of byFile.values()) {
    const indent = /^\uFEFF?\{\r?\n([ \t]+)/.exec(raw)?.[1];
    const bytes = Buffer.from(JSON.stringify(data, null, indent) + (/\n$/.test(raw) ? '\n' : ''));
    replaceFile(target, bytes);
    modifiedFiles.push(target);
    fileHashes[path.relative(game, target)] = crypto.createHash('sha256').update(bytes).digest('hex');
  }
  return { count, modifiedFiles, fileHashes };
}

module.exports = { find, extract, apply };
