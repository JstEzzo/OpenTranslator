'use strict';
/**
 * OpenTranslator — webBundleStrings
 *
 * Reads and rewrites the display strings of a bundled web app (Vite, webpack,
 * esbuild, Rollup) inside an Electron/web game. Bundlers put a game's text in
 * three places, all handled here with a real parser (acorn), never with line
 * replacement:
 *   - string literals and template literals in code ({text:"…"}, innerHTML=`…`);
 *   - JSON payloads inlined as JSON.parse('…') (Vite does this for big data);
 *   - object keys that hold the same text (lookup tables keyed by the line).
 *
 * One rule keeps the game logic intact: a string is translated everywhere or
 * nowhere. Each occurrence is classified as
 *   display  – shown to the player (values, arguments, array items, HTML);
 *   neutral  – object key, ===/!== operand, switch case, map lookup: it follows
 *              the decision, so comparisons and lookups keep matching;
 *   protect  – identifier-like field (id, kind, bg, voice…), asset name,
 *              substring/selector/storage argument, dotted member name.
 * A string is translated only if it has a display occurrence and no protected
 * one. Only strings with a non-ASCII letter are considered, because ASCII
 * string literals in a bundle are overwhelmingly code (event names, CSS
 * classes, DOM tags); English-source bundles are therefore out of scope.
 */
const crypto = require('crypto');
const acorn = require('../../../resources/javascript/acorn.cjs');

const NON_ASCII_LETTER = /(?![\x00-\x7f])\p{L}/u;
const FILE_LIKE = /^[^\s]*[\\/][^\s]*$|\.(png|webp|jpe?g|gif|svg|ogg|mp3|wav|m4a|opus|mp4|webm|json|js|mjs|cjs|css|html?|woff2?|ttf|otf|atlas|skel)$/i;
const ID_KEYS = /^(id|ids|key|keys|k|kind|type|tag|tags|bg|cg|bgm|se|sfx|voice|vo|img|image|icon|src|href|url|file|path|asset|sprite|anim|scene|jump|goto|next|flag|flags|var|class|classname|style|ref|route|event|action|cmd|command|mode|state|status|slot|save)$/i;
const PROTECT_CALLS = new Set(['includes', 'indexOf', 'lastIndexOf', 'startsWith', 'endsWith', 'split', 'replace', 'replaceAll',
  'match', 'matchAll', 'search', 'test', 'exec', 'RegExp', 'querySelector', 'querySelectorAll', 'getElementById',
  'getElementsByClassName', 'getElementsByTagName', 'closest', 'matches', 'getItem', 'setItem', 'removeItem',
  'add', 'remove', 'toggle', 'contains', 'setAttribute', 'getAttribute', 'removeAttribute', 'hasAttribute',
  'addEventListener', 'removeEventListener', 'dispatchEvent', 'CustomEvent', 'Event', 'fetch', 'require', 'import',
  'Audio', 'Image', 'URL', 'createElement', 'setProperty', 'getPropertyValue', 'postMessage', 'send', 'invoke', 'on', 'once', 'emit']);
const NEUTRAL_CALLS = new Set(['get', 'has', 'set', 'delete']);
const COMPARE_OPS = new Set(['==', '===', '!=', '!==', 'in']);
const EXPR_OPEN = '';
const EXPR_CLOSE = '';
const EXPR_SENTINEL = /(\d+)/g;

// Audit 2026-12-10: `<span>スマホ</span>` was taken for a file path because of
// the "/" of its closing tag. Markup is not part of a path: tags are set aside
// before the path test.
function looksLikePath(value) {
  return FILE_LIKE.test(String(value).replace(/<\/?[A-Za-z][^<>]*>/g, ' ').trim());
}

function isCandidate(value) {
  return typeof value === 'string' && NON_ASCII_LETTER.test(value) && !looksLikePath(value);
}

function calleeName(callee) {
  if (!callee) return '';
  if (callee.type === 'Identifier') return callee.name;
  if (callee.type === 'MemberExpression' && !callee.computed && callee.property.type === 'Identifier') return callee.property.name;
  return '';
}

function isJsonParse(node) {
  return node && node.type === 'CallExpression' && node.callee.type === 'MemberExpression' && !node.callee.computed
    && node.callee.object.type === 'Identifier' && node.callee.object.name === 'JSON'
    && node.callee.property.name === 'parse' && node.arguments.length >= 1
    && node.arguments[0].type === 'Literal' && typeof node.arguments[0].value === 'string';
}

