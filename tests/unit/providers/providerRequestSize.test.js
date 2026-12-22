'use strict';
// Audit 2026-12-06 (A-19): the gateway spaces Google requests by the size of
// the submitted text. A batch sent by POST must report its real size, not 0.
// No network: the gateway call is captured before any socket is opened.

const assert = require('node:assert/strict');

let failures = 0;
async function check(name, fn) {
  try { await fn(); console.log('  ok   ' + name); }
  catch (error) { failures++; console.log('  FAIL ' + name + '\n       ' + error.message); }
}

(async () => {
  const ProviderGateway = require('../../../src/core/providers/providerGateway');
  const ProviderHttp = require('../../../src/core/providers/providerHttp');
  const original = ProviderGateway.executeRequest;
  let captured = null;
  ProviderGateway.executeRequest = async (key, requestFn, options) => {
    captured = { key, options };
    return { status: 200, headers: {}, body: '' };
  };
  const text = 'Synthetic line one\n[|]\nSynthetic line two ção';
  try {
    await check('POST body (Buffer) reports the submitted character count', async () => {
      captured = null;
      await ProviderHttp.post({
        url: 'https://example.invalid/translate_a/single?client=gtx',
        providerKey: 'google:gtx',
        body: new URLSearchParams({ q: text }).toString(),
      });
      assert.equal(captured.key, 'google:gtx');
      assert.equal(captured.options.requestCharacters, [...text].length);
    });
    await check('GET query reports the submitted character count', async () => {
      captured = null;
      await ProviderHttp.get({
        url: 'https://example.invalid/translate_a/single?client=gtx&q=' + encodeURIComponent(text),
        providerKey: 'google:gtx',
      });
      assert.equal(captured.options.requestCharacters, [...text].length);
    });
    await check('non-Google POST reports 0 (size spacing is Google-only)', async () => {
      captured = null;
      await ProviderHttp.post({ url: 'https://example.invalid/x', providerKey: 'papago', body: 'q=abc' });
      assert.equal(captured.options.requestCharacters, 0);
    });
  } finally {
    ProviderGateway.executeRequest = original;
  }
  console.log(`pass=${3 - failures} fail=${failures}`);
  process.exit(failures ? 1 : 0);
})();
