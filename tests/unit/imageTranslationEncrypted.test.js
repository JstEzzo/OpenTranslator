'use strict';
// Audit 2026-12-13 (owner approved): RPG Maker MV/MZ menus drawn as encrypted
// pictures (.png_ / .rpgmvp) were listed as unsupported. With the key the game
// stores in System.json they are now read for OCR and preview, and written back
// encrypted with the same header and key; restore puts the original bytes back.
// Without a key, or with a key that does not match, they stay unsupported or
// blocked. Synthetic game only.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');

const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'opent-image-enc-')));
global.DATA_DIR = path.join(root, 'cache');
const Images = require('../../src/core/imageTranslationService');
let passes = 0, failures = 0;
async function check(name, fn) {
  try { await fn(); passes++; console.log('  ok   ' + name); }
  catch (error) { failures++; console.log('  FAIL ' + name + '\n       ' + (error.stack || error.message)); }
}

const KEY = Buffer.from('00112233445566778899aabbccddeeff', 'hex');
const HEADER = Buffer.from('5250474d56000000000301000000000000', 'hex').subarray(0, 16);
const png = body => Buffer.concat([Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex'), Buffer.from(body)]);
const encrypt = bytes => {
  const out = Buffer.from(bytes);
  for (let i = 0; i < 16; i++) out[i] ^= KEY[i];
  return Buffer.concat([HEADER, out]);
};
const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex');

function makeGame(name, system) {
  const game = path.join(root, name);
  for (const dir of ['js', 'data', 'img/pictures']) fs.mkdirSync(path.join(game, dir), { recursive: true });
  fs.writeFileSync(path.join(game, 'Game.exe'), 'MZ');
  fs.writeFileSync(path.join(game, 'js', 'rmmz_core.js'), '');
  fs.writeFileSync(path.join(game, 'data', 'System.json'), JSON.stringify(system));
  return game;
}

(async () => {
  const game = makeGame('Encrypted', { hasEncryptedImages: true, encryptionKey: KEY.toString('hex') });
  const file = path.join(game, 'img/pictures/menu_item.png_');
  const original = encrypt(png('original-pixels'));
  fs.writeFileSync(file, original);
  fs.writeFileSync(path.join(game, 'img/pictures/broken.png_'), Buffer.concat([HEADER, Buffer.alloc(40, 7)]));
  const rows = Images.list(game, true);
  const row = rows.find(item => item.file === file);

  await check('an encrypted picture of a game with its key is listed for translation; a wrong key is blocked', () => {
    assert.equal(row.state, 'PENDING');
    assert.equal(row.sha256, hash(original), 'the identity stays the bytes on disk');
    assert.equal(rows.find(item => item.file.endsWith('broken.png_')).state, 'BLOCKED');
  });

  await check('the original is shown decrypted', () => {
    assert.equal(Images.image(row.id, false), 'data:image/png;base64,' + png('original-pixels').toString('base64'));
  });

  await check('apply writes the reviewed PNG encrypted with the same header and key; restore brings the original bytes back', () => {
    const translated = png('translated-pixels');
    const preview = crypto.randomUUID();
    fs.writeFileSync(path.join(global.DATA_DIR, 'image-translation', preview + '.png'), translated);
    const manifest = path.join(global.DATA_DIR, 'image-translation', row.id + '.json');
    const item = JSON.parse(fs.readFileSync(manifest, 'utf8'));
    fs.writeFileSync(manifest, JSON.stringify({ ...item, preview, previewHash: hash(translated), state: 'PREVIEW' }));
    const applied = Images.apply(row.id, false, hash(translated));
    const disk = fs.readFileSync(file);
    assert.deepEqual(disk, encrypt(translated));
    assert.equal(applied.appliedHash, hash(disk));
    assert.equal(Images.list(game, true).find(item => item.file === file).state, 'APPLIED', 'still recognised after apply');
    assert.equal(Images.image(row.id, true), 'data:image/png;base64,' + translated.toString('base64'));
    Images.apply(row.id, true);
    assert.deepEqual(fs.readFileSync(file), original);
  });

  await check('pictures in a sub-folder are listed and linked to their "folder/name" reference', () => {
    fs.mkdirSync(path.join(game, 'img/pictures/UI'));
    fs.writeFileSync(path.join(game, 'img/pictures/UI/button.png_'), encrypt(png('button')));
    fs.writeFileSync(path.join(game, 'data/CommonEvents.json'), JSON.stringify([null, { list: [{ code: 231, parameters: [1, 'UI/button'] }] }]));
    const found = Images.list(game, true).find(item => item.file.endsWith('button.png_'));
    assert.equal(found.state, 'PENDING');
    assert.deepEqual(found.staticSources, ['data/CommonEvents.json']);
  });

  await check('an encrypted picture opened by file or by folder (not from the library) finds its game and key', () => {
    const byFile = Images.list(file)[0];
    assert.equal(byFile.game, game);
    assert.notEqual(byFile.state, 'UNSUPPORTED');
    assert.equal(Images.image(byFile.id, false), 'data:image/png;base64,' + png('original-pixels').toString('base64'));
    const byFolder = Images.list(path.join(game, 'img/pictures')).find(item => item.file === file);
    assert.ok(byFolder && byFolder.state !== 'UNSUPPORTED');
  });

  await check('without a key in System.json the encrypted picture stays unsupported', () => {
    const plain = makeGame('NoKey', { hasEncryptedImages: false });
    fs.writeFileSync(path.join(plain, 'img/pictures/a.png_'), original);
    assert.equal(Images.list(plain, true)[0].state, 'UNSUPPORTED');
  });

  try { fs.rmSync(root, { recursive: true, force: true }); } catch { /* the cache may still be open */ }
  console.log(`pass=${passes} fail=${failures}`);
  process.exitCode = failures ? 1 : 0;
})();
