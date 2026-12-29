const TranslationAccounting = require('./quality/translationAccounting');
const JobPersistence = require('./jobs/jobPersistence');
const GlobalCircuitBreaker = require('./providers/globalCircuitBreaker');
/**
 * OpenTranslator — TranslationPipeline 2.0
 * Orquestrador central de fluxo de tradução com:
 * - Seleção dinâmica de adapters via EngineRegistry
 * - Proteção de tags via CodeProtector 2.0
 * - Validação de integridade via QAEngine
 * - Memória hierárquica via TranslationMemory 2.0
 * - Suporte nativo a Dry-Run
 * - Transacionalidade com BackupManager e Rollback automático
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const EngineDetector = require('./detection/engineDetector');
const defaultRegistry = require('./detection/engineRegistry');
const CodeProtector = require('./quality/codeProtector');
const BackupManager = require('./backup/backupManager');
const QAEngine = require('./quality/qaEngine');
const TranslationQuality = require('./quality/translationQuality');
const translationMemory = require('./quality/translationMemory');

const { buildUniverse } = require('../translation/extraction/buildUniverse');
const { reviewExtraction } = require('../translation/extraction/reviewExtraction');

/**
 * Why the provider stopped answering, from its breaker state: a CAPTCHA/block,
 * a rate limit, or an unavailable provider (5xx, network). The pipeline keeps
 * the INCOMPLETE_RATE_LIMITED code for all three; the message names the cause.
 */
const STOP_KEYS = {
  google: ['google:gtx'], papago: ['papago'], bing: ['bing'],
  multi: ['google:gtx', 'bing', 'papago'],
};
function providerStopOne(key, now) {
  const health = GlobalCircuitBreaker.getInstance().getProviderHealth(key);
  const until = health.cooldownUntil ? Date.parse(health.cooldownUntil) : 0;
  const resumeAt = until > now ? new Date(until).toISOString() : null;
  if (['AUTH_ERROR', 'DISABLED', 'NOT_CONFIGURED'].includes(health.state)) {
    return { key, status: 'UNAVAILABLE', resumeAt: null, needsConfiguration: true };
  }
  let status = 'UNAVAILABLE';
  if (/CAPTCHA|bloque/i.test(String(health.lastError || ''))) status = 'BLOCKED';
  else if (health.state === 'RATE_LIMITED') status = 'RATE_LIMITED';
  return { key, status, resumeAt, needsConfiguration: false };
}
/**
 * Audit 2026-12-06: the stop cause with the time work can resume. Bing and
 * the "multi" rotation are read from their own breaker keys (Bing used to be
 * read as Google). For several providers the one that comes back first is
 * reported, since the job can resume as soon as any of them answers.
 */
function providerStopDetails(engine, now = Date.now()) {
  const keys = STOP_KEYS[engine] || STOP_KEYS.google;
  const providers = keys.map(key => providerStopOne(key, now));
  const paused = providers.filter(p => p.resumeAt).sort((a, b) => a.resumeAt.localeCompare(b.resumeAt));
  const lead = paused[0] || providers.find(p => !p.needsConfiguration) || providers[0];
  return { status: lead.status, resumeAt: paused.length ? paused[0].resumeAt : null, providers };
}
function providerStopStatus(engine, now = Date.now()) {
  return providerStopDetails(engine, now).status;
}

/**
 * Audit 2026-12-06 (A-05/A-09): one field that says what happened to the game,
 * shared by run and dryRun and read by the CLI, the job and the UI:
 *   ZERO_TEXTS          extraction worked and found nothing to translate
 *   UNSUPPORTED_ENGINE  no adapter of its own; nothing was written
 *   NO_CHANGE_NEEDED    every translation was already in the game files
 *   APPLIED             texts were written (completeness is in `status`)
 *   DRY_RUN             read-only preview succeeded
 */
function withOutcome(result) {
  if (!result || typeof result !== 'object' || result.outcome) return result;
  let outcome = null;
  // Zero-text returns carry outcome ZERO_TEXTS themselves (see run/dryRun).
  if (result.status === 'UNSUPPORTED_ENGINE' || result.status === 'UNSUPPORTED') outcome = 'UNSUPPORTED_ENGINE';
  else if (result.certificate && result.certificate.outcome) outcome = result.certificate.outcome;
  else if (result.dryRun === true && result.success === true) outcome = 'DRY_RUN';
  return outcome ? { ...result, outcome } : result;
}

class TranslationPipeline {
  constructor(options = {}) {
    this.registry = options.registry || defaultRegistry;
    this.backupManager = new BackupManager();
  }

  async dryRun(gameDir, options = {}) {
    return withOutcome(await this.dryRunInner(gameDir, options));
  }

  async dryRunInner(gameDir, options = {}) {
    const detection = await EngineDetector.detect(gameDir);
    if (detection.noGame) return { success: false, dryRun: true, status: 'NO_GAME_FOUND', detection,
      totalStrings: 0, universeComplete: false, error: 'A pasta não contém um jogo.' };
    if (detection.protectedArchive) return { success: false, dryRun: true, status: 'BLOCKED_PROTECTED_ARCHIVE',
      detection, totalStrings: 0, universeComplete: false, error: 'Pacote protegido sem recursos editáveis disponíveis.' };
    const targetDir = detection.detectedSubdir || gameDir;
    const adapter = this.registry.resolveAdapter(detection);

    if (!adapter) {
      return {
        success: false,
        error: 'Nenhum adapter compatível encontrado.',
        detection
      };
    }
    const adapterResolution = this.registry.describeResolution ? this.registry.describeResolution(detection, adapter) : null;

    const extractResult = reviewExtraction(await adapter.extract(targetDir, options));
    if (!extractResult || extractResult.success !== true) {
      return { success: false, dryRun: true, status: 'FAILED_EXTRACTION', detection,
        extractionStatus: extractResult?.status, extractionReview: extractResult?.extractionReview,
        error: extractResult?.error || 'Adapter did not confirm successful extraction',
        totalStrings: 0, universeComplete: false };
    }
    // Zero texts is not a successful extraction: nothing of the game was read.
    if (!(extractResult.texts || []).length) {
      return { success: false, dryRun: true, status: 'NO_DISPLAY_TEXT_FOUND', outcome: 'ZERO_TEXTS', detection, adapterResolution,
        extractionReview: extractResult.extractionReview, totalStrings: 0, universeComplete: false,
        error: 'Nenhum texto exibível foi encontrado nos formatos suportados.' };
    }
    let protectedTokensCount = 0;
    const sampleQA = [];

    for (const t of (extractResult.texts || []).slice(0, 10)) {
      if (t.tokens && t.tokens.length > 0) {
        protectedTokensCount += t.tokens.length;
      }
      // Simula QA no texto extraído
      const qa = QAEngine.validate(t.clean, t.clean, { expectedTokens: t.tokens });
      sampleQA.push({ text: t.clean, qaStatus: qa.qaStatus });
    }

    // Where the texts are: counts per file (Map001, Map002... together), no text.
    const textsByFile = {};
    for (const t of extractResult.texts) {
      const place = String(t.file || 'outros').replace(/\\/g, '/').replace(/\d+(?=\.[a-z0-9]+$)/i, '*');
      textsByFile[place] = (textsByFile[place] || 0) + 1;
    }

    return {
      success: true,
      dryRun: true,
      textsByFile,
      stringTables: extractResult.diagnostics?.stringTables,
      engine: detection.engine,
      engineVersion: detection.engineVersion,
      architecture: detection.architecture,
      confidence: detection.confidence,
      evidence: detection.evidence,
      capabilities: adapter.getCapabilities(targetDir),
      adapterResolution,
      warnings: adapterResolution && adapterResolution.genericFallback
        ? ['No adapter for ' + detection.engine + '; preview made with the generic scanner. ' + adapterResolution.coverage
          + ' Applying requires an explicit confirmation.'] : [],
      totalStrings: extractResult.count || 0,
      extractionReview: extractResult.extractionReview,
      extractionDiagnostics: extractResult.diagnostics,
      pluginInventory: extractResult.pluginInventory,
      protectedTokensCount,
      sampleTexts: (extractResult.texts || []).slice(0, 5),
      sampleQA,
      filesModified: 0
    };
  }

  async run(gameDir, options = {}) {
    // Audit 2026-12-06: time per translation service rides with the stage
    // times, so a slow job shows which service it waited on.
    // Every outcome carries them, including the early ones (nothing
    // translated, failed QA), where a slow run needs explaining the most.
    const providerStats = {};
    const started = performance.now();
    const { providerStatsStore } = require('../translation/translator');
    const result = await providerStatsStore.run(providerStats, () => this.runInner(gameDir, options));
    if (result && typeof result === 'object') {
      const info = result.performanceInfo || providerStats.performanceInfo;
      if (info) {
        info.totalMs = Math.round(performance.now() - started);
        if (providerStats.providers) {
          info.providers = providerStats.providers;
          info.rotationMs = providerStats.rotationMs;
        }
        result.performanceInfo = info;
      }
      if (providerStats.stringTables) result.stringTables = providerStats.stringTables;
    }
    return withOutcome(result);
  }

