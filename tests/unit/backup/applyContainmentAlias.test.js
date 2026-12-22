'use strict';
// resolveInsideRoot must resolve the root and the target the same way. A
// backup root that does not exist yet, reached through an alias of its parent
// (a junction here; an 8.3 name such as RUNNER~1 or a subst drive on CI), was
// compared lexically against a physically resolved target and every valid
// backup path was refused ("Invalid path in the transaction backup plan").
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { resolveInsideRoot } = require('../../../src/core/backup/applyContract');

const base = fs.mkdtempSync(path.join(os.tmpdir(), 'ot-contain-alias-'));
let pass = 0;
try {
  const real = path.join(base, 'real');
  const outside = path.join(base, 'outside');
  fs.mkdirSync(real);
  fs.mkdirSync(outside);
  const alias = path.join(base, 'alias');
  fs.symlinkSync(real, alias, 'junction');

  // 1. Root not created yet, under an aliased parent: a plain file is inside.
  const futureRoot = path.join(alias, 'backup', 'session');
  assert.strictEqual(resolveInsideRoot(futureRoot, 'www/data/System.json'), true);
  pass++;

  // 2. Existing root under the alias still accepts files inside it.
  fs.mkdirSync(path.join(real, 'game'));
  assert.strictEqual(resolveInsideRoot(path.join(alias, 'game'), 'data/Map001.json'), true);
  pass++;

  // 3. A junction inside the root that points outside is still refused.
  fs.symlinkSync(outside, path.join(real, 'game', 'escape'), 'junction');
  assert.strictEqual(resolveInsideRoot(path.join(alias, 'game'), 'escape/file.json'), false);
  pass++;

  // 4. Lexical escapes and the root itself are refused.
  assert.strictEqual(resolveInsideRoot(futureRoot, '../other/file.json'), false);
  assert.strictEqual(resolveInsideRoot(futureRoot, '.'), false);
  pass++;
} finally {
  try { fs.rmSync(base, { recursive: true, force: true }); } catch (_) { /* junction cleanup is best effort */ }
}
console.log('pass=' + pass + ' fail=0');
