'use strict';
// Audit 2026-12-21: a wrong line could only be fixed by editing the game by
// hand. Each translation now leaves a list of its lines (original, written
// text, why a line stayed pending) in the local data folder. A line corrected
// by the user wins over every other source in the next writes of that game.
//
// corrections.json, one entry per original line and target language:
//   { translated, previous }        the user's text, and what the game held before
//   { keepOriginal: true, previous } the user wants the original line
//   { undone: true, translated }     put back this text (null: pending) at the next
//                                    write, then forget the entry (settle)
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const TranslationQuality = require('./translationQuality');
const QAEngine = require('./qaEngine');

const VERSION = 1;
const MAX_LENGTH = 10000;
const gameIdentity = targetDir => crypto.createHash('sha256').update(path.resolve(targetDir)).digest('hex');
const language = tl => String(tl || '').replace(/_/g, '-').toLowerCase();

function fileFor(gameId, kind) {
  const name = crypto.createHash('sha256').update(String(gameId)).digest('hex').slice(0, 32);
  return path.join(global.DATA_DIR || path.resolve(__dirname, '../../../data'), 'line-review', `${name}.${kind}`);
}
function write(file, bytes) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temporary = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temporary, bytes);
  fs.renameSync(temporary, file);
}

function loadReview(gameId) {
  const file = fileFor(gameId, 'review.json.gz');
  if (!fs.existsSync(file)) return null;
  const review = JSON.parse(zlib.gunzipSync(fs.readFileSync(file)).toString('utf8'));
  return review.version === VERSION && Array.isArray(review.rows) ? review : null;
}

// reasons: id -> why the line is pending. dismissed: ids with nothing to
// translate; they are neither translated nor pending, so they are not listed.
function saveReview(gameId, { texts, translations, reasons = new Map(), dismissed = new Set(), sl, tl }) {
  const rows = [];
  for (const text of texts) {
    const source = text.clean || text.original;
    if (typeof source !== 'string' || !source.trim()) continue;
    const written = translations.get(text.id);
    const translated = typeof written === 'string' && written.trim() ? written : null;
    if (!translated && !text.keepOriginal && dismissed.has(text.id)) continue;
    const row = { id: text.id, file: text.file || text.subPath || '', source, translated };
    if (!translated && text.keepOriginal) row.kept = true;
    else if (!translated) row.reason = reasons.get(text.id) || 'sem tradução';
    if (text.original && text.original !== source) row.original = text.original;
    if (text.tokens?.length) row.tokens = text.tokens.map(({ id, token, type, raw }) => ({ id, token, type, raw }));
    rows.push(row);
  }
  if (!rows.length) return null;
  const file = fileFor(gameId, 'review.json.gz');
  write(file, zlib.gzipSync(JSON.stringify({ version: VERSION, sl, tl, savedAt: new Date().toISOString(), rows })));
  return file;
}

function loadChanges(gameId) {
  const file = fileFor(gameId, 'corrections.json');
  const stored = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
  return Array.isArray(stored?.lines) ? stored.lines : [];
}
const saveChanges = (gameId, lines) => write(fileFor(gameId, 'corrections.json'), JSON.stringify({ version: VERSION, lines }, null, 1));
const changesFor = (gameId, tl) => new Map(loadChanges(gameId).filter(line => line.tl === language(tl)).map(line => [line.source, line]));

function loadCorrections(gameId, tl) {
  return new Map([...changesFor(gameId, tl)].filter(([, line]) => !line.undone && !line.keepOriginal).map(([source, line]) => [source, line.translated]));
}
const loadKept = (gameId, tl) => new Set([...changesFor(gameId, tl)].filter(([, line]) => line.keepOriginal).map(([source]) => source));

// The undone lines were written: from here on they are ordinary lines again.
function settle(gameId, tl) {
  const lines = loadChanges(gameId), kept = lines.filter(line => !(line.undone && line.tl === language(tl)));
  if (kept.length !== lines.length) saveChanges(gameId, kept);
}

// The checks the pipeline applies, so a correction that is saved is written.
function problems(row, translated, tl) {
  const value = TranslationQuality.normalize(row.source, translated, tl);
  if (value.trim() === row.source.trim()) return ['SAME_AS_SOURCE'];
  const issues = [...TranslationQuality.inspect(row.original || row.source, value, tl).issues];
  const qa = QAEngine.validate(row.original || row.source, value, { expectedTokens: row.tokens });
  if (qa.qaStatus === 'fail') issues.push('GAME_CODES_CHANGED');
  if (!issues.length && !require('./scriptDetector').isTranslated(row.source, value, { targetLang: tl }).covered) issues.push('STILL_SOURCE_LANGUAGE');
  return [...new Set(issues)];
}

// The correction holds for every line of this game with the same original.
function findRow(gameId, { id, source }) {
  const review = loadReview(gameId);
  if (!review) return { refused: { ok: false, code: 'NO_REVIEW', error: 'Translate this game once to create the list of lines.' } };
  const row = review.rows.find(item => item.id === id && item.source === source);
  if (!row) return { refused: { ok: false, code: 'LINE_NOT_FOUND', error: 'This line is no longer in the list. Open the list again.' } };
  return { review, row };
}
// Replaces the entry of this line. `change` null removes it.
function saveChange(gameId, review, row, change) {
  const tl = language(review.tl);
  const lines = loadChanges(gameId).filter(line => !(line.source === row.source && line.tl === tl));
  if (change) lines.push({ source: row.source, tl, ...change, savedAt: new Date().toISOString() });
  saveChanges(gameId, lines);
  return { ok: true, lines: review.rows.filter(item => item.source === row.source).length };
}
// What the game held before the user's first change to the line. An entry of
// an older version did not record it; it is unknown once it was written.
function previousText(entry, row) {
  if (!entry) return { previous: row.translated };
  if (entry.undone) return { previous: entry.translated };
  if ('previous' in entry) return { previous: entry.previous };
  return entry.translated === row.translated ? {} : { previous: row.translated };
}

