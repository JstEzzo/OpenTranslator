'use strict';
// Audit 2026-12-06 (A-05/A-09): run, dryRun, the job, the CLI JSON, the CLI
// exit code and the certificate tell apart "zero texts", "already
// translated", "engine without adapter" and "applied". An engine that only
// the generic scanner can read is announced before anything is written and
// runs only when confirmed. Synthetic folders; no network is used.

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const repo = path.resolve(__dirname, '../../..');
const TranslationPipeline = require('../../../src/core/translationPipeline');
const TranslationCertificate = require('../../../src/core/quality/translationCertificate');

let passes = 0;
let failures = 0;
async function check(name, fn) {
  try { await fn(); passes++; console.log('  ok   ' + name); }
  catch (error) { failures++; console.log('  FAIL ' + name + '\n       ' + error.message); }
}
const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'opent-outcome-'));
function snapshot(dir) {
  const out = {};
  (function walk(current) {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) walk(full);
      else out[path.relative(dir, full)] = crypto.createHash('sha256').update(fs.readFileSync(full)).digest('hex');
    }
  })(dir);
  return out;
}
function tyranoGame(name) {
  const dir = path.join(root, name);
  fs.mkdirSync(path.join(dir, 'data', 'others', 'plugin'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'data', 'scenario'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'data', 'scenario', 'first.ks'), '*start\n[cm]\nOpen the gate.[p]\n');
  fs.writeFileSync(path.join(dir, 'data', 'scenario', 'notes.txt'), 'Return home before night falls.');
  return dir;
}
function zeroGame(name) {
  const dir = path.join(root, name);
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, 'payload.bin'), Buffer.from([0, 1, 2, 3, 4]));
  return dir;
}
// Every detected engine has an adapter today. The rule for one without it is
// kept alive by taking the TyranoScript adapter away, here and in the CLI.
const without = path.join(root, 'without-adapter.js');
fs.writeFileSync(without, `require(${JSON.stringify(path.join(repo, 'src/core/detection/engineRegistry'))}).adapters.delete('tyrano');`);
require(without);
function cli(args, preload = []) {
  const data = fs.mkdtempSync(path.join(root, 'cli-data-'));
  const res = spawnSync(process.execPath, [...preload, path.join(repo, 'src/cli/main.js'), ...args],
    { cwd: repo, encoding: 'utf8', env: { ...process.env, OPENT_DATA_DIR: data }, timeout: 120000, windowsHide: true });
  let json = null;
  try { json = JSON.parse(res.stdout); } catch (_) { /* reported below */ }
  return { code: res.status, json, stderr: res.stderr, stdout: res.stdout };
}

