'use strict';
// Rotation across the free online services ("multi" provider).
//
// Each service gets its own worker; the workers take small groups of texts
// from one shared queue, so every service only sees part of the game and the
// job runs on all of them at the same time. When a service blocks (429,
// CAPTCHA page, circuit breaker open), its worker stops taking work until the
// service's pause ends and its unfinished texts go back to the queue for the
// others. When every service is blocked the job waits for the first one to
// come back; it gives up only after `maxWaitMs` of all services blocked, and
// what was translated stays in the cache for a later resume. A blocked service
// is never forced: it is only tried again after its own pause.

const DEFAULT_PROVIDERS = ['google', 'bing', 'papago'];
const BREAKER_KEYS = { google: 'google:gtx', bing: 'bing', papago: 'papago' };
const NAMES = { google: 'Google', bing: 'Bing', papago: 'Papago' };
const GROUP_SIZE = 30;              // unique texts per piece of work
const DEFAULT_BLOCK_MS = 60 * 1000; // when the service gives no pause length
const DEFAULT_MAX_WAIT_MS = 60 * 60 * 1000;
const IDLE_MS = 200;

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const sourceKey = row => (row.tokens && row.tokens.length && typeof row.protectedText === 'string')
  ? row.protectedText : (row.clean || row.original || '');

// Rows with the same source stay in the same group, so one text is always
// translated once, by one service.
function groupRows(rows, size = GROUP_SIZE) {
  const bySource = new Map();
  for (const row of rows) {
    const key = sourceKey(row);
    if (!bySource.has(key)) bySource.set(key, []);
    bySource.get(key).push(row);
  }
  const groups = [];
  let current = [], sources = 0;
  for (const related of bySource.values()) {
    current.push(...related);
    if (++sources >= size) { groups.push(current); current = []; sources = 0; }
  }
  if (current.length) groups.push(current);
  return groups.map(group => ({ rows: group, tried: new Set() }));
}

/**
 * @param {Array} rows                 texts to translate ({id, clean, ...})
 * @param {Function} translateWith     (rows, provider) => Map id → translation, with
 *                                     .rateLimited / .cooldownUntil when the service blocked
 * @param {Object} [options]
 * @param {string[]} [options.providers]
 * @param {number}   [options.maxWaitMs]   longest time with every service blocked
 * @param {Function} [options.isCancelled]
 * @param {Object}   [options.breaker]     GlobalCircuitBreaker (pause lengths)
 * @param {Function} [options.log]
 */
