/**
 * OpenTranslator — UnityAdapter 3.0
 * Adaptador oficial para jogos desenvolvidos em Unity Engine (Mono e IL2CPP).
 * Suporte nativo a:
 * - Serialized TextAssets em .assets / resources.assets / sharedassets*.assets
 * - Dicionários offline do AutoTranslator / BepInEx
 * - Tabelas de localização CSV, JSON e Textos estruturados
 * - Preservação estrita de tokens Unity rich text (<color>, {0}, %s, \n)
 * - Backup transacional e rollback SHA-256 via BackupManager
 */

const fs = require("fs");
const path = require("path");
const os = require("os");
const { randomUUID } = require("crypto");
const { execFileSync } = require("child_process");
const BaseEngineAdapter = require("../../core/detection/baseEngineAdapter");
const CodeProtector = require("../../core/quality/codeProtector");
const BackupManager = require("../../core/backup/backupManager");
const { rollbackResult } = require('../rollbackResult.js');
const Il2cpp = require('./il2cppFormat');
const { PartialReport } = require('../../core/backup/partialApply');

class UnityAdapter extends BaseEngineAdapter {
  constructor() {
    super("unity", "Unity Engine");
    this.codeProtector = new CodeProtector("unity");
    this.backupManager = new BackupManager({ backupDirName: ".opent_unity_backup" });
    this.bridgeScript = path.resolve(__dirname, "unity_asset_bridge.py");
  }

