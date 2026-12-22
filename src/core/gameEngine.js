/**
 * gameEngine.js — Orquestrador Central de Motores de Jogos e Ciclo de Vida
 *
 * Responsabilidades:
 * - Detecção, inspeção e despacho para adaptadores específicos de engine (RPG Maker, Ren'Py, Unity, Godot, Wolf, Unreal, etc.)
 * - Gestão de backups atômicos antes de modificações e restauração de dados originais
 * - Aplicação de fontes, patches e injeção não-destrutiva de scripts
 *
 * Camada Arquitetural:
 * Domínio / Motores de Jogos (Engine Orchestration & Patch Management)
 */

const fs = require("fs");
const path = require("path");
const os = require("os");
const { spawn } = require("child_process");

const { isJsCode, restoreEscapeCodes, getLastRealKey } = require("../engines/rpgmaker/extractor");

const { loadCfg } = require("../services/cache");

const { findDataDir, isCodeOrFormulaKey, isAudioParamKey } = require("../utils/utils");

let renpyCommon = null;
function getRenpyCommon() {
  if (!renpyCommon) {
    try {
      renpyCommon = require("../engines/renpy/renpyCommon");
    } catch (e) {
      renpyCommon = null;
    }
  }
  return renpyCommon;
}

const ENGINES_DEF = {
  mv: { label: "RPG Maker MV", js: true, icon: "🎮" },
  mz: { label: "RPG Maker MZ", js: true, icon: "🎮" },
  krkr: { label: "Kirikiri 2", js: false, icon: "✨" },
  krkrz: { label: "Kirikiri Z", js: false, icon: "✨" },
  wolf: { label: "Wolf RPG", js: false, icon: "🐺" },
  rgss: { label: "RGSS (XP/VX/Ace)", js: false, icon: "⚙" },
  unity: { label: "Unity", js: false, icon: "🌐" },
  renpy: { label: "Ren'Py Visual Novel Engine", js: false, icon: "🎭", supportStatus: "SUPPORTED" },
  python: { label: "Ren'Py Visual Novel Engine", js: false, icon: "🎭", supportStatus: "SUPPORTED" },
  unreal: { label: "Unreal Engine", js: false, icon: "🎮" },
  srpg: { label: "SRPG Studio", js: false, icon: "⚔" },
  agtk: { label: "Action Game Toolkit", js: false, icon: "🏰" },
  kmy: { label: "KMY", js: false, icon: "🔮" },
  bakin: { label: "Bakin", js: false, icon: "🎭" },
  tyrano: { label: "TyranoScript", js: true, icon: "📝" },
};

function findGameRoot(gameDir) {
  if (fs.existsSync(path.join(gameDir, "www", "data")))
    return path.join(gameDir, "www");
  return gameDir;
}

