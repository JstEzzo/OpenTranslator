'use strict';
/**
 * A ZIP with only the files that the translation changed or added, to unpack
 * over the original game. The original files and the backups never go in it.
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { promisify } = require('util');
const GodotLayer = require('../engines/godot/godotRuntimeLayer');
const Speed = require('../engines/unity/installSpeed');
const Written = require('../core/backup/writtenRecord');
const { zipHeaders, zipEnd } = require('./translationSheet');

const deflate = promisify(zlib.deflateRaw);
const MAX_BYTES = 0xFFFFFFFF - 64 * 1024 * 1024, MAX_FILES = 65000; // the plain ZIP format ends at 4 GB
const STORED_FROM = 64 * 1024 * 1024; // bigger files are copied without compression, a piece at a time
const PRIVATE = /(^|\/)(saves?|(captured|screen)\.json|\.opent_backup)(\/|$)/i; // progress and text recorded while playing
const slash = value => String(value).replace(/\\/g, '/');
const refuse = (code, error, extra = {}) => ({ ok: false, code, error, ...extra });

// The Godot layer is loaded by its full path in this computer: it would not
// work in another one, and the path tells the name of the user.
const LOCAL_ONLY = /^(override\.cfg|opentranslator_cheats\/.*|opentranslator\/(ot_runtime\.gd|translations\.json|installed-with-translation|override\.cfg\.original))$/i;

// Files that differ from the original game: against the oldest backup of each.
function changedFiles(gameDir, managers, pictures) {
  const oldest = new Map(), created = new Set();
  for (const { dir, metadata } of Written.sessions(gameDir, managers)) {
    for (const { relPath } of metadata.files) oldest.set(slash(relPath), path.join(dir, 'original', relPath));
    for (const rel of metadata.createdFiles || []) created.add(slash(rel));
  }
  const files = new Set(pictures.map(file => slash(path.relative(gameDir, file))));
  for (const [rel, original] of oldest) {
    const file = path.join(gameDir, rel);
    if (!fs.existsSync(file)) continue;
    if (created.has(rel) || !fs.existsSync(original) || Written.hash(file) !== Written.hash(original)) files.add(rel);
  }
  for (const rel of created) if (!oldest.has(rel)) files.add(rel);
  // A list of plugins may name one of ours that was installed later.
  for (const rel of [...files]) {
    if (!/(^|\/)js\/plugins\.js$/i.test(rel)) continue;
    for (const [, name] of fs.readFileSync(path.join(gameDir, rel), 'utf8').matchAll(/"name"\s*:\s*"(OpenTranslator\w+)"/g)) {
      files.add(path.posix.join(path.posix.dirname(rel), 'plugins', name + '.js'));
    }
  }
  // The code of the game with the walking speed in it does not start without its library.
  const assembly = Speed.status(gameDir).installed && slash(path.relative(gameDir, Speed.assemblyOf(gameDir)));
  if (assembly && files.has(assembly)) for (const end of ['.dll', '.txt']) files.add(path.posix.join(path.posix.dirname(assembly), Speed.NAME + end));
  return [...files].filter(rel => !PRIVATE.test(rel) && !LOCAL_ONLY.test(rel) && fs.existsSync(path.join(gameDir, rel)) && fs.lstatSync(path.join(gameDir, rel)).isFile()).sort();
}

const README = `TRADUÇÃO DO JOGO / GAME TRANSLATION

Este pacote tem só os arquivos que a tradução mudou. Ele não é o jogo.
1. Use a mesma versão do jogo de onde ele saiu.
2. Guarde uma cópia da pasta do jogo.
3. Extraia tudo dentro da pasta do jogo e aceite substituir os arquivos.

This package holds only the files the translation changed. It is not the game.
Use the same game version, keep a copy of the game folder, then extract
everything into it and accept replacing the files.

Feito com o OpenTranslator / Made with OpenTranslator.
`.replace(/\n/g, '\r\n');

async function writeZip(target, entries) {
  const out = await fs.promises.open(target, 'wx');
  try {
    const central = [];
    let offset = 0;
    const put = async bytes => { await out.writeFile(bytes); offset += bytes.length; };
    for (const { name, file, data } of entries) {
      const size = data ? data.length : (await fs.promises.stat(file)).size, at = offset;
      if (at + size > MAX_BYTES) throw Object.assign(new Error('too big'), { code: 'TOO_BIG' });
      if (size < STORED_FROM) {
        const bytes = data || await fs.promises.readFile(file), packed = await deflate(bytes);
        const headers = zipHeaders({ name, crc: zlib.crc32(bytes), packed: packed.length, size: bytes.length, offset: at });
        await put(headers.local);
        await put(packed);
        central.push(headers.central);
        continue;
      }
      // Read twice: the checksum comes before the content.
      let crc = 0, read = 0;
      for await (const piece of fs.createReadStream(file, { highWaterMark: 4 << 20 })) { crc = zlib.crc32(piece, crc); read += piece.length; }
      const headers = zipHeaders({ name, crc, packed: read, size: read, method: 0, offset: at });
      await put(headers.local);
      for await (const piece of fs.createReadStream(file, { highWaterMark: 4 << 20 })) await put(piece);
      if (offset !== at + headers.local.length + read) throw new Error('A game file changed while the package was written. Close the game and try again.');
      central.push(headers.central);
    }
    const directory = Buffer.concat(central), start = offset;
    await put(directory);
    await put(zipEnd({ count: central.length, size: directory.length, offset: start }));
  } finally { await out.close(); }
}

// Writes the package in `folder` and never replaces a file that is there.
async function create({ gameDir, managers, pictures = [], folder, title }) {
  managers = [...managers];
  const changed = Written.changedSince(gameDir, managers);
  if (changed.length) {
    return refuse('GAME_FILES_CHANGED', 'The game files changed after the last translation. Translate the game again before making the package.', { changedCount: changed.length });
  }
  const layer = GodotLayer.status(gameDir);
  if (layer.installed && layer.translations) {
    return refuse('NEEDS_THIS_FOLDER', 'Part of the translation of this Godot game only works in this folder, so a package would be incomplete.');
  }
  const files = changedFiles(gameDir, managers, pictures);
  if (!files.length) return refuse('NOTHING_TRANSLATED', 'No translation with a backup was found in this game, so the changed files are not known. Translate the game first.');
  const bytes = files.reduce((sum, rel) => sum + fs.statSync(path.join(gameDir, rel)).size, 0);
  const tooBig = () => refuse('TOO_BIG', 'The translated files are too big for a ZIP (the limit is about 4 GB).');
  if (bytes > MAX_BYTES || files.length > MAX_FILES) return tooBig();
  // Letters of any language stay; what Windows refuses in a name goes.
  // eslint-disable-next-line no-control-regex
  const name = String(title || path.basename(gameDir)).replace(/[<>:"/\\|?*\x00-\x1F]/g, '_').replace(/[. ]+$/, '').slice(0, 100) || 'game';
  const inside = path.relative(gameDir, folder);
  if (!inside || (!inside.startsWith('..') && !path.isAbsolute(inside))) return refuse('INSIDE_GAME', 'Choose a folder outside the game.');
  let target;
  for (let n = 1; !target || fs.existsSync(target); n++) target = path.join(folder, `${name} - tradução${n > 1 ? ` (${n})` : ''}.zip`);
  const temporary = target + '.' + process.pid + '.partial';
  try {
    await writeZip(temporary, [{ name: 'LEIA-ME - README.txt', data: Buffer.from('\uFEFF' + README) }, ...files.map(rel => ({ name: rel, file: path.join(gameDir, rel) }))]);
    fs.renameSync(temporary, target);
  } catch (error) {
    fs.rmSync(temporary, { force: true });
    if (error.code === 'TOO_BIG') return tooBig();
    throw error;
  }
  return { ok: true, path: target, files: files.length, bytes: fs.statSync(target).size };
}

module.exports = { create, changedFiles };
