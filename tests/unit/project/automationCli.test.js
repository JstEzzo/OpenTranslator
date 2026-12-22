'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '../../..');
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'opent-cli-'));
const game = path.join(temporary, 'Game \u65e5\u672c\u8a9e \u4e2d\u6587 \ud55c\uad6d');
const state = path.join(temporary, 'state');
global.DATA_DIR = state;

function cli(...args) {
  return runCli([], args);
}

function runCli(nodeFlags, args) {
  // Without --json translate prints a summary in Portuguese; these checks read the JSON.
  const withJson = ['translate', 'verify', 'dry-run', 'rollback'].includes(args[0]) && !args.includes('--json') ? [...args, '--json'] : args;
  const child = spawnSync(process.execPath, [...nodeFlags, path.join(root, 'src/cli/main.js'), ...withJson],
    { encoding: 'utf8', env: { ...process.env, OPENT_DATA_DIR: state }, timeout: 30000 });
  assert.ifError(child.error);
  return { code: child.status, json: JSON.parse(child.stdout) };
}

async function run() {
  const data = path.join(game, 'data');
  const system = path.join(data, 'System.json');
  fs.mkdirSync(data, { recursive: true });
  fs.mkdirSync(path.join(game, 'js'));
  fs.writeFileSync(path.join(game, 'js', 'rmmz_core.js'), 'Utils.RPGMAKER_VERSION = "1.8.1";');
  const original = JSON.stringify({ gameTitle: 'A small game', locale: 'en_US' });
  fs.writeFileSync(system, original);
  const detected = cli('detect', '--game', game, '--json');
  assert.equal(detected.code, 0);
  assert.equal(detected.json.engine, 'mz');
  const analyzed = cli('analyze', '--game', game, '--diagnostics', '--json');
  assert.equal(analyzed.code, 0);
  assert.equal(analyzed.json.inventory.configuredLocale.value, 'en_US');
  const compatibility = cli('compatibility', '--json');
  assert.equal(compatibility.code, 0);
  assert(compatibility.json.testedFormats.some(entry => entry.engine === 'godot'));
  const report = path.join(temporary, 'dry.md');
  const dry = cli('dry-run', '--game', game, '--source', 'en');
  assert.equal(dry.code, 0);
  assert.equal(dry.json.totalStrings, 1);
  assert.deepEqual(dry.json.textsByFile, { 'System.json': 1 });
  // Without --json: the whole diagnosis in Portuguese, and no game text.
  const shown = spawnSync(process.execPath, [path.join(root, 'src/cli/main.js'), 'dry-run', '--game', game, '--output', report],
    { encoding: 'utf8', env: { ...process.env, OPENT_DATA_DIR: state }, timeout: 30000 });
  for (const part of [/Motor: mz/, /Textos para traduzir: 1\./, /1 {2}System\.json/, /Nada foi alterado/, /translate --game/]) assert.match(shown.stdout, part);
  assert(!shown.stdout.includes('A small game'));
  assert(fs.readFileSync(report, 'utf8').includes('OpenTranslator report'));
  assert.equal(fs.readFileSync(system, 'utf8'), original);
  // Offline translation was removed: every way of asking for it says so.
  for (const args of [['--offline'], ['--provider', 'local_marian'], ['--local-config', path.join(temporary, 'missing.json')]]) {
    const refused = cli('translate', '--game', game, ...args);
    assert.equal(refused.code, 4);
    assert.equal(refused.json.status, 'OFFLINE_TRANSLATION_DISABLED');
    assert.match(refused.json.error, /offline foi desativada/);
  }
  assert.equal(fs.readFileSync(system, 'utf8'), original);
  const doctor = cli('doctor');
  assert.equal(doctor.code, 0);
  assert.equal(doctor.json.provider.offline, 'DISABLED');
  assert.equal(cli('report', '--job', 'invalid').code, 2);

  const lock = require('../../../src/core/backup/gameMutationLock');
  const release = lock.acquire(game);
  assert.throws(() => lock.acquire(game), { code: 'GAME_BUSY' });
  release();

  const BackupManager = require('../../../src/core/backup/backupManager');
  const manager = new BackupManager();
  const foreign = path.join(temporary, 'foreign');
  fs.mkdirSync(foreign);
  fs.writeFileSync(path.join(foreign, 'keep.json'), '{}');
  const junction = path.join(game, 'linked-data');
  fs.symlinkSync(foreign, junction, 'junction');
  const blocked = manager.createSessionBackup(game, [path.join(junction, 'keep.json')], { sessionId: 'linked' });
  assert.equal(blocked.success, false);
  assert.match(blocked.error, /Linked backup path/);
  assert.equal(manager.createSessionBackup(game, [path.join(data, 'missing.json')], { sessionId: 'missing' }).success, false);
  assert.deepEqual(manager.listSessions(game), []);
  fs.unlinkSync(junction);
  assert.equal(new BackupManager().createSessionBackup(game, [system],
    { engine: 'mz', sessionId: 'fixture' }).success, true);
  fs.writeFileSync(system, JSON.stringify({ gameTitle: 'Um pequeno jogo' }));
  const backups = cli('backups', '--game', game);
  const session = backups.json.backups.find(backup => backup.sessionId === 'fixture');
  assert(session);
  const copy = fs.copyFileSync;
  try {
    fs.copyFileSync = (source, destination, flags) => {
      if (path.basename(destination).startsWith('.opent-restore-')) {
        const error = new Error('Simulated interrupted disk write');
        error.code = 'EACCES';
        throw error;
      }
      return copy(source, destination, flags);
    };
    assert.equal(manager.restoreSessionBackup(game, { sessionId: session.sessionId }).success, false);
    assert.equal(JSON.parse(fs.readFileSync(system)).gameTitle, 'Um pequeno jogo');
    assert(manager.listSessions(game).some(found => found.sessionId === 'fixture'));
  } finally { fs.copyFileSync = copy; }
  assert.equal(cli('rollback', '--game', game, '--session', session.sessionId, '--store', session.store).code, 0);
  assert.equal(fs.readFileSync(system, 'utf8'), original);

  const memory = require('../../../src/core/quality/translationMemory');
  memory.store('A small game', 'Um jogo curto', { engine: 'mz',
    gameId: crypto.hash('sha256', fs.realpathSync(game)), langSource: 'en', langTarget: 'pt-BR' });
  const glossaryPath = path.join(temporary, 'game-glossary.json');
  fs.writeFileSync(glossaryPath, JSON.stringify([{ term: 'A small game', translation: 'Um pequeno jogo' }]));
  const jobs = require('../../../src/core/jobs/jobSystem');
  const job = jobs.createJob(fs.realpathSync(game), { sl: 'en', tl: 'pt-BR',
    provider: 'google', allowProviderFallback: false, allowNetworkFallback: false, glossaryPath });
  // Emit at the Node signal boundary without terminating the Windows test console.
  const signalDriver = path.join(temporary, 'cancel-job.cjs');
  fs.writeFileSync(signalDriver, `
    const write = process.stderr.write.bind(process.stderr);
    process.stderr.write = (chunk, ...args) => {
      if (String(chunk).includes('"event":"job_started"')) process.emit('SIGINT');
      return write(chunk, ...args);
    };
  `);
  const cancelled = runCli(['--require', signalDriver], ['translate', '--game', game, '--resume', job.id]);
  assert.equal(cancelled.code, 130);
  assert.equal(cancelled.json.jobState, 'CANCELLED');
  assert.equal(cancelled.json.resumable, true);
  assert.equal(fs.readFileSync(system, 'utf8'), original);
  const resumed = cli('translate', '--game', game, '--resume', job.id);
  assert.equal(resumed.json.jobId, job.id);
  assert.equal(resumed.json.counts.appliedCount, 1);
  assert.equal(resumed.json.counts.cacheHits, 1);
  assert.equal(resumed.json.glossaryHits, 1);
  assert.equal(JSON.parse(fs.readFileSync(system)).gameTitle, 'Um pequeno jogo');
  assert.equal(cli('report', '--job', job.id).code, 0);
  const verified = cli('verify', '--game', game, '--job', job.id);
  assert.equal(verified.code, 0);
  assert.deepEqual([verified.json.content.present, verified.json.content.checked], [1, 1]);
  fs.appendFileSync(system, ' ');
  const changed = cli('verify', '--game', game, '--job', job.id);
  assert.equal(changed.code, 3);
  assert.deepEqual(changed.json.changed.map(file => file.replaceAll('\\', '/')), ['data/System.json']);

  const service = require('../../../src/core/gameService');
  service.pipeline.run = async () => ({ success: true, invoked: 'pipeline' });
  assert.equal((await service.applyTranslation(game)).invoked, 'pipeline');
  assert.equal((await service.applyTranslation(game, { texts: [] })).status, 'PREPARED_TRANSLATIONS_UNSUPPORTED');

  const translator = require('../../../src/translation/translator');
  let calls = 0;
  translator.translateBatch = async () => { calls++; return new Map(); };
  const guarantor = new (require('../../../src/core/quality/coverageGuarantor'))();
  const coverage = await guarantor.auditAndRecover(
    [{ id: 'offline', clean: 'An offline fixture needs a translation.', type: 'dialogue' }],
    new Map(), { sl: 'en', tl: 'pt-BR', provider: 'google', allowNetworkFallback: false, allowProviderFallback: true }
  );
  assert.equal(coverage.allowNetworkFallback, false);
  assert.equal(calls, 0);

  const gd = path.join(temporary, 'GDevelop \u65e5\u672c');
  fs.mkdirSync(gd);
  const layout = path.join(gd, 'game.json');
  const gdSource = JSON.stringify({ objects: [{ type: 'TextObject::Text', string: 'Return to the station' }] });
  fs.writeFileSync(layout, gdSource);
  const gdGlossary = path.join(temporary, 'gd-glossary.json');
  fs.writeFileSync(gdGlossary, JSON.stringify([{ term: 'Return to the station', translation: 'Voltar para a esta\u00e7\u00e3o' }]));
  const gdResult = await new (require('../../../src/core/translationPipeline'))().run(gd,
    { sl: 'en', tl: 'pt-BR', provider: 'google', allowProviderFallback: false, allowNetworkFallback: false, glossaryPath: gdGlossary, sessionId: 'gd-plan' });
  assert.equal(gdResult.transactionInfo?.status, 'COMMITTED');
  assert.equal(gdResult.appliedCount, 1);
  assert.equal(gdResult.certificate?.verification?.verified, true);
  const restored = await service.rollback(gd, { sessionId: 'gd-plan', backupStore: 'engine' });
  assert.equal(restored.isPerfectRestore, true);
  assert.equal(fs.readFileSync(layout, 'utf8'), gdSource);
  console.log('pass=44 fail=0');
}

run().catch(error => { console.error(error); process.exitCode = 1; })
  .finally(() => {
    require('../../../src/services/cache').closeDb();
    const memory = require('../../../src/core/quality/translationMemory');
    if (memory.db?.open) memory.db.close();
    fs.rmSync(temporary, { recursive: true, force: true, maxRetries: 3 });
  });
