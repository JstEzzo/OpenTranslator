'use strict';
// Audit 2026-12-21: a wrong line could only be fixed by editing the game by
// hand. Each translation now leaves a list of its lines (original, written
// text, why a line stayed pending) in the local data folder. A line corrected
// by the user wins over every other source in the next writes of that game.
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
    if (!translated && dismissed.has(text.id)) continue;
    const row = { id: text.id, file: text.file || text.subPath || '', source, translated };
    if (!translated) row.reason = reasons.get(text.id) || 'sem tradução';
    if (text.original && text.original !== source) row.original = text.original;
    if (text.tokens?.length) row.tokens = text.tokens.map(({ id, token, type, raw }) => ({ id, token, type, raw }));
    rows.push(row);
  }
  if (!rows.length) return null;
  const file = fileFor(gameId, 'review.json.gz');
  write(file, zlib.gzipSync(JSON.stringify({ version: VERSION, sl, tl, savedAt: new Date().toISOString(), rows })));
  return file;
}

function loadCorrections(gameId, tl) {
  const file = fileFor(gameId, 'corrections.json');
  if (!fs.existsSync(file)) return new Map();
  const stored = JSON.parse(fs.readFileSync(file, 'utf8'));
  return new Map((stored.lines || []).filter(line => line.tl === language(tl)).map(line => [line.source, line.translated]));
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
function correct(gameId, { id, source, translated }) {
  const review = loadReview(gameId);
  if (!review) return { ok: false, code: 'NO_REVIEW', error: 'Translate this game once to create the list of lines.' };
  const row = review.rows.find(item => item.id === id && item.source === source);
  if (!row) return { ok: false, code: 'LINE_NOT_FOUND', error: 'This line is no longer in the list. Open the list again.' };
  if (typeof translated !== 'string' || !translated.trim() || translated.length > MAX_LENGTH) {
    return { ok: false, code: 'INVALID_TEXT', error: 'Write the corrected text.' };
  }
  const issues = problems(row, translated, review.tl);
  if (issues.length) return { ok: false, code: 'REJECTED', issues, codes: (row.tokens || []).map(token => token.raw), error: 'The corrected text failed the checks: ' + issues.join(', ') };
  const file = fileFor(gameId, 'corrections.json');
  const stored = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : { version: VERSION, lines: [] };
  const tl = language(review.tl);
  stored.lines = stored.lines.filter(line => !(line.source === source && line.tl === tl));
  stored.lines.push({ source, translated, tl, savedAt: new Date().toISOString() });
  write(file, JSON.stringify(stored, null, 1));
  return { ok: true, lines: review.rows.filter(item => item.source === source).length };
}

function list(gameId, { filter = 'pending', query = '', offset = 0, limit = 50 } = {}) {
  const review = loadReview(gameId);
  if (!review) return { ok: true, available: false, rows: [], total: 0 };
  const corrections = loadCorrections(gameId, review.tl);
  const wanted = String(query || '').trim().toLowerCase();
  const waiting = row => corrections.has(row.source) && corrections.get(row.source) !== row.translated;
  const rows = review.rows.filter(row => (filter === 'all' || (filter === 'corrected' ? corrections.has(row.source) : !row.translated))
    && (!wanted || row.source.toLowerCase().includes(wanted) || (row.translated || '').toLowerCase().includes(wanted)
      || (corrections.get(row.source) || '').toLowerCase().includes(wanted)));
  const from = Math.max(0, Math.trunc(Number(offset)) || 0), size = Math.min(200, Math.max(1, Math.trunc(Number(limit)) || 50));
  return { ok: true, available: true, sl: review.sl, tl: review.tl, savedAt: review.savedAt, total: rows.length,
    pending: review.rows.filter(row => !row.translated).length,
    waiting: review.rows.filter(waiting).length,
    rows: rows.slice(from, from + size).map(row => ({ id: row.id, file: row.file, source: row.source, translated: row.translated,
      reason: row.reason || null, codes: (row.tokens || []).map(token => token.raw),
      correction: corrections.get(row.source) || null, waiting: waiting(row) })) };
}

// id -> { source, translated } of the last translation, for a write that
// changes the corrected lines only and asks no translation service.
function previousLines(gameId, tl) {
  const review = loadReview(gameId);
  if (!review || language(review.tl) !== language(tl)) return null;
  return new Map(review.rows.map(row => [row.id, row]));
}

module.exports = { gameIdentity, saveReview, loadReview, loadCorrections, correct, list, previousLines };
