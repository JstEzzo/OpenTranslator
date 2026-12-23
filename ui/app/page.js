// Builds the page: menu and tabs.
import { $, S, applyTheme, languageList, loadCfg, rpc, showToast } from "./core.js";
import { t } from "./texts.js";

// ==================== UI ====================
export async function build() {
  try {
    const c = await rpc("loadCfg");
    S.cfg = c;
    S.cfg = { ...(c || {}), lang: "en" };
  } catch (e) { console.warn(`app.js: ${e.message}`); }
  if (!$("application-styles")) {
    const styles = document.createElement("link");
    styles.id = "application-styles";
    styles.rel = "stylesheet";
    styles.href = "styles/base.css?v=20261222-look";
    document.head.appendChild(styles);
    const layout = document.createElement("link");
    layout.rel = "stylesheet";
    layout.href = "styles/layout.css?v=20261222-look";
    document.head.appendChild(layout);
  }
  applyTheme();
  // Audit 2026-12-06 (A-30): tell the user when a write cut by a crash was
  // undone at startup, or could not be undone.
  rpc("getStartupRecovery").then((r) => {
    if (!r) return;
    if (r.notRecovered > 0 || r.corrupt > 0) {
      showToast(t("An interrupted write could not be undone. See the log before translating that game again."), "error");
    } else if (r.recovered > 0) {
      showToast(t("An interrupted write was undone: the game files are back to their originals."), "success");
    }
  }).catch(() => {});

  const langOpts = languageList()
    .map(([code, label]) => `<option value="${code}">${label}</option>`).join("");

  $("root").innerHTML = `
<div id="app">
  <div id="bar">
    <div id="bar-l"><img src="/resources/OpenTranslator.png" style="height:18px;vertical-align:middle;margin-right:6px;border-radius:3px"> OpenTranslator</div>
    <div id="bar-r"></div>
  </div>
  <div id="ly">
    <div id="sd">
      <button class="on" data-t="gl"><svg class="si" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="6" width="20" height="12" rx="3"></rect><path d="M6 12h4M8 10v4M15 11h.01M18 13h.01"></rect></svg><span class="sl">${t("uiGames")}</span></button>
      <button data-t="im"><svg class="si" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"></rect><circle cx="8.5" cy="8.5" r="1.5"></circle><path d="M21 15l-5-5L5 21"></path></svg><span class="sl">${t("tabImages")}</span></button>
      <button data-t="sv"><svg class="si" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"></path><polyline points="17 21 17 13 7 13 7 21"></polyline><polyline points="7 3 7 8 15 8"></polyline></svg><span class="sl">${t("uiSaves")}</span></button>
      <button data-t="cf"><svg class="si" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg><span class="sl">${t("tabConfig")}</span></button>
      <button data-t="ch" id="btn-cheats"><svg class="si" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5"></path></svg><span class="sl">${t("tabCheats")}</span></button>
      <button data-t="lg"><svg class="si" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="8" y1="6" x2="21" y2="6"></line><line x1="8" y1="12" x2="21" y2="12"></line><line x1="8" y1="18" x2="21" y2="18"></line><line x1="3" y1="6" x2="3.01" y2="6"></line><line x1="3" y1="12" x2="3.01" y2="12"></line><line x1="3" y1="18" x2="3.01" y2="18"></line></svg><span class="sl">${t("tabLog")}</span></button>
      <button data-t="pf" id="btn-performance"><svg class="si" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83"></path></svg><span class="sl">${t("tabCompatibility")}</span></button>
    </div>
    <div id="mc">
      <section id="tb-im" class="tb"></section>

      <!-- GAMES -->
      <div id="tb-gl" class="tb on"><div class="library-heading"><div><h1>Library</h1><p>Your games and translations in one place.</p></div><button id="glAdd" class="btn primary">+ Add game</button></div>
        <div id="drop-zone">
          <div class="dz-txt">Drop the game executable here or click Add game.</div>
        </div>
        <div class="gl-bar">
          <input id="glSearch" placeholder="${t("searchGames")}" class="gl-inp">
          <button id="glRefresh" class="btn sm" title="${t("refresh")}">Refresh</button>
        </div>
        <div id="gl-list"></div>
        <div id="gl-loading" style="display:none">
          <div class="launch-box">
            <div class="launch-title" id="gl-loading-title">Launching game...</div>
            <div class="launch-sub" id="gl-loading-sub">Preparing the environment, translations, and patches</div>
            <div class="launch-track"><div id="gl-loading-bar" style="width:15%"></div></div>
            <div class="launch-line"><span id="gl-loading-msg">Starting pipeline checks...</span><span id="gl-loading-pct">15%</span></div>
            <div id="gl-loading-stream"></div>
          </div>
        </div>
      </div>

      <!-- SAVES -->
      <div id="tb-sv" class="tb">
        <div class="library-heading">
          <h1>${t("uiSaves")}</h1>
          <span style="flex:1"></span>
          <button id="svOpenDir" class="btn sm">${t("btnBrowse")}</button>
          <button id="svRef" class="btn sm">${t("refresh")}</button>
        </div>
        <div id="sv-list"></div>
      </div>

      <!-- CONFIG -->
      <div id="tb-cf" class="tb"><header class="page-heading"><div><h1>Settings</h1><p>Translation, reading preferences, and tools grouped by purpose.</p></div><span id="settings-save-status" role="status">Changes are saved automatically</span></header><div class="settings-grid"><section class="cg"><h2>Reading and library</h2><p class="section-description">Adjust the interface for comfortable reading. Changes are saved automatically.</p><div class="settings-fields">
<label for="cfgAppLang">Application language</label><select id="cfgAppLang" aria-label="Application language" data-no-i18n><option value="en">English</option><option value="pt">Português (Brasil)</option></select>
<label for="cfgUiFontSize">Text size</label><select id="cfgUiFontSize"><option value="14">Standard · 14 px</option><option value="16">Comfortable · 16 px</option><option value="18">Large · 18 px</option><option value="20">Extra large · 20 px</option></select>
<label for="themeAccent">Accent color</label><input id="themeAccent" type="color">
<label for="cfgLibrarySort">Sort games by</label><select id="cfgLibrarySort"><option value="title">Name · A–Z</option><option value="recent">Most recent</option></select>
<label for="cfgShowPaths">Show game paths</label><input id="cfgShowPaths" type="checkbox">
<label for="cfgReduceMotion">Reduce animations</label><input id="cfgReduceMotion" type="checkbox">
</div></section><div class="cg">
          <h4>${t("cfgTrans")}</h4>
          <div class="cg-body">
            <div class="ci"><label>${t("cfgSrc")}</label><select id="cfgSL">${langOpts}</select></div>
            <div class="ci"><label>${t("cfgDst")}</label><select id="cfgTL">${langOpts}</select></div>
            <div class="ci"><label>${t("cfgEngine")}</label><select id="cfgEngine">
              <option value="google">${t("cfgEngineGoogle")}</option>
              <option value="bing">${t("cfgEngineBing")}</option>
              <option value="multi">${t("cfgEngineMulti")}</option>
              <option value="llm">${t("cfgEngineLlm")}</option>
              <option value="deepl">${t("cfgEngineDeepl")}</option>
            </select></div>
            <p class="section-description" id="cfgOfflineNotice">Offline translation was disabled. Game texts are sent to the selected online service.</p>
            
            <!-- Settings de LLM -->
            <div id="llmConfigArea" style="display:none;flex-direction:column;gap:6px;margin-top:8px;padding:8px;background:var(--bg2);border:1px dashed var(--bd);border-radius:4px">
              <div class="ci"><label>LLM provider</label><select id="cfgLlmProvider" style="font-size:10px">
                <option value="openai">OpenAI</option>
                <option value="deepseek">DeepSeek</option>
                <option value="anthropic">Claude/Anthropic</option>
                <option value="local">Ollama/LM Studio (Local)</option>
              </select></div>
              <div class="ci"><label>API Key</label><input id="cfgLlmApiKey" type="password" placeholder="API key" style="width:120px;padding:2px 4px;background:var(--bg);color:var(--txt);border:1px solid var(--bd);border-radius:3px;font-size:10px"></div>
              <div class="ci"><label>Model</label><input id="cfgLlmModel" type="text" placeholder="Ex: gpt-4o-mini" style="width:120px;padding:2px 4px;background:var(--bg);color:var(--txt);border:1px solid var(--bd);border-radius:3px;font-size:10px"></div>
              <div class="ci"><label>Base URL</label><input id="cfgLlmBaseUrl" type="text" placeholder="Ex: http://localhost:11434/v1" style="width:120px;padding:2px 4px;background:var(--bg);color:var(--txt);border:1px solid var(--bd);border-radius:3px;font-size:10px"></div>
              <div class="ci" style="flex-direction:column;align-items:stretch"><label>System prompt</label><textarea id="cfgLlmPrompt" rows="3" placeholder="Translation instructions..." style="padding:4px;background:var(--bg);color:var(--txt);border:1px solid var(--bd);border-radius:3px;font-size:10px;resize:vertical;margin-top:2px"></textarea></div>
            </div>
            
            <!-- Settings de DeepL -->
            <div id="deeplConfigArea" style="display:none;flex-direction:column;gap:6px;margin-top:8px;padding:8px;background:var(--bg2);border:1px dashed var(--bd);border-radius:4px">
              <div class="ci"><label>DeepL API Key</label><input id="cfgDeeplApiKey" type="password" placeholder="API key DeepL" style="width:120px;padding:2px 4px;background:var(--bg);color:var(--txt);border:1px solid var(--bd);border-radius:3px;font-size:10px"></div>
              <div class="ci" style="justify-content:space-between;align-items:center"><label>Use the free API</label><input id="cfgDeeplUseFree" type="checkbox" checked style="margin:0"></div>
            </div>
            <!-- Audit 2026-12-06: Bing through the official Microsoft Translator API -->
            <div id="bingConfigArea" style="display:none;flex-direction:column;gap:6px;margin-top:8px;padding:8px;background:var(--bg2);border:1px dashed var(--bd);border-radius:4px">
              <div class="ci"><label>Microsoft Translator key (Bing)</label><input id="cfgBingApiKey" type="password" placeholder="Azure AI Translator key" style="width:120px;padding:2px 4px;background:var(--bg);color:var(--txt);border:1px solid var(--bd);border-radius:3px;font-size:10px"></div>
              <div class="ci"><label>Key region</label><input id="cfgBingRegion" type="text" placeholder="e.g. brazilsouth" style="width:120px;padding:2px 4px;background:var(--bg);color:var(--txt);border:1px solid var(--bd);border-radius:3px;font-size:10px"></div>
              <div class="ci" style="font-size:10px;opacity:.8">Without a key, Bing's free page refuses requests and Bing is left out.</div>
            </div>
            <div class="ci">
              <label>${t("wordWrapLimit")}</label>
              <input id="cfgWordWrapLimit" type="number" min="0" max="100" style="width:60px;padding:2px 4px;background:var(--bg);color:var(--txt);border:1px solid var(--bd);border-radius:3px;font-size:10px">
            </div>
          </div>
        </div><div class="cg">
          <h4>${t("glossary")}</h4>
          <div class="cg-body">
            <div class="ci" style="flex-direction:column;align-items:stretch;gap:4px">
              <div id="glossary-list" style="max-height:200px;overflow-y:auto"></div>
              <div style="display:flex;gap:4px">
                <input id="glossary-term" placeholder="${t("glossaryTerm")}" style="flex:1;padding:3px 6px;background:var(--bg);border:1px solid var(--bd);color:var(--txt);border-radius:3px;font-size:10px">
                <input id="glossary-trans" placeholder="${t("glossaryTrans")}" style="flex:1;padding:3px 6px;background:var(--bg);border:1px solid var(--bd);color:var(--txt);border-radius:3px;font-size:10px">
                <button id="glossary-add" class="btn xs">${t("glossaryAdd")}</button>
              </div>
              <div style="display:flex;gap:4px;justify-content:flex-end">
                <button id="glossary-save" class="btn xs pri">${t("glossarySave")}</button>
              </div>
            </div>
          </div>
        </div></div><details class="settings-advanced"><summary>Engine and file tools</summary><p>Choose a game when using a tool. These options do not change games automatically.</p><div class="settings-grid"><div class="cg">
          <h4>${t("toolsUnity")}</h4>
          <span class="help-tip">${t("descUnity")}</span>
          <div class="tools-grid">
            <button class="btn sm unity-install">${t("btnInstallUnity")}</button>
          </div>
        </div><div class="cg">
          <h4>${t("toolsWolf")}</h4>
          <span class="help-tip">${t("descWolf")}</span>
          <div class="tools-grid">
            <button class="btn sm wolf-extract">${t("btnExtractWolf")}</button>
            <button class="btn sm wolf-pack">${t("btnPackWolf")}</button>
          </div>
        </div><div class="cg">
          <h4>${t("toolsRpgm")}</h4>
          <span class="help-tip">${t("descRpgm")}</span>
          <div class="tools-grid">
            <button class="btn sm overlay-install">${t("btnInstallOverlay")}</button>
            <button class="btn sm excel-export">${t("btnExportExcel")}</button>
            <button class="btn sm excel-import">${t("btnImportExcel")}</button>
          </div>
        </div><div class="cg">
          <h4>${t("toolsEvb")}</h4>
          <span class="help-tip">${t("descEvb")}</span>
          <div class="tools-grid">
            <button class="btn sm evb-extract">${t("btnUnpackEvb")}</button>
          </div>
        </div></div></details><details class="settings-advanced"><summary>Connection, diagnostics, and history</summary><div class="settings-grid"><div class="cg">
          <h4>${t("cfgDiagnostics")}</h4>
          <div class="cg-body">
            <div class="ci"><label>${t("cfgTest")}</label><button id="testTr" class="btn sm">${t("cfgTest")}</button></div>
            <div class="ci"><label>${t("cfgTestRes")}</label><span id="testTrRes" style="font-size:10px;color:var(--txt3)">-</span></div>
            <div class="ci" style="border-top:1px dashed var(--bd);padding-top:8px;margin-top:4px">
              <label>Self-test</label>
              <button id="btnSelfTest" class="btn sm pri">Run self-test</button>
            </div>
            <div class="ci">
              <label>New version</label>
              <button id="btnCheckUpdate" class="btn sm">Check for a new version</button>
            </div>
            <div class="ci">
              <label>System diagnostic bundle</label>
              <button id="btnExportDiag" class="btn sm">Export diagnostics</button>
            </div>
            <div class="ci">
              <label>Evidence matrix</label>
              <button id="btnEvidenceMatrix" class="btn sm">View evidence</button>
            </div>
          </div>
        </div><div class="cg" id="provider-health-card" >
          <div style="display:flex; justify-content:space-between; align-items:center; padding:6px 10px; border-bottom:1px solid var(--bd)">
            <h4 style="margin:0; font-size:11px">Provider Health & Circuit Breaker</h4>
            <button id="btnRefreshProviderHealth" class="btn xs" style="font-size:9px">Refresh</button>
          </div>
          <div class="cg-body" style="padding:8px 10px; display:flex; flex-direction:column; gap:6px">
            <div id="provider-health-notice" style="display:none; padding:6px 8px; border-radius:4px; font-size:10px; font-weight:600"></div>
            <div id="provider-health-grid" style="display:grid; grid-template-columns:1fr 1fr; gap:6px">
              <!-- Renderizado via refreshProviderHealth -->
            </div>
          </div>
        </div><div class="cg">
          <h4>${t("cfgCache")}</h4>
          <div class="cg-body">
            <div class="ci">
              <label>${t("cfgClearHistory")}</label>
              <button id="clearGlobalCache" class="btn sm">${t("btnClearHistory")}</button>
            </div>
          </div>
        </div></div></details></div>

      <!-- CHEATS -->
      <!-- CHEATS -->
      <div id="tb-ch" class="tb" style="flex-direction:column;gap:12px;padding:12px;overflow-y:auto;height:100%">
        <div class="library-heading"><h1>${t("tabCheats")}</h1></div>
        <div id="cheat-no-game">
          ${t("cheatNoGameConnected")}
        </div>
        <div id="cheat-panel" style="display:none;flex-direction:column;gap:12px">
          <!-- Subtabs Navigation -->
          <div class="cheat-tabs">
            <button id="cheatSubTabGeral" class="btn sm active">${t("cheatGeral")}</button>
            <button id="cheatSubTabGrupo" class="btn sm">${t("cheatGrupo")}</button>
            <button id="cheatSubTabInv" class="btn sm">${t("cheatInv")}</button>
          </div>
          
           <!-- Tab 1: Geral / Batalha -->
           <div id="cheat-sec-geral" style="display:flex;flex-direction:column;gap:12px">
             <!-- Live Telemetry Panel -->
             <div class="cg" style="margin-bottom:0">
               <h4 style="display:flex;justify-content:space-between;align-items:center">
                 <span>${t("cheatTelemetryTitle") || "Live telemetry"}</span>
                 <span id="cheat-telemetry-status" style="font-size:9px;color:var(--txt3)">${t("cheatTelemetryWaiting") || "Waiting for connection…"}</span>
               </h4>
               <div class="cg-body" style="display:flex;flex-wrap:wrap;gap:10px;padding:8px 12px">
                 <div style="display:flex;flex-direction:column;gap:2px;flex:1;min-width:90px">
                   <label style="font-size:9px;color:var(--txt2)">HP</label>
                   <div style="font-size:13px;font-weight:700;color:var(--red);font-family:var(--fontGame)"><span id="tele-hp-cur">—</span> / <span id="tele-hp-max">—</span></div>
                 </div>
                 <div style="display:flex;flex-direction:column;gap:2px;flex:1;min-width:90px">
                   <label style="font-size:9px;color:var(--txt2)">MP</label>
                   <div style="font-size:13px;font-weight:700;color:var(--accent2);font-family:var(--fontGame)"><span id="tele-mp-cur">—</span> / <span id="tele-mp-max">—</span></div>
                 </div>
                 <div style="display:flex;flex-direction:column;gap:2px;flex:1;min-width:90px">
                   <label style="font-size:9px;color:var(--txt2)">Gold</label>
                   <div style="font-size:13px;font-weight:700;color:var(--green);font-family:var(--fontGame)"><span id="tele-gold">—</span></div>
                 </div>
                 <div style="display:flex;flex-direction:column;gap:2px;flex:1;min-width:90px">
                   <label style="font-size:9px;color:var(--txt2)">Loc.</label>
                   <div style="font-size:11px;color:var(--txt);font-family:var(--fontGame);white-space:nowrap;overflow:hidden;text-overflow:ellipsis"><span id="tele-map">—</span></div>
                 </div>
               </div>
             </div>

             <div id="cheat-rpg-general" class="cg" style="margin-bottom:0">
               <h4>${t("cheatGeneralMods")}</h4>
              <div class="cg-body" style="display:flex;flex-direction:column;gap:8px">
                <div class="ci" style="display:flex;justify-content:space-between;align-items:center">
                  <label>${t("cheatGold")}</label>
                  <div style="display:flex;gap:4px;align-items:center">
                    <input id="cheatGoldVal" type="number" style="width:100px;padding:3px 6px;background:var(--bg);color:var(--txt);border:1px solid var(--bd);border-radius:3px;font-size:10px" value="0">
                    <button id="cheatGoldBtn" class="btn sm">${t("cheatSetBtn")}</button>
                  </div>
                </div>
                <div class="ci" style="display:flex;justify-content:space-between;align-items:center">
                  <label>${t("cheatNoClip")}</label>
                  <input id="cheatThrough" type="checkbox">
                </div>
                <div class="ci" style="display:flex;justify-content:space-between;align-items:center">
                  <label>${t("cheatDisableEncounters")}</label>
                  <input id="cheatNoEncounter" type="checkbox">
                </div>
              </div>
            </div>
            
            <div id="cheat-rpg-battle" class="cg" style="margin-bottom:0">
              <h4>${t("cheatBattleGodMode")}</h4>
              <div class="cg-body" style="display:flex;flex-wrap:wrap;gap:6px;padding:6px 12px">
                <button id="cheatGodHP" class="btn sm">${t("cheatInfiniteHPLabel")} [OFF]</button>
                <button id="cheatGodMP" class="btn sm">${t("cheatInfiniteMPLabel")} [OFF]</button>
                <button id="cheatInstaWin" class="btn sm pri">${t("cheatInstaWin")}</button>
                <button id="cheatInstaKill" class="btn sm dgr">${t("cheatInstaKill")}</button>
              </div>
            </div>
            
            <div id="cheat-rpg-tools" class="cg" style="margin-bottom:0">
              <h4>${t("cheatTools")}</h4>
              <div class="cg-body" style="display:flex;flex-wrap:wrap;gap:6px;padding:6px 12px">
                <button id="cheatOpenDevTools" class="btn sm">${t("cheatDevTools")}</button>
              </div>
            </div>

            <div class="cg" style="margin-bottom:0">
              <h4>Speed &amp; Hotkeys</h4>
              <div class="cg-body" style="display:flex;flex-direction:column;gap:8px;padding:8px 12px">
                <div class="ci" style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
                  <label style="flex:1;min-width:140px">Speed up game (hold the key)</label>
                  <div style="display:flex;gap:4px;align-items:center">
                    <select id="cheatSpeedKey" style="width:110px;padding:3px 6px;background:var(--bg);color:var(--txt);border:1px solid var(--bd);border-radius:3px;font-size:10px"></select>
                    <input id="cheatSpeedMult" type="number" min="1" max="10" value="3" title="Speed multiplier" aria-label="Speed multiplier" style="width:52px;padding:3px 6px;background:var(--bg);color:var(--txt);border:1px solid var(--bd);border-radius:3px;font-size:10px">
                  </div>
                </div>
                <div id="cheatHotkeyRows" style="display:flex;flex-direction:column;gap:6px"></div>
                <div style="display:flex;justify-content:flex-end">
                  <button id="cheatApplyHotkeys" class="btn sm pri">Apply hotkeys</button>
                </div>
              </div>
            </div>

            <!-- Live Memory Scanner (renpy.store / Universal) -->
            
            <!-- AppData Save Manager Card (Ren'Py / Universal) -->
            <div class="cg" id="renpy-appdata-card" style="margin-bottom:0">
              <div style="display:flex; justify-content:space-between; align-items:center; padding:8px 12px; border-bottom:1px solid var(--bd)">
                <h4 style="margin:0; font-size:11px; display:flex; align-items:center; gap:6px">
                  <span>${t("cheatSaveManager")}</span>
                </h4>
                <div style="display:flex; gap:6px">
                  <button id="cheatOpenAppDataBtn" class="btn sm">${t("cheatOpenSaveFolder")}</button>
                  <button id="cheatRefreshAppDataBtn" class="btn sm" style="font-size:10px">${t("cheatRefresh")}</button>
                </div>
              </div>
              <div class="cg-body" style="padding:10px 12px; display:flex; flex-direction:column; gap:8px">
                <div style="font-size:10px; color:var(--txt2); word-break:break-all">
                  <strong>${t("cheatResolvedPath")}</strong> <span id="renpy-appdata-full-path" style="color:var(--txt)">${t("cheatAwaitingGame")}</span>
                </div>
                <div style="font-size:10px; color:var(--txt2)">
                  <strong>${t("cheatResolutionMethod")}</strong> <span id="renpy-appdata-method" style="color:var(--accent2)">-</span>
                </div>
                <div>
                  <div style="font-size:10px; font-weight:600; color:var(--txt2); margin-bottom:4px">${t("cheatDetectedSaves")}</div>
                  <div id="renpy-appdata-file-list" style="display:flex; flex-wrap:wrap; gap:4px; max-height:120px; overflow-y:auto; padding:4px; background:var(--bg2); border:1px solid var(--bd); border-radius:4px">
                    <span style="font-size:10px; color:var(--txt3)">${t("cheatNoSavesYet")}</span>
                  </div>
                </div>
              </div>
            </div>

            <div class="cg" id="renpy-live-scanner" style="margin-bottom:0">
              <div style="display:flex; justify-content:space-between; align-items:center; padding:0 6px">
                <h4>Live Memory Scanner (renpy.store)</h4>
                <button id="cheatRenpyScanBtn" class="btn sm pri">Scan Variables</button>
              </div>
              
              <div style="padding: 6px;">
                <input id="cheatRenpySearch" type="text" placeholder="Filter variables (e.g., points, love, money)..." style="width:100%; padding:4px; font-size:10px; background:var(--bg); color:var(--txt); border:1px solid var(--bd); border-radius:3px">
              </div>

              <div class="cg-body" id="renpy-var-list" style="display:flex; flex-direction:column; gap:4px; padding:8px 12px; max-height:400px; overflow-y:auto">
                <div style="text-align: center; color: var(--txt3); font-size: 10px;">
                  Click "Scan Variables" to read renpy.store
                </div>
              </div>
            </div>
          </div>
          
          <!-- Tab 2: Membros / HP -->
          <div id="cheat-sec-grupo" style="display:none;flex-direction:column;gap:12px">
            <div class="cg" style="margin-bottom:0">
              <h4>${t("cheatGroupHP")}</h4>
              <div class="cg-body" id="cheat-actors-list" style="display:flex;flex-direction:column;gap:8px;padding:8px 12px">
                <!-- Renderizado dinamicamente -->
              </div>
            </div>
          </div>
          
          <!-- Tab 3: Inventário -->
          <div id="cheat-sec-inv" style="display:none;flex-direction:column;gap:12px">
            <!-- Add Item Section -->
            <div class="cg" style="margin-bottom:0">
              <h4>${t("cheatAddInvItem")}</h4>
              <div class="cg-body" style="display:flex;flex-direction:column;gap:8px;padding:8px 12px">
                <div class="ci" style="display:flex;flex-direction:column;gap:4px;align-items:stretch">
                  <label style="font-size:9px;color:var(--txt3)">${t("cheatSelectItem")}</label>
                  <select id="cheatInvItemSelect" style="width:100%;padding:4px;background:var(--bg);color:var(--txt);border:1px solid var(--bd);border-radius:3px;font-size:10px">
                    <option value="">${t("cheatWaitingGameData")}</option>
                  </select>
                </div>
                <div class="ci" style="display:flex;justify-content:space-between;align-items:center">
                  <label>${t("cheatQty")}</label>
                  <div style="display:flex;gap:4px;align-items:center">
                    <input id="cheatInvItemQty" type="number" style="width:60px;padding:3px;background:var(--bg);color:var(--txt);border:1px solid var(--bd);border-radius:3px;font-size:10px" value="1" min="1">
                    <button id="cheatInvItemAddBtn" class="btn sm pri">${t("cheatAddBtn")}</button>
                  </div>
                </div>
              </div>
            </div>
            
            <!-- Inventory List -->
            <div class="cg" style="margin-bottom:0">
              <div style="display:flex;justify-content:space-between;align-items:center;padding:0 6px">
                <h4>${t("cheatInvItems")}</h4>
                <input id="cheatInvSearch" type="text" placeholder="${t("cheatFilter")}" style="width:100px;padding:2px 6px;font-size:9px;background:var(--bg);color:var(--txt);border:1px solid var(--bd);border-radius:3px">
              </div>
              <div class="cg-body" id="cheat-inventory-list" style="display:flex;flex-direction:column;gap:4px;padding:8px 12px;max-height:300px;overflow-y:auto">
                <!-- Renderizado dinamicamente -->
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- LOG -->
      <div id="tb-lg" class="tb">
        <div class="lg-header">
          <h1>Log</h1>
          <span style="flex:1"></span>
          <button id="cpyL" class="btn sm" title="${t("btnCopy")}">${t("btnCopy")}</button>
          <button id="clrL" class="btn sm">${t("btnClear")}</button>
        </div>
        <div id="lb"></div>
      </div>

      <div id="tb-pf" class="tb">
        <header class="page-heading"><div><h1>Compatibility</h1><p>Check engine capabilities, known issues, and remaining work.</p></div><button id="btnRefreshMatrix" class="btn">Refresh</button></header>
        <div class="compat-summary" id="compat-summary">Loading information…</div>
        <label class="search-label" for="compat-search">Search by engine, version, or issue</label>
        <div class="compat-filters"><input id="compat-search" type="search" placeholder="Example: Unity, fonts, Python 2, cheats…"><select id="compat-status" aria-label="Status"><option value="">All</option><option value="PARTIAL">Partial support</option><option value="INCOMPLETE">Integration pending</option></select></div>
        <ul class="compat-legend"><li><span class="compat-badge partial">Partial support</span> <span>Some parts work and were tested; this does not cover every game.</span></li><li><span class="compat-badge pending">Integration pending</span> <span>The engine can be recognized, but translation is not ready yet.</span></li></ul>
        <div id="pf-matrix-rows" class="compat-grid" aria-live="polite"></div>
        <details class="diagnostic-details"><summary>Translation speed test</summary><p>Sends test requests to the provider. Speed depends on your connection and service limits.</p><button id="btnRunBenchmark" class="btn">Measure speed now</button><div id="pf-bench-details"><dl class="bench-summary"><dt>Safe speed</dt><dd id="pf-safe-val">—</dd><dt>Sustained</dt><dd id="pf-sustained-val">—</dd><dt>Peak</dt><dd id="pf-peak-val">—</dd><dt>Saturation</dt><dd id="pf-saturation-val">—</dd></dl></div><table><thead><tr><th>Workers</th><th>Mean</th><th>Median</th><th>Min</th><th>Max</th><th>Std. dev.</th><th>p95</th><th>429</th></tr></thead><tbody id="pf-bench-rows"></tbody></table></details>
      </div>
    </div>
  </div>
  <div id="statusbar">
    <span id="sbInfo">${t("uiTitle")}</span>
    <span id="sbCenter"></span>
    <span id="sbRight"><span id="sbGames">0</span> ${t("statusGames")}</span>
  </div>
</div>
<div id="modal"></div>`;

  await loadCfg();
}
