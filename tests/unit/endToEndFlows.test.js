'use strict';
// Audit 2026-12-06: end-to-end flows on a synthetic RPG Maker MZ copy, through
// the CLI (child processes) and through the RPC handlers (in process):
// normal run, repeated run, backup failure, error on the second file write,
// rollback. Google is answered by a fake at the https level and faults are
// injected by a preload; no real provider, game or save is touched.
// Cancellation/resume and a process killed between two writes are covered by
// automationCli and txBackupRecovery.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '../..');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'ot-e2e-'));
const state = path.join(temp, 'state');
fs.mkdirSync(state, { recursive: true });

// ---- preload: fake Google + fault injection (OT_FAULT) ---------------------
const preload = path.join(temp, 'fake-google.cjs');
fs.writeFileSync(preload, `
'use strict';
const https = require('https');
const { EventEmitter } = require('events');
const Module = require('module');
const fs = require('fs');
const path = require('path');
const SEP = '\\n[|]\\n';
const respond = (callback, status, body) => {
  const res = new EventEmitter();
  res.statusCode = status; res.headers = { 'content-type': 'application/json' }; res.setEncoding = () => {};
  callback(res);
  setImmediate(() => { res.emit('data', body); res.emit('end'); });
};
https.get = (url, options, callback) => {
  const req = new EventEmitter(); req.setTimeout = () => {}; req.destroy = () => {};
  setImmediate(() => respond(typeof options === 'function' ? options : callback, 200, '<html></html>'));
  return req;
};
https.request = (url, options, callback) => {
  const req = new EventEmitter(); let body = '';
  req.write = chunk => { body += chunk; }; req.setTimeout = () => {}; req.destroy = () => {};
  req.end = () => setImmediate(() => {
    const u = new URL(String(url));
    if (!u.hostname.includes('google')) return respond(callback, 404, 'unexpected host');
    const q = new URLSearchParams(body).get('q') || u.searchParams.get('q') || '';
    respond(callback, 200, JSON.stringify([[[q.split(SEP).map(p => 'PT ' + p).join(SEP), q, null, null]]]));
  });
  return req;
};
const load = Module.prototype.require;
Module.prototype.require = function (id) {
  const loaded = load.apply(this, arguments);
  if (/providerGateway$/.test(id) && loaded && !loaded.__e2e) {
    loaded.__e2e = true; loaded.googleMinIntervalMs = 0;
  }
  if (process.env.OT_FAULT === 'backup' && /backupManager$/.test(id) && loaded && loaded.prototype && !loaded.__e2e) {
    loaded.__e2e = true;
    loaded.prototype.createSessionBackup = () => ({ success: false, error: 'simulated backup failure' });
  }
  return loaded;
};
if (process.env.OT_FAULT === 'second-write') {
  // One failure only, on the second game data file: the restore that follows
  // must be able to write.
  const rename = fs.renameSync; const seen = new Set(); let fired = false;
  fs.renameSync = function (from, to) {
    const target = path.resolve(String(to));
    if (!fired && /[\\\\/]data[\\\\/][^\\\\/]+\\.json$/i.test(target) && !/\\.ot_|\\.opent/i.test(target)) {
      seen.add(target);
      if (seen.size === 2) { fired = true; throw Object.assign(new Error('simulated write failure on the second file'), { code: 'EIO' }); }
    }
    return rename.apply(this, arguments);
  };
}
`);

