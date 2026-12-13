"use strict";
const fs = require("fs");
const path = require("path");
class AsarUtil {
  static readHeader(file) {
    const fd = fs.openSync(file, "r");
    try {
      const size = fs.fstatSync(fd).size;
      const prefix = Buffer.alloc(16);
      if (fs.readSync(fd, prefix, 0, 16, 0) !== 16 || prefix.readUInt32LE(0) !== 4) throw new Error("ASAR: cabeçalho inválido");
      const headerSize = prefix.readUInt32LE(4);
      const jsonSize = prefix.readUInt32LE(12);
      if (headerSize < 8 || headerSize % 4 !== 0 || headerSize > 64 * 1024 * 1024 || jsonSize > headerSize - 8 || 8 + headerSize > size) throw new Error("ASAR: tamanho de cabeçalho inválido");
      const json = Buffer.alloc(jsonSize);
      if (fs.readSync(fd, json, 0, jsonSize, 16) !== jsonSize) throw new Error("ASAR: cabeçalho truncado");
      const header = JSON.parse(json.toString("utf8"));
      if (!header.files || typeof header.files !== "object") throw new Error("ASAR: diretório ausente");
      return { headerSize: 8 + headerSize, dataOffset: 8 + headerSize, filesTree: header.files };
    } finally { fs.closeSync(fd); }
  }
  static extractTextFiles(file, destination, extensions = [".json", ".js", ".html", ".csv", ".txt", ".ts"]) {
    return AsarUtil._extract(file, destination, extensions);
  }
  static extractAll(file, destination) { return AsarUtil._extract(file, destination, null); }
  static _extract(file, destination, extensions) {
    const { dataOffset, filesTree } = AsarUtil.readHeader(file);
    const root = path.resolve(destination);
    const fd = fs.openSync(file, "r");
    const extracted = [];
    try {
      const archiveSize = fs.fstatSync(fd).size;
      const walk = (tree, parent = "") => {
        for (const [name, info] of Object.entries(tree)) {
          if (!name || name === "." || name === ".." || /[\\/:]/.test(name)) throw new Error("ASAR: nome de arquivo inválido");
          const relative = path.join(parent, name);
          if (info.files) { walk(info.files, relative); continue; }
          if (extensions && !extensions.includes(path.extname(name).toLowerCase())) continue;
          if (info.link || info.unpacked) throw new Error("ASAR: links e arquivos externos (app.asar.unpacked) requerem um perfil específico");
          const size = info.size;
          const offset = Number(info.offset);
          if (!Number.isSafeInteger(size) || size < 0 || !Number.isSafeInteger(offset) || offset < 0 || size > archiveSize - dataOffset - offset) throw new Error("ASAR: arquivo fora dos limites do pacote");
          const target = path.resolve(root, relative);
          if (!target.startsWith(root + path.sep)) throw new Error("ASAR: caminho fora do destino");
          const bytes = Buffer.alloc(size);
          if (fs.readSync(fd, bytes, 0, size, dataOffset + offset) !== size) throw new Error("ASAR: conteúdo truncado");
          fs.mkdirSync(path.dirname(target), { recursive: true });
          fs.writeFileSync(target, bytes);
          extracted.push(target);
        }
      };
      walk(filesTree);
      return extracted;
    } finally { fs.closeSync(fd); }
  }
}
/** True when any file entry of the archive carries a per-file SHA-256 (electron-builder / @electron/asar ≥ 3). */
AsarUtil.hasFileIntegrity = function hasFileIntegrity(file) {
  const { filesTree } = AsarUtil.readHeader(file);
  let found = false;
  const walk = tree => { for (const info of Object.values(tree)) { if (found) return; if (info.files) walk(info.files); else if (info.integrity) found = true; } };
  walk(filesTree);
  return found;
};

/** Relative paths of every file in the archive (for asset-name protection). */
AsarUtil.listFiles = function listFiles(file) {
  const { filesTree } = AsarUtil.readHeader(file);
  const out = [];
  const walk = (tree, parent) => { for (const [name, info] of Object.entries(tree)) { const rel = parent ? parent + "/" + name : name; if (info.files) walk(info.files, rel); else out.push(rel); } };
  walk(filesTree, "");
  return out;
};

/**
 * Reads the Electron fuse wire of the executables in the game folder.
 * Returns { found, asarIntegrityValidation, onlyLoadAppFromAsar, exe }.
 * Fuse v1 order: RunAsNode, CookieEncryption, NodeOptions, NodeCliInspect,
 * EmbeddedAsarIntegrityValidation, OnlyLoadAppFromAsar, … ('1' = on).
 */
AsarUtil.readFuses = function readFuses(gameDir) {
  const SENTINEL = Buffer.from("dL7pKGdnNz796PbbjQWNKmHXBZaB9tsX");
  let entries = [];
  try { entries = fs.readdirSync(gameDir).filter(name => /\.exe$/i.test(name) || !path.extname(name)); } catch (_) { entries = []; }
  for (const name of entries) {
    const full = path.join(gameDir, name);
    let stat;
    try { stat = fs.statSync(full); } catch (_) { continue; }
    if (!stat.isFile() || stat.size < 1024 * 1024) continue;
    const bytes = fs.readFileSync(full);
    const at = bytes.indexOf(SENTINEL);
    if (at < 0) continue;
    const count = bytes[at + SENTINEL.length + 1];
    const wire = bytes.slice(at + SENTINEL.length + 2, at + SENTINEL.length + 2 + count).toString("latin1");
    return { found: true, exe: name, wire, asarIntegrityValidation: wire[4] === "1", onlyLoadAppFromAsar: wire[5] === "1" };
  }
  return { found: false, asarIntegrityValidation: false, onlyLoadAppFromAsar: false };
};

module.exports = AsarUtil;
