'use strict';
// ActionScript 3 bytecode (the DoABC tags of a Flash movie): the string pool,
// and for every string where the code uses it. Only the pool is rewritten;
// instructions refer to strings by number, so no jump or offset moves.

class Reader {
  constructor(bytes, at = 0) { this.b = bytes; this.p = at; }
  u8() { if (this.p >= this.b.length) throw new Error('ABC_TRUNCATED'); return this.b[this.p++]; }
  u16() { return this.u8() | (this.u8() << 8); }
  s24() { const value = this.u8() | (this.u8() << 8) | (this.u8() << 16); return value & 0x800000 ? value - 0x1000000 : value; }
  u30() {
    let value = 0;
    for (let shift = 0; shift < 35; shift += 7) {
      const byte = this.u8();
      value += (byte & 127) * 2 ** shift;
      if (byte < 128) return value;
    }
    throw new Error('ABC_BAD_NUMBER');
  }
  skip(count) { this.p += count; if (this.p > this.b.length) throw new Error('ABC_TRUNCATED'); }
}

function u30(value) {
  const out = [];
  do { out.push((value & 127) | (value > 127 ? 128 : 0)); value >>>= 7; } while (value);
  return Buffer.from(out);
}

const ONE = new Set([0x04, 0x05, 0x06, 0x08, 0x25, 0x2c, 0x2d, 0x2e, 0x2f, 0x31, 0x40, 0x41, 0x42, 0x49, 0x53, 0x55, 0x56, 0x58, 0x59, 0x5a, 0x5d, 0x5e,
  0x5f, 0x60, 0x61, 0x62, 0x63, 0x66, 0x68, 0x6a, 0x6c, 0x6d, 0x6e, 0x6f, 0x80, 0x86, 0x92, 0x94, 0xb2, 0xc2, 0xc3, 0xf0, 0xf1, 0xf2]);
const TWO = new Set([0x32, 0x43, 0x44, 0x45, 0x46, 0x4a, 0x4c, 0x4e, 0x4f]);
const NONE = new Set([0x02, 0x03, 0x07, 0x09, 0x1c, 0x1d, 0x1e, 0x1f, 0x20, 0x21, 0x23, 0x26, 0x27, 0x28, 0x29, 0x2a, 0x2b, 0x30, 0x35, 0x36, 0x37, 0x38,
  0x39, 0x3a, 0x3b, 0x3c, 0x3d, 0x3e, 0x47, 0x48, 0x50, 0x51, 0x52, 0x57, 0x64, 0x70, 0x71, 0x72, 0x73, 0x74, 0x75, 0x76, 0x77, 0x78, 0x81, 0x82, 0x83,
  0x84, 0x85, 0x87, 0x88, 0x89, 0x90, 0x91, 0x93, 0x95, 0x96, 0x97, 0xa0, 0xa1, 0xa2, 0xa3, 0xa4, 0xa5, 0xa6, 0xa7, 0xa8, 0xa9, 0xaa, 0xab, 0xac, 0xad,
  0xae, 0xaf, 0xb0, 0xb1, 0xb3, 0xb4, 0xc0, 0xc1, 0xc4, 0xc5, 0xc6, 0xc7, 0xd0, 0xd1, 0xd2, 0xd3, 0xd4, 0xd5, 0xd6, 0xd7, 0xf3]);

function instructions(bytes) {
  const reader = new Reader(bytes), out = [];
  while (reader.p < bytes.length) {
    const op = reader.u8(), item = { op, a: 0, b: 0 };
    if (ONE.has(op)) item.a = reader.u30();
    else if (TWO.has(op)) { item.a = reader.u30(); item.b = reader.u30(); }
    else if (op === 0x24 || op === 0x65) item.a = reader.u8();
    else if (op >= 0x0c && op <= 0x1a) item.a = reader.s24();
    else if (op === 0x1b) { reader.s24(); for (let left = reader.u30(); left >= 0; left--) reader.s24(); }
    else if (op === 0xef) { reader.u8(); item.a = reader.u30(); reader.u8(); reader.u30(); }
    else if (!NONE.has(op)) throw new Error('ABC_UNKNOWN_INSTRUCTION_' + op.toString(16));
    out.push(item);
  }
  return out;
}

