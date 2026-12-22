/**
 * translator.js — Orquestrador de Tradução e Integração de Provedores Externos
 *
 * Responsabilidades:
 * - Orquestrar traduções em lote e individuais através de múltiplos provedores (Google, Bing, Papago, DeepL, LLM)
 * - Preservar identificadores protegidos e tokens imutáveis durante a chamada a APIs externas
 * - Circuit Breaker global, failover automático e controle de concorrência com limite de requisições
 * - Sanitização de termos do glossário e integração com TranslationMemory
 *
 * Camada Arquitetural:
 * Domínio / Provedores de Tradução (Translation Domain & External Gateways)
 */

const GlobalCircuitBreaker = require("../core/providers/globalCircuitBreaker");
const ProviderGateway = require("../core/providers/providerGateway");
// G1/G2: TODA abertura de socket passa por aqui. O import é obrigatório: sem
// ele o runtime lança "ProviderHttp is not defined" em TODOS os providers e o
// translateBatch devolve Map vazio — falha silenciosa, sem erro visível.
const ProviderHttp = require("../core/providers/providerHttp");
const ProviderErrorClassifier = require("../core/providers/providerErrorClassifier");
const LogDeduplicator = require("../core/jobs/logDeduplicator");
const TextChunker = require("../core/quality/textChunker");
if (typeof global.log !== "function") global.log = (lvl, msg) => {};
const path = require("path");
const https = require("https");
const { spawn } = require("child_process");
if (!global.ROOT) global.ROOT = path.resolve(__dirname, '..', '..');
const { loadGlossary, loadCfg, saveNewGlobalTranslations } = require("../services/cache");
const { applyGlossaryTerms, normalizeEntries: normalizeGlossaryEntries } = require("./glossaryTerms");
const http = require("http");
const querystring = require("querystring");
const { AsyncLocalStorage } = require("async_hooks");

// Audit 2026-12-06: time and counts per service for the job that is running,
// so the job result says which service the translation waited on.
const providerStatsStore = new AsyncLocalStorage();

let bingToken = null,
  bingTokenExpiry = 0;

// ===== CAPTCHA Solver (abre Chrome para resolver manualmente) =====
var captchaCallbacks = new Map();
var captchaServerPort = 0;

function startCaptchaCallbackServer() {
  if (captchaServerPort > 0) return;
  const server = http.createServer((req, res) => {
    const url = new URL(req.url || "", "http://localhost:" + (captchaServerPort || 9099));
    if (url.pathname === "/captcha-solved") {
      const token = url.searchParams.get("token") || "default";
      const cb = captchaCallbacks.get(token);
      if (cb) {
        cb();
        captchaCallbacks.delete(token);
      }
      res.writeHead(200, { "Content-Type": "text/html" });
      res.end("CAPTCHA resolvido! Pode fechar esta aba.");
      server.close();
      captchaServerPort = 0;
    } else {
      res.writeHead(200, { "Content-Type": "text/html" });
      res.end("OpenTranslator CAPTCHA Solver - aguarde...");
    }
  });
  server.listen(0, "127.0.0.1", () => {
    captchaServerPort = server.address().port;
  });
  setTimeout(() => { if (captchaServerPort > 0) { captchaServerPort = 99999; } }, 300000);
}

function openCaptchaSolver(redirectUrl) {
  return new Promise((resolve) => {
    startCaptchaCallbackServer();
    const token = Date.now().toString();
    let resolved = false;
    const safeResolve = () => { if (!resolved) { resolved = true; resolve(); } };
    captchaCallbacks.set(token, safeResolve);
    const callbackUrl = `http://127.0.0.1:${captchaServerPort || 9099}/captcha-solved?token=${token}`;
    const baseRedirect = redirectUrl.split("continue=")[0].replace("?continue=", "?");
    const targetUrl = `${baseRedirect}continue=${encodeURIComponent(callbackUrl)}`;
    setTimeout(safeResolve, 15000);
    const chromePaths = [
      "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
      "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
      "chrome"
    ];
    for (const chromePath of chromePaths) {
      try {
        spawn(chromePath, ["--new-window", targetUrl], { stdio: "ignore" });
        global.log("info", "CAPTCHA: Chrome aberto. Auto-timeout 15s.");
        return;
      } catch (e) {
        continue;
      }
    }
    global.log("warn", "CAPTCHA: Chrome nao encontrado. Auto-timeout 15s.");
    safeResolve();
  });
}

// ===== Smart Switching =====
var engineBans = {};
const FALLBACK_ORDER = ["google", "papago", "mymemory", "bing", "yandex"];
const BAN_DURATION_MS = 15 * 1000; // 15 segundos adaptativo (NÃO 10 minutos)
var papagoExhausted = false;
var mymemoryExhausted = false;
var yandexExhausted = false;
var papagoLastReq = 0;
var mymemoryLastReq = 0;
var yandexLastReq = 0;
const PP_SEP = "\n[|]\n";
const PP_MAX_CHARS = 10000;
const YA_SEP = "\n[|]\n";
const YA_MAX_CHARS = 5000;
const MM_SEP = "\n[|]\n";
const MM_MAX_CHARS = 480;
const NAME_TOKEN_RE = /⟦([^⟧]+)⟧/g;

function getAvailableEngines(userEngine) {
  const now = Date.now();
  var active = [...FALLBACK_ORDER];
  if (userEngine && userEngine !== "auto" && FALLBACK_ORDER.includes(userEngine)) {
    active = [userEngine, ...FALLBACK_ORDER.filter((e) => e !== userEngine)];
  }
  return active.filter((eng) => !engineBans[eng] || engineBans[eng] <= now);
}

function triggerSmartSwitch(blockedEngine, userEngine) {
  engineBans[blockedEngine] = Date.now() + BAN_DURATION_MS;
  global.log("warn", `[SmartSwitch] Provedor [${blockedEngine}] em cooldown temporário (${Math.round(BAN_DURATION_MS / 1000)}s).`);
}

function checkRecoveryTimers(userEngine) {
  const now = Date.now();
  for (const eng of Object.keys(engineBans)) {
    if (engineBans[eng] <= now) {
      delete engineBans[eng];
    }
  }
}

function protectProperNames(text) {
  return text;
}

function restoreProperNames(text) {
  if (!text || typeof text !== "string") return text;
  return text.replace(NAME_TOKEN_RE, "$1").replace(/[⟦⟧]/g, "");
}

function fixTranslation(orig, tr) {
  if (!tr || typeof tr !== "string") return tr;
  let out = tr;
  // Audit 2026-12-06 (A-11): a missing space is restored only at a sentence
  // start (capital letter after . ! ?), never inside a token the source
  // already had (file names, versions, abbreviations) or a web address, and
  // never before a lowercase letter (index.html, e.g.).
  const source = typeof orig === "string" ? orig : "";
  out = out.replace(/(\S*?)([.!?]+)([A-Z\u00C0-\u00D6\u00D8-\u00DE])(\S*)/g, (whole, before, mark, capital, after) => {
    if (source.includes(before + mark + capital)) return whole;
    if (/^(?:[a-z][a-z0-9+.-]*:\/\/|www$|[\w-]+@)/i.test(before) || /\/\//.test(before)) return whole;
    return before + mark + " " + capital + after;
  });
  if (orig && typeof orig === "string") {
    if (orig.startsWith(" ") && !out.startsWith(" ")) out = " " + out;
    if (orig.endsWith(" ") && !out.endsWith(" ")) out = out + " ";
  }
  out = out.replace(/(\\dac)(\S)/g, "$1 $2");
  return out;
}

// Microsoft names Chinese by script, not by region.
function microsoftLang(code) {
  const [base, region] = String(code || "").toLowerCase().split(/[-_]/);
  if (base === "zh") return region === "tw" || region === "hk" || region === "hant" ? "zh-Hant" : "zh-Hans";
  return base;
}

function detectLang(text) {
  if (/[\u3040-\u30ff]/.test(text)) return "ja";
  if (/[\uac00-\ud7af]/.test(text)) return "ko";
  if (/[\u4e00-\u9fff]/.test(text)) return "zh-CN";
  return "en";
}

function getRandomUA() {
  const uas = [
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:123.0) Gecko/20100101 Firefox/123.0",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
  ];
  return uas[Math.floor(Math.random() * uas.length)];
}

function applyGlossaryPost(tr, glossary) {
  if (!tr || typeof tr !== "string" || !Array.isArray(glossary)) return tr;
  for (const g of glossary) {
    if (g && g.term && g.translation) {
      tr = tr.split(g.term).join(g.translation);
    }
  }
  return tr;
}

const USER_AGENTS = [
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:123.0) Gecko/20100101 Firefox/123.0",
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
];

async function limitConcurrency(concurrency, items, asyncFn) {
  const results = [];
  const executing = [];
  for (const item of items) {
    const p = Promise.resolve().then(() => asyncFn(item));
    results.push(p);
    if (concurrency <= items.length) {
      const e = p.then(() => executing.splice(executing.indexOf(e), 1));
      executing.push(e);
      if (executing.length >= concurrency) {
        await Promise.race(executing);
      }
    }
  }
  return Promise.all(results);
}

