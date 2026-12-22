/**
 * OpenTranslator — GameMakerAdapter
 * Adaptador oficial para jogos desenvolvidos em GameMaker (Studio 1.4, 2.x, 2023+).
 * 
 * Capacidades:
 * - Localização em arquivos externos UTF-8 (.ini, .json, .txt, .csv)
 * - Detecção e diagnóstico seguro de data.win / game.unx / game.ios
 * - Integração limpa com ferramentas comunitárias (UndertaleModTool / UndertaleModLib)
 *   respeitando a licença GPL-3.0 (sem redistribuição ilegal embutida)
 * - Preservação estrita de codificação UTF-8 e format specifiers (%s, %d, %1, \\n)
 */

const fs = require('fs');
const path = require('path');
const BaseEngineAdapter = require('../../core/detection/baseEngineAdapter');
const CodeProtector = require('../../core/quality/codeProtector');
const BackupManager = require('../../core/backup/backupManager');
const { rollbackResult } = require('../rollbackResult.js');
// FASE 10 / D1 — o contrato de apply (filesToBackup + fileHashes).
const { startApplyContract } = require('../../core/backup/applyContract');
const { PartialReport } = require('../../core/backup/partialApply');
const DataWin = require('./dataWinFormat');
const Documents = require('../script/documentAdapter');

// Which files failed and why, in the fields the pipeline, CLI and UI read.
function withFailedFiles(accApply, report) {
  report.failedFiles = accApply.failures.map(item => ({ file: item.alvo, error: item.error }));
  if (report.failedFiles.length) {
    report.error = 'Write failed for ' + report.failedFiles.map(item => item.file + ' (' + item.error + ')').join('; ');
  }
  return report;
}

function isLocalizationFile(filename) {
  const ext = path.extname(filename).toLowerCase();
  return ['.ini', '.json', '.txt'].includes(ext) &&
    /(?:^|[_. -])(?:lang(?:uage)?s?|locali[sz](?:ation|ations|e|ed)?|strings?|dialog(?:ue)?s?|messages?|translations?)(?:[_. -]|$)/i.test(filename);
}

class GameMakerAdapter extends BaseEngineAdapter {
  constructor() {
    super("gamemaker", "GameMaker");
    // FASE 10 / D1 — este adapter é transacional.
    //
    // O opt-in é uma AFIRMAÇÃO: "todo arquivo que eu toco está no backup que
    // a transação vai fazer". `ac.finish` verifica a cada apply e devolve
    // `transactional: false` se a afirmação deixar de valer.
    //
    // `this` só existe DEPOIS de `super()`: numa classe derivada, tocar `this`
    // antes disso lança em tempo de construção.
    this.transactional = true;
    this.codeProtector = new CodeProtector({ engine: "gamemaker" });
    this.backupManager = new BackupManager({ backupDirName: ".opent_gamemaker_backup" });
  }

