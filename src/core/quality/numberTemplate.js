'use strict';
// Audit 2026-12-14: lines that differ only in a number ("You got 5 coins",
// "You got 12 coins") were each sent to the translators. A line's numbers are
// now replaced by slots to make a template; a translation of one line whose
// numbers all appear once in it fills every other line with the same template.
// Numbers inside game codes (\V[12], \C[2], protected tokens) are not touched.
//
// Audit 2026-12-15: lines that differ only in their closing punctuation
// ("Wait." / "Wait!" / "Wait..." / "Wait") were each sent too: 1094 of the
// 32454 different lines of a Ren'Py game. The closing run of . ! … ~ is now a
// slot of the template as well: one line is translated and the others get the
// same words with their own ending. A question mark is part of the words, so
// "Really?" and "Really." stay apart (a question may be worded differently).

const CODE = /⟦[^⟧]*⟧|\\[A-Za-z]+\[[^\]]*\]|\\[A-Za-z{}|.!<>^$]/g;
const NUMBER = /(?<![\p{L}\p{N}_])\d+(?:[.,]\d+)*(?![\p{L}\p{N}_])/gu;
const SLOT = i => `\u0000${i}\u0000`;
const ENDING_SLOT = '\u0000P\u0000';
const ENDING = /[.!…~]+(?=\s*$)/u;
const QUESTION_END = /\?[\s\u0000P]*$/u;

// Splits text into code pieces (kept) and plain pieces (numbers templated).
function pieces(text) {
  const out = [];
  let last = 0;
  for (const match of String(text).matchAll(CODE)) {
    if (match.index > last) out.push({ code: false, text: text.slice(last, match.index) });
    out.push({ code: true, text: match[0] });
    last = match.index + match[0].length;
  }
  if (last < text.length) out.push({ code: false, text: text.slice(last) });
  return out;
}

// The closing punctuation of a text, when its last piece is plain text.
function splitEnding(text) {
  const parts = pieces(text);
  const last = parts[parts.length - 1];
  if (!last || last.code) return { body: text, ending: '' };
  const match = ENDING.exec(last.text);
  if (!match) return { body: text, ending: '' };
  return { body: text.slice(0, text.length - last.text.length + match.index) + last.text.slice(match.index + match[0].length), ending: match[0] };
}

// {key, numbers, ending} for a text with a number or a letter, else null.
function templateOf(text) {
  if (typeof text !== 'string' || !text) return null;
  const { body, ending } = splitEnding(text);
  const numbers = [];
  let letters = false;
  const key = pieces(body).map(piece => {
    if (piece.code) return piece.text;
    if (/\p{L}/u.test(piece.text)) letters = true;
    return piece.text.replace(NUMBER, value => { numbers.push(value); return '\u0000#\u0000'; });
  }).join('') + ENDING_SLOT;
  return numbers.length || letters ? { key, numbers, ending } : null;
}

// Learns the template of a translated line. Each source number must be
// different and appear exactly once in the translation, so slots are certain.
function learn(templates, source, translation) {
  const from = templateOf(source);
  if (!from || typeof translation !== 'string' || !translation.trim()) return false;
  if (new Set(from.numbers).size !== from.numbers.length) return false;
  // "1 moeda" is singular: filling it with 5 would read "5 moeda".
  if (from.numbers.some(value => /^[+-]?[01]$/.test(value))) return false;
  const seen = new Map();
  let shaped = pieces(translation).map(piece => piece.code ? piece.text
    : piece.text.replace(NUMBER, value => {
      const index = from.numbers.indexOf(value);
      if (index < 0) { seen.set('?', true); return value; }
      seen.set(index, (seen.get(index) || 0) + 1);
      return SLOT(index);
    })).join('');
  if (seen.has('?') || from.numbers.some((_, i) => seen.get(i) !== 1)) return false;
  // The translation's own closing punctuation becomes the ending slot. A
  // translation that turned a statement into a question is not a template.
  if (QUESTION_END.test(shaped) !== /\?\s*$/u.test(splitEnding(source).body)) return false;
  shaped = splitEnding(shaped).body + ENDING_SLOT;
  const known = templates.get(from.key);
  // Two lines of one template translated differently: neither is trusted.
  if (known !== undefined && known !== shaped) { templates.set(from.key, null); return false; }
  templates.set(from.key, shaped);
  return true;
}

// The translation of `source` from a learned template, or null.
function fill(templates, source) {
  const from = templateOf(source);
  if (!from) return null;
  const shaped = templates.get(from.key);
  if (typeof shaped !== 'string') return null;
  if (from.numbers.some(value => /^[+-]?[01]$/.test(value))) return null;
  return shaped.replace(/\u0000(\d+)\u0000/g, (_, i) => from.numbers[Number(i)]).replace(ENDING_SLOT, from.ending);
}

module.exports = { templateOf, learn, fill };
