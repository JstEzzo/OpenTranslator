'use strict';
/**
 * Some Electron games serve every file from a loose folder beside app.asar
 * (resources/<folder>) when it has a copy, and from app.asar only otherwise.
 * Translators ship their work there, so a translation written into app.asar is
 * hidden by that copy and never shown. This module finds such a folder, reads
 * the text the game really shows and writes the translation back to it;
 * app.asar is never changed.
 *
 * The copy in app.asar tells what is text: a string the shipped translation
 * replaced is shown to the player; an identical one is an identifier, or
 * something its author left alone, and stays as it is.
 */
const fs = require('node:fs');
const path = require('node:path');
const AsarUtil = require('./asarUtil');
const WebBundle = require('./webBundleStrings');
const { languageMarkerCounts } = require('../../core/quality/scriptDetector');

const CJK = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/;
const LETTER = /\p{L}/u;
const SCRIPT = /\.(m?js|cjs)$/i;
const LOCALE_FILE = /(?:^|[._-])[a-z]{2}(?:-[a-z0-9]{2,4})?\.json$/i;
const slash = value => value.replace(/\\/g, '/');
const isText = value => typeof value === 'string' && LETTER.test(value) && !WebBundle.looksLikePath(value);

function listFiles(dir, parent = '') {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const relative = parent ? parent + '/' + entry.name : entry.name;
    if (entry.isDirectory()) out.push(...listFiles(path.join(dir, entry.name), relative));
    else if (entry.isFile()) out.push(relative);
  }
  return out;
}

/** The override folder of a packed game: { dir, folder, prefix, files, packed }, or null. */
function find(asarPath, sourceDir) {
  const resources = path.dirname(asarPath);
  let main;
  try {
    const manifest = JSON.parse(fs.readFileSync(path.join(sourceDir, 'package.json'), 'utf8'));
    main = fs.readFileSync(path.join(sourceDir, manifest.main || 'index.js'), 'utf8');
  } catch (_) { return null; }
  if (!/\bresourcesPath\b/.test(main)) return null;
  const packed = new Set(AsarUtil.listFiles(asarPath));
  for (const entry of fs.readdirSync(resources, { withFileTypes: true })) {
    if (!entry.isDirectory() || /\.unpacked$/i.test(entry.name) || entry.name === 'app') continue;
    if (!['"', "'", '`'].some(quote => main.includes(quote + entry.name + quote))) continue;
    const dir = path.join(resources, entry.name);
    const files = listFiles(dir);
    if (!files.length) continue;
    // Where these files sit inside app.asar ("" or a folder such as "app/").
    const prefixes = [...packed].filter(file => file === files[0] || file.endsWith('/' + files[0]))
      .map(file => file.slice(0, file.length - files[0].length));
    const score = prefix => files.filter(file => packed.has(prefix + file)).length;
    const best = prefixes.sort((a, b) => score(b) - score(a) || a.length - b.length)[0];
    if (best === undefined || score(best) < files.length * 0.8) continue;
    return { dir, folder: entry.name, prefix: best, files, packed };
  }
  return null;
}

/** Pairs of strings at the same place of two JSON values. */
function jsonPairs(base, shown, keys = [], out = []) {
  if (!shown || typeof shown !== 'object') return out;
  for (const [key, value] of Object.entries(shown)) {
    const before = base && typeof base === 'object' ? base[key] : undefined;
    if (typeof value === 'string') { if (typeof before === 'string') out.push({ keys: [...keys, key], before, value }); }
    else jsonPairs(before, value, [...keys, key], out);
  }
  return out;
}

/** Pairs one gap by position; when code was added inside it, between the strings both sides share. */
function pairGap(base, shown, i, iEnd, j, jEnd, pairs) {
  const alike = (x, y) => base[x].kind === shown[y].kind && base[x].ctx === shown[y].ctx;
  const byPosition = (x, xEnd, y, yEnd) => {
    if (xEnd - x !== yEnd - y) return;
    for (let k = 0; x + k < xEnd; k++) if (!alike(x + k, y + k)) return;
    for (let k = 0; x + k < xEnd; k++) pairs.set(x + k, y + k);
  };
  const rows = iEnd - i, columns = jEnd - j;
  if (rows === columns) { byPosition(i, iEnd, j, jEnd); return; }
  // Longest common run of equal strings, in order.
  const same = (x, y) => alike(i + x, j + y) && base[i + x].value === shown[j + y].value;
  const length = Array.from({ length: rows + 1 }, () => new Uint16Array(columns + 1));
  for (let x = rows - 1; x >= 0; x--) for (let y = columns - 1; y >= 0; y--)
    length[x][y] = same(x, y) ? length[x + 1][y + 1] + 1 : Math.max(length[x + 1][y], length[x][y + 1]);
  let x = 0, y = 0, fromX = 0, fromY = 0;
  while (x < rows && y < columns) {
    if (same(x, y)) {
      byPosition(i + fromX, i + x, j + fromY, j + y);
      pairs.set(i + x, j + y);
      fromX = ++x; fromY = ++y;
    } else if (length[x + 1][y] >= length[x][y + 1]) x++; else y++;
  }
  byPosition(i + fromX, iEnd, j + fromY, jEnd);
}

