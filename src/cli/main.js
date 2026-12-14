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
  pid: 'string', executable: 'string', 'started-utc': 'string', 'evidence-dir': 'string', standalone: 'boolean',
  action: 'string', key: 'string', maps: 'string', 'seconds-per-map': 'string'
};
const shared = ['json', 'output', 'help'];
const localeFlags = ['source', 'target'];
const translationFlags = [...localeFlags, 'provider', 'offline', 'strict', 'allow-partial', 'allow-generic',
  'runtime-check', 'local-config', 'glossary', 'resume'];
const commands = {
  detect: ['game'], analyze: ['game', 'diagnostics'],
  doctor: ['game', 'source', 'local-config', 'diagnostics'], 'dry-run': ['game', ...localeFlags],
  translate: ['game', ...translationFlags, 'standalone'], verify: ['game', 'job'],
  backups: ['game'], rollback: ['game', 'session', 'store'],
  compatibility: [], report: ['game', 'job'], cheats: ['game', 'action', 'key'], runtime: ['game', 'action'],
  smoke: ['game', 'maps', 'seconds-per-map'],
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
    'translate runs inside the open OpenTranslator app (same job, window and log; port from OPENT_APP_PORT or',
    '  PORT, default 8080); --standalone, or no open app, runs it in this process. Ctrl+C on an app job stops',
    '  following it; the job keeps running in the app.',
    'Translation defaults: the app configuration (provider, source, target), else google, auto, pt-BR; strict.',
    'Offline translation was disabled.',
    '--runtime-check requires runtime evidence and keeps it unverified until observed.',
    'Report output uses Markdown for .md and JSON otherwise.',
    'smoke [--maps 1-20,35] [--seconds-per-map 2]: RPG Maker MV/MZ. Opens the game in a temporary folder (saves off),',
    '  visits every map and lists script errors. The game folder is not changed.',
    'cheats --action install|remove|status: in-game cheat panel for RPG Maker MV/MZ (F8, or --key) and Godot 4 (F8; F7 speed).',
    '  translate installs it too; remove takes it out without touching the translation or saves.',
    'runtime --action install|remove|status: Godot games with an encrypted pack. The layer records the text the',
    '  running game shows; translate then translates it and the game shows it at once. remove restores the game.'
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

function reportFor(jobId, game, knownJob) {
  if (!jobId) throw usage('--job is required.');
  // An app job comes from the app itself; this process only reads its checkpoint.
  const found = knownJob ? { ok: true, job: knownJob } : require('../core/gameService').getJob(jobId);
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
    // Audit 2026-12-14: why each text stayed pending (count per reason; the
    // full list is in pendingReasons.items).
    pendingByReason: result?.pendingReasons?.byReason,
    pendingReasons: result?.pendingReasons,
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

function event(fields) {
  process.stderr.write(JSON.stringify({ level: 'info', ...fields }) + '\n');
}

// Audit 2026-12-06: where the job runs. With the app open it is the app's
// own job (`app`); `--standalone`, or no app answering, runs it in this process.
function localJobs() {
  const service = require('../core/gameService');
  return {
    where: 'cli',
    cfg: async () => require('../services/cache').loadCfg() || {},
    getJob: async jobId => service.getJob(jobId),
    start: (game, options) => service.startTranslationJob(game, options),
    resume: async jobId => service.resumeTranslationJob(jobId),
    newLogLines: async () => [],
    backups: game => service.listRecoveryBackups(game),
  };
}

async function appJobs(app) {
  const appClient = require('./appClient');
  const logs = await appClient.rpc(app, 'getLogs', { afterId: 0 });
  let lastLogId = Array.isArray(logs) ? logs.reduce((max, entry) => Math.max(max, entry.id || 0), 0) : 0;
  return {
    where: 'app',
    cfg: async () => (await appClient.rpc(app, 'loadCfg')) || {},
    getJob: jobId => appClient.rpc(app, 'getJobStatus', { jobId }),
    start: (game, options) => appClient.rpc(app, 'startTranslationJob', { gamePath: game, options }),
    resume: jobId => appClient.rpc(app, 'resumeTranslationJob', { jobId }),
    async newLogLines() {
      const entries = await appClient.rpc(app, 'getLogs', { afterId: lastLogId });
      if (!Array.isArray(entries) || !entries.length) return [];
      lastLogId = entries.reduce((max, entry) => Math.max(max, entry.id || 0), lastLogId);
      return appClient.interestingLines(entries);
    },
    backups: game => appClient.rpc(app, 'listRecoveryBackups', { gamePath: game }),
  };
}

async function jobRunner(args) {
  if (!args.standalone) {
    const port = Number(process.env.OPENT_APP_PORT || process.env.PORT) || 8080;
    const app = await require('./appClient').connect(port);
    // Only the app of this data folder: it writes its pid to server.pid
    // there. A CLI run on another data folder (tests, a portable copy) never
    // starts jobs in an unrelated app.
    let ownPid = null;
    try { ownPid = Number(fs.readFileSync(path.join(global.DATA_DIR, 'server.pid'), 'utf8').trim()); } catch { /* no app here */ }
    if (app && app.pid === ownPid) {
      event({ event: 'using_app', port, pid: app.pid,
        message: 'Translating inside the open OpenTranslator app: the job shows in its window and log.' });
      return appJobs(app);
    }
  }
  return localJobs();
}

async function waitForJob(jobs, jobId) {
  let last = '';
  for (;;) {
    const found = await jobs.getJob(jobId);
    if (!found || found.ok === false) throw new Error(found?.error || 'The job disappeared.');
    for (const line of await jobs.newLogLines()) process.stderr.write(line + '\n');
    const { job } = found;
    const progress = `${job.state} ${job.current ?? 0}/${job.total ?? 0}`;
    if (progress !== last) { event({ event: 'progress', jobId, state: job.state, done: job.current, total: job.total }); last = progress; }
    if (!job.active) break;
    await delay(jobs.where === 'app' ? 2000 : 250);
  }
  for (const line of await jobs.newLogLines()) process.stderr.write(line + '\n');
  return reportFor(jobId, null, jobs.where === 'app' ? (await jobs.getJob(jobId)).job : undefined);
}

function stageSummary(report) {
  const perf = report.performance;
  if (!perf || !perf.stagesMs) return;
  const secs = ms => Math.round((ms || 0) / 100) / 10;
  const done = Object.values(perf.stagesMs).reduce((sum, ms) => sum + (ms || 0), 0);
  const rest = (perf.totalMs || 0) - done;
  // The stage that stopped the job early has no time of its own: it is the rest.
  const stages = [...Object.entries(perf.stagesMs).map(([name, ms]) => `${name} ${secs(ms)} s`),
    ...(rest >= 500 ? [`até o fim ${secs(rest)} s`] : [])].join(', ');
  const providers = Object.entries(perf.providers || {}).map(([name, p]) =>
    `${name} ${p.sent} textos/${p.calls} pedidos/${secs(p.ms)} s`).join(', ');
  event({ event: 'timing', message: `Total ${secs(perf.totalMs)} s. Etapas: ${stages || 'nenhuma concluída'}.` + (providers ? ` Serviços: ${providers}; revezamento ${secs(perf.rotationMs)} s.` : '') });
}

async function translate(game, args) {
  if (args.strict && args['allow-partial']) throw usage('--strict and --allow-partial are mutually exclusive.');
  const active = runningProcesses(game);
  if (active.running.length) return { ok: false, status: 'GAME_RUNNING', pids: active.running };
  if (!active.checked) global.log('warn', 'Game process inventory unavailable on this host.');
  const jobs = await jobRunner(args);
  let started;
  if (args.resume) {
    const extra = translationFlags.filter(flag => flag !== 'resume' && args[flag] !== undefined);
    if (extra.length) throw usage('Resume uses the options stored with the job.');
    if ((await jobs.getJob(args.resume)).job?.gameDir !== game) throw usage('Job does not match --game.');
    started = await jobs.resume(args.resume);
  } else {
    // The same options as the app's Translate button (ui/app.js jobOptions):
    // the saved configuration supplies what the command line leaves out.
    const cfg = await jobs.cfg();
    const Offline = require('../translation/offlineDisabled');
    const provider = args.provider || cfg.engine || Offline.DEFAULT_ENGINE;
    if (args.offline || args['local-config'] || Offline.isOfflineEngine(provider)) {
      return { ok: false, status: Offline.CODE, error: Offline.MESSAGE };
    }
    if (!['google', 'gtx', 'multi', 'deepl', 'llm', 'bing', 'papago'].includes(provider)) {
      throw usage('Unknown or unsupported CLI provider.');
    }
    started = await jobs.start(game, { sl: args.source || cfg.sl || 'auto', tl: args.target || cfg.tl || 'pt-BR', provider,
      allowPartial: args['allow-partial'] === true,
      allowGenericFallback: args['allow-generic'] === true,
      glossaryPath: args.glossary ? fs.realpathSync(args.glossary) : undefined,
      runtimeRequired: args['runtime-check'] === true });
  }
  if (!started || !started.ok) return started;
  event({ event: 'job_started', jobId: started.jobId, where: jobs.where });
  if (jobs.where === 'app') {
    // Ctrl+C stops following; the job keeps running in the app.
    process.removeAllListeners('SIGINT');
    process.once('SIGINT', () => {
      event({ event: 'detached', jobId: started.jobId,
        message: 'Stopped following. The job continues in the app; cancel it there.' });
      process.exit(130);
    });
  }
  const result = await waitForJob(jobs, started.jobId);
  stageSummary(result);
  const recovery = await jobs.backups(game);
  return { ...result, ranIn: jobs.where, backups: (recovery?.backups || []).filter(backup => backup.sessionId === started.jobId)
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
  if (command === 'runtime') {
    // Godot games with an encrypted pack: the runtime layer records and
    // translates the text the game shows (see godotRuntimeLayer.js).
    const Runtime = require('../engines/godot/godotRuntimeLayer');
    const action = args.action || 'status';
    if (!['install', 'remove', 'status'].includes(action)) throw usage('--action must be install, remove or status.');
    if (action === 'status') return { ok: true, ...Runtime.status(game) };
    const active = runningProcesses(game);
    if (active.running.length) return { ok: false, status: 'GAME_RUNNING', pids: active.running };
    return { ok: true, ...(action === 'remove' ? Runtime.uninstall(game) : Runtime.install(game)) };
  }
  if (command === 'smoke') {
    const active = runningProcesses(game);
    if (active.running.length) return { ok: false, status: 'GAME_RUNNING', pids: active.running };
    const Smoke = require('../engines/rpgmaker/smokeTest');
    const maps = Smoke.parseMaps(args.maps);
    const secondsPerMap = Number(args['seconds-per-map']) || 2;
    let last = 0;
    return Smoke.run(game, { maps, secondsPerMap, onProgress: event => {
      // Visible progress on stderr; the result goes to stdout.
      if (event.event === 'waiting' && event.seconds - last < 10) return;
      if (event.event === 'waiting') last = event.seconds;
      process.stderr.write(JSON.stringify({ smoke: event }) + '\n');
    } });
  }
  if (command === 'cheats') {
    const action = args.action || 'status';
    if (!['install', 'remove', 'status'].includes(action)) throw usage('--action must be install, remove or status.');
    return require('../services/cheatPanel').run(game, action, { key: args.key, running: dir => runningProcesses(dir).running });
  }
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
      ...Object.entries(result.pendingByReason || {}).map(([reason, count]) => '  - ' + count + ' ' + reason),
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
  // Audit 2026-12-06: a CLI job also writes the app's log file, so a run is
  // read in one place whichever side started it.
  const logFile = path.join(global.DATA_DIR, 'openT.log');
  global.log = (level, message) => {
    const text = message instanceof Error ? message.message : String(message);
    process.stderr.write(JSON.stringify({ level, message: text }) + '\n');
    const stamp = new Date().toISOString().replace('T', ' ').slice(0, 23);
    try { fs.appendFileSync(logFile, `[${stamp}] [${String(level).toUpperCase().padEnd(7)}] [cli]                     ${text}\n`); }
    catch { /* the stderr line is enough */ }
  };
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