const COMPARE = new Set([0x0c, 0x0d, 0x0e, 0x0f, 0x13, 0x14, 0x15, 0x16, 0x17, 0x18, 0x19, 0x1a, 0xab, 0xac, 0xad, 0xae, 0xaf, 0xb0]);
const BINARY = new Set([0xa1, 0xa2, 0xa3, 0xa4, 0xa5, 0xa6, 0xa7, 0xa8, 0xa9, 0xaa, 0xc5, 0xc6, 0xc7]);
const PUSH = new Set([0x20, 0x21, 0x24, 0x25, 0x26, 0x27, 0x28, 0x2c, 0x2d, 0x2e, 0x2f, 0x30, 0x31, 0x32, 0x57, 0x60, 0x62, 0x64, 0x65, 0x6e, 0xd0, 0xd1, 0xd2, 0xd3,
  0x40, 0x5a, 0x5d, 0x5e, 0x5f]);
const CONVERT = new Set([0x70, 0x71, 0x72, 0x80, 0x82, 0x85, 0x86, 0x89]);
const STILL = new Set([0x02, 0x09, 0x06, 0x08, 0x92, 0x94, 0xc2, 0xc3, 0xef, 0xf0, 0xf1, 0xf2, 0xf3, 0x1d]);

// What finally receives the string pushed at `start`: walks forward in a
// straight line, counting what is above it on the stack.
function consumer(code, start, names) {
  let above = 0, joined = false;
  const runtime = index => names.runtime[index] || 0;
  for (let at = start + 1; at < code.length; at++) {
    const { op, a, b } = code[at];
    const take = (count, how) => (above < count ? { ...how, slot: count - 1 - above, joined } : null);
    let hit = null, delta = 0;
    if (STILL.has(op)) continue;
    if (PUSH.has(op)) { above += 1; if ((op === 0x5d || op === 0x5e) && runtime(a)) return { kind: 'other', joined }; if (op === 0x30) above -= 2; if (above < 0) return { kind: 'other', joined }; continue; }
    if (CONVERT.has(op) || (op >= 0x73 && op <= 0x78)) { if (above === 0 && op >= 0x73 && op !== 0x80 && op <= 0x76) return { kind: 'other', joined }; continue; }
    if (op === 0xa0) { if (above <= 1) { above = 0; joined = true; } else above -= 1; continue; }
    if (COMPARE.has(op)) { hit = take(2, { kind: 'compare' }); delta = op >= 0xab ? -1 : -2; }
    else if (BINARY.has(op)) { hit = take(2, { kind: 'other' }); delta = -1; }
    else if (op === 0x46 || op === 0x4c || op === 0x4f || op === 0x4a || op === 0x45 || op === 0x4e) {
      const extra = runtime(a);
      hit = take(b + extra, { kind: op === 0x4a ? 'new' : 'call', name: names.multiname[a], arg: 0, args: b });
      if (hit) { hit.arg = hit.slot - extra; if (above >= b && extra) return { kind: 'key', joined }; if (above < b) hit.arg = b - 1 - above; return hit; }
      hit = above === b + extra ? { kind: 'receiver', name: names.multiname[a], joined } : null;
      delta = -(b + extra) + (op === 0x4f || op === 0x4e ? -1 : 0);
    } else if (op === 0x41 || op === 0x43 || op === 0x44) { const count = op === 0x41 ? a : b; hit = take(count, { kind: 'call', name: null }); delta = -count - (op === 0x41 ? 1 : 0); }
    else if (op === 0x42 || op === 0x49) { hit = take(a, { kind: 'new', name: null }); delta = -a - (op === 0x49 ? 1 : 0); }
    else if (op === 0x61 || op === 0x68) {
      const extra = runtime(a);
      if (above === 0) return { kind: 'set', name: names.multiname[a], joined, dynamic: extra > 0 };
      if (above <= extra) return { kind: 'key', joined };
      if (above === 1 + extra) return { kind: 'other', joined };
      delta = -2 - extra;
    } else if (op === 0x66 || op === 0x59 || op === 0x04 || op === 0x6a) { const extra = runtime(a); if (above < extra) return { kind: 'key', joined }; if (above === extra) return { kind: 'receiver', name: names.multiname[a], joined }; delta = -extra; }
    else if (op === 0x55) { if (above < a * 2) return above % 2 ? { kind: 'key', joined } : { kind: 'field', joined, name: fieldName(code, at, above, names) }; delta = 1 - a * 2; }
    else if (op === 0x56) { if (above < a) return { kind: 'array', joined, name: null, arg: a - 1 - above, args: a }; delta = 1 - a; }
    else if (op === 0x63 || (op >= 0xd4 && op <= 0xd7)) { hit = take(1, { kind: 'local' }); delta = -1; }
    else if (op === 0x48) { hit = take(1, { kind: 'return' }); if (!hit) return { kind: 'other', joined }; }
    else if (op === 0x29) { hit = take(1, { kind: 'other' }); delta = -1; }
    else if (op === 0x2a) { if (above === 0) continue; delta = 1; }
    else if (op === 0x2b) { if (above === 0) { above = 1; continue; } if (above === 1) { above = 0; continue; } }
    else if (op === 0xb4 || op === 0xb1 || op === 0xb3 || op === 0x87) { hit = take(2, { kind: 'key' }); delta = -1; }
    else if (op === 0x6d) { hit = take(1, { kind: 'set', name: null }); delta = -2; }
    else if (op === 0x6c || op === 0x90 || op === 0x91 || op === 0x93 || op === 0x95 || op === 0x96 || op === 0x97 || op === 0xb2 || op === 0xc0 || op === 0xc1 || op === 0xc4) { hit = take(1, { kind: 'other' }); }
    else if (op === 0x10 && above === 0) return { kind: 'choice', joined };
    else return { kind: 'other', joined };
    if (hit) return hit;
    above += delta;
    if (above < 0) return { kind: 'other', joined };
  }
  return { kind: 'other', joined };
}
// The name of an object field whose value is a plain string pushed right after it.
function fieldName(code, at, above, names) {
  let left = above + 1;
  for (let back = at - 1; back >= 0 && left > 0; back--) {
    if (!PUSH.has(code[back].op)) return null;
    if (--left === 0) { const key = code[back - 1]; return key?.op === 0x2c ? names.string[key.a] : null; }
  }
  return null;
}

