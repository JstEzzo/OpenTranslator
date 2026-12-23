// Talks to the server and holds what every screen shares: state, escaping, notices, theme and settings.
import { LANGS, _lang, t } from "./texts.js";
import { renderGames } from "./library.js";

export async function refreshProviderHealth() {
  if (typeof document !== "undefined" && document.hidden) return;
  try {
    const res = await rpc("getProviderHealth");
    if (!res || !res.ok) return;
    const h = res.health || {};
    const grid = $("provider-health-grid");
    const notice = $("provider-health-notice");
    if (!grid) return;

    const gtx = h["google:gtx"] || { state: "UNKNOWN", inFlight: 0, requestsBlocked: 0, requestsSuccess: 0, requests429: 0 };
    const isLimited = gtx.state === "RATE_LIMITED" || gtx.state === "COOLDOWN";

    if (notice) {
      if (isLimited) {
        notice.style.display = "block";
        notice.style.background = "rgba(220,53,69,0.2)";
        notice.style.border = "1px solid #dc3545";
        notice.style.color = "#ff6b6b";
        notice.innerHTML = `Google GTX is temporarily cooling down.<br>New requests to this provider will wait until the cooldown ends.`;
      } else {
        notice.style.display = "none";
      }
    }

    grid.innerHTML = `
        <div style="background:var(--bg2); padding:6px; border-radius:3px; border:1px solid var(--bd); font-size:9px; line-height:1.4">
          <strong style="color:var(--txt)">Google GTX</strong><br>
          STATUS: <span style="color:${isLimited ? '#ff4d4f' : '#52c41a'}; font-weight:bold">${esc(gtx.state)}</span><br>
          COOLDOWN: ${gtx.cooldownUntil ? esc(new Date(gtx.cooldownUntil).toLocaleTimeString()) : 'N/A'}<br>
          IN FLIGHT: ${num(gtx.inFlight)}<br>
          BLOCKED REQUESTS: ${num(gtx.requestsBlocked)}<br>
          SUCCESS: ${num(gtx.requestsSuccess)}<br>
          429: ${num(gtx.requests429)}
        </div>
        <div style="background:var(--bg2); padding:6px; border-radius:3px; border:1px solid var(--bd); font-size:9px; line-height:1.4">
          <strong style="color:var(--txt)">Gemini</strong><br>
          STATUS: <span style="color:var(--txt3)">Configuration not verified</span>
        </div>
        <div style="background:var(--bg2); padding:6px; border-radius:3px; border:1px solid var(--bd); font-size:9px; line-height:1.4">
          <strong style="color:var(--txt)">Google Cloud</strong><br>
          STATUS: <span style="color:var(--txt3)">Configuration not verified</span>
        </div>
        <div style="background:var(--bg2); padding:6px; border-radius:3px; border:1px solid var(--bd); font-size:9px; line-height:1.4">
          <strong style="color:var(--txt)">DeepL</strong><br>
          STATUS: <span style="color:var(--txt3)">Configuration not verified</span>
        </div>
      `;
  } catch (e) {}
}

let SESSION_TOKEN = "";

let sessionPing = null;

let pageId = crypto.randomUUID();

// Heartbeat para manter o servidor ativo enquanto a UI estiver aberta.
// Tambem e' o canal de bootstrap do X-OpenTranslator-Token exigido pelo RPC.
function pingServer() {
  if (!sessionPing) {
    sessionPing = (async () => {
      try {
        const response = await fetch(`/api/ping?page=${pageId}`, { method: "GET", cache: "no-store" });
        if (!response.ok) return;
        const session = await response.json();
        if (typeof session?.token === "string" && session.token) SESSION_TOKEN = session.token;
      } catch (error) {
        console.warn(`app.js: ${error.message}`);
      }
    })().finally(() => { sessionPing = null; });
  }
  return sessionPing;
}

