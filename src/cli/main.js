#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { parseArgs } = require('node:util');
const { setTimeout: delay } = require('node:timers/promises');
const { inspect, runningProcesses } = require('./inspection');

const ROOT = path.resolve(__dirname, '../..');
const options = {
  game: 'string', source: 'string', target: 'string', provider: 'string',
  offline: 'boolean', strict: 'boolean', 'allow-partial': 'boolean', 'allow-generic': 'boolean', json: 'boolean',
  output: 'string', resume: 'string', 'runtime-check': 'boolean', diagnostics: 'boolean',
  session: 'string', store: 'string', job: 'string', 'local-config': 'string', glossary: 'string', help: 'boolean',
  pid: 'string', executable: 'string', 'started-utc': 'string', 'evidence-dir': 'string'
};
const shared = ['json', 'output', 'help'];
const localeFlags = ['source', 'target'];
const translationFlags = [...localeFlags, 'provider', 'offline', 'strict', 'allow-partial', 'allow-generic',
  'runtime-check', 'local-config', 'glossary', 'resume'];
const commands = {
  detect: ['game'], analyze: ['game', 'diagnostics'],
  doctor: ['game', 'source', 'local-config', 'diagnostics'], 'dry-run': ['game', ...localeFlags],
  translate: ['game', ...translationFlags], verify: ['game', 'job'],
  backups: ['game'], rollback: ['game', 'session', 'store'],
  compatibility: [], report: ['game', 'job'],
  observe: ['game', 'pid', 'executable', 'started-utc', 'evidence-dir', ...localeFlags]
};
const diagnosis = {
  FAILED_EXTRACTION: ['extraction', 'engine adapter and resource parser'],
  NO_DISPLAY_TEXT_FOUND: ['extraction', 'source inventory and display-text classifier'],
  OFFLINE_TRANSLATION_DISABLED: ['provider', 'offline translation was removed; use --provider google'],
  INCOMPLETE_RATE_LIMITED: ['provider', 'persisted job and selected provider limits'],
  TRANSLATION_SOURCE_ALREADY_MODIFIED: ['source', 'original backup and selected game folder'],
  FAILED_QA: ['validation', 'translation quality and placeholder integrity'],
  GAME_RUNNING: ['preflight', 'game process paths'],
  INCOMPLETE: ['coverage', 'pending texts and scope of the inventory'],
  CANCELLED: ['interruption', 'job checkpoint and any recovery session']
};

function help() {
  return [
    'Usage: opentranslator <command> [options]',
    ...Object.entries(commands).map(([command, flags]) =>
      '  ' + command + ' ' + [...flags, ...shared].map(flag =>
        '[' + '--' + flag + (options[flag] === 'string' ? ' VALUE' : '') + ']').join(' ')),
    'Exit codes: 0 success, 2 usage, 3 partial or unverified, 4 failed, 5 nothing translated (zero texts or',
    '  engine without adapter), 130 cancelled. --allow-generic uses the generic .txt/.json scan for such engines.',
    'Translation defaults: google, strict, source auto, target pt-BR. Offline translation was disabled.',
    '--runtime-check requires runtime evidence and keeps it unverified until observed.',
    'Report output uses Markdown for .md and JSON otherwise.'
  ].join('\n');
}

function usage(message) {
  return Object.assign(new Error(message), { usage: true });
}

function gamePath(value, required = true) {
  if (!value && !required) return null;
  if (!value) throw usage('--game is required.');
  const game = fs.realpathSync(value);
  if (!fs.statSync(game).isDirectory()) throw usage('--game must point to a directory.');
  return game;
}