async function getBingToken() {
  if (bingToken && Date.now() < bingTokenExpiry) return bingToken;
  try {
    const html = await new Promise((res, rej) => {
      https
        .get(
          "https://www.bing.com/translator",
          {
            headers: {
              "User-Agent":
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
            },
          },
          (r) => {
            let d = "";
            r.setEncoding("utf8");
            r.on("data", (c) => (d += c));
            r.on("end", () => res(d));
          },
        )
        .on("error", rej);
    });
    const igMatch =
      html.match(/IG:"([^"]+)"/) ||
      html.match(/ig:"([^"]+)"/) ||
      html.match(/IG=([^&"]+)/);
    const iidMatch = html.match(/IID:"([^"]+)"/) || html.match(/iid:"([^"]+)"/);
    if (igMatch && iidMatch) {
      bingToken = { IG: igMatch[1], IID: iidMatch[1] };
      bingTokenExpiry = Date.now() + 300000;
      return bingToken;
    }
    bingToken = { IG: "", IID: "translator" };
    bingTokenExpiry = Date.now() + 60000;
    return bingToken;
  } catch (e) {
    bingToken = { IG: "", IID: "translator" };
    bingTokenExpiry = Date.now() + 60000;
    return bingToken;
  }
}

async function translateBingSingle(text, sl, tl) {
  if (!text || !text.trim()) return text;
  if (Buffer.byteLength(text, "utf8") <= 5000) return translateBingSingleRaw(text, sl, tl);
  const chunks = [];
  for (let i = 0; i < text.length; i += 4500) chunks.push(text.slice(i, i + 4500));
  const parts = await Promise.all(chunks.map((ch, idx) => translateBingSingleRaw(ch, sl, tl)));
  return parts.join("");
}

function bingRejected(detail) {
  return Object.assign(new Error(`Bing recusou o pedido (${detail}); o serviço gratuito não aceitou a requisição. `
    + "Para usar o Bing, informe uma chave do Microsoft Translator nas configurações."),
    { code: "PROVIDER_REQUEST_REJECTED", provider: "bing" });
}

// Audit 2026-12-13: the free Bing page reads "<...>" as markup. A dialogue
// line with a name box (\N<name>) followed by codes came back whole in the
// source language. Angle brackets travel as 【】 and are put back; an answer
// that loses one of them is treated as unchanged.
// Audit 2026-12-14: a standalone voiced sound mark (U+309B "゛", U+309C "゜")
// after a kana that has no voiced form ("あ゛", "ん゛") only says the sound is
// shouted. Bing answered those texts with "\uFFFD" (1,166 pending lines in one
// game). Services get the plain letter: "か゛" becomes "が", "あ゛" becomes "あ".
// Only the text sent changes; memory keys and the checks keep the original.
function plainVoicedMarks(text) {
  if (typeof text !== "string" || !/[\u309b\u309c]/.test(text)) return text;
  return text.replace(/([\s\S]?)([\u309b\u309c])/g, (all, letter, mark) => {
    if (!letter) return "";
    const joined = (letter + (mark === "\u309b" ? "\u3099" : "\u309a")).normalize("NFC");
    return joined.length === 1 ? joined : letter;
  });
}

function bingAngleOut(text) {
  return /[<>]/.test(text) && !/[\u3010\u3011]/.test(text) ? text.replace(/</g, "\u3010").replace(/>/g, "\u3011") : null;
}
function bingAngleBack(source, swapped, answer) {
  const count = (value, ch) => value.split(ch).length - 1;
  if (count(answer, "\u3010") !== count(swapped, "\u3010") || count(answer, "\u3011") !== count(swapped, "\u3011")) return source;
  return answer.replace(/\u3010\s*/g, "<").replace(/\s*\u3011/g, ">");
}

async function translateBingSingleRaw(text, sl, tl) {
  if (!text || text.trim().length < 2) return text;
  const swapped = bingAngleOut(text);
  if (swapped !== null) {
    const answer = await translateBingSingleRaw(swapped, sl, tl);
    return typeof answer === "string" && answer !== swapped ? bingAngleBack(text, swapped, answer) : text;
  }
  try {
    const token = await getBingToken();
    const url = "https://www.bing.com/ttranslatev3?isVertical=1";
    const body = new URLSearchParams();
    body.append("fromLang", sl === "auto" ? "auto-detect" : sl);
    body.append("toLang", tl);
    body.append("text", text);
    if (token.IG) body.append("IG", token.IG);
    if (token.IID) body.append("IID", token.IID);
    // G1/G2 ponto 4/10 — Bing. Só o transporte muda: o POST vai pelo
    // ProviderHttp, que passa pelo ProviderGateway.executeRequest. O
    // classificação de status abaixo (P-008) foi reaplicada no corpo.
    const raw = await ProviderHttp.post({
      url,
      providerKey: "bing",
      body: body.toString(),
      timeoutMs: 12000,
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
      },
    }).then((r) => {
      if (r.status === 429 || r.status === 302 || r.status === 411) {
        const classified = ProviderErrorClassifier.classify(
          { statusCode: r.status, message: `HTTP ${r.status}` },
          { statusCode: r.status, headers: r.headers, body: r.body },
        );
        const cooldown = classified.type === "RATE_LIMITED"
          ? classified.retryAfterMs
          : BAN_DURATION_MS;
        engineBans["bing"] = Date.now() + (
          classified.type === "RATE_LIMITED" ? classified.retryAfterMs : BAN_DURATION_MS
        );
        global.log("warn",
          `[translator] Bing HTTP ${r.status} classificado como ${classified.type}. `
          + `Cooldown de ${Math.round(cooldown / 1000)}s. `
          + (classified.type === "RATE_LIMITED"
            ? "Rate limit temporário — NÃO é banimento permanente."
            : classified.message));
        throw new Error(`HTTP ${r.status}`);
      }
      if (r.status === 401 || r.status === 403) throw bingRejected(`HTTP ${r.status}`);
      if (r.status !== 200) {
        throw new Error(`HTTP ${r.status}`);
      }
      return r.body;
    });
    const j = JSON.parse(raw);
    // Audit 2026-12-06: Bing answers a request it will not serve with HTTP
    // 200 and {"statusCode":400}. That is not an unchanged translation.
    if (j && !Array.isArray(j) && Number(j.statusCode) >= 400) throw bingRejected(`statusCode ${j.statusCode}`);
    if (Array.isArray(j) && j[0] && j[0].translations && j[0].translations[0]) {
      const tr = j[0].translations[0].text;
      return typeof tr === "string" ? tr : (tr && typeof tr.toString === "function" ? tr.toString() : text);
    }
    if (j.errcode) throw new Error(`Bing errcode: ${j.errcode}`);
    if (typeof j === "string") return j;
    return text;
  } catch (e) {
    if (e.code === "PROVIDER_REQUEST_REJECTED") throw e;
    // P-008 — o `catch` NÃO pode banir o Bing por 10 minutos. JSON malformado
    // e erro de socket caem aqui: banir o provedor por 10min por um erro de
    // parsing é untrue. Um status já CLASSIFICADO acima (429/302/411) tem o
    // próprio cooldown; o resto usa o switch adaptativo de 15s.
    global.log("warn", `[Bing] Erro traduzindo "${text.substring(0, 40)}...": ${e.message}`);
    if (!/^HTTP (429|302|411)$/.test(e.message)) {
      triggerSmartSwitch("bing");
    }
    return text;
  }
}

// Bing batch: one request per unique text, a few at a time. Texts with
// protected codes are sent with their placeholders, like Google and Papago.
// An unchanged answer is not a translation; a block stops the batch and leaves
// the rest pending.
// A refusal is remembered for a while, so later batches do not ask again.
const BING_REFUSAL_MS = 30 * 60 * 1000;
let bingRefusal = null;

