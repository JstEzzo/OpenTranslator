/**
 * OpenTranslator — GodotAdapter
 * Adaptador oficial para jogos desenvolvidos em Godot Engine (Godot 2.x, 3.x e 4.x).
 * 
 * Capacidades:
 * - Detecção multicritério (project.godot, project.binary, *.pck, binários Godot)
 * - Extração nativa de PCK (Godot 2, 3 e 4: v0 a v4): árvores de diálogo JSON, CSV, PO, TextAssets
 * - Localização nativa via CSV (keys,en,pt_BR,...) com parser RFC-4180
 * - Localização nativa via gettext PO/MO (msgid, msgstr, msgctxt)
 * - Injeção não destrutiva em PCK com rebuild da tabela de arquivos e rollback instantâneo SHA-256
 * - Preservação estrita de quebras de linha, tags BBCode, tags de diálogo <<var>> e escapes
 * - Autocura e proteção de tokens: %s, %d, {0}, tr(), tr_n(), <<...>>
 */

const fs = require('fs');
const path = require('path');
const os = require('os');
const { randomUUID } = require('crypto');
const { listPacks, engineMajor } = require('./embeddedPck');
const Quality = require('../../core/quality/translationQuality');
const Placeholders = require('../../core/quality/placeholderIntegrityValidator');
const { spawnSync, spawn } = require('child_process');
const BaseEngineAdapter = require('../../core/detection/baseEngineAdapter');
const CodeProtector = require('../../core/quality/codeProtector');
const BackupManager = require('../../core/backup/backupManager');
const { rollbackResult } = require('../rollbackResult');
const GodotLocalizationProvider = require('./godotLocalizationProvider');
const RuntimeLayer = require('./godotRuntimeLayer');
const ScriptStrings = require('./godotScriptStrings');
const Cheats = require('./installCheats');
const Dialogic = require('./dialogicLine');
// Written when the translation installs the cheat panel, so its rollback removes only a panel it put there.
const CHEATS_MARK = 'installed-with-translation';
// The same for the runtime layer.
const LAYER_MARK = 'installed-with-translation';
const { PartialReport } = require('../../core/backup/partialApply');
const writablePackFormats = new Set([
  'godot_pck_dialogic', 'godot_pck_tsv', 'godot_pck_csv_table', 'godot_pck_scene', 'godot_pck_locale_json', 'godot_pck_dialogue_json',
  'godot_pck_translation', 'godot_pck_po'
]);

// Whether a string is a key of the game's compiled localization. The compressed
// tables of Godot keep only the hash of each key (core/string/optimized_translation.h).
function keyFinder(tables) {
  const plain = new Set(tables.filter(Array.isArray).flat());
  const hashed = tables.filter(table => !Array.isArray(table) && table.hash.length);
  const hash = (seed, bytes) => { let value = seed || 0x1000193; for (const byte of bytes) value = (Math.imul(value, 0x1000193) ^ byte) >>> 0; return value; };
  return text => {
    if (plain.has(text)) return true;
    const bytes = Buffer.from(text);
    return hashed.some(({ hash: table, buckets }) => {
      const at = table[hash(0, bytes) % table.length];
      if (at === 0xffffffff) return false;
      const key = hash(buckets[at + 1], bytes);
      for (let i = 0; i < buckets[at]; i++) if (buckets[at + 2 + i * 4] === key) return true;
      return false;
    });
  };
}

class GodotAdapter extends BaseEngineAdapter {
  constructor() {
    super("godot", "Godot Engine");
    this.codeProtector = new CodeProtector({ engine: "godot" });
    this.backupManager = new BackupManager({ backupDirName: ".opent_godot_backup" });
  }

  _findPython() {
    const { resolvePythonBinary } = require("../../utils/pythonResolver");
    return resolvePythonBinary();
  }

  checkTranslationSource(gameDir, texts) {
    const packedFiles = new Set(texts.filter(text =>
      writablePackFormats.has(text.format)
    ).map(text => text.file));
    if (!packedFiles.size) return null;
    const sessions = this.backupManager.listSessions(gameDir);
    for (const name of packedFiles) {
      const baseline = sessions.findLast(session => session.engine === 'godot' && session.files.includes(name));
      if (!baseline) continue;
      const metadata = JSON.parse(fs.readFileSync(path.join(gameDir, this.backupManager.backupDirName,
        'sessions', baseline.sessionId, 'metadata.json'), 'utf8'));
      const original = metadata.files.find(file => file.relPath === name);
      const current = path.join(gameDir, name);
      if (original && fs.statSync(current).size === original.size &&
          this.backupManager.getFileHash(current) === original.sha256) continue;
      return {
        status: 'TRANSLATION_SOURCE_ALREADY_MODIFIED',
        error: 'This Godot package differs from its original backup and may already contain translated text. Keep the current translation to play, or restore the original package in Recovery before starting a new translation.',
      };
    }
    return null;
  }