function detectEngine(exePath, exeDir) {
  const name = path.basename(exePath || "").toLowerCase();
  const dir = exeDir || (exePath ? path.dirname(exePath) : "");
  if (!dir || !fs.existsSync(dir)) {
    return "mz";
  }
  if (exePath && fs.existsSync(exePath)) {
    try {
      let buf = "";
      const fd = fs.openSync(exePath, "r");
      try {
        const buffer = Buffer.alloc(100000);
        const bytesRead = fs.readSync(fd, buffer, 0, 100000, 0);
        buf = buffer.toString("latin1", 0, bytesRead);
      } finally {
        fs.closeSync(fd);
      }
    if (
      buf.includes("RPGVXAce") ||
      buf.includes("RGSS3") ||
      buf.includes("RGSS2")
    )
      return "rgss";
    if (buf.includes("WolfRPG") || buf.includes("Wolf RPG Editor"))
      return "wolf";
    if (buf.includes("TyranoBuilder") || buf.includes("tyranoscript"))
      return "tyrano";
    if (buf.includes("UnityPlayer") || buf.includes("UnityEngine"))
      return "unity";
    if (
      buf.includes("renpy") ||
      buf.includes("Ren'Py") ||
      buf.includes("renpython")
    )
      return "renpy";
    if (buf.includes("BootKirikiriZ")) return "krkrz";
    if (buf.includes("Kirikiri") || buf.includes("TVP")) return "krkr";
    if (buf.includes("SRPG Studio") || buf.includes("SRPG")) return "srpg";
    if (buf.includes("SmileBoom") || buf.includes("ActionGameToolkit"))
      return "agtk";
    if (buf.includes("Bakin")) return "bakin";
    if (buf.includes("kmy")) return "kmy";
    if (
      buf.includes("www/") ||
      buf.includes("System.png") ||
      buf.includes("rpg_core")
    )
      return "mz";
  } catch (e) {}
  }
  try {
    const files = fs.readdirSync(dir);
    const fl = files.map((f) => f.toLowerCase());
    const hasRmmzCore = fl.some((f) => f === "rmmz_core.js") || (fl.includes("js") && fs.existsSync(path.join(dir, "js", "rmmz_core.js")));
    const hasRpgCore = fl.some((f) => f === "rpg_core.js") || (fl.includes("js") && fs.existsSync(path.join(dir, "js", "rpg_core.js"))) || (fl.includes("www") && fs.existsSync(path.join(dir, "www", "js", "rpg_core.js")));
    const hasWww = fl.some((f) => f === "www" && fs.statSync(path.join(dir, "www")).isDirectory());
    const hasRootData = fl.includes("data") && fs.existsSync(path.join(dir, "data", "System.json"));
    
    if (hasRmmzCore || (!hasWww && hasRootData)) {
      return "mz";
    }
    if (hasRpgCore || hasWww) {
      return "mv";
    }
    // Verificação Ren'Py oficial (pasta renpy/, scripts .rpy/.rpyc, pasta game/tl)
    if (
      fl.includes("renpy") ||
      fl.some((f) => f.endsWith(".rpy") || f.endsWith(".rpyc")) ||
      fs.existsSync(path.join(dir, "game", "tl"))
    )
      return "renpy";

    // Verificação em subdiretório game/
    if (fs.existsSync(path.join(dir, "game"))) {
      try {
        const gFiles = fs.readdirSync(path.join(dir, "game")).map((f) => f.toLowerCase());
        if (gFiles.some((f) => f.endsWith(".rpy") || f.endsWith(".rpyc") || f.endsWith(".rpa"))) {
          return "renpy";
        }
      } catch (e) {}
    }

    // Verificação em subpastas de primeiro nível (jogos empacotados aninhados)
    for (const f of files) {
      try {
        const sub = path.join(dir, f);
        if (fs.statSync(sub).isDirectory()) {
          if (
            fs.existsSync(path.join(sub, "renpy")) ||
            fs.existsSync(path.join(sub, "game", "tl")) ||
            (fs.existsSync(path.join(sub, "game")) &&
              fs.readdirSync(path.join(sub, "game")).some((x) => x.endsWith(".rpy") || x.endsWith(".rpyc") || x.endsWith(".rpa")))
          ) {
            return "renpy";
          }
        }
      } catch (e) {}
    }
    if (fl.some((f) => f.endsWith(".xp3"))) return "krkr";
    if (
      fl.some(
        (f) =>
          f === "game.rvproj2" || f === "game.rxproj" || f === "game.rvproj"
      )
    )
      return "rgss";
    // Verificação de dados RGSS em subdiretório Data/
    if (fs.existsSync(path.join(dir, "Data"))) {
      try {
        const sub = fs.readdirSync(path.join(dir, "Data")).map((f) => f.toLowerCase());
        if (sub.some((f) => f.endsWith(".rvdata2") || f.endsWith(".rvdata") || f.endsWith(".rxdata"))) {
          return "rgss";
        }
        if (
          sub.includes("basicdata") ||
          sub.includes("mapdata") ||
          sub.some((f) => f.endsWith(".wolf") || f === "basicdata.zip")
        ) {
          return "wolf";
        }
      } catch (e) {}
    }
    if (
      fl.some(
        (f) =>
          f.endsWith(".rgss3a") ||
          f.endsWith(".rgss2a") ||
          f.endsWith(".rgssad") ||
          f.endsWith(".rvdata2") ||
          f.endsWith(".rvdata") ||
          f.endsWith(".rxdata")
      )
    )
      return "rgss";
    if (fl.some((f) => f === "data.wolf" || f === "editor.ini"))
      return "wolf";
    if (fl.includes("unityplayer.dll") || fl.some((f) => f.toLowerCase().endsWith("_data")))
      return "unity";
    if (fl.some((f) => f.endsWith(".pck")) || fl.includes("project.godot"))
      return "godot";
    if (fl.includes("libcocos2d.dll"))
      return "cocos2dx";
    if (fl.some((f) => f === "tyranoscript" || f === "tyranobuilder.html"))
      return "tyrano";
    if (
      fl.some(
        (f) => f === "content" && fs.statSync(path.join(dir, "Content")).isDirectory()
      ) &&
      (fs.existsSync(path.join(dir, "Content", "Paks")) ||
       fs.existsSync(path.join(dir, "Content", "Localization")) ||
       fs.existsSync(path.join(dir, "Engine", "Binaries")))
    )
      return "unreal";
  } catch (e) {}
  return "unknown";
}

function getExeArch(exePath) {
  return require("./detection/executableInfo").executableBits(exePath);
}

function getHookDll(eng, exePath) {
  const arch = getExeArch(exePath);
  // RPG Maker MV e MZ utilizam patch estático nativo de JSON/plugins.js + CheatOverlay.js.
  // Injeção de DLL em executáveis NW.js (Chromium) causa crash imediato no motor.
  if (eng === "mz" || eng === "mv") {
    return null;
  }
  // Unknown/ARM64 binaries cannot use x86 or AMD64 injectors.
  if (arch === null) return null;
  // File size is not a Wolf version signature. No automatic hook without evidence.
  if (eng === "wolf") return null;
  if (eng === "krkrz") {
    return arch === 64 ? "krkrzHook64.dll" : "krkrzHook32.dll";
  }
  if (eng === "krkr") {
    return arch === 32 ? "krkr2Hook.dll" : null;
  }
  if (eng === "rgss") {
    return arch === 64 ? "RGSSHook64.dll" : "RGSSHook.dll";
  }
  if (eng === "python" || eng === "renpy") {
    return arch === 64 ? "PythonHook64.dll" : "PythonHook.dll";
  }
  if (eng === "srpg") {
    return arch === 32 ? "SRPGHook.dll" : null;
  }
  if (eng === "agtk") {
    return arch === 32 ? "AgtkHook.dll" : null;
  }
  return null;
}

