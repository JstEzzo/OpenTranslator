'use strict';
// Audit 2026-12-06 (A-11, A-18, markers, memory): what the provider returns
// must reach the game and the caches unchanged in meaning.
// - fixTranslation keeps file names, versions, URLs and abbreviations.
// - The glossary replaces every whole occurrence, longest term first, never
//   inside a protection marker; caches never key on the glossary-changed text.
// - One marker grammar (HTML_TAG, RPGM_ESC...) for protector, QA, language
//   batches and the chunker; a translation that drops one of two identical
//   codes is refused before the cache and the game.
// - Memory entries shaped by a glossary are found only with that glossary,
//   language pair and game, also after reopening; a SQLite failure is visible.
// A fake Google answers at https.request; no real provider is contacted.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const https = require('node:https');
const { EventEmitter } = require('node:events');

const temp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'opent-text-to-game-'));
let passes = 0;
let failures = 0;
async function check(name, fn) {
  try { await fn(); passes++; console.log('  ok   ' + name); }
  catch (error) { failures++; console.log('  FAIL ' + name + '\n       ' + error.message); }
}

const SEP = '\n[|]\n';
let reply = parts => parts.map(part => 'PT ' + part);
const sentToGoogle = [];
const originalRequest = https.request;
https.request = (url, options, callback) => {
  const req = new EventEmitter();
  let body = '';
  req.write = chunk => { body += chunk; };
  req.setTimeout = () => {}; req.destroy = () => {};
  req.end = () => setImmediate(() => {
    const q = new URLSearchParams(body).get('q') || new URL(String(url.href || url)).searchParams.get('q') || '';
    const parts = q.split(SEP);
    sentToGoogle.push(...parts);
    const res = new EventEmitter();
    res.statusCode = 200; res.headers = {}; res.setEncoding = () => {};
    callback(res);
    setImmediate(() => { res.emit('data', JSON.stringify([[[reply(parts).join(SEP), q, null, null]]])); res.emit('end'); });
  });
  return req;
};
require('../../../src/core/providers/providerGateway').googleMinIntervalMs = 0;
const translator = require('../../../src/translation/translator');
const { applyGlossaryTerms, glossaryFingerprint } = require('../../../src/translation/glossaryTerms');
const CodeProtector = require('../../../src/core/quality/codeProtector');
const QAEngine = require('../../../src/core/quality/qaEngine');
const TextChunker = require('../../../src/core/quality/textChunker');
const { TranslationMemory2 } = require('../../../src/core/quality/translationMemory');
const fakeGoogle = { allowProviderFallback: false, allowNetworkFallback: false };