(async () => {
  const pipeline = new TranslationPipeline();

  await check('a detected engine without adapter is refused before writing, naming the generic coverage', async () => {
    const dir = tyranoGame('tyrano-run');
    const before = snapshot(dir);
    const result = await pipeline.run(dir, { provider: 'google', allowNetworkFallback: false, allowProviderFallback: false });
    assert.equal(result.success, false);
    assert.equal(result.status, 'UNSUPPORTED_ENGINE');
    assert.equal(result.outcome, 'UNSUPPORTED_ENGINE');
    assert.equal(result.adapterResolution.detectedEngine, 'tyrano');
    assert.equal(result.adapterResolution.adapterId, 'generic');
    assert.equal(result.adapterResolution.genericFallback, true);
    assert.match(result.error, /Engine scripts and archives/);
    assert.deepEqual(snapshot(dir), before, 'nothing may be written');
  });

  await check('the dry run of such an engine shows the adapter really used and warns', async () => {
    const dir = tyranoGame('tyrano-dry');
    const before = snapshot(dir);
    const result = await pipeline.dryRun(dir, {});
    assert.equal(result.adapterResolution.adapterId, 'generic');
    assert.equal(result.adapterResolution.genericFallback, true);
    if (result.success) {
      assert.equal(result.outcome, 'DRY_RUN');
      assert.ok(result.warnings.some(w => /generic scanner/.test(w)), JSON.stringify(result.warnings));
    } else {
      assert.equal(result.outcome, 'ZERO_TEXTS');
    }
    assert.deepEqual(snapshot(dir), before);
  });

  await check('zero texts read the same in run and dryRun', async () => {
    const dir = zeroGame('zero');
    const run = await pipeline.run(dir, { provider: 'google', allowNetworkFallback: false, allowProviderFallback: false });
    const dry = await pipeline.dryRun(dir, {});
    assert.equal(run.outcome, 'ZERO_TEXTS', JSON.stringify(run).slice(0, 300));
    assert.equal(dry.outcome, 'ZERO_TEXTS', JSON.stringify(dry).slice(0, 300));
    assert.equal(run.status, 'NOTHING_TO_TRANSLATE', 'U7/U8 status kept');
  });

  await check('the certificate separates already translated from applied', async () => {
    const base = { engine: 'rpgmaker', game: 'Sample', totalDetected: 20, translatable: 20, cacheHits: 20,
      translatedNow: 0, pendingCount: 0, coveredTexts: 20, isRateLimited: false, qaErrorsCount: 0,
      verificationStatus: 'VERIFIED', verification: { verified: true, present: 20, missing: 0, checked: 20 } };
    const upToDate = TranslationCertificate.issue({ ...base, appliedCount: 0, alreadyUpToDate: true });
    assert.equal(upToDate.outcome, 'NO_CHANGE_NEEDED', upToDate.reason);
    const applied = TranslationCertificate.issue({ ...base, appliedCount: 20 });
    assert.equal(applied.outcome, 'APPLIED', applied.reason);
    const unsupported = TranslationCertificate.issue({ ...base, appliedCount: 0, isUnsupported: true });
    assert.equal(unsupported.outcome, 'UNSUPPORTED_ENGINE', unsupported.reason);
    const empty = TranslationCertificate.issue({ ...base, totalDetected: 0, translatable: 0, coveredTexts: 0, appliedCount: 0 });
    assert.equal(empty.outcome, 'ZERO_TEXTS', empty.reason);
  });

  await check('CLI translate: engine without adapter gives outcome UNSUPPORTED_ENGINE, exit 5, nothing written', async () => {
    const dir = tyranoGame('tyrano-cli');
    const before = snapshot(dir);
    const res = cli(['translate', '--game', dir, '--provider', 'google', '--json'], ['--require', without]);
    assert.equal(res.code, 5, res.stdout + res.stderr);
    assert.equal(res.json.outcome, 'UNSUPPORTED_ENGINE');
    assert.equal(res.json.adapterResolution.adapterId, 'generic');
    assert.deepEqual(snapshot(dir), before);
  });

  await check('CLI translate: zero texts gives outcome ZERO_TEXTS and exit 5, not 0', async () => {
    const res = cli(['translate', '--game', zeroGame('zero-cli'), '--provider', 'google', '--json']);
    assert.equal(res.json.outcome, 'ZERO_TEXTS', res.stdout);
    assert.equal(res.code, 5);
  });

  // Audit 2026-12-15: without --json the run is read by a person: a summary
  // in Portuguese, no JSON on either stream; the exit code is the same.
  await check('CLI translate without --json: a readable summary, same exit code', async () => {
    const res = cli(['translate', '--game', zeroGame('zero-human'), '--provider', 'google']);
    assert.equal(res.code, 5);
    assert.equal(res.json, null, 'no JSON on stdout');
    assert.match(res.stdout, /^Resultado: /m, res.stdout);
    assert.ok(!/^\{/m.test(res.stderr), 'no JSON lines on stderr: ' + res.stderr.slice(0, 300));
  });

  // Audit 2026-12-15: several --game run one after another, each with its
  // own summary, and the worst result sets the exit code.
  await check('CLI translate with two --game: one summary per game, in order', async () => {
    const res = cli(['translate', '--game', zeroGame('zero-multi-a'), '--game', zeroGame('zero-multi-b'), '--provider', 'google']);
    assert.equal(res.code, 5);
    assert.match(res.stdout, /===== Jogo 1 de 2: zero-multi-a[\s\S]*Resultado: [\s\S]*===== Jogo 2 de 2: zero-multi-b[\s\S]*Resultado: /, res.stdout);
    const json = cli(['translate', '--game', zeroGame('zero-multi-c'), '--game', zeroGame('zero-multi-d'), '--provider', 'google', '--json']);
    assert.ok(Array.isArray(json.json) && json.json.length === 2, json.stdout.slice(0, 300));
  });

  await check('CLI dry-run: zero texts and the generic fallback are visible in the JSON', async () => {
    const zero = cli(['dry-run', '--json', '--game', zeroGame('zero-dry-cli')]);
    assert.equal(zero.json.outcome, 'ZERO_TEXTS');
    assert.equal(zero.code, 5);
    const tyrano = cli(['dry-run', '--json', '--game', tyranoGame('tyrano-dry-cli')], ['--require', without]);
    assert.equal(tyrano.json.adapterResolution.genericFallback, true, tyrano.stdout);
  });

  await check('the UI words each outcome and offers the generic scan only as an explicit option', async () => {
    const app = fs.readFileSync(path.join(repo, 'ui/app.js'), 'utf8');
    const i18n = fs.readFileSync(path.join(repo, 'ui/i18n.js'), 'utf8');
    assert.match(app, /<input id="mAllowGeneric" type="checkbox">/, 'unchecked by default');
    assert.match(app, /allowGenericFallback: \$\("mAllowGeneric"\)\?\.checked === true/);
    for (const text of ['No translatable text found. Nothing was changed.', 'Already translated. No game file needed changes.']) {
      assert.ok(app.includes(text), text);
      assert.ok(i18n.includes(JSON.stringify(text) + ':'), 'Portuguese text for ' + text);
    }
    assert.match(app, /outcome === 'UNSUPPORTED_ENGINE'/);
  });

  fs.rmSync(root, { recursive: true, force: true });
  console.log(`pass=${passes} fail=${failures}`);
  process.exitCode = failures ? 1 : 0;
})();
