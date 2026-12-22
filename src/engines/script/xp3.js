'use strict';
// XP3 archives of Kirikiri: reading entries and building a small patch archive.
// Encrypted or protected archives are reported, never decoded.
const fs = require('fs');
const zlib = require('zlib');
const MAGIC = Buffer.from([0x58, 0x50, 0x33, 0x0d, 0x0a, 0x20, 0x0a, 0x1a, 0x8b, 0x67, 0x01]);
const LIMIT = 256 * 1024 * 1024;

function adler32(bytes) {
  let a = 1, b = 0;
  for (let at = 0; at < bytes.length;) {
    for (const stop = Math.min(at + 3800, bytes.length); at < stop; at++) { a += bytes[at]; b += a; }
    a %= 65521; b %= 65521;
  }
  return ((b << 16) | a) >>> 0;
}

class Xp3 {
  constructor(file) {
    this.file = file;
    this.size = fs.statSync(file).size;
    if (!this.at(0, 11).equals(MAGIC)) throw new Error('not a plain XP3 archive');
    this.entries = [];
    let offset = this.number(this.at(11, 8), 0);
    // Newer archives start with an empty index that points to the real one.
    for (let turn = 0; turn < 16; turn++) {
      const flag = this.at(offset, 1)[0];
      if ((flag & 7) > 1) throw new Error('unknown XP3 index encoding');
      const packed = (flag & 7) === 1;
      const length = this.number(this.at(offset + 1, 8), 0);
      const start = offset + (packed ? 17 : 9);
      const raw = this.at(start, length);
      this.index(packed ? zlib.inflateSync(raw, { maxOutputLength: LIMIT }) : raw);
      if (!(flag & 0x80)) break;
      offset = this.number(this.at(start + length, 8), 0);
    }
  }

  number(buffer, at) {
    const value = Number(buffer.readBigUInt64LE(at));
    if (!Number.isSafeInteger(value)) throw new Error('XP3 value out of range');
    return value;
  }

  at(offset, length) {
    if (length > LIMIT || offset + length > this.size) throw new Error('XP3 data outside the file');
    const handle = fs.openSync(this.file, 'r');
    try {
      const bytes = Buffer.alloc(length);
      if (fs.readSync(handle, bytes, 0, length, offset) !== length) throw new Error('XP3 truncated');
      return bytes;
    } finally { fs.closeSync(handle); }
  }

  chunks(buffer) {
    const list = [];
    for (let at = 0; at + 12 <= buffer.length;) {
      const length = this.number(buffer, at + 4);
      if (at + 12 + length > buffer.length) throw new Error('XP3 index truncated');
      list.push([buffer.toString('latin1', at, at + 4), buffer.subarray(at + 12, at + 12 + length)]);
      at += 12 + length;
    }
    return list;
  }

  index(buffer) {
    for (const [name, body] of this.chunks(buffer)) {
      if (name !== 'File') continue;
      const part = Object.fromEntries(this.chunks(body));
      if (!part.info || !part.segm) continue;
      const segments = [];
      for (let at = 0; at + 28 <= part.segm.length; at += 28) {
        segments.push({ packed: (part.segm.readUInt32LE(at) & 7) === 1, offset: this.number(part.segm, at + 4), stored: this.number(part.segm, at + 20) });
      }
      const letters = part.info.readUInt16LE(20);
      this.entries.push({ name: part.info.toString('utf16le', 22, 22 + letters * 2).replace(/\\/g, '/'),
        protected: (part.info.readUInt32LE(0) & 0x80000000) !== 0, size: this.number(part.info, 4), segments,
        adler: part.adlr ? part.adlr.readUInt32LE(0) : null });
    }
  }

  read(entry) {
    if (entry.protected) throw new Error('marked as protected');
    const bytes = Buffer.concat(entry.segments.map(segment => {
      const raw = this.at(segment.offset, segment.stored);
      if (!segment.packed) return raw;
      try { return zlib.inflateSync(raw, { maxOutputLength: LIMIT }); } catch (_) { throw new Error('encrypted'); }
    }));
    // The checksum is of the plain content: a mismatch means encryption.
    if (bytes.length !== entry.size || (entry.adler !== null && adler32(bytes) !== entry.adler)) throw new Error('encrypted');
    return bytes;
  }
}

function build(files) {
  const u64 = value => { const out = Buffer.alloc(8); out.writeBigUInt64LE(BigInt(value)); return out; };
  const u32 = value => { const out = Buffer.alloc(4); out.writeUInt32LE(value >>> 0); return out; };
  const chunk = (name, body) => Buffer.concat([Buffer.from(name, 'latin1'), u64(body.length), body]);
  const data = [], index = [];
  let offset = MAGIC.length + 8;
  for (const [name, bytes] of files) {
    const stored = zlib.deflateSync(bytes, { level: 9 });
    const letters = Buffer.alloc(2);
    letters.writeUInt16LE(name.length);
    index.push(chunk('File', Buffer.concat([
      chunk('info', Buffer.concat([u32(0), u64(bytes.length), u64(stored.length), letters, Buffer.from(name + '\0', 'utf16le')])),
      chunk('segm', Buffer.concat([u32(1), u64(offset), u64(bytes.length), u64(stored.length)])),
      chunk('adlr', u32(adler32(bytes)))])));
    data.push(stored);
    offset += stored.length;
  }
  const plain = Buffer.concat(index), packed = zlib.deflateSync(plain);
  return Buffer.concat([MAGIC, u64(offset), ...data, Buffer.from([1]), u64(packed.length), u64(plain.length), packed]);
}

module.exports = { Xp3, build, adler32 };
