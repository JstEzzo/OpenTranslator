const StrategyPlanner = require("./detection/strategyPlanner");
const transactionJournal = require("./backup/transactionJournal");
/**
 * OpenTranslator — GameService 2.0
 * Camada de serviço de alto nível unificada.
 * Centraliza detecção, diagnósticos, orquestração de jobs, pipelines de tradução,
 * checkpoints, backups transacionais, self-tests e gerenciamento seguro de processos.
 */

const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");
const EngineDetector = require("./detection/engineDetector");
const defaultRegistry = require("./detection/engineRegistry");
const TranslationPipeline = require("./translationPipeline");
const jobSystem = require("./jobs/jobSystem");
const ownedProcessRegistry = require("./running/ownedProcessRegistry");
const BackupManager = require("./backup/backupManager");
const SelfTest = require("./jobs/selfTest");
const DiagnosticBundle = require("./jobs/diagnosticBundle");
const translationMemory = require("./quality/translationMemory");
const mutationLock = require('./backup/gameMutationLock');

// Audit 2026-12-06 (A-30): with the game lock held, an unfinished transaction
// of this game belongs to a process that is gone (a crash, a closed console).
// It is undone before any new write; a translation does not start on top of a
// write that could not be undone.
function recoverBeforeWriting(lockedDir) {
  const results = require('./backup/applyTransaction').recoverInterrupted({ gameDir: lockedDir });
  for (const outcome of results) {
    globalThis.log?.(outcome.status === 'RECOVERED' ? 'warn' : 'error',
      `[Recuperação] Transação interrompida ${outcome.txId} em ${outcome.gamePath}: ${outcome.status}`
      + (outcome.restored && outcome.restored.length ? ` (${outcome.restored.length} arquivo(s) restaurado(s))` : ''));
  }
  const failed = results.filter(outcome => outcome.status !== 'RECOVERED');
  if (failed.length) {
    const error = new Error('Uma gravação anterior deste jogo foi interrompida e não pôde ser desfeita ('
      + failed.map(outcome => outcome.status + (outcome.failed && outcome.failed.length
        ? ': ' + outcome.failed.map(item => item.file).join(', ') : '')).join('; ')
      + '). Nada foi gravado agora; restaure pela sessão de backup antes de traduzir.');
    error.code = 'INTERRUPTED_WRITE_NOT_RECOVERED';
    error.recovery = failed;
    throw error;
  }
  return results;
}

const filesChanged = files => ({ ok: false, status: 'GAME_FILES_CHANGED', changedCount: files.length, changedFiles: files.slice(0, 20),
  error: `${files.length} game file(s) changed after the last translation, as when a new version is installed over it. Nothing was changed.` });

class GameService {
  constructor() {
    this.pipeline = new TranslationPipeline();
    this.backupManager = new BackupManager();
    this.activeTranslationJobs = new Map();
    this.restoringGames = new Set();
  }

  /**
   * Analisa profundamente um jogo e gera diagnósticos técnicos sem tocar em nenhum arquivo.
   */
  async analyzeGame(gamePath) {
    if (!gamePath || !fs.existsSync(gamePath)) {
      return { ok: false, error: "Caminho do jogo inválido ou não encontrado." };
    }

    const detection = await EngineDetector.detect(gamePath);
    const targetDir = detection.detectedSubdir || (fs.statSync(gamePath).isDirectory() ? gamePath : path.dirname(gamePath));
    const adapter = defaultRegistry.resolveAdapter(detection);
    const caps = adapter ? adapter.getCapabilities(targetDir, gamePath) : detection.capabilities;
    const strategyPlan = StrategyPlanner.plan(detection, gamePath);

    return {
      ok: true,
      gamePath,
      targetDir,
      engine: detection.engine,
      engineVersion: detection.engineVersion,
      architecture: detection.architecture,
      confidence: Math.round(detection.confidence * 100),
      evidence: detection.evidence,
      warnings: detection.warnings,
      capabilities: caps,
      cacheHitRate: translationMemory.getHitRate(),
      strategies: strategyPlan.strategies,
      recommendedStrategy: strategyPlan.preferred,
      fallbacks: strategyPlan.fallbacks,
      blockedStrategies: strategyPlan.blocked
    };
  }

  /**
   * Executa um Dry-Run preliminar sem aplicar nenhuma modificação.
   */
  async dryRun(gamePath, options = {}) {
    return await this.pipeline.dryRun(gamePath, options);
  }