  getDetailedDeclaration() {
    return {
      engine: "godot",
      name: "Godot Engine",
      versions: ["Godot 2.x", "Godot 3.x", "Godot 4.x"],
      staticTranslation: true,
      runtimeTranslation: false,
      packagedResources: true,
      fonts: true,
      images: true,
      audio: true,
      binaryFormats: true,
      placeholders: true,
      pluralization: true
    };
  }

  getCapabilities(gameDir, exePath) {
    const findings = GodotLocalizationProvider.discover(gameDir);
    const hasNative = findings.csvFiles.length > 0 || findings.poFiles.length > 0;
    const hasPck = listPacks(gameDir).length > 0;

    return {
      staticFiles: true,
      nativeLocalization: hasNative,
      archives: hasPck,
      runtimeHook: false,
      dom: false,
      frameworkState: true,
      ocr: true,
      backupSupported: true,
      strategy: hasNative ? "Native Godot Localization (CSV / PO)" : (hasPck ? "Godot PCK Resource Injection" : "Static Scene / Resource Scanner")
    };
  }

  async detect(gameDir) {
    if (!fs.existsSync(gameDir)) return { isMatch: false, confidence: 0 };
    const files = fs.readdirSync(gameDir);
    const pckFiles = listPacks(gameDir);
    const hasPck = pckFiles.length > 0;
    const hasProjectGodot = files.some(f => f.toLowerCase() === 'project.godot' || f.toLowerCase() === 'project.binary');
    
    if (hasProjectGodot || hasPck) {
      return {
        isMatch: true,
        confidence: hasProjectGodot ? 1.0 : 0.95,
        engine: "godot",
        pckFiles
      };
    }
    return { isMatch: false, confidence: 0 };
  }

  async inspect(gameDir) {
    const findings = GodotLocalizationProvider.discover(gameDir);
    const pckFiles = listPacks(gameDir);
    
    const pckDetails = [];
    const py = this._findPython();
    const bridgeScript = path.join(__dirname, "godot_bridge.py");

    for (const pck of pckFiles) {
      const fullPath = path.join(gameDir, pck);
      try {
        const proc = spawnSync(py, [bridgeScript, "inspect", fullPath], { encoding: "utf-8", timeout: 10000 });
        if (proc.status === 0 && proc.stdout) {
          const info = JSON.parse(proc.stdout.trim());
          pckDetails.push({ name: pck, size: fs.statSync(fullPath).size, ...info });
        }
      } catch (e) {
        pckDetails.push({ name: pck, size: fs.statSync(fullPath).size, error: e.message });
      }
    }

    return {
      gameDir,
      csvFiles: findings.csvFiles,
      poFiles: findings.poFiles,
      pckFiles: pckDetails,
      hasLocalization: findings.csvFiles.length > 0 || findings.poFiles.length > 0 || pckDetails.length > 0
    };
  }

  async extract(gameDir, options = {}) {
    return this.extractTexts(gameDir, options);
  }

