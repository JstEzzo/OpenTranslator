"use strict";
// Audit 2026-12-10: RPG Maker MV/MZ plugins declare each parameter and each
// plugin-command argument with a type in their header (@param/@arg + @type).
// Visible plugin text (popups, menu labels, warnings, help lines) was never
// translated because only one plugin had a hand-written schema. This module
// reads those declarations so text can be found by type and name for any
// plugin, and keeps everything else (files, numbers, select keywords, IDs) out.
const fs = require('fs'), path = require('path');

// Audit 2026-12-14: some plugins declare "@type text" (not an engine type,
// the editor shows a text box): NRP_MapTravel spot names stayed untranslated.
const TEXT_TYPES = new Set(['', 'string', 'multiline_string', 'note', 'text']);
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
  const result = { params: new Map(), commands: new Map(), structs: new Map(), choices: new Set() };
  for (const block of source.matchAll(/\/\*(?::|~struct~([A-Za-z0-9_]+):)[\s\S]*?\*\//g)) {
    const structName = block[1];
    let target = structName ? (result.structs.get(structName) || new Map()) : result.params;
    if (structName) result.structs.set(structName, target);
    let current = null;
    for (const line of block[0].split(/\r?\n/)) {
      const tag = line.match(/@(param|arg|command|type|option|value)\s+(.*?)\s*$/);
      if (!tag) continue;
      const [, kind, value] = tag;
      if (kind === 'option' || kind === 'value') { result.choices.add(value); continue; }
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

// Audit 2026-12-19: a record found by its name ("style.StyleName ===
// params.SaveLayoutStyle") or stored under it ("info[e.name] = ...") breaks when
// the name is translated. Only names and labels: code compares a text or a
// message mostly to see if it is empty. A bare "name" compared to something is
// usually a database name, so there only the second form counts.
function lookupFields(source) {
  const code = source.replace(/\/\*[\s\S]*?\*\//g, ''), found = new Set();
  const other = String.raw`(?!(?:undefined|null|true|false)\b)[A-Za-z_$]`;
  for (const pattern of [new RegExp(String.raw`\.(\w+)\s*===?\s*` + other, 'g'), /[\w$)\]]\s*===?\s*[A-Za-z_$][\w$]*(?:\.[\w$]+)*\.(\w+)\b(?!\s*[.(\[])/g]) {
    for (const match of code.matchAll(pattern)) if (words(match[1]).length > 1) found.add(match[1]);
  }
  for (const match of code.matchAll(/[\w$]\[[A-Za-z_$][\w$]*\.(\w+)\]\s*=(?!=)/g)) found.add(match[1]);
  return new Set([...found].filter(name => ['name', 'label'].includes(words(name).at(-1))));
}

// Every declared parameter with its factory value and options, for the plugin
// audit (tools/pluginCorpusAudit.js).
function describe(source) {
  const found = new Map();
  for (const block of source.matchAll(/\/\*(?::|~struct~([A-Za-z0-9_]+):)[\s\S]*?\*\//g)) {
    const struct = block[1] || '';
    let command = '', current = null;
    for (const line of block[0].split(/\r?\n/)) {
      const tag = line.match(/@(param|arg|command|type|default|option|value|text)(?:\s+(.*?))?\s*$/);
      if (!tag) continue;
      const [, kind, value = ''] = tag;
      if (kind === 'command') { command = value; current = null; } else if (kind === 'param' || kind === 'arg') {
        const owner = kind === 'arg' ? command : '', id = JSON.stringify([struct, owner, value]);
        if (!found.has(id)) found.set(id, { struct, command: owner, name: value, type: '', default: '', text: '', options: [], values: [] });
        current = found.get(id);
      } else if (!current) continue;
      else if (kind === 'option') current.options.push(value);
      else if (kind === 'value') current.values.push(value);
      else if (!current[kind]) current[kind] = value;
    }
  }
  return [...found.values()];
}
// "\"text\"" (a JSON-encoded string) -> text.
function unwrapDefault(value) {
  const text = String(value || '').trim();
  if (!text.startsWith('"')) return text;
  try { const inner = JSON.parse(text); return typeof inner === 'string' ? inner.trim() : text; } catch { return text; }
}

function load(root, name) {
  const file = pluginFile(root, name);
  if (!file) return null;
  if (!cache.has(file)) {
    const source = fs.readFileSync(file, 'utf8');
    cache.set(file, { ...parse(source), lookups: lookupFields(source) });
  }
  return cache.get(file);
}

// Names whose last word says "shown text", and words that make a name a
// reference to something else (an event, a file, a switch...).
const DISPLAY_WORDS = new Set(['text', 'texts', 'message', 'messages', 'msg', 'format', 'label', 'name', 'title', 'caption', 'help', 'description', 'desc', 'word', 'words', 'vocab']);
const REFERENCE_WORDS = new Set(['id', 'ids', 'event', 'element', 'file', 'files', 'image', 'img', 'picture', 'pict', 'pic', 'switch',
  'variable', 'var', 'anim', 'animation', 'se', 'bgm', 'bgs', 'me', 'sound', 'font', 'icon', 'symbol', 'key', 'tag', 'script', 'eval',
  'code', 'class', 'plugin', 'face', 'character', 'method', 'folder', 'path', 'color', 'colour', 'param', 'state', 'skill', 'common',
  'sfx', 'voice', 'audio', 'locale', 'url', 'function', 'func',
  'dir', 'directory', 'texture', 'motion', 'pose', 'property', 'meta']);
// Audit 2026-12-19 (41,000 parameters of 1,800 public plugins): a name ending
// in one of these sets how a text looks, it is not the text ("txtAlign").
const APPEARANCE_WORDS = new Set(['align', 'alignment', 'origin', 'show', 'visible', 'type', 'size', 'width', 'height', 'x', 'y', 'speed',
  'opacity', 'position', 'pos', 'style', 'mode', 'count', 'max', 'min', 'rows', 'cols', 'padding', 'offset', 'delay']);
// Words that say "shown text" only when the value itself is a phrase in a
// language written without Latin letters ("commandLoad": "ロード").
const WEAK_DISPLAY_WORDS = new Set(['command', 'term', 'terms', 'confirm', 'unit', 'display', 'entry', 'message', 'text']);
const CJK = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/;
// Lowercase words a plugin reads as a setting, whatever the field is called.
const SETTING_VALUE = /^(?:true|false|TRUE|FALSE|True|False|left|right|center|centre|middle|top|bottom|auto|none|null|undefined|png|jpe?g|webp|ogg|m4a)$/;
const isSettingValue = value => SETTING_VALUE.test(String(value).trim());
// A combo offers suggestions but accepts any text: one of its own options is a
// choice the plugin knows, a phrase the author typed is text.
function textType(type, value, choices) {
  if (type !== 'combo') return type;
  const text = String(value).trim();
  return CJK.test(text) && !choices?.has(text) ? 'string' : type;
}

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

// Audit 2026-12-19: the suffix only says how a value is stored. A declared
// choice list or resource ("Location:str" @type select, "DisplayedParams:arraystr"
// @type combo[]) is a setting: "MAT" became a word and the status broke.
const SETTING_TYPE = /^(?:select|combo|file|number|boolean|switch|variable|common_event|actor|class|skill|item|weapon|armor|enemy|troop|state|animation|tileset|map|location|icon|color)(?:\[\])*$/;

// VisuStella compares these factory values and then uses something else:
// "Untitled" means "the button's normal name", "Subtitle" means "no subtitle".
// Translated, the title menu showed the placeholder on every button.
function isUnsetDefault(name, value) {
  const { base, suffix } = splitTyped(name);
  const text = String(value).trim();
  return suffix !== '' && (text === 'Untitled' || (text === 'Subtitle' && base === 'Subtitle'));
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
// Audit 2026-12-14: the engine's ex-/sp-parameter codes. A field named after
// one ("hit", "cri" in FTKR_CustomSimpleActorStatus, ItemDescription) holds
// that parameter's shown name; left out, the same words were also kept as
// "keys" and blocked the menu labels of other plugins (TMSoloMenu).
const PARAM_CODES = new Set(['hit', 'eva', 'cri', 'cev', 'mev', 'mrf', 'cnt', 'hrg', 'mrg', 'trg',
  'tgr', 'grd', 'rec', 'pha', 'mcr', 'tcr', 'pdr', 'mdr', 'fdr', 'exr']);
// Shown-text words at the start of a name ("txtSubject_1", "Title_PlayTime").
const LEADING_DISPLAY_WORDS = new Set(['txt', 'text', 'title', 'msg', 'message', 'caption']);
// One lowercase word ending in a shown-text word ("loadtext", "subtitle").
const COMPOUND_DISPLAY = /^(?!context$)[a-z]+(?:text|texts|message|messages|title|caption)$/;
// Japanese parameter names (Ticker, many 2010s plugins): words that say
// "shown text", and words that make the value a reference to something else.
const JP_DISPLAY = /テキスト|文字列|文章|メッセージ|名前|表示名|タイトル|見出し|ラベル|説明|ヘルプ|コマンド名|用語/;
const JP_REFERENCE = /ファイル|画像|ピクチャ|フォント|スイッチ|変数|番号|ＩＤ|ID|色|カラー|音|ＳＥ|SE|BGM|アイコン|スクリプト|コモン|座標|サイズ|キー|ボタン/;

// Audit 2026-12-19: Chinese plugins (the Drill family, 361 public files) name
// their fields in Chinese: "用语-锁定的选项名", "标题窗口显示名", "说明内容-1".
// 名称 alone is left out: there it names a node or state the plugin looks up.
const CN_DISPLAY = /^用[语語]|(?:显示名|選項名稱|选项名|按钮名称|按钮名|描述内容|说明内容|文本内容|内容文本|提示信息|详细说明|用[语語])$/;
const CN_SETTING = /颜色|资源|图片|字体|是否|样式|方式|大小|宽度|高度|位置|动画|声音|音效|布局/;
function isDisplayName(name, { command = false } = {}) {
  const parts = words(name);
  // Codes and numbers beside the words ("テキスト2", "用语-HP文本") do not count.
  if (/[^\x00-\x7f]/.test(String(name)) && parts.every(part => /^(?:\d+|hp|mp|tp|ex|sp)$/.test(part))) {
    const stem = String(name).replace(/[-\s\d]+$/, '');
    if (CN_DISPLAY.test(stem)) return !CN_SETTING.test(stem);
    if (/[\u3040-\u30ff]/.test(stem) && /(?:名称|(?<!プラグイン)コマンド)$/.test(stem)) return !JP_REFERENCE.test(stem);
    return JP_DISPLAY.test(name) && !JP_REFERENCE.test(name);
  }
  if (parts.length === 1 && LANGUAGE_FIELDS.has(parts[0])) return true;
  if (parts.length === 1 && PARAM_CODES.has(parts[0])) return true;
  if (parts.length === 1 && COMPOUND_DISPLAY.test(parts[0])) return true;
  const reference = parts.some(part => REFERENCE_WORDS.has(part) || CODE_WORDS.has(part));
  if (parts.length > 1 && APPEARANCE_WORDS.has(parts.at(-1))) return false;
  if (parts.at(-1) === 'format' && parts.some(part => ['texture', 'image', 'file', 'audio'].includes(part))) return false;
  if (parts.length > 1 && LEADING_DISPLAY_WORDS.has(parts[0]) && !reference) return true;
  // "creditsCommand", "greedCommand": the label of a menu command. The name
  // of a plugin command is a key (gameKeys) and stays as it is anyway.
  if (parts.length > 1 && parts.at(-1) === 'command' && !reference && !parts.includes('plugin')) return true;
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
function isDisplayField({ top, field, type, command = false, siblings = [], value = '', verify = false }) {
  if (!TEXT_TYPES.has(type || '')) return false;
  const parts = words(field);
  if (parts.some(part => CODE_WORDS.has(part))) return false;
  if (isDisplayName(field, { command })) return true;
  if (!command && (verify || CJK.test(value)) && !parts.some(part => REFERENCE_WORDS.has(part)) && !APPEARANCE_WORDS.has(parts.at(-1))) {
    // "%1 の %2 が %3 回復した！": only a message has numbered gaps.
    if (/%\d/.test(value) || parts.some(part => WEAK_DISPLAY_WORDS.has(part))) return true;
  }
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

// One decision for a plugin parameter, shared by the extractor, the game keys
// and the plugin audit: 'text', or why it stays ('unset', 'key', 'setting',
// 'technical', 'value').
function parameterKind({ plugin = '', top, field, type, value, siblings = [], declared = null, verify = false }) {
  // verify: the value is our own translation, read again after applying. It may
  // look like an identifier or a setting ("MaxHP", "Sim"), so only the name and
  // the declaration decide.
  if (!verify && isUnsetDefault(field, value)) return 'unset';
  if (declared?.lookups?.has(field)) return 'key';
  if (!isDisplayField({ top, field, type: textType(type, value, declared?.choices), siblings, value, verify })) return 'setting';
  if (!verify && looksTechnical(value)) return 'technical';
  if (!verify && isSettingValue(value)) return 'value';
  // A bare "name" or "label" in a plugin about fonts, pictures, sounds...
  // names that resource (FontLoad "name" is a font family).
  const parts = words(field);
  if (plugin && parts.length === 1 && ['name', 'label'].includes(parts[0]) && !isDisplayName(plugin + 'Name')) return 'key';
  return 'text';
}

// The declared type, or the one the name's suffix gives.
function effectiveType(name, type) {
  const fromSuffix = suffixType(name);
  if (fromSuffix === null || SETTING_TYPE.test(type)) return type || '';
  if ((fromSuffix === '' && type.startsWith('struct<')) || (fromSuffix === '[]' && type.endsWith('[]'))) return type;
  return fromSuffix;
}

// Calls visit(value, keys, name, type) for every string inside a parameter
// value, following JSON-encoded arrays and structs.
function walkValue(value, type, name, keys, structs, visit, inherited = []) {
  type = type || '';
  type = effectiveType(name, type);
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
  // The editor stores a note as a JSON string ("\"line\\nline\""); the plugin
  // decodes it. Only the text inside is translated, so a lost quote or \n in a
  // translation cannot break it.
  if (type === 'note' && typeof value === 'string' && /^\s*"/.test(value)) {
    let text; try { text = JSON.parse(value); } catch { /* not encoded */ }
    if (typeof text === 'string') { visit(text, keys.concat('$json'), name, type, inherited); return; }
  }
  if (typeof value === 'string') visit(value, keys, name, type, inherited);
}

module.exports = { TEXT_TYPES, load, parse, isDisplayName, isDisplayField, looksTechnical, walkValue, words, splitTyped, isUnsetDefault, describe, unwrapDefault, effectiveType, isSettingValue, textType, lookupFields, parameterKind };
