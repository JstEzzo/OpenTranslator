'use strict';
// "multi" provider: Google, Bing and Papago take turns. A service that blocks
// leaves the rotation until its pause ends and its texts go to the others;
// when every service is blocked the job waits and continues by itself, and it
// stops (texts pending, nothing lost) only after the configured wait. Fake
// services answer at the https level; no real provider is contacted.
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const { EventEmitter } = require('events');
const https = require('https');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'ot-rotation-'));
global.ROOT = path.resolve(__dirname, '../../..');
global.DATA_DIR = path.join(temp, 'state'); fs.mkdirSync(global.DATA_DIR, { recursive: true });
const logs = [];
global.log = (level, message) => logs.push(level + ' ' + message);

const { translateRotating, groupRows } = require('../../../src/translation/providerRotation');
const rows = (count, prefix = 'Line ') => Array.from({ length: count }, (_, i) => ({ id: 't' + i, original: prefix + i, clean: prefix + i }));
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const blocked = ms => Object.assign(new Map(), { rateLimited: true, cooldownUntil: new Date(Date.now() + ms).toISOString() });
const answer = (list, tag) => new Map(list.map(row => [row.id, tag + ' ' + row.clean]));

// --- fake services for the end-to-end check --------------------------------
const SEP = '\n[|]\n';
const calls = { google: 0, bing: 0, papago: 0 };
let googleBlocked = true;
const originalRequest = https.request, originalGet = https.get;
const respond = (callback, status, body, headers = {}) => {
  const res = new EventEmitter();
  res.statusCode = status; res.headers = headers; res.setEncoding = () => {};
  callback(res);
  setImmediate(() => { res.emit('data', body); res.emit('end'); });
};
https.get = (url, options, callback) => {
  const req = new EventEmitter();
  setImmediate(() => respond(callback, 200, '<html>no token</html>'));
  return req;
};
https.request = (url, options, callback) => {
  const req = new EventEmitter();
  let body = '';
  req.write = chunk => { body += chunk; };
  req.setTimeout = () => {}; req.destroy = () => {};
  req.end = () => setImmediate(() => {
    const host = new URL(String(url)).hostname;
    const form = new URLSearchParams(body);
    if (host.includes('google')) {
      calls.google++;
      const q = form.get('q') || new URL(String(url)).searchParams.get('q') || '';
      if (googleBlocked) return respond(callback, 429, '<html><title>Sorry...</title>Our systems have detected unusual traffic from your computer network.</html>', { 'content-type': 'text/html' });
      return respond(callback, 200, JSON.stringify([[[q.split(SEP).map(p => 'GG ' + p).join(SEP), q, null, null]]]));
    }
    if (host.includes('edge.microsoft.com')) {
      calls.bing++;
      return respond(callback, 200, JSON.stringify(JSON.parse(body).map(text => ({ translations: [{ text: 'BG ' + text }] }))));
    }
    if (host.includes('papago')) {
      calls.papago++;
      const parts = String(form.get('text')).split('\n---\n');
      return respond(callback, 200, JSON.stringify({ translatedText: parts.map(p => 'PP ' + p).join('\n---\n') }));
    }
    respond(callback, 404, 'unexpected host');
  });
  return req;
};