  /**
   * Executa a tradução pelo fluxo com validação e verificação em disco.
   */
  async applyTranslation(gamePath, options = {}) {
    if (options.texts !== undefined || options.translations !== undefined) {
      return { success: false, status: 'PREPARED_TRANSLATIONS_UNSUPPORTED',
        error: 'Prepared translations must go through a validated import workflow.' };
    }
    const detection = await EngineDetector.detect(gamePath);
    const lockedDir = detection.detectedSubdir ||
      (fs.statSync(gamePath).isDirectory() ? gamePath : path.dirname(gamePath));
    const release = mutationLock.acquire(lockedDir);
    try {
      try {
        recoverBeforeWriting(lockedDir);
      } catch (error) {
        return { success: false, status: error.code, error: error.message, recovery: error.recovery };
      }
      return await this.pipeline.run(gamePath, options);
    } finally {
      release();
    }
  }

  /**
   * Inicia um job de tradução completo assíncrono com checkpoints em disco.
   */
  async startTranslationJob(gamePath, options = {}) {
    if (require('./jobs/shutdownCoordinator').isShuttingDown()) return { ok: false, error: 'Aplicacao encerrando' };
    if (!gamePath || !fs.existsSync(gamePath)) return { ok: false, error: 'Game directory is unavailable.' };
    const target = fs.realpathSync(gamePath);
    if (this.activeTranslationJobs.has(target) || this.restoringGames.has(target)) {
      return { ok: false, error: 'A translation or recovery operation is already running for this game.' };
    }
    if (options.reuseReview === true) {
      // Before anything is undone: without the list there is nothing to write back.
      const review = await this.lineReview(target, { action: 'list', limit: 1 });
      const same = (a, b) => String(a || '').replace(/_/g, '-').toLowerCase() === String(b || '').replace(/_/g, '-').toLowerCase();
      if (!review.available || !same(review.tl, options.tl || options.targetLang || 'pt')) {
        return { ok: false, error: 'There is no saved list of lines for this game and language. Translate the game first.' };
      }
    }
    if (options.carryFrom) {
      const { carryFrom, ...rest } = options;
      if (!fs.existsSync(carryFrom)) return { ok: false, error: 'The folder of the older version was not found.' };
      const LineReview = require('./quality/lineReview');
      const older = LineReview.gameIdentity(await this.gameFolder(fs.realpathSync(carryFrom)));
      if (older === LineReview.gameIdentity(await this.gameFolder(target))) return { ok: false, error: 'Choose the older version, not this same game.' };
      if (!LineReview.previousLines(older, options.tl || options.targetLang || 'pt')) {
        return { ok: false, error: 'The older version has no saved translation in this language.' };
      }
      options = { ...rest, carryFromId: older };
    }
    if (options.keepPreviousTranslation !== true && options.gameUpdated !== true) {
      const updated = await this.changedGameFiles(target);
      if (updated.length) return filesChanged(updated);
    }
    const job = jobSystem.createJob(target, options);
    return this.runTranslationJob(job, target, options);
  }

  // Files changed by somebody else after the last translation (an update of
  // the game unpacked over it). Undoing the translation would lose them.
  async changedGameFiles(gamePath) {
    const detection = await EngineDetector.detect(gamePath);
    return require('./backup/writtenRecord').changedSince(await this.gameFolder(gamePath, detection),
      this.getBackupStores(defaultRegistry.resolveAdapter(detection)).values());
  }

  async gameFolder(gamePath, detection) {
    return (detection || await EngineDetector.detect(gamePath)).detectedSubdir
      || (fs.statSync(gamePath).isDirectory() ? gamePath : path.dirname(gamePath));
  }

  // What can be known about the translated screens, without opening the game.
  async visualCheck(gamePath) {
    if (!gamePath || !fs.existsSync(gamePath)) return { ok: false, error: 'Game directory is unavailable.' };
    const detection = await EngineDetector.detect(gamePath), gameDir = await this.gameFolder(gamePath, detection);
    const managers = [...this.getBackupStores(defaultRegistry.resolveAdapter(detection)).values()];
    const Written = require('./backup/writtenRecord'), LineReview = require('./quality/lineReview');
    const measured = ['mv', 'mz'].includes(String(detection.engine).toLowerCase());
    const report = await require('./quality/visualQAEngine').check(gameDir, {
      translated: Written.sessions(gameDir, managers).length > 0,
      changed: Written.changedSince(gameDir, managers),
      review: LineReview.list(LineReview.gameIdentity(gameDir), { limit: 1 }),
      leftovers: require('./quality/leftovers').find,
      screen: measured ? require('../engines/rpgmaker/runtimeLayer').screenReport(gameDir) || false : null });
    return { ok: true, report };
  }

