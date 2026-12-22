'use strict';

// One cancellation signal per translation job. The code that translates asks
// isCancelled() at its safe stopping points; the signal follows the job through
// its asynchronous calls, so cancelling one job never stops another one.
const { AsyncLocalStorage } = require('async_hooks');
const store = new AsyncLocalStorage();
const signals = new Map();

function run(jobId, operation) {
  const signal = { cancelled: false };
  signals.set(jobId, signal);
  return store.run(signal, async () => {
    try { return await operation(); }
    finally { if (signals.get(jobId) === signal) signals.delete(jobId); }
  });
}

function request(jobId) {
  const signal = signals.get(jobId);
  if (!signal) return false;
  signal.cancelled = true;
  return true;
}

function isCancelled() {
  return require('./shutdownCoordinator').isShuttingDown() || store.getStore()?.cancelled === true;
}

function throwIfCancelled() {
  if (isCancelled()) throw Object.assign(new Error('Translation cancelled'), { code: 'TRANSLATION_CANCELLED' });
}

module.exports = { run, request, isCancelled, throwIfCancelled };
