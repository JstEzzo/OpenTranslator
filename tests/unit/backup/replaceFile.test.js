'use strict';
// A game file is either the old one or the new one, never half of each.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { replaceFile } = require('../../../src/utils/replaceFile');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ot-replace-'));
const file = path.join(dir, 'System.json');
const real = { renameSync: fs.renameSync, writeFileSync: fs.writeFileSync };
try {
  replaceFile(file, 'ação', 'utf8');
  assert.strictEqual(fs.readFileSync(file, 'utf8'), 'ação');
  const bytes = Buffer.from([0, 255, 10, 13]);
  replaceFile(file, bytes);
  assert(fs.readFileSync(file).equals(bytes));
  assert.deepStrictEqual(fs.readdirSync(dir), ['System.json']);
  console.log('  ok text and bytes are written whole');

  for (const step of ['renameSync', 'writeFileSync']) {
    fs[step] = (target, ...rest) => {
      if (step === 'writeFileSync') real.writeFileSync(target, 'half');
      throw new Error('stopped at ' + step);
    };
    try { assert.throws(() => replaceFile(file, 'new'), new RegExp('stopped at ' + step)); } finally { fs[step] = real[step]; }
    assert(fs.readFileSync(file).equals(bytes), step + ' changed the game file');
    assert.deepStrictEqual(fs.readdirSync(dir), ['System.json'], step + ' left a temporary file');
  }
  console.log('  ok a failure keeps the old file and leaves no temporary');
} finally { Object.assign(fs, real); fs.rmSync(dir, { recursive: true, force: true }); }
console.log('pass=2 fail=0');
