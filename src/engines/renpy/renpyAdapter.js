/**
 * renpyAdapter.js — Adaptador Central Modular para o motor Ren'Py (Ren'Py 6, 7 e 8)
 * 
 * Integra:
 * - RenpyExtractor (extração de .rpy/.rpyc com contexto, linhas, tipagem e descompilação)
 * - RenpyTranslator (proteção de variáveis [var], tags {tag} e tradução PT-BR)
 * - RenpyInjector (geração aditiva e limpa em game/tl/pt_BR/)
 * - RenpyValidator (validação de sintaxe, indentação e integridade de tokens)
 * - RenpyRuntime (orquestração de processos, telemetria, screenshots e Save/Load)
 */

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const BaseEngineAdapter = require('../../core/detection/baseEngineAdapter');
const CodeProtector = require('../../core/quality/codeProtector');
const { healRenpyVariables, unescapeRenpyString } = require('./renpyCommon');
const RenpyExtractor = require('./renpyExtractor');
const RenpyTranslator = require('./renpyTranslator');
const RenpyInjector = require('./renpyInjector');
const BackupManager = require('../../core/backup/backupManager');
const { rollbackResult } = require('../rollbackResult');
const RenpyValidator = require('./renpyValidator');
const RenpyRuntime = require('./renpyRuntime');

class RenpyAdapter extends BaseEngineAdapter {
  constructor(options = {}) {
    super('renpy', "Ren'Py Visual Novel Engine");
    this.options = options;
    this.codeProtector = new CodeProtector({ engine: 'renpy' });
    this.extractor = new RenpyExtractor(options);
    this.translator = new RenpyTranslator(options.dictionary || {});
    this.injector = new RenpyInjector(options);
    this.backupManager = new BackupManager({ backupDirName: '.opent_renpy_backup' });
    this.validator = new RenpyValidator(options);
    this.runtime = new RenpyRuntime(options);
  }

  getEmbeddedPython() {
    const root = global.ROOT || path.resolve(__dirname, '../../..');
    const embeddedPy = path.join(root, 'resources', 'renpy', 'python', 'python.exe');
    if (fs.existsSync(embeddedPy)) return embeddedPy;
    return 'python';
  }

  getUnpackerScript() {
    const root = global.ROOT || path.resolve(__dirname, '../../..');
    return path.join(root, 'resources', 'renpy', 'unpack_renpy_all.py');
  }

  async unpackAndDecompile(gameDir) {
    const root = this.extractor.resolveGameDir(gameDir);
    const gameSubDir = path.join(root, 'game');
    const pythonExe = this.getEmbeddedPython();
    const unpackScript = this.getUnpackerScript();

    if (!fs.existsSync(unpackScript)) {
      return { success: false, error: 'Script unpack_renpy_all.py não encontrado.' };
    }

    try {
      const args = [unpackScript, '-i', gameSubDir, '-o', gameSubDir];
      const res = spawnSync(pythonExe, args, {
        cwd: root,
        encoding: 'utf-8',
        maxBuffer: 50 * 1024 * 1024
      });

      return {
        success: res.status === 0,
        stdout: res.stdout,
        stderr: res.stderr
      };
    } catch (e) {
      return { success: false, error: e.message };
    }
  }

  getCapabilities(gameDir, exePath) {
    return {
      staticFiles: true,
      nativeLocalization: true,
      archives: true,
      compiledScripts: true,
      runtimeHook: true,
      dom: false,
      frameworkState: false,
      ocr: true,
      backupSupported: true
    };
  }

  /**
   * Extração de textos do jogo
   */
  async extract(gameDir, options = {}) {
    const res = await this.extractor.extract(gameDir, options.outJsonPath);
    return {
      success: true,
      count: res.count,
      texts: options.verifyTargetLocale ? this.readBackTargetLocale(gameDir, res.texts) : res.texts
    };
  }

