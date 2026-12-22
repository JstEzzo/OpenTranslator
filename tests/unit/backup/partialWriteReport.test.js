'use strict';
// Audit 2026-12-06 (A-13): a write error on the second of two files must be
// reported by the adapter (which files changed, which failed), never
// swallowed, and through the pipeline it must end in a verified rollback.
// GameMaker .ini also keeps line endings, spacing and per-line identity, and
// a file without changes is not rewritten. Synthetic folders only; the
// "translation" comes from a whole-line glossary, so no network is used.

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
const sha = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'opent-partial-write-'));

function gmGame(name) {
  const dir = path.join(root, name);
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, 'data.win'), 'synthetic');
  fs.writeFileSync(path.join(dir, 'lang_a.ini'), '[menu]\r\ntitle = Open the gate\r\n[dialog]\r\ntitle = Return home\r\n');
  fs.writeFileSync(path.join(dir, 'lang_b.ini'), '[menu]\r\nstart = Begin the trial\r\n');
  return dir;
}
function withFailingWrite(target, fn) {
  const write = fs.writeFileSync;
  fs.writeFileSync = function (destination, ...args) {
    if (String(destination) === target) throw Object.assign(new Error('ENOSPC: synthetic disk full'), { code: 'ENOSPC' });
    return write.call(fs, destination, ...args);
  };
  return Promise.resolve().then(fn).finally(() => { fs.writeFileSync = write; });
}

(async () => {
  const GameMaker = require('../../../src/engines/gamemaker/gameMakerAdapter');
  const Unreal = require('../../../src/engines/unreal/unrealAdapter');
  const Pipeline = require('../../../src/core/translationPipeline');

  await check('gamemaker adapter: second .ini write fails -> success false, files named', async () => {
    const dir = gmGame('gm-adapter');
    const adapter = new GameMaker();
    const extracted = await adapter.extract(dir);
    assert.equal(extracted.success, true);
    const translations = new Map(extracted.texts.map(t => [t.id, 'PT ' + t.original]));
    const result = await withFailingWrite(path.join(dir, 'lang_b.ini'),
      () => adapter.apply(dir, extracted.texts, translations, { sessionId: 'job_1_gm' }));
    assert.equal(result.success, false);
    assert.deepEqual(result.modifiedFiles.map(f => path.basename(f)), ['lang_a.ini']);
    assert.deepEqual(result.failedFiles.map(f => f.file), ['lang_b.ini']);
    assert.match(result.error, /lang_b\.ini.*ENOSPC/);
  });

  await check('gamemaker .ini: same key in two sections keeps each line, CRLF and spacing', async () => {
    const dir = gmGame('gm-lines');
    const adapter = new GameMaker();
    const extracted = await adapter.extract(dir);
    const map = new Map(extracted.texts.map(t => [t.id, 'PT ' + t.original]));
    const result = await adapter.apply(dir, extracted.texts, map, { sessionId: 'job_2_gm' });
    assert.equal(result.success, true, JSON.stringify(result.failures));
    assert.equal(fs.readFileSync(path.join(dir, 'lang_a.ini'), 'utf8'),
      '[menu]\r\ntitle = PT Open the gate\r\n[dialog]\r\ntitle = PT Return home\r\n');
  });

  await check('gamemaker .ini: a file without changes is not rewritten', async () => {
    const dir = gmGame('gm-unchanged');
    const adapter = new GameMaker();
    const extracted = await adapter.extract(dir);
    const onlyA = new Map(extracted.texts.filter(t => t.file === 'lang_a.ini').map(t => [t.id, 'PT ' + t.original]));
    const before = fs.statSync(path.join(dir, 'lang_b.ini')).mtimeMs;
    const hash = sha(path.join(dir, 'lang_b.ini'));
    const result = await adapter.apply(dir, extracted.texts, onlyA, { sessionId: 'job_3_gm' });
    assert.equal(result.success, true);
    assert.deepEqual(result.modifiedFiles.map(f => path.basename(f)), ['lang_a.ini']);
    assert.equal(sha(path.join(dir, 'lang_b.ini')), hash);
    assert.equal(fs.statSync(path.join(dir, 'lang_b.ini')).mtimeMs, before);
  });

  await check('pipeline (as used by CLI and UI): failed second write ends rolled back with both lists', async () => {
    const dir = gmGame('gm-pipeline');
    const hashes = { a: sha(path.join(dir, 'lang_a.ini')), b: sha(path.join(dir, 'lang_b.ini')) };
    const glossaryPath = path.join(root, 'glossary.json');
    fs.writeFileSync(glossaryPath, JSON.stringify([
      { term: 'Open the gate', translation: 'Abra o portão' },
      { term: 'Return home', translation: 'Volte para casa' },
      { term: 'Begin the trial', translation: 'Comece o teste' }]));
    const result = await withFailingWrite(path.join(dir, 'lang_b.ini'), () => new Pipeline().run(dir,
      { sl: 'en', tl: 'pt-BR', provider: 'google', allowProviderFallback: false, allowNetworkFallback: false,
        glossaryPath, sessionId: 'job_4_gm' }));
    assert.equal(result.success, false);
    assert.deepEqual(result.failedFiles.map(f => f.file), ['lang_b.ini']);
    assert.deepEqual(result.modifiedFiles.map(f => path.basename(f)), ['lang_a.ini']);
    assert.equal(result.rollback.ok, true, JSON.stringify(result.rollback));
    assert.match(result.error, /lang_b\.ini/);
    assert.equal(sha(path.join(dir, 'lang_a.ini')), hashes.a, 'first file restored');
    assert.equal(sha(path.join(dir, 'lang_b.ini')), hashes.b, 'second file untouched');
  });

  await check('unreal adapter: one of two .locres failing is not success', async () => {
    const buildLocRes = n => require('../../../src/engines/unreal/unrealLocResProvider').buildLocRes(n);
    const dir = path.join(root, 'unreal');
    fs.mkdirSync(path.join(dir, 'Content', 'Localization', 'Game', 'en'), { recursive: true });
    const one = path.join(dir, 'Content', 'Localization', 'Game', 'en', 'Game.locres');
    const two = path.join(dir, 'Content', 'Localization', 'Game', 'en', 'Extra.locres');
    fs.writeFileSync(one, buildLocRes({ NS: { k1: { value: 'Open the gate' } } }));
    fs.writeFileSync(two, buildLocRes({ NS: { k2: { value: 'Return home' } } }));
    const adapter = new Unreal();
    const rel = file => path.relative(dir, file).replace(/\\/g, '/');
    const texts = [
      { id: 'u1', file: rel(one), format: 'locres', namespace: 'NS', key: 'k1', original: 'Open the gate', clean: 'Open the gate', tokens: [] },
      { id: 'u2', file: rel(two), format: 'locres', namespace: 'NS', key: 'k2', original: 'Return home', clean: 'Return home', tokens: [] }];
    const result = await withFailingWrite(two, () => adapter.apply(dir, texts,
      new Map([['u1', 'Abra o portão'], ['u2', 'Volte para casa']]), { sessionId: 'job_5_ue' }));
    assert.equal(result.success, false);
    assert.deepEqual(result.failedFiles.map(f => f.file), [rel(two)]);
    assert.equal(result.modifiedFiles.length, 1);
  });

  fs.rmSync(root, { recursive: true, force: true });
  console.log(`pass=${passes} fail=${failures}`);
  process.exitCode = failures ? 1 : 0;
})();