  async extractTexts(gameDir, options = {}) {
    const findings = GodotLocalizationProvider.discover(gameDir);
    const allTexts = [];
    // FASE 9 / PASSO 60 — escopo do METODO. O `return` do fim do metodo le
    // esta instancia, e ela precisa receber as falhas dos blocos internos.
    const accExtract = new PartialReport();
    const archiveErrors = [];

    // 1. Arquivos CSV nativos de localização soltos
    for (const csvPath of findings.csvFiles) {
      try {
        const content = fs.readFileSync(csvPath, 'utf8');
        const { header: columns, entries } = GodotLocalizationProvider.parseGodotCsv(content);
        const rows = [columns, ...entries.map(entry => [entry.key, ...columns.slice(1).map(locale => entry.translations[locale])])];
        if (rows.length > 1) {
          const header = rows[0];
          let srcCol = 1;
          for (let c = 1; c < header.length; c++) {
            if (/^(en|default|original|source)/i.test(header[c])) {
              srcCol = c;
              break;
            }
          }

          if (options.verifyTargetLocale) {
            const target = (options.tl || 'pt-BR').replace(/-/g, '_').toLowerCase();
            srcCol = header.findIndex(locale => locale.replace(/-/g, '_').toLowerCase() === target);
            if (srcCol < 1) continue;
          }
          for (let r = 1; r < rows.length; r++) {
            const row = rows[r];
            const key = row[0] || '';
            const srcText = row[srcCol];
            if (srcText && srcText.trim().length > 0) {
              const { protectedText, tokens } = this.codeProtector.protect(srcText.trim(), "godot");
              allTexts.push({
                id: `godot_csv_${path.relative(gameDir, csvPath)}_${r}`,
                file: path.relative(gameDir, csvPath).replace(/\\/g, "/"),
                key,
                keys: [key, r],
                rowIndex: r,
                sourceCol: srcCol,
                original: srcText.trim(),
                clean: srcText.trim(),
                protectedText,
                tokens,
                engine: "godot",
                format: "godot_csv"
              });
            }
          }
        }
      } catch (e) {
        if (global.log) global.log('warn', `[Godot] Falha ao ler CSV ${csvPath}: ${e.message}`);
      }
    }

    // 2. Arquivos PO gettext soltos
    for (const poPath of findings.poFiles) {
      try {
        const raw = fs.readFileSync(poPath), content = raw.toString('utf8');
        if (!Buffer.from(content, 'utf8').equals(raw)) throw new Error('the file is not UTF-8');
        // Without the header, so that adding one does not renumber the texts.
        const poEntries = GodotLocalizationProvider.parsePo(content).filter(entry => entry.msgid !== '');
        for (let i = 0; i < poEntries.length; i++) {
          const ent = poEntries[i];
          // Plural forms differ by language; they stay as they are.
          if (ent.msgid && ent.msgid.trim().length > 0 && !ent.plural && ent.from !== undefined) {
            // The check after writing asks for what the game shows: the translation.
            const text = (options.verifyTargetLocale ? ent.msgstr : ent.msgid).trim();
            const { protectedText, tokens } = this.codeProtector.protect(text, "godot");
            allTexts.push({
              id: `godot_po_${path.relative(gameDir, poPath)}_${i}`,
              file: path.relative(gameDir, poPath).replace(/\\/g, "/"),
              key: ent.msgid,
              msgctxt: ent.msgctxt || null,
              original: text,
              clean: text,
              protectedText,
              tokens,
              engine: "godot",
              format: "godot_po"
            });
          }
        }
      } catch (e) {
        if (global.log) global.log('warn', `[Godot] Falha ao ler PO ${poPath}: ${e.message}`);
      }
    }

    // 3. Arquivos PCK (extração profunda via godot_bridge.py)
    if (fs.existsSync(gameDir)) {
      const pckFiles = listPacks(gameDir);
      const py = this._findPython();
      const bridgeScript = path.join(__dirname, "godot_bridge.py");

      for (const pckName of pckFiles) {
        const pckPath = path.join(gameDir, pckName);
        const tmpOut = path.join(os.tmpdir(), `opent-godot-${randomUUID()}.json`);
        try {
          const proc = spawnSync(py, [bridgeScript, "extract", pckPath, tmpOut, options.sl || 'auto'], { encoding: "utf-8", timeout: 180000, windowsHide: true, env: { ...process.env, OT_NODE: process.execPath } });
          if (proc.error || proc.status !== 0) throw proc.error || new Error(proc.stderr || 'Godot archive bridge failed');
          if (!fs.existsSync(tmpOut)) throw new Error('Godot archive bridge did not produce extraction results');
          if (fs.existsSync(tmpOut)) {
            const result = JSON.parse(fs.readFileSync(tmpOut, "utf-8"));
            if (result.success === false || result.error) {
              const failure = new Error(result.error || 'Godot archive extraction failed');
              failure.code = result.code; throw failure;
            }
            if (result.texts && Array.isArray(result.texts)) {
              const layer = this.layerTexts(gameDir, pckPath, result, options);
              if (result.resourcesUnread) global.log?.('warn', `[Godot] ${result.resourcesUnread} recursos de ${pckName} nao puderam ser lidos; os textos deles ficam no idioma original.`);
              for (const item of [...result.texts.filter(text => !layer.keys.has(text.original) || !['godot_pck_dialogue_json', 'godot_pck_scene'].includes(text.format)), ...layer.texts]) {
                const syntax = item.format === 'godot_pck_dialogic' ? 'godot_dialogic' : 'godot';
                const { protectedText, tokens } = this.codeProtector.protect(item.original, syntax);
                item.protectedText = protectedText;
                item.tokens = tokens;
                allTexts.push(item);
              }
            }
    // FASE 9 / PASSO 60 — o .tmp da extração não removido é registrado.
    //
    // `try { fs.unlinkSync(tmpOut); } catch (_) {}` e um caso a mao: o conversor
    // em lote recusa de proposito catch vazio que divide linha com o `try`,
    // porque casar so a cauda derruba o `try` e deixa `} catch` solto.
    if (fs.existsSync(tmpOut)) {
      try { fs.unlinkSync(tmpOut); } catch (e) { accExtract.fail(tmpOut, e); }
    }
          }
        } catch (e) {
          if (global.log) global.log('warn', `[Godot] Falha na extração de ${pckName}: ${e.message}`);
          // FASE 9 / PASSO 60 — a extração deste .pck FALHOU. Era engolida e o
          // adapter devolvia `success: true`: o conteudo inteiro daquele .pck
          // sumia do UNIVERSO, e a cobertura (FASE 4) era calculada sobre o que
          // sobrou — um numero menor, e pareceria legitimo.
          accExtract.fail(pckName, e);
          archiveErrors.push({ file: pckName, code: e.code || 'PCK_EXTRACTION_FAILED', error: e.message });
          if (fs.existsSync(tmpOut)) { try { fs.unlinkSync(tmpOut); } catch (_) {} }
        }
      }
    }

    // Audit 2026-12-13: an encrypted pack is never read. Its text comes from
    // the runtime layer instead: what the running game showed on screen.
    if (archiveErrors.length && allTexts.length === 0 && archiveErrors.every(error => error.code === 'PCK_ENCRYPTED_DIRECTORY')) {
      const rows = RuntimeLayer.texts(gameDir, { applied: options.verifyTargetLocale === true });
      if (!rows.length) {
        return { success: false, status: 'RUNTIME_CAPTURE_REQUIRED',
          error: 'The resource pack is encrypted and is not read. Install the runtime layer (opentranslator runtime --game GAME --action install), ' +
            'open the game and go through its screens so it records the text it shows, then translate again.',
          errors: archiveErrors, texts: [], count: 0, universeComplete: false };
      }
      for (const row of rows) {
        const { protectedText, tokens } = this.codeProtector.protect(row.original, 'godot');
        row.protectedText = protectedText;
        row.tokens = tokens;
      }
      return { success: true, texts: rows, count: rows.length, universeComplete: false,
        coverageScope: 'Text the running game showed on screen (runtime layer); screens not yet opened are not included' };
    }
    if (archiveErrors.length && allTexts.length === 0) {
      return { success: false, status: archiveErrors[0].code, error: archiveErrors[0].error,
        errors: archiveErrors, texts: [], count: 0, universeComplete: false };
    }
    if (allTexts.length === 0 && fs.existsSync(gameDir) && fs.readdirSync(gameDir).some(f => /\.(?:exe|pck)$/i.test(f))) {
      return { success: false, status: 'STATIC_TEXT_NOT_EXPOSED',
        error: 'No supported localization text was extracted. Packed, embedded, compiled, or dynamic resources require additional tooling; this is not proof that the game has no text.',
        texts: [], count: 0, universeComplete: false };
    }
    // FASE 9 / PASSO 60 — quem decide o `success` e o relatorio.
    return accExtract.report({
      texts: allTexts,
      count: allTexts.length,
      nativeFilesCount: findings.csvFiles.length + findings.poFiles.length
    });
  }

