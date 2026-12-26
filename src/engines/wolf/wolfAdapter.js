/**
 * OpenTranslator — WolfAdapter 2.0
 * Adaptador oficial para jogos desenvolvidos em Wolf RPG Editor (v2.x e v3.x).
 * Suporte nativo e genérico a:
 * - Bancos de dados e eventos compilados (BasicData/*.dat: CommonEvent.dat, DataBase.dat, CDataBase.dat)
 * - Mapas de eventos (MapData/*.mps)
 * - Dicionários e scripts avulsos (.txt, .json, .csv)
 * - Proteção de códigos de controle e variáveis (\cself[x], \v[x], @x\n)
 * - Backup transacional e rollback SHA-256 via BackupManager
 */

const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync } = require('child_process');
const { randomUUID } = require('crypto');
const BaseEngineAdapter = require('../../core/detection/baseEngineAdapter');
const CodeProtector = require('../../core/quality/codeProtector');
const BackupManager = require('../../core/backup/backupManager');
const { rollbackResult } = require('../rollbackResult.js');

class WolfAdapter extends BaseEngineAdapter {
  constructor() {
    super("wolf", "Wolf RPG Editor");
    this.codeProtector = new CodeProtector({ engine: "wolf" });
    this.backupManager = new BackupManager({ backupDirName: ".opent_wolf_backup" });
    this.bridgeScript = path.resolve(__dirname, 'wolf_data_bridge.py');
    this.uberWolfExe = path.join(global.ROOT || path.resolve(__dirname, '../../../'), 'resources', 'UberWolfCli.exe');
  }

  getDetailedDeclaration() {
    return {
      engine: "wolf",
      name: "Wolf RPG Editor",
      versions: ["Wolf RPG Editor 2.x", "3.x"],
      staticTranslation: true,
      runtimeTranslation: false,
      packagedResources: true,
      fonts: true,
      images: true,
      audio: true,
      binaryFormats: true,
      placeholders: true,
      pluralization: false
    };
  }

  getPythonBin() {
    const { resolvePythonBinary } = require("../../utils/pythonResolver");
    return resolvePythonBinary();
  }

  getCapabilities(gameDir, exePath) {
    const hasDataWolf = fs.existsSync(path.join(gameDir, "data.wolf"));
    const hasBasicData = fs.existsSync(path.join(gameDir, "Data", "BasicData")) || fs.existsSync(path.join(gameDir, "data", "BasicData"));

    return {
      staticFiles: true,
      nativeLocalization: false,
      archives: hasDataWolf,
      runtimeHook: false,
      dom: false,
      frameworkState: false,
      ocr: true,
      backupSupported: true,
      strategy: hasBasicData ? "Native Wolf Binary Data Bridge (BasicData/*.dat, MapData/*.mps)" : (hasDataWolf ? "Wolf RPG Data Unpack via UberWolfCli" : "Generic Static Scanner / OCR Fallback")
    };
  }

  async extract(gameDir, options = {}) {
    const pyBin = this.getPythonBin();
    try {
      const stdout = execFileSync(
        pyBin,
        [this.bridgeScript, "--game-dir", gameDir, "--mode", "extract"],
        { maxBuffer: 100 * 1024 * 1024, cwd: gameDir }
      ).toString("utf-8");

      const bridgeResult = JSON.parse(stdout);
      const rawTexts = bridgeResult.texts || [];

      const protectedTexts = [];
      for (const t of rawTexts) {
        const textToProtect = t.clean || t.original || "";
        const { protectedText, tokens } = this.codeProtector.protect(textToProtect, "wolf");
        protectedTexts.push({
          ...t,
          clean: protectedText,
          protectedText,
          tokens: tokens || [],
          engine: "wolf"
        });
      }

      return {
        success: true,
        texts: protectedTexts,
        count: protectedTexts.length
      };
    } catch (err) {
      return {
        success: false,
        texts: [],
        count: 0,
        error: err.message
      };
    }
  }

