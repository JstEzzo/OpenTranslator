'use strict';
// Localization inside Unreal .pak files. The .locres of the game's own language
// is read and a small patch package ("<name>_900_P.pak") with the translated
// copy is written beside it: Unreal gives "_P" packages priority, and the
// original packages are never changed. Encrypted and signed games are refused.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const LocRes = require('./unrealLocResProvider');
const MAGIC = 0x5a6f12e1;
const LIMIT = 512 * 1024 * 1024;

class Cursor {
  constructor(buffer) { this.buffer = buffer; this.offset = 0; }
  u8() { return this.buffer.readUInt8(this.offset++); }
  u32() { const value = this.buffer.readUInt32LE(this.offset); this.offset += 4; return value; }
  i32() { const value = this.buffer.readInt32LE(this.offset); this.offset += 4; return value; }
  u64() { const value = Number(this.buffer.readBigUInt64LE(this.offset)); this.offset += 8; if (!Number.isSafeInteger(value)) throw new Error('value out of range'); return value; }
  skip(size) { this.offset += size; }
  text() { const { str, nextOffset } = LocRes._readFString(this.buffer, this.offset); this.offset = nextOffset; return str; }
}

class Pak {
  constructor(file) {
    this.file = file;
    this.size = fs.statSync(file).size;
    this.files = new Map();
    const tail = this.at(Math.max(0, this.size - 221), Math.min(221, this.size));
    // Footer: [key id][index encrypted] magic, version, index place, SHA-1,
    // [frozen, version 9][names of the compression methods, version 8 on].
    const place = [44, 172, 204, 205].map(back => tail.length - back).find(at => at >= 0 && tail.readUInt32LE(at) === MAGIC);
    if (place === undefined) throw new Error('unknown package footer');
    const footer = new Cursor(tail);
    footer.offset = place + 4;
    this.version = footer.u32();
    if (this.version < 3 || this.version > 11) throw new Error('package version ' + this.version + ' is not supported');
    const indexAt = footer.u64(), indexSize = footer.u64(), indexHash = tail.toString('hex', footer.offset, footer.offset + 20);
    if (this.version >= 4 && tail[place - 1] === 1) throw new Error('the index is encrypted');
    footer.skip(20 + (this.version === 9 ? 1 : 0));
    this.methods = [];
    while (this.version >= 8 && footer.offset + 32 <= tail.length) {
      this.methods.push(tail.toString('latin1', footer.offset, footer.offset + 32).replace(/\0.*$/s, ''));
      footer.skip(32);
    }
    // Version 8 first came with four names and one-byte method numbers.
    this.shortMethod = this.version === 8 && this.methods.length === 4;
    const index = this.at(indexAt, indexSize);
    if (crypto.createHash('sha1').update(index).digest('hex') !== indexHash) throw new Error('the index does not match its checksum');
    const cursor = new Cursor(index);
    this.mount = cursor.text();
    const count = cursor.i32();
    if (this.version < 10) for (let turn = 0; turn < count; turn++) this.files.set(cursor.text(), this.entry(cursor));
    else this.directory(cursor);
  }

  at(offset, length) {
    if (length > LIMIT || offset + length > this.size) throw new Error('data outside the package');
    const handle = fs.openSync(this.file, 'r');
    try {
      const bytes = Buffer.alloc(length);
      if (fs.readSync(handle, bytes, 0, length, offset) !== length) throw new Error('truncated package');
      return bytes;
    } finally { fs.closeSync(handle); }
  }

  entry(cursor) {
    const entry = { offset: cursor.u64(), stored: cursor.u64(), size: cursor.u64(), method: this.shortMethod ? cursor.u8() : cursor.u32(), blocks: [] };
    entry.hash = cursor.buffer.toString('hex', cursor.offset, cursor.offset + 20);
    cursor.skip(20);
    if (entry.method) for (let count = cursor.u32(); count > 0; count--) entry.blocks.push([cursor.u64(), cursor.u64()]);
    entry.encrypted = (cursor.u8() & 1) === 1;
    cursor.u32();
    return entry;
  }