function propName(prop) {
  if (!prop || prop.type !== 'Property') return '';
  if (prop.key.type === 'Identifier' && !prop.computed) return prop.key.name;
  if (prop.key.type === 'Literal') return String(prop.key.value);
  return '';
}

/** Classifies the occurrence of a string-valued node by its parent. */
function classify(parent, key, node) {
  if (!parent) return 'display';
  switch (parent.type) {
    case 'Property':
      if (key === 'key') return parent.shorthand ? 'protect' : 'neutral';
      return ID_KEYS.test(propName(parent)) ? 'protect' : 'display';
    case 'MemberExpression':
      return key === 'property' ? 'neutral' : 'display';
    case 'BinaryExpression':
      return COMPARE_OPS.has(parent.operator) ? 'neutral' : 'display';
    case 'SwitchCase':
      return key === 'test' ? 'neutral' : 'display';
    case 'CallExpression':
    case 'NewExpression': {
      if (key !== 'arguments') return 'display';
      const name = calleeName(parent.callee);
      if (PROTECT_CALLS.has(name)) return 'protect';
      if (NEUTRAL_CALLS.has(name) && parent.arguments[0] === node) return 'neutral';
      return 'display';
    }
    case 'ImportDeclaration': case 'ExportNamedDeclaration': case 'ExportAllDeclaration':
    case 'ImportExpression': case 'TaggedTemplateExpression':
      return 'protect';
    default:
      return 'display';
  }
}

/** Walks a JSON value; strings in objects follow their key, keys are neutral. */
function walkJson(value, parentKey, out, path) {
  if (typeof value === 'string') {
    out.push({ value, ctx: parentKey !== null && ID_KEYS.test(parentKey) ? 'protect' : 'display', path });
    return;
  }
  if (Array.isArray(value)) { value.forEach((item, index) => walkJson(item, null, out, path.concat(index))); return; }
  if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      out.push({ value: k, ctx: 'neutral', path: path.concat(k), isKey: true });
      walkJson(v, k, out, path.concat(k));
    }
  }
}

/**
 * Parses a bundle and lists every string occurrence with its context.
 * Returns null when the source is not parseable JavaScript.
 */
function scan(source) {
  let ast;
  try { ast = acorn.parse(source, { ecmaVersion: 'latest', sourceType: 'module', allowHashBang: true }); }
  catch (_) {
    try { ast = acorn.parse(source, { ecmaVersion: 'latest', sourceType: 'script', allowHashBang: true }); }
    catch (error) { return null; }
  }
  const occurrences = [];
  const visit = (node, parent, key) => {
    if (!node || typeof node.type !== 'string') return;
    if (node.type === 'Literal' && typeof node.value === 'string') {
      if (parent && isJsonParse(parent) && parent.arguments[0] === node) {
        let payload;
        try { payload = JSON.parse(node.value); } catch (_) { payload = undefined; }
        if (payload && typeof payload === 'object') {
          const inner = [];
          walkJson(payload, null, inner, []);
          occurrences.push({ kind: 'json', node, payload, inner });
          for (const item of inner) occurrences.push({ kind: 'json-item', value: item.value, ctx: item.ctx });
          return;
        }
      }
      occurrences.push({ kind: 'literal', node, value: node.value, ctx: classify(parent, key, node),
        objectKey: parent && parent.type === 'Property' && key === 'key' ? parent : null });
      return;
    }
    if (node.type === 'TemplateLiteral' && !(parent && parent.type === 'TaggedTemplateExpression')) {
      let value = '';
      node.quasis.forEach((quasi, index) => {
        value += quasi.value.cooked == null ? quasi.value.raw : quasi.value.cooked;
        if (index < node.expressions.length) value += EXPR_OPEN + index + EXPR_CLOSE;
      });
      occurrences.push({ kind: 'template', node, value, ctx: classify(parent, key, node) });
      for (const expression of node.expressions) visit(expression, node, 'expressions');
      return;
    }
    if (node.type === 'Identifier' && parent) {
      if (parent.type === 'Property' && key === 'key' && !parent.computed)
        occurrences.push({ kind: 'ident-key', node, value: node.name, ctx: parent.shorthand ? 'protect' : 'neutral', objectKey: parent });
      else if (parent.type === 'MemberExpression' && key === 'property' && !parent.computed)
        occurrences.push({ kind: 'ident-member', node, value: node.name, ctx: 'protect' });
      return;
    }
    for (const k of Object.keys(node)) {
      if (k === 'start' || k === 'end' || k === 'loc' || k === 'range') continue;
      const v = node[k];
      if (Array.isArray(v)) { for (const item of v) if (item && typeof item.type === 'string') visit(item, node, k); }
      else if (v && typeof v.type === 'string') visit(v, node, k);
    }
  };
  visit(ast, null, null);
  return { ast, occurrences };
}