  // Text of the scripts, and of data files where it may also be a key: the
  // pack keeps it and the runtime layer translates it on screen.
  layerTexts(gameDir, pckPath, result, options) {
    const isKey = keyFinder(result.keys || []);
    const shown = new Set([...result.uncertain || [], ...(result.candidates || []).filter(ScriptStrings.looksShown)]), constants = new Set();
    let unread = 0;
    const fd = fs.openSync(pckPath, 'r');
    try {
      for (const { path: name, offset, size } of result.scripts || []) {
        const buffer = Buffer.alloc(size);
        fs.readSync(fd, buffer, 0, size, offset);
        try {
          const strings = ScriptStrings.stringsOf(buffer, name, result.godotVersion);
          for (const text of strings.shown) shown.add(text);
          for (const text of strings.all) constants.add(text);
        } catch { unread++; }
      }
    } finally { fs.closeSync(fd); }
    if (unread) global.log?.('warn', `[Godot] ${unread} de ${result.scripts.length} scripts nao puderam ser lidos; os textos deles ficam no idioma original.`);
    // A value the scripts also spell out may be compared with it.
    const keys = new Set(result.texts.filter(text => text.format === 'godot_pck_dialogue_json' && constants.has(text.original)).map(text => text.original));
    for (const text of keys) shown.add(text);
    // "START" that is a key of the game's own localization shows the text of
    // the table, which is translated there. Replacing the key would break it.
    for (const { format, original } of result.texts) if (format === 'godot_pck_scene' && isKey(original)) keys.add(original);
    for (const text of [...shown]) if (isKey(text)) shown.delete(text);
    // Already written in the pack: the layer would only repeat it.
    for (const { original } of result.texts) if (!keys.has(original)) shown.delete(original);
    return { keys, texts: RuntimeLayer.staticTexts(gameDir, shown, { applied: options.verifyTargetLocale === true }) };
  }

  async extractResources(gameDir, options = {}) {
    return { success: true, resources: [] };
  }

  async prepareTranslation(texts, options = {}) {
    return texts.map(t => ({
      id: t.id,
      original: t.original,
      clean: t.clean || t.original,
      context: t.context || t.file
    }));
  }