  // The list of lines of the last translation, and a correction to one line.
  async lineReview(gamePath, params = {}) {
    if (!gamePath || !fs.existsSync(gamePath)) return { ok: false, error: 'Game directory is unavailable.' };
    const LineReview = require('./quality/lineReview');
    const detection = await EngineDetector.detect(gamePath);
    const gameId = LineReview.gameIdentity(detection.detectedSubdir ||
      (fs.statSync(gamePath).isDirectory() ? gamePath : path.dirname(gamePath)));
    if (params.action === 'correct') return LineReview.correct(gameId, params);
    if (params.action === 'undo') return LineReview.undo(gameId, params);
    if (params.action === 'keepOriginal') return LineReview.keepOriginal(gameId, params);
    if (params.action === 'list') return LineReview.list(gameId, params);
    return { ok: false, error: 'Unknown review action.' };
  }

  canResume(job) {
    return job.resultStatus !== 'TRANSLATION_SOURCE_ALREADY_MODIFIED' &&
      job.applyStarted === false && Boolean(job.translationOptions) &&
      ['CREATED', 'INSPECTING', 'EXTRACTING', 'TRANSLATING', 'PAUSED', 'RATE_LIMITED', 'FAILED', 'CANCELLED'].includes(job.state) &&
      ![...this.activeTranslationJobs.values()].includes(job.id);
  }

  resumeTranslationJob(jobId) {
    if (require('./jobs/shutdownCoordinator').isShuttingDown()) return { ok: false, error: 'Application is shutting down.' };
    const job = jobSystem.getJob(jobId);
    if (!job || !this.canResume(job)) return { ok: false, error: 'This job cannot be resumed safely.' };
    if (!fs.existsSync(job.gameDir)) return { ok: false, error: 'The original game directory is unavailable.' };
    const target = fs.realpathSync(job.gameDir);
    if (this.activeTranslationJobs.has(target) || this.restoringGames.has(target)) {
      return { ok: false, error: 'A translation or recovery operation is already running for this game.' };
    }
    return this.runTranslationJob(job, target, job.translationOptions);
  }

  // Stops a running translation before it writes to the game. Once writing has
  // begun it goes to the end, because half a translation is worse than a whole one.
  cancelTranslationJob(jobId) {
    const job = jobSystem.getJob(jobId);
    if (!job || ![...this.activeTranslationJobs.values()].includes(jobId)) return { ok: false, error: 'This translation is not running.' };
    if (job.applyStarted || job.translationOptions?.reuseReview === true) {
      return { ok: false, error: 'The translation is already being written to the game and will finish shortly.' };
    }
    if (!require('./jobs/jobCancellation').request(jobId)) return { ok: false, error: 'This translation is not running.' };
    globalThis.log?.('info', `Translation job ${jobId}: cancellation requested.`);
    return { ok: true, jobId };
  }