function autoWrapText(text, maxChars) {
  if (!text || typeof text !== "string" || maxChars <= 0) return text;
  if (text.includes("\n")) {
    return text
      .split("\n")
      .map((line) => autoWrapText(line, maxChars))
      .join("\n");
  }
  if (text.length <= maxChars) return text;

  const tokenRegex = /(\\[A-Za-z]+\[\d+\]|\\[A-Za-z]+|[^\s\\]+|\\)/g;
  const tokens = text.match(tokenRegex) || [];

  let lines = [];
  let currentLine = "";
  let currentLength = 0;

  for (const token of tokens) {
    const tokenLen = token.length;

    if (currentLength + tokenLen + (currentLength > 0 ? 1 : 0) > maxChars) {
      if (currentLine) {
        lines.push(currentLine);
        currentLine = token;
        currentLength = tokenLen;
      } else {
        lines.push(token);
        currentLine = "";
        currentLength = 0;
      }
    } else {
      if (currentLine) {
        currentLine += " " + token;
        currentLength += 1 + tokenLen;
      } else {
        currentLine = token;
        currentLength = tokenLen;
      }
    }
  }
  if (currentLine) {
    lines.push(currentLine);
  }
  return lines.join("\n");
}

function patchGameData(gameDir, texts, translations) {
  const dataDir = findDataDir(gameDir);
  if (!dataDir) {
    const rc = getRenpyCommon();
    if (rc) {
      const rpyCount = rc.patchRpyFiles(gameDir, texts, translations);
      if (rpyCount > 0) {
        global.log("success", "Patched " + rpyCount + " textos em arquivos .rpy");
      }
      return rpyCount;
    }
    return 0;
  }

   const transByFile = new Map();
   for (const t of texts) {
     const tr = translations.get(t.id);
     if (typeof tr !== "string" || !tr || tr === t.clean || tr.trim().length === 0) continue;
     if (!t.keys) continue;
     if (!transByFile.has(t.file)) transByFile.set(t.file, new Map());
     transByFile.get(t.file).set(JSON.stringify(t.keys), {
       tr,
       clean: t.clean,
       original: t.original,
       escapeParts: t.escapeParts,
       isJsString: t.isJsString,
       jsLiteral: t.jsLiteral,
       jsIndex: t.jsIndex,
     });
   }

  let count = 0;
  for (const [file, fileTrans] of transByFile) {
    if (file === "../js/plugins.js") {
      const wwwDir = path.dirname(dataDir);
      const pluginsJsPath = path.join(wwwDir, "js", "plugins.js");
      if (fs.existsSync(pluginsJsPath)) {
        try {
          const content = fs.readFileSync(pluginsJsPath, "utf8");
          const startIdx = content.indexOf("[");
          const endIdx = content.lastIndexOf("]");
          if (startIdx >= 0 && endIdx >= 0) {
            const jsonStr = content.slice(startIdx, endIdx + 1);
            const plugins = JSON.parse(jsonStr);

            function patchParam(val, keys) {
              if (typeof val === "string" && val.length > 0) {
                if (
                  (val.startsWith("[") && val.endsWith("]")) ||
                  (val.startsWith("{") && val.endsWith("}"))
                ) {
                  try {
                    const parsed = JSON.parse(val);
                    if (parsed && typeof parsed === "object") {
                      patchParamObject(parsed, [...keys, "__json__"]);
                      return JSON.stringify(parsed);
                    }
                  } catch (e) {}
                }

                if (isJsCode(val)) {
                  const prefixStr = JSON.stringify(keys);
                  const prefix = prefixStr.slice(0, -1) + ",";
                  for (const [keyStr, entry] of fileTrans) {
                    if (
                      keyStr.startsWith(prefix) &&
                      keyStr.includes("__js__")
                    ) {
                      if (entry.isJsString) {
                        const quote = entry.jsLiteral[0];
                        let restored = restoreEscapeCodes(
                          entry.tr,
                          entry.escapeParts
                        );
                        const newLiteral =
                          quote +
                          restored.replace(
                            new RegExp("\\" + quote, "g"),
                            "\\" + quote
                          ) +
                          quote;
                        if (val.includes(entry.jsLiteral)) {
                          val = val.replace(entry.jsLiteral, newLiteral);
                          count++;
                        }
                      }
                    }
                  }
                  return val;
                }

                const rawKey = getLastRealKey(keys);
                const lastRealKey = rawKey.toLowerCase();
                const isUnsafe = isCodeOrFormulaKey(lastRealKey) || isAudioParamKey(rawKey);
                if (!isUnsafe) {
                  const lookupKey = JSON.stringify(keys);
                  if (fileTrans.has(lookupKey)) {
                    const entry = fileTrans.get(lookupKey);
                    const restored = restoreEscapeCodes(
                      entry.tr,
                      entry.escapeParts
                    );
                    if (restored !== val) {
                      val = restored;
                      count++;
                    }
                  }
                }
              }
              return val;
            }

            function patchParamObject(obj, keys) {
              if (Array.isArray(obj)) {
                obj.forEach((v, i) => {
                  obj[i] = patchParam(v, [...keys, i]);
                });
              } else if (obj && typeof obj === "object") {
                for (const k in obj) {
                  obj[k] = patchParam(obj[k], [...keys, k]);
                }
              }
            }

            plugins.forEach((p, pIdx) => {
              if (p.parameters) {
                for (const k in p.parameters) {
                  p.parameters[k] = patchParam(p.parameters[k], [
                    "__plugins__",
                    pIdx,
                    "parameters",
                    k,
                  ]);
                }
              }
            });

            const prefix = content.slice(0, startIdx);
            const suffix = content.slice(endIdx + 1);
            fs.writeFileSync(
              pluginsJsPath,
              prefix + JSON.stringify(plugins, null, 2) + suffix,
              "utf8"
            );
            global.log("info", "Arquivo de plugins patcheado: js/plugins.js");
          }
        } catch (e) {
          global.log("error", "Falha ao patchear js/plugins.js: " + e.message);
        }
      }
      continue;
    }

    // Suporte universal e seguro a plugins individuais .js via PluginSafePatcher
    if (file.startsWith("js/plugins/") && file.endsWith(".js")) {
      const wwwDir = path.dirname(dataDir);
      const pluginFilePath = path.join(wwwDir, file);
      if (fs.existsSync(pluginFilePath)) {
        try {
          const PluginSafePatcher = require("./backup/pluginSafePatcher");
          const patcher = new PluginSafePatcher();
          const transMap = new Map();
          for (const [keyStr, entry] of fileTrans) {
            if (entry && entry.tr) {
              const restored = restoreEscapeCodes(entry.tr, entry.escapeParts);
              if (entry.clean) transMap.set(entry.clean, restored);
              if (entry.original) transMap.set(entry.original, restored);
            }
          }
          const patchResult = patcher.safePatchPlugin(pluginFilePath, transMap);
          if (patchResult.success && patchResult.patchedCount > 0) {
            count += patchResult.patchedCount;
            if (global.log) global.log("info", `Plugin seguro patcheado (${patchResult.patchedCount} strings): ${file}`);
          } else if (!patchResult.success && patchResult.status === "PATCH_FAILED_SYNTAX") {
            if (global.log) global.log("warn", `Plugin ${file} rejeitado por sintaxe: ${patchResult.error}`);
          }
        } catch (e) {
          if (global.log) global.log("error", `Falha ao processar plugin seguro ${file}: ${e.message}`);
        }
      }
      continue;
    }

    // Only process JSON files in the main JSON handler
    if (file.endsWith(".json")) {
      try {
        const raw = fs.readFileSync(path.join(dataDir, file), "utf8");
        const data = JSON.parse(raw);
      let fileModified = false;
      for (const [keyStr, entry] of fileTrans) {
        const keys = JSON.parse(keyStr);
        let isJs = false;
        let realKeys = keys;
        if (
          keys.length > 0 &&
          typeof keys[keys.length - 1] === "string" &&
          keys[keys.length - 1].startsWith("__js__")
        ) {
          isJs = true;
          realKeys = keys.slice(0, -1);
        }

        let obj = data,
          success = true;
        for (let i = 0; i < realKeys.length - 1; i++) {
          const k = realKeys[i];
          if (obj && typeof obj === "object" && k in obj) obj = obj[k];
          else {
            success = false;
            break;
          }
        }
        if (!success) continue;
        const lastKey = realKeys[realKeys.length - 1];
        if (obj && typeof obj === "object" && lastKey in obj) {
          const origVal = String(obj[lastKey]).trim();
          if (
            /\.(png|jpg|jpeg|gif|bmp|webp|ogg|wav|mp3|m4a|json|efkefc|atlas|skel)$/i.test(origVal) ||
            /^(img|audio|fonts|js|data|icon|css|locales|movies)[\/\\]/i.test(origVal)
          ) {
            continue;
          }

          const parentCmd = getValueAtPath(data, realKeys.slice(0, -2));
          if (parentCmd && typeof parentCmd.code === "number") {
            const nonDialogueCodes = new Set([231, 232, 281, 241, 245, 249, 250, 132, 133, 139, 322, 323]);
            if (nonDialogueCodes.has(parentCmd.code)) {
              continue;
            }
          }

          let restored = restoreEscapeCodes(entry.tr, entry.escapeParts);

          if (isJs && entry.isJsString) {
            const originalScript = obj[lastKey];
            const quote = entry.jsLiteral[0];
            const newLiteral =
              quote +
              restored.replace(new RegExp("\\" + quote, "g"), "\\" + quote) +
              quote;
            if (originalScript.includes(entry.jsLiteral)) {
              obj[lastKey] = originalScript.replace(
                entry.jsLiteral,
                newLiteral
              );
              fileModified = true;
              count++;
            }
          } else {
            const parentCmd = getValueAtPath(data, realKeys.slice(0, -2));
            if (parentCmd && parentCmd.code === 401) {
              const cfg = loadCfg();
              const wrapLimit = parseInt(cfg.wordWrapLimit, 10) || 0;
              if (wrapLimit > 0) {
                restored = autoWrapText(restored, wrapLimit);
              }
            }
            if (restored !== obj[lastKey]) {
              obj[lastKey] = restored;
              fileModified = true;
              count++;
            }
          }
        }
      }
      if (fileModified) {
        fs.writeFileSync(
          path.join(dataDir, file),
          JSON.stringify(data, null, 4),
          "utf8"
        );
        global.log("info", `Arquivo patcheado: ${file}`);
      }
    } catch (e) {
      global.log("error", `Falha ao patchear arquivo ${file}: ${e.message}`);
    }
    }

    const normFile = file.replace(/\\/g, "/");

    // === Handler para arquivos .js de plugins individuais ===
    // DISABLED: Bug com escape de aspas — re-ativa com fix robusto
    /*
    if (normFile.startsWith("js/plugins/") && normFile.endsWith(".js")) {
      try {
        const pluginPath = path.join(findGameRoot(gameDir), normFile);
        if (fs.existsSync(pluginPath)) {
          let content = fs.readFileSync(pluginPath, "utf8");
          let fileModifiedJs = false;
          const STR_RE = /(["'])((?:[^"'\x5C]|\\.)*?)\1/g;
          let match;
          const replacements = [];
          while ((match = STR_RE.exec(content)) !== null) {
            const literal = match[0];
            const inner = match[2];
            if (!isTranslatableText(inner)) continue;

            // keys do extractor são [0, "raw", matchIndex]
            const lookupKey = JSON.stringify([0, "raw", match.index]);
            if (fileTrans.has(lookupKey)) {
              const entry = fileTrans.get(lookupKey);
              const restored = restoreEscapeCodes(entry.tr, entry.escapeParts);
              const escapedForJs = restored.replace(/\\/g, "\\\\").replace(/(["'])/g, "\\$1");
              const newLiteral = match[1] + escapedForJs + match[1];
              if (content.includes(literal)) {
                replacements.push({ old: literal, new: newLiteral });
              }
            }
          }
          for (const r of replacements) {
            content = content.replace(r.old, r.new);
            fileModifiedJs = true;
            count++;
          }
          if (fileModifiedJs) {
            fs.writeFileSync(pluginPath, content, "utf8");
            global.log("info", `Arquivo de plugin patcheado: js/plugins/${path.basename(file)}`);
          }
        }
      } catch (e) {
        global.log("error", `Falha ao patchear plugin ${file}: ${e.message}`);
      }
    }
    */

    // === Handler para arquivos .txt de tilesets ===
    if (normFile.startsWith("img/tilesets/") && normFile.endsWith(".txt")) {
      try {
        const txtPath = path.join(findGameRoot(gameDir), normFile);
        if (fs.existsSync(txtPath)) {
          const content = fs.readFileSync(txtPath, "utf8");
          const lines = content.split(/\r?\n/);
          const lookupByLineIdx = new Map();
          for (const [keyStr, entry] of fileTrans) {
            const keys = JSON.parse(keyStr);
            const lineIdx = keys[0];
            lookupByLineIdx.set(lineIdx, entry);
          }
          let modified = false;
          for (const [keyStr, entry] of fileTrans) {
            const keys = JSON.parse(keyStr);
            const lineIdx = keys[0];
            if (lookupByLineIdx.has(lineIdx)) {
              const e = lookupByLineIdx.get(lineIdx);
              const line = lines[lineIdx];
              if (!line) continue;
              const restored = restoreEscapeCodes(e.tr, e.escapeParts);
              const pipeIdx = line.indexOf('|');
              if (pipeIdx !== -1) {
                const newLine = line.substring(0, pipeIdx + 1) + restored;
                lines[lineIdx] = newLine;
                modified = true;
                count++;
              } else {
                lines[lineIdx] = restored;
                modified = true;
                count++;
              }
            }
          }
          if (modified) {
            fs.writeFileSync(txtPath, lines.join('\n'), 'utf8');
            global.log("info", `Arquivo de tileset patcheado: ${path.basename(file)}`);
          }
        }
      } catch (e) {
        global.log("error", `Falha ao patchear tileset ${file}: ${e.message}`);
      }
    }

    // === Handler para arquivos .csv ===
    if (normFile.endsWith(".csv")) {
      try {
        const csvPath = path.join(dataDir, file);
        if (fs.existsSync(csvPath)) {
          const buf = fs.readFileSync(csvPath);
          let encoding = "utf8";
          let content = "";
          let hasBom = false;

          if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) {
            encoding = "utf16le";
            content = buf.toString("utf16le");
            hasBom = true;
          } else if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) {
            encoding = "utf8";
            content = buf.toString("utf8");
            hasBom = true;
          } else {
            content = buf.toString("utf8");
          }

          // Parser RFC 4180 robusto para linhas e campos
          const rows = [];
          let currentRow = [];
          let currentField = "";
          let inQuotes = false;
          for (let i = 0; i < content.length; i++) {
            const c = content[i];
            const next = content[i + 1];
            if (inQuotes) {
              if (c === '"') {
                if (next === '"') {
                  currentField += '"';
                  i++;
                } else {
                  inQuotes = false;
                }
              } else {
                currentField += c;
              }
            } else {
              if (c === '"') {
                inQuotes = true;
              } else if (c === ',') {
                currentRow.push(currentField);
                currentField = "";
              } else if (c === '\r') {
                if (next === '\n') i++;
                currentRow.push(currentField);
                rows.push(currentRow);
                currentRow = [];
                currentField = "";
              } else if (c === '\n') {
                currentRow.push(currentField);
                rows.push(currentRow);
                currentRow = [];
                currentField = "";
              } else {
                currentField += c;
              }
            }
          }
          if (currentField || currentRow.length > 0) {
            currentRow.push(currentField);
            rows.push(currentRow);
          }
          if (rows.length === 0) continue;

          const header = rows[0];
          const textColIdx = header.findIndex(h => {
            const cleanH = h.replace(/^\uFEFF/, '').trim();
            return cleanH === "本文" || cleanH.toLowerCase() === "text" || cleanH.toLowerCase() === "memo" || cleanH.toLowerCase() === "message" || cleanH.toLowerCase() === "dialogue";
          });
          if (textColIdx === -1) continue;

          let modified = false;
          for (const [keyStr, entry] of fileTrans) {
            const keys = JSON.parse(keyStr);
            const lineIdx = keys[0];
            const colIdx = keys[1];
            if (colIdx !== textColIdx) continue;
            if (lineIdx < rows.length) {
              const cols = rows[lineIdx];
              if (cols && cols.length > colIdx) {
                const restored = restoreEscapeCodes(entry.tr, entry.escapeParts);
                cols[colIdx] = restored;
                modified = true;
                count++;
              }
            }
          }

          if (modified) {
            // Re-serializa CSV formatando campos com aspas se necessário
            const csvOutput = rows.map(r => r.map(f => {
              if (typeof f !== "string") f = String(f || "");
              if (f.includes('"') || f.includes(',') || f.includes('\n') || f.includes('\r')) {
                return '"' + f.replace(/"/g, '""') + '"';
              }
              return f;
            }).join(",")).join("\r\n");

            if (encoding === "utf16le") {
              const bom = Buffer.from([0xff, 0xfe]);
              const body = Buffer.from(csvOutput.replace(/^\uFEFF/, ''), "utf16le");
              fs.writeFileSync(csvPath, Buffer.concat([bom, body]));
            } else if (hasBom) {
              const bom = Buffer.from([0xef, 0xbb, 0xbf]);
              const body = Buffer.from(csvOutput.replace(/^\uFEFF/, ''), "utf8");
              fs.writeFileSync(csvPath, Buffer.concat([bom, body]));
            } else {
              fs.writeFileSync(csvPath, csvOutput, "utf8");
            }
            global.log("info", `Arquivo CSV patcheado (${encoding}): ${file}`);
          }
        }
      } catch (e) {
        global.log("error", `Falha ao patchear CSV ${file}: ${e.message}`);
      }
    }

    // === Handler para index.html ===
    if (normFile.endsWith("index.html")) {
      try {
        const htmlPath = path.join(findGameRoot(gameDir), normFile);
        if (fs.existsSync(htmlPath)) {
          let content = fs.readFileSync(htmlPath, "utf8");
          let modified = false;
          for (const [keyStr, entry] of fileTrans) {
            const keys = JSON.parse(keyStr);
            if (keys[0] === "title") {
              const restored = restoreEscapeCodes(entry.tr, entry.escapeParts);
              content = content.replace(/<title>[\s\S]*?<\/title>/i, `<title>${restored}</title>`);
              modified = true;
              count++;
            }
          }
          if (modified) {
            fs.writeFileSync(htmlPath, content, "utf8");
            global.log("info", `Título do HTML patcheado: ${file}`);
          }
        }
       } catch (e) {
         global.log("error", `Falha ao patchear HTML ${file}: ${e.message}`);
       }
     }

     // === Handler para arquivos .rpy (Ren'Py) ===
     if (normFile.endsWith(".rpy")) {
       const rc = getRenpyCommon();
       if (rc) {
         const rpyTexts = texts.filter(
           (t) =>
             t.file === file &&
             typeof t.raw === "string" &&
             t.raw.trim().length > 0
         );
         if (rpyTexts.length > 0) {
           try {
             let content = fs.readFileSync(file, "utf8");
             let modified = false;
             for (const t of rpyTexts) {
               const tr = translations.get(t.id);
               if (!tr || typeof tr !== "string" || tr === t.clean) continue;
               const searchDq = '"' + t.raw + '"';
               const searchSq = "'" + t.raw + "'";
               if (content.includes(searchDq)) {
                 const formatted = rc.formatRenpyStringLiteral
                   ? rc.formatRenpyStringLiteral(tr)
                   : '"' + tr.replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"';
                 content = content.split(searchDq).join(formatted);
                 count++;
                 modified = true;
               } else if (content.includes(searchSq)) {
                 const formattedSq =
                   "'" +
                   tr.replace(/\\/g, "\\\\").replace(/'/g, "\\'") +
                   "'";
                 content = content.split(searchSq).join(formattedSq);
                 count++;
                 modified = true;
               }
             }
             if (modified) {
               fs.writeFileSync(file, content, "utf8");
             }
           } catch (e) {
             global.log("error", `Falha ao patchear ${file}: ${e.message}`);
           }
         }
       }
     }
    }
   global.log("success", "Patched " + count + " texts");
   return count;
}