function reportFor(jobId, game) {
  if (!jobId) throw usage('--job is required.');
  const service = require('../core/gameService');
  const found = service.getJob(jobId);
  if (!found.ok || (game && game !== found.job.gameDir)) throw usage('Job not found for the selected game.');
  const { job } = found;
  const result = require('../core/jobSystem').loadCheckpoint(jobId)?.result;
  const certificate = result?.certificate;
  const status = result?.status || job.resultStatus || job.state;
  let outcome = 'FAILED';
  // Audit 2026-12-06 (A-05/A-09): the pipeline's own outcome comes first.
  if (['ZERO_TEXTS', 'UNSUPPORTED_ENGINE', 'NO_CHANGE_NEEDED'].includes(result?.outcome)) outcome = result.outcome;
  else if (certificate?.verification?.verified) {
    if (certificate.pendingCount > 0 || certificate.universeUnknown) outcome = 'PARTIAL';
    else if (certificate.runtimeStatus === 'RUNTIME_VERIFIED') outcome = 'COMPLETED_VERIFIED';
    else outcome = 'COMPLETED_DISK_ONLY';
  } else if (result?.status === 'FAILED_EXTRACTION') outcome = 'UNVERIFIED';
  return { jobId, game: job.gameDir, gameEngine: result?.engine || job.engine,
    engineVersion: result?.engineVersion, translationProvider: job.translationOptions?.provider,
    source: job.translationOptions?.sl, target: job.translationOptions?.tl,
    jobState: job.state, status, outcome, adapterResolution: result?.adapterResolution,
    counts: certificate?.metrics || { totalDetected: result?.totalStrings,
      pendingCount: result?.pending, appliedCount: result?.appliedCount || 0 },
    extractionReview: result?.extractionReview,
    nonDisplayableCount: result?.nonDisplayableCount,
    exclusions: result?.exclusions,
    glossaryHits: result?.glossaryHits,
    performance: result?.performanceInfo,
    resources: result?.resourceCoverage || [],
    verification: certificate?.verification, runtime: certificate?.runtimeStatus || 'UNVERIFIED',
    files: result?.fileEvidence || [], evidenceDirectory: result?.evidenceDirectory,
    universeUnknown: certificate?.universeUnknown, resumable: job.resumable,
    error: result?.error || job.errors?.at(-1),
    diagnosis: diagnosis[status] ? { stage: diagnosis[status][0], inspect: diagnosis[status][1] } : undefined };
}

async function waitForJob(service, jobId) {
  const active = () => [...service.activeTranslationJobs.values()].includes(jobId);
  while (active()) await delay(100);
  return reportFor(jobId);
}

async function translate(game, args) {
  const service = require('../core/gameService');
  if (args.strict && args['allow-partial']) throw usage('--strict and --allow-partial are mutually exclusive.');
  const active = runningProcesses(game);
  if (active.running.length) return { ok: false, status: 'GAME_RUNNING', pids: active.running };
  if (!active.checked) global.log('warn', 'Game process inventory unavailable on this host.');
  let started;
  if (args.resume) {
    const extra = translationFlags.filter(flag => flag !== 'resume' && args[flag] !== undefined);
    if (extra.length) throw usage('Resume uses the options stored with the job.');
    if (service.getJob(args.resume).job?.gameDir !== game) throw usage('Job does not match --game.');
    started = service.resumeTranslationJob(args.resume);
  } else {
    const Offline = require('../translation/offlineDisabled');
    const provider = args.provider || Offline.DEFAULT_ENGINE;
    if (args.offline || args['local-config'] || Offline.isOfflineEngine(provider)) {
      return { ok: false, status: Offline.CODE, error: Offline.MESSAGE };
    }
    if (!['google', 'gtx', 'multi', 'deepl', 'llm', 'bing', 'papago'].includes(provider)) {
      throw usage('Unknown or unsupported CLI provider.');
    }
    const sl = args.source || 'auto';
    started = await service.startTranslationJob(game, { sl, tl: args.target || 'pt-BR', provider,
      allowNetworkFallback: false, allowProviderFallback: false,
      allowPartial: args['allow-partial'] === true,
      allowGenericFallback: args['allow-generic'] === true,
      glossaryPath: args.glossary ? fs.realpathSync(args.glossary) : undefined,
      runtimeRequired: args['runtime-check'] === true });
  }
  if (!started.ok) return started;
  process.stderr.write(JSON.stringify({ level: 'info', event: 'job_started', jobId: started.jobId }) + '\n');
  const result = await waitForJob(service, started.jobId);
  const recovery = await service.listRecoveryBackups(game);
  return { ...result, backups: recovery.backups.filter(backup => backup.sessionId === started.jobId)
    .map(({ store, sessionId, files }) => ({ store, sessionId, files })) };
}