// -> { strings, uses: Map(index -> [use]), named: Set(index), rebuild(changes) }
function parse(bytes) {
  const r = new Reader(bytes);
  r.u16(); const major = r.u16();
  if (major !== 46) throw new Error('ABC_VERSION_' + major);
  for (let pool = 0; pool < 2; pool++) for (let left = r.u30(); left > 1; left--) r.u30();
  r.skip(8 * Math.max(0, r.u30() - 1));
  const poolStart = r.p, count = r.u30(), strings = [''], slices = [null];
  for (let index = 1; index < count; index++) {
    const size = r.u30(), at = r.p;
    r.skip(size);
    const raw = bytes.subarray(at, r.p), text = raw.toString('utf8');
    strings.push(text); slices.push({ raw, exact: Buffer.from(text, 'utf8').equals(raw) });
  }
  const poolEnd = r.p, named = new Set(), uses = new Map();
  const use = (index, how) => { if (index) { if (!uses.has(index)) uses.set(index, []); uses.get(index).push(how); } };
  for (let left = r.u30(); left > 1; left--) { r.u8(); named.add(r.u30()); }
  for (let left = r.u30(); left > 1; left--) for (let inner = r.u30(); inner > 0; inner--) r.u30();
  const names = { multiname: [''], runtime: [0], string: strings };
  for (let left = r.u30(); left > 1; left--) {
    const kind = r.u8(); let name = 0, extra = 0;
    if (kind === 0x07 || kind === 0x0d) { r.u30(); name = r.u30(); }
    else if (kind === 0x0f || kind === 0x10) { name = r.u30(); extra = 1; }
    else if (kind === 0x11 || kind === 0x12) extra = 2;
    else if (kind === 0x09 || kind === 0x0e) { name = r.u30(); r.u30(); }
    else if (kind === 0x1b || kind === 0x1c) { r.u30(); extra = 1; }
    else if (kind === 0x1d) { r.u30(); for (let types = r.u30(); types > 0; types--) r.u30(); }
    else throw new Error('ABC_UNKNOWN_NAME');
    if (name) named.add(name);
    names.multiname.push(strings[name] || ''); names.runtime.push(extra);
  }
  const methods = r.u30();
  for (let left = methods; left > 0; left--) {
    const params = r.u30(); r.u30();
    for (let index = 0; index < params; index++) r.u30();
    r.u30(); // A method's own name: debug information only.
    const flags = r.u8();
    if (flags & 0x08) for (let options = r.u30(); options > 0; options--) { const value = r.u30(); if (r.u8() === 1) use(value, { kind: 'default' }); }
    if (flags & 0x80) for (let index = 0; index < params; index++) r.u30();
  }
  for (let left = r.u30(); left > 0; left--) { named.add(r.u30()); for (let items = r.u30() * 2; items > 0; items--) named.add(r.u30()); }
  const traits = () => {
    for (let left = r.u30(); left > 0; left--) {
      const name = r.u30(), kind = r.u8(), type = kind & 15;
      r.u30();
      if (type === 0 || type === 6) { r.u30(); const value = r.u30(); if (value && r.u8() === 1) use(value, { kind: 'set', name: names.multiname[name] }); }
      else if (type <= 5) r.u30();
      else throw new Error('ABC_UNKNOWN_TRAIT');
      if (kind & 0x40) for (let items = r.u30(); items > 0; items--) r.u30();
    }
  };
  const classes = r.u30();
  for (let left = classes; left > 0; left--) {
    r.u30(); r.u30();
    if (r.u8() & 8) r.u30();
    for (let faces = r.u30(); faces > 0; faces--) r.u30();
    r.u30(); traits();
  }
  for (let left = classes; left > 0; left--) { r.u30(); traits(); }
  for (let left = r.u30(); left > 0; left--) { r.u30(); traits(); }
  for (let left = r.u30(); left > 0; left--) {
    for (let index = 0; index < 5; index++) r.u30();
    const size = r.u30(), at = r.p;
    r.skip(size);
    const code = instructions(bytes.subarray(at, r.p));
    code.forEach((item, index) => { if (item.op === 0x2c) use(item.a, consumer(code, index, names)); else if (item.op === 0x06) named.add(item.a); });
    for (let items = r.u30(); items > 0; items--) for (let index = 0; index < 5; index++) r.u30();
    traits();
  }
  if (r.p !== bytes.length) throw new Error('ABC_UNREAD_DATA');
  return { strings, uses, named, exact: index => slices[index].exact, rebuild(changes) {
    const parts = [bytes.subarray(0, poolStart), u30(count)];
    for (let index = 1; index < count; index++) {
      const raw = changes.has(index) ? Buffer.from(changes.get(index), 'utf8') : slices[index].raw;
      parts.push(u30(raw.length), raw);
    }
    parts.push(bytes.subarray(poolEnd));
    return Buffer.concat(parts);
  } };
}

module.exports = { parse, u30 };
