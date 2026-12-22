'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const normalize = value => String(value ?? '').normalize('NFC').replace(/\s+/g, ' ').trim();

function compare(expected, observed) {
  return expected.map(row => {
    const matches = observed.filter(item => item.id === row.id && item.scene === row.scene);
    const match = matches.length === 1 ? matches[0] : null;
    const value = normalize(match?.text);
    const target = normalize(row.translation);
    const source = normalize(row.original);
    let result = 'UNOBSERVED';
    if (matches.length > 1) result = 'AMBIGUOUS';
    if (value && target && value === target) result = target === source ? 'IDENTITY' : 'MATCH';
    else if (value && value === source) result = 'SOURCE_VISIBLE';
    else if (value) result = 'DIFFERENT';
    const sourceKind = ['JSON', 'SCRIPT', 'IMAGE', 'DYNAMIC'].includes(row.sourceKind) ? row.sourceKind : 'UNKNOWN';
    return { id: row.id, scene: row.scene, file: row.file, sourceKind, result,
      expected: row.translation, capture: match?.capture, region: match?.region,
      diskEvidence: row.diskEvidence, loadEvidence: match?.loadEvidence,
      method: match?.method, observed: match?.text, confidence: match?.confidence };
  });
}

function diagnose(rows) {
  return rows.filter(row => row.result !== 'MATCH' && row.result !== 'IDENTITY').map(row => {
    const next = row.sourceKind === 'IMAGE' && row.result === 'SOURCE_VISIBLE'
      ? 'Check the active bitmap, review its OCR regions, and test a localized PNG in a copy.'
      : row.result === 'SOURCE_VISIBLE'
      ? 'Check active locale, plugin draw calls and image assets for this scene.'
      : 'Capture the same screen and confirm the element identity before diagnosing coverage.';
    return { id: row.id, scene: row.scene, file: row.file, next };
  });
}

function capture({ pid, executable, startedUtc, directory, clientOnly = false }) {
  if (process.platform !== 'win32') throw new Error('Window capture requires Windows.');
  if (!Number.isSafeInteger(pid) || pid < 1 || !Number.isFinite(Date.parse(startedUtc))) {
    throw new Error('Provide the authorized PID and its UTC start time.');
  }
  const expected = fs.realpathSync(executable);
  if (path.extname(expected).toLowerCase() !== '.exe') throw new Error('Expected an executable.');
  const output = path.resolve(directory);
  fs.mkdirSync(output);
  const screenshot = path.join(output, 'window.png');
  const result = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-File',
    path.join(__dirname, '../../../resources/captureGameWindow.ps1')], {
    env: { ...process.env, OPENT_WINDOW_PID: String(pid), OPENT_WINDOW_EXE: expected,
      OPENT_WINDOW_START: new Date(startedUtc).toISOString(), OPENT_WINDOW_PNG: screenshot,
      OPENT_WINDOW_CLIENT_ONLY: clientOnly ? '1' : '0' },
    timeout: 12000, windowsHide: true, encoding: 'utf8'
  });
  if (result.error || result.status !== 0) throw new Error(result.error?.message || result.stderr.trim() || 'Window capture failed.');
  const image = fs.readFileSync(screenshot);
  const report = { ...JSON.parse(result.stdout), pid, startedUtc, executable: expected,
    screenshot, sha256: crypto.createHash('sha256').update(image).digest('hex'),
    capturedAt: new Date().toISOString(), state: 'PARTIAL' };
  fs.writeFileSync(path.join(output, 'observation.json'), JSON.stringify(report, null, 2), { flag: 'wx' });
  return report;
}

async function translateCapture(report, source, target) {
  const findings = await require('../images/imageTranslationService').recognizeScreenshot(report.screenshot, source);
  const unique = [...new Set(findings.map(({ text }) => normalize(text)).filter(Boolean))];
  const rows = unique.map((text, index) => ({ id: String(index), original: text, clean: text }));
  // Offline translation was removed: captured text goes to the service chosen in Settings.
  const engine = require('../../services/cache').loadCfg().engine || require('../../translation/offlineDisabled').DEFAULT_ENGINE;
  const translations = rows.length
    ? await require('../../translation/translator').translateBatch(rows, source, target, engine, [], null, { allowProviderFallback: false })
    : new Map();
  const byText = new Map(rows.map(row => [row.clean, translations.get(row.id)]));
  const entries = findings.map(finding => ({ ...finding, translation: byText.get(normalize(finding.text)) ?? null }));
  return { ...report, source, target, provider: engine, offline: false, state: 'PARTIAL',
    coverage: 'CAPTURE_ONLY',
    counts: { observed: entries.length, unique: rows.length,
      translated: entries.filter(entry => entry.translation !== null).length },
    entries };
}

module.exports = { capture, compare, diagnose, translateCapture };
