'use strict';
// data/local-translation.json can point to folders that were moved or deleted.
// A missing CUDA folder must fall back to the CPU instead of crashing the worker
// with "WinError 3"; missing models must stop with a clear error before the
// worker starts. The user's config file is never rewritten.
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const childProcess = require('node:child_process');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'opent-local-preflight-'));
global.DATA_DIR = root;
global.ROOT = path.resolve(__dirname, '../..');
const warnings = [];
global.log = (level, message) => { if (level === 'warn') warnings.push(message); };
const gone = path.join(root, 'moved-away');
const modelDir = name => { const dir = path.join(root, name); fs.mkdirSync(dir); return dir; };

const spawned = [];
const originalSpawn = childProcess.spawn;
childProcess.spawn = (_binary, args) => {
  const configFile = args[args.indexOf('--config') + 1];
  spawned.push(JSON.parse(fs.readFileSync(configFile, 'utf8')));
  const request = JSON.parse(fs.readFileSync(args[args.indexOf('--request') + 1], 'utf8'));
  const child = new EventEmitter();
  child.stdout = new EventEmitter(); child.stderr = new EventEmitter(); child.kill = () => {};
  queueMicrotask(() => {
    fs.writeFileSync(args[args.indexOf('--response') + 1], JSON.stringify({
      translations: request.texts.map(row => ({ id: row.id, translated: 'Opções' })), pending: [], stats: {},
    }));
    child.emit('close', 0);
  });
  return child;
};

let pass = 0;
(async () => {
  const local = require('../../src/translation/localTranslation');
  const texts = [{ id: 'a', original: 'Options', clean: 'Options' }];

  // 1. Missing CUDA folder: runs on the CPU and warns; the user's file is unchanged.
  const working = path.join(root, 'working.json');
  const workingConfig = {
    python: 'unused-test-worker', device: 'cuda',
    dllDirectories: [path.join(gone, 'nvidia', 'cublas', 'bin')],
    languageDetectionDirectory: path.join(gone, 'language-detection-runtime'),
    models: { en: { source: modelDir('en-source'), converted: modelDir('en-converted') } },
  };
  fs.writeFileSync(working, JSON.stringify(workingConfig));
  const before = fs.readFileSync(working, 'utf8');
  const result = await local.translateBatch(texts, 'en', 'pt-BR', [], null, { localTranslationConfig: working });
  assert.equal(result.get('a'), 'Opções');
  assert.equal(spawned.length, 1);
  assert.equal(spawned[0].device, 'cpu');
  assert.deepEqual(spawned[0].dllDirectories, []);
  assert.equal(spawned[0].languageDetectionDirectory, undefined);
  assert(warnings.some(text => /CUDA library folder not found/.test(text)));
  assert.equal(fs.readFileSync(working, 'utf8'), before, 'the user config must not be rewritten');
  pass++;

  // 2. Missing models: clear error with the paths, and the worker never starts.
  const broken = path.join(root, 'broken.json');
  fs.writeFileSync(broken, JSON.stringify({ ...workingConfig,
    models: { ja: { source: path.join(gone, 'opus-ja-pt-source'), converted: path.join(gone, 'opus-ja-pt-int8') } } }));
  await assert.rejects(
    local.translateBatch(texts, 'ja', 'pt-BR', [], null, { localTranslationConfig: broken }),
    error => error.code === 'LOCAL_PROVIDER_UNAVAILABLE' && /missing/.test(error.message) &&
      error.missingPaths.length === 2 && error.missingPaths[0].includes('opus-ja-pt-source'));
  assert.equal(spawned.length, 1, 'the worker must not start without models');
  pass++;

  // 3. The check itself: no models at all and an absolute Python that is gone.
  const { missing } = local.prepareLocalConfig({ python: path.join(gone, 'python.exe') }, 'auto');
  assert(missing.some(item => item.startsWith('Python')));
  assert(missing.some(item => item.startsWith('models')));
  pass++;

  console.log(`pass=${pass} fail=0`);
})().catch(error => { console.error(error); console.log(`pass=${pass} fail=1`); process.exitCode = 1; })
  .finally(() => { childProcess.spawn = originalSpawn; fs.rmSync(root, { recursive: true, force: true }); });