// ---- synthetic game --------------------------------------------------------
function makeGame(name) {
  const game = path.join(temp, name);
  fs.mkdirSync(path.join(game, 'data'), { recursive: true });
  fs.mkdirSync(path.join(game, 'js', 'plugins'), { recursive: true });
  fs.writeFileSync(path.join(game, 'js', 'rmmz_core.js'), 'Utils.RPGMAKER_VERSION = "1.8.1";');
  fs.writeFileSync(path.join(game, 'js', 'plugins.js'), 'var $plugins =\n[\n];\n');
  fs.writeFileSync(path.join(game, 'data', 'System.json'), JSON.stringify({ gameTitle: 'A quiet harbor town', locale: 'en_US' }));
  fs.writeFileSync(path.join(game, 'data', 'Items.json'), JSON.stringify([null,
    { id: 1, name: 'Healing herb', description: 'Restores a little health to one ally.', note: '' }]));
  return game;
}
const skip = rel => /^(\.ot_|\.opent|ot_backups?|backup)/i.test(rel) || /[\\/](\.ot_|\.opent)/i.test(rel);
function snapshot(game) {
  const out = {};
  const walk = dir => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      const rel = path.relative(game, full);
      if (skip(rel)) continue;
      if (entry.isDirectory()) walk(full);
      else out[rel.replaceAll('\\', '/')] = crypto.createHash('sha256').update(fs.readFileSync(full)).digest('hex');
    }
  };
  walk(game);
  return out;
}
function cli(args, fault) {
  const env = { ...process.env, OPENT_DATA_DIR: state };
  delete env.OT_FAULT;
  if (fault) env.OT_FAULT = fault;
  const child = spawnSync(process.execPath, ['--require', preload, path.join(root, 'src/cli/main.js'), ...args],
    { cwd: root, encoding: 'utf8', env, timeout: 120000, windowsHide: true });
  assert.ifError(child.error);
  let json = null;
  try { json = JSON.parse(child.stdout); } catch (_) { /* reported below */ }
  return { code: child.status, json, stdout: child.stdout, stderr: child.stderr };
}
const tr = ['translate', '--source', 'en', '--target', 'pt-BR', '--provider', 'google', '--json'];

let pass = 0, fail = 0;
async function test(name, fn) {
  try { await fn(); pass++; console.log('ok', name); }
  catch (e) { fail++; console.log('FAIL', name, '-', e.message.split('\n').slice(0, 6).join(' | ')); }
}

