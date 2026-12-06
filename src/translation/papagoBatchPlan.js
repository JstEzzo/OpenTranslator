'use strict';

// Do not infer a Latin language, or Chinese versus Japanese, from Han alone.
// Unambiguous kana/Hangul text can share a source-specific request instead
// of repeating automatic language detection for every short label.
function sourceFor(text, source) {
  if (source && source !== 'auto') return source;
  const visible = text.replace(require('../core/codeProtector').markerRegex('g'), '');
  const letters = visible.replace(/[^\p{L}]/gu, '');
  if (/^[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]+$/u.test(letters) &&
      /[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(letters)) return 'ja';
  // Audit 2026-12-06: Japanese with a Latin word ("OK、おはよう") is still
  // Japanese when Japanese script is most of the letters.
  const japanese = (letters.match(/[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/gu) || []).length;
  if (/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(letters) && japanese * 2 > letters.length) return 'ja';
  if (/^[\p{Script=Hangul}]+$/u.test(letters)) return 'ko';
  return 'auto';
}

function hanOnly(text) {
  const visible = text.replace(require('../core/codeProtector').markerRegex('g'), '');
  const letters = visible.replace(/[^\p{L}]/gu, '');
  return letters.length > 0 && /^\p{Script=Han}+$/u.test(letters);
}

module.exports = function plan(entries, source) {
  const groups = new Map();
  const languages = entries.map(entry => sourceFor(entry[0], source));
  // Audit 2026-12-06: kanji-only labels (鍵, 日記) were sent one at a time
  // with language detection, three requests each, which made Papago the
  // slowest part of a job. Among texts that are mostly Japanese and never
  // Korean, they are Japanese too.
  const japanese = languages.filter(language => language === 'ja').length;
  const known = languages.filter(language => language !== 'auto').length;
  const other = entries.filter((entry, index) => languages[index] === 'auto' && !hanOnly(entry[0])).length;
  const japaneseTexts = (!source || source === 'auto') && japanese >= 2 && japanese === known && japanese > other;
  for (const [index, entry] of entries.entries()) {
    const language = japaneseTexts && languages[index] === 'auto' && hanOnly(entry[0]) ? 'ja' : languages[index];
    if (!groups.has(language)) groups.set(language, []);
    groups.get(language).push(entry);
  }
  const batches = [];
  for (const [language, rows] of groups) {
    let batch, characters = 0;
    for (const entry of rows) {
      const length = [...entry[0]].length;
      if (!batch || batch.length >= (language === 'auto' ? 1 : 5) || characters + length + 5 > 1500) {
        batch = []; batch.source = language; batches.push(batch); characters = 0;
      }
      batch.push(entry); characters += length + 5;
    }
  }
  return batches;
};
