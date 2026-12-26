/**
 * OpenTranslator — EngineDetector
 * Detecção multicritério baseada em evidências estruturais, arquivos de configuração,
 * DLLs, executáveis PE (UTF-8 e UTF-16LE) e estrutura de pastas.
 */

const fs = require("fs");
const path = require("path");

class EngineDetector {
  /**
   * Lê a arquitetura PE (32-bit ou 64-bit) de um arquivo executável.
   */
  static getExeArch(exePath) {
    return require("./executableInfo").executableBits(exePath);
  }

  /**
   * Busca padrões em um binário PE suportando tanto ASCII/UTF-8 quanto UTF-16LE.
   */
  static checkBinarySignatures(exePath, searchTerms = []) {
    if (!exePath || !fs.existsSync(exePath)) return [];
    const found = [];
    try {
      const stats = fs.statSync(exePath);
      const readSize = Math.min(stats.size, 512 * 1024); // Lê até 512KB do header/seções iniciais
      const buf = Buffer.alloc(readSize);
      const fd = fs.openSync(exePath, "r");
      fs.readSync(fd, buf, 0, readSize, 0);
      fs.closeSync(fd);

      const strUtf8 = buf.toString("utf8");
      const strUtf16 = buf.toString("utf16le");

      for (const term of searchTerms) {
        if (strUtf8.includes(term) || strUtf16.includes(term)) {
          found.push(term);
        }
      }
    } catch (e) {}
    return found;
  }

  static detectScriptEngine(gameDir, rootFiles) {
    const capabilities = { staticFiles: true, nativeLocalization: false, archives: false, runtimeHook: false, dom: false, frameworkState: false, ocr: true, backupSupported: true };
    const tyrano = require('../../engines/script/tyranoFormat').locate(gameDir);
    if (tyrano) {
      return { engine: "tyrano", engineVersion: "TyranoScript", capabilities: { ...capabilities, dom: true, archives: tyrano.archive !== undefined },
        evidence: [`TyranoScript: pasta tyrano e data/scenario em ${tyrano.archive || tyrano.folder || "raiz do jogo"}`] };
    }
    const scenes = require('../../engines/script/choiceScriptFormat').locate(gameDir);
    if (scenes) {
      return { engine: "choicescript", engineVersion: "ChoiceScript", capabilities, evidence: [`ChoiceScript: ${scenes}/startup.txt`] };
    }
    const { visualNovelMaker, srpgStudio } = require('../../engines/script/jsonFormats');
    const data = visualNovelMaker.locate(gameDir);
    if (data) {
      return { engine: "vnmaker", engineVersion: "Visual Novel Maker", capabilities, evidence: [`Visual Novel Maker: documentos em ${data}`] };
    }
    if (srpgStudio.folders(gameDir).length) {
      return { engine: "srpg", engineVersion: "SRPG Studio", capabilities, evidence: ["SRPG Studio: projeto com a pasta Localization em JSON"] };
    }
    if (rootFiles.includes("data.dts") && rootFiles.some(name => name.endsWith(".exe"))) {
      return { engine: "srpg", engineVersion: "SRPG Studio", protectedArchive: "data.dts", capabilities: { ...capabilities, staticFiles: false, archives: true, backupSupported: false },
        evidence: ["SRPG Studio: pacote data.dts encontrado"],
        warnings: ["Pacote SRPG Studio criptografado. O OpenTranslator não contorna proteções; o projeto do jogo pode ser traduzido pela pasta Localization."] };
    }
    // Flash: the player's executable with the movie inside it, or a loose movie
    // in a folder with no other program (engines may ship a small .swf of their own).
    const movies = require('../../engines/flash/flashFormat').locate(gameDir);
    const projector = movies.find(name => /\.exe$/i.test(name) && !name.includes("/"));
    if (projector || (movies.some(name => !name.includes("/")) && !rootFiles.some(name => name.endsWith(".exe")))) {
      return { engine: "flash", engineVersion: "Adobe Flash", capabilities: { ...capabilities, archives: true },
        evidence: [`Adobe Flash: filme SWF em ${projector || movies[0]}`] };
    }
    return null;
  }

