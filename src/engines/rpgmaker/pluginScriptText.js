"use strict";
// Audit 2026-12-13: MV/MZ plugins often write what the player sees straight in
// their code: a title command (`var LABEL = 'ギャラリー'`), menu entries, mini
// game captions. Only the database and declared plugin parameters were read,
// so those stayed in the source language. This module reads the string
// literals of the active plugins and offers as text only the ones that are
// clearly shown to the player:
//   * the literal holds Japanese, Chinese or Korean characters;
//   * it is not compared, used as an object key or index, a file name, a
//     regular expression, nor an argument of a call that looks things up
//     (require, ImageManager, match, registerCommand ...);
//   * the game does not use the same text as a key (gameKeys).
// A literal is identified by its position among all string literals of the
// file, which a translation does not change.
const fs = require('fs'), path = require('path');

const SOURCE_SCRIPT = /[぀-ヿ㐀-鿿豈-﫿ｦ-ﾟ가-힯]/;
// Words meaning "and" that join two shown texts.
const JOINERS = new Set(['と', 'や', 'および', '及び', '和', '与', '與', '及', '跟', '와', '과', '및']);
const FILE_LIKE = /\.(?:png|jpe?g|gif|bmp|webp|ogg|m4a|mp3|wav|webm|mp4|json|js|txt|csv|rpgsave|rmmzsave|ttf|otf|woff2?|efkefc)$/i;
const REGEX_KEYWORDS = new Set(['return', 'typeof', 'instanceof', 'in', 'of', 'new', 'delete', 'void', 'throw', 'case', 'do', 'else', 'yield', 'await']);
// Calls whose string arguments name things instead of showing them.
const LOOKUP_CALLS = new Set(['require', 'parameters', 'registerCommand', 'loadBitmap', 'loadPicture', 'loadSystem', 'loadFace',
  'loadCharacter', 'loadEnemy', 'loadSvActor', 'loadSvEnemy', 'loadParallax', 'loadTitle1', 'loadTitle2', 'loadAnimation',
  'loadTileset', 'loadBattleback1', 'loadBattleback2', 'reserveImage', 'requestImage', 'playBgm', 'playBgs', 'playMe', 'playSe',
  'playStaticSe', 'RegExp', 'match', 'matchAll', 'test', 'exec', 'replace', 'replaceAll', 'split', 'indexOf', 'lastIndexOf',
  'includes', 'startsWith', 'endsWith', 'search', 'getElementById', 'querySelector', 'querySelectorAll', 'addEventListener',
  'removeEventListener', 'setAttribute', 'getAttribute', 'createElement', 'isOptionValid', 'getItem', 'setItem', 'removeItem',
  'readFileSync', 'writeFileSync', 'existsSync', 'join', 'resolve', 'hasOwnProperty', 'eval', 'Function', 'loadDataFile',
  'pluginCommand', 'isPressed', 'isTriggered', 'isRepeated', 'isLongPressed', 'symbol', 'findSymbol', 'selectSymbol',
  'isCurrentItemEnabled', 'setHandler', 'callCommonEventByName', 'getValue', 'setValue', 'fetch', 'open', 'postMessage']);