  async validate(gameDir, texts, translations) {
    return { valid: true, errors: [], warnings: [] };
  }

  async apply(gameDir, texts, translations, options = {}) {
    // 1. Identifica arquivos que serão modificados para backup prévio
    const filesToBackupSet = new Set();
    const itemsToInject = [];

    for (const t of texts) {
      const tr = (translations instanceof Map) ? translations.get(t.id) : (translations ? translations[t.id] : null);
      if (tr && tr !== (t.clean || t.original)) {
        let restored = tr;
        if (t.tokens && t.tokens.length > 0) {
          const res = this.codeProtector.restore(tr, t.tokens);
          restored = res.restoredText;
        }

        if (t.file) {
          const fullPath = path.join(gameDir, t.file);
          if (fs.existsSync(fullPath)) {
            filesToBackupSet.add(fullPath);
          }
        }

        itemsToInject.push({
          ...t,
          translation: restored
        });
      }
    }

    if (itemsToInject.length === 0) {
      return {
        success: true,
        modifiedFiles: [],
        count: 0,
        message: "Nenhuma tradução fornecida para aplicação."
      };
    }

    // 2. Cria backup seguro com manifesto SHA-256
    const filesToBackup = Array.from(filesToBackupSet);
    if (options.skipBackup !== true && filesToBackup.length > 0) {
      const backup = this.backupManager.createSessionBackup(gameDir, filesToBackup, {
        sessionId: options.sessionId,
        transactionId: options.transactionId,
        backupId: options.backupId,
        engine: "wolf"
      });
      if (!backup.success) return { success: false, count: 0, modifiedFiles: [], error: "Backup failed; no files were modified: " + backup.error };
    }

    // 3. Executa injeção através da ponte Python
    const payloadFile = path.join(os.tmpdir(), `opentranslator-wolf-${randomUUID()}.json`);
    try {
      fs.writeFileSync(payloadFile, JSON.stringify({ items: itemsToInject }, null, 2), "utf-8");

      const pyBin = this.getPythonBin();
      const stdout = execFileSync(
        pyBin,
        [this.bridgeScript, "--game-dir", gameDir, "--mode", "inject", "--payload", payloadFile],
        { maxBuffer: 100 * 1024 * 1024, cwd: gameDir }
      ).toString("utf-8");

      const res = JSON.parse(stdout);
      // The bridge skips a file it cannot write; that is a failure, not a success.
      if (res.success !== true || res.count !== itemsToInject.length) {
        return { success: false, modifiedFiles: res.modifiedFiles || [], count: 0,
          error: res.error || `Wolf RPG wrote ${res.count || 0} of ${itemsToInject.length} texts` };
      }
      return {
        success: true,
        modifiedFiles: res.modifiedFiles || filesToBackup,
        count: res.count,
        // Texts the file could not hold as sent (Shift-JIS has no accents); the check compares with these.
        writtenTranslations: new Map(Object.entries(res.written || {})),
        message: `Tradução Wolf RPG aplicada com sucesso (${res.count || itemsToInject.length} textos em ${(res.modifiedFiles || filesToBackup).length} arquivos).`
      };
    } catch (err) {
      return {
        success: false,
        modifiedFiles: [],
        count: 0,
        error: err.message
      };
    } finally {
      fs.rmSync(payloadFile, { force: true });
    }
  }

  async rollback(gameDir, options = {}) {
    const res = this.backupManager.restoreSessionBackup(gameDir, options);
    // Recovery does not own retention. Keep both good and damaged sessions
    // available for inspection, and never substitute a different session
    // after an explicit identity or integrity check failed.
    return rollbackResult(res, this.id || this.engineId || "unknown", {
      // FASE 7 — success:true era literal, mesmo sem saber se algum arquivo
      // foi restaurado. Um rollback que "deu certo" sem tocar em nada é pior
      // do que um que falhou: o usuário acredita que o jogo voltou ao original
      // quando talvez nem tenha sido tocado.
      source: "sessionBackup",
    });
  }
}

module.exports = WolfAdapter;
