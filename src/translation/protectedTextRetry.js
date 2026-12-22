'use strict';

const CodeProtector = require('../core/quality/codeProtector');
const QA = require('../core/quality/qaEngine');
const Placeholders = require('../core/quality/placeholderIntegrityValidator');

async function retryProtectedText(row, translate) {
  const tokens = row.tokens || [];
  if (!tokens.length || typeof row.protectedText !== 'string') return null;
  const protector = new CodeProtector();
  const source = row.clean || row.original;
  if (protector.restore(row.protectedText, tokens).restoredText !== source) return null;
  const pieces = row.protectedText.split(/(⟦OT_[A-Z0-9_]+_\d+⟧)/u);
  const rawTokens = new Map(tokens.map(token => [token.token, token.raw]));
  const parts = [];
  for (let index = 0; index < pieces.length; index++) {
    const piece = pieces[index];
    if (rawTokens.has(piece) || !/\p{L}/u.test(piece)) continue;
    parts.push({ id: 'protected-part-' + index, clean: piece.trim(), index,
      leading: piece.slice(0, piece.length - piece.trimStart().length),
      trailing: piece.slice(piece.trimEnd().length) });
  }
  if (!parts.length || parts.length > 8) return null;
  const response = await translate(parts);
  if (response.rateLimited || response.cancelled) return { rateLimited: Boolean(response.rateLimited) };
  if (response.rejectedTranslations?.length) return null;
  for (const part of parts) {
    const value = response.get(part.id);
    if (typeof value !== 'string' || !value.trim()) return null;
    pieces[part.index] = part.leading + value.trim() + part.trailing;
  }
  const value = pieces.map(piece => rawTokens.has(piece) ? rawTokens.get(piece) : piece).join('');
  const original = row.original || source;
  if (QA.validate(original, value, { expectedTokens: tokens }).qaStatus === 'fail' ||
      !Placeholders.validate(original, value).valid) return null;
  return { translated: value };
}

module.exports = { retryProtectedText };