  async translate(texts, engineTranslator, options = {}) {
    if (engineTranslator && typeof engineTranslator.translate === "function") {
      return await engineTranslator.translate(texts, options);
    }
    const translations = new Map();
    for (const t of texts) {
      translations.set(t.id, t.original);
    }
    return { success: true, translations };
  }

  async restorePlaceholders(translatedText, tokens) {
    return this.codeProtector.restore(translatedText, tokens);
  }

  async validate(gameDir, texts, translations) {
    return { valid: true, errors: [], warnings: [] };
  }

  async apply(gameDir, texts, translations, options = {}) {
    // The cheat panel, installed at the end, also changes override.cfg.
    const override = path.join(gameDir, 'override.cfg');
    const alsoBackUp = [...new Set([...options.alsoBackUp || [], ...fs.existsSync(override) ? [override] : []])];
    const result = await this.applyTranslations(gameDir, texts, translations, { ...options, alsoBackUp });
    // The cheat panel comes with the translation (option cheats:false turns it off) and leaves with its rollback.
    if (result && result.success && options.cheats !== false && options.skipBackup !== true) result.cheats = this.installCheats(gameDir);
    return result;
  }

  // Files that the layer and the cheat panel create; the write guard removes
  // them if the application dies half way.
  filesOutsideBackup() {
    return ['override.cfg', ...['translations.json', LAYER_MARK, 'override.cfg.original', 'ot_runtime.gd'].map(name => path.join(RuntimeLayer.FOLDER, name)),
      ...[CHEATS_MARK, 'ot_cheats.gd'].map(name => path.join(Cheats.FOLDER, name))];
  }

  installCheats(gameDir) {
    const major = engineMajor(gameDir);
    if (major && major < 4) return { installed: false, error: 'The cheat panel only runs on Godot 4' };
    try {
      const before = Cheats.status(gameDir).installed;
      const installed = Cheats.install(gameDir);
      if (!before) fs.writeFileSync(path.join(gameDir, Cheats.FOLDER, CHEATS_MARK), 'OpenTranslator\n');
      return installed;
    } catch (error) {
      global.log?.('warn', 'Cheats nao instalados: ' + error.message);
      return { installed: false, error: error.message };
    }
  }

  afterRestore(gameDir) {
    this.removeCheatsOfTranslation(gameDir);
  }

  removeCheatsOfTranslation(gameDir) {
    try {
      if (fs.existsSync(path.join(gameDir, RuntimeLayer.FOLDER, LAYER_MARK))) RuntimeLayer.uninstall(gameDir);
    } catch (error) {
      global.log?.('warn', 'Camada em tempo real nao removida: ' + error.message);
    }
    try {
      if (fs.existsSync(path.join(gameDir, Cheats.FOLDER, CHEATS_MARK))) Cheats.uninstall(gameDir);
    } catch (error) {
      global.log?.('warn', 'Cheats nao removidos: ' + error.message);
    }
  }

