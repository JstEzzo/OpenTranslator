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
        this.googleSpacingMs = Math.max(minimum * pressure, textDelay);
        return this._executeRequest(providerKey, requestFn, options);
      });
      this.googleQueue = task.then(() => {}, () => {});
      return task;
    }
    return this._executeRequest(providerKey, requestFn, options);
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
        cb.recordError(providerKey, ProviderErrorClassifier.classify(null, {
          statusCode: status, headers: result.headers, body: typeof result.body === 'string' ? result.body : ''
        }));
      } else {
        cb.recordSuccess(providerKey);
      }
      return result;
    } catch (err) {
      const classified = ProviderErrorClassifier.classify(err, { statusCode: err.statusCode || err.status, headers: err.headers, body: err.body });
      cb.recordError(providerKey, classified);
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
