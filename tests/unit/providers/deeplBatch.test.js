'use strict';
// DeepL: 50 texts per request, PT-BR for Portuguese, an echoed text reported as
// unchanged (not as a translation), errors named instead of returning the
// original, and DeepL in the rotation only when a key is configured.
const assert = require('assert');
global.log = () => {};
const T = require('../../../src/translation/translator');

(async () => {
  assert.strictEqual(T.deeplLang('pt', true), 'PT-BR');
  assert.strictEqual(T.deeplLang('pt-PT', true), 'PT-PT');
  assert.strictEqual(T.deeplLang('en', false), 'EN');
  assert.strictEqual(T.deeplLang('auto', false), undefined);
  assert.strictEqual(T.deeplLang('zh-CN', true), 'ZH-HANS');

  const unique = Array.from({ length: 120 }, (_, i) => [`Line ${i}`, [{ id: 'id' + i }]]);
  unique[3] = ['Ah!', [{ id: 'id3' }]];
  const calls = [];
  const ok = async ({ url, init }) => {
    const body = JSON.parse(init.body);
    calls.push({ url, size: body.text.length, target: body.target_lang, auth: init.headers.Authorization });
    return { status: 200, body: JSON.stringify({ translations: body.text.map(t => ({ text: t === 'Ah!' ? 'Ah!' : 'PT ' + t })) }) };
  };
  const out = await T.translateDeepLBatchUnique(unique, 'en', 'pt', { deeplApiKey: 'k:fx' }, ok);
  assert.deepStrictEqual(calls.map(c => c.size), [50, 50, 20], '50 texts per request');
  assert.ok(calls.every(c => c.target === 'PT-BR' && c.url.includes('api-free.deepl.com') && c.auth === 'DeepL-Auth-Key k:fx'));
  assert.strictEqual(out.get('id0'), 'PT Line 0');
  assert.ok(!out.has('id3') && out.unchangedIds.includes('id3'), 'echo is not a translation');

  await assert.rejects(T.translateDeepLBatchUnique(unique, 'en', 'pt', {}, ok), e => e.code === 'PROVIDER_NOT_CONFIGURED', 'no key');
  const status = code => async () => ({ status: code, body: 'x' });
  await assert.rejects(T.translateDeepLBatchUnique(unique, 'en', 'pt', { deeplApiKey: 'k' }, status(403)), e => e.code === 'AUTH_ERROR');
  await assert.rejects(T.translateDeepLBatchUnique(unique, 'en', 'pt', { deeplApiKey: 'k' }, status(456)), e => e.code === 'PROVIDER_REQUEST_REJECTED', 'quota used up');
  const limited = await T.translateDeepLBatchUnique(unique, 'en', 'pt', { deeplApiKey: 'k' }, status(429));
  assert.strictEqual(limited.rateLimited, true);

  assert.deepStrictEqual(T.rotationProvidersFor({}), ['google', 'bing', 'papago']);
  assert.deepStrictEqual(T.rotationProvidersFor({ deeplApiKey: 'k:fx' }), ['google', 'deepl', 'bing', 'papago']);
  console.log('pass=1 fail=0');
})().catch(error => { console.error(error); console.log('pass=0 fail=1'); process.exitCode = 1; });
