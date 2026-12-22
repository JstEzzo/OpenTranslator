'use strict';
// Audit 2026-12-22: an MV game brought its translations as registries in the
// data folder: { "map/event/page/n": { source, translation, fingerprint } }.
// `source` is how the game finds each entry (some also keep its SHA-256) and
// `fingerprint` is the SHA-256 of the original map page. Translating `source`
// or the maps made every entry stop matching: the game lost its finished
// English and most of the texts sent to translation were lookup keys.
//
// With a complete registry, only the texts shown in one of its languages are
// translated, in place, and the data files stay byte for byte as they were.
// The player chooses that language in the game.
const fs = require('fs');
const path = require('path');

const NAMES = { english: 'en', japanese: 'ja', korean: 'ko', chinese: 'zh', spanish: 'es', french: 'fr', german: 'de', russian: 'ru', italian: 'it' };
const CODES = /^(?:en|ja|ko|zh|es|fr|de|ru|it|pt|pl|tr|th|vi|id|uk)(?:[-_][a-z]{2,4})?$/i;
const SCRIPT = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/;
const ENGINE_FILE = /^(?:Actors|Animations|Armors|Classes|CommonEvents|Enemies|Items|Map\d+|MapInfos|Skills|States|System|Tilesets|Troops|Weapons)\.json$/i;
const isObject = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const flat = value => String(value).replace(/\s+/gu, ' ').trim();
const width = line => line.replace(/\\[a-z]+(?:\[[^\]]*\])?|\\[^a-z\s]/gi, '').length;

// The names of the shown texts beside a source: source -> translation, text;
// sourceName -> name; descriptionSource -> descriptionText.
function shownBeside(key) {
  if (key === 'source') return ['translation', 'text'];
  let match = /^source([A-Z]\w*)$/.exec(key);
  if (match && match[1] !== 'Hash') return [match[1][0].toLowerCase() + match[1].slice(1)];
  match = /^(\w+)Source$/.exec(key);
  return match ? [match[1] + 'Text', match[1] + 'Translation'] : [];
}

/** Whether `key` of this object is what a translation is looked up by. */
function isSourceKey(node, key) {
  if (!isObject(node)) return false;
  return shownBeside(key).some(name => typeof node[name] === 'string' || (isObject(node[name]) && Object.keys(node[name]).some(code => CODES.test(code))) ||
    (Array.isArray(node[name]) && Array.isArray(node[key])));
}

function scan(data, language, visit) {
  const walk = (node, keys, lang) => {
    if (Array.isArray(node)) { node.forEach((item, index) => { if (item && typeof item === 'object') walk(item, keys.concat(index), lang); }); return; }
    const entries = Object.entries(node);
    // { en: "...", ko: "..." }: one text in several languages.
    const codes = entries.filter(([key, value]) => CODES.test(key) && typeof value === 'string');
    if (codes.length >= 2 && codes.length === entries.length) {
      for (const [key, value] of codes) visit(key, keys.concat(key), value, null);
      return;
    }
    // { "original text": "shown text" } in a file of one language.
    if (lang && entries.length >= 5 && entries.every(([, value]) => typeof value === 'string') &&
        entries.filter(([key]) => SCRIPT.test(key)).length >= entries.length * 0.8) {
      for (const [key, value] of entries) visit(lang, keys.concat(key), value, key);
      return;
    }
    const done = new Set();
    for (const [key, source] of entries) {
      if (!isSourceKey(node, key)) continue;
      done.add(key);
      for (const name of shownBeside(key)) {
        const shown = node[name];
        if (typeof shown === 'string' && lang) { done.add(name); visit(lang, keys.concat(name), shown, source); }
        else if (Array.isArray(shown) && Array.isArray(source) && lang) {
          done.add(name);
          shown.forEach((value, index) => { if (typeof value === 'string') visit(lang, keys.concat(name, index), value, source[index]); });
        }
      }
    }
    for (const [key, value] of entries) {
      if (!done.has(key) && value && typeof value === 'object') walk(value, keys.concat(key), CODES.test(key) ? key : lang);
    }
  };
  if (data && typeof data === 'object') walk(data, [], language);
}

