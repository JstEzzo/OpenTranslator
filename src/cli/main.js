#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { parseArgs } = require('node:util');
const { setTimeout: delay } = require('node:timers/promises');
const { inspect, runningProcesses } = require('./inspection');

const ROOT = path.resolve(__dirname, '../..');
const options = {
  game: 'string', source: 'string', target: 'string', provider: 'string',
  offline: 'boolean', strict: 'boolean', 'allow-partial': 'boolean', json: 'boolean',
  output: 'string', resume: 'string', 'runtime-check': 'boolean', diagnostics: 'boolean',
  session: 'string', store: 'string', job: 'string', 'local-config': 'string', glossary: 'string', help: 'boolean',
  pid: 'string', executable: 'string', 'started-utc': 'string', 'evidence-dir': 'string'
};
const shared = ['json', 'output', 'help'];
const localeFlags = ['source', 'target'];
const translationFlags = [...localeFlags, 'provider', 'offline', 'strict', 'allow-partial',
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
  LOCAL_PROVIDER_UNAVAILABLE: ['provider', 'local model, Python and native dependencies'],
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
    'Exit codes: 0 success, 2 usage, 3 partial or unverified, 4 failed, 130 cancelled.',
    'Translation defaults: local_marian, offline, strict, source auto, target pt-BR.',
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

function probeLocalRuntime(config) {
  const script = [
    'import json, os, sys',
    'config = json.load(sys.stdin)',
    'handles = []',
    'for directory in config["dllDirectories"]:',
    '    os.environ["PATH"] = directory + os.pathsep + os.environ.get("PATH", "")',
    '    if os.name == "nt": handles.append(os.add_dll_directory(directory))',
    'import ctranslate2',
    'from transformers import MarianTokenizer',
    'cpu = "int8" in ctranslate2.get_supported_compute_types("cpu")',
    'cuda = False',
    'if config["device"] == "cuda":',
    '    try:',
    '        cuda = ctranslate2.get_cuda_device_count() > 0 and "int8_float16" in ctranslate2.get_supported_compute_types("cuda")',
    '    except RuntimeError:',
    '        pass',
    'print(json.dumps({"cpu": cpu, "cuda": cuda}))'
  ].join('\n');
  const environment = { ...process.env, HF_HUB_OFFLINE: '1', TRANSFORMERS_OFFLINE: '1', HF_HUB_DISABLE_TELEMETRY: '1' };
  for (const variable of ['OMP_NUM_THREADS', 'OPENBLAS_NUM_THREADS', 'MKL_NUM_THREADS']) {
    environment[variable] ||= '1';
  }
  const child = spawnSync(config.python, ['-c', script], {
    input: JSON.stringify({ device: config.device || 'cpu', dllDirectories: config.dllDirectories }),
    env: environment,
    windowsHide: true, timeout: 45000, encoding: 'utf8'
  });
  if (child.status !== 0) return { checked: true, cpu: false, cuda: false,
    reason: child.error?.code || 'PYTHON_DEPENDENCY_PROBE_FAILED' };
  return { checked: true, ...JSON.parse(child.stdout.trim().split(/\r?\n/).at(-1)) };
}

function localConfig(file, source = 'auto', probe = false) {
  const configPath = file ? path.resolve(file) : path.join(ROOT, 'data', 'local-translation.json');
  if (!fs.existsSync(configPath)) return { configPath, ready: false, reason: 'LOCAL_CONFIGURATION_MISSING' };
  const config = JSON.parse(fs.readFileSync(configPath, 'utf8').replace(/^\uFEFF/, ''));
  const previous = JSON.stringify(config);
  function relocate(value) {
    if (typeof value !== 'string') return value;
    const absolute = path.resolve(path.dirname(configPath), value);
    if (fs.existsSync(absolute)) return absolute;
    const parent = path.dirname(ROOT);
    const relative = path.relative(parent, absolute);
    if (path.isAbsolute(relative) || relative.startsWith('..')) return absolute;
    const [folder, ...suffix] = relative.split(path.sep);
    const archived = path.join(parent, 'Arquivo', 'Auditorias', folder, ...suffix);
    return fs.existsSync(archived) ? archived : absolute;
  }
  for (const model of Object.values(config.models || {})) {
    model.source = relocate(model.source);
    model.converted = relocate(model.converted);
  }
  for (const key of ['cacheDirectory', 'languageDetectionDirectory', 'python']) config[key] = relocate(config[key]);
  config.dllDirectories = (config.dllDirectories || []).map(relocate);
  if (config.device === 'cuda' && (!config.dllDirectories.length ||
      !config.dllDirectories.every(dir => fs.existsSync(dir)))) {
    config.device = 'cpu';
    config.dllDirectories = [];
  }
  const models = Object.entries(config.models || {}).map(([language, model]) => ({
    language,
    ready: typeof model.source === 'string' && typeof model.converted === 'string' &&
      fs.existsSync(path.join(model.source, 'source.spm')) &&
      fs.existsSync(path.join(model.converted, 'model.bin'))
  }));
  const pythonReady = Boolean(config.python && fs.existsSync(config.python));
  const runtime = probe && pythonReady ? probeLocalRuntime(config) : { checked: false };
  if (runtime.checked && config.device === 'cuda' && !runtime.cuda && runtime.cpu) {
    config.device = 'cpu';
    config.dllDirectories = [];
  }
  const nativeReady = config.device !== 'cuda' || (config.dllDirectories || []).every(dir => fs.existsSync(dir));
  const language = source.toLowerCase().split(/[-_]/)[0];
  const candidates = language === 'auto' ? models : models.filter(model => model.language === language);
  return { configPath, pythonReady, nativeReady, models, device: config.device || 'cpu',
    ready: pythonReady && nativeReady && candidates.some(model => model.ready) &&
      (!runtime.checked || (config.device === 'cuda' ? runtime.cuda : runtime.cpu)),
    runtime,
    resolvedConfig: previous === JSON.stringify(config) ? undefined : config };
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
  if (certificate?.verification?.verified) {
    if (certificate.pendingCount > 0 || certificate.universeUnknown) outcome = 'PARTIAL';
    else if (certificate.runtimeStatus === 'RUNTIME_VERIFIED') outcome = 'COMPLETED_VERIFIED';
    else outcome = 'COMPLETED_DISK_ONLY';
  } else if (result?.status === 'FAILED_EXTRACTION') outcome = 'UNVERIFIED';
  return { jobId, game: job.gameDir, gameEngine: result?.engine || job.engine,
    engineVersion: result?.engineVersion, translationProvider: job.translationOptions?.provider,
    source: job.translationOptions?.sl, target: job.translationOptions?.tl,
    jobState: job.state, status, outcome,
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
    const provider = args.provider || 'local_marian';
    if (!['local_marian', 'google', 'gtx', 'deepl', 'llm', 'bing', 'papago'].includes(provider)) {
      throw usage('Unknown or unsupported CLI provider.');
    }
    if (args.offline && provider !== 'local_marian') throw usage('--offline requires local_marian.');
    const sl = args.source || 'auto';
    const { resolvedConfig, ...readiness } = provider === 'local_marian'
      ? localConfig(args['local-config'], sl) : {};
    if (provider === 'local_marian' && !readiness.ready) {
      return { ok: false, status: 'LOCAL_PROVIDER_UNAVAILABLE', provider: readiness };
    }
    let configPath = readiness.configPath;
    if (resolvedConfig) {
      const serialized = JSON.stringify(resolvedConfig);
      const id = crypto.hash('sha256', serialized);
      configPath = path.join(global.DATA_DIR, 'local-jobs', 'resolved-' + id + '.json');
      fs.mkdirSync(path.dirname(configPath), { recursive: true });
      try { fs.writeFileSync(configPath, serialized, { flag: 'wx' }); }
      catch (error) {
        if (error.code !== 'EEXIST' || fs.readFileSync(configPath, 'utf8') !== serialized) throw error;
      }
    }
    started = await service.startTranslationJob(game, { sl, tl: args.target || 'pt-BR', provider,
      offline: provider === 'local_marian', allowNetworkFallback: false, allowProviderFallback: false,
      allowPartial: args['allow-partial'] === true, localTranslationConfig: configPath,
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
    const { resolvedConfig, ...provider } = localConfig(args['local-config'], args.source || 'auto', args.diagnostics);
    return { ok: provider.ready, node: process.version, platform: process.platform, architecture: process.arch,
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
