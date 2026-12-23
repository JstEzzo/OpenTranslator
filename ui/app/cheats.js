// Cheats screen and the variables of the open game.
import { $, S, attr, dirname, esc, log, num, qsa, rpc, saveCfg, showToast } from "./core.js";
import { t, tr } from "./texts.js";
import { refreshAppDataCard } from "./games.js";
import { alert, currentTab } from "./library.js";
import { linkLabels } from "./jobs.js";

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

/** Connects this part to the page; app.js calls it once, after the page exists. */
export function setupCheats() {
  setTimeout(initHotkeyUI, 500);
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
}
