'use strict';
// Audit 2026-12-06: in the "multi" rotation an answer that fails the quality
// checks goes to the next service instead of being rejected after the job,
// and a Bing request the free service refuses (HTTP 200 with statusCode 400)
// drops Bing for the job instead of counting as an unchanged text.
// Synthetic strings and fake services only: no network.
const fs = require('fs'), path = require('path'), assert = require('assert'), https = require('https');
global.ROOT = path.resolve(__dirname, '../../..');
fs.mkdirSync(path.join(global.ROOT, 'scratch'), { recursive: true });
global.DATA_DIR = fs.mkdtempSync(path.join(global.ROOT, 'scratch', 'rotation-quality-'));
global.CFG_PATH = path.join(global.DATA_DIR, 'openT.json');
const logs = [];
global.log = (level, message) => logs.push(`${level} ${message}`);

const http = require('../../../src/core/providers/providerHttp');
const breaker = require('../../../src/core/providers/globalCircuitBreaker').getInstance();
const quality = require('../../../src/core/quality/translationQuality');
const originalPost = http.post, originalGet = https.get, originalCheck = breaker.canExecute;
breaker.canExecute = () => ({ allowed: true });
https.get = () => { throw new Error('network disabled in tests'); };

const good = { 'Good morning.': 'Bom dia.', 'Open the door.': 'Abra a porta.', 'Go upstairs.': 'Suba as escadas.' };
let papagoReply = text => good[text];
// Bing without a key is Microsoft Edge's translator: a JSON list of texts in,
// a list of answers out.
let bingReply = texts => JSON.stringify(texts.map(text => ({ translations: [{ text: good[text] }] })));
const calls = { papago: 0, bing: 0 };
http.post = async ({ url, body }) => {
  const form = new URLSearchParams(String(body));
  if (url.includes('papago')) {
    calls.papago++;
    const text = form.get('text');
    const translated = text.split('\n---\n').map(part => papagoReply(part)).join('\n---\n');
    return { status: 200, headers: {}, body: JSON.stringify({ translatedText: translated }) };
  }
  if (url.includes('edge.microsoft.com/translate/translatetext')) {
    calls.bing++;
    return { status: 200, headers: {}, body: bingReply(JSON.parse(body)) };
  }
  throw new Error('unexpected provider ' + url);
};

let pass = 0, fail = 0;
async function check(name, fn) {
  try { await fn(); pass++; } catch (error) { fail++; console.error('FAIL', name, error); }
}
const rows = () => Object.keys(good).map((clean, i) => ({ id: String(i + 1), clean }));

