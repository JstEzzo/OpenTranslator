'use strict';
// One way to extract, write and undo for formats that are read as a list of
// texts and written as whole files. A format module only answers
//   open(gameDir, options) -> { units, plan(changes), warnings, code, error }
//     units:   [{ file, key, value }]  file + key name one place in the game
//     plan:    Map(unit -> new text) -> [{ relative, bytes }]
//   bracketsAreText   true when "[...]" is never a code in that format
//   refuse(original, translated) -> reasons a text cannot be written there
// so backup, stale-source refusal, hashes and restoration are the same for all.
const fs = require('fs');
const path = require('path');
const BaseEngineAdapter = require('../../core/detection/baseEngineAdapter');
const BackupManager = require('../../core/backup/backupManager');
const CodeProtector = require('../../core/quality/codeProtector');
const Placeholders = require('../../core/quality/placeholderIntegrityValidator');
const { startApplyContract, resolveInsideRoot } = require('../../core/backup/applyContract');
const { rollbackResult } = require('../rollbackResult.js');

const unitId = (engine, unit) => `${engine}:${unit.file}:${unit.key}`;
const lookup = (translations, id) => (translations?.get ? translations.get(id) : translations?.[id]);

function refusal(format, original, translated) {
  const issues = [];
  if (!/[\r\n]/.test(original) && /[\r\n]/.test(translated)) issues.push('LINE_BREAK_ADDED');
  if (translated.includes('\0')) issues.push('NUL_CHARACTER');
  // Where a format has no "[code]", "[Leave the room]" is words: only the brackets must stay.
  const words = format.bracketsAreText ? text => text.replace(/[[\]]/g, ' ') : text => text;
  const brackets = text => text.replace(/[^[\]]/g, '');
  if (!Placeholders.validate(words(original), words(translated)).valid || (format.bracketsAreText && brackets(original) !== brackets(translated))) issues.push('GAME_CODES_CHANGED');
  return issues.concat(format.refuse ? format.refuse(original, translated) : []);
}

function extractDocument(format, gameDir, options, protector, engine) {
  const document = format.open(gameDir, options);
  const texts = document.units.map(unit => {
    const { protectedText, tokens } = protector.protect(unit.value, format.codes || engine);
    return { id: unitId(engine, unit), file: unit.file, key: unit.key, original: unit.value, clean: unit.value,
      protectedText, tokens, engine, format: format.id };
  });
  const warnings = document.warnings || [];
  if (!texts.length) {
    return { success: false, status: document.code || 'NO_DISPLAY_TEXT_FOUND', code: document.code,
      error: document.error || warnings.join(' ') || 'No text found in this format.', texts: [], count: 0, warnings, universeComplete: false };
  }
  return { success: true, texts, count: texts.length, warnings, universeComplete: false };
}

// The changes and the files they produce. Throws before anything is written.
function prepare(format, gameDir, texts, translations, options, protector, engine) {
  const wanted = [];
  for (const text of texts) {
    if (text.format !== format.id) continue;
    const translated = lookup(translations, text.id);
    if (typeof translated !== 'string' || !translated.trim()) continue;
    const value = protector.restore(translated, text.tokens || []).restoredText;
    if (value !== text.original) wanted.push({ text, value });
  }
  if (!wanted.length) return { count: 0, outputs: [] };
  const document = format.open(gameDir, options);
  const current = new Map(document.units.map(unit => [unitId(engine, unit), unit]));
  const changes = new Map();
  for (const { text, value } of wanted) {
    const unit = current.get(text.id);
    if (!unit || unit.value !== text.original) throw new Error('The source changed since extraction; extract again: ' + text.file);
    const issues = refusal(format, text.original, value);
    if (issues.length) throw new Error('Unsafe text for ' + text.file + ' ' + text.key + ': ' + issues.join(', '));
    changes.set(unit, value);
  }
  const outputs = document.plan(changes);
  for (const output of outputs) {
    if (!resolveInsideRoot(gameDir, output.relative)) throw new Error('Output escapes the game folder');
  }
  return { count: changes.size, outputs };
}

function applyDocument(format, gameDir, texts, translations, options, protector, engine, backupManager) {
  const { count, outputs } = prepare(format, gameDir, texts, translations, options, protector, engine);
  const contract = startApplyContract(gameDir, texts, { planFiles: outputs.map(output => output.relative) });
  if (!outputs.length) return contract.finish({ success: true, count: 0, modifiedFiles: [] });
  const target = output => path.join(gameDir, output.relative);
  const created = outputs.filter(output => !fs.existsSync(target(output)));
  const backup = backupManager.createSessionBackup(gameDir, outputs.filter(output => !created.includes(output)).map(target),
    { engine, sessionId: options.sessionId, createdFiles: created.map(output => output.relative) });
  if (!backup.success) return { success: false, count: 0, modifiedFiles: [], error: 'Backup failed; no files were modified: ' + backup.error };
  for (const output of outputs) {
    fs.writeFileSync(target(output), output.bytes);
    contract.wrote(output.relative, output.bytes);
  }
  return contract.finish({ success: true, count, modifiedFiles: outputs.map(target) });
}

class DocumentAdapter extends BaseEngineAdapter {
  constructor(id, name, format, declaration = {}) {
    super(id, name);
    this.format = format;
    this.declaration = declaration;
    this.transactional = true;
    this.codeProtector = new CodeProtector({ engine: format.codes || id });
    this.backupManager = new BackupManager({ backupDirName: `.opent_${id}_backup` });
  }

  getDetailedDeclaration() {
    return { ...super.getDetailedDeclaration(), staticTranslation: true, placeholders: true, ...this.declaration };
  }

  getCapabilities() {
    return { ...super.getCapabilities(), staticFiles: true, strategy: this.name };
  }

  async extract(gameDir, options = {}) { return extractDocument(this.format, gameDir, options, this.codeProtector, this.id); }
  refusedTranslation(text, translated) { return refusal(this.format, text.original, translated); }

  planApply(gameDir, texts, translations, options = {}) {
    return prepare(this.format, gameDir, texts, translations, options, this.codeProtector, this.id).outputs.map(output => output.relative);
  }

  async apply(gameDir, texts, translations, options = {}) {
    return applyDocument(this.format, gameDir, texts, translations, options, this.codeProtector, this.id, this.backupManager);
  }

  async rollback(gameDir, options = {}) {
    return rollbackResult(this.backupManager.restoreSessionBackup(gameDir, options.sessionId ? { sessionId: options.sessionId } : {}), this.id);
  }
}

// Texts are replaced by position, so every other byte stays as it was.
function replaceRanges(content, ranges) {
  let out = '', at = 0;
  for (const { start, end, text } of [...ranges].sort((a, b) => a.start - b.start)) {
    out += content.slice(at, start) + text;
    at = end;
  }
  return out + content.slice(at);
}

module.exports = { DocumentAdapter, extractDocument, prepare, applyDocument, refusal, replaceRanges };
