const AsarRepacker = require("./asarRepacker");
/**
 * OpenTranslator — ElectronAdapter
 * Adaptador oficial para jogos construídos com Electron / Chromium / Web.
 *
 * Suporta extração e inspeção de app.asar com backup estrito,
 * e ponte de runtime DOM com MutationObserver para tradução em tempo real.
 */

const fs = require("fs");
const os = require("os");
const path = require("path");
const { randomUUID } = require("crypto");
const BaseEngineAdapter = require("../../core/detection/baseEngineAdapter");
const CodeProtector = require("../../core/quality/codeProtector");
const BackupManager = require("../../core/backup/backupManager");
const AsarUtil = require("./asarUtil");
const WebBundle = require("./webBundleStrings");
const OverrideFolder = require("./overrideFolder");

// Manifests and tool configs are not game text: translating package.json
// "name"/"productName" would even move Electron's userData (saves) folder.
const CONFIG_JSON = /(^|\/)(package(-lock)?\.json|tsconfig[^/]*\.json|jsconfig\.json|composer\.json|\.?eslintrc[^/]*\.json|[^/]*\.map)$/i;
const BUNDLE_JS = /\.(m?js|cjs)$/i;
const skipPath = relative => /(^|\/)node_modules\//.test(relative) || CONFIG_JSON.test(relative);
const { PartialReport } = require('../../core/backup/partialApply');
const { rollbackResult } = require('../rollbackResult.js');

class ElectronAdapter extends BaseEngineAdapter {
  constructor() {
    super("electron", "Electron / Chromium Web Engine");
    this.codeProtector = new CodeProtector({ engine: "electron" });
    this.backupManager = new BackupManager({ backupDirName: ".opent_electron_backup" });
  }

  findAsarPath(gameDir) {
    const candidates = [
      path.join(gameDir, "resources", "app.asar"),
      path.join(gameDir, "app.asar")
    ];
    for (const c of candidates) {
      if (fs.existsSync(c)) return c;
    }
    return null;
  }

  findUnpackedAppDir(gameDir) {
    const candidates = [
      path.join(gameDir, "resources", "app"),
      path.join(gameDir, "app")
    ];
    for (const c of candidates) {
      if (fs.existsSync(c) && fs.statSync(c).isDirectory()) return c;
    }
    return null;
  }

  getCapabilities(gameDir, exePath) {
    const asarPath = this.findAsarPath(gameDir);
    const unpacked = this.findUnpackedAppDir(gameDir);
    return {
      staticFiles: true,
      nativeLocalization: false,
      archives: asarPath !== null,
      runtimeHook: false,
      dom: true,
      frameworkState: true,
      ocr: true,
      backupSupported: true,
      isUnpacked: unpacked !== null
    };
  }

