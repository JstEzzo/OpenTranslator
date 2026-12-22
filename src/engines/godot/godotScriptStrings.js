'use strict';
// Audit 2026-12-19: menus, notices and templates ("Day %d") of a Godot game
// live in its scripts. The scripts are never changed: the strings found here
// are only candidates for the runtime layer, which translates what is on
// screen. So a string that is really a key is never replaced anywhere.
const zlib = require('zlib');

const LOGGING = new Set(['print', 'prints', 'printt', 'printraw', 'printerr', 'print_rich', 'print_debug', 'print_verbose',
  'push_error', 'push_warning', 'assert', 'get_node', 'get_node_or_null', 'load', 'preload', 'has_method', 'has_node']);
const MAX_LENGTH = 1500;

function looksShown(text) {
  const value = text.trim();
  if (value.length < 2 || value.length > MAX_LENGTH || !/\p{L}{2}/u.test(value.replace(/%[-+0-9.]*[a-zA-Z]/g, ' '))) return false;
  if (/:\/\/|^[./@#$]|\\|\bvoid\s+\w+\(|\buniform\s|^\[[\w ]+\]\s|[;{]\s*$/m.test(value)) return false;
  if (/[^\x00-\x7f]/.test(value) && /\p{L}/u.test(value.replace(/[\x00-\x7f]/g, ''))) return true;
  if (/\s/.test(value)) return /[A-Za-z]{2,}/.test(value) && !/^[a-z_]+(?: [a-z_]+)?$/.test(value) && !/[=<>]=|&&|\|\|/.test(value);
  return /^[A-Z][A-Za-z'’-]+[.!?:…]*$/.test(value) && !/[a-z][A-Z]/.test(value);
}

// Godot 4 tokenized script ("GDSC", versions 100 and 101).
function parseTokens(buffer) {
  if (buffer.length < 12 || buffer.toString('latin1', 0, 4) !== 'GDSC') throw new Error('not a tokenized script');
  const version = buffer.readUInt32LE(4), size = buffer.readUInt32LE(8);
  if (version !== 100 && version !== 101) throw new Error('unsupported script version ' + version);
  if (size > 64 * 1024 * 1024) throw new Error('script too large');
  const data = size ? zlib.zstdDecompressSync(buffer.subarray(12), { maxOutputLength: size }) : buffer.subarray(12);
  // The header lost an unused field between versions: the right layout is the
  // one that consumes the script exactly.
  let failure;
  for (const header of [16, 20]) {
    try { return parseLayout(data, header); } catch (error) { failure = failure || error; }
  }
  throw failure;
}

// One constant (core/io/marshalls.cpp); only strings have a value here.
// `path` is the type number of NodePath, the only other one a literal can have
// that changed: 22 in Godot 4, 15 in Godot 3, 16 in Godot 2.
function readConstant(data, at, path) {
  const u32 = () => { const value = data.readUInt32LE(at); at += 4; return value; };
  const padded = () => { const length = u32(); if (at + length > data.length) throw new Error('truncated string');
    const value = data.toString('utf8', at, at + length); at += (length + 3) & ~3; return value; };
  const header = u32(), type = header & 0xff, wide = Boolean(header & 0x10000);
  let value = null;
  if (type === 1) at += 4;
  else if (type === 2 || type === 3) at += wide ? 8 : 4;
  else if (type === 4) value = padded();
  else if (type === 21 && path === 22) padded();
  else if (type === path || (path === 15 && type === 16)) {
    const names = u32() & 0x7fffffff; let subnames = u32(); const flags = u32();
    if (flags & 2) subnames++;
    for (let j = 0; j < names + subnames; j++) padded();
  } else if (type !== 0) throw new Error('unsupported constant type ' + type);
  return { value, at };
}

function parseLayout(data, header) {
  let at = header;
  const u32 = () => { const value = data.readUInt32LE(at); at += 4; return value; };
  const identifierCount = data.readUInt32LE(0), constantCount = data.readUInt32LE(4), lineCount = data.readUInt32LE(8);
  const tokenCount = data.readUInt32LE(header - 4);
  if ([identifierCount, constantCount, lineCount, tokenCount].some(count => count > data.length)) throw new Error('invalid script header');
  const identifiers = [];
  for (let i = 0; i < identifierCount; i++) {
    const length = u32();
    if (length > 4096) throw new Error('invalid identifier');
    let name = '';
    for (let j = 0; j < length; j++, at += 4) name += String.fromCodePoint(Buffer.from([0, 1, 2, 3].map(k => data[at + k] ^ 0xb6)).readUInt32LE(0));
    identifiers.push(name.replace(/\0+$/, ''));
  }
  const constants = [];
  for (let i = 0; i < constantCount; i++) { const read = readConstant(data, at, 22); constants.push(read.value); at = read.at; }
  at += lineCount * 16; // token line and column maps
  const tokens = [];
  for (let i = 0; i < tokenCount; i++) {
    if (data[at] & 0x80) { tokens.push([data[at] & 0x7f, data.readUInt32LE(at) >>> 8]); at += 8; }
    else { tokens.push([data[at], -1]); at += 5; }
  }
  if (at !== data.length) throw new Error('unexpected script layout');
  return { identifiers, constants, tokens };
}

// Godot 2 and 3 compiled script ("GDSC", versions 10, 12 and 13): not
// compressed, one-byte tokens, and the log functions are numbered, not named.
const OLD_VERSIONS = new Set([10, 12, 13]);
const OLD_CONSTANT = 2, OLD_FUNCTION = 5;
// [first, last] of print...push_warning in the function list of each version,
// and the number of the "assert" token (modules/gdscript of each release).
function oldLogging(version, engine) {
  const [major, minor] = String(engine || '').split('.').map(Number);
  if (version === 13) return { functions: major === 3 && minor < 2 ? [55, 63] : [63, 70], assert: 64 };
  if (version === 12) return { functions: [55, 59], assert: 64 };
  return major === 2 && minor < 1 ? { functions: [47, 51], assert: 61 } : { functions: [48, 52], assert: 62 };
}

function parseOldTokens(buffer) {
  let at = 24;
  const u32 = () => { const value = buffer.readUInt32LE(at); at += 4; return value; };
  const [identifierCount, constantCount, lineCount, tokenCount] = [8, 12, 16, 20].map(i => buffer.readUInt32LE(i));
  if ([identifierCount, constantCount, lineCount, tokenCount].some(count => count > buffer.length)) throw new Error('invalid script header');
  for (let i = 0; i < identifierCount; i++) { const length = u32(); if (at + length > buffer.length) throw new Error('invalid identifier'); at += length; }
  const constants = [];
  for (let i = 0; i < constantCount; i++) { const read = readConstant(buffer, at, 15); constants.push(read.value); at = read.at; }
  at += lineCount * 8;
  const tokens = [];
  for (let i = 0; i < tokenCount; i++) {
    if (buffer[at] & 0x80) { const value = (buffer.readUInt32LE(at) & ~0x80) >>> 0; tokens.push([value & 0xff, value >>> 8]); at += 4; }
    // The first constant and the first function have no index to store.
    else tokens.push([buffer[at++], 0]);
  }
  if (at !== buffer.length) throw new Error('unexpected script layout');
  return { constants, tokens };
}

function stringsOfOldTokens({ constants, tokens }, logging) {
  // What follows a built-in function is always "(", and ")" is next to it.
  const after = new Map();
  tokens.forEach(([type], i) => { if (type === OLD_FUNCTION && tokens[i + 1]) after.set(tokens[i + 1][0], (after.get(tokens[i + 1][0]) || 0) + 1); });
  const open = [...after].sort((a, b) => b[1] - a[1])[0]?.[0];
  const shown = new Set(), all = new Set(), stack = [];
  tokens.forEach(([type, index], i) => {
    if (open !== undefined && type === open) {
      const [before, which] = tokens[i - 1] || [];
      stack.push(Boolean(stack.at(-1)) || before === logging.assert ||
        (before === OLD_FUNCTION && which >= logging.functions[0] && which <= logging.functions[1]));
    } else if (open !== undefined && type === open + 1) stack.pop();
    else if (type === OLD_CONSTANT && typeof constants[index] === 'string') {
      all.add(constants[index]);
      if (!stack.at(-1) && looksShown(constants[index])) shown.add(constants[index]);
    }
  });
  return { shown, all };
}

const IDENTIFIER = 2, LITERAL = 3;
function stringsOfTokens({ identifiers, constants, tokens }) {
  // "(" is whatever follows most names that are called as functions; ")" is next to it.
  const after = new Map();
  for (let i = 0; i + 1 < tokens.length; i++) {
    if (tokens[i][0] === IDENTIFIER && tokens[i + 1][1] < 0 && /^(?:_ready|_process|_init|_input|print|push_error|push_warning|connect|emit|append|has|size|get_node)$/.test(identifiers[tokens[i][1]])) {
      after.set(tokens[i + 1][0], (after.get(tokens[i + 1][0]) || 0) + 1);
    }
  }
  const open = [...after].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 77;
  const found = new Set(), all = new Set(), stack = [];
  for (let i = 0; i < tokens.length; i++) {
    const [type, index] = tokens[i];
    if (type === open && index < 0) {
      const before = tokens[i - 1];
      stack.push(Boolean(stack.at(-1)) || (before?.[0] === IDENTIFIER && LOGGING.has(identifiers[before[1]])));
    } else if (type === open + 1 && index < 0) stack.pop();
    else if (type === LITERAL && typeof constants[index] === 'string') {
      all.add(constants[index]);
      if (!stack.at(-1) && looksShown(constants[index])) found.add(constants[index]);
    }
  }
  return { shown: found, all };
}

function stringsOfSource(source) {
  const shown = new Set(), all = new Set();
  for (const line of source.split(/\r?\n/)) {
    if (/^\s*#/.test(line)) continue;
    const logging = /^\s*(?:print\w*|push_error|push_warning|assert|printerr)\s*\(/.test(line);
    for (const match of line.matchAll(/(["'])((?:\\.|(?!\1)[^\\])*)\1/g)) {
      const value = match[2].replace(/\\(.)/g, (whole, char) => ({ n: '\n', t: '\t' }[char] || char));
      all.add(value);
      if (!logging && looksShown(value)) shown.add(value);
    }
  }
  return { shown, all };
}

// {shown: strings that may reach the screen, all: every string constant}.
function stringsOf(buffer, file, engine = '') {
  if (/\.gd$/i.test(file)) return stringsOfSource(buffer.toString('utf8'));
  const version = buffer.length > 24 && buffer.toString('latin1', 0, 4) === 'GDSC' ? buffer.readUInt32LE(4) : 0;
  return OLD_VERSIONS.has(version) ? stringsOfOldTokens(parseOldTokens(buffer), oldLogging(version, engine))
    : stringsOfTokens(parseTokens(buffer));
}

module.exports = { stringsOf, looksShown, parseTokens };
