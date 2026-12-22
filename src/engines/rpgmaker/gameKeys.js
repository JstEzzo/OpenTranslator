"use strict";
// Audit 2026-12-10: RPG Maker games and plugins look many names up by their
// exact text: an ARPG plugin compared $dataSystem.elements with an element
// name written in a plugin command and in skill notes. OpenTranslator
// translated the element names but not those references, so the lookup
// failed silently. This module collects the literal text that the game's logic
// uses (scripts, note tags, plugin command arguments and plugin parameters that
// are not shown text, comparisons in plugin code). A name, type or plugin text
// equal to one of them is left as it is.
const fs = require('fs'), path = require('path');
const Annotations = require('./pluginAnnotations');

// Arguments that point at things OpenTranslator never translates (events,
// labels, files...) do not make a translated name a key.
const UNTRANSLATED_TARGETS = new Set(['event', 'label', 'file', 'files', 'image', 'img', 'picture', 'pict', 'pic', 'se', 'bgm', 'bgs',
  'me', 'sound', 'anim', 'animation', 'font', 'face', 'character', 'switch', 'variable', 'common', 'folder', 'path', 'map']);
const DATABASE = new Set(['Actors', 'Classes', 'Skills', 'Items', 'Weapons', 'Armors', 'Enemies', 'States', 'Troops']);

