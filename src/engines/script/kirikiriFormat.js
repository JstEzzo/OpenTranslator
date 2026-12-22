'use strict';
// Kirikiri 2 / Z with the KAG system. The scenario is read from the archives in
// the order KAG's Initialize.tjs mounts them, and the translation goes into the
// next patch archive (patch.xp3, patch2.xp3, ...) that the same script loads
// over the others: the game's own archives are never rewritten.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const Kag = require('./kagText');
const { Xp3, build } = require('./xp3');
const { replaceRanges } = require('./documentAdapter');
const ORDER = ['data', 'video', 'others', 'rule', 'sound', 'bgm', 'fgimage', 'bgimage', 'scenario', 'image', 'system'];

function decode(bytes) {
  if (bytes[0] === 0xfe && bytes[1] === 0xfe) {
    // Mode 2 is plain compression; modes 0 and 1 hide the text on purpose.
    if (bytes[2] !== 2) throw new Error('scrambled script');
    return zlib.inflateSync(bytes.subarray(21, 21 + Number(bytes.readBigUInt64LE(5)))).toString('utf16le');
  }
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return bytes.toString('utf16le', 2);
  for (const encoding of ['utf-8', 'shift_jis']) {
    try { return new TextDecoder(encoding, { fatal: true }).decode(bytes); } catch (_) { /* next */ }
  }
  throw new Error('unknown text encoding');
}

function looseFiles(root, base = '') {
  return fs.readdirSync(path.join(root, base), { withFileTypes: true }).flatMap(entry => {
    const relative = path.join(base, entry.name);
    if (entry.isDirectory()) return looseFiles(root, relative);
    return entry.isFile() && /\.(?:ks|tjs)$/i.test(entry.name) ? [relative] : [];
  });
}

function open(gameDir) {
  const names = new Map(fs.readdirSync(gameDir).map(name => [name.toLowerCase(), name]));
  const layers = ORDER.map(name => name + '.xp3');
  let next = 'patch.xp3';
  for (let number = 2; names.has(next); number++) { layers.push(next); next = `patch${number}.xp3`; }
  // Kirikiri finds a script by its name alone, whatever its folder.
  const files = new Map(), warnings = [];
  const loose = path.join(gameDir, 'data');
  if (!names.has('data.xp3') && names.has('data') && fs.statSync(loose).isDirectory()) {
    for (const relative of looseFiles(loose)) {
      const name = path.basename(relative);
      files.set(name.toLowerCase(), { name, read: () => fs.readFileSync(path.join(loose, relative)) });
    }
  }
  let locked = 0;
  for (const layer of layers) {
    if (!names.has(layer)) continue;
    try {
      const archive = new Xp3(path.join(gameDir, names.get(layer)));
      for (const entry of archive.entries) {
        const name = path.posix.basename(entry.name);
        if (/\.(?:ks|tjs)$/i.test(name)) files.set(name.toLowerCase(), { name, read: () => archive.read(entry) });
      }
    } catch (error) { locked++; warnings.push(`${layer}: not read (${error.message})`); }
  }
  const sources = new Map(), units = [];
  for (const [lower, file] of files) {
    if (!lower.endsWith('.ks')) continue;
    try {
      const content = decode(file.read());
      sources.set(file.name, content);
      for (const unit of Kag.parse(content)) units.push({ ...unit, file: file.name });
    } catch (error) { locked++; warnings.push(`${file.name}: not read (${error.message})`); }
  }
  const fail = (code, error) => ({ units: [], plan: () => [], warnings, code, error });
  if (!units.length) {
    return locked
      ? fail('KIRIKIRI_PROTECTED', 'The scripts of this game are encrypted or protected; OpenTranslator does not bypass it. ' + warnings[0])
      : fail('KIRIKIRI_NO_KAG_TEXT', 'No KAG scenario (.ks) was found; games with their own script format are not read.');
  }
  // The mechanism that makes the patch work must be in this game.
  let mounts = false;
  try { mounts = /patch/i.test(decode(files.get('initialize.tjs').read())); } catch (_) { /* stays false */ }
  if (!mounts) return fail('KIRIKIRI_PATCH_NOT_LOADED', 'This game does not load patch.xp3 archives, so a translation would never appear.');

  const plan = changes => {
    const ranges = new Map();
    for (const [unit, value] of changes) {
      if (!ranges.has(unit.file)) ranges.set(unit.file, []);
      ranges.get(unit.file).push({ start: unit.start, end: unit.end, text: Kag.written(unit, value) });
    }
    // UTF-16 with its mark is read by every version and has every accent.
    const files16 = [...ranges].map(([name, list]) =>
      [name, Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(replaceRanges(sources.get(name), list), 'utf16le')])]);
    return [{ relative: next, bytes: build(files16) }];
  };
  return { units, plan, warnings };
}

module.exports = { id: 'kirikiri_kag', codes: 'kag', open, refuse: Kag.refuse };
