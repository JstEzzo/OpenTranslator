/**
 * OpenTranslator — RpgMakerAdapter
 * Adaptador oficial para RPG Maker MV, MZ e RGSS (XP/VX/VX Ace).
 * Preserva 100% da estabilidade existente, sem qualquer regressão.
 */

const fs = require("fs");
const path = require("path");
const BaseEngineAdapter = require("../../core/baseEngineAdapter");
const CodeProtector = require("../../core/codeProtector");
const BackupManager = require("../../core/backupManager");
const { extractGameTexts } = require('../../extractors/extractor');
const { patchGameData, backupGameData, restoreOldestBackup } = require('../../core/gameEngine');
const { PartialReport } = require('../../core/partialApply');
const TextWrap = require('./installTextWrap');
const Cheats = require('./installCheats');
const RuntimeLayer = require('./runtimeLayer');
const PluginScriptText = require('./pluginScriptText');
const NativeTextData = require('./nativeTextData');
const PluginTextData = require('./pluginTextData');

class RpgMakerAdapter extends BaseEngineAdapter {
  constructor() {
    super("rpgmaker", "RPG Maker Engine (MV / MZ / RGSS)");
    this.codeProtector = new CodeProtector({ engine: "rpgmaker" });
    this.backupManager = new BackupManager();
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
        // Ver src/core/partialApply.js: quem decide o `success` e o relatorio.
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
    const rawTexts = nativeData ? [...nativeData.texts,...PluginTextData.extract(gameDir,{gameKeys:nativeData.gameKeys,verify:options.verifyTargetLocale===true}),
      ...PluginScriptText.extract(gameDir,{gameKeys:nativeData.gameKeys,verify:options.verifyTargetLocale===true})] : extractGameTexts(gameDir);
    if (nativeData && options.reuseAppliedSource && options.tl) {
      // Audit 2026-12-06: every intact backup session is a candidate source,
      // newest first. Only the oldest one was used, and on a game whose first
      // backup was taken after an earlier translation its "original" was
      // already translated: 2811 translated texts were sent to translation
      // again as if they were new. A text counts as applied only when a
      // session holds a different original whose saved translation is the
      // current text.
      const memory = require('../../core/translationMemory');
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
      for (const t of rawTexts) for (const value of [t.clean, t.original, t.currentOriginal]) if (typeof value === 'string') known.add(value);
      rawTexts.push(...RuntimeLayer.texts(gameDir, { known, applied: options.verifyTargetLocale === true }));
    }
    const allTexts = [];

    for (const t of rawTexts) {
      const { protectedText, tokens } = this.codeProtector.protect(t.clean, "rpgmaker");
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
      ...(nativeData ? {preservedNames:nativeData.preservedNames,coverageScope:nativeData.coverageScope,
        pluginInventory:nativeData.pluginInventory,universeComplete:false} : {})
});
  }

  async validate(gameDir, texts, translations) {
    return { valid: true, errors: [], warnings: [] };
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

    // Garante criação de backup transacional dos dados e plugins para a sessão
    if (options.skipBackup !== true) {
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
      for (const file of PluginScriptText.filesFor(gameDir, texts)) if (!filesToBackup.includes(file)) filesToBackup.push(file);
      if (cheatPlan && !cheatPlan.created) filesToBackup.push(cheatPlan.file);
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
    const nativeResult = native ? NativeTextData.apply(gameDir,texts.filter(text=>text.nativeKind!=='pluginParameter'&&text.nativeKind!=='pluginScript'&&text.nativeKind!=='runtime'),restoredMap) : null;
    const runtimeEntries = texts.filter(text => text.nativeKind === 'runtime' && restoredMap.has(text.id))
      .map(text => [text.sourceText, restoredMap.get(text.id)]).filter(([source, value]) => value && value !== source);
    const runtimeTable = runtimeEntries.length ? RuntimeLayer.writeTable(gameDir, runtimeEntries) : null;
    const pluginResult = PluginTextData.commit(pluginPlan);
    const scriptResult = PluginScriptText.commit(scriptPlan);
    const patchedCount = nativeResult ? nativeResult.count + pluginResult.count + scriptResult.count : patchGameData(gameDir, texts, restoredMap);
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
    return {
      success: true,
      modifiedFiles: [...(nativeResult?.modifiedFiles || [path.join(gameDir, "data")]), ...pluginResult.modifiedFiles, ...scriptResult.modifiedFiles, ...(textWrap?.files || []), ...(cheats?.files || []),
        ...(runtime?.files || []), ...(runtimeTable ? [runtimeTable.file] : [])],
      fileHashes: nativeResult?.fileHashes,
      textWrap,
      cheats,
      runtime,
      count: patchedCount + (runtimeTable ? runtimeTable.count : 0)
    };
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