/** Decides which distinct strings are translatable (display, never protected). */
function decide(occurrences, assetTokens = new Set(), options = {}) {
  // Post-apply verification reads the translated text back. It may be plain
  // ASCII ("Bom dia"), two source lines may share one translation, and a
  // translation may happen to equal an asset name: so the read-back lists every
  // display occurrence with a letter, repeated, without the translate-time
  // filters (audit 2026-12-09: 1316, then 91 written texts reported missing).
  if (options.anyLetters) {
    return occurrences.filter(o => o.kind !== 'json' && o.ctx === 'display' && /\p{L}/u.test(o.value)).map(o => o.value);
  }
  const candidate = isCandidate;
  const display = new Set();
  const protectedValues = new Set();
  for (const o of occurrences) {
    if (o.kind === 'json') continue;
    if (o.ctx === 'protect') protectedValues.add(o.value);
    else if (o.ctx === 'display') display.add(o.value);
  }
  const out = [];
  for (const value of display) {
    if (!candidate(value) || protectedValues.has(value) || namesAsset(value, assetTokens)) continue;
    out.push(value);
  }
  return out;
}

/** Builds the set of asset names a string could refer to (paths, basenames, name parts). */
function assetTokensFrom(relativePaths) {
  const tokens = new Set();
  const stems = new Set();
  for (const rel of relativePaths) {
    const normal = String(rel).replace(/\\/g, '/');
    tokens.add(normal);
    for (const segment of normal.split('/')) {
      if (!segment) continue;
      tokens.add(segment);
      const stem = segment.replace(/\.[^.]+$/, '');
      tokens.add(stem);
      stems.add(stem);
      for (const part of stem.split(/[_\-.\s]+/)) if (part) tokens.add(part);
    }
  }
  tokens.stems = [...stems];
  return tokens;
}

// Audit 2026-12-10: the game built image names from pieces, as in a template
// "裸_${n}" or "裸_" + name. The pieces were translated but the files were not,
// so images went missing (the bathroom scenes). A string names an asset when
// it is an asset token, a token with a separator glued to it, or a template
// whose fixed parts fit a whole asset file name.
const SEPARATOR_EDGES = /^[_\-.\s]+|[_\-.\s]+$/g;
const templateCache = new WeakMap();
function namesAsset(value, assetTokens) {
  if (!assetTokens || !assetTokens.size) return false;
  const core = String(value).trim();
  if (assetTokens.has(value) || assetTokens.has(core)) return true;
  const bare = core.replace(SEPARATOR_EDGES, '');
  if (bare && bare !== core && assetTokens.has(bare)) return true;
  if (!core.includes(EXPR_OPEN) || !Array.isArray(assetTokens.stems)) return false;
  let cache = templateCache.get(assetTokens);
  if (!cache) templateCache.set(assetTokens, cache = new Map());
  if (cache.has(core)) return cache.get(core);
  const escape = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pieces = core.split(new RegExp(EXPR_SENTINEL.source));
  const pattern = new RegExp('^' + pieces.map((p, i) => i % 2 ? '.*?' : escape(p)).join('') + '$', 'u');
  const hit = assetTokens.stems.some(stem => pattern.test(stem));
  cache.set(core, hit);
  return hit;
}

function sha256(text) { return crypto.createHash('sha256').update(text).digest('hex'); }

/**
 * Strings shown to the player that are also identifiers (a room name that is a
 * switch case, a map key and part of an image file name). Translating them in
 * the code breaks the game; they are translated on screen only, as whole text
 * nodes (see domLayerScript). Audit 2026-12-10: the room menu stayed Japanese.
 */