  runTranslationJob(job, gamePath, options) {
    jobSystem.updateProgress(job.id, "analyzing", 0, 0, { status: "running" });
    this.activeTranslationJobs.set(gamePath, job.id);

    // Hold the same on-disk lock for CLI and desktop jobs, including nested exports.
    const cancellation = require('./jobs/jobCancellation');
    const operation = cancellation.run(job.id, async () => {
      let release;
      // Said in the result: undoing it is the first step of a new translation.
      let previousTranslationRemoved = false;
      const startedAt = new Date().toISOString();
      try {
        const detection = await EngineDetector.detect(gamePath);
        release = mutationLock.acquire(detection.detectedSubdir || gamePath);
        recoverBeforeWriting(detection.detectedSubdir || gamePath);
        // Audit 2026-12-15: translating a game that was already translated
        // used the translation as its source (and needed a manual rollback
        // first). Every earlier translation session is undone, newest first,
        // so a new translation always starts from the original files.
        let previous = null;
        cancellation.throwIfCancelled();
        if (options.keepPreviousTranslation !== true) {
          previous = await this.restorePreviousTranslations(detection.detectedSubdir || gamePath, defaultRegistry.resolveAdapter(detection),
            { tl: options.tl || options.targetLang || 'pt', gameUpdated: options.gameUpdated === true });
          if (!previous.ok) {
            const res = { success: false, status: previous.status || 'PREVIOUS_TRANSLATION_NOT_RESTORED', appliedCount: 0, totalStrings: 0, error: previous.error };
            jobSystem.saveCheckpoint(job.id, { result: res, finishedAt: new Date().toISOString() });
            jobSystem.updateProgress(job.id, 'failed', 0, 0, { resultStatus: res.status, appliedCount: 0, error: res.error });
            return;
          }
          previousTranslationRemoved = previous.restored.length > 0;
          if (previous.restored.length) globalThis.log?.('info', `[Pipeline] Tradução anterior desfeita antes de traduzir: ${previous.restored.length} sessão(ões) (${previous.restored.join(', ')}).`);
        }
        jobSystem.updateProgress(job.id, "extracting", 0, 0, { engine: detection.engine });

        const res = await this.pipeline.run(gamePath, {
          ...options,
          sessionId: options.sessionId || job.id,
          onProgress: (stage, current, total) => {
            jobSystem.updateProgress(job.id, stage, current, total);
          }
        }).catch(error => {
          if (options.translateImages !== true || error.code === 'TRANSLATION_CANCELLED') throw error;
          return { success: false, status: 'FAILED', error: error.message };
        });

        if (options.translateImages === true && res.status !== 'CANCELLED' &&
            !require('./jobs/shutdownCoordinator').isShuttingDown()) {
          jobSystem.updateProgress(job.id, 'translating', 0, 0, { imagePhase: 'ANALYZING' });
          try {
            const images = await require('./images/imageTranslationService').runGame(detection.detectedSubdir || gamePath,
              { ...options, onImageProgress: progress => jobSystem.updateJobState(job.id, 'TRANSLATING',
                { imagePhase: progress.phase, imageTranslation: progress.counts }),
              applyReviewedImages: Boolean(res.success || (res.appliedCount && res.certificate?.verificationStatus === 'VERIFIED')) });
            res.imageTranslation = images.counts;
            res.imagePhase = images.phase;
          } catch (error) {
            res.imageTranslation = { warning: error.message };
          }
          jobSystem.updateProgress(job.id, 'translating', 0, 0, { imageTranslation: res.imageTranslation, imagePhase: res.imagePhase || 'BLOCKED' });
        }
        try {
          require('./backup/writtenRecord').record(detection.detectedSubdir || gamePath,
            this.getBackupStores(defaultRegistry.resolveAdapter(detection)).values(), startedAt);
        } catch (error) { globalThis.log?.('warn', 'The record of written files was not saved: ' + error.message); }
        if (previous && previous.restored.length) res.restoredPreviousTranslations = previous.restored;
        const certificate = res.certificate;
        jobSystem.saveCheckpoint(job.id, { result: res, finishedAt: new Date().toISOString() });
        const extractedTextsApplied = res.status === 'INCOMPLETE' &&
          certificate?.universeUnknown === true && certificate.universeSource === 'EXTRACTED_ONLY' &&
          certificate.pendingCount === 0 && certificate.failedCount === 0 &&
          certificate.coveredTexts === certificate.translatableTexts &&
          certificate.verificationStatus === 'VERIFIED' && certificate.verification?.missing === 0 &&
          certificate.verification.present > 0 &&
          (!certificate.runtimeRequired || certificate.runtimeStatus === 'RUNTIME_VERIFIED') &&
          res.appliedCount > 0;
        if (res.success || extractedTextsApplied) {
          const resultStatus = extractedTextsApplied ? 'EXTRACTED_TEXTS_APPLIED' : (res.status || 'COMPLETED');
          jobSystem.updateProgress(job.id, "completed", res.appliedCount || 0, res.totalStrings || 0,
            { resultStatus, appliedCount: res.appliedCount || 0, outcome: res.outcome || null,
              pendingCount: Number.isInteger(res.pending) ? res.pending : 0, coveragePercent: res.coveragePercent,
              pendingByReason: res.pendingReasons?.byReason, aiCost: res.appliedCount > 0 ? res.aiCost : null, carriedCount: res.carriedCount });
          globalThis.log?.('info', `Translation job ${job.id}: ${resultStatus}, ${res.appliedCount || 0} texts applied.`);
        } else if (res.status === 'CANCELLED') {
          jobSystem.updateProgress(job.id, 'cancelled', 0, res.totalStrings || 0,
            { resultStatus: 'CANCELLED', appliedCount: 0, warning: res.error, previousTranslationRemoved });
        } else if (res.status === 'TRANSLATION_SOURCE_ALREADY_MODIFIED') {
          jobSystem.updateProgress(job.id, 'skipped', 0, 0,
            { resultStatus: res.status, appliedCount: 0, warning: res.error });
          globalThis.log?.('info', `Translation job ${job.id} skipped: ${res.error}`);
        } else {
          const applied = res.appliedCount || 0;
          const counts = applied ? `${applied} texts applied${Number.isInteger(res.pending) ? `, ${res.pending} pending` : ''}. ` : '';
          const error = counts + (res.error || res.message || 'Translation failed.');
          jobSystem.updateProgress(job.id, "failed", applied, res.totalStrings || 0,
            { resultStatus: res.status, appliedCount: applied, pendingCount: res.pending,
              coveragePercent: res.coveragePercent, pendingByReason: res.pendingReasons?.byReason,
              aiCost: applied > 0 ? res.aiCost : null, carriedCount: res.carriedCount, partialAvailable: res.partialAvailable === true, outcome: res.outcome || null, error });
          const incomplete = ['PARTIAL', 'INCOMPLETE', 'INCOMPLETE_RATE_LIMITED'].includes(res.status);
          globalThis.log?.(incomplete ? 'warn' : 'error', `Translation job ${job.id}: ${res.status || 'FAILED'} — ${error}`);
        }
      } catch (err) {
        const cancelled = err.code === 'TRANSLATION_CANCELLED';
        jobSystem.updateProgress(job.id, cancelled ? 'cancelled' : 'failed', 0, 0,
          { resultStatus: cancelled ? 'CANCELLED' : 'FAILED', error: err.message, ...(cancelled ? { appliedCount: 0, previousTranslationRemoved } : {}) });
        globalThis.log?.(cancelled ? 'info' : 'error', `Translation job ${job.id}: ${cancelled ? 'CANCELLED' : 'FAILED'} — ${err.message}`);
      } finally {
        this.activeTranslationJobs.delete(gamePath);
        if (release) release();
      }
    });

    require('./jobs/shutdownCoordinator').trackOperation(operation);

    return { ok: true, jobId: job.id, job };
  }