(async () => {
  await check('fixTranslation keeps index.html, e.g., versions, URLs and abbreviations', () => {
    const fix = translator.fixTranslation;
    assert.equal(fix('Open index.html now', 'Abra index.html agora'), 'Abra index.html agora');
    assert.equal(fix('Use tools, e.g. a hammer', 'Use ferramentas, e.g. um martelo'), 'Use ferramentas, e.g. um martelo');
    assert.equal(fix('Version 1.2.3 is out', 'A versão 1.2.3 saiu'), 'A versão 1.2.3 saiu');
    assert.equal(fix('See www.Example.com', 'Veja www.Example.com'), 'Veja www.Example.com');
    assert.equal(fix('See https://Example.com/A.Txt', 'Veja https://Example.com/A.Txt'), 'Veja https://Example.com/A.Txt');
    assert.equal(fix('Made in the U.S.A. today', 'Feito nos U.S.A. hoje'), 'Feito nos U.S.A. hoje');
    assert.equal(fix('Config.Json loaded', 'Config.Json carregado'), 'Config.Json carregado');
  });

  await check('fixTranslation still separates sentences joined by the provider', () => {
    const fix = translator.fixTranslation;
    assert.equal(fix('Wait! Now.', 'Espere!Agora.'), 'Espere! Agora.');
    assert.equal(fix('Hi. Bye.', 'Oi.Tchau.'), 'Oi. Tchau.');
    assert.equal(fix('Well... Okay.', 'Bem...Ok.'), 'Bem... Ok.');
    assert.equal(fix('Really?! Yes.', 'Sério?!Sim.'), 'Sério?! Sim.');
    assert.equal(fix(' Hello ', 'Olá'), ' Olá ');
  });

  await check('glossary: every whole occurrence, never inside a word, case ignored', () => {
    const g = [{ term: 'cat', translation: 'gato' }];
    assert.equal(applyGlossaryTerms('The cat saw a cat in the category.', g).text, 'The gato saw a gato in the category.');
    assert.equal(applyGlossaryTerms('CAT and Cat', g).text, 'gato and gato');
    assert.equal(applyGlossaryTerms('concatenate', g).text, 'concatenate');
  });

  await check('glossary: overlapping terms take the longest; equal length keeps the first listed', () => {
    const g = [{ term: 'Knight', translation: 'Cavaleiro' }, { term: 'Dark Knight', translation: 'Cavaleiro Negro' }];
    assert.equal(applyGlossaryTerms('The Dark Knight met a Knight.', g).text, 'The Cavaleiro Negro met a Cavaleiro.');
    const tie = [{ term: 'Rose', translation: 'Rosa' }, { term: 'rose', translation: 'Subiu' }];
    assert.equal(applyGlossaryTerms('A rose.', tie).text, 'A Rosa.');
    const chain = [{ term: 'sun', translation: 'moon' }, { term: 'moon', translation: 'star' }];
    assert.equal(applyGlossaryTerms('sun and moon', chain).text, 'moon and star', 'one pass: a replacement is not replaced again');
  });

  await check('glossary: languages without spaces match inside the sentence', () => {
    const g = [{ term: '勇者', translation: 'Herói' }];
    assert.equal(applyGlossaryTerms('勇者は剣を手に入れた。勇者！', g).text, 'Heróiは剣を手に入れた。Herói！');
  });

  await check('glossary: a marker is never touched, even when a term matches its letters', () => {
    const g = [{ term: 'VAR', translation: 'variável' }, { term: 'OT', translation: 'XX' }, { term: 'Gold', translation: 'Ouro' }];
    const result = applyGlossaryTerms('Gold ⟦OT_VAR_0⟧ VAR', g);
    assert.equal(result.text, 'Ouro ⟦OT_VAR_0⟧ variável');
    assert.deepEqual(result.hits, ['Gold', 'VAR']);
  });

  await check('glossary identity depends on content, not order', () => {
    const a = glossaryFingerprint([{ term: 'Cat', translation: 'Gato' }, { term: 'Dog', translation: 'Cão' }]);
    const b = glossaryFingerprint([{ term: 'dog', translation: 'Cão' }, { term: 'cat', translation: 'Gato' }]);
    const c = glossaryFingerprint([{ term: 'Cat', translation: 'Felino' }, { term: 'Dog', translation: 'Cão' }]);
    assert.equal(a, b);
    assert.notEqual(a, c);
    assert.equal(glossaryFingerprint([]), null);
  });

  await check('the cache receives the game text as key, not the glossary-changed text', async () => {
    reply = parts => parts.map(part => 'PT ' + part);
    sentToGoogle.length = 0;
    const reported = [];
    const rows = [{ id: 'g1', original: 'The cat sleeps.', clean: 'The cat sleeps.' }];
    const result = await translator.translateBatch(rows, 'en', 'pt', 'google', [{ term: 'cat', translation: 'gato' }],
      chunk => reported.push(...chunk), fakeGoogle);
    assert.ok(sentToGoogle.includes('The gato sleeps.'), JSON.stringify(sentToGoogle));
    assert.equal(result.get('g1'), 'PT The gato sleeps.');
    assert.deepEqual(reported.map(item => item[0]), ['The cat sleeps.']);
  });

  await check('one marker grammar for protector, QA, language batches and chunker', () => {
    const protector = new CodeProtector();
    const protectedText = protector.protect(String.raw`<b>Hi</b> \c[2]Ok`, 'rpgmaker').protectedText;
    const markers = protectedText.match(CodeProtector.markerRegex('g')) || [];
    assert.equal(markers.length, 3, protectedText);
    assert.equal(QAEngine.validate(protectedText, protectedText.replace(markers[0], '')).qaStatus, 'fail',
      'QA must see HTML_TAG markers');
    const long = 'a'.repeat(30) + '⟦OT_RPGM_VAR_12⟧' + 'b'.repeat(30);
    const { chunks } = TextChunker.chunk(long, { maxChars: 35 });
    assert.ok(chunks.length > 1);
    assert.ok(chunks.some(chunk => chunk.includes('⟦OT_RPGM_VAR_12⟧')), 'the batch limit must not cut a marker: ' + JSON.stringify(chunks));
  });

  await check('a translation that drops one of two identical codes is refused before cache and game', async () => {
    const protector = new CodeProtector();
    const source = String.raw`\V[1] gold and \V[1] silver`;
    const { protectedText, tokens } = protector.protect(source, 'rpgmaker');
    reply = parts => parts.map(part => part.replace(tokens[1].token, '').replace('gold and', 'ouro e').replace('silver', 'prata'));
    const reported = [];
    const result = await translator.translateBatch([{ id: 'v1', original: source, clean: source, protectedText, tokens }],
      'en', 'pt', 'google', [], chunk => reported.push(...chunk), fakeGoogle);
    assert.equal(result.has('v1'), false, 'must not reach the game');
    assert.equal(reported.length, 0, 'must not reach the cache');
  });

  await check('a Japanese sentence with a marker keeps the marker or is refused', async () => {
    const protector = new CodeProtector();
    const source = String.raw`勇者は\C[2]伝説の剣\C[0]を手に入れた。`;
    const { protectedText, tokens } = protector.protect(source, 'rpgmaker');
    assert.equal(tokens.length, 2);
    reply = parts => parts.map(part => part.replace('勇者は', 'O herói obteve ').replace('伝説の剣', 'a espada lendária').replace('を手に入れた。', '.'));
    const kept = await translator.translateBatch([{ id: 'j1', original: source, clean: source, protectedText, tokens }],
      'ja', 'pt', 'google', [], null, fakeGoogle);
    assert.equal(kept.get('j1'), String.raw`O herói obteve \C[2]a espada lendária\C[0].`);
    reply = parts => parts.map(part => 'O herói obteve a espada lendária.');
    const dropped = await translator.translateBatch([{ id: 'j2', original: source, clean: source, protectedText, tokens }],
      'ja', 'pt', 'google', [], null, fakeGoogle);
    assert.equal(dropped.has('j2'), false);
  });

  await check('memory: glossary-shaped entries are found only with the same glossary, languages and game, also after reopening', () => {
    const db = path.join(temp, 'memory.sqlite');
    const tm = new TranslationMemory2(db);
    assert.equal(tm.hasSqlite, true);
    const scoped = { scope: 'game', gameId: 'game1#glossary:aaa', exclusiveGameScope: true, langSource: 'en', langTarget: 'pt-BR', engine: 'generic' };
    tm.store('The cat sleeps.', 'O gato dorme.', scoped);
    tm.store('Plain line.', 'Linha simples.', { langSource: 'en', langTarget: 'pt-BR', engine: 'generic' });
    const reopened = new TranslationMemory2(db);
    assert.equal(reopened.lookup('The cat sleeps.', scoped), 'O gato dorme.');
    assert.equal(reopened.lookup('The cat sleeps.', { ...scoped, gameId: 'game1#glossary:bbb' }), null, 'other glossary');
    assert.equal(reopened.lookup('The cat sleeps.', { langSource: 'en', langTarget: 'pt-BR', engine: 'generic', gameId: 'game1' }), null, 'no glossary');
    assert.equal(reopened.lookup('The cat sleeps.', { ...scoped, langSource: 'ja' }), null, 'other source language');
    assert.equal(reopened.lookup('Plain line.', { langSource: 'en', langTarget: 'pt-BR', engine: 'generic', gameId: 'game2' }), 'Linha simples.');
    assert.equal(reopened.lookup('Plain line.', scoped), null, 'exclusive scope does not read shared memory');
    tm.db.close(); reopened.db.close();
  });

  await check('memory: a SQLite failure rolls the batch back and is not reported as stored', () => {
    const tm = new TranslationMemory2(path.join(temp, 'broken.sqlite'));
    const prepare = tm.db.prepare.bind(tm.db);
    tm.db.prepare = sql => { if (/INSERT INTO translations/.test(sql)) throw new Error('SQLITE_FULL: database or disk is full'); return prepare(sql); };
    assert.throws(() => tm.storeMany([{ source: 'Open the gate.', translated: 'Abra o portão.', options: { langSource: 'en' } }]), /SQLITE_FULL/);
    assert.equal(tm.lookup('Open the gate.', { langSource: 'en' }), null, 'the failed batch must not survive in memory either');
    tm.db.close();
  });

  await check('pipeline: memory written to disk, a failed write reported as FAILED, glossary entries kept apart', async () => {
    const TranslationPipeline = require('../../../src/core/translationPipeline');
    const memory = require('../../../src/core/quality/translationMemory');
    reply = parts => parts.map(part => 'Traduzido: ' + part);
    const game = name => {
      const dir = path.join(temp, name);
      fs.mkdirSync(dir);
      fs.writeFileSync(path.join(dir, 'dialog.json'), JSON.stringify({ line: 'Open the gate now.', other: 'The cat sleeps here.' }));
      return dir;
    };
    const glossaryPath = path.join(temp, 'glossary.json');
    fs.writeFileSync(glossaryPath, JSON.stringify([{ term: 'cat', translation: 'gato' }]));
    const ok = await new TranslationPipeline().run(game('pipe-ok'),
      { provider: 'google', sl: 'en', tl: 'pt', glossaryPath, ...fakeGoogle });
    assert.equal(ok.memoryPersistence.mode, 'DISK', JSON.stringify(ok.memoryPersistence));
    assert.ok(ok.memoryPersistence.storedEntries > 0);
    const shared = { engine: 'generic', langSource: 'en', langTarget: 'pt', gameId: 'another-game' };
    assert.equal(memory.lookup('Open the gate now.', shared), 'Traduzido: Open the gate now.', 'untouched text stays shared');
    assert.equal(memory.lookup('The cat sleeps here.', shared), null, 'glossary-shaped text is not shared');

    const storeMany = memory.storeMany;
    memory.storeMany = () => { throw new Error('SQLITE_IOERR: disk I/O error'); };
    let failed;
    try {
      failed = await new TranslationPipeline().run(game('pipe-failed-memory'),
        { provider: 'google', sl: 'en', tl: 'pt', ...fakeGoogle });
    } finally { memory.storeMany = storeMany; }
    assert.equal(failed.memoryPersistence.mode, 'FAILED');
    assert.match(failed.memoryPersistence.lastError, /SQLITE_IOERR/);
    assert.ok(failed.appliedCount > 0, 'the game is still translated; only the memory is reported as not saved');
  });

  https.request = originalRequest;
  fs.rmSync(temp, { recursive: true, force: true });
  console.log(`pass=${passes} fail=${failures}`);
  process.exitCode = failures ? 1 : 0;
})();