  getDetailedDeclaration() {
    return {
      engine: "unity",
      name: "Unity Engine",
      versions: ["Unity Mono", "Unity IL2CPP", "2018.x - 2023.x", "6.x"],
      staticTranslation: true,
      runtimeTranslation: true,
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
    const bundled = path.resolve(__dirname, '../../../resources/renpy/python/python.exe');
    if (fs.existsSync(bundled)) return bundled;
    return resolvePythonBinary();
  }

  isIl2cpp(gameDir) {
    if (fs.existsSync(path.join(gameDir, "GameAssembly.dll"))) return true;
    try {
      const entries = fs.readdirSync(gameDir);
      for (const e of entries) {
        if (e.toLowerCase().endsWith("_data") && fs.existsSync(path.join(gameDir, e, "il2cpp_data"))) {
          return true;
        }
      }
    } catch (e) {}
    return false;
  }

  hasBepInEx(gameDir) {
    return fs.existsSync(path.join(gameDir, "BepInEx", "core")) ||
           fs.existsSync(path.join(gameDir, "doorstop_config.ini")) ||
           fs.existsSync(path.join(gameDir, "winhttp.dll"));
  }

  resolveUnityRoot(gameDir) {
    if (this.isIl2cpp(gameDir) || this.hasBepInEx(gameDir) || fs.existsSync(path.join(gameDir, "AutoTranslator"))) {
      return gameDir;
    }
    try {
      const entries = fs.readdirSync(gameDir, { withFileTypes: true });
      for (const e of entries) {
        if (e.isDirectory() && !e.name.startsWith(".")) {
          const sub = path.join(gameDir, e.name);
          if (this.isIl2cpp(sub) || this.hasBepInEx(sub) || fs.existsSync(path.join(sub, "AutoTranslator")) || fs.existsSync(path.join(sub, "UnityPlayer.dll"))) {
            return sub;
          }
        }
      }
    } catch (e) {}
    return gameDir;
  }

  getCapabilities(gameDir, exePath) {
    const root = this.resolveUnityRoot(gameDir);
    const isIl2cpp = this.isIl2cpp(root);
    const hasHook = !isIl2cpp && (this.hasBepInEx(root) || fs.existsSync(path.join(root, "AutoTranslator")));

    return {
      staticFiles: true,
      nativeLocalization: false,
      archives: true,
      runtimeHook: hasHook,
      dom: false,
      frameworkState: false,
      ocr: true,
      backupSupported: true,
      strategy: isIl2cpp ? "Serialized TextAsset / Localization Bridge" : (hasHook ? "BepInEx / AutoTranslator Runtime Hook" : "Serialized Asset / Text Scanner")
    };
  }

  // Undoing a translation brings back an assembly without the walking speed.
  afterRestore(gameDir) {
    require("./installSpeed").afterRestore(gameDir);
  }

  _findManagedAssembly(root) {
    try {
      const entries = fs.readdirSync(root);
      for (const e of entries) {
        if (e.toLowerCase().endsWith("_data")) {
          const managedDir = path.join(root, e, "Managed");
          if (fs.existsSync(managedDir)) {
            const candidate = path.join(managedDir, "Assembly-CSharp.dll");
            if (fs.existsSync(candidate)) return candidate;
            const dlls = fs.readdirSync(managedDir).filter(f => f.endsWith(".dll"));
            for (const d of dlls) {
              if (d.startsWith("Assembly-") || d.includes("Game") || d.includes("Main")) {
                return path.join(managedDir, d);
              }
            }
          }
        }
      }
    } catch (_) {}
    return null;
  }

  /**
   * Texts written in the game's own code, and the script fields that code only
   * shows on screen or uses as keys (their values are in the serialized assets).
   */
  _readManagedTexts(root) {
    const managedAsm = this._findManagedAssembly(root);
    if (!managedAsm || !fs.existsSync(managedAsm)) return { texts: [] };
    const output = path.join(os.tmpdir(), `opent-managed-${randomUUID()}.json`);
    try {
      execFileSync("powershell.exe", [
        "-ExecutionPolicy", "Bypass",
        "-File", path.resolve(__dirname, "cecil_bridge.ps1"),
        "-AssemblyPath", managedAsm,
        "-Mode", "extract",
        "-OutputFile", output
      ], { maxBuffer: 100 * 1024 * 1024, cwd: root, windowsHide: true });
      const result = JSON.parse(fs.readFileSync(output, "utf-8").replace(/^\uFEFF/, ""));
      if (!result.success || !Array.isArray(result.texts)) throw new Error("The managed text reader returned invalid data.");
      const file = path.relative(root, managedAsm).replace(/\\/g, "/");
      return { texts: result.texts.map(t => ({ ...t, file })), fields: { shown: result.displayFields || [], keys: result.keyFields || [] } };
    } catch (error) {
      return { texts: [], error: error.message };
    } finally {
      fs.rmSync(output, { force: true });
    }
  }

  /**
   * Extração unificada de textos de jogos Unity (Mono e IL2CPP).
   */
  async extract(gameDir, options = {}) {
    const root = this.resolveUnityRoot(gameDir);
    const isIl2cpp = this.isIl2cpp(root);
    const pyBin = this.getPythonBin();

    try {
      let rawTexts = [];
      let assetBridgeError = null;
      let diagnostics = null;
      const managed = !isIl2cpp && options.includeManagedLiterals !== false
        ? this._readManagedTexts(root) : { texts: [] };
      const fieldsFile = managed.fields ? path.join(os.tmpdir(), `opent-fields-${randomUUID()}.json`) : null;
      try {
        if (fieldsFile) fs.writeFileSync(fieldsFile, JSON.stringify(managed.fields), { encoding: "utf-8", flag: "wx" });
        const stdout = execFileSync(
          pyBin,
          [this.bridgeScript, "--game-dir", root, "--mode", "extract", "--source-language", options.sl || 'auto',
            // Post-apply verification reads translated bundle strings too.
            ...(options.verifyTargetLocale ? ["--all-strings"] : []),
            ...(fieldsFile ? ["--display-fields", fieldsFile] : [])],
          { maxBuffer: 100 * 1024 * 1024, cwd: root }
        ).toString("utf-8");

        const bridgeResult = JSON.parse(stdout);
        if (bridgeResult.success !== true || !Array.isArray(bridgeResult.texts)) {
          throw new Error(bridgeResult.error || 'Unity asset bridge returned invalid extraction data.');
        }
        rawTexts = bridgeResult.texts || [];
        diagnostics = bridgeResult.diagnostics || null;
      } catch (assetErr) {
        assetBridgeError = assetErr;
        // Keep the failure unless the managed-assembly fallback actually succeeds.
      } finally {
        if (fieldsFile) fs.rmSync(fieldsFile, { force: true });
      }

      if (!assetBridgeError) {
        rawTexts.push(...managed.texts);
        if (managed.error) diagnostics = { ...diagnostics, managedTextError: managed.error };
      }

      // IL2CPP has no managed assembly: the texts of its code are in the metadata.
      let metadata = null;
      if (isIl2cpp && options.includeManagedLiterals !== false) {
        metadata = Il2cpp.open(root, options);
        if (diagnostics?.languageTables && !options.verifyTargetLocale) {
          metadata = { ...metadata, units: Il2cpp.besideOtherLanguages(metadata.units, Il2cpp.open(root, { verifyTargetLocale: true }).units) };
        }
        rawTexts = rawTexts.concat(metadata.units.map(unit => ({ id: `il2cpp_${unit.key}`, file: unit.file, key: unit.key,
          original: unit.value, clean: unit.value, format: Il2cpp.id })));
        if (metadata.error) diagnostics = { ...diagnostics, il2cppMetadata: { code: metadata.code, error: metadata.error } };
      }

      if (!rawTexts.length) {
        let error = 'The Unity extractor found no supported text. The game may store dialogue in bundles, compiled resources or runtime UI.';
        let status = 'STATIC_TEXT_NOT_EXPOSED';
        if (assetBridgeError) {
          status = 'UNITY_ASSET_BRIDGE_FAILED';
          error = 'Could not read Unity resources: ' + assetBridgeError.message;
        } else if (diagnostics?.unityPyAvailable === false) {
          status = 'UNITYPY_REQUIRED';
          error = 'UnityPy is unavailable to the selected Python runtime. Unity serialized assets could not be scanned.';
        } else if (diagnostics?.failedAssets?.length) {
          status = 'UNITY_ASSET_READ_FAILED';
          error = `No supported text found and ${diagnostics.failedAssets.length} serialized asset files could not be read.`;
        }
        return { success: false, status, error, diagnostics, isIl2cpp, texts: [], count: 0, universeComplete: false };
      }

      const protectedTexts = [];
      for (const t of rawTexts) {
        // AutoTranslator dictionaries are "source=shown": the key stays in the
        // source language and the value is what the player sees. Post-apply
        // verification must read the shown value, like Godot's target column.
        if (options.verifyTargetLocale && t.format === "autotranslator") {
          if (typeof t.translated !== "string" || !t.translated.trim()) continue;
          const shown = t.translated.trim();
          protectedTexts.push({ ...t, clean: shown, protectedText: shown, tokens: [], engine: "unity" });
          continue;
        }
        const textToProtect = t.clean || t.original || "";
        const { protectedText, tokens } = this.codeProtector.protect(textToProtect, "unity");
        protectedTexts.push({
          ...t,
          clean: textToProtect,
          protectedText,
          tokens: tokens || [],
          engine: "unity"
        });
      }

      return {
        success: true,
        isIl2cpp,
        texts: protectedTexts,
        count: protectedTexts.length,
        diagnostics,
        universeComplete: false
      };
    } catch (err) {
      return {
        success: false,
        isIl2cpp,
        texts: [],
        count: 0,
        error: err.message
      };
    }
  }

  async validate(gameDir, texts, translations) {
    return { valid: true, errors: [], warnings: [] };
  }

  /**
   * Aplicação segura e reversível de traduções para jogos Unity.
   */
  async apply(gameDir, texts, translations, options = {}) {
const root = this.resolveUnityRoot(gameDir);
    const isIl2cpp = this.isIl2cpp(root);
    const accApply = new PartialReport();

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

        // A bundle's translation also rewrites its CRC in the Addressables
        // catalog: that file goes into the backup too.
        for (const rel of [t.file, ...(Array.isArray(t.alsoModifies) ? t.alsoModifies : [])]) {
          if (!rel) continue;
          const fullPath = path.join(root, rel);
          if (fs.existsSync(fullPath)) filesToBackupSet.add(fullPath);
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
      const backup = this.backupManager.createSessionBackup(root, filesToBackup, {
        sessionId: options.sessionId,
        transactionId: options.transactionId,
        backupId: options.backupId,
        engine: "unity"
      });
      if (!backup.success) return { success: false, count: 0, modifiedFiles: [], error: backup.error };
    }

    // 3. Separa itens de Managed Assembly (Cecil) e Assets (UnityPy)
    const managedItems = itemsToInject.filter(it => it.format === "managed_ldstr");
    const literalItems = itemsToInject.filter(it => it.format === Il2cpp.id);
    const assetItems = itemsToInject.filter(it => it.format !== "managed_ldstr" && it.format !== Il2cpp.id);
    const modifiedFiles = [];
    let totalInjected = 0;

    // Injeta Managed Assemblies
    if (managedItems.length > 0) {
      const managedAsm = this._findManagedAssembly(root);
      if (managedAsm && fs.existsSync(managedAsm)) {
          const payloadFile = path.join(os.tmpdir(), `opentranslator-managed-${randomUUID()}.json`);
        try {
          fs.writeFileSync(payloadFile, JSON.stringify({ items: managedItems }, null, 2), { encoding: "utf-8", flag: "wx" });
          const cecilScript = path.resolve(__dirname, "cecil_bridge.ps1");
          const result = execFileSync("powershell.exe", [
            "-ExecutionPolicy", "Bypass",
            "-File", cecilScript,
            "-AssemblyPath", managedAsm,
            "-Mode", "inject",
            "-PayloadFile", payloadFile
          ], { maxBuffer: 100 * 1024 * 1024, cwd: root, windowsHide: true });
          const written = JSON.parse(result.toString('utf8').replace(/^\uFEFF/, ''));
          if (!written.success || written.patchedCount !== managedItems.length) {
            throw new Error('Unity managed writer did not verify every requested text.');
          }

          modifiedFiles.push(managedAsm);
          totalInjected += written.patchedCount;
        } finally {
          if (fs.existsSync(payloadFile)) {
            try { fs.unlinkSync(payloadFile); } catch (_) {}
          }
        }
      }
    }

    if (literalItems.length > 0) {
      const metadata = Il2cpp.open(root);
      const units = new Map(metadata.units.map(unit => [unit.key, unit]));
      const changes = new Map(literalItems.map(item => {
        const unit = units.get(item.key);
        if (!unit || unit.value !== item.original) throw new Error('The IL2CPP metadata changed since extraction; extract again.');
        return [unit, item.translation];
      }));
      for (const { relative, bytes } of metadata.plan(changes)) {
        fs.writeFileSync(path.join(root, relative), bytes);
        if (!fs.readFileSync(path.join(root, relative)).equals(bytes)) throw new Error('The IL2CPP metadata was not written correctly.');
        modifiedFiles.push(path.join(root, relative));
      }
      totalInjected += changes.size;
    }

    // Injeta Assets normais
    if (assetItems.length > 0) {
      const payloadFile = path.join(os.tmpdir(), `opentranslator-unity-${randomUUID()}.json`);
      try {
        fs.writeFileSync(payloadFile, JSON.stringify({ items: assetItems }, null, 2), { encoding: "utf-8", flag: "wx" });
        const pyBin = this.getPythonBin();
        const stdout = execFileSync(
          pyBin,
          [this.bridgeScript, "--game-dir", root, "--mode", "inject", "--payload", payloadFile],
          { maxBuffer: 100 * 1024 * 1024, cwd: root }
        ).toString("utf-8");

        const res = JSON.parse(stdout);
        if (!res.success || !Number.isInteger(res.count) || res.count <= 0) {
          return { success: false, count: 0, modifiedFiles, error: res.error || 'Unity did not apply any asset translations.' };
        }
        if (res.modifiedFiles) {
          modifiedFiles.push(...res.modifiedFiles);
        }
        totalInjected += res.count;
      } finally {
        // FASE 9 / PASSO 57 — este `try` foi reconstituido. O conversor casou
        // apenas a cauda `catch (_) {}` da linha e derrubou o `try {` junto,
        // dejando `} catch` solto. Reparo manual, e por isso o lote SEMPRE
        // passa por `node --check` antes de ser considerado bom.
        if (fs.existsSync(payloadFile)) {
          try {
            fs.unlinkSync(payloadFile);
          } catch (e) {
            // FASE 9 / PASSO 57 — o payload nao saiu. Ele e um arquivo
            // temporario injected no jogo; deixar ele para tras e acumulo de
            // lixo dentro do build, e em alguns casos e lido pelo loader.
            accApply.fail(payloadFile, e);
          }
        }
      }
    }

    return accApply.report({
      modifiedFiles: modifiedFiles.length > 0 ? modifiedFiles : filesToBackup,
      count: totalInjected,
      message: `Tradução Unity aplicada com sucesso (${totalInjected} textos).`
});
  }

  async rollback(gameDir, options = {}) {
    const root = this.resolveUnityRoot(gameDir);
    const res = this.backupManager.restoreSessionBackup(root, options);
    return rollbackResult(res, this.id || this.engineId || "unknown", {
      // FASE 7 — success:true era literal, mesmo sem saber se algum arquivo
      // foi restaurado. Um rollback que "deu certo" sem tocar em nada é pior
      // do que um que falhou: o usuário acredita que o jogo voltou ao original
      // quando talvez nem tenha sido tocado.
      source: "sessionBackup",
    });
  }
}

module.exports = UnityAdapter;