  getJob(jobId) {
    const job = jobSystem.getJob(jobId);
    if (!job) return { ok: false, error: "Job não encontrado." };
    // `active`: running in this process now (the CLI follows an app job by it).
    const active = [...this.activeTranslationJobs.values()].includes(jobId);
    return { ok: true, job: { ...job, resumable: this.canResume(job), active } };
  }

  listJobs(gamePath) {
    const target = gamePath && fs.existsSync(gamePath) ? fs.realpathSync(gamePath) : gamePath;
    const jobs = jobSystem.listRecentJobs().filter(job => !target || job.gameDir === target);
    // `active`: the job is running in this server right now, so a reopened
    // window can follow it again (a saved state alone may be stale).
    const active = new Set(this.activeTranslationJobs.values());
    return { ok: true, jobs: jobs.map(job => ({ ...job, resumable: this.canResume(job), active: active.has(job.id) })) };
  }

  /**
   * FASE 6 / PASSO 31 — Rollback que declara o que aconteceu.
   *
   * A versão anterior era:
   *
   *     if (adapter) {
   *       const res = await adapter.rollback(targetDir, options);
   *       return { ok: true, ...res };
   *     }
   *
   * Dois defeitos:
   *
   *  - `{ ok: true, ...res }` põe `ok: true` PRIMEIRO. Se o adapter devolve
   *    `{ success: false, error: '...' }` — sem o campo `ok` — o spread não
   *    sobrescreve nada, e o resultado é `{ ok: true, success: false }`. O
   *    rollback falhou e a resposta dizia que tinha dado certo. Se o adapter
   *    devolvesse `{}` (nada feito), o resultado seria `{ ok: true }`.
   *
   *  - `this.backupManager.restore(...)` não era aguardado nem verificado:
   *    o resultado da restauração era descartado.
   *
   * Agora o sucesso é derivado do que o adapter realmente respondeu, e a
   * restauração é conferida por hash contra o backup.
   */
  async rollback(gamePath, options = {}) {
    if (!gamePath || !fs.existsSync(gamePath)) return { ok: false, error: 'Game directory is unavailable.' };
    const target = fs.realpathSync(gamePath);
    if (this.activeTranslationJobs.has(target) || this.restoringGames.has(target)) {
      return { ok: false, status: 'GAME_BUSY', error: 'Wait for the active game operation before restoring.' };
    }
    this.restoringGames.add(target);
    let release;
    try {
      const detected = await EngineDetector.detect(target);
      release = mutationLock.acquire(detected.detectedSubdir ||
        (fs.statSync(target).isDirectory() ? target : path.dirname(target)));
      return await this.restoreGame(target, options);
    } finally {
      this.restoringGames.delete(target);
      if (release) release();
    }
  }