  /**
   * Executa a análise completa de um diretório e executável do jogo.
   * @param {string} targetPath - Caminho do executável ou do diretório do jogo
   * @returns {Promise<object>}
   */
  static async detect(targetPath) {
    let gameDir = "";
    let exePath = "";

    if (!targetPath || !fs.existsSync(targetPath)) {
      return {
        engine: "unknown",
        engineVersion: "unknown",
        architecture: "unknown",
        confidence: 0,
        evidence: ["Caminho alvo não existe no sistema de arquivos"],
        warnings: ["Jogo não encontrado no disco"],
        capabilities: {}
      };
    }

    const stat = fs.statSync(targetPath);
    if (stat.isDirectory()) {
      gameDir = targetPath;
      // Tenta localizar um .exe principal
      const files = fs.readdirSync(gameDir);
      const exes = files.filter(f => /\.exe$/i.test(f) && !/^(unins|uninstall|crash|updat|setup|redist)/i.test(f)).sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
      if (exes.length > 0) {
        exePath = path.join(gameDir, exes[0]);
      }
    } else {
      exePath = targetPath;
      gameDir = path.dirname(targetPath);
    }

    const executable = require("./executableInfo").readExecutableInfo(exePath);
    const architecture = executable ? executable.architecture : "unknown";
    const evidence = [];
    const warnings = [];

    // Leitura rasa e recursiva de primeiro nível de pastas e arquivos
    let rootFiles = [];
    try {
      rootFiles = fs.readdirSync(gameDir);
    } catch (e) {
      warnings.push(`Falha ao listar diretório do jogo: ${e.message}`);
    }
    const rootFilesLower = rootFiles.map(f => f.toLowerCase());

    // A folder without any file is not a game; the generic scanner would
    // otherwise report a successful extraction of nothing.
    const hasAnyFile = (dir, depth) => {
      try {
        return fs.readdirSync(dir, { withFileTypes: true }).some(entry => entry.isFile()
          || (entry.isDirectory() && depth > 0 && hasAnyFile(path.join(dir, entry.name), depth - 1)));
      } catch (_) { return false; }
    };
    if (!hasAnyFile(gameDir, 3)) {
      return {
        engine: "unknown",
        engineVersion: "unknown",
        architecture,
        confidence: 0,
        noGame: true,
        evidence: ["Nenhum arquivo encontrado na pasta"],
        warnings: ["A pasta não contém um jogo"],
        capabilities: {}
      };
    }

    // -------------------------------------------------------------
    // 1. DETECÇÃO REN'PY
    // -------------------------------------------------------------
    let effectiveGameDir = gameDir;
    let detectedSubdir = null;
    let gameSubDir = path.join(effectiveGameDir, "game");
    let hasGameDir = fs.existsSync(gameSubDir);

    // Se a pasta game/ não estiver na raiz, verifica subpastas aninhadas
    if (!hasGameDir) {
      for (const item of rootFiles) {
        const sub = path.join(gameDir, item);
        try {
          if (fs.statSync(sub).isDirectory()) {
            if (fs.existsSync(path.join(sub, "game")) || fs.existsSync(path.join(sub, "renpy"))) {
              effectiveGameDir = sub;
              detectedSubdir = sub;
              gameSubDir = path.join(sub, "game");
              hasGameDir = fs.existsSync(gameSubDir);
              break;
            }
          }
        } catch (e) {}
      }
    }

    let renpyFiles = [];
    if (hasGameDir) {
      try {
        renpyFiles = fs.readdirSync(gameSubDir).map(f => f.toLowerCase());
      } catch (e) {}
    }

    const effectiveFilesLower = fs.existsSync(effectiveGameDir)
      ? fs.readdirSync(effectiveGameDir).map(f => f.toLowerCase())
      : rootFilesLower;

    const hasRpy = renpyFiles.some(f => f.endsWith(".rpy") || f.endsWith(".rpyc") || f.endsWith(".rpa")) ||
                   effectiveFilesLower.some(f => f.endsWith(".rpy") || f.endsWith(".rpyc"));
    const hasTlDir = fs.existsSync(path.join(gameSubDir, "tl"));
    const hasRenpyDir = effectiveFilesLower.includes("renpy") ||
                        fs.existsSync(path.join(effectiveGameDir, "lib", "py3-windows-x86_64")) ||
                        fs.existsSync(path.join(effectiveGameDir, "lib", "windows-i686"));
    const hasRenpyExe = effectiveFilesLower.some(f => f.endsWith(".exe") && (f.includes("renpy") || f.includes("py")));

    if (hasGameDir && (hasRpy || hasRenpyDir || hasTlDir || hasRenpyExe)) {
      evidence.push("Arquitetura oficial Ren'Py detectada (game/, scripts .rpy/.rpyc/.rpa ou tl/)");
      let version = "unknown";
      let pyVer = "unknown";
      const libDir = path.join(effectiveGameDir, "lib");
      const runtimeNames = fs.existsSync(libDir) ? fs.readdirSync(libDir) : [];

      if (runtimeNames.some(name => /^py3-windows-|^python3\.\d+/i.test(name))) {
        version = "8.x";
        pyVer = "Python 3";
        evidence.push(`Runtime moderno Ren'Py 8 detectado (${pyVer})`);
      } else if (fs.existsSync(path.join(effectiveGameDir, "lib", "windows-i686")) || fs.existsSync(path.join(effectiveGameDir, "lib", "python2.7"))) {
        version = "7.x/6.x";
        pyVer = "Python 2.7";
        evidence.push(`Runtime clássico Ren'Py 7 detectado (${pyVer})`);
      } else {
        evidence.push("Arquivos Ren'Py detectados; versão do runtime não identificada");
      }

      return {
        engine: "renpy",
        engineName: "Ren'Py Visual Novel Engine",
        engineVersion: version,
        supportStatus: "SUPPORTED",
        detectedSubdir,
        architecture,
        confidence: 0.98,
        evidence,
        warnings,
        capabilities: {
          staticFiles: true,
          nativeLocalization: true,
          archives: renpyFiles.some(f => f.endsWith(".rpa")),
          compiledScripts: renpyFiles.some(f => f.endsWith(".rpyc")),
          runtimeHook: false, // Injeção nativa via game/tl/pt_BR é infinitamente superior e 100% não destrutiva
          dom: false,
          ocr: true,
          backupSupported: true
        }
      };
    }

    // -------------------------------------------------------------
    // 2. DETECÇÃO RPG MAKER MV / MZ (NW.js / HTML5)
    // -------------------------------------------------------------
    const wwwDir = path.join(gameDir, "www");
    const nwDir = path.join(gameDir, "package.nw");
    const nwCore = ["rmmz_core.js", "rpg_core.js"].find(name =>
      fs.existsSync(path.join(nwDir, "js", name)));
    const contentRoot = nwCore ? nwDir : gameDir;
    const hasWwwData = fs.existsSync(path.join(wwwDir, "data", "System.json"));
    const hasRootData = fs.existsSync(path.join(contentRoot, "data", "System.json"));
    const hasRmmzCore = fs.existsSync(path.join(contentRoot, "js", "rmmz_core.js")) || fs.existsSync(path.join(wwwDir, "js", "rmmz_core.js"));
    const hasRpgCore = fs.existsSync(path.join(contentRoot, "js", "rpg_core.js")) || fs.existsSync(path.join(wwwDir, "js", "rpg_core.js"));

    if (hasWwwData || hasRootData || hasRmmzCore || hasRpgCore) {
      const isMz = hasRmmzCore || (!hasWwwData && hasRootData);
      const subType = isMz ? "RPG Maker MZ" : "RPG Maker MV";
      if (hasWwwData || hasRootData) evidence.push(`System.json do ${subType} localizado`);
      if (hasRmmzCore || hasRpgCore) evidence.push(`Script da engine ${subType} localizado${nwCore ? " em package.nw/js" : ""}`);
      const packageRoot = path.basename(contentRoot).toLowerCase() === "package.nw" ? path.dirname(contentRoot) : contentRoot;
      const protectedArchive = !hasWwwData && !hasRootData
        && fs.existsSync(path.join(packageRoot, "game.dcp"))
        && fs.existsSync(path.join(contentRoot, "js", "DCP_AssetProtection.bin"));
      if (protectedArchive) warnings.push("game.dcp e DCP_AssetProtection.bin presentes. Nenhum System.json editável encontrado.");

      let engineVersion = "unknown";
      const coreName = isMz ? "rmmz_core.js" : "rpg_core.js";
      for (const base of [contentRoot, wwwDir]) {
        try {
          const text = fs.readFileSync(path.join(base, "js", coreName), "utf8");
          const versionMatch = text.match(/RPGMAKER_VERSION\s*=\s*["']([0-9]+(?:\.[0-9]+){1,3})["']/);
          if (versionMatch) { engineVersion = `${isMz ? "MZ" : "MV"} ${versionMatch[1]}`; break; }
        } catch (_) {}
      }
      if (!hasRmmzCore && !hasRpgCore) warnings.push("Núcleo ausente: família MV/MZ inferida pela estrutura; versão não confirmada");
      return {
        engine: isMz ? "mz" : "mv",
        ...(nwCore ? { detectedSubdir: nwDir } : {}),
        ...(protectedArchive ? { protectedArchive: "game.dcp" } : {}),
        engineVersion,
        architecture,
        confidence: 0.98,
        evidence,
        warnings,
        capabilities: {
          staticFiles: !protectedArchive,
          nativeLocalization: false,
          archives: protectedArchive,
          runtimeHook: true,
          dom: true,
          frameworkState: false,
          ocr: true,
          backupSupported: true
        }
      };
    }

    // -------------------------------------------------------------
    // 3. DETECÇÃO ELECTRON / CHROMIUM PURO (SEM RPG MAKER)
    // -------------------------------------------------------------
    const embeddedCocosRoot = path.join(gameDir, 'resources', 'app', 'game');
    if (fs.existsSync(path.join(embeddedCocosRoot, 'assets', 'resources')) &&
        fs.readdirSync(embeddedCocosRoot).some(name=>/^cocos2d-js-min(?:\.[\w-]+)?\.js$/.test(name))) {
      evidence.push('Cocos Creator web build inside Electron resources/app/game');
      return {engine:'cocos_creator',engineVersion:'Cocos Creator web build',architecture,confidence:0.99,evidence,warnings,
        capabilities:{staticFiles:true,nativeLocalization:true,archives:false,runtimeHook:false,dom:true,frameworkState:true,ocr:true,backupSupported:true}};
    }
    // Script engines with a signature of their own; TyranoScript games are
    // often Electron applications, so this comes before Electron.
    const scriptEngine = EngineDetector.detectScriptEngine(gameDir, rootFilesLower);
    if (scriptEngine) {
      return { architecture, confidence: 0.96, ...scriptEngine, evidence: evidence.concat(scriptEngine.evidence), warnings: warnings.concat(scriptEngine.warnings || []) };
    }
    const hasAsar = fs.existsSync(path.join(gameDir, "resources", "app.asar")) || fs.existsSync(path.join(gameDir, "app.asar"));
    const hasElectronSigs = rootFilesLower.some(f => f === "resources.pak" || f === "v8_context_snapshot.bin" || f === "license.electron.txt");
    const hasChromeSigs = rootFilesLower.some(f => f === "chrome_100_percent.pak" || f === "icudtl.dat");

    if (hasAsar || (hasElectronSigs && hasChromeSigs)) {
      if (hasAsar) evidence.push("Pacote Electron 'resources/app.asar' encontrado");
      if (hasElectronSigs) evidence.push("Assinaturas do runtime Electron/Chromium encontradas (v8_context_snapshot, resources.pak)");

      return {
        engine: "electron",
        engineVersion: "Chromium / Electron",
        architecture,
        confidence: 0.95,
        evidence,
        warnings,
        capabilities: {
          staticFiles: true,
          nativeLocalization: false,
          archives: hasAsar,
          runtimeHook: false,
          dom: true,
          frameworkState: true,
          ocr: true,
          backupSupported: true
        }
      };
    }

    // -------------------------------------------------------------
    // 4. DETECÇÃO RPG MAKER RGSS (XP / VX / VX ACE)
    // -------------------------------------------------------------
    const hasRgss3a = rootFilesLower.some(f => f.endsWith(".rgss3a") || f === "rgss301.dll" || f === "game.rvproj2");
    const hasRgss2a = rootFilesLower.some(f => f.endsWith(".rgss2a") || f === "rgss202e.dll" || f === "game.rvproj");
    const hasRgssAd = rootFilesLower.some(f => f.endsWith(".rgssad") || f.endsWith(".rxdata") || f === "rgss104e.dll" || f === "game.rxproj");

    let hasDataRvdata2 = false;
    let hasDataRvdata = false;
    let hasDataRxdata = false;
    const rgssDataDir = path.join(gameDir, "Data");
    if (fs.existsSync(rgssDataDir)) {
      try {
        const dFiles = fs.readdirSync(rgssDataDir).map(f => f.toLowerCase());
        hasDataRvdata2 = dFiles.some(f => f.endsWith(".rvdata2"));
        hasDataRvdata = dFiles.some(f => f.endsWith(".rvdata"));
        hasDataRxdata = dFiles.some(f => f.endsWith(".rxdata"));
      } catch (e) {}
    }
    const systemDir = path.join(gameDir, "System");
    let hasSystemRgss = false;
    if (fs.existsSync(systemDir)) {
      try {
        const sFiles = fs.readdirSync(systemDir).map(f => f.toLowerCase());
        hasSystemRgss = sFiles.some(f => f.includes("rgss"));
      } catch (e) {}
    }
    const hasGameIni = rootFilesLower.includes("game.ini");

    const isRgss3 = hasRgss3a || hasDataRvdata2 || (hasGameIni && hasSystemRgss && !hasRgss2a && !hasRgssAd);
    const isRgss2 = hasRgss2a || hasDataRvdata;
    const isRgss1 = hasRgssAd || hasDataRxdata;

    if (isRgss3 || isRgss2 || isRgss1) {
      let subType = "RGSS3 (RPG Maker VX Ace)";
      let ver = "VX Ace";
      if (isRgss2) { subType = "RGSS2 (RPG Maker VX)"; ver = "VX"; }
      if (isRgss1) { subType = "RGSS1 (RPG Maker XP)"; ver = "XP"; }
      evidence.push(`Arquivos e dados do ${subType} identificados (arquivos .rvdata/.rgss)`);

      return {
        engine: "rgss",
        engineVersion: ver,
        architecture,
        confidence: 0.95,
        evidence,
        warnings,
        capabilities: {
          staticFiles: false,
          nativeLocalization: false,
          archives: true,
          runtimeHook: true,
          dom: false,
          frameworkState: false,
          ocr: true,
          backupSupported: true
        }
      };
    }

    // -------------------------------------------------------------
    // 5. DETECÇÃO UNITY (MONO VS IL2CPP + VERSÃO ESTRUTURAL)
    // -------------------------------------------------------------
    const hasUnityPlayer = rootFilesLower.includes("unityplayer.dll") || rootFilesLower.includes("unitycrashhandler64.exe") || rootFilesLower.includes("unitycrashhandler32.exe");
    const hasDataFolder = rootFilesLower.some(f => f.endsWith("_data"));
    let dataFolderName = rootFiles.find(f => f.toLowerCase().endsWith("_data")) || "";
    const hasGameExe = rootFilesLower.some(f => f.endsWith(".exe") && !f.includes("crashhandler") && !f.includes("reipatcher") && !f.includes("setup"));

    // Audit 2026-12-06 (A-10): an .exe next to a *_Data folder is common to
    // many engines. Without UnityPlayer.dll the *_Data folder must itself hold
    // a Unity marker, and the evidence names the one that was found.
    const UNITY_DATA_MARKERS = ["globalgamemanagers", "data.unity3d", "managed", "il2cpp_data", "level0", "resources.assets", "sharedassets0.assets", "app.info", "unity default resources"];
    let unityDataMarker = null;
    if (hasDataFolder) {
      try {
        const inside = fs.readdirSync(path.join(gameDir, dataFolderName)).map(f => f.toLowerCase());
        unityDataMarker = UNITY_DATA_MARKERS.find(marker => inside.includes(marker)) || null;
      } catch (e) {
        warnings.push(`Could not read ${dataFolderName}: ${e.code || e.message}`);
      }
    }
    if ((hasUnityPlayer && (hasDataFolder || hasGameExe)) || (hasDataFolder && hasGameExe && unityDataMarker)) {
      evidence.push(hasUnityPlayer
        ? "Binários do motor Unity (UnityPlayer.dll / *_Data) encontrados"
        : `Unity data folder ${dataFolderName} contains ${unityDataMarker}`);
      const dataFolderPath = dataFolderName ? path.join(gameDir, dataFolderName) : "";
      const hasMetadata = dataFolderPath && fs.existsSync(path.join(dataFolderPath, "il2cpp_data", "Metadata", "global-metadata.dat"));
      const isIl2cpp = fs.existsSync(path.join(gameDir, "GameAssembly.dll")) || (dataFolderPath && fs.existsSync(path.join(dataFolderPath, "il2cpp_data"))) || hasMetadata;
      const isMono = rootFilesLower.includes("monobleedingedge") || (dataFolderPath && fs.existsSync(path.join(dataFolderPath, "Managed")));

      // Extração determinística de versão a partir dos headers binários da engine
      let exactUnityVersion = null;
      let serializedUnityVersion = null;
      if (dataFolderPath) {
        const ggm = path.join(dataFolderPath, "globalgamemanagers");
        const ggmAssets = path.join(dataFolderPath, "globalgamemanagers.assets");
        const targetGgm = fs.existsSync(ggm) ? ggm : (fs.existsSync(ggmAssets) ? ggmAssets : null);
        if (targetGgm) {
          try {
            const buf = Buffer.alloc(256);
            const fd = fs.openSync(targetGgm, "r");
            fs.readSync(fd, buf, 0, 256, 0);
            fs.closeSync(fd);
            const str = buf.toString("latin1");
            const match = str.match(/([25]\.\d+\.\d+[a-z]\d+|20\d{2}\.\d+\.\d+[a-z]\d+|6000\.\d+\.\d+[a-z]\d+)/);
            if (match) serializedUnityVersion = match[1];
          } catch (e) {}
        }
      }

      if (rootFilesLower.includes("unityplayer.dll")) {
        try {
          const upPath = path.join(gameDir, rootFiles.find(f => f.toLowerCase() === "unityplayer.dll"));
          const versionInfo = require('./executableInfo').readExecutableVersion(upPath);
          const match = (versionInfo?.productVersion || '').match(/\b(\d{1,4}\.\d+\.\d+[abfp]\d+)\b/);
          if (match) exactUnityVersion = match[1];
        } catch (e) {}
      }
      if (serializedUnityVersion) evidence.push(`Serialized asset version field: ${serializedUnityVersion}; not used as proof of player version`);
      if (exactUnityVersion && serializedUnityVersion && exactUnityVersion !== serializedUnityVersion) {
        warnings.push(`Unity player version ${exactUnityVersion} differs from serialized asset field ${serializedUnityVersion}`);
      }

      const hasStreamingAssets = dataFolderPath && fs.existsSync(path.join(dataFolderPath, "StreamingAssets"));
      const hasAddressables = hasStreamingAssets && fs.existsSync(path.join(dataFolderPath, "StreamingAssets", "aa"));
      if (hasStreamingAssets) evidence.push("Diretório StreamingAssets detectado");
      if (hasAddressables) evidence.push("Sistema de pacotes Unity Addressables detectado");

      if (isIl2cpp) {
        evidence.push("Compilação nativa Unity IL2CPP (GameAssembly.dll / global-metadata.dat presentes)");
        if (exactUnityVersion) evidence.push(`Versão comprovada da engine Unity: ${exactUnityVersion}`);
        return {
          engine: "unity",
          engineVersion: exactUnityVersion ? `Unity IL2CPP ${exactUnityVersion}` : "Unity IL2CPP",
          exactVersion: exactUnityVersion || null,
          unityType: "IL2CPP",
          architecture,
          confidence: 0.96,
          evidence,
          warnings: ["IL2CPP compila C# para C++ nativo. Localização via TextAssets/AssetBundles ou hook nativo."],
          capabilities: {
            staticFiles: true,
            nativeLocalization: false,
            archives: true,
            runtimeHook: false,
            dom: false,
            frameworkState: false,
            ocr: true,
            backupSupported: true
          }
        };
      } else if (isMono) {
        evidence.push("Compilação Unity Mono (.NET Managed Assemblies / MonoBleedingEdge presentes)");
        if (exactUnityVersion) evidence.push(`Versão comprovada da engine Unity: ${exactUnityVersion}`);
        return {
          engine: "unity",
          engineVersion: exactUnityVersion ? `Unity Mono ${exactUnityVersion}` : "Unity Mono",
          exactVersion: exactUnityVersion || null,
          unityType: "Mono",
          architecture,
          confidence: 0.98,
          evidence,
          warnings: [],
          capabilities: {
            staticFiles: true,
            nativeLocalization: false,
            archives: true,
            runtimeHook: true,
            dom: false,
            frameworkState: false,
            ocr: true,
            backupSupported: true
          }
        };
      }

      return {
        engine: "unity",
        engineVersion: exactUnityVersion ? `Unity Genérico ${exactUnityVersion}` : "Unity Genérico",
        exactVersion: exactUnityVersion || null,
        unityType: "Generic",
        architecture,
        confidence: 0.88,
        evidence,
        warnings,
        capabilities: { staticFiles: true, runtimeHook: false, ocr: true, backupSupported: true }
      };
    }

    // -------------------------------------------------------------
    // 6. DETECÇÃO WOLF RPG EDITOR
    // -------------------------------------------------------------
    const hasWolfData = rootFilesLower.includes("data.wolf") || fs.existsSync(path.join(gameDir, "Data", "BasicData")) || rootFilesLower.includes("gurugurusmf4.dll");
    if (hasWolfData) {
      evidence.push("Arquivos e estrutura do Wolf RPG Editor identificados");
      return {
        engine: "wolf",
        engineVersion: "Wolf RPG",
        architecture,
        confidence: 0.95,
        evidence,
        warnings,
        capabilities: {
          staticFiles: true,
          archives: true,
          runtimeHook: true,
          dom: false,
          ocr: true,
          backupSupported: true
        }
      };
    }

    // -------------------------------------------------------------
    // 7. DETECÇÃO TYRANOSCRIPT
    // -------------------------------------------------------------
    const hasTyrano = rootFilesLower.includes("tyranoscript") || rootFilesLower.includes("tyranobuilder.html") || fs.existsSync(path.join(gameDir, "data", "others", "plugin"));
    if (hasTyrano) {
      evidence.push("Estrutura do TyranoScript/TyranoBuilder localizada");
      return {
        engine: "tyrano",
        engineVersion: "TyranoScript",
        architecture,
        confidence: 0.92,
        evidence,
        warnings,
        capabilities: {
          staticFiles: true,
          dom: true,
          runtimeHook: false,
          ocr: true,
          backupSupported: true
        }
      };
    }

    // -------------------------------------------------------------
    // 8. DETECÇÃO KIRIKIRI (KRKR2 / KRKRZ)
    // -------------------------------------------------------------
    const hasXp3 = rootFilesLower.some(f => f.endsWith(".xp3"));
    if (hasXp3) {
      const isZ = exePath && EngineDetector.checkBinarySignatures(exePath, ["BootKirikiriZ", "TVP(Win64)"]).length > 0;
      evidence.push(`Pacotes .xp3 do motor Kirikiri encontrados (${isZ ? "Kirikiri Z" : "Kirikiri 2"})`);
      return {
        engine: isZ ? "krkrz" : "krkr",
        engineVersion: isZ ? "Kirikiri Z" : "Kirikiri 2",
        architecture,
        confidence: 0.90,
        evidence,
        warnings,
        capabilities: {
          staticFiles: false,
          archives: true,
          runtimeHook: true,
          dom: false,
          ocr: true,
          backupSupported: true
        }
      };
    }

    // Se não encontrou na raiz e não tem arquivos de engine na raiz, verifica subpastas imediatas
    let subDirs = [];
    try {
      subDirs = fs.readdirSync(gameDir, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => path.join(gameDir, d.name));
    } catch (e) {
      warnings.push(`Could not list subfolders: ${e.code || e.message}`);
    }
    for (const sub of subDirs) {
      // Audit 2026-12-06 (A-10): one unreadable folder must not abort detection.
      let subFiles;
      try {
        subFiles = fs.readdirSync(sub).map(f => f.toLowerCase());
      } catch (e) {
        warnings.push(`Skipped unreadable folder ${path.basename(sub)}: ${e.code || e.message}`);
        continue;
      }
      if (subFiles.includes("game.exe") || subFiles.some(f => f.endsWith(".rpy")) || subFiles.includes("unityplayer.dll") || subFiles.includes("data.wolf") || subFiles.includes("data") || subFiles.includes("www") || subFiles.includes("resources") || subFiles.includes("resources.pak") || fs.existsSync(path.join(sub, "resources", "app.asar"))) {
        const subRes = await EngineDetector.detect(sub);
        if (subRes.engine !== "generic") {
          subRes.evidence.unshift(`Jogo localizado na subpasta: ${path.basename(sub)}`);
          subRes.detectedSubdir = sub;
          return subRes;
        }
      }
    }

    // -------------------------------------------------------------
    // 8A. DETECÇÃO GODOT ENGINE
    // -------------------------------------------------------------
    const { findEmbeddedPck, findStandalonePck } = require('../../engines/godot/embeddedPck');
    const embeddedGodot = fs.readdirSync(gameDir, { withFileTypes: true })
      .filter(entry => entry.isFile() && /\.exe$/i.test(entry.name))
      .map(entry => findEmbeddedPck(path.join(gameDir, entry.name))).find(Boolean);
    const standaloneGodot = fs.readdirSync(gameDir, { withFileTypes: true })
      .filter(entry => entry.isFile() && /\.pck$/i.test(entry.name))
      .map(entry => findStandalonePck(path.join(gameDir, entry.name))).find(Boolean);
    const pack = embeddedGodot || standaloneGodot;
    const hasGodot = pack || rootFilesLower.includes("project.godot") ||
                     rootFilesLower.some(f => f.endsWith(".pck")) ||
                     rootFilesLower.some(f => f.includes("godot"));
    if (hasGodot) {
      evidence.push(pack ? `${embeddedGodot ? 'Embedded' : 'Standalone'} Godot PCK v${pack.version} header` :
        "Estrutura da Godot Engine identificada (project.godot / .pck)");
      if (standaloneGodot?.encryptedDirectory) warnings.push('Godot PCK directory is encrypted.');
      return {
        engine: "godot",
        engineVersion: pack ? `Godot ${pack.godotVersion}` : "Godot 3.x/4.x",
        architecture,
        confidence: pack || rootFilesLower.includes("project.godot") ? 0.95 : 0.55,
        evidence,
        warnings,
        capabilities: {
          staticFiles: true,
          nativeLocalization: true,
          archives: true,
          runtimeHook: false,
          dom: false,
          frameworkState: true,
          ocr: true,
          backupSupported: true
        }
      };
    }

    // -------------------------------------------------------------
    // 8B. DETECÇÃO UNREAL ENGINE
    // -------------------------------------------------------------
    // Audit 2026-12-06 (A-10): a folder named "Engine" is not Unreal by
    // itself. Accept it only with Unreal's own layout inside or beside it.
    const isDir = p => { try { return fs.statSync(p).isDirectory(); } catch (_) { return false; } };
    const unrealEvidence = [];
    const uproject = rootFiles.find(f => f.toLowerCase().endsWith(".uproject"));
    if (uproject) unrealEvidence.push(`project file ${uproject}`);
    if (isDir(path.join(gameDir, "Content", "Paks"))) unrealEvidence.push("Content/Paks");
    if (isDir(path.join(gameDir, "Content", "Localization"))) unrealEvidence.push("Content/Localization");
    const engineDir = rootFiles.find(f => f.toLowerCase() === "engine" && isDir(path.join(gameDir, f)));
    if (engineDir && !unrealEvidence.length) {
      const projectPaks = subDirs.map(sub => path.basename(sub))
        .find(name => name.toLowerCase() !== "engine" && isDir(path.join(gameDir, name, "Content", "Paks")));
      if (projectPaks) unrealEvidence.push(`${engineDir}/ beside ${projectPaks}/Content/Paks`);
      else if (isDir(path.join(gameDir, engineDir, "Binaries", "ThirdParty")) || isDir(path.join(gameDir, engineDir, "Content", "Localization"))) {
        unrealEvidence.push(`${engineDir}/Binaries/ThirdParty or ${engineDir}/Content/Localization`);
      } else {
        warnings.push(`Folder ${engineDir} found without Unreal layout; not treated as Unreal`);
      }
    }
    const hasUnreal = unrealEvidence.length > 0;
    if (hasUnreal) {
      evidence.push("Estrutura da Unreal Engine identificada: " + unrealEvidence.join(", "));
      return {
        engine: "unreal",
        engineVersion: "Unreal Engine 4/5",
        architecture,
        confidence: 0.94,
        evidence,
        warnings,
        capabilities: {
          staticFiles: true,
          nativeLocalization: true,
          archives: true,
          runtimeHook: false,
          dom: false,
          frameworkState: false,
          ocr: true,
          backupSupported: true
        }
      };
    }

    
    // -------------------------------------------------------------
    // 8C. DETECÇÃO GAMEMAKER
    // -------------------------------------------------------------
    const hasDataWin = rootFilesLower.includes("data.win");
    const hasGameIos = rootFilesLower.includes("game.ios");
    const hasGameUnx = rootFilesLower.includes("game.unx");
    if (hasDataWin || hasGameIos || hasGameUnx) {
      evidence.push("Estrutura do GameMaker identificada (data.win / game.unx)");
      return {
        engine: "gamemaker",
        engineVersion: "GameMaker Studio",
        architecture,
        confidence: 0.95,
        evidence,
        warnings,
        capabilities: { staticFiles: true, nativeLocalization: true, archives: true, runtimeHook: false, ocr: true, backupSupported: true }
      };
    }

    // -------------------------------------------------------------
    // 8D. DETECÇÃO CONSTRUCT 3 / CONSTRUCT 2
    // -------------------------------------------------------------
    const hasC3 = rootFilesLower.includes("c3runtime.js") || rootFilesLower.includes("c2runtime.js");
    if (hasC3) {
      evidence.push("Runtime do Construct 3/2 identificado (c3runtime.js)");
      return {
        engine: "construct",
        engineVersion: "Construct 3/2",
        architecture,
        confidence: 0.95,
        evidence,
        warnings,
        capabilities: { staticFiles: true, nativeLocalization: true, archives: false, runtimeHook: false, dom: true, ocr: true, backupSupported: true }
      };
    }

    // -------------------------------------------------------------
    // 8E. DETECÇÃO DEFOLD
    // -------------------------------------------------------------
    const hasDefold = rootFilesLower.includes("game.project") || rootFilesLower.some(f => f.endsWith(".dmanifest"));
    if (hasDefold) {
      evidence.push("Estrutura da Defold Engine identificada (game.project)");
      return {
        engine: "defold",
        engineVersion: "Defold",
        architecture,
        confidence: 0.95,
        evidence,
        warnings,
        capabilities: { staticFiles: true, nativeLocalization: true, archives: true, runtimeHook: false, ocr: true, backupSupported: true }
      };
    }

    // -------------------------------------------------------------
    // 8F. DETECÇÃO COCOS CREATOR / COCOS2D-X
    // -------------------------------------------------------------
    const hasCocosCreator = rootFilesLower.includes("cocos2d-js-min.js") || (fs.existsSync(path.join(gameDir, "assets", "resources")));
    const hasCocos2dx = rootFilesLower.includes("cocos2d.dll") || rootFilesLower.some(f => f.includes("libcocos2d"));
    if (hasCocosCreator || hasCocos2dx) {
      const isCreator = hasCocosCreator;
      const pixelProject = !isCreator && fs.existsSync(path.join(gameDir,'Resources/data/project.json')) &&
        fs.existsSync(path.join(gameDir,'Resources/data/info.json'));
      evidence.push(`Estrutura do Cocos identificada (${isCreator ? "Cocos Creator" : "Cocos2d-x"})`);
      if(pixelProject)evidence.push('Pixel Game Maker MV resource project and metadata found');
      return {
        engine: isCreator ? "cocos_creator" : "cocos2dx",
        engineVersion: isCreator ? "Cocos Creator 2/3" : pixelProject ? "Pixel Game Maker MV (resource package)" : "Cocos2d-x",
        resourceFormat: pixelProject ? 'pixelgamemaker' : undefined,
        architecture,
        confidence: 0.93,
        evidence,
        warnings,
        capabilities: { staticFiles: true, nativeLocalization: true, archives: false, runtimeHook: false, dom: isCreator, ocr: true, backupSupported: true }
      };
    }

    // -------------------------------------------------------------
    // 8G. DETECÇÃO GDEVELOP
    // -------------------------------------------------------------
    const hasGDevelop = rootFilesLower.includes("gd.js") || rootFilesLower.includes("game.json");
    if (hasGDevelop) {
      evidence.push("Estrutura do GDevelop identificada (gd.js / game.json)");
      return {
        engine: "gdevelop",
        engineVersion: "GDevelop 5",
        architecture,
        confidence: 0.92,
        evidence,
        warnings,
        capabilities: { staticFiles: true, nativeLocalization: true, archives: false, runtimeHook: false, dom: true, ocr: true, backupSupported: true }
      };
    }

    // -------------------------------------------------------------
    // 8b. RPG DEVELOPER BAKIN (pacote protegido)
    // -------------------------------------------------------------
    // Bakin ships its content in a signed BKNPAK package (data.rbpack). It is
    // not unpacked; without this check the generic scanner would read logs
    // and readmes beside it as if they were game text.
    const bakinPackage = [path.join(gameDir, "data", "data.rbpack"), path.join(gameDir, "data.rbpack")]
      .find(file => {
        try {
          const handle = fs.openSync(file, "r");
          try {
            const header = Buffer.alloc(6);
            fs.readSync(handle, header, 0, 6, 0);
            return header.toString("latin1") === "BKNPAK";
          } finally { fs.closeSync(handle); }
        } catch (_) { return false; }
      });
    if (bakinPackage) {
      evidence.push("Pacote RPG Developer Bakin (data.rbpack, assinatura BKNPAK) encontrado");
      if (fs.existsSync(path.join(path.dirname(bakinPackage), "bakinengine.dll"))) evidence.push("Runtime bakinengine.dll encontrado");
      warnings.push("Pacote Bakin protegido. O OpenTranslator não contorna proteções.");
      return {
        engine: "bakin",
        engineVersion: "unknown",
        architecture,
        confidence: 0.95,
        protectedArchive: "data.rbpack",
        evidence,
        warnings,
        capabilities: { staticFiles: false, nativeLocalization: false, archives: true, runtimeHook: false,
          dom: false, frameworkState: false, ocr: true, backupSupported: false }
      };
    }

    // -------------------------------------------------------------
    // 9. ENGINE DESCONHECIDA / GENÉRICA
    // -------------------------------------------------------------
    evidence.push("Nenhuma assinatura de engine prioritária encontrada.");
    warnings.push("Engine não catalogada. O OpenTranslator ativará o scanner de localização e o fallback OCR.");

    return {
      engine: "generic",
      engineVersion: "Desconhecida",
      architecture,
      confidence: 0.20,
      evidence,
      warnings,
      capabilities: {
        staticFiles: true,
        archives: false,
        runtimeHook: false,
        dom: false,
        frameworkState: false,
        ocr: true,
        backupSupported: true
      }
    };
  }
}

module.exports = EngineDetector;



