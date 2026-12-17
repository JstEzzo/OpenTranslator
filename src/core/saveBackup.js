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
  return [...new Set(files)];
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

module.exports = { backup, listSaves, KEEP };
