/**
 * server.js — Ponto de Entrada Principal do Servidor OpenTranslator
 *
 * Responsabilidades:
 * - Inicializar variáveis e diretórios globais (ROOT, WWW_DIR, GL_DIR, DATA_DIR)
 * - Configurar agentes HTTPS com keepAlive para alta performance
 * - Gerenciar ciclo de vida do processo, sinais de shutdown e limpeza de PIDs órfãos
 * - Inicializar subsistemas centrais (logger, cache/SQLite, httpServer, hookServer)
 *
 * Localização Arquitetural:
 * Ponto de Entrada / Inicialização de Sistema (Application Host & Bootstrap)
 *
 * Principais componentes:
 * - shutdownAll()
 * - tryListen() via src/services/httpServer.js
 * - startHookServer() via src/services/cheatServer.js
 */

const fs = require("fs");
const path = require("path");

// ==================== CONSTANTES GLOBAIS ====================
global.ROOT     = __dirname;
global.WWW_DIR  = fs.existsSync(path.join(__dirname, "ui")) ? path.join(__dirname, "ui") : path.join(__dirname, "www");
global.GL_DIR   = process.env.OPENT_GAME_LIB_DIR ? path.resolve(process.env.OPENT_GAME_LIB_DIR) : path.join(__dirname, "gameLib");
global.DATA_DIR = process.env.OPENT_DATA_DIR ? path.resolve(process.env.OPENT_DATA_DIR) : path.join(__dirname, "data");
if (!fs.existsSync(global.DATA_DIR)) fs.mkdirSync(global.DATA_DIR, { recursive: true });
global.CFG_PATH = path.join(global.DATA_DIR, "openT.json");
global.LOG_PATH = path.join(global.DATA_DIR, "openT.log");

// Redireciona stdout/stderr pro log file
try {
  const logStream = fs.createWriteStream(global.LOG_PATH.replace("openT.log", "server_stdout.log"), { flags: "a" });
  process.stdout = logStream;
  process.stderr = logStream;
} catch (e) {}

const https = require("https");

https.globalAgent = new https.Agent({ keepAlive: true, maxSockets: 32, keepAliveMsecs: 10000 });

global.PORT     = process.env.PORT || 8080;

if (!fs.existsSync(global.DATA_DIR))
  fs.mkdirSync(global.DATA_DIR, { recursive: true });

// ==================== ESTADO GLOBAL ====================
global.launchedProc      = null;
global.launchedKey       = null;
global.launchedBak       = null;
global.restoreTimeout    = null;
global.activeCheatSocket = null;
global.lastGameState     = null;
global.pendingCheatCommands = [];
global.lastCheatPollTime = 0;

// ==================== LOGGER ====================
// Deve ser carregado ANTES de qualquer outro módulo que use global.log
const loggerManager = require("./src/utils/loggerManager");
loggerManager.setLogPath(global.LOG_PATH);
loggerManager.installGlobal();

// ==================== TRATAMENTO DE EXCEÇÕES ====================
process.on("uncaughtException", (err) => {
  global.log("error", err);
});

process.on("unhandledRejection", (reason) => {
  global.log("error", reason instanceof Error ? reason : new Error("Unhandled Rejection: " + reason));
});

// Signals and HTTP requests share one awaited teardown.
const shutdownCoordinator = require('./src/core/jobs/shutdownCoordinator');
global.shutdownAll = shutdownCoordinator.requestShutdown;
shutdownCoordinator.installSignalHandlers();

// ==================== INICIALIZAÇÃO DOS MÓDULOS ====================
// O cache precisa ser carregado para inicializar o SQLite imediatamente
require("./src/services/cache");

// ==================== RECUPERAÇÃO DE GRAVAÇÃO INTERROMPIDA ====================
// Audit 2026-12-06 (A-30): a write cut by a crash or a closed window is undone
// from its recorded copy, one game at a time and only under that game's lock.
// The outcome stays available to the interface (RPC getStartupRecovery).
try {
  global.STARTUP_RECOVERY = {
    checkedAt: new Date().toISOString(),
    results: require("./src/core/backup/applyTransaction").recoverAtStartup({ log: (level, message) => global.log(level, message) }),
  };
} catch (err) {
  global.STARTUP_RECOVERY = { checkedAt: new Date().toISOString(), error: err.message, results: [] };
  global.log("error", "[Recuperação] Falha ao verificar transações interrompidas: " + err.message);
}

// ==================== SERVIDOR HTTP ====================
const { tryListen } = require("./src/services/httpServer");
tryListen(global.PORT);

// Old records of data/ leave after the recovery above has read them.
setImmediate(() => require('./src/core/jobs/dataHousekeeping').runAtStartup({ dataDir: global.DATA_DIR, log: (level, message) => global.log(level, message) }));

// ==================== HOOK SERVER (WebSocket + HTTP 16005) ====================
const { startHookServer } = require("./src/services/cheatServer");
// OPENT_HOOK_PORT lets a test server run beside the user's app, which owns
// 16005 (the port game hooks connect to).
startHookServer(Number(process.env.OPENT_HOOK_PORT) || 16005).catch((err) => {
  global.log("error", "Falha ao iniciar servidor de hooks: " + err.message);
});
