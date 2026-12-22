'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const guard = require('../../../ui/xssGuard');
const source = fs.readFileSync(path.resolve(__dirname, '../../../ui/app.js'), 'utf8');
const functionSource = source.slice(source.indexOf('  async function refreshProviderHealth()'), source.indexOf('  let SESSION_TOKEN'));
async function render(health) {
  const elements = {
    'provider-health-grid': { innerHTML: '' },
    'provider-health-notice': { style: {}, innerHTML: '' },
  };
  const context = {
    rpc: async () => ({ ok: true, health }),
    $: id => elements[id], esc: guard.escapeHtml, num: guard.safeNum,
  };
  vm.runInNewContext(functionSource + ';this.refresh = refreshProviderHealth;', context);
  await context.refresh();
  return elements;
}
async function main() {
  const empty = await render({});
  assert(empty['provider-health-grid'].innerHTML.includes('UNKNOWN'));
  assert(!empty['provider-health-grid'].innerHTML.includes('NOT CONFIGURED'));
  const limited = await render({ 'google:gtx': { state: 'RATE_LIMITED' } });
  assert.strictEqual(limited['provider-health-notice'].style.display, 'block');
  assert(!limited['provider-health-notice'].innerHTML.includes('Tradução pausada'));
  const hostile = await render({ 'google:gtx': { state: '<img src=x onerror=alert(1)>' } });
  assert(!hostile['provider-health-grid'].innerHTML.includes('<img'));
  const detectionCode = source.slice(source.indexOf('  async function detectEngine(exePath, exeDir)'), source.indexOf('  function engineInfo(eng)'));
  const context = { rpc: async () => { throw new Error('server unavailable'); }, console: { warn() {} } };
  vm.runInNewContext(detectionCode + ';this.detect = detectEngine;', context);
  assert.strictEqual(await context.detect('missing.exe'), 'unknown');
  context.rpc = async () => 'mz';
  assert.strictEqual(await context.detect('game.exe'), 'mz');
  const statuses = source.slice(source.indexOf('  const SUPPORTED_ENGINES ='), source.indexOf('  function engineIsJS'));
  vm.runInNewContext(statuses + ';this.status = engineSupportStatus;', context);
  assert.strictEqual(context.status('unity'), 'partial');
  assert.strictEqual(context.status('bakin'), 'planned');
  const sessionCode = source.slice(source.indexOf('  let SESSION_TOKEN'), source.indexOf('  function basename('));
  let currentToken = 'before-restart';
  let deniedReason = 'TOKEN_INVALID';
  let pings = 0;
  const attempts = [];
  const response = (status, body) => ({ ok: status === 200, status, json: async () => body });
  const client = {
    window: {}, crypto: require('crypto'), setInterval() {}, setTimeout, console,
    async fetch(url, request) {
      if (url.startsWith('/api/ping?page=')) {
        pings++;
        return response(200, { token: currentToken });
      }
      const token = request.headers['X-OpenTranslator-Token'];
      attempts.push(token);
      return token === currentToken
        ? response(200, { ok: true, data: JSON.parse(request.body) })
        : response(403, { ok: false, reason: deniedReason });
    }
  };
  vm.runInNewContext(sessionCode + ';this.refreshSession = pingServer;', client);
  await client.refreshSession();
  currentToken = 'after-restart';
  const requests = await Promise.all([client.window.rpc('first'), client.window.rpc('second')]);
  assert.deepStrictEqual(requests.map(result => result.method), ['first', 'second']);
  assert.deepStrictEqual(attempts, ['before-restart', 'before-restart', 'after-restart', 'after-restart']);
  assert.strictEqual(pings, 2);
  currentToken = 'different-token';
  deniedReason = 'ORIGIN_NOT_ALLOWED';
  await assert.rejects(client.window.rpc('third'), error => error.reason === 'ORIGIN_NOT_ALLOWED');
  assert.strictEqual(pings, 2);
  assert.strictEqual(attempts.length, 5);
  console.log('pass=8 fail=0');
}
main().catch(err => { console.error(err); console.log('pass=0 fail=1'); process.exitCode = 1; });
