// Games of the library: load, save, remove, recognize the engine and open.
import { $, S, dirname, esc, rpc, showToast, subscribeTelemetry } from "./core.js";
import { t, tr } from "./texts.js";
import { renderGames } from "./library.js";
import { lastLogId } from "./logPanel.js";

// ==================== PRE-TRANSLATION PIPELINE ====================
// (handled server-side via RPC)

export async function refreshAppDataCard(gameKey, gameDir, gameTitle) {
  try {
    const res = await rpc("getRenpyAppDataStatus", { gameDir, gameTitle });
    const card = $("renpy-appdata-card");
    if (!card) return;
    if (res && res.appDataDir) {
      card.style.display = "block";
      const pathEl = $("renpy-appdata-full-path");
      const methodEl = $("renpy-appdata-method");
      const listEl = $("renpy-appdata-file-list");
      if (pathEl) pathEl.textContent = res.appDataDir;
      if (methodEl) methodEl.textContent = res.method || "Automatic";
      if (listEl) {
        const saves = res.saves || [];
        if (saves.length === 0) {
          listEl.innerHTML = "<span style=\"font-size:10px; color:var(--txt3)\">No saves found yet</span>";
        } else {
          listEl.innerHTML = saves.map(s => '<span style="font-size:9px; background:var(--bg3); border:1px solid var(--bd); padding:2px 6px; border-radius:3px">' + esc(s) + '</span>').join("");
        }
      }
    } else {
      const pathEl = $("renpy-appdata-full-path");
      if (pathEl) pathEl.textContent = "Not detected, or no external saves";
    }
  } catch (e) { console.warn(`app.js: ${e.message}`); }
}

let launchMutex = false;

let telemetryPollTimer = null;

function startTelemetryLoop() {
  if (telemetryPollTimer) clearInterval(telemetryPollTimer);
  const tsHandler = (state) => {
    const hs = state;
    if (!hs) return;
    const hpCur = hs.hp_cur ?? hs.hp ?? hs.currentHp ?? hs["hp_cur"];
    const hpMax = hs.hp_max ?? hs.maxHp ?? hs["max_hp"];
    const mpCur = hs.mp_cur ?? hs.mp ?? hs.currentMp ?? hs["mp_cur"];
    const mpMax = hs.mp_max ?? hs.maxMp ?? hs["max_mp"];
    const gold = hs.gold ?? hs.money ?? hs.gil;
    const mapName = hs.map ?? hs.mapName ?? hs.location;
    const stEl = $("cheat-telemetry-status");
    if (stEl) stEl.textContent = (S.wsReady ? "✓ Online" : "Connecting…");
    if (stEl) stEl.style.color = S.wsReady ? "var(--green)" : "var(--orange)";
    if ($("tele-hp-cur")) $("tele-hp-cur").textContent = hpCur != null ? hpCur : "—";
    if ($("tele-hp-max")) $("tele-hp-max").textContent = hpMax != null ? hpMax : "—";
    if ($("tele-mp-cur")) $("tele-mp-cur").textContent = mpCur != null ? mpCur : "—";
    if ($("tele-mp-max")) $("tele-mp-max").textContent = mpMax != null ? mpMax : "—";
    if ($("tele-gold")) $("tele-gold").textContent = gold != null ? gold : "—";
    if ($("tele-map")) $("tele-map").textContent = mapName != null ? mapName : "—";
  };
  subscribeTelemetry("app_telemetry", tsHandler);
  if (S.gameState) tsHandler(S.gameState);
  telemetryPollTimer = setInterval(() => {
    if (!S.wsReady) {
      const stEl = $("cheat-telemetry-status");
      if (stEl) stEl.textContent = "Reconnecting…";
    }
  }, 1000);
}