  async applyTranslations(gameDir, texts, translations, options = {}) {
    if (texts.length && texts.every(text => text.format === 'godot_runtime')) return this.applyRuntime(gameDir, texts, translations, options);
    const layer = texts.filter(text => text.format === 'godot_runtime');
    if (layer.length) {
      const done = await this.applyTranslations(gameDir, texts.filter(text => text.format !== 'godot_runtime'), translations,
        { ...options, alsoBackUp: this.layerFiles(gameDir) });
      if (!done.success) return done;
      const shown = this.applyRuntime(gameDir, layer, translations, { ...options, sessionId: done.sessionId, backedUp: Boolean(done.sessionId) });
      return { ...done, ...(shown.success ? {} : shown), sessionId: done.sessionId || shown.sessionId,
        count: (done.count || 0) + (shown.count || 0), modifiedFiles: [...done.modifiedFiles || [], ...shown.modifiedFiles || []] };
    }
    // Separa itens soltos e itens de PCK
    const looseTexts = [];
    const pckTextsByFile = new Map();

    for (const t of texts) {
      if (t.format && t.format.startsWith("godot_pck")) {
        const pckFile = t.file;
        if (!pckTextsByFile.has(pckFile)) pckTextsByFile.set(pckFile, []);
        pckTextsByFile.get(pckFile).push(t);
      } else {
        looseTexts.push(t);
      }
    }

    if (pckTextsByFile.size > 0) {
      if (!texts.every(text => !text.format?.startsWith('godot_pck') || writablePackFormats.has(text.format))) {
        return { success: false, status: 'PCK_REPACK_REQUIRED',
          error: 'PCK application requires a verified repacker; no game files were modified.',
          modifiedFiles: [], count: 0 };
      }
      if (!looseTexts.length) return this.applyPackedDialogue(gameDir, pckTextsByFile, translations, options);
      const packs = [...pckTextsByFile.keys()].map(name => path.join(gameDir, name));
      const loose = await this.applyTranslations(gameDir, looseTexts, translations, { ...options, alsoBackUp: [...options.alsoBackUp || [], ...packs] });
      if (!loose.success) return loose;
      const packed = this.applyPackedDialogue(gameDir, pckTextsByFile, translations, { ...options, sessionId: loose.sessionId, backedUp: true });
      return { ...loose, ...(packed.success ? {} : packed), count: loose.count + packed.count, modifiedFiles: [...loose.modifiedFiles, ...packed.modifiedFiles] };
    }

    const sessionOpts = {
      engine: "godot",
      sessionId: options.sessionId || `godot_sess_${Date.now()}`,
      transactionId: options.transactionId || `godot_tx_${Date.now()}`
    };

    let filesToBackup = [];
    if (looseTexts.length > 0) {
      const looseFiles = [...new Set(looseTexts.map(t => path.join(gameDir, t.file)))];
      filesToBackup.push(...looseFiles);
    }
    filesToBackup.push(...options.alsoBackUp || []);
    const backupRes = this.backupManager.createBackup(gameDir, filesToBackup, sessionOpts);
    if (!backupRes.success) return { success: false, status: 'BACKUP_FAILED', error: backupRes.error, modifiedFiles: [], count: 0 };
    const sessionDir = backupRes.sessionBackupDir;

    const modifiedFiles = new Set();
    let appliedCount = 0;
    const failures = [];

    // 1. Aplicação em arquivos soltos (CSV / PO)
    if (looseTexts.length > 0) {
      const byFile = new Map();
      for (const t of looseTexts) {
        if (!byFile.has(t.file)) byFile.set(t.file, []);
        byFile.get(t.file).push(t);
      }

      for (const [relFile, fileTexts] of byFile.entries()) {
        const fullPath = path.join(gameDir, relFile);
        if (!fs.existsSync(fullPath)) continue;

        const fmt = fileTexts[0].format;
        if (fmt === "godot_csv") {
          try {
            const content = fs.readFileSync(fullPath, 'utf8');
            const { header, entries } = GodotLocalizationProvider.parseGodotCsv(content);
            if (header.length > 1) {
              const target = (options.tl || 'pt-BR').replace(/-/g, '_');
              const existing = header.slice(1).find(locale => locale.replace(/-/g, '_').toLowerCase() === target.toLowerCase());
              let applied = 0;

              for (const item of fileTexts) {
                const tr = translations.get ? translations.get(item.id) : translations[item.id];
                if (tr) {
                  const row = entries[item.rowIndex - 1];
                  if (!row || row.key !== item.key || row.translations[header[item.sourceCol]]?.trim() !== item.original) {
                    throw new Error('Godot CSV source changed before application');
                  }
                  const restored = this.codeProtector.restore(tr, item.tokens || []);
                  row.translations[existing || target] = restored.restoredText;
                  applied++;
                }
              }

              if (applied) {
                if (!existing) header.push(target);
                fs.writeFileSync(fullPath, GodotLocalizationProvider.serializeGodotCsv(header, entries), 'utf8');
                modifiedFiles.add(fullPath);
                appliedCount += applied;
              }
            }
          } catch (e) {
            failures.push(`${relFile}: ${e.message}`);
            if (global.log) global.log('error', `[Godot] Erro ao aplicar no CSV ${relFile}: ${e.message}`);
          }
        } else if (fmt === "godot_po") {
          try {
            const raw = fs.readFileSync(fullPath), content = raw.toString('utf8');
            if (!Buffer.from(content, 'utf8').equals(raw)) throw new Error('the file is not UTF-8');
            const poEntries = GodotLocalizationProvider.parsePo(content);
            const changes = new Map();

            for (const item of fileTexts) {
              const tr = translations.get ? translations.get(item.id) : translations[item.id];
              const entry = tr && poEntries.find(e => e.msgid === item.key && (e.msgctxt || null) === item.msgctxt && !e.plural && e.from !== undefined);
              if (entry) changes.set(entry, this.codeProtector.restore(tr, item.tokens || []).restoredText);
            }

            if (changes.size) {
              fs.writeFileSync(fullPath, GodotLocalizationProvider.writePo(content, changes, (options.tl || 'pt_BR').replace(/-/g, '_')), 'utf8');
              modifiedFiles.add(fullPath);
              appliedCount += changes.size;
            }
          } catch (e) {
            failures.push(`${relFile}: ${e.message}`);
            if (global.log) global.log('error', `[Godot] Erro ao aplicar no PO ${relFile}: ${e.message}`);
          }
        }
      }
    }

    return {
      success: !failures.length,
      ...(failures.length ? { error: 'Not written: ' + failures.join('; ') } : {}),
      sessionId: sessionOpts.sessionId,
      sessionDir,
      modifiedFiles: Array.from(modifiedFiles),
      count: appliedCount
    };
  }

