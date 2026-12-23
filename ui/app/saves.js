// Saves screen.
import { $, S, esc, qsa, rpc, showToast } from "./core.js";
import { t } from "./texts.js";
import { customConfirm } from "./library.js";
import { getSelectedGameKey } from "./tools.js";

// ==================== SAVES ====================
async function findSaveDir(gameKey) {
  const saves = await rpc("listSaves", { gameKey });
  return saves.length > 0 ? true : null;
}

export async function renderSaves() {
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

/** Connects this part to the page; app.js calls it once, after the page exists. */
export function setupSaves() {
  // Open saves directory in Explorer for selected game
  $("svOpenDir")?.addEventListener("click", async () => {
    const key = await getSelectedGameKey();
    if (!key) return;
    const opened = await rpc("openSaveFolder", { gameKey: key }).catch(() => false);
    if (!opened) showToast("No save folder was found for this game.", "warn");
  });
}