  // Version 10 on: a list of packed records and a folder index in its own place.
  directory(cursor) {
    cursor.skip(8);
    if (cursor.u32()) cursor.skip(36);
    if (!cursor.u32()) throw new Error('the package has no file names');
    const at = cursor.u64(), size = cursor.u64();
    cursor.skip(20);
    const packed = cursor.buffer.subarray(cursor.offset + 4, cursor.offset + 4 + cursor.i32());
    cursor.skip(packed.length);
    const plain = [];
    for (let count = cursor.i32(); count > 0; count--) plain.push(this.entry(cursor));
    const names = new Cursor(this.at(at, size));
    for (let folders = names.i32(); folders > 0; folders--) {
      const folder = names.text();
      for (let files = names.i32(); files > 0; files--) {
        const name = names.text(), place = names.i32();
        if (place === -0x80000000) continue;
        this.files.set((folder === '/' ? '' : folder) + name, place >= 0 ? this.unpack(packed, place) : plain[-place - 1]);
      }
    }
  }

  unpack(packed, place) {
    const cursor = new Cursor(packed);
    cursor.offset = place;
    const flags = cursor.u32();
    if ((flags & 0x3f) === 0x3f) cursor.u32();
    const number = bit => ((flags >>> bit) & 1 ? cursor.u32() : cursor.u64());
    const entry = { offset: number(31), size: number(30), method: (flags >>> 23) & 0x3f, encrypted: ((flags >>> 22) & 1) === 1, blocks: [] };
    entry.stored = entry.method ? number(29) : entry.size;
    const count = (flags >>> 6) & 0xffff;
    // Blocks follow the record written before the data.
    let start = 53 + (entry.method ? 4 + count * 16 : 0);
    if (count === 1 && !entry.encrypted) entry.blocks.push([start, start + entry.stored]);
    else for (let turn = 0; turn < count; turn++) { const size = cursor.u32(); entry.blocks.push([start, start + size]); start += entry.encrypted ? (size + 15) & ~15 : size; }
    return entry;
  }

  read(entry) {
    if (entry.encrypted) throw new Error('the file is encrypted');
    if (!entry.method) return this.at(entry.offset + (this.shortMethod ? 50 : 53), entry.size);
    const name = this.version >= 8 ? this.methods[entry.method - 1] : (entry.method === 1 ? 'Zlib' : 'method ' + entry.method);
    if (!/^zlib$/i.test(name || '')) throw new Error(`compressed with ${name || 'an unknown method'}, which is not supported`);
    const base = this.version >= 5 ? entry.offset : 0;
    const bytes = Buffer.concat(entry.blocks.map(([from, to]) => zlib.inflateSync(this.at(base + from, to - from), { maxOutputLength: LIMIT })));
    if (bytes.length !== entry.size) throw new Error('damaged data');
    return bytes;
  }
}

// Version 3 packages are read by every Unreal 4 and 5.
function buildPak(mount, files) {
  const u32 = value => { const out = Buffer.alloc(4); out.writeUInt32LE(value); return out; };
  const u64 = value => { const out = Buffer.alloc(8); out.writeBigUInt64LE(BigInt(value)); return out; };
  const sha1 = bytes => crypto.createHash('sha1').update(bytes).digest();
  const record = (offset, bytes) => Buffer.concat([u64(offset), u64(bytes.length), u64(bytes.length), u32(0), sha1(bytes), Buffer.alloc(5)]);
  const data = [], index = [LocRes._writeFString(mount), u32(files.length)];
  let offset = 0;
  for (const [name, bytes] of files) {
    index.push(LocRes._writeFString(name), record(offset, bytes));
    data.push(record(0, bytes), bytes);
    offset += 53 + bytes.length;
  }
  const list = Buffer.concat(index);
  return Buffer.concat([...data, list, u32(MAGIC), u32(3), u64(offset), u64(list.length), sha1(list)]);
}