  getDetailedDeclaration() {
    return {
      engine: "gamemaker",
      name: "GameMaker",
      versions: ["GameMaker: Studio 1.4", "GameMaker Studio 2.x", "GameMaker 2023+"],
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

  getCapabilities(gameDir, exePath) {
    const hasDataWin = fs.existsSync(path.join(gameDir, "data.win"));
    const files = fs.existsSync(gameDir) ? fs.readdirSync(gameDir).map(f => f.toLowerCase()) : [];
    const hasExternalL10n = files.some(isLocalizationFile);

    return {
      staticFiles: hasExternalL10n || hasDataWin,
      nativeLocalization: hasExternalL10n,
      archives: false,
      runtimeHook: false,
      dom: false,
      frameworkState: false,
      ocr: true,
      backupSupported: true,
      strategy: hasExternalL10n ? "GameMaker External UTF-8 Localization" : (hasDataWin ? "GameMaker packed strings (data.win)" : "OCR Fallback")
    };
  }

  async extract(gameDir, options = {}) {
    const allTexts = [];
    // FASE 9 / PASSO 59 — escopo do METODO: os `catch` de dentro dos lacoes
    // registram nela e o `return` do fim do metodo le-a.
    const accApply = new PartialReport();
    if (!fs.existsSync(gameDir)) return { success: false, texts: [], count: 0 };

    const files = fs.readdirSync(gameDir);
    // 1. Arquivos externos comuns de texto (.ini, .json, .txt)
    for (const f of files) {
      const ext = path.extname(f).toLowerCase();
      const full = path.join(gameDir, f);
      if (isLocalizationFile(f) && fs.statSync(full).isFile()) {
        try {
          const content = fs.readFileSync(full, 'utf8');
          if (ext === ".ini") {
            const lines = content.split('\n');
            for (let i = 0; i < lines.length; i++) {
              const l = lines[i].trim();
              if (l && !l.startsWith(";") && !l.startsWith("#") && !l.startsWith("[") && l.includes("=")) {
                const parts = l.split("=");
                const key = parts[0].trim();
                const val = parts.slice(1).join("=").trim();
                if (val.length > 1 && !/^(?:true|false|null|[-+]?\d+(?:\.\d+)?)$/i.test(val)) {
                  const { protectedText, tokens } = this.codeProtector.protect(val, "gamemaker");
                  allTexts.push({
                    id: `gm_ini_${f}_${i}`,
                    file: f,
                    line: i,
                    key,
                    original: val,
                    clean: val,
                    protectedText,
                    tokens,
                    engine: "gamemaker",
                    format: "ini"
                  });
                }
              }
            }
          } else if (ext === ".json") {
            try {
              const parsed = JSON.parse(content);
              const walk = (obj, prefix = "") => {
                if (typeof obj === "string" && obj.trim().length > 1) {
                  const { protectedText, tokens } = this.codeProtector.protect(obj.trim(), "gamemaker");
                  allTexts.push({
                    id: `gm_json_${f}_${allTexts.length}`,
                    file: f,
                    key: prefix,
                    original: obj.trim(),
                    clean: obj.trim(),
                    protectedText,
                    tokens,
                    engine: "gamemaker",
                    format: "json"
                  });
                } else if (typeof obj === "object" && obj !== null) {
                  for (const [k, v] of Object.entries(obj)) walk(v, prefix ? `${prefix}.${k}` : k);
                }
              };
              walk(parsed);
            } catch (e) {
              // FASE 9 / PASSO 59 — a falha deixou de ser silenciosa.
              // Ver src/core/backup/partialApply.js: quem decide o `success` e o relatorio.
              accApply.fail(f, e);
            }
          }
        } catch (e) {
          // FASE 9 / PASSO 59 — a falha deixou de ser silenciosa.
          // Ver src/core/backup/partialApply.js: quem decide o `success` e o relatorio.
          accApply.fail(f, e);
        }
      }
    }

    // Without language files, the texts are inside the packed data file.
    if (allTexts.length === 0 && accApply.failures.length === 0 && DataWin.FILES.some(name => fs.existsSync(path.join(gameDir, name)))) {
      return Documents.extractDocument(DataWin, gameDir, options, this.codeProtector, this.id);
    }
    return accApply.report({
      texts: allTexts,
      count: allTexts.length
});
  }

  async validate(gameDir, texts, translations) {
    return { valid: true, errors: [], warnings: [] };
  }

  // An empty plan keeps the direct apply of the loose language files.
  planApply(gameDir, texts, translations, options = {}) {
    if (texts[0]?.format !== DataWin.id) return [];
    return Documents.prepare(DataWin, gameDir, texts, translations, options, this.codeProtector, this.id).outputs.map(output => output.relative);
  }

  refusedTranslation(text, translated) {
    return text.format === DataWin.id ? Documents.refusal(DataWin, text.original, translated) : [];
  }

  async apply(gameDir, texts, translations, options = {}) {
    if (texts[0]?.format === DataWin.id) {
      return Documents.applyDocument(DataWin, gameDir, texts, translations, options, this.codeProtector, this.id, this.backupManager);
    }
    // FASE 10 / D1 — o contrato de apply. Este adapter tem DOIS sítios de
    // escrita (JSON e TXT); ambos declaram o hash, porque os dois arquivos
    // precisam estar no backup para o rollback alcançar ambos.
    const ac = startApplyContract(gameDir, texts);
    // Escopo do METODO, e nao do `for`: os `catch` por arquivo e o
    // `ac.finish(accApply.report(...))` do fim precisam desta mesma instancia.
    const accApply = new PartialReport();
    const byFile = new Map();
    for (const t of texts) {
      if (!byFile.has(t.file)) byFile.set(t.file, []);
      byFile.get(t.file).push(t);
    }

    const filesToBackup = Array.from(byFile.keys()).map(rel => path.join(gameDir, rel)).filter(p => fs.existsSync(p));
    // Audit 2026-12-05 (F07): write only after a verified backup, under the
    // job session, so the pipeline rollback restores this run and no other.
    const backup = this.backupManager.createBackup(gameDir, filesToBackup, { engine: "gamemaker", sessionId: options.sessionId });
    if (!backup?.success) return { success: false, count: 0, modifiedFiles: [], error: 'Backup failed; no files were modified: ' + (backup?.error || 'unknown error') };

    const modifiedFiles = new Set();
    let appliedCount = 0;

    for (const [relFile, fileTexts] of byFile.entries()) {
      const fullPath = path.join(gameDir, relFile);
      if (!fs.existsSync(fullPath)) continue;

      const fmt = fileTexts[0].format;
      const relPath = path.relative(gameDir, fullPath).replace(/\\/g, "/");
      if (fmt === "ini") {
        // Audit 2026-12-06 (A-13): each value is found by the line it was
        // extracted from, not by its key (two sections may repeat a key);
        // only the value changes, so spacing and CRLF stay; a file without
        // changes is not rewritten; a failure is reported, never swallowed.
        try {
          const content = fs.readFileSync(fullPath, 'utf8');
          const lines = content.split('\n');
          let fileApplied = 0;
          for (const item of fileTexts) {
            const tr = translations.get ? translations.get(item.id) : translations[item.id];
            if (!tr || tr === item.original) continue;
            const index = Number.isInteger(item.line) ? item.line : Number(String(item.id).split('_').pop());
            const parts = /^([^=]*=[ \t]*)(.*?)([ \t]*\r?)$/.exec(lines[index] ?? '');
            if (!parts || parts[2] !== item.original) {
              accApply.fail(relPath + ':' + (index + 1), new Error('The source line changed since extraction'));
              continue;
            }
            const restored = this.codeProtector.restore(tr, item.tokens || []);
            lines[index] = parts[1] + restored.restoredText + parts[3];
            fileApplied++;
          }
          const saidaTxt = lines.join('\n');
          if (fileApplied && saidaTxt !== content) {
            // FASE 10 / D1 — hash declarado a partir do CONTEÚDO EM MEMÓRIA.
            fs.writeFileSync(fullPath, saidaTxt, 'utf8');
            ac.wrote(relPath, saidaTxt);
            modifiedFiles.add(fullPath);
            appliedCount += fileApplied;
          }
        } catch (e) {
          accApply.fail(relPath, e);
        }
      } else if (fmt === "json") {
        try {
          const content = fs.readFileSync(fullPath, 'utf8');
          const parsed = JSON.parse(content);
          let fileModified = false;

          const setNestedKey = (obj, keyPath, val) => {
            if (!keyPath) return;
            const parts = keyPath.split('.');
            let cur = obj;
            for (let i = 0; i < parts.length - 1; i++) {
              if (cur[parts[i]] === undefined || cur[parts[i]] === null) return;
              cur = cur[parts[i]];
            }
            cur[parts[parts.length - 1]] = val;
          };

          for (const item of fileTexts) {
            const tr = translations.get ? translations.get(item.id) : translations[item.id];
            if (tr && tr !== item.original) {
              const restored = this.codeProtector.restore(tr, item.tokens || []);
              setNestedKey(parsed, item.key, restored.restoredText);
              fileModified = true;
              appliedCount++;
            }
          }

          if (fileModified) {
            // FASE 10 / D1 — mesmo motivo do sítio TXT acima.
            const saidaJson = JSON.stringify(parsed, null, 2);
            fs.writeFileSync(fullPath, saidaJson, 'utf8');
            ac.wrote(path.relative(gameDir, fullPath).replace(/\\/g, "/"), saidaJson);
            modifiedFiles.add(fullPath);
          }
        } catch (e) {
          // FASE 9 / PASSO 57 — a falha deixou de ser silenciosa.
          // Ver src/core/backup/partialApply.js: quem decide o `success` e o relatorio.
          accApply.fail(relPath, e);
        }
      }
    }

    // FASE 10 / D1 — `PartialReport` decide a partialidade; `ac.finish`
    // acrescenta `transactional`, `filesToBackup` e `fileHashes`.
    return ac.finish(withFailedFiles(accApply, accApply.report({
      modifiedFiles: Array.from(modifiedFiles),
      count: appliedCount
    })));
  }

  async rollback(gameDir, options = {}) {
    // A named session restores only that session; without one, the newest.
    const res = this.backupManager.restoreSessionBackup(gameDir, options.sessionId ? { sessionId: options.sessionId } : {});
    return rollbackResult(res, this.id || this.engineId || "unknown");
  }
}

module.exports = GameMakerAdapter;