function literals(source) {
  const found = [];
  for (const match of String(source).matchAll(/(["'`])((?:\\.|(?!\1)[^\\\n]){1,80})\1/g)) found.push(match[2]);
  return found;
}

function comparedLiterals(source) {
  const found = [];
  const quoted = String.raw`(["'\x60])((?:\\.|(?!\1)[^\\\n]){1,80})\1`;
  for (const pattern of [new RegExp(String.raw`(?:===?|!==?)\s*` + quoted, 'g'), new RegExp(quoted + String.raw`\s*(?:===?|!==?)`, 'g'),
    new RegExp(String.raw`\bcase\s+` + quoted + String.raw`\s*:`, 'g')]) {
    for (const match of source.matchAll(pattern)) found.push(match[2]);
  }
  // Audit 2026-12-19: ['', 'Untitled'].includes(text) compares too. In obfuscated
  // code the method name is hidden; a list that starts with '' is a "not set" test.
  const item = String.raw`\s*(?:'(?:\\.|[^'\\\n]){0,80}'|"(?:\\.|[^"\\\n]){0,80}")\s*`;
  const list = new RegExp(String.raw`\[((?:${item},)*${item})\]\s*(\.\s*(?:includes|indexOf)\s*\(|\[[^\]\n]{1,40}\]\s*\()`, 'g');
  for (const match of source.matchAll(list)) if (match[2].startsWith('.') || /^\s*(?:''|"")\s*,/.test(match[1])) {
    for (const part of match[1].matchAll(new RegExp(item, 'g'))) { const value = part[0].trim().slice(1, -1); if (value) found.push(value); }
  }
  return found;
}

// Audit 2026-12-14: a plugin finds its note tags by name (BMSP_MapFog reads
// map.meta[label + index] with its "Label" parameter); translating the label
// turned the fog of every map off. Tag names, and the name without a trailing
// index (<霧0:...> -> 霧), are keys.
function noteTagNames(note) {
  const found = [];
  for (const match of String(note).matchAll(/<([^<>:\n\/]+?)(?::[^<>]*)?>/g)) {
    const name = match[1].trim();
    if (!name || name.length > 40) continue;
    found.push(name);
    const stem = name.replace(/[\s_-]*\d+$/, '');
    if (stem && stem !== name) found.push(stem);
  }
  return found;
}

function noteValues(note) {
  const found = [];
  for (const match of String(note).matchAll(/<([^<>:\n]+)(?::([^<>]*))?>/g)) {
    if (match[2] === undefined) continue;
    for (const part of match[2].split(/[,，、\n]/)) found.push(part);
  }
  return found;
}

function pointsAtUntranslated(name) {
  return Annotations.words(name).some(word => UNTRANSLATED_TARGETS.has(word));
}

function collect(root, files, activePlugins = []) {
  const keys = new Set();
  const add = value => { if (typeof value === 'string' && value.trim()) keys.add(value.trim()); };
  // Audit 2026-12-14: variables the game's code reads ($gameVariables.value(n))
  // hold values code uses: a picture name built from a variable
  // ("pictures/H_" + value(1837)) broke when its text was translated, and the
  // screen went black. Text stored in such a variable is not translated.
  const readVariables = new Set();
  keys.readVariables = readVariables;
  const reads = code => { for (const m of String(code || '').matchAll(/\$gameVariables\s*\.\s*(?:value|_data)\s*[([]\s*(\d+)\s*[)\]]/g)) readVariables.add(Number(m[1])); };
  for (const { stem, data } of files) {
    (function walk(node, parentKey) {
      if (Array.isArray(node)) {
        for (const command of node) {
          if (command && Number.isInteger(command.code) && Array.isArray(command.parameters)) {
            const p = command.parameters;
            // A script that stores text (a variable shown with \V[n]) is not a
            // lookup; one that compares it is. Conditions only compare.
            if (command.code === 355 || command.code === 655) { comparedLiterals(p[0]).forEach(add); reads(p[0]); }
            else if (command.code === 111 && p[0] === 12) { literals(p[1]).forEach(add); reads(p[1]); }
            else if (command.code === 122 && p[3] === 4) { comparedLiterals(p[4]).forEach(add); reads(p[4]); }
            // Audit 2026-12-14: the command's own name is a key too (a plugin
            // compares it to its table of commands).
            else if (command.code === 356 && typeof p[0] === 'string') p[0].split(/\s+/).forEach(add);
            else if (command.code === 357 && p[3] && typeof p[3] === 'object') {
              const declared = Annotations.load(root, p[0])?.commands.get(p[1]);
              for (const [name, value] of Object.entries(p[3])) {
                if (pointsAtUntranslated(name)) continue;
                Annotations.walkValue(value, declared?.get(name), name, [], new Map(), (text, _keys, field, type, siblings) => {
                  if (pointsAtUntranslated(field)) return;
                  if (Annotations.isDisplayField({ top: name, field, type, command: true, siblings })) return;
                  add(text);
                });
              }
            }
          } else walk(command, null);
        }
        return;
      }
      if (node && typeof node === 'object') {
        for (const [key, value] of Object.entries(node)) {
          if (key === 'note' && typeof value === 'string') {
            if (DATABASE.has(stem)) noteValues(value).forEach(add);
            noteTagNames(value).forEach(add);
          } else walk(value, key);
        }
      }
    })(data, null);
  }
  for (const plugin of activePlugins) {
    const declared = Annotations.load(root, plugin.name);
    for (const [name, value] of Object.entries(plugin.parameters || {})) {
      if (pointsAtUntranslated(name)) continue;
      Annotations.walkValue(value, declared?.params.get(name), name, [], declared?.structs || new Map(), (text, _keys, field, type, siblings) => {
        if (pointsAtUntranslated(field)) return;
        if (!['key', 'setting'].includes(Annotations.parameterKind({ top: name, field, type, value: text, siblings, declared }))) return;
        add(text);
      });
    }
    const file = (() => {
      const parts = String(plugin.name).split('/');
      if (!parts.every(part => part && part !== '.' && part !== '..' && !/[\\:]/.test(part))) return null;
      for (const base of [path.join(root, 'www', 'js', 'plugins'), path.join(root, 'js', 'plugins')]) {
        const candidate = path.join(base, ...parts) + '.js';
        if (fs.lstatSync(candidate, { throwIfNoEntry: false })?.isFile()) return candidate;
      }
      return null;
    })();
    if (file && fs.statSync(file).size <= 5_000_000) {
      const code = fs.readFileSync(file, 'utf8');
      comparedLiterals(code).forEach(add);
      reads(code);
    }
  }
  return keys;
}

module.exports = { collect, literals, comparedLiterals, noteValues, noteTagNames };