function decideDisplayOnly(occurrences, assetTokens = new Set()) {
  const display = new Set();
  const protectedValues = new Set();
  for (const o of occurrences) {
    if (o.kind === 'json') continue;
    if (o.ctx === 'protect') protectedValues.add(o.value);
    else if (o.ctx === 'display') display.add(o.value);
  }
  const out = [];
  for (const value of display) {
    const core = value.trim();
    // A name piece glued to a separator ("裸_") is never shown on its own.
    if (!core || !isCandidate(core) || core.includes(EXPR_OPEN) || /[<>]/.test(core) || core.replace(SEPARATOR_EDGES, '') !== core) continue;
    if (protectedValues.has(value) || namesAsset(value, assetTokens)) out.push(core);
  }
  return [...new Set(out)];
}

/** Lists the translatable strings of one bundle file. */
function extractStrings(source, assetTokens, options = {}) {
  const scanned = scan(source);
  if (!scanned) return { parsed: false, strings: [], displayOnly: [] };
  return { parsed: true, strings: decide(scanned.occurrences, assetTokens, options),
    displayOnly: options.anyLetters ? [] : decideDisplayOnly(scanned.occurrences, assetTokens), sourceSha: sha256(source) };
}

const DOM_LAYER_FILE = 'opentranslator-dom.js';
const DOM_MARKER = '/*OPENT_DOM_MAP*/';

/**
 * Script that replaces whole text nodes equal to a source string with its
 * translation, now and whenever the page adds or changes text. Only text the
 * player sees changes; the game's code and data keep the original identifiers.
 */
function domLayerScript(map) {
  const clean = {};
  for (const [original, translated] of map) {
    // A translation that is itself a source string could loop; it stays out.
    if (typeof translated === 'string' && translated.trim() && !map.has(translated.trim())) clean[original] = translated;
  }
  return '// OpenTranslator: on-screen translation of labels that are also game identifiers.\n'
    + '(function () {\n'
    + '  var M = ' + DOM_MARKER + JSON.stringify(clean) + DOM_MARKER + ';\n'
    + '  var own = Object.prototype.hasOwnProperty;\n'
    + '  function fix(node) {\n'
    + '    var v = node.nodeValue; if (!v) return;\n'
    + '    var k = v.trim(); if (!k || !own.call(M, k)) return;\n'
    + '    var r = v.replace(k, M[k]); if (r !== v) node.nodeValue = r;\n'
    + '  }\n'
    + '  function walk(root) {\n'
    + '    if (!root) return;\n'
    + '    if (root.nodeType === 3) { fix(root); return; }\n'
    + '    if (root.nodeType !== 1 && root.nodeType !== 9 && root.nodeType !== 11) return;\n'
    + '    var w = document.createTreeWalker(root, 4), n;\n'
    + '    while ((n = w.nextNode())) fix(n);\n'
    + '  }\n'
    + '  new MutationObserver(function (records) {\n'
    + '    for (var i = 0; i < records.length; i++) {\n'
    + '      var m = records[i];\n'
    + '      if (m.type === "characterData") fix(m.target);\n'
    + '      else for (var j = 0; j < m.addedNodes.length; j++) walk(m.addedNodes[j]);\n'
    + '    }\n'
    + '  }).observe(document.documentElement, { subtree: true, childList: true, characterData: true });\n'
    + '  walk(document.documentElement);\n'
    + '})();\n';
}

/** Reads the map back from a written layer script (post-apply verification). */
function readDomLayer(text) {
  const parts = String(text).split(DOM_MARKER);
  if (parts.length < 3) return null;
  try { return JSON.parse(parts[1]); } catch (_) { return null; }
}

/** Adds the layer script to an HTML page once, before the page's own scripts. */
function injectDomLayer(html, scriptSrc) {
  if (html.includes(DOM_LAYER_FILE)) return html;
  const tag = '<script src="' + scriptSrc + '"></script>';
  const firstScript = html.search(/<script\b/i);
  if (firstScript >= 0) return html.slice(0, firstScript) + tag + '\n  ' + html.slice(firstScript);
  const head = html.search(/<\/head>/i);
  if (head >= 0) return html.slice(0, head) + tag + '\n' + html.slice(head);
  return tag + '\n' + html;
}

/** Splits a value into leading/trailing whitespace and the core text. */
function splitWhitespace(value) {
  const match = /^(\s*)([\s\S]*?)(\s*)$/.exec(value);
  return { lead: match[1], core: match[2], trail: match[3] };
}