(async () => {
  const game = makeGame('Harbor');
  const original = snapshot(game);
  let applied, firstBackup;

  // A synthetic game has no external list of its texts, so the pipeline
  // cannot claim completeness: the run is PARTIAL (exit 3) with every
  // extracted text applied. That is the honest outcome, checked as such.
  await test('CLI translate: both data files are written and verified', () => {
    const r = cli([...tr, '--game', game]);
    assert.equal(r.code, 3, r.stdout + r.stderr);
    assert.equal(r.json.outcome, 'PARTIAL');
    assert.equal(r.json.counts.appliedCount, 3);
    assert.equal(r.json.counts.pendingCount, 0);
    assert.equal(r.json.counts.universeUnknown, true);
    firstBackup = r.json.backups[0];
    applied = snapshot(game);
    assert.notEqual(applied['data/System.json'], original['data/System.json']);
    assert.notEqual(applied['data/Items.json'], original['data/Items.json']);
    assert.match(fs.readFileSync(path.join(game, 'data', 'System.json'), 'utf8'), /PT A quiet harbor town/);
  });

  // Audit 2026-12-15: a new translation first undoes the earlier one, so it
  // starts from the original; its own backup then holds the original bytes.
  let secondBackup;
  await test('CLI repeated run: the first translation undone, everything from cache, same files', () => {
    const r = cli([...tr, '--game', game]);
    assert.equal(r.json.counts.cacheHits, 3);
    assert.equal(r.json.counts.translatedNow, 0);
    assert.deepEqual(r.json.restoredPreviousTranslations, [firstBackup.sessionId]);
    secondBackup = r.json.backups[0];
    assert.notEqual(secondBackup.sessionId, firstBackup.sessionId);
    assert.deepEqual(snapshot(game), applied);
  });

  await test('CLI rollback of the latest session: every file back to the original bytes', () => {
    const r = cli(['rollback', '--game', game, '--session', secondBackup.sessionId, '--store', secondBackup.store, '--json']);
    assert.equal(r.code, 0, r.stdout + r.stderr);
    assert.deepEqual(snapshot(game), original, 'same files, same bytes, nothing extra');
  });

  await test('CLI backup failure: refused, game byte-identical', () => {
    const g = makeGame('BackupFails');
    const before = snapshot(g);
    const r = cli([...tr, '--game', g], 'backup');
    assert.notEqual(r.code, 0, 'a failed backup is not a success');
    assert.equal(r.json && r.json.ok === true, false);
    assert.match(JSON.stringify(r.json), /backup/i);
    assert.deepEqual(snapshot(g), before);
  });

  await test('CLI error on the second file write: first file restored, game byte-identical', () => {
    const g = makeGame('SecondWrite');
    const before = snapshot(g);
    const r = cli([...tr, '--game', g], 'second-write');
    assert.notEqual(r.code, 0, 'a failed write is not a success');
    assert.deepEqual(snapshot(g), before);
    const leftovers = fs.readdirSync(path.join(g, 'data')).filter(f => /\.tmp$/.test(f));
    assert.deepEqual(leftovers, [], 'no temporary file left in data/');
  });

  // Audit 2026-12-19: one command does the checks, and the folder is enough.
  await test('CLI one command: --conferir and --imagens, verify and rollback with the folder alone', () => {
    const g = makeGame('OneCommand');
    fs.mkdirSync(path.join(g, 'img', 'pictures'), { recursive: true });
    const picture = path.join(g, 'img', 'pictures', 'sign.png');
    fs.writeFileSync(picture, 'original picture');
    const before = snapshot(g);
    process.env.OPENT_IMAGE_PYTHON = path.join(temp, 'no-python.exe'); // no OCR in this test
    const r = cli([...tr, '--game', g, '--conferir', '--imagens']);
    assert.equal(r.json.check.ok, true, JSON.stringify(r.json.check).slice(0, 400));
    assert.deepEqual([r.json.check.verify.content.present, r.json.check.verify.content.checked], [3, 3]);
    assert.equal(r.json.check.smokeSkipped, true, 'no executable: the opening test is skipped and said so');
    assert.equal(r.json.images.phase, 'BLOCKED');
    assert.equal(r.json.images.counts.PENDING, 1);
    const text = cli([...tr.filter(arg => arg !== '--json'), '--game', g, '--conferir', '--imagens', '--keep-current']);
    for (const part of [/Conferência: /, /Textos relidos agora/, /Teste não feito: /, /OCR\) não está disponível/]) assert.match(text.stdout, part);
    delete process.env.OPENT_IMAGE_PYTHON;

    const checked = cli(['verify', '--game', g, '--json']);
    assert.equal(checked.json.game, fs.realpathSync(g));
    assert.ok(checked.json.jobId);

    // A translated picture, as the app leaves it after the approval.
    const sha = data => crypto.createHash('sha256').update(data).digest('hex');
    const real = fs.realpathSync(picture), id = sha(real), cache = path.join(state, 'image-translation');
    const row = JSON.parse(fs.readFileSync(path.join(cache, id + '.json'), 'utf8'));
    fs.writeFileSync(path.join(cache, `${id}-${row.sha256}.backup`), fs.readFileSync(picture));
    fs.writeFileSync(picture, 'translated picture');
    fs.writeFileSync(path.join(cache, id + '.json'), JSON.stringify({ ...row, state: 'APPLIED', appliedHash: sha('translated picture') }));

    const undone = cli(['rollback', '--game', g, '--json']);
    assert.equal(undone.code, 0, undone.stdout + undone.stderr);
    assert.equal(undone.json.images.restored, 1);
    assert.ok(undone.json.sessions.length >= 1);
    const now = snapshot(g);
    for (const [rel, hash] of Object.entries(before)) assert.equal(now[rel], hash, rel);
    const after = cli(['verify', '--game', g]);
    assert.equal(after.code, 3);
    assert.match(after.stdout, /pode ter sido desfeita/);
    assert.match(cli(['rollback', '--game', makeGame('NeverTranslated')]).stdout, /Nada a desfazer/);
    assert.equal(cli(['rollback', '--game', g, '--session', 'missing']).code, 2);
    assert.equal(cli(['verify', '--game', makeGame('NeverVerified')]).code, 2);
  });

  await test('--conferir: a problem in either check is not "all right", and a failed check is told', async () => {
    const { check, describe } = require(path.join(root, 'src/cli/afterTranslate'));
    const done = { counts: { appliedCount: 2 } }, good = async () => ({ ok: true });
    assert.equal((await check(done, { verify: good, smoke: good })).ok, true);
    assert.equal((await check(done, { verify: good, smoke: async () => ({ ok: false, status: 'SMOKE_NEW_ERRORS' }) })).ok, false);
    assert.equal((await check(done, { verify: async () => ({ ok: false }), smoke: good })).ok, false);
    const broken = await check(done, { verify: async () => { throw new Error('disk gone'); }, smoke: good });
    assert.equal(broken.ok, false);
    assert.match(describe(broken, { verifyText: () => '', smokeText: () => 'aberto' }), /disk gone/);
    assert.equal((await check({ counts: {} }, { verify: good, smoke: good })).ok, false);
  });

  await test('RPC: dry run, background job, status and rollback on the same game', async () => {
    // In process: the same fake Google, through the handlers the UI calls.
    process.env.OPENT_DATA_DIR = state;
    require(preload);
    global.DATA_DIR = global.DATA_DIR || state;
    const { handlers } = require(path.join(root, 'src/services/rpcHandlers'));
    const g = makeGame('RpcGame');
    const before = snapshot(g);
    const dry = await handlers.dryRunGame({ gamePath: g, options: { sl: 'en', tl: 'pt-BR', provider: 'google' } });
    assert.deepEqual(snapshot(g), before, 'dry run writes nothing');
    assert.ok(dry && (dry.ok !== false), JSON.stringify(dry).slice(0, 300));
    const job = await handlers.startTranslationJob({ gamePath: g, options: { sl: 'en', tl: 'pt-BR', provider: 'google' } });
    const jobId = job.jobId || (job.job && job.job.id) || job.id;
    assert.ok(jobId, 'job id returned: ' + JSON.stringify(job).slice(0, 300));
    let status;
    for (let i = 0; i < 600; i++) {
      status = handlers.getJobStatus({ jobId });
      const s = status && (status.state || status.status || (status.job && status.job.state));
      if (['COMPLETED', 'FAILED', 'CANCELLED', 'completed', 'failed', 'cancelled'].includes(s)) break;
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    const text = JSON.stringify(status);
    assert.match(text, /COMPLETED|completed/, text.slice(0, 400));
    assert.match(text, /APPLIED/, 'outcome reaches the job status');
    assert.match(fs.readFileSync(path.join(g, 'data', 'Items.json'), 'utf8'), /PT Restores a little health/);
    const restored = await handlers.rollbackGame({ gamePath: g });
    assert.ok(restored && restored.ok !== false, JSON.stringify(restored).slice(0, 300));
    const now = snapshot(g);
    for (const [rel, hash] of Object.entries(before)) assert.equal(now[rel], hash, rel);
  });

  console.log(`pass=${pass} fail=${fail}`);
  process.exitCode = fail ? 1 : 0;
})().finally(() => {
  try { require(path.join(root, 'src/services/cache')).closeDb(); } catch (_) { /* not opened */ }
  try { const m = require(path.join(root, 'src/core/translationMemory')); if (m.db && m.db.open) m.db.close(); } catch (_) { /* not opened */ }
  setTimeout(() => { try { fs.rmSync(temp, { recursive: true, force: true, maxRetries: 3 }); } catch (_) { /* temp only */ } process.exit(process.exitCode); }, 200);
});
