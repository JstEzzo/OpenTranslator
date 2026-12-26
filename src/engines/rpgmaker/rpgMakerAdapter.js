/**
 * OpenTranslator — RpgMakerAdapter
 * Adaptador oficial para RPG Maker MV, MZ e RGSS (XP/VX/VX Ace).
 * Preserva 100% da estabilidade existente, sem qualquer regressão.
 */

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const BaseEngineAdapter = require("../../core/detection/baseEngineAdapter");
const CodeProtector = require("../../core/quality/codeProtector");
const BackupManager = require("../../core/backup/backupManager");
const { extractGameTexts } = require('./extractor');
const { patchGameData, backupGameData, restoreOldestBackup } = require('../../core/gameEngine');
const { PartialReport } = require('../../core/backup/partialApply');
const TextWrap = require('./installTextWrap');
const Cheats = require('./installCheats');
const RuntimeLayer = require('./runtimeLayer');
const PluginScriptText = require('./pluginScriptText');
const NativeTextData = require('./nativeTextData');
const PluginTextData = require('./pluginTextData');
const LanguageFiles = require('./languageFiles');

class RpgMakerAdapter extends BaseEngineAdapter {
  constructor() {
    super("rpgmaker", "RPG Maker Engine (MV / MZ / RGSS)");
    this.codeProtector = new CodeProtector({ engine: "rpgmaker" });
    this.backupManager = new BackupManager();
    // Audit 2026-12-21: MV/MZ writes run inside applyTransaction, so a write
    // cut short (power loss, closed app) is undone at the next start.
    // planApply() returns no files for RGSS, which keeps the direct apply.
    this.transactional = true;
  }

  getCapabilities(gameDir, exePath) {
    return {
      staticFiles: true,
      nativeLocalization: false,
      archives: false,
      runtimeHook: true,
      dom: true,
      frameworkState: false,
      ocr: true,
      backupSupported: true
    };
  }