/**
 * Transporte RPC.
 *
 * FASE 1 / PASSO 18: o header X-OpenTranslator-Token passou a ser OBRIGATORIO.
 * Antes o servidor gerava um token que nunca era exigido. Agora ele e' exigido,
 * e a UI o obtem por /api/ping (somenteacessivel com Host loopback).
 *
 * Se o token ainda nao chegou (primeira chamada antes do ping resolver),
 * esperamos o ping em vez de enviar uma requisicao que seria rejeitada.
 */
async function waitForToken(maxWaitMs) {
  const deadline = Date.now() + (maxWaitMs || 5000);
  while (!SESSION_TOKEN && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 50));
    if (!SESSION_TOKEN) await pingServer();
  }
  return SESSION_TOKEN;
}

export async function rpc(method, params) {
  const token = SESSION_TOKEN || await waitForToken(5000);
  if (!token) throw new Error("Could not connect to the OpenTranslator session.");
  const body = JSON.stringify({ method, params });
  const send = credential => fetch("/api/rpc", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-OpenTranslator-Token": credential,
    },
    cache: "no-store",
    body,
  });
  const response = await send(token);
  let j = await response.json();
  // A token rejection happens before the server dispatches the operation.
  if (response.status === 403 && j.reason === "TOKEN_INVALID") {
    if (SESSION_TOKEN === token) SESSION_TOKEN = "";
    if (!SESSION_TOKEN) await pingServer();
    if (SESSION_TOKEN && SESSION_TOKEN !== token) {
      j = await (await send(SESSION_TOKEN)).json();
    }
  }
  if (!j.ok) {
    const e = new Error(j.error || "RPC failed");
    e.requestId = j.requestId;
    e.rpcStatus = j.status;
    e.reason = j.reason;
    throw e;
  }
  return j.data;
}

export function basename(p, ext) {
  const s = String(p).replace(/[/\\]/g, "/").split("/").pop() || p;
  return ext && s.endsWith(ext) ? s.slice(0, -ext.length) : s;
}

export function dirname(p) {
  if (!p) return "";
  const parts = String(p).replace(/[/\\]/g, "/").split("/");
  parts.pop();
  return parts.join("/");
}

export const S = {
  games: {},
  gameKeys: [],
  launchedKey: null,
  cfg: {},
  ws: null,
  wsReady: false,
  gameState: null,
  telemetryHandlers: new Map(),
  runtimeSessions: new Map(),
};

function connectDualHook() {
  if (S.ws && S.ws.readyState === WebSocket.OPEN) return;
  let wsUrl = window.DUAL_HOOK_URL || "ws://127.0.0.1:16005/";
  try { wsUrl = new URL(wsUrl, location.href).href; } catch (e) {}
  S.ws = new WebSocket(wsUrl);
  S.ws.onopen = () => {
    S.wsReady = true;
    log("info", "WebSocket Dual Hook conectado (16005).");
    if (S.launchedKey && S.ws) S.ws.send(JSON.stringify({ cmd: "subscribe", game: S.launchedKey }));
  };
  S.ws.onclose = () => {
    S.wsReady = false;
    log("warn", "WebSocket Dual Hook desconectado. Tentando reconectar...");
    setTimeout(connectDualHook, 3000);
  };
  S.ws.onerror = (e) => {
    log("warn", `Dual Hook WebSocket error: ${e.message}`);
    S.wsReady = false;
  };
  S.ws.onmessage = (ev) => {
    try {
      const msg = JSON.parse(ev.data);
      if (msg && typeof msg === "object") {
        if (msg.type === "telemetry" || msg.cmd === "telemetry") {
          S.gameState = msg.data || msg.state || null;
          for (const [k, h] of S.telemetryHandlers) h(S.gameState);
        }
      }
    } catch (e) { console.warn(`app.js WS: ${e.message}`); }
  };
}

export function subscribeTelemetry(key, handler) {
  S.telemetryHandlers.set(key, handler);
  if (S.ws && S.ws.readyState === WebSocket.OPEN && S.launchedKey) {
    S.ws.send(JSON.stringify({ cmd: "subscribe", game: S.launchedKey }));
  }
}

function unsubscribeTelemetry(key) {
  S.telemetryHandlers.delete(key);
}