function decode(raw) {
  return raw.replace(/\\(?:u\{([0-9a-fA-F]+)\}|u([0-9a-fA-F]{4})|x([0-9a-fA-F]{2})|(\r\n|[\s\S]))/g, (m, cp, u, x, ch) => {
    if (cp) return String.fromCodePoint(parseInt(cp, 16));
    if (u) return String.fromCharCode(parseInt(u, 16));
    if (x) return String.fromCharCode(parseInt(x, 16));
    if (ch === '\n' || ch === '\r\n' || ch === '\r') return '';
    return { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f', v: '\v', 0: '\0' }[ch] ?? ch;
  });
}

function encode(value, quote) {
  let out = String(value).replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/\r/g, '\\r').replace(/\t/g, '\\t')
    .replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  if (quote === '`') return out.replace(/`/g, '\\`').replace(/\$\{/g, '\\${');
  return out.split(quote).join('\\' + quote);
}

// Lists every string literal of a JavaScript source with the tokens around it.
// Calls whose text only reaches the developer (errors, console): left as is.
const DEVELOPER_CALLS = new Set(['Error', 'TypeError', 'RangeError', 'SyntaxError', 'ReferenceError', 'log', 'warn', 'error',
  'info', 'debug', 'trace', 'assert', 'warnLog', 'debugLog', 'errorLog', 'logWarning', 'logError']);
// A code-like word: identifier, symbol, path or number ("FuncKey", "menu/cancel", "2").
const CODE_WORD = /^(?:[A-Za-z_$][\w$./-]*|\d+)$/;
// Audit 2026-12-14: plugins read their own settings and tags through helpers
// with many names (getParamBoolean, getParamNumber, readObjectMeta,
// getArgString, getNoteTag...). Their arguments are names, not shown text; a
// translated '初期値' made PictureVariableSetting lose its setting.
const LOOKUP_CALL_NAME = /^(?:get|read|find|has|parse|load|set)\w*(?:Param|Meta|Arg|Tag|Note|Command|Setting|Plugin)\w*$/i;
const isLookupCall = name => LOOKUP_CALLS.has(name) || LOOKUP_CALL_NAME.test(name);

function scan(source) {
  const literals = [], tokens = [];
  const modes = []; // template nesting: each entry counts open braces inside ${ }
  let i = 0;
  let awaiting = [];
  const last = () => tokens[tokens.length - 1] || null;
  const push = token => { for (const lit of awaiting) lit.next = token; awaiting = []; tokens.push(token); };
  // Open ( and [ with the literals sitting directly in them; a group stays a
  // candidate alias list only while it holds nothing but literals, numbers and commas.
  const open = [];
  let groupId = 0;
  const addLiteral = lit => {
    const top = open[open.length - 1];
    if (top && top.flat) { lit.group = top.id; }
    literals.push(lit); push({ type: 'str', value: lit.raw }); awaiting.push(lit);
  };
  function readTemplate(start) {
    // Reads template text from `start` (just after ` or }) to the closing ` or ${.
    let j = start, raw = '';
    while (j < source.length) {
      const c = source[j];
      if (c === '\\') { raw += source.slice(j, j + 2); j += 2; continue; }
      if (c === '`') return { end: j + 1, raw, closed: true };
      if (c === '$' && source[j + 1] === '{') return { end: j + 2, raw, closed: false };
      raw += c; j++;
    }
    return { end: j, raw, closed: true };
  }
  while (i < source.length) {
    const c = source[i];
    if (c === ' ' || c === '\t' || c === '\n' || c === '\r' || c === '﻿' || c === ' ') { i++; continue; }
    if (c === '/' && source[i + 1] === '/') { const e = source.indexOf('\n', i); i = e < 0 ? source.length : e; continue; }
    if (c === '/' && source[i + 1] === '*') { const e = source.indexOf('*/', i + 2); i = e < 0 ? source.length : e + 2; continue; }
    if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < source.length && source[j] !== c && source[j] !== '\n') j += source[j] === '\\' ? 2 : 1;
      const raw = source.slice(i + 1, j);
      addLiteral({ index: literals.length, start: i, end: j + 1, quote: c, raw, value: decode(raw), prev: tokens.slice(-3) });
      i = j + 1; continue;
    }
    if (c === '`') {
      const part = readTemplate(i + 1);
      const whole = part.closed;
      addLiteral({ index: literals.length, start: i, end: part.end, quote: '`', raw: part.raw, value: decode(part.raw),
        template: !whole, prev: tokens.slice(-3) });
      if (!whole) modes.push(0);
      i = part.end; continue;
    }
    if (c === '}' && modes.length && modes[modes.length - 1] === 0) {
      modes.pop();
      const part = readTemplate(i + 1);
      // Text between substitutions is kept as a non-candidate literal so positions stay stable.
      addLiteral({ index: literals.length, start: i, end: part.end, quote: '`', raw: part.raw, value: decode(part.raw), template: true,
        prev: tokens.slice(-3) });
      if (!part.closed) modes.push(0);
      i = part.end; continue;
    }
    if (c === '/') {
      const p = last();
      const regexAllowed = !p || (p.type === 'punct' && !/^[)\]}]$/.test(p.value)) || (p.type === 'id' && REGEX_KEYWORDS.has(p.value));
      if (regexAllowed) {
        let j = i + 1, inClass = false;
        while (j < source.length && source[j] !== '\n') {
          if (source[j] === '\\') { j += 2; continue; }
          if (source[j] === '[') inClass = true; else if (source[j] === ']') inClass = false;
          else if (source[j] === '/' && !inClass) break;
          j++;
        }
        j++;
        while (j < source.length && /[a-z]/i.test(source[j])) j++;
        if (open.length) open[open.length - 1].flat = false;
        push({ type: 'regex', value: source.slice(i, j) });
        i = j; continue;
      }
    }
    if (/[A-Za-z_$À-￿]/.test(c)) {
      let j = i + 1;
      while (j < source.length && /[\w$À-￿]/.test(source[j])) j++;
      if (open.length) open[open.length - 1].flat = false;
      push({ type: 'id', value: source.slice(i, j) });
      i = j; continue;
    }
    if (/[0-9]/.test(c)) {
      let j = i + 1;
      while (j < source.length && /[\w.]/.test(source[j])) j++;
      push({ type: 'num', value: source.slice(i, j) });
      i = j; continue;
    }
    const three = source.slice(i, i + 3), two = source.slice(i, i + 2);
    const op = ['===', '!=='].includes(three) ? three : ['==', '!=', '=>', '&&', '||', '??', '?.', '<=', '>=', '++', '--', '+=', '-='].includes(two) ? two : c;
    if (modes.length) { if (op === '{') modes[modes.length - 1]++; else if (op === '}') modes[modes.length - 1]--; }
    if (op === '(' || op === '[') { if (open.length) open[open.length - 1].flat = false; open.push({ id: groupId++, flat: true }); }
    else if (op === ')' || op === ']') {
      const closed = open.pop();
      if (closed && !closed.flat) for (const lit of literals) if (lit.group === closed.id) lit.group = null;
    } else if (op !== ',' && op !== '-' && open.length) open[open.length - 1].flat = false;
    push({ type: 'punct', value: op });
    i += op.length;
  }
  return literals;
}