async function translateRotating(rows, translateWith, options = {}) {
  const providers = (options.providers || DEFAULT_PROVIDERS).slice();
  const maxWaitMs = options.maxWaitMs ?? DEFAULT_MAX_WAIT_MS;
  const isCancelled = options.isCancelled || (() => false);
  const breaker = options.breaker || null;
  const log = options.log || (() => {});
  const results = new Map();
  results.fallbackAttempted = true; // the pipeline must not run its own Papago fallback again
  results.providerCounts = Object.fromEntries(providers.map(p => [p, 0]));
  results.rateLimited = false;
  results.unchangedIds = [];  // every service that could answer left them unchanged
  results.attemptedIds = [];
  if (!rows.length) return results;

  const queue = groupRows(rows, options.groupSize);
  const total = rows.length;
  const blockedUntil = new Map();
  let inFlight = 0;
  let allBlockedSince = null;
  let gaveUp = false;
  let lastProgress = 0;

  const pauseEnds = provider => {
    let until = blockedUntil.get(provider) || 0;
    if (breaker) {
      const health = breaker.canExecute(BREAKER_KEYS[provider] || provider, { reserveProbe: false });
      if (!health.allowed) until = Math.max(until, Date.now() + Math.max(1000, health.remainingMs || 0));
    }
    return until;
  };
  const available = provider => pauseEnds(provider) <= Date.now();
  const nextFor = provider => {
    const index = queue.findIndex(group => !group.tried.has(provider));
    return index < 0 ? null : queue.splice(index, 1)[0];
  };
  // A text that came back unchanged waits only for services that can answer
  // now. When the only services it has not tried are blocked, it stays
  // pending (a later resume tries again) instead of holding the job.
  const dropStuck = () => {
    for (let i = queue.length - 1; i >= 0; i--) {
      const group = queue[i];
      if (!group.tried.size || providers.some(p => !group.tried.has(p) && available(p))) continue;
      queue.splice(i, 1);
      results.unchangedIds.push(...group.rows.map(row => row.id));
    }
  };
  const finished = () => gaveUp || isCancelled() || (!queue.length && !inFlight);

  const progress = () => {
    if (Date.now() - lastProgress < 5000 && results.size < total) return;
    lastProgress = Date.now();
    const counts = providers.map(p => `${NAMES[p] || p} ${results.providerCounts[p]}`).join(', ');
    log('info', `[Revezamento] ${results.size}/${total} textos traduzidos (${counts}).`);
  };

  const worker = async provider => {
    while (!finished()) {
      if (!available(provider)) {
        if (providers.every(p => !available(p))) {
          if (allBlockedSince === null) {
            allBlockedSince = Date.now();
            const first = Math.min(...providers.map(pauseEnds));
            log('warn', `[Revezamento] Todos os serviços estão bloqueados; aguardando ${Math.ceil((first - Date.now()) / 1000)}s e continuando sozinho.`);
          } else if (Date.now() - allBlockedSince > maxWaitMs) {
            gaveUp = true;
            break;
          }
        }
        await sleep(Math.min(1000, Math.max(IDLE_MS, pauseEnds(provider) - Date.now())));
        continue;
      }
      const group = nextFor(provider);
      if (!group) { dropStuck(); await sleep(IDLE_MS); continue; }
      allBlockedSince = null;
      inFlight++;
      results.attemptedIds.push(...group.rows.map(row => row.id));
      let outcome;
      try {
        outcome = await translateWith(group.rows, provider);
      } catch (error) {
        if (error && error.code === 'TRANSLATION_CANCELLED') { inFlight--; queue.unshift(group); throw error; }
        outcome = new Map();
        outcome.rateLimited = /429|302|CAPTCHA|Rate Limit|CIRCUIT|BLOCKED|UNAVAILABLE/i.test(String(error && (error.code || error.message)));
        if (!outcome.rateLimited) log('warn', `[Revezamento] ${NAMES[provider] || provider}: ${error && error.message}`);
      }
      inFlight--;
      for (const row of group.rows) {
        const value = outcome && outcome.get ? outcome.get(row.id) : undefined;
        if (typeof value === 'string' && value.trim() && value.trim() !== (row.clean || row.original || '').trim()) {
          results.set(row.id, value);
          results.providerCounts[provider]++;
        }
      }
      const missing = group.rows.filter(row => !results.has(row.id));
      if (outcome && outcome.rateLimited) {
        const until = outcome.cooldownUntil ? new Date(outcome.cooldownUntil).getTime() : 0;
        blockedUntil.set(provider, until > Date.now() ? until : Date.now() + (options.defaultBlockMs ?? DEFAULT_BLOCK_MS));
        log('warn', `[Revezamento] ${NAMES[provider] || provider} bloqueou; os textos seguem nos outros serviços. Nova tentativa em ${Math.ceil((pauseEnds(provider) - Date.now()) / 1000)}s.`);
        // A block is not the texts' fault: they stay available to every service.
        if (missing.length) queue.unshift({ rows: missing, tried: group.tried });
      } else if (missing.length) {
        // No usable answer from this service: another service may do better.
        const tried = new Set(group.tried).add(provider);
        if (providers.some(p => !tried.has(p))) queue.push({ rows: missing, tried });
        else results.unchangedIds.push(...missing.map(row => row.id));
      }
      progress();
    }
  };

  await Promise.all(providers.map(worker));
  if (isCancelled()) {
    throw Object.assign(new Error('Translation cancelled; completed translations remain in cache'), { code: 'TRANSLATION_CANCELLED' });
  }
  const pending = queue.flatMap(group => group.rows);
  if (gaveUp || pending.length) {
    results.rateLimited = true;
    results.rateLimitError = 'Todos os serviços de tradução continuaram bloqueados.';
    log('warn', `[Revezamento] Todos os serviços continuaram bloqueados por ${Math.round(maxWaitMs / 60000)} min; ${pending.length} textos ficam pendentes. Retome depois: o que já foi traduzido fica no cache.`);
  }
  progress();
  return results;
}

module.exports = { translateRotating, groupRows, DEFAULT_PROVIDERS, GROUP_SIZE };
