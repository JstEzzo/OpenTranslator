'use strict';
// A Flash movie (.swf), alone or at the end of its player's executable (a
// "projector": player + movie + 0xFA123456 + size of the movie). Tags are
// replaced whole; every other byte of the movie and of the player stays.
const zlib = require('zlib');
const PROJECTOR = 0xFA123456;
const MAX_MOVIE = 1024 * 1024 * 1024;

// Where the movie is inside a file, or null. `read(at, size)` -> Buffer.
function locateMovie(size, read) {
  const isMovie = at => /^[CFZ]WS$/.test(read(at, 3).toString('latin1'));
  if (size > 8 && isMovie(0)) return { start: 0, end: size, projector: false };
  if (size < 32) return null;
  const tail = read(size - 8, 8);
  if (tail.readUInt32LE(0) !== PROJECTOR) return null;
  const length = tail.readUInt32LE(4), start = size - 8 - length;
  return length > 20 && start > 0 && isMovie(start) ? { start, end: size - 8, projector: true } : null;
}

function readMovie(bytes) {
  const place = locateMovie(bytes.length, (at, size) => bytes.subarray(at, at + size));
  if (!place) throw new Error('FLASH_MOVIE_NOT_FOUND');
  const movie = bytes.subarray(place.start, place.end), kind = String.fromCharCode(movie[0]);
  if (kind === 'Z') throw new Error('FLASH_LZMA_NOT_SUPPORTED');
  const length = movie.readUInt32LE(4);
  const body = kind === 'C' ? zlib.inflateSync(movie.subarray(8), { maxOutputLength: MAX_MOVIE }) : movie.subarray(8);
  if (body.length !== length - 8) throw new Error('FLASH_SIZE_MISMATCH');
  const first = ((5 + 4 * (body[0] >> 3) + 7) >> 3) + 4, tags = [];
  for (let at = first; at < body.length;) {
    const start = at, header = body.readUInt16LE(at);
    at += 2;
    let size = header & 63;
    if (size === 63) { size = body.readUInt32LE(at); at += 4; }
    if (at + size > body.length) throw new Error('FLASH_TAG_TRUNCATED');
    tags.push({ type: header >> 6, start, at, end: at + size });
    at += size;
    if (header >> 6 === 0) break;
  }
  // `changes`: Map(tag -> its new content).
  const rebuild = changes => {
    const parts = [];
    let from = 0;
    for (const tag of tags) {
      if (!changes.has(tag)) continue;
      const content = changes.get(tag), header = Buffer.alloc(6);
      header.writeUInt16LE((tag.type << 6) | 63, 0);
      header.writeUInt32LE(content.length, 2);
      parts.push(body.subarray(from, tag.start), header, content);
      from = tag.end;
    }
    parts.push(body.subarray(from));
    const next = Buffer.concat(parts), head = Buffer.from(movie.subarray(0, 8));
    head.writeUInt32LE(next.length + 8, 4);
    const packed = Buffer.concat([head, kind === 'C' ? zlib.deflateSync(next, { level: 6 }) : next]);
    if (!place.projector) return packed;
    const tail = Buffer.alloc(8);
    tail.writeUInt32LE(PROJECTOR, 0);
    tail.writeUInt32LE(packed.length, 4);
    return Buffer.concat([bytes.subarray(0, place.start), packed, tail]);
  };
  return { body, tags, version: movie[3], projector: place.projector, rebuild };
}

const text = (body, at, end) => { let stop = at; while (stop < end && body[stop]) stop++; return { value: body.toString('utf8', at, stop), at, end: stop }; };

// Names the code reaches by text: frame labels, placed instances, linked classes.
function movieNames(movie) {
  const { body } = movie, names = new Set();
  const matrix = at => { // -> first byte after a MATRIX record
    let bit = at * 8;
    const bits = count => { let value = 0; for (; count > 0; count--, bit++) value = value * 2 + ((body[bit >> 3] >> (7 - (bit & 7))) & 1); return value; };
    for (let part = 0; part < 2; part++) if (bits(1)) bits(2 * bits(5));
    bits(2 * bits(5));
    return (bit + 7) >> 3;
  };
  const color = at => {
    const flags = body[at] >> 6, size = (body[at] >> 2) & 15;
    return at + ((6 + size * 4 * ((flags & 1) + (flags >> 1)) + 7) >> 3);
  };
  const walk = (type, at, end) => {
    if (type === 43) names.add(text(body, at, end).value);
    else if (type === 26 || type === 70) {
      const flags = body[at], more = type === 70 ? body[at + 1] : 0;
      if (!(flags & 0x20)) return;
      let p = at + (type === 70 ? 4 : 3);
      if (more & 0x08 || (more & 0x10 && flags & 0x02)) p = text(body, p, end).end + 1;
      if (flags & 0x02) p += 2;
      if (flags & 0x04) p = matrix(p);
      if (flags & 0x08) p = color(p);
      if (flags & 0x10) p += 2;
      names.add(text(body, p, end).value);
    } else if (type === 76 || type === 56) {
      for (let left = body.readUInt16LE(at), p = at + 2; left > 0; left--) { const name = text(body, p + 2, end); names.add(name.value); p = name.end + 1; }
    } else if (type === 39) {
      for (let p = at + 4; p < end;) {
        const header = body.readUInt16LE(p);
        p += 2;
        let size = header & 63;
        if (size === 63) { size = body.readUInt32LE(p); p += 4; }
        walk(header >> 6, p, p + size);
        p += size;
      }
    }
  };
  for (const tag of movie.tags) walk(tag.type, tag.at, tag.end);
  return names;
}

// A text field drawn on the stage (DefineEditText): where its first text is.
function editText(body, tag) {
  let p = tag.at + 2;
  p += (5 + 4 * (body[p] >> 3) + 7) >> 3;
  const a = body[p], b = body[p + 1];
  p += 2;
  if (!(a & 0x80)) return null;
  if (a & 0x01) p += 2;
  if (b & 0x80) p = text(body, p, tag.end).end + 1;
  if (a & 0x01 || b & 0x80) p += 2;
  if (a & 0x04) p += 4;
  if (a & 0x02) p += 2;
  if (b & 0x20) p += 9;
  const variable = text(body, p, tag.end), value = text(body, variable.end + 1, tag.end);
  return { ...value, html: Boolean(b & 0x02), embedded: Boolean(b & 0x01) };
}

module.exports = { locateMovie, readMovie, movieNames, editText };