(async () => {
  const translator = require('../../../src/translation/translator');
  const options = { rotationProviders: ['papago', 'bing'] };

  await check('a repeated Papago answer is retried by Bing', async () => {
    papagoReply = text => text === 'Good morning.' ? 'Bom dia bom dia bom dia' : good[text];
    logs.length = 0;
    const result = await translator.translateBatch(rows(), 'en', 'pt', 'multi', [], null, options);
    assert.strictEqual(result.get('1'), 'Bom dia.');
    assert.strictEqual(result.get('2'), 'Abra a porta.');
    assert.strictEqual(result.get('3'), 'Suba as escadas.');
    assert.deepStrictEqual(result.rejectedTranslations, []);
    assert.ok(logs.some(line => /Papago: \d+ enviados em \d+ pedidos \([\d.]+ s respondendo\); 1 recusados pela checagem de qualidade \(REPEATED_TRANSLATION 1\)/.test(line)), logs.join('\n'));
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
    const CodeProtector = require('../../../src/core/quality/codeProtector');
    const B = String.fromCharCode(92);
    const sources = [B + 'C[2]Ghost' + B + 'C[0] appeared!', B + 'N[1] opened the door.', 'Open the door.'];
    const marked = sources.map((source, i) => {
      const p = new CodeProtector().protect(source, 'rpgmaker');
      return { id: 'm' + i, original: source, clean: source, protectedText: p.protectedText, tokens: p.tokens };
    });
    assert.ok(marked[0].tokens.length === 2 && marked[1].tokens.length === 1, 'synthetic codes are protected');
    const saved = [];
    const result = await translator.translateBatch(marked, 'en', 'pt', 'papago', [], chunk => saved.push(...chunk), {});
    assert.ok(sent.every(text => !/OT_/.test(text)), sent.join(' | '));
    // Texts rebuilt from their pieces reach the caches with the batch, not only
    // at the end of the job: a stopped job lost them.
    assert.ok(saved.some(([source, value]) => source === sources[0] && value === B + 'C[2]Fantasma' + B + 'C[0] apareceu!'),
      JSON.stringify(saved));
    assert.ok(saved.some(([source]) => source === sources[1]), JSON.stringify(saved));
    assert.strictEqual(result.get('m0'), B + 'C[2]Fantasma' + B + 'C[0] apareceu!');
    assert.strictEqual(result.get('m1'), B + 'N[1] abriu a porta.');
    assert.strictEqual(result.get('m2'), 'Abra a porta.');
    assert.deepStrictEqual(result.rejectedTranslations, []);
  });

  await check('texts whose markers Google lost are retried on Google between the markers', async () => {
    const CodeProtector = require('../../../src/core/quality/codeProtector');
    const B = String.fromCharCode(92);
    const pieces = { 'Ghost': 'Fantasma', 'appeared!': 'apareceu!', 'Open the door.': 'Abra a porta.' };
    const googleSent = [];
    const before = http.post;
    http.post = async request => {
      if (!request.url.includes('googleapis')) return before(request);
      const q = new URLSearchParams(String(request.body)).get('q');
      googleSent.push(q);
      // The whole text loses its markers; the pieces between them translate.
      const out = q.split('\n[|]\n').map(part => /OT_/.test(part) ? part.replace(/⟦OT_[A-Z_]+_\d+⟧/g, '') : (pieces[part] || part)).join('\n[|]\n');
      return { status: 200, headers: {}, body: JSON.stringify([[[out, q]]]) };
    };
    const papagoBefore = calls.papago;
    try {
      const source = B + 'C[2]Ghost' + B + 'C[0] appeared!';
      const p = new CodeProtector().protect(source, 'rpgmaker');
      const marked = [{ id: 'g0', original: source, clean: source, protectedText: p.protectedText, tokens: p.tokens },
        { id: 'g1', original: 'Open the door.', clean: 'Open the door.' }];
      logs.length = 0;
      const result = await translator.translateBatch(marked, 'en', 'pt', 'multi', [], null, { rotationProviders: ['google', 'papago'] });
      assert.strictEqual(result.get('g0'), B + 'C[2]Fantasma' + B + 'C[0] apareceu!');
      assert.strictEqual(result.get('g1'), 'Abra a porta.');
      assert.strictEqual(calls.papago, papagoBefore, 'Papago is not needed');
      assert.ok(googleSent.length >= 2 && !/OT_/.test(googleSent.at(-1)), googleSent.join(' || '));
      assert.ok(logs.some(line => /Google \(só o texto entre os códigos\): 1 enviados/.test(line)), logs.join('\n'));
    } finally {
      http.post = before;
    }
  });

  await check('the rotation summary says what each service did not translate and why', async () => {
    // Papago fails one text and returns another unchanged; both used to leave no line in the log.
    const summaryOf = async () => {
      logs.length = 0;
      await translator.translateBatch(rows(), 'en', 'pt', 'multi', [], null, { rotationProviders: ['papago'] });
      const summary = logs.find(line => line.includes('Resumo por serviço'));
      assert.ok(summary, logs.join('\n'));
      return summary;
    };
    papagoReply = text => (text === 'Open the door.' ? text : good[text]);
    const unchanged = await summaryOf();
    assert.match(unchanged, /Papago: 3 enviados em \d+ pedidos \([\d.]+ s respondendo\); 1 voltaram iguais ao original/);
    papagoReply = () => { throw Object.assign(new Error('Papago returned HTTP 403'), { code: 'PAPAGO_HTTP_403' }); };
    const failed = await summaryOf();
    assert.match(failed, /Papago: 3 enviados em \d+ pedidos \([\d.]+ s respondendo\); erros: PAPAGO_HTTP_403 3/);
    papagoReply = text => good[text];
  });

  await check('HTTP 401 from Bing is a refusal too', async () => {
    translator.clearEngineBans();
    http.post = async () => ({ status: 401, headers: {}, body: '{"ShowCaptcha":false}' });
    await assert.rejects(() => translator.translateBatch(rows(), 'en', 'pt', 'bing', [], null, {}),
      error => error.code === 'PROVIDER_REQUEST_REJECTED');
  });

  await check('without a key Bing sends one Edge request per batch, codes as they are, and a 429 is a pause', async () => {
    translator.clearEngineBans();
    const prior = http.post;
    const requests = [];
    let status = 200;
    http.post = async request => {
      requests.push(request);
      if (status === 429) return { status: 429, headers: { 'retry-after': '7' }, body: '' };
      const items = JSON.parse(request.body);
      return { status: 200, headers: {}, body: JSON.stringify(items.map(text => ({ translations: [{ to: 'pt', text: text
        .replace('Ghost', 'Fantasma').replace(' appeared!', ' apareceu!').replace('Open the door.', 'Abra a porta.') }] }))) };
    };
    const CodeProtector = require('../../../src/core/quality/codeProtector');
    const B = String.fromCharCode(92);
    const sources = [B + 'C[2]Ghost' + B + 'C[0] appeared!', 'Open the door.'];
    const marked = sources.map((source, i) => {
      const p = new CodeProtector().protect(source, 'rpgmaker');
      return { id: 'e' + i, original: source, clean: source, protectedText: p.protectedText, tokens: p.tokens };
    });
    const result = await translator.translateBatch(marked, 'ja', 'pt', 'bing', [], null, {});
    assert.strictEqual(requests.length, 1, 'one request for the whole batch');
    assert.ok(requests[0].url.startsWith('https://edge.microsoft.com/translate/translatetext?'), requests[0].url);
    assert.ok(/from=ja/.test(requests[0].url) && /to=pt/.test(requests[0].url));
    assert.strictEqual(requests[0].headers['User-Agent'], 'OpenTranslator', 'Edge refuses a request with no User-Agent');
    const sent = JSON.parse(requests[0].body);
    assert.ok(sent[0].includes('⟦OT_') && !sent[0].includes('<span'), 'codes go as plain markers: Edge translates tags');
    assert.strictEqual(result.get('e0'), B + 'C[2]Fantasma' + B + 'C[0] apareceu!');
    assert.strictEqual(result.get('e1'), 'Abra a porta.');

    status = 429;
    const paused = await translator.translateBatch(rows(), 'ja', 'pt', 'bing', [], null, {});
    assert.strictEqual(paused.size, 0);
    assert.strictEqual(paused.rateLimited, true);
    const before = requests.length;
    await translator.translateBatch(rows(), 'ja', 'pt', 'bing', [], null, {});
    assert.strictEqual(requests.length, before, 'not asked again during the pause');
    translator.clearEngineBans();
    http.post = prior;
  });

  await check('kanji-only and mixed Japanese texts share Papago batches in a Japanese job', async () => {
    // They used to go one at a time with language detection: three requests each.
    const plan = require('../../../src/translation/papagoBatchPlan');
    const entry = (text, i) => [text, [{ id: String(i) }]];
    const japaneseJob = plan(['おはよう', '元気？', '鍵', '日記', 'OK、おはよう', 'Save'].map(entry), 'auto');
    assert.deepStrictEqual(japaneseJob.map(batch => [batch.source, batch.length]), [['ja', 5], ['auto', 1]]);
    const chinese = plan(['你好', '谢谢', '鍵'].map(entry), 'auto');
    assert.ok(chinese.every(batch => batch.source === 'auto' && batch.length === 1), 'Han alone is not Japanese');
    const mixed = plan(['안녕', 'こんにちは', '鍵', 'おはよう'].map(entry), 'auto');
    assert.ok(mixed.some(batch => batch.source === 'auto' && batch[0][0] === '鍵'), 'not with Korean texts around');
  });

  await check('with a Microsoft Translator key Bing uses the official API in batches and keeps game codes', async () => {
    fs.writeFileSync(global.CFG_PATH, JSON.stringify({ bingApiKey: 'test-key', bingRegion: 'brazilsouth' }));
    const realPost = http.post;
    const requests = [];
    http.post = async request => {
      requests.push(request);
      const items = JSON.parse(request.body);
      const answer = items.map(({ Text }) => ({ translations: [{ to: 'pt', text: Text
        .replace('Ghost', 'Fantasma').replace(' appeared!', ' apareceu!').replace('Open the door.', 'Abra a porta.') }] }));
      return { status: 200, headers: {}, body: JSON.stringify(answer) };
    };
    try {
      const CodeProtector = require('../../../src/core/quality/codeProtector');
      const B = String.fromCharCode(92);
      const sources = [B + 'C[2]Ghost' + B + 'C[0] appeared!', 'Open the door.', 'A & B < C'];
      const marked = sources.map((source, i) => {
        const p = new CodeProtector().protect(source, 'rpgmaker');
        return { id: 'k' + i, original: source, clean: source, protectedText: p.protectedText, tokens: p.tokens };
      });
      const result = await translator.translateBatch(marked, 'en', 'pt', 'bing', [], null, {});
      assert.strictEqual(requests.length, 1, 'one request for the whole batch');
      assert.ok(requests[0].url.startsWith('https://api.cognitive.microsofttranslator.com/translate?'));
      assert.ok(/textType=html/.test(requests[0].url) && /from=en/.test(requests[0].url) && /to=pt/.test(requests[0].url));
      assert.strictEqual(requests[0].headers['Ocp-Apim-Subscription-Key'], 'test-key');
      assert.strictEqual(requests[0].headers['Ocp-Apim-Subscription-Region'], 'brazilsouth');
      assert.ok(JSON.parse(requests[0].body)[0].Text.includes('<span class="notranslate">⟦OT_'), 'codes are marked as not translatable');
      assert.strictEqual(result.get('k0'), B + 'C[2]Fantasma' + B + 'C[0] apareceu!');
      assert.strictEqual(result.get('k1'), 'Abra a porta.');
      assert.ok(!result.has('k2'), 'an unchanged answer is not a translation');

      http.post = async () => ({ status: 401, headers: {}, body: '{"error":{"code":401000}}' });
      logs.length = 0;
      const rotated = await translator.translateBatch(rows(), 'en', 'pt', 'multi', [], null, { rotationProviders: ['bing', 'papago'] });
      assert.deepStrictEqual(rotated.unavailableProviders, [{ provider: 'bing', reason: 'AUTH_ERROR' }]);
    } finally {
      http.post = realPost;
      fs.rmSync(global.CFG_PATH, { force: true });
    }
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
  try { require('../../../src/services/cache').closeDb(); } catch {}
  fs.rmSync(global.DATA_DIR, { recursive: true, force: true });
  console.log(`pass=${pass} fail=${fail}`);
  if (fail) process.exitCode = 1;
});
