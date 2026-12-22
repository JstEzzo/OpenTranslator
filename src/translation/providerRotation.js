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
const BREAKER_KEYS = { google: 'google:gtx', bing: 'bing', papago: 'papago', deepl: 'deepl' };
const NAMES = { google: 'Google', bing: 'Bing', papago: 'Papago', deepl: 'DeepL' };
const GROUP_SIZE = 30;              // unique texts per piece of work
// Audit 2026-12-06: Papago answers one text per request (two through English
// for pt), so a 30-text group kept it busy for minutes while Google, done
// with everything else, sat idle. Papago takes small pieces instead.
// Audit 2026-12-09: one group is now one Papago batch (see papagoBatchPlan.js),
// so the group matches the batch size instead of 4 texts per two requests.
// Audit 2026-12-10: Google takes up to 100 short texts per request (see
// googleAdaptiveBatch.js), so its piece of work matches that.
// Audit 2026-12-10: Bing without a key goes through Microsoft Edge's
// translator, which takes 200 texts per request (see translateMicrosoftEdge).
const PROVIDER_GROUP_SIZE = { papago: require('./papagoBatchPlan').BATCH_TEXTS, google: 100, bing: 200, deepl: 50 };
// Audit 2026-12-14: a text Bing gave back unchanged went to whichever service
// was free first, usually Papago (one text per request, minutes per group),
// while Google, which translated 25 of 30 such texts, was busy for seconds.
// A text one service already tried now goes to the first untried service in
// this order that is not paused; a slower one takes it only when the faster
// ones are paused, unavailable or have tried it too.
const RETRY_ORDER = ['google', 'deepl', 'microsoft', 'bing', 'papago'];
const DEFAULT_BLOCK_MS = 60 * 1000; // when the service gives no pause length
const DEFAULT_MAX_WAIT_MS = 60 * 60 * 1000;
// A text waits for a paused service only when the pause ends this soon;
// a longer pause leaves it pending, with the time work can resume.
const DEFAULT_SHORT_PAUSE_MS = 60 * 1000;
const IDLE_MS = 200;
// Audit 2026-12-06: once the other services had nothing left, the texts they
// had rejected went to Papago four at a time, at about 26 s a request: on Ah,
// Ghost the job sat for 5 minutes with no progress while Google waited idle.
// After the others finish, the last busy service gets this long; what is left
// stays pending for the coverage second pass instead of holding the job.
const DEFAULT_TAIL_BUDGET_MS = 45 * 1000;

// Audit 2026-12-06: a service that cannot work for the rest of the job (no
// key, rejected key, disabled) is told apart from one that is only paused.
function unavailableReason(error) {
  if (!error) return null;
  if (error.code === 'PROVIDER_NOT_CONFIGURED') return 'NOT_CONFIGURED';
  if (error.code === 'PROVIDER_REQUEST_REJECTED') return 'REQUEST_REJECTED';
  if (error.code === 'AUTH_ERROR' || error.statusCode === 401 || error.statusCode === 403
    || /\bHTTP 40[13]\b|AUTH_ERROR/.test(String(error.message || ''))) return 'AUTH_ERROR';
  return null;
}

const UNAVAILABLE_LOG_MS = 30 * 60 * 1000;
const unavailableLogged = new Map();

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

