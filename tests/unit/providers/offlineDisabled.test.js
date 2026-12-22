'use strict';
// Offline translation (local Marian models) was removed on 2026-12-05. Saved
// settings that still choose it are read as Google, and every path that asks
// for it gets OFFLINE_TRANSLATION_DISABLED instead of a crash or a silent switch.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'opent-offline-disabled-'));
global.ROOT = path.resolve(__dirname, '../../..');
global.DATA_DIR = root;
global.CFG_PATH = path.join(root, 'openT.json');
global.log = () => {};

let pass = 0;
(async () => {
  const Offline = require('../../../src/translation/offlineDisabled');
  const repo = path.resolve(__dirname, '../../..');

  // 1. Old saved settings: the offline choice is read as Google; the rest is kept.
  fs.writeFileSync(global.CFG_PATH, JSON.stringify({ engine: 'local_marian', sl: 'ja', tl: 'pt', theme: { accent: '#123456' } }));
  const cfg = require('../../../src/services/cache').loadCfg();
  assert.equal(cfg.engine, 'google');
  assert.equal(cfg.sl, 'ja');
  assert.equal(cfg.tl, 'pt');
  assert.deepEqual(cfg.theme, { accent: '#123456' });
  assert.deepEqual(Offline.migrateConfig({ engine: 'deepl' }), { engine: 'deepl' });
  pass++;

  // 2. The translator refuses the offline provider with the explicit message.
  const translator = require('../../../src/translation/translator');
  await assert.rejects(translator.translateBatch([{ id: 'a', original: 'Hello', clean: 'Hello' }], 'en', 'pt', 'local_marian', [], null, {}),
    error => error.code === Offline.CODE && /offline foi desativada/.test(error.message));
  await assert.rejects(translator.translateSingle('Hello', 'en', 'pt', 'local_marian'),
    error => error.code === Offline.CODE);
  pass++;

  // 3. The pipeline answers before touching the game.
  const Pipeline = require('../../../src/core/translationPipeline');
  for (const options of [{ offline: true }, { provider: 'local_marian' }, { engine: 'local_marian' }]) {
    const result = await new Pipeline().run(root, { sl: 'en', tl: 'pt', ...options });
    assert.equal(result.success, false);
    assert.equal(result.status, Offline.CODE);
    assert.equal(result.error, Offline.MESSAGE);
  }
  pass++;

  // 4. The offline worker and its loader are gone, and nothing loads them.
  assert(!fs.existsSync(path.join(repo, 'src/translation/localTranslation.js')));
  assert(!fs.existsSync(path.join(repo, 'resources/local_translation_worker.py')));
  for (const file of ['src/core/images/imageTranslationService.js', 'src/core/running/gameObservation.js', 'src/cli/main.js', 'src/translation/translator.js']) {
    assert.doesNotMatch(fs.readFileSync(path.join(repo, file), 'utf8'), /localTranslation['"]|local-translation\.json/, file);
  }
  pass++;

  console.log('pass=' + pass + ' fail=0');
})().catch(error => { console.error(error); console.log('pass=' + pass + ' fail=1'); process.exitCode = 1; })
  .finally(() => { try { fs.rmSync(root, { recursive: true, force: true }); } catch (_) { /* temp only */ } });
