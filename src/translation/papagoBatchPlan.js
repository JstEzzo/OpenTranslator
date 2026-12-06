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
  if (/^[\p{Script=Hangul}]+$/u.test(letters)) return 'ko';
  return 'auto';
}

module.exports = function plan(entries, source) {
  const groups = new Map();
  for (const entry of entries) {
    const language = sourceFor(entry[0], source);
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
