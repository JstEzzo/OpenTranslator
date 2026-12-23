'use strict';
// Texts inside GameMaker's data.win (also game.unx / game.ios). Code refers to
// a string by its position in the STRG table, so a translation is added at the
// end of the file and only its table entry is moved: nothing else changes
// place. Names of objects, variables and files are referred to by address from
// other chunks and are never offered for translation.
const fs = require('fs');
const path = require('path');
const { classifyDisplayText } = require('../../core/quality/displayTextClassifier');
const FILES = ['data.win', 'game.unx', 'game.ios'];

function readChunks(bytes) {
  if (bytes.length < 8 || bytes.toString('latin1', 0, 4) !== 'FORM' || bytes.readUInt32LE(4) + 8 !== bytes.length) throw new Error('not a complete GameMaker data file');
  const chunks = new Map();
  for (let at = 8; at < bytes.length;) {
    if (at + 8 > bytes.length) throw new Error('damaged chunk list');
    const size = bytes.readUInt32LE(at + 4), start = at + 8;
    if (start + size > bytes.length) throw new Error('damaged chunk list');
    chunks.set(bytes.toString('latin1', at, at + 4), { header: at, start, end: start + size });
    at = start + size;
  }
  return chunks;
}

function readStrings(bytes, chunk) {
  const count = bytes.readUInt32LE(chunk.start);
  if (chunk.start + 4 + count * 4 > chunk.end) throw new Error('damaged string table');
  const strings = [];
  for (let index = 0; index < count; index++) {
    const entry = chunk.start + 4 + index * 4, at = bytes.readUInt32LE(entry);
    if (at + 4 > bytes.length) throw new Error('damaged string table');
    const size = bytes.readUInt32LE(at);
    if (at + 5 + size > bytes.length || bytes[at + 4 + size] !== 0) throw new Error('damaged string table');
    strings.push({ index, entry, address: at + 4, value: bytes.toString('utf8', at + 4, at + 4 + size) });
  }
  return strings;
}

// Addresses that other chunks point to: those strings are names, not texts.
function namedAddresses(bytes, chunks, strings) {
  const known = new Set(strings.map(item => item.address)), named = new Set();
  for (const [name, { start, end }] of chunks) {
    // Texture and sound data hold no names and are most of the file.
    if (name === 'STRG' || name === 'TXTR' || name === 'AUDO') continue;
    for (let at = start; at + 4 <= end; at += 4) {
      const value = bytes.readUInt32LE(at);
      if (known.has(value)) named.add(value);
    }
  }
  return named;
}

// The highest letter any font of the game can draw (null: not known).
function lastLetter(bytes, chunk) {
  if (!chunk) return null;
  try {
    const count = bytes.readUInt32LE(chunk.start);
    let last = null;
    for (let index = 0; index < count; index++) {
      const font = bytes.readUInt32LE(chunk.start + 4 + index * 4);
      if (font < chunk.start || font + 28 > chunk.end) return null;
      last = Math.max(last || 0, bytes.readUInt32LE(font + 24));
    }
    return last;
  } catch (_) { return null; }
}

const isText = value => /\p{L}/u.test(value) && (/\s/.test(value.trim()) || /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/.test(value))
  && classifyDisplayText(value).display && !/^gml_|[{};]\s*$|\bvoid main\b/.test(value);

function open(gameDir, options = {}) {
  const fail = (code, error) => ({ units: [], plan: () => [], code, error });
  const name = FILES.find(file => fs.existsSync(path.join(gameDir, file)));
  if (!name) return fail('GAMEMAKER_DATA_NOT_FOUND', 'No GameMaker data file was found.');
  let bytes, chunks, strings;
  try {
    bytes = fs.readFileSync(path.join(gameDir, name));
    chunks = readChunks(bytes);
    strings = readStrings(bytes, chunks.get('STRG') || (() => { throw new Error('no string table'); })());
  } catch (error) { return fail('GAMEMAKER_DATA_UNREADABLE', `${name} was not read: ${error.message}`); }
  // Without bytecode (YYC) the texts are compiled into the executable.
  const code = chunks.get('CODE');
  if (!code || code.end - code.start < 8) return fail('GAMEMAKER_YYC', 'This game was compiled with YYC: its texts are inside the executable, not in ' + name + '.');
  const named = namedAddresses(bytes, chunks, strings);
  // When a translation is checked every place counts: "Go back" may have become
  // one word ("Voltar"), which is not offered for translation.
  const free = strings.filter(item => !named.has(item.address) && /\p{L}/u.test(item.value));
  const units = free.filter(item => options.verifyTargetLocale || isText(item.value)).map(item => ({ file: name, key: 'strg:' + item.index, value: item.value, entry: item.entry }));
  const warnings = [];
  if (free.length > units.length) warnings.push(`${free.length - units.length} short strings were left out: a single word may be a menu label or a key the game's code needs.`);
  const last = lastLetter(bytes, chunks.get('FONT'));
  if (last !== null && last < 0xe3) warnings.push('The fonts of this game have no accented letters: "ã", "ç" and "é" may not appear.');

  const plan = changes => {
    const head = Buffer.from(bytes), added = [];
    let end = bytes.length;
    const push = part => { added.push(part); end += part.length; };
    push(Buffer.alloc((4 - (end % 4)) % 4));
    for (const [unit, value] of changes) {
      const text = Buffer.from(value, 'utf8'), size = Buffer.alloc(4);
      size.writeUInt32LE(text.length);
      head.writeUInt32LE(end, unit.entry);
      push(Buffer.concat([size, text, Buffer.alloc(4 - (text.length % 4))]));
    }
    push(Buffer.alloc((16 - (end % 16)) % 16));
    // The last chunk grows to hold them, so the chunk list stays valid.
    const tail = [...chunks.values()].at(-1);
    head.writeUInt32LE(end - tail.start, tail.header + 4);
    head.writeUInt32LE(end - 8, 4);
    return [{ relative: name, bytes: Buffer.concat([head, ...added]) }];
  };
  return { units, plan, warnings, code: 'GAMEMAKER_NO_TEXT', error: 'No sentences were found in ' + name + '.' };
}

module.exports = { id: 'gamemaker_data', codes: 'gamemaker', open, FILES };