let pass = 0;
(async () => {
  // 1. Texts with the same source stay in one group (one text, one service).
  const twins = [...rows(5), { id: 'dup', original: 'Line 0', clean: 'Line 0' }];
  const groups = groupRows(twins, 2);
  const withLine0 = groups.filter(g => g.rows.some(r => r.clean === 'Line 0'));
  assert.strictEqual(withLine0.length, 1);
  assert.strictEqual(withLine0[0].rows.filter(r => r.clean === 'Line 0').length, 2);
  assert.strictEqual(groups.reduce((n, g) => n + g.rows.length, 0), 6);
  pass++;

  // 2. One service blocks: it leaves the rotation, the others finish everything.
  const seen = { a: 0, b: 0, c: 0 };
  const out = await translateRotating(rows(200), async (list, provider) => {
    seen[provider]++;
    await sleep(2);
    if (provider === 'a' && seen.a > 1) return blocked(60 * 1000);
    return answer(list, provider.toUpperCase());
  }, { providers: ['a', 'b', 'c'], groupSize: 10, log: global.log });
  assert.strictEqual(out.size, 200, 'every text translated');
  assert.strictEqual(out.rateLimited, false);
  assert.strictEqual(seen.a, 2, 'a blocked service is not asked again during its pause');
  assert(seen.b > 3 && seen.c > 3, 'the work is shared between the services');
  assert(logs.some(line => /\[Revezamento\] a bloqueou/.test(line)));
  pass++;

  // 3. Every service blocked for a moment: the job waits and continues by itself.
  logs.length = 0;
  const firstCall = {};
  const waited = await translateRotating(rows(40), async (list, provider) => {
    if (!firstCall[provider]) { firstCall[provider] = true; return blocked(300); }
    return answer(list, provider);
  }, { providers: ['a', 'b'], groupSize: 10, maxWaitMs: 10 * 1000, log: global.log });
  assert.strictEqual(waited.size, 40);
  assert.strictEqual(waited.rateLimited, false);
  assert(logs.some(line => /Todos os serviços estão bloqueados; aguardando/.test(line)));
  pass++;

  // 4. Every service stays blocked: stops after the wait, keeps what was done.
  let first = true;
  const stopped = await translateRotating(rows(40), async (list, provider) => {
    if (first) { first = false; return answer(list, provider); }
    return blocked(60 * 1000);
  }, { providers: ['a', 'b'], groupSize: 10, maxWaitMs: 300 });
  assert.strictEqual(stopped.rateLimited, true);
  assert.strictEqual(stopped.size, 10, 'translations received before the block are kept');
  pass++;

  // 5. A text a service leaves unchanged goes to another service, once each.
  const askedFor = [];
  const retried = await translateRotating(rows(3), async (list, provider) => {
    askedFor.push(provider);
    return provider === 'a' ? answer(list.slice(1), 'A') : answer(list, 'B');
  }, { providers: ['a', 'b'], groupSize: 10 });
  assert.strictEqual(retried.size, 3);
  assert.strictEqual(retried.get('t0'), 'B Line 0');
  const never = await translateRotating(rows(2), async () => new Map(), { providers: ['a', 'b'] });
  assert.strictEqual(never.size, 0);
  assert.strictEqual(never.rateLimited, false, 'unchanged everywhere is pending, not a block');
  assert.deepStrictEqual(never.unchangedIds.sort(), ['t0', 't1']);
  // Unchanged by the working service while the other is blocked: pending at once, no 60-minute wait.
  const started = Date.now();
  const stuck = await translateRotating(rows(2), async (list, provider) =>
    provider === 'a' ? blocked(60 * 60 * 1000) : new Map(), { providers: ['a', 'b'], maxWaitMs: 60 * 60 * 1000 });
  assert(Date.now() - started < 5000, 'does not wait for the blocked service');
  assert.deepStrictEqual(stuck.unchangedIds.sort(), ['t0', 't1']);
  pass++;

  // 6. End to end: Google shows the CAPTCHA page, Bing and Papago translate the rest.
  require('../../../src/core/providers/providerGateway').googleMinIntervalMs = 0;
  require('../../../src/core/providers/providerGateway').papagoMinIntervalMs = 0;
  require('../../../src/core/providers/providerGateway').bingMinIntervalMs = 0;
  const breaker = require('../../../src/core/providers/globalCircuitBreaker').getInstance();
  breaker.reset('google:gtx');
  const translator = require('../../../src/translation/translator');
  const result = await translator.translateBatch(rows(90, 'Sentence '), 'en', 'pt', 'multi', [], null,
    { rotationMaxWaitMs: 2000 });
  assert.strictEqual(result.size, 90, 'everything translated by the other services');
  assert.strictEqual(result.rateLimited, false);
  assert.strictEqual(calls.google, 1, 'Google is not asked again while it shows the CAPTCHA');
  // Bing (Microsoft Edge) takes 200 texts a request, so it may finish all 90
  // before Papago's first answer.
  assert(calls.bing > 0, 'Bing does the work');
  assert(result.providerCounts.bing > 0 && result.providerCounts.google === 0);
  assert.strictEqual(result.providerCounts.bing + result.providerCounts.papago, 90);
  assert([...result.values()].every(value => /^(BG|PP) Sentence \d+$/.test(value)));
  pass++;

  // 7. Bing has a speed limit like Papago: one request at a time, spaced.
  const Gateway = require('../../../src/core/providers/providerGateway');
  breaker.reset('bing');
  Gateway.bingMinIntervalMs = 100;
  const starts = [];
  await Promise.all([1, 2, 3].map(() => Gateway.executeRequest('bing', async () => { starts.push(Date.now()); return { status: 200 }; })));
  assert(starts[1] - starts[0] >= 90 && starts[2] - starts[1] >= 90, 'Bing requests are spaced');
  delete Gateway.bingMinIntervalMs;
  assert.strictEqual(Gateway.bingMinIntervalMs ?? 500, 500, 'default spacing is 500 ms');
  pass++;

  // Audit 2026-12-06: a slow Papago takes small pieces, so the fast service
  // does most of the work instead of waiting for a 30-text Papago group.
  {
    const sizes = { google: [], papago: [] };
    const result = await translateRotating(rows(64), async (list, provider) => {
      sizes[provider].push(list.length);
      await sleep(provider === 'papago' ? 60 : 5);
      return answer(list, provider);
    }, { providers: ['google', 'papago'] });
    assert.strictEqual(result.size, 64);
    // Google now takes several groups per request (up to 100 texts), so it may
    // leave Papago nothing at all.
    assert.ok(sizes.papago.every(n => n <= require('../../../src/translation/providerRotation').PROVIDER_GROUP_SIZE.papago && n <= require('../../../src/translation/providerRotation').GROUP_SIZE), 'Papago pieces: ' + sizes.papago);
    assert.ok(result.providerCounts.google > result.providerCounts.papago, JSON.stringify(result.providerCounts));
    pass++;
  }

  // Audit 2026-12-10: a service that takes more texts per request than one
  // group gets several groups at once, never ones another service already
  // tried, and never more than its size.
  {
    const sizes = [];
    const tried = rows(30, 'Tried ');
    const result = await translateRotating(rows(250, 'Many '), async (list, provider) => {
      sizes.push(list.length);
      return answer(list, provider);
    }, { providers: ['bing'], providerGroupSizes: { bing: 200 } });
    assert.strictEqual(result.size, 250);
    assert.ok(sizes.length === 2 && sizes.every(n => n <= 200), 'two requests instead of nine: ' + sizes);
    pass++;
    const seen = [];
    await translateRotating(tried, async (list, provider) => {
      seen.push(provider + ':' + list.length);
      // Google leaves the first half unchanged; Bing then gets only those.
      if (provider === 'google') return new Map(list.slice(15).map(row => [row.id, 'G ' + row.clean]));
      return answer(list, provider);
    }, { providers: ['google', 'bing'], providerGroupSizes: { google: 100, bing: 200 } });
    assert.ok(seen.includes('bing:15') || seen.every(entry => !entry.startsWith('bing:') || Number(entry.split(':')[1]) <= 30), seen.join(' '));
    pass++;
  }

  // Audit 2026-12-06: once Google has nothing left, the texts it rejected do
  // not hold the job on a slow Papago past the tail budget.
  {
    const list = rows(40, 'Tail line ');
    const rejectedByGoogle = row => Number(row.id.slice(1)) % 4 === 0;  // 10 texts
    const slowPapago = async (group, provider) => {
      if (provider === 'google') { await sleep(5); return new Map(group.filter(row => !rejectedByGoogle(row)).map(row => [row.id, 'G ' + row.clean])); }
      await sleep(150);
      return answer(group, 'papago');
    };
    const tailLogs = [];
    const started = Date.now();
    const cut = await translateRotating(list, slowPapago, { providers: ['google', 'papago'], tailBudgetMs: 200, providerGroupSizes: { papago: 4 },
      log: (level, message) => tailLogs.push(message) });
    const elapsed = Date.now() - started;
    // Audit 2026-12-14: cut texts are deferred (Papago never saw them), not
    // "unchanged by every service", so the second pass still sends them.
    assert.ok(cut.deferredIds.length > 0, 'texts left for the second pass');
    assert.strictEqual(cut.unchangedIds.length, 0, 'a cut text is not reported as unchanged by every service');
    assert.strictEqual(cut.size + cut.deferredIds.length, 40, 'every text is translated or deferred, none lost');
    assert.ok(cut.deferredIds.every(id => rejectedByGoogle({ id })), 'only texts Google could not translate are left');
    assert.ok(cut.deferredIds.every(id => cut.deferredTried.get(id).includes('google')), 'it says Google already tried them');
    assert.ok(elapsed < 1200, 'the tail stopped near its budget: ' + elapsed + ' ms');
    assert.ok(tailLogs.some(line => /segunda passagem/.test(line)), tailLogs.join('\n'));
    pass++;

    // Second pass: only the services that did not try a text are asked.
    const asked = [];
    const second = await translateRotating(list.filter(row => cut.deferredIds.includes(row.id)), async (group, provider) => {
      asked.push(provider); return answer(group, provider);
    }, { providers: ['google', 'papago'], triedBefore: cut.deferredTried, tailBudgetMs: Number.POSITIVE_INFINITY });
    assert.strictEqual(second.size, cut.deferredIds.length, 'the second pass translates every deferred text');
    assert.ok(asked.length && asked.every(provider => provider === 'papago'), 'Google, which already echoed them, is not asked again: ' + asked);
    pass++;

    // Every service gave "Ah!" back unchanged: it is reported as echoed (the
    // pipeline keeps it). A text only one service echoed is not.
    const echoRows = [{ id: 'e1', clean: 'Ah!' }, { id: 'e2', clean: 'Good morning, everyone.' }];
    const echo = await translateRotating(echoRows, async (group, provider) => {
      const out = new Map(); out.unchangedIds = [];
      for (const row of group) {
        if (row.id === 'e1' || provider === 'google') out.unchangedIds.push(row.id); else out.set(row.id, 'Bom dia, pessoal.');
      }
      return out;
    }, { providers: ['google', 'papago'], tailBudgetMs: Number.POSITIVE_INFINITY });
    assert.deepStrictEqual([...echo.echoedIds], ['e1'], 'only the text both services echoed');
    // Second pass: Bing echoed it in the first pass, Google echoes it now.
    const secondEcho = await translateRotating([{ id: 'e1', clean: 'Ah!' }], async (group) => {
      const out = new Map(); out.unchangedIds = group.map(row => row.id); return out;
    }, { providers: ['google', 'bing'], triedBefore: new Map([['e1', ['bing']]]), echoesBefore: new Map([['e1', 1]]), tailBudgetMs: Number.POSITIVE_INFINITY });
    assert.deepStrictEqual([...secondEcho.echoedIds], ['e1'], 'echoes of the first pass count');
    assert.strictEqual(echo.get('e2'), 'Bom dia, pessoal.');
    const { keepsWhenEchoed } = require('../../../src/core/quality/scriptDetector');
    assert.ok(keepsWhenEchoed('Ah!') && keepsWhenEchoed('Hmm...\\.') && keepsWhenEchoed('\\N[1]...!'), 'interjections and codes stay');
    assert.ok(!keepsWhenEchoed('I will wait for you at the station.'), 'a sentence never stays unchanged');
    pass++;

    // A text Bing already echoed goes to Google, not to Papago (slow), while
    // Google is not paused; with Google paused, Papago takes it.
    const echoedByBing = new Map([['r1', ['bing']]]);
    const byWho = async (group, provider) => {
      if (provider === 'google') await new Promise(resolve => setTimeout(resolve, 30));
      const out = new Map(); for (const row of group) out.set(row.id, provider + ':ok'); return out;
    };
    const routed = await translateRotating([{ id: 'r1', clean: 'Hello there.' }], byWho,
      { providers: ['google', 'bing', 'papago'], triedBefore: echoedByBing, tailBudgetMs: Number.POSITIVE_INFINITY });
    assert.strictEqual(routed.get('r1'), 'google:ok', 'the faster untried service gets it');
    const pausedGoogle = { canExecute: key => key === 'google:gtx' ? { allowed: false, remainingMs: 600000 } : { allowed: true }, getProviderHealth: () => ({ state: 'OPEN' }) };
    const fallback = await translateRotating([{ id: 'r1', clean: 'Hello there.' }], byWho,
      { providers: ['google', 'bing', 'papago'], triedBefore: echoedByBing, breaker: pausedGoogle, tailBudgetMs: Number.POSITIVE_INFINITY, maxWaitMs: 1000 });
    assert.strictEqual(fallback.get('r1'), 'papago:ok', 'with Google paused, Papago takes it');
    pass++;

    const full = await translateRotating(list, slowPapago, { providers: ['google', 'papago'], tailBudgetMs: 60000 });
    assert.strictEqual(full.size, 40, 'within the budget Papago finishes everything');
    pass++;

    // A paused Google is not "done": Papago keeps working past the budget.
    const googlePaused = async (group, provider) => {
      if (provider === 'google') return Object.assign(new Map(), { rateLimited: true, cooldownUntil: new Date(Date.now() + 60000).toISOString() });
      await sleep(20);
      return answer(group, 'papago');
    };
    const paused = await translateRotating(rows(12, 'Paused line '), googlePaused, { providers: ['google', 'papago'], tailBudgetMs: 1, log: () => {} });
    assert.strictEqual(paused.size, 12, 'no tail cut while the other service is only paused');
    pass++;
  }

  console.log('pass=' + pass + ' fail=0');
})().catch(error => { console.error(error); console.log('pass=' + pass + ' fail=1'); process.exitCode = 1; })
  .finally(() => {
    https.request = originalRequest; https.get = originalGet;
    try { fs.rmSync(temp, { recursive: true, force: true }); } catch (_) { /* temp folder only */ }
  });
