"use strict";

// These corrections require both a known English source and its observed bad output.
const portugueseLabels = new Map([
  ['owned', new Map([['de propriedade', 'Em posse'], ['owned', 'Em posse']])],
  ['not owned', new Map([['não é de propriedade', 'Não possui'], ['not owned', 'Não possui']])]
]);
const sentenceSegmenter = new Intl.Segmenter(undefined, { granularity: 'sentence' });

// A leading full-width symbol (※ notes, ＃ ％ ＊ ...) that a translator turns into
// its ASCII lookalike changes what the name means to plugins and to the
// extractor, which reads ASCII markers (% # * ...) as plugin prefixes. Keep the
// original symbol. Any target language.
const LEADING_LOOKALIKES = new Map([
  ['\u203B', /^\*+/], ['\uFF0A', /^\*/], ['\uFF03', /^#/], ['\uFF05', /^%/], ['\uFF01', /^!/],
  ['\uFF20', /^@/], ['\uFF06', /^&/], ['\uFF0B', /^\+/], ['\uFF1D', /^=/], ['\uFF5E', /^~/]
]);
function keepLeadingSymbol(original, translated) {
  const symbol = String(original).trimStart()[0];
  const ascii = LEADING_LOOKALIKES.get(symbol);
  if (!ascii) return restoreLeadingMarker(original, translated);
  const lead = translated.match(/^\s*/)[0], rest = translated.slice(lead.length);
  return ascii.test(rest) ? lead + symbol + rest.replace(ascii, '') : translated;
}

// Audit 2026-12-29: services give "\uFF3BMira\uFF3D" back as "[Mira]". Where the
// engine reads brackets as commands (TyranoScript, Kirikiri), the name became
// an unknown command. Groups the original does not have in ASCII go back wide.
const WIDE_BRACKETS = [
  ['\uFF3B', '\uFF3D', /\[([^[\]\n]*)\]/g], ['\uFF5B', '\uFF5D', /\{([^{}\n]*)\}/g], ['\uFF1C', '\uFF1E', /<([^<>\n]*)>/g]
];
function keepWideBrackets(original, translated) {
  for (const [open, close, group] of WIDE_BRACKETS) {
    const count = text => text.split(open).length - 1;
    let missing = count(original) - count(translated);
    if (missing <= 0) continue;
    const own = original.match(group) || [];
    translated = translated.replace(group, (whole, inside) => {
      const at = own.indexOf(whole);
      if (at >= 0) { own.splice(at, 1); return whole; }
      return missing-- > 0 ? open + inside + close : whole;
    });
  }
  return translated;
}

// Audit 2026-12-21: an answer that only lost the leading ASCII marker
// ("%name", "#speed") was thrown away whole. The marker is put back when its
// place is certain: it opens the original and occurs nowhere else, or it wraps
// the whole original ("*sigh*"). Anything else still fails the check.
const LEADING_MARKER = /^\s*([%#$!*@&^~=+|]+)(?=[^\s%#$!*@&^~=+|])/;
function leadingMarker(original) { return String(original).match(LEADING_MARKER)?.[1] || null; }
// "%1" is a value the game fills in and "+10" a number: the translation may
// move them inside the sentence, as long as they are kept.
function movedValue(original, translated) {
  const value = String(original).match(/^\s*([%+]\d+)(?!\d)/)?.[1];
  return Boolean(value) && new RegExp('\\' + value + '(?!\\d)').test(String(translated));
}
function restoreLeadingMarker(original, translated) {
  const marker = leadingMarker(original);
  if (!marker || !translated.trim() || /^\s*[%+]\d/.test(original)) return translated;
  const lead = translated.match(/^\s*/)[0], rest = translated.slice(lead.length);
  if (rest.startsWith(marker)) return translated;
  const wide = rest.slice(0, marker.length);
  if (wide.normalize('NFKC') === marker) return lead + marker + rest.slice(marker.length);
  const body = String(original).trim().slice(marker.length);
  const symbols = new Set(marker);
  const has = text => [...text].some(char => symbols.has(char));
  if (!has(body)) return has(rest) ? translated : lead + marker + rest;
  if (!body.endsWith(marker) || has(body.slice(0, -marker.length))) return translated;
  const text = rest.trimEnd(), tail = rest.slice(text.length);
  if (!has(text)) return lead + marker + text + marker + tail;
  return text.endsWith(marker) && !has(text.slice(0, -marker.length)) ? lead + marker + rest : translated;
}

// Audit 2026-12-14: game codes (\C[2], \I[5], \{, %2) in text that no code
// protector covered (plugin parameters) were dropped or moved by the
// translator ("\c[14][%2]" came back with "_____" and words added). A
// translation must keep every code of the original, and a text with no letters
// outside its codes has nothing to translate.
const GAME_CODE = /\\[A-Za-z]+\[[^\]\n]*\]|\\[{}|.!<>^$]|%\d+|⟦[^⟧]*⟧/g;
const gameCodes = text => (String(text).match(GAME_CODE) || []).map(code => code.toLowerCase());
function lettersOutsideCodes(text) { return /\p{L}/u.test(String(text).replace(GAME_CODE, ' ')); }
function missingGameCode(original, translated) {
  const left = new Map();
  for (const code of gameCodes(translated)) left.set(code, (left.get(code) || 0) + 1);
  for (const code of gameCodes(original)) {
    if (!left.get(code)) return true;
    left.set(code, left.get(code) - 1);
  }
  return false;
}

function normalize(original, translated, targetLanguage) {
  if (typeof original === 'string' && typeof translated === 'string' && original.trim() &&
      gameCodes(original).length && !lettersOutsideCodes(original)) return original;
  if (typeof original === 'string' && typeof translated === 'string') translated = keepWideBrackets(original, keepLeadingSymbol(original, translated));
  if (!/^pt(?:[-_][a-z]{2})?$/i.test(targetLanguage || '') ||
      typeof original !== 'string' || typeof translated !== 'string') return translated;

  const source = original.trim().normalize('NFKC').toLowerCase();
  const value = translated.trim().normalize('NFKC').toLowerCase().replace(/\.$/, '');
  const label = portugueseLabels.get(source)?.get(value);
  if (label) return translated.replace(translated.trim(), label);

  let corrected = translated;
  if (/(^|\\n|[^\p{L}])o-okay\b/iu.test(source)) {
    corrected = corrected.replace(/(^|\\n|[^\p{L}])o-tudo bem\b/giu, '$1T-tudo bem');
  }
  if (/\bhuh\b/i.test(source)) {
    corrected = corrected.replace(/(^|\\n|\n)([\s.…]*)(Huh)\b/gi, '$1$2Hã');
    corrected = corrected.replace(/, huh\b/gi, ', né');
  }
  if (/^nn+[.!?…\s♡]*$/u.test(source)) {
    corrected = corrected.replace(/^(\s*)Não(?=[.!?…\s♡]*$)/i, '$1Hum');
  }
  return corrected;
}

function words(text) {
  return String(text || '').normalize('NFKC').toLowerCase()
    .replace(/⟦OT_[^⟧]+⟧|\{[^{}]*\}|\[[^\[\]]*\]/gu, ' ')
    .match(/\p{L}[\p{L}\p{M}\p{N}'’-]*/gu) || [];
}
function repetitions(tokens, width) {
  const runs = []; let maximum = 1;
  for (let i = 0; i + width <= tokens.length; i++) {
    const same = i >= width && tokens.slice(i, i + width).join(' ') === tokens.slice(i - width, i).join(' ');
    runs[i] = same ? (runs[i - width] || 1) + 1 : 1;
    maximum = Math.max(maximum, runs[i]);
  }
  return maximum;
}
function closeEcho(a, b) {
  if (a === b) return true;
  if (a.length >= 3 && b === a.slice(1)) return true;
  if (b.length >= 3 && a === b.slice(1)) return true;
  if (Math.max(a.length, b.length) > 64) return false;
  if (Math.min(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 2) return false;
  let previous = Array.from({length:b.length + 1}, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) current[j] = Math.min(current[j-1]+1, previous[j]+1, previous[j-1]+(a[i-1]===b[j-1]?0:1));
    previous = current;
  }
  return previous[b.length] <= Math.min(2, Math.floor(Math.max(a.length,b.length)/4));
}

function sentenceKeys(text) {
  return Array.from(sentenceSegmenter.segment(text), (part, index) => {
    const key = words(part.segment).join(' ');
    // A CJK character carries about a word, so 4 of them already make a
    // sentence (お願い、やめて！ repeated twice is two real sentences).
    const letters = key.replace(/[^\p{L}]/gu, '').length;
    const meaningful = letters >= 12 || key.split(' ').length >= 3 || (CJK.test(key) && letters >= 4);
    return meaningful ? key : `#${index}`;
  });
}

// Sentence ends in Chinese and Japanese text.
const CJK = /[぀-ヿ㐀-鿿]/u;
const CJK_SENTENCE_END = /(?:[。！？]|[!?](?=[!?…]*[぀-ヿ㐀-鿿「『]))[。！？!?…]*[」』）】]*\s*/gu;

function cjkSentenceCount(text) {
  if (!CJK.test(text)) return 1;
  return text.split(CJK_SENTENCE_END).filter(part => /[\p{L}\p{N}]/u.test(part)).length;
}

// A model that drops whole sentences produces fewer sentences and less text than
// the source. Both must hold: terse but complete output, or a sentence whose end
// mark was lost, keeps enough letters to pass; a short output that also lost its
// end marks is sent to the recovery pass rather than approved.
function missingSentence(original, translated) {
  const expected = cjkSentenceCount(original);
  if (expected < 2 || CJK.test(translated)) return false;
  const found = translated.split(/[.!?…。！？]+["'”’)\]]*(?:\s+|$)/u).filter(part => /[\p{L}\p{N}]/u.test(part)).length;
  const sourceLetters = original.replace(/[^\p{L}\p{N}]/gu, '').length;
  const targetLetters = translated.replace(/[^\p{L}\p{N}]/gu, '').length;
  return found < expected && targetLetters < sourceLetters * 2;
}

function inspect(original, translated, targetLanguage) {
  const issues = [];
  if (typeof original !== 'string' || typeof translated !== 'string') return { valid:false, issues:['INVALID_TRANSLATION_TYPE'] };
  if (original === translated) return {valid:true, issues};
  if (original.trim() && !translated.trim()) issues.push('EMPTY_TRANSLATION');
  if (translated.trim() && missingGameCode(original, translated)) issues.push('MISSING_GAME_CODE');
  if (translated.includes('\uFFFD') && !original.includes('\uFFFD')) issues.push('INVALID_OUTPUT_CHARACTER');
  if ((translated.includes('<unk>') && !original.includes('<unk>')) || (translated.includes('⁇') && !original.includes('⁇'))) issues.push('UNKNOWN_MODEL_TOKEN');
  const modelTag = />>\s*(?:pob|por|pt(?:[_-]br)?)\s*<</gi;
  if ((translated.match(modelTag) || []).length > (original.match(modelTag) || []).length) issues.push('MODEL_CONTROL_TOKEN');
  const source = words(original), target = words(translated);
  const escapedBreaks = text => (text.match(/(?<!\\)\\n/g) || []).length;
  if (escapedBreaks(translated) < escapedBreaks(original)) issues.push('MISSING_ESCAPED_LINE_BREAK');
  // Audit 2026-12-13: a leading marker symbol ("%target", "#speed", "$self")
  // is read by plugins (SelfVariable decides a variable's kind from it).
  // A translation that drops it broke a game ("EventId(0) is invalid").
  const marker = leadingMarker(original);
  if (marker && !String(translated).trimStart().startsWith(marker) && !movedValue(original, translated)) issues.push('LOST_LEADING_MARKER');
  let allowed = Math.max(...[1,2,3,4].map(width => repetitions(source,width)));
  for (const token of source) {
    const characters = Array.from(token);
    for (let width = 1; width <= Math.min(4, characters.length / 2); width++) {
      const count = repetitions(characters, width);
      if (count * width === characters.length) allowed = Math.max(allowed, count);
    }
  }
  if (/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/u.test(original)) {
    const characters = Array.from(original.replace(/[^\p{L}\p{M}]/gu, ''));
    allowed = Math.max(allowed, ...[1,2,3,4].map(width => repetitions(characters,width)));
    // Doubled onomatopoeia (ドキドキ, ザワザワ) is usually written three times
    // in Portuguese ("tum tum tum"): one more repetition is not a loop.
    if (allowed >= 2) allowed += 1;
  }
  if (allowed === 1 && /^pt(?:[-_][a-z]{2})?$/i.test(targetLanguage || '')) {
    const duplicatePronoun = /(?<![\p{L}\p{M}])(eu|ele|ela|eles|elas|nós|você|vocês)\s+\1(?![\p{L}\p{M}])/iu;
    if (duplicatePronoun.test(translated)) issues.push('REPEATED_PORTUGUESE_PRONOUN');
  }
  for (let width = 1; width <= 4; width++) {
    const count = repetitions(target,width);
    const completeEcho = width > 1 && target.length >= width*2 && target.length % width === 0 && count*width === target.length;
    if (count > allowed && (count >= 3 || completeEcho)) { issues.push('REPEATED_TRANSLATION'); break; }
  }
  if (source.length === 1 && allowed === 1 && target.length >= 2 && target.every(token => closeEcho(target[0],token))) issues.push('REPEATED_SHORT_LABEL');
  if (missingSentence(original, translated)) issues.push('MISSING_SENTENCE');
  const targetSentences = sentenceKeys(translated);
  if (targetSentences.length > 1 &&
      repetitions(targetSentences, 1) > repetitions(sentenceKeys(original), 1)) {
    issues.push('REPEATED_SENTENCE');
  }
  return { valid:issues.length===0, issues:[...new Set(issues)] };
}
module.exports = {inspect, normalize};