  // Writes the translations for the runtime layer and makes sure the layer is
  // installed. The pack and the executable are not touched.
  layerFiles(gameDir) {
    return [path.join(gameDir, 'override.cfg'), path.join(gameDir, RuntimeLayer.FOLDER, 'translations.json')].filter(file => fs.existsSync(file));
  }

  applyRuntime(gameDir, texts, translations, options = {}) {
    const sessionOpts = { engine: 'godot', sessionId: options.sessionId || `godot_sess_${Date.now()}`,
      transactionId: options.transactionId || `godot_tx_${Date.now()}` };
    const backupRes = options.backedUp ? { success: true }
      : this.backupManager.createBackup(gameDir, this.layerFiles(gameDir), sessionOpts);
    if (!backupRes.success) return { success: false, status: 'BACKUP_FAILED', error: backupRes.error, modifiedFiles: [], count: 0 };
    const entries = [];
    for (const text of texts) {
      const value = translations.get ? translations.get(text.id) : translations[text.id];
      if (typeof value !== 'string' || !value.trim()) continue;
      const restored = this.codeProtector.restore(value, text.tokens || []);
      if (restored.valid === false) continue;
      entries.push([text.sourceText || text.original, restored.restoredText]);
    }
    const before = RuntimeLayer.status(gameDir).installed;
    RuntimeLayer.install(gameDir);
    if (!before) fs.writeFileSync(path.join(gameDir, RuntimeLayer.FOLDER, LAYER_MARK), 'OpenTranslator\n');
    const written = RuntimeLayer.writeTranslations(gameDir, entries);
    return { success: true, sessionId: sessionOpts.sessionId, sessionDir: backupRes.sessionBackupDir,
      modifiedFiles: [written.file, path.join(gameDir, 'override.cfg')], count: written.count };
  }

  // Why a translation cannot be written in its place, [] when it can. The
  // pipeline asks before applying, so that only that line stays untranslated.
  refusedTranslation(text, translated) {
    if (!writablePackFormats.has(text.format) || translated === text.original) return [];
    const issues = [...Quality.inspect(text.original, translated).issues];
    if (!Placeholders.validate(Dialogic.maskOptions(text.original), Dialogic.maskOptions(translated)).valid) issues.push('MISSING_PLACEHOLDER');
    if (translated.includes('\0') || (text.format === 'godot_pck_tsv' && /[\r\n\t]/.test(translated))) issues.push('INVALID_CHARACTER');
    if (text.format === 'godot_pck_dialogic' && !Dialogic.fits(text.original, translated, text.linePrefix)) issues.push('DIALOGIC_SYNTAX');
    return issues;
  }

  // byFile: Map of pack name -> texts. A game may have more than one pack; all
  // are in one backup session, and a failure in one puts every pack back.
  applyPackedDialogue(gameDir, byFile, translations, options) {
    const packs = [];
    for (const [name, texts] of byFile) {
      if (!listPacks(gameDir).includes(name)) throw new Error('Unrecognized Godot pack path');
      const edits = [];
      for (const text of texts) {
        const value = translations.get ? translations.get(text.id) : translations[text.id];
        if (typeof value !== 'string' || !value.trim() || value === text.original) continue;
        const translated = this.codeProtector.restore(value, text.tokens || []).restoredText;
        if (this.refusedTranslation(text, translated).length) {
          throw new Error(`Invalid translation for Godot localization row ${text.rowIndex}`);
        }
        const { subPath, rowIndex, sourceCol, localeKey, original } = text;
        edits.push({ subPath, rowIndex, sourceCol, localeKey, original, translated });
      }
      if (edits.length) packs.push({ file: path.resolve(gameDir, name), edits });
    }
    if (!packs.length) return { success: true, count: 0, modifiedFiles: [] };
    const backup = options.backedUp ? { success: true, sessionId: options.sessionId }
      : this.backupManager.createSessionBackup(gameDir, [...packs.map(pack => pack.file), ...options.alsoBackUp || []], {
        engine: 'godot', sessionId: options.sessionId, transactionId: options.transactionId
      });
    if (!backup.success) return { success: false, count: 0, modifiedFiles: [], error: backup.error };
    const modifiedFiles = [];
    let count = 0;
    try {
      for (const { file, edits } of packs) {
        const result = this.writePack(file, edits);
        if (!result.success) throw Object.assign(new Error(result.error || 'Godot repack failed'), { code: result.code });
        modifiedFiles.push(file);
        count += result.appliedCount || 0;
      }
    } catch (error) {
      if (modifiedFiles.length || options.backedUp) this.backupManager.restoreSessionBackup(gameDir, { sessionId: backup.sessionId });
      throw error;
    }
    return { success: true, count, modifiedFiles, sessionId: backup.sessionId };
  }

