'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const CoverageGuarantor = require('../src/core/coverageGuarantor');
const { extract } = require('../src/engines/rpgmaker/nativeTextData');

const knownReasons = new Set([
  'REPEATED_TRANSLATION', 'MODEL_OUTPUT_REQUIRES_REVIEW', 'MISSING_LANGUAGE_MODEL',
  'MODEL_TARGET_MISMATCH', 'INPUT_REQUIRES_REVIEW', 'UNSUPPORTED_SOURCE_LANGUAGE',
  'PLACEHOLDER_MISMATCH', 'PIVOT_OUTPUT_REQUIRES_REVIEW', 'PIVOT_FINAL_QA_REQUIRES_REVIEW'
]);

function summarizePending(request, response, status, currentTexts) {
  const classifier = new CoverageGuarantor();
  const currentById = new Map(currentTexts.map(text => [text.id, text]));
  const reasons = new Map(status.pending.map(({ id, reason }) => [id, reason]));
  const workerOutput = new Set(response.translations.map(({ id }) => id));
  const exclusions = {};
  const pendingByReason = {};
  const pending = [];
  for (const text of request.texts) {
    const recordedReason = reasons.get(text.id);
    const exclusion = classifier.exclusionReason(text);
    if (exclusion && !recordedReason && !workerOutput.has(text.id)) {
      exclusions[exclusion] = (exclusions[exclusion] || 0) + 1;
      continue;
    }
    // Local status only lists rejected/unfinished records; other emitted rows were accepted.
    if (workerOutput.has(text.id) && !recordedReason) continue;
    const reason = knownReasons.has(recordedReason)
      ? recordedReason : recordedReason ? 'UNRECOGNIZED_REPORTED_REASON' : 'NO_OUTPUT_OR_REJECTION_RECORD';
    const kind = text.nativeKind === 'messageBlock' ? 'messageBlock' : 'field';
    const file = path.basename(text.file || '');
    const current = currentById.get(text.id);
    const disk = !current ? 'KEY_NOT_FOUND'
      : current.original === text.original ? 'SOURCE_UNCHANGED_AT_KEY' : 'SOURCE_DIFFERENT_AT_KEY';
    const entry = {
      anchor: createHash('sha256').update(String(text.id)).digest('hex').slice(0, 16),
      file: /^[A-Za-z0-9_-]+\.json$/.test(file) ? file : '(unknown)',
      kind,
      reason,
      workerOutput: workerOutput.has(text.id),
      disk
    };
    pending.push(entry);
    pendingByReason[reason] = (pendingByReason[reason] || 0) + 1;
  }
  return { requested: request.texts.length, exclusions, pendingByReason, pending };
}

if (require.main === module) {
  const [, , jobDir, gameDir] = process.argv;
  if (!jobDir || !gameDir) throw new Error('Usage: node tools/audit-rpgmaker-pending.js JOB_DIRECTORY GAME_DIRECTORY');
  const read = name => JSON.parse(fs.readFileSync(path.join(jobDir, name + '.json'), 'utf8'));
  const current = extract(gameDir);
  if (!current) throw new Error('The selected directory has no RPG Maker data to compare.');
  const report = summarizePending(read('request'), read('response'), read('status'), current.texts);
  process.stdout.write(JSON.stringify(report, null, 2) + '\n');
}

module.exports = { summarizePending };
