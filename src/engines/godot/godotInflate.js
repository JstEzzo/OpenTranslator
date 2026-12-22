'use strict';
// Decompresses Godot resources saved compressed ("RSCC"). The Python bridge has
// no zstd, Node does: it runs this file once with every resource it needs.
//   stdin:  {file, items: [{offset, size, kinds}]}
//   stdout: for each item, a 4-byte size (0: not wanted or not readable) and the data.
const fs = require('fs'), zlib = require('zlib');

const LIMIT = 64 * 1024 * 1024;

// FastLZ (levels 1 and 2), the default of Godot 2.
function fastlz(input, size) {
  const out = Buffer.alloc(size);
  const level = (input[0] >> 5) + 1;
  let at = 0, to = 0, control = input[at++] & 31;
  for (;;) {
    if (control >= 32) {
      let length = (control >> 5) - 1, distance = (control & 31) << 8, code;
      if (length === 6) {
        if (level === 1) length += input[at++];
        else do { code = input[at++]; length += code; } while (code === 255);
      }
      code = input[at++];
      distance += code;
      if (level === 2 && code === 255 && distance === (31 << 8) + 255) {
        distance = (input[at] << 8) + input[at + 1] + 8191;
        at += 2;
      }
      let from = to - distance - 1;
      if (from < 0) throw new Error('invalid FastLZ distance');
      for (let left = length + 3; left > 0 && to < size; left--) out[to++] = out[from++];
    } else {
      const length = control + 1;
      to += input.copy(out, to, at, at + length);
      at += length;
    }
    if (at >= input.length) return out;
    control = input[at++];
  }
}

const METHODS = [fastlz,
  (data, size) => zlib.inflateSync(data, { maxOutputLength: size }),
  (data, size) => zlib.zstdDecompressSync(data, { maxOutputLength: size }),
  (data, size) => zlib.gunzipSync(data, { maxOutputLength: size })];

// `kinds`: classes wanted; the class is in the first block, so others cost little.
function inflate(buffer, kinds) {
  if (buffer.toString('latin1', 0, 4) !== 'RSCC') throw new Error('not a compressed resource');
  const method = METHODS[buffer.readUInt32LE(4)], block = buffer.readUInt32LE(8), total = buffer.readUInt32LE(12);
  if (!method || !block || total > LIMIT) throw new Error('unsupported compression');
  const count = Math.floor(total / block) + 1, parts = [];
  let at = 16 + count * 4;
  for (let i = 0; i < count; i++) {
    const packed = buffer.readUInt32LE(16 + i * 4), size = i === count - 1 ? total % block : block;
    if (size) {
      const part = method(buffer.subarray(at, at + packed), count === 1 ? Math.max(total, 16) : block).subarray(0, size);
      if (part.length !== size) throw new Error('truncated compressed resource');
      parts.push(part);
    }
    at += packed;
    if (!i && kinds) {
      const length = parts[0].readUInt32LE(20);
      if (!kinds.includes(parts[0].toString('utf8', 24, 24 + Math.max(0, length - 1)))) return null;
    }
  }
  return Buffer.concat(parts);
}

if (require.main === module) {
  const { file, items } = JSON.parse(fs.readFileSync(0, 'utf8'));
  const fd = fs.openSync(file, 'r');
  for (const { offset, size, kinds } of items) {
    let data = null;
    try {
      const buffer = Buffer.alloc(size);
      fs.readSync(fd, buffer, 0, size, offset);
      data = inflate(buffer, kinds);
    } catch { /* reported by the bridge as unreadable */ }
    const length = Buffer.alloc(4);
    length.writeUInt32LE(data ? data.length : 0);
    for (const chunk of data ? [length, data] : [length]) {
      for (let done = 0; done < chunk.length;) done += fs.writeSync(1, chunk, done);
    }
  }
  fs.closeSync(fd);
}

module.exports = { inflate };