  /**
   * Audit 2026-12-15: the translation lives in game/tl/pt_BR, never in the
   * game's own scripts, and the extractor skips tl on purpose. The check
   * after applying re-read the untouched English scripts and reported
   * 41595 of 45814 translations missing although they were written. When
   * the pipeline asks for the target locale, each text the tl files
   * translate (old -> new, decoded as Ren'Py does) is given back with the
   * written translation, at its own file and line.
   */
  readBackTargetLocale(gameDir, texts) {
    const tlDir = path.join(this.injector.resolveGameSubDir(gameDir), 'tl', 'pt_BR');
    const written = new Map();
    const literal = /^\s*(old|new)\s+"((?:[^"\\]|\\.)*)"\s*$/;
    const walk = dir => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) { walk(full); continue; }
        if (!entry.name.endsWith('.rpy')) continue;
        let old = null;
        for (const line of fs.readFileSync(full, 'utf8').split(/\r?\n/)) {
          const m = literal.exec(line);
          if (!m) continue;
          if (m[1] === 'old') old = unescapeRenpyString(m[2]);
          else if (old !== null) {
            if (!written.has(old)) written.set(old, unescapeRenpyString(m[2]));
            old = null;
          }
        }
      }
    };
    if (!fs.existsSync(tlDir)) return texts;
    walk(tlDir);
    return (texts || []).map(t => {
      const translated = written.get(t.original !== undefined ? t.original : t.clean);
      return translated === undefined ? t : { ...t, clean: translated, original: translated };
    });
  }

  /**
   * Validação semântica e de integridade antes da aplicação
   */
  async validate(gameDir, texts, translations) {
    return await this.validator.validate(gameDir, texts, translations);
  }

  /**
   * Aplicação da tradução gerando game/tl/pt_BR/ de forma puramente aditiva
   */
  async apply(gameDir, texts, translations, options = {}) {
    const transList = [];

    const processItem = (t, trVal) => {
      let tr = trVal;
      if (t.tokens && t.tokens.length > 0 && this.codeProtector) {
        const restored = this.codeProtector.restore(tr, t.tokens);
        tr = restored.restoredText;
      }
      tr = healRenpyVariables(t.original || t.clean, tr);
      return tr;
    };

    if (translations instanceof Map) {
      for (const t of texts) {
        const rawTr = translations.get(t.id);
        if (rawTr && rawTr !== t.clean) {
          const tr = processItem(t, rawTr);
          transList.push({
            id: t.id,
            original: t.original || t.clean,
            translated: tr,
            file: t.file,
            line: t.line,
            context: t.context,
            type: t.type
          });
        }
      }
    } else if (Array.isArray(translations)) {
      for (const item of translations) {
        const healedTr = healRenpyVariables(item.original || item.clean, item.translated);
        transList.push({
          ...item,
          original: item.original || item.clean,
          translated: healedTr
        });
      }
    } else if (translations && typeof translations === 'object') {
      for (const t of texts) {
        const rawTr = translations[t.id] || translations[t.clean];
        if (rawTr && rawTr !== t.clean) {
          const tr = processItem(t, rawTr);
          transList.push({
            id: t.id,
            original: t.original || t.clean,
            translated: tr,
            file: t.file,
            line: t.line,
            context: t.context,
            type: t.type
          });
        }
      }
    }

    if (options.skipBackup !== true) {
      const backup = this.backupLayer(gameDir, options);
      if (!backup.success) return { success: false, count: 0, filesGenerated: [], error: 'Backup failed; no files were modified: ' + backup.error };
    }
    const injectRes = await this.injector.inject(gameDir, transList, options);
    if (!injectRes.success) {
      return {
        success: false,
        error: injectRes.error || 'Falha ao injetar arquivos de tradução Ren\'Py.',
        tlDir: injectRes.tlDir,
        count: 0,
        filesGenerated: []
      };
    }

    const validRes = this.validator.validateInjection(injectRes.tlDir);
    const errors = [];
    if (!validRes.valid && validRes.errors && validRes.errors.length > 0) {
      errors.push(...validRes.errors);
    }

    // Audit 2026-12-15: the value written for each text, which may differ
    // from the provider's (common Ren'Py strings, repaired variables).
    const writtenTranslations = new Map();
    if (injectRes.written instanceof Map) {
      for (const t of transList) if (t.id && injectRes.written.has(t.original)) writtenTranslations.set(t.id, injectRes.written.get(t.original));
    }
    return {
      writtenTranslations,
      success: injectRes.success && validRes.valid,
      error: errors.length > 0 ? errors.join('; ') : undefined,
      tlDir: injectRes.tlDir,
      count: injectRes.stringsCount,
      filesGenerated: injectRes.filesGenerated,
      // The evidence `verify` compares later; without it every Ren'Py
      // translation ended as "no file was written".
      modifiedFiles: injectRes.filesGenerated,
      validation: validRes
    };
  }

  // The layer's scripts, and the .rpyc the game compiles from them, go into
  // the session: what the game already had is copied, the rest is removed on
  // restore. Scripts left by a translation without a session are ours and
  // leave first, so that they are never taken for the original.
  backupLayer(gameDir, options) {
    const planned = this.injector.layerFiles(gameDir);
    if (!this.backupManager.listSessions(gameDir).length) this.injector.removeOwnScripts(gameDir);
    return this.backupManager.createSessionBackup(gameDir, planned.filter(file => fs.existsSync(file)), {
      sessionId: options.sessionId, transactionId: options.transactionId, engine: 'renpy',
      createdFiles: planned.filter(file => !fs.existsSync(file)).map(file => path.relative(gameDir, file)),
    });
  }

  // Ren'Py takes every folder of game/tl for a language, even an empty one.
  afterRestore(gameDir) {
    this.injector.removeEmptyLayer(gameDir);
  }

  /**
   * Rollback atômico removendo game/tl/pt_BR/
   */
  async rollback(gameDir, options = {}) {
    this.runtime.removeController(gameDir);
    if (options.sessionId || this.backupManager.listSessions(gameDir).length) {
      const restored = this.backupManager.restoreSessionBackup(gameDir, options);
      if (restored.success) this.afterRestore(gameDir);
      return rollbackResult(restored, 'renpy');
    }
    // A translation made before 2026-12-23 has no session.
    return await this.injector.rollback(gameDir);
  }
}

module.exports = RenpyAdapter;
