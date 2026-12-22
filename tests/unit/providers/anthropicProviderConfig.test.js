'use strict';
// Audit 2026-12-06 (A-12): Anthropic default model, request shape and the
// missing-configuration message. The HTTP layer is stubbed; nothing leaves
// the process.
const assert = require('assert');
global.log = global.log || (() => {});
const ProviderHttp = require('../../../src/core/providers/providerHttp');
const translator = require('../../../src/translation/translator');

let pass = 0, fail = 0;
async function test(name, fn) {
  try { await fn(); pass++; console.log('ok', name); }
  catch (e) { fail++; console.log('FAIL', name, '-', e.message); }
}

const calls = [];
let reply = null;
ProviderHttp.fetchGuarded = async (req) => { calls.push(req); return reply; };
const ok = (content, extra = {}) => ({ status: 200, headers: {}, body: JSON.stringify({ content, stop_reason: 'end_turn', ...extra }) });
const cfg = { llmProvider: 'anthropic', llmApiKey: 'test-key' };

(async () => {
  await test('default model is the current Anthropic model', async () => {
    assert.strictEqual(translator.DEFAULT_ANTHROPIC_MODEL, 'claude-opus-5-5');
    calls.length = 0; reply = ok([{ type: 'text', text: 'Olá' }]);
    assert.strictEqual(await translator.translateLlm('Hello', 'en', 'pt', cfg), 'Olá');
    const body = JSON.parse(calls[0].init.body);
    assert.strictEqual(body.model, 'claude-opus-5-5');
    assert.strictEqual(calls[0].providerKey, 'llm:anthropic');
  });
  await test('request carries no temperature and a bounded effort', async () => {
    const body = JSON.parse(calls[0].init.body);
    assert.ok(!('temperature' in body), 'temperature would be rejected with HTTP 400');
    assert.deepStrictEqual(body.output_config, { effort: 'low' });
    assert.ok(body.max_tokens >= 4096);
    assert.strictEqual(calls[0].init.headers['anthropic-version'], '2023-06-01');
  });
  await test('a configured model is kept and gets no effort field', async () => {
    calls.length = 0; reply = ok([{ type: 'text', text: 'x' }]);
    await translator.translateLlm('Hello', 'en', 'pt', { ...cfg, llmModel: 'claude-haiku-4-5' });
    const body = JSON.parse(calls[0].init.body);
    assert.strictEqual(body.model, 'claude-haiku-4-5');
    assert.ok(!('output_config' in body));
  });
  await test('text after a thinking block is read', async () => {
    reply = ok([{ type: 'thinking', thinking: '' }, { type: 'text', text: 'Bom dia' }]);
    assert.strictEqual(await translator.translateLlm('Good morning', 'en', 'pt', cfg), 'Bom dia');
  });
  await test('a refusal keeps the source text, not an empty string', async () => {
    reply = ok([], { stop_reason: 'refusal' });
    assert.strictEqual(await translator.translateLlm('Hello', 'en', 'pt', cfg), 'Hello');
  });
  await test('missing key: clear message and no request', async () => {
    calls.length = 0;
    await assert.rejects(translator.translateLlm('Hello', 'en', 'pt', { llmProvider: 'anthropic' }),
      (e) => e.code === 'PROVIDER_NOT_CONFIGURED' && /sem chave de API/.test(e.message) && /anthropic/.test(e.message));
    assert.strictEqual(calls.length, 0);
  });
  await test('local provider needs no key; unknown provider is named', async () => {
    assert.strictEqual(translator.llmConfigProblem({ llmProvider: 'local' }), null);
    assert.match(translator.llmConfigProblem({ llmProvider: 'gemini', llmApiKey: 'k' }), /desconhecido: "gemini"/);
  });
  console.log(`pass=${pass} fail=${fail}`);
  process.exit(fail ? 1 : 0);
})();