function backupGameData(gameDir) {
  const dataDir = findDataDir(gameDir);
  if (!dataDir) return '';
  try { return require('./backup/legacyGameRestore').backupGameData(dataDir); }
  catch (err) {
    if (typeof global.log === 'function') global.log('error', 'Backup nao confirmado: ' + err.message);
    return '';
  }
}

function restoreGameData(bakDir) {
  return require('./backup/legacyGameRestore').restoreGameData(bakDir);
}

function restoreOldestBackup(gameDir, sessionRef = {}) {
  try {
    const BackupManager = require("./backup/backupManager");
    const bm = new BackupManager();
    const res = bm.restoreSessionBackup(gameDir, sessionRef);
    if (res.success) {
      if (global.log) global.log("info", `Rollback transacional concluído (${res.restoredCount} arquivos) para ${res.sessionId || "sessão ativa"}`);
      return true;
    }
  } catch (e) {}

  const dataDir = findDataDir(gameDir);
  if (!dataDir) return false;
  const parentDir = path.dirname(dataDir);
  const baseName = path.basename(dataDir);

  try {
    const items = fs.readdirSync(parentDir);
    const backups = [];
    for (const item of items) {
      const fullPath = path.join(parentDir, item);
      if (fs.statSync(fullPath).isDirectory()) {
        const match = item.match(new RegExp("^" + baseName + "_bak_(\\d+)$"));
        if (match) {
          backups.push({
            path: fullPath,
            timestamp: parseInt(match[1], 10),
          });
        }
      }
    }

    if (backups.length > 0) {
      backups.sort((a, b) => a.timestamp - b.timestamp);
      const oldestBak = backups[0].path;
      global.log(
        "info",
        "Self-Healing: Restaurando backup anterior não-restaurado: " +
          path.basename(oldestBak)
      );

      const restored = restoreGameData(oldestBak);
      if (!restored.ok) {
        global.log('error', 'Auto-restauracao incompleta: ' + restored.error);
        return false;
      }
      return true;
    }
  } catch (e) {
    global.log("warn", "Falha ao processar auto-restauração de backup: " + e.message);
  }
}

