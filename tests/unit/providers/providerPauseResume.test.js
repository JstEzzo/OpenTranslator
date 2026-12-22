'use strict';
// Audit 2026-12-06: the rotation tells a temporary pause from a provider that
// cannot work for the job, keeps cancellation, and reports when work can
// resume; providerStopDetails reads each provider's own breaker key. A
// simulated clock drives every pause; no real provider is contacted.
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'ot-pause-'));
global.DATA_DIR = global.DATA_DIR || path.join(temp, 'state');
fs.mkdirSync(global.DATA_DIR, { recursive: true });
const logs = [];
global.log = (level, message) => logs.push(level + ' ' + message);

const { translateRotating, unavailableReason } = require('../../../src/translation/providerRotation');
const GlobalCircuitBreaker = require('../../../src/core/providers/globalCircuitBreaker');
const TranslationPipeline = require('../../../src/core/translationPipeline');
const TranslationCertificate = require('../../../src/core/quality/translationCertificate');

let pass = 0, fail = 0;
async function test(name, fn) {
  try { await fn(); pass++; console.log('ok', name); }
  catch (e) { fail++; console.log('FAIL', name, '-', e.stack.split('\n').slice(0, 2).join(' ')); }
}
const T0 = Date.UTC(2026, 11, 6, 12, 0, 0);
function clock() {
  const c = { t: T0, slept: 0 };
  c.now = () => c.t;
  c.sleep = ms => { c.t += ms; c.slept += ms; return new Promise(resolve => setImmediate(resolve)); };
  return c;
}
const rows = n => Array.from({ length: n }, (_, i) => ({ id: 't' + i, original: 'Line ' + i, clean: 'Line ' + i }));
const answer = (list, tag) => new Map(list.map(r => [r.id, tag + ' ' + r.clean]));
const blockedFor = (c, ms) => Object.assign(new Map(), { rateLimited: true, cooldownUntil: new Date(c.now() + ms).toISOString() });