function messageBlocks(dir, files) {
  let blocks = 0;
  const walk = node => {
    if (Array.isArray(node)) node.forEach((item, index) => { if (item?.code === 401 && node[index - 1]?.code !== 401) blocks++; });
    if (node && typeof node === 'object') Object.values(node).forEach(walk);
  };
  for (const file of files) if (/^(?:Map\d+|CommonEvents)\.json$/i.test(file)) walk(read(path.join(dir, file)));
  return blocks;
}
const read = file => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));

function find(dir, { sl } = {}) {
  const names = fs.readdirSync(dir).filter(name => name.endsWith('.json')).sort();
  const units = [];
  for (const name of names.filter(item => !ENGINE_FILE.test(item))) {
    const file = path.join(dir, name);
    let data;
    try { data = read(file); } catch { continue; }
    const scope = typeof data?.scope === 'string' && CODES.test(data.scope) ? data.scope : NAMES[/^[a-z]+/i.exec(name)?.[0].toLowerCase()];
    scan(data, scope, (code, keys, value, source) => {
      if (value.trim()) units.push({ language: code.toLowerCase(), file, keys, value, source });
    });
  }
  // Only entries with a source are proof that the data files are looked up.
  const counts = {};
  for (const unit of units) if (typeof unit.source === 'string') counts[unit.language] = (counts[unit.language] || 0) + 1;
  if (!Object.keys(counts).length) return null;
  const blocks = messageBlocks(dir, names);
  const full = Object.keys(counts).filter(code => blocks && counts[code] >= blocks * 0.8).sort((a, b) => counts[b] - counts[a]);
  if (!full.length) return null;
  const base = code => String(code || '').toLowerCase().split(/[-_]/)[0];
  const language = [sl, 'en', 'ja'].map(code => code && full.find(item => base(item) === base(code))).find(Boolean) || full[0];
  return { language, counts, units: units.filter(unit => unit.language === language) };
}

function extract(game, dir, options = {}) {
  const found = dir && find(dir, options);
  if (!found) return null;
  // The room each kind of text has, as the author used it.
  const room = new Map(), kind = unit => unit.file + '|' + unit.keys.filter(key => typeof key === 'string').at(-1);
  const kindOf = unit => unit.source !== null && unit.keys.at(-1) === unit.source ? unit.file : kind(unit);
  for (const unit of found.units) {
    const lines = unit.value.split('\n'), entry = room.get(kindOf(unit)) || { lines: 1, widths: [] };
    entry.lines = Math.max(entry.lines, lines.length);
    entry.widths.push(Math.max(...lines.map(width)));
    room.set(kindOf(unit), entry);
  }
  for (const entry of room.values()) entry.width = entry.widths.sort((a, b) => a - b)[Math.floor((entry.widths.length - 1) * 0.99)];
  // A line shown as "..." is covered, but has nothing to translate.
  const texts = found.units.filter(unit => /\p{L}/u.test(unit.value)).map(unit => {
    const file = path.relative(game, unit.file).replace(/\\/g, '/'), { lines, width: limit } = room.get(kindOf(unit));
    return { id: `rpgm-registry:${file}:${JSON.stringify(unit.keys)}`, file, keys: unit.keys, original: unit.value, clean: flat(unit.value),
      format: 'rpgm_language', nativeKind: 'language', category: 'event.dialogue', room: { lines, width: limit },
      sourceLanguage: found.language, sourceFile: unit.file };
  });
  const sources = new Set();
  for (const { source } of found.units) if (typeof source === 'string') for (const part of [source, ...source.split('\n')]) sources.add(flat(part));
  // The registries themselves hold keys and the other languages, not text shown in this one.
  const covers = text => !ENGINE_FILE.test(path.basename(text.file || '')) || (text.sourceLines || [text.original]).every(line => !/\p{L}/u.test(line) || sources.has(flat(line)));
  return { texts, covers, terms: [], keepsData: true, stringTables: { chosen: found.language, languages: found.counts } };
}

/** Number of lines for a translated text: the original's, or more if the author's room allows it. */
function lineCount(text, value) {
  const { lines, width: limit } = text.room;
  return Math.min(Math.max(text.original.split('\n').length, Math.ceil(width(value) / Math.max(1, limit))), lines);
}

module.exports = { extract, isSourceKey, lineCount };