  async extract(gameDir, options = {}) {
    const dataDir = path.join(gameDir, "Data");
    let isRuby = false;
    // FASE 9 / PASSO 59 — escopo do METODO: o `catch` do `if` e o `return`
    // do fim do metodo precisam da MESMA instancia.
    const accApply = new PartialReport();
    if (fs.existsSync(dataDir)) {
      try {
        const dFiles = fs.readdirSync(dataDir).map(f => f.toLowerCase());
        isRuby = dFiles.some(f => f.endsWith(".rvdata2") || f.endsWith(".rvdata") || f.endsWith(".rxdata"));
      } catch (e) {
        // FASE 9 / PASSO 59 — a falha deixou de ser silenciosa.
        // Ver src/core/backup/partialApply.js: quem decide o `success` e o relatorio.
        accApply.fail(gameDir, e);
      }
    }

    if (isRuby) {
      const RpgMakerRubyHandler = require("./rpgMakerRubyHandler");
      const rubyHandler = new RpgMakerRubyHandler();
      const res = await rubyHandler.extract({ gameDir, options });
      const rawRubyTexts = res.texts || [];
      const allTexts = [];
      for (const t of rawRubyTexts) {
        const { protectedText, tokens } = this.codeProtector.protect(t.clean, "rpgmaker");
        allTexts.push({
          ...t,
          protectedText,
          tokens,
          engine: "rgss"
        });
      }
      return accApply.report({
        texts: allTexts,
        count: allTexts.length
});
    }

    const nativeData = NativeTextData.extract(gameDir, { verify: options.verifyTargetLocale === true });
    // The game's own language files, when it has them, are what the player sees.
    const language = nativeData ? LanguageFiles.extract(gameDir, { sl: options.sl }) : null;
    const verify = options.verifyTargetLocale === true;
    const rawTexts = language ? [...language.texts,
      // What the language file leaves out still comes from the data files and plugins.
      // A registry finds its texts by the original data files: those stay as they are.
      ...nativeData.texts.filter(text => verify || !(language.keepsData || language.covers(text))),
      ...PluginTextData.extract(gameDir, { gameKeys: nativeData.gameKeys, verify }),
      ...PluginScriptText.extract(gameDir, { gameKeys: nativeData.gameKeys, verify, language: language.stringTables.chosen })] : nativeData ? [...nativeData.texts,...PluginTextData.extract(gameDir,{gameKeys:nativeData.gameKeys,verify:options.verifyTargetLocale===true}),
      ...PluginScriptText.extract(gameDir,{gameKeys:nativeData.gameKeys,verify:options.verifyTargetLocale===true})] : extractGameTexts(gameDir);
    if (nativeData && !language && options.reuseAppliedSource && options.tl) {
      // Audit 2026-12-06: every intact backup session is a candidate source,
      // newest first. Only the oldest one was used, and on a game whose first
      // backup was taken after an earlier translation its "original" was
      // already translated: 2811 translated texts were sent to translation
      // again as if they were new. A text counts as applied only when a
      // session holds a different original whose saved translation is the
      // current text.
      const memory = require('../../core/quality/translationMemory');
      const gameId = options.gameId || require('crypto').createHash('sha256').update(path.resolve(gameDir)).digest('hex');
      const unresolved = new Set(rawTexts.map((_, index) => index));
      const sessions = this.backupManager.listSessions(gameDir).filter(item => item.engine === 'rpgmaker');
      // A session backs up only the files its apply changed, so its copy of
      // the data folder may lack System.json; locate it from the game itself.
      const dataRel = path.relative(gameDir, nativeData.dataDir);
      for (const session of sessions) {
        if (!unresolved.size) break;
        const base = path.join(gameDir, this.backupManager.backupDirName, 'sessions', session.sessionId);
        let metadata;
        try { metadata = JSON.parse(fs.readFileSync(path.join(base, 'metadata.json'), 'utf8')); } catch { continue; }
        const originalRoot = path.join(base, 'original');
        const originalData = path.join(originalRoot, dataRel);
        const relevant = metadata.files.filter(file => originalData &&
          path.dirname(path.join(originalRoot, file.relPath)) === originalData);
        if (!relevant.length || !relevant.every(file =>
          this.backupManager.getFileHash(path.join(originalRoot, file.relPath)) === file.sha256)) continue;
        const originals = new Map(NativeTextData.extract(originalRoot, { dataDir: originalData }).texts.map(text => [text.id, text]));
        for (const i of [...unresolved]) {
          const current = rawTexts[i];
          const original = originals.get(current.id);
          if (!original || current.original === original.original) continue;
          if (original.sourceLines && original.sourceLines.length !== current.sourceLines?.length) continue;
          // Any saved translation into the same base language counts (pt and
          // pt-BR, source auto or detected); the game must hold exactly it.
          const currentText = NativeTextData.normalize(current.original);
          if (memory.knownTranslations(original.clean, { gameId, langTarget: options.tl })
            .some(known => NativeTextData.normalize(known) === currentText)) {
            rawTexts[i] = { ...original, currentOriginal: current.original,
              currentSourceLines: current.sourceLines, appliedTranslation: current.clean };
            unresolved.delete(i);
          }
        }
      }
    }
    // Text the running game drew that the data files do not hold (runtimeLayer.js).
    if (nativeData) {
      const known = new Set();
      // Audit 2026-12-23: a registry game also draws labels from its own code. One seen
      // in its original form was not covered by the files, even when they hold it too.
      // With no translation in the files, a recorded text was drawn in the original language: it is needed.
      const applied = verify || this.backupManager.listSessions(gameDir).length > 0;
      if (!language?.keepsData ? applied : verify) for (const t of rawTexts) for (const value of [t.clean, t.original, t.currentOriginal]) if (typeof value === 'string') known.add(value);
      if (language) for (const t of nativeData.texts) for (const value of [t.clean, t.original, ...(t.sourceLines || [])]) known.add(value);
      // In a game written in Latin letters the labels of its plugins are only known when drawn.
      const { hasNonLatinScript } = require('../../core/quality/scriptDetector');
      const latinGame = !language && nativeData.texts.filter(t => hasNonLatinScript(t.clean)).length * 2 < nativeData.texts.length;
      rawTexts.push(...RuntimeLayer.texts(gameDir, { known, candidates: latinGame ? PluginScriptText.drawnCandidates(gameDir) : [], applied: options.verifyTargetLocale === true,
        target: options.verifyTargetLocale === true ? '' : options.tl })
        // Drawn while the game runs in the registry's language.
        .map(text => language?.keepsData ? { ...text, sourceLanguage: language.stringTables.chosen } : text));
    }
    const allTexts = [];

    for (const t of rawTexts) {
      const { protectedText, tokens } = this.codeProtector.protect(t.clean, "rpgmaker", language?.terms);
      allTexts.push({
        ...t,
        protectedText,
        tokens,
        engine: "rpgmaker"
      });
    }

    return accApply.report({
      texts: allTexts,
      count: allTexts.length,
      ...(language ? { diagnostics: { stringTables: language.stringTables } } : {}),
      ...(nativeData ? {preservedNames:nativeData.preservedNames,coverageScope:nativeData.coverageScope,
        pluginInventory:nativeData.pluginInventory,universeComplete:false} : {})
});
  }