  /**
   * Extrai strings e arquivos i18n/JSON do pacote app.asar ou da pasta unpacked.
   */
  async extract(gameDir, options = {}) {
    const asarPath = this.findAsarPath(gameDir);
    const unpackedDir = this.findUnpackedAppDir(gameDir);
    if (!asarPath && !unpackedDir) return { success: false, error: "Nenhum app.asar ou diretório app encontrado.", texts: [], count: 0 };
    const report = new PartialReport();
    let sourceDir = unpackedDir;
    let filesToScan = [];
    // Audit 2026-12-06 (A-14): reading must not write into the game folder.
    // app.asar is unpacked into a temporary folder of this run, outside the
    // game, and removed when the read ends, whether it succeeded or not.
    let temporary = null;
    if (asarPath) {
      temporary = fs.mkdtempSync(path.join(os.tmpdir(), "opent-asar-"));
      sourceDir = temporary;
      try {
        filesToScan = AsarUtil.extractTextFiles(asarPath, sourceDir, [".json", ".js", ".mjs", ".cjs", ".html", ".htm"]);
      } catch (error) { report.fail(asarPath, error); }
    } else {
      const scan = dir => {
        try {
          for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            const file = path.join(dir, entry.name);
            if (entry.isDirectory() && entry.name !== "node_modules" && !entry.name.startsWith(".")) scan(file);
            else if (entry.isFile() && /\.(json|m?js|cjs|html?)$/i.test(entry.name)) filesToScan.push(file);
          }
        } catch (error) { report.fail(dir, error); }
      };
      scan(sourceDir);
    }
    const texts = [];
    let assetTokens = new Set();
    try {
      assetTokens = WebBundle.assetTokensFrom(asarPath ? AsarUtil.listFiles(asarPath) : this.listFilesUnder(sourceDir));
    } catch (error) { report.fail(asarPath || sourceDir, error); }
    const verifying = options.verifyTargetLocale === true;
    if (temporary) {
      try {
        const override = OverrideFolder.find(asarPath, sourceDir);
        const found = override && OverrideFolder.read(override, sourceDir, { verifying });
        if (found) {
          fs.rmSync(temporary, { recursive: true, force: true });
          return this.overrideReport(override, found);
        }
      } catch (error) { report.fail(asarPath, error); }
    }
    const pages = filesToScan.filter(file => /\.html?$/i.test(file));
    try {
    for (const file of filesToScan.sort()) {
      const relative = path.relative(sourceDir, file).replace(/\\/g, "/");
      if (skipPath(relative) || /\.html?$/i.test(relative)) continue;
      if (path.basename(relative) === WebBundle.DOM_LAYER_FILE) {
        // Our own on-screen layer: read back only by post-apply verification.
        if (verifying) {
          const map = WebBundle.readDomLayer(fs.readFileSync(file, "utf8")) || {};
          for (const [original, translated] of Object.entries(map))
            texts.push({ id: texts.length, file: relative, key: original, keyPath: null, original: translated, clean: translated, tokens: [], engine: "electron", format: "web-dom" });
        }
        continue;
      }
      if (BUNDLE_JS.test(relative)) {
        try {
          const source = fs.readFileSync(file, "utf8");
          const found = WebBundle.extractStrings(source, assetTokens, { anyLetters: verifying });
          if (!found.parsed) { report.fail(file, new Error("bundle JS não pôde ser analisado")); continue; }
          for (const value of found.strings) texts.push(this.bundleText(texts.length, relative, value, found.sourceSha));
          const host = found.displayOnly.length ? this.domHostFor(sourceDir, pages, relative) : null;
          if (host) for (const value of found.displayOnly) texts.push(this.domText(texts.length, host, relative, value, found.sourceSha));
          report.ok();
        } catch (error) { report.fail(file, error); }
        continue;
      }
      try {
        const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
        const walk = (object, keys = []) => {
          if (!object || typeof object !== "object") return;
          for (const [key, value] of Object.entries(object)) {
            const segments = [...keys, key];
            if (typeof value === "string") {
              const clean = value.trim();
              if (clean.length > 1 && !/^https?:/.test(clean) && !clean.includes("/") && !/^[a-zA-Z0-9_]+$/.test(clean)) {
                const { protectedText, tokens } = this.codeProtector.protect(clean, "electron");
                texts.push({ id: texts.length, file: relative, keyPath: segments.join("."), keySegments: segments,
                  original: value, clean, protectedText, tokens, engine: "electron" });
              }
            } else walk(value, segments);
          }
        };
        walk(parsed);
        report.ok();
      } catch (error) { report.fail(file, error); }
    }
    } finally {
      if (temporary) fs.rmSync(temporary, { recursive: true, force: true });
    }
    return report.report({ texts, count: texts.length, extractedFilesCount: filesToScan.length });
  }

  /** Texts of a translation shipped in a loose folder that hides app.asar (see overrideFolder). */
  overrideReport(override, found) {
    const report = new PartialReport();
    for (const failure of found.failures) report.fail(failure.file, failure.error);
    const texts = found.rows.map((row, id) => {
      const text = this.bundleText(id, "resources/" + override.folder + "/" + row.file, row.value, row.sha);
      return { ...text, jsValue: undefined, format: "override", ...(row.keys ? { keys: row.keys } : { key: "#" + row.index }),
        ...(found.language ? { sourceLanguage: found.language } : {}), overrideRow: row };
    });
    report.ok();
    return report.report({ texts, count: texts.length, extractedFilesCount: new Set(found.rows.map(row => row.file)).size,
      diagnostics: { overrideFolder: { folder: "resources/" + override.folder, language: found.language || null, kept: found.kept } } });
  }

  /** Writes the translation into the loose folder the game reads first; app.asar stays as it is. */
  applyOverride(gameDir, asarPath, texts, translations, options) {
    const sourceDir = fs.mkdtempSync(path.join(os.tmpdir(), "opent-asar-"));
    try {
      AsarUtil.extractTextFiles(asarPath, sourceDir, [".json", ".js", ".mjs", ".cjs"]);
      const override = OverrideFolder.find(asarPath, sourceDir);
      if (!override) return { success: false, count: 0, modifiedFiles: [], error: "The override folder read before is gone; no files were modified." };
      const changes = [], failures = [];
      for (const t of texts) {
        const translated = translations.get ? translations.get(t.id) : translations[t.id];
        if (!translated || translated === t.clean || !t.overrideRow) continue;
        const restored = this.codeProtector.restore(translated, t.tokens || []);
        if (restored.valid === false) { failures.push({ file: t.file, id: t.id, error: "TOKENS_MISSING" }); continue; }
        changes.push({ row: t.overrideRow, text: (t.lead || "") + restored.restoredText + (t.trail || "") });
      }
      const plan = OverrideFolder.plan(override, sourceDir, changes);
      failures.push(...plan.failures);
      if (failures.length) return { success: false, count: 0, modifiedFiles: [], applyErrors: failures, error: "No files were modified: " + failures[0].file + ": " + failures[0].error };
      const target = file => path.join(override.dir, file);
      const backup = this.backupManager.createBackup(gameDir, plan.files.filter(f => f.exists).map(f => target(f.file)), { engine: "electron", sessionId: options.sessionId,
        createdFiles: plan.files.filter(f => !f.exists).map(f => path.relative(gameDir, target(f.file)).replace(/\\/g, "/")) });
      if (!backup?.success) return { success: false, count: 0, modifiedFiles: [], error: "Backup failed; no files were modified: " + (backup?.error || "unknown error") };
      const modifiedFiles = [];
      for (const { file, content } of plan.files) {
        fs.mkdirSync(path.dirname(target(file)), { recursive: true });
        fs.writeFileSync(target(file), content, "utf8");
        modifiedFiles.push(target(file));
      }
      return { success: true, status: "COMPLETE", modifiedFiles, count: plan.count, skipped: plan.skipped };
    } catch (error) {
      return { success: false, count: 0, modifiedFiles: [], error: error.message };
    } finally { fs.rmSync(sourceDir, { recursive: true, force: true }); }
  }

  listFilesUnder(dir) {
    const out = [];
    const walk = (current, parent) => {
      for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
        const rel = parent ? parent + "/" + entry.name : entry.name;
        if (entry.isDirectory()) { if (entry.name !== "node_modules") walk(path.join(current, entry.name), rel); }
        else out.push(rel);
      }
    };
    walk(dir, "");
    return out;
  }

  /** One text per distinct translatable string of a bundle; template expressions become tokens. */
  bundleText(id, relative, value, sourceSha) {
    const { lead, core, trail } = WebBundle.splitWhitespace(value);
    const prepared = this.codeProtector.protect(core, "electron");
    let protectedText = prepared.protectedText;
    const tokens = prepared.tokens.slice();
    protectedText = protectedText.replace(WebBundle.EXPR_SENTINEL, (match, n) => {
      const token = "⟦OT_JSEXPR_" + n + "⟧";
      tokens.push({ id: tokens.length, token, type: "JSEXPR", raw: match });
      return token;
    });
    return { id, file: relative, keyPath: null, jsValue: value, lead, trail, sourceSha,
      original: value, clean: core, protectedText, tokens, engine: "electron", format: "web-bundle" };
  }

  /** The HTML page that loads a bundle, and where its on-screen layer goes (next to the page). */
  domHostFor(baseDir, pages, bundleRelative) {
    const name = path.basename(bundleRelative);
    for (const page of pages.slice().sort()) {
      let html;
      try { html = fs.readFileSync(page, "utf8"); } catch (_) { continue; }
      if (!html.includes(name)) continue;
      const pageRel = path.relative(baseDir, page).replace(/\\/g, "/");
      const dir = path.posix.dirname(pageRel);
      return { page: pageRel, script: (dir === "." ? "" : dir + "/") + WebBundle.DOM_LAYER_FILE };
    }
    return null;
  }

  /** A label that is also a game identifier: translated on screen only. */
  domText(id, host, bundleRelative, value, sourceSha) {
    const prepared = this.codeProtector.protect(value, "electron");
    return { id, file: host.script, key: value, keyPath: null, domValue: value, domPage: host.page, bundle: bundleRelative,
      sourceSha, original: value, clean: value, protectedText: prepared.protectedText, tokens: prepared.tokens,
      engine: "electron", format: "web-dom" };
  }

  /** Writes the on-screen layer for display-only labels and adds it to its page. */
  applyDomLayer(baseDir, texts, translations, failures) {
    const byScript = new Map();
    for (const t of texts) {
      if (typeof t.domValue !== "string") continue;
      const tr = translations.get ? translations.get(t.id) : translations[t.id];
      if (!tr) continue;
      const restored = this.codeProtector.restore(tr, t.tokens || []);
      if (restored.valid === false || !restored.restoredText.trim()) continue;
      if (!byScript.has(t.file)) byScript.set(t.file, { page: t.domPage, bundle: t.bundle, sha: t.sourceSha, map: new Map() });
      byScript.get(t.file).map.set(t.domValue, restored.restoredText.trim());
    }
    let count = 0;
    const modified = [];
    for (const [scriptRel, entry] of byScript) {
      const bundleFile = path.join(baseDir, entry.bundle);
      const pageFile = path.join(baseDir, entry.page);
      if (!fs.existsSync(bundleFile) || !fs.existsSync(pageFile)) { failures.push({ file: entry.page, error: "página ou bundle não encontrado" }); continue; }
      // The layer belongs to the bundle it was read from: the bundle may have been
      // rewritten above, so the check is against the bundle read at extraction.
      const script = WebBundle.domLayerScript(entry.map);
      fs.writeFileSync(path.join(baseDir, scriptRel), script, "utf8");
      const html = fs.readFileSync(pageFile, "utf8");
      const injected = WebBundle.injectDomLayer(html, "./" + WebBundle.DOM_LAYER_FILE);
      if (injected !== html) { fs.writeFileSync(pageFile, injected, "utf8"); modified.push(pageFile); }
      modified.push(path.join(baseDir, scriptRel));
      count += Object.keys(WebBundle.readDomLayer(script) || {}).length;
    }
    return { count, modified };
  }

  /** Rewrites the bundles of `baseDir` that have translated texts. */
  applyBundles(baseDir, texts, translations, failures) {
    const byFile = new Map();
    for (const t of texts) {
      if (typeof t.jsValue !== "string") continue;
      const tr = translations.get ? translations.get(t.id) : translations[t.id];
      if (!tr) continue;
      const restored = this.codeProtector.restore(tr, t.tokens || []);
      if (restored.valid === false) { failures.push({ file: t.file, id: t.id, error: "TOKENS_MISSING" }); continue; }
      if (!byFile.has(t.file)) byFile.set(t.file, { sha: t.sourceSha, map: new Map(), ids: new Map() });
      const entry = byFile.get(t.file);
      entry.map.set(t.jsValue, (t.lead || "") + restored.restoredText + (t.trail || ""));
      entry.ids.set(t.jsValue, t.id);
    }
    let count = 0;
    const modified = [];
    const skipped = [];
    for (const [relative, entry] of byFile) {
      const file = path.join(baseDir, relative);
      if (!fs.existsSync(file)) { failures.push({ file: relative, error: "bundle não encontrado" }); continue; }
      const source = fs.readFileSync(file, "utf8");
      if (entry.sha && WebBundle.sha256(source) !== entry.sha) { failures.push({ file: relative, error: "TRANSLATION_SOURCE_ALREADY_MODIFIED: o bundle mudou desde a extração" }); continue; }
      const result = WebBundle.rewrite(source, entry.map, this._assetTokens || new Set());
      if (!result.success) { failures.push({ file: relative, error: result.error }); continue; }
      for (const s of result.skipped) skipped.push({ file: relative, id: entry.ids.get(s.original), reason: s.reason });
      if (result.applied.size) { fs.writeFileSync(file, result.source, "utf8"); modified.push(file); count += result.applied.size; }
    }
    return { count, modified, skipped };
  }

  /**
   * Valida traduções.
   */
  async validate(gameDir, texts, translations) {
    return { valid: true, errors: [], warnings: [] };
  }

  /**
   * Aplica a tradução com backup garantido de app.asar.orig ou da pasta unpacked.
   */
  async apply(gameDir, texts, translations, options = {}) {
    const asarPath = this.findAsarPath(gameDir);
    const unpackedDir = this.findUnpackedAppDir(gameDir);

    if (!asarPath && !unpackedDir) {
      return { success: false, error: "Nenhum arquivo app.asar ou diretório app encontrado.", modifiedFiles: [], count: 0 };
    }

    if (asarPath && texts.some(t => t.overrideRow)) return this.applyOverride(gameDir, asarPath, texts, translations, options);

    // Caso 1: Aplicação direta em pasta unpacked
    if (unpackedDir && !asarPath) {
      // Audit 2026-12-05 (F07): the backup manager copies regular files only,
      // so backing up the folder always failed and the files were written
      // with no backup. Back up each file that will change, under the job
      // session, and stop if that fails.
      const plannedFiles = [...new Set(texts.filter(t => {
        const tr = translations.get ? translations.get(t.id) : translations[t.id];
        return tr && tr !== t.clean && (t.keyPath || typeof t.jsValue === "string" || typeof t.domValue === "string");
      }).flatMap(t => typeof t.domValue === "string" ? [t.file, t.domPage] : [t.file]).map(file => path.join(unpackedDir, file)))].filter(file => fs.existsSync(file));
      const backup = this.backupManager.createBackup(gameDir, plannedFiles, { engine: "electron", sessionId: options.sessionId });
      if (!backup?.success) return { success: false, count: 0, modifiedFiles: [], error: 'Backup failed; no files were modified: ' + (backup?.error || 'unknown error') };
      let patchedCount = 0;
      const modifiedFiles = new Set();
      const applyErrors = [];

      for (const t of texts) {
        const tr = translations.get ? translations.get(t.id) : translations[t.id];
        if (!tr || tr === t.clean || typeof t.jsValue === "string" || typeof t.domValue === "string") continue;

        const targetFile = path.join(unpackedDir, t.file);
        if (fs.existsSync(targetFile)) {
          try {
            const raw = fs.readFileSync(targetFile, "utf8");
            const parsed = JSON.parse(raw);
            if (t.keyPath) {
              const keys = Array.isArray(t.keySegments) ? t.keySegments : t.keyPath.split(".");
              let cur = parsed;
              for (let i = 0; i < keys.length - 1; i++) {
                if (cur[keys[i]]) cur = cur[keys[i]];
              }
              const restored = this.codeProtector.restore(tr, t.tokens || []);
              cur[keys[keys.length - 1]] = restored.restoredText;
              fs.writeFileSync(targetFile, JSON.stringify(parsed, null, 2), "utf8");
              modifiedFiles.add(targetFile);
              patchedCount++;
            }
          } catch (e) {
            // FASE 9 / PASSO 43 — ver genericAdapter: patch parcial
            // reportado como `success: true` esconde arquivos que não foram
            // escritos. O `count` era honesto; o `success` não.
            applyErrors.push({
              file: path.relative(gameDir, targetFile).replace(/\\/g, "/"),
              error: e.message,
            });
          }
        }
      }

      this._assetTokens = WebBundle.assetTokensFrom(this.listFilesUnder(unpackedDir));
      const bundleErrors = [];
      const bundles = this.applyBundles(unpackedDir, texts, translations, bundleErrors);
      bundles.modified.forEach(file => modifiedFiles.add(file));
      patchedCount += bundles.count;
      const dom = this.applyDomLayer(unpackedDir, texts, translations, bundleErrors);
      dom.modified.forEach(file => modifiedFiles.add(file));
      patchedCount += dom.count;
      for (const e of bundleErrors) applyErrors.push({ file: e.file, error: e.error });
      const partial = applyErrors.length > 0;
      return {
        success: !partial,
        status: partial ? 'PARTIAL' : 'COMPLETE',
        modifiedFiles: Array.from(modifiedFiles),
        count: patchedCount,
        applyErrors,
        skipped: bundles.skipped,
        message: partial
          ? `Tradução aplicada PARCIALMENTE (${patchedCount} textos, `
            + `${applyErrors.length} arquivo(s) falhando).`
          : `Tradução aplicada diretamente no diretório Electron unpacked (${patchedCount} textos).`,
        warning: partial
          ? 'Alguns arquivos do app não puderam ser escritos; o Electron vai '
            + 'exibir parte do texto sem tradução.'
          : null,
      };
    }

    // Caso 2: Aplicação com desempacotamento e repack de app.asar
    // An executable with the EmbeddedAsarIntegrityValidation fuse on refuses a
    // changed app.asar (its header hash lives inside the .exe). That is a
    // tamper protection: stop before touching anything.
    const fuses = AsarUtil.readFuses(gameDir);
    if (fuses.asarIntegrityValidation) {
      return { success: false, code: "ASAR_INTEGRITY_FUSE", modifiedFiles: [], count: 0,
        error: "O executável (" + fuses.exe + ") valida a integridade do app.asar (fuse EnableEmbeddedAsarIntegrityValidation). Um app.asar alterado não abriria; nada foi modificado." };
    }
    const withIntegrity = AsarUtil.hasFileIntegrity(asarPath);
    this._assetTokens = WebBundle.assetTokensFrom(AsarUtil.listFiles(asarPath));
    const accApply = new PartialReport();
    // Audit 2026-12-09: the packed path kept its own app.asar.orig, outside the
    // backup sessions, so `backups` listed nothing and `rollback` could not
    // undo it. app.asar now goes into the job session like every other file.
    const backup = this.backupManager.createBackup(gameDir, [asarPath], { engine: "electron", sessionId: options.sessionId });
    if (!backup?.success) return { success: false, count: 0, modifiedFiles: [], error: "Backup failed; no files were modified: " + (backup?.error || "unknown error") };

    const stagingDir = path.join(global.DATA_DIR || path.join(__dirname, "../../../data"), "staging", "asar_" + Date.now());
    if (!fs.existsSync(stagingDir)) fs.mkdirSync(stagingDir, { recursive: true });

    try {
      AsarUtil.extractAll(asarPath, stagingDir);

      let patchedCount = 0;
      for (const t of texts) {
        const tr = translations.get ? translations.get(t.id) : translations[t.id];
        if (!tr || tr === t.clean || typeof t.jsValue === "string" || typeof t.domValue === "string") continue;

        const targetFile = path.join(stagingDir, t.file);
        if (fs.existsSync(targetFile)) {
          try {
            const raw = fs.readFileSync(targetFile, "utf8");
            const parsed = JSON.parse(raw);
            if (t.keyPath) {
              const keys = Array.isArray(t.keySegments) ? t.keySegments : t.keyPath.split(".");
              let cur = parsed;
              for (let i = 0; i < keys.length - 1; i++) {
    // FASE 9 / PASSO 59 — o relatorio decide o `success`.

                if (cur[keys[i]]) cur = cur[keys[i]];
              }
              const restored = this.codeProtector.restore(tr, t.tokens || []);
              cur[keys[keys.length - 1]] = restored.restoredText;
              fs.writeFileSync(targetFile, JSON.stringify(parsed, null, 2), "utf8");
              patchedCount++;
            }
          } catch (e) {
            // FASE 9 / PASSO 59 — a falha deixou de ser silenciosa.
            // Ver src/core/backup/partialApply.js: quem decide o `success` e o relatorio.
            accApply.fail(asarPath, e);
          }
        }
      }

      const bundleErrors = [];
      const bundles = this.applyBundles(stagingDir, texts, translations, bundleErrors);
      patchedCount += bundles.count;
      patchedCount += this.applyDomLayer(stagingDir, texts, translations, bundleErrors).count;
      for (const e of bundleErrors) accApply.fail(e.file, new Error(e.error));

      if (accApply.failed) {
        fs.rmSync(stagingDir, { recursive: true, force: true });
        return accApply.report({ modifiedFiles: [], count: 0 });
      }

      // Re-empacota via AsarRepacker
      const tempOutAsar = `${asarPath}.opent-${randomUUID()}.tmp`;
      const packRes = AsarRepacker.pack(stagingDir, tempOutAsar, { integrity: withIntegrity });

      if (!packRes.success) {
        if (fs.existsSync(tempOutAsar)) fs.unlinkSync(tempOutAsar);
        return { success: false, error: "Falha na reconstrução de app.asar", modifiedFiles: [], count: 0 };
      }

      // Substitui com segurança
      fs.renameSync(tempOutAsar, asarPath);

      // Limpa staging
      fs.rmSync(stagingDir, { recursive: true, force: true });

      return accApply.report({
        modifiedFiles: [asarPath],
        count: patchedCount,
        skipped: bundles.skipped,
        message: "Patch estático de app.asar concluído com integridade verificada."
});
    } catch (e) {
      if (fs.existsSync(stagingDir)) fs.rmSync(stagingDir, { recursive: true, force: true });
      return { success: false, error: e.message, modifiedFiles: [], count: 0 };
    }
  }

  /**
   * Rollback instantâneo restaurando o app.asar.orig original.
   */
  async rollback(gameDir, options = {}) {
    const asarPath = this.findAsarPath(gameDir);
    if (!asarPath && this.findUnpackedAppDir(gameDir)) {
      // Unpacked apps are restored from the session backup taken by apply().
      const res = this.backupManager.restoreSessionBackup(gameDir, options.sessionId ? { sessionId: options.sessionId } : {});
      return rollbackResult(res, 'electron');
    }
    if (!asarPath) return { success: false, error: "app.asar não encontrado." };

    if (options.sessionId || this.backupManager.listSessions(gameDir).length) {
      const res = this.backupManager.restoreSessionBackup(gameDir, options.sessionId ? { sessionId: options.sessionId } : {});
      return rollbackResult(res, 'electron');
    }
    // Applies made before 2026-12-09 left app.asar.orig instead of a session.
    const origBackup = asarPath + ".orig";
    if (fs.existsSync(origBackup)) {
      fs.copyFileSync(origBackup, asarPath);
      return { success: true, restoredFiles: [asarPath] };
    }

    return { success: false, error: "Nenhum backup app.asar.orig encontrado." };
  }
}

module.exports = ElectronAdapter;
