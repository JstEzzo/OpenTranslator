'use strict';

const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const childProcess = require('node:child_process');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'opent-marian-recovery-'));
const config = path.join(root, 'local-translation.json');
// Synthetic model folders: the provider now checks that configured models exist.
const modelDir = name => { const dir = path.join(root, name); fs.mkdirSync(dir); return dir; };
fs.writeFileSync(config, JSON.stringify({ python: 'unused-test-worker',
  models: { en: { source: modelDir('en-source'), converted: modelDir('en-converted') } } }));
global.DATA_DIR = root;

const calls = [];
const originalSpawn = childProcess.spawn;
childProcess.spawn = (_binary, args) => {
  const request = JSON.parse(fs.readFileSync(args[2], 'utf8'));
  calls.push(request);
  const child = new EventEmitter();
  child.stdout = new EventEmitter();
  child.stderr = new EventEmitter();
  setImmediate(() => {
    const result = request.decodeProfile === 'recovery-v1' ? {
      translations: [{ id: 'repeat', translated: 'Abra a porta.' }, { id: 'variable', translated: 'Abra a porta.' }],
      pending: []
    } : {
      translations: [{ id: 'good', translated: 'Feche a janela.' }],
      pending: [
        { id: 'repeat', reason: 'REPEATED_TRANSLATION' },
        { id: 'variable', reason: 'MODEL_OUTPUT_UNCHANGED' },
        { id: 'incompatible', reason: 'PLACEHOLDER_MISMATCH' },
        ...request.texts.filter(row => row.id.startsWith('later-'))
          .map(row => ({ id: row.id, reason: 'MODEL_OUTPUT_REQUIRES_REVIEW' }))
      ]
    };
    fs.writeFileSync(args[4], JSON.stringify({ ...result, stats: {} }));
    child.emit('close', 0);
  });
  return child;
};
const { translateBatch } = require('../../src/translation/localTranslation');
childProcess.spawn = originalSpawn;

(async () => {
  const rows = [
    { id: 'good', original: 'Close the window.' },
    { id: 'repeat', original: 'Open the door.' },
    { id: 'variable', original: 'Open door \\V[1].' },
    { id: 'incompatible', original: 'Close door \\V[2].' }
  ];
  const laterRows = Array.from({ length: 60 }, (_, index) => ({
    id: 'later-' + index, original: 'Read page ' + index + '.'
  }));
  const batches = [];
  const result = await translateBatch([...rows, ...laterRows], 'en', 'pt-BR', {}, batch => batches.push(batch));
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[1].texts.map(row => row.id), ['repeat', 'variable', ...laterRows.map(row => row.id)]);
  assert.equal(calls[1].decodeProfile, 'recovery-v1');
  assert.deepEqual([...result.keys()], ['good', 'repeat']);
  assert(result.pendingTranslations.slice(0, 2).every(row => row.reason.includes('PLACEHOLDER_MISMATCH')));
  assert.deepEqual(result.pendingTranslations.map(row => row.id), ['variable', 'incompatible', ...laterRows.map(row => row.id)]);
  assert.equal(batches.length, 1);
  console.log('pass=7 fail=0');
})().catch(error => { console.error(error); process.exitCode = 1; })
  .finally(() => fs.rmSync(root, { recursive: true, force: true }));