async function dispatch(command, args) {
  if (command === 'compatibility') {
    return { ...require('../../config/engineCompatibility.json'),
      testedFormats: require('../../config/automationCompatibilityEvidence.json').entries };
  }
  const optional = ['doctor', 'report', 'verify'].includes(command);
  const game = gamePath(args.game, !optional);
  if (command === 'observe') {
    if (!['pid', 'executable', 'started-utc', 'evidence-dir'].every(flag => args[flag])) {
      throw usage('observe requires --pid, --executable, --started-utc and --evidence-dir.');
    }
    const executable = fs.realpathSync(path.resolve(game, args.executable));
    const relative = path.relative(game, executable);
    if (!relative || relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) {
      throw usage('The executable must be inside the selected game directory.');
    }
    const observation = require('../core/gameObservation');
    const report = observation.capture({ pid: Number(args.pid), executable,
      startedUtc: args['started-utc'], directory: args['evidence-dir'], clientOnly: Boolean(args.target) });
    return args.target ? observation.translateCapture(report, args.source || 'auto', args.target) : report;
  }
  if (command === 'detect') {
    const detected = await require('../core/engineDetector').detect(game);
    return { ...detected, gameEngine: detected.engine, game };
  }
  if (command === 'doctor') {
    const Offline = require('../translation/offlineDisabled');
    const engine = require('../services/cache').loadCfg().engine || Offline.DEFAULT_ENGINE;
    const provider = { engine, offline: 'DISABLED', note: Offline.MESSAGE };
    return { ok: true, node: process.version, platform: process.platform, architecture: process.arch,
      provider, ...(game ? { game: await require('../core/gameService').analyzeGame(game),
        ...(args.diagnostics ? { inventory: inspect(game), processes: runningProcesses(game) } : {}) } : {}) };
  }
  if (command === 'translate') return translate(game, args);
  if (command === 'report' || command === 'verify') {
    const report = reportFor(args.job, game);
    if (command === 'report') return report;
    const manager = new (require('../core/backupManager'))();
    const root = report.evidenceDirectory && fs.realpathSync(report.evidenceDirectory);
    const relativeRoot = root && path.relative(fs.realpathSync(report.game), root);
    if (relativeRoot && (path.isAbsolute(relativeRoot) || relativeRoot.split(path.sep)[0] === '..')) {
      return { ...report, ok: false, error: 'Recorded evidence directory is outside the game.' };
    }
    const changed = report.files.filter(entry => {
      try {
        const file = fs.realpathSync(path.resolve(root, entry.file));
        const relative = path.relative(root, file);
        return !relative || path.isAbsolute(relative) || relative.split(path.sep)[0] === '..' ||
          manager.getFileHash(file) !== entry.sha256;
      } catch { return true; }
    }).map(entry => entry.file);
    return { ...report, evidenceScope: 'CURRENT_FILE_SHA256', changed,
      ok: report.verification?.verified === true && report.files.length > 0 && changed.length === 0 };
  }
  const service = require('../core/gameService');
  if (command === 'analyze') {
    const analyzed = await service.analyzeGame(game);
    if (args.diagnostics) {
      const extracted = await service.dryRun(game);
      analyzed.extraction = { success: extracted.success, totalStrings: extracted.totalStrings,
        status: extracted.status, error: extracted.error };
    }
    return { ...analyzed, confidencePercent: analyzed.confidence,
      confidence: Number.isFinite(analyzed.confidence) ? analyzed.confidence / 100 : null,
      gameEngine: analyzed.engine, inventory: inspect(analyzed.targetDir || game) };
  }
  if (command === 'dry-run') {
    const { sampleTexts, sampleQA, ...summary } = await service.dryRun(game,
      { sl: args.source || 'auto', tl: args.target || 'pt-BR' });
    return summary;
  }
  if (command === 'backups') return service.listRecoveryBackups(game);
  if (!args.session || !args.store) throw usage('--session and --store are required for rollback.');
  const active = runningProcesses(game);
  if (active.running.length) return { ok: false, status: 'GAME_RUNNING', pids: active.running };
  return service.rollback(game, { sessionId: args.session, backupStore: args.store });
}