function templateRaw(text) {
  return text.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${');
}

function jsonKeysCollide(payload, map) {
  const bad = new Set();
  const walk = value => {
    if (Array.isArray(value)) { value.forEach(walk); return; }
    if (value && typeof value === 'object') {
      const seen = new Map();
      for (const k of Object.keys(value)) {
        const finalKey = map.has(k) ? map.get(k) : k;
        if (seen.has(finalKey)) { if (map.has(k)) bad.add(k); const other = seen.get(finalKey); if (map.has(other)) bad.add(other); }
        else seen.set(finalKey, k);
        walk(value[k]);
      }
    }
  };
  walk(payload);
  return bad;
}

function translateJson(value, map) {
  if (typeof value === 'string') return map.has(value) ? map.get(value) : value;
  if (Array.isArray(value)) return value.map(item => translateJson(item, map));
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[map.has(k) ? map.get(k) : k] = translateJson(v, map);
    return out;
  }
  return value;
}

/**
 * Writes plain edits first; a template is rebuilt from its expressions with the
 * edits inside them already applied (innermost template first). Null when the
 * result no longer parses.
 */
function writeEdits(source, plain, templates) {
  let edits = plain.slice();
  const sliceWithEdits = (start, end) => {
    const inner = edits.filter(e => e.start >= start && e.end <= end).sort((x, y) => y.start - x.start);
    let text = source.slice(start, end);
    for (const e of inner) text = text.slice(0, e.start - start) + e.text + text.slice(e.end - start);
    return text;
  };
  for (const { node, text } of templates.slice().sort((x, y) => (x.node.end - x.node.start) - (y.node.end - y.node.start))) {
    const exprSource = node.expressions.map(e => sliceWithEdits(e.start, e.end));
    let out = '`';
    let last = 0;
    text.replace(EXPR_SENTINEL, (match, n, offset) => {
      out += templateRaw(text.slice(last, offset)) + '${' + exprSource[Number(n)] + '}';
      last = offset + match.length;
      return match;
    });
    out += templateRaw(text.slice(last)) + '`';
    edits = edits.filter(e => !(e.start >= node.start && e.end <= node.end));
    edits.push({ start: node.start, end: node.end, text: out });
  }
  const parts = [];
  let from = 0;
  for (const e of edits.sort((x, y) => x.start - y.start)) { parts.push(source.slice(from, e.start), e.text); from = e.end; }
  const output = parts.join('') + source.slice(from);
  return scan(output) ? output : null;
}

/**
 * Rewrites chosen occurrences only: `changes` = [{ id, at: [occurrence], text }].
 * For strings that code may also use elsewhere ("Save"), where replacing by
 * value would break the game. A change is all or nothing.
 */
function rewriteAt(source, changes) {
  const skipped = [];
  let active = [];
  for (const change of changes) {
    const wanted = value => (value.match(EXPR_SENTINEL) || []).sort().join();
    if (!change.at.length || change.at.some(o => wanted(o.value) !== wanted(change.text))) skipped.push({ id: change.id, reason: 'TEMPLATE_EXPRESSION_LOST' });
    else active.push(change);
  }
  // A translation may not merge two keys of the same object.
  for (let round = 0; round < 20; round++) {
    const keyText = new Map();
    for (const change of active) for (const o of change.at) if (o.objectKey) keyText.set(o.objectKey, change);
    if (!keyText.size) break;
    const bad = new Set();
    const visit = node => {
      if (!node || typeof node.type !== 'string') return;
      if (node.type === 'ObjectExpression') {
        const seen = new Map();
        for (const property of node.properties) {
          const change = property.type === 'Property' ? byStart.get(property.start) : undefined;
          const name = change ? change.text : propName(property);
          if (!name) continue;
          if (seen.has(name)) { if (change) bad.add(change); if (seen.get(name)) bad.add(seen.get(name)); }
          else seen.set(name, change);
        }
      }
      for (const [k, v] of Object.entries(node)) {
        if (k === 'start' || k === 'end') continue;
        if (Array.isArray(v)) v.forEach(visit); else if (v && typeof v.type === 'string') visit(v);
      }
    };
    const byStart = new Map([...keyText].map(([property, change]) => [property.start, change]));
    visit(scan(source)?.ast);
    if (!bad.size) break;
    for (const change of bad) skipped.push({ id: change.id, reason: 'OBJECT_KEY_COLLISION' });
    active = active.filter(change => !bad.has(change));
  }
  const edits = [], templates = [];
  for (const { at, text } of active) for (const { kind, node } of at) {
    if (kind === 'template') templates.push({ node, text });
    else edits.push({ start: node.start, end: node.end, text: JSON.stringify(text) });
  }
  const output = writeEdits(source, edits, templates);
  if (output === null) return { success: false, error: 'rewritten bundle no longer parses' };
  return { success: true, source: output, count: active.length, skipped };
}