function checkProcessRunning() {
  if (!global.launchedProc) return { key: null, running: false, exitCode: null };
  try {
    const ec = global.launchedProc.exitCode;
    return ec === null
      ? { key: global.launchedKey, running: true, exitCode: null }
      : { key: null, running: false, exitCode: ec };
  } catch (e) {
    return { key: null, running: false, exitCode: null };
  }
}

// Audit 2026-12-06: the app window is a browser, so a dropped file reaches
// the UI with its name only. The folder it was dragged from is almost always
// open in File Explorer (or is the desktop), so those are searched first.
function explorerFolders() {
  if (process.platform !== "win32") return Promise.resolve([]);
  return new Promise((resolve) => {
    const { execFile } = require("child_process");
    execFile("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command",
      "(New-Object -ComObject Shell.Application).Windows() | ForEach-Object { try { $_.Document.Folder.Self.Path } catch {} }"],
      { timeout: 5000, windowsHide: true }, (error, stdout) => {
        const folders = String(stdout || "").split(/\r?\n/).map((line) => line.trim())
          .filter((line) => line && path.isAbsolute(line));
        resolve(folders);
      });
  });
}

const HELPER_EXECUTABLE = /^(unitycrashhandler|crashpad|crash_?reporter|notification_helper|unins\d*|uninstall|setup|vc_?redist|dxsetup|dxwebsetup|config|launcher_?helper)/i;