/**
 * Pairs the string occurrences of two versions of a script: index in `base` →
 * index in `shown`. Equal strings are the anchors; between two anchors the
 * strings pair by position, only when both sides have the same shape.
 */
function pairOccurrences(base, shown) {
  const pairs = new Map();
  const same = (i, j) => base[i].kind === shown[j].kind && base[i].value === shown[j].value;
  const WINDOW = 400, RUN = 3;
  const anchored = (i, j) => {
    for (let k = 0; k < RUN; k++) {
      if (i + k >= base.length && j + k >= shown.length) return true;
      if (i + k >= base.length || j + k >= shown.length || !same(i + k, j + k)) return false;
    }
    return true;
  };
  let i = 0, j = 0;
  while (i < base.length && j < shown.length) {
    if (same(i, j)) { pairs.set(i++, j++); continue; }
    let next = null;
    for (let total = 1; total <= WINDOW * 2 && !next; total++) {
      // The same number of strings on both sides comes first.
      const half = total / 2;
      const order = [];
      for (let a = 0; a <= total; a++) order.push(a);
      order.sort((x, y) => Math.abs(x - half) - Math.abs(y - half));
      for (const a of order) {
        if (i + a <= base.length && j + total - a <= shown.length && anchored(i + a, j + total - a)) { next = [a, total - a]; break; }
      }
    }
    if (!next) { if (base.length - i <= WINDOW * 2 && shown.length - j <= WINDOW * 2) pairGap(base, shown, i, base.length, j, shown.length, pairs); break; }
    const [a, b] = next;
    pairGap(base, shown, i, i + a, j, j + b, pairs);
    i += a; j += b;
  }
  return pairs;
}

const occurrencesOf = source => {
  const scanned = WebBundle.scan(source);
  return scanned && scanned.occurrences.filter(o => o.kind !== 'json');
};

/** Texts of a script the shipped translation changed: [{ index, before, value, at }]. */
function scriptTexts(baseSource, shownSource, assetTokens, verifying = false) {
  const base = occurrencesOf(baseSource), shown = occurrencesOf(shownSource);
  if (!base || !shown) return null;
  const pairs = pairOccurrences(base, shown);
  const allowed = new Set(WebBundle.decide(base, assetTokens));
  const logic = new Set(base.filter(o => o.ctx !== 'display').map(o => o.value));
  const groups = new Map();
  let kept = 0;
  base.forEach((o, index) => {
    if (!allowed.has(o.value)) return;
    if (!groups.has(o.value)) groups.set(o.value, []);
    groups.get(o.value).push(index);
  });
  const texts = [];
  for (const [before, indexes] of groups) {
    const values = new Map();
    let complete = true;
    for (const index of indexes) {
      if (!pairs.has(index)) { complete = false; continue; }
      const at = shown[pairs.get(index)];
      if (!values.has(at.value)) values.set(at.value, { index, at: [] });
      values.get(at.value).at.push(at);
    }
    // Reading back: each place on its own, whatever the translation looks like.
    if (verifying) {
      for (const index of indexes) if (pairs.has(index)) texts.push({ index, before, value: shown[pairs.get(index)].value });
      continue;
    }
    // A string the code also compares or looks up changes everywhere or nowhere.
    // An occurrence inside inlined JSON has no place of its own to rewrite.
    if (logic.has(before) && (!complete || values.size > 1)) { kept++; continue; }
    for (const [value, entry] of values) {
      if (value === before || !isText(value)) continue;
      if (entry.at.some(o => !['literal', 'template', 'ident-key'].includes(o.kind))) { kept++; continue; }
      texts.push({ index: entry.index, before, value, at: entry.at });
    }
  }
  return { texts, kept, logic: new Set([...logic].filter(value => CJK.test(value))) };
}

function languageOf(values) {
  const sample = values.filter(value => /\s/.test(value)).slice(0, 2000).join('\n');
  const scores = ['en', 'es', 'fr', 'de', 'it', 'pt'].map(lang => [lang, languageMarkerCounts(sample, lang)])
    .filter(([, score]) => score.known).sort((a, b) => b[1].exclusive - a[1].exclusive);
  return scores.length && scores[0][1].exclusive ? scores[0][0] : undefined;
}

/**
 * Everything the player reads from the folder, or null when what it holds is
 * not a translation. Each row: { file, target, keys | index, value }.
 */