(async () => {
  await test('short pause: the text waits for the paused service and is translated', async () => {
    const c = clock(); let bCalls = 0;
    const res = await translateRotating(rows(2), async (list, p) => {
      if (p === 'a') return new Map();                 // a leaves the texts unchanged
      if (++bCalls === 1) return blockedFor(c, 30 * 1000); // b pauses 30 s first
      return answer(list, 'B');
    }, { providers: ['a', 'b'], now: c.now, sleep: c.sleep });
    assert.strictEqual(res.size, 2);
    assert.deepStrictEqual(res.unchangedIds, []);
    assert.strictEqual(res.resumeAt, null);
    assert.ok(c.slept >= 30 * 1000, 'waited for the pause on the simulated clock');
  });

  await test('long pause: pending at once, with the time the service resumes', async () => {
    const c = clock();
    const res = await translateRotating(rows(2), async (list, p) =>
      p === 'a' ? blockedFor(c, 10 * 60 * 1000) : new Map(), { providers: ['a', 'b'], now: c.now, sleep: c.sleep });
    assert.deepStrictEqual(res.unchangedIds.sort(), ['t0', 't1']);
    assert.strictEqual(res.rateLimited, false);
    assert.ok(c.slept < 60 * 1000, 'did not wait for a 10-minute pause: ' + c.slept);
    assert.strictEqual(res.resumeAt, new Date(T0 + 10 * 60 * 1000).toISOString());
    assert.deepStrictEqual(res.pausedProviders.map(p => p.provider), ['a']);
  });

  await test('provider unavailable for the job: no waiting, others take over', async () => {
    const c = clock(); let bCalls = 0;
    const res = await translateRotating(rows(40), async (list, p) => {
      if (p === 'b') { bCalls++; throw Object.assign(new Error('LLM sem chave'), { code: 'PROVIDER_NOT_CONFIGURED' }); }
      return answer(list, 'A');
    }, { providers: ['a', 'b'], groupSize: 10, now: c.now, sleep: c.sleep });
    assert.strictEqual(res.size, 40);
    assert.strictEqual(bCalls, 1, 'an unavailable service is not asked again');
    assert.deepStrictEqual(res.unavailableProviders, [{ provider: 'b', reason: 'NOT_CONFIGURED' }]);
    assert.strictEqual(res.resumeAt, null);
  });

  await test('every provider unavailable: stops at once, not reported as a rate limit', async () => {
    const c = clock();
    const res = await translateRotating(rows(3), async () => {
      throw Object.assign(new Error('HTTP 403 Forbidden'), { statusCode: 403 });
    }, { providers: ['a', 'b'], now: c.now, sleep: c.sleep });
    assert.strictEqual(res.size, 0);
    assert.strictEqual(res.providerUnavailable, true);
    assert.strictEqual(res.rateLimited, false);
    assert.deepStrictEqual(res.unchangedIds.sort(), ['t0', 't1', 't2']);
    assert.strictEqual(res.resumeAt, null);
    assert.ok(c.slept < 5000);
  });

  await test('every provider paused past the wait: rate limited, with resume time', async () => {
    const c = clock();
    const res = await translateRotating(rows(2), async (list, p) =>
      blockedFor(c, (p === 'a' ? 20 : 15) * 60 * 1000), { providers: ['a', 'b'], maxWaitMs: 5 * 60 * 1000, now: c.now, sleep: c.sleep, log: global.log });
    assert.strictEqual(res.rateLimited, true);
    assert.ok(res.resumeAt, 'resume time reported');
    assert.ok(Date.parse(res.resumeAt) >= T0 + 15 * 60 * 1000 - 1000 && Date.parse(res.resumeAt) <= T0 + 16 * 60 * 1000, res.resumeAt);
    assert.ok(logs.some(l => /voltam a partir de/.test(l)));
  });

  await test('cancellation still stops the rotation', async () => {
    const c = clock(); let cancelled = false;
    await assert.rejects(translateRotating(rows(40), async (list, p) => {
      cancelled = true; return answer(list, p);
    }, { providers: ['a', 'b'], groupSize: 5, now: c.now, sleep: c.sleep, isCancelled: () => cancelled }),
    e => e.code === 'TRANSLATION_CANCELLED');
  });

  await test('the rotation marks fallback as done so the pipeline does not run another', async () => {
    const res = await translateRotating(rows(1), async list => answer(list, 'A'), { providers: ['a'] });
    assert.strictEqual(res.fallbackAttempted, true);
  });

  await test('unavailableReason separates configuration from a pause', () => {
    assert.strictEqual(unavailableReason({ code: 'PROVIDER_NOT_CONFIGURED' }), 'NOT_CONFIGURED');
    assert.strictEqual(unavailableReason({ statusCode: 401 }), 'AUTH_ERROR');
    assert.strictEqual(unavailableReason(new Error('HTTP 403 Forbidden')), 'AUTH_ERROR');
    assert.strictEqual(unavailableReason(new Error('HTTP 429 Too Many Requests')), null);
    assert.strictEqual(unavailableReason(new Error('timeout de 4010ms')), null);
  });

  const breaker = GlobalCircuitBreaker.getInstance();
  for (const k of ['google:gtx', 'bing', 'papago']) breaker.reset(k);
  const realNow = Date.now;
  await test('stop details: rate limit with resume time on the simulated clock', () => {
    Date.now = () => T0;
    try {
      breaker.recordError('bing', { type: 'RATE_LIMITED', statusCode: 429, retryAfterMs: 120000, retryAfterProvided: true });
    } finally { Date.now = realNow; }
    const d = TranslationPipeline.providerStopDetails('bing', T0 + 1000);
    assert.strictEqual(d.status, 'RATE_LIMITED');
    assert.ok(Date.parse(d.resumeAt) >= T0 + 120000, d.resumeAt);
    assert.strictEqual(TranslationPipeline.providerStopDetails('bing', T0 + 10 * 60 * 1000).resumeAt, null, 'past the pause: nothing to wait for');
  });
  await test('stop details: Bing is read from its own key, not from Google', () => {
    const g = TranslationPipeline.providerStopDetails('google', T0 + 1000);
    assert.strictEqual(g.resumeAt, null);
    assert.deepStrictEqual(g.providers.map(p => p.key), ['google:gtx']);
  });
  await test('stop details: rejected key needs configuration and has no resume time', () => {
    breaker.recordError('papago', { type: 'AUTH_ERROR', statusCode: 401 });
    const d = TranslationPipeline.providerStopDetails('papago', T0 + 1000);
    assert.strictEqual(d.status, 'UNAVAILABLE');
    assert.strictEqual(d.resumeAt, null);
    assert.strictEqual(d.providers[0].needsConfiguration, true);
  });
  await test('stop details: multi reports the provider that resumes first', () => {
    Date.now = () => T0;
    try {
      breaker.recordError('google:gtx', { type: 'CAPTCHA_OR_BLOCK', statusCode: 302, message: 'CAPTCHA' });
    } finally { Date.now = realNow; }
    const d = TranslationPipeline.providerStopDetails('multi', T0 + 1000);
    assert.strictEqual(d.providers.length, 3);
    assert.strictEqual(d.status, 'RATE_LIMITED', 'Bing (2 min) resumes before Google (15 min)');
    assert.ok(Date.parse(d.resumeAt) < T0 + 15 * 60 * 1000);
    assert.strictEqual(TranslationPipeline.providerStopStatus('google', T0 + 1000), 'BLOCKED');
  });
  await test('certificate carries the resume time in field and reason', () => {
    const at = new Date(T0 + 120000).toISOString();
    const cert = TranslationCertificate.issue({ engine: 'rpgmv', game: 'g', totalDetected: 10, translatable: 10,
      universeComplete: true, translatedNow: 4, pendingCount: 6, coveredTexts: 4, appliedCount: 0,
      isRateLimited: true, providerStatus: 'RATE_LIMITED', providerResumeAt: at, fallbackStatus: 'NONE' });
    assert.strictEqual(cert.finalStatus, 'INCOMPLETE_RATE_LIMITED');
    assert.strictEqual(cert.providerResumeAt, at);
    assert.ok(cert.reason.includes('Retome a partir de ' + at), cert.reason);
  });
  for (const k of ['google:gtx', 'bing', 'papago']) breaker.reset(k);

  console.log(`pass=${pass} fail=${fail}`);
  process.exit(fail ? 1 : 0);
})();
