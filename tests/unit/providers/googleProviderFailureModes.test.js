'use strict';
// Google failure modes through the real pipeline. A fake Google answers at the
// https.request level, so translator.js, ProviderHttp, the gateway, the
// breaker, coverage, apply, verification and the certificate all run. No real
// provider is contacted and every game is a synthetic JSON file.
require('../../fastClock'); // the real pauses of the Google route, without the real waiting
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const { EventEmitter } = require('events');
const https = require('https');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'ot-google-failures-'));
global.ROOT = path.resolve(__dirname, '../../..');
global.DATA_DIR = path.join(temp, 'state'); fs.mkdirSync(global.DATA_DIR, { recursive: true });
global.CFG_PATH = path.join(global.DATA_DIR, 'openT.json'); global.log = () => {};

const SEP = '\n[|]\n';
let reply = null;
const calls = { google: 0, other: 0 };
const originalRequest = https.request;
https.request = (url, options, callback) => {
  const req = new EventEmitter();
  let body = '';
  req.write = chunk => { body += chunk; };
  req.setTimeout = () => {}; req.destroy = () => {};
  req.end = () => setImmediate(() => {
    const google = new URL(String(url)).hostname === 'translate.googleapis.com';
    calls[google ? 'google' : 'other']++;
    const q = new URLSearchParams(body).get('q') || '';
    const answer = google ? reply(q.split(SEP), q) : { status: 503, headers: {}, body: 'unavailable' };
    const res = new EventEmitter();
    res.statusCode = answer.status; res.headers = answer.headers || {}; res.setEncoding = () => {};
    callback(res);
    setImmediate(() => { res.emit('data', answer.body); res.emit('end'); });
  });
  return req;
};
const translated = (parts, q) => ({ status: 200, headers: {},
  body: JSON.stringify([[[parts.map(part => 'Tradução: ' + part.split('').reverse().join('')).join(SEP), q, null, null]]]) });
const blockPage = () => ({ status: 200, headers: { 'content-type': 'text/html; charset=UTF-8' },
  body: '<html><head><title>Sorry...</title></head><body>Our systems have detected unusual traffic from your computer network.</body></html>' });

require('../../../src/core/providers/providerGateway').googleMinIntervalMs = 0;
const Pipeline = require('../../../src/core/translationPipeline');
const Breaker = require('../../../src/core/providers/globalCircuitBreaker');
const registry = require('../../../src/core/detection/engineRegistry');

async function run(name, source, answer, options) {
  reply = answer; calls.google = 0; calls.other = 0;
  Breaker.getInstance().reset('google:gtx');
  const game = path.join(temp, name); fs.mkdirSync(game);
  const file = path.join(game, 'dialogue.json');
  fs.writeFileSync(file, JSON.stringify(source, null, 2));
  const before = fs.readFileSync(file);
  const adapter = registry.get('generic');
  const apply = adapter.apply; let applyCalls = 0;
  adapter.apply = async (...args) => { applyCalls++; return apply.apply(adapter, args); };
  try {
    const result = await new Pipeline().run(game, { sl: 'en', tl: 'pt', sessionId: name, ...options });
    return { result, applyCalls, unchanged: before.equals(fs.readFileSync(file)), file,
      health: Breaker.getInstance().getProviderHealth('google:gtx'), google: calls.google, other: calls.other };
  } finally { adapter.apply = apply; }
}
const lines = tag => ({ a: `The guard waits at the north gate (${tag}).`, b: `Bring three apples to the old farmer (${tag}).` });
// Exactly what ui/app/editGame.js jobOptions() sends for a Google job.
const ui = { provider: 'google', translateImages: false, allowPartial: true };
const strict = { engine: 'google', allowNetworkFallback: false, allowProviderFallback: false };

let pass = 0, fail = 0;
async function test(name, fn) {
  try { await fn(); pass++; console.log('ok ' + name); }
  catch (error) { fail++; console.log('FAIL ' + name + ': ' + error.message); }
}

