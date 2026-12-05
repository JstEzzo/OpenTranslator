"use strict";
// Offline translation (local Marian models) was removed from OpenTranslator on
// 2026-12-05 at the owner's request. Text is translated by the online service
// chosen in Settings (Google by default). Anything that still asks for the old
// offline provider gets this explicit answer instead of a silent switch.
const CODE = "OFFLINE_TRANSLATION_DISABLED";
const ENGINE = "local_marian";
const DEFAULT_ENGINE = "google";
const MESSAGE = "A tradução offline foi desativada. Os textos são traduzidos pelo serviço online escolhido em Configurações (Google por padrão).";

function error() {
  return Object.assign(new Error(MESSAGE), { code: CODE });
}
function isOfflineEngine(engine) {
  return engine === ENGINE;
}
// Saved settings from before the removal: the old offline choice becomes Google.
function migrateConfig(cfg) {
  if (cfg && isOfflineEngine(cfg.engine)) return { ...cfg, engine: DEFAULT_ENGINE };
  return cfg;
}

module.exports = { CODE, ENGINE, DEFAULT_ENGINE, MESSAGE, error, isOfflineEngine, migrateConfig };