  async validate(gameDir, texts, translations) {
    return { valid: true, errors: [], warnings: [] };
  }

  // What a translation adds besides the texts: line wrap, cheats, runtime layer.
  addonPlans(gameDir, options = {}) {
    const wrapRoot = fs.existsSync(path.join(gameDir, 'www', 'js', 'plugins.js')) ? path.join(gameDir, 'www') : gameDir;
    const enableWrap = options.wrapDialogue === true || (options.wrapDialogue !== false && options.skipBackup !== true);
    const wrapPlan = enableWrap ? TextWrap.plan(wrapRoot) : null;
    // O painel de cheats entra junto com a traducao (opcao cheats:false desliga) e sai no rollback.
    let cheatPlan = null;
    if (options.cheats !== false && options.skipBackup !== true) {
      try { cheatPlan = Cheats.plan(gameDir); }
      catch (error) { global.log?.('warn', 'Cheats nao instalados: ' + error.message); }
    }

    // The runtime text layer goes in with every translation (runtime:false turns it off).
    let runtimePlan = null;
    if (options.runtime !== false && options.skipBackup !== true) {
      try { runtimePlan = RuntimeLayer.plan(gameDir); }
      catch (error) { global.log?.('warn', 'Camada em tempo real nao instalada: ' + error.message); }
    }
    return { wrapRoot, wrapPlan, cheatPlan, runtimePlan };
  }

  // Every existing file an MV/MZ apply may write.
  filesToWrite(gameDir, texts, { wrapPlan, cheatPlan, runtimePlan }) {
    const filesToBackup = [];
    const actualDataDir = path.join(gameDir, "www", "data");
    const rootDataDir = path.join(gameDir, "data");
    const targetDataDir = fs.existsSync(actualDataDir) ? actualDataDir : (fs.existsSync(rootDataDir) ? rootDataDir : null);

    if (targetDataDir && fs.existsSync(targetDataDir)) {
      try {
        const dFiles = fs.readdirSync(targetDataDir);
        for (const f of dFiles) {
          const file = path.join(targetDataDir, f);
          if (fs.statSync(file).isFile()) filesToBackup.push(file);
        }
      } catch (e) {}
    }

    const wwwDir = targetDataDir ? path.dirname(targetDataDir) : gameDir;
    const pluginsJs = path.join(wwwDir, "js", "plugins.js");
    if (fs.existsSync(pluginsJs)) filesToBackup.push(pluginsJs);
    const indexHtml = path.join(wwwDir, "index.html");
    if (fs.existsSync(indexHtml)) filesToBackup.push(indexHtml);
    const cheatScript = path.join(wwwDir, "CheatOverlay.js");
    if (fs.existsSync(cheatScript)) filesToBackup.push(cheatScript);

    if (wrapPlan && !wrapPlan.created) filesToBackup.push(wrapPlan.file);
    if (runtimePlan && !runtimePlan.created) filesToBackup.push(runtimePlan.file);
    if (runtimePlan && !runtimePlan.tableCreated) filesToBackup.push(runtimePlan.table);
    for (const text of texts) if (text.nativeKind === 'language' && !filesToBackup.includes(path.resolve(gameDir, text.file))) filesToBackup.push(path.resolve(gameDir, text.file));
    for (const file of PluginScriptText.filesFor(gameDir, texts)) if (!filesToBackup.includes(file)) filesToBackup.push(file);
    if (cheatPlan && !cheatPlan.created) filesToBackup.push(cheatPlan.file);
    return [...new Set(filesToBackup)];
  }

