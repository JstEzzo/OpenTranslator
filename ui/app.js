// Starts the page. Each subject is a file in ui/app/; this one only sets
// the order in which they start.
import { $, S, loadCfg, log, rpc, updateEngineVisibility, setupCore } from "./app/core.js";
import { loadGames } from "./app/games.js";
import { build } from "./app/page.js";
import { renderGames, setupLibrary } from "./app/library.js";
import { checkForUpdate, linkLabels, watchJobs } from "./app/jobs.js";
import { renderSaves, setupSaves } from "./app/saves.js";
import { loadGlossary, setupSettings } from "./app/settings.js";
import { setupTools } from "./app/tools.js";
import { setupLogPanel } from "./app/logPanel.js";
import { setupCheats } from "./app/cheats.js";
import { setupCompatibility } from "./app/compatibility.js";

setupCore();
await build();
linkLabels(document.body);
setupLibrary();
setupSaves();
setupSettings();
setupTools();

// ==================== INIT ====================
// Set window size (browser --app mode) - só funciona em chrome --app
try {
  if (window && typeof window.resizeTo === "function") {
    window.resizeTo(1000, 660);
    window.moveTo(
      Math.round((screen.width - 1000) / 2),
      Math.round((screen.height - 660) / 2),
    );
  }
} catch (e) {
  /* chrome --app não suporta em todas versões */
}
await loadCfg();
await loadGames();
if ($("cfgEngine")) $("cfgEngine").value = S.cfg.engine || "google";
updateEngineVisibility();
await loadGlossary();
renderGames();
renderSaves();
log("info", "OpenTranslator ready");
watchJobs();
checkForUpdate(false);
// Poll for game process status every 3 seconds
setInterval(async () => {
  if (typeof document !== "undefined" && document.hidden) return;
  try {
    const st = await rpc("checkGame");
    if (!st.running && S.launchedKey) {
      const ec = st.exitCode != null ? " code=" + st.exitCode : "";
      log("info", "Game process exited" + ec);
      S.launchedKey = null;
      renderGames();
    }
  } catch (e) {
    // Silently catch temporary poll errors without polluting UI console logs
  }
}, 3000);

setupLogPanel();
setupCheats();
setupCompatibility();
