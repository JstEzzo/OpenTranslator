'use strict';
// Audit 2026-12-06 (A-20): the provider error classifier must read the
// structured HTTP status first and never mistake digits inside a timeout
// message (15000 ms, 25000 ms, 4010 ms) for a 500 or a 401.
const assert = require('assert');
const C = require('../../../src/core/providers/providerErrorClassifier');

let pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; console.log('ok', name); }
  catch (e) { fail++; console.log('FAIL', name, '-', e.message); }
}
function httpError(status, message, headers) {
  const err = new Error(message || `HTTP ${status}`);
  err.statusCode = status;
  if (headers) err.headers = headers;
  return err;
}

test('timeout 15000 ms is a network error, not a 500', () => {
  assert.strictEqual(C.classify(new Error('timeout de 15000ms ao contatar google:gtx')).type, 'NETWORK_ERROR');
});
test('timeout 25000 ms is a network error, not a 500', () => {
  assert.strictEqual(C.classify(new Error('timeout de 25000ms ao contatar papago')).type, 'NETWORK_ERROR');
});
test('timeout 4010 ms is a network error, not a 401', () => {
  const r = C.classify(new Error('timeout de 4010ms ao contatar bing'));
  assert.strictEqual(r.type, 'NETWORK_ERROR');
  assert.notStrictEqual(r.type, 'AUTH_ERROR');
});
test('4010 ms without a timeout word is not an auth error', () => {
  assert.notStrictEqual(C.classify(new Error('request took 4010ms')).type, 'AUTH_ERROR');
});
test('structured 401 is an auth error', () => {
  assert.strictEqual(C.classify(httpError(401, 'request failed')).type, 'AUTH_ERROR');
});
test('structured 403 is an auth error', () => {
  assert.strictEqual(C.classify(new Error('x'), { statusCode: 403 }).type, 'AUTH_ERROR');
});
test('structured status wins over digits in the message', () => {
  assert.strictEqual(C.classify(httpError(500, 'timeout de 4010ms')).type, 'SERVER_ERROR');
});
test('429 with Retry-After in seconds', () => {
  const r = C.classify(httpError(429, 'HTTP 429', { 'retry-after': '7' }));
  assert.strictEqual(r.type, 'RATE_LIMITED');
  assert.strictEqual(r.retryAfterMs, 7000);
  assert.strictEqual(r.retryAfterProvided, true);
});
test('429 with Retry-After as an HTTP date', () => {
  const at = new Date(Date.now() + 30000).toUTCString();
  const r = C.classify(httpError(429, 'HTTP 429', { 'Retry-After': at }));
  assert.strictEqual(r.type, 'RATE_LIMITED');
  assert.ok(r.retryAfterMs > 25000 && r.retryAfterMs <= 30000, String(r.retryAfterMs));
});
test('429 without Retry-After keeps the 15 s default', () => {
  const r = C.classify(httpError(429));
  assert.strictEqual(r.retryAfterMs, 15000);
  assert.strictEqual(r.retryAfterProvided, false);
});
test('structured 500 is a server error', () => {
  assert.strictEqual(C.classify(httpError(500, 'boom')).type, 'SERVER_ERROR');
});
test('"HTTP 503" in a message is a server error', () => {
  assert.strictEqual(C.classify(new Error('HTTP 503 Service Unavailable')).type, 'SERVER_ERROR');
});
test('dropped connection by code is a network error', () => {
  const err = new Error('read failed'); err.code = 'ECONNRESET';
  assert.strictEqual(C.classify(err).type, 'NETWORK_ERROR');
});
test('socket hang up is a network error', () => {
  assert.strictEqual(C.classify(new Error('socket hang up')).type, 'NETWORK_ERROR');
});
test('a plain number in text is not a status', () => {
  assert.notStrictEqual(C.classify(new Error('line 500 of 4290 lines')).type, 'SERVER_ERROR');
  assert.notStrictEqual(C.classify(new Error('line 500 of 4290 lines')).type, 'RATE_LIMITED');
});

// Audit 2026-12-06: a translation answer that echoes "Sorry..." from the game
// read as Google's CAPTCHA page and paused Google for 5 minutes.
test('a JSON translation answer with "Sorry..." or "CAPTCHA" in it is not a block page', () => {
  const answer = JSON.stringify([[['Desculpe...', 'Sorry...', null, null, 10], ['Digite o CAPTCHA', 'Enter the CAPTCHA', null, null, 10]], null, 'en']);
  assert.notStrictEqual(C.classify(null, { statusCode: 200, body: answer }).type, 'CAPTCHA_OR_BLOCK');
  assert.notStrictEqual(C.classify(null, { statusCode: 200, body: '{"text":"unusual traffic"}' }).type, 'CAPTCHA_OR_BLOCK');
});
test('the real block page is still a block', () => {
  const page = '<html><head><title>Sorry...</title></head><body>Our systems have detected unusual traffic</body></html>';
  assert.strictEqual(C.classify(null, { statusCode: 200, body: page }).type, 'CAPTCHA_OR_BLOCK');
  assert.strictEqual(C.classify(null, { statusCode: 429, body: page }).type, 'CAPTCHA_OR_BLOCK');
});

console.log(`pass=${pass} fail=${fail}`);
process.exit(fail ? 1 : 0);
