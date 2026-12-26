// Window of one game: translate, recovery, details and tools.
import { $, S, attr, basename, dirname, esc, languageList, log, rpc, showToast } from "./core.js";
import { ENG_NAMES, t, tr } from "./texts.js";
import { detectEngine, engineInfo, saveGame } from "./games.js";
import { alert, customConfirm, renderGames } from "./library.js";
import {
  JOB_STAGES,
  announcedJobs,
  cancellingJobs,
  followedJobs,
  aiCostText,
  jobFinishMessage,
  linkLabels,
  openLineReview,
} from "./jobs.js";
import { lastLogId } from "./logPanel.js";

export function openEdit(key, translationFirst = false) {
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
  // The lines and corrections of an older version in the library can come along.
  const olderVersions = key ? Object.entries(S.games || {}).filter(([id, item]) => id !== key && item?.constArgs?.gameExe && item.constArgs.engine === curEng)
    .map(([id, item]) => [id, item.libConf?.title || basename(item.constArgs.gameExe)]) : [];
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
    ${olderVersions.length ? `<label class="check-row" for="mCarryFrom">Reuse the translation of an older version <select id="mCarryFrom"><option value="">No</option>${olderVersions.map(([id, name]) => `<option value="${attr(id)}" data-no-i18n>${esc(name)}</option>`).join('')}</select></label>` : ''}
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
      <button id="mPackage" class="btn sm" title="Make a ZIP with only the files that the translation changed">Translation package (ZIP)</button>
      <button id="mUntranslatedGame" class="btn sm" title="Find untranslated texts and pending work by script/language">Untranslated texts</button>
      <button id="mVisualQAGame" class="btn sm" title="Look for untranslated lines, changed files and text that does not fit the screen">Visual check</button>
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
  const VISUAL_STATUS = { PASS: "Nothing wrong was found", ATTENTION: "There is something to look at", NOT_CHECKED: "Not everything could be checked" };
  function visualCheckText({ status, checks }) {
    const { files, pending, leftovers, fit } = checks;
    const NOT_CHECKED = {
      NOT_TRANSLATED: "not checked: no translation was found", NO_LINE_LIST: "not checked: translate the game once with this version",
      SAME_LETTERS: "not checked: the target language uses the same letters", ONLY_ASIAN_LETTERS: "not checked: in this kind of game only Asian letters are found", NOT_READ: "not checked: the files of this game could not be searched",
      ENGINE_NOT_MEASURED: "not checked: only RPG Maker MV and MZ games are measured", OPEN_THE_GAME: "not checked yet: open the game, visit the screens and check again" };
    const row = (label, item, wrong) => `• ${tr(label)}: ` + (item.status === "NOT_CHECKED" ? tr(NOT_CHECKED[item.reason]) : item.count ? `${item.count} ${tr(wrong)}` : tr("nothing wrong"));
    const lines = [tr(VISUAL_STATUS[status]) + ".", "",
      row("Game files", files, "changed after the translation"),
      row("Lines without translation", pending, "in the original language"),
      row("Leftovers in the game files", leftovers, "texts still in the original language"),
      row("Text that fits the screen", fit, "texts cut or squeezed")];
    if (fit.measured) lines.push(`  ${tr("Texts measured on the screens you visited:")} ${fit.measured}`);
    for (const { kind, text, percent } of fit.examples || []) {
      const short = text.replace(/\s+/g, " ").slice(0, 80);
      lines.push(`  – ${short} (${kind === "cut" ? tr("cut") : `${tr("squeezed to")} ${percent}%`})`);
    }
    lines.push("", tr("Pictures, crashes and screens you did not open are not part of this check."));
    return lines.join("\n");
  }
  // Files changed after the last translation: undoing it blindly would put
  // the old version over the new one, so the user says what happened.
  async function startJob(options) {
    try { return await rpc("startTranslationJob", { gameKey: key, options }); }
    catch (error) {
      if (error.rpcStatus !== "GAME_FILES_CHANGED") throw error;
      if (!await customConfirm("The game files changed after the last translation. Did you install a new version of the game over it?\n\nYes: keep the new files and translate them.\nNo: stop here. Nothing is changed.")) throw new Error(tr("Stopped. Nothing was changed."));
      return await rpc("startTranslationJob", { gameKey: key, options: { ...options, gameUpdated: true } });
    }
  }
  async function undoTranslation(options) {
    try { return await rpc("rollbackGame", { gameKey: key, options }); }
    catch (error) {
      if (error.rpcStatus !== "GAME_FILES_CHANGED") throw error;
      if (!await customConfirm("The game files changed after the last translation, as when a new version is installed over it. Put the old files back over the current ones?\n\nYes: put the old files back.\nNo: stop here. Nothing is changed.")) throw new Error(tr("Stopped. Nothing was changed."));
      return await rpc("rollbackGame", { gameKey: key, options: { ...options, overwriteChanged: true } });
    }
  }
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
            const restored = await undoTranslation({ backupStore: backup.store, sessionId: backup.sessionId });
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
      const res = await undoTranslation({});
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
      const res = await startJob({ ...jobOptions(), tl, reuseReview: true, allowPartial: true, translateImages: false });
      if (!res?.ok || !res.jobId) throw new Error(res?.error || "The corrections were not applied.");
      followJob(res.jobId).catch(error => showToast("Tracking interrupted: " + error.message, "warn"));
    } }));

  $("mPackage")?.addEventListener("click", async () => {
    const btn = $("mPackage");
    btn.disabled = true;
    showToast("Making the package…", "info");
    try {
      const made = await rpc("exportTranslationPackage", { gameKey: key });
      if (!made?.path) throw new Error("The package was not made.");
      const size = Math.max(0.1, made.bytes / 1048576).toLocaleString(document.documentElement.lang || "en", { maximumFractionDigits: 1 });
      log("success", tr("Translation package saved on the Desktop:") + " " + made.path);
      showToast(tr("Translation package saved on the Desktop:") + ` ${basename(made.path)} (${made.files} ${tr("files")}, ${size} MB)`, "success");
    } catch (error) {
      log("error", tr(error.message));
      showToast(error.message, "error");
    } finally { btn.disabled = false; }
  });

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
    btn.textContent = tr("Checking…");
    try {
      const { report } = await rpc("runVisualQA", { gameKey: key });
      if (!report?.checks) throw new Error("The check gave no result.");
      log(report.status === "PASS" ? "success" : "warn", tr("Visual check:") + " " + tr(VISUAL_STATUS[report.status] || report.status));
      alert(visualCheckText(report));
    } catch (e) {
      log("error", tr("Visual check:") + " " + tr(e.message));
      alert(tr("Visual check:") + " " + tr(e.message));
    } finally {
      btn.disabled = false;
      btn.textContent = tr("Visual check");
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
      const carryFromKey = $("mCarryFrom")?.value;
      const res = await startJob({ ...jobOptions(), ...(carryFromKey ? { carryFromKey } : {}) });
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
      const jobs = res?.ok && Array.isArray(res.jobs) ? res.jobs : [];
      const running = jobs.find(job => job.active);
      if (followedJobs.has(key) || m.dataset.key !== key) return;
      const status = $("mJobStatus");
      if (!running) {
        const paid = jobs.find(job => job.aiCost);
        if (paid && status && !status.textContent) status.textContent = aiCostText(paid.aiCost);
        return;
      }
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