(async () => {
  await test('an HTML block page with HTTP 200 is a block: one request, cooldown, nothing written', async () => {
    const r = await run('html-block', lines('html'), blockPage, strict);
    assert.strictEqual(r.google, 1, 'A block page must not be retried');
    assert.ok(r.health.cooldownUntil, 'A block page must start the provider pause');
    assert.strictEqual(r.result.success, false);
    assert.strictEqual(r.result.status, 'INCOMPLETE_RATE_LIMITED');
    assert.match(r.result.error, /bloque|CAPTCHA/i);
    assert.strictEqual(r.applyCalls, 0); assert.ok(r.unchanged);
  });

  await test('with partial application on, a block that yields no translation never calls the writer', async () => {
    const r = await run('html-block-ui', lines('html-ui'), blockPage, ui);
    assert.strictEqual(r.google, 1);
    assert.strictEqual(r.applyCalls, 0, 'There is nothing to apply');
    assert.ok(r.unchanged);
    assert.strictEqual(r.result.success, false);
    assert.strictEqual(r.result.status, 'INCOMPLETE_RATE_LIMITED');
    assert.match(r.result.error, /bloque|CAPTCHA/i, 'The user must see the provider reason: ' + r.result.error);
    assert.doesNotMatch(r.result.error, /verifica/i);
  });

  await test('a server error is reported as an unavailable provider, not as a rate limit', async () => {
    const r = await run('server-error', lines('500'), () => ({ status: 500, headers: {}, body: 'error' }), ui);
    assert.strictEqual(r.result.success, false); assert.ok(r.unchanged);
    assert.match(r.result.error, /indispon/i, r.result.error);
    assert.doesNotMatch(r.result.error, /rate limit/i, r.result.error);
  });

  await test('a disabled provider fallback is reported as NONE, and no other provider is contacted', async () => {
    const many = {};
    // Different words, not numbers: lines that differ only in a number now
    // share one translation (numberTemplate.js) and would need one request.
    const word = i => [...String(i)].map(d => 'abcdefghij'[d]).join('');
    for (let i = 0; i < 140; i++) many['line' + i] = `Villager ${word(i)} talks about the harvest festival.`;
    let n = 0;
    const r = await run('mid-job-429', many, (parts, q) => (++n === 1 ? translated(parts, q)
      : { status: 429, headers: { 'retry-after': '1' }, body: 'Too Many Requests' }), ui);
    assert.strictEqual(r.other, 0);
    assert.strictEqual(r.result.certificate?.fallbackStatus ?? r.result.certificate?.provider?.fallbackStatus, 'NONE');
    assert.match(r.result.error, /fallback: NONE/);
    // Control: the validated part is applied and the rest stays pending.
    assert.strictEqual(r.result.status, 'INCOMPLETE_RATE_LIMITED');
    const first = require('../../../src/translation/googleBatchPlanner').take(Object.values(many).map(text => [text]));
    assert.ok(first < 140, 'one request cannot hold every line');
    assert.strictEqual(r.result.appliedCount, first); assert.strictEqual(r.result.pending, 140 - first);
  });

  await test('control: HTTP 429 still stops after one request without writing', async () => {
    // At the smallest request size a 429 cannot shrink the request any more:
    // the job stops at once. (This case used to inherit that size from the
    // previous case by accident.)
    const adaptive = require('../../../src/translation/googleAdaptiveBatch');
    adaptive.shared.limits = { ...adaptive.FLOOR };
    const r = await run('rate-limit', lines('429'), () => ({ status: 429, headers: { 'retry-after': '30' }, body: 'Too Many Requests' }), strict);
    assert.strictEqual(r.google, 1); assert.strictEqual(r.applyCalls, 0); assert.ok(r.unchanged);
    assert.strictEqual(r.result.status, 'INCOMPLETE_RATE_LIMITED');
    assert.match(r.result.error, /rate limit/i);
  });

  await test('control: a successful translation is applied and verified', async () => {
    const r = await run('success', lines('ok'), translated, strict);
    assert.strictEqual(r.google, 1); assert.ok(!r.unchanged);
    assert.strictEqual(r.result.certificate.verification.verified, true);
    assert.strictEqual(r.result.pending, 0);
  });
})().finally(() => {
  https.request = originalRequest;
  try { require('../../../src/services/cache').closeDb(); } catch (_) {}
  try { const memory = require('../../../src/core/quality/translationMemory'); if (memory.db?.open) memory.db.close(); } catch (_) {}
  console.log(`pass=${pass} fail=${fail}`); process.exitCode = fail ? 1 : 0;
});
