'use strict';
// What each translation left in the game, file by file. Without it, a new
// version of the game unpacked over a translated one looked like our own
// translation, and undoing that translation put the old files over the new
// ones. The record is `written.json`, inside the backup session it describes.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const FILE = 'written.json';
const slash = value => String(value).replace(/\\/g, '/');
const identity = value => process.platform === 'win32' ? slash(value).toLowerCase() : slash(value);
// Plugins of ours are installed and updated outside a translation too.
const isOurs = rel => /(^|\/)opentranslator[^/]*(\/|\.js$)/i.test(slash(rel));
const listsPlugins = rel => /(^|\/)(plugins\.js|index\.html|override\.cfg)$/i.test(slash(rel));

function hash(file) {
  const digest = crypto.createHash('sha256'), buffer = Buffer.allocUnsafe(1024 * 1024), handle = fs.openSync(file, 'r');
  try {
    for (let read; (read = fs.readSync(handle, buffer, 0, buffer.length, null)) > 0;) digest.update(buffer.subarray(0, read));
  } finally { fs.closeSync(handle); }
  return digest.digest('hex');
}
// The lists of plugins are compared without the entries of our own plugins.
// In Godot the list is override.cfg.
function fingerprint(file, rel) {
  if (!listsPlugins(rel)) return hash(file);
  let text = fs.readFileSync(file, 'utf8');
  if (/plugins\.js$/i.test(rel)) {
    try {
      text = JSON.stringify(JSON.parse(text.slice(text.indexOf('['), text.lastIndexOf(']') + 1))
        .filter(item => !/^OpenTranslator/.test(item?.name || '')));
    } catch { /* not a list we know: compared as it is */ }
  } else if (/\.cfg$/i.test(rel)) {
    text = text.split(/\r?\n/).filter(line => line.trim() && line.trim() !== '[autoload]' && !/^OpenTranslator\w*=/.test(line)).join('\n');
  } else text = text.replace(/<script\b[^>]*OpenTranslator[^>]*><\/script>\s*/gi, '');
  return crypto.createHash('sha256').update(text).digest('hex');
}

const sessionDir = (gameDir, manager, sessionId) => path.join(gameDir, manager.backupDirName, 'sessions', sessionId);
const readJson = file => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } };

// Every session of every store, newest first, with its whole manifest.
function sessions(gameDir, managers) {
  return [...managers].flatMap(manager => manager.listSessions(gameDir).map(({ sessionId, createdAt }) => {
    const dir = sessionDir(gameDir, manager, sessionId);
    return { manager, sessionId, createdAt, dir, metadata: readJson(path.join(dir, 'metadata.json')) || { files: [], createdFiles: [] } };
  })).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

// Called when a translation ends: the sessions it made (since) get their record.
function record(gameDir, managers, since) {
  for (const { dir, metadata, createdAt } of sessions(gameDir, managers)) {
    if (createdAt < since) continue;
    const files = {};
    for (const rel of [...metadata.files.map(file => file.relPath), ...(metadata.createdFiles || [])]) {
      const file = path.join(gameDir, rel);
      if (fs.existsSync(file) && !isOurs(rel)) files[slash(rel)] = fingerprint(file, rel);
    }
    const temporary = path.join(dir, FILE + '.pending');
    fs.writeFileSync(temporary, JSON.stringify({ files }));
    fs.renameSync(temporary, path.join(dir, FILE));
  }
}

// Sessions older than this record: the job's result kept the hash of each file.
function fromCheckpoint(sessionId) {
  const evidence = require('../jobs/jobSystem').loadCheckpoint(sessionId)?.result?.fileEvidence;
  return Array.isArray(evidence) ? Object.fromEntries(evidence.filter(item => !listsPlugins(item.file)).map(item => [slash(item.file), item.sha256])) : null;
}

// Files of the game that are neither what the last translation wrote nor the
// original it replaced: somebody else changed them since, as an update does.
function changedSince(gameDir, managers) {
  const seen = new Set(), changed = [];
  for (const { sessionId, dir, metadata } of sessions(gameDir, managers)) {
    const written = readJson(path.join(dir, FILE))?.files || fromCheckpoint(sessionId);
    const created = new Set(metadata.createdFiles || []);
    for (const rel of [...metadata.files.map(file => file.relPath), ...created]) {
      if (seen.has(identity(rel))) continue;
      seen.add(identity(rel));
      const expected = written?.[slash(rel)], file = path.join(gameDir, rel);
      if (!expected || isOurs(rel) || !fs.existsSync(file)) continue;
      const now = fingerprint(file, rel);
      if (now === expected || require('../../engines/unity/installSpeed').explains(file, expected)) continue;
      const original = path.join(dir, 'original', rel);
      if (!created.has(rel) && fs.existsSync(original) && now === fingerprint(original, rel)) continue;
      changed.push(slash(rel));
    }
  }
  return changed;
}

module.exports = { record, changedSince, sessions, hash, fingerprint, identity, isOurs };
