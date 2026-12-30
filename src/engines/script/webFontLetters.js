'use strict';
// Games that run in a browser window (TyranoScript) bring their own font. Many
// Japanese ones list "ã" or "é" with an empty drawing, so the browser shows a
// blank instead of trying another font. A second @font-face of the same family,
// only for those letters, takes them from a Windows font; the rest stays.
const path = require('path');
const zlib = require('zlib');

const MARK = '/* OpenTranslator: letters this font does not draw */';
const LETTERS = Array.from({ length: 0x17f - 0xc0 + 1 }, (_, index) => 0xc0 + index).filter(code => /\p{L}/u.test(String.fromCodePoint(code)));

function tables(bytes) {
  const kind = bytes.toString('latin1', 0, 4), found = {};
  if (kind === 'wOFF') {
    for (let i = 0, at = 44; i < bytes.readUInt16BE(12); i++, at += 20) {
      const start = bytes.readUInt32BE(at + 4), packed = bytes.readUInt32BE(at + 8), size = bytes.readUInt32BE(at + 12);
      const data = bytes.subarray(start, start + packed);
      found[bytes.toString('latin1', at, at + 4)] = packed < size ? zlib.inflateSync(data) : data;
    }
  } else if (kind === '\0\x01\0\0' || kind === 'true' || kind === 'OTTO') {
    for (let i = 0, at = 12; i < bytes.readUInt16BE(4); i++, at += 16) {
      const start = bytes.readUInt32BE(at + 8);
      found[bytes.toString('latin1', at, at + 4)] = bytes.subarray(start, start + bytes.readUInt32BE(at + 12));
    }
  } else return null;
  return found;
}

function glyphOf(cmap, at, code) {
  const count = cmap.readUInt16BE(at + 6) / 2;
  for (let i = 0; i < count; i++) {
    if (cmap.readUInt16BE(at + 14 + i * 2) < code) continue;
    const start = cmap.readUInt16BE(at + 16 + count * 2 + i * 2);
    if (start > code) return 0;
    const delta = cmap.readUInt16BE(at + 16 + count * 4 + i * 2), place = at + 16 + count * 6 + i * 2, offset = cmap.readUInt16BE(place);
    if (!offset) return (code + delta) & 0xffff;
    const glyph = cmap.readUInt16BE(place + offset + (code - start) * 2);
    return glyph && (glyph + delta) & 0xffff;
  }
  return 0;
}

// The accented letters the font does not draw; null when it cannot be read or
// is not a Latin font at all (no drawn "a").
function missingLetters(bytes) {
  try {
    const { cmap, loca, head } = tables(bytes) || {};
    if (!cmap) return null;
    let map = 0;
    for (let i = 0; i < cmap.readUInt16BE(2); i++) {
      const at = cmap.readUInt32BE(8 + i * 8), platform = cmap.readUInt16BE(4 + i * 8);
      if ((platform === 3 || platform === 0) && cmap.readUInt16BE(at) === 4) map = at;
    }
    if (!map) return null;
    const long = head?.readInt16BE(50);
    const offset = glyph => (long ? loca.readUInt32BE(glyph * 4) : loca.readUInt16BE(glyph * 2));
    const drawn = code => {
      const glyph = glyphOf(cmap, map, code);
      return Boolean(glyph) && (!loca || offset(glyph + 1) > offset(glyph));
    };
    return drawn(0x61) ? LETTERS.filter(code => !drawn(code)) : null;
  } catch (_) { return null; }
}

// The style sheet with the extra faces, or null when the texts need none.
function withLetters(css, cssName, read, texts) {
  if (css.includes(MARK)) return null;
  const used = new Set(texts.join('').normalize('NFC'));
  let added = '';
  for (const [, body] of css.matchAll(/@font-face\s*\{([^}]*)\}/gi)) {
    const field = name => new RegExp('(?:^|;)\\s*' + name + '\\s*:\\s*([^;]+)', 'i').exec(body)?.[1].trim();
    if (!field('font-family') || /unicode-range/i.test(body)) continue;
    let missing = null;
    for (const [, , url] of body.matchAll(/url\(\s*(["']?)([^"')]+)\1\s*\)/gi)) {
      if (/^[a-z]+:/i.test(url)) continue;
      let name = url.replace(/[?#].*$/, '');
      try { name = decodeURI(name); } catch (_) { /* written as it is */ }
      const bytes = read(path.posix.join(path.posix.dirname(cssName), name));
      if (bytes) { missing = missingLetters(bytes); break; }
    }
    if (!missing?.some(code => used.has(String.fromCodePoint(code)))) continue;
    const same = ['font-weight', 'font-style'].filter(field).map(name => `${name}: ${field(name)}; `).join('');
    added += `@font-face { font-family: ${field('font-family')}; src: local("Segoe UI"), local("Arial"); ${same}` +
      `unicode-range: ${missing.map(code => 'U+' + code.toString(16).toUpperCase()).join(', ')}; }\n`;
  }
  return added ? css.replace(/\s*$/, '\n') + MARK + '\n' + added : null;
}

module.exports = { missingLetters, withLetters, MARK };
