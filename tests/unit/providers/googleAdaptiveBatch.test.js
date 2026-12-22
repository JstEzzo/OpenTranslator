'use strict';
// Google GTX and HTTP 429. A plain 429 makes the next requests smaller and the
// job continues; the size grows back after successful requests. A 429 that
// carries the "Sorry..." CAPTCHA page is a block of the connection: the job
// pauses at once and the breaker keeps the long pause. A fake Google answers
// at the https.request level; no real provider is contacted.
require('../../fastClock'); // the real pauses of the Google route, without the real waiting
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const { EventEmitter } = require('events');
const https = require('https');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'ot-google-adaptive-'));
global.ROOT = path.resolve(__dirname, '../../..');
global.DATA_DIR = path.join(temp, 'state'); fs.mkdirSync(global.DATA_DIR, { recursive: true });
const logs = [];
global.log = (level, message) => logs.push(level + ' ' + message);

const SEP = '\n[|]\n';
let reply = null;
const sent = [];
const originalRequest = https.request;
https.request = (url, options, callback) => {
  const req = new EventEmitter();
  let body = '';
  req.write = chunk => { body += chunk; };
  req.setTimeout = () => {}; req.destroy = () => {};
  req.end = () => setImmediate(() => {
    const q = new URLSearchParams(body).get('q') || '';
    const parts = q.split(SEP);
    sent.push(parts.length);
    const answer = reply(parts, q);
    const res = new EventEmitter();
    res.statusCode = answer.status; res.headers = answer.headers || {}; res.setEncoding = () => {};
    callback(res);
    setImmediate(() => { res.emit('data', answer.body); res.emit('end'); });
  });
  return req;
};
const translated = (parts, q) => ({ status: 200, headers: {},
  body: JSON.stringify([[[parts.map(part => 'PT ' + part).join(SEP), q, null, null]]]) });
const plain429 = () => ({ status: 429, headers: {}, body: 'Too Many Requests' });
const captcha429 = () => ({ status: 429, headers: { 'content-type': 'text/html' },
  body: '<html><head><title>Sorry...</title></head><body>Our systems have detected unusual traffic from your computer network.</body></html>' });

require('../../../src/core/providers/providerGateway').googleMinIntervalMs = 0;
const Breaker = require('../../../src/core/providers/globalCircuitBreaker');
const breaker = Breaker.getInstance();
breaker.baseCooldownMs = 20; // short pauses for the test; the rule is the same
const Classifier = require('../../../src/core/providers/providerErrorClassifier');
const { GoogleAdaptiveBatch, CEILING, FLOOR, PROBE_AFTER } = require('../../../src/translation/googleAdaptiveBatch');
const { take } = require('../../../src/translation/googleBatchPlanner');
const translator = require('../../../src/translation/translator');

const texts = count => Array.from({ length: count }, (_, i) => ({ id: 't' + i, original: 'Line ' + i, clean: 'Line ' + i }));
async function translate(count, answer) {
  reply = answer; sent.length = 0; logs.length = 0;
  breaker.reset('google:gtx');
  const adaptive = new GoogleAdaptiveBatch();
  const result = await translator.translateBatch(texts(count), 'en', 'pt', 'google', [], null,
    { allowProviderFallback: false, googleAdaptiveBatch: adaptive });
  return { result, adaptive, health: breaker.getProviderHealth('google:gtx') };
}

