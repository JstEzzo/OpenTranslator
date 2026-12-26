// Compatibility screen.
import { $, attr, esc, rpc, showToast } from "./core.js";
import { tr } from "./texts.js";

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

export async function renderPerformance() {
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

/** Connects this part to the page; app.js calls it once, after the page exists. */
export function setupCompatibility() {
  $("compat-search")?.addEventListener("input", renderCompatibilityCards);
  $("compat-status")?.addEventListener("change", renderCompatibilityCards);
  $("btnRefreshMatrix")?.addEventListener("click", () => {
    renderPerformance();
    showToast("Compatibility profiles refreshed.", "info");
  });
}
