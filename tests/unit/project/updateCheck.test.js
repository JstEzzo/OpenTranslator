'use strict';
// New-version check with a fake GitHub answer; no network.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'opent-update-'));
global.DATA_DIR = temp;
const { check, compare } = require('../../../src/services/updateCheck');

const page = tag => 'https://github.com/JstEzzo/OpenTranslator/releases/tag/' + tag;
const release = (tag, extra = {}) => ({ tag_name: tag, html_url: page(tag), draft: false, prerelease: false, ...extra });
const answer = (body, status = 200) => async () => { answer.calls = (answer.calls || 0) + 1; return { ok: status === 200, status, json: async () => body }; };
let pass = 0, fail = 0;
const test = async (name, fn) => { try { await fn(); pass++; console.log('ok ' + name); } catch (error) { fail++; console.log('FAIL ' + name + ' ' + error.stack); } };

(async () => {
  await test('versions follow the semantic order', () => {
    const order = ['1.0.0-preview.1', '1.0.0-preview.2', '1.0.0-preview.10', '1.0.0', '1.0.1', '1.2.0', '1.10.0', '2.0.0'];
    for (let i = 1; i < order.length; i++) assert.ok(compare(order[i], order[i - 1]) > 0, order[i]);
    assert.equal(compare('v1.0.0', '1.0.0'), 0);
    assert.equal(compare('nightly', '1.0.0'), 0);
  });
  await test('the newest stable version is reported; drafts, previews and foreign links are not', async () => {
    const res = await check({ force: true, current: '1.0.0', fetchImpl: answer([release('v1.1.0'), release('v1.2.0'), release('v3.0.0', { draft: true }),
      release('v2.0.0-preview.1', { prerelease: true }), release('v9.0.0', { html_url: 'https://example.com/x' })]) });
    assert.deepEqual(res, { ok: true, current: '1.0.0', available: true, latest: { version: '1.2.0', url: page('v1.2.0') } });
  });
  await test('someone on a preview is told about the next preview', async () => {
    const res = await check({ force: true, current: '1.0.0-preview.1', fetchImpl: answer([release('1.0.0-preview.2', { prerelease: true })]) });
    assert.equal(res.latest.version, '1.0.0-preview.2');
  });
  await test('an older release is not an update', async () => {
    assert.equal((await check({ force: true, current: '1.0.0', fetchImpl: answer([release('1.0.0-preview.1', { prerelease: true }), release('0.9.0')]) })).available, false);
  });
  await test('GitHub is asked once a day, unless the user asks', async () => {
    const fetchImpl = answer([release('v1.1.0')]);
    answer.calls = 0;
    const now = Date.now();
    await check({ force: true, current: '1.0.0', now, fetchImpl });
    assert.equal((await check({ current: '1.0.0', now: now + 1000, fetchImpl })).available, true);
    assert.equal(answer.calls, 1);
    await check({ current: '1.0.0', now: now + 25 * 3600 * 1000, fetchImpl });
    assert.equal(answer.calls, 2);
    assert.equal((await check({ current: '1.1.0', now: now + 1000, fetchImpl })).available, false, 'after the update the old answer is not used');
  });
  await test('no network or an error answer is reported, never as "up to date"', async () => {
    assert.equal((await check({ force: true, current: '1.0.0', fetchImpl: async () => { throw new Error('offline'); } })).ok, false);
    assert.equal((await check({ force: true, current: '1.0.0', fetchImpl: answer([], 403) })).ok, false);
  });
  fs.rmSync(temp, { recursive: true, force: true });
  console.log(`pass=${pass} fail=${fail}`);
  process.exitCode = fail ? 1 : 0;
})();