  // A ZIP with the files of this game that the translation changed.
  async exportPackage(gamePath, { folder, title } = {}) {
    if (!gamePath || !fs.existsSync(gamePath)) return { ok: false, error: 'Game directory is unavailable.' };
    const target = fs.realpathSync(gamePath);
    if (this.activeTranslationJobs.has(target) || this.restoringGames.has(target)) {
      return { ok: false, status: 'GAME_BUSY', error: 'Wait for the active game operation to finish.' };
    }
    this.restoringGames.add(target);
    let release;
    try {
      const detection = await EngineDetector.detect(target);
      const gameDir = await this.gameFolder(target, detection);
      release = mutationLock.acquire(gameDir);
      return await require('../services/translationPackage').create({ gameDir, folder, title,
        managers: this.getBackupStores(defaultRegistry.resolveAdapter(detection)).values(),
        pictures: require('./images/imageTranslationService').appliedFiles(gameDir) });
    } finally {
      this.restoringGames.delete(target);
      if (release) release();
    }
  }

  async restoreGame(gamePath, options) {
    const detection = await EngineDetector.detect(gamePath);
    const targetDir = detection.detectedSubdir
      || (fs.statSync(gamePath).isDirectory() ? gamePath : path.dirname(gamePath));
    const adapter = defaultRegistry.resolveAdapter(detection);

    if (options.overwriteChanged !== true && options.gameUpdated !== true) {
      const updated = await this.changedGameFiles(gamePath);
      if (updated.length) return { ...filesChanged(updated), success: false, restored: false };
    }

    // Audit 2026-12-19: everything back to the original with the folder alone:
    // every translation session, newest first, and the translated pictures.
    if (options.all === true) {
      const previous = await this.restorePreviousTranslations(targetDir, adapter,
        { gameUpdated: options.gameUpdated === true, overwriteChanged: options.overwriteChanged === true });
      const images = previous.ok ? require('./images/imageTranslationService').restoreApplied(targetDir) : { restored: 0, failed: [] };
      const facts = { sessions: previous.restored, images };
      if (!previous.ok || images.failed.length) {
        return { ...facts, ok: false, status: 'ROLLBACK_FAILED', restored: false, clean: false,
          error: previous.ok ? `${images.failed.length} translated picture(s) could not be restored: ${images.failed[0].error}` : previous.error };
      }
      if (previous.restored.length || images.restored) return { ...facts, ok: true, status: 'ROLLED_BACK', restored: true, clean: true };
      // No session: the engine's own undo (Ren'Py only adds files).
      return { ...facts, ...await this.restoreGame(gamePath, {}) };
    }

    if (options.backupStore !== undefined) {
      const manager = this.getBackupStores(adapter).get(options.backupStore);
      if (!manager || !manager.listSessions(targetDir).some(session => session.sessionId === options.sessionId)) {
        return { ok: false, success: false, error: 'The selected backup session is unavailable.' };
      }
      const result = manager.restoreSessionBackup(targetDir, { sessionId: options.sessionId });
      // Lets the engine undo what it added outside the backup (for Godot, the cheat panel of the translation).
      if (result.success === true && adapter && typeof adapter.afterRestore === 'function') {
        try { await adapter.afterRestore(targetDir, options); } catch (error) { global.log?.('warn', 'afterRestore: ' + error.message); }
      }
      return { ...result, ...recoveryFacts(result, options.backupStore), ok: result.success === true };
    }

    if (adapter) {
      let res;
      try {
        res = await adapter.rollback(targetDir, options);
      } catch (e) {
        return {
          ok: false,
          status: 'ROLLBACK_FAILED',
          error: `Rollback do adapter lançou: ${e.message}`,
          restored: false,
          clean: false,
          warning: 'O rollback NÃO foi concluído. O jogo pode estar em estado '
            + 'parcial; verifique os arquivos antes de tentar de novo.',
        };
      }

      // Só é sucesso se o adapter AFIRMAR. Ausência de afirmação não é
      // afirmação: um `{}` significa "não sei", e a resposta tem de dizer isso.
      const claimed = res === true
        || (res && typeof res === 'object' && (res.success === true || res.ok === true));
      const claimedFail = res && typeof res === 'object'
        && (res.success === false || res.ok === false);
      const silent = !claimed && !claimedFail;

      if (silent) {
        return {
          ok: false,
          status: 'ROLLBACK_UNCONFIRMED',
          error: 'O adapter de rollback não confirmou se restaurou os arquivos.',
          adapterResult: res === undefined ? null : res,
          restored: false,
          clean: false,
          warning: 'Não há como afirmar que o jogo voltou ao estado original. '
            + 'Trate como estado possivelmente alterado.',
        };
      }
      if (claimedFail) {
        const facts = recoveryFacts(res && res.details ? res.details : res,
          this.storeNameFor(adapter));
        return {
          ok: false,
          status: 'ROLLBACK_FAILED',
          ...facts,
          error: facts.error || (res && (res.error || res.reason || res.detail))
            || 'O adapter reportou falha no rollback.',
          adapterResult: res,
          restored: false,
          clean: false,
          warning: 'O adapter confirmou que NÃO restaurou. O jogo pode estar '
            + 'em estado parcial.',
        };
      }
      const integrityRejected = res && typeof res === 'object'
        && ['verified', 'isPerfectRestore', 'clean', 'restored'].some(flag => res[flag] === false);
      if (integrityRejected) {
        return {
          ok: false,
          status: 'ROLLBACK_UNCONFIRMED',
          restored: false,
          clean: false,
          adapterResult: res,
          error: 'The adapter did not confirm a complete restoration.',
          warning: 'Keep the backup and inspect the recovery evidence before continuing.',
        };
      }
      return {
        ok: true,
        status: 'ROLLED_BACK',
        restored: true,
        clean: true,
        adapterResult: res === true ? null : res,
        error: null,
        warning: null,
      };
    }

    // Sem adapter: restaura pelo BackupManager, conferindo por hash.
    let restoreRes;
    try {
      restoreRes = this.backupManager.restore(targetDir, options);
    } catch (e) {
      return {
        ok: false,
        status: 'ROLLBACK_FAILED',
        error: `Restauração por backup lançou: ${e.message}`,
        restored: false,
        clean: false,
      };
    }
    const restored = Boolean(restoreRes && restoreRes.success);
    return {
      // FASE 6 — o spread vem PRIMEIRO, e os campos derivados depois.
      // Com `...restoreRes` no fim, um `status`/`restored`/`clean` que o
      // BackupManager devolvesse sobrescreveria a classificação calculada
      // aqui — que é exatamente o defeito de `{ok:true, ...res}`, só com o
      // sinal trocado. O que é derivado da verificação tem a palavra final.
      ...restoreRes,
      ok: restored,
      status: restored ? 'ROLLED_BACK' : 'ROLLBACK_FAILED',
      restored,
      // `isPerfectRestore` vem do BackupManager quando ele compara hashes.
      clean: restored && restoreRes.isPerfectRestore !== false,
      warning: restored ? null
        : 'A restauração não foi confirmada. O jogo pode estar em estado parcial.',
    };
  }