// Audit 2026-12-06: the free Bing web page refuses the app's requests (HTTP
// 401). With a Microsoft Translator key (Azure AI Translator; its free tier
// gives 2 million characters a month) Bing uses the official API, which
// takes up to 100 texts per request.
const MICROSOFT_TRANSLATOR_URL = "https://api.cognitive.microsofttranslator.com/translate";
const escapeHtml = text => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const unescapeHtml = text => text.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, "\"").replace(/&#39;/g, "'").replace(/&amp;/g, "&");

// Protection markers are wrapped so the service leaves them as they are.
function toMicrosoftHtml(text) {
  return escapeHtml(text).replace(CodeProtector.markerRegex("g"), marker => `<span class="notranslate">${marker}</span>`);
}
function fromMicrosoftHtml(text) {
  return unescapeHtml(String(text).replace(/<span class="notranslate">([\s\S]*?)<\/span>/g, "$1"));
}

function microsoftBatches(unique, maxItems = 100, maxCharacters = 40000) {
  const batches = [];
  let batch = [], characters = 0;
  for (const entry of unique) {
    const length = toMicrosoftHtml(entry[0]).length;
    if (batch.length && (batch.length >= maxItems || characters + length > maxCharacters)) { batches.push(batch); batch = []; characters = 0; }
    batch.push(entry); characters += length;
  }
  if (batch.length) batches.push(batch);
  return batches;
}

async function translateMicrosoftOfficial(unique, sl, tl, cfg, onBatchTranslated) {
  const results = new Map();
  results.unchangedIds = [];
  results.attemptedIds = [];
  const query = new URLSearchParams({ "api-version": "3.0", to: tl, textType: "html" });
  if (sl && sl !== "auto") query.set("from", microsoftLang(sl));
  const headers = { "Content-Type": "application/json", "Ocp-Apim-Subscription-Key": String(cfg.bingApiKey).trim() };
  if (String(cfg.bingRegion || "").trim()) headers["Ocp-Apim-Subscription-Region"] = String(cfg.bingRegion).trim();
  for (const batch of microsoftBatches(unique)) {
    if (require("../core/jobs/jobCancellation").isCancelled()) {
      throw Object.assign(new Error("Translation cancelled during shutdown"), { code: "TRANSLATION_CANCELLED" });
    }
    results.attemptedIds.push(...batch.flatMap(([, related]) => related.map(row => row.id)));
    const response = await ProviderHttp.post({
      url: `${MICROSOFT_TRANSLATOR_URL}?${query}`, providerKey: "bing", timeoutMs: 30000, headers,
      body: JSON.stringify(batch.map(([clean]) => ({ Text: toMicrosoftHtml(plainVoicedMarks(clean)) }))),
    });
    if (response.status === 401 || response.status === 403) {
      throw Object.assign(new Error(`Microsoft Translator recusou a chave (HTTP ${response.status}). Confira a chave e a região nas configurações.`),
        { code: "AUTH_ERROR", statusCode: response.status });
    }
    if (response.status === 429) {
      const retry = Number(response.headers && response.headers["retry-after"]) || 60;
      results.rateLimited = true;
      results.rateLimitError = "Microsoft Translator: limite de uso atingido (HTTP 429)";
      results.cooldownUntil = new Date(Date.now() + retry * 1000).toISOString();
      return results;
    }
    if (response.status !== 200) throw new Error(`Microsoft Translator HTTP ${response.status}`);
    const answers = JSON.parse(response.body);
    if (!Array.isArray(answers) || answers.length !== batch.length) throw new Error("Microsoft Translator returned a missing or extra batch item");
    const saved = [];
    batch.forEach(([clean, related], index) => {
      const text = answers[index] && answers[index].translations && answers[index].translations[0] && answers[index].translations[0].text;
      if (typeof text !== "string" || !text.trim()) return;
      const translated = fromMicrosoftHtml(text);
      if (translated.trim() === clean.trim()) { results.unchangedIds.push(...related.map(row => row.id)); return; }
      for (const row of related) results.set(row.id, translated);
      saved.push([clean, translated]);
    });
    if (saved.length) onBatchTranslated?.(saved);
  }
  return results;
}

// Audit 2026-12-10: without a key, Bing goes through the free endpoint that
// Microsoft Edge's built-in translator uses. It takes a JSON list of texts and
// answers a list of the same length. Measured on 2026-12-10 with synthetic
// Japanese: 500 texts in one request in 2.8 s, and 8,000 texts in 40 requests
// back to back in 38.6 s (207 texts/s) with no block. It translates ja→pt
// directly. It ignores textType=html (it translated the span tag itself), so
// protection markers go as they are; they come back intact.
// Requests are spaced by the ProviderGateway (bingMinIntervalMs). A 429 is a
// pause (Retry-After, else 60 s), never a reason to try another address.
const MICROSOFT_EDGE_URL = "https://edge.microsoft.com/translate/translatetext";
const MICROSOFT_EDGE_BATCH = { maxItems: 200, maxCharacters: 20000 };

function microsoftEdgeBatches(unique, limits = MICROSOFT_EDGE_BATCH) {
  const batches = [];
  let batch = [], characters = 0;
  for (const entry of unique) {
    const length = entry[0].length;
    if (batch.length && (batch.length >= limits.maxItems || characters + length > limits.maxCharacters)) { batches.push(batch); batch = []; characters = 0; }
    batch.push(entry); characters += length;
  }
  if (batch.length) batches.push(batch);
  return batches;
}

async function translateMicrosoftEdge(unique, sl, tl, onBatchTranslated) {
  const results = new Map();
  results.unchangedIds = [];
  results.attemptedIds = [];
  const query = new URLSearchParams({ to: tl, isEnterpriseClient: "false" });
  if (sl && sl !== "auto") query.set("from", microsoftLang(sl));
  // Audit 2026-12-14: an answer with "\uFFFD" depends on the other texts of
  // the request (175 of 1,194 in a batch; none when the same texts went again).
  // Those texts get one more request of their own before another service.
  const queue = microsoftEdgeBatches(unique);
  const resent = new Set();
  for (let next = 0; next < queue.length; next++) {
    const batch = queue[next];
    if (require("../core/jobs/jobCancellation").isCancelled()) {
      throw Object.assign(new Error("Translation cancelled during shutdown"), { code: "TRANSLATION_CANCELLED" });
    }
    if (!batch.resend) results.attemptedIds.push(...batch.flatMap(([, related]) => related.map(row => row.id)));
    const response = await ProviderHttp.post({
      url: `${MICROSOFT_EDGE_URL}?${query}`, providerKey: "bing",
      // A full batch takes about 3 s; a slow answer gets more time per text.
      timeoutMs: 15000 + batch.length * 100,
      // It answers HTTP 400 "Client Browser Version not supported" to a request
      // with no User-Agent; the app's own name is accepted (no browser posing).
      headers: { "Content-Type": "application/json", "User-Agent": "OpenTranslator" },
      body: JSON.stringify(batch.map(([clean]) => { const sent = plainVoicedMarks(clean); return bingAngleOut(sent) ?? sent; })),
    });
    if (response.status === 429) {
      const retry = Number(response.headers && response.headers["retry-after"]) || 60;
      engineBans["bing"] = Date.now() + retry * 1000;
      results.rateLimited = true;
      results.rateLimitError = "Microsoft (Edge): limite de uso atingido (HTTP 429)";
      results.cooldownUntil = new Date(engineBans["bing"]).toISOString();
      return results;
    }
    // 400 is the request's form, the same for every batch: one refusal drops
    // Bing for the job instead of 85 failed requests.
    if (response.status === 400 || response.status === 401 || response.status === 403) {
      throw bingRejected(`HTTP ${response.status}${response.body ? ": " + String(response.body).slice(0, 80) : ""}`);
    }
    if (response.status !== 200) throw new Error(`Microsoft (Edge) HTTP ${response.status}`);
    const answers = JSON.parse(response.body);
    if (answers && !Array.isArray(answers) && Number(answers.statusCode) >= 400) throw bingRejected(`statusCode ${answers.statusCode}`);
    if (!Array.isArray(answers) || answers.length !== batch.length) throw new Error("Microsoft (Edge) returned a missing or extra batch item");
    const saved = [], again = [];
    batch.forEach(([clean, related], index) => {
      let text = answers[index] && answers[index].translations && answers[index].translations[0] && answers[index].translations[0].text;
      if (typeof text !== "string" || !text.trim()) return;
      if (text.includes("\uFFFD") && !clean.includes("\uFFFD") && !resent.has(clean)) { resent.add(clean); again.push([clean, related]); return; }
      const sent = plainVoicedMarks(clean);
      const swapped = bingAngleOut(sent);
      if (swapped !== null) text = bingAngleBack(sent, swapped, text);
      if (text.trim() === clean.trim() || text.trim() === sent.trim()) { results.unchangedIds.push(...related.map(row => row.id)); return; }
      for (const row of related) results.set(row.id, text);
      saved.push([clean, text]);
    });
    if (saved.length) onBatchTranslated?.(saved);
    if (again.length) queue.push(Object.assign(again, { resend: true }));
  }
  return results;
}

async function translateBingUnique(unique, texts, sl, tl, onBatchTranslated, options = {}) {
  const cfg = loadCfg();
  if (cfg && String(cfg.bingApiKey || "").trim()) return translateMicrosoftOfficial(unique, sl, tl, cfg, onBatchTranslated);
  if (!options.scrapeBing) {
    if (bingRefusal && bingRefusal.until > Date.now()) throw bingRefusal.error;
    if (engineBans["bing"] && engineBans["bing"] > Date.now()) {
      const paused = new Map();
      Object.assign(paused, { unchangedIds: [], attemptedIds: [], rateLimited: true,
        rateLimitError: "Microsoft (Edge) em pausa", cooldownUntil: new Date(engineBans["bing"]).toISOString() });
      return paused;
    }
    try {
      return await translateMicrosoftEdge(unique, sl, tl, onBatchTranslated);
    } catch (error) {
      if (error.code === "PROVIDER_REQUEST_REJECTED") bingRefusal = { error, until: Date.now() + BING_REFUSAL_MS };
      throw error;
    }
  }
  if (bingRefusal && bingRefusal.until > Date.now()) throw bingRefusal.error;
  const results = new Map();
  results.unchangedIds = [];
  const breaker = GlobalCircuitBreaker.getInstance();
  const blocked = () => (engineBans["bing"] && engineBans["bing"] > Date.now()) ||
    !breaker.canExecute("bing", { reserveProbe: false }).allowed;
  if (!options.rotationPart) global.log("info", `Traduzindo ${unique.length} textos únicos usando Bing...`);
  let completed = 0;
  await limitConcurrency(3, unique, async ([clean, related]) => {
    if (results.rateLimited) return;
    if (require("../core/jobs/jobCancellation").isCancelled()) { results.cancelled = true; return; }
    if (blocked()) { results.rateLimited = true; return; }
    if (results.requestRejected) return;
    let translated;
    try {
      translated = await translateBingSingle(clean, sl, tl);
    } catch (error) {
      if (error.code !== "PROVIDER_REQUEST_REJECTED") throw error;
      results.requestRejected = error;
      return;
    }
    if (blocked()) { results.rateLimited = true; return; }
    if (typeof translated !== "string" || !translated.trim()) return;
    if (translated.trim() === clean.trim()) { results.unchangedIds.push(...related.map(row => row.id)); return; }
    for (const row of related) results.set(row.id, translated);
    onBatchTranslated?.([[clean, translated]]);
    completed++;
    if (!options.rotationPart && (completed % 20 === 0 || completed === unique.length)) {
      global.log("info", `Progresso Bing: ${completed}/${unique.length} (${((completed / unique.length) * 100).toFixed(1)}%)`);
    }
  });
  if (results.cancelled) throw Object.assign(new Error("Translation cancelled during shutdown"), { code: "TRANSLATION_CANCELLED" });
  // Every request would be refused the same way: say so instead of reporting
  // the texts as unchanged.
  if (results.requestRejected) {
    bingRefusal = { error: results.requestRejected, until: Date.now() + BING_REFUSAL_MS };
    throw results.requestRejected;
  }
  if (results.rateLimited) {
    results.rateLimitError = "Bing bloqueou as requisições";
    results.cooldownUntil = engineBans["bing"] ? new Date(engineBans["bing"]).toISOString() : undefined;
  }
  return results;
}

// "multi": Google, Bing and Papago take turns; see providerRotation.js.
// Audit 2026-12-06: an answer that fails the quality checks is not a
// translation. It is removed before the rotation counts it, so the next
// service tries the text instead of it being rejected after the job.
function dropRejectedAnswers(outcome, rows, tl, provider, tally, lostMarkerIds = null) {
  if (!(outcome instanceof Map)) return outcome;
  const protector = new CodeProtector();
  const byId = new Map(rows.map(row => [row.id, row]));
  for (const [id, value] of [...outcome]) {
    const row = byId.get(id);
    if (!row || typeof value !== "string") continue;
    const source = row.clean || row.original || "";
    const restored = protector.restore(value, row.tokens);
    const corrected = TranslationQuality.normalize(source, restored.restoredText, tl);
    const issues = restored.valid ? TranslationQuality.inspect(source, corrected, tl).issues : ["MISSING_PROTECTED_TOKEN"];
    // Audit 2026-12-14: an answer still in the source script passed here and
    // was refused only by the coverage audit at the end, when no service was
    // left to try (1,011 lines in one game). It is refused here now, so the
    // next service or the try between the markers gets it.
    if (!issues.length && !require("../core/quality/scriptDetector").isTranslated(source, corrected, { targetLang: tl }).covered) {
      issues.push("STILL_SOURCE_SCRIPT");
    }
    if (!issues.length) continue;
    outcome.delete(id);
    // Audit 2026-12-14: in a batch of texts that are mostly markers (one
    // colour code per letter) Bing mangles the markers into "\u27df" and
    // "\uFFFD"; those texts also get the try with only the words between them.
    if (lostMarkerIds && (issues.includes("MISSING_PROTECTED_TOKEN")
      || ((issues.includes("INVALID_OUTPUT_CHARACTER") || issues.includes("STILL_SOURCE_SCRIPT")) && row.tokens && row.tokens.length))) lostMarkerIds.push(id);
    const entry = tallyFor(tally, provider);
    entry.rejected++;
    for (const issue of issues) entry.issues.set(issue, (entry.issues.get(issue) || 0) + 1);
  }
  // Audit 2026-12-06: what a service did not translate is counted too, so the
  // log says why texts moved on instead of hiding it behind the progress line.
  const entry = tallyFor(tally, provider);
  entry.sent += rows.length;
  entry.unchanged += (outcome.unchangedIds || []).length;
  for (const { error, count } of outcome.providerErrors || []) entry.errors.set(error, (entry.errors.get(error) || 0) + count);
  return outcome;
}

function tallyFor(tally, provider) {
  if (!tally.has(provider)) tally.set(provider, { sent: 0, rejected: 0, unchanged: 0, calls: 0, ms: 0, issues: new Map(), errors: new Map() });
  return tally.get(provider);
}

function seconds(ms) {
  return ms >= 10000 ? `${Math.round(ms / 1000)} s` : `${(ms / 1000).toFixed(1)} s`;
}

function logRejectedAnswers(tally, wallMs) {
  if (!tally.size || !global.log) return;
  const names = { google: "Google", google_parts: "Google (só o texto entre os códigos)", bing_parts: "Bing (só o texto entre os códigos)", bing: "Bing", papago: "Papago" };
  const list = map => [...map].map(([key, n]) => `${key} ${n}`).join(", ");
  const parts = [...tally].map(([provider, entry]) => {
    const notes = [`${entry.sent} enviados em ${entry.calls} pedidos (${seconds(entry.ms)} respondendo)`];
    if (entry.rejected) notes.push(`${entry.rejected} recusados pela checagem de qualidade (${list(entry.issues)})`);
    if (entry.unchanged) notes.push(`${entry.unchanged} voltaram iguais ao original`);
    if (entry.errors.size) notes.push(`erros: ${list(entry.errors)}`);
    return `${names[provider] || provider}: ${notes.join("; ")}`;
  });
  const anything = [...tally.values()].some(entry => entry.rejected || entry.unchanged || entry.errors.size);
  global.log(anything ? "warn" : "info",
    `[Revezamento] Resumo por serviço (o que um serviço não traduziu foi para outro): ${parts.join(" | ")}. Tempo total do revezamento: ${seconds(wallMs || 0)}.`);
}

function recordProviderStats(tally, wallMs) {
  const stats = providerStatsStore.getStore();
  if (!stats) return;
  stats.rotationMs = (stats.rotationMs || 0) + wallMs;
  stats.providers = stats.providers || {};
  for (const [provider, entry] of tally) {
    const total = stats.providers[provider] || (stats.providers[provider] = { sent: 0, calls: 0, ms: 0, rejected: 0, unchanged: 0, errors: {} });
    for (const key of ["sent", "calls", "ms", "rejected", "unchanged"]) total[key] += entry[key];
    for (const [error, count] of entry.errors) total.errors[error] = (total.errors[error] || 0) + count;
  }
}

// Audit 2026-12-06: Papago rewrites protection markers (⟦OT_COLOR_1⟧ came
// back as "OTOT_COLOR_1"), so every answer for a text with game codes was
// rejected. Papago gets only the text between the markers; the markers are
// put back in place afterwards and the usual checks still run on the result.
async function translatePapagoAroundMarkers(texts, sl, tl, glossary, onBatchTranslated, options = {}) {
  return translateAroundMarkers(texts, sl, tl, "papago", glossary, onBatchTranslated, options);
}

// Audit 2026-12-06: Google also drops markers now and then (48 of 205 texts
// in a real job); those texts then went to Papago at ~6 s each. The same
// split keeps them on Google.
async function translateAroundMarkers(texts, sl, tl, engine, glossary, onBatchTranslated, options = {}) {
  const marker = new RegExp("(" + CodeProtector.MARKER_SOURCE + ")", "u");
  const plain = [], partRows = [], split = [];
  for (const row of texts) {
    const text = row.tokens && row.tokens.length && typeof row.protectedText === "string" ? row.protectedText : null;
    if (!text || !marker.test(text)) { plain.push(row); continue; }
    const pieces = text.split(marker);
    const parts = [];
    pieces.forEach((piece, index) => {
      if (index % 2 === 1 || !/\p{L}/u.test(piece)) return;
      const part = { id: `${row.id}\u0000papago-part-${index}`, clean: piece.trim(), index,
        leading: piece.slice(0, piece.length - piece.trimStart().length),
        trailing: piece.slice(piece.trimEnd().length) };
      parts.push(part);
      partRows.push(part);
    });
    if (parts.length) split.push({ row, pieces, parts });
    else plain.push(row);
  }
  if (!split.length) {
    return translateBatchUnchecked(texts, sl, tl, engine, glossary, onBatchTranslated, { ...options, papagoAroundMarkers: true });
  }
  // Pieces are not game texts: only whole texts are reported for the caches.
  const plainSources = new Set(plain.map(row => (row.tokens && row.tokens.length && row.protectedText) || row.clean || row.original));
  const report = typeof onBatchTranslated === "function"
    ? chunk => { const kept = chunk.filter(item => !Array.isArray(item) || plainSources.has(item[0])); if (kept.length) onBatchTranslated(kept); }
    : onBatchTranslated;
  const inner = await translateBatchUnchecked(plain.concat(partRows), sl, tl, engine, glossary, report,
    { ...options, papagoAroundMarkers: true });
  const unchanged = new Set(inner.unchangedIds || []);
  const results = new Map();
  // Audit 2026-12-10: whole texts rebuilt from their pieces were reported to
  // the caches only at the end of the job, so stopping eureca2 midway lost
  // ~5,000 translated texts with game codes. They are reported per batch now,
  // in their protected form, like every other answer.
  const rebuiltReport = [];
  let incompleteSplits = 0;
  for (const key of ["rateLimited", "rateLimitError", "cooldownUntil", "providerErrors"]) if (inner[key] !== undefined) results[key] = inner[key];
  for (const row of plain) if (inner.has(row.id)) results.set(row.id, inner.get(row.id));
  results.unchangedIds = plain.filter(row => unchanged.has(row.id)).map(row => row.id);
  results.attemptedIds = (inner.attemptedIds || []).filter(id => !String(id).includes("\u0000papago-part-"));
  for (const { row, pieces, parts } of split) {
    const values = parts.map(part => inner.has(part.id) ? inner.get(part.id) : (unchanged.has(part.id) ? part.clean : undefined));
    if (parts.some(part => inner.has(part.id) || unchanged.has(part.id))) results.attemptedIds.push(row.id);
    if (values.some(value => typeof value !== "string" || !value.trim())) {
      // One piece between codes came back empty or failed: the text stays
      // untranslated, and the summary says so.
      incompleteSplits++;
      continue;
    }
    if (parts.every(part => !inner.has(part.id))) { results.unchangedIds.push(row.id); continue; }
    const rebuilt = [...pieces];
    parts.forEach((part, i) => {
      // A short piece ("幽霊" between colour codes) comes back as a sentence
      // ("Fantasma."): the full stop was not in the game text.
      let value = values[i].trim();
      if (/[^.。．]$/u.test(part.clean) && /[^.]\.$/u.test(value)) value = value.slice(0, -1);
      rebuilt[part.index] = part.leading + value + part.trailing;
    });
    results.set(row.id, rebuilt.join(""));
    rebuiltReport.push([row.protectedText, rebuilt.join("")]);
  }
  if (rebuiltReport.length && typeof onBatchTranslated === "function") onBatchTranslated(rebuiltReport);
  if (incompleteSplits) {
    results.providerErrors = [...(results.providerErrors || []), { error: "PART_BETWEEN_CODES_NOT_TRANSLATED", count: incompleteSplits }];
  }
  results.pendingTranslations = texts.filter(row => !results.has(row.id)).map(row => ({
    id: row.id, reason: results.rateLimited ? "PROVIDER_UNAVAILABLE" : "NO_VALID_PROVIDER_RESPONSE" }));
  return results;
}

async function translateRotatingBatch(texts, sl, tl, glossary, onBatchTranslated, options = {}) {
  const tally = new Map();
  const started = Date.now();
  try {
    return await translateRotatingChecked(texts, sl, tl, glossary, onBatchTranslated, options, tally);
  } finally {
    const wallMs = Date.now() - started;
    logRejectedAnswers(tally, wallMs);
    recordProviderStats(tally, wallMs);
  }
}

// Texts whose markers Google lost get one more Google try with only the
// words between the markers; answers that still fail the checks move on.
async function retryAroundMarkers(provider, outcome, rows, sl, tl, glossary, onBatchTranslated, options, tally) {
  const entry = tallyFor(tally, provider + "_parts");
  const started = Date.now();
  entry.calls++;
  let retry;
  try {
    retry = await translateAroundMarkers(rows, sl, tl, provider, glossary, onBatchTranslated,
      { ...options, allowProviderFallback: false, rotationPart: true });
  } catch (error) {
    entry.errors.set(error.code || "ERROR", (entry.errors.get(error.code || "ERROR") || 0) + rows.length);
    return outcome;
  } finally {
    entry.ms += Date.now() - started;
  }
  const checked = dropRejectedAnswers(retry, rows, tl, provider + "_parts", tally);
  if (checked instanceof Map) for (const [id, value] of checked) outcome.set(id, value);
  if (checked && checked.rateLimited) {
    outcome.rateLimited = true;
    if (checked.cooldownUntil) outcome.cooldownUntil = checked.cooldownUntil;
  }
  return outcome;
}

// Audit 2026-12-14: DeepL joins the rotation when a key is configured.
function rotationProvidersFor(cfg) {
  const list = ["google", "bing", "papago"];
  if (cfg && String(cfg.deeplApiKey || "").trim()) list.splice(1, 0, "deepl");
  return list;
}

async function translateRotatingChecked(texts, sl, tl, glossary, onBatchTranslated, options, tally) {
  return require("./providerRotation").translateRotating(texts,
    (rows, provider) => {
      const entry = tallyFor(tally, provider);
      const callStarted = Date.now();
      entry.calls++;
      return translateBatchUnchecked(rows, sl, tl, provider, glossary, onBatchTranslated,
        { ...options, allowProviderFallback: false, rotationPart: true })
        .finally(() => { entry.ms += Date.now() - callStarted; })
        .then(outcome => {
          const lostMarkerIds = [];
          const checked = dropRejectedAnswers(outcome, rows, tl, provider, tally, lostMarkerIds);
          if ((provider !== "google" && provider !== "bing") || !lostMarkerIds.length || !(checked instanceof Map) || checked.rateLimited) return checked;
          return retryAroundMarkers(provider, checked, rows.filter(row => lostMarkerIds.includes(row.id)),
            sl, tl, glossary, onBatchTranslated, options, tally);
        });
    },
    {
      providers: options.rotationProviders || rotationProvidersFor(loadCfg()),
      maxWaitMs: options.rotationMaxWaitMs,
      tailBudgetMs: options.rotationTailBudgetMs,
      triedBefore: options.rotationTriedBefore,
      echoesBefore: options.rotationEchoesBefore,
      breaker: GlobalCircuitBreaker.getInstance(),
      isCancelled: () => require("../core/jobs/jobCancellation").isCancelled(),
      log: (level, message) => global.log && global.log(level, message),
    });
}

// Audit 2026-12-06 (A-12): current Anthropic default. On this model sampling
// parameters (temperature) are rejected with HTTP 400 and the reply may start
// with a thinking block, so the request and the reply parsing follow it.
const DEFAULT_ANTHROPIC_MODEL = "claude-opus-5-5";

// A missing key is reported before any request, instead of sending an empty
// key and silently keeping the source text.
function llmConfigProblem(config) {
  const provider = (config && config.llmProvider) || "openai";
  const known = ["openai", "deepseek", "local", "anthropic", "claude"];
  if (!known.includes(provider)) {
    return `Provedor LLM desconhecido: "${provider}". Use openai, deepseek, local ou anthropic.`;
  }
  if (provider !== "local" && !String((config && config.llmApiKey) || "").trim()) {
    const label = provider === "claude" ? "anthropic" : provider;
    return `LLM (${label}) sem chave de API. Informe a chave em Configurações > LLM (llmApiKey) antes de traduzir.`;
  }
  return null;
}

function llmConfigError(message) {
  const err = new Error(message);
  err.code = "PROVIDER_NOT_CONFIGURED";
  return err;
}

async function translateLlm(text, sl, tl, config) {
  const problem = llmConfigProblem(config);
  if (problem) throw llmConfigError(problem);
  const provider = config.llmProvider || "openai";
  const apiKey = config.llmApiKey || "";
  const model =
    config.llmModel ||
    (provider === "openai"
      ? "gpt-4o-mini"
      : provider === "deepseek"
        ? "deepseek-chat"
        : DEFAULT_ANTHROPIC_MODEL);
  let baseUrl = config.llmBaseUrl || "";
  const promptSystem =
    config.llmPrompt ||
    `Você é um tradutor de jogos profissional. Traduza o texto fornecido pelo usuário de ${sl} para ${tl}.
Regras estritas:
1. Retorne APENAS a tradução direta do texto. Não adicione notas, explicações ou aspas extras.
2. Preserve integralmente todas as tags de sistema, comandos de escape e códigos de controle (como \\V[n], \\C[n], \\N[n], %1, %2, etc.). Nunca os traduza nem altere seu espaçamento.
3. Adapte a linguagem ao contexto de jogos eletrônicos, mantendo-a natural e fluida no idioma destino.`;

  if (
    provider === "openai" ||
    provider === "deepseek" ||
    provider === "local"
  ) {
    if (!baseUrl) {
      if (provider === "openai") baseUrl = "https://api.openai.com/v1";
      else if (provider === "deepseek") baseUrl = "https://api.deepseek.com/v1";
      else baseUrl = "http://localhost:11434/v1";
    }

    const url = baseUrl.replace(/\/$/, "") + "/chat/completions";
    const headers = {
      "Content-Type": "application/json",
    };
    if (apiKey && provider !== "local") {
      headers["Authorization"] = `Bearer ${apiKey}`;
    }

    const body = JSON.stringify({
      model: model,
      messages: [
        { role: "system", content: promptSystem },
        { role: "user", content: text },
      ],
      temperature: 0.3,
    });

    try {
      // G1/G2 ponto 1/10 — LLM (OpenAI-compatível). `fetchGuarded` devolve
      // {status, headers, body} e passa pelo ProviderGateway.executeRequest.
      const response = await ProviderHttp.fetchGuarded({
        url,
        providerKey: `llm:${provider}`,
        timeoutMs: 15000,
        init: { method: "POST", headers: headers, body: body },
      });
      if (response.status < 200 || response.status >= 300) {
        throw new Error(`HTTP ${response.status}: ${response.body}`);
      }
      const data = JSON.parse(response.body);
      const tr = data.choices?.[0]?.message?.content;
      if (tr) return tr.trim();
    } catch (e) {
      global.log("error", `Falha na tradução via LLM (${provider}): ` + e.message);
    }
  } else if (provider === "anthropic" || provider === "claude") {
    const url = "https://api.anthropic.com/v1/messages";
    const headers = {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
    };

    const request = {
      model: model,
      max_tokens: 4096,
      system: promptSystem,
      messages: [{ role: "user", content: text }],
    };
    // Short translations need little reasoning; effort is only sent to the
    // default model, since older models configured by hand may reject it.
    if (model === DEFAULT_ANTHROPIC_MODEL) request.output_config = { effort: "low" };
    const body = JSON.stringify(request);

    try {
      // G1/G2 ponto 2/10 — Anthropic/Claude. Endpoint e headers preservados;
      // só o transporte passa pelo gateway.
      const response = await ProviderHttp.fetchGuarded({
        url,
        providerKey: "llm:anthropic",
        timeoutMs: 15000,
        init: { method: "POST", headers: headers, body: body },
      });
      if (response.status < 200 || response.status >= 300) {
        throw new Error(`HTTP ${response.status}: ${response.body}`);
      }
      const data = JSON.parse(response.body);
      if (data.stop_reason === "refusal") {
        throw new Error("Claude recusou o pedido (stop_reason refusal)");
      }
      const textBlock = Array.isArray(data.content)
        ? data.content.find((block) => block && block.type === "text" && block.text)
        : null;
      const tr = textBlock && textBlock.text;
      if (tr) return tr.trim();
    } catch (e) {
      global.log("error", `Falha na tradução via Claude: ` + e.message);
    }
  }
  return text;
}

async function translateDeepL(text, sl, tl, config) {
  const apiKey = config.deeplApiKey || "";
  const useFree = config.deeplUseFreeApi !== false;
  const domain = useFree ? "api-free.deepl.com" : "api.deepl.com";
  const url = `https://${domain}/v2/translate`;

  const headers = {
    Authorization: `DeepL-Auth-Key ${apiKey}`,
    "Content-Type": "application/json",
  };

  const body = JSON.stringify({
    text: [text],
    target_lang: tl.toUpperCase(),
    source_lang: sl && sl !== "auto" ? sl.toUpperCase() : undefined,
  });

  try {
    // G1/G2 ponto 3/10 — DeepL. Autenticação no header preservada.
    const response = await ProviderHttp.fetchGuarded({
      url,
      providerKey: "deepl",
      timeoutMs: 10000,
      init: { method: "POST", headers: headers, body: body },
    });
    if (response.status < 200 || response.status >= 300) {
      throw new Error(`HTTP ${response.status}: ${response.body}`);
    }
    const data = JSON.parse(response.body);
    const tr = data.translations?.[0]?.text;
    if (tr) return tr;
  } catch (e) {
    global.log("error", "Falha na tradução via DeepL API: " + e.message);
  }
  return text;
}

async function translateLlmBatchUnique(unique, sl, tl, config) {
  const results = new Map();
  const provider = config.llmProvider || "openai";
  const problem = llmConfigProblem(config);
  if (problem) throw llmConfigError(problem);
  global.log(
    "info",
    `Traduzindo ${unique.length} textos únicos usando LLM (${provider})...`
  );
  let completed = 0;
  const CONCURRENCY_LIMIT = provider === "local" ? 4 : 8;

  await limitConcurrency(
    CONCURRENCY_LIMIT,
    unique,
    async ([clean, related]) => {
      try {
        const tr = await translateLlm(clean, sl, tl, config);
        for (const t of related) results.set(t.id, tr);
      } catch (e) {
        for (const t of related) results.set(t.id, clean);
      }
      completed++;
      if (completed % 10 === 0 || completed === unique.length) {
        const pct = ((completed / unique.length) * 100).toFixed(1);
        global.log("info", `Progresso LLM: ${completed}/${unique.length} (${pct}%)`);
      }
    }
  );
  return results;
}

// Audit 2026-12-14: DeepL sent one text per request, returned the original on
// any error (read as "translated unchanged" by the rotation) and asked for
// "PT", which DeepL answers in European Portuguese. Texts now go 50 per
// request (DeepL's limit), errors say what happened (no key, key refused,
// quota used up, too many requests) and Portuguese is PT-BR.
const DEEPL_BATCH = 50;
// One result out of the results of several request groups: every answer,
// every list (pending, echoed, rejected...) and the strictest flags.
function mergeBatchResults(parts) {
  const merged = new Map();
  for (const part of parts) {
    if (!(part instanceof Map)) continue;
    for (const [id, value] of part) merged.set(id, value);
    for (const [key, value] of Object.entries(part)) {
      if (Array.isArray(value)) merged[key] = [...(merged[key] || []), ...value];
      else if (value instanceof Map) merged[key] = new Map([...(merged[key] || []), ...value]);
      else if (typeof value === "boolean") merged[key] = merged[key] === true || value;
      else if (key === "cooldownUntil") merged[key] = !merged[key] || value > merged[key] ? value : merged[key];
      else if (merged[key] === undefined) merged[key] = value;
    }
  }
  return merged;
}

function deeplLang(code, target) {
  const lang = String(code || "").trim();
  if (!lang || lang === "auto") return undefined;
  const [base, region] = lang.toLowerCase().split(/[-_]/);
  if (target && base === "pt") return region === "pt" ? "PT-PT" : "PT-BR";
  if (target && base === "en") return region === "gb" ? "EN-GB" : "EN-US";
  if (target && base === "zh") return region === "tw" || region === "hant" ? "ZH-HANT" : "ZH-HANS";
  return base.toUpperCase();
}
function deeplError(status, body) {
  const error = new Error(`DeepL HTTP ${status}: ${String(body || "").slice(0, 120)}`);
  error.statusCode = status;
  if (status === 401 || status === 403) error.code = "AUTH_ERROR";
  else if (status === 456) error.code = "PROVIDER_REQUEST_REJECTED"; // quota used up
  else if (status === 429 || status === 529) error.code = "RATE_LIMIT";
  return error;
}
async function translateDeepLBatchUnique(unique, sl, tl, config, fetchImpl) {
  const apiKey = String(config.deeplApiKey || "").trim();
  if (!apiKey) throw llmConfigError("DeepL sem chave de API. Informe a chave em Configurações (deeplApiKey).");
  const domain = config.deeplUseFreeApi === false && !apiKey.endsWith(":fx") ? "api.deepl.com" : "api-free.deepl.com";
  const results = new Map();
  results.unchangedIds = [];
  const fetcher = fetchImpl || (args => ProviderHttp.fetchGuarded(args));
  for (let i = 0; i < unique.length; i += DEEPL_BATCH) {
    const part = unique.slice(i, i + DEEPL_BATCH);
    const response = await fetcher({
      url: `https://${domain}/v2/translate`, providerKey: "deepl", timeoutMs: 30000,
      init: { method: "POST", headers: { Authorization: `DeepL-Auth-Key ${apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({ text: part.map(([clean]) => clean), target_lang: deeplLang(tl, true), source_lang: deeplLang(sl, false), preserve_formatting: true }) },
    });
    if (response.status === 429 || response.status === 529) {
      results.rateLimited = true;
      return results;
    }
    if (response.status < 200 || response.status >= 300) throw deeplError(response.status, response.body);
    const answers = JSON.parse(response.body).translations || [];
    part.forEach(([clean, related], index) => {
      const tr = answers[index] && answers[index].text;
      if (typeof tr === "string" && tr.trim() && tr.trim() !== clean.trim()) for (const t of related) results.set(t.id, tr);
      else results.unchangedIds.push(...related.map(t => t.id));
    });
  }
  return results;
}

async function translateMultiBatch(texts, sl, tl, glossary, onBatchTranslated) {
  return translateBatch(texts, sl, tl, "multi", glossary, onBatchTranslated);
}

const TranslationQuality = require('../core/quality/translationQuality');
const CodeProtector = require('../core/quality/codeProtector');

function readGoogleSegments(response, submittedText) {
  const segments = response?.[0];
  if (!Array.isArray(segments) || !segments.length ||
      segments.some(segment => !Array.isArray(segment) || typeof segment[0] !== 'string')) {
    throw Object.assign(new Error('Google returned incomplete translation segments'), { code: 'GOOGLE_SEGMENT_ALIGNMENT' });
  }
  if (segments.every(segment => typeof segment[1] === 'string')) {
    const comparable = value => value.normalize('NFC').replace(/\s+/gu, '');
    const echoed = segments.map(segment => segment[1]).join('');
    if (comparable(echoed) !== comparable(submittedText)) {
      throw Object.assign(new Error('Google response did not match the submitted text'), { code: 'GOOGLE_SEGMENT_ALIGNMENT' });
    }
  }
  return segments.map(segment => segment[0]).join('');
}

async function translateBatch(texts, sl, tl, engine, glossary, onBatchTranslated, options = {}) {
  // Audit 2026-12-14: with "auto" Bing took Japanese lines for Sanskrit,
  // Arabic or Catalan. Rows that carry their language (row.sl, set by the
  // pipeline) go in one request group per language, with that language.
  if ((!sl || sl === "auto") && Array.isArray(texts) && texts.some(row => row && row.sl && row.sl !== "auto")) {
    const groups = new Map();
    for (const row of texts) {
      const lang = row && row.sl && row.sl !== "auto" ? row.sl : "auto";
      if (!groups.has(lang)) groups.set(lang, []);
      groups.get(lang).push(row);
    }
    const parts = [];
    for (const [lang, rows] of groups) {
      parts.push(await translateBatch(rows.map(row => { const { sl: _ignored, ...rest } = row; return rest; }),
        lang, tl, engine, glossary, onBatchTranslated, options));
    }
    return mergeBatchResults(parts);
  }
  const rejected = new Map();
  const rowsById = new Map(texts.map(item => [item.id, item]));
  const protector = new CodeProtector();
  const rowsByProtectedText = new Map();
  for (const row of texts) {
    if (!row.protectedText || !row.tokens?.length) continue;
    if (!rowsByProtectedText.has(row.protectedText)) rowsByProtectedText.set(row.protectedText, []);
    rowsByProtectedText.get(row.protectedText).push(row);
  }
  const sourceById = new Map(texts.map(item => [item.id, item.clean || item.original || '']));
  const idsBySource = new Map();
  for (const [id, source] of sourceById) {
    if (!idsBySource.has(source)) idsBySource.set(source, []);
    idsBySource.get(source).push(id);
  }
  const check = (source, translation, id, tokensValid = true) => {
    const quality = tokensValid ? TranslationQuality.inspect(source, translation, tl)
      : { valid: false, issues: ['MISSING_PROTECTED_TOKEN'] };
    if (!quality.valid) {
      const ids = id !== null && id !== undefined ? [id] : (idsBySource.get(source) || [null]);
      for (const rejectedId of ids) rejected.set(rejectedId ?? source, { id:rejectedId, issues:quality.issues });
    }
    return quality.valid;
  };
  const saveValid = typeof onBatchTranslated === 'function' ? chunk => {
    const normalized = chunk.flatMap(item => {
      if (Array.isArray(item) && rowsByProtectedText.has(item[0])) {
        return rowsByProtectedText.get(item[0]).flatMap(row => {
          const restored = protector.restore(item[1], row.tokens);
          const source = row.clean || row.original;
          const value = TranslationQuality.normalize(source, restored.restoredText, tl);
          return check(source, value, row.id, restored.valid) ? [[source, value]] : [];
        });
      }
      if (Array.isArray(item)) return [[item[0], TranslationQuality.normalize(item[0], item[1], tl), ...item.slice(2)]];
      const source = item.clean || item.original || sourceById.get(item.id);
      return [{ ...item, translated: TranslationQuality.normalize(source, item.translated, tl) }];
    });
    const valid = normalized.filter(item => Array.isArray(item)
      ? check(item[0], item[1], null)
      : check(item.clean || item.original || sourceById.get(item.id), item.translated, item.id));
    if (valid.length) onBatchTranslated(valid);
  } : undefined;
  const result = await translateBatchUnchecked(texts, sl, tl, engine, glossary, saveValid, options);
  if (result instanceof Map) {
    for (const [id, value] of result) {
      const source = sourceById.get(id);
      const tokens = rowsById.get(id)?.tokens;
      const restored = protector.restore(value, tokens);
      const corrected = TranslationQuality.normalize(source, restored.restoredText, tl);
      if (!check(source, corrected, id, restored.valid)) result.delete(id);
      else {
        rejected.delete(id);
        if (corrected !== value) result.set(id, corrected);
      }
    }
    const combined = [...(result.rejectedTranslations || []), ...rejected.values()]
      .filter(item => !result.has(item.id));
    result.rejectedTranslations = [...new Map(combined.map(item => [item.id ?? JSON.stringify(item.issues), item])).values()];
  }
  return result;
}

async function translateBatchUnchecked(texts, sl, tl, engine, glossary, onBatchTranslated, options = {}) {
  if (!engine || engine === "auto") engine = "multi";
  if (require('./offlineDisabled').isOfflineEngine(engine)) throw require('./offlineDisabled').error();
  options = { ...options, allowProviderFallback: options.allowProviderFallback === true || engine === "multi" };
  if (engine === "multi") return translateRotatingBatch(texts, sl, tl, glossary, onBatchTranslated, options);
  if (engine === "papago" && !options.papagoAroundMarkers) {
    return translatePapagoAroundMarkers(texts, sl, tl, glossary, onBatchTranslated, options);
  }
  const results = new Map();
  if (texts.length === 0) return results;

  // Pre-apply glossary
  let glos = glossary || loadGlossary();
  if (!Array.isArray(glos)) {
    if (glos && typeof glos === "object") {
      glos = Object.entries(glos).map(([term, translation]) => ({ term, translation }));
    } else {
      glos = [];
    }
  }
  // Audit 2026-12-06 (A-18): every occurrence, whole words only, longest
  // term first, never inside a protected marker (see glossaryTerms.js).
  const glossaryEntries = normalizeGlossaryEntries(glos);
  const dedup = new Map();
  const sentToSources = new Map();
  let glossaryChangedText = false;
  for (const t of texts) {
    const source = (t.tokens && t.tokens.length > 0 && t.protectedText && typeof t.protectedText === "string")
      ? t.protectedText
      : (t.clean || t.original || "");
    const clean = glossaryEntries.length ? applyGlossaryTerms(source, glossaryEntries).text : source;
    if (clean !== source) glossaryChangedText = true;
    if (!sentToSources.has(clean)) sentToSources.set(clean, new Set());
    sentToSources.get(clean).add(source);
    if (!dedup.has(clean)) dedup.set(clean, []);
    dedup.get(clean).push(t);
  }
  // The text sent to the provider is not the game's text: report each answer
  // under the source text it belongs to, so caches never key on it.
  if (glossaryChangedText && typeof onBatchTranslated === "function") {
    const report = onBatchTranslated;
    onBatchTranslated = chunk => report(chunk.flatMap(item => Array.isArray(item) && sentToSources.has(item[0])
      ? [...sentToSources.get(item[0])].map(source => [source, ...item.slice(1)])
      : [item]));
  }
  const unique = [...dedup.entries()];

  if (engine === "bing") return translateBingUnique(unique, texts, sl, tl, onBatchTranslated, options);
  if (engine === "llm") {
    const actualCfg = loadCfg();
    return translateLlmBatchUnique(unique, sl, tl, actualCfg);
  }
  if (engine === "deepl") {
    const actualCfg = loadCfg();
    return translateDeepLBatchUnique(unique, sl, tl, actualCfg);
  }
  if (engine === "papago") {
    const separator = "\n---\n";
    const batches = require('./papagoBatchPlan')(unique, sl);
    const breaker = GlobalCircuitBreaker.getInstance();
    results.unchangedIds = [];
    results.attemptedIds = [];
    const save = (clean, related, translated) => {
      if (typeof translated !== 'string' || !translated.trim()) return;
      if (translated.trim() === clean.trim()) {
        results.unchangedIds.push(...related.map(row => row.id));
        return;
      }
      for (const row of related) results.set(row.id, translated);
      onBatchTranslated?.([[clean, translated]]);
    };
    let processed = 0;
    let attempted = 0;
    let lastProgress = Date.now();
    // error -> texts it left untranslated; reported to the rotation too.
    const errors = new Map();
    await limitConcurrency(2, batches, async batch => {
      if (results.rateLimited || results.cancelled) return;
      if (require("../core/jobs/jobCancellation").isCancelled()) { results.cancelled = true; return; }
      const health = breaker.canExecute("papago", { reserveProbe: false });
      if (!health.allowed) {
        results.rateLimited = true;
        results.rateLimitError = health.reason;
        results.cooldownUntil = health.cooldownUntil;
        return;
      }
      try {
        results.attemptedIds.push(...batch.flatMap(([, related]) => related.map(row => row.id)));
        // Split retries are only for successful responses with ambiguous
        // alignment. Audit 2026-12-09: halves instead of one text at a time,
        // so one bad line in a 15-text batch costs a few requests, not 15.
        const sendJoined = async items => {
          if (items.length === 1) { save(items[0][0], items[0][1], await translatePapagoSingle(items[0][0], batch.source, tl, true)); return; }
          const translated = await translatePapagoSingle(items.map(([clean]) => clean).join(separator), batch.source, tl, true);
          const parts = translated.split(/\s*---\s*/);
          if (parts.length === items.length && parts.every(part => part.trim())) {
            for (let i = 0; i < items.length; i++) save(items[i][0], items[i][1], parts[i].trim());
            return;
          }
          const middle = Math.ceil(items.length / 2);
          await sendJoined(items.slice(0, middle));
          await sendJoined(items.slice(middle));
        };
        await sendJoined(batch);
        processed += batch.length;
      } catch (error) {
        const errorKey = error.code || error.message;
        errors.set(errorKey, (errors.get(errorKey) || 0) + batch.reduce((n, [, related]) => n + related.length, 0));
        const health = breaker.canExecute("papago", { reserveProbe: false });
        if (!health.allowed || error.code === 'PAPAGO_UNAVAILABLE' || error.code === 'GATEWAY_BLOCKED') {
          results.rateLimited = true;
          results.rateLimitError = error.message;
          results.cooldownUntil = health.cooldownUntil;
        }
      } finally {
        attempted += batch.length;
        if (global.log && !options.rotationPart && (Date.now() - lastProgress >= 5000 || attempted === unique.length)) {
          lastProgress = Date.now();
          global.log('info', `[Papago] ${attempted}/${unique.length} unique items attempted; ${results.size}/${texts.length} changed responses. Unchanged or failed responses remain pending.`);
        }
      }
    });
    if (results.cancelled) {
      throw Object.assign(new Error('Translation cancelled during shutdown'), { code: 'TRANSLATION_CANCELLED' });
    }
    results.pendingTranslations = texts.filter(row => !results.has(row.id)).map(row => ({
      id: row.id, reason: results.rateLimited ? 'PROVIDER_UNAVAILABLE' : 'NO_VALID_PROVIDER_RESPONSE'
    }));
    results.providerErrors = [...errors].map(([error, count]) => ({ error, count }));
    if (global.log && !options.rotationPart) {
      global.log(results.pendingTranslations.length ? "warn" : "info",
        "[Papago] " + results.size + "/" + texts.length + " changed responses received; " +
        results.pendingTranslations.length + " pending; " + processed + "/" + unique.length + " unique items processed." +
        (errors.size ? " Errors: " + [...errors.keys()].join(', ') : ''));
    }
    return results;
  }
  if (engine === "multi" || engine === "google" || engine === "gtx") {
    const breaker = GlobalCircuitBreaker.getInstance();
    const initCheck = breaker.canExecute("google:gtx", { reserveProbe: false });
    if (!initCheck.allowed) {
      if (options.allowProviderFallback === false) {
        const pending = new Map(); pending.rateLimited = true; return pending;
      }
      if (global.log) global.log("info", `[SmartSwitch] Google GTX em cooldown/limitado (${initCheck.reason}). Ativando fallback automático para Papago...`);
      const fallback = await translateBatch(texts, sl, tl, "papago", glossary, onBatchTranslated,
        { ...options, allowProviderFallback: false });
      fallback.fallbackAttempted = true;
      return fallback;
    }
  }

  const SEP = "\n[|]\n";
  const batchPlan = require('./googleBatchPlanner').plan(unique);
  const batches = batchPlan.batches;
  if (batchPlan.oversized.length) results.pendingTranslations = batchPlan.oversized.flatMap(([, related]) => related.map(t => ({id:t.id,reason:'INPUT_EXCEEDS_BATCH_LIMIT'})));

  if (!options.rotationPart) global.log(
    "info",
    `Dividido em ${unique.length} textos únicos em ${batches.length} lotes para tradução.`
  );

  let completedUniqueTexts = 0;
  let completedBatchesCount = 0;
  const startTime = Date.now();

  const fetchGoogleBatchWithRetry = async (url, maxRetries = 3, postBody = null) => {
    const breaker = GlobalCircuitBreaker.getInstance();
    const check = breaker.canExecute("google:gtx", { reserveProbe: false });
    if (!check.allowed) {
      LogDeduplicator.getInstance().logRateLimit("google:gtx", check.reason);
      throw new Error(`CIRCUIT_BREAKER_OPEN: Google GTX bloqueado por Rate Limit. Cooldown até ${check.cooldownUntil}`);
    }

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      if (require("../core/jobs/jobCancellation").isCancelled()) { const error=new Error("Translation cancelled during shutdown");error.code="TRANSLATION_CANCELLED";throw error; }
      // Re-verifica o circuit breaker antes de cada tentativa
      const checkLoop = breaker.canExecute("google:gtx", { reserveProbe: false });
      if (!checkLoop.allowed) {
        throw new Error(`CIRCUIT_BREAKER_OPEN: Google GTX bloqueado por Rate Limit`);
      }

      try {
        breaker.recordRequestStart("google:gtx");
        // G1/G2 ponto 5/10 — Google GTX. O breaker local (canExecute /
        // recordRequestStart) é mantidO porque carrega a semântica de
        // COOLDOWN/RATE_LIMITED que este provider já tinha; o SOCKET passa
        // pelo ProviderHttp, que executa o ProviderGateway.executeRequest e
        // portanto registra a tentativa também no breaker central.
        const isPost = !!postBody;
        const rawRes = isPost
          ? await ProviderHttp.post({
            url,
            providerKey: "google:gtx",
            body: postBody,
            timeoutMs: 15000,
            headers: {
              "User-Agent":
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
              Accept: "application/json, text/plain, */*",
              "Content-Type": "application/x-www-form-urlencoded;charset=utf-8",
            },
          })
          : await ProviderHttp.get({
            url,
            providerKey: "google:gtx",
            timeoutMs: 15000,
            options: {
              headers: {
                "User-Agent":
                  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
                Accept: "application/json, text/plain, */*",
              },
            },
          });
        const raw = rawRes.body;

        // Classificação preservada do bloco original: 429 é RATE_LIMITED
        // (respeita Retry-After), 302 é CAPTCHA/block, o resto é erro. É o
        // que alimenta o breaker local e decide se há retry.
        breaker.recordRequestEnd("google:gtx");
        const classified = ProviderErrorClassifier.classify(null, {
          statusCode: rawRes.status,
          headers: rawRes.headers,
          body: rawRes.body,
        });

        if (rawRes.status === 429 && classified.type === "CAPTCHA_OR_BLOCK") {
          // 429 with the "Sorry..." CAPTCHA page: the connection is blocked.
          // Smaller requests do not help; the job pauses (long cooldown).
          breaker.recordError("google:gtx", classified);
          LogDeduplicator.getInstance().logRateLimit("google:gtx", "HTTP 429 | CAPTCHA / Unusual Traffic page");
          throw Object.assign(new Error("Google bloqueou as requisições (página de CAPTCHA / unusual traffic)"), { code: "PROVIDER_BLOCKED" });
        }
        if (rawRes.status === 429) {
          const retryAfter = (rawRes.headers && rawRes.headers["retry-after"]) || "desconhecido";
          breaker.recordError("google:gtx", classified);
          LogDeduplicator.getInstance().logRateLimit(
            "google:gtx",
            `HTTP 429 | Retry-After: ${retryAfter} | Cooldown: ${classified.retryAfterSec || 15}s`
          );
          // Plain 429: the caller makes the next requests smaller and continues.
          throw Object.assign(new Error(`HTTP 429 Rate Limit`), { code: "GOOGLE_RATE_LIMITED" });
        }

        if (rawRes.status === 302) {
          breaker.recordError("google:gtx", classified);
          LogDeduplicator.getInstance().logRateLimit(
            "google:gtx",
            `HTTP 302 | CAPTCHA / Unusual Traffic redirect`
          );
          throw new Error(`HTTP 302 Redirect`);
        }

        if (rawRes.status !== 200) {
          breaker.recordError("google:gtx", classified);
          throw new Error(`HTTP ${rawRes.status}`);
        }
        // Google can also block with HTTP 200 and an HTML page ("unusual
        // traffic", "Sorry..."). That is a block, not a malformed answer:
        // retrying it only deepens the block, so it pauses like a 302.
        if (classified.type === "CAPTCHA_OR_BLOCK" || /^\s*</.test(raw || "")) {
          breaker.recordError("google:gtx", { ...classified, type: "CAPTCHA_OR_BLOCK", isBlock: true,
            message: "Google bloqueou as requisições (página de CAPTCHA / unusual traffic)" });
          LogDeduplicator.getInstance().logRateLimit("google:gtx", "HTTP 200 | CAPTCHA / Unusual Traffic page");
          throw Object.assign(new Error("Google bloqueou as requisições (página de CAPTCHA / unusual traffic)"), { code: "PROVIDER_BLOCKED" });
        }
        breaker.recordSuccess("google:gtx");

        if (raw && raw.trim().startsWith("[")) {
          return JSON.parse(raw);
        }
        throw new Error("Resposta inválida (não JSON)");
      } catch (err) {
        // Se for rate limit ou circuit breaker aberto, NUNCA executa retry
        if (err.code === "PROVIDER_BLOCKED" || err.message.includes("429") || err.message.includes("302") || err.message.includes("Rate Limit") || err.message.includes("CIRCUIT_BREAKER_OPEN")) {
          throw err;
        }
        // Audit 2026-12-10: on eureca2 Google answered HTTP 405 and the batch
        // was sent three more times, each after the gateway's spacing (up to
        // ~12 s for 100 texts) and a backoff: 68 s that held the job's end
        // while the other services were done. A 4xx answer is the same on
        // every try; the texts move to the other services at once.
        if (/^HTTP 4\d\d$/.test(err.message)) throw err;
        if (attempt < maxRetries) {
          const backoff = Math.pow(2, attempt) * 1000 + Math.floor(Math.random() * 500);
          await new Promise((r) => setTimeout(r, backoff));
        } else {
          throw err;
        }
      }
    }
  };

  // Returns "ok", "rate" (plain 429: retry smaller), "stop" (block/cooldown),
  // "failed" (this batch only) or "cancelled".
  const processBatch = async (batch, bIdx) => {
    if (require("../core/jobs/jobCancellation").isCancelled()) { results.cancelled=true; return "cancelled"; }
    await new Promise((r) => setTimeout(r, 200 + Math.floor(Math.random() * 100)));
    const joined = batch.map(([clean]) => plainVoicedMarks(clean)).join(SEP);
    try {
      const gCheck = breaker.canExecute("google:gtx", { reserveProbe: false });
      if (!gCheck.allowed) {
        throw Object.assign(new Error(`Google GTX temporariamente limitado (${gCheck.reason}).`), { code: 'PROVIDER_UNAVAILABLE' });
      }
      const postData = querystring.stringify({
        client: "gtx",
        sl: sl,
        tl: tl,
        dt: "t",
        q: joined
      });
      const postUrl = "https://translate.googleapis.com/translate_a/single";
      const j = await fetchGoogleBatchWithRetry(postUrl, 3, postData);
      const translated = readGoogleSegments(j, joined);
      const parts = translated.split(/\s*\[\s*\|\s*\]\s*/).map((p) => p.trim());
      if (parts.length !== batch.length || parts.some(part => !part)) {
        throw Object.assign(new Error('Google returned a missing or extra batch item'), { code: 'GOOGLE_SEGMENT_ALIGNMENT' });
      }
      const toSaveBatch = [];
      for (let j = 0; j < batch.length; j++) {
        const [clean, related] = batch[j];
        const tr = parts[j];
        for (const t of related) results.set(t.id, tr);
        if (tr && tr !== clean && tr.length > 0) {
          toSaveBatch.push([clean, tr]);
        }
      }

      if (toSaveBatch.length > 0 && typeof onBatchTranslated === "function") {
        try {
          onBatchTranslated(toSaveBatch);
        } catch (e) {}
      }

      completedUniqueTexts += batch.length;
      completedBatchesCount++;
      const pct = ((completedUniqueTexts / unique.length) * 100).toFixed(1);
      if (!options.rotationPart && (completedBatchesCount % 20 === 0 || completedUniqueTexts === unique.length)) {
        global.log(
          "info",
          `Lote ${completedBatchesCount} (${batch.length} textos) traduzido com sucesso. Progresso: ${completedUniqueTexts}/${unique.length} (${pct}%)`
        );
      }
      return "ok";
    } catch (e) {
      if (e.code === "TRANSLATION_CANCELLED") { results.cancelled=true; return "cancelled"; }
      if (e.code === "GOOGLE_RATE_LIMITED") return "rate";
      if (e.code === 'GOOGLE_SEGMENT_ALIGNMENT') {
        results.pendingTranslations = (results.pendingTranslations || []).concat(
          batch.flatMap(([, related]) => related.map(item => ({ id: item.id, reason: e.code })))
        );
      }
      if (e.code === 'PROVIDER_UNAVAILABLE' || e.code === 'PROVIDER_BLOCKED' || e.message.includes("302") || e.message.includes("Rate Limit") || e.message.includes("CIRCUIT_BREAKER_OPEN") || e.message.includes("429")) {
        results.rateLimited = true;
        results.rateLimitError = e.message;
        // Não substitui texto por original; preserva textos como pendentes
        return "stop";
      }
      global.log(
        "warn",
        `Falha no lote ${bIdx + 1} (${e.message}). Falha pontual registrada.`
      );
      return "failed";
    }
  };

  const breaker = GlobalCircuitBreaker.getInstance();
  const initCheck = breaker.canExecute("google:gtx", { reserveProbe: false });
  if (!initCheck.allowed) {
    LogDeduplicator.getInstance().logRateLimit("google:gtx", initCheck.reason);
    results.rateLimited = true;
    results.rateLimitError = initCheck.reason;
    results.cooldownUntil = initCheck.cooldownUntil;
    return results;
  }

  // One request at a time. A plain 429 halves the request size, waits the
  // short cooldown and sends the same texts again; after a run of successful
  // requests the size grows back, so the job keeps its speed. A CAPTCHA page,
  // repeated 429s at the smallest size, or a long cooldown pause the job and
  // leave the rest pending (resume later; translated texts stay cached).
  const adaptive = options.googleAdaptiveBatch || require("./googleAdaptiveBatch").shared;
  const { take, measure } = require("./googleBatchPlanner");
  const queue = batches.flat();
  const MAX_CONSECUTIVE_429 = 6, MAX_COOLDOWN_WAIT_MS = 120000;
  let batchIndex = 0, consecutive429 = 0;
  while (queue.length && !results.rateLimited && !results.cancelled) {
    const count = take(queue, adaptive.current());
    const outcome = await processBatch(queue.slice(0, count), batchIndex++);
    if (outcome === "rate") {
      consecutive429++;
      const smaller = adaptive.shrink(measure(queue, count));
      const health = breaker.canExecute("google:gtx", { reserveProbe: false });
      const waitMs = health.allowed ? 0 : Math.max(0, health.remainingMs || 0);
      if (!smaller || consecutive429 > MAX_CONSECUTIVE_429 || waitMs > MAX_COOLDOWN_WAIT_MS) {
        results.rateLimited = true;
        results.rateLimitError = "HTTP 429 Rate Limit";
        global.log("warn", `[Google] HTTP 429 persiste mesmo com lotes pequenos; tradução pausada. Retome depois: o que já foi traduzido fica no cache.`);
        break;
      }
      const limits = adaptive.current();
      global.log("warn", `[Google] HTTP 429: lote reduzido para ${limits.maxCharacters} caracteres / ${limits.maxItems} textos; aguardando ${Math.ceil(waitMs / 1000)}s e continuando.`);
      const deadline = Date.now() + waitMs;
      while (Date.now() < deadline) {
        if (require("../core/jobs/jobCancellation").isCancelled()) { results.cancelled = true; break; }
        await new Promise((r) => setTimeout(r, Math.min(250, Math.max(0, deadline - Date.now()))));
      }
      continue;
    }
    if (outcome === "cancelled" || outcome === "stop") break;
    queue.splice(0, count);
    if (outcome === "ok") {
      consecutive429 = 0;
      if (adaptive.success()) {
        const limits = adaptive.current();
        global.log("info", `[Google] Sem novos 429: lote aumentado para ${limits.maxCharacters} caracteres / ${limits.maxItems} textos.`);
      }
    }
  }

  if (results.cancelled || require("../core/jobs/jobCancellation").isCancelled()) { const error=new Error("Translation cancelled during shutdown; completed translations remain in cache");error.code="TRANSLATION_CANCELLED";throw error; }

  if (results.rateLimited) {
    LogDeduplicator.getInstance().emitSummary("google:gtx", {
      blockedRequests: breaker.getProviderHealth("google:gtx").requestsBlocked,
      cooldownUntil: breaker.getProviderHealth("google:gtx").cooldownUntil
    });

    // Fallback transparente: tenta concluir textos pendentes restantes via Papago
    const uncompleted = texts.filter(t => !results.has(t.id));
    if (uncompleted.length > 0 && options.allowProviderFallback !== false) {
      if (global.log) {
        global.log("info", `[SmartSwitch] Ativando fallback automático para Papago (${uncompleted.length} textos restantes)...`);
      }
      try {
        results.fallbackAttempted = true;
        const fallbackResults = await translateBatch(uncompleted, sl, tl, "papago", glossary, onBatchTranslated, { ...options, allowProviderFallback: false });
        results.unchangedIds = fallbackResults.unchangedIds || [];
        results.attemptedIds = fallbackResults.attemptedIds || [];
        results.rejectedTranslations = fallbackResults.rejectedTranslations || [];
        // The active fallback can respond successfully while leaving text unchanged.
        // Keep the Google cooldown in the breaker, independently of this batch result.
        results.rateLimited = fallbackResults.rateLimited === true;
        if (!results.rateLimited) delete results.rateLimitError;
        if (fallbackResults && fallbackResults.size > 0) {
          for (const [id, tr] of fallbackResults.entries()) {
            results.set(id, tr);
          }
        }
      } catch (fbErr) {
        if (global.log) global.log("warn", `[SmartSwitch] Falha no fallback Papago: ${fbErr.message}`);
      }
    }
  }
  const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
  if (options.rotationPart) {
    // The rotation reports progress for the whole job.
  } else if (results.rateLimited) {
    global.log(
      "warn",
      `Lote interrompido por Rate Limit: ${results.size}/${texts.length} textos processados em ${elapsed}s.`
    );
  } else {
    global.log(
      "info",
      `Lote de tradução concluído: ${results.size}/${texts.length} textos obtidos em ${elapsed}s.`
    );
  }
  return results;
}

// Google Mobile (HTML scraping) - less likely to be rate limited
async function translateGoogleMobileSingle(text, sl, tl) {
  if (!text || !text.trim()) return text;
  for (let attempt = 0; attempt <= 2; attempt++) {
    try {
      if (attempt > 0) await new Promise(r => setTimeout(r, 500 * attempt));
      const ua = getRandomUA();
      const url = `https://translate.google.com/m?sl=${encodeURIComponent(sl || "auto")}&tl=${encodeURIComponent(tl || "pt")}&q=${encodeURIComponent(text)}`;
      // G1/G2 ponto 6/10 — Google Mobile (scraping HTML). Só o transporte muda;
      // o tratamento de 429/302 com openCaptchaSolver é preservado abaixo.
      const gmRes = await ProviderHttp.get({
        url,
        providerKey: "google-mobile",
        timeoutMs: 25000,
        options: {
          headers: {
            "User-Agent": ua,
            "Referer": "https://translate.google.com/",
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          },
        },
      });
      let raw = gmRes.body;
      if (gmRes.status === 429 || gmRes.status === 302) {
        if (attempt < 2) { throw new Error(`retry ${gmRes.status}`); }
        const redirect = (gmRes.headers && gmRes.headers.location) || "https://www.google.com/sorry/index";
        global.log("warn", `[translator] Google Mobile HTTP ${gmRes.status}. Cooldown temporário ativado.`);
        engineBans["google-mobile"] = Date.now() + 30 * 1000;
        await openCaptchaSolver(redirect)
          .then(() => {
            global.log("info", "CAPTCHA resolvido! Reativando Google Mobile.");
            delete engineBans["google-mobile"];
            raw = "";
          })
          .catch(() => { throw new Error(`HTTP ${gmRes.status} Rate Limit`); });
      } else if (gmRes.status !== 200) {
        if (attempt < 2) { throw new Error(`retry ${gmRes.status}`); }
        throw new Error(`HTTP ${gmRes.status}`);
      }
      const match = raw.match(/class="result-container">([\s\S]*?)<\/div>/i);
      if (match && match[1]) {
        const tr = match[1]
          .replace(/&quot;/g, '"')
          .replace(/&#39;/g, "'")
          .replace(/&amp;/g, "&")
          .replace(/&lt;/g, "<")
          .replace(/&gt;/g, ">");
        return tr !== text ? fixTranslation(text, tr) : text;
      }
      return text;
    } catch (e) {
      if (attempt >= 2) {
        global.log("debug", `[Google Mobile] Erro final: ${e.message}`);
        return text;
      }
    }
  }
  return text;
}

async function translateGoogleMobileBatch(texts, sl, tl) {
  const results = new Map();
  const SEP = "\n[|]\n";
  const SEP_ENC = encodeURIComponent(SEP).length;
  const MAX_LEN = 300;
  let subBatch = [];
  let subLen = 0;
  const flush = async (items) => {
    if (items.length === 0) return;
    const joined = items.map(t => plainVoicedMarks(t.clean)).join(SEP);
    const tr = await translateGoogleMobileSingle(joined, sl, tl);
    if (tr && tr !== joined) {
      const parts = tr.split(SEP).map(part => part.trim());
      if (parts.length !== items.length || parts.some(part => !part)) return;
      items.forEach((t, i) => results.set(t.id, parts[i]));
    } else {
      items.forEach((t) => results.set(t.id, t.clean));
    }
  };
  for (const t of texts) {
    const tLen = encodeURIComponent(t.clean).length + SEP_ENC;
    if (subLen + tLen > MAX_LEN && subBatch.length > 0) {
      await flush(subBatch);
      subBatch = [];
      subLen = 0;
    }
    subBatch.push(t);
    subLen += tLen;
  }
  await flush(subBatch);
  return results;
}

async function translateSingle(text, sl, tl, engine) {
  const result = TranslationQuality.normalize(text, await translateSingleUnchecked(text, sl, tl, engine), tl);
  if (typeof text === 'string' && text.trim()) {
    const quality = TranslationQuality.inspect(text, result, tl);
    if (!quality.valid) {
      const error = new Error('Translation quality rejected: ' + quality.issues.join(', '));
      error.code = 'INVALID_TRANSLATION_QUALITY'; throw error;
    }
  }
  return result;
}

async function translateSingleUnchecked(text, sl, tl, engine) {
  const cfg = loadCfg();
  if (!engine || engine === "auto") engine = cfg.engine || "multi";
  if (require('./offlineDisabled').isOfflineEngine(engine)) throw require('./offlineDisabled').error();
  if (engine === "bing") return translateBingSingle(text, sl, tl);
  if (engine === "papago") return translatePapagoSingle(text, sl, tl);
  if (engine === "mymemory") return translateMyMemoryOne(text, sl, tl);
  if (engine === "llm") return translateLlm(text, sl, tl, cfg);
  if (engine === "deepl") return translateDeepL(text, sl, tl, cfg);

  if (!text || typeof text !== "string" || !text.trim()) return text;

  if (!['google', 'gtx', 'multi'].includes(engine)) throw new Error('Unknown translation provider: ' + engine);
  const translateSelected = engine === 'multi' ? translateSingleWithFallback :
    (value, source, target) => translateSingleRawGoogle(value, source, target, true);

  // Proteção universal: chunking se exceder tamanho seguro
  const chunkResult = TextChunker.chunk(text, { maxChars: 800, maxBytes: 1500 });
  if (chunkResult.isChunked) {
    global.log("info", `[TextChunker] Texto longo (${text.length} chars) dividido em ${chunkResult.chunks.length} partes seguras.`);
    const translatedParts = [];
    for (const ch of chunkResult.chunks) {
      const partTr = await translateSelected(ch, sl, tl);
      translatedParts.push(partTr);
    }
    return TextChunker.recombine(translatedParts);
  }

  return translateSelected(text, sl, tl);
}

async function translateSingleWithFallback(text, sl, tl) {
  if (!text || typeof text !== "string" || !text.trim()) return text;

  const breaker = GlobalCircuitBreaker.getInstance();
  const googleCheck = breaker.canExecute("google:gtx", { reserveProbe: false });

  // Se Google GTX estiver disponível e não bloqueado por rate limit, tenta Google primeiro
  if (googleCheck.allowed) {
    try {
      const gRes = await translateSingleRawGoogle(text, sl, tl);
      if (gRes && typeof gRes === "string" && gRes.trim() !== text.trim() && gRes.trim().length > 0) {
        return gRes;
      }
    } catch (e) {}
  }

  // Fallback 1: Papago (excelente para CJK e diálogo em tempo real)
  try {
    const papagoRes = await translatePapagoSingle(text, sl, tl);
    if (papagoRes && typeof papagoRes === "string" && papagoRes.trim() !== text.trim() && papagoRes.trim().length > 0) {
      return papagoRes;
    }
  } catch (e) {}

  // Fallback 2: MyMemory (robusto para strings curtas e diálogo)
  try {
    const mmRes = await translateMyMemoryOne(text, sl, tl);
    if (mmRes && typeof mmRes === "string" && mmRes.trim() !== text.trim() && mmRes.trim().length > 0) {
      return mmRes;
    }
  } catch (e) {}

  // Fallback 3: Bing
  try {
    const bingRes = await translateBingSingle(text, sl, tl);
    if (bingRes && typeof bingRes === "string" && bingRes.trim() !== text.trim() && bingRes.trim().length > 0) {
      return bingRes;
    }
  } catch (e) {}

  return text;
}

async function translateSingleRawGoogle(text, sl, tl, strict = false) {
  if (!text || typeof text !== "string" || !text.trim()) return text;
  const breaker = GlobalCircuitBreaker.getInstance();
  const initCheck = breaker.canExecute("google:gtx", { reserveProbe: false });
  if (!initCheck.allowed) {
    if (strict) throw new Error('Google provider is temporarily blocked by its circuit breaker.');
    return text;
  }

  try {
    const q = encodeURIComponent(plainVoicedMarks(text));
    const url =
      "https://translate.googleapis.com/translate_a/single?client=gtx&sl=" +
      sl +
      "&tl=" +
      tl +
      "&dt=t&q=" +
      q;
    const reqChars = text.length;
    const reqBytes = Buffer.byteLength(text, "utf8");
    const urlLen = url.length;

    breaker.recordRequestStart("google:gtx");
    // G1/G2 ponto 7/10 — Google GTX (caminho único, GET com q na URL).
    // A telemetria por status (429/302/413) abaixo é preservada integralmente:
    // é ela que alimenta o breaker e o log de payload.
    const gtxRes = await ProviderHttp.get({
      url,
      providerKey: "google:gtx",
      timeoutMs: 15000,
      options: {
        headers: { "User-Agent": getRandomUA(), Accept: "application/json" },
      },
    }).catch((e) => {
      breaker.recordRequestEnd("google:gtx");
      throw e;
    });
    const raw = gtxRes.body;
    breaker.recordRequestEnd("google:gtx");
    const classified = ProviderErrorClassifier.classify(null, {
      statusCode: gtxRes.status,
      headers: gtxRes.headers,
      body: gtxRes.body,
    });

    if (gtxRes.status === 429) {
      const retryAfter = (gtxRes.headers && gtxRes.headers["retry-after"]) || "desconhecido";
      breaker.recordError("google:gtx", classified);
      global.log(
        "warn",
        `[PROVIDER RATE LIMIT] Google GTX retornou HTTP 429. Request chars: ${reqChars} | Request bytes: ${reqBytes} | URL length: ${urlLen} | Retry-After: ${retryAfter} | Classificação: RATE_LIMITED | Cooldown: ${classified.retryAfterSec || 15}s`
      );
      throw new Error(`HTTP 429 Rate Limit`);
    }

    if (gtxRes.status === 302) {
      const location = (gtxRes.headers && gtxRes.headers.location) || "";
      breaker.recordError("google:gtx", classified);
      global.log(
        "warn",
        `[PROVIDER REDIRECT] Google GTX retornou HTTP 302 (Location: ${location}). Request chars: ${reqChars} | Request bytes: ${reqBytes} | URL length: ${urlLen} | Classificação: CAPTCHA_OR_BLOCK`
      );
      throw new Error(`HTTP 302 Redirect`);
    }

    if (gtxRes.status === 413 || gtxRes.status === 414) {
      breaker.recordError("google:gtx", classified);
      global.log(
        "warn",
        `[PROVIDER PAYLOAD] Request excedeu o limite seguro (HTTP ${gtxRes.status}). Chars: ${reqChars} | Bytes: ${reqBytes} | URL length: ${urlLen} | Classificação: PAYLOAD_TOO_LARGE`
      );
      throw new Error(`HTTP ${gtxRes.status} Payload Too Large`);
    }

    if (gtxRes.status !== 200) {
      breaker.recordError("google:gtx", classified);
      throw new Error(`HTTP ${gtxRes.status}`);
    }

    // HTTP 200 with an HTML CAPTCHA page is a block too (see the batch path).
    if (classified.type === "CAPTCHA_OR_BLOCK" || /^\s*</.test(raw || "")) {
      breaker.recordError("google:gtx", { ...classified, type: "CAPTCHA_OR_BLOCK", isBlock: true,
        message: "Google bloqueou as requisições (página de CAPTCHA / unusual traffic)" });
      throw Object.assign(new Error("Google bloqueou as requisições (página de CAPTCHA / unusual traffic)"), { code: "PROVIDER_BLOCKED" });
    }

    breaker.recordSuccess("google:gtx");

    return readGoogleSegments(JSON.parse(raw), text);
  } catch (e) {
    if (strict) throw e;
    return text;
  }
}

async function translateMultiSingle(text, sl, tl) {
  return translateSingleWithFallback(text, sl, tl);
}

// Papago (single) - real implementation
async function translatePapagoSingle(text, sl, tl, strict = false, pivoted = false) {
  if (!text || text.trim().length < 2) return text;
  if (engineBans["papago"] && engineBans["papago"] > Date.now()) {
    if (strict) throw Object.assign(new Error('Papago is cooling down'), { code: 'PAPAGO_UNAVAILABLE' });
    return text;
  }
  try {
    const src = !sl || sl === "auto" ? "auto" : sl;
    // Papago's Portuguese pairs require English as the other language.
    // https://help.naver.com/service/16448/contents/17747?lang=en&osType=PC
    const target = /^pt(?:[-_]|$)/i.test(tl) ? 'pt' : tl;
    const source = /^pt(?:[-_]|$)/i.test(src) ? 'pt' : src;
    if (!pivoted && ((target === 'pt' && !['auto', 'en', 'pt'].includes(source)) ||
      (source === 'pt' && !['en', 'pt'].includes(target)))) {
      const intermediate = await translatePapagoSingle(text, source, 'en', true, true);
      if (!intermediate || intermediate.trim() === text.trim()) {
        if (strict) throw Object.assign(new Error('Papago pivot returned unchanged source'), {code:'PAPAGO_PIVOT_UNCHANGED'});
        return text;
      }
      return await translatePapagoSingle(intermediate, 'en', target, strict, true);
    }
    const body = new URLSearchParams({
      source, target, text: plainVoicedMarks(text),
      dict: "true", useGlossary: "false", honorific: "false", dictDisplay: "30"
    }).toString();
    // G1/G2 ponto 8/10 — Papago. Endpoint, headers e body preservados; só o
    // socket passa pelo gateway. O shape {status, body} é o mesmo que o
    // ProviderHttp devolve, então o tratamento abaixo não mudou.
    const raw = await ProviderHttp.post({
      url: "https://papago.naver.com/api/text/translation",
      providerKey: "papago",
      rejectOnErrorStatus: true,
      body: body,
      timeoutMs: 15000,
      headers: {
        "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
        "User-Agent": getRandomUA(),
        "Referer": "https://papago.naver.com/",
        "Accept": "application/json"
      },
    });
    if (raw.status === 429 || raw.status === 302) {
      engineBans["papago"] = Date.now() + 30 * 1000;
      if (strict) throw Object.assign(new Error('Papago temporarily unavailable: HTTP ' + raw.status), { code: 'PAPAGO_UNAVAILABLE' });
      return text;
    }
    if (raw.status !== 200) {
      if (strict) throw new Error('Papago returned HTTP ' + raw.status);
      return text;
    }
    const j = JSON.parse(raw.body);
    const detected = j && j.srcLangType;
    if (!pivoted && source === 'auto' && target === 'pt' &&
      typeof detected === 'string' && /^[a-z]{2}(?:-[A-Za-z]+)?$/.test(detected) &&
      !['en', 'pt', 'auto'].includes(detected)) {
      return await translatePapagoSingle(text, detected, target, strict, false);
    }
    const tr = j && j.translatedText;
    if (strict && (typeof tr !== 'string' || !tr.trim())) throw new Error('Papago returned no translated text');
    if (tr && tr !== text) return fixTranslation(text, tr);
    return text;
  } catch (e) {
    if (strict) throw e;
    if (global.log) global.log("debug", "[Papago] Erro: " + e.message);
    return text;
  }
}

// MyMemory (single) - real implementation
async function translateMyMemoryOne(text, sl, tl) {
  if (!text || text.trim().length < 2) return text;
  if (engineBans["mymemory"] && engineBans["mymemory"] > Date.now()) return text;
  try {
    const src = sl === "auto" ? detectLang(text) : sl;
    const url = "https://api.mymemory.translated.net/get?q=" + encodeURIComponent(text) + "&langpair=" + encodeURIComponent(src) + "%7C" + encodeURIComponent(tl);
    // G1/G2 ponto 9/10 — MyMemory. GET; shape {status, body} preservado.
    const raw = await ProviderHttp.get({
      url,
      providerKey: "mymemory",
      timeoutMs: 10000,
      options: { headers: { "User-Agent": getRandomUA() } },
    });
    if (raw.status === 429) {
      engineBans["mymemory"] = Date.now() + 30 * 1000;
      return text;
    }
    if (raw.status !== 200) return text;
    const j = JSON.parse(raw.body);
    if (j.responseStatus !== 200) return text;
    const tr = j.responseData && j.responseData.translatedText;
    if (tr && /MYMEMORY WARNING/i.test(tr)) {
      engineBans["mymemory"] = Date.now() + 30 * 1000;
      return text;
    }
    if (tr && tr !== text && tr.length > 0) return fixTranslation(text, tr);
    return text;
  } catch (e) {
    if (global.log) global.log("debug", "[MyMemory] Erro: " + e.message);
    return text;
  }
}

// Yandex (single) - real implementation
async function translateYandexSingle(text, sl, tl) {
  if (!text || text.trim().length < 2) return text;
  if (engineBans["yandex"] && engineBans["yandex"] > Date.now()) return text;
  try {
    const src = sl === "auto" ? detectLang(text) : sl;
    const qs = new URLSearchParams({ key: "dummy", lang: src + "-" + tl, text: text }).toString();
    // G1/G2 ponto 10/10 — Yandex. GET; shape {status, body} preservado.
    const raw = await ProviderHttp.get({
      url: "https://translate.yandex.net/api/v1.5/tr.json/translate?" + qs,
      providerKey: "yandex",
      timeoutMs: 10000,
      options: { headers: { "User-Agent": getRandomUA() } },
    });
    if (raw.status === 429 || raw.status === 302) {
      engineBans["yandex"] = Date.now() + 30 * 1000;
      return text;
    }
    if (raw.status !== 200) return text;
    const j = JSON.parse(raw.body);
    const tr = j.text && j.text[0];
    if (tr && tr !== text) return fixTranslation(text, tr);
    return text;
  } catch (e) {
    if (global.log) global.log("debug", "[Yandex] Erro: " + e.message);
    return text;
  }
}

function clearEngineBans() {
  engineBans = {};
  bingRefusal = null;
}

module.exports = {
  plainVoicedMarks,
  microsoftLang,
  mergeBatchResults,
  translateDeepLBatchUnique,
  deeplLang,
  rotationProvidersFor,
  bingAngleOut,
  bingAngleBack,
  translateBatch,
  translateSingle,
  translateGoogleMobileSingle,
  translateBingBatch: (texts, sl, tl) => translateBatch(texts, sl, tl, "bing", [], null, {}),
  translateBingSingle,
  translatePapagoSingle,
  translateMyMemoryOne,
  translateYandexSingle,
  translateDeepL,
  translateLlm,
  llmConfigProblem,
  DEFAULT_ANTHROPIC_MODEL,
  getAvailableEngines,
  triggerSmartSwitch,
  limitConcurrency,
  clearEngineBans,
  fixTranslation,
  providerStatsStore
};

