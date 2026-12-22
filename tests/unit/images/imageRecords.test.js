'use strict';
// Listing a game with many pictures must not create one file per picture, and
// the old one-file-per-picture records are taken in without losing any review.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');

const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'opent-image-records-')));
global.DATA_DIR = path.join(root, 'data');
const Images = require('../../../src/core/images/imageTranslationService');
const { FILE } = require('../../../src/core/images/imageRecords');
const cache = path.join(global.DATA_DIR, 'image-translation');
const hash = value => crypto.createHash('sha256').update(value).digest('hex');

let passes = 0, failures = 0;
function check(name, fn) {
  try { fn(); passes++; console.log('  ok   ' + name); }
  catch (error) { failures++; console.log('  FAIL ' + name + '\n       ' + error.message); }
}

try {
  const game = path.join(root, 'Game');
  for (const dir of ['js', 'data', 'img/pictures']) fs.mkdirSync(path.join(game, dir), { recursive: true });
  fs.writeFileSync(path.join(game, 'Game.exe'), 'MZ');
  fs.writeFileSync(path.join(game, 'js/rmmz_core.js'), '');
  fs.writeFileSync(path.join(game, 'data/System.json'), '{}');
  const picture = n => path.join(game, 'img/pictures', 'p' + n + '.png');
  for (let n = 0; n < 40; n++) fs.writeFileSync(picture(n), 'picture ' + n);

  // Records from before: one reviewed, one applied (it holds the way back), one damaged.
  fs.mkdirSync(cache, { recursive: true });
  const old = (n, extra) => {
    const row = { file: picture(n), game, id: hash(picture(n)), sha256: hash('picture ' + n), ...extra };
    fs.writeFileSync(path.join(cache, row.id + '.json'), JSON.stringify(row));
    return row;
  };
  const reviewed = old(0, { state: 'REVIEW', regions: [{ box: [0, 0, 1, 1], original: 'a', translation: 'b' }] });
  const applied = old(1, { state: 'APPLIED', sha256: hash('before'), appliedHash: hash('picture 1') });
  fs.writeFileSync(path.join(cache, applied.id + '-' + applied.sha256 + '.backup'), 'before');
  const damaged = 'f'.repeat(64) + '.json';
  fs.writeFileSync(path.join(cache, damaged), '{broken');

  const rows = Images.list(game, true);

  check('forty pictures are listed and no file per picture is created', () => {
    assert.equal(rows.length, 40);
    assert.deepEqual(fs.readdirSync(cache).sort(),
      [applied.id + '-' + applied.sha256 + '.backup', damaged, FILE].sort());
  });
  check('an old review is kept', () => {
    const row = rows.find(item => item.id === reviewed.id);
    assert.equal(row.state, 'REVIEW');
    assert.deepEqual(row.regions, reviewed.regions);
  });
  check('an old applied picture is still recognised and can be undone', () => {
    assert.equal(rows.find(item => item.id === applied.id).state, 'APPLIED');
    assert.deepEqual(Images.restoreApplied(game), { restored: 1, failed: [] });
    assert.equal(fs.readFileSync(picture(1), 'utf8'), 'before');
  });
  check('an unreadable old record is left where it was', () => {
    assert.equal(fs.readFileSync(path.join(cache, damaged), 'utf8'), '{broken');
  });
  check('an unknown picture is refused with a clear message', () => {
    assert.throws(() => Images.image('0'.repeat(64), false), /não encontrada/);
    assert.throws(() => Images.image('../x', false), /inválido/);
  });
} finally { fs.rmSync(root, { recursive: true, force: true }); }

console.log(`imageRecords pass=${passes} fail=${failures}`);
process.exitCode = failures ? 1 : 0;
