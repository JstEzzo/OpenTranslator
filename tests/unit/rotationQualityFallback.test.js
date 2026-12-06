'use strict';
// Audit 2026-12-06: in the "multi" rotation an answer that fails the quality
// checks goes to the next service instead of being rejected after the job,
// and a Bing request the free service refuses (HTTP 200 with statusCode 400)
// drops Bing for the job instead of counting as an unchanged text.
// Synthetic strings and fake services only: no network.
const fs = require('fs'), path = require('path'), assert = require('assert'), https = require('https');
global.ROOT = path.resolve(__dirname, '../..');
fs.mkdirSync(path.join(global.ROOT, 'scratch'), { recursive: true });
global.DATA_DIR = fs.mkdtempSync(path.join(global.ROOT, 'scratch', 'rotation-quality-'));
global.CFG_PATH = path.join(global.DATA_DIR, 'openT.json');
const logs = [];
global.log = (level, message) => logs.push(`${level} ${message}`);

const http = require('../../src/core/providerHttp');
const breaker = require('../../src/core/globalCircuitBreaker').getInstance();
const quality = require('../../src/core/translationQuality');
const originalPost = http.post, originalGet = https.get, originalCheck = breaker.canExecute;
breaker.canExecute = () => ({ allowed: true });
https.get = () => { throw new Error('network disabled in tests'); };

const good = { 'Good morning.': 'Bom dia.', 'Open the door.': 'Abra a porta.', 'Go upstairs.': 'Suba as escadas.' };
let papagoReply = text => good[text];
let bingReply = text => JSON.stringify([{ translations: [{ text: good[text] }] }]);
const calls = { papago: 0, bing: 0 };
http.post = async ({ url, body }) => {
  const form = new URLSearchParams(String(body));
  if (url.includes('papago')) {
    calls.papago++;
    const text = form.get('text');
    const translated = text.split('\n---\n').map(part => papagoReply(part)).join('\n---\n');
    return { status: 200, headers: {}, body: JSON.stringify({ translatedText: translated }) };
  }
  if (url.includes('bing')) {
    calls.bing++;
    return { status: 200, headers: {}, body: bingReply(form.get('text')) };
  }
  throw new Error('unexpected provider ' + url);
};

let pass = 0, fail = 0;
async function check(name, fn) {
  try { await fn(); pass++; } catch (error) { fail++; console.error('FAIL', name, error); }
}
const rows = () => Object.keys(good).map((clean, i) => ({ id: String(i + 1), clean }));

