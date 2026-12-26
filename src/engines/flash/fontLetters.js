'use strict';
// A letter missing from an embedded font is drawn as nothing: "não" came out
// as "n o". The missing accented letters are added with the drawing of the
// same letter without its accent.
const u16 = value => { const out = Buffer.alloc(2); out.writeUInt16LE(value); return out; };

function readFont(body, tag) {
  const flags = body[tag.at + 2], nameEnd = tag.at + 5 + body[tag.at + 4], count = body.readUInt16LE(nameEnd), table = nameEnd + 2;
  const wideCodes = Boolean(flags & 0x04) || tag.type === 75, size = flags & 0x08 ? 4 : 2;
  const offset = index => table + (size === 4 ? body.readUInt32LE(table + index * 4) : body.readUInt16LE(table + index * 2));
  const font = { id: body.readUInt16LE(tag.at), flags, nameEnd, count, wideCodes, codes: [], shapes: [] };
  if (!count) return font;
  let at = offset(count);
  for (let index = 0; index < count; index++) {
    font.shapes.push(body.subarray(offset(index), offset(index + 1)));
    font.codes.push(wideCodes ? body.readUInt16LE(at + index * 2) : body[at + index]);
  }
  at += count * (wideCodes ? 2 : 1);
  if (flags & 0x80) {
    font.metrics = body.subarray(at, at + 6); at += 6;
    font.advances = []; font.bounds = [];
    for (let index = 0; index < count; index++, at += 2) font.advances.push(body.subarray(at, at + 2));
    for (let index = 0; index < count; index++) { const length = (5 + 4 * (body[at] >> 3) + 7) >> 3; font.bounds.push(body.subarray(at, at + length)); at += length; }
  }
  font.rest = body.subarray(at, tag.end);
  return font;
}

// Fonts drawn by glyph number (text that cannot change): their order must stay.
function numberedFonts(movie) {
  const { body } = movie, used = new Set();
  for (const tag of movie.tags) {
    if (tag.type !== 11 && tag.type !== 33) continue;
    let p = tag.at + 2;
    p += (5 + 4 * (body[p] >> 3) + 7) >> 3;
    let bit = p * 8;
    const bits = count => { let value = 0; for (; count > 0; count--, bit++) value = value * 2 + ((body[bit >> 3] >> (7 - (bit & 7))) & 1); return value; };
    for (let part = 0; part < 2; part++) if (bits(1)) bits(2 * bits(5));
    bits(2 * bits(5));
    p = (bit + 7) >> 3;
    const width = body[p] + body[p + 1];
    p += 2;
    while (p < tag.end && body[p]) {
      const flags = body[p++];
      if (flags & 0x08) { used.add(body.readUInt16LE(p)); p += 2; }
      if (flags & 0x04) p += tag.type === 33 ? 4 : 3;
      p += (flags & 0x02 ? 2 : 0) + (flags & 0x01 ? 2 : 0) + (flags & 0x08 ? 2 : 0);
      const glyphs = body[p++];
      p += (glyphs * width + 7) >> 3;
    }
  }
  return used;
}

// -> Map(tag -> new content) for the fonts that lack letters of `text`.
function addLetters(movie, text) {
  const { body } = movie, changes = new Map(), fixed = numberedFonts(movie);
  const wanted = [...new Set(text)].map(letter => ({ code: letter.codePointAt(0), base: letter.normalize('NFD').codePointAt(0) })).filter(({ code, base }) => code !== base && code < 0x10000);
  for (const tag of movie.tags) {
    if (tag.type !== 48 && tag.type !== 75) continue;
    const font = readFont(body, tag);
    if (!font.count || !font.wideCodes || fixed.has(font.id)) continue;
    const order = font.codes.map((code, from) => ({ code, from }));
    for (const { code, base } of wanted) if (!font.codes.includes(code) && font.codes.includes(base)) order.push({ code, from: font.codes.indexOf(base) });
    if (order.length === font.count) continue;
    order.sort((a, b) => a.code - b.code);
    const start = (order.length + 1) * 4, offsets = Buffer.alloc(start);
    let at = start;
    order.forEach(({ from }, index) => { offsets.writeUInt32LE(at, index * 4); at += font.shapes[from].length; });
    offsets.writeUInt32LE(at, order.length * 4);
    const pick = list => order.map(({ from }) => list[from]);
    const head = Buffer.from(body.subarray(tag.at, font.nameEnd));
    head[2] |= 0x0c;
    changes.set(tag, Buffer.concat([head, u16(order.length), offsets, ...pick(font.shapes), ...order.map(({ code }) => u16(code)),
      ...(font.metrics ? [font.metrics, ...pick(font.advances), ...pick(font.bounds)] : []), font.rest]));
    // Alignment zones: one record of 10 bytes per letter, in the same order.
    const zones = movie.tags.find(other => other.type === 73 && body.readUInt16LE(other.at) === font.id);
    if (zones && zones.end - zones.at === 3 + font.count * 10) {
      changes.set(zones, Buffer.concat([body.subarray(zones.at, zones.at + 3), ...order.map(({ from }) => body.subarray(zones.at + 3 + from * 10, zones.at + 13 + from * 10))]));
    } else if (zones) changes.delete(tag);
  }
  return changes;
}

module.exports = { addLetters, readFont };