/**
 * Helpers de escape — FASE 1 / PASSO 19.
 *
 * Antes existia apenas esc() (usada inconsistentemente). Agora a cadeia
 * completa vive em xssGuard.js e TODOS os sinks de dados dinamicos passam
 * por ela:
 *   esc(s)        -> texto/HTML escapado
 *   attr(s)       -> valor de atributo entre aspas
 *   num(v, fb)    -> numero finito coercionado
 *   html(s)       -> HTML sanitizado por allowlist de tags
 *   txt(el, s)    -> textContent (preferir sempre que HTML nao for necessario)
 */
export function esc(s) {
  return XSSGuard.escapeHtml(s);
}

export function attr(s) {
  return XSSGuard.escapeAttr(s);
}

export function num(v, fb) {
  return XSSGuard.safeNum(v, fb);
}

function html(s) {
  return XSSGuard.sanitizeHtml(s);
}

function txt(el, s) {
  XSSGuard.setText(el, s);
}

export function qs(s) {
  return document.querySelector(s);
}

export function qsa(s) {
  return document.querySelectorAll(s);
}

export function $(s) {
  return document.getElementById(s);
}

export function log(lvl, msg) {
  rpc("log", { level: lvl, message: msg }).catch(() => {});
}

export function showToast(msg, type = "success") {
  let container = $("toast-container");
  if (!container) {
    container = document.createElement("div");
    container.id = "toast-container";
    container.style.position = "fixed";
    container.style.bottom = "20px";
    container.style.right = "20px";
    container.style.display = "flex";
    container.style.flexDirection = "column";
    container.style.gap = "8px";
    container.style.zIndex = "9999";
    document.body.appendChild(container);
  }
  const toast = document.createElement("div");
  toast.className = `toast-card ${type}`;
  // FASE 1 / PASSO 19: msg pode conter texto de erro devolvido por um
  // handler RPC (que por sua vez pode conter dados de provider/jogo).
  // Antes era innerHTML cru -> XSS. Agora passa pelo sanitizador allowlist.
  toast.innerHTML = html(msg);
  toast.setAttribute("role", type === "error" ? "alert" : "status");
  toast.style.opacity = "0";

  container.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = "1";
  }, 10);

  setTimeout(() => {
    toast.style.opacity = "0";
    setTimeout(() => {
      toast.remove();
    }, 300);
  }, type === "success" || type === "info" ? 5000 : 10000);
}

function adjustColorBrightness(hex, percent) {
  if (!hex || hex[0] !== "#") return hex;
  let R = parseInt(hex.substring(1, 3), 16);
  let G = parseInt(hex.substring(3, 5), 16);
  let B = parseInt(hex.substring(5, 7), 16);
  R = parseInt((R * (100 + percent)) / 100);
  G = parseInt((G * (100 + percent)) / 100);
  B = parseInt((B * (100 + percent)) / 100);
  R = R < 255 ? R : 255;
  G = G < 255 ? G : 255;
  B = B < 255 ? B : 255;
  R = R > 0 ? R : 0;
  G = G > 0 ? G : 0;
  B = B > 0 ? B : 0;
  return (
    "#" +
    R.toString(16).padStart(2, "0") +
    G.toString(16).padStart(2, "0") +
    B.toString(16).padStart(2, "0")
  );
}

export function applyTheme() {
  const theme = S.cfg.theme || {};
  const accent = theme.accent || "#3b8ef0";
  const safeAccent = /^#[0-9a-f]{6}$/i.test(accent) ? accent : "#3b8ef0";
  document.documentElement.classList.toggle("reduce-motion", S.cfg.reduceMotion === true);
  const fontSize = [14, 16, 18, 20].includes(Number(S.cfg.uiFontSize)) ? Number(S.cfg.uiFontSize) : 16;
  const css = `:root { --ui-size: ${fontSize}px; --accent: ${safeAccent}; --accent2: ${adjustColorBrightness(safeAccent, -15)}; --accent3: ${adjustColorBrightness(safeAccent, -30)}; }`;
  let styleEl = $("custom-theme-style");
  if (!styleEl) {
    styleEl = document.createElement("style");
    styleEl.id = "custom-theme-style";
    document.head.appendChild(styleEl);
  }
  styleEl.textContent = css;
}

