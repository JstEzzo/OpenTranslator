'use strict';
// Audit 2026-12-09: Papago was the bottleneck of the "multi" rotation once
// Google blocked (one request a second, 4–5 texts per request, two requests
// per batch for Portuguese). Batches are now bigger, and a misaligned answer
// is retried in halves instead of one text at a time. Synthetic texts and a
// mocked HTTP layer only.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'opent-papago-split-'));
global.DATA_DIR = path.join(root, 'state');
global.ROOT = path.resolve(__dirname, '../../..');
global.CFG_PATH = path.join(global.DATA_DIR, 'config.json');
global.log = () => {};
fs.mkdirSync(global.DATA_DIR, { recursive: true });

const http = require('../../../src/core/providers/providerHttp');
const Gateway = require('../../../src/core/providers/providerGateway');
const translator = require('../../../src/translation/translator');
const plan = require('../../../src/translation/papagoBatchPlan');
const { PROVIDER_GROUP_SIZE } = require('../../../src/translation/providerRotation');

let pass = 0;
let fail = 0;
async function check(name, fn) {
  try { await fn(); pass++; console.log('  ok   ' + name); }
  catch (error) { fail++; console.log('  FAIL ' + name + '\n       ' + (error.stack || error.message)); }
}

(async () => {
  const priorPost = http.post;
  Gateway.papagoMinIntervalMs = 0;

  await check('rotation gives Papago one full batch per piece of work', async () => {
    assert.ok(plan.BATCH_TEXTS >= 10, 'batch of at least 10 texts');
    assert.equal(PROVIDER_GROUP_SIZE.papago, plan.BATCH_TEXTS);
    const entries = Array.from({ length: plan.BATCH_TEXTS }, (_, i) => ['合成の台詞その' + i + 'です。', [{ id: String(i) }]]);
    assert.deepStrictEqual(plan(entries, 'ja').map(batch => batch.length), [plan.BATCH_TEXTS]);
  });

  await check('a misaligned answer is retried in halves, not text by text', async () => {
    const requests = [];
    http.post = async request => {
      const text = new URLSearchParams(request.body).get('text');
      requests.push(text);
      const lines = text.split('\n---\n');
      // Synthetic service: merges any request with more than 4 texts.
      const answer = lines.length > 4 ? lines.map((_, i) => 'Line ' + i).join(' ') : lines.map(line => 'EN ' + line).join('\n---\n');
      return { status: 200, headers: {}, body: JSON.stringify({ translatedText: answer }) };
    };
    const rows = Array.from({ length: plan.BATCH_TEXTS }, (_, i) => ({ id: 'r' + i, clean: '合成の台詞その' + i + 'です。' }));
    const result = await translator.translateBatch(rows, 'ja', 'en', 'papago', [], null, { allowProviderFallback: false });
    for (const row of rows) assert.equal(result.get(row.id), 'EN ' + row.clean, row.id);
    assert.ok(requests.length < rows.length, `${requests.length} requests for ${rows.length} texts`);
  });

  http.post = priorPost;
  try { require('../../../src/services/cache').closeDb(); } catch (_) {}
  try { fs.rmSync(root, { recursive: true, force: true }); } catch (_) { /* SQLite handle on Windows; temp dir */ }
  console.log(`pass=${pass} fail=${fail}`);
  process.exitCode = fail ? 1 : 0;
})();