function print(result, args) {
  const json = JSON.stringify(result, null, 2);
  if (args.output) {
    const markdown = !args.json && path.extname(args.output).toLowerCase() === '.md';
    const summary = result.jobId ? [
      '- Job: ' + result.jobId,
      '- Game engine: ' + (result.gameEngine || 'Unknown'),
      '- Translation provider: ' + (result.translationProvider || 'Unknown'),
      '- Outcome: ' + result.outcome,
      '- Applied: ' + (result.counts?.appliedCount ?? 'Unknown'),
      '- Pending: ' + (result.counts?.pendingCount ?? 'Unknown'),
      '- Runtime: ' + result.runtime, ''
    ].join('\n') + '\n' : '';
    fs.writeFileSync(args.output, markdown ? '# OpenTranslator report\n\n' + summary + '```json\n' +
      json.replaceAll('```', '\\u0060\\u0060\\u0060') + '\n```\n' : json + '\n', { flag: 'wx' });
  }
  process.stdout.write(json + '\n');
}

async function main() {
  const [command, ...raw] = process.argv.slice(2);
  if (!command || command === '--help' || command === 'help') {
    process.stdout.write(help() + '\n');
    return;
  }
  if (!Object.hasOwn(commands, command)) throw usage('Unknown command. Run opentranslator --help.');
  const available = Object.fromEntries([...commands[command], ...shared].map(flag => [flag, { type: options[flag] }]));
  let args;
  try { args = parseArgs({ args: raw, options: available }).values; }
  catch (error) { throw usage(error.message); }
  if (args.help) {
    process.stdout.write(help() + '\n');
    return;
  }
  if (args.output && fs.existsSync(args.output)) throw usage('--output already exists.');
  global.ROOT = ROOT;
  global.DATA_DIR = process.env.OPENT_DATA_DIR ? path.resolve(process.env.OPENT_DATA_DIR) : path.join(ROOT, 'data');
  global.log = (level, message) => process.stderr.write(JSON.stringify({ level, message }) + '\n');
  const shutdown = require('../core/shutdownCoordinator');
  const cancel = () => shutdown.requestCancellation('CLI interrupted');
  process.once('SIGINT', cancel);
  process.once('SIGTERM', cancel);
  try {
    const result = await dispatch(command, args);
    print(result, args);
    if (shutdown.isShuttingDown()) process.exitCode = 130;
    else if (command === 'verify') process.exitCode = result.ok ? 0 : 3;
    else if (command === 'report') process.exitCode = 0;
    else if (['ZERO_TEXTS', 'UNSUPPORTED_ENGINE'].includes(result.outcome)) process.exitCode = 5;
    else if (result.status === 'INCOMPLETE' || result.status === 'PARTIAL') process.exitCode = 3;
    else if (result.ok === false || result.success === false || ['FAILED', 'CANCELLED'].includes(result.jobState)) process.exitCode = 4;
  } finally {
    process.removeListener('SIGINT', cancel);
    process.removeListener('SIGTERM', cancel);
  }
}

main().catch(error => {
  process.stdout.write(JSON.stringify({ ok: false, error: error.message, code: error.code }) + '\n');
  process.exitCode = error.usage ? 2 : 4;
});
