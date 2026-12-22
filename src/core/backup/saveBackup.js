'use strict';
// Audit 2026-12-14: a translation changes the game's data, and a save made on
// the translated game may not load on the original (or the reverse). Before a
// translation is written, the game's save files are copied to
//   <data>/save-backups/<sha256 of game path>/<time>/
// outside the game folder, so a rollback (which removes the game's backup
// folder) never takes them away. The last KEEP copies per game are kept.
const fs = require('fs'), path = require('path'), crypto = require('crypto');

const KEEP = 5;
const MAX_BYTES = 200 * 1024 * 1024;
// Save locations inside the game folder, by engine family.
const FOLDERS = ['save', 'www/save', 'saves', 'game/saves', 'Save', 'SaveData', 'savedata'];
const ROOT_FILE = /^(save\d*\.(rvdata2?|rxdata)|.+\.(rpgsave|rmmzsave|sav))$/i;

function listSaves(gameDir) {
  const files = [];
  for (const rel of FOLDERS) {
    const dir = path.join(gameDir, rel);
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { continue; }
    for (const entry of entries) if (entry.isFile()) files.push(path.join(rel, entry.name));
  }
  try {
    for (const entry of fs.readdirSync(gameDir, { withFileTypes: true })) {
      if (entry.isFile() && ROOT_FILE.test(entry.name)) files.push(entry.name);
    }
  } catch {}
  // On Windows "save" and "Save" are one folder: each file is listed once.
  const seen = new Set();
  return files.filter(rel => {
    const real = fs.realpathSync.native(path.join(gameDir, rel));
    return !seen.has(real) && seen.add(real);
  });
}

function backup(gameDir, dataDir, now = new Date()) {
  const files = listSaves(gameDir);
  if (!files.length) return { copied: 0, dir: null };
  const size = files.reduce((sum, rel) => { try { return sum + fs.statSync(path.join(gameDir, rel)).size; } catch { return sum; } }, 0);
  if (size > MAX_BYTES) return { copied: 0, dir: null, skipped: 'too large' };
  const base = path.join(dataDir, 'save-backups', crypto.createHash('sha256').update(path.resolve(gameDir)).digest('hex'));
  const dir = path.join(base, now.toISOString().replace(/[:.]/g, '-'));
  for (const rel of files) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.copyFileSync(path.join(gameDir, rel), path.join(dir, rel));
  }
  fs.writeFileSync(path.join(dir, 'game.txt'), path.resolve(gameDir), 'utf8');
  const old = fs.readdirSync(base).sort();
  for (const name of old.slice(0, Math.max(0, old.length - KEEP))) fs.rmSync(path.join(base, name), { recursive: true, force: true });
  return { copied: files.length, dir };
}

// The saves as they are now, and what changed since (a translation or an undo
// must never change one).
function snapshot(gameDir) {
  return new Map(listSaves(gameDir).map(rel => [rel, crypto.createHash('sha256').update(fs.readFileSync(path.join(gameDir, rel))).digest('hex')]));
}
function compare(gameDir, before) {
  const now = snapshot(gameDir);
  const changed = [...before].filter(([rel, hash]) => now.get(rel) !== hash).map(([rel]) => rel);
  return { count: before.size, changed };
}

module.exports = { backup, listSaves, snapshot, compare, KEEP };
