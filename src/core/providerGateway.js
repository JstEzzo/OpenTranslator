/**
 * OpenTranslator — ProviderGateway
 * Porta única e unificada de entrada para todas as requisições de rede aos provedores.
 * 
 * Regra Arquitetural Obrigatória:
 * Nenhuma função pode abrir socket HTTP para um provedor sem passar por:
 * ProviderGateway.executeRequest(providerKey, requestFn, options)
 * que obrigatoriamente valida o Circuit Breaker antes de qualquer chamada.
 */

const GlobalCircuitBreaker = require("./globalCircuitBreaker");
const ProviderErrorClassifier = require("./providerErrorClassifier");

class ProviderGatewayBlockedError extends Error {
  constructor(providerKey, check) {
    super(`[GATEWAY_BLOCKED] CIRCUIT_BREAKER_OPEN: Provedor '${providerKey}' bloqueado pelo Circuit Breaker (${check.reason || check.state}).`);
    this.name = "ProviderGatewayBlockedError";
    this.providerKey = providerKey;
    this.circuitCheck = check;
    this.blocked = true;
  }
}

class ProviderGateway {
  static async executeRequest(providerKey, requestFn, options = {}) {
    // Papago and Bing: one request at a time with a minimum spacing, so the
    // free endpoints are not hammered (Bing had no limit and took almost all
    // of the rotation's work in the limiter benchmark).
    if (providerKey === 'papago' || providerKey === 'bing') {
      const name = providerKey;
      const previous = this[name + 'Queue'] || Promise.resolve();
      const task = previous.catch(() => {}).then(async () => {
        const check = GlobalCircuitBreaker.getInstance().canExecute(providerKey, { reserveProbe: false });
        if (!check.allowed) throw new ProviderGatewayBlockedError(providerKey, check);
        const minimum = this[name + 'MinIntervalMs'] ?? (name === 'bing' ? 500 : 1000);
        const wait = Math.max(0, (this[name + 'LastStart'] || 0) + minimum - Date.now());
        if (wait) await new Promise(resolve => setTimeout(resolve, wait));
        this[name + 'LastStart'] = Date.now();
        return this._executeRequest(providerKey, requestFn, options);
      });
      this[name + 'Queue'] = task.then(() => {}, () => {});
      return task;
    }
    if (String(providerKey).startsWith('google:')) {
      const previous = this.googleQueue || Promise.resolve();
      const task = previous.catch(() => {}).then(async () => {
        const cb = GlobalCircuitBreaker.getInstance();
        const check = cb.canExecute(providerKey, { reserveProbe: false });
        if (!check.allowed) throw new ProviderGatewayBlockedError(providerKey, check);
        const minimum = this.googleMinIntervalMs ?? 3000;
        const wait = Math.max(0, (this.googleLastStart || 0) + (this.googleSpacingMs ?? minimum) - Date.now());
        if (wait) await new Promise(resolve => setTimeout(resolve, wait));
        this.googleLastStart = Date.now();
        const health = cb.getProviderHealth(providerKey);
        // Slow down while 429s keep coming; a successful request resets
        // consecutive429, so one old 429 does not slow the rest of the job.
        const pressure = Math.min(5, 1 + health.consecutive429);
        // This is a conservative application budget, not a provider quota.
        const textDelay = Math.max(0, Number(options.requestCharacters) || 0) * 1000 / 200;
        this.googleSpacingMs = Math.max(minimum * pressure, textDelay) * this.googleBackoff();
        return this._executeRequest(providerKey, requestFn, options);
      });
      this.googleQueue = task.then(() => {}, () => {});
      return task;
    }
    return this._executeRequest(providerKey, requestFn, options);
  }

  // Audit 2026-12-14: Google answers a fast pace with a CAPTCHA page and a
  // 5-minute pause, with no 429 before it, so the 429 pressure never slowed it
  // down. Each CAPTCHA now makes Google's requests 1.5x further apart (up to 4x)
  // for the rest of the session; every 20 successful requests take 10% of that
  // back, so a session that stops being blocked returns to the normal pace.
  static googleBackoff() { return this.googleBackoffFactor || 1; }
  static noteGoogleOutcome(providerKey, type) {
    if (!String(providerKey).startsWith('google:')) return;
    if (type === 'CAPTCHA_OR_BLOCK') {
      this.googleBackoffFactor = Math.min(4, this.googleBackoff() * 1.5);
      this.googleSuccesses = 0;
      global.log && global.log('info', `[Google] Bloqueio recebido; os próximos pedidos ao Google ficam ${this.googleBackoffFactor.toFixed(1)}x mais espaçados.`);
    } else if (!type && this.googleBackoff() > 1 && ++this.googleSuccesses >= 20) {
      this.googleSuccesses = 0;
      this.googleBackoffFactor = Math.max(1, this.googleBackoff() * 0.9);
    }
  }

  static async _executeRequest(providerKey, requestFn, options = {}) {
    if (require("./shutdownCoordinator").isShuttingDown()) { const error=new Error("Translation cancelled during shutdown");error.code="TRANSLATION_CANCELLED";throw error; }
    const cb = GlobalCircuitBreaker.getInstance();
    const check = cb.canExecute(providerKey);

    if (!check.allowed) {
      const err = new ProviderGatewayBlockedError(providerKey, check);
      throw err;
    }

    cb.recordRequestStart(providerKey);
    try {
      const result = await requestFn(check);
      const status = result && (result.status || result.statusCode);
      if (status >= 400 || status === 302) {
        const classified = ProviderErrorClassifier.classify(null, {
          statusCode: status, headers: result.headers, body: typeof result.body === 'string' ? result.body : ''
        });
        cb.recordError(providerKey, classified);
        this.noteGoogleOutcome(providerKey, classified && classified.type);
      } else {
        cb.recordSuccess(providerKey);
        this.noteGoogleOutcome(providerKey, null);
      }
      return result;
    } catch (err) {
      const classified = ProviderErrorClassifier.classify(err, { statusCode: err.statusCode || err.status, headers: err.headers, body: err.body });
      cb.recordError(providerKey, classified);
      this.noteGoogleOutcome(providerKey, classified && classified.type);
      throw err;
    } finally {
      cb.recordRequestEnd(providerKey);
    }
  }

  static canExecute(providerKey) {
    return GlobalCircuitBreaker.getInstance().canExecute(providerKey);
  }
}

module.exports = ProviderGateway;
module.exports.ProviderGatewayBlockedError = ProviderGatewayBlockedError;
