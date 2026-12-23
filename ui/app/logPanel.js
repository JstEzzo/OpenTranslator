// Log screen: fetches new lines while the window is visible.
import { $, esc, refreshProviderHealth, rpc } from "./core.js";

export let lastLogId = 0;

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

/** Connects this part to the page; app.js calls it once, after the page exists. */
export function setupLogPanel() {
  setInterval(pollLogs, 500);
  // Polls skip hidden windows; catch up as soon as the window is shown again.
  document.addEventListener("visibilitychange", () => {
    if (typeof document !== "undefined" && document.hidden) return;
    pollLogs();
    refreshProviderHealth();
  });
}
