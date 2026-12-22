(async function () {
  "use strict";

  async function refreshProviderHealth() {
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
  setInterval(pingServer, 2500);
  pingServer();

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

  async function rpc(method, params) {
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
  window.rpc = rpc;

  function basename(p, ext) {
    const s = String(p).replace(/[/\\]/g, "/").split("/").pop() || p;
    return ext && s.endsWith(ext) ? s.slice(0, -ext.length) : s;
  }
  function dirname(p) {
    if (!p) return "";
    const parts = String(p).replace(/[/\\]/g, "/").split("/");
    parts.pop();
    return parts.join("/");
  }

  const S = {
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

  function subscribeTelemetry(key, handler) {
    S.telemetryHandlers.set(key, handler);
    if (S.ws && S.ws.readyState === WebSocket.OPEN && S.launchedKey) {
      S.ws.send(JSON.stringify({ cmd: "subscribe", game: S.launchedKey }));
    }
  }
  function unsubscribeTelemetry(key) {
    S.telemetryHandlers.delete(key);
  }
  connectDualHook();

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
  function esc(s) {
    return XSSGuard.escapeHtml(s);
  }
  function attr(s) {
    return XSSGuard.escapeAttr(s);
  }
  function num(v, fb) {
    return XSSGuard.safeNum(v, fb);
  }
  function html(s) {
    return XSSGuard.sanitizeHtml(s);
  }
  function txt(el, s) {
    XSSGuard.setText(el, s);
  }
  function qs(s) {
    return document.querySelector(s);
  }
  function qsa(s) {
    return document.querySelectorAll(s);
  }
  function $(s) {
    return document.getElementById(s);
  }

  function log(lvl, msg) {
    rpc("log", { level: lvl, message: msg }).catch(() => {});
  }

  function showToast(msg, type = "success") {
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

  function applyTheme() {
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

  function updateEngineVisibility() {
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
  async function loadCfg() {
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
  async function saveCfg() {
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
  function languageList() {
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

  function saveCfgFromScreen() {
    return saveCfg().catch(error => {
      if ($("settings-save-status")) $("settings-save-status").textContent = "Could not save";
      showToast(error.message, "error");
    });
  }

  const LANGS = {
    auto: "Auto Detect",
    af: "Afrikaans",
    sq: "Albanian",
    am: "Amharic",
    ar: "Arabic",
    hy: "Armenian",
    az: "Azerbaijani",
    eu: "Basque",
    be: "Belarusian",
    bn: "Bengali",
    bs: "Bosnian",
    bg: "Bulgarian",
    ca: "Catalan",
    ceb: "Cebuano",
    zh: "Chinese (Simplified)",
    "zh-TW": "Chinese (Traditional)",
    co: "Corsican",
    hr: "Croatian",
    cs: "Czech",
    da: "Danish",
    nl: "Dutch",
    en: "English",
    eo: "Esperanto",
    et: "Estonian",
    tl: "Filipino / Tagalog",
    fi: "Finnish",
    fr: "French",
    fy: "Frisian",
    gl: "Galician",
    ka: "Georgian",
    de: "German",
    el: "Greek",
    gu: "Gujarati",
    ht: "Haitian Creole",
    ha: "Hausa",
    haw: "Hawaiian",
    he: "Hebrew",
    hi: "Hindi",
    hmn: "Hmong",
    hu: "Hungarian",
    is: "Icelandic",
    ig: "Igbo",
    id: "Indonesian",
    ga: "Irish",
    it: "Italian",
    ja: "Japanese",
    jv: "Javanese",
    kn: "Kannada",
    kk: "Kazakh",
    km: "Khmer",
    rw: "Kinyarwanda",
    ko: "Korean",
    ku: "Kurdish",
    ky: "Kyrgyz",
    lo: "Lao",
    la: "Latin",
    lv: "Latvian",
    lt: "Lithuanian",
    lb: "Luxembourgish",
    mk: "Macedonian",
    mg: "Malagasy",
    ms: "Malay",
    ml: "Malayalam",
    mt: "Maltese",
    mi: "Maori",
    mr: "Marathi",
    mn: "Mongolian",
    my: "Myanmar (Burmese)",
    ne: "Nepali",
    no: "Norwegian",
    ny: "Nyanja (Chichewa)",
    or: "Odia (Oriya)",
    ps: "Pashto",
    fa: "Persian",
    pl: "Polish",
    pt: "Portuguese (Brazil)",
    "pt-PT": "Portuguese (Portugal)",
    pa: "Punjabi",
    ro: "Romanian",
    ru: "Russian",
    sm: "Samoan",
    gd: "Scots Gaelic",
    sr: "Serbian",
    st: "Sesotho",
    sn: "Shona",
    sd: "Sindhi",
    si: "Sinhala",
    sk: "Slovak",
    sl: "Slovenian",
    so: "Somali",
    es: "Spanish",
    su: "Sundanese",
    sw: "Swahili",
    sv: "Swedish",
    tg: "Tajik",
    ta: "Tamil",
    tt: "Tatar",
    te: "Telugu",
    th: "Thai",
    tr: "Turkish",
    tk: "Turkmen",
    uk: "Ukrainian",
    ur: "Urdu",
    ug: "Uyghur",
    uz: "Uzbek",
    vi: "Vietnamese",
    cy: "Welsh",
    xh: "Xhosa",
    yi: "Yiddish",
    yo: "Yoruba",
    zu: "Zulu"
  };

  // ==================== I18N ====================
  const LANG = {
    en: {

    launchPhaseInit: "Cleaning processes and checking engine...",
    launchPhaseUnpack: "Unpacking .rpa archives and media...",
    launchPhaseTranslating: "Translating scripts and dialogues...",
    launchPhaseAppData: "Mapping AppData save directory...",
    launchPhaseLaunching: "Launching game executable...",
    launchPhaseConnected: "Connected to CheatOverlay successfully!",
    launchInProgress: "A game launch is already in progress or running",

    google: "Google",
    bing: "Bing",
    multi: "Multi",


    cheatSaveManager: "Save Manager & AppData (%APPDATA%\\RenPy)",
    cheatOpenSaveFolder: "Open Save Folder",
    cheatRefresh: "Refresh",
    cheatResolvedPath: "Resolved Path:",
    cheatResolutionMethod: "Resolution Method:",
    cheatDetectedSaves: "Detected Save / Persistent Files:",
    cheatNoSavesYet: "No save files detected yet.",
    cheatFolderLocatedNoSaves: "Folder located, but no saves created yet.",
    cheatAwaitingGame: "Awaiting game selection...",
    cheatMemoryScannerTitle: "Live Memory Scanner (renpy.store / Universal)",
    cheatScanVariablesBtn: "Scan Variables",
    cheatFilterPlaceholder: "Filter variables (e.g., points, love, money)...",
    cheatClickScanHint: "Click 'Scan Variables' to read renpy.store",
    cheatLaunchTitle: "Launching Game...",
    cheatLaunchSub: "Preparing environment, translations, and patches",
    cheatAlreadyTranslated: "Game already translated! Loading executable...",

      tabGames: "Games",
      tabSaves: "Saves",
      tabConfig: "Config",
      tabLog: "Log",
      dropText:
        "Drag & drop Game.exe here, or use the button above to select the game folder",
      dropOrBrowse: "Drop a Game.exe here or click Add game",
      searchGames: "Search games...",
      refresh: "Refresh",
      noGames: "No games added yet",
      noSavesYet: "No saves found. Launch a game first to create saves.",
      btnPlay: "Play",
      btnEdit: "Edit",
      btnDelete: "Delete",
      btnSaveCfg: "Save Config",
      btnSave: "Save",
      btnCancel: "Cancel",
      btnBrowse: "Browse...",
      btnCopy: "Copy",
      btnClear: "Clear",
      cfgTrans: "Translation",
      cfgSrc: "Source Lang",
      cfgDst: "Target Lang",
      langLabel: "App Language",
      cfgDiagnostics: "Diagnostics",
      cfgTest: "Test translation service",
      cfgTestRes: "Result",
      cfgCache: "History",
      cfgClearHistory: "Clear all translations saved in the global cache",
      btnClearHistory: "Clear History",
      clearHistoryConfirm:
        "Are you sure you want to delete all saved translations history? This cannot be undone.",
      historyCleared: "Translation history deleted successfully!",
      statusGames: "games",
      modalTitle: "Edit Game",
      modalExe: "Executable",
      deleteConfirm: "Delete this game?",
      logCopied: "Log copied",
      configSaved: "Config saved",
      uiTitle: "OpenTranslator v1.0",
      uiGames: "Games",
      uiSaves: "Saves",
      cfgEngine: "Translation service",
      cfgEngineOff: "Google",
      cfgEngineGoogle: "Google",
      cfgEngineBing: "Bing",
      cfgEngineMulti: "Rotation: Google + Bing + Papago",
      cfgEngineLlm: "AI / LLM Translator",
      cfgEngineDeepl: "DeepL Translator",
      glossary: "Glossary",
      glossaryEditor: "Glossary Editor",
      glossaryTerm: "Term",
      glossaryTrans: "Translation",
      glossaryAdd: "Add",
      glossarySave: "Save Glossary",
      glossarySaved: "Glossary saved ({n} terms)",
      btnExtractRpa: "Extract RPA",
      btnInstallUnity: "Install XUnity + Plugin",
      btnInstallOverlay: "Install RPG Maker Overlay",
      btnExtractWolf: "Extract Wolf Game",
      btnPackWolf: "Pack Wolf Directory",
      btnExportExcel: "Export to Excel (.xlsx)",
      btnImportExcel: "Import from Excel (.xlsx)",
      toolsUnity: "Unity Tools",
      toolsRpgm: "RPG Maker Tools",
      toolsWolf: "Wolf RPG Tools",
      descUnity:
        "Install and configure the XUnity AutoTranslator plugin for real-time translation.",
      descWolf: "Decompress data files (.wolf) or repack modified directories.",
      descRpgm:
        "Install the real-time translator in-game or export/import translations in Excel (.xlsx) format.",
      toolsEvb: "Enigma Virtual Box Tools",
      descEvb:
        "Unpack virtual files from single executables packed with Enigma Virtual Box.",
      btnUnpackEvb: "Extract EVB Executable",
      visualCustomizer: "Visual Theme",
      accentColor: "Accent Color",
      bgImage: "Background Image",
      glassEffect: "Glass Effect (Opacity)",
      wordWrapLimit: "Word Wrap Limit",
      origName: "Original Title",
      transName: "Translated Title",
      designatedName: "Designated Title",
      gamePath: "Game Path",
      tags: "Tags",
      note: "Note",
      engineLabel: "Engine",
      lastLaunch: "Last launch",
      firstLaunch: "First added",
      keyLabel: "Key",
      deleteCache: "Delete Cache",
      exportTexts: "Export Texts",
      extractImages: "Extract Images",
      extractAudio: "Extract Audio",
      patchFonts: "Patch Fonts PT-BR",
      editGame: "Edit Game",
      addGame: "Add Game",
      yes: "Yes",
      no: "No",
      ok: "OK",
      tabImages: "Translate images",
      tabCheats: "Cheats",
      tabCompatibility: "Compatibility",
      jobProvider: "Provider",
      jobProviderHint: "Change it in Settings.",
      jobTranslateImages: "Translate images automatically",
      jobAllowPartial: "Apply validated texts even when some are pending (pending texts stay in the original language)",
      jobAllowGeneric: "Use the generic text scan when this engine has no adapter (loose .txt and .json files only)",
      jobPauseImages: "Pause image step after the current batch",
      jobPauseImagesHint: "Stops the image translation queue after the batch in progress; text translation continues.",
      configSavedMsg: "Config saved successfully!",
      mPreTranslate: "Translate Files",
      mRestoreBackup: "Restore Original",
      cheatNoGameConnected:
        "RPG Maker MV/MZ and Godot 4: the cheat panel lives inside the game. Use “Install cheats (F8)” in the game window, then press F8 while playing. This tab shows live tools for Ren'Py games.",
      cheatGeral: "General",
      cheatGrupo: "Party Members / HP",
      cheatInv: "Inventory",
      cheatGeneralMods: "General Modifications",
      cheatTelemetryTitle: "Live Telemetry",
      cheatTelemetryWaiting: "Waiting for connection…",
      engineFullSupport: "Full Support",
      enginePlanned: "Planned (Phase 2)",
      engineUnknown: "Unknown Status",
      cheatGold: "Gold",
      cheatSetBtn: "Set",
      cheatNoClip: "Walk Through Walls (NoClip)",
      cheatDisableEncounters: "Disable Enemy Encounters",
      cheatBattleGodMode: "Battle / God Mode",
      cheatInfiniteHP: "Infinite Health (Max HP) [OFF]",
      cheatInfiniteMP: "Infinite Mana (Max MP) [OFF]",
      cheatInfiniteHPLabel: "Infinite Health (Max HP)",
      cheatInfiniteMPLabel: "Infinite Mana (Max MP)",
      cheatInstaWin: "Instant Victory",
      cheatInstaKill: "Enemies at 1 HP",
      cheatTools: "Tools",
      cheatDevTools: "Developer Console (F12)",
      cheatGroupHP: "Party Status and HP/MP Editing",
      cheatAddInvItem: "Add Item / Weapon / Armor",
      cheatSelectItem: "Select Item/Equipment:",
      cheatWaitingGameData: "Waiting for game data...",
      cheatQty: "Quantity",
      cheatAddBtn: "Add",
      cheatInvItems: "Items in Inventory",
      cheatFilter: "Filter items...",
      preparingGame: "Preparing game...",
      cheatSelectItemPlaceholder: "-- Choose an item --",
      weapon: "Weapon",
      armor: "Armor",
      item: "Item",
      level: "Level",
    },
  };
  // UI language comes from ui/i18n.js (English base text, Portuguese phrase map).
  const _lang = window.OT_I18N?.lang || "en";
  const tr = text => window.OT_I18N?.tr(text) ?? text;
  function t(k) {
    return tr(LANG.en[k] || k);
  }

  // ==================== TRANSLATION ENGINES ====================
  const ENG_NAMES = {
    google: "Google",
    bing: "Bing",
    multi: "Rotation (Google + Bing + Papago)",
    llm: "AI / LLM",
    deepl: "DeepL",
  };

  // ==================== PRE-TRANSLATION PIPELINE ====================
  // (handled server-side via RPC)

  async function refreshAppDataCard(gameKey, gameDir, gameTitle) {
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

  async function launchGame(key) {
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

  async function loadGames() {
    try {
      const d = await rpc("loadGames");
      S.games = d.games;
      S.gameKeys = d.gameKeys;
    } catch (e) {
      // Keep what is on screen: an empty library would look like lost games.
      showToast("Could not read the library: " + e.message, "error");
    }
  }
  async function saveGame(key, d) {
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
  async function delGame(key) {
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

  async function detectEngine(exePath, exeDir) {
    try {
      return await rpc("detectEngine", { exePath, exeDir });
    } catch (e) {
      return "unknown";
    }
  }
  function engineInfo(eng) {
    return ENGINES_DEF[eng] || { label: "Not identified", icon: "", js: false };
  }
  const SUPPORTED_ENGINES = new Set(["mv", "mz", "rgss", "python", "renpy", "wolf", "unity", "godot", "unreal", "gamemaker", "construct", "defold", "gdevelop", "cocos", "cocos_creator", "cocos2dx", "electron", "generic", "tyrano", "krkr", "krkrz", "choicescript", "vnmaker", "srpg"]);
  const PARTIAL_ENGINES = new Set(["agtk", "kmy", "bakin"]);
  function engineSupportStatus(eng) {
    if (SUPPORTED_ENGINES.has(eng)) return "partial";
    if (PARTIAL_ENGINES.has(eng)) return "planned";
    return "unknown";
  }
  function engineSupportLabel(eng) {
    const s = engineSupportStatus(eng);
    if (s === "partial") return { s, text: "Partial support — check the compatibility profile", cls: "eng-plan" };
    if (s === "planned") return { s, text: "Integration pending", cls: "eng-plan" };
    return { s, text: "Compatibility not identified", cls: "eng-warn" };
  }
  function engineIsJS(eng) {
    return engineInfo(eng).js;
  }

  // ==================== UI ====================
  async function build() {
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
  await build();

  linkLabels(document.body);

  // ==================== DRAG & DROP ====================
  const dropZone = $("drop-zone");
  // A file dropped outside the box must not replace the application page.
  for (const type of ["dragover", "drop"]) window.addEventListener(type, (e) => e.preventDefault());
  if (dropZone) {
    dropZone.setAttribute("role", "button");
    dropZone.tabIndex = 0;
    dropZone.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); dropZone.click(); }
    });
    dropZone.addEventListener("dragover", (e) => {
      e.preventDefault();
      dropZone.classList.add("dragover");
    });
    dropZone.addEventListener("dragleave", () =>
      dropZone.classList.remove("dragover"),
    );
    dropZone.addEventListener("drop", (e) => {
      e.preventDefault();
      dropZone.classList.remove("dragover");
      let exePath = "",
        fileSize = 0,
        fileMtime = 0;
      // Audit 2026-12-06: a dropped game folder was ignored without a word.
      let entry = null;
      try { entry = e.dataTransfer.items?.[0]?.webkitGetAsEntry?.() || null; } catch (_) { entry = null; }
      if (entry && entry.isDirectory) {
        addGameFromFolder(entry.name);
        return;
      }
      for (const f of e.dataTransfer.files) {
        exePath = f.path || f.name;
        fileSize = f.size || 0;
        fileMtime = f.lastModified || 0;
        break;
      }
      const validExts = [".exe", ".lnk", ".bat", ".cmd", ".html", ".json"];
      if (!exePath.includes("\\") && !exePath.includes("/")) {
        try {
          const uri = e.dataTransfer.getData("text/uri-list");
          if (uri) {
            const m = uri.match(/^file:\/\/\/(.+)/m);
            if (m) exePath = decodeURIComponent(m[1]);
          }
        } catch (er) { console.warn(`app.js: ${er.message}`); }
      }
      if (!exePath.includes("\\") && !exePath.includes("/")) {
        try {
          const txt = e.dataTransfer.getData("text/plain");
          if (txt && validExts.some((ext) => txt.toLowerCase().includes(ext)))
            exePath = txt.trim();
        } catch (er) { console.warn(`app.js: ${er.message}`); }
      }
      const exeLower = exePath.toLowerCase();
      if (validExts.some((ext) => exeLower.endsWith(ext)))
        addGameFromExe(exePath, fileSize, fileMtime);
      else if (exePath)
        showToast("This file does not start a game (.exe, .lnk, .bat, .cmd, .html, .json). File: " + basename(exePath), "warning");
    });
    dropZone.addEventListener("click", () => {
      const inp = document.createElement("input");
      inp.type = "file";
      inp.accept = ".exe,.lnk,.bat,.cmd,.html,.json";
      inp.onchange = () => {
        if (inp.files[0]) {
          const f = inp.files[0];
          addGameFromExe(f.path || f.name, f.size || 0, f.lastModified || 0);
        }
      };
      inp.click();
    });
  }

  async function addGameFromFolder(folderName) {
    showToast("Looking for the dropped game...", "info");
    let found = null;
    try { found = await rpc("findGame", { name: folderName, isFolder: true }); }
    catch (e) { console.warn(`app.js: ${e.message}`); }
    if (found && found.exePath) return addGameFromExe(found.exePath, 0, 0);
    if (found && found.gameDir) {
      showToast("Found the game folder but not which file starts the game. Click Add game and choose it. Folder: " + found.gameDir, "warning");
    } else {
      showToast("Could not find where the dropped game is. Click Add game and enter its path. Name: " + folderName, "warning");
    }
  }

  async function addGameFromExe(exePath, fileSize, fileMtime) {
    let isFullPath = exePath.includes("\\") || exePath.includes("/");
    if (!isFullPath) {
      showToast("Looking for the dropped game...", "info");
      try {
        const found = await rpc("findGame", {
          name: exePath,
          size: fileSize || 0,
          mtime: fileMtime || 0,
        });
        if (found && found.exePath) {
          exePath = found.exePath;
          isFullPath = true;
        }
      } catch (e) { console.warn(`app.js: ${e.message}`); }
      if (!isFullPath) {
        // No game entry without a path: open Add game so it can be typed in.
        showToast("Could not find where the dropped game is. Click Add game and enter its path. Name: " + exePath, "warning");
        openEdit(null);
        return;
      }
    }
    if (isFullPath && exePath.toLowerCase().endsWith(".lnk")) {
      try {
        const resolved = await rpc("resolveShortcut", {
          shortcutPath: exePath,
        });
        if (resolved && resolved !== exePath) {
          exePath = resolved;
        }
      } catch (e) { console.warn(`app.js: ${e.message}`); }
    }
    const ext = "." + exePath.split(".").pop();
    let name = basename(exePath, ext);
    if (
      name.toLowerCase() === "game" ||
      name.toLowerCase() === "nw" ||
      name.toLowerCase() === "index" ||
      name.toLowerCase() === "launch"
    ) {
      const parts = exePath.replace(/[/\\]/g, "/").split("/");
      if (parts.length >= 2) {
        name = parts[parts.length - 2];
      }
    }
    const samePath = (value) => String(value || "").replace(/\//g, "\\").toLowerCase();
    const existing = S.gameKeys.find((k) => samePath(S.games[k]?.constArgs?.gameExe) === samePath(exePath));
    if (existing) {
      showToast("This game is already in the library: " + (S.games[existing].libConf?.title || name), "info");
      return;
    }
    const key = "g_" + Date.now();
    const eng = await detectEngine(exePath);
    const saved = await saveGame(key, {
      constArgs: { gameExe: exePath, engine: eng },
      libConf: { title: name, libConfKey: key, added: Date.now(), tags: [] },
    });
    if (!saved) return;
    renderGames();
    updSB();
    log("success", "Added: " + name + " (" + eng + ")");
    showToast("Game added: " + name, "success");
  }

  let currentTab = "gl";
  // ==================== NAVIGATION ====================
  qs("#sd")?.addEventListener("click", function (e) {
    const b = e.target.closest("button");
    if (!b) return;
    qsa("#sd .on").forEach((x) => x.classList.remove("on"));
    qsa(".tb.on").forEach((x) => x.classList.remove("on"));
    b.classList.add("on");
    const tb = $("tb-" + b.dataset.t);
    if (tb) tb.classList.add("on");
    currentTab = b.dataset.t;
    if (b.dataset.t === "gl") renderGames();
    if (b.dataset.t === "sv") renderSaves();
    if (b.dataset.t === "pf") renderPerformance();
    if (b.dataset.t === "im") window.mountImageTranslation($("tb-im"), rpc,
      S.gameKeys.map(key => ({ key, title: S.games[key]?.libConf?.title || key })));
  });

  function updSB() {
    const g = $("sbGames");
    if (g) g.textContent = S.gameKeys.length || "0";
  }

  // ==================== GAME MODAL ====================
  // In-app message dialog. It is a separate overlay so a message or a
  // confirmation shown over the game dialog (#modal) does not replace it.
  function showDialog(message, buttons) {
    return new Promise((resolve) => {
      let overlay = document.getElementById("app-dialog");
      if (!overlay) {
        overlay = document.createElement("div");
        overlay.id = "app-dialog";
        overlay.setAttribute("role", "dialog");
        overlay.setAttribute("aria-modal", "true");
        overlay.style.cssText = "position:fixed;inset:0;z-index:10000;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.55)";
        document.body.appendChild(overlay);
      }
      overlay.innerHTML = "";
      const previousFocus = document.activeElement;
      const box = document.createElement("div");
      box.style.cssText = "max-width:min(560px,90vw);max-height:80vh;overflow:auto;background:var(--bg2,#1a1b1f);border:1px solid var(--bd2,#444);border-radius:6px;padding:20px 22px";
      const text = document.createElement("div");
      text.style.cssText = "white-space:pre-wrap;word-break:break-word;font-size:14px;line-height:1.5;color:var(--txt,#ececec)";
      text.textContent = String(message ?? "").split("\n").map(tr).join("\n");
      const actions = document.createElement("div");
      actions.style.cssText = "display:flex;gap:8px;justify-content:flex-end;margin-top:16px";
      const close = (value) => {
        overlay.remove();
        document.removeEventListener("keydown", onKey, true);
        previousFocus?.focus?.();
        resolve(value);
      };
      const onKey = (event) => {
        if (event.key === "Escape") { event.stopPropagation(); close(buttons[buttons.length - 1].value); }
      };
      for (const button of buttons) {
        const element = document.createElement("button");
        element.className = "btn" + (button.primary ? " pri" : "");
        element.style.minWidth = "80px";
        element.textContent = button.label;
        element.addEventListener("click", () => close(button.value));
        actions.appendChild(element);
      }
      box.append(text, actions);
      overlay.appendChild(box);
      document.addEventListener("keydown", onKey, true);
      actions.querySelector("button")?.focus();
    });
  }

  // Every alert() in this file shows the in-app dialog instead of the
  // browser's blocking one.
  function alert(message) {
    return showDialog(message, [{ label: t("ok"), value: true, primary: true }]);
  }

  function customConfirm(msg) {
    return showDialog(msg, [{ label: t("yes"), value: true, primary: true }, { label: t("no"), value: false }]);
  }

  // ==================== GAMES ====================
  function renderGames() {
    const g = $("gl-list");
    if (!g) return;
    const cnt = S.gameKeys.length;
    if (!cnt) {
      g.innerHTML =
        '<div class="empty">' + t("dropOrBrowse") + "</div>";
      updSB();
      return;
    }
    let html = "";
    for (const k of [...S.gameKeys].sort((a, b) => S.cfg.librarySort === "recent"
      ? (S.games[b]?.libConf?.lastLaunch || S.games[b]?.libConf?.added || 0) - (S.games[a]?.libConf?.lastLaunch || S.games[a]?.libConf?.added || 0)
      : (S.games[a]?.libConf?.title || a).localeCompare(S.games[b]?.libConf?.title || b, "en", { numeric: true, sensitivity: "base" }))) {
      const d = S.games[k];
      if (!d) {
        html +=
          '<div class="gc" style="color:var(--txt3);font-size:10px">Invalid: ' +
          esc(k) +
          "</div>";
        continue;
      }
      const lc = d.libConf || {};
      const ca = d.constArgs || {};
      const exe = ca.gameExe || "";
      const eng = ca.engine || "unknown";
      const ei = engineInfo(eng);
      const engLabel = ei.label || eng;
      const engIcon = ei.icon || "";
      const engStatus = engineSupportLabel(eng);
      const launched = S.launchedKey === k;
      const playBtn = launched
        ? '<span style="color:var(--green);font-size:10px;padding:0 6px">Running</span>'
        : "<button class=\"btn xs glPlay\" title=\"Launch game\">Play</button>";
      const title = lc.title || (exe ? basename(exe) : "") || k;
      html +=
        '<div class="gc' +
        (launched ? " launched" : "") +
'" data-key="' +
        attr(k) +
        '"><div class="gi"><div class="gt">' +
        esc(title) +
        '</div><div class="gs">' +
        esc(engIcon) +
        " " +
        esc(engLabel) +
        ` <span class="${attr(engStatus.cls)}" title="${attr(engStatus.text)}" style="font-size:9px;padding:1px 4px;border-radius:3px">${engStatus.s === "partial" ? "Partial" : engStatus.s === "planned" ? "Pending" : ""}</span>` +
        '</div>' + (S.cfg.showGamePaths ? '<div class="game-path">' + esc(exe) + '</div>' : '') + '</div><div class="ga">' +
        '<button class="btn xs pri glTranslate" title="Translate game">Translate</button>' + playBtn +
        "<button class=\"btn xs glEdit\" title=\"Edit game\">Edit</button><button class=\"btn xs dgr glDel\" title=\"Remove from library\">Remove</button></div></div>";
    }
    g.innerHTML = html;
    // Filter by search
    const sq = ($("glSearch")?.value || "").toLowerCase();
    if (sq) {
      let found = false;
      qsa(".gc").forEach((c) => {
        const t = (c.querySelector(".gt")?.textContent || "").toLowerCase();
        c.style.display = t.includes(sq) ? "" : "none";
        if (t.includes(sq)) found = true;
      });
      if (!found) {
        const none = document.createElement("div");
        none.className = "empty";
        none.textContent = tr("No game matches your search.");
        g.appendChild(none);
      }
    }
    const glList = $("gl-list");
    if (glList && !glList.dataset.bound) {
      glList.dataset.bound = "true";
      glList.addEventListener("click", async function (e) {
        const translateBtn = e.target.closest(".glTranslate");
        if (translateBtn) {
          const key = translateBtn.closest(".gc")?.dataset.key;
          if (key) openEdit(key, true);
          return;
        }
        const playBtn = e.target.closest(".glPlay");
        if (playBtn) {
          e.stopPropagation();
          const c = playBtn.closest(".gc");
          if (c && c.dataset.key) launchGame(c.dataset.key);
          return;
        }
        const editBtn = e.target.closest(".glEdit");
        if (editBtn) {
          e.stopPropagation();
          const c = editBtn.closest(".gc");
          if (c && c.dataset.key) openEdit(c.dataset.key);
          return;
        }
        const delBtn = e.target.closest(".glDel");
        if (delBtn) {
          e.stopPropagation();
          const c = delBtn.closest(".gc");
          if (c && c.dataset.key && (await customConfirm(t("deleteConfirm")))) {
            await delGame(c.dataset.key);
            renderGames();
          }
          return;
        }
      });
    }
    updSB();
  }

  // Audit 2026-12-06: translation jobs this page follows, by game. Following
  // a job outlives the game window, so closing and reopening it shows the
  // progress again instead of losing it while the job keeps running.
  const followedJobs = new Map();
  const cancellingJobs = new Set();
  const JOB_STAGES = {
    created: "Waiting to start", visual_qa: "Checking the screens", rolled_back: "Undone", inspecting: "Checking the game", analyzing: "Checking the game",
    extracting: "Reading the texts", translating: "Translating the texts", validating: "Checking the translations",
    applying: "Writing to the game", running: "Running", completed: "Finished", paused: "Paused",
    rate_limited: "Paused by the translation service", cancelled: "Cancelled", failed: "Failed", skipped: "Skipped",
  };
  // Jobs whose end was already told, so the window and the watcher below do
  // not both announce the same job.
  const announcedJobs = new Set();

  // Audit 2026-12-06: how a finished job is told, wherever it was started
  // (this window, another window, the command line). A job that wrote its
  // validated texts and left some pending is a finished translation, not a
  // failure: the message gives what was written and what was left.
  function jobFinishMessage(job) {
    const pt = finishLanguage() === "pt";
    const say = (en, ptText) => (pt ? ptText : en);
    const applied = job.appliedCount ?? 0;
    const pending = Number.isInteger(job.pendingCount) ? job.pendingCount : null;
    const coverage = Number.isFinite(job.coveragePercent) ? job.coveragePercent : null;
    const name = job.gameName ? job.gameName + ": " : "";
    const finished = say("Translation finished", "Tradução concluída");
    const reasons = pending ? pendingReasonSummary(job.pendingByReason, pt) : "";
    if (job.state === "COMPLETED") {
      if (job.outcome === "ZERO_TEXTS") return { kind: "info", title: finished, text: name + say("No translatable text found. Nothing was changed.", "Nenhum texto para traduzir. Nada foi alterado.") };
      if (job.outcome === "NO_CHANGE_NEEDED") return { kind: "info", title: finished, text: name + say("Already translated. No game file needed changes.", "Já estava traduzido. Nenhum arquivo do jogo precisou mudar.") };
      if (job.resultStatus === "EXTRACTED_TEXTS_APPLIED") {
        return { kind: "success", title: finished, text: name + say(`${applied} changes applied · ${job.total} extracted texts reviewed · 0 pending in this scan. Full-game coverage unknown.`,
          `${applied} alterações aplicadas · ${job.total} textos extraídos conferidos · 0 pendentes nesta leitura.`) };
      }
      return { kind: "success", title: finished, text: name + say(`${applied} texts translated and written to the game${pending ? `, ${pending} pending` : ""}.`,
        `${applied} textos traduzidos e gravados no jogo${pending ? `, ${pending} pendentes` : ""}.`) + reasons };
    }
    if (job.state === "CANCELLED") return { kind: "warn", title: say("Translation cancelled", "Tradução cancelada"), text: name + say("Nothing more was written. Texts already translated stay in the cache.", "Nada mais foi gravado. O que já foi traduzido fica guardado na memória.")
      + (job.previousTranslationRemoved ? say(" The game is in the original language until you translate it again.", " O jogo está no idioma original até você traduzir de novo.") : "") };
    if (job.state === "SKIPPED" || job.resultStatus === "TRANSLATION_SOURCE_ALREADY_MODIFIED") {
      return { kind: "info", title: say("Translation skipped", "Tradução pulada"), text: name + say("The game files were kept as they are.", "Os arquivos do jogo ficaram como estavam.") };
    }
    if (applied > 0 && job.outcome === "APPLIED") {
      const covered = coverage !== null ? say(` (${coverage}% covered)`, ` (${coverage}% coberto)`) : "";
      const left = pending ? say(`; ${pending} texts pending stay in the original language`, `; ${pending} textos pendentes ficam no idioma original`) : "";
      return { kind: "success", title: finished, text: name + say(`${applied} texts translated and written to the game${left}${covered}. Checked on disk.`,
        `${applied} textos traduzidos e gravados no jogo${left}${covered}. Conferido no disco.`) + reasons };
    }
    return null;
  }

  function finishLanguage() {
    return typeof window !== "undefined" && window.OT_I18N ? window.OT_I18N.lang : "en";
  }

  // Audit 2026-12-21: the pipeline knows why each text stayed pending
  // (pendingReasons.byReason), but the screen only gave a number. The three
  // biggest reasons are told in plain words.
  function pendingReasonLabel(reason, pt) {
    const key = String(reason || "");
    const check = key.match(/^recusado pela checagem: ([A-Z_]+)/);
    if (check) {
      const code = check[1];
      if (code === "MISSING_PROTECTED_TOKEN" || code === "TOKEN_COUNT_MISMATCH") return pt ? "o tradutor apagou códigos do jogo" : "the translator dropped game codes";
      if (/^REPEATED_/.test(code)) return pt ? "tradução com texto repetido" : "repeated text in the translation";
      if (code === "MISSING_SENTENCE") return pt ? "frase faltando na tradução" : "a sentence missing from the translation";
      return pt ? `recusado pela checagem (${code})` : `rejected by the check (${code})`;
    }
    if (key === "os serviços devolveram igual ao original") return pt ? key : "services returned it unchanged";
    if (/^tradução ainda em/.test(key)) return pt ? "tradução ainda no idioma original" : "translation still in the source language";
    if (key === "serviço em pausa (bloqueio)") return pt ? "serviço bloqueado no momento" : "service blocked for now";
    if (key === "sem tradução" || key === "sem memória ou dicionário comum") return pt ? "sem tradução" : "no translation";
    return key;
  }

  function pendingReasonSummary(byReason, pt) {
    if (!byReason || typeof byReason !== "object") return "";
    const merged = new Map();
    for (const [reason, count] of Object.entries(byReason)) {
      const n = Number(count) || 0;
      if (n <= 0) continue;
      const label = pendingReasonLabel(reason, pt);
      merged.set(label, (merged.get(label) || 0) + n);
    }
    const rows = [...merged.entries()].sort((x, y) => y[1] - x[1]);
    if (!rows.length) return "";
    const shown = rows.slice(0, 3).map(([label, n]) => `${n} ${label}`);
    const rest = rows.slice(3).reduce((sum, [, n]) => sum + n, 0);
    if (rest) shown.push(pt ? `${rest} por outros motivos` : `${rest} for other reasons`);
    return (pt ? " Motivos dos pendentes: " : " Why texts are pending: ") + shown.join(", ") + ".";
  }

  // Audit 2026-12-21: tells about a new version. It only opens the download
  // page; nothing is downloaded or installed here.
  async function checkForUpdate(asked) {
    try {
      const res = await rpc("checkUpdate", { force: asked });
      if (!res.available) { if (asked) showToast("You have the newest version.", "success"); return; }
      if (!/^https:\/\/github\.com\/JstEzzo\/OpenTranslator\/releases\//.test(res.latest.url)) return;
      const pt = finishLanguage() === "pt";
      $("updateNotice")?.remove();
      const notice = document.createElement("div");
      notice.id = "updateNotice";
      notice.className = "update-notice";
      notice.setAttribute("role", "status");
      const text = document.createElement("span");
      text.textContent = pt ? `Versão nova do OpenTranslator: ${res.latest.version} (a sua é ${res.current}).`
        : `New OpenTranslator version: ${res.latest.version} (yours is ${res.current}).`;
      const link = document.createElement("a");
      link.className = "btn sm pri";
      link.href = res.latest.url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = "Open the download page";
      const later = document.createElement("button");
      later.className = "btn sm";
      later.textContent = "Later";
      later.addEventListener("click", () => notice.remove());
      notice.append(text, link, later);
      document.body.append(notice);
    } catch (_) {
      if (asked) showToast("Could not check for a new version. Check the internet connection.", "warn");
    }
  }

  // Audit 2026-12-21: lines of the last translation, with the reason a line
  // stayed pending. A correction is checked by the server before it is saved;
  // "Apply" writes the game again with a backup and without any online service.
  function openLineReview(gameKey, { apply }) {
    const make = (tag, props = {}, ...children) => {
      const node = Object.assign(document.createElement(tag), props);
      node.append(...children);
      return node;
    };
    const SIZE = 50;
    let offset = 0, target = "", request = 0;
    const dialog = make("dialog", { className: "line-review" });
    const title = make("h2", { textContent: "Review and correct lines", id: "lineReviewTitle" });
    dialog.setAttribute("aria-labelledby", title.id);
    const status = make("p", { className: "section-description" });
    status.setAttribute("role", "status");
    const filter = make("select", {}, new Option("Pending lines", "pending"), new Option("All lines", "all"), new Option("My corrections", "corrected"));
    filter.setAttribute("aria-label", "Lines to show");
    const search = make("input", { type: "search", placeholder: "Search in the original or the translation" });
    search.setAttribute("aria-label", "Search in the original or the translation");
    const rows = make("div", { className: "line-review-rows" });
    const previous = make("button", { className: "btn sm", textContent: "Previous" });
    const next = make("button", { className: "btn sm", textContent: "Next" });
    const applyButton = make("button", { className: "btn pri", textContent: "Apply corrections to the game", disabled: true });
    const close = make("button", { className: "btn", textContent: "Close" });
    dialog.append(title, status, make("div", { className: "line-review-bar" }, filter, search), rows,
      make("div", { className: "line-review-bar" }, previous, next, applyButton, close));

    function lineRow(row) {
      const source = make("p", { className: "line-review-source", textContent: row.source });
      source.setAttribute("data-no-i18n", "");
      const text = make("textarea", { value: row.correction || row.translated || "", rows: 2, maxLength: 10000 });
      text.setAttribute("aria-label", "Translation");
      const note = make("p", { className: "line-review-note" });
      note.setAttribute("role", "status");
      const pt = finishLanguage() === "pt";
      if (row.waiting) note.textContent = "Correction saved. Apply it to write it to the game.";
      else if (row.reason) note.textContent = (pt ? "Pendente: " : "Pending: ") + pendingReasonLabel(row.reason, pt);
      const save = make("button", { className: "btn sm", textContent: "Save correction" });
      save.addEventListener("click", async () => {
        save.disabled = true;
        try {
          const res = await rpc("lineReview", { gameKey, action: "correct", id: row.id, source: row.source, translated: text.value });
          note.textContent = res.lines > 1
            ? (pt ? `Correção salva para ${res.lines} linhas iguais. Aplique para gravar no jogo.` : `Correction saved for ${res.lines} equal lines. Apply it to write it to the game.`)
            : "Correction saved. Apply it to write it to the game.";
          applyButton.disabled = false;
        } catch (error) {
          // rpc() throws on a refusal; the line itself knows its game codes.
          const codes = [...new Set(row.codes || [])];
          note.textContent = codes.length && /GAME_CODE|PROTECTED_TOKEN/.test(error.message)
            ? (pt ? "Mantenha estes códigos do jogo no texto: " : "Keep these game codes in the text: ") + codes.join("  ")
            : /SAME_AS_SOURCE/.test(error.message) ? "The text is the same as the original."
            : error.message;
        } finally { save.disabled = false; }
      });
      const place = make("p", { className: "line-review-place", textContent: row.file });
      place.setAttribute("data-no-i18n", "");
      return make("article", { className: "line-review-row" }, place, source, text, make("div", { className: "line-review-bar" }, save, note));
    }
    async function load() {
      const mine = ++request;
      status.textContent = "Loading lines…";
      try {
        const res = await rpc("lineReview", { gameKey, action: "list", filter: filter.value, query: search.value, offset, limit: SIZE });
        if (mine !== request || !dialog.isConnected) return;
        if (!res?.ok) throw new Error(res?.error || "Could not read the lines.");
        rows.replaceChildren(...res.rows.map(lineRow));
        rows.scrollTop = 0;
        target = res.tl || "";
        const pt = finishLanguage() === "pt";
        status.textContent = !res.available ? "Translate this game once to create the list of lines."
          : !res.total ? "No lines here."
          : pt ? `${offset + 1} a ${offset + res.rows.length} de ${res.total} linhas · ${res.pending} pendentes · ${res.waiting} corrigidas esperando gravação`
            : `${offset + 1} to ${offset + res.rows.length} of ${res.total} lines · ${res.pending} pending · ${res.waiting} corrected, waiting to be written`;
        previous.disabled = offset === 0;
        next.disabled = offset + res.rows.length >= res.total;
        applyButton.disabled = !res.waiting;
      } catch (error) { if (mine === request) status.textContent = error.message; }
    }
    let typing = null;
    search.addEventListener("input", () => { clearTimeout(typing); typing = setTimeout(() => { offset = 0; load(); }, 300); });
    filter.addEventListener("change", () => { offset = 0; load(); });
    previous.addEventListener("click", () => { offset = Math.max(0, offset - SIZE); load(); });
    next.addEventListener("click", () => { offset += SIZE; load(); });
    close.addEventListener("click", () => dialog.close());
    dialog.addEventListener("close", () => { clearTimeout(typing); dialog.remove(); });
    applyButton.addEventListener("click", async () => {
      if (!confirm("Close the game first. The corrected lines will be written with a backup. Continue?")) return;
      applyButton.disabled = true;
      try {
        await apply(target);
        dialog.close();
        showToast("Writing the corrections to the game…", "info");
      } catch (error) { status.textContent = error.message; applyButton.disabled = false; }
    });
    document.body.append(dialog);
    dialog.showModal();
    load();
  }

  // Tells the end of jobs this window did not start or is not showing.
  async function watchJobs() {
    const active = new Set();
    for (;;) {
      await new Promise(resolve => setTimeout(resolve, 4000));
      try {
        const res = await rpc("listTranslationJobs", {});
        const jobs = res?.ok && Array.isArray(res.jobs) ? res.jobs : [];
        for (const job of jobs) {
          if (job.active) { active.add(job.id); continue; }
          if (!active.delete(job.id) || announcedJobs.has(job.id)) continue;
          if ([...followedJobs.values()].includes(job.id)) continue;
          announcedJobs.add(job.id);
          const told = jobFinishMessage(job) || { kind: "error", title: "Translation failed", text: (job.gameName ? job.gameName + ": " : "") + (job.errors?.at(-1) || job.state) };
          log(told.kind === "success" ? "success" : told.kind === "error" ? "error" : "warn", told.title + ": " + told.text);
          showToast(told.title + ": " + told.text, told.kind);
        }
      } catch (_) { /* the server may be restarting; try again */ }
    }
  }

  // Gives each field the name written next to it, for screen readers and so
  // that clicking the name reaches the field.
  function linkLabels(root) {
    for (const row of root.querySelectorAll(".ci, .f, .fi")) {
      const label = row.querySelector("label:not([for])");
      const field = row.querySelector("input[id], select[id], textarea[id]");
      if (label && field && !label.contains(field)) label.htmlFor = field.id;
    }
    for (const field of root.querySelectorAll("input[placeholder], textarea[placeholder]")) {
      if (!field.labels?.length && !field.hasAttribute("aria-label")) field.setAttribute("aria-label", field.placeholder);
    }
  }

  function openEdit(key, translationFirst = false) {
    const g = S.games[key];
    const lc = g?.libConf || {};
    const ca = g?.constArgs || {};
    const tags = (lc.tags || []).join(", ");
    const m = $("modal");
    if (!m) return;
    const exePath = ca.gameExe || "";
    const curEng = ca.engine || "unknown";
    const ei = engineInfo(curEng);
    const lastLaunch = lc.lastLaunch
      ? new Date(lc.lastLaunch).toLocaleString()
      : "-";
    const firstLaunch = lc.added ? new Date(lc.added).toLocaleString() : "-";
    function languageOptions(preference, includeAuto) {
      const choices = languageList().filter(([code]) => includeAuto || code !== 'auto');
      const selected = [preference, preference.split(/[-_]/)[0], includeAuto ? 'auto' : 'pt']
        .find(value => choices.some(([code]) => code === value));
      return choices.map(([code, label]) =>
        `<option value="${attr(code)}"${code === selected ? ' selected' : ''}>${esc(label)}</option>`).join('');
    }
    m.innerHTML = `
<div id="modal-inner" role="dialog" aria-modal="true" aria-labelledby="modal-title" tabindex="-1">
  <div class="mh" id="modal-title">${translationFirst ? '<span>Translate</span> <span data-no-i18n>' + esc(lc.title || basename(exePath)) + '</span>' : key ? t("editGame") : t("addGame")}</div>
  ${key ? `<section class="translation-start" aria-label="Game translation">
    <div class="translation-languages">
      <label for="mJobSource">From <select id="mJobSource">${languageOptions(S.cfg.sl || 'auto', true)}</select></label>
      <label for="mJobTarget">To <select id="mJobTarget">${languageOptions(S.cfg.tl || 'pt', false)}</select></label>
    </div>
    <p class="section-description">${esc(t("jobProvider"))}: ${esc(ENG_NAMES[S.cfg.engine || 'google'] || S.cfg.engine)}. ${esc(t("jobProviderHint"))}</p>
    <label class="check-row"><input id="mTranslateImages" type="checkbox"> ${esc(t("jobTranslateImages"))}</label>
    <label class="check-row"><input id="mAllowPartial" type="checkbox" checked> ${esc(t("jobAllowPartial"))}</label>
    <label class="check-row"><input id="mAllowGeneric" type="checkbox"> ${esc(t("jobAllowGeneric"))}</label>
    <div class="translation-actions">
      <button id="mTranslateJob" class="btn pri">Start translation</button>
      <button id="mCancelJob" class="btn dgr" type="button" hidden>Cancel translation</button>
      <button id="mDryRun" class="btn">Preview text</button>
      <button id="mResumeJob" class="btn">Saved jobs</button>
      <button id="mRollbackGame" class="btn">Recovery</button>
      <button id="mCheatPanel" class="btn" type="button" hidden title="${attr(tr("In-game cheat panel: F8 opens it in its own window, F7 speeds up the game."))}">${esc(tr("Install cheats (F8)"))}</button>
    </div>
    <p id="mJobStatus" role="status"></p>
    <div id="mSavedJobs" hidden></div>
    <div id="mRecoveryBackups" hidden></div>
  </section>` : ''}
  ${key ? `<details class="game-details"${translationFirst ? '' : ' open'}><summary>Game details</summary>` : ''}
  <div class="mg">
    <div class="mc2">
      <div class="f"><label>${t("origName")}</label>
        <div style="display:flex;gap:3px">
          <input id="mTitle" value="${esc(lc.title || "")}" style="flex:1">
          <button id="mTitleTrBtn" class="btn sm" title="Translate Title">Translate</button>
        </div>
      </div>
      <div class="f"><label>${t("transName")}</label><input id="mTitleTr" value="${esc(lc.titleTr || "")}"></div>
      <div class="f"><label>${t("designatedName")}</label><input id="mTitleDs" value="${esc(lc.titleDs || "")}"></div>
      <div class="f"><label>${t("gamePath")}</label>
        <div style="display:flex;gap:3px">
          <input id="mExe" value="${esc(exePath)}" placeholder="C:\\Games\\Game\\Game.exe" style="flex:1">

        </div>
      </div>
    </div>
    <div class="mc2">
      <div class="f"><label>${t("tags")}</label><input id="mTags" value="${esc(tags)}" placeholder="Separated by comma"></div>
      <div class="f"><label>${t("note")}</label><textarea id="mNote" rows="2" style="resize:vertical;padding:3px 5px;background:var(--bg2);border:1px solid var(--bd);color:var(--txt);border-radius:3px;font-size:10px;font-family:var(--font)">${esc(lc.note || "")}</textarea></div>
      <div class="fi"><label>${t("engineLabel")}:</label><span class="fv">${esc(ei.icon || "")} ${esc(ei.label || curEng)} ${ei.js ? "(JS)" : (curEng === "python" || curEng === "renpy" ? "(Requires testing per game)" : "(Native)")}</span></div>
      ${(curEng === "python" || curEng === "renpy") ? `
      <div class="engine-note">
        <div style="font-weight:700;color:var(--accent2);display:flex;align-items:center;gap:6px">Ren'Py Visual Novel Engine <span style="background:rgba(0,184,148,0.2);color:var(--green2);padding:2px 6px;border-radius:4px;font-size:10px">Requires testing per game</span></div>
        <div style="font-size:11px;color:var(--txt);margin-top:3px">
          <div>Engine support: <b>8.x (Python 3) — check compatibility for this game</b></div>
          <div style="color:var(--txt2);font-size:10px;margin-top:2px">Not verified: 6.x / 7.x (Python 2) — testing required</div>
          <div style="margin-top:2px">Method: <b>Official translation layer (additive)</b></div>
        </div>
      </div>` : ''}
      <div class="fi"><label>${t("lastLaunch")}:</label><span class="fv">${esc(lastLaunch)}</span></div>
      <div class="fi"><label>${t("firstLaunch")}:</label><span class="fv">${esc(firstLaunch)}</span></div>
      <div class="fi"><label>${t("keyLabel")}:</label><span class="fv" style="font-size:9px;color:var(--txt3)">${esc(key || "-")}</span></div>
    </div>
  </div>
  ${key ? '</details>' : ''}
  <div class="fb" style="display:flex;flex-wrap:wrap;justify-content:space-between;width:100%;gap:10px">
    <details class="game-tools"><summary>Advanced translation and recovery tools</summary><div>
      <button id="mPreTranslate" class="btn sm pri">${t("mPreTranslate") || "Translate Files"}</button>
      ${curEng === "renpy" || curEng === "python" ? `<button id="mTestRenpyCompat" class="btn sm" title="Test sample extraction and validation for Ren'Py">Test Ren'Py compatibility</button>` : ""}
      <button id="mPauseImages" type="button" class="btn sm" title="${attr(t("jobPauseImagesHint"))}">${esc(t("jobPauseImages"))}</button>
      <button id="mDiagGame" class="btn sm" title="Engine, confidence, and capability diagnostics">Diagnostics</button>
      <button id="mLegacyRollback" class="btn sm">Legacy recovery</button>
      <button id="mLineReview" class="btn sm" title="Read the original and the translation of each line, see why a line stayed pending, and correct it">Review and correct lines</button>
      <button id="mUntranslatedGame" class="btn sm" title="Find untranslated texts and pending work by script/language">Untranslated texts</button>
      <button id="mVisualQAGame" class="btn sm" title="Run the available automated visual QA checks">Visual QA</button>
      <button id="mRuntimeTextsGame" class="btn sm" title="Manage captured runtime texts and promote them to translation memory">Runtime texts</button>
      <button id="mRuntimeStart" class="btn sm" title="Start a runtime session with isolated staging to capture texts during play">Start runtime session</button>
      <button id="mRuntimeStop" class="btn sm dgr" style="display:none" title="End the active runtime session and confirm with the server">End session</button>
      <button id="mRuntimeProbe" class="btn sm" title="Check whether the session process is still running">Check process</button>
      <button id="mRuntimeShot" class="btn sm" title="Capture the session process window">Capture screen</button>
      <button id="mRuntimeTriad" class="btn sm" title="Inspect the engine, runtime, hook, and staging selected for this game">Runtime details</button>
      <span id="rtSessaoBadge" style="font-size:10px;color:var(--txt3);align-self:center">No active session</span>
      <span id="rtSessaoInfo" style="font-size:9px;color:var(--txt3);align-self:center"></span>
      <button id="mGlossaryGame" class="btn sm" title="View the hierarchical glossary (Project -> Plugin -> Game -> Engine -> Global)">Hierarchical glossary</button>
      <button id="mDecryptImages" class="btn sm">${t("extractImages") || "Extract Images"}</button>
      <button id="mDecryptAudio" class="btn sm">${t("extractAudio") || "Extract Audio"}</button>
      <button id="mPatchFonts" class="btn sm">${t("patchFonts") || "Patch Fonts PT-BR"}</button>
      <button id="mUnpackAll" class="btn sm" title="Unpack supported archives, media, and scripts into an output folder">Unpack all</button>
      <button id="mDelCache" class="btn sm dgr">${t("deleteCache") || "Delete Cache"}</button>
      <button id="mExportCache" class="btn sm">${t("exportTexts") || "Export Texts"}</button>
    </div></details>
    <div style="display:flex;gap:4px">
      <button id="mCancel" class="btn">${t("btnCancel") || "Cancel"}</button><button id="mSave" class="btn pri">${t("btnSave") || "Save"}</button>
    </div>
  </div>
</div>`;
    const opener = document.activeElement;
    m.classList.add("on");
    m.dataset.key = key || "";
    linkLabels(m);
    if (key) $("modal-inner").focus(); else $("mExe")?.focus();
    // Closing by any path gives the keyboard back to where it was.
    const watcher = new MutationObserver(() => {
      if (m.classList.contains("on")) return;
      watcher.disconnect();
      if (opener?.isConnected) opener.focus();
    });
    watcher.observe(m, { attributes: true, attributeFilter: ["class"] });
    const jobOptions = () => ({
      sl: $("mJobSource")?.value || S.cfg.sl || "auto",
      tl: $("mJobTarget")?.value || S.cfg.tl || "pt",
      provider: S.cfg.engine || "google",
      translateImages: $("mTranslateImages")?.checked === true,
      allowPartial: $("mAllowPartial")?.checked === true,
      allowGenericFallback: $("mAllowGeneric")?.checked === true
    });
    $("mPauseImages")?.addEventListener("click", async () => {
      try {
        const queue = await rpc("imageTranslation", { action: "cancelQueue", gameKey: key });
        showToast(queue ? "Pause requested for the image queue." : "The image step has not started yet.", "info");
      } catch (error) { showToast(error.message, "error"); }
    });

    if (!key) {
      const tools = m.querySelector(".game-tools");
      if (tools) tools.hidden = true;
      const engineLabel = m.querySelector(".fi .fv");
      if (engineLabel) engineLabel.textContent = "Identified when the game path is saved";
    }
    $("mDryRun")?.addEventListener("click", async () => {
      const btn = $("mDryRun");
      btn.disabled = true;
      btn.textContent = "Reading texts...";
      log("info", "Starting extraction preview (Dry run)...");
      try {
        const res = await rpc("dryRunGame", { gameKey: key, options: jobOptions() });
        if (res && res.success) {
          const excluded = res.extractionReview?.excluded || 0;
          const review = excluded ? ` · ${excluded} technical or empty entries excluded` : '';
          const diagnostic = res.extractionDiagnostics;
          const incomplete = diagnostic && (diagnostic.failedAssets?.length ||
            diagnostic.unreadableUIObjects?.length || diagnostic.unhandledScriptTypes?.length ||
            diagnostic.unsupportedBundles?.length || diagnostic.typeTreeGeneratorError || diagnostic.managedTextError);
          const coverage = incomplete ? ' Some resources require additional support. Full-game coverage is unknown.' : '';
          const msg = `${res.engine} ${res.engineVersion || ''} · ${res.totalStrings} texts found${review}.${coverage} The apply stage was skipped.`;
          const status = $("mJobStatus");
          if (status && m.dataset.key === key) status.textContent = msg;
          log("success", `Dry Run: ${res.totalStrings} strings detected; the apply stage was not run.`);
        } else {
          alert("Preview failed: " + (res?.error || "Unknown error"));
        }
      } catch (e) {
        alert("Dry-run error: " + e.message);
      } finally {
        btn.disabled = false;
        btn.textContent = "Preview text";
      }
    });

    $("mTestRenpyCompat")?.addEventListener("click", async () => {
      const btn = $("mTestRenpyCompat");
      btn.disabled = true;
      btn.textContent = "Testing...";
      log("info", "Starting Ren'Py compatibility test...");
      try {
        const res = await rpc("testRenpyCompatibility", { gameKey: key, exePath });
        if (res && res.ok && res.report) {
          const r = res.report;
          const sampleLines = (r.sampleTexts || []).slice(0, 3).map(s => `• [${s.type}] ${s.original}`).join('\n');
          const m = r.metrics || {};
          const cov = m.TRANSLATION_COVERAGE || {};
          const msg = `REN'PY COMPATIBILITY REPORT:\n\n` +
            `=== ENGINE SUPPORT ===\n` +
            `• Engine: ${r.engine} (${r.version})\n` +
            `• Engine Status: ${r.engine_status || r.status}\n` +
            `• Verified versions: ${(r.verified_versions || ['8.x (Python 3)']).join(', ')}\n` +
            `• Unverified versions: ${(r.unverified_versions || ['6.x', '7.x']).join(', ')}\n` +
            `• Method: ${r.method}\n` +
            `• Detection confidence: ${r.confidence}\n\n` +
            `=== GAME TRANSLATION COVERAGE ===\n` +
            `• Detected texts: ${cov.textos_detectados || r.textsFound || 0}\n` +
            `• Translatable texts: ${cov.textos_traduziveis || r.textsFound || 0}\n` +
            `• Translated texts (sample): ${cov.textos_traduzidos || (r.sampleTexts ? r.sampleTexts.length : 0)}\n` +
            `• Current coverage: ${cov.cobertura_pct || '0.0%'}\n` +
            `• Protected tokens: ${r.protectedTokens || 0}\n` +
            `• Original files unchanged: ${r.validation && r.validation.originalFilesUntouched ? "YES (for this test)" : "NO"}\n\n` +
            `Text samples:\n${sampleLines}`;
          alert(msg);
          log("success", `Ren'Py test completed: ${r.textsFound} texts found with status ${r.status}`);
        } else {
          alert("Ren'Py test failed: " + (res?.error || "Unknown error"));
        }
      } catch (e) {
        alert("Error testing Ren'Py compatibility: " + e.message);
      } finally {
        btn.disabled = false;
        btn.textContent = "Test Ren'Py compatibility";
      }
    });

    $("mDiagGame")?.addEventListener("click", async () => {
      const btn = $("mDiagGame");
      btn.disabled = true;
      try {
        const res = await rpc("analyzeGame", { gameKey: key });
        if (res && res.ok) {
          const cap = Object.entries(res.capabilities || {}).filter(([k, v]) => v).map(([k]) => k).join(", ");
          const msg = `Engine diagnostics:\n\nEngine: ${res.engine} (${res.engineVersion || 'N/A'})\nArchitecture: ${res.architecture || 'Unknown'}\nConfidence: ${res.confidence}%\nRecommended strategy: ${res.recommendedStrategy}\nCapabilities: ${cap || 'None'}\nEvidence: ${(res.evidence || []).join('; ')}`;
          alert(msg);
          log("info", `Diagnostics: engine ${res.engine}, strategy: ${res.recommendedStrategy}`);
        } else {
          alert("Diagnostics failed: " + (res?.error || "Error"));
        }
      } catch (e) {
        alert("Diagnostic error: " + e.message);
      } finally {
        btn.disabled = false;
      }
    });

    // F8 cheat panel (RPG Maker MV/MZ and Godot 4): one button installs or removes it.
    const cheatBtn = $("mCheatPanel");
    const showCheats = res => {
      if (!cheatBtn || !cheatBtn.isConnected) return;
      cheatBtn.hidden = !(res && res.ok && res.engine);
      cheatBtn.dataset.installed = res && res.installed ? "1" : "";
      const unity = res && res.engine === "unity";
      cheatBtn.dataset.unity = unity ? "1" : "";
      cheatBtn.textContent = unity ? tr(res.installed ? "Remove walking speed (Ctrl)" : "Install walking speed (Ctrl)")
        : tr(res && res.installed ? "Remove cheats (F8)" : "Install cheats (F8)");
      if (unity) cheatBtn.title = tr("Hold Ctrl in the game to walk faster; Ctrl and + or - change the speed.");
    };
    if (key) rpc("cheatPanel", { gameKey: key, action: "status" }).then(showCheats).catch(() => {});
    cheatBtn?.addEventListener("click", async () => {
      const action = cheatBtn.dataset.installed ? "remove" : "install";
      cheatBtn.disabled = true;
      try {
        const res = await rpc("cheatPanel", { gameKey: key, action });
        if (res && res.status === "GAME_RUNNING") { alert(tr("Close the game before changing the cheats.")); return; }
        if (!res || !res.ok) throw new Error((res && res.error) || "Error");
        showCheats(await rpc("cheatPanel", { gameKey: key, action: "status" }));
        log("success", action === "install" ? tr(cheatBtn.dataset.unity ? "Hold Ctrl in the game to walk faster; Ctrl and + or - change the speed." : "Cheats installed: F8 opens the panel in the game.") : tr("Cheats removed from the game."));
      } catch (e) {
        alert(e.message);
      } finally {
        cheatBtn.disabled = false;
      }
    });

    $("mRollbackGame")?.addEventListener("click", async () => {
      const panel = $("mRecoveryBackups");
      if (!panel) return;
      panel.hidden = false;
      panel.textContent = "Loading backup sessions…";
      try {
        const result = await rpc("listRecoveryBackups", { gameKey: key });
        if (!result?.ok) throw new Error(result?.error || "Could not read backup sessions.");
        if (!panel.isConnected) return;
        panel.replaceChildren();
        const status = document.createElement("p");
        status.className = "section-description";
        status.textContent = result.interruptedCount
          ? `${result.interruptedCount} unfinished jobs reached application. Check the backup dates and files before restoring.`
          : "Close the game before restoring a backup.";
        panel.append(status);
        if (!result.backups?.length) {
          status.textContent += " No selectable sessions were found. Older backups may be available under Legacy recovery.";
          return;
        }
        for (const backup of result.backups) {
          const details = document.createElement("details");
          details.className = "backup-session";
          const heading = document.createElement("summary");
          heading.textContent = `${new Date(backup.createdAt).toLocaleString()} · ${backup.engine} · ${backup.fileCount} files` +
            (backup.interrupted ? " · Interrupted job" : "");
          const identity = document.createElement("p");
          identity.textContent = backup.sessionId;
          const files = document.createElement("ul");
          for (const [entries, action] of [[backup.files, "Restore"], [backup.createdFiles, "Remove generated file"]]) {
            for (const file of entries) {
              const item = document.createElement("li");
              item.textContent = `${action} · ${file}`;
              files.append(item);
            }
          }
          const omitted = backup.fileCount + backup.createdFileCount - files.children.length;
          if (omitted > 0) {
            const item = document.createElement("li");
            item.textContent = `… and ${omitted} more files`;
            files.append(item);
          }
          const restore = document.createElement("button");
          restore.className = "btn";
          restore.textContent = "Restore this session";
          restore.addEventListener("click", async () => {
            if (!confirm(`Restore session ${backup.sessionId}? This replaces ${backup.fileCount} backed-up files and removes ${backup.createdFileCount} generated files. Close the game first.`)) return;
            restore.disabled = true;
            try {
              const restored = await rpc("rollbackGame", { gameKey: key, options: { backupStore: backup.store, sessionId: backup.sessionId } });
              if (restored?.success !== true) throw new Error(restored?.error || "The selected backup could not be restored.");
              const message = `Backup restored · ${restored.restoredCount ?? 0} files verified`;
              status.textContent = message;
              details.remove();
              showToast(message, "success");
            } catch (error) {
              status.textContent = error.message;
              showToast(error.message, "error");
            } finally {
              restore.disabled = false;
            }
          });
          details.append(heading, identity, files, restore);
          panel.append(details);
        }
      } catch (error) {
        panel.textContent = error.message;
      }
    });

    $("mLegacyRollback")?.addEventListener("click", async () => {
      if (!confirm("Restore the original files from the available backup? Check the backup and close the game before continuing.")) return;
      const btn = $("mLegacyRollback");
      btn.disabled = true;
      const origText = btn.textContent;
      btn.textContent = "Restoring...";
      try {
        const res = await rpc("rollbackGame", { gameKey: key });
        if (res?.success === true || (res?.ok === true && (res.restored === true || res.restored > 0))) {
          const count = res.restoredCount || res.adapterResult?.restoredCount ||
            res.adapterResult?.restoredFiles?.length || (Number.isInteger(res.restored) ? res.restored : 0);
          const message = count > 0 ? `Backup restored · ${count} files` : "The recovery service confirmed restoration.";
          showToast(message, "success");
          log("success", message);
        } else {
          alert("Warning: " + (res?.error || res?.message || "No pending backup to restore."));
        }
      } catch (e) {
        alert("Could not restore original files: " + e.message);
      } finally {
        btn.disabled = false;
        btn.textContent = origText;
      }
    });

    $("mLineReview")?.addEventListener("click", () => openLineReview(key, {
      apply: async tl => {
        const res = await rpc("startTranslationJob", { gameKey: key, options: { ...jobOptions(), tl, reuseReview: true, allowPartial: true, translateImages: false } });
        if (!res?.ok || !res.jobId) throw new Error(res?.error || "The corrections were not applied.");
        followJob(res.jobId).catch(error => showToast("Tracking interrupted: " + error.message, "warn"));
      } }));

    $("mUntranslatedGame")?.addEventListener("click", async () => {
      const btn = $("mUntranslatedGame");
      btn.disabled = true;
      btn.textContent = "Analyzing...";
      log("info", "Looking for untranslated texts...");
      try {
        const res = await rpc("detectUntranslated", { gameKey: key });
        if (res && res.ok) {
          const s = res.summary || {};
          const msg = `UNTRANSLATED TEXT REPORT\n\n` +
            `Total found: ${s.TOTAL || 0}\n` +
            `Translated: ${s.TRANSLATED || 0}\n` +
            `Untranslated: ${s.UNTRANSLATED || 0}\n` +
            `Protected (codes/tags): ${s.PROTECTED || 0}\n` +
            `Technical strings (code/IDs): ${s.TECHNICAL || 0}\n` +
            `Runtime-Only: ${s.RUNTIME_ONLY || 0}\n` +
            `Unknown: ${s.UNKNOWN || 0}\n\n` +
            `Pending languages detected:\n` +
            Object.entries(res.languageStats || {}).map(([l, c]) => `• ${l}: ${c}`).join('\n') +
            (res.remaining && res.remaining.length > 0 ? `\n\nFirst pending texts:\n` + res.remaining.slice(0, 5).map(r => `• [${r.detectedLanguage || 'Unknown'}] "${r.original}"`).join('\n') : '');
          alert(msg);
          log("info", `Detection completed: ${s.UNTRANSLATED || 0} untranslated, ${s.PROTECTED || 0} protected.`);
        } else {
          alert("Analysis failed: " + (res?.error || "Unknown error"));
        }
      } catch (e) {
        alert("Detection error: " + e.message);
      } finally {
        btn.disabled = false;
        btn.textContent = "Untranslated texts";
      }
    });

    $("mVisualQAGame")?.addEventListener("click", async () => {
      const btn = $("mVisualQAGame");
      btn.disabled = true;
      btn.textContent = "Running QA...";
      log("info", "Starting automated visual QA checks...");
      try {
        const res = await rpc("runVisualQA", { gameKey: key });
        if (res && res.ok) {
          const r = res.report || {};
          const msg = `AUTOMATED VISUAL QA REPORT\n\n` +
            `OVERALL STATUS: ${r.summary?.status || 'NOT CHECKED'}\n` +
            `Black screens found: ${r.summary?.blackScreens || 0}\n` +
            `Text cut off: ${r.summary?.overflowCount || 0}\n` +
            `Empty buttons: ${r.summary?.emptyButtons || 0}\n` +
            `Console/crash errors: ${r.summary?.errorsCount || 0}\n\n` +
            `SCENES CHECKED:\n` +
            (r.scenes || []).map(sc => `• ${sc.scene}: ${sc.status}`).join('\n');
          alert(msg);
          log(r.summary?.status === 'PASS' ? "success" : "warn", `Visual QA completed: status ${r.summary?.status || 'NOT CHECKED'}`);
        } else {
          alert("QA failed: " + (res?.error || "Unknown error"));
        }
      } catch (e) {
        alert("Visual QA error: " + e.message);
      } finally {
        btn.disabled = false;
        btn.textContent = "Visual QA";
      }
    });

    $("mRuntimeTextsGame")?.addEventListener("click", async () => {
      const btn = $("mRuntimeTextsGame");
      btn.disabled = true;
      btn.textContent = "Checking...";
      try {
        const res = await rpc("getRuntimeTexts");
        if (res && res.ok) {
          const texts = res.texts || [];
          if (texts.length === 0) {
            alert("No runtime text captured yet.\n\nTexts appear here when a game runs with a working hook.");
          } else {
            const list = texts.slice(0, 10).map((t, idx) => `${idx + 1}. [${t.engine || 'MZ'}] "${t.original}" -> ${t.translation ? '"' + t.translation + '"' : "(Pending)"}`).join('\n');
            const doPromote = confirm(`Texts captured while playing: ${texts.length}\n\nRecent examples:\n${list}\n\nPromote valid texts to permanent translation memory?`);
            if (doPromote) {
              let promoted = 0;
              for (const t of texts) {
                if (t.translation) {
                  await rpc("promoteRuntimeText", { hashOrId: t.hash || t.id, translation: t.translation });
                  promoted++;
                }
              }
              alert(`${promoted} texts promoted to permanent memory.`);
              log("success", `Promovidos ${promoted} runtime texts to memory.`);
            }
          }
        } else {
          alert("Could not get runtime texts: " + (res?.error || "Error"));
        }
      } catch (e) {
        alert("Runtime query error: " + e.message);
      } finally {
        btn.disabled = false;
        btn.textContent = "Runtime texts";
      }
    });

    // ======================================================================
    // FASE 8 / PASSO 34 — CICLO DE VIDA DE SESSÃO RUNTIME
    //
    // O servidor tinha o subsistema inteiro — `runtimeStartSession`,
    // `runtimeStopSession`, `runtimeProbe`, `runtimeCaptureScreen`,
    // `stagingPrepare`, `stagingCleanup`, `routerRecommend`, `getTriadInfo` —
    // e a UI não chamava NENHUM deles. O painel de runtime lia textos
    // capturados, mas não havia como iniciar a sessão que os captura: o
    // usuário via "Nenhum texto runtime capturado" e não havia caminho para
    // desfazê-lo. Capacidade real, inalcançável.
    //
    // Aqui a sessão é iniciada pelo jogo já selecionado, com o estado real
    // da sessão exposto e honesta: o botão de parada só aparece quando há
    // sessão, e o encerramento só é declarado quando o servidor confirma.
    // ======================================================================
    let runtimeSessaoAtual = S.runtimeSessions.get(key) || null;

    async function atualizarSessaoRuntime() {
      const badge = $("rtSessaoBadge");
      const btnStop = $("mRuntimeStop");
      const info = $("rtSessaoInfo");
      if (!runtimeSessaoAtual) {
        if (badge) {
          badge.textContent = "No active session";
          badge.style.color = "var(--txt3)";
        }
        if (btnStop) btnStop.style.display = "none";
        if (info) info.textContent = "";
        return;
      }
      if (badge) {
        badge.textContent = `Session ${runtimeSessaoAtual.sessionId}`;
        badge.style.color = "var(--green2)";
      }
      if (btnStop) btnStop.style.display = "";
      if (info) {
        info.textContent = `PID ${runtimeSessaoAtual.pid || '—'}`
          + ` | strategy=${runtimeSessaoAtual.strategy || 'auto'}`
          + ` | staging=${runtimeSessaoAtual.stagingDir ? "ready" : "no"}`;
      }
    }

    $("mRuntimeStart")?.addEventListener("click", async () => {
      const btn = $("mRuntimeStart");
      btn.disabled = true;
      const label = btn.textContent;
      btn.textContent = "Starting session...";
      log("info", `Starting runtime session for ${key}...`);
      try {
        // O roteador recomenda a estratégia; o log mostra a recomendação e a
        // sessão é iniciada com ela, em vez de deixar o servidor decidir
        // sozinho sem o usuário saber.
        let recomendado = null;
        try {
          const rec = await rpc("routerRecommend", { engine: curEng, gameId: key });
          if (rec && rec.ok && rec.recommendation) recomendado = rec.recommendation;
        } catch (e) {
          log("debug", `routerRecommend unavailable: ${e.message}`);
        }

        const requestedSessionId = crypto.randomUUID();
        const st = await rpc("stagingPrepare", {
          gameDir: dirname(exePath), sessionId: requestedSessionId
        });
        if (!st?.ok || !st.res?.success || !st.res?.stagingDir) {
          throw new Error(st?.res?.error || st?.error || "Could not prepare an isolated game copy.");
        }
        const stagingDir = st.res.stagingDir;
        const res = await rpc("runtimeStartSession", {
          sessionId: requestedSessionId,
          gameId: key,
          gameDir: exePath ? (exePath.replace(/[\\/][^\\/]+$/, "") || exePath) : undefined,
          engine: curEng,
          stagingDir,
          executablePath: stagingDir.replace(/[\\/]+$/, "") + "/" + basename(exePath),
        });

        if (res && res.ok && res.sessionId) {
          runtimeSessaoAtual = {
            sessionId: res.sessionId,
            pid: res.pid,
            strategy: (recomendado && (recomendado.strategy || recomendado.recommended))
              || undefined,
            stagingDir,
          };
          S.runtimeSessions.set(key,runtimeSessaoAtual);
          log("success", `Runtime session ${res.sessionId} iniciada (PID ${res.pid}).`);
          showToast(`Runtime session started (PID ${res.pid || '?'}).`, "success");

          log("success", `Staging ready at ${stagingDir}.`);

          await atualizarSessaoRuntime();
        } else {
          // FASE 8 — sem sessionId não há sessão. Dizer isso é obrigatório:
          // o botão voltaria ao normal e o usuário acharia que o jogo abriu.
          const motivo = res?.error || res?.reason || "the reply had no session";
          log("error", "Runtime session NOT started: " + motivo);
          showToast("Runtime session not started: " + motivo, "error");
        }
      } catch (e) {
        log("error", "Could not start runtime session: " + e.message);
        showToast("Could not start runtime session: " + e.message, "error");
      } finally {
        btn.disabled = false;
        btn.textContent = label;
      }
    });

    $("mRuntimeStop")?.addEventListener("click", async () => {
      if (!runtimeSessaoAtual) {
        showToast("No active session to end.", "info");
        return;
      }
      const btn = $("mRuntimeStop");
      btn.disabled = true;
      const alvo = runtimeSessaoAtual;
      try {
        const res = await rpc("runtimeStopSession", {
          sessionId: alvo.sessionId,
          reason: "Encerrado pela UI",
        });
        // FASE 8 — só chamamos de encerrado quando o servidor confirma.
        if (res && res.ok && res.res && res.res.success) {
          log("success", `Session ${alvo.sessionId} encerrada.`);
          showToast("Runtime session ended.", "success");
          runtimeSessaoAtual = null;
          S.runtimeSessions.delete(key);

        // ----------------------------------------------------------------
        // FASE 10 / D3 — O STAGING TEM ROTINA DE LIMPEZA
        // ----------------------------------------------------------------
        //
        // A FASE 8 ligou `stagingPrepare` e deixou `stagingCleanup` sem
        // consumidor. Cada sessao de runtime copia o jogo INTEIRO para um
        // staging isolado, e sem cleanup essa copia acumula: o usuario inicia
        // sessao, fecha o jogo, e o disco enche de copias do jogo inteiro das
        // sessoes passadas.
        //
        // A limpeza e tentada DEPOIS do encerramento confirmado, nunca no
        // `else`: se a sessao nao foi encerrada, o staging pode estar em uso
        // e apaga-lo derrubaria a captura em andamento.
        //
        // E falha de cleanup nao pode virar erro de encerramento: a sessao JA
        // foi encerrada com sucesso pelo servidor. E aviso, nao falha.
        const stagingDir = alvo.stagingDir;
        if (stagingDir) {
          try {
            const st = await rpc("stagingCleanup", {
              gameDir: alvo.gameDir || exePath.replace(/[\\/][^\\/]+$/, ""),
              stagingDir,
              sessionId: alvo.sessionId,
            });
            if (st && st.ok && st.res && st.res.success) {
              log("success", `Staging removido: ${stagingDir}`);
            } else {
              const m = st?.res?.error || st?.error || "no confirmation";
              log("warn", `Staging NAO removido (${stagingDir}): ${m}`);
              log("warn", "The isolated game copy remains on disk. It "
                + "can be removed after the game has been closed.");
            }
          } catch (stgErr) {
            log("warn", `Could not clean up staging: ${stgErr.message}`);
          }
        }
        } else {
          const motivo = res?.res?.error || res?.error || "not confirmed";
          log("error", `Shutdown NOT confirmed: ${motivo}`);
          showToast("Shutdown not confirmed: " + motivo, "error");
        }
      } catch (e) {
        log("error", "Could not end session: " + e.message);
        showToast("Could not end session: " + e.message, "error");
      } finally {
        btn.disabled = false;
        await atualizarSessaoRuntime();
      }
    });

    $("mRuntimeProbe")?.addEventListener("click", async () => {
      if (!runtimeSessaoAtual) {
        showToast("Start a session before checking its process.", "info");
        return;
      }
      try {
        const res = await rpc("runtimeProbe", { pid: runtimeSessaoAtual.pid });
        if (res && res.ok) {
          const p = res.probe || {};
          log("info", `Probe PID ${runtimeSessaoAtual.pid}: running=${p.alive} `
            + `name=${p.name || '—'} threads=${p.threads ?? '—'}`);
          showToast(p.alive ? "The process is running." : "The process is no longer running.", p.alive ? "info" : "warn");
          if (!p.alive) {
            // O processo morreu sozinho: a sessão deixou de existir.
            log("warn", "The session process is no longer running; clearing local state.");
            runtimeSessaoAtual = null;
            S.runtimeSessions.delete(key);
    // Estado inicial da sessão: sem sessão ativa, botão de parar oculto.
    atualizarSessaoRuntime();
          }
        } else {
          showToast("Process check failed: " + (res?.error || "error"), "error");
        }
      } catch (e) {
        showToast("Process check failed: " + e.message, "error");
      }
    });

    $("mRuntimeShot")?.addEventListener("click", async () => {
      if (!runtimeSessaoAtual || !runtimeSessaoAtual.pid) {
        showToast("No active process to capture.", "info");
        return;
      }
      try {
        const res = await rpc("runtimeCaptureScreen", { pid: runtimeSessaoAtual.pid });
        if (res && res.ok && res.capture && res.capture.success) {
          const c = res.capture;
          log("success", `Capture saved: ${c.outputPath || c.path || 'file'}`);
          showToast("Screenshot saved.", "success");
        } else {
          const motivo = res?.capture?.error || res?.error || "capture not confirmed";
          log("warn", "Capture failed: " + motivo);
          showToast("Capture failed: " + motivo, "error");
        }
      } catch (e) {
        showToast("Capture failed: " + e.message, "error");
      }
    });

    $("mRuntimeTriad")?.addEventListener("click", async () => {
      try {
        const res = await rpc("getTriadInfo", { gameKey: key });
        if (!res) {
          showToast("Runtime details returned no information.", "warn");
          return;
        }
        const linhas = [
          `engine=${res.engine || '—'}`,
          `runtime=${res.runtime || res.strategy || '—'}`,
          `hook=${res.hookPath ? "available" : 'missing'}`,
          `staging=${res.stagingDir || '—'}`,
        ];
        log("info", "Triade: " + linhas.join(' | '));
        showToast(linhas.join("\n"), "info");
      } catch (e) {
        showToast("Could not read runtime details: " + e.message, "error");
      }
    });

    // Estado inicial da sessão: sem sessão ativa, botão de parar oculto.
    atualizarSessaoRuntime();

    // ======================================================================
    // FASE 8 / PASSO 35 — JOB DE TRADUÇÃO COM CHECKPOINT
    //
    // O servidor tinha `startTranslationJob`, `getJobStatus`,
    // `listTranslationJobs` e `resumeTranslationJob`, com checkpoint em
    // disco — e a UI não chamava nenhum deles. Um job interrompido no meio
    // (servidor caiu, usuário fechou o app) deixava traduções já feitas sem
    // forma de retomá-las: havia retrabalho, mas não perda.
    //
    // Aqui o job é iniciado pelo jogo selecionado e acompanhado por
    // polling. O progresso só é declarado concluído quando o servidor
    // responde `completed`; qualquer outro estado final é reportado como o
    // que é.
    // ======================================================================
    async function pollJob(jobId) {
      let failures = 0, stopped = 0;
      for (;;) {
        await new Promise(resolve => setTimeout(resolve, 1000));
        try {
          const res = await rpc("getJobStatus", { jobId });
          const job = res?.ok ? res.job : null;
          if (!job) return { status: 'notfound', jobId };
          failures = 0;
          const rawStage = String(job.currentStage || job.state || 'Running').toLowerCase();
          const stage = tr(JOB_STAGES[rawStage] || rawStage);
          // The window may have been closed and reopened: use the current one.
          const status = $("mJobStatus");
          if (status && m.classList.contains("on") && m.dataset.key === key) {
            status.textContent = cancellingJobs.has(jobId) && !job.applyStarted
              ? tr("Cancelling. It stops when the current request ends.")
              : job.imagePhase === 'RUNNING'
              ? 'Images · ' + Object.entries(job.imageTranslation || {}).map(([state, count]) => state + ': ' + count).join(' · ')
              : job.total ? `${stage} · ${job.progress}%` : stage;
          }
          if (job.state === 'COMPLETED') return { status: 'completed', job };
          if (job.resultStatus === 'TRANSLATION_SOURCE_ALREADY_MODIFIED' || job.state === 'SKIPPED') {
            return { status: 'skipped', job };
          }
          if (['FAILED', 'PAUSED', 'RATE_LIMITED', 'CANCELLED'].includes(job.state)) return { status: 'failed', job };
          // No time limit, but a job the server no longer runs will never end.
          stopped = job.active === false ? stopped + 1 : 0;
          if (stopped >= 3) return { status: 'the job stopped without a result', jobId };
        } catch (error) {
          if (++failures >= 5) return { status: 'pollError', jobId, error: error.message };
        }
      }
    }

    // Follows one job to its end and reports it. The game window may be
    // closed meanwhile: messages go to the window only when it shows this
    // game, and a toast always says how the job ended.
    async function followJob(jobId) {
      followedJobs.set(key, jobId);
      showJobRunning();
      try {
        const fim = await pollJob(jobId);
        if (fim.job?.imageTranslation) {
          const imageSummary = Object.entries(fim.job.imageTranslation).map(([state, count]) => state + ': ' + count).join(' · ');
          showToast('Images · ' + imageSummary, 'info');
        }
        const shown = () => (m.classList.contains("on") && m.dataset.key === key ? $("mJobStatus") : null);
        if (fim.job) announcedJobs.add(fim.job.id);
        const finished = fim.job && ['completed', 'failed'].includes(fim.status) ? jobFinishMessage(fim.job) : null;

        if (finished && (fim.status === 'completed' || finished.kind === 'success' || fim.job.state === 'CANCELLED')) {
          const status = shown();
          if (status) status.textContent = finished.text;
          log(finished.kind === 'success' ? 'success' : 'info', finished.title + ': ' + finished.text);
          showToast(finished.title + ': ' + finished.text, finished.kind);
        } else if (fim.status === 'completed') {
          const j = fim.job;
          // Audit 2026-12-06 (A-05): the job's outcome decides the wording,
          // so "nothing found" and "already translated" never read as a translation.
          const message = j.outcome === 'ZERO_TEXTS'
            ? 'No translatable text found. Nothing was changed.'
            : j.outcome === 'NO_CHANGE_NEEDED'
              ? 'Already translated. No game file needed changes.'
              : j.resultStatus === 'EXTRACTED_TEXTS_APPLIED'
                ? `${j.appliedCount} changes applied · ${j.total} extracted texts reviewed · 0 pending in this scan. Full-game coverage unknown.`
                : `${j.resultStatus || j.state} · ${j.appliedCount ?? 0} texts applied`;
          const status = shown();
          if (status) status.textContent = message;
          showToast(message, j.resultStatus === 'COMPLETED' ? 'success' : 'info');
        } else if (fim.status === 'skipped') {
          const message = `Translation skipped to preserve the current game files. Selected folder: ${fim.job.gameDir || 'unavailable'}. To translate a fresh installation, select its folder.`;
          const status = shown();
          if (status) status.textContent = message;
          showToast(message, 'info');
        } else if (fim.status === 'failed') {
          const motivo = String(fim.job?.errors?.at(-1) || fim.job?.state || "No error details")
            .replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, (time) => new Date(time).toLocaleString());
          const status = shown();
          const partial = ['PARTIAL', 'INCOMPLETE', 'INCOMPLETE_RATE_LIMITED'].includes(fim.job?.resultStatus);
          const canRetryPartial = fim.job?.resultStatus === 'INCOMPLETE' && fim.job?.partialAvailable === true;
          const message = canRetryPartial
            ? `${fim.job.pendingCount} texts are pending and nothing was applied. To install the validated texts, check the partial application option and start the translation again.`
            : fim.job?.outcome === 'UNSUPPORTED_ENGINE'
              ? motivo + ' To continue anyway, check the generic text scan option and start the translation again.'
              : motivo;
          if (status) status.textContent = message;
          const title = partial ? "Translation incomplete" : "Job failed";
          log(partial ? "warn" : "error", `${title}: ${motivo}`);
          showToast(title + ": " + message, partial ? "warn" : "error");
        } else if (fim.status === 'notfound') {
          log("warn", `Job ${jobId} was not found by the server.`);
          showToast("The server could not find the job.", "error");
        } else {
          log("warn", `Tracking interrupted: ${fim.error || fim.status}`);
          showToast("Tracking interrupted: " + (fim.error || fim.status), "warn");
        }
      } finally {
        cancellingJobs.delete(jobId);
        if (followedJobs.get(key) === jobId) followedJobs.delete(key);
        showJobRunning();
      }
    }

    // The start button of the window shown now says whether a job runs.
    function showJobRunning() {
      const btn = m.classList.contains("on") && m.dataset.key === key ? $("mTranslateJob") : null;
      if (!btn) return;
      const running = followedJobs.has(key);
      if (!btn.dataset.idleLabel) btn.dataset.idleLabel = btn.textContent;
      btn.disabled = running;
      btn.textContent = running ? "Translation running..." : btn.dataset.idleLabel;
      const cancel = $("mCancelJob");
      if (cancel) {
        cancel.hidden = !running;
        cancel.disabled = running && cancellingJobs.has(followedJobs.get(key));
      }
    }

    $("mCancelJob")?.addEventListener("click", async () => {
      const jobId = followedJobs.get(key);
      if (!jobId) return;
      if (!(await customConfirm("Cancel this translation?\nNothing more will be written, and the texts already translated are kept for the next time.\nIf this game was translated before, it stays in the original language until you translate it again."))) return;
      cancellingJobs.add(jobId);
      showJobRunning();
      try {
        const res = await rpc("cancelTranslationJob", { jobId });
        if (!res?.ok) throw new Error(res?.error || "no confirmation");
      } catch (error) {
        cancellingJobs.delete(jobId);
        showJobRunning();
        showToast("Could not cancel: " + tr(error.message), "warn");
      }
    });

    $("mTranslateJob")?.addEventListener("click", async () => {
      const btn = $("mTranslateJob");
      btn.dataset.idleLabel = btn.dataset.idleLabel || btn.textContent;
      btn.disabled = true;
      btn.textContent = "Starting job...";
      log("info", `Starting translation job for ${key}...`);
      try {
        const res = await rpc("startTranslationJob", { gameKey: key, options: jobOptions() });
        // FASE 8 — `ok:true` sem `jobId` não é um job iniciado.
        if (res && res.ok && res.jobId) {
          log("success", `Job ${res.jobId} created; tracking progress.`);
          await followJob(res.jobId);
        } else {
          const motivo = res?.error || "the reply had no job";
          log("error", "Job NOT started: " + motivo);
          showToast("Job not started: " + motivo, "error");
        }
      } catch (e) {
        log("error", "Could not start job: " + e.message);
        showToast("Could not start job: " + e.message, "error");
      } finally {
        showJobRunning();
        if (!followedJobs.has(key) && btn.isConnected) {
          btn.disabled = false;
          btn.textContent = btn.dataset.idleLabel;
        }
      }
    });

    // Reopening the window: show the job that is still running for this game,
    // whether this page started it or it was started before a reload.
    if (key && followedJobs.has(key)) {
      showJobRunning();
      const status = $("mJobStatus");
      if (status) status.textContent = "Translation running...";
    } else if (key) {
      rpc("listTranslationJobs", { gameKey: key }).then(res => {
        const running = res?.ok && Array.isArray(res.jobs) ? res.jobs.find(job => job.active) : null;
        if (!running || followedJobs.has(key) || m.dataset.key !== key) return;
        const status = $("mJobStatus");
        if (status) status.textContent = "Translation running...";
        followJob(running.id).catch(error => showToast("Tracking interrupted: " + error.message, "warn"));
      }).catch(() => {});
    }

    $("mResumeJob")?.addEventListener("click", async () => {
      try {
        const panel = $("mSavedJobs");
        if (!panel) return;
        const res = await rpc("listTranslationJobs", { gameKey: key });
        if (!res?.ok) throw new Error(res?.error || "Could not load saved jobs.");
        if (!panel.isConnected) return;
        const jobs = res && res.ok && Array.isArray(res.jobs) ? res.jobs : [];
        panel.hidden = false;
        panel.replaceChildren();
        if (jobs.length === 0) {
          panel.textContent = "No saved jobs for this game.";
          return;
        }
        for (const job of jobs.slice(0, 20)) {
          const row = document.createElement("div");
          row.className = "saved-job";
          const label = document.createElement("span");
          const jobLabel = job.resultStatus === 'TRANSLATION_SOURCE_ALREADY_MODIFIED' ? 'Skipped to preserve game files'
            : job.resultStatus === 'EXTRACTED_TEXTS_APPLIED' ? 'Extracted texts applied' : (job.resultStatus || job.state);
          label.textContent = `${jobLabel} · ${job.targetLang || '—'} · ${new Date(job.createdAt).toLocaleString()}`;
          row.append(label);
          if (job.resumable) {
            const retry = document.createElement("button");
            retry.className = "btn sm";
            retry.textContent = "Resume";
            retry.addEventListener("click", async () => {
              retry.disabled = true;
              try {
                const result = await rpc("resumeTranslationJob", { jobId: job.id });
                if (!result?.ok || result.jobId !== job.id || result.job?.id !== job.id) {
                  throw new Error(result?.error || "Could not resume job.");
                }
                const end = await pollJob(result.jobId);
                label.textContent = end.job?.resultStatus || end.job?.state || end.status;
                retry.hidden = ['completed', 'skipped'].includes(end.status);
                if (end.status === 'skipped') label.textContent = 'Skipped to preserve game files';
                if (end.status === 'failed') showToast(end.job?.errors?.at(-1) || "Job failed.", "error");
              } catch (error) {
                showToast(error.message, "error");
              } finally {
                retry.disabled = false;
              }
            });
            row.append(retry);
          }
          panel.append(row);
        }
      } catch (e) {
        showToast("Could not list jobs: " + e.message, "error");
      }
    });

    $("mGlossaryGame")?.addEventListener("click", async () => {
      const btn = $("mGlossaryGame");
      btn.disabled = true;
      try {
        const res = await rpc("getHierarchicalGlossary", { gameKey: key });
        if (res && res.ok) {
          const terms = res.terms || [];
          const msg = `HIERARCHICAL GLOSSARY (PROJECT -> PLUGIN -> GAME -> ENGINE -> GLOBAL)\n\n` +
            `Active terms: ${terms.length}\n\n` +
            terms.slice(0, 15).map(tm => `• [${tm.scope.toUpperCase()}] "${tm.source}" ➔ "${tm.target}"`).join('\n') +
            (terms.length > 15 ? `\n... and ${terms.length - 15} more terms.` : '');
          alert(msg);
        } else {
          alert("Could not load glossary: " + (res?.error || "Error"));
        }
      } catch (e) {
        alert("Glossary error: " + e.message);
      } finally {
        btn.disabled = false;
      }
    });

    $("mPreTranslate")?.addEventListener("click", async () => {
      const btn = $("mPreTranslate");
      const origText = btn.textContent;

      const progressOverlay = document.createElement("div");
      progressOverlay.id = "translateProgressOverlay";
      progressOverlay.style = `
        position: fixed; top: 0; left: 0; right: 0; bottom: 0;
        background: rgba(10, 10, 15, 0.9); z-index: 10000;
        display: flex; flex-direction: column; align-items: center; justify-content: center;
        gap: 16px; backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px);
        color: var(--txt); font-family: var(--font);
      `;
      progressOverlay.innerHTML = `
        <div style="font-size: 16px; font-weight: 600; letter-spacing: 0.5px; color: var(--accent);">Pre-translating game files...</div>
        <div style="width: 320px; text-align: center;">
          <progress id="translateProgress" max="100" value="0" style="
            width: 100%; height: 8px; border-radius: 4px; overflow: hidden;
            border: none; background: var(--bg5);
          "></progress>
          <style>
            #translateProgress::-webkit-progress-bar { background: var(--bg5); border-radius: 4px; }
            #translateProgress::-webkit-progress-value { background: var(--accent); border-radius: 4px; }
          </style>
          <div id="translateProgressMsg" style="font-size: 11px; color: var(--txt2); margin-top: 8px;">Starting extractor...</div>
        </div>
      `;
      document.body.appendChild(progressOverlay);

      btn.disabled = true;
      let active = true;
      let progressPoll;
      try {
        const rPromise = rpc("translateRpgMaker", {
          gameKey: key,
          overlay: true,
        });

        let translationLogId = lastLogId;
        progressPoll = setInterval(async () => {
          if (!active) return;
          try {
            const logs = await rpc("getLogs", { afterId: translationLogId });
            if (logs && logs.length > 0) {
              logs.forEach((l) => {
                if (l.id <= translationLogId) return;
                translationLogId = l.id;

                const msg = l.message;
                const msgDiv = $("translateProgressMsg");
                if (msgDiv) msgDiv.textContent = msg;

                const match = msg.match(/Progresso:\s*(\d+)\/(\d+)/);
                if (match) {
                  const current = parseInt(match[1], 10);
                  const total = parseInt(match[2], 10);
                  const percent = (current / total) * 100;
                  const prg = $("translateProgress");
                  if (prg) prg.value = percent;
                } else {
                  const pMatch = msg.match(/Progresso:\s*(\d+(?:\.\d+)?)%/);
                  if (pMatch) {
                    const percent = parseFloat(pMatch[1]);
                    const prg = $("translateProgress");
                    if (prg) prg.value = percent;
                  }
                }
              });
            }
          } catch (e) { console.warn(`app.js: ${e.message}`); }
        }, 500);

        const r = await rPromise;
        active = false;
        clearInterval(progressPoll);
        if (document.body.contains(progressOverlay)) {
          document.body.removeChild(progressOverlay);
        }

        if (r && r.ok !== false) {
          log("success", "File translation completed.");
          alert("Game data files translated.");
        } else {
          log(
            "error",
            "Translation failed: " + (r.error || "unknown error"),
          );
          alert("Translation failed: " + (r.error || "unknown error"));
        }
      } catch (e) {
        if (document.body.contains(progressOverlay)) {
          document.body.removeChild(progressOverlay);
        }
        log("error", "Translation error: " + e.message);
        alert("Translation error: " + e.message);
      } finally {
        active = false;
        if (progressPoll !== undefined) clearInterval(progressPoll);
        progressOverlay.remove();
        btn.disabled = false;
        btn.textContent = origText;
      }
    });



    $("mUnpackAll")?.addEventListener("click", async () => {
      const userChoice = prompt(
        "Enter the output folder for unpacking game files:\n(Example: C:\\Games\\Unpacked)",
        "C:\\Users\\Public\\Documents\\Descompactado"
      );
      if (!userChoice || !userChoice.trim()) return;
      const folderPath = userChoice.trim();

      const btn = $("mUnpackAll");
      const origText = btn ? btn.textContent : "Unpack all";
      if (btn) {
        btn.disabled = true;
        btn.textContent = "Unpacking...";
      }

      log("info", "Starting unpack operation at: " + folderPath);
      try {
        const res = await rpc("unpackAll", { key, targetDir: folderPath });
        if (res && res.ok !== false) {
          const sourcesMsg = res.sources && res.sources.length ? `\n\nDetected sources:\n• ${res.sources.join("\n• ")}` : "";
          const diag = [
            `Engine: ${res.engine || "detected"}`,
            `Files found: ${res.found ?? (res.count || 0)}`,
            `Newly extracted: ${res.extracted ?? (res.count || 0)}`,
            `Identical duplicates: ${res.duplicates ?? 0}`,
            `Collisions handled: ${res.collisions ?? 0}`,
            `Files written to disk: ${res.physicalWritten ?? (res.extracted || 0)}`,
            `Skipped: ${res.ignored ?? 0}`,
            `Errors: ${res.errors ?? 0}`
          ].join("\n") + sourcesMsg + `\n\nSource:\n${res.originDir || ""}\n\nDestination:\n${folderPath}`;

          log(
            "success",
            `Unpack operation completed (${res.extracted ?? (res.count || 0)} new, ${res.duplicates ?? 0} duplicates to ${folderPath}) [Engine: ${res.engine}]`,
          );
          alert(`Unpack operation complete!\n\n${diag}`);
        } else {
          log("error", "Unpacking failed: " + (res?.error || "Unknown error"));
          alert("Unpacking failed: " + (res?.error || "Unknown error"));
        }
      } catch (err) {
        log("error", "Unpack error: " + err.message);
        alert("Unpack error: " + err.message);
      } finally {
        if (btn) {
          btn.disabled = false;
          btn.textContent = origText;
        }
      }
    });

    $("mDelCache")?.addEventListener("click", async () => {
      if (
        await customConfirm(
          "Delete this game's own translation cache file? The cache shared by all games is kept, so texts already translated there are reused.",
        )
      ) {
        const r = await rpc("deleteGameCache", { gameKey: key });
        if (r && r.ok !== false) {
          log("success", "Translation cache deleted.");
        } else {
          log(
            "error",
            "Could not delete cache: " + (r.error || "unknown error"),
          );
        }
      }
    });
    $("mExportCache")?.addEventListener("click", async () => {
      const r = await rpc("exportGameTexts", { gameKey: key });
      if (r && r.ok !== false) {
        log(
          "success",
          "Translations exported to the Desktop: " + r.path,
        );
      } else {
        log(
          "error",
          "Export failed: " + (r.error || "there is no cache to export"),
        );
      }
    });
    $("mDecryptImages")?.addEventListener("click", async () => {
      const destDir = prompt(
        "Full path of the folder to export the images to:\n(Example: C:\\MyGames\\Images)",
      );
      if (!destDir) return;
      const btn = $("mDecryptImages");
      const origText = btn.textContent;
      btn.textContent = "Extracting...";
      btn.disabled = true;
      try {
        const r = await rpc("decryptImages", {
          gameKey: key,
          destDir,
          type: "img",
        });
        if (r && r.ok !== false) {
          const sourcesMsg = r.sources && r.sources.length ? `\n\nDetected sources:\n• ${r.sources.join("\n• ")}` : "";
          const diag = [
            `Engine: ${r.engine || "detected"}`,
            `Files found: ${r.found ?? (r.count || 0)}`,
            `Newly extracted: ${r.extracted ?? (r.count || 0)}`,
            `Identical duplicates: ${r.duplicates ?? 0}`,
            `Collisions handled: ${r.collisions ?? 0}`,
            `Files written to disk: ${r.physicalWritten ?? (r.extracted || 0)}`,
            `Skipped: ${r.ignored ?? 0}`,
            `Errors: ${r.errors ?? 0}`
          ].join("\n") + sourcesMsg + `\n\nSource:\n${r.originDir || ""}\n\nDestination:\n${destDir}`;
          log(
            "success",
            `Images extracted (${r.extracted ?? (r.count || 0)} new, ${r.duplicates ?? 0} duplicates to ${destDir}) [Engine: ${r.engine}]`,
          );
          alert(
            `Image extraction complete!\n\n${diag}`,
          );
        } else {
          log(
            "error",
            "Image extraction failed: " + (r.error || "unknown error"),
          );
          alert("Image extraction error: " + (r.error || "unknown error"));
        }
      } catch (e) {
        log("error", "Image extraction error: " + e.message);
        alert("Image extraction error: " + e.message);
      } finally {
        btn.textContent = origText;
        btn.disabled = false;
      }
    });

    $("mDecryptAudio")?.addEventListener("click", async () => {
      const destDir = prompt(
        "Enter the output folder for audio files:\n(Example: C:\\Games\\Audio)",
      );
      if (!destDir) return;
      const btn = $("mDecryptAudio");
      const origText = btn.textContent;
      btn.textContent = "Extracting...";
      btn.disabled = true;
      try {
        const r = await rpc("decryptImages", {
          gameKey: key,
          destDir,
          type: "audio",
        });
        if (r && r.ok !== false) {
          const sourcesMsg = r.sources && r.sources.length ? `\n\nDetected sources:\n• ${r.sources.join("\n• ")}` : "";
          const diag = [
            `Engine: ${r.engine || "detected"}`,
            `Files found: ${r.found ?? (r.count || 0)}`,
            `Newly extracted: ${r.extracted ?? (r.count || 0)}`,
            `Identical duplicates: ${r.duplicates ?? 0}`,
            `Collisions handled: ${r.collisions ?? 0}`,
            `Files written to disk: ${r.physicalWritten ?? (r.extracted || 0)}`,
            `Skipped: ${r.ignored ?? 0}`,
            `Errors: ${r.errors ?? 0}`
          ].join("\n") + sourcesMsg + `\n\nSource:\n${r.originDir || ""}\n\nDestination:\n${destDir}`;
          log(
            "success",
            `Audio exported (${r.extracted ?? (r.count || 0)} new, ${r.duplicates ?? 0} duplicates to ${destDir}) [Engine: ${r.engine}]`,
          );
          alert(
            `Audio extraction complete!\n\n${diag}`,
          );
        } else {
          log(
            "error",
            "Audio extraction failed: " + (r.error || "unknown error"),
          );
          alert("Audio extraction error: " + (r.error || "unknown error"));
        }
      } catch (e) {
        log("error", "Audio extraction error: " + e.message);
        alert("Audio extraction error: " + e.message);
      } finally {
        btn.textContent = origText;
        btn.disabled = false;
      }
    });

    $("mPatchFonts")?.addEventListener("click", async () => {
      if (
        await customConfirm(
          "Apply the Portuguese font patch? This copies a font with accented Latin characters (ç, á, é, ã) and configures the game to use it.",
        )
      ) {
        const btn = $("mPatchFonts");
        const origText = btn.textContent;
        btn.textContent = "Applying...";
        btn.disabled = true;
        try {
          const r = await rpc("patchGameFont", { gameKey: key });
          if (r && r.ok !== false) {
            log("success", "Font patch applied.");
            alert(
              "The Portuguese font patch was applied.",
            );
          } else {
            log(
              "error",
              "Could not apply font patch: " +
                (r.error || "unknown error"),
            );
            alert(
              "Could not apply patch: " + (r.error || "unknown error"),
            );
          }
        } catch (e) {
          log("error", "Font patch error: " + e.message);
          alert("Font patch error: " + e.message);
        } finally {
          btn.textContent = origText;
          btn.disabled = false;
        }
      }
    });
    $("mCancel").addEventListener("click", () => m.classList.remove("on"));
    $("mSave").addEventListener("click", async () => {
      let k = m.dataset.key;
      let exeVal = $("mExe").value.trim();
      if (!exeVal) { showToast("Enter the full path of the game.", "error"); $("mExe").focus(); return; }
      if (!k) {
        try {
          const added = await rpc("addGameByPath", { exePath: exeVal, title: $("mTitle").value });
          if (added?.candidates?.length) {
            let menu = $("mGameCandidates");
            if (!menu) {
              menu = document.createElement("select");
              menu.id = "mGameCandidates";
              menu.setAttribute("aria-label", "Choose the game that was found");
              $("mExe").after(menu);
              menu.addEventListener("change", () => { if (menu.value) $("mExe").value = menu.value; });
            }
            menu.replaceChildren(new Option("Choose the game that was found", ""));
            added.candidates.forEach(candidate => menu.add(new Option(candidate.gameDir, candidate.exePath)));
            menu.focus();
            return;
          }
          if (!added?.ok) { showToast(added?.error || "Could not add the game.", "error"); return; }
          k = added.key;
          exeVal = added.data?.constArgs?.gameExe || exeVal;
          $("mExe").value = exeVal;
        } catch (error) { showToast(error.message || "Could not add the game.", "error"); return; }
      }
      const meng = await detectEngine(exeVal);
      const tagArr = $("mTags")
        .value.split(",")
        .map((t) => t.trim())
        .filter(Boolean);
      const now = Date.now();
      const saved = await saveGame(k, {
        constArgs: { gameExe: $("mExe").value, engine: meng },
        libConf: {
          title: $("mTitle").value || basename($("mExe").value || "Game"),
          titleTr: $("mTitleTr").value || "",
          titleDs: $("mTitleDs").value || "",
          note: $("mNote").value || "",
          tags: tagArr,
          libConfKey: k,
          added: lc.added || now,
          lastLaunch: lc.lastLaunch || 0,
        },
      });
      if (!saved) return;
      m.classList.remove("on");
      renderGames();
    });
    $("mTitleTrBtn")?.addEventListener("click", async () => {
      const title = $("mTitle")?.value;
      if (!title) return;
      const btn = $("mTitleTrBtn");
      const orig = btn.textContent;
      btn.textContent = "...";
      btn.disabled = true;
      try {
        const sl = S.cfg.sl || "ja",
          tl = S.cfg.tl || "pt";
        const eng = S.cfg.engine || "google";
        const r = await rpc("translateWithEngine", {text:title,sl,tl,engine:eng});
        if (r !== title) {
          const tr = $("mTitleTr");
          if (tr) tr.value = r;
          log(
            "success",
            "Translated title: \"" +
              title.substring(0, 20) +
              '" -> "' +
              r.substring(0, 20) +
              '"',
          );
        } else
          log(
            "warn",
            "The title was unchanged (translation may not be needed)",
          );
      } catch (e) {
        log("error", "Could not translate title: " + e.message);
      }
      btn.textContent = orig;
      btn.disabled = false;
    });
  }

  // ==================== SAVES ====================
  async function findSaveDir(gameKey) {
    const saves = await rpc("listSaves", { gameKey });
    return saves.length > 0 ? true : null;
  }
  async function renderSaves() {
    const l = $("sv-list");
    if (!l) return;
    const gameSaves = {};
    for (const k of S.gameKeys) {
      try {
        const saves = await rpc("listSaves", { gameKey: k });
        if (saves.length > 0) gameSaves[k] = saves;
      } catch (e) { console.warn(`app.js: ${e.message}`); }
    }
    const keys = Object.keys(gameSaves);
    if (!keys.length) {
      l.innerHTML = '<div class="empty">' + t("noSavesYet") + "</div>";
      return;
    }
    l.innerHTML = keys
      .map((k) => {
        const d = S.games[k];
        const lc = d.libConf || {};
        const files = gameSaves[k] || [];
        const title = lc.title || k;
        return (
          '<div class="sg"><div class="sg-h" data-key="' +
          esc(k) +
          '">' +
          esc(title) +
          ' <span style="color:var(--txt3);font-size:9px">(' +
          files.length +
          ')</span></div><div class="sg-b on">' +
          (files.length
            ? files
                .map((f) => {
                  const sz =
                    f.size < 1024
                      ? f.size + "B"
                      : (f.size / 1024).toFixed(1) + "KB";
                  const dt =
                    new Date(f.mtime).toLocaleDateString() +
                    " " +
                    new Date(f.mtime).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    });
                  return (
                    '<div class="sf"><span class="sfn" title="' +
                    esc(f.name) +
                    '">' +
                    esc(f.name) +
                    '</span><span class="sfs">' +
                    sz +
                    " &middot; " +
                    dt +
                    '</span><span class="sfa"><button class="btn xs svOpen" title="Show the file in its folder" aria-label="Show the file in its folder" data-key="' +
                    esc(k) +
                    '" data-file="' +
                    esc(f.name) +
                    '">Show in folder</button><button class="btn xs dgr svDel" title="Delete save" aria-label="Delete save" data-key="' +
                    esc(k) +
                    '" data-file="' +
                    esc(f.name) +
                    '">Delete</button></span></div>'
                  );
                })
                .join("")
            : '<div class="sf" style="color:var(--txt3);justify-content:center">No save files</div>') +
          "</div></div>"
        );
      })
      .join("");
    qsa(".sg-h").forEach((el) =>
      el.addEventListener("click", function () {
        const b = this.nextElementSibling;
        if (b) b.classList.toggle("on");
      }),
    );
    qsa(".svOpen").forEach((el) =>
      el.addEventListener("click", function (e) {
        e.stopPropagation();
        rpc("openSave", {
          gameKey: this.dataset.key,
          file: this.dataset.file,
        }).catch(() => {});
      }),
    );
    qsa(".svDel").forEach((el) =>
      el.addEventListener("click", async function (e) {
        e.stopPropagation();
        const { key, file } = this.dataset;
        if (!(await customConfirm("Delete this save file? It cannot be recovered.\n" + file))) return;
        try {
          if (!(await rpc("deleteSave", { gameKey: key, file }))) throw new Error("the file is in use or no longer there");
          renderSaves();
        } catch (error) { showToast("Could not delete the save: " + error.message, "error"); }
      }),
    );
  }
  // Open saves directory in Explorer for selected game
  $("svOpenDir")?.addEventListener("click", async () => {
    const key = await getSelectedGameKey();
    if (!key) return;
    const opened = await rpc("openSaveFolder", { gameKey: key }).catch(() => false);
    if (!opened) showToast("No save folder was found for this game.", "warn");
  });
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

  // ==================== GLOSSARY ====================
  let glossaryEntries = [];

  async function loadGlossary() {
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

  // ==================== TOOLS ====================
  async function getSelectedGameKey() {
    const keys = S.gameKeys;
    if (keys.length === 0) {
      log("warn", "No games in library");
      return null;
    }
    // An active game is an explicit session. Multiple idle games need a choice.
    if (S.launchedKey && keys.includes(S.launchedKey)) return S.launchedKey;
    if (keys.length === 1) return keys[0];
    const choice = prompt("Choose a game for this tool:\n" + keys.map((key,index) =>
      `${index+1}. ${S.games[key]?.libConf?.title || key}`).join("\n"));
    if (choice === null) return null;
    const index = Number(choice.trim()) - 1;
    if (!Number.isInteger(index) || index < 0 || index >= keys.length) {
      showToast("Choose a valid game number.", "error");
      return null;
    }
    return keys[index];
  }

  // RPA Extract
  qsa(".rpa-extract").forEach((b) =>
    b.addEventListener("click", async () => {
      const key = await getSelectedGameKey();
      if (!key) return;
      const g = S.games[key];
      if (!g) return;
      const exe = g.constArgs?.gameExe || "";
      const gameDir = exe ? exe.substring(0, exe.lastIndexOf("\\")) : "";
      const rpaPath = prompt("Path to .rpa file:");
      if (!rpaPath) return;
      log("info", "Extracting RPA...");
      try {
        const r = await rpc("extractRpa", { rpaPath });
        if (r.ok === false)
          log("error", "RPA extract failed: " + (r.error || "unknown"));
        else log("success", "RPA extracted successfully");
      } catch (e) {
        log("error", "RPA extract error: " + e.message);
      }
    }),
  );

  // RPA Pack
  qsa(".rpa-pack").forEach((b) =>
    b.addEventListener("click", async () => {
      const inputDir = prompt("Path to directory to pack:");
      if (!inputDir) return;
      log("info", "Packing RPA...");
      try {
        const r = await rpc("packRpa", { inputDir });
        if (r.ok === false)
          log("error", "RPA pack failed: " + (r.error || "unknown"));
        else log("success", "RPA packed successfully");
      } catch (e) {
        log("error", "RPA pack error: " + e.message);
      }
    }),
  );

  // RPYC Decompile
  qsa(".rpyc-decompile").forEach((b) =>
    b.addEventListener("click", async () => {
      const filePath = prompt("Path to .rpyc file:");
      if (!filePath) return;
      log("info", "Decompiling .rpyc...");
      try {
        const r = await rpc("decompileRpyc", { filePath });
        if (r.ok === false)
          log("error", "Decompile failed: " + (r.error || "unknown"));
        else log("success", "Decompiled successfully");
      } catch (e) {
        log("error", "Decompile error: " + e.message);
      }
    }),
  );

  // Unity Install
  qsa(".unity-install").forEach((b) =>
    b.addEventListener("click", async () => {
      const key = await getSelectedGameKey();
      if (!key) return;
      log("info", "Installing XUnity + batch plugin...");
      try {
        const r = await rpc("installUnity", { gameKey: key });
        if (r.ok === false)
          log("error", "Unity install failed: " + (r.error || "unknown"));
        else log("success", "XUnity + UltraBatch plugin installed");
      } catch (e) {
        log("error", "Unity install error: " + e.message);
      }
    }),
  );

  // Wolf Extract
  qsa(".wolf-extract").forEach((b) =>
    b.addEventListener("click", async () => {
      const key = await getSelectedGameKey();
      if (!key) return;
      const g = S.games[key];
      if (!g) return;
      const exe = g.constArgs?.gameExe || "";
      const gamePath = prompt(
        "Path to the game executable (.exe), data folder, or .wolf file:",
        exe,
      );
      if (!gamePath) return;
      log("info", "Extracting Wolf game with UberWolfCli...");
      try {
        const r = await rpc("extractWolf", { gamePath });
        if (r.ok === false)
          log(
            "error",
            "Wolf extraction failed: " + (r.error || "unknown error"),
          );
        else log("success", "Wolf game extracted.");
      } catch (e) {
        log("error", "Wolf extraction error: " + e.message);
      }
    }),
  );

  // Wolf Pack
  qsa(".wolf-pack").forEach((b) =>
    b.addEventListener("click", async () => {
      const inputDir = prompt(
        "Folder to pack back into .wolf:",
      );
      if (!inputDir) return;
      const verStr = prompt(
        "Select the Wolf RPG version index (0 to 10) [Default: 4 for v3.00]:",
        "4",
      );
      if (verStr === null) return;
      const versionIndex = parseInt(verStr, 10);
      log("info", "Packing folder in Wolf format...");
      try {
        const r = await rpc("packWolf", { inputDir, versionIndex });
        if (r.ok === false)
          log(
            "error",
            "Wolf packing failed: " + (r.error || "unknown error"),
          );
        else log("success", "Folder packed in Wolf format.");
      } catch (e) {
        log("error", "Wolf packing error: " + e.message);
      }
    }),
  );

  // RPG Maker Overlay Install
  qsa(".overlay-install").forEach((b) =>
    b.addEventListener("click", async () => {
      const key = await getSelectedGameKey();
      if (!key) {
        showToast(
          "Select a game in the library before installing the overlay.",
          "error",
        );
        return;
      }
      log("info", "Installing RPG Maker overlay...");
      showToast("Installing translation overlay...", "info");
      try {
        const r = await rpc("installOverlay", { gameKey: key });
        if (r.ok === false) {
          log("error", "Overlay install failed: " + (r.error || "unknown"));
          showToast(
            "Could not install overlay: " + (r.error || "unknown error"),
            "error",
          );
        } else {
          log("success", "RPG Maker overlay installed");
          showToast(
            "RPG Maker overlay installed.",
            "success",
          );
        }
      } catch (e) {
        log("error", "Overlay install error: " + e.message);
        showToast("Overlay installation error: " + e.message, "error");
      }
    }),
  );

  // Excel Export
  qsa(".excel-export").forEach((b) =>
    b.addEventListener("click", async () => {
      const key = await getSelectedGameKey();
      if (!key) {
        showToast(
          "Select a game in the library before exporting.",
          "error",
        );
        return;
      }
      log("info", "Creating the translation Excel workbook...");
      showToast("Exporting translation strings to the workbook...", "info");
      try {
        const r = await rpc("exportExcel", { gameKey: key });
        if (r.ok === false) {
          log(
            "error",
            "Excel export failed: " + (r.error || "unknown error"),
          );
          showToast(
            "Excel export failed: " + (r.error || "unknown error"),
            "error",
          );
        } else {
          log("success", "Excel workbook created on your Desktop.");
          showToast(
            "Excel workbook created on your Desktop.",
            "success",
          );
        }
      } catch (e) {
        log("error", "Excel export error: " + e.message);
        showToast("Excel export error: " + e.message, "error");
      }
    }),
  );

  // Excel Import
  qsa(".excel-import").forEach((b) =>
    b.addEventListener("click", async () => {
      const key = await getSelectedGameKey();
      if (!key) {
        showToast(
          "Select a game in the library before importing.",
          "error",
        );
        return;
      }
      const excelPath = prompt(
        "Absolute path to the translation Excel workbook (.xlsx):",
      );
      if (!excelPath) {
        showToast("Import cancelled. No path was entered.", "info");
        return;
      }
      log("info", "Importing translations from Excel...");
      showToast("Importing and merging translations from Excel...", "info");
      try {
        const r = await rpc("importExcel", { gameKey: key, excelPath });
        if (r.ok === false) {
          log(
            "error",
            "Excel import failed: " + (r.error || "unknown error"),
          );
          showToast(
            "Excel import failed: " + (r.error || "unknown error"),
            "error",
          );
        } else {
          log(
            "success",
            `Import completed! ${r.count} translations merged into the cache.`,
          );
          showToast(
            `Success! ${r.count} translations merged back into the cache.`,
            "success",
          );
        }
      } catch (e) {
        log("error", "Excel import error: " + e.message);
        showToast("Excel import error: " + e.message, "error");
      }
    }),
  );

  // EVB Extract
  qsa(".evb-extract").forEach((b) =>
    b.addEventListener("click", async () => {
      const key = await getSelectedGameKey();
      let defaultPath = "";
      if (key) {
        const g = S.games[key];
        if (g && g.constArgs?.gameExe) {
          defaultPath = g.constArgs.gameExe;
        }
      }
      const exePath = prompt(
        "Full path of the executable (.exe) packed with Enigma Virtual Box:",
        defaultPath,
      );
      if (!exePath) return;
      const destDir = prompt(
        "Output folder for extracted files:",
        exePath.substring(0, exePath.lastIndexOf(".")) + "_extracted",
      );
      if (destDir === null) return;

      log("info", "Extracting EVB executable...");
      showToast("Extracting Enigma Virtual Box files...", "info");
      try {
        const r = await rpc("unpackEvb", { exePath, destDir });
        if (r.ok === false) {
          log(
            "error",
            "EVB unpacking failed: " + (r.error || "unknown error"),
          );
          showToast(
            "EVB extraction failed: " + (r.error || "unknown error"),
            "error",
          );
        } else {
          log("success", "EVB executable extracted to: " + r.path);
          showToast("EVB executable extracted.", "success");
        }
      } catch (e) {
        log("error", "EVB extraction error: " + e.message);
        showToast("EVB extraction error: " + e.message, "error");
      }
    }),
  );

  // Test translation button

  // Test translation button
  $("testTr")?.addEventListener("click", async () => {
    const txt = "\u3053\u3093\u306b\u3061\u306f\u4e16\u754c";
    const sl = S.cfg.sl || "ja",
      tl = S.cfg.tl || "pt";
    const eng = S.cfg.engine || "google";
    const el = $("testTrRes");
    if (el) {
      el.textContent = "Translating (" + (ENG_NAMES[eng] || eng) + ")...";
      el.style.color = "var(--orange)";
    }
    try {
      const r = await rpc("translateWithEngine", {text:txt,sl,tl,engine:eng});
      const ok = r !== txt && r !== "[Local] " + txt;
      if (el) {
        el.textContent = ok
          ? 'OK: "' + r.substring(0, 40) + '"'
          : "FAILED: returned original";
        el.style.color = ok ? "var(--green)" : "var(--red)";
      }
    } catch (e) {
      if (el) {
        el.textContent = "ERROR: " + e.message;
        el.style.color = "var(--red)";
      }
    }
  });
  $("btnCheckUpdate")?.addEventListener("click", async () => {
    const btn = $("btnCheckUpdate");
    btn.disabled = true;
    try { await checkForUpdate(true); } finally { btn.disabled = false; }
  });
  $("btnSelfTest")?.addEventListener("click", async () => {
    const btn = $("btnSelfTest");
    btn.disabled = true;
    btn.textContent = "Checking...";
    try {
      const res = await rpc("runSelfTest");
      if (res && res.success) {
        const checkDetails = (res.checks || []).map(c => `[${c.status}] ${c.component}: ${c.details || c.version || 'OK'}`).join("\n");
        alert(`OpenTranslator self-test:\n\nResult: ${res.summary}\n\n${checkDetails}`);
        log("success", "Self-Test: " + res.summary);
      } else {
        alert("Self-test failed: " + (res?.error || "Unknown error"));
      }
    } catch (e) {
      alert("Self-test error: " + e.message);
    } finally {
      btn.disabled = false;
      btn.textContent = "Run self-test";
    }
  });

  $("btnExportDiag")?.addEventListener("click", async () => {
    try {
      const bundle = await rpc("exportDiagnosticBundle");
      const jsonStr = JSON.stringify(bundle, null, 2);
      let copied = false;
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(jsonStr);
          copied = true;
        }
      } catch (clipErr) {
        // Fallback when clipboard permissions are not granted
      }
      if (copied) {
        showToast("Diagnostic bundle copied to clipboard.", "success");
      } else {
        alert("Diagnostic bundle exported.\n" + (bundle.reportPath ? `File saved at: ${bundle.reportPath}` : `${bundle.evidenceCount || 0} evidence records collected.`));
      }
      log("success", "Diagnostic bundle exported.");
    } catch (e) {
      alert("Could not export diagnostics: " + e.message);
    }
  });

  $("btnEvidenceMatrix")?.addEventListener("click", async () => {
    try {
      const res = await rpc("evidenceList");
      if (res && res.matrix) {
        const keys = Object.keys(res.matrix);
        alert(`Evidence matrix:\n\nEngines reviewed: ${keys.length}\n\n${keys.slice(0, 8).map(k => k + ': ' + (res.matrix[k].verified ? '✓ PROVEN' : 'REVIEWED')).join('\n')}`);
        log("info", "Evidence matrix displayed.");
      }
    } catch (e) {
      alert("Could not read evidence matrix: " + e.message);
    }
  });

  $("clearGlobalCache")?.addEventListener("click", async () => {
    if (!confirm(t("clearHistoryConfirm"))) return;
    try {
      const res = await rpc("clearGlobalCache");
      if (res && res.ok !== false) {
        alert(t("historyCleared"));
      } else {
        alert("Error: " + (res.error || "Failed to delete history"));
      }
    } catch (e) {
      alert("Error: " + e.message);
    }
  });
  // ==================== LOG ====================
  $("clrL")?.addEventListener("click", () => {
    $("lb").innerHTML = "";
  });
  $("cpyL")?.addEventListener("click", () => {
    const txt = $("lb").innerText || $("lb").textContent || "";
    if (!txt) return;
    const ta = document.createElement("textarea");
    ta.value = txt;
    ta.style.position = "fixed";
    ta.style.left = "-9999px";
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand("copy");
      log("info", t("logCopied") + " (" + txt.length + " chars)");
    } catch (e) { console.warn(`app.js: ${e.message}`); }
    document.body.removeChild(ta);
  });

  // ==================== KEYBOARD ====================
  document.addEventListener("keydown", function (e) {
    if (e.key === "F5" || e.keyCode === 116 || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "r")) {
      e.preventDefault();
      console.log("[OpenTranslator UI] Recarregando interface...");
      window.location.href = window.location.pathname;
    }
    if (e.key === "Tab" && $("modal")?.classList.contains("on") && !$("app-dialog") && !document.querySelector("dialog[open]")) {
      // The keyboard stays in the open window instead of reaching the page behind it.
      const fields = [...$("modal").querySelectorAll("button, input, select, textarea, summary")].filter((x) => !x.disabled && x.offsetParent);
      const first = fields[0], last = fields.at(-1), now = document.activeElement;
      if (!$("modal").contains(now) || (e.shiftKey && (now === first || now === $("modal-inner")))) { e.preventDefault(); (e.shiftKey ? last : first)?.focus(); }
      else if (!e.shiftKey && now === last) { e.preventDefault(); first.focus(); }
    }
    if (e.key === "Escape") {
      const m = $("modal");
      if (m) m.classList.remove("on");
    }
    if (e.ctrlKey && e.key === "l") {
      e.preventDefault();
      if ($("lb")) $("lb").innerHTML = "";
    }
  });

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

  let lastLogId = 0;
  // The log panel keeps only the newest lines; a long translation produces
  // tens of thousands, which made the page slow.
  const MAX_LOG_LINES = 2000;
  async function pollLogs() {
    // A hidden window does not need new lines; they arrive when it is shown again.
    if (typeof document !== "undefined" && document.hidden) return;
    try {
      const logs = await rpc("getLogs", { afterId: lastLogId });
      const b = $("lb");
      if (b && logs && logs.length > 0) {
        for (const l of logs) {
          if (l.id <= lastLogId) continue;
          lastLogId = l.id;
          const lvlText = (l.level || "info").toUpperCase();
          const originText = l.origin ? ` [${l.origin}]` : "";
          const singleLineMsg = (l.message || "").replace(/\r?\n/g, " ");
          const e = document.createElement("div");
          const level = String(l.level || "info")[0].toLowerCase();
          e.className = "le l" + (level === "e" ? "x" : level);
          // FASE 1 / PASSO 19: l.ts e l.origin vinham do backend sem escape.
          // l.origin pode carregar texto de provider ou do jogo.
          e.innerHTML =
            '<span class="lt">[' +
            esc(l.ts) +
            ']</span> <span class="ll">[' +
            esc(lvlText) +
            ']</span><span class="lo">' +
            esc(originText) +
            '</span> <span class="lm">' +
            esc(singleLineMsg) +
            "</span>";
          b.appendChild(e);
        }
        while (b.childElementCount > MAX_LOG_LINES) b.firstElementChild.remove();
        b.scrollTop = b.scrollHeight;
      }
    } catch (e) { console.warn(`app.js: ${e.message}`); }
  }
  setInterval(pollLogs, 500);
  // Polls skip hidden windows; catch up as soon as the window is shown again.
  document.addEventListener("visibilitychange", () => {
    if (typeof document !== "undefined" && document.hidden) return;
    pollLogs();
    refreshProviderHealth();
  });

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

  let godHPActive = false;
  let godMPActive = false;
  let lastGold = 0;
  let currentSubTab = "geral";
  let lastThroughInteraction = 0;
  let lastNoEncounterInteraction = 0;

  const HOTKEY_ACTIONS = [
    { id: "victory", label: "Instant victory" },
    { id: "defeat", label: "Force defeat" },
    { id: "escape", label: "Escape battle" },
    { id: "groupHp1", label: "Party HP = 1" },
    { id: "groupHpMax", label: "Party HP = Max" },
    { id: "groupRecover", label: "Heal party" },
    { id: "enemyHp1", label: "Enemy HP = 1" },
    { id: "enemyHp0", label: "Enemy HP = 0" },
    { id: "enemyHpMax", label: "Enemy HP = Max" },
    { id: "skipMsg", label: "Speed up dialogue (hold)" },
  ];
  const KEY_OPTIONS = [
    "", "ControlLeft", "ControlRight", "ShiftLeft", "ShiftRight", "AltLeft", "AltRight",
    "Numpad0","Numpad1","Numpad2","Numpad3","Numpad4","Numpad5","Numpad6","Numpad7","Numpad8","Numpad9",
    "KeyQ","KeyE","KeyR","KeyT","KeyY","KeyU","KeyI","KeyO","KeyP",
    "F1","F2","F3","F4","F5","F6","F7","F8","F9","F10","F11","F12",
  ];
  function keyLabel(code) { return code || tr("(Off)"); }
  function renderKeySelect(id, val) {
    return KEY_OPTIONS.map(k => `<option value="${k}" ${k===val?"selected":""}>${keyLabel(k)}</option>`).join("");
  }

  function initHotkeyUI() {
    const cfg = S.cfg || {};
    const hk = cfg.cheatHotkeys || {};
    const speedKey = cfg.cheatSpeedKey || "ControlLeft";
    const speedMult = cfg.cheatSpeedMult || 3;
    const sel = $("cheatSpeedKey");
    if (sel) sel.innerHTML = renderKeySelect("cheatSpeedKey", speedKey);
    const mult = $("cheatSpeedMult");
    if (mult) mult.value = speedMult;
    const rows = $("cheatHotkeyRows");
    if (rows) {
      rows.innerHTML = HOTKEY_ACTIONS.map(a =>
        `<div class="ci" style="display:flex;justify-content:space-between;align-items:center;gap:8px">
          <label style="flex:1;min-width:130px;font-size:10px">${a.label}</label>
          <select id="hk_${a.id}" style="width:110px;padding:3px 6px;background:var(--bg);color:var(--txt);border:1px solid var(--bd);border-radius:3px;font-size:10px">
            ${renderKeySelect("hk_"+a.id, hk[a.id] || "")}
          </select>
        </div>`
      ).join("");
    }
  linkLabels($("tb-ch"));
  }

  async function applyHotkeys() {
    const cfg = S.cfg || {};
    const sel = $("cheatSpeedKey");
    const mult = $("cheatSpeedMult");
    cfg.cheatSpeedKey = sel ? sel.value : "ControlLeft";
    cfg.cheatSpeedMult = mult ? parseInt(mult.value, 10) || 3 : 3;
    cfg.cheatHotkeys = {};
    HOTKEY_ACTIONS.forEach(a => {
      const el = $("hk_" + a.id);
      if (el && el.value) cfg.cheatHotkeys[a.id] = el.value;
    });
    S.cfg = cfg;
    await saveCfg();
    await rpc("sendCheatCommand", { code: `window.__opentSpeedKey = '${cfg.cheatSpeedKey}'; window.__opentSpeedMult = ${cfg.cheatSpeedMult}; window.__opentHotkeys = ${JSON.stringify(cfg.cheatHotkeys)};` });
    log("success", "Shortcuts applied: Speed=" + cfg.cheatSpeedKey + " x" + cfg.cheatSpeedMult);
  }

  setTimeout(initHotkeyUI, 500);

  function updateSubTabs() {
    const tabGeral = $("cheatSubTabGeral");
    const tabGrupo = $("cheatSubTabGrupo");
    const tabInv = $("cheatSubTabInv");
    const secGeral = $("cheat-sec-geral");
    const secGrupo = $("cheat-sec-grupo");
    const secInv = $("cheat-sec-inv");

    if (!tabGeral) return;

    tabGeral.classList.remove("active");
    tabGrupo.classList.remove("active");
    tabInv.classList.remove("active");

    secGeral.style.display = "none";
    secGrupo.style.display = "none";
    secInv.style.display = "none";

    if (currentSubTab === "geral") {
      tabGeral.classList.add("active");
      secGeral.style.display = "flex";
    } else if (currentSubTab === "grupo") {
      tabGrupo.classList.add("active");
      secGrupo.style.display = "flex";
    } else if (currentSubTab === "inv") {
      tabInv.classList.add("active");
      secInv.style.display = "flex";
    }
  }

  setInterval(async () => {
    if (currentTab !== "ch") return;
    try {
      const res = await rpc("getGameState");
      const noGame = $("cheat-no-game");
      const panel = $("cheat-panel");
      if (!res || !res.connected || !res.state) {
        if (noGame) noGame.style.display = "block";
        if (panel) panel.style.display = "none";
        return;
      }

      if (noGame) noGame.style.display = "none";
      if (panel) panel.style.display = "flex";

      const state = res.state;
      const isRenPy = (state.engine === 'renpy');

      const tabGrupo = $("cheatSubTabGrupo");
      const tabInv = $("cheatSubTabInv");
      if (tabGrupo) tabGrupo.style.display = isRenPy ? "none" : "inline-block";
      if (tabInv) tabInv.style.display = isRenPy ? "none" : "inline-block";

      const battleGroup = $("cheat-rpg-battle");
      if (battleGroup) battleGroup.style.display = isRenPy ? "none" : "block";

      for (const id of ["cheat-rpg-general", "cheat-rpg-tools"]) {
        if ($(id)) $(id).style.display = isRenPy ? "none" : "block";
      }
      if (typeof state.godHP === "boolean") godHPActive = state.godHP;
      if (typeof state.godMP === "boolean") godMPActive = state.godMP;
      const noclipRow = document.querySelector("#cheatThrough")?.closest(".ci");
      if (noclipRow) noclipRow.style.display = isRenPy ? "none" : "flex";

      const encounterRow = document.querySelector("#cheatNoEncounter")?.closest(".ci");
      if (encounterRow) encounterRow.style.display = isRenPy ? "none" : "flex";

      const goldVal = $("cheatGoldVal");
      if (goldVal && document.activeElement !== goldVal) {
        goldVal.value = state.gold;
        lastGold = state.gold;
      }

      const through = $("cheatThrough");
      if (through && Date.now() - lastThroughInteraction > 2000) {
        through.checked = state.through;
      }

      const noEncounter = $("cheatNoEncounter");
      if (noEncounter && Date.now() - lastNoEncounterInteraction > 2000) {
        noEncounter.checked = state.encounterDisabled;
      }

      const btnHP = $("cheatGodHP");
      if (btnHP)
        btnHP.textContent =
          t("cheatInfiniteHPLabel") + " [" + (godHPActive ? "ON" : "OFF") + "]";

      const btnMP = $("cheatGodMP");
      if (btnMP)
        btnMP.textContent =
          t("cheatInfiniteMPLabel") + " [" + (godMPActive ? "ON" : "OFF") + "]";

      const list = $("cheat-actors-list");
      if (list && state.actors) {
        let html = "";
        state.actors.forEach((a) => {
          // FASE 1 / PASSO 19: hp/mhp/mp/mmp/level/idx eram interpolados crus.
          // idx vinha para dentro de data-idx="..." — um id malicioso
          // (ex.: 1" onmouseover="...) abria um vetor XSS via atributo.
          const aName = esc(a.name);
          const aHp = num(a.hp);
          const aMhp = num(a.mhp);
          const aMp = num(a.mp);
          const aMmp = num(a.mmp);
          const aLevel = num(a.level);
          const aIdx = attr(a.idx);
          const hpPct = Math.round((aHp / aMhp) * 100) || 0;
          const mpPct = Math.round((aMp / aMmp) * 100) || 0;
          html += `
            <div style="background:var(--bg4);border:1px solid var(--bd);padding:10px;border-radius:4px;font-size:10px;margin-bottom:4px">
              <div style="font-weight:600;color:var(--accent);margin-bottom:6px;font-size:11px">${aName} (${t("level")} ${aLevel})</div>
              <div style="display:flex;flex-direction:column;gap:8px">
                <!-- HP Row -->
                <div style="display:flex;justify-content:space-between;align-items:center;gap:6px">
                  <span style="font-weight:bold;color:var(--txt2);flex:1">HP: ${aHp} / ${aMhp} (${hpPct}%)</span>
                  <div style="display:flex;gap:4px;align-items:center">
                    <input class="actor-hp-input" data-idx="${aIdx}" type="number" style="width:60px;padding:2px 4px;font-size:9px;background:var(--bg);color:var(--txt);border:1px solid var(--bd);border-radius:3px" value="${aHp}">
                    <button class="actor-hp-btn btn sm" data-idx="${aIdx}" style="padding:2px 6px;font-size:9px">${t("cheatSetBtn")}</button>
                  </div>
                </div>
                <!-- MP Row -->
                <div style="display:flex;justify-content:space-between;align-items:center;gap:6px">
                  <span style="font-weight:bold;color:var(--txt2);flex:1">MP: ${aMp} / ${aMmp} (${mpPct}%)</span>
                  <div style="display:flex;gap:4px;align-items:center">
                    <input class="actor-mp-input" data-idx="${aIdx}" type="number" style="width:60px;padding:2px 4px;font-size:9px;background:var(--bg);color:var(--txt);border:1px solid var(--bd);border-radius:3px" value="${aMp}">
                    <button class="actor-mp-btn btn sm" data-idx="${aIdx}" style="padding:2px 6px;font-size:9px">${t("cheatSetBtn")}</button>
                  </div>
                </div>
              </div>
            </div>
          `;
        });
        list.innerHTML = html;
      }

      const sel = $("cheatInvItemSelect");
      if (sel && state.allDbItems && sel.options.length <= 1) {
        // FASE 1 / PASSO 19: item.type e item.id entravam em value="" crus.
        // Substituido por construcao via DOM (sem innerHTML).
        const opts = [XSSGuard.makeOption(document, "", t("cheatSelectItemPlaceholder"))];
        state.allDbItems.forEach((item) => {
          const typeStr = t(item.type);
          opts.push(XSSGuard.makeOption(
            document,
            `${item.type}:${item.id}`,
            `[${typeStr}] ${item.name}`,
          ));
        });
        XSSGuard.replaceChildren(sel, opts);
      }

      const invList = $("cheat-inventory-list");
      if (invList && state.ownedItems) {
        const query = ($("cheatInvSearch")?.value || "").toLowerCase();
        let html = "";
        state.ownedItems.forEach((item) => {
          if (query && !item.name.toLowerCase().includes(query)) return;
          const typeStr = t(item.type);
          // FASE 1 / PASSO 19: item.type/item.id/item.count interpolados
          // em atributos sem escape.
          const iType = attr(item.type);
          const iId = attr(item.id);
          const iCount = num(item.count);
          html += `
            <div style="background:var(--bg4);border:1px solid var(--bd);padding:6px 10px;border-radius:4px;font-size:10px;display:flex;justify-content:space-between;align-items:center;margin-bottom:2px">
              <div>
                <span style="font-weight:600;color:var(--accent)">[${esc(typeStr)}]</span>
                <span style="color:var(--txt2);margin-left:4px">${esc(item.name)}</span>
              </div>
              <div style="display:flex;gap:4px;align-items:center">
                <span style="font-weight:bold;margin-right:6px">Qtd: ${iCount}</span>
                <button class="inv-adjust-btn btn sm" data-type="${iType}" data-id="${iId}" data-amount="-1" style="padding:1px 5px;font-size:9px">-1</button>
                <button class="inv-adjust-btn btn sm" data-type="${iType}" data-id="${iId}" data-amount="1" style="padding:1px 5px;font-size:9px">+1</button>
                <button class="inv-remove-btn btn sm dgr" data-type="${iType}" data-id="${iId}" data-count="${iCount}" style="padding:1px 5px;font-size:9px">X</button>
              </div>
            </div>
          `;
        });
        if (!html) {
          html =
            "<div style=\"text-align:center;padding:12px;color:var(--txt3);font-size:10px\">No items found.</div>";
        }
        invList.innerHTML = html;
      }

      if (state.variables && Array.isArray(state.variables)) {
        latestRenpyVariables = state.variables;
        // Re-apply user frozen overrides
        for (const [fKey, fVal] of Object.entries(pendingUserFrozenVars)) {
          const vItem = latestRenpyVariables.find(v => String(v.name || v.id) === fKey);
          if (vItem) {
            vItem.value = fVal;
          }
        }
      }
    } catch (e) { console.warn(`app.js: ${e.message}`); }
  }, 500);

  const pendingUserFrozenVars = {};
  let latestRenpyVariables = [];
  let renpyCategoryFilter = "all";

  function renderRenpyVariables(variables) {
    const container = $("renpy-var-list");
    if (!container) return;
    const varsToRender = variables || latestRenpyVariables;
    if (!varsToRender || varsToRender.length === 0) {
      container.innerHTML = "<div style=\"text-align: center; color: var(--txt3); font-size: 10px;\">Click \"Scan Variables\" to read renpy.store memory</div>";
      return;
    }

    const query = ($("cheatRenpySearch")?.value || "").toLowerCase();
    let html = "";

    varsToRender.forEach((v) => {
      const vName = String(v.name || v.id || "");
      if (query && !vName.toLowerCase().includes(query)) {
        return;
      }

      const vType = v.type || typeof v.value;
      const vKey = esc(vName);

      if (renpyCategoryFilter === "switches" && vType !== "boolean") return;
      if (renpyCategoryFilter === "stats" && vType !== "number") return;
      if (renpyCategoryFilter === "texts" && vType !== "string") return;

      if (vType === 'boolean' || typeof v.value === 'boolean') {
        const isChecked = Boolean(v.value) ? "checked" : "";
        html += `
          <div style="background:var(--bg4);border:1px solid var(--bd);padding:6px 10px;border-radius:4px;font-size:10px;display:flex;justify-content:space-between;align-items:center;margin-bottom:2px">
            <span style="font-weight:600;color:var(--accent)">${vKey} <span style="color:var(--txt3);font-weight:normal">(switch)</span></span>
            <input class="renpy-var-toggle" data-key="${vKey}" type="checkbox" ${isChecked}>
          </div>
        `;
      } else if (vType === 'number' || typeof v.value === 'number') {
        // FASE 1 / PASSO 19: v.value interpolado cru em texto e em value="".
        const vNum = num(v.value);
        html += `
          <div style="background:var(--bg4);border:1px solid var(--bd);padding:6px 10px;border-radius:4px;font-size:10px;display:flex;justify-content:space-between;align-items:center;margin-bottom:2px">
            <span style="font-weight:600;color:var(--accent)">${vKey} <span style="color:var(--txt3);font-weight:normal">(stat = ${vNum})</span></span>
            <div style="display:flex;gap:4px;align-items:center">
              <input class="renpy-var-input" data-key="${vKey}" type="number" style="width:80px;padding:2px 4px;font-size:9px;background:var(--bg);color:var(--txt);border:1px solid var(--bd);border-radius:3px" value="${vNum}">
              <button class="renpy-var-btn btn sm" data-key="${vKey}" data-type="number" style="padding:2px 6px;font-size:9px">${t("cheatSetBtn")}</button>
            </div>
          </div>
        `;
      } else {
        html += `
          <div style="background:var(--bg4);border:1px solid var(--bd);padding:6px 10px;border-radius:4px;font-size:10px;display:flex;justify-content:space-between;align-items:center;margin-bottom:2px">
            <span style="font-weight:600;color:var(--accent)">${vKey} <span style="color:var(--txt3);font-weight:normal">(text)</span></span>
            <div style="display:flex;gap:4px;align-items:center">
              <input class="renpy-var-input" data-key="${vKey}" type="text" style="width:110px;padding:2px 4px;font-size:9px;background:var(--bg);color:var(--txt);border:1px solid var(--bd);border-radius:3px" value="${esc(String(v.value))}">
              <button class="renpy-var-btn btn sm" data-key="${vKey}" data-type="string" style="padding:2px 6px;font-size:9px">${t("cheatSetBtn")}</button>
            </div>
          </div>
        `;
      }
    });

    if (!html) {
      html = "<div style=\"text-align:center;padding:12px;color:var(--txt3);font-size:10px\">No variables match the filter.</div>";
    }
    container.innerHTML = html;
  }

  document.addEventListener("input", (e) => {
    if (e.target.id === "cheatRenpySearch") {
      renderRenpyVariables(latestRenpyVariables);
    }
  });

  document.addEventListener("change", async (e) => {
    const target = e.target;
    if (target.classList.contains("renpy-var-toggle")) {
      const key = target.getAttribute("data-key");
      const val = target.checked;
      await rpc("setGameVar", { id: key, value: val });
      const item = latestRenpyVariables.find(v => String(v.name || v.id) === key);
      if (item) item.value = val;
      log("success", `[Ren'Py Memory] Switch '${key}' set to ${val}`);
    }
  });

  document.addEventListener("click", async (e) => {
    const target = e.target;

    if (target.id === "cheatOpenAppDataBtn") {
      const fullPath = $("renpy-appdata-full-path")?.textContent;
      if (fullPath && fullPath !== "-" && !fullPath.includes("Waiting")) {
        try {
          const opened = await rpc("openSaveFolder", {gameKey:S.launchedKey});
          if (!opened) showToast("The save folder could not be opened.", "error");
        } catch(error) { showToast(error.message,"error"); }
      } else {
        showToast("No save/AppData folder resolved yet.", "info");
      }
    }

    if (target.id === "cheatRefreshAppDataBtn") {
      if (S.launchedKey && S.games[S.launchedKey]) {
        const g = S.games[S.launchedKey];
        const exe = g.constArgs?.gameExe || "";
        if (["renpy","python"].includes(g.constArgs?.engine)) { await refreshAppDataCard(S.launchedKey, dirname(exe), g.libConf?.title || S.launchedKey); }
        showToast("AppData information refreshed.", "success");
      } else {
        showToast("Start a game to inspect its AppData.", "info");
      }
    }

    if (target.id === "cheatApplyHotkeys") {
      await applyHotkeys();
    }

    if (target.id === "cheatRenpyScanBtn") {
      const res = await rpc("scanGameVariables");
      if (res && res.ok && res.variables) {
        latestRenpyVariables = res.variables;
        renderRenpyVariables(latestRenpyVariables);
        log("success", `[Ren'Py Memory Scanner] Mapeadas ${res.variables.length} renpy.store variables.`);
      } else {
        log("warn", "Waiting for Ren'Py memory synchronization...");
      }
    }

    if (target.classList.contains("renpy-cat-btn")) {
      qsa(".renpy-cat-btn").forEach(b => b.classList.remove("active"));
      target.classList.add("active");
      renpyCategoryFilter = target.getAttribute("data-cat") || "all";
      renderRenpyVariables(latestRenpyVariables);
    }

    if (target.classList.contains("renpy-var-btn")) {
      const key = target.getAttribute("data-key");
      const type = target.getAttribute("data-type");
      const parentDiv = target.closest("div");
      const inp = parentDiv ? parentDiv.querySelector(".renpy-var-input") : document.querySelector(`.renpy-var-input[data-key="${CSS.escape(key)}"]`);
      if (inp) {
        let rawVal = inp.value;
        let finalVal = type === 'number' ? Number(rawVal) : String(rawVal);
        if (type === 'number' && isNaN(finalVal)) finalVal = 0;

        pendingUserFrozenVars[key] = finalVal;
        const res = await rpc("setGameVar", { id: key, value: finalVal });
        
        // Update local memory state & re-render item immediately
        const item = latestRenpyVariables.find(v => String(v.name || v.id) === key);
        if (item) {
          item.value = finalVal;
        }
        renderRenpyVariables(latestRenpyVariables);

        showToast(`[Targeted Audit] '${key}' -> ${finalVal}`, "success");
        log("info", `[Targeted Audit] Monitoring '${key}' (${type}) -> Value requested: ${finalVal}`);
        log("success", `[Ren'Py Memory] Variable '${key}' (${type}) defined as ${finalVal}`);
      }
    }

    if (target.id === "cheatSubTabGeral") {
      currentSubTab = "geral";
      updateSubTabs();
    }
    if (target.id === "cheatSubTabGrupo") {
      currentSubTab = "grupo";
      updateSubTabs();
    }
    if (target.id === "cheatSubTabInv") {
      currentSubTab = "inv";
      updateSubTabs();
    }

    if (target.id === "cheatGoldBtn") {
      const val = parseInt($("cheatGoldVal").value, 10);
      if (!isNaN(val)) {
        await rpc("sendCheatCommand", { 
          code: "if (typeof $gameParty !== 'undefined') { $gameParty._gold = " + val + "; } else if (typeof renpy !== 'undefined' && renpy.store) { renpy.store.gold = " + val + "; renpy.store.money = " + val + "; }" 
        });
        await rpc("setGameVar", { id: "gold", value: val });
        await rpc("setGameVar", { id: "money", value: val });
        log("success", "Gold/currency set to: " + val);
      }
    }

    if (target.id === "cheatGodHP") {
      godHPActive = !godHPActive;
      await rpc("sendCheatCommand", { code: "window.godHP = " + godHPActive });
      log("info", "Infinite health (God HP) set to: " + godHPActive);
    }

    if (target.id === "cheatGodMP") {
      godMPActive = !godMPActive;
      await rpc("sendCheatCommand", { code: "window.godMP = " + godMPActive });
      log("info", "Magia Infinita (God MP) set to: " + godMPActive);
    }

    if (target.id === "cheatInstaWin") {
      await rpc("sendCheatCommand", {
        code: 'if (typeof BattleManager !== "undefined") { BattleManager.processVictory(); }',
      });
      log("success", "Instant victory enabled!");
    }

    if (target.id === "cheatInstaKill") {
      await rpc("sendCheatCommand", {
        code: 'if (typeof $gameTroop !== "undefined") { $gameTroop.members().forEach(e => e.setHp(1)); }',
      });
      log("success", "HP dos inimigos definido para 1!");
    }

    if (target.id === "cheatOpenDevTools") {
      await rpc("sendCheatCommand", {
        code: 'try { require("nw.gui").Window.get().showDevTools(); } catch(e) { console.warn("DevTools fail: " + e.message); }',
      });
      log("success", "Solicitado abertura do console DevTools.");
    }

    if (target.classList.contains("actor-hp-btn")) {
      const idx = parseInt(target.getAttribute("data-idx"), 10);
      const inputs = document.querySelectorAll(".actor-hp-input");
      let val = null;
      inputs.forEach((inp) => {
        if (parseInt(inp.getAttribute("data-idx"), 10) === idx) {
          val = parseInt(inp.value, 10);
        }
      });
      if (val !== null && !isNaN(val)) {
        await rpc("sendCheatCommand", {
          code: `$gameParty.members()[${idx}].setHp(${val})`,
        });
        log("success", `HP do personagem ${idx} definido para ${val}`);
      }
    }

    if (target.classList.contains("actor-mp-btn")) {
      const idx = parseInt(target.getAttribute("data-idx"), 10);
      const inputs = document.querySelectorAll(".actor-mp-input");
      let val = null;
      inputs.forEach((inp) => {
        if (parseInt(inp.getAttribute("data-idx"), 10) === idx) {
          val = parseInt(inp.value, 10);
        }
      });
      if (val !== null && !isNaN(val)) {
        await rpc("sendCheatCommand", {
          code: `$gameParty.members()[${idx}].setMp(${val})`,
        });
        log("success", `MP do personagem ${idx} definido para ${val}`);
      }
    }

    if (target.classList.contains("inv-adjust-btn")) {
      const type = target.getAttribute("data-type");
      const id = parseInt(target.getAttribute("data-id"), 10);
      const amount = parseInt(target.getAttribute("data-amount"), 10);
      let dataVar = "$dataItems";
      if (type === "weapon") dataVar = "$dataWeapons";
      if (type === "armor") dataVar = "$dataArmors";
      await rpc("sendCheatCommand", {
        code: `$gameParty.gainItem(${dataVar}[${id}], ${amount})`,
      });
    }

    if (target.classList.contains("inv-remove-btn")) {
      const type = target.getAttribute("data-type");
      const id = parseInt(target.getAttribute("data-id"), 10);
      const count = parseInt(target.getAttribute("data-count"), 10);
      let dataVar = "$dataItems";
      if (type === "weapon") dataVar = "$dataWeapons";
      if (type === "armor") dataVar = "$dataArmors";
      await rpc("sendCheatCommand", {
        code: `$gameParty.gainItem(${dataVar}[${id}], -${count})`,
      });
    }

    if (target.id === "cheatInvItemAddBtn") {
      const selectVal = $("cheatInvItemSelect").value;
      if (!selectVal) {
        alert("Select an item first.");
        return;
      }
      const parts = selectVal.split(":");
      const type = parts[0];
      const id = parseInt(parts[1], 10);
      const qty = parseInt($("cheatInvItemQty").value, 10);
      if (isNaN(qty) || qty <= 0) return;

      let dataVar = "$dataItems";
      if (type === "weapon") dataVar = "$dataWeapons";
      if (type === "armor") dataVar = "$dataArmors";
      await rpc("sendCheatCommand", {
        code: `$gameParty.gainItem(${dataVar}[${id}], ${qty})`,
      });
      log("success", `Adicionado item ID ${id} (${type}) x${qty}`);
    }
  });

  document.addEventListener("change", async (e) => {
    const target = e.target;
    if (target.id === "cheatThrough") {
      lastThroughInteraction = Date.now();
      await rpc("sendCheatCommand", {
        code: "$gamePlayer.setThrough(" + target.checked + ")",
      });
      log("info", "NoClip (Through) definido: " + target.checked);
    }
    if (target.id === "cheatNoEncounter") {
      lastNoEncounterInteraction = Date.now();
      const code = target.checked
        ? "$gameSystem.disableEncounter()"
        : "$gameSystem.enableEncounter()";
      await rpc("sendCheatCommand", { code });
      log("info", "Encontro com inimigos definido: " + !target.checked);
    }
    if (target.id === "cheatApplyHotkeys") {
      await applyHotkeys();
    }
  });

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



  let compatibilityProfiles = [];
  let compatibilityReviewedAt = "";
  const COMPAT_STATUS = { PARTIAL: ["partial", "Partial support"], INCOMPLETE: ["pending", "Integration pending"] };
  const PROOF_LEVEL = { NO: "not proven", TEST: "invented game", REAL_COPY: "copy of a real game" };
  const PROOF_STAGE = { detect: "Detect", extract: "Extract", apply: "Apply", screen: "Appear on screen", restore: "Restore" };
  function compatProof(profile) {
    return Object.entries(PROOF_STAGE).map(([stage, label]) => `${tr(label)}: ${tr(PROOF_LEVEL[profile.proof?.[stage]] || PROOF_LEVEL.NO)}`).join(" · ");
  }
  function compatStatus(profile) { return COMPAT_STATUS[profile.status] || COMPAT_STATUS.INCOMPLETE; }
  function compatText(profile) {
    // Search the English data and, in Portuguese mode, the translated text shown on screen.
    const fields = [profile.name, profile.versions, profile.coverage, profile.cheats, profile.commonIssue, ...(profile.missing || []), compatStatus(profile)[1]];
    return fields.concat(fields.map(tr)).join(" ").toLocaleLowerCase();
  }
  function renderCompatibilityCards() {
    const query = ($("compat-search")?.value || "").trim().toLocaleLowerCase();
    const status = $("compat-status")?.value || "";
    const visible = compatibilityProfiles.filter(profile => (!status || profile.status === status) && compatText(profile).includes(query));
    const statusSelect = $("compat-status");
    if (statusSelect) {
      const count = value => compatibilityProfiles.filter(profile => !value || profile.status === value).length;
      for (const option of statusSelect.options) {
        const label = option.value ? COMPAT_STATUS[option.value][1] : "All";
        option.textContent = `${tr(label)} (${count(option.value)})`;
      }
    }
    const container = $("pf-matrix-rows");
    if (!container) return;
    container.innerHTML = visible.length ? visible.map(profile => {
      const [badgeClass, badgeLabel] = compatStatus(profile);
      return `
      <article class="compat-card">
        <header><h2>${esc(profile.name)}</h2><span class="compat-badge ${badgeClass}">${esc(tr(badgeLabel))}</span></header>
        <p class="compat-version">${esc(tr(profile.versions))}</p>
        <dl><dt>${esc(tr("Available in the application"))}</dt><dd>${esc(tr(profile.coverage))}</dd><dt>${esc(tr("Cheats"))}</dt><dd>${esc(tr(profile.cheats))}</dd><dt>${esc(tr("Known issues for this game type"))}</dt><dd>${esc(tr(profile.commonIssue))}</dd><dt>${esc(tr("Proven so far"))}</dt><dd>${esc(compatProof(profile))}</dd></dl>
        <details><summary>${esc(tr("Remaining work and verification"))}</summary><ul>${(profile.missing || []).map(item => `<li>${esc(tr(item))}</li>`).join("")}</ul>
        <div class="compat-sources">${(profile.sources || []).filter(url => /^https:\/\//.test(url)).map((url, index) => `<a href="${attr(url)}" target="_blank" rel="noopener noreferrer">${esc(tr("Source"))} ${index + 1}</a>`).join(" ")}</div></details>
      </article>`;
    }).join("") : `<p class="empty-state">${esc(tr("No engine matches your search."))}</p>`;
    const reviewed = compatibilityReviewedAt ? ` • ${tr("Reviewed")} ${window.OT_I18N?.formatDate(compatibilityReviewedAt) ?? compatibilityReviewedAt}` : "";
    if ($("compat-summary")) $("compat-summary").textContent = `${visible.length} ${tr("of")} ${compatibilityProfiles.length} ${tr("profiles")}${reviewed} • ${tr("Compatibility depends on the game and version.")}`;
  }
  async function renderPerformance() {
    try {
      const result = await rpc("getCapabilityMatrix");
      compatibilityProfiles = result?.compatibility?.profiles || [];
      compatibilityReviewedAt = result?.compatibility?.reviewedAt || "";
      renderCompatibilityCards();
    } catch (error) {
      if ($("compat-summary")) $("compat-summary").textContent = tr("Could not load profiles. Click Refresh to retry.");
      console.warn("renderPerformance:", error.message);
    }
  }
  $("compat-search")?.addEventListener("input", renderCompatibilityCards);
  $("compat-status")?.addEventListener("change", renderCompatibilityCards);

  $("btnRunBenchmark")?.addEventListener("click", async () => {
    const btn = $("btnRunBenchmark");
    btn.disabled = true;
    btn.innerHTML = "Measuring speed...";
    showToast("Starting concurrency benchmark...", "info");

    try {
      const res = await rpc("runSpeedBenchmark", { options: { stages: [1, 2, 4, 8, 12, 16], roundsPerStage: 2 } });
      if (res && res.result) {
        const r = res.result;
        // FASE 8 — todos os valores do benchmark passam por `num()`. São
        // medidas, mas vêm do servidor como parte de um objeto que o
        // SpeedBenchmark também usa para_relatar erros; interpolar cru num
        // innerHTML transformaria uma mensagem de falha em HTML.
        if ($("pf-safe-val")) $("pf-safe-val").textContent = `${num(r.safeSpeed.speed)} txt/s`;
        if ($("pf-sustained-val")) $("pf-sustained-val").textContent = `${num(r.maxSustainedSpeed.speed)} txt/s`;
        if ($("pf-peak-val")) $("pf-peak-val").textContent = `${num(r.peakSpeed.speed)} txt/s`;
        if ($("pf-saturation-val")) $("pf-saturation-val").textContent = `${num(r.saturationPoint.concurrency)} Workers`;

        const rows = $("pf-bench-rows");
        if (rows && Array.isArray(r.stages)) {
          rows.innerHTML = r.stages.map(st => `
            <tr style="border-bottom:1px solid rgba(255,255,255,0.03)">
              <td style="padding:6px">${num(st.concurrency)} worker${Number(st.concurrency) > 1 ? 's' : ''}</td>
              <td style="padding:6px; color:var(--accent)">${num(st.meanThroughputTextsSec)} txt/s</td>
              <td style="padding:6px">${num(st.medianThroughputTextsSec)} txt/s</td>
              <td style="padding:6px">${num(st.minThroughputTextsSec)} txt/s</td>
              <td style="padding:6px">${num(st.maxThroughputTextsSec)} txt/s</td>
              <td style="padding:6px">${num(st.stdDev)}</td>
              <td style="padding:6px">${num(st.avgP95LatencyMs)}ms</td>
              <td style="padding:6px">${num(st.rateLimitErrors)}</td>
            </tr>
          `).join("");
        } else if (rows) {
          // Sem estágios, não se escreve uma tabela vazia que parece medida.
          rows.innerHTML = '<tr><td colspan="8" style="padding:8px;color:var(--txt3)">'
            + "The benchmark returned no stages to display.</td></tr>";
        }
        showToast("Benchmark completed.", "success");
      } else {
        // FASE 8 — a ausência de resultado não é sucesso. Antes, um retorno
        // sem `result` caía fora do `if` e não mostrava NADA: o botão voltava
        // ao normal e o usuário ficava sem saber se rodou.
        showToast("The benchmark returned no results: " + (res?.error || "empty reply"), "error");
      }
    } catch (err) {
      showToast("Benchmark failed: " + err.message, "error");
    } finally {
      btn.disabled = false;
      btn.innerHTML = "Measure speed now";
    }
  });

  $("btnRefreshMatrix")?.addEventListener("click", () => {
    renderPerformance();
    showToast("Compatibility profiles refreshed.", "info");
  });
})();