function shown(lit, gameKeys) {
  const value = lit.value;
  if (lit.template || !SOURCE_SCRIPT.test(value) || value.length > 1000) return false;
  const last = lit.prev[lit.prev.length - 1];
  const plus = token => token && token.type === 'punct' && token.value === '+';
  // Audit 2026-12-13: a short word joining two texts (a + 'と' + b) builds a
  // shown phrase ("A and B"); it is translated and given spaces around it.
  lit.joiner = plus(last) && plus(lit.next) && JOINERS.has(value.trim());
  // A single kana is a typing or puzzle key; a single kanji (高, 中, 低) is a word.
  if (!lit.joiner && value.trim().length < 2 && !/[\u3400-\u9fff]/.test(value)) return false;
  if (FILE_LIKE.test(value.trim()) || /^[\w./\\-]+$/.test(value)) return false;
  if (gameKeys && gameKeys.has(value.trim())) return false;
  const [p3, p2, p1] = [lit.prev[lit.prev.length - 3], lit.prev[lit.prev.length - 2], lit.prev[lit.prev.length - 1]];
  const next = lit.next;
  const isP = (token, ...values) => token && token.type === 'punct' && values.includes(token.value);
  if (isP(p1, '===', '!==', '==', '!=') || isP(next, '===', '!==', '==', '!=')) return false;
  if (p1 && p1.type === 'id' && p1.value === 'case') return false;
  if (isP(next, ':') && isP(p1, '{', ',')) return false; // object key
  if (isP(p1, '[') && isP(next, ']')) return false; // obj['key']
  if (next && next.type === 'id' && next.value === 'in') return false;
  // Argument of a call that looks something up: name( 'x' ... ) or name('a', 'x').
  const callName = isP(p1, '(') ? p2 : null;
  if (callName && callName.type === 'id' && isLookupCall(callName.value)) return false;
  void p3;
  if (lit.lookupCall || lit.developer) return false;
  return true;
}

