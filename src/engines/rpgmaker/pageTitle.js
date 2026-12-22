'use strict';
// Audit 2026-12-15: the window title of an MV/MZ game comes from index.html's
// <title> until the game boots and sets it from System.json's gameTitle. The
// game title was translated, the <title> was not: the window showed the
// source-language title while loading. It follows the translated game title
// when it holds the same text as the original one (index.html is in the
// translation backup).
const fs = require('fs');
const path = require('path');

const SOURCE_SCRIPT = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/;
const unescapeHtml = value => String(value).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
const escapeHtml = value => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function indexFile(gameDir) {
  for (const file of [path.join(gameDir, 'www', 'index.html'), path.join(gameDir, 'index.html')]) {
    if (fs.existsSync(file)) return file;
  }
  return null;
}

// Returns the file it changed, or null.
function update(gameDir, texts, translations) {
  const title = (texts || []).find(text => /(^|[\\/])System\.json$/i.test(String(text.file || '')) &&
    Array.isArray(text.keys) && text.keys.length === 1 && text.keys[0] === 'gameTitle');
  const translated = title && translations.get(title.id);
  if (typeof translated !== 'string' || !translated.trim() || translated === title.original) return null;
  const file = indexFile(gameDir);
  if (!file) return null;
  const source = fs.readFileSync(file, 'utf8');
  const match = /<title>([^<]*)<\/title>/i.exec(source);
  const current = unescapeHtml(match ? match[1] : '').trim();
  // The same text as the original game title, or a title still in a CJK
  // script (a longer subtitle, or the title in another source language):
  // the game itself shows the game title once it boots.
  if (!match || (current !== String(title.original).trim() && !SOURCE_SCRIPT.test(current))) return null;
  const output = source.slice(0, match.index) + '<title>' + escapeHtml(translated.trim()) + '</title>' + source.slice(match.index + match[0].length);
  fs.writeFileSync(file, output, 'utf8');
  return file;
}

module.exports = { update };