// Rows some services already tried (an earlier pass) start with those
// services marked, so only the others are asked.
function groupRowsTried(rows, size, triedBefore) {
  if (!triedBefore || !triedBefore.size) return groupRows(rows, size);
  const byTried = new Map();
  for (const row of rows) {
    const tried = [...(triedBefore.get(row.id) || [])].sort();
    const key = tried.join(',');
    if (!byTried.has(key)) byTried.set(key, { tried, rows: [] });
    byTried.get(key).rows.push(row);
  }
  const out = [];
  for (const { tried, rows: part } of byTried.values())
    for (const group of groupRows(part, size)) out.push({ rows: group.rows, tried: new Set(tried) });
  return out;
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
 * @param {number}   [options.shortPauseMs] longest pause a stuck text waits for
 * @param {Function} [options.now]          clock (tests)
 * @param {Function} [options.sleep]        timer (tests)
 * @param {number}   [options.tailBudgetMs] how long the last busy service may
 *                                          keep the job once the others finished
 *
 * The result also says why texts are left: `pausedProviders` and
 * `resumeAt` (ISO, earliest end of a pause that held texts back) for a
 * temporary pause, `unavailableProviders` for services that cannot work
 * for this job at all (no resume time: they need configuration).
 */
async function translateRotating(rows, translateWith, options = {}) {
  const providers = (options.providers || DEFAULT_PROVIDERS).slice();
  const maxWaitMs = options.maxWaitMs ?? DEFAULT_MAX_WAIT_MS;
  const isCancelled = options.isCancelled || (() => false);
  const breaker = options.breaker || null;
  const log = options.log || (() => {});
  const now = options.now || Date.now;
  const wait = options.sleep || sleep;
  const shortPauseMs = options.shortPauseMs ?? DEFAULT_SHORT_PAUSE_MS;
  const tailBudgetMs = options.tailBudgetMs ?? DEFAULT_TAIL_BUDGET_MS;
  const results = new Map();
  results.fallbackAttempted = true; // the pipeline must not run its own Papago fallback again
  results.providerCounts = Object.fromEntries(providers.map(p => [p, 0]));
  results.rateLimited = false;
  results.unchangedIds = [];  // every service that could answer left them unchanged
  results.attemptedIds = [];
  // Audit 2026-12-14: texts left by the tail cut were filed as "unchanged by
  // every service" although the slower services never saw them, and the
  // pipeline then skipped them in the second pass (2475 English lines of an
  // MV game stayed in English: Bing echoed them, Google never got them).
  // They are "deferred" now, with the services that already tried them.
  results.deferredIds = [];
  results.deferredTried = new Map();
  // Texts that every service that tried (two or more) gave back unchanged:
  // the pipeline may keep them as they are when they are not prose ("Ah!").
  results.echoedIds = [];
  // Audit 2026-12-14: in the second pass the services of the first pass were
  // known as "tried" but not as "echoed", so "every service echoed it" never
  // held and "Ah!" stayed pending. Echoes of the first pass come along now.
  const echoes = new Map(options.echoesBefore || []);
  results.deferredEchoes = new Map();
  results.pausedProviders = [];
  results.unavailableProviders = [];
  results.resumeAt = null;
  if (!rows.length) return results;

  const queue = groupRowsTried(rows, options.groupSize, options.triedBefore);
  const total = rows.length;
  const blockedUntil = new Map();
  let inFlight = 0;
  let allBlockedSince = null;
  let gaveUp = false;
  let lastProgress = 0;
  const unavailable = new Map();   // provider -> reason, for the whole job
  const heldBack = new Map();      // provider -> pause end that left texts pending
  const waitingLogged = new Set();

  const markUnavailable = (provider, reason) => {
    if (unavailable.has(provider)) return;
    unavailable.set(provider, reason);
    // Said once per provider and reason for a while: a job calls the rotation
    // many times, and the same warning on every call buried the other lines.
    const key = provider + '|' + reason;
    if (now() - (unavailableLogged.get(key) ?? -Infinity) < UNAVAILABLE_LOG_MS) return;
    unavailableLogged.set(key, now());
    const hint = provider === 'bing' && reason === 'REQUEST_REJECTED'
      ? ' Para usar o Bing, informe uma chave do Microsoft Translator nas configurações.' : '';
    log('warn', `[Revezamento] ${NAMES[provider] || provider} não pode ser usado neste trabalho (${reason}); os textos seguem nos outros serviços.${hint}`);
  };
  const pauseEnds = provider => {
    if (unavailable.has(provider)) return Infinity;
    let until = blockedUntil.get(provider) || 0;
    if (breaker) {
      const key = BREAKER_KEYS[provider] || provider;
      const health = breaker.canExecute(key, { reserveProbe: false });
      if (!health.allowed) {
        const state = breaker.getProviderHealth ? breaker.getProviderHealth(key).state : null;
        if (state === 'AUTH_ERROR' || state === 'DISABLED' || state === 'NOT_CONFIGURED') {
          markUnavailable(provider, state);
          return Infinity;
        }
        until = Math.max(until, now() + Math.max(1000, health.remainingMs || 0));
      }
    }
    return until;
  };
  const available = provider => pauseEnds(provider) <= now();
  const usable = () => providers.filter(p => !unavailable.has(p));
  const groupSizes = { ...PROVIDER_GROUP_SIZE, ...(options.providerGroupSizes || {}) };
  const rank = p => { const i = RETRY_ORDER.indexOf(p); return i < 0 ? RETRY_ORDER.length : i; };
  const fasterWaiting = (group, provider) => group.tried.size > 0 &&
    usable().some(p => p !== provider && rank(p) < rank(provider) && !group.tried.has(p) && available(p));
  const nextFor = provider => {
    const index = queue.findIndex(group => !group.tried.has(provider) && !fasterWaiting(group, provider));
    if (index < 0) return null;
    const group = queue.splice(index, 1)[0];
    const limit = groupSizes[provider];
    if (!limit) return group;
    // Audit 2026-12-10: a service that takes more than one group per request
    // (Microsoft Edge: 200 texts) got 30-text groups, one request each. It now
    // takes following groups that the same services already tried, up to its
    // size; measured on 3,000 synthetic texts: 81 requests became ~15.
    const sameTried = other => other.tried.size === group.tried.size && [...other.tried].every(p => group.tried.has(p));
    let sources = new Set(group.rows.map(sourceKey)).size;
    for (let i = index; i < queue.length && sources < limit;) {
      const other = queue[i];
      const count = new Set(other.rows.map(sourceKey)).size;
      if (!sameTried(other) || other.tried.has(provider) || sources + count > limit) { i++; continue; }
      queue.splice(i, 1);
      group.rows.push(...other.rows);
      sources += count;
    }
    // The rest goes back where it was, for whichever service is free first.
    const [piece, ...rest] = groupRows(group.rows, limit);
    queue.splice(index, 0, ...rest.map(part => ({ rows: part.rows, tried: new Set(group.tried) })));
    return { rows: piece.rows, tried: group.tried };
  };
  // A text that came back unchanged waits only for services that can answer
  // it. A service on a short pause (shortPauseMs) is waited for; a longer
  // pause leaves the text pending with the time the service comes back; a
  // service unavailable for the job is not waited for at all.
  const dropStuck = () => {
    for (let i = queue.length - 1; i >= 0; i--) {
      const group = queue[i];
      if (!group.tried.size) continue;
      const untried = providers.filter(p => !group.tried.has(p));
      if (untried.some(available)) continue;
      const paused = untried.filter(p => !unavailable.has(p));
      const soon = paused.filter(p => pauseEnds(p) - now() <= shortPauseMs);
      if (soon.length) {
        const first = soon.reduce((a, b) => (pauseEnds(a) <= pauseEnds(b) ? a : b));
        if (!waitingLogged.has(first)) {
          waitingLogged.add(first);
          log('info', `[Revezamento] ${group.rows.length} textos aguardam ${NAMES[first] || first}, em pausa por mais ${Math.ceil((pauseEnds(first) - now()) / 1000)}s.`);
        }
        continue;
      }
      for (const p of paused) {
        const end = pauseEnds(p);
        if (Number.isFinite(end) && (!heldBack.has(p) || end < heldBack.get(p))) heldBack.set(p, end);
      }
      queue.splice(i, 1);
      results.unchangedIds.push(...group.rows.map(row => row.id));
    }
  };
  // The tail: some service is free and has nothing it has not tried, while
  // another still has work. Past the budget, groups no free service can take
  // are left pending, and from then on at once.
  const busy = new Set();
  let tailSince = null, tailCut = false;
  const hasWorkFor = p => queue.some(group => !group.tried.has(p));
  const checkTail = () => {
    if (!queue.length) { if (!inFlight) tailSince = null; return; }
    const done = usable().filter(p => available(p) && !busy.has(p) && !hasWorkFor(p));
    const working = usable().filter(p => busy.has(p) || hasWorkFor(p));
    if (!done.length || !working.length) { tailSince = null; return; }
    if (tailSince === null) tailSince = now();
    if (!tailCut && now() - tailSince < tailBudgetMs) return;
    let left = 0;
    for (let i = queue.length - 1; i >= 0; i--) {
      if (done.some(p => !queue[i].tried.has(p))) continue;
      const [group] = queue.splice(i, 1);
      for (const row of group.rows) {
        results.deferredIds.push(row.id); results.deferredTried.set(row.id, [...group.tried]);
        if (echoes.get(row.id)) results.deferredEchoes.set(row.id, echoes.get(row.id));
      }
      left += group.rows.length;
    }
    if (left) {
      const names = working.map(p => NAMES[p] || p).join(', ');
      log('info', `[Revezamento] Os outros serviços terminaram e só ${names} ainda tinha textos; ${left} textos ficam para a segunda passagem em vez de segurar o trabalho${tailCut ? '' : ` (limite de ${Math.round(tailBudgetMs / 1000)}s)`}.`);
    }
    tailCut = true;
  };
  const finished = () => gaveUp || isCancelled() || (!queue.length && !inFlight) || !usable().length;

  const progress = () => {
    if (now() - lastProgress < 5000 && results.size < total) return;
    lastProgress = now();
    const counts = providers.map(p => `${NAMES[p] || p} ${results.providerCounts[p]}`).join(', ');
    log('info', `[Revezamento] ${results.size}/${total} textos traduzidos (${counts}).`);
  };

  const worker = async provider => {
    while (!finished()) {
      if (unavailable.has(provider)) { dropStuck(); return; }
      if (!available(provider)) {
        if (unavailable.has(provider)) { dropStuck(); return; }
        if (usable().every(p => !available(p))) {
          if (allBlockedSince === null) {
            allBlockedSince = now();
            const first = Math.min(...usable().map(pauseEnds));
            log('warn', `[Revezamento] Todos os serviços estão bloqueados; aguardando ${Math.ceil((first - now()) / 1000)}s e continuando sozinho.`);
          } else if (now() - allBlockedSince > maxWaitMs) {
            gaveUp = true;
            break;
          }
        }
        await wait(Math.min(1000, Math.max(IDLE_MS, pauseEnds(provider) - now())));
        continue;
      }
      const group = nextFor(provider);
      if (!group) { dropStuck(); checkTail(); await wait(IDLE_MS); continue; }
      allBlockedSince = null;
      inFlight++;
      busy.add(provider);
      results.attemptedIds.push(...group.rows.map(row => row.id));
      let outcome;
      try {
        outcome = await translateWith(group.rows, provider);
      } catch (error) {
        if (error && error.code === 'TRANSLATION_CANCELLED') { inFlight--; busy.delete(provider); queue.unshift(group); throw error; }
        outcome = new Map();
        const reason = unavailableReason(error);
        if (reason) markUnavailable(provider, reason);
        else outcome.rateLimited = /429|302|CAPTCHA|Rate Limit|CIRCUIT|BLOCKED|UNAVAILABLE/i.test(String(error && (error.code || error.message)));
        if (!outcome.rateLimited && !reason) log('warn', `[Revezamento] ${NAMES[provider] || provider}: ${error && error.message}`);
      }
      if (unavailable.has(provider)) {
        // Not the texts' fault: they go back for the other services.
        inFlight--;
        busy.delete(provider);
        const missing = group.rows.filter(row => !results.has(row.id));
        if (missing.length) queue.unshift({ rows: missing, tried: new Set(group.tried).add(provider) });
        dropStuck();
        return;
      }
      inFlight--;
      busy.delete(provider);
      for (const row of group.rows) {
        const value = outcome && outcome.get ? outcome.get(row.id) : undefined;
        if (typeof value === 'string' && value.trim() && value.trim() !== (row.clean || row.original || '').trim()) {
          results.set(row.id, value);
          results.providerCounts[provider]++;
        }
      }
      const missing = group.rows.filter(row => !results.has(row.id));
      if (outcome && !outcome.rateLimited) {
        const echoed = new Set(outcome.unchangedIds || []);
        for (const row of missing) {
          const value = outcome.get ? outcome.get(row.id) : undefined;
          if (echoed.has(row.id) || (typeof value === 'string' && value.trim() === (row.clean || row.original || '').trim()))
            echoes.set(row.id, (echoes.get(row.id) || 0) + 1);
        }
      }
      if (outcome && outcome.rateLimited) {
        const until = outcome.cooldownUntil ? new Date(outcome.cooldownUntil).getTime() : 0;
        blockedUntil.set(provider, until > now() ? until : now() + (options.defaultBlockMs ?? DEFAULT_BLOCK_MS));
        waitingLogged.delete(provider);
        log('warn', `[Revezamento] ${NAMES[provider] || provider} bloqueou; os textos seguem nos outros serviços. Nova tentativa em ${Math.ceil((pauseEnds(provider) - now()) / 1000)}s.`);
        // A block is not the texts' fault: they stay available to every service.
        if (missing.length) queue.unshift({ rows: missing, tried: group.tried });
      } else if (missing.length) {
        // A one-word Latin text this service gave back unchanged is settled
        // (see scriptDetector.settlesOnOneEcho): it waits for no other service.
        const settled = missing.filter(row => (echoes.get(row.id) || 0) >= 1 &&
          require('../core/quality/scriptDetector').settlesOnOneEcho(row.clean || row.original));
        if (settled.length) {
          results.unchangedIds.push(...settled.map(row => row.id));
          results.echoedIds.push(...settled.map(row => row.id));
          const done = new Set(settled.map(row => row.id));
          missing.splice(0, missing.length, ...missing.filter(row => !done.has(row.id)));
        }
      }
      if (!(outcome && outcome.rateLimited) && missing.length) {
        // No usable answer from this service: another service may do better.
        const tried = new Set(group.tried).add(provider);
        // At the front: the next free service that has not tried it takes it now.
        if (usable().some(p => !tried.has(p))) queue.unshift({ rows: missing, tried });
        else {
          results.unchangedIds.push(...missing.map(row => row.id));
          // Two services or more gave it back unchanged and none translated it
          // (an answer refused by the checks is no translation).
          for (const row of missing) if ((echoes.get(row.id) || 0) >= 2) results.echoedIds.push(row.id);
        }
      }
      if (tailCut) checkTail();
      progress();
    }
  };

  await Promise.all(providers.map(worker));
  if (isCancelled()) {
    throw Object.assign(new Error('Translation cancelled; completed translations remain in cache'), { code: 'TRANSLATION_CANCELLED' });
  }
  const pending = queue.flatMap(group => group.rows);
  if (gaveUp || pending.length) {
    for (const p of usable()) {
      const end = pauseEnds(p);
      if (Number.isFinite(end) && end > now() && (!heldBack.has(p) || end < heldBack.get(p))) heldBack.set(p, end);
    }
  }
  results.unavailableProviders = [...unavailable].map(([provider, reason]) => ({ provider, reason }));
  results.pausedProviders = [...heldBack].map(([provider, until]) => ({ provider, until: new Date(until).toISOString() }));
  if (heldBack.size) results.resumeAt = new Date(Math.min(...heldBack.values())).toISOString();
  if (!usable().length && (pending.length || results.unchangedIds.length)) {
    results.unchangedIds.push(...pending.map(row => row.id));
    results.providerUnavailable = true;
    results.rateLimitError = 'Nenhum serviço de tradução pode ser usado neste trabalho (verifique a configuração).';
    log('warn', `[Revezamento] Nenhum serviço pode ser usado (${results.unavailableProviders.map(u => (NAMES[u.provider] || u.provider) + ': ' + u.reason).join(', ')}); ${results.unchangedIds.length} textos ficam pendentes.`);
  } else if (gaveUp || pending.length) {
    results.rateLimited = true;
    results.rateLimitError = 'Todos os serviços de tradução continuaram bloqueados.';
    const when = results.resumeAt ? ` Os serviços voltam a partir de ${results.resumeAt}.` : '';
    log('warn', `[Revezamento] Todos os serviços continuaram bloqueados por ${Math.round(maxWaitMs / 60000)} min; ${pending.length} textos ficam pendentes. Retome depois: o que já foi traduzido fica no cache.${when}`);
  } else if (results.unchangedIds.length && results.resumeAt) {
    log('info', `[Revezamento] ${results.unchangedIds.length} textos ficam pendentes até um serviço pausado voltar (a partir de ${results.resumeAt}).`);
  }
  progress();
  return results;
}

module.exports = { translateRotating, groupRows, unavailableReason, DEFAULT_PROVIDERS, GROUP_SIZE, PROVIDER_GROUP_SIZE, DEFAULT_SHORT_PAUSE_MS, DEFAULT_TAIL_BUDGET_MS };
