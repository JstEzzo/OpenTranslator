// Settings screen and glossary.
import {
  $,
  S,
  esc,
  log,
  qsa,
  refreshProviderHealth,
  rpc,
  saveCfg,
  saveCfgFromScreen,
  showToast,
  updateEngineVisibility,
} from "./core.js";
import { _lang, t } from "./texts.js";
import { loadGames } from "./games.js";
import { renderGames } from "./library.js";
import { openEdit } from "./editGame.js";
import { renderSaves } from "./saves.js";

// ==================== GLOSSARY ====================
let glossaryEntries = [];

export async function loadGlossary() {
  try {
    glossaryEntries = await rpc("loadGlossary");
  } catch (e) {
    glossaryEntries = [];
  }
  renderGlossary();
}

function renderGlossary() {
  const gl = $("glossary-list");
  if (!gl) return;
  if (!glossaryEntries.length) {
    gl.innerHTML =
      '<div style="color:var(--txt3);font-size:10px;padding:4px 0">No glossary terms</div>';
    return;
  }
  gl.innerHTML = glossaryEntries
    .map(
      (e, i) =>
        '<div style="display:flex;gap:4px;align-items:center;padding:2px 0;font-size:10px"><span style="flex:1;color:var(--txt2)">' +
        esc(e.term || "") +
        '</span><span style="color:var(--txt3)">→</span><span style="flex:1;color:var(--txt)">' +
        esc(e.translation || "") +
        '</span><button class="btn xs dgr glossary-rm" data-idx="' +
        i +
        '">✕</button></div>',
    )
    .join("");
  qsa(".glossary-rm").forEach((b) =>
    b.addEventListener("click", function () {
      const idx = parseInt(this.dataset.idx);
      if (!isNaN(idx)) glossaryEntries.splice(idx, 1);
      renderGlossary();
    }),
  );
}

/** Connects this part to the page; app.js calls it once, after the page exists. */
export function setupSettings() {
  $("svRef")?.addEventListener("click", renderSaves);
  $("glAdd")?.addEventListener("click", () => openEdit(null));
  $("glSearch")?.addEventListener("input", renderGames);
  $("glRefresh")?.addEventListener("click", async () => {
    await loadGames();
    renderGames();
  });
  // ==================== CONFIG ====================
  $("cfgAppLang")?.addEventListener("change", async function () {
    const next = this.value === "pt" ? "pt" : "en";
    if (next === _lang) return;
    // The choice is stored in this browser profile, so it applies before the server answers.
    if (!window.OT_I18N?.setLang(next)) {
      this.value = _lang;
      showToast("Could not change language: the browser did not allow saving the choice", "error");
      return;
    }
    S.cfg.lang = next;
    try { await saveCfg(); } catch (_) { /* the local choice is enough to switch */ }
    location.reload();
  });
  $("cfgSL")?.addEventListener("change", saveCfgFromScreen);
  $("cfgTL")?.addEventListener("change", saveCfgFromScreen);
  $("cfgEngine")?.addEventListener("change", function () {
    S.cfg.engine = this.value;
    updateEngineVisibility();
    saveCfgFromScreen();
  });
  $("cfgLlmProvider")?.addEventListener("change", saveCfgFromScreen);
    $("btnRefreshProviderHealth")?.addEventListener("click", refreshProviderHealth);
    setInterval(refreshProviderHealth, 15000);
    refreshProviderHealth();
  $("cfgLlmApiKey")?.addEventListener("change", saveCfgFromScreen);
  $("cfgLlmModel")?.addEventListener("change", saveCfgFromScreen);
  $("cfgLlmBaseUrl")?.addEventListener("change", saveCfgFromScreen);
  $("cfgLlmPrompt")?.addEventListener("change", saveCfgFromScreen);
  $("cfgDeeplApiKey")?.addEventListener("change", saveCfgFromScreen);
  $("cfgDeeplUseFree")?.addEventListener("change", saveCfgFromScreen);
  $("cfgBingApiKey")?.addEventListener("change", saveCfgFromScreen);
  $("cfgBingRegion")?.addEventListener("change", saveCfgFromScreen);
  $("cfgWordWrapLimit")?.addEventListener("change", saveCfgFromScreen);
  for (const id of ["cfgUiFontSize", "cfgLibrarySort", "cfgShowPaths", "cfgReduceMotion"]) {
    $(id)?.addEventListener("change", saveCfgFromScreen);
  }
  $("themeAccent")?.addEventListener("change", saveCfgFromScreen);
  $("glossary-add")?.addEventListener("click", function () {
    const term = $("glossary-term")?.value.trim();
    const trans = $("glossary-trans")?.value.trim();
    if (!term || !trans) return;
    glossaryEntries.push({ term, translation: trans });
    $("glossary-term").value = "";
    $("glossary-trans").value = "";
    renderGlossary();
  });
  $("glossary-save")?.addEventListener("click", async function () {
    try {
      await rpc("saveGlossary", { entries: glossaryEntries });
      log("success", t("glossarySaved").replace("{n}", glossaryEntries.length));
    } catch (e) {
      log("error", "Glossary save failed: " + e.message);
    }
  });
}
