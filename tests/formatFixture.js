'use strict';
// Shared by the format suites: takes a synthetic game through the real
// pipeline (detect, extract, translate, write, read again) and back.
// The glossary covers every text, so no translation service is called.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const temporary = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'opent-formats-'));
global.DATA_DIR = path.join(temporary, 'state');
const Pipeline = require('../src/core/translationPipeline');
const registry = require('../src/core/detection/engineRegistry');
const Detector = require('../src/core/detection/engineDetector');
let number = 0, pass = 0, fail = 0;

async function check(name, run) {
  try { await run(); pass++; console.log('ok ' + name); }
  catch (error) { fail++; console.log('FAIL ' + name + ': ' + (error.stack || error.message)); }
}
function game(files) {
  const root = path.join(temporary, 'Jogo 日本 ' + number++);
  for (const [name, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    fs.writeFileSync(path.join(root, name), content);
  }
  return root;
}
function snapshot(root, base = root, found = {}) {
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    const full = path.join(root, entry.name);
    if (entry.isDirectory()) { if (!/^\.(?:opent|ot)_/.test(entry.name)) snapshot(full, base, found); }
    else found[path.relative(base, full).replace(/\\/g, '/')] = crypto.createHash('sha256').update(fs.readFileSync(full)).digest('hex');
  }
  return found;
}
const adapterOf = async root => registry.resolveAdapter(await Detector.detect(root));
const options = (terms, extra = {}) => {
  const glossaryPath = path.join(temporary, 'glossary-' + number++ + '.json');
  fs.writeFileSync(glossaryPath, JSON.stringify(Object.entries(terms).map(([term, translation]) => ({ term, translation }))));
  return { sl: 'en', tl: 'pt-BR', provider: 'google', allowProviderFallback: false, allowNetworkFallback: false, glossaryPath, sessionId: 'job_' + number++, ...extra };
};

// These readers cannot know whether a game also draws text from elsewhere, so
// a full translation still ends as INCOMPLETE, for that reason and no other.
function assertWritten(result) {
  const state = JSON.stringify({ status: result.status, error: result.error });
  assert.ok(result.success || (result.status === 'INCOMPLETE' && /EXTRACTED_ONLY/.test(result.error)), state);
  assert.equal(result.transactionInfo?.committed, true, state);
  assert.equal(result.certificate.verification?.verified ?? result.verification?.verified, true, state);
}

// Translates, hands the written game to `inspect`, then restores it.
async function roundTrip({ root, engine, terms, extra, inspect }) {
  const detection = await Detector.detect(root);
  assert.equal(detection.engine, engine);
  const adapter = registry.resolveAdapter(detection);
  const extracted = await adapter.extract(root, { sl: 'en', ...extra });
  assert.equal(extracted.success, true, extracted.error);
  assert.deepEqual(extracted.texts.map(text => text.original).sort(), Object.keys(terms).sort(), 'the texts offered for translation');
  const before = snapshot(root), run = options(terms, extra);
  const result = await new Pipeline().run(root, run);
  assertWritten(result);
  assert.equal(result.appliedCount, Object.keys(terms).length, JSON.stringify(result.status));
  await inspect(root, before);
  const undone = await adapter.rollback(root, { sessionId: run.sessionId });
  assert.equal(undone.success, true, undone.error);
  assert.deepEqual(snapshot(root), before, 'the game did not come back byte for byte');
  return extracted;
}

// A source that changed after extraction is refused and nothing is written.
async function refusesStale(root, change, terms) {
  const adapter = await adapterOf(root);
  const { texts } = await adapter.extract(root, { sl: 'en' });
  change(root);
  const before = snapshot(root);
  const translations = new Map(texts.map(text => [text.id, terms[text.original]]));
  await assert.rejects(async () => {
    const result = await adapter.apply(root, texts, translations, { sessionId: 'stale' });
    if (!result.success) throw new Error(result.error);
  }, /changed since extraction/);
  assert.deepEqual(snapshot(root), before);
}

function finish() {
  for (const name of [...fs.readdirSync(temporary), '.']) {
    try { fs.rmSync(path.join(temporary, name), { recursive: true, force: true }); } catch (_) { /* a state database may still be open */ }
  }
  console.log(`pass=${pass} fail=${fail}`);
  process.exit(fail ? 1 : 0);
}
module.exports = { check, game, snapshot, adapterOf, roundTrip, refusesStale, assertWritten, finish, temporary, options, Pipeline };