/**
 * Rewrites a bundle with translations (Map original string → translated string).
 * Only strings that extractStrings would list are replaced, at every occurrence.
 * Translations that would make two keys of one object equal, or that lose a
 * template expression, are dropped and reported in `skipped`.
 */
function rewrite(source, translations, assetTokens) {
  const scanned = scan(source);
  if (!scanned) return { success: false, error: 'bundle is not parseable JavaScript', source, applied: new Set(), skipped: [] };
  const allowed = new Set(decide(scanned.occurrences, assetTokens));
  const map = new Map();
  const skipped = [];
  for (const [original, translated] of translations) {
    if (!allowed.has(original) || typeof translated !== 'string' || translated === original) continue;
    const isTemplateValue = original.includes(EXPR_OPEN);
    const want = (original.match(EXPR_SENTINEL) || []).sort().join();
    const got = (translated.match(EXPR_SENTINEL) || []).sort().join();
    if (want !== got || (!isTemplateValue && /[]/.test(translated))) { skipped.push({ original, reason: 'TEMPLATE_EXPRESSION_LOST' }); continue; }
    map.set(original, translated);
  }
  // A translation may not merge two keys of the same object.
  const keyOf = new Map();
  for (const o of scanned.occurrences) if (o.objectKey) keyOf.set(o.objectKey, o.value);
  const objectNodes = [];
  const collect = node => {
    if (!node || typeof node.type !== 'string') return;
    if (node.type === 'ObjectExpression') objectNodes.push(node);
    for (const k of Object.keys(node)) {
      if (k === 'start' || k === 'end') continue;
      const v = node[k];
      if (Array.isArray(v)) { for (const item of v) if (item && typeof item.type === 'string') collect(item); }
      else if (v && typeof v.type === 'string') collect(v);
    }
  };
  collect(scanned.ast);
  for (let round = 0; round < 20; round++) {
    const bad = new Set();
    for (const o of scanned.occurrences) if (o.kind === 'json') for (const k of jsonKeysCollide(o.payload, map)) bad.add(k);
    for (const object of objectNodes) {
      const seen = new Map();
      for (const prop of object.properties) {
        if (!keyOf.has(prop)) continue;
        const k = keyOf.get(prop);
        const finalKey = map.has(k) ? map.get(k) : k;
        const other = seen.get(finalKey);
        if (other !== undefined && other !== k) { if (map.has(k)) bad.add(k); if (map.has(other)) bad.add(other); }
        else seen.set(finalKey, k);
      }
    }
    if (!bad.size) break;
    for (const k of bad) { map.delete(k); skipped.push({ original: k, reason: 'OBJECT_KEY_COLLISION' }); }
  }

  const edits = [];
  const templates = [];
  for (const o of scanned.occurrences) {
    if (o.kind === 'json') {
      if (!o.inner.some(item => map.has(item.value))) continue;
      edits.push({ start: o.node.start, end: o.node.end, text: JSON.stringify(JSON.stringify(translateJson(o.payload, map))) });
    } else if ((o.kind === 'literal' || o.kind === 'ident-key') && map.has(o.value)) {
      edits.push({ start: o.node.start, end: o.node.end, text: JSON.stringify(map.get(o.value)) });
    } else if (o.kind === 'template' && map.has(o.value)) templates.push({ node: o.node, text: map.get(o.value) });
  }
  const output = writeEdits(source, edits, templates);
  if (output === null) return { success: false, error: 'rewritten bundle no longer parses', source, applied: new Set(), skipped };
  return { success: true, source: output, applied: new Set(map.keys()), skipped };
}

module.exports = { scan, rewriteAt, decide, decideDisplayOnly, extractStrings, domLayerScript, readDomLayer, injectDomLayer,
  DOM_LAYER_FILE, looksLikePath, namesAsset, rewrite, assetTokensFrom, isCandidate, splitWhitespace, sha256,
  EXPR_OPEN, EXPR_CLOSE, EXPR_SENTINEL };