export function updateEngineVisibility() {
  const engine = $("cfgEngine")?.value;
  const llmArea = $("llmConfigArea");
  const deeplArea = $("deeplConfigArea");
  if (llmArea) llmArea.style.display = engine === "llm" ? "flex" : "none";
  if (deeplArea)
    deeplArea.style.display = engine === "deepl" ? "flex" : "none";
  const bingArea = $("bingConfigArea");
  if (bingArea) bingArea.style.display = engine === "multi" || engine === "bing" ? "flex" : "none";
}

// ==================== CONFIG ====================
export async function loadCfg() {
  try {
    S.cfg = (await rpc("loadCfg")) || {};
    S.cfgLoaded = true;
  } catch (e) {
    S.cfg = {};
    S.cfgLoaded = false;
  }
  S.cfg.lang = _lang;
  if ($("cfgSL")) $("cfgSL").value = S.cfg.sl || "auto";
  if ($("cfgTL")) $("cfgTL").value = S.cfg.tl || "pt";
  if ($("cfgAppLang")) $("cfgAppLang").value = _lang;
  if ($("cfgEngine")) $("cfgEngine").value = S.cfg.engine || "google";
  if ($("cfgWordWrapLimit"))
    $("cfgWordWrapLimit").value =
      S.cfg.wordWrapLimit !== undefined ? S.cfg.wordWrapLimit : 50;

  if ($("cfgLlmProvider"))
    $("cfgLlmProvider").value = S.cfg.llmProvider || "openai";
  if ($("cfgLlmApiKey")) $("cfgLlmApiKey").value = S.cfg.llmApiKey || "";
  if ($("cfgLlmModel")) $("cfgLlmModel").value = S.cfg.llmModel || "";
  if ($("cfgLlmBaseUrl")) $("cfgLlmBaseUrl").value = S.cfg.llmBaseUrl || "";
  if ($("cfgLlmPrompt")) $("cfgLlmPrompt").value = S.cfg.llmPrompt || "";
  if ($("cfgDeeplApiKey"))
    $("cfgDeeplApiKey").value = S.cfg.deeplApiKey || "";
  if ($("cfgDeeplUseFree"))
    $("cfgDeeplUseFree").checked = S.cfg.deeplUseFreeApi !== false;
  if ($("cfgBingApiKey")) $("cfgBingApiKey").value = S.cfg.bingApiKey || "";
  if ($("cfgBingRegion")) $("cfgBingRegion").value = S.cfg.bingRegion || "";

  updateEngineVisibility();

  // Apply custom theme settings if loaded
  applyTheme();
  if ($("cfgUiFontSize")) $("cfgUiFontSize").value = String(S.cfg.uiFontSize || 16);
  if ($("cfgLibrarySort")) $("cfgLibrarySort").value = S.cfg.librarySort || "title";
  if ($("cfgShowPaths")) $("cfgShowPaths").checked = S.cfg.showGamePaths === true;
  if ($("cfgReduceMotion")) $("cfgReduceMotion").checked = S.cfg.reduceMotion === true;
  if ($("themeAccent"))
    $("themeAccent").value = S.cfg.theme?.accent || "#3b8ef0";
}