  storeNameFor(adapter) {
    const engineBackup = adapter?.backupManager;
    return engineBackup instanceof BackupManager && engineBackup.backupDirName !== this.backupManager.backupDirName
      ? 'engine' : 'default';
  }

  // Undoes every translation session of the game, newest first, in every
  // backup store. A session's backup holds the files as they were before
  // that translation, so the oldest one brings the original back.
  //
  // When the game was updated over the translation, gameUpdated keeps the new
  // files; without it (or overwriteChanged) nothing is undone.
  async restorePreviousTranslations(targetDir, adapter, { tl = '', gameUpdated = false, overwriteChanged = false } = {}) {
    const updated = overwriteChanged ? [] : require('./backup/writtenRecord').changedSince(targetDir, this.getBackupStores(adapter).values());
    if (updated.length && !gameUpdated) return { ...filesChanged(updated), restored: [] };
    const sessions = [];
    for (const [store, manager] of this.getBackupStores(adapter)) {
      for (const session of manager.listSessions(targetDir)) sessions.push({ store, manager, session });
    }
    sessions.sort((a, b) => b.session.createdAt.localeCompare(a.session.createdAt));
    if (adapter && typeof adapter.beforeRestore === 'function') {
      try { await adapter.beforeRestore(targetDir, { tl, sessions: sessions.length }); } catch (error) { global.log?.('warn', 'beforeRestore: ' + error.message); }
    }
    const restored = [];
    for (const { store, manager, session } of sessions) {
      const result = manager.restoreSessionBackup(targetDir, { sessionId: session.sessionId, ...(updated.length ? { keep: updated } : {}) });
      if (result.success !== true) {
        return { ok: false, restored, error: `The earlier translation ${session.sessionId} (${store}) could not be undone: ` +
          (result.error || 'restore failed') + '. Nothing was translated.' };
      }
      if (adapter && typeof adapter.afterRestore === 'function') {
        try { await adapter.afterRestore(targetDir, { tl }); } catch (error) { global.log?.('warn', 'afterRestore: ' + error.message); }
      }
      restored.push(session.sessionId);
    }
    return { ok: true, restored };
  }

