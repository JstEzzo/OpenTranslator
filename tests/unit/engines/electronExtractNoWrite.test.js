'use strict';
// Audit 2026-12-06 (A-14): reading an Electron game must not write into the
// game folder. extract/dryRun unpack app.asar into a per-run temporary folder
// outside the game and remove it after success and after failure. Packed
// (app.asar) and unpacked (resources/app) games are checked separately; the
// whole tree, hidden entries included, is compared before and after.

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

let passes = 0;
let failures = 0;
async function check(name, fn) {
  try { await fn(); passes++; console.log('  ok   ' + name); }
  catch (error) { failures++; console.log('  FAIL ' + name + '\n       ' + error.message); }
}
const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'opent-electron-ro-'));
const tempBase = path.join(root, 'tmp');
fs.mkdirSync(tempBase);

function snapshot(dir) {
  const out = {};
  const walk = current => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      const rel = path.relative(dir, full).replace(/\\/g, '/');
      if (entry.isDirectory()) { out[rel + '/'] = 'dir'; walk(full); }
      else out[rel] = crypto.createHash('sha256').update(fs.readFileSync(full)).digest('hex');
    }
  };
  walk(dir);
  return out;
}
const leftovers = () => fs.readdirSync(tempBase);

(async () => {
  const Electron = require('../../../src/engines/electron/electronAdapter');
  const AsarRepacker = require('../../../src/engines/electron/asarRepacker');
  const Pipeline = require('../../../src/core/translationPipeline');
  const originalTmp = os.tmpdir;
  os.tmpdir = () => tempBase; // observe the adapter's temporary folders

  const packed = path.join(root, 'packed');
  const source = path.join(root, 'asar-source');
  fs.mkdirSync(path.join(source, 'locales'), { recursive: true });
  fs.writeFileSync(path.join(source, 'locales', 'en.json'), JSON.stringify({ title: 'Open the gate', menu: { start: 'Begin the trial' } }));
  fs.writeFileSync(path.join(source, 'package.json'), JSON.stringify({ name: 'synthetic' }));
  fs.mkdirSync(path.join(packed, 'resources'), { recursive: true });
  fs.writeFileSync(path.join(packed, 'Game.exe'), 'synthetic');
  fs.writeFileSync(path.join(packed, '.hidden-save'), 'keep');
  const packedResult = AsarRepacker.pack(source, path.join(packed, 'resources', 'app.asar'));
  assert.ok(packedResult === undefined || packedResult.success !== false, JSON.stringify(packedResult));

  const unpacked = path.join(root, 'unpacked');
  fs.mkdirSync(path.join(unpacked, 'resources', 'app', 'locales'), { recursive: true });
  fs.writeFileSync(path.join(unpacked, 'Game.exe'), 'synthetic');
  fs.writeFileSync(path.join(unpacked, 'resources.pak'), 'x');
  fs.writeFileSync(path.join(unpacked, 'v8_context_snapshot.bin'), 'x');
  fs.writeFileSync(path.join(unpacked, 'chrome_100_percent.pak'), 'x');
  fs.writeFileSync(path.join(unpacked, 'resources', 'app', 'locales', 'en.json'), JSON.stringify({ title: 'Open the gate' }));

  await check('packed: extract reads the texts and leaves the game tree identical', async () => {
    const before = snapshot(packed);
    const result = await new Electron().extract(packed);
    assert.equal(result.success, true, JSON.stringify(result.failures));
    assert.deepEqual(result.texts.map(t => t.clean).sort(), ['Begin the trial', 'Open the gate']);
    assert.deepEqual(snapshot(packed), before);
    assert.deepEqual(leftovers(), [], 'temporary folder removed');
  });

  await check('packed: a failing extraction also removes its temporary folder', async () => {
    const AsarUtil = require('../../../src/engines/electron/asarUtil');
    const original = AsarUtil.extractTextFiles;
    AsarUtil.extractTextFiles = () => { throw new Error('synthetic read failure'); };
    try {
      const before = snapshot(packed);
      const result = await new Electron().extract(packed);
      assert.equal(result.success, false);
      assert.deepEqual(snapshot(packed), before);
      assert.deepEqual(leftovers(), []);
    } finally { AsarUtil.extractTextFiles = original; }
  });

  await check('packed: pipeline dryRun leaves the game tree identical', async () => {
    const before = snapshot(packed);
    const result = await new Pipeline().dryRun(packed, { sl: 'en', tl: 'pt-BR' });
    assert.equal(result.dryRun, true);
    assert.deepEqual(snapshot(packed), before);
    assert.deepEqual(leftovers(), []);
  });

  await check('unpacked: extract reads resources/app and writes nothing', async () => {
    const before = snapshot(unpacked);
    const result = await new Electron().extract(unpacked);
    assert.equal(result.success, true);
    assert.deepEqual(result.texts.map(t => t.clean), ['Open the gate']);
    assert.deepEqual(snapshot(unpacked), before);
  });

  os.tmpdir = originalTmp;
  fs.rmSync(root, { recursive: true, force: true });
  console.log(`pass=${passes} fail=${failures}`);
  process.exitCode = failures ? 1 : 0;
})();