(async () => {
  const translator = require('../../src/translation/translator');
  const options = { rotationProviders: ['papago', 'bing'] };

  await check('a repeated Papago answer is retried by Bing', async () => {
    papagoReply = text => text === 'Good morning.' ? 'Bom dia bom dia bom dia' : good[text];
    logs.length = 0;
    const result = await translator.translateBatch(rows(), 'en', 'pt', 'multi', [], null, options);
    assert.strictEqual(result.get('1'), 'Bom dia.');
    assert.strictEqual(result.get('2'), 'Abra a porta.');
    assert.strictEqual(result.get('3'), 'Suba as escadas.');
    assert.deepStrictEqual(result.rejectedTranslations, []);
    assert.ok(logs.some(line => /Papago 1 \(REPEATED_TRANSLATION 1\)/.test(line)), logs.join('\n'));
  });

  await check('a refused Bing request drops Bing and Papago does the work', async () => {
    papagoReply = text => good[text];
    bingReply = () => JSON.stringify({ statusCode: 400, errorMessage: '' });
    calls.bing = 0;
    logs.length = 0;
    const result = await translator.translateBatch(rows(), 'en', 'pt', 'multi', [], null,
      { rotationProviders: ['bing', 'papago'] });
    assert.strictEqual(result.size, 3);
    assert.deepStrictEqual(result.unavailableProviders, [{ provider: 'bing', reason: 'REQUEST_REJECTED' }]);
    assert.ok(logs.some(line => /Bing não pode ser usado neste trabalho \(REQUEST_REJECTED\)/.test(line)), logs.join('\n'));
    assert.ok(calls.bing <= 3, 'Bing stops after the refusal');
  });

  await check('Bing alone reports the refusal instead of unchanged texts', async () => {
    await assert.rejects(() => translator.translateBatch(rows(), 'en', 'pt', 'bing', [], null, {}),
      error => error.code === 'PROVIDER_REQUEST_REJECTED');
  });

  await check('a refusal is remembered: Bing is not asked again', async () => {
    const before = calls.bing;
    await assert.rejects(() => translator.translateBatch(rows(), 'en', 'pt', 'bing', [], null, {}),
      error => error.code === 'PROVIDER_REQUEST_REJECTED');
    assert.strictEqual(calls.bing, before);
  });

  await check('Papago gets only the text between game codes', async () => {
    // Papago rewrites markers ("⟦OT_COLOR_1⟧" -> "OTOT_COLOR_1"); it must never see them.
    const sent = [];
    papagoReply = text => {
      sent.push(text);
      if (/OT_/.test(text)) return text.replace(/⟦(OT_[A-Z_]+_\d+)⟧/g, 'OT$1');
      return { 'Ghost': 'Fantasma.', 'appeared!': 'apareceu!', 'opened the door.': 'abriu a porta.' }[text] || good[text];
    };
    const CodeProtector = require('../../src/core/codeProtector');
    const B = String.fromCharCode(92);
    const sources = [B + 'C[2]Ghost' + B + 'C[0] appeared!', B + 'N[1] opened the door.', 'Open the door.'];
    const marked = sources.map((source, i) => {
      const p = new CodeProtector().protect(source, 'rpgmaker');
      return { id: 'm' + i, original: source, clean: source, protectedText: p.protectedText, tokens: p.tokens };
    });
    assert.ok(marked[0].tokens.length === 2 && marked[1].tokens.length === 1, 'synthetic codes are protected');
    const result = await translator.translateBatch(marked, 'en', 'pt', 'papago', [], null, {});
    assert.ok(sent.every(text => !/OT_/.test(text)), sent.join(' | '));
    assert.strictEqual(result.get('m0'), B + 'C[2]Fantasma' + B + 'C[0] apareceu!');
    assert.strictEqual(result.get('m1'), B + 'N[1] abriu a porta.');
    assert.strictEqual(result.get('m2'), 'Abra a porta.');
    assert.deepStrictEqual(result.rejectedTranslations, []);
  });

  await check('HTTP 401 from Bing is a refusal too', async () => {
    translator.clearEngineBans();
    http.post = async () => ({ status: 401, headers: {}, body: '{"ShowCaptcha":false}' });
    await assert.rejects(() => translator.translateBatch(rows(), 'en', 'pt', 'bing', [], null, {}),
      error => error.code === 'PROVIDER_REQUEST_REJECTED');
  });

  await check('repeated Japanese sentences may stay repeated', async () => {
    for (const [source, target] of [
      ['お願い、やめてください！お願い、やめてください！', 'Por favor, pare com isso! Por favor, pare com isso!'],
      ['ちょっと待って！ちょっと待って！', 'Espere um minuto! Espere um minuto!'],
      ['ドキドキ', 'Tum tum tum'],
    ]) assert.ok(quality.inspect(source, target, 'pt').valid, target);
  });

  await check('real loops are still rejected', async () => {
    for (const [source, target] of [
      ['ドキドキ', 'Tum tum tum tum tum tum'],
      ['ごめんなさい。', 'Me desculpe. Me desculpe.'],
      ['お願い、やめてください！', 'Por favor, pare com isso! Por favor, pare com isso!'],
      ['Good morning.', 'Bom dia bom dia bom dia'],
    ]) assert.ok(!quality.inspect(source, target, 'pt').valid, target);
  });
})().catch(error => { fail++; console.error(error); }).finally(() => {
  http.post = originalPost; https.get = originalGet; breaker.canExecute = originalCheck;
  try { require('../../src/services/cache').closeDb(); } catch {}
  fs.rmSync(global.DATA_DIR, { recursive: true, force: true });
  console.log(`pass=${pass} fail=${fail}`);
  if (fail) process.exitCode = 1;
});