function correct(gameId, { id, source, translated }) {
  const { review, row, refused } = findRow(gameId, { id, source });
  if (refused) return refused;
  if (typeof translated !== 'string' || !translated.trim() || translated.length > MAX_LENGTH) {
    return { ok: false, code: 'INVALID_TEXT', error: 'Write the corrected text.' };
  }
  const issues = problems(row, translated, review.tl);
  if (issues.length) return { ok: false, code: 'REJECTED', issues, codes: (row.tokens || []).map(token => token.raw), error: 'The corrected text failed the checks: ' + issues.join(', ') };
  return saveChange(gameId, review, row, { translated, ...previousText(changesFor(gameId, review.tl).get(source), row) });
}

// This line goes back to the original language and stays there.
function keepOriginal(gameId, { id, source }) {
  const { review, row, refused } = findRow(gameId, { id, source });
  if (refused) return refused;
  return saveChange(gameId, review, row, { keepOriginal: true, ...previousText(changesFor(gameId, review.tl).get(source), row) });
}

// Takes back the user's change to one line; the rest of the game stays.
function undo(gameId, { id, source }) {
  const { review, row, refused } = findRow(gameId, { id, source });
  if (refused) return refused;
  const entry = changesFor(gameId, review.tl).get(source);
  if (!entry || entry.undone) return { ok: false, code: 'NOTHING_TO_UNDO', error: 'There is no change of yours to undo in this line.' };
  const before = previousText(entry, row);
  if (!('previous' in before)) return { ok: false, code: 'NO_PREVIOUS', error: 'This correction was made in an older version, which did not keep the earlier text. Write the text you want, or go back to the original.' };
  // Not written to the game yet: forgetting it is enough.
  return saveChange(gameId, review, row, before.previous === row.translated ? null : { undone: true, translated: before.previous });
}

function list(gameId, { filter = 'pending', query = '', offset = 0, limit = 50 } = {}) {
  const review = loadReview(gameId);
  if (!review) return { ok: true, available: false, rows: [], total: 0 };
  const changes = changesFor(gameId, review.tl);
  const corrections = new Map([...changes].filter(([, line]) => !line.undone && !line.keepOriginal).map(([source, line]) => [source, line.translated]));
  const wanted = String(query || '').trim().toLowerCase();
  const waiting = row => changes.has(row.source) && (changes.get(row.source).keepOriginal ? null : changes.get(row.source).translated) !== row.translated;
  const pending = row => !row.translated && !row.kept;
  const rows = review.rows.filter(row => (filter === 'all' || (filter === 'corrected' ? changes.has(row.source) : pending(row)))
    && (!wanted || row.source.toLowerCase().includes(wanted) || (row.translated || '').toLowerCase().includes(wanted)
      || (corrections.get(row.source) || '').toLowerCase().includes(wanted)));
  const from = Math.max(0, Math.trunc(Number(offset)) || 0), size = Math.min(200, Math.max(1, Math.trunc(Number(limit)) || 50));
  return { ok: true, available: true, sl: review.sl, tl: review.tl, savedAt: review.savedAt, total: rows.length,
    pending: review.rows.filter(pending).length,
    waiting: review.rows.filter(waiting).length,
    rows: rows.slice(from, from + size).map(row => ({ id: row.id, file: row.file, source: row.source, translated: row.translated,
      reason: row.reason || null, codes: (row.tokens || []).map(token => token.raw),
      correction: corrections.get(row.source) || null, waiting: waiting(row),
      keepOriginal: changes.get(row.source)?.keepOriginal === true, undone: changes.get(row.source)?.undone === true })) };
}

// id -> { source, translated } of the last translation, for a write that
// changes the corrected lines only and asks no translation service.
function previousLines(gameId, tl) {
  const review = loadReview(gameId);
  if (!review || language(review.tl) !== language(tl)) return null;
  const changes = changesFor(gameId, tl);
  return new Map(review.rows.map(row => {
    const change = changes.get(row.source);
    return [row.id, change?.undone ? { ...row, translated: change.translated } : row];
  }));
}

// A new version of a game in another folder starts from the lines of the old
// one: by place and text, or by text alone when it had a single translation.
// Returns a function text -> translation, or null without a usable list.
function carrySource(oldGameId, tl) {
  const lines = previousLines(oldGameId, tl);
  if (!lines) return null;
  const bySource = new Map();
  for (const { source, translated } of lines.values()) {
    if (translated) bySource.set(source, bySource.has(source) && bySource.get(source) !== translated ? null : translated);
  }
  return text => {
    const source = text.clean || text.original, same = lines.get(text.id);
    return (same?.source === source && same.translated) || bySource.get(source) || null;
  };
}
// The user's own corrections go along; those already made in the new version win.
function carryChanges(oldGameId, newGameId, tl) {
  const present = changesFor(newGameId, tl);
  const added = [...changesFor(oldGameId, tl).values()].filter(line => !line.undone && !present.has(line.source));
  if (added.length) saveChanges(newGameId, [...loadChanges(newGameId), ...added]);
  return added.length;
}

module.exports = { carrySource, carryChanges, gameIdentity, saveReview, loadReview, loadCorrections, loadKept, settle, correct, keepOriginal, undo, list, previousLines };
