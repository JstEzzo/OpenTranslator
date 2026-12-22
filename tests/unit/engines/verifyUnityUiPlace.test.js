'use strict';
// Audit 2026-12-19: a Unity UI label is checked in its own object. The same
// word in another language's table, left as it was, is not "still original".
const assert = require('assert');
const { verifyApplied } = require('../../../src/core/backup/applyVerifier');
const label = (pathId, clean) => ({ id: 'ui_' + pathId, file: 'resources.assets', pathId, field: 'm_Text', original: clean, clean });
const other = { id: 'mb', file: 'ja.bundle', keys: ['CAB', '1', 4], original: 'Button', clean: 'Button' };
const run = disk => verifyApplied({ adapter: { extract: async () => ({ success: true, texts: disk }) }, targetDir: '.',
  texts: [label(7, 'Button')], translations: new Map([['ui_7', 'Botão']]) });
(async () => {
  const good = await run([label(7, 'Botão'), other]);
  assert.deepStrictEqual([good.present, good.missing, good.stillOriginal, good.verified], [1, 0, 0, true]);
  console.log('  ok   a label written in its object is verified');
  const bad = await run([label(7, 'Button'), label(8, 'Botão')]);
  assert.deepStrictEqual([bad.present, bad.missing, bad.verified], [0, 1, false]);
  console.log('  ok   a label not written is reported, even if the word is elsewhere');
  console.log('pass=2 fail=0');
})().catch(error => { console.log('  FAIL ' + error.message + '\npass=0 fail=1'); process.exitCode = 1; });
