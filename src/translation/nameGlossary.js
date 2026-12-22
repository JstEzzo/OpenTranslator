'use strict';
// Audit 2026-12-14: a character, item or place name came out with a different
// translation in each line that mentions it ("Yuu", "You", "Yu"). Names the
// adapters mark (category ending in .name or .nickname, map names) are now
// translated first, on their own, and their translations go to the rest of
// the job as glossary terms: every line that mentions a name gets the same
// spelling. Skill and state names are left out: they are often common words.
const { normalizeEntries } = require('./glossaryTerms');

const NAME_CATEGORY = /(^|\.)(name|nickname)$/i;
const EXCLUDED_CATEGORY = /^(skills?|states?|system|commonevents?|troops?|tilesets?|animations?)\./i;
const MAX_NAMES = 500;

const textOf = row => String(row.clean ?? row.original ?? '').trim();

function nameShaped(text) {
  return text.length >= 2 && text.length <= 24 && !/[\r\n\\⟦⟧<>{}[\]]/.test(text) && /\p{L}/u.test(text) && !/^\p{N}+$/u.test(text);
}

// Name rows whose text appears inside at least one other row: only those make
// a difference as glossary terms.
function candidates(rows, glossary = []) {
  const taken = new Set(normalizeEntries(glossary).map(entry => entry.key));
  const names = new Map();
  for (const row of rows) {
    if (typeof row?.category !== 'string' || !NAME_CATEGORY.test(row.category) || EXCLUDED_CATEGORY.test(row.category)) continue;
    const text = textOf(row);
    if (!nameShaped(text) || taken.has(text.toLowerCase()) || names.has(text.toLowerCase())) continue;
    names.set(text.toLowerCase(), row);
  }
  if (!names.size) return [];
  const others = rows.filter(row => !names.has(textOf(row).toLowerCase())).map(row => textOf(row).toLowerCase()).join('\n');
  return [...names.entries()].filter(([key]) => others.includes(key)).slice(0, MAX_NAMES).map(([, row]) => row);
}

// Glossary entries from the translated names; a name that came back unchanged
// or empty adds nothing.
function entries(names, translated) {
  const out = [];
  for (const row of names) {
    const value = translated?.get?.(row.id);
    const text = textOf(row);
    if (typeof value !== 'string' || !value.trim() || value.trim() === text || /[\r\n⟦⟧]/.test(value)) continue;
    out.push({ term: text, translation: value.trim() });
  }
  return out;
}

module.exports = { candidates, entries, nameShaped };