function read(override, sourceDir, { verifying = false } = {}) {
  const readable = verifying ? value => typeof value === 'string' && value.trim() !== '' : isText;
  const packedFile = file => path.join(sourceDir, override.prefix + file);
  const rows = [];
  const failures = [];
  let kept = 0, translated = 0, original = 0;
  const assets = WebBundle.assetTokensFrom([...override.packed]);
  const logic = new Set();
  const scripts = override.files.filter(file => SCRIPT.test(file) && fs.existsSync(packedFile(file)));
  for (const file of scripts) {
    const source = fs.readFileSync(path.join(override.dir, file), 'utf8');
    const found = scriptTexts(fs.readFileSync(packedFile(file), 'utf8'), source, assets, verifying);
    if (!found) { failures.push({ file, error: new Error('script could not be parsed') }); continue; }
    kept += found.kept;
    for (const value of found.logic) logic.add(value);
    for (const text of found.texts) rows.push({ file, index: text.index, value: text.value, before: text.before, sha: WebBundle.sha256(source) });
  }
  for (const file of override.files) {
    if (!/\.json$/i.test(file) || !fs.existsSync(packedFile(file))) continue;
    try {
      const pairs = jsonPairs(JSON.parse(fs.readFileSync(packedFile(file), 'utf8')), JSON.parse(fs.readFileSync(path.join(override.dir, file), 'utf8')));
      for (const { keys, before, value } of pairs) {
        if (!CJK.test(before)) continue;
        if (value === before) { original++; continue; }
        translated++;
        if (!readable(value)) continue;
        // The code looks this text up: changing only the data would break it.
        if (logic.has(before)) { kept++; continue; }
        rows.push({ file, keys, value });
      }
    } catch (error) { failures.push({ file, error }); }
  }
  if (!rows.length || (translated + original && translated < original)) return null;
  const language = languageOf(rows.map(row => row.value));
  // A locale file only app.asar has, which the shipped scripts ask for by name.
  const code = scripts.map(file => fs.readFileSync(path.join(override.dir, file), 'utf8'));
  const present = new Set(override.files);
  for (const full of override.packed) {
    if (!full.startsWith(override.prefix) || !LOCALE_FILE.test(full)) continue;
    const file = full.slice(override.prefix.length);
    if (!code.some(source => source.includes('/' + path.posix.basename(file)))) continue;
    // Present when a translation created it: the lines read above are not repeated.
    const known = new Set(rows.filter(row => row.file === file).map(row => JSON.stringify(row.keys)));
    try {
      const shown = present.has(file) ? path.join(override.dir, file) : packedFile(file);
      for (const { keys, value } of jsonPairs(JSON.parse(fs.readFileSync(shown, 'utf8')), JSON.parse(fs.readFileSync(shown, 'utf8'))))
        if (readable(value) && !known.has(JSON.stringify(keys))) rows.push({ file, keys, value });
    } catch (error) { failures.push({ file, error }); }
  }
  return { rows, kept, language, failures };
}

/**
 * Builds the new content of every file with translations; writes nothing.
 * `changes`: [{ row, text }]. Returns { files: [{ file, content, exists }], count, skipped, failures }.
 */
function plan(override, sourceDir, changes) {
  const byFile = new Map();
  for (const change of changes) {
    if (!byFile.has(change.row.file)) byFile.set(change.row.file, []);
    byFile.get(change.row.file).push(change);
  }
  const assets = WebBundle.assetTokensFrom([...override.packed]);
  const files = [], failures = [], skipped = [];
  let count = 0;
  for (const [file, list] of byFile) {
    const shown = path.join(override.dir, file);
    const exists = fs.existsSync(shown);
    const packed = path.join(sourceDir, override.prefix + file);
    const source = fs.readFileSync(exists ? shown : packed, 'utf8');
    if (SCRIPT.test(file)) {
      if (list.some(change => change.row.sha !== WebBundle.sha256(source))) { failures.push({ file, error: 'TRANSLATION_SOURCE_ALREADY_MODIFIED' }); continue; }
      const places = new Map(scriptTexts(fs.readFileSync(packed, 'utf8'), source, assets).texts.map(text => [text.index, text.at]));
      const result = WebBundle.rewriteAt(source, list.map(change => ({ id: change.row.index, at: places.get(change.row.index), text: change.text })));
      if (!result.success) { failures.push({ file, error: result.error }); continue; }
      for (const item of result.skipped) skipped.push({ file, index: item.id, reason: item.reason });
      files.push({ file, content: result.source, exists });
      count += result.count;
      continue;
    }
    const data = JSON.parse(source);
    for (const { row, text } of list) {
      const holder = row.keys.slice(0, -1).reduce((value, key) => value?.[key], data);
      const last = row.keys[row.keys.length - 1];
      if (holder?.[last] !== row.value) { failures.push({ file, error: 'TRANSLATION_SOURCE_ALREADY_MODIFIED' }); break; }
      holder[last] = text;
      count++;
    }
    files.push({ file, content: JSON.stringify(data, null, /^\s*[[{]\s*\n( +|\t)/.exec(source)?.[1]), exists });
  }
  return { files, count, skipped, failures };
}

module.exports = { find, read, plan, pairOccurrences, slash };