export async function saveCfg() {
  // The server stores the whole object. Saving defaults over settings that
  // could not be read would erase the saved API keys.
  if (!S.cfgLoaded) {
    await loadCfg();
    throw new Error(S.cfgLoaded
      ? "The settings were only read now. Make the change again."
      : "The saved settings could not be read, so nothing was changed.");
  }
  S.cfg.sl = $("cfgSL").value;
  S.cfg.tl = $("cfgTL").value;
  S.cfg.lang = $("cfgAppLang")?.value === "pt" ? "pt" : "en";
  if ($("cfgEngine")) S.cfg.engine = $("cfgEngine").value;
  if ($("cfgWordWrapLimit"))
    S.cfg.wordWrapLimit = parseInt($("cfgWordWrapLimit").value, 10) || 0;

  if ($("cfgLlmProvider")) S.cfg.llmProvider = $("cfgLlmProvider").value;
  if ($("cfgLlmApiKey")) S.cfg.llmApiKey = $("cfgLlmApiKey").value;
  if ($("cfgLlmModel")) S.cfg.llmModel = $("cfgLlmModel").value;
  if ($("cfgLlmBaseUrl")) S.cfg.llmBaseUrl = $("cfgLlmBaseUrl").value;
  if ($("cfgLlmPrompt")) S.cfg.llmPrompt = $("cfgLlmPrompt").value;
  if ($("cfgDeeplApiKey")) S.cfg.deeplApiKey = $("cfgDeeplApiKey").value;
  if ($("cfgDeeplUseFree"))
    S.cfg.deeplUseFreeApi = $("cfgDeeplUseFree").checked;
  if ($("cfgBingApiKey")) S.cfg.bingApiKey = $("cfgBingApiKey").value.trim();
  if ($("cfgBingRegion")) S.cfg.bingRegion = $("cfgBingRegion").value.trim();

  // Save theme settings
  if (!S.cfg.theme) S.cfg.theme = {};
  if ($("themeAccent")) S.cfg.theme.accent = $("themeAccent").value;

  if ($("cfgUiFontSize")) S.cfg.uiFontSize = Number($("cfgUiFontSize").value);
  if ($("cfgLibrarySort")) S.cfg.librarySort = $("cfgLibrarySort").value;
  if ($("cfgShowPaths")) S.cfg.showGamePaths = $("cfgShowPaths").checked;
  if ($("cfgReduceMotion")) S.cfg.reduceMotion = $("cfgReduceMotion").checked;
  const result = await rpc("saveCfg", S.cfg);
  if (result?.ok === false) throw new Error(result.reason || "Could not save settings");
  if ($("settings-save-status")) $("settings-save-status").textContent = "Settings saved";
  renderGames();
  applyTheme();
  log("success", t("configSaved"));
}

// Language names in the language of the screen, in alphabetical order, with
// "Auto Detect" first. The codes sent to the server do not change.
export function languageList() {
  const entries = Object.entries(LANGS);
  if (window.OT_I18N?.lang !== "pt" || typeof Intl.DisplayNames !== "function") return entries;
  const known = { auto: "Detectar sozinho", pt: "Português (Brasil)", "pt-PT": "Português (Portugal)", zh: "Chinês (simplificado)", "zh-TW": "Chinês (tradicional)" };
  const names = new Intl.DisplayNames(["pt-BR"], { type: "language", fallback: "none" });
  const translated = entries.map(([code, label]) => {
    let name = known[code];
    try { name = name || names.of(code); } catch (_) { /* unknown code: keep the English name */ }
    name = name || label;
    return [code, name[0].toUpperCase() + name.slice(1)];
  });
  return translated.sort((a, b) => (b[0] === "auto") - (a[0] === "auto") || a[1].localeCompare(b[1], "pt-BR"));
}

export function saveCfgFromScreen() {
  return saveCfg().catch(error => {
    if ($("settings-save-status")) $("settings-save-status").textContent = "Could not save";
    showToast(error.message, "error");
  });
}

/** Connects this part to the page; app.js calls it once, after the page exists. */
export function setupCore() {
  setInterval(pingServer, 2500);
  pingServer();
  window.rpc = rpc;
  connectDualHook();
  window.addEventListener("pagehide", () => {
    if (!SESSION_TOKEN) return;
    fetch(`/api/close_app?page=${pageId}`, {
      method: 'POST', keepalive: true,
      headers: { 'X-OpenTranslator-Token': SESSION_TOKEN },
    }).catch(() => {});
  });
  window.addEventListener("pageshow", event => {
    if (event.persisted) {
      pageId = crypto.randomUUID();
      pingServer();
    }
  });
}
