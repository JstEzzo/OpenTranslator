"use strict";
// Audit 2026-12-10: RPG Maker MV/MZ plugins declare each parameter and each
// plugin-command argument with a type in their header (@param/@arg + @type).
// Visible plugin text (popups, menu labels, warnings, help lines) was never
// translated because only one plugin had a hand-written schema. This module
// reads those declarations so text can be found by type and name for any
// plugin, and keeps everything else (files, numbers, select keywords, IDs) out.
const fs = require('fs'), path = require('path');

const TEXT_TYPES = new Set(['', 'string', 'multiline_string', 'note']);
const cache = new Map();

function pluginFile(root, name) {
  const parts = String(name || '').split('/');
  if (!parts.every(part => part && part !== '.' && part !== '..' && !/[\\:]/.test(part))) return null;
  for (const base of [path.join(root, 'www', 'js', 'plugins'), path.join(root, 'js', 'plugins')]) {
    const file = path.join(base, ...parts) + '.js';
    const info = fs.lstatSync(file, { throwIfNoEntry: false });
    if (info?.isFile() && info.size <= 5_000_000) return file;
  }
  return null;
}

function parse(source) {
  const result = { params: new Map(), commands: new Map(), structs: new Map() };
  for (const block of source.matchAll(/\/\*(?::|~struct~([A-Za-z0-9_]+):)[\s\S]*?\*\//g)) {
    const structName = block[1];
    let target = structName ? (result.structs.get(structName) || new Map()) : result.params;
    if (structName) result.structs.set(structName, target);
    let current = null;
    for (const line of block[0].split(/\r?\n/)) {
      const tag = line.match(/@(param|arg|command|type)\s+(.*?)\s*$/);
      if (!tag) continue;
      const [, kind, value] = tag;
      if (kind === 'command' && !structName) {
        target = result.commands.get(value) || new Map();
        result.commands.set(value, target);
        current = null;
      } else if (kind === 'param' && !structName) {
        target = result.params;
        current = value;
        if (!target.has(current)) target.set(current, '');
      } else if (kind === 'param' || kind === 'arg') {
        current = value;
        if (!target.has(current)) target.set(current, '');
      } else if (kind === 'type' && current !== null) {
        if (target.get(current) === '') target.set(current, value);
      }
    }
  }
  return result;
}

function load(root, name) {
  const file = pluginFile(root, name);
  if (!file) return null;
  if (!cache.has(file)) cache.set(file, parse(fs.readFileSync(file, 'utf8')));
  return cache.get(file);
}

// Names whose last word says "shown text", and words that make a name a
// reference to something else (an event, a file, a switch...).
const DISPLAY_WORDS = new Set(['text', 'texts', 'message', 'messages', 'msg', 'format', 'label', 'name', 'title', 'caption', 'help', 'description', 'desc', 'word', 'words', 'vocab']);
const REFERENCE_WORDS = new Set(['id', 'ids', 'event', 'element', 'file', 'files', 'image', 'img', 'picture', 'pict', 'pic', 'switch',
  'variable', 'var', 'anim', 'animation', 'se', 'bgm', 'bgs', 'me', 'sound', 'font', 'icon', 'symbol', 'key', 'tag', 'script', 'eval',
  'code', 'class', 'plugin', 'face', 'character', 'method', 'folder', 'path', 'color', 'colour', 'param', 'state', 'skill', 'common',
  'sfx', 'voice', 'audio', 'locale', 'url']);

// Audit 2026-12-13: VisuStella plugins (the most common MZ plugin family) put
// the type in the name: "TextStr:str", "Help:json", "ShowJS:func". The suffix
// says how the value is stored; ":json" is a JSON-encoded string.
const TYPE_SUFFIX = /^(.*?):(str|num|eval|json|func|note|struct|boolean|bool|arraystr|arraynum|arrayeval|arrayjson|arrayfunc|arraystruct)$/i;
const SUFFIX_TYPES = { str: 'string', note: 'note', json: 'json', arraystr: 'string[]', arrayjson: 'json[]', struct: '', arraystruct: '[]' };
function splitTyped(name) {
  const match = String(name).match(TYPE_SUFFIX);
  return match ? { base: match[1], suffix: match[2].toLowerCase() } : { base: String(name), suffix: '' };
}
// The type a suffix gives; null when there is no suffix, 'code' for values
// that are numbers, booleans or JavaScript.
function suffixType(name) {
  const { suffix } = splitTyped(name);
  if (!suffix) return null;
  return Object.hasOwn(SUFFIX_TYPES, suffix) ? SUFFIX_TYPES[suffix] : 'code';
}

function words(name) {
  const parts = splitTyped(name).base.replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2').replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/([A-Za-z])(\d)/g, '$1 $2').replace(/(\d)([A-Za-z])/g, '$1 $2')
    .split(/[^A-Za-z0-9]+/).filter(Boolean).map(word => word.toLowerCase());
  // "SParamVocab2": a numbered copy of the same field.
  while (parts.length > 1 && /^\d+$/.test(parts.at(-1))) parts.pop();
  // "TextStr" is the text version of "TextJS".
  if (parts.length > 1 && parts.at(-1) === 'str') parts.pop();
  return parts;
}

// A name ending in one of these is shown text even if it mentions a thing
// ("NotOrderedStateText", "CommonHelpText").
const STRONG_DISPLAY_WORDS = new Set(['text', 'texts', 'message', 'messages', 'msg', 'help', 'description', 'desc', 'caption', 'format', 'title', 'vocab']);
// Multilingual plugins keep one field per language ({"jp": "...", "en": "..."}).
const LANGUAGE_FIELDS = new Set(['jp', 'ja', 'jpn', 'japanese', 'en', 'eng', 'english', 'zh', 'cn', 'chs', 'cht', 'tw', 'chinese', 'ko', 'kr', 'korean']);
const CODE_WORDS = new Set(['script', 'eval', 'code', 'formula', 'js', 'css', 'json', 'regexp', 'regex']);

function isDisplayName(name, { command = false } = {}) {
  const parts = words(name);
  if (parts.length === 1 && LANGUAGE_FIELDS.has(parts[0])) return true;
  if (parts.length && STRONG_DISPLAY_WORDS.has(parts.at(-1)) && !parts.some(part => CODE_WORDS.has(part))) return true;
  if (!parts.length || !DISPLAY_WORDS.has(parts.at(-1))) return false;
  if (parts.some(part => REFERENCE_WORDS.has(part))) return false;
  // "labelName", "labelEndName": the name of a label to jump to.
  if (parts.includes('label') && parts.at(-1) === 'name') return false;
  // A lone "name" or "label" argument of a command usually names a thing the
  // command looks up (a popup, a picture, an animation instance).
  if (command && parts.length === 1 && ['name', 'label'].includes(parts[0])) return false;
  return true;
}

// Decides for one string inside a parameter or argument: `top` is the name of
// the parameter it sits in, `field` the name of the struct field (or the
// same name), `type` the declared type of that field.
function isDisplayField({ top, field, type, command = false, siblings = [] }) {
  if (!TEXT_TYPES.has(type || '')) return false;
  const parts = words(field);
  if (parts.some(part => CODE_WORDS.has(part))) return false;
  if (isDisplayName(field, { command })) return true;
  // Free text areas ("DetailNote" declared as note or multiline_string) are prose.
  if (type === 'multiline_string' || type === 'note') return true;
  // Choice buttons ("SceneChoiceYes", "ChoiceCancel").
  if (parts.includes('choice') && !parts.some(part => REFERENCE_WORDS.has(part) || part === 'commands')) return true;
  // A plain string next to a title or text field in the same record is part
  // of what that record shows ("Place" beside "Title" in a quest).
  if (type === 'string' && siblings.some(name => name !== field && STRONG_DISPLAY_WORDS.has(words(name).at(-1))) &&
      !parts.some(part => REFERENCE_WORDS.has(part)) && !(parts.length === 1 && ['name', 'label', 'key', 'value'].includes(parts[0]))) return true;
  // Fields inside a parameter called "Text", "Messages"... are its texts.
  const outer = words(top);
  return field !== top && outer.length > 0 && STRONG_DISPLAY_WORDS.has(outer.at(-1)) && !outer.some(part => CODE_WORDS.has(part));
}

function looksTechnical(value) {
  const text = String(value).trim();
  if (!/\p{L}/u.test(text)) return true;
  if (/[\\/][\w.-]+\.(?:png|jpe?g|ogg|m4a|wav|json|js|csv|txt|webm|mp4)\b/i.test(text)) return true;
  if (/\$game|\$data|=>|\bfunction\b|\bthis\.|\breturn\b/.test(text)) return true;
  // A dot inside a name (Scene.Map) is code; one that ends a word ("Sim.", "OK.") is a sentence.
  if (/^[A-Za-z_][\w.-]*$/.test(text) && /[_\d]|\.\w|[a-z][A-Z]/.test(text)) return true;
  return false;
}

// Calls visit(value, keys, name, type) for every string inside a parameter
// value, following JSON-encoded arrays and structs.
function walkValue(value, type, name, keys, structs, visit, inherited = []) {
  type = type || '';
  const fromSuffix = suffixType(name);
  if (fromSuffix !== null && !(fromSuffix === '' && type.startsWith('struct<')) && !(fromSuffix === '[]' && type.endsWith('[]'))) type = fromSuffix;
  if (type === 'json') {
    if (typeof value !== 'string') return;
    let text; try { text = JSON.parse(value); } catch { return; }
    if (typeof text === 'string') visit(text, keys.concat('$json'), name, 'note', inherited);
    return;
  }
  if (type.endsWith('[]')) {
    if (typeof value !== 'string') return;
    let list; try { list = JSON.parse(value); } catch { return; }
    if (!Array.isArray(list)) return;
    // Each item has the type of the list without "array": "X:arraystruct"
    // holds "X:struct" items.
    const itemName = String(name).replace(/:array(\w+)$/i, ':$1');
    list.forEach((item, index) => walkValue(item, type.slice(0, -2), itemName, keys.concat('$json', index), structs, visit, inherited));
    return;
  }
  const struct = type.match(/^struct<([A-Za-z0-9_]+)>$/);
  if (struct || (type === '' && typeof value === 'string' && /^\s*[[{]/.test(value))) {
    if (typeof value !== 'string') return;
    let object; try { object = JSON.parse(value); } catch { if (!struct) visit(value, keys, name, type); return; }
    if (!object || typeof object !== 'object') { if (!struct) visit(value, keys, name, type); return; }
    const fields = struct ? structs.get(struct[1]) : null;
    const siblings = Array.isArray(object) ? [] : Object.keys(object);
    for (const [field, item] of Object.entries(object)) {
      walkValue(item, fields ? fields.get(field) : '', Array.isArray(object) ? name : field,
        keys.concat('$json', Array.isArray(object) ? Number(field) : field), structs, visit, siblings);
    }
    return;
  }
  if (typeof value === 'string') visit(value, keys, name, type, inherited);
}

module.exports = { TEXT_TYPES, load, parse, isDisplayName, isDisplayField, looksTechnical, walkValue, words, splitTyped };
