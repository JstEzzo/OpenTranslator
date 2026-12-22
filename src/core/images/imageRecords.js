'use strict';
// What is known about each picture (state, review, preview) and what was read
// from each page, all in one file: image-translation/records.sqlite. Before
// 2026-12-22 every picture had its own JSON file named with a 64-digit code,
// and listing one game created hundreds of them.
const fs = require('node:fs');
const path = require('node:path');

const FILE = 'records.sqlite';
const LEGACY = /^([a-f0-9]{64})\.json$/;
const PAGE = /^(.+)\.read6\.json$/;
const folder = dataDir => path.join(dataDir, 'image-translation');

let current = null;
// Opens the file for the (synchronous) work and closes it: a handle kept open
// would block moving or deleting the folder on Windows. Nested calls share it.
function session(dataDir, work) {
  if (current) {
    if (current.dataDir !== dataDir) throw new Error('Image records already open for another folder.');
    return work(current);
  }
  const dir = folder(dataDir);
  fs.mkdirSync(dir, { recursive: true });
  const Database = require('better-sqlite3');
  const db = new Database(path.join(dir, FILE));
  try {
    db.exec('CREATE TABLE IF NOT EXISTS images (id TEXT PRIMARY KEY, json TEXT NOT NULL);' +
      'CREATE TABLE IF NOT EXISTS pages (hash TEXT PRIMARY KEY, json TEXT NOT NULL);');
    current = { dataDir, db };
    return db.transaction(() => work(current)).immediate();
  } finally { current = null; db.close(); }
}

// Moves JSON files into a table. A file is removed only after the table holds
// it; an unreadable one stays where it is. The table wins over an older file.
function absorb(dataDir, table, key, dir, pattern) {
  if (!fs.existsSync(dir)) return 0;
  const found = fs.readdirSync(dir).flatMap(name => {
    const id = pattern.exec(name)?.[1];
    if (!id) return [];
    const file = path.join(dir, name);
    try {
      const json = fs.readFileSync(file, 'utf8');
      JSON.parse(json);
      return [{ id, file, json }];
    } catch { return []; }
  });
  if (!found.length) return 0;
  session(dataDir, ({ db }) => {
    const insert = db.prepare(`INSERT OR IGNORE INTO ${table} (${key}, json) VALUES (?, ?)`);
    for (const row of found) insert.run(row.id, row.json);
  });
  for (const row of found) fs.rmSync(row.file, { force: true });
  return found.length;
}

const migrated = new Set();
function images(dataDir) {
  if (!current && !migrated.has(dataDir)) {
    absorb(dataDir, 'images', 'id', folder(dataDir), LEGACY);
    migrated.add(dataDir);
  }
  return {
    get: id => session(dataDir, ({ db }) => {
      const row = db.prepare('SELECT json FROM images WHERE id = ?').get(id);
      return row ? JSON.parse(row.json) : null;
    }),
    save: item => session(dataDir, ({ db }) => {
      db.prepare('INSERT OR REPLACE INTO images (id, json) VALUES (?, ?)').run(item.id, JSON.stringify(item));
      return item;
    }),
    all: () => session(dataDir, ({ db }) => db.prepare('SELECT json FROM images').all().map(row => JSON.parse(row.json))),
    // Many reads and writes with the file opened once.
    together: work => session(dataDir, work)
  };
}

// Pages are read by a worker that writes files in a work folder; they are
// taken into the table as they get ready.
function pages(dataDir) {
  return {
    absorb: dir => absorb(dataDir, 'pages', 'hash', dir, PAGE),
    get: hash => session(dataDir, ({ db }) => {
      const row = db.prepare('SELECT json FROM pages WHERE hash = ?').get(hash);
      return row ? JSON.parse(row.json) : null;
    })
  };
}

module.exports = { images, pages, FILE };
