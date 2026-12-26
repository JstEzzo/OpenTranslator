// Translation jobs: end messages, pending reasons, line review and the update notice.
import { $, log, rpc, showToast } from "./core.js";

// Audit 2026-12-06: translation jobs this page follows, by game. Following
// a job outlives the game window, so closing and reopening it shows the
// progress again instead of losing it while the job keeps running.
export const followedJobs = new Map();

export const cancellingJobs = new Set();

export const JOB_STAGES = {
  created: "Waiting to start", visual_qa: "Checking the screens", rolled_back: "Undone", inspecting: "Checking the game", analyzing: "Checking the game",
  extracting: "Reading the texts", translating: "Translating the texts", validating: "Checking the translations",
  applying: "Writing to the game", running: "Running", completed: "Finished", paused: "Paused",
  rate_limited: "Paused by the translation service", cancelled: "Cancelled", failed: "Failed", skipped: "Skipped",
};

// Jobs whose end was already told, so the window and the watcher below do
// not both announce the same job.
export const announcedJobs = new Set();

// Audit 2026-12-06: how a finished job is told, wherever it was started
// (this window, another window, the command line). A job that wrote its
// validated texts and left some pending is a finished translation, not a
// failure: the message gives what was written and what was left.
export function jobFinishMessage(job) {
  const pt = finishLanguage() === "pt";
  const say = (en, ptText) => (pt ? ptText : en);
  const applied = job.appliedCount ?? 0;
  const pending = Number.isInteger(job.pendingCount) ? job.pendingCount : null;
  const coverage = Number.isFinite(job.coveragePercent) ? job.coveragePercent : null;
  const name = job.gameName ? job.gameName + ": " : "";
  const finished = say("Translation finished", "Tradução concluída");
  const carried = job.carriedCount > 0 ? say(` ${job.carriedCount} came from the older version.`, ` ${job.carriedCount} vieram da versão antiga.`) : "";
  const reasons = carried + (pending ? pendingReasonSummary(job.pendingByReason, pt) : "") + (job.aiCost ? " " + aiCostText(job.aiCost, pt) : "");
  if (job.state === "COMPLETED") {
    if (job.outcome === "ZERO_TEXTS") return { kind: "info", title: finished, text: name + say("No translatable text found. Nothing was changed.", "Nenhum texto para traduzir. Nada foi alterado.") };
    if (job.outcome === "NO_CHANGE_NEEDED") return { kind: "info", title: finished, text: name + say("Already translated. No game file needed changes.", "Já estava traduzido. Nenhum arquivo do jogo precisou mudar.") };
    if (job.resultStatus === "EXTRACTED_TEXTS_APPLIED") {
      return { kind: "success", title: finished, text: name + say(`${applied} changes applied · ${job.total} extracted texts reviewed · 0 pending in this scan. Full-game coverage unknown.`,
        `${applied} alterações aplicadas · ${job.total} textos extraídos conferidos · 0 pendentes nesta leitura.`) + reasons };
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

// What a paid AI would have charged for the same lines (aiCostEstimate.js).
export function aiCostText(cost, pt = finishLanguage() === "pt") {
  const money = usd => usd < 0.01 ? (pt ? "menos de US$ 0,01" : "less than US$0.01")
    : (pt ? "US$ " : "US$") + usd.toLocaleString(pt ? "pt-BR" : "en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const { low, high } = cost;
  if (high.usd < 0.01) return pt ? `Se uma IA paga traduzisse estes textos, custaria ${money(high.usd)}. É uma estimativa.` : `A paid AI would have charged ${money(high.usd)} for these texts. This is an estimate.`;
  return pt ? `Se uma IA paga traduzisse estes textos, custaria de ${money(low.usd)} (${low.model}) a ${money(high.usd)} (${high.model}). É uma estimativa.`
    : `A paid AI would have charged from ${money(low.usd)} (${low.model}) to ${money(high.usd)} (${high.model}) for these texts. This is an estimate.`;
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
export async function checkForUpdate(asked) {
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
export function openLineReview(gameKey, { apply }) {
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
    if (row.waiting) note.textContent = row.undone ? "Change undone. Apply it to write it to the game."
      : row.keepOriginal ? "Back to the original. Apply it to write it to the game." : "Correction saved. Apply it to write it to the game.";
    else if (row.keepOriginal) note.textContent = "You kept this line in the original language.";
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
    // One line only; the rest of the translation stays as it is.
    const change = (label, action, title) => {
      const button = make("button", { className: "btn sm", textContent: label, title });
      button.addEventListener("click", async () => {
        button.disabled = true;
        try { await rpc("lineReview", { gameKey, action, id: row.id, source: row.source }); await load(true); }
        catch (error) { note.textContent = error.message; button.disabled = false; }
      });
      return button;
    };
    const changes = [];
    if (row.correction || row.keepOriginal) changes.push(change("Undo my change", "undo", "Put back the text this line had before your change"));
    if (row.translated && !row.keepOriginal) changes.push(change("Back to the original", "keepOriginal", "Leave only this line in the original language"));
    const place = make("p", { className: "line-review-place", textContent: row.file });
    place.setAttribute("data-no-i18n", "");
    return make("article", { className: "line-review-row" }, place, source, text, make("div", { className: "line-review-bar" }, save, ...changes, note));
  }
  async function load(stay) {
    const mine = ++request;
    status.textContent = "Loading lines…";
    try {
      const res = await rpc("lineReview", { gameKey, action: "list", filter: filter.value, query: search.value, offset, limit: SIZE });
      if (mine !== request || !dialog.isConnected) return;
      if (!res?.ok) throw new Error(res?.error || "Could not read the lines.");
      rows.replaceChildren(...res.rows.map(lineRow));
      if (stay !== true) rows.scrollTop = 0;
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
export async function watchJobs() {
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
export function linkLabels(root) {
  for (const row of root.querySelectorAll(".ci, .f, .fi")) {
    const label = row.querySelector("label:not([for])");
    const field = row.querySelector("input[id], select[id], textarea[id]");
    if (label && field && !label.contains(field)) label.htmlFor = field.id;
  }
  for (const field of root.querySelectorAll("input[placeholder], textarea[placeholder]")) {
    if (!field.labels?.length && !field.hasAttribute("aria-label")) field.setAttribute("aria-label", field.placeholder);
  }
}
