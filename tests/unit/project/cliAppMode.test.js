'use strict';

// Audit 2026-12-06: `translate` runs inside the open app. A fake app server
// stands in for it: the CLI must start the job there with the app's saved
// options, follow it until it stops, show warnings with game text masked,
// and report where the job ran.

const assert = require('assert');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const ROOT = path.resolve(__dirname, '../../..');
const { maskGameText } = require(path.join(ROOT, 'src', 'cli', 'appClient'));

let pass = 0, fail = 0;
async function check(name, fn) {
  try { await fn(); pass++; console.log('ok ' + name); }
  catch (error) { fail++; console.log('FAIL ' + name + ' ' + (error.stack || error)); }
}

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'opent-cli-app-'));
const game = path.join(temp, 'game');
fs.mkdirSync(path.join(game, 'www', 'data'), { recursive: true });
fs.writeFileSync(path.join(game, 'www', 'data', 'System.json'), '{}');

const calls = [];
let polls = 0;
const jobId = 'job_1796500000000_abcdef12';
const server = http.createServer((req, res) => {
  const chunks = [];
  req.on('data', chunk => chunks.push(chunk));
  req.on('end', () => {
    const send = body => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };
    if (req.url === '/api/health') return send({ ok: true, status: 'healthy', token: 'test-token', pid: 4242 });
    if (req.url !== '/api/rpc' || req.headers['x-opentranslator-token'] !== 'test-token') {
      res.writeHead(403); return res.end('{}');
    }
    const { method, params } = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    calls.push({ method, params });
    const data = {
      loadCfg: () => ({ engine: 'multi', sl: 'ja', tl: 'pt' }),
      getLogs: () => params.afterId === 0 ? [{ id: 7, formatted: 'old line' }] : polls === 1
        ? [{ id: 8, formatted: '[WARN   ] [Revezamento] Bing bloqueou "Bom dia" 幽霊が出た' },
           { id: 9, formatted: '[INFO   ] progresso comum' }]
        : [],
      startTranslationJob: () => ({ ok: true, jobId }),
      getJobStatus: () => {
        polls++;
        return { ok: true, job: { id: jobId, gameDir: fs.realpathSync(game), state: polls < 2 ? 'TRANSLATING' : 'COMPLETED',
          current: polls < 2 ? 1 : 2, total: 2, active: polls < 2, translationOptions: { provider: 'multi', sl: 'ja', tl: 'pt' } } };
      },
      listRecoveryBackups: () => ({ ok: true, backups: [{ store: 'default', sessionId: jobId, files: 1 }] }),
    }[method];
    send(data ? { ok: true, data: data() } : { ok: false, error: 'unknown ' + method });
  });
});

function runCli(args, env) {
  return new Promise(resolve => {
    const child = spawn(process.execPath, [path.join(ROOT, 'src', 'cli', 'main.js'), ...args],
      { env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '', stderr = '';
    child.stdout.on('data', chunk => { stdout += chunk; });
    child.stderr.on('data', chunk => { stderr += chunk; });
    child.on('close', code => resolve({ code, stdout, stderr }));
  });
}

(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  try {
    let run;
    await check('translate starts the job inside the open app with the app configuration', async () => {
      // The app of this data folder announces itself in server.pid.
      fs.mkdirSync(path.join(temp, 'data'), { recursive: true });
      fs.writeFileSync(path.join(temp, 'data', 'server.pid'), '4242');
      run = await runCli(['translate', '--game', game, '--allow-partial', '--json'],
        { OPENT_APP_PORT: String(port), OPENT_DATA_DIR: path.join(temp, 'data') });
      const start = calls.find(call => call.method === 'startTranslationJob');
      assert.ok(start, run.stderr);
      assert.strictEqual(start.params.gamePath, fs.realpathSync(game));
      assert.strictEqual(start.params.options.provider, 'multi');
      assert.strictEqual(start.params.options.sl, 'ja');
      assert.strictEqual(start.params.options.tl, 'pt');
      assert.strictEqual(start.params.options.allowPartial, true);
    });
    await check('the CLI follows the app job until it stops and says where it ran', async () => {
      const result = JSON.parse(run.stdout);
      assert.strictEqual(result.ranIn, 'app');
      assert.strictEqual(result.jobId, jobId);
      assert.strictEqual(result.jobState, 'COMPLETED');
      assert.deepStrictEqual(result.backups, [{ store: 'default', sessionId: jobId, files: 1 }]);
      assert.ok(polls >= 2, 'polled until the job was no longer active');
      assert.match(run.stderr, /"event":"using_app"/);
    });
    await check('warnings from the app log are shown with game text masked', async () => {
      assert.match(run.stderr, /\[Revezamento\] Bing bloqueou "…" …/);
      assert.ok(!run.stderr.includes('Bom dia') && !run.stderr.includes('幽霊'), run.stderr);
      assert.ok(!run.stderr.includes('progresso comum'), 'ordinary info lines are not repeated');
      assert.ok(!run.stderr.includes('old line'), 'lines from before the job are skipped');
    });
    await check('an app of another data folder is never used', async () => {
      const empty = path.join(temp, 'empty-game');
      fs.mkdirSync(empty);
      const before = calls.length;
      const other = await runCli(['translate', '--game', empty, '--provider', 'google', '--json'],
        { OPENT_APP_PORT: String(port), OPENT_DATA_DIR: path.join(temp, 'other-data') });
      assert.strictEqual(calls.length, before, 'no RPC call reached the unrelated app');
      assert.ok(!/"using_app"/.test(other.stderr), other.stderr);
      assert.strictEqual(JSON.parse(other.stdout).ranIn, 'cli');
    });
    await check('masking covers quotes, Japanese brackets and CJK runs', async () => {
      assert.strictEqual(maskGameText('a "x y" b 「台詞」 c 幽霊 d'), 'a "…" b 「…」 c … d');
    });
  } finally {
    server.close();
    fs.rmSync(temp, { recursive: true, force: true });
  }
  console.log(`pass=${pass} fail=${fail}`);
  process.exitCode = fail ? 1 : 0;
})();
