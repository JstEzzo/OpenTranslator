'use strict';
// KAG scenario text (.ks), used by Kirikiri and TyranoScript. Reference:
// tyrano/plugins/kag/kag.parser.js and the KAG3 system scripts.
//   ; comment   *label|caption   @tag line   #speaker   [tag attr="..."] text
const TAG = /\[(?:"[^"\n]*"|'[^'\n]*'|`[^`\n]*`|\[[^\]\n]*\]|[^\]"'`\n])*\]/g;
// Attributes the engines draw on screen. [ruby text=] is a reading aid and
// "exp"/"storage" are code and file names: never touched.
const SHOWN = { glink: ['text'], ptext: ['text'], mtext: ['text'], dialog: ['text'], chara_new: ['jname'], title: ['name'], button: ['hint'] };
const lettered = value => /\p{L}/u.test(value.replace(TAG, ''));

function attributes(tag, offset, add) {
  const name = /^\s*([^\s=\]]+)/.exec(tag)?.[1];
  const shown = Object.hasOwn(SHOWN, name) ? SHOWN[name] : null;
  if (!shown) return;
  const pattern = /([\w-]+)\s*=\s*("([^"]*)"|'([^']*)'|`([^`]*)`|([^\s"'`\]]+))/g;
  for (let match; (match = pattern.exec(tag));) {
    const value = match[3] ?? match[4] ?? match[5] ?? match[6];
    // "&" and "%" start an expression or a macro parameter.
    if (!shown.includes(match[1]) || /^[&%]/.test(value) || !lettered(value)) continue;
    const start = offset + match.index + match[0].length - match[2].length;
    add({ start, end: start + match[2].length, value, quote: match[6] === undefined ? match[2][0] : '"' });
  }
}

function parse(content) {
  const units = [];
  let offset = 0, line = 0, code = false, comment = false;
  for (const raw of content.split('\n')) {
    let part = 0;
    const base = offset, number = line++;
    offset += raw.length + 1;
    const add = unit => units.push({ ...unit, key: `${number}:${part++}` });
    const text = raw.trim();
    if (comment) { if (text === '*/') comment = false; continue; }
    if (text === '/*') { comment = true; continue; }
    if (/\bend(?:script|html)\b/.test(text)) { code = false; continue; }
    if (code || !text) continue;
    if (/^(?:\[|@)\s*(?:iscript|html)\b/.test(text)) { code = true; continue; }
    if (/^[;*#]/.test(text)) continue;
    const lead = raw.indexOf(text);
    if (text[0] === '@') { attributes(text.slice(1), base + lead + 1, add); continue; }
    const spans = [...raw.matchAll(TAG)].map(match => [match.index, match.index + match[0].length]);
    for (const [from, to] of spans) attributes(raw.slice(from + 1, to - 1), base + from + 1, add);
    // The line without the tags around it; the ones in the middle stay as codes.
    let start = lead, end = lead + text.length;
    if (raw[start] === '_') start++;
    for (let moved = true; moved;) {
      moved = false;
      while (start < end && /\s/.test(raw[start])) start++;
      while (end > start && /\s/.test(raw[end - 1])) end--;
      for (const [from, to] of spans) {
        if (from === start && to <= end) { start = to; moved = true; }
        if (to === end && from >= start && from < end) { end = from; moved = true; }
      }
    }
    const value = raw.slice(start, end);
    if (lettered(value)) add({ start: base + start, end: base + end, value });
  }
  return units;
}

function refuse(original, translated) {
  const issues = [];
  const bracket = value => /[[\]]/.test(value.replace(TAG, ''));
  if (bracket(translated) && !bracket(original)) issues.push('TAG_BRACKET_ADDED');
  // A whole "[word]" the original does not have would run as a command.
  const own = original.match(TAG) || [];
  for (const tag of translated.match(TAG) || []) {
    const at = own.indexOf(tag);
    if (at < 0) { issues.push('TAG_ADDED'); break; }
    own.splice(at, 1);
  }
  if (/^\s*[;*@#_]/.test(translated) && !/^\s*[;*@#_]/.test(original)) issues.push('LINE_BECOMES_COMMAND');
  if (['"', "'", '`'].every(mark => translated.includes(mark))) issues.push('ALL_QUOTE_MARKS_USED');
  return issues;
}

// The text as it goes into the file: an attribute takes another quote mark
// when the translation uses its own.
function written(unit, value) {
  if (!unit.quote) return value;
  const quote = [unit.quote, '"', "'", '`'].find(mark => !value.includes(mark));
  return quote + value + quote;
}

module.exports = { parse, refuse, written, TAG };