  getBackupStores(adapter) {
    const stores = new Map([['default', this.backupManager]]);
    const engineBackup = adapter?.backupManager;
    if (engineBackup instanceof BackupManager && engineBackup.backupDirName !== this.backupManager.backupDirName) {
      stores.set('engine', engineBackup);
    }
    return stores;
  }

  async listRecoveryBackups(gamePath) {
    if (!gamePath || !fs.existsSync(gamePath)) return { ok: false, error: 'Game directory is unavailable.' };
    const root = fs.realpathSync(gamePath);
    const detection = await EngineDetector.detect(root);
    const target = detection.detectedSubdir || (fs.statSync(root).isDirectory() ? root : path.dirname(root));
    const adapter = defaultRegistry.resolveAdapter(detection);
    const sessions = [];
    for (const [store, manager] of this.getBackupStores(adapter)) {
      for (const backup of manager.listSessions(target)) sessions.push({ ...backup, store });
    }
    // Audit 2026-12-06: a job that ended INCOMPLETE (state FAILED after a
    // partial application of validated texts) finished normally. Every
    // partial job was listed as "unfinished" before; a job stopped in the
    // middle or failed with an error after writing still is.
    const partial = new Set(['INCOMPLETE', 'PARTIAL', 'INCOMPLETE_RATE_LIMITED', 'EXTRACTED_TEXTS_APPLIED']);
    const endedWell = job => ['COMPLETED', 'SKIPPED', 'ROLLED_BACK'].includes(job.state) ||
      (job.state === 'FAILED' && partial.has(job.resultStatus) && Number(job.appliedCount) > 0);
    const interrupted = this.listJobs(root).jobs.filter(job =>
      job.applyStarted && !endedWell(job) && ![...this.activeTranslationJobs.values()].includes(job.id));
    const interruptedIds = new Set(interrupted.map(job => job.id));
    return { ok: true, interruptedCount: interrupted.length, backups: sessions
      .map(backup => ({ ...backup, interrupted: interruptedIds.has(backup.sessionId) }))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt)) };
  }

  /**
   * Executa o jogo de forma segura, registrando a instância no OwnedProcess.
   * Não encerra processos externos do usuário.
   */
  launchGame(exePath, options = {}) {
    if (!exePath || !fs.existsSync(exePath)) {
      return { ok: false, error: "Executável não encontrado." };
    }

    const gameDir = path.dirname(exePath);
    try {
      const child = spawn(exePath, options.args || [], {
        cwd: gameDir,
        detached: true,
        stdio: "ignore"
      });

      ownedProcessRegistry.register(child, {
        exePath,
        gameKey: path.basename(gameDir)
      });

      if (global.log) global.log("info", "[GameService] Jogo iniciado com sucesso. PID pertencente: " + child.pid);
      return { ok: true, pid: child.pid };
    } catch (e) {
      return { ok: false, error: e.message };
    }
  }

  selfTest() {
    return SelfTest.runAll();
  }

  exportDiagnosticBundle() {
    return DiagnosticBundle.generateReport();
  }
}

// Audit 2026-12-06 (A-15): what a failed or partial restore leaves behind,
// in the fields the UI and the CLI read. A partial restore keeps its session;
// the caller may retry that session, never another source.
function recoveryFacts(raw, backupStore) {
  if (!raw || typeof raw !== 'object') return {};
  const facts = {};
  if (Array.isArray(raw.restoredFiles)) facts.restoredFiles = raw.restoredFiles.slice();
  if (Array.isArray(raw.failedFiles)) facts.failedFiles = raw.failedFiles.slice();
  if (raw.code === 'NO_BACKUP_SESSION') facts.status = 'NO_BACKUP_SESSION';
  if (raw.code === 'AMBIGUOUS_BACKUP_SESSION') {
    facts.status = 'AMBIGUOUS_BACKUP_SESSION';
    facts.candidates = raw.candidates || [];
  }
  if (raw.recoverableSessionId) {
    facts.status = facts.restoredFiles && facts.restoredFiles.length ? 'ROLLBACK_PARTIAL' : 'ROLLBACK_FAILED';
    facts.recoverableSessionId = raw.recoverableSessionId;
    facts.recoverableStore = backupStore || 'default';
  }
  if (raw.success === false && raw.error) facts.error = raw.error;
  return facts;
}

const gameService = new GameService();
module.exports = gameService;
