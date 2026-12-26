'use strict';
// Flash games: the text written in the ActionScript 3 code and in the text
// fields of the movie. The code also uses texts as commands (animation names,
// states, lookups), so a text is read only by where the code sends it.
const fs = require('fs');
const path = require('path');
const Swf = require('./swfFile');
const Abc = require('./abcFile');
const { addLetters } = require('./fontLetters');

const MAX_FILE = 1024 * 1024 * 1024;
function movieIn(file) {
  let handle;
  try {
    const { size } = fs.statSync(file);
    if (size > MAX_FILE) return null;
    handle = fs.openSync(file, 'r');
    return Swf.locateMovie(size, (at, length) => { const out = Buffer.alloc(length); fs.readSync(handle, out, 0, length, at); return out; });
  } catch { return null; } finally { if (handle !== undefined) fs.closeSync(handle); }
}
// Movies beside the game's executable or in it, one folder deep.
function locate(gameDir) {
  const found = [];
  const look = (folder, deep) => {
    let entries;
    try { entries = fs.readdirSync(path.join(gameDir, folder), { withFileTypes: true }); } catch { return; }
    for (const entry of entries) {
      const relative = folder ? folder + '/' + entry.name : entry.name;
      if (entry.isDirectory()) { if (deep && !entry.name.startsWith('.')) look(relative, false); }
      else if (entry.isFile() && /\.(?:exe|swf)$/i.test(entry.name) && movieIn(path.join(gameDir, relative))) found.push(relative);
    }
  };
  look('', true);
  return found.sort();
}

