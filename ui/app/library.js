// Library screen: adding games, dialogs and the list.
import { $, S, attr, basename, esc, log, qs, qsa, rpc, showToast } from "./core.js";
import { t, tr } from "./texts.js";
import { delGame, detectEngine, engineInfo, engineSupportLabel, launchGame, saveGame } from "./games.js";
import { openEdit } from "./editGame.js";
import { renderSaves } from "./saves.js";
import { renderPerformance } from "./compatibility.js";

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

export let currentTab = "gl";

function updSB() {
  const g = $("sbGames");
  if (g) g.textContent = S.gameKeys.length || "0";
}

// ==================== GAME MODAL ====================
// In-app message dialog. It is a separate overlay so a message or a
// confirmation shown over the game dialog (#modal) does not replace it.
export function showDialog(message, buttons) {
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
    actions.style.cssText = "display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end;margin-top:16px";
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

/** The browser's own file window; null when the person closes it. */
export function chooseFile(accept) {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = accept;
    input.addEventListener("change", () => resolve(input.files[0] || null));
    input.addEventListener("cancel", () => resolve(null));
    input.click();
  });
}

export function fileBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] || "");
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

// Every alert() in this file shows the in-app dialog instead of the
// browser's blocking one.
export function alert(message) {
  return showDialog(message, [{ label: t("ok"), value: true, primary: true }]);
}

export function customConfirm(msg) {
  return showDialog(msg, [{ label: t("yes"), value: true, primary: true }, { label: t("no"), value: false }]);
}

// ==================== GAMES ====================
export function renderGames() {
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

/** Connects this part to the page; app.js calls it once, after the page exists. */
export function setupLibrary() {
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
}