export async function launchGame(key) {
  const g = S.games[key];
  if (!g) return;
  if (launchMutex || S.launchedKey || S.isLaunching) {
    showToast(t("launchInProgress") || "A game launch is already in progress or running", "warning");
    return;
  }
  launchMutex = true;
  S.isLaunching = true;

  const ld = $("gl-loading");
  const lm = $("gl-loading-msg");
  const lTitle = $("gl-loading-title");
  const lSub = $("gl-loading-sub");
  const lBar = $("gl-loading-bar");
  const lPct = $("gl-loading-pct");
  const lStream = $("gl-loading-stream");

  const title = g.libConf?.title || key;
  if (lTitle) lTitle.textContent = `${t("cheatLaunchTitle") || "Initializing"} "${title}"...`;
  if (lSub) lSub.textContent = t("cheatLaunchSub") || "Preparing environment, translations, and patches";
  
  if (ld) {
    ld.style.display = "flex";
    ld.style.opacity = "1";
  }

  const startTime = Date.now();
  const logBuffer = [];

  const updateLoadingState = (pct, msg, streamLine) => {
    if (lBar) lBar.style.width = pct + "%";
    if (lPct) lPct.textContent = pct + "%";
    if (lm) lm.textContent = msg;
    
    if (lStream && streamLine) {
      logBuffer.push(streamLine);
      if (logBuffer.length > 5) logBuffer.shift();
      lStream.innerHTML = logBuffer.map(line => `
          <div style="color:${line.includes('✓') || line.includes('OK') ? 'var(--green)' : (line.includes("Error") || line.includes("Failed") ? 'var(--red)' : 'var(--txt2)')}">
            ${esc(line)}
          </div>
        `).join("");
      lStream.scrollTop = lStream.scrollHeight;
    }
  };

  updateLoadingState(15, t("launchPhaseInit"), "[OpenTranslator Engine Started]");

  let launchLogId = lastLogId;
  let logPollTimer = setInterval(async () => {
    try {
      const logs = await rpc("getLogs", { afterId: launchLogId });
      if (logs && logs.length > 0) {
        for (const lastLog of logs) {
          if (lastLog.id <= launchLogId) continue;
          launchLogId = lastLog.id;
          const txt = lastLog.message || "";
          if (txt.includes("Descompactando") || txt.includes("Escaneando") || txt.includes("extraindo")) {
            updateLoadingState(35, t("launchPhaseUnpack") || "Scanning files...", txt);
          } else if (txt.includes("Iniciando varredura") || txt.includes("Translation engine") || txt.includes("Translating") || txt.includes("Resultado do cache") || txt.includes("trans_cache")) {
            updateLoadingState(55, t("launchPhaseTranslating") || "Looking up translations...", txt);
          } else if (txt.includes("Patched file") || txt.includes("Patched") || txt.includes("Replaced") || txt.includes("patcheado")) {
            updateLoadingState(75, "Applying translations...", txt);
          } else if (txt.includes("AppData Resolver") || txt.includes("Save folder")) {
            updateLoadingState(80, t("launchPhaseAppData") || "Configuring data...", txt);
          } else if (txt.includes("Disparando o motor") || txt.includes("inicializado com sucesso") || txt.toLowerCase().includes("launched") || txt.includes("Spawning process") || txt.includes("WINDOW VISIBLE")) {
            updateLoadingState(90, t("launchPhaseLaunching") || "Starting executable...", txt);
          } else if (txt.includes("CheatOverlay conectado") || txt.includes("Menu de cheats ativo")) {
            updateLoadingState(100, t("launchPhaseConnected") || "Connected!", txt);
          } else {
            updateLoadingState(lBar ? parseInt(lBar.style.width) || 40 : 40, txt, txt);
          }
        }
      }
    } catch (e) { console.warn(`app.js: ${e.message}`); }
  }, 300);

  try {
    const r = await rpc("launchGame", { key });

    if (r && r.ok === false) {
      const errMsg = r.error || (r.certificate && r.certificate.reason) || "Could not start the game";
      updateLoadingState(100, `Failed: ${errMsg}`, "Error");
      if (ld) ld.style.display = "none";
      showToast("Launch failed: " + errMsg, "error");
      return;
    }

    updateLoadingState(100, t("cheatAlreadyTranslated") || "Game loaded! Executable running...", "PID " + (r.pid || "Active"));

    const elapsed = Date.now() - startTime;
    const minDisplayMs = 1500;
    const remainingMs = Math.max(0, minDisplayMs - elapsed);

    setTimeout(() => {
      if (ld) ld.style.display = "none";
    }, remainingMs);
    S.launchedKey = key;
    renderGames();
    if (g.engine === "renpy" || (g.constArgs && g.constArgs.engine === "renpy")) { refreshAppDataCard(key, g.constArgs?.gameExe ? dirname(g.constArgs.gameExe) : "", title); } else { const c = $("renpy-appdata-card"); if (c) c.style.display = "none"; }
    if (S.ws && S.ws.readyState === WebSocket.OPEN) {
      S.ws.send(JSON.stringify({ cmd: "subscribe", game: key }));
    }
    startTelemetryLoop();
  } catch (e) {
    if (ld) ld.style.display = "none";
    showToast("Launch failed: " + e.message, "error");
  } finally {
    clearInterval(logPollTimer);
    S.isLaunching = false;
    setTimeout(() => { launchMutex = false; }, 2000);
  }
}