// "_P" packages win over the others, and "_<number>_P" over a smaller number.
function priority(file) {
  const match = /(?:_(\d+))?_P\.pak$/i.exec(file);
  return match ? 1 + (match[1] ? Number(match[1]) + 1 : 1) : 0;
}

const LOCRES = /(?:^|\/)([^/]+)\/Content\/Localization\/([^/]+)\/([^/]+)\/\2\.locres$/i;

function makeFormat(findPaks) {
  return {
    id: 'unreal_pak',
    codes: 'unreal',
    open(gameDir, options = {}) {
      const paks = findPaks(gameDir).sort((a, b) => priority(a) - priority(b) || (a < b ? -1 : 1));
      const fail = (code, error, warnings) => ({ units: [], plan: () => [], code, error, warnings });
      if (!paks.length) return fail('UNREAL_LOCALIZATION_NOT_FOUND', 'No Unreal package was found.');
      const signed = paks.find(file => fs.existsSync(file.replace(/\.pak$/i, '.sig')));
      if (signed) return fail('UNREAL_PAK_SIGNED', `${path.basename(signed)} is signed: the game would refuse a new package.`);
      const found = new Map(), warnings = [];
      for (const file of paks) {
        try {
          const pak = new Pak(file);
          for (const [name, entry] of pak.files) {
            const full = pak.mount.replace(/^(?:\.\.\/)+/, '') + name;
            const match = LOCRES.exec(full);
            if (match && match[1].toLowerCase() !== 'engine') found.set(full, { pak, entry, culture: match[3].toLowerCase() });
          }
        } catch (error) { warnings.push(`${path.basename(file)}: not read (${error.message})`); }
      }
      if (!found.size) return fail('UNREAL_PAK_UNREADABLE', 'No readable localization (.locres) was found in the packages. ' + warnings.join(' '), warnings);
      const cultures = [...new Set([...found.values()].map(item => item.culture))].sort();
      const wanted = String(options.sl || '').toLowerCase().split(/[-_]/)[0];
      const culture = cultures.find(name => name.split('-')[0] === wanted) || cultures.find(name => name.split('-')[0] === 'en') || cultures[0];
      if (cultures.length > 1) warnings.push(`The translation replaces the "${culture}" language: choose it in the game's options.`);
      const units = [], sources = new Map();
      for (const [name, { pak, entry, culture: own }] of found) {
        if (own !== culture) continue;
        try {
          const parsed = LocRes.parseLocRes(pak.read(entry));
          sources.set(name, parsed);
          for (const [namespace, keys] of Object.entries(parsed.namespaces)) {
            for (const [key, item] of Object.entries(keys)) {
              if (/\p{L}/u.test(item.value)) units.push({ file: name, key: JSON.stringify([namespace, key]), value: item.value, item });
            }
          }
        } catch (error) { warnings.push(`${name}: not read (${error.message})`); }
      }
      const plan = changes => {
        for (const [unit, value] of changes) unit.item.value = value;
        const files = [...new Set([...changes.keys()].map(unit => unit.file))].map(name => {
          const parsed = sources.get(name);
          return [name, LocRes.buildLocRes(parsed.namespaces, { version: parsed.version || 1 })];
        });
        const folder = path.dirname(paks[0]), base = path.basename(paks.find(file => !priority(file)) || paks[0]).replace(/(?:_\d+)?(?:_P)?\.pak$/i, '');
        let number = 900;
        while (fs.existsSync(path.join(folder, `${base}_${number}_P.pak`))) number++;
        return [{ relative: path.relative(gameDir, path.join(folder, `${base}_${number}_P.pak`)).replace(/\\/g, '/'), bytes: buildPak('../../../', files) }];
      };
      return { units, plan, warnings, code: 'UNREAL_PAK_UNREADABLE', error: 'The localization was not read. ' + warnings.join(' ') };
    }
  };
}

module.exports = { Pak, buildPak, makeFormat, priority };
