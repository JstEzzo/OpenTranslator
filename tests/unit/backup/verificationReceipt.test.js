'use strict';
// Audit 2026-12-19: verify reads the texts back from a receipt of hashes.
const assert = require('assert');
const fs = require('fs'), os = require('os'), path = require('path'), zlib = require('zlib');
const keep = global.DATA_DIR;
global.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ot-receipt-'));
const Receipt = require('../../../src/core/backup/verificationReceipt');
const at = (line, clean) => ({ id: 'l' + line, file: 'a.txt', line, clean });
const texts = [at(1, 'Open the door'), at(2, 'Open the door'), { id: 'free', clean: 'Loose text' }, at(4, 'Not translated')];
const written = new Map([['l1', 'Abra a porta'], ['l2', 'Abra a porta'], ['free', 'Texto solto']]);
const check = disk => Receipt.check({ extract: async () => ({ texts: disk }) }, '.', Receipt.load('job_1'));
let passed = 0;
const ok = name => { passed++; console.log('  ok   ' + name); };
(async () => {
  const file = Receipt.save('job_1', Receipt.build(texts, written), { sl: 'en', tl: 'pt' });
  const raw = zlib.gunzipSync(fs.readFileSync(file)).toString('utf8');
  assert(!/door|porta|solto/.test(raw)); ok('the receipt has no game text');
  const free = { id: 'free', clean: 'Texto solto' };
  const good = await check([at(1, 'Abra a porta'), at(2, 'Abra a porta'), free, at(4, 'Not translated')]);
  assert.deepStrictEqual([good.verified, good.checked, good.present], [true, 3, 3]); ok('a game as written is verified');
  const bad = await check([at(1, 'Open the door'), at(2, 'Outra coisa'), free, at(9, 'Abra a porta')]);
  assert.deepStrictEqual([bad.verified, bad.present, bad.backToOriginal, bad.different, bad.ids], [false, 1, 1, 1, ['l1', 'l2']]);
  ok('each text is checked in its place: back to the original, or another text');
  assert.strictEqual((await check([])).verified, false); ok('a game that cannot be read is not verified');
  assert.strictEqual(Receipt.load('../x'), null); assert.strictEqual(Receipt.load('job_2'), null); ok('no receipt, or a bad job id: none');
  console.log(`pass=${passed} fail=0`);
})().catch(error => { console.log('  FAIL ' + error.stack + `\npass=${passed} fail=1`); process.exitCode = 1; })
  .finally(() => { fs.rmSync(global.DATA_DIR, { recursive: true, force: true }); global.DATA_DIR = keep; });