  // Files for the transaction (relative). The ones a translation creates are
  // included: after a crash they are removed, not left beside the game.
  async planApply(gameDir, texts, translations, options = {}) {
    if (!texts.some(text => text.nativeKind)) return [];
    const plans = this.addonPlans(gameDir, options), { wrapPlan, cheatPlan, runtimePlan } = plans;
    const created = [wrapPlan, cheatPlan, runtimePlan].filter(plan => plan?.created).map(plan => plan.file);
    if (runtimePlan?.tableCreated) created.push(runtimePlan.table);
    return [...new Set([...this.filesToWrite(gameDir, texts, plans), ...created])]
      .map(file => path.relative(gameDir, file).replace(/\\/g, '/'));
  }

  // Hashes the transaction compares with the disk. Data, language and script
  // files are hashed from the bytes in memory. plugins.js and index.html have
  // several writers in one apply, so they are read back; their texts are
  // checked afterwards by applyVerifier.
  writtenHashes(gameDir, inMemory, files) {
    const hashes = new Map(Object.entries(inMemory).map(([file, hash]) => [file.replace(/\\/g, '/'), hash]));
    for (const file of files) {
      const relative = path.relative(gameDir, file).replace(/\\/g, '/');
      if (hashes.has(relative) || !fs.existsSync(file) || !fs.statSync(file).isFile()) continue;
      hashes.set(relative, crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'));
    }
    return [...hashes].map(([file, hash]) => ({ path: file, hash }));
  }

  async apply(gameDir, texts, translations, options = {}) {
    const dataDir = path.join(gameDir, "Data");
    let isRuby = false;
    if (fs.existsSync(dataDir)) {
      try {
        const dFiles = fs.readdirSync(dataDir).map(f => f.toLowerCase());
        isRuby = dFiles.some(f => f.endsWith(".rvdata2") || f.endsWith(".rvdata") || f.endsWith(".rxdata"));
      } catch (e) {}
    }

    if (isRuby) {
      if (options.skipBackup !== true) {
        backupGameData(gameDir);
      }
      const RpgMakerRubyHandler = require("./rpgMakerRubyHandler");
      const rubyHandler = new RpgMakerRubyHandler();
      const transMap = {};
      for (const t of texts) {
        const tr = (translations instanceof Map) ? translations.get(t.id) : (translations ? translations[t.id] : null);
        if (tr && tr !== t.clean) {
          if (t.tokens && t.tokens.length > 0) {
            const restored = this.codeProtector.restore(tr, t.tokens);
            transMap[t.original] = restored.restoredText;
          } else {
            transMap[t.original] = tr;
          }
        }
      }
      const res = await rubyHandler.injectTranslation({ gameDir, translationMap: transMap, options });
      return {
        success: res.success !== false,
        modifiedFiles: res.injectedFiles || [dataDir],
        count: res.count || Object.keys(transMap).length
      };
    }

    const { wrapRoot, wrapPlan, cheatPlan, runtimePlan } = this.addonPlans(gameDir, options);

    // Garante criação de backup transacional dos dados e plugins para a sessão
    if (options.skipBackup !== true) {
      const filesToBackup = this.filesToWrite(gameDir, texts, { wrapPlan, cheatPlan, runtimePlan });
      const createdFiles = [wrapPlan, cheatPlan, runtimePlan].filter(item => item && item.created).map(item => path.relative(gameDir, item.file));
      if (runtimePlan && runtimePlan.tableCreated) createdFiles.push(path.relative(gameDir, runtimePlan.table));
      const backup = this.backupManager.createSessionBackup(gameDir, filesToBackup, {
        sessionId: options.sessionId,
        transactionId: options.transactionId,
        backupId: options.backupId,
        engine: "rpgmaker",
        createdFiles
      });
      if (!backup.success) return { success:false, error:backup.error || 'Could not create a verified game backup', count:0, modifiedFiles:[] };
    }

    // Restaura códigos protegidos antes de passar para o patchGameData nativo
    const restoredMap = new Map();
    for (const t of texts) {
      const tr = translations.get(t.id);
      if (tr) {
        if (t.tokens && t.tokens.length > 0) {
          const restored = this.codeProtector.restore(tr, t.tokens);
          restoredMap.set(t.id, restored.restoredText);
        } else {
          restoredMap.set(t.id, tr);
        }
      }
    }

    const native = texts.some(text=>text.nativeKind);
    if(native && texts.some(text=>!text.nativeKind)) throw new Error('Mixed database translation formats are not supported');
    const pluginPlan = native ? PluginTextData.prepare(gameDir,texts,restoredMap) : null;
    const scriptPlan = native ? PluginScriptText.prepare(gameDir,texts,restoredMap) : null;
    const nativeResult = native ? NativeTextData.apply(gameDir,texts.filter(text=>text.nativeKind!=='pluginParameter'&&text.nativeKind!=='pluginScript'&&text.nativeKind!=='runtime'&&text.nativeKind!=='language'),restoredMap) : null;
    const languageResult = LanguageFiles.apply(gameDir, texts.filter(text => text.nativeKind === 'language'), restoredMap);
    const runtimeEntries = texts.filter(text => text.nativeKind === 'runtime' && restoredMap.has(text.id))
      .map(text => [text.sourceText, restoredMap.get(text.id)]).filter(([source, value]) => value && value !== source);
    const runtimeTable = runtimeEntries.length ? RuntimeLayer.writeTable(gameDir, [...require('../../translation/uiTerms').latin(options.tl || options.targetLang || 'pt'), ...runtimeEntries]) : null;
    const pluginResult = PluginTextData.commit(pluginPlan);
    const scriptResult = PluginScriptText.commit(scriptPlan);
    const patchedCount = nativeResult ? nativeResult.count + languageResult.count + pluginResult.count + scriptResult.count : patchGameData(gameDir, texts, restoredMap);
    let pageTitle = null;
    try { pageTitle = require('./pageTitle').update(gameDir, texts, restoredMap); }
    catch (error) { global.log?.('warn', 'Titulo da janela (index.html) nao traduzido: ' + error.message); }
    let cheats = null;
    // Antes do TextWrap, que reescreve o plugins.js inteiro: assim uma nova traducao deixa os mesmos bytes.
    try { if (cheatPlan) cheats = Cheats.install(gameDir, null, {}); }
    catch (error) { cheats = { installed: false, error: error.message }; global.log?.('warn', 'Cheats nao instalados: ' + error.message); }
    let textWrap = null;
    try { if (wrapPlan) textWrap = TextWrap.install(wrapRoot); }
    catch (error) { return { success:false, error:error.message, count:patchedCount, modifiedFiles:[path.join(wrapRoot, 'data')] }; }
    // Last: it reads plugins.js again, after TextWrap rewrote it.
    let runtime = null;
    try { if (runtimePlan) runtime = RuntimeLayer.install(gameDir); }
    catch (error) { runtime = { installed: false, error: error.message }; global.log?.('warn', 'Camada em tempo real nao instalada: ' + error.message); }
    const modifiedFiles = [...(nativeResult?.modifiedFiles || [path.join(gameDir, "data")]), ...languageResult.modifiedFiles, ...pluginResult.modifiedFiles, ...scriptResult.modifiedFiles, ...(textWrap?.files || []), ...(cheats?.files || []),
        ...(runtime?.files || []), ...(runtimeTable ? [runtimeTable.file] : []), ...(pageTitle ? [pageTitle] : [])];
    return {
      success: true,
      modifiedFiles,
      fileHashes: nativeResult ? this.writtenHashes(gameDir, { ...nativeResult.fileHashes, ...languageResult.fileHashes, ...scriptResult.fileHashes },
        // Nothing changed: the untouched planned files still prove the state on disk.
        modifiedFiles.length ? modifiedFiles : this.filesToWrite(gameDir, texts, { wrapPlan, cheatPlan, runtimePlan })) : undefined,
      textWrap,
      cheats,
      runtime,
      count: patchedCount + (runtimeTable ? runtimeTable.count : 0)
    };
  }

  // Before the sessions of the game are undone. With `tl` a new translation
  // follows: what the running game drew is kept, without our own output.
  async beforeRestore(gameDir, { tl = '', sessions = 0 } = {}) {
    if (!tl) return;
    // Left by an undo that did not take the layer's folder along.
    if (!sessions) { RuntimeLayer.cleanup(gameDir); return; }
    if (!fs.existsSync(path.join(RuntimeLayer.webRoot(gameDir), RuntimeLayer.FOLDER, 'captured.json'))) return;
    const { texts } = await this.extract(gameDir, { verifyTargetLocale: true });
    // With a registry only its texts are ours: the data files still hold the original.
    const registry = texts.some(text => text.id.startsWith('rpgm-registry:'));
    const own = texts.filter(text => text.nativeKind === 'language' || (text.nativeKind !== 'runtime' && !registry) || text.nativeKind === 'runtime' && text.clean !== text.key).map(text => text.clean);
    const { dropped, kept } = RuntimeLayer.forgetOwnText(gameDir, own, tl);
    if (dropped) global.log?.('info', `[Camada em tempo real] ${dropped} textos anotados eram a propria traducao e sairam da lista; ${kept} ficam.`);
  }

  // The last session is undone and no translation follows: the folder goes too.
  afterRestore(gameDir, { tl = '' } = {}) {
    if (!tl) RuntimeLayer.cleanup(gameDir);
  }

  async rollback(gameDir, options = {}) {
    const res = this.backupManager.restoreSessionBackup(gameDir, options);
    // The game writes captured.json itself; once our plugin is gone, it goes too.
    if (res?.success === true) { try { RuntimeLayer.cleanup(gameDir); } catch (e) { global.log?.('warn', 'Pasta da camada em tempo real nao removida: ' + e.message); } }

    // BackupManager restores only verified files and removes session-owned additions.
    // FASE 7 / PASSO 33 — dois defeitos na mesma linha:
    //
    //   success: res.success !== false,      // undefined !== false => TRUE
    //   restoredFiles: [gameDir],            // diretório como "arquivo"
    //
    // `res.success !== false` trata AUSÊNCIA de informação como sucesso: se
    // o BackupManager não disse nada (`undefined`), a comparação dava `true`
    // e o rollback era reportado como concluído sem ter confirmado nada. É a
    // mesma classe do `{ok:true, ...res}`: o valor padrão do sucesso morando
    // no lado errado da comparação.
    return rollbackResult(res, this.id || this.engineId || "rpgmaker", {
      details: res,
      cleanupPerformed: res?.success === true,
    });
  }
}

const { rollbackResult } = require('../rollbackResult');

module.exports = RpgMakerAdapter;