  writePack(file, edits) {
    const input = path.join(os.tmpdir(), `opent-godot-${randomUUID()}.json`);
    const resultFile = input + '.result';
    try {
      fs.writeFileSync(input, JSON.stringify({ format: 'godot_pck_localization_table', edits }), { flag: 'wx' });
      const proc = spawnSync(this._findPython(), [path.join(__dirname, 'godot_bridge.py'),
        'apply', file, input, resultFile], { encoding: 'utf8', windowsHide: true, timeout: 180000, env: { ...process.env, OT_NODE: process.execPath } });
      if (proc.error || proc.status !== 0) throw proc.error || new Error(proc.stderr || 'Godot repack failed');
      return JSON.parse(fs.readFileSync(resultFile, 'utf8'));
    } finally {
      for (const temporary of [input, resultFile]) {
        if (fs.existsSync(temporary)) fs.unlinkSync(temporary);
      }
    }
  }

  async package(gameDir, options = {}) {
    return { success: true, packaged: true };
  }

  async launch(gameDir, exePath, options = {}) {
    let targetExe = exePath;
    if (!targetExe || !fs.existsSync(targetExe)) {
      const exes = fs.readdirSync(gameDir).filter(f => f.toLowerCase().endsWith(".exe"));
      if (exes.length > 0) targetExe = path.join(gameDir, exes[0]);
    }
    if (!targetExe || !fs.existsSync(targetExe)) {
      return { success: false, error: "Executável Godot não encontrado" };
    }

    try {
      const child = spawn(targetExe, [], {
        cwd: gameDir,
        detached: true,
        stdio: "ignore"
      });
      child.unref();
      return { success: true, pid: child.pid, executable: targetExe };
    } catch (e) {
      return { success: false, error: e.message };
    }
  }

  async rollback(gameDir, options = {}) {
    const result = await this.rollbackFiles(gameDir, options);
    if (result && result.success !== false) this.removeCheatsOfTranslation(gameDir);
    return result;
  }

  async rollbackFiles(gameDir, options = {}) {
    // Copies made by old versions for a separate .pck, which their own bridge undoes.
    // The copies are never erased here: a session is only consumed by its own verified restore.
    const base = path.join(gameDir, '.opent_godot_backup');
    const packs = options.sessionId || !fs.existsSync(base) ? [] : fs.readdirSync(base, { withFileTypes: true })
      .filter(entry => entry.isDirectory())
      .flatMap(entry => fs.readdirSync(path.join(base, entry.name)).filter(name => /^pck_meta_.*\.json$/.test(name)).map(name => path.join(base, entry.name, name)));
    if (!packs.length) return rollbackResult(this.backupManager.restoreSessionBackup(gameDir, options), 'godot');

    // Each copy cuts the package back to its earlier size, so the newest (largest) goes first.
    const report = new PartialReport(), restoredFiles = [];
    const metas = packs.map(meta => {
      try { return { meta, info: JSON.parse(fs.readFileSync(meta, 'utf-8')) }; }
      catch (error) { report.fail(meta, error); return { meta }; }
    }).filter(copy => copy.info).sort((a, b) => b.info.origFileSize - a.info.origFileSize);
    for (const { meta, info } of metas) {
      try {
        if (fs.statSync(info.pckPath).size < info.origFileSize) throw new Error('The package is not the one that was translated');
        const proc = spawnSync(this._findPython(), [path.join(__dirname, 'godot_bridge.py'), 'rollback', meta], { encoding: 'utf-8', timeout: 30000 });
        if (proc.error || proc.status !== 0) throw proc.error || new Error(proc.stderr || 'The old package copy was not restored');
        restoredFiles.push(info.pckPath);
        // Used once: a second run would cut a newer package.
        fs.renameSync(meta, meta + '.restored');
      } catch (error) {
        global.log?.('error', `[Godot] Falha no rollback de PCK: ${error.message}`);
        report.fail(meta, error);
      }
    }
    const loose = this.backupManager.restoreSessionBackup(gameDir, options);
    if (loose.success) restoredFiles.push(...loose.restoredFiles || []);
    else if (loose.code !== 'NO_BACKUP_SESSION') report.fail(base, new Error(loose.error));
    return report.report({ restoredFiles: [...new Set(restoredFiles)] });
  }

  async diagnose(gameDir) {
    const insp = await this.inspect(gameDir);
    return {
      engine: "godot",
      supported: true,
      hasLocalization: insp.hasLocalization,
      pckFiles: insp.pckFiles,
      csvFiles: insp.csvFiles,
      poFiles: insp.poFiles
    };
  }
}

module.exports = GodotAdapter;
