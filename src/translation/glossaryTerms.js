'use strict';
/**
 * Audit 2026-12-06 (A-18): one rule for inline glossary terms.
 *
 * - Every occurrence is replaced, in one pass, so a replacement is never
 *   matched again by another term.
 * - Overlapping terms: the longest term wins; for equal length, the entry
 *   listed first wins.
 * - Matching ignores case. In text with spaces a term must stand alone
 *   ("cat" never matches inside "category"); a term written in a script
 *   without spaces (Japanese, Chinese, Thai) matches anywhere.
 * - Protected markers such as ⟦OT_VAR_0⟧ are never touched.
 */
const crypto = require('crypto');

const MARKER = /⟦[^⟧]*⟧/g;
const UNSPACED = /[぀-ヿ㐀-鿿豈-﫿฀-๿ｦ-ﾟ]/;
const WORD = /[\p{L}\p{N}_]/u;

function normalizeEntries(glossary) {
  let list = glossary;
  if (!Array.isArray(list)) {
    list = list && typeof list === 'object'
      ? Object.entries(list).map(([term, translation]) => ({ term, translation }))
      : [];
  }
  const seen = new Set();
  const entries = [];
  list.forEach((entry, order) => {
    if (!entry || typeof entry.term !== 'string' || typeof entry.translation !== 'string') return;
    const term = entry.term.trim();
    if (!term || !entry.translation.trim()) return;
    const key = term.toLowerCase();
    if (seen.has(key)) return; // first definition wins
    seen.add(key);
    entries.push({ term, key, translation: entry.translation, order, unspaced: UNSPACED.test(term) });
  });
  return entries.sort((a, b) => b.term.length - a.term.length || a.order - b.order);
}

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function replaceInPlain(text, entries, hits) {
  if (!text || !entries.length) return text;
  const pattern = new RegExp(entries.map(entry => escapeRegExp(entry.term)).join('|'), 'giu');
  const byKey = new Map(entries.map(entry => [entry.key, entry]));
  return text.replace(pattern, (match, offset) => {
    const entry = byKey.get(match.toLowerCase());
    if (!entry) return match;
    if (!entry.unspaced) {
      const before = offset > 0 ? text[offset - 1] : '';
      const after = text[offset + match.length] || '';
      if ((before && WORD.test(before)) || (after && WORD.test(after))) return match;
    }
    hits.push(entry.term);
    return entry.translation;
  });
}

/** Returns { text, hits } where hits lists every term replaced, in order. */
function applyGlossaryTerms(text, glossary) {
  const entries = Array.isArray(glossary) && glossary.every(entry => entry && entry.key)
    ? glossary : normalizeEntries(glossary);
  const hits = [];
  if (typeof text !== 'string' || !entries.length) return { text, hits };
  let out = '';
  let last = 0;
  for (const marker of text.matchAll(MARKER)) {
    out += replaceInPlain(text.slice(last, marker.index), entries, hits) + marker[0];
    last = marker.index + marker[0].length;
  }
  out += replaceInPlain(text.slice(last), entries, hits);
  return { text: out, hits };
}

/** Stable identity of a glossary's content, for cache and memory scoping. */
function glossaryFingerprint(glossary) {
  const entries = normalizeEntries(glossary);
  if (!entries.length) return null;
  const canonical = entries.map(entry => [entry.key, entry.translation]).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  return crypto.createHash('sha256').update(JSON.stringify(canonical)).digest('hex').slice(0, 16);
}

module.exports = { applyGlossaryTerms, glossaryFingerprint, normalizeEntries };