let pass = 0;
// More texts than one request can hold (Google takes up to 100 short texts).
const MANY = 250;
(async () => {
  // 1. Size controller: halves down to the floor, grows back after successes.
  const control = new GoogleAdaptiveBatch();
  assert.deepStrictEqual(control.current(), { ...CEILING });
  assert.strictEqual(control.shrink(), true);
  assert.strictEqual(control.current().maxItems, CEILING.maxItems / 2);
  while (control.shrink()) { /* down to the floor */ }
  assert.deepStrictEqual(control.current(), { ...FLOOR });
  assert.strictEqual(control.shrink(), false, 'no smaller size below the floor');
  for (let i = 0; i < 2000; i++) control.success();
  assert.deepStrictEqual(control.current(), { ...CEILING }, 'returns to the normal size after a long run of successes');
  // It learns the refused size: it grows back only to just below it, so the
  // same 429 does not repeat, and tries bigger only after a long run.
  const learn = new GoogleAdaptiveBatch();
  learn.shrink({ maxCharacters: 1215, maxBytes: 1215, maxItems: 4 });
  for (let i = 0; i < PROBE_AFTER - 1; i++) learn.success();
  assert(learn.current().maxCharacters <= Math.floor(1215 * 0.9), 'never grows back to the refused size');
  assert(learn.current().maxItems < 4);
  for (let i = 0; i < 200; i++) learn.success();
  assert(learn.current().maxCharacters > Math.floor(1215 * 0.9), 'probes a bigger size after a long run');
  pass++;

  // 2. take(): respects the limits but always sends at least one text.
  const entries = ['a'.repeat(10), 'b'.repeat(10), 'c'.repeat(10)].map(text => [text, []]);
  assert.strictEqual(take(entries, { maxCharacters: 1000, maxBytes: 1000, maxItems: 2 }), 2);
  assert.strictEqual(take(entries, { maxCharacters: 5, maxBytes: 1000, maxItems: 10 }), 1);
  pass++;

  // 3. Classification: a 429 with the CAPTCHA page is a block, a plain 429 is a rate limit.
  assert.strictEqual(Classifier.classify(null, { statusCode: 429, body: captcha429().body }).type, 'CAPTCHA_OR_BLOCK');
  assert.strictEqual(Classifier.classify(null, { statusCode: 429, body: 'Too Many Requests' }).type, 'RATE_LIMITED');
  pass++;

  // 4. Google refuses requests with more than 8 texts (plain 429): the job
  //    shrinks, continues and translates everything.
  const big = await translate(MANY, parts => parts.length > 8 ? plain429() : translated(parts, parts.join(SEP)));
  assert.strictEqual(big.result.size, MANY, 'every text translated after shrinking');
  assert.strictEqual(big.result.rateLimited, undefined);
  assert.strictEqual(big.result.get('t39'), 'PT Line 39');
  assert(sent[0] > 8 && sent.slice(1).some(n => n <= 8), 'first request too big, later ones smaller');
  assert(logs.some(line => /lote reduzido para/.test(line)));
  pass++;

  // 5. 429 with the CAPTCHA page: one request, then the job pauses with the long pause.
  const blocked = await translate(MANY, captcha429);
  assert.strictEqual(sent.length, 1, 'a blocked connection is not hammered with smaller requests');
  assert.strictEqual(blocked.result.size, 0);
  assert.strictEqual(blocked.result.rateLimited, true);
  const pauseMs = new Date(blocked.health.cooldownUntil).getTime() - Date.now();
  assert(pauseMs > 60 * 1000, 'CAPTCHA keeps the long pause even with HTTP 429');
  pass++;

  // 6. 429 even at the smallest size: the job stops after a bounded number of requests.
  const always = await translate(MANY, plain429);
  assert.strictEqual(always.result.rateLimited, true);
  assert.strictEqual(always.result.size, 0);
  assert(sent.length <= 8, 'bounded retries, got ' + sent.length);
  assert(logs.some(line => /tradução pausada/.test(line)));
  pass++;

  // 7. After one 429 followed by successes, the pause between requests goes
  //    back to normal (it used to stay long for the rest of the job).
  // The spacing is the larger of the minimum (times the 429 pressure) and
  // 5 ms per character sent. With up to 100 texts a request the character
  // part is a few seconds, so the minimum is set high enough for the 429
  // pressure to show, and the check compares gaps instead of a fixed number.
  const Gateway = require('../../../src/core/providers/providerGateway');
  Gateway.googleMinIntervalMs = 3000;
  const times = [];
  let first = true;
  await translate(MANY, parts => { times.push(Date.now());
    if (first) { first = false; return plain429(); }
    return translated(parts, parts.join(SEP)); });
  const gaps = times.slice(2).map((t, i) => t - times[i + 1]);
  assert(gaps.length >= 2, 'several requests after the 429');
  // The first request after the 429 still waits longer; after a success it is normal again.
  assert(gaps[0] >= 5500, 'longer pause right after the 429, got ' + gaps.join(', ') + ' ms');
  assert(gaps.slice(1).every(gap => gap < gaps[0] - 500), 'normal pause after successes, got ' + gaps.join(', ') + ' ms');
  Gateway.googleMinIntervalMs = 0;
  pass++;

  // 8. A 4xx answer (eureca2: HTTP 405) is the same on every try: no retries,
  //    the texts are left for the other services at once.
  const refused = await translate(10, () => ({ status: 405, headers: {}, body: 'Method Not Allowed' }));
  assert.strictEqual(refused.result.size, 0);
  assert.strictEqual(sent.length, 1, 'one request, no retries; got ' + sent.length);
  pass++;

  console.log('pass=' + pass + ' fail=0');
})().catch(error => { console.error(error); console.log('pass=' + pass + ' fail=1'); process.exitCode = 1; })
  .finally(() => {
    https.request = originalRequest;
    // The translation cache database may still hold its file open on Windows.
    try { fs.rmSync(temp, { recursive: true, force: true }); } catch (_) { /* temp folder only */ }
  });
