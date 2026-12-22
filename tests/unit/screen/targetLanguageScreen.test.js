'use strict';
// Audit 2026-12-06: texts with nothing to translate and prose already in the
// target language are not sent to any service and are not counted pending.
// Synthetic strings only; no provider is contacted.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'opent-target-screen-'));
if (!global.DATA_DIR) { global.DATA_DIR = path.join(temp, 'state'); fs.mkdirSync(global.DATA_DIR); }
global.ROOT = global.ROOT || path.resolve(__dirname, '../../..');
global.log = global.log || (() => {});

const { looksLikeTargetLanguage } = require('../../../src/core/quality/scriptDetector');
const CoverageGuarantor = require('../../../src/core/quality/coverageGuarantor');
const Pipeline = require('../../../src/core/translationPipeline');
const detector = require('../../../src/core/detection/engineDetector');
const translator = require('../../../src/translation/translator');
const oldDetect = detector.detect, oldBatch = translator.translateBatch;

let pass = 0;
const check = async (name, fn) => { await fn(); pass++; console.log('ok ' + name); };

(async () => {
  await check('Portuguese prose is recognised as already in Portuguese', () => {
    for (const text of ['Eu não sei onde ela está agora.', 'Você precisa ir até a mansão.',
      'O que você quer de mim?', 'A porta está trancada, mas eu tenho a chave.']) {
      assert.equal(looksLikeTargetLanguage(text, 'pt'), true, text);
      assert.equal(looksLikeTargetLanguage(text, 'pt-BR'), true, text);
    }
  });
  await check('English, Spanish, Italian, French and Japanese are not taken as Portuguese', () => {
    for (const text of ['I do not know where she is now.', 'What do you want from me?', 'As far as I can tell, a ghost lives here.',
      'Tienes que ir a la mansión.', 'Voy a la casa de mi madre.', 'Que se vaya de aquí por favor.', 'Es una casa muy grande y vieja.',
      'Che cosa fai a casa di Marco?', 'Que fais-tu de la porte?', 'Tu dois aller dans la maison.', 'どこにいるの？ Eu não sei o que fazer']) {
      assert.equal(looksLikeTargetLanguage(text, 'pt'), false, text);
    }
  });
  await check('a Portuguese text with an English part left still goes to translation', () => {
    for (const text of ['Você encontrou a chave, but the door is still locked.', 'Eu não sei what this is.',
      'Ela está aqui and she wants to talk.', 'Let me go now, please.']) {
      assert.equal(looksLikeTargetLanguage(text, 'pt'), false, text);
    }
    assert.equal(looksLikeTargetLanguage('Me ajude, por favor, eu não consigo.', 'pt'), true, '"me" is Portuguese too');
  });
  await check('short labels and unknown target languages are not judged', () => {
    assert.equal(looksLikeTargetLanguage('Não sei', 'pt'), false);
    assert.equal(looksLikeTargetLanguage('Eu não sei onde ela está.', 'xx'), false);
  });
  await check('the coverage audit dismisses Portuguese prose only when it knows the target', () => {
    const guarantor = new CoverageGuarantor({ engine: 'rpgmaker' });
    const row = { id: 'p', clean: 'Eu não sei onde ela está agora.', type: 'dialogue' };
    assert.equal(guarantor.exclusionReason(row, 'pt'), 'ALREADY_TARGET_LANGUAGE');
    assert.equal(guarantor.exclusionReason(row), null);
    assert.equal(guarantor.exclusionReason({ id: 'q', clean: '……！？', type: 'dialogue' }, 'pt'), 'PUNCTUATION');
  });

  const file = path.join(temp, 'lines.txt');
  const rows = [
    { id: 'en', clean: 'An unfamiliar traveler arrives at dawn.', original: 'An unfamiliar traveler arrives at dawn.', file, type: 'dialogue', tokens: [] },
    { id: 'pt', clean: 'Eu não sei onde ela está agora.', original: 'Eu não sei onde ela está agora.', file, type: 'dialogue', tokens: [] },
    { id: 'dots', clean: '……！？', original: '……！？', file, type: 'dialogue', tokens: [] },
  ];
  fs.writeFileSync(file, rows.map(row => row.original).join('\n'));
  const adapter = {
    async extract() { return { success: true, count: rows.length, texts: rows }; },
    getCapabilities() { return {}; },
    async validate() { return { valid: true }; },
    async apply(dir, texts, translations) {
      fs.writeFileSync(file, rows.map(row => translations.get(row.id) || row.original).join('\n'));
      return { success: true, count: translations.size, modifiedFiles: [file] };
    },
    async rollback() { return { success: true }; },
  };
  detector.detect = async () => ({ engine: 'generic' });
  const sent = [];
  translator.translateBatch = async (texts) => {
    sent.push(...texts.map(text => text.id));
    return new Map(texts.map(text => [text.id, 'Um viajante desconhecido chega ao amanhecer.']));
  };
  const result = await new Pipeline({ registry: { resolveAdapter: () => adapter } })
    .run(temp, { sl: 'auto', tl: 'pt', provider: 'google', allowNetworkFallback: false, allowPartial: true });
  await check('only the text that needs translating is sent to a service', () => {
    assert.deepStrictEqual(sent, ['en']);
  });
  await check('the skipped texts are not counted as pending', () => {
    assert.equal(result.pending || 0, 0, JSON.stringify({ status: result.status, pending: result.pending }));
  });
  console.log(`pass=${pass} fail=0`);
})().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => {
  detector.detect = oldDetect; translator.translateBatch = oldBatch;
  try { require('../../../src/services/cache').closeDb(); } catch {}
  try { const memory = require('../../../src/core/quality/translationMemory'); if (memory.db) memory.db.close(); } catch {}
  fs.rmSync(temp, { recursive: true, force: true });
});