// The executable that starts the game in a dropped folder, or null when the
// folder does not make the choice clear.
function pickGameExecutable(dir) {
  let names;
  try { names = fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isFile()).map((e) => e.name); }
  catch { return null; }
  const exes = names.filter((n) => /\.exe$/i.test(n) && !HELPER_EXECUTABLE.test(n));
  if (exes.length === 1) return path.join(dir, exes[0]);
  const game = exes.find((n) => n.toLowerCase() === "game.exe");
  if (game) return path.join(dir, game);
  const folderName = path.basename(dir).toLowerCase();
  const named = exes.filter((n) => path.basename(n, path.extname(n)).toLowerCase() === folderName);
  if (named.length === 1) return path.join(dir, named[0]);
  if (!exes.length) {
    const html = names.find((n) => n.toLowerCase() === "index.html");
    if (html) return path.join(dir, html);
  }
  return null;
}

async function findGameOnDisk(fileName, options = {}) {
  const fsp = fs.promises;
  if (typeof fileName !== "string" || !fileName || path.basename(fileName) !== fileName ||
      fileName === "." || fileName === "..") return [];
  const wantDirectory = options.directory === true;
  const opened = Array.isArray(options.explorerFolders) ? options.explorerFolders : await explorerFolders();
  const desktops = [path.join(os.homedir(), "Desktop"),
    process.env.PUBLIC ? path.join(process.env.PUBLIC, "Desktop") : null].filter(Boolean);
  // [folder, how many levels below it to look]. A file dragged from an open
  // Explorer window sits right in it; the other roots keep the old reach.
  const roots = [
    ...opened.map((dir) => [dir, 0]),
    ...desktops.map((dir) => [dir, 4]),
    [path.resolve(global.ROOT, ".."), 4],
    [path.resolve(global.ROOT, "..", ".."), 4],
    ...(Array.isArray(options.extraRoots) ? options.extraRoots.map((dir) => [dir, 4]) : []),
  ];
  const results = [];
  const visited = new Set();
  const key = (value) => process.platform === "win32" ? path.resolve(value).toLowerCase() : path.resolve(value);

  async function scan(dir, depth, maxDepth) {
    const own = path.join(dir, fileName);
    try {
      const st = await fsp.stat(own).catch(() => null);
      if (st && (wantDirectory ? st.isDirectory() : st.isFile())) {
        results.push({
          name: wantDirectory ? fileName : path.basename(dir),
          exePath: own,
          // FASE 7 / PASSO 32 — no engine default; detection fills it below.
          engine: null,
          engineDetected: false,
          isDirectory: wantDirectory,
          size: wantDirectory ? 0 : st.size,
          mtime: st.mtimeMs,
        });
        return;
      }
    } catch (er) {
      logWarn(`[findGameOnDisk] Falha ao verificar ${dir}: ${er.message}`);
    }
    if (depth >= maxDepth) return;
    let entries;
    try { entries = await fsp.readdir(dir, { withFileTypes: true }); }
    catch (e) { logWarn(`[findGameOnDisk] Falha ao ler diretório ${dir}: ${e.message}`); return; }
    for (const e of entries) {
      if (!e.isDirectory() || e.isSymbolicLink() || e.name.startsWith(".")) continue;
      const sub = path.join(dir, e.name);
      if (visited.has(key(sub))) continue;
      visited.add(key(sub));
      await scan(sub, depth + 1, maxDepth);
    }
  }

  for (const [root, maxDepth] of roots) {
    try {
      if (!(await fsp.stat(root).catch(() => null))) continue;
      await scan(root, 0, maxDepth);
    } catch (e) {
      logWarn(`[findGameOnDisk] Falha na varredura da raiz ${root}: ${e.message}`);
    }
  }
  const seen = new Set();
  const unique = results.filter((r) => {
    if (seen.has(key(r.exePath))) return false;
    seen.add(key(r.exePath));
    return true;
  });

  // ------------------------------------------------------------------
  // FASE 7 / PASSO 32 — A BUSCA NO DISCO DETECTA O MOTOR DE VERDADE
  //
  // Cada jogo encontrado era rotulado `engine: "mz"` sem qualquer verificação:
  //
  //     results.push({ name: e.name, exePath: target, engine: "mz", ... });
  //
  // A UI exibe esse campo. O usuário abria um jogo RenPy e via "MZ" no cartão,
  // e tudo a partir daí — adapter escolhido, extractor, estratégia de
  // tradução — partia de um motor inventado. Não era um default visual: era um
  // default que decidia o fluxo.
  //
  // Agora cada jogo passa pelo `EngineDetector` real. Quando a detecção não
  // tem confiança suficiente, o campo diz `unknown` e a confiança é
  // propagada, para que a UI possa dizer "não identificado" em vez de mentir.
  // ------------------------------------------------------------------
  const EngineDetector = require('./detection/engineDetector');
  const MIN_CONFIDENCE_TO_LABEL = 0.5;

  const enriched = [];
  for (const r of unique) {
    let engine = 'unknown';
    let confidence = 0;
    let engineVersion = 'unknown';
    let evidence = null;
    try {
      const det = await EngineDetector.detect(r.exePath);
      engine = det && det.engine ? det.engine : 'unknown';
      confidence = det && typeof det.confidence === 'number' ? det.confidence : 0;
      engineVersion = (det && det.engineVersion) || 'unknown';
      evidence = (det && det.evidence) || null;
      if (confidence < MIN_CONFIDENCE_TO_LABEL) {
        engine = 'unknown';
      }
    } catch (e) {
      logWarn(`[findGameOnDisk] Detecção falhou para ${r.exePath}: ${e.message}`);
      engine = 'unknown';
      confidence = 0;
    }
    enriched.push({
      ...r,
      engine,
      engineVersion,
      engineConfidence: confidence,
      engineEvidence: evidence,
      engineDetected: engine !== 'unknown',
    });
  }
  return enriched;
}

