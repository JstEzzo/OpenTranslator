/**
 * OpenTranslator — ProviderErrorClassifier
 * Classificador central de erros de provedores HTTP/API.
 */

const responseEvents = new WeakMap();

// Audit 2026-12-06 (A-20): an HTTP status is read from the structured
// statusCode first. A message is trusted only when the number is written as a
// status ("HTTP 503", "status 401", "statusCode: 429"), never as a fragment of
// another number: "timeout de 15000ms" is not a 500 and "4010ms" is not a 401.
const MESSAGE_STATUS = /\b(?:HTTP(?:\/\d(?:\.\d)?)?|status(?:\s*code)?|statusCode)\s*[:=]?\s*(\d{3})(?!\d)/i;
function messageStatus(msg) {
  const match = MESSAGE_STATUS.exec(msg || '');
  return match ? Number(match[1]) : undefined;
}
const NETWORK_TOKENS = ["ECONNRESET", "ECONNREFUSED", "ETIMEDOUT", "ENOTFOUND", "EPIPE", "ECONNABORTED", "EAI_AGAIN", "timeout", "socket hang up"];
let nextEvent = 0;
class ProviderErrorClassifier {
  static classify(err, response = {}) {
    const structuredStatus = response.statusCode || (err && err.statusCode);
    const body = (response.body || (err && err.body) || "").toString();
    const msg = (err && err.message) || "";
    const status = structuredStatus || messageStatus(msg);
    // A dropped connection or a timeout without any HTTP status is a network
    // failure, whatever digits its message carries.
    if (!status && NETWORK_TOKENS.some(tok => msg.toLowerCase().includes(tok.toLowerCase()) || (err && err.code === tok))) {
      return {
        type: "NETWORK_ERROR",
        isNetwork: true,
        message: `Falha de rede/timeout: ${err && err.code ? err.code : msg}`
      };
    }

    // Google answers a blocked connection with HTTP 429 *and* a "Sorry..." /
    // "unusual traffic" CAPTCHA page. That is a block of the connection, not a
    // request-size limit, so it is classified as CAPTCHA_OR_BLOCK below.
    // Audit 2026-12-06: only a page can be a block page. A JSON answer echoes
    // the game's text, and "Sorry..." is a common line of dialogue: it made a
    // valid translation read as a CAPTCHA and paused Google for 5 minutes.
    const jsonAnswer = /^\s*[[{]/.test(body);
    const blockPage = !jsonAnswer && (body.includes("CAPTCHA") || body.includes("unusual traffic") || body.includes("Sorry..."));

    // 1. RATE LIMIT (429)
    if (!blockPage && (status === 429 || msg.toLowerCase().includes("too many requests") || body.includes("Too Many Requests"))) {
      let retryAfterMs = 15 * 1000; // 15s adaptive default, NOT 10 minutes!
      let retryAfterProvided = false;
      const headers = response.headers || (err && err.headers);
      const retryAfter = headers && (typeof headers.get === 'function'
        ? headers.get('retry-after') : headers['retry-after'] ?? headers['Retry-After']);
      if (retryAfter !== undefined && retryAfter !== null) {
        const text = String(retryAfter).trim();
        const delay = /^\d+(?:\.\d+)?$/.test(text) ? Number(text) * 1000 : Date.parse(text) - Date.now();
        if (Number.isFinite(delay) && delay >= 0) {
          retryAfterMs = Math.ceil(delay);
          retryAfterProvided = true;
        }
      }
      let eventId;
      if (headers && typeof headers === 'object') {
        if (!responseEvents.has(headers)) responseEvents.set(headers, ++nextEvent);
        eventId = responseEvents.get(headers);
      }
      return {
        type: "RATE_LIMITED",
        eventId,
        statusCode: 429,
        isRateLimit: true,
        retryAfterMs,
        retryAfterProvided,
        retryAfterSec: Math.round(retryAfterMs / 1000),
        message: `HTTP 429 Too Many Requests (Rate limit temporário; espera: ${Math.round(retryAfterMs / 1000)}s)`
      };
    }

    // 2. CAPTCHA / BLOCK (302)
    if (status === 302 || blockPage) {
      const headers = response.headers || (err && err.headers);
      let eventId;
      if (headers && typeof headers === 'object') {
        if (!responseEvents.has(headers)) responseEvents.set(headers, ++nextEvent);
        eventId = responseEvents.get(headers);
      }
      return {
        type: "CAPTCHA_OR_BLOCK",
        eventId,
        statusCode: status || 302,
        isBlock: true,
        message: "Bloqueio ou redirecionamento para CAPTCHA detectado"
      };
    }

    // 3. AUTH (401 / 403)
    if (status === 401 || status === 403 || msg.includes("API key") || body.includes("Unauthorized")) {
      return {
        type: "AUTH_ERROR",
        statusCode: status || 401,
        isAuth: true,
        message: `Erro de autenticação/credencial (HTTP ${status || 401})`
      };
    }

    // 4. PAYLOAD TOO LARGE (413 / 414)
    if (status === 413 || status === 414 || msg.includes("URI Too Long") || msg.includes("Payload Too Large")) {
      return {
        type: "PAYLOAD_TOO_LARGE",
        statusCode: status || 414,
        isPayload: true,
        message: `Payload ou URI excedeu o limite do provedor (HTTP ${status || 414})`
      };
    }

    // 5. SERVER ERROR (500 - 504)
    if (status >= 500 && status <= 504) {
      return {
        type: "SERVER_ERROR",
        statusCode: status || 500,
        isServer: true,
        message: `Servidor do provedor indisponível ou com erro interno (HTTP ${status || 500})`
      };
    }

    // 6. NETWORK ERROR
    if (NETWORK_TOKENS.some(tok => msg.toLowerCase().includes(tok.toLowerCase()) || (err && err.code === tok))) {
      return {
        type: "NETWORK_ERROR",
        isNetwork: true,
        message: `Falha de rede/timeout: ${err && err.code ? err.code : msg}`
      };
    }

    // 7. INVALID PROVIDER RESPONSE
    if (msg.includes("Resposta inválida") || msg.includes("JSON") || (typeof response.body === "string" && response.body.trim().length === 0 && status === 200) || response.emptyResponse) {
      return {
        type: "INVALID_PROVIDER_RESPONSE",
        isInvalidResponse: true,
        message: "Resposta do provedor vazia, corrompida ou incompatível"
      };
    }

    return {
      type: "UNKNOWN_ERROR",
      message: msg || "Erro desconhecido"
    };
  }
}

module.exports = ProviderErrorClassifier;