const LOOKUP = /^(?:gotoAnd|getChildByName|getDefinition|hasDefinition|hasOwnProperty|indexOf|lastIndexOf|search|split|replace|match|addEventListener|removeEventListener|dispatchEvent|getLocal|getStyle|setStyle|parseCSS|URLRequest|navigateToURL|RegExp|call|addCallback|attachMovie|attachSound|charAt|substr|join)/;
const DEBUG = /^(?:trace|log|Error|\w+Error)$/;
const isSentence = value => /\p{L}{2,}[,.!?:;'"\u2026\u201d\u2019)-]*\s+["'(\u201c\u2018*-]*\p{L}/u.test(value) || /\p{L}\s\p{L}{2,}/u.test(value);
const isWord = value => /^["'(\u201c*-]*\p{Lu}[\p{L}'\u2019-]*[.!?:\u2026"'\u201d)*]*$/u.test(value) && /\p{L}{2}/u.test(value);
const isCode = value => /[{}=;]|:\/\/|^[\w.$-]+$/.test(value) && !isWord(value) || /^[\w./\\-]+\.(?:swf|xml|png|jpe?g|mp3|txt|json|as|flv|mp4)$/i.test(value);
const slotOf = use => use.kind + ' ' + (use.name || '') + (use.args === undefined ? '' : '#' + use.arg + '/' + use.args);

// The strings of one code block that the player sees: [index].
function shownStrings(code, names, verify) {
  const usable = [];
  for (const [index, uses] of code.uses) {
    const value = code.strings[index];
    if (!value.trim() || !/\p{L}/u.test(value) || !code.exact(index) || code.named.has(index)) continue;
    if (verify) { usable.push({ index, value, uses }); continue; }
    if (names.has(value) || isCode(value)) continue;
    if (uses.some(use => use.kind === 'key' || use.kind === 'compare' || (use.name && LOOKUP.test(use.name)))) continue;
    if (uses.every(use => use.name && DEBUG.test(use.name))) continue;
    usable.push({ index, value, uses });
  }
  if (verify) return usable.map(item => item.index);
  // One word may be a line ("Yes.") or a command ("Left"). It is text only in
  // places where the code mostly puts whole sentences.
  const places = new Map();
  for (const [index, uses] of code.uses) {
    const sentence = isSentence(code.strings[index]);
    for (const slot of new Set(uses.map(slotOf))) {
      const seen = places.get(slot) || { sentences: 0, others: 0 };
      if (sentence) seen.sentences++; else if (/\p{L}/u.test(code.strings[index])) seen.others++;
      places.set(slot, seen);
    }
  }
  const forText = use => {
    if (/^(?:text|htmlText|appendText)$/.test(use.name || '')) return true;
    if (!use.name && use.kind !== 'array') return false;
    const seen = places.get(slotOf(use));
    return seen.sentences >= 3 && seen.sentences >= seen.others * 2;
  };
  return usable.filter(({ value, uses }) => isSentence(value) || (isWord(value) && uses.every(forText))).map(item => item.index);
}

function open(gameDir, options = {}) {
  const files = locate(gameDir), units = [], sources = new Map(), warnings = [];
  const verify = options.verify === true || options.verifyTargetLocale === true;
  if (!files.length) return { units, plan: () => [], code: 'FLASH_MOVIE_NOT_FOUND', error: 'No Flash movie was found in this folder.' };
  for (const relative of files) {
    let movie;
    try { movie = Swf.readMovie(fs.readFileSync(path.join(gameDir, relative))); }
    catch (error) { warnings.push(relative + ': this Flash movie cannot be read (' + error.message + ').'); continue; }
    const blocks = [], names = Swf.movieNames(movie);
    let old = 0;
    movie.tags.forEach((tag, order) => {
      if (tag.type === 12 || tag.type === 59) old++;
      if (tag.type === 82 || tag.type === 72) {
        let at = tag.at;
        if (tag.type === 82) { at += 4; while (movie.body[at++]); }
        let code;
        try { code = Abc.parse(movie.body.subarray(at, tag.end)); }
        catch (error) { warnings.push(relative + ': part of the code cannot be read (' + error.message + ').'); return; }
        blocks.push({ tag, at, code });
        for (const index of shownStrings(code, names, verify)) units.push({ file: relative, key: order + ':' + index, value: code.strings[index], block: blocks.at(-1), index });
      } else if (tag.type === 37) {
        const field = Swf.editText(movie.body, tag);
        if (!field || !/\p{L}{2}/u.test(field.value.replace(/<[^>]*>/g, '')) || (!verify && isCode(field.value.replace(/<[^>]*>/g, '').trim()))) return;
        units.push({ file: relative, key: order + ':field', value: field.value, field, tag });
      }
    });
    if (old && !blocks.length) warnings.push(relative + ': made with ActionScript 1 or 2, which is not read yet.');
    sources.set(relative, movie);
  }
  return { units, warnings, plan(changes) {
    const outputs = [];
    for (const [relative, movie] of sources) {
      const code = new Map(), tags = new Map();
      let written = '';
      for (const [unit, value] of changes) {
        if (unit.file !== relative) continue;
        // The code joins pieces ("You have " + count): their outer spaces stay.
        const text = unit.value.match(/^\s*/)[0] + value.trim() + unit.value.match(/\s*$/)[0];
        written += text;
        if (unit.field) tags.set(unit.tag, Buffer.concat([movie.body.subarray(unit.tag.at, unit.field.at), Buffer.from(text, 'utf8'), movie.body.subarray(unit.field.end, unit.tag.end)]));
        else { if (!code.has(unit.block)) code.set(unit.block, new Map()); code.get(unit.block).set(unit.index, text); }
      }
      for (const [block, strings] of code) tags.set(block.tag, Buffer.concat([movie.body.subarray(block.tag.at, block.at), block.code.rebuild(strings)]));
      if (tags.size) for (const [tag, bytes] of addLetters(movie, written)) tags.set(tag, bytes);
      if (tags.size) outputs.push({ relative, bytes: movie.rebuild(tags) });
    }
    return outputs;
  } };
}

module.exports = { id: 'flash_movie', codes: 'flash', bracketsAreText: true, open, locate };