async function runPythonScript(scriptPath, args) {
  const localPython = path.join(
    global.ROOT,
    "resources",
    "renpy",
    "python",
    "python.exe"
  );
  const pythonCmds = [];
  if (fs.existsSync(localPython)) {
    pythonCmds.push(localPython);
  }
  pythonCmds.push("python", "python3", "py");

  let lastError = null;
  for (const cmd of pythonCmds) {
    try {
      const output = await new Promise((resolve, reject) => {
        const proc = spawn(cmd, [scriptPath, ...args], { timeout: 60000 });
        let stdout = "";
        let stderr = "";
        proc.stdout.on("data", (d) => (stdout += d));
        proc.stderr.on("data", (d) => (stderr += d));
        proc.on("error", (err) => reject(err));
        proc.on("exit", (code) => {
          if (code === 0) resolve(stdout || "Done");
          else reject(Object.assign(new Error(stderr || `Python exit code ${code}`), { ran: true }));
        });
      });
      return output;
    } catch (e) {
      // The script ran and failed: another Python would only hide the reason.
      if (e.ran) throw e;
      lastError = e;
    }
  }
  throw new Error(
    `Python não foi encontrado ou falhou ao executar. Erro: ${
      lastError ? lastError.message : "Desconhecido"
    }`
  );
}

function getValueAtPath(obj, pathArr) {
  let cur = obj;
  for (const key of pathArr) {
    if (cur && typeof cur === "object" && key in cur) cur = cur[key];
    else return undefined;
  }
  return cur;
}

module.exports = {
  ENGINES_DEF,
  findDataDir,
  findGameRoot,
  detectEngine,
  getExeArch,
  getHookDll,
  autoWrapText,
  patchGameData,
   backupGameData,
   restoreGameData,
   restoreOldestBackup,
   checkProcessRunning,
   findGameOnDisk,
   pickGameExecutable,
   runPythonScript,
};
