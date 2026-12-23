// Tool buttons: archives, spreadsheet, tests and cache.
import { $, S, log, qsa, rpc, showToast } from "./core.js";
import { ENG_NAMES, t, tr } from "./texts.js";
import { alert, chooseFile, fileBase64, showDialog } from "./library.js";
import { checkForUpdate } from "./jobs.js";

// ==================== TOOLS ====================
export async function getSelectedGameKey() {
  const keys = S.gameKeys;
  if (keys.length === 0) {
    log("warn", "No games in library");
    return null;
  }
  // An active game is an explicit session. Multiple idle games need a choice.
  if (S.launchedKey && keys.includes(S.launchedKey)) return S.launchedKey;
  if (keys.length === 1) return keys[0];
  return showDialog("Choose a game for this tool:", [
    ...keys.map((key) => ({ label: S.games[key]?.libConf?.title || key, value: key })),
    { label: tr("Cancel"), value: null },
  ]);
}

/** Connects this part to the page; app.js calls it once, after the page exists. */
export function setupTools() {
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
      const file = await chooseFile(".xlsx");
      if (!file) {
        showToast("Import cancelled. No file was chosen.", "info");
        return;
      }
      // The server takes requests of up to 8 MB; base64 adds a third.
      if (file.size > 5.5 * 1024 * 1024) {
        showToast("This workbook is too large to import (limit: 5.5 MB).", "error");
        return;
      }
      log("info", "Importing translations from Excel...");
      showToast("Importing and merging translations from Excel...", "info");
      try {
        const r = await rpc("importExcel", { gameKey: key, data: await fileBase64(file) });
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
}
