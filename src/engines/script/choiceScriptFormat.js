'use strict';
// ChoiceScript scenes (mygame/scenes/*.txt): text lines, "#" options and the
// few commands that show their argument. Indentation and commands stay.
const fs = require('fs');
const path = require('path');
const { replaceRanges } = require('./documentAdapter');
const FOLDERS = ['web/mygame/scenes', 'mygame/scenes', 'scenes', 'resources/app/web/mygame/scenes', 'resources/app/mygame/scenes'];
const SHOWN = new Set(['page_break', 'finish', 'title']);
const OPTION = new Set(['if', 'hide_reuse', 'disable_reuse', 'allow_reuse', 'selectable_if']);
// Blocks of names and variables, not of text.
const BLOCK = new Set(['stat_chart', 'scene_list']);

function locate(gameDir) {
  return FOLDERS.find(folder => fs.existsSync(path.join(gameDir, folder, 'startup.txt'))) || null;
}

// "#" also takes a letter of a string in an expression: the option starts at
// the first one outside parentheses and quotes.
function optionAt(line) {
  let depth = 0, quoted = false;
  for (let at = 0; at < line.length; at++) {
    const letter = line[at];
    if (quoted) { if (letter === '\\') at++; else if (letter === '"') quoted = false; continue; }
    if (letter === '"') quoted = true;
    else if (letter === '(') depth++;
    else if (letter === ')') depth--;
    else if (letter === '#' && depth === 0) return at;
  }
  return -1;
}

function parse(content) {
  const units = [];
  let offset = 0, number = 0, block = -1;
  for (const raw of content.split('\n')) {
    const base = offset, line = raw.replace(/\r$/, ''), key = String(number++);
    offset += raw.length + 1;
    const text = line.trim();
    if (!text) continue;
    const indent = line.length - line.trimStart().length;
    if (block >= 0 && indent > block) continue;
    block = -1;
    let start = indent;
    const command = /^\*(\w+)\s*/.exec(text);
    if (command) {
      const name = command[1].toLowerCase();
      if (BLOCK.has(name)) { block = indent; continue; }
      if (OPTION.has(name)) {
        const at = optionAt(line);
        if (at < 0) continue;
        start = at + 1;
      } else if (SHOWN.has(name)) start = indent + command[0].length;
      else continue;
    } else if (text[0] === '#') start = indent + 1;
    while (/\s/.test(line[start] || '')) start++;
    const value = line.slice(start).trimEnd();
    // "hidden" is the word an achievement uses for "no description yet".
    if (value === 'hidden' || !/\p{L}/u.test(value.replace(/[@$]!{0,2}\{[^{}]*\}/g, ''))) continue;
    units.push({ key, value, start: base + start, end: base + start + value.length });
  }
  return units;
}

function open(gameDir) {
  const folder = locate(gameDir);
  if (!folder) {
    return { units: [], plan: () => [], code: 'CHOICESCRIPT_SCENES_NOT_FOUND',
      error: 'No scenes folder with startup.txt. A compiled single-page game is not read.' };
  }
  const sources = new Map(), units = [], warnings = [];
  for (const name of fs.readdirSync(path.join(gameDir, folder)).filter(file => /\.txt$/i.test(file)).sort()) {
    const file = folder + '/' + name;
    try {
      const content = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(fs.readFileSync(path.join(gameDir, file)));
      sources.set(file, content);
      for (const unit of parse(content)) units.push({ ...unit, file });
    } catch (error) { warnings.push(`${file}: not read (${error.message})`); }
  }
  const plan = changes => {
    const ranges = new Map();
    for (const [unit, text] of changes) {
      if (!ranges.has(unit.file)) ranges.set(unit.file, []);
      ranges.get(unit.file).push({ start: unit.start, end: unit.end, text });
    }
    return [...ranges].map(([relative, list]) => ({ relative, bytes: Buffer.from(replaceRanges(sources.get(relative), list), 'utf8') }));
  };
  return { units, plan, warnings };
}

const refuse = (original, translated) => (/^\s*[*#]/.test(translated) ? ['LINE_BECOMES_COMMAND'] : []);
module.exports = { id: 'choicescript_scene', codes: 'choicescript', open, locate, refuse };
