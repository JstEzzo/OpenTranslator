'use strict';
// TyranoScript / TyranoBuilder: data/scenario/*.ks beside the "tyrano" engine
// folder, loose or inside Electron's app.asar.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const AsarUtil = require('../electron/asarUtil');
const Kag = require('./kagText');
const { replaceRanges } = require('./documentAdapter');
const { withLetters } = require('./webFontLetters');

const FOLDERS = ['', 'www', 'app', 'resources/app', 'resources/app/www', 'package.nw'];
const ARCHIVES = ['resources/app.asar', 'app.asar'];
// The style sheets where the engine declares the game's own fonts.
const STYLES = ['tyrano/css/font.css', 'tyrano/tyrano.css'];
const isFolder = file => { try { return fs.statSync(file).isDirectory(); } catch (_) { return false; } };

function locate(gameDir) {
  for (const folder of FOLDERS) {
    const root = path.join(gameDir, folder);
    if (isFolder(path.join(root, 'tyrano')) && isFolder(path.join(root, 'data', 'scenario'))) return { folder };
  }
  for (const archive of ARCHIVES) {
    const file = path.join(gameDir, archive);
    if (!fs.existsSync(file)) continue;
    try {
      const { filesTree } = AsarUtil.readHeader(file);
      if (filesTree.tyrano?.files && filesTree.data?.files?.scenario?.files) return { archive };
    } catch (_) { /* not a readable archive: the Electron adapter reports it */ }
  }
  return null;
}

function scenarioNames(root, base = '') {
  return fs.readdirSync(path.join(root, base), { withFileTypes: true }).flatMap(entry => {
    const relative = base ? base + '/' + entry.name : entry.name;
    if (entry.isDirectory()) return scenarioNames(root, relative);
    return entry.isFile() && /\.ks$/i.test(entry.name) ? [relative] : [];
  }).sort();
}

const decode = bytes => new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);

function open(gameDir) {
  const place = locate(gameDir);
  if (!place) {
    return { units: [], plan: () => [], code: 'TYRANO_SCENARIO_NOT_FOUND',
      error: 'No readable data/scenario folder. A game packed inside its .exe or in a package.nw file is not read.' };
  }
  const sources = new Map(), units = [], warnings = [];
  const add = (name, read) => {
    try {
      const content = decode(read());
      sources.set(name, content);
      for (const unit of Kag.parse(content)) units.push({ ...unit, file: name });
    } catch (error) { warnings.push(`${name}: not read (${error.message})`); }
  };
  if (place.archive === undefined) {
    const prefix = path.posix.join(place.folder, 'data/scenario');
    for (const name of scenarioNames(path.join(gameDir, prefix))) add(prefix + '/' + name, () => fs.readFileSync(path.join(gameDir, prefix, name)));
  } else {
    const file = path.join(gameDir, place.archive);
    const { filesTree, dataOffset } = AsarUtil.readHeader(file);
    const handle = fs.openSync(file, 'r');
    try {
      const walk = (tree, parent) => {
        for (const [name, info] of Object.entries(tree)) {
          if (info.files) { walk(info.files, parent + '/' + name); continue; }
          if (!/\.ks$/i.test(name)) continue;
          add(parent + '/' + name, () => {
            if (info.unpacked || info.link) throw new Error('kept outside app.asar');
            const bytes = Buffer.alloc(info.size);
            if (fs.readSync(handle, bytes, 0, info.size, dataOffset + Number(info.offset)) !== info.size) throw new Error('truncated');
            return bytes;
          });
        }
      };
      walk(filesTree.data.files.scenario.files, 'data/scenario');
    } finally { fs.closeSync(handle); }
  }

  const plan = changes => {
    const ranges = new Map();
    for (const [unit, value] of changes) {
      if (!ranges.has(unit.file)) ranges.set(unit.file, []);
      ranges.get(unit.file).push({ start: unit.start, end: unit.end, text: Kag.written(unit, value) });
    }
    const files = [...ranges].map(([name, list]) => [name, Buffer.from(replaceRanges(sources.get(name), list), 'utf8')]);
    const read = reader(gameDir, place);
    for (const style of STYLES) {
      const css = read(style);
      const wider = css && withLetters(css.toString('utf8'), style, read, [...changes.values()]);
      if (wider) files.push([place.archive === undefined ? path.posix.join(place.folder, style) : style, Buffer.from(wider, 'utf8')]);
    }
    if (place.archive === undefined) return files.map(([relative, bytes]) => ({ relative, bytes }));
    if (AsarUtil.readFuses(gameDir).asarIntegrityValidation) {
      throw new Error('The executable validates app.asar (integrity fuse); a changed archive would not open.');
    }
    return [{ relative: place.archive, bytes: replaceInAsar(path.join(gameDir, place.archive), files) }];
  };
  return { units, plan, warnings };
}

// Reads one file of the game by its name inside the project; null when it is not there.
function reader(gameDir, place) {
  if (place.archive === undefined) {
    return name => { try { return fs.readFileSync(path.join(gameDir, place.folder, name)); } catch (_) { return null; } };
  }
  const file = path.join(gameDir, place.archive), { filesTree, dataOffset } = AsarUtil.readHeader(file);
  return name => {
    const info = name.split('/').reduce((node, part) => node?.files?.[part], { files: filesTree });
    if (!info || info.files || info.unpacked || info.link) return null;
    const bytes = Buffer.alloc(info.size), handle = fs.openSync(file, 'r');
    try { return fs.readSync(handle, bytes, 0, info.size, dataOffset + Number(info.offset)) === info.size ? bytes : null; }
    finally { fs.closeSync(handle); }
  };
}

// New contents go after the existing data, so no other entry moves.
function replaceInAsar(file, files) {
  const original = fs.readFileSync(file);
  const { dataOffset } = AsarUtil.readHeader(file);
  const header = JSON.parse(original.toString('utf8', 16, 16 + original.readUInt32LE(12)));
  let end = original.length - dataOffset;
  for (const [name, bytes] of files) {
    const info = name.split('/').reduce((node, part) => node.files[part], header);
    info.size = bytes.length;
    info.offset = String(end);
    if (info.integrity) {
      const hash = data => crypto.createHash('sha256').update(data).digest('hex');
      const size = info.integrity.blockSize || 4 * 1024 * 1024, blocks = [];
      for (let at = 0; at < Math.max(1, bytes.length); at += size) blocks.push(hash(bytes.subarray(at, at + size)));
      info.integrity = { algorithm: 'SHA256', hash: hash(bytes), blockSize: size, blocks };
    }
    end += bytes.length;
  }
  const json = Buffer.from(JSON.stringify(header), 'utf8');
  const padded = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4)]);
  const prefix = Buffer.alloc(16);
  [4, padded.length + 8, padded.length + 4, json.length].forEach((value, index) => prefix.writeUInt32LE(value, index * 4));
  return Buffer.concat([prefix, padded, original.subarray(dataOffset), ...files.map(([, bytes]) => bytes)]);
}

module.exports = { id: 'tyrano_ks', codes: 'kag', open, locate, refuse: Kag.refuse };