export async function loadGames() {
  try {
    const d = await rpc("loadGames");
    S.games = d.games;
    S.gameKeys = d.gameKeys;
  } catch (e) {
    // Keep what is on screen: an empty library would look like lost games.
    showToast("Could not read the library: " + e.message, "error");
  }
}

export async function saveGame(key, d) {
  try {
    if ((await rpc("saveGame", { key, data: d })) === false) throw new Error(tr("the library folder refused the file"));
    S.games[key] = d;
    if (!S.gameKeys.includes(key)) S.gameKeys.push(key);
    return true;
  } catch (e) {
    showToast("Could not save the game: " + e.message, "error");
    return false;
  }
}

export async function delGame(key) {
  try {
    if ((await rpc("delGame", { key })) === false) throw new Error(tr("the library folder refused the change"));
    delete S.games[key];
    S.gameKeys = S.gameKeys.filter((k) => k !== key);
  } catch (e) { showToast("Could not remove the game: " + e.message, "error"); }
}

// Engine definitions
const ENGINES_DEF = {
  mv: { label: "RPG Maker MV", js: true, icon: "" },
  mz: { label: "RPG Maker MZ", js: true, icon: "" },
  gamemaker: { label: "GameMaker", js: false, icon: "" },
  construct: { label: "Construct", js: true, icon: "" },
  defold: { label: "Defold", js: false, icon: "" },
  gdevelop: { label: "GDevelop", js: true, icon: "" },
  cocos: { label: "Cocos", js: false, icon: "" },
  cocos_creator: { label: "Cocos Creator", js: true, icon: "" },
  cocos2dx: { label: "Cocos2d-x", js: false, icon: "" },
  electron: { label: "Electron / HTML5", js: true, icon: "" },
  generic: { label: "Generic files", js: false, icon: "" },
  choicescript: { label: "ChoiceScript", js: true, icon: "" },
  flash: { label: "Adobe Flash", js: false, icon: "" },
  vnmaker: { label: "Visual Novel Maker", js: true, icon: "" },
  krkr: { label: "Kirikiri", js: false, icon: "" },
  krkrz: { label: "Kirikiri Z", js: false, icon: "" },
  wolf: { label: "Wolf RPG", js: false, icon: "" },
  rgss: { label: "RGSS (XP/VX/Ace)", js: false, icon: "" },
  unity: { label: "Unity", js: false, icon: "" },
  python: { label: "Ren'Py Visual Novel Engine", js: false, icon: "", status: "PARTIAL" },
  renpy: { label: "Ren'Py Visual Novel Engine", js: false, icon: "", status: "PARTIAL" },
  srpg: { label: "SRPG Studio", js: false, icon: "" },
  agtk: { label: "Action Game Toolkit", js: false, icon: "" },
  kmy: { label: "KMY", js: false, icon: "" },
  bakin: { label: "Bakin", js: false, icon: "" },
  tyrano: { label: "TyranoScript", js: true, icon: "" },
  godot: { label: "Godot Engine", js: false, icon: "" },
  unreal: { label: "Unreal Engine", js: false, icon: "" },
};

export async function detectEngine(exePath, exeDir) {
  try {
    return await rpc("detectEngine", { exePath, exeDir });
  } catch (e) {
    return "unknown";
  }
}

export function engineInfo(eng) {
  return ENGINES_DEF[eng] || { label: "Not identified", icon: "", js: false };
}

const SUPPORTED_ENGINES = new Set(["mv", "mz", "rgss", "python", "renpy", "wolf", "unity", "godot", "unreal", "gamemaker", "construct", "defold", "gdevelop", "cocos", "cocos_creator", "cocos2dx", "electron", "generic", "tyrano", "krkr", "krkrz", "choicescript", "flash", "vnmaker", "srpg"]);

const PARTIAL_ENGINES = new Set(["agtk", "kmy", "bakin"]);

function engineSupportStatus(eng) {
  if (SUPPORTED_ENGINES.has(eng)) return "partial";
  if (PARTIAL_ENGINES.has(eng)) return "planned";
  return "unknown";
}

export function engineSupportLabel(eng) {
  const s = engineSupportStatus(eng);
  if (s === "partial") return { s, text: "Partial support — check the compatibility profile", cls: "eng-plan" };
  if (s === "planned") return { s, text: "Integration pending", cls: "eng-plan" };
  return { s, text: "Compatibility not identified", cls: "eng-warn" };
}

function engineIsJS(eng) {
  return engineInfo(eng).js;
}