  async runInner(gameDir, options = {}) {
    const performanceInfo = { stagesMs: {}, nodePeakSampledRssBytes: process.memoryUsage.rss() };
    const stats = require('../translation/translator').providerStatsStore.getStore();
    if (stats) stats.performanceInfo = performanceInfo;
    let stageStart = performance.now();
    const finishStage = name => {
      const end = performance.now();
      performanceInfo.stagesMs[name] = Math.round(end - stageStart);
      performanceInfo.nodePeakSampledRssBytes = Math.max(
        performanceInfo.nodePeakSampledRssBytes, process.memoryUsage.rss());
      stageStart = end;
    };
    const cancellation = { success: false, status: 'CANCELLED', appliedCount: 0,
      error: 'Translation cancelled before application. Cached translations are preserved.' };
    const { isCancelled } = require('./jobs/jobCancellation');
    if (isCancelled()) return cancellation;
    if (options.offline === true || (options.engine || options.provider) === 'local_marian') {
      const Offline = require('../translation/offlineDisabled');
      return { success: false, status: Offline.CODE, error: Offline.MESSAGE };
    }
    if (options.dryRun === true) {
      return this.dryRun(gameDir, options);
    }

    const detection = await EngineDetector.detect(gameDir);
    finishStage('detect');
    if (detection.noGame) return { success: false, status: 'NO_GAME_FOUND', appliedCount: 0,
      error: 'A pasta não contém um jogo.' };
    if (detection.protectedArchive) return { success: false, status: 'BLOCKED_PROTECTED_ARCHIVE',
      error: 'Pacote protegido sem recursos editáveis disponíveis.' };
    const targetDir = detection.detectedSubdir || gameDir;
    const adapter = this.registry.resolveAdapter(detection);

    if (!adapter) {
      return { success: false, error: 'Adapter não localizado para engine: ' + detection.engine };
    }
    // Audit 2026-12-06 (A-09): the generic scanner standing in for a detected
    // engine is announced before anything is read or written, and only runs
    // when the caller confirms it.
    const adapterResolution = this.registry.describeResolution ? this.registry.describeResolution(detection, adapter) : null;
    if (adapterResolution && adapterResolution.genericFallback && options.allowGenericFallback !== true) {
      return { success: false, status: 'UNSUPPORTED_ENGINE', appliedCount: 0, totalStrings: 0,
        engine: detection.engine, engineVersion: detection.engineVersion, detection, adapterResolution,
        error: 'No adapter for ' + detection.engine + '. Only the generic scanner is available: '
          + adapterResolution.coverage + ' Nothing was written. Confirm the generic scan to continue.' };
    }

    if (global.log) global.log('info', '[Pipeline] Iniciando tradução para: ' + path.basename(targetDir) + ' (' + detection.engine + ')');

    const extractResult = reviewExtraction(await adapter.extract(targetDir, { ...options, reuseAppliedSource: true }));
    finishStage('extract');

    // FASE 4 / PASSO 29 — FALHA DE EXTRAÇÃO NÃO É "NADA PARA TRADUZIR"
    //
    // A condição original era:
    //
    //   if (!extractResult.success || (extractResult.count || 0) === 0) {
    //     return { success: true, count: 0, message: 'Nenhum texto traduzível pendente.' };
    //   }
    //
    // Se a EXTRAÇÃO FALHASSE — adapter que explodiu, jogo protegido, disco
    // ilegível — a resposta era sucesso com a mensagem "nenhum texto
    // pendente". O usuário lia "não há nada a fazer" quando o motivo real era
    // que nada tinha sido lido. Isso é a pior forma de falso sucesso: não
    // exige erro visível, e a mensagem afirmava o oposto do que aconteceu.
    //
    // As duas condições agora têm respostas distintas e verificáveis.
    if (!extractResult || extractResult.success !== true) {
      const reason = (extractResult && (extractResult.error || extractResult.reason))
        || 'adapter não confirmou sucesso na extração';
      if (global.log) {
        global.log('error', '[Pipeline] Falha na extração: ' + reason);
      }
      return {
        success: false,
        status: 'FAILED_EXTRACTION',
        extractionStatus: extractResult?.status,
        extractionReview: extractResult?.extractionReview,
        error: `Falha na extração de textos: ${reason}`,
        reason,
        detection,
        engine: detection.engine,
        engineVersion: detection.engineVersion,
        // Nada foi lido, então nada foi traduzido. Dizê-lo explicitamente
        // impede que o consumidor trate "0 textos" como "jogo vazio".
        totalStrings: 0,
        extractedCount: 0,
        universeComplete: false,
      };
    }

    // Audit 2026-12-19: a game with the same script in several languages is
    // translated from one; the player must pick that language in the game.
    const stringTables = extractResult.diagnostics?.stringTables;
    if (stringTables?.chosen) {
      if (stats) stats.stringTables = stringTables;
      if (global.log) global.log('info', `[Pipeline] Tabelas de idioma do jogo: ${Object.entries(stringTables.languages)
        .map(([code, count]) => `${code} (${count})`).join(', ')}. Traduzindo a partir de ${stringTables.chosen}.`);
    }
    const sourceIssue = adapter.checkTranslationSource?.(targetDir, extractResult.texts);
    if (sourceIssue) return { success: false, ...sourceIssue, appliedCount: 0 };

    // Sucesso confirmado e genuinely vazio: aí sim, não há o que traduzir.
    if ((extractResult.count || 0) === 0) {
      return {
        success: true,
        status: 'NOTHING_TO_TRANSLATE',
        outcome: 'ZERO_TEXTS',
        count: 0,
        message: 'Nenhum texto traduzível encontrado. A extração foi concluída e o jogo não expõe texto a traduzir.',
        detection,
        totalStrings: 0,
        extractedCount: 0,
        universeComplete: true,
      };
    }

    const texts = extractResult.texts;
    const textsById = new Map(texts.map(text => [text.id, text]));
    const gameIdentity = options.gameId || crypto.createHash('sha256').update(path.resolve(targetDir)).digest('hex');
    const translations = new Map();
    const sl = options.sl || 'auto';
    const tl = options.tl || options.targetLang || 'pt';
    // Audit 2026-12-14: with "auto" each line gets the game's language (a
    // mostly-kana line in a Chinese game goes as Japanese); see scriptDetector.
    if (sl === 'auto') {
      const languages = require('./quality/scriptDetector').assignSourceLanguages(texts);
      if (global.log && Object.keys(languages.counts).length) {
        global.log('info', `[Pipeline] Idioma de origem: ${Object.entries(languages.counts)
          .map(([lang, count]) => `${count} em ${lang}`).join(', ')} (jogo em ${languages.game}).`);
      }
    }
    const { loadGlossary } = require('../services/cache');
    const glossary = new Map();
    const configuredGlossary = loadGlossary();
    if (options.carryFromId) {
      // The glossary written for the old version is the one of the new version too.
      const [older, own] = [options.carryFromId, crypto.hash('sha256', path.resolve(targetDir))]
        .map(id => path.join(global.DATA_DIR, 'glossaries', id + '.json'));
      if (fs.existsSync(older) && !fs.existsSync(own)) fs.copyFileSync(older, own, fs.constants.COPYFILE_EXCL);
    }
    const scopedFile = options.glossaryPath || path.join(global.DATA_DIR, 'glossaries',
      crypto.hash('sha256', path.resolve(targetDir)) + '.json');
    const scopedGlossary = options.glossaryPath || fs.existsSync(scopedFile)
      ? JSON.parse(fs.readFileSync(scopedFile, 'utf8').replace(/^\uFEFF/, '')) : [];
    if (!Array.isArray(scopedGlossary)) {
      return { success: false, status: 'INVALID_GLOSSARY', error: 'Expected an array of glossary entries.' };
    }
    for (const entry of [...(Array.isArray(configuredGlossary) ? configuredGlossary : []), ...scopedGlossary]) {
      if (typeof entry?.term === 'string' && typeof entry.translation === 'string' &&
          entry.term.trim() && entry.translation.trim()) {
        // Audit 2026-12-06 (A-18): the game's own glossary overrides the
        // configured one, also when the two spell the term with other case.
        for (const known of [...glossary.keys()]) {
          if (known.toLowerCase() === entry.term.trim().toLowerCase()) glossary.delete(known);
        }
        glossary.set(entry.term.trim(), entry.translation);
      }
    }
    // Audit 2026-12-06 (A-18): a translation shaped by the glossary is only
    // valid for this game with this glossary. Such entries go to the game
    // scope under the glossary's identity and are looked up only there; texts
    // the glossary does not touch keep the shared memory.
    const GlossaryTerms = require('../translation/glossaryTerms');
    const glossaryEntries = GlossaryTerms.normalizeEntries([...glossary].map(([term, translation]) => ({ term, translation })));
    const glossaryId = GlossaryTerms.glossaryFingerprint(glossaryEntries.map(({ term, translation }) => ({ term, translation })));
    const memoryScope = text => (glossaryId && GlossaryTerms.applyGlossaryTerms(String(text || ''), glossaryEntries).hits.length)
      ? { scope: 'game', gameId: gameIdentity + '#glossary:' + glossaryId, exclusiveGameScope: true }
      : {};
    // Audit 2026-12-06: whether the memory reached the disk is part of the result.
    const memoryPersistence = { mode: translationMemory.hasSqlite ? 'DISK' : 'MEMORY_ONLY',
      storedEntries: 0, failedEntries: 0, lastError: null };
    const persistMemory = entries => {
      if (!entries.length) return;
      const scoped = entries.map(entry => ({ ...entry, options: { ...entry.options, ...memoryScope(entry.source) } }));
      try {
        translationMemory.storeMany(scoped);
        memoryPersistence.storedEntries += scoped.length;
        if (!translationMemory.hasSqlite) memoryPersistence.mode = 'MEMORY_ONLY';
      } catch (error) {
        memoryPersistence.failedEntries += scoped.length;
        memoryPersistence.lastError = error.message;
        memoryPersistence.mode = 'FAILED';
        if (global.log) global.log('warn', '[Pipeline] Translation memory was not saved to disk: ' + error.message
          + '. The translations of this run are kept for this run only.');
      }
    };

    let cacheHits = 0;
    // Ids served from the cache: a later cut (QA, coverage) of one of them must
    // also leave cacheHits, or translatedNow = size - cacheHits goes negative.
    const cacheHitIds = new Set();
    const dropTranslation = id => { if (translations.delete(id) && cacheHitIds.delete(id)) cacheHits--; };
    let glossaryHits = 0;
    const pendingTexts = [];

    // Carrega cache local do jogo (trans_cache.json) se existir
    let localGameCache = null;
    const candidatePaths = [
      path.join(targetDir, "trans_cache.json"),
      path.join(gameDir, "trans_cache.json")
    ];
    for (const cp of candidatePaths) {
      if (fs.existsSync(cp)) {
        try {
          const rawData = JSON.parse(fs.readFileSync(cp, "utf8"));
          if (rawData && rawData.translations &&
              String(rawData.langSource || rawData.sl || '').replace(/_/g, '-').toLowerCase() === String(sl).replace(/_/g, '-').toLowerCase() &&
              String(rawData.langTarget || rawData.tl || '').replace(/_/g, '-').toLowerCase() === String(tl).replace(/_/g, '-').toLowerCase()) {
            localGameCache = rawData.translations;
            break;
          } else if (options.allowLegacyCache === true && rawData && typeof rawData === "object") {
            localGameCache = rawData;
            break;
          }
        } catch (e) {}
      }
    }

    const { loadCommonTranslations, getCommonTranslation } = require('../services/cache');
    const commonTrans = loadCommonTranslations();

    function getSafeCacheEntry(cacheObj, key) {
      if (!cacheObj || !key || typeof key !== 'string') return null;
      if (Object.prototype.hasOwnProperty.call(cacheObj, key)) {
        const val = cacheObj[key];
        if (typeof val === 'string' && val.trim().length > 0) return val;
      }
      return null;
    }

    // Lines the user corrected win over every other source. With
    // reuseReview (applying corrections) the other lines come from the last
    // translation and no translation service is asked.
    const LineReview = require('./quality/lineReview');
    let corrections = new Map(), kept = new Set(), previousLines = null;
    let carried = null, carriedCount = 0;
    try {
      if (options.carryFromId) {
        carried = LineReview.carrySource(options.carryFromId, tl);
        LineReview.carryChanges(options.carryFromId, gameIdentity, tl);
      }
      corrections = LineReview.loadCorrections(gameIdentity, tl);
      kept = LineReview.loadKept(gameIdentity, tl);
    }
    catch (error) { global.log?.('warn', '[Pipeline] Correções do usuário não lidas: ' + error.message); }
    if (options.reuseReview === true) {
      previousLines = LineReview.previousLines(gameIdentity, tl);
      if (!previousLines) return { success: false, status: 'NO_REVIEW', appliedCount: 0, totalStrings: texts.length,
        error: 'There is no saved list of lines for this game and language. Translate the game first.' };
      options = { ...options, allowNetworkFallback: false, allowProviderFallback: false };
    }

    const cacheRejected = { count: 0, reasons: new Map() };
    // Consulta Cache Local e Translation Memory 2.0
    for (let i = 0; i < texts.length; i++) {
      const t = texts[i];
      // The user chose the original line: nothing may translate it.
      if (kept.has(t.clean || t.original)) { t.keepOriginal = true; pendingTexts.push(t); continue; }
      const corrected = corrections.get(t.clean || t.original);
      const earlier = previousLines?.get(t.id);
      const userLine = corrected || (earlier?.source === (t.clean || t.original) ? earlier.translated : null);
      const fromOldVersion = userLine ? null : carried?.(t);
      const glossaryMatch = userLine || fromOldVersion ? null : glossary.get((t.clean || t.original || '').trim()) ||
        require('../translation/uiTerms').lookup(t.clean || t.original, tl) || require('../translation/uiTerms').remaining(t, texts, tl);
      let cached = userLine || fromOldVersion || glossaryMatch || t.appliedTranslation || null;
      if (!cached && localGameCache) {
        let k1 = null;
        let k2 = null;
        if (t.keys) {
          k1 = t.file + ":" + t.keys.join(".") + ":" + (t.original || t.clean);
          k2 = t.file + ":" + t.keys.join("._original.") + ":" + (t.original || t.clean);
        } else if (t.raw) {
          k1 = t.file + ":" + t.raw + ":" + (t.original || t.clean);
        }
        cached = getSafeCacheEntry(localGameCache, k1) ||
                 getSafeCacheEntry(localGameCache, k2) ||
                 getSafeCacheEntry(localGameCache, t.clean) ||
                 getSafeCacheEntry(localGameCache, t.original);
      }

      if (!cached) {
        cached = translationMemory.lookup(t.clean, {
          engine: detection.engine,
          gameId: gameIdentity,
          langSource: sl, langTarget: tl,
          ...memoryScope(t.clean)
        });
      }

      if (!cached) {
        const cTr = getCommonTranslation(t.clean, sl, tl, commonTrans) ||
                    getCommonTranslation(t.original, sl, tl, commonTrans);
        if (typeof cTr === 'string' && cTr.trim().length > 0) {
          cached = cTr;
        }
      }

      cached = TranslationQuality.normalize(t.clean, cached, tl);
      const hasEntry = typeof cached === 'string' && cached.trim().length > 0;
      const unchanged = hasEntry && (cached.trim() === t.clean.trim() || cached.trim() === (t.original || '').trim());
      const inspection = hasEntry && !unchanged ? TranslationQuality.inspect(t.clean, cached, tl) : null;
      const qaFailed = inspection && inspection.valid &&
        QAEngine.validate(t.original || t.clean, cached, {expectedTokens:t.tokens}).qaStatus === 'fail';
      const isActuallyTranslated = Boolean(inspection && inspection.valid && !qaFailed);
      // Audit 2026-12-06: a saved translation that fails the checks makes the
      // text "new" again on every run, so it is retranslated every time. The
      // log says how many and why instead of counting them as plain new texts.
      if (hasEntry && !isActuallyTranslated) {
        const reasons = unchanged ? ['SAME_AS_SOURCE'] : qaFailed ? ['QA_FAIL'] : inspection.issues;
        cacheRejected.count++;
        for (const reason of reasons) cacheRejected.reasons.set(reason, (cacheRejected.reasons.get(reason) || 0) + 1);
      }
      if (isActuallyTranslated) {
        translations.set(t.id, cached);
        cacheHits++;
        cacheHitIds.add(t.id);
        if (glossaryMatch) glossaryHits++;
        if (fromOldVersion) carriedCount++;
      } else {
        pendingTexts.push(t);
      }

      if (i > 0 && (i % 20000 === 0 || i === texts.length - 1)) {
        const percent = Math.min(50, Math.round((i / texts.length) * 50));
        if (global.log) global.log('info', `Progresso: ${percent}% - Verificando cache (${cacheHits}/${texts.length})...`);
      }
    }

    // Audit 2026-12-06: texts with nothing to translate (punctuation, symbols,
    // numbers, only game codes) and prose already in the target language are
    // not sent to any service. Papago answered the first kind with HTTP 400
    // and every service returned both unchanged, run after run. The coverage
    // audit dismisses them with the same reasons, so they are not pending.
    {
      const CoverageGuarantor = require('./quality/coverageGuarantor');
      const screen = new CoverageGuarantor({ engine: detection.engine });
      const skipped = new Map();
      for (let i = pendingTexts.length - 1; i >= 0; i--) {
        const reason = screen.exclusionReason(pendingTexts[i], tl);
        if (!reason) continue;
        skipped.set(reason, (skipped.get(reason) || 0) + 1);
        pendingTexts.splice(i, 1);
      }
      if (skipped.size && global.log) {
        const total = [...skipped.values()].reduce((a, b) => a + b, 0);
        global.log('info', `[Pipeline] ${total} textos não vão aos tradutores: nada a traduzir ou já estão no idioma de destino (${[...skipped].map(([reason, n]) => reason + ' ' + n).join(', ')}).`);
      }
    }
    // Audit 2026-12-14: lines that differ only in a number reuse one
    // translation (see numberTemplate.js): first from translations already
    // known, then one line per template goes to the services and fills the rest.
    const NumberTemplate = require('./quality/numberTemplate');
    const numberTemplates = new Map();
    const templateFollowers = [];
    const fillFromTemplate = t => {
      const filled = NumberTemplate.fill(numberTemplates, t.clean);
      if (!filled) return null;
      const tr = TranslationQuality.normalize(t.clean, filled, tl);
      return TranslationQuality.inspect(t.clean, tr, tl).valid ? tr : null;
    };
    {
      for (const t of texts) if (translations.has(t.id)) NumberTemplate.learn(numberTemplates, t.clean, translations.get(t.id));
      let reused = 0;
      const representative = new Map();
      for (let i = 0; i < pendingTexts.length; i++) {
        const t = pendingTexts[i];
        const tr = fillFromTemplate(t);
        if (tr) { translations.set(t.id, tr); reused++; pendingTexts.splice(i--, 1); continue; }
        const shape = NumberTemplate.templateOf(t.clean);
        if (options.provider === 'mock' || options.mockTranslations === true) continue;
        if (!shape || new Set(shape.numbers).size !== shape.numbers.length || shape.numbers.some(v => /^[+-]?[01]$/.test(v))) continue;
        if (!representative.has(shape.key)) { representative.set(shape.key, t.id); continue; }
        templateFollowers.push(t);
        pendingTexts.splice(i--, 1);
      }
      if ((reused || templateFollowers.length) && global.log) {
        global.log('info', `[Pipeline] Números ou pontuação final trocados: ${reused} textos reaproveitam traduções conhecidas e ${templateFollowers.length} esperam a tradução de uma frase igual com outro número.`);
      }
    }
    if (previousLines) { pendingTexts.length = 0; templateFollowers.length = 0; }
    if (global.log) global.log('info', '[Pipeline] Cache Hit: ' + cacheHits + ' textos. Traduzindo ' + pendingTexts.length + ' inéditos...');
    if (cacheRejected.count && global.log) {
      global.log('warn', `[Pipeline] ${cacheRejected.count} dos ${pendingTexts.length} textos a traduzir já tinham tradução salva, recusada pela checagem (${[...cacheRejected.reasons].map(([reason, n]) => reason + ' ' + n).join(', ')}); eles são traduzidos de novo.`);
    }
    options.onProgress?.('translating', cacheHits, texts.length);

    const accounting = new TranslationAccounting(texts.length);
    for (const t of texts) {
      if (translations.has(t.id)) {
        accounting.registerCached(t.id, true);
      }
    }

    let isRateLimitedEncountered = false;
    let providerFallbackAttempted = false;
    const providerRetryExclusions = new Set();
    const deferredTried = new Map();
    const deferredEchoes = new Map();
    // Audit 2026-12-14: why each text stayed pending, for the report.
    const firstRejections = new Map();
    let echoKept = 0;

    if (pendingTexts.length > 0) {
      if (options.provider === 'mock' || options.mockTranslations === true) {
        for (const pt of pendingTexts) {
          translations.set(pt.id, "[PT] " + pt.clean);
          accounting.registerTranslated(pt.id, true);
        }
      } else {
        const translator = require('../translation/translator');
        const providerGlossary = [...glossary].map(([term, translation]) => ({ term, translation }));

        const activeEngine = options.engine || options.provider || 'multi';
        const allowProviderFallback = options.allowProviderFallback === true || activeEngine === 'multi';

        // Names first, then the rest with their translations as glossary terms
        // (see nameGlossary.js); options.autoNameGlossary === false turns it off.
        let namedFirst = null;
        let batchTexts = pendingTexts;
        if (options.autoNameGlossary !== false) {
          const NameGlossary = require('../translation/nameGlossary');
          const names = NameGlossary.candidates(pendingTexts, providerGlossary);
          if (names.length) {
            namedFirst = await translator.translateBatch(names, sl, tl, activeEngine, providerGlossary, null,
              { ...options, allowProviderFallback });
            const auto = NameGlossary.entries(names, namedFirst);
            providerGlossary.push(...auto);
            const done = new Set(auto.length ? names.filter(row => namedFirst.get?.(row.id)).map(row => row.id) : []);
            batchTexts = pendingTexts.filter(row => !done.has(row.id));
            for (const id of [...(namedFirst.keys?.() || [])]) if (!done.has(id)) namedFirst.delete(id);
            global.log?.('info', `[Pipeline] Glossário automático: ${auto.length} nomes traduzidos primeiro e usados no resto do jogo.`);
          }
        }

        const newTranslations = await translator.translateBatch(
          batchTexts,
          sl,
          tl,
          activeEngine,
          providerGlossary,
          (chunk) => {
            if (chunk && chunk.length > 0) {
              const memoryEntries = [];
              for (const item of chunk) {
                const [clean, translated] = Array.isArray(item) ? item : [item.clean, item.translated];
                if (typeof clean === 'string' && typeof translated === 'string' && clean.trim() !== translated.trim() &&
                    QAEngine.validate(clean, translated).qaStatus !== 'fail') {
                  memoryEntries.push({ source: clean, translated, options: {
                    engine: detection.engine,
                    gameId: gameIdentity,
                    langSource: sl, langTarget: tl,
                    filePath: item.file
                  } });
                }
              }
              persistMemory(memoryEntries);
            }
          },
          { ...options, allowProviderFallback }
        );

        if (namedFirst) for (const [id, value] of namedFirst) if (!newTranslations.has(id)) newTranslations.set(id, value);
        providerFallbackAttempted = newTranslations.fallbackAttempted === true;
        for (const id of newTranslations.unchangedIds || []) providerRetryExclusions.add(id);
        // A provider error is also an attempt. The coverage audit must not
        // immediately resend the same failing input in this job.
        for (const id of newTranslations.attemptedIds || []) providerRetryExclusions.add(id);
        // Every service gave these back unchanged and they are not prose: keep them as they are.
        for (const id of newTranslations.echoedIds || []) {
          const row = textsById.get(id);
          if (row && !translations.has(id) && require('./quality/scriptDetector').keepsWhenEchoed(row.clean || row.original)) {
            translations.set(id, row.clean || row.original);
            accounting.registerTranslated(id, true);
            echoKept++;
          }
        }
        if (echoKept) global.log && global.log('info', `[Pipeline] ${echoKept} textos que todos os serviços devolveram iguais e não são frases (interjeições, nomes) ficam como estão.`);
        // Deferred texts (tail cut) go to the second pass, to the services that did not try them yet.
        for (const id of newTranslations.deferredIds || []) {
          providerRetryExclusions.delete(id);
          deferredTried.set(id, newTranslations.deferredTried?.get(id) || []);
          if (newTranslations.deferredEchoes?.get(id)) deferredEchoes.set(id, newTranslations.deferredEchoes.get(id));
        }
        const rejected = [];
        for (const [index, item] of (newTranslations.rejectedTranslations || []).entries()) {
          if (item && item.id != null && (item.issues || []).length) firstRejections.set(item.id, item.issues);
          const row = textsById.get(item.id);
          if (row && index < 8 && !newTranslations.rateLimited) {
            try {
              const retry = item.issues?.includes('MISSING_PROTECTED_TOKEN')
                ? await require('../translation/protectedTextRetry').retryProtectedText(row,
                    parts => translator.translateBatch(parts, sl, tl, activeEngine, providerGlossary, null,
                      { ...options, allowProviderFallback }))
                : await translator.translateBatch([row], sl, tl, activeEngine, providerGlossary, null,
                    { ...options, allowProviderFallback });
              if (!retry) { rejected.push(item); continue; }
              if (retry.rateLimited) newTranslations.rateLimited = true;
              const value = retry.translated || retry.get?.(item.id);
              if (typeof value === 'string' && value.trim() && value.trim() !== row.clean.trim()
                  && TranslationQuality.inspect(row.clean, value, tl).valid) {
                newTranslations.set(item.id, value);
                continue;
              }
            } catch (error) {
              if (error.code === 'TRANSLATION_CANCELLED') throw error;
              global.log?.('warn', `Isolated translation retry failed: ${error.message}`);
            }
          }
          rejected.push(item);
        }
        if (rejected.length) {
          const issues = [...new Set(rejected.flatMap(item => item.issues || []))];
          const message = `Quality checks rejected ${rejected.length} of ${pendingTexts.length} provider responses${issues.length ? ' (' + issues.join(', ') + ')' : ''}.`;
          // Audit 2026-12-09: with explicit partial consent every rejected
          // response stays pending in the source language (it is deleted
          // below, never written), so 39 MISSING_SENTENCE lines no longer
          // throw away 3984 approved ones. Without consent the strict check
          // before apply still refuses any pending text.
          const canLeavePending = options.allowPartial === true || rejected.every(item => item.issues?.length &&
            item.issues.every(issue => issue.startsWith('REPEATED_') || issue === 'MISSING_PROTECTED_TOKEN'));
          for (const item of rejected) {
            newTranslations.delete(item.id);
            providerRetryExclusions.add(item.id);
          }
          if (!canLeavePending || (!newTranslations.size && !translations.size)) {
            return { success:false, status:'FAILED_QA', error: message + ' No game files were modified.',
              details:rejected, appliedCount:0, pending:rejected.length };
          }
          global.log?.('warn', message + ' Rejected entries remain pending.');
        }
        const memoryEntries = [];
        for (const [id, tr] of newTranslations) {
          const origObj = textsById.get(id);
          const isRealTranslation = tr && typeof tr === 'string' && tr.trim().length > 0 &&
            (origObj && tr.trim() !== origObj.clean.trim());
          if (isRealTranslation) {
            translations.set(id, tr);
            accounting.registerTranslated(id, true);
            if (origObj && tr.trim() !== origObj.clean.trim()) {
              memoryEntries.push({ source: origObj.clean, translated: tr, options: {
                engine: detection.engine,
                gameId: gameIdentity,
                langSource: sl, langTarget: tl,
                filePath: origObj.file
              } });
            }
          }
        }
        persistMemory(memoryEntries);

        // Lines that waited for a line of the same template with another number.
        if (templateFollowers.length) {
          for (const t of texts) if (translations.has(t.id)) NumberTemplate.learn(numberTemplates, t.clean, translations.get(t.id));
          let filledCount = 0;
          for (const t of templateFollowers) {
            const tr = fillFromTemplate(t);
            if (!tr) continue;
            translations.set(t.id, tr);
            accounting.registerTranslated(t.id, true);
            filledCount++;
          }
          if (global.log) global.log('info', `[Pipeline] Números ou pontuação final trocados: ${filledCount} de ${templateFollowers.length} textos preenchidos pela tradução de uma frase igual; o resto vai para a segunda passagem.`);
        }

        // Se o lote inicial foi interrompido por Rate Limit, tenta fallback automático (ex: Papago)
        if (newTranslations && newTranslations.rateLimited) {
          isRateLimitedEncountered = true;
          const breaker = GlobalCircuitBreaker.getInstance();
          const health = breaker.getProviderHealth('google:gtx');
          let remainingPending = pendingTexts.filter(pt => !translations.has(pt.id));

          if (global.log) {
            global.log('warn', `Google GTX está temporariamente limitado.`);
            if (allowProviderFallback && !newTranslations.fallbackAttempted) global.log('info', `Ativando fallback automático para Papago (${remainingPending.length} textos pendentes)...`);
          }

          try {
            if (!allowProviderFallback) throw new Error('Provider fallback is disabled for the selected provider.');
            if (!newTranslations.fallbackAttempted) providerFallbackAttempted = true;
            const fallbackTranslations = newTranslations.fallbackAttempted ? new Map() : await translator.translateBatch(
              remainingPending,
              sl,
              tl,
              'papago',
              providerGlossary
            );

            if (fallbackTranslations && fallbackTranslations.size > 0) {
              const fallbackMemoryEntries = [];
              for (const [id, tr] of fallbackTranslations) {
                const origObj = textsById.get(id);
                const isRealTranslation = tr && typeof tr === 'string' && tr.trim().length > 0 &&
                  (origObj && tr.trim() !== origObj.clean.trim());
                if (isRealTranslation) {
                  translations.set(id, tr);
                  accounting.registerTranslated(id, true);
                  if (origObj && tr.trim() !== origObj.clean.trim()) {
                    fallbackMemoryEntries.push({ source: origObj.clean, translated: tr, options: {
                      engine: detection.engine,
                      gameId: gameIdentity,
                      langSource: sl, langTarget: tl,
                      filePath: origObj.file
                    } });
                  }
                }
              }
              persistMemory(fallbackMemoryEntries);
              remainingPending = pendingTexts.filter(pt => !translations.has(pt.id));
              if (remainingPending.length === 0) {
                isRateLimitedEncountered = false; // Recuperação completa!
                if (global.log) {
                  global.log('success', `[SmartSwitch] Fallback Papago concluiu com sucesso a tradução dos textos pendentes!`);
                }
              }
            }
          } catch (e) {
            if (global.log) global.log('warn', `[SmartSwitch] Falha no fallback Papago: ${e.message}`);
          }

          // Salva estado do job para retomada futura sem perda de dados
          const jobId = `${path.basename(targetDir)}_${Date.now()}`;
          JobPersistence.saveJob({
            jobId,
            gameId: gameIdentity,
            langSource: sl, langTarget: tl,
            engine: detection.engine,
            targetLang: tl,
            provider: options.engine || options.provider || 'multi',
      allowProviderFallback: options.allowProviderFallback === true,
      allowNetworkFallback: options.allowNetworkFallback !== false && !isRateLimitedEncountered,
            pendingTexts: remainingPending,
            completedTexts: Array.from(translations.entries()),
            cachedTexts: cacheHits,
            cooldownUntil: health.cooldownUntil
          });

          // Modo Normal (padrão): Aplicação parcial é terminantemente proibida quando a tradução foi interrompida com pendências
          if (options.allowPartial !== true && remainingPending.length > 0) {
            const TranslationCertificate = require('./quality/translationCertificate');
            // FASE 4 / PASSO 29 — Este segundo ponto de emissão tinha o mesmo
            // defeito de universo do primeiro: `totalDetected: texts.length`
            // e `translatable: texts.length`. Aqui ele era menos visível
            // porque o status já era de falha, mas a contagem de pendência
            // exibida ao usuário era calculada sobre um universo inventado.
            const universeRL = buildUniverse({
              extractResult, texts, options,
            });
            const certificate = TranslationCertificate.issue({
              engine: detection.engine,
              game: path.basename(targetDir),
              gameKey: path.basename(targetDir),
              totalDetected: universeRL.totalDetected,
              translatable: universeRL.translatable,
              universeComplete: universeRL.complete,
              universeUnknown: universeRL.unknown,
              universeSource: universeRL.source,
              unseenCount: universeRL.unseenCount,
              cacheHits,
              translatedNow: translations.size - cacheHits,
              pendingCount: remainingPending.length,
              coveredTexts: translations.size,
              appliedCount: 0,
              isRateLimited: true,
              providerStatus: providerStopStatus(activeEngine),
              providerResumeAt: providerStopDetails(activeEngine).resumeAt,
              fallbackStatus: providerFallbackAttempted ? 'FAILED' : 'NONE',
              isCriticallyDeficient: true,
              qaErrorsCount: 0
            });

            if (global.log) {
              global.log('warn', `[Pipeline] Aplicação cancelada: Modo Normal proíbe aplicação parcial com ${remainingPending.length} textos pendentes (Rate Limit ativo).`);
            }

            return {
              success: false,
              status: certificate.finalStatus,
              error: certificate.reason,
              message: certificate.reason,
              certificate,
              engine: detection.engine,
              engineVersion: detection.engineVersion,
              totalStrings: texts.length,
              pending: remainingPending.length,
              appliedCount: 0
            };
          }

          if (global.log) {
            global.log('warn', `[Pipeline] Modo Parcial Ativo: prosseguindo com a aplicação de ${translations.size} textos traduzidos/em cache...`);
          }
        }
      }
    }

    // Camada de Cobertura Garantida e Segunda Passagem Automática (Passos 9 e 10)
    const CoverageGuarantor = require('./quality/coverageGuarantor');
    const guarantor = new CoverageGuarantor({ engine: detection.engine });
    let coverageReport = await guarantor.auditAndRecover(texts, translations, {
      skipProviderIds: providerRetryExclusions,
      deferredTried,
      deferredEchoes,
      engine: detection.engine,
      gameId: gameIdentity,
      langSource: sl, langTarget: tl,
      sl,
      tl,
      provider: options.engine || options.provider || 'multi',
      allowProviderFallback: options.allowProviderFallback === true,
      allowNetworkFallback: options.allowNetworkFallback !== false && !isRateLimitedEncountered
    });

    // Validação com QAEngine (restaura tokens antes do QA para validar strings finais)
    let qaErrorsCount = 0;
    let qaWarningsCount = 0;
    const structuralFailures = [];
    const qualityFailures = [];
    for (const t of texts) {
      let tr = translations.get(t.id);
      if (tr) {
        if (t.tokens && t.tokens.length > 0 && adapter && adapter.codeProtector) {
          const restored = adapter.codeProtector.restore(tr, t.tokens);
          tr = restored.restoredText;
          translations.set(t.id, tr);
        }
        const original = t.original || t.clean;
        tr = TranslationQuality.normalize(original, tr, tl);
        translations.set(t.id, tr);
        const quality = TranslationQuality.inspect(original, tr, tl);
        if (!quality.valid) qualityFailures.push({ id:t.id, issues:quality.issues });
        const qaRes = QAEngine.validate(t.original || t.clean, tr, { expectedTokens: t.tokens });
        if (qaRes.qaStatus === 'fail') {
          qaErrorsCount++;
          structuralFailures.push({ id: t.id, file: t.file, issues: qaRes.qaErrors });
        }
        else {
          if (qaRes.qaStatus === 'warn') qaWarningsCount++;
          // Audit 2026-12-20: what the adapter would refuse to write stays
          // pending here; one such line used to fail the whole application.
          const refused = adapter?.refusedTranslation?.(t, tr) || [];
          if (refused.length) {
            qaErrorsCount++;
            structuralFailures.push({ id: t.id, file: t.file, issues: refused });
          }
        }
      }
    }

    // Audit 2026-12-14: speaker names in message name boxes ("\n<Name>"),
    // translated once each and put into every line (nameBoxNames.js).
    try {
      const NameBox = require('../translation/nameBoxNames');
      const names = NameBox.collect(texts);
      if (names.size) {
        const nameMap = NameBox.known(names, texts, translations, [...glossary]);
        const missing = [...names.keys()].filter(name => !nameMap.has(name));
        const rows = [];
        for (const name of missing) {
          const remembered = translationMemory.lookup(name, { engine: detection.engine, gameId: gameIdentity, langSource: sl, langTarget: tl });
          if (NameBox.acceptable(name, remembered) && TranslationQuality.inspect(name, remembered, tl).valid) nameMap.set(name, remembered.trim());
          else rows.push({ id: 'namebox:' + rows.length, clean: name, original: name, category: 'namebox.name' });
        }
        if (rows.length && !previousLines) {
          let got = new Map();
          if (options.provider === 'mock' || options.mockTranslations === true) {
            for (const row of rows) got.set(row.id, '[PT] ' + row.clean);
          } else {
            if (sl === 'auto') require('./quality/scriptDetector').assignSourceLanguages(rows);
            const engineName = options.engine || options.provider || 'multi';
            got = await require('../translation/translator').translateBatch(rows, sl, tl, engineName,
              [...glossary].map(([term, translation]) => ({ term, translation })), null,
              { ...options, allowProviderFallback: options.allowProviderFallback === true || engineName === 'multi' }) || new Map();
          }
          const learned = [];
          for (const row of rows) {
            const value = got.get?.(row.id);
            if (!NameBox.acceptable(row.clean, value) || !TranslationQuality.inspect(row.clean, value, tl).valid) continue;
            nameMap.set(row.clean, value.trim());
            learned.push({ source: row.clean, translated: value.trim(), options: { engine: detection.engine, gameId: gameIdentity, langSource: sl, langTarget: tl } });
          }
          persistMemory(learned);
        }
        const boxes = NameBox.substitute(texts, translations, nameMap);
        if (global.log) global.log('info', `[Pipeline] Caixa de nome: ${nameMap.size}/${names.size} nomes traduzidos, ${boxes} falas atualizadas.`);
      }
    } catch (error) {
      if (global.log) global.log('warn', '[Pipeline] Caixa de nome: nomes mantidos no original (' + error.message + ').');
    }

    // Audit 2026-12-06: the count alone hid what failed. The reasons are
    // grouped without the texts (a QA message may quote a game code, never
    // the sentence).
    const qaReasons = new Map();
    const qaReason = message => {
      const text = String(message);
      const quality = /^Translation quality rejected: (\S+)/.exec(text);
      return quality ? quality[1] : text.split(/[:'(]/)[0].trim();
    };
    for (const failure of structuralFailures) {
      for (const reason of new Set((failure.issues || []).map(qaReason))) qaReasons.set(reason, (qaReasons.get(reason) || 0) + 1);
    }
    for (const failure of qualityFailures) {
      for (const issue of failure.issues || []) qaReasons.set(issue, (qaReasons.get(issue) || 0) + 1);
    }
    const qaDetail = qaReasons.size ? ' Motivos: ' + [...qaReasons].map(([reason, n]) => `${reason} ${n}`).join(', ') + '.' : '';
    if (global.log) global.log(qaReasons.size ? 'warn' : 'info', '[Pipeline QA] Status: ' + qaErrorsCount + ' erros, ' + qaWarningsCount + ' alertas.' + qaDetail);

    const rejectedIds = new Set([...qualityFailures, ...structuralFailures].map(item => item.id));
    for (const id of rejectedIds) dropTranslation(id);
    if (rejectedIds.size && translations.size) {
      if (global.log) global.log('warn', `[Pipeline QA] ${rejectedIds.size} invalid responses excluded; original text will be preserved for these entries.`);
      const audited = await guarantor.auditAndRecover(texts, translations,
        {sl, tl, auditOnly:true, allowNetworkFallback:false});
      coverageReport = {...coverageReport, ...audited,
        fallbackAttempted:coverageReport.fallbackAttempted,
        fallbackSucceeded:coverageReport.fallbackSucceeded,
        qaRejected: [...structuralFailures, ...qualityFailures]};
      qaWarningsCount += rejectedIds.size;
      qaErrorsCount = 0; // The map sent to the adapter contains only passing entries.
    }

    if (qualityFailures.length && !translations.size) {
      return { success:false, status:'FAILED_QA', error:'Translation failed linguistic or model output validation.',
        details:qualityFailures, appliedCount:0, pending:qualityFailures.length };
    }

    if (qaErrorsCount > 0) {
      return { success:false, status:'FAILED_QA', error:'Translation failed structural quality checks. No game files were modified.',
        qaErrorsCount, details: structuralFailures, appliedCount:0 };
    }

    // Audit 2026-12-09: a response the coverage audit counts as untranslated
    // (still in the source script, e.g. a kana fragment left behind) is
    // pending, so it is not written either; writing it made appliedCount
    // exceed coveredTexts and the certificate refused the whole job.
    const notTranslated = (coverageReport.uncoveredIds || []).filter(id => translations.has(id));
    for (const id of notTranslated) dropTranslation(id);
    if (notTranslated.length && global.log) global.log('warn', `[Pipeline] ${notTranslated.length} resposta(s) ainda no idioma de origem ficam pendentes; o texto original é mantido.`);

    const remainingBeforeApply = coverageReport.remainingUncovered || 0;
    if (options.allowPartial !== true && remainingBeforeApply > 0) {
      return {
        success: false,
        status: 'INCOMPLETE',
        error: `Translation has ${remainingBeforeApply} pending texts. No game files were modified; partial application is disabled.`,
        appliedCount: 0,
        partialAvailable: translations.size > 0,
        pending: remainingBeforeApply,
        totalStrings: texts.length,
      };
    }

    // Partial application with nothing approved: there is nothing to write.
    // Calling the writer here only produced "application not verified" and
    // hid the real cause (the provider failed).
    if (translations.size === 0 && remainingBeforeApply > 0) {
      const stopDetails = isRateLimitedEncountered ? providerStopDetails(options.engine || options.provider) : null;
      const stop = stopDetails ? stopDetails.status : null;
      const cause = stop ? require('./quality/translationCertificate').providerStopLabel(stop)
        : 'Nenhuma tradução válida foi obtida do provedor';
      return {
        success: false,
        status: stop ? 'INCOMPLETE_RATE_LIMITED' : 'INCOMPLETE',
        error: `${cause}: ${remainingBeforeApply} textos pendentes. Nenhum arquivo do jogo foi modificado.`
          + (stopDetails && stopDetails.resumeAt ? ` Retome a partir de ${stopDetails.resumeAt}.` : ''),
        providerStatus: stop,
        providerResumeAt: stopDetails ? stopDetails.resumeAt : null,
        appliedCount: 0,
        partialAvailable: false,
        pending: remainingBeforeApply,
        totalStrings: texts.length,
      };
    }

    if (isCancelled()) return cancellation;

    // Correction rules (regex) on every translation, before the game is written; see fixRules.js.
    try {
      const FixRules = require('../translation/fixRules');
      const fixRules = FixRules.load(global.DATA_DIR || path.resolve(__dirname, '../../data'), targetDir, options.fixRulesPath);
      const fixed = FixRules.applyAll(translations, fixRules);
      if (fixed) global.log?.('info', `[Pipeline] Regras de correção: ${fixed} traduções ajustadas por ${fixRules.length} regras.`);
    } catch (error) {
      global.log?.('warn', '[Pipeline] Regras de correção não aplicadas: ' + error.message);
    }

    // Copies of the game's saves before it changes (saveBackup.js); never stops the job.
    if (options.skipBackup !== true && options.saveBackup !== false) {
      try {
        const saved = require('./backup/saveBackup').backup(targetDir, global.DATA_DIR || path.resolve(__dirname, '../../data'));
        if (saved.copied) global.log?.('info', `[Pipeline] ${saved.copied} arquivos de save copiados para ${saved.dir}.`);
      } catch (error) {
        global.log?.('warn', '[Pipeline] Saves não copiados: ' + error.message);
      }
    }

    // Validação estrutural do Adapter
    let valResult;
    try {
      valResult = await adapter.validate(targetDir, texts, translations);
    } catch (valErr) {
      if (global.log) global.log('error', '[Pipeline] Exceção durante validação do adapter: ' + (valErr.stack || valErr.message));
      return { success: false, error: 'Exceção na validação: ' + valErr.message, stack: valErr.stack };
    }

    if (!valResult || !valResult.valid) {
      const errList = valResult && valResult.errors ? valResult.errors.map(e => (typeof e === 'string' ? e : [e?.id, e?.error].filter(Boolean).join(': '))) : ['Validação do adapter retornou inválido sem detalhes.'];
      if (global.log) global.log('error', '[Pipeline] Validação falhou: ' + errList.join('; '));
      return { success: false, error: 'Validação pré-aplicação falhou.', details: errList };
    }

    // =====================================================================
    // FASE 10 / D1 — O CAMINHO DO PRODUTO PASSOU A SER TRANSACIONAL
    // =====================================================================
    //
    // O comentario desta seção dizia "Aplicação Transacional" desde a FASE 6,
    // e a linha seguinte era `await adapter.apply(...)`. O comentário mentia,
    // que é a mesma classe de defeito que a FASE 9 acabou de remover em 26
    // lugares: um rótulo que descreve uma garantia que o código não tem.
    //
    // `applyTransaction` existia, tinha 18 asserts, e NÃO era o caminho do
    // produto. Pior: ela é fail-closed por projeto — sem `options.filesToBackup`
    // ela recusa escrever, porque não tem como saber o que copiar. Ligá-la
    // sem gate derrubaria toda tradução de todos os 17 adapters, nenhum dos
    // quais declara a lista de arquivos nem devolve `fileHashes`.
    //
    // Então a integração é CAPABILITY-GATED, e a cobertura é medida em teste
    // (`tests/unit/backup/pipelineTransaction.test.js`) para que a dívida restante
    // seja um número reportável, e não uma frase esquecida num relatório.
    //
    // O que muda para os adapters transacionais: backup verificado ANTES de
    // qualquer escrita, journal com estado final, e rollback passando pelo
    // mesmo caminho. O que NÃO muda para os demais: eles seguem no apply
    // direto, com o `verifyApplied` da FASE 2 — que já é verificação real
    // pós-apply, releendo o jogo do disco.
    finishStage('translateAndValidate');
    if (adapter.transactional === true && typeof adapter.planApply === 'function') {
      try {
        const filesToBackup = await adapter.planApply(targetDir, texts, translations, options);
        if (!Array.isArray(filesToBackup)) throw new Error('Invalid adapter apply plan.');
        // An empty plan keeps the direct apply, so the options stay as given.
        if (filesToBackup.length) options = { ...options, filesToBackup, sessionId: options.sessionId || crypto.randomUUID() };
      } catch (error) {
        return { success: false, status: 'FAILED_APPLY_PLAN', appliedCount: 0, error: error.message };
      }
    }
    if (isCancelled()) return cancellation;
    options.onProgress?.('applying', 0, 0);
    let writeGuard = null;
    try {
    const podeUsarTransacao = !!(adapter && adapter.transactional === true
      && Array.isArray(options.filesToBackup) && options.filesToBackup.length > 0);

    let applyResult;
    let transactionInfo = null;

    if (podeUsarTransacao) {
      const { applyTransaction, STATUS: TX_STATUS } = require('./backup/applyTransaction');
      const tx = await applyTransaction({
        adapter,
        gameDir: targetDir,
        texts,
        translations,
        options,
      });
      transactionInfo = {
        used: true,
        status: tx.status,
        committed: tx.committed === true,
        journalId: tx.journalId || null,
        files: typeof tx.files === 'number' ? tx.files : null,
        durationMs: typeof tx.durationMs === 'number' ? tx.durationMs : null,
      };
      applyResult = {
        ...tx.adapterResult,
        success: tx.status === TX_STATUS.COMMITTED,
        error: tx.error || null,
        transaction: tx,
      };
      if (global.log) {
        global.log(
          tx.status === TX_STATUS.COMMITTED ? 'info' : 'warn',
          `[Pipeline] Transação ${tx.status} (journal ${tx.journalId || '-'}).`,
        );
      }
    } else {
      if (global.log) {
        global.log('info',
          '[Pipeline] Gravação protegida pela cópia da sessão: o diário é aberto '
          + 'antes da primeira escrita e a verificação pós-apply (applyVerifier) segue.');
      }
      if (!options.sessionId) options = { ...options, sessionId: crypto.randomUUID() };
      writeGuard = require('./backup/applyTransaction').openWriteGuard({
        gameDir: targetDir, engine: detection.engine, extraFiles: adapter.filesOutsideBackup?.() || [],
      });
      applyResult = await writeGuard.run(() => adapter.apply(targetDir, texts, translations, options));
      if (applyResult?.success) {
        const { used, journalId, files } = writeGuard.info();
        if (used) transactionInfo = { used, status: 'COMMITTED', committed: writeGuard.commit(), journalId, files, durationMs: null };
      }
    }
    finishStage('apply');

    if (!applyResult || !applyResult.success) {
        if (applyResult?.transaction) {
          const tx = applyResult.transaction;
          return { success: false, status: tx.status, clean: tx.clean === true,
            error: tx.error, rollback: tx.rollback, transactionInfo, appliedCount: 0 };
        }
        const failureList = Array.isArray(applyResult?.failedFiles) ? applyResult.failedFiles
          : Array.isArray(applyResult?.failures) ? applyResult.failures.map(item => ({ file: item.alvo, error: item.error })) : [];
        const errorDetail = (applyResult && applyResult.error)
          ? applyResult.error
          : (applyResult && applyResult.validation && applyResult.validation.errors && applyResult.validation.errors.length > 0
              ? applyResult.validation.errors.join('; ')
              : failureList.length
                ? 'Write failed for ' + failureList.map(item => item.file + ' (' + item.error + ')').join('; ')
                : 'Erro desconhecido na aplicação do adapter');
        if (global.log) global.log('warn', `[Pipeline] Falha na aplicação: ${errorDetail}. Executando rollback seguro...`);
        // FASE 2 / PASSO 23 — o resultado do rollback é verificado e declarado.
        // Antes o retorno era descartado: uma falha de aplicação com rollback
        // falho era indistinguível de uma falha de aplicação limpa.
        let rollbackInfo;
        try {
          const rb = await adapter.rollback(targetDir, options);
          rollbackInfo = (rb === true || (rb && rb.success === true))
            ? { attempted: true, ok: true, detail: (rb && rb.detail) || 'rollback confirmado' }
            : {
              attempted: true,
              ok: false,
              detail: (rb && (rb.error || rb.detail))
                || 'adapter não confirmou o rollback',
            };
        } catch (rbErr) {
          rollbackInfo = { attempted: true, ok: false, detail: `rollback lançou: ${rbErr.message}` };
        }
        // Not confirmed: the journal stays open and the next start tries again.
        if (rollbackInfo.ok) writeGuard?.undone();
        if (global.log) {
          global.log(
            rollbackInfo.ok ? 'warn' : 'error',
            `[Pipeline] Rollback ${rollbackInfo.ok ? 'CONCLUÍDO' : 'NÃO CONFIRMADO'}: ${rollbackInfo.detail}`,
          );
        }
        return {
          success: false,
          status: rollbackInfo.ok ? 'FAILED_ROLLED_BACK' : 'FAILED_APPLICATION',
          clean: rollbackInfo.ok,
          rollback: rollbackInfo,
          error: errorDetail,
          // Audit 2026-12-06 (A-13): what the failed apply had changed before
          // the rollback, and what it could not write.
          modifiedFiles: Array.isArray(applyResult?.modifiedFiles) ? applyResult.modifiedFiles : [],
          failedFiles: failureList,
          warning: rollbackInfo.ok
            ? null
            : 'ATENÇÃO: o rollback não foi confirmado. O jogo pode estar em estado parcial.',
          details: (applyResult && applyResult.validation && applyResult.validation.errors) || [errorDetail]
        };
      }

      options.onProgress?.('validating', 0, 0);
      const appliedCount = (applyResult.count !== undefined) ? applyResult.count : translations.size;

      // ------------------------------------------------------------------
      // FASE 2 / PASSO 22 — VERIFICAÇÃO PÓS-APLICAÇÃO EM DISCO
      //
      // `applyResult.count` é o que o adapter DISSE que fez. Antes disto o
      // certificado aceitava essa autoinformação como prova, e um adapter que
      // gravasse menos do que afirmava produzia sucesso integral.
      // Agora relemos o jogo do disco e comparamos. O que não estiver lá
      // conta como falha, e o certificado rebaixa sozinho.
      // ------------------------------------------------------------------
      let verificationReport = null;
      try {
        const { verifyApplied } = require('./backup/applyVerifier');
        // Audit 2026-12-15: an adapter that adjusts a translation while
        // writing it (Ren'Py: common strings, repaired variables) says what
        // it wrote; the check compares with that, not the provider's text.
        let expected = translations;
        if (applyResult?.writtenTranslations instanceof Map && applyResult.writtenTranslations.size) {
          expected = new Map(translations);
          for (const [id, value] of applyResult.writtenTranslations) if (expected.has(id)) expected.set(id, value);
        }
        verificationReport = await verifyApplied({
          adapter,
          targetDir,
          texts,
          translations: expected,
          options,
        });
        if (options.sessionId) {
          // For a later `verify`; without it the files' hashes are still compared.
          try {
            const Receipt = require('./backup/verificationReceipt');
            Receipt.save(options.sessionId, Receipt.build(texts, expected), { sl, tl });
          } catch (error) { global.log?.('warn', '[Pipeline] Recibo da conferência não gravado: ' + error.message); }
        }
        if (global.log) {
          global.log(
            verificationReport.verified ? 'info' : 'warn',
            `[Pipeline] Verificação em disco: ${verificationReport.present}`
            + `/${verificationReport.checked} presentes, `
            + `${verificationReport.missing} ausentes.`
            + (verificationReport.verified ? '' : ` Motivo: ${verificationReport.reason}`),
          );
        }
      } catch (verErr) {
        verificationReport = {
          verified: false,
          method: 'POST_APPLY_REEXTRACT',
          checked: 0,
          present: 0,
          missing: 0,
          reason: `verificação lançou exceção: ${verErr.message}`,
          evidenceHash: null,
        };
        if (global.log) {
          global.log('error', '[Pipeline] Falha na verificação pós-apply: ' + verErr.message);
        }
      }

      // Audit 2026-12-06: the memory receives each text as it was written to
      // the game. It held the provider's first answer, before marker repair
      // and second passes, so on Ah, Ghost 82 applied texts no longer matched
      // their memory entry and a re-run sent them to translation as new.
      const appliedEntries = [];
      for (const [id, written] of translations) {
        const source = textsById.get(id);
        if (!source || typeof written !== 'string' || !written.trim() || written.trim() === source.clean.trim()) continue;
        appliedEntries.push({ source: source.clean, translated: written, options: {
          engine: detection.engine, gameId: gameIdentity, langSource: sl, langTarget: tl, filePath: source.file } });
      }
      // A user's correction stays in this game's own list: in the memory it
      // would come back after being undone.
      persistMemory(appliedEntries.filter(entry => corrections.get(entry.source) !== entry.translated));
      // For the screen: what a paid AI would have charged for these lines.
      const aiCost = previousLines ? null : require('./quality/aiCostEstimate').estimate(appliedEntries);

      const unappliedDiffs = texts.filter(t => {
        const tr = translations.get(t.id);
        return tr && tr !== t.clean;
      });
      const pendingCount = texts.length - (coverageReport.finalCovered || translations.size);
      const pendingReasons = summarizePendingReasons(coverageReport, firstRejections, textsById);
      if (pendingReasons.total && global.log) {
        global.log('info', `[Pipeline] Pendentes por motivo: ${Object.entries(pendingReasons.byReason)
          .map(([reason, count]) => `${count} ${reason}`).join('; ')}.`);
      }
      // Audit 2026-12-21: the list the user reads and corrects in the app.
      try {
        const reasons = new Map(pendingReasons.items.map(item => [item.id, item.reason]));
        if (previousLines) for (const id of reasons.keys()) if (previousLines.get(id)?.reason) reasons.set(id, previousLines.get(id).reason);
        const waiting = new Set(reasons.keys());
        LineReview.saveReview(gameIdentity, { texts, translations, reasons, sl, tl,
          dismissed: new Set(texts.filter(text => !waiting.has(text.id)).map(text => text.id)) });
        LineReview.settle(gameIdentity, tl);
      } catch (error) { global.log?.('warn', '[Pipeline] Lista de linhas para revisão não gravada: ' + error.message); }
      finishStage('verify');
      const resourceStats = new Map();
      for (const text of texts) {
        const file = text.subPath || text.file || '(unknown resource)';
        const category = text.category || text.type || text.format || 'unclassified';
        const key = JSON.stringify([file, category]);
        if (!resourceStats.has(key)) resourceStats.set(key, { file, category, extracted: 0, staged: 0, nonDisplayable: 0 });
        const row = resourceStats.get(key);
        row.extracted++;
        if (translations.has(text.id)) row.staged++;
        else if (coverageReport.nonDisplayableIds?.has(text.id)) row.nonDisplayable++;
      }
      const resourceCoverage = [...resourceStats.values()];

      // FASE 2 — `alreadyUpToDate` sem a escotilha dos "15 diffs tolerados".
      // A condição antiga aceitava até max(15, 1%) de diferenças não
      // aplicadas e ainda declarava o jogo atualizado: trabalho real ficava
      // invisível. "Já atualizado" significa exatamente zero diferenças.
      const alreadyUpToDate = appliedCount === 0 && pendingCount === 0 && unappliedDiffs.length === 0;
      const artifactPaths = applyResult.modifiedFiles || applyResult.transaction?.modifiedFiles || [];
      const fileEvidence = [];
      for (const file of artifactPaths) {
        if (typeof file !== 'string') continue;
        const candidate = path.resolve(targetDir, file);
        if (!fs.existsSync(candidate)) continue;
        const resolved = fs.realpathSync(candidate);
        const relative = path.relative(fs.realpathSync(targetDir), resolved);
        if (!relative || path.isAbsolute(relative) || relative.split(path.sep)[0] === '..') continue;
        const sha256 = this.backupManager.getFileHash(resolved);
        if (sha256) fileEvidence.push({ file: relative, sha256 });
      }

      // Status de runtime. Quando o runtime é exigido e o chamador não traz
      // prova, o status fica UNVERIFIED e o certificado NÃO pode ser
      // COMPLETED. Fail-closed: melhor bloquear o sucesso do que affirmar
      // uma verificação de runtime que ninguém fez.
      // (A verificação de runtime em si é escopo da fase de runtime.)
      const runtimeRequired = Boolean(options.runtimeRequired);
      const runtimeStatusForCertificate = runtimeRequired ? 'UNVERIFIED' : 'NOT_REQUIRED';

      // Emissão e Verificação Formal do Certificado de Tradução
      const TranslationCertificate = require('./quality/translationCertificate');

      // FASE 4 / PASSO 29 — O UNIVERSO É O QUE O ADAPTER DECLAROU, NÃO O QUE
      // ELE DEVOLVEU.
      //
      // O certificado recebia `totalDetected: texts.length` e
      // `translatable: texts.length`. Ou seja, o denominador da cobertura era
      // exatamente o numerador: o que o pipeline conseguiu carregar. Assim,
      // 100% de cobertura era garantido por construção, qualquer que fosse o
      // estado real do jogo, e um adapter que extraísse 200 de 3.000 textos
      // reportaria "100% traduzido".
      //
      // Agora o universo vem do próprio adapter, que é quem sabe o que
      // encontrou no jogo, e o certificado exige que essa contagem esteja
      // declarada. Quando o adapter não sabe, isso é registrado como
      // `universeUnknown` — e a cobertura deixa de ser interpretável como
      // afirmação sobre o jogo inteiro.
      const universe = buildUniverse({
        extractResult,
        texts,
        options,
        coverageReport,
      });

      const certificate = TranslationCertificate.issue({
        engine: detection.engine,
        game: path.basename(targetDir),
        gameKey: path.basename(targetDir),
        totalDetected: universe.totalDetected,
        translatable: universe.translatable,
        // Quando o universo é desconhecido e maior que o que vimos, o
        // pendente é tudo que não foi visto.
        universeComplete: universe.complete,
        universeUnknown: universe.unknown,
        universeSource: universe.source,
        unseenCount: universe.unseenCount,
        cacheHits,
        translatedNow: translations.size - cacheHits,
        // pendingCount/coveredTexts vêm da MESMA expressão — antes eram
        // calculados duas vezes em linhas diferentes, com risco de divergência.
        pendingCount,
        coveredTexts: coverageReport.finalCovered || translations.size,
        appliedCount: verificationReport && verificationReport.present > 0
          ? verificationReport.present
          : appliedCount,
        alreadyUpToDate,
        isRateLimited: !!isRateLimitedEncountered,
        providerStatus: isRateLimitedEncountered
          ? providerStopStatus(options.engine || options.provider) : 'OK',
        providerResumeAt: isRateLimitedEncountered
          ? providerStopDetails(options.engine || options.provider).resumeAt : null,
        fallbackStatus: coverageReport.fallbackAttempted
          ? (coverageReport.fallbackSucceeded ? 'SUCCEEDED' : 'FAILED')
          : providerFallbackAttempted ? (pendingCount === 0 ? 'SUCCEEDED' : 'FAILED') : 'NONE',
        qaErrorsCount,
        isCriticallyDeficient: coverageReport.isCriticallyDeficient || false,
        // Evidência real: a releitura do disco.
        verification: {
          verified: Boolean(verificationReport && verificationReport.verified),
          method: verificationReport ? verificationReport.method : null,
          checked: verificationReport ? verificationReport.checked : 0,
          present: verificationReport ? verificationReport.present : 0,
          missing: verificationReport ? verificationReport.missing : 0,
          evidenceHash: verificationReport ? verificationReport.evidenceHash : null,
          detail: verificationReport ? verificationReport.reason : null,
          stillOriginal: verificationReport ? (verificationReport.stillOriginal || 0) : 0,
          missingIds: verificationReport ? (verificationReport.missingIds || []) : [],
        },
        allowPartial: options.allowPartial === true,
        runtimeStatus: runtimeStatusForCertificate,
        runtimeRequired,
      });
      if (!certificate.isSuccess) {
        if (global.log) {
          global.log('warn', `[Pipeline] Status Final: ${certificate.finalStatus} — ${certificate.reason}`);
        }
        return {
          success: false,
          status: certificate.finalStatus,
          error: certificate.reason,
          message: certificate.reason,
          certificate,
          performanceInfo,
          transactionInfo,
          fileEvidence,
          evidenceDirectory: targetDir,
          resourceCoverage,
          nonDisplayableCount: coverageReport.notDisplayableCount,
          exclusions: coverageReport.exclusions,
          glossaryHits,
          memoryPersistence,
          extractionReview: extractResult.extractionReview,
          engine: detection.engine,
          engineVersion: detection.engineVersion,
          totalStrings: texts.length,
          appliedCount,
          pending: pendingCount,
          pendingReasons,
          aiCost,
          carriedCount,
          coveragePercent: certificate.metrics.coveragePercent
        };
      }

      if (certificate.flags.isPartial) {
        if (global.log) {
          global.log('warn', `[Pipeline] Concluído Parcialmente! ${appliedCount} textos aplicados (${certificate.metrics.coveragePercent}% de cobertura).`);
        }
      } else {
        if (global.log) {
          global.log('success', `[Pipeline] Concluído com Sucesso Integral! ${appliedCount} textos aplicados.`);
        }
      }

      return {
        success: true,
        status: certificate.finalStatus,
        certificate,
        performanceInfo,
        transactionInfo,
        fileEvidence,
        evidenceDirectory: targetDir,
        resourceCoverage,
        nonDisplayableCount: coverageReport.notDisplayableCount,
        exclusions: coverageReport.exclusions,
        glossaryHits,
        memoryPersistence,
        extractionReview: extractResult.extractionReview,
        engine: detection.engine,
        engineVersion: detection.engineVersion,
        totalStrings: texts.length,
        cacheHits,
        translatedNew: certificate.metrics.translatedNow,
        appliedCount,
        qaErrorsCount,
        qaWarningsCount,
        pendingReasons,
        aiCost,
        carriedCount,
        modifiedFiles: applyResult.modifiedFiles || []
      };
    } catch (err) {
      // FASE 2 / PASSO 23 — ROLLBACK COM RESULTADO VERIFICADO
      //
      // O catch antigo chamava `adapter.rollback(...)` e descartava o
      // retorno, respondendo só `{success:false, error}`. Se o rollback
      // falhasse, o usuário recebia a mesma resposta de "deu errado, não
      // mudou nada" — quando na verdade o jogo podia ter ficado pela metade.
      // Isso é o pior caso possível: erro com estado desconhecido escrito
      // como se fosse erro limpo.
      //
      // Agora o rollback é executado, seu resultado é inspecionado, e o
      // estado do jogo é declarado na resposta.
      if (global.log) {
        global.log('error', '[Pipeline] Exceção durante aplicação. Executando rollback...');
      }
      let rollback = { attempted: true, ok: false, detail: 'rollback não retornou' };
      try {
        const rb = await adapter.rollback(targetDir, options);
        if (rb === true) {
          rollback = { attempted: true, ok: true, detail: 'rollback confirmou restauração' };
        } else if (rb && rb.success === true) {
          rollback = { attempted: true, ok: true, detail: rb.detail || 'rollback confirmado pelo adapter' };
        } else if (rb && rb.success === false) {
          rollback = {
            attempted: true,
            ok: false,
            detail: rb.error || rb.detail || 'adapter reportou rollback falho',
          };
        } else {
          rollback = {
            attempted: true,
            ok: false,
            detail: 'adapter não confirmou o rollback (retorno sem success)',
          };
        }
      } catch (rbErr) {
        rollback = { attempted: true, ok: false, detail: `rollback lançou: ${rbErr.message}` };
      }
      if (rollback.ok) writeGuard?.undone();

      if (global.log) {
        global.log(
          rollback.ok ? 'warn' : 'error',
          `[Pipeline] Rollback ${rollback.ok ? 'CONCLUÍDO' : 'NÃO CONFIRMADO'}: ${rollback.detail}`,
        );
      }

      return {
        success: false,
        error: err.message,
        // `clean:false` significa: o estado do jogo NÃO é garantidamente o
        // original. O consumidor é obrigado a mostrar isso ao usuário.
        clean: rollback.ok,
        rollback,
        warning: rollback.ok
          ? null
          : 'ATENÇÃO: o rollback não foi confirmado. O jogo pode estar em estado '
            + 'parcial. Verifique os arquivos antes de tentar novamente.',
      };
    }
  }
}

// Audit 2026-12-14: the job said only "1,124 pending". Each pending text now
// carries one reason: the last check that refused it, or why the coverage
// audit counts it as not translated.
function summarizePendingReasons(coverageReport, firstRejections, textsById) {
  const reasons = (coverageReport && coverageReport.uncoveredReasons) || {};
  const ids = (coverageReport && coverageReport.uncoveredIds) || Object.keys(reasons);
  const byReason = {};
  const items = [];
  for (const id of ids) {
    let reason = reasons[id] || 'sem tradução';
    if (reason === 'sem tradução' && firstRejections.has(id)) reason = `recusado pela checagem: ${firstRejections.get(id).join(', ')}`;
    const key = reason.replace(/^(recusado pela checagem: [A-Z_]+).*$/, '$1')
      .replace(/^(tradução ainda em) .*$/, '$1 idioma de origem')
      .replace(/^fallback rejeitou: tradução ainda em .*$/, 'tradução ainda em idioma de origem');
    byReason[key] = (byReason[key] || 0) + 1;
    const row = textsById.get(id);
    items.push({ id, file: row ? (row.file || row.subPath || null) : null, reason });
  }
  return { total: items.length, byReason, items };
}

module.exports = TranslationPipeline;
module.exports.summarizePendingReasons = summarizePendingReasons;
module.exports.providerStopDetails = providerStopDetails;
module.exports.providerStopStatus = providerStopStatus;