// Marks literals that sit anywhere inside the argument list of a lookup call.
function markLookupArguments(source, literals) {
  const re = /\b([A-Za-z_$][\w$]*)\s*\(/g;
  let match;
  while ((match = re.exec(source))) {
    if (!isLookupCall(match[1])) continue;
    let depth = 0, j = match.index + match[0].length - 1;
    const start = j;
    // The replacement of replace(pattern, replacement) is shown text: only the pattern is a lookup.
    const firstOnly = match[1] === 'replace' || match[1] === 'replaceAll';
    for (; j < source.length; j++) {
      if (source[j] === '(' || source[j] === '[' || source[j] === '{') depth++;
      else if ((source[j] === ')' || source[j] === ']' || source[j] === '}') && --depth === 0) break;
      else if (firstOnly && depth === 1 && source[j] === ',') break;
    }
    for (const lit of literals) if (lit.start > start && lit.end <= j) lit.lookupCall = true;
  }
  // Audit 2026-12-13: a Japanese word next to code words in one flat list or
  // argument list is an alias the plugin looks up, not text it shows:
  // getParamString(['FileName', 'ファイル名']), ['set', '代入', '='],
  // findCommentCommand('CharLight', 'ライト'). Translating it broke the lookup.
  const groups = new Map();
  for (const lit of literals) {
    if (lit.template || lit.group == null) continue;
    if (!groups.has(lit.group)) groups.set(lit.group, []);
    groups.get(lit.group).push(lit);
  }
  for (const members of groups.values()) {
    if (members.length < 2) continue;
    if (!members.some(lit => !SOURCE_SCRIPT.test(lit.value) && CODE_WORD.test(lit.value.trim()))) continue;
    for (const lit of members) { lit.alias = !lit.lookupCall; lit.lookupCall = true; }
  }
  // Audit 2026-12-14: a command table, ['Shop', 'Sell only', function(args) {...}],
  // maps the words of a plugin command to code. Strings beside a function in
  // the same array are the command's name; translating them broke the command.
  const byStart = new Map(literals.map(l => [l.start, l]));
  for (let i = 0; i < source.length; i++) {
    if (source[i] !== '[') continue;
    let depth = 0, j = i, hasFunction = false;
    const own = [];
    for (; j < source.length; j++) {
      const ch = source[j];
      if (ch === '"' || ch === "'" || ch === '`') {
        const lit = byStart.get(j);
        if (lit) { if (depth === 1) own.push(lit); j = lit.end - 1; continue; }
      }
      if (ch === '[' || ch === '(' || ch === '{') depth++;
      else if ((ch === ']' || ch === ')' || ch === '}') && --depth === 0) break;
      else if (depth === 1 && (source.startsWith('function', j) || source.startsWith('=>', j))) hasFunction = true;
    }
    if (hasFunction && own.length) for (const lit of own) lit.lookupCall = true;
  }
  // Developer-only messages: thrown errors and console output.
  const dev = /\b([A-Za-z_$][\w$]*)\s*\(/g;
  while ((match = dev.exec(source))) {
    if (!DEVELOPER_CALLS.has(match[1])) continue;
    let depth = 0, j = match.index + match[0].length - 1;
    const start = j;
    for (; j < source.length; j++) {
      if (source[j] === '(' || source[j] === '[' || source[j] === '{') depth++;
      else if ((source[j] === ')' || source[j] === ']' || source[j] === '}') && --depth === 0) break;
    }
    for (const lit of literals) if (lit.start > start && lit.end <= j) lit.developer = true;
  }
}

// Audit 2026-12-19: a plugin with its own screens in several languages keeps
// them side by side: { en: { ok: 'OK' }, ja: { ok: '...' } } or
// { en: 'Language', ja: '...' }. Returns the literals of each language; a
// code alone, or a table holding anything but texts, is not such a list.
const LANGUAGE_CODE = /(["']?)\b(en|ja|ko|zh|de|fr|es|ru|it|pt|pl|tr|th|vi|id)((?:[-_][A-Za-z]{2,4})?)\1\s*:\s*/g;
function languageTables(source, literals) {
  const at = new Map(literals.map(lit => [lit.start, lit]));
  const items = [];
  let match;
  LANGUAGE_CODE.lastIndex = 0;
  while ((match = LANGUAGE_CODE.exec(source))) {
    const start = match.index, from = start + match[0].length;
    if (literals.some(lit => lit.start < start && lit.end > start)) continue;
    const code = match[2] + match[3];
    if (at.has(from)) { items.push({ code, start, end: at.get(from).end, literals: [at.get(from)] }); continue; }
    if (source[from] !== '{') continue;
    let j = from + 1, rest = '';
    const own = [];
    for (; j < source.length && source[j] !== '}'; j++) {
      const lit = at.get(j);
      if (lit) { own.push(lit); rest += '\u0001'; j = lit.end - 1; } else rest += source[j];
    }
    const pairs = rest.split(',').map(part => part.trim()).filter(Boolean);
    if (own.length && pairs.every(part => /^(?:[\w$]+|\u0001)\s*:\s*\u0001$/.test(part))) {
      const keys = new Set(own.filter((lit, n) => lit.next?.type === 'punct' && lit.next.value === ':'));
      items.push({ code, start, end: j + 1, literals: own.filter(lit => !keys.has(lit)) });
    }
  }
  // Only neighbours count: nothing but commas and spaces between them.
  const groups = [];
  for (const item of items) {
    const group = groups.at(-1), previous = group?.at(-1);
    if (previous && /^[\s,]*$/.test(source.slice(previous.end, item.start))) group.push(item); else groups.push([item]);
  }
  return groups.filter(group => new Set(group.map(item => item.code)).size > 1).flat();
}

function rootOf(gameDir) {
  return fs.existsSync(path.join(gameDir, 'www', 'js', 'plugins.js')) ? path.join(gameDir, 'www') : gameDir;
}

function activePlugins(root) {
  const index = path.join(root, 'js', 'plugins.js');
  if (!fs.existsSync(index)) return [];
  const text = fs.readFileSync(index, 'utf8'), start = text.indexOf('['), end = text.lastIndexOf(']');
  if (start < 0 || end < start) return [];
  let list;
  try { list = JSON.parse(text.slice(start, end + 1)); } catch { return []; }
  return (Array.isArray(list) ? list : []).filter(p => p && p.status === true && typeof p.name === 'string'
    && !p.name.startsWith('OpenTranslator') && /^[\w\-./ ]+$/.test(p.name) && !p.name.includes('..'));
}

function literalsOf(file) {
  const source = fs.readFileSync(file, 'utf8');
  const literals = scan(source);
  markLookupArguments(source, literals);
  return { source, literals };
}

/**
 * @param {string} gameDir game folder (with or without www)
 * @param {{gameKeys?: Set<string>, verify?: boolean}} options verify lists every
 *   literal, so the post-apply check finds a translated one at its position.
 */
function extract(gameDir, options = {}) {
  const root = rootOf(gameDir), rows = [];
  for (const plugin of activePlugins(root)) {
    const rel = 'js/plugins/' + plugin.name + '.js', file = path.join(root, rel);
    if (!fs.existsSync(file)) continue;
    let parsed;
    try { parsed = literalsOf(file); } catch { continue; }
    // Audit 2026-12-14: Chronus reads its settings by parameter name
    // (getParamString('<name>'), setGameVariableSub('<name>', ...)); the names
    // were translated, the day variables stopped updating and the game went
    // black on the second day. A literal equal to one of the plugin's
    // parameter names (plugins.js keys or any @param in its header) stays.
    const paramNames = new Set(Object.keys(plugin.parameters || {}).map(name => name.trim()));
    for (const match of parsed.source.matchAll(/@param\s+([^\r\n]+)/g)) paramNames.add(match[1].trim());
    // The game is shown in one of its languages: that column is the text.
    const tables = options.language && !options.verify ? languageTables(parsed.source, parsed.literals) : [];
    const base2 = code => String(code).toLowerCase().split(/[-_]/)[0];
    const column = new Set(tables.filter(table => base2(table.code) === base2(options.language)).flatMap(table => table.literals));
    for (const lit of parsed.literals) {
      if (column.has(lit) && !lit.template && /\p{L}{2}/u.test(lit.value)) {
        rows.push({ id: rel + ':script:' + lit.index, file: rel, keys: ['script', lit.index], nativeKind: 'pluginScript', category: 'plugin.scriptText',
          escapeParts: [], context: 'Text of a plugin screen: ' + plugin.name, original: lit.value, clean: lit.value.trim(), sourceLanguage: options.language });
        continue;
      }
      if (tables.length) continue;
      if (!options.verify && paramNames.has(lit.value.trim())) continue;
      if (options.verify ? (!lit.value.trim() || lit.template) : !shown(lit, options.gameKeys)) continue;
      const base = { file: rel, nativeKind: 'pluginScript', category: 'plugin.scriptText', escapeParts: [],
        context: lit.joiner ? 'Word joining two texts in plugin code ("A' + lit.value + 'B"): ' + plugin.name : 'Text written in plugin code: ' + plugin.name };
      const pieces = piecesOf(lit.value);
      if (pieces) {
        // Audit 2026-12-13: "item|<label>|icon_bag|<help>" mixes ids and text;
        // only the pieces in the game's script are text.
        pieces.forEach((piece, n) => {
          if (!(options.verify ? /\p{L}/u.test(piece) : SOURCE_SCRIPT.test(piece) && !options.gameKeys?.has(piece.trim()))) return;
          rows.push({ ...base, id: rel + ':script:' + lit.index + ':' + n, keys: ['script', lit.index, n], original: piece, clean: piece.trim() });
        });
        continue;
      }
      rows.push({ ...base, id: rel + ':script:' + lit.index, keys: ['script', lit.index], original: lit.value, clean: lit.value.trim(),
        ...(lit.joiner ? { joiner: true } : {}) });
    }
  }
  return rows;
}

// Audit 2026-12-26: a game written in English keeps the labels of its own
// plugins in code too. In Latin letters a label cannot be told from a command
// or an id, so the code is never changed: these are only candidates for the
// runtime layer, which replaces a text when the game draws exactly it.
const DATABASE = /^(?:Actors|Animations|Armors|Classes|CommonEvents|Enemies|Items|Map\d+|MapInfos|Skills|States|System|Tilesets|Troops|Weapons)\.json$/i;
// "Back", "SOUND", "Losing scenes": a capital first and no sign of code.
function looksLikeLabel(value) {
  if (value.length < 2 || value.length > 1000 || SOURCE_SCRIPT.test(value) || FILE_LIKE.test(value)) return false;
  if (/[<>=;_#$`\\]|::|\/\/|\.\w/.test(value) || /[{}]/.test(value.replace(/\{\w+(?::\w+)?\}/g, ''))) return false;
  if (!/^["'(]?\p{Lu}/u.test(value)) return false;
  // One word: "Back" or "SOUND", never "MenuScene" or "F2".
  return /\s/.test(value) ? /\p{L}{2}/u.test(value) : /^\p{Lu}(?:[\p{Ll}'-]+|[\p{Lu}'-]+)[.:!?\u2026]*$/u.test(value);
}
function drawnCandidates(gameDir) {
  const root = rootOf(gameDir), found = new Set();
  const isP = (token, ...values) => token?.type === 'punct' && values.includes(token.value);
  for (const plugin of activePlugins(root)) {
    const file = path.join(root, 'js/plugins/' + plugin.name + '.js');
    if (!fs.existsSync(file)) continue;
    let literals;
    try { literals = literalsOf(file).literals; } catch { continue; }
    const settings = new Set(Object.keys(plugin.parameters || {}));
    for (const lit of literals) {
      const value = lit.value.trim();
      if (lit.template || lit.developer || (lit.lookupCall && !lit.alias) || SOURCE_SCRIPT.test(value) || value.length > 1000 || settings.has(value)) continue;
      const last = lit.prev.at(-1);
      if (isP(last, '===', '!==', '==', '!=') || isP(lit.next, '===', '!==', '==', '!=') || last?.value === 'case') continue;
      if (isP(lit.next, ':') && isP(last, '{', ',')) continue;
      if (looksLikeLabel(value)) found.add(value);
    }
  }
  // Labels in the plugins' own data files (menus, themes, catalogs).
  const collect = value => {
    if (typeof value === 'string') { if (looksLikeLabel(value.trim())) found.add(value.trim()); }
    else if (value && typeof value === 'object') Object.values(value).forEach(collect);
  };
  const dataDir = path.join(root, 'data');
  for (const name of fs.existsSync(dataDir) ? fs.readdirSync(dataDir) : []) {
    if (!/\.json$/i.test(name) || DATABASE.test(name)) continue;
    try { collect(JSON.parse(fs.readFileSync(path.join(dataDir, name), 'utf8').replace(/^\uFEFF/, ''))); } catch { /* read elsewhere */ }
  }
  return [...found];
}

function piecesOf(value) {
  if (!value.includes('|')) return null;
  const pieces = value.split('|');
  return pieces.some(piece => /^[A-Za-z_][\w.-]*$/.test(piece)) ? pieces : null;
}

// Builds the new plugin sources; refuses when a literal is no longer the one extracted.
function prepare(gameDir, texts, translations) {
  const selected = texts.filter(t => t.nativeKind === 'pluginScript' && translations.has(t.id));
  if (!selected.length) return null;
  const root = rootOf(gameDir), byFile = new Map();
  for (const row of selected) { if (!byFile.has(row.file)) byFile.set(row.file, []); byFile.get(row.file).push(row); }
  const outputs = [];
  for (const [rel, rows] of byFile) {
    const file = path.join(root, rel);
    const { source, literals } = literalsOf(file);
    const values = new Map();
    for (const row of rows) {
      const lit = literals[row.keys[1]];
      if (!lit) throw new Error('Plugin source changed since extraction: ' + rel);
      let value = String(translations.get(row.id));
      // A joining word written without spaces in a language without spaces gets them in one that has them.
      if (row.joiner && /\p{L}/u.test(value) && !/^[\u3040-\u9fff]+$/.test(value.trim())) value = ' ' + value.trim() + ' ';
      if (row.keys.length === 3) {
        const pieces = values.get(lit) || piecesOf(lit.value);
        if (!pieces || pieces[row.keys[2]] !== row.original) throw new Error('Plugin source changed since extraction: ' + rel);
        pieces[row.keys[2]] = value.replace(/\|/g, '\uff5c');
        values.set(lit, pieces);
      } else {
        if (lit.value !== row.original) throw new Error('Plugin source changed since extraction: ' + rel);
        values.set(lit, value);
      }
    }
    const edits = [...values].map(([lit, value]) => ({ start: lit.start + 1, end: lit.end - 1,
      text: encode(Array.isArray(value) ? value.join('|') : value, lit.quote) })).sort((a, b) => b.start - a.start);
    let output = source;
    for (const edit of edits) output = output.slice(0, edit.start) + edit.text + output.slice(edit.end);
    const check = scan(output);
    if (check.length !== literals.length) throw new Error('Translated plugin source would not keep its structure: ' + rel);
    outputs.push({ file, output, count: rows.length });
  }
  return { outputs, game: gameDir };
}

function commit(prepared) {
  if (!prepared) return { count: 0, modifiedFiles: [] };
  const fileHashes = {};
  for (const item of prepared.outputs) {
    fs.writeFileSync(item.file, item.output, 'utf8');
    if (prepared.game) fileHashes[path.relative(prepared.game, item.file)] = require('crypto').createHash('sha256').update(item.output, 'utf8').digest('hex');
  }
  return { count: prepared.outputs.reduce((n, item) => n + item.count, 0), modifiedFiles: prepared.outputs.map(item => item.file), fileHashes };
}

function filesFor(gameDir, texts) {
  const root = rootOf(gameDir);
  return [...new Set(texts.filter(t => t.nativeKind === 'pluginScript').map(t => path.join(root, t.file)))];
}

module.exports = { scan, languageTables, extract, drawnCandidates, prepare, commit, filesFor, decode, encode };
