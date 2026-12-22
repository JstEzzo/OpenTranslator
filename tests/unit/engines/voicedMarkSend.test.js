'use strict';
// Audit 2026-12-14: Bing answered texts with a standalone voiced sound mark
// ("あ゛", a shouted "ah") with "\uFFFD", and the checks refused them, so the
// lines stayed pending. Services now get the plain letter ("か゛" -> "が",
// "あ゛" -> "あ"); memory keys and checks keep the original. A fake Bing
// answers at the https level; no real provider is contacted.
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const { EventEmitter } = require('events');
const https = require('https');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'ot-voiced-'));
global.ROOT = path.resolve(__dirname, '../../..');
global.DATA_DIR = path.join(temp, 'state'); fs.mkdirSync(global.DATA_DIR, { recursive: true });
global.log = () => {};

let pass = 0, fail = 0;
async function check(name, fn) { try { await fn(); pass++; console.log('  ok   ' + name); } catch (e) { fail++; console.log('  FAIL ' + name + '\n       ' + e.message); } }

const sentBodies = [];
let contextBreaks = false, keepsSource = false;
const originalRequest = https.request;
https.request = (url, options, callback) => {
  const req = new EventEmitter();
  let body = '';
  req.write = chunk => { body += chunk; };
  req.setTimeout = () => {}; req.destroy = () => {};
  req.end = chunk => {
    if (chunk) body += chunk;
    sentBodies.push(body);
    const texts = JSON.parse(body);
    // Like the real service: a voiced mark in the request breaks the answer.
    const answer = texts.map(t => ({ translations: [{ text: keepsSource ? (/\u27e6/.test(t) ? 'x ' + t : '\u4e2d' === t.trim() ? 'Ola' : t)
      : /\u27e6/.test(t) ? t.replace(/\u27e7/g, '\u27df').replace(/OT/g, '\uFFFD')
      : /[\u309b\u309c]/.test(t) || (contextBreaks && texts.length > 1 && t === 'B') ? 'Ah\uFFFD!' : 'Ahh ' + t + '!' }] }));
    const res = new EventEmitter();
    res.statusCode = 200; res.headers = {}; res.setEncoding = () => {};
    callback(res);
    setImmediate(() => { res.emit('data', JSON.stringify(answer)); res.emit('end'); });
  };
  return req;
};

const T = require('../../../src/translation/translator');

(async () => {
  await check('the plain letter replaces a standalone voiced mark', () => {
    assert.strictEqual(T.plainVoicedMarks('\u3042\u309b\u3063'), '\u3042\u3063', 'あ゛っ -> あっ');
    assert.strictEqual(T.plainVoicedMarks('\u304b\u309b'), '\u304c', 'か゛ -> が');
    assert.strictEqual(T.plainVoicedMarks('\u306f\u309c'), '\u3071', 'は゜ -> ぱ');
    assert.strictEqual(T.plainVoicedMarks('\u309b\u3042'), '\u3042', 'a mark with nothing before it goes');
    assert.strictEqual(T.plainVoicedMarks('\u3042\u3044'), '\u3042\u3044', 'text without marks is unchanged');
  });

  await check('Bing gets the plain text and the line is translated, not refused', async () => {
    const rows = [{ id: 'm1', original: '\u3042\u309b\u3063\uff01', clean: '\u3042\u309b\u3063\uff01' }];
    const result = await T.translateBatch(rows, 'ja', 'pt', 'bing', [], null, { allowProviderFallback: false });
    assert.ok(sentBodies.length > 0, 'Bing was asked');
    assert.ok(!/[\u309b\u309c]/.test(sentBodies.join('')), 'no voiced mark was sent');
    assert.ok(/^Ahh .*!$/.test(result.get('m1')));
  });

  await check('an answer broken by the other texts of the request is asked again on its own', async () => {
    contextBreaks = true; sentBodies.length = 0;
    const rows = ['A', 'B', 'C'].map(t => ({ id: t, original: t, clean: t }));
    const result = await T.translateBatch(rows, 'en', 'pt', 'bing', [], null, { allowProviderFallback: false });
    contextBreaks = false;
    assert.strictEqual(sentBodies.length, 2, 'one more request');
    assert.deepStrictEqual(JSON.parse(sentBodies[1]), ['B'], 'only the broken text');
    assert.strictEqual(result.get('B'), 'Ahh B!');
    assert.strictEqual(result.get('A'), 'Ahh A!');
  });

  await check('a text of markers that Bing mangles is translated between its markers', async () => {
    const CodeProtector = require('../../../src/core/quality/codeProtector');
    const original = '\\c[27]Oh\\c[0] \\c[27]Yes\\c[0]';
    const p = new CodeProtector().protect(original, 'rpgmaker');
    const rows = [{ id: 'k1', original, clean: original, protectedText: p.protectedText, tokens: p.tokens }];
    const result = await T.translateBatch(rows, 'en', 'pt', 'multi', [], null, { rotationProviders: ['bing'], rotationTailBudgetMs: Number.POSITIVE_INFINITY });
    assert.strictEqual(result.get('k1'), '\\c[27]Ahh Oh!\\c[0] \\c[27]Ahh Yes!\\c[0]');
  });

  await check('an answer still in the source script goes to the try between the markers', async () => {
    keepsSource = true;
    const CodeProtector = require('../../../src/core/quality/codeProtector');
    const original = '\u4e2d\\c[27]\u2665\\c[0]\u4e2d';
    const p = new CodeProtector().protect(original, 'rpgmaker');
    const rows = [{ id: 's1', original, clean: original, protectedText: p.protectedText, tokens: p.tokens }];
    const result = await T.translateBatch(rows, 'zh-CN', 'pt', 'multi', [], null, { rotationProviders: ['bing'], rotationTailBudgetMs: Number.POSITIVE_INFINITY });
    keepsSource = false;
    assert.strictEqual(result.get('s1'), 'Ola\\c[27]\u2665\\c[0]Ola');
  });

  https.request = originalRequest;
  try { fs.rmSync(temp, { recursive: true, force: true }); } catch { /* ignore */ }
  console.log(`pass=${pass} fail=${fail}`);
  process.exitCode = fail ? 1 : 0;
})();
