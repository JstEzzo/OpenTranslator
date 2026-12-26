#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { parseArgs } = require('node:util');
const { setTimeout: delay } = require('node:timers/promises');
const { inspect, runningProcesses } = require('./inspection');

const ROOT = path.resolve(__dirname, '../..');
const options = {
  game: 'string', source: 'string', target: 'string', provider: 'string',
  offline: 'boolean', strict: 'boolean', 'allow-partial': 'boolean', 'allow-generic': 'boolean', json: 'boolean',
  output: 'string', resume: 'string', 'runtime-check': 'boolean', diagnostics: 'boolean',
  session: 'string', store: 'string', job: 'string', 'local-config': 'string', glossary: 'string', help: 'boolean',
  pid: 'string', executable: 'string', 'started-utc': 'string', 'evidence-dir': 'string', standalone: 'boolean',
  action: 'string', key: 'string', speed: 'string', maps: 'string', 'seconds-per-map': 'string', 'keep-current': 'boolean', 'game-updated': 'boolean', 'overwrite-changed': 'boolean', 'carry-from': 'string',
  imagens: 'boolean', conferir: 'boolean', input: 'string', 'output-dir': 'string'
};
const shared = ['json', 'output', 'help'];
const localeFlags = ['source', 'target'];
const translationFlags = [...localeFlags, 'provider', 'offline', 'strict', 'allow-partial', 'allow-generic',
  'runtime-check', 'local-config', 'glossary', 'imagens', 'resume'];
const commands = {
  detect: ['game'], analyze: ['game', 'diagnostics'],
  doctor: ['game', 'source', 'local-config', 'diagnostics'], 'dry-run': ['game', ...localeFlags],
  translate: ['game', ...translationFlags, 'standalone', 'keep-current', 'game-updated', 'carry-from', 'conferir', 'maps', 'seconds-per-map'], verify: ['game', 'job'],
  backups: ['game'], rollback: ['game', 'session', 'store', 'overwrite-changed'],
  compatibility: [], report: ['game', 'job'], cheats: ['game', 'action', 'key', 'speed'], runtime: ['game', 'action'],
  smoke: ['game', 'maps', 'seconds-per-map'],
  leftovers: ['game'], sobras: ['game'],
  'imagens-pasta': ['input', 'output-dir', ...localeFlags],
  observe: ['game', 'pid', 'executable', 'started-utc', 'evidence-dir', ...localeFlags]
};
const diagnosis = {
  FAILED_EXTRACTION: ['extraction', 'engine adapter and resource parser'],
  NO_DISPLAY_TEXT_FOUND: ['extraction', 'source inventory and display-text classifier'],
  OFFLINE_TRANSLATION_DISABLED: ['provider', 'offline translation was removed; use --provider google'],
  INCOMPLETE_RATE_LIMITED: ['provider', 'persisted job and selected provider limits'],
  TRANSLATION_SOURCE_ALREADY_MODIFIED: ['source', 'original backup and selected game folder'],
  FAILED_QA: ['validation', 'translation quality and placeholder integrity'],
  GAME_RUNNING: ['preflight', 'game process paths'],
  INCOMPLETE: ['coverage', 'pending texts and scope of the inventory'],
  CANCELLED: ['interruption', 'job checkpoint and any recovery session']
};

function help() {
  return [
    'Usage: opentranslator <command> [options]',
    ...Object.entries(commands).map(([command, flags]) =>
      '  ' + command + ' ' + [...flags, ...shared].map(flag =>
        '[' + '--' + flag + (options[flag] === 'string' ? ' VALUE' : '') + ']').join(' ')),
    'Exit codes: 0 success, 2 usage, 3 partial or unverified, 4 failed, 5 nothing translated (zero texts or',
    '  engine without adapter), 130 cancelled. --allow-generic uses the generic .txt/.json scan for such engines.',
    'translate takes --game more than once to translate several games in a row; without --json it prints a summary in Portuguese.',
    'translate runs inside the open OpenTranslator app (same job, window and log; port from OPENT_APP_PORT or',
    '  PORT, default 8080); --standalone, or no open app, runs it in this process. Ctrl+C on an app job stops',
    '  following it; the job keeps running in the app.',
    'Translation defaults: the app configuration (provider, source, target), else google, auto, pt-BR; strict.',
    'translate --conferir: afterwards rereads the texts in the game and runs smoke (RPG Maker MV/MZ and Ren\'Py).',
    'translate --imagens: also reads the pictures (PNG); a new preview waits for approval in the app before it is applied.',
    'imagens-pasta --input FOLDER [--output-dir NEW]: translates a folder of pictures (JPG/PNG/WebP). Each subfolder gets a sibling "NAME traduzido" inside FOLDER; with --output-dir everything goes there. Originals are only read; a page translated before is kept if the new try fails.',
    'verify and report without --job use the latest translation of --game.',
    'rollback with --game alone undoes every translation of the game; --session (and --store) undoes one.',
    'Offline translation was disabled.',
    '--runtime-check requires runtime evidence and keeps it unverified until observed.',
    'Report output uses Markdown for .md and JSON otherwise.',
    'smoke [--maps 1-20,35] [--seconds-per-map 2]: RPG Maker MV/MZ. Opens the game in a temporary folder (saves off),',
    '  visits every map and lists script errors. The game folder is not changed. Ren\'Py: the game\'s own engine',
    '  reads the translation files in a temporary folder and names the lines it refuses.',
    'cheats --action install|remove|status: in-game cheat panel for RPG Maker MV/MZ (F8, or --key) and Godot 4 (F8; F7 speed).',
    '  Unity (Mono): hold Ctrl to walk faster; Ctrl and + / - change it, or --speed 1 to 4 (2 by default).',
    '  translate installs it too; remove takes it out without touching the translation or saves.',
    'runtime --action install|remove|status: Godot games with an encrypted pack. The layer records the text the',
    '  running game shows; translate then translates it and the game shows it at once. remove restores the game.'
  ].join('\n');
}

function usage(message) {
  return Object.assign(new Error(message), { usage: true });
}

function gamePath(value, required = true) {
  if (!value && !required) return null;
  if (!value) throw usage('--game is required.');
  const game = fs.realpathSync(value);
  if (!fs.statSync(game).isDirectory()) throw usage('--game must point to a directory.');
  return game;
}

function reportFor(jobId, game, knownJob) {
  if (!jobId) {
    if (!game) throw usage('--job or --game is required.');
    // The latest translation that wrote something in this game.
    const latest = require('../core/gameService').listJobs(game).jobs.find(job => !job.active && Number(job.appliedCount) > 0);
    if (!latest) throw usage('This game has no finished translation to report.');
    jobId = latest.id;
  }
  // An app job comes from the app itself; this process only reads its checkpoint.
  const found = knownJob ? { ok: true, job: knownJob } : require('../core/gameService').getJob(jobId);
  if (!found.ok || (game && game !== found.job.gameDir)) throw usage('Job not found for the selected game.');
  const { job } = found;
  const result = require('../core/jobs/jobSystem').loadCheckpoint(jobId)?.result;
  const certificate = result?.certificate;
  const status = result?.status || job.resultStatus || job.state;
  let outcome = 'FAILED';
  // Audit 2026-12-06 (A-05/A-09): the pipeline's own outcome comes first.
  if (['ZERO_TEXTS', 'UNSUPPORTED_ENGINE', 'NO_CHANGE_NEEDED'].includes(result?.outcome)) outcome = result.outcome;
  else if (certificate?.verification?.verified) {
    if (certificate.pendingCount > 0 || certificate.universeUnknown) outcome = 'PARTIAL';
    else if (certificate.runtimeStatus === 'RUNTIME_VERIFIED') outcome = 'COMPLETED_VERIFIED';
    else outcome = 'COMPLETED_DISK_ONLY';
  } else if (result?.status === 'INCOMPLETE' && certificate?.verification?.method && certificate.verification.present > 0) {
    // Audit 2026-12-15: part of it was found on disk and the rest is
    // pending (listed): that is a partial result, not a failure.
    outcome = 'PARTIAL';
  } else if (result?.status === 'FAILED_EXTRACTION') outcome = 'UNVERIFIED';
  return { jobId, game: job.gameDir, gameEngine: result?.engine || job.engine,
    engineVersion: result?.engineVersion, translationProvider: job.translationOptions?.provider,
    source: job.translationOptions?.sl, target: job.translationOptions?.tl,
    jobState: job.state, status, outcome, adapterResolution: result?.adapterResolution,
    counts: certificate?.metrics || { totalDetected: result?.totalStrings,
      pendingCount: result?.pending, appliedCount: result?.appliedCount || 0 },
    extractionReview: result?.extractionReview,
    // Audit 2026-12-14: why each text stayed pending (count per reason; the
    // full list is in pendingReasons.items).
    pendingByReason: result?.pendingReasons?.byReason,
    pendingReasons: result?.pendingReasons,
    aiCost: job.aiCost,
    // Earlier translation sessions undone before this one (newest first).
    restoredPreviousTranslations: result?.restoredPreviousTranslations,
    nonDisplayableCount: result?.nonDisplayableCount,
    exclusions: result?.exclusions,
    glossaryHits: result?.glossaryHits,
    stringTables: result?.stringTables,
    ...(result?.imageTranslation ? { images: { counts: result.imageTranslation, phase: result.imagePhase } } : {}),
    performance: result?.performanceInfo,
    resources: result?.resourceCoverage || [],
    verification: certificate?.verification, runtime: certificate?.runtimeStatus || 'UNVERIFIED',
    files: result?.fileEvidence || [], evidenceDirectory: result?.evidenceDirectory,
    universeUnknown: certificate?.universeUnknown, resumable: job.resumable,
    error: result?.error || job.errors?.at(-1),
    diagnosis: diagnosis[status] ? { stage: diagnosis[status][0], inspect: diagnosis[status][1] } : undefined };
}

// Audit 2026-12-15: without --json the run was unreadable (JSON on both
// streams) and was read through grep and node scripts. Without --json,
// translate and leftovers now speak plain Portuguese: progress lines while
// it runs and a summary at the end. --json is unchanged.
let human = false;
const STAGES = { CREATED: 'preparando', INSPECTING: 'analisando o jogo', ANALYZING: 'analisando o jogo', EXTRACTING: 'extraindo os textos',
  TRANSLATING: 'traduzindo', IMAGES: 'lendo as imagens', APPLYING: 'gravando no jogo', VERIFYING: 'conferindo no disco', COMPLETED: 'concluído',
  // The job state is FAILED for a partial result too; the summary that follows
  // says which it was.
  FAILED: 'encerrado, veja o resultado abaixo', CANCELLED: 'cancelado', PAUSED: 'em pausa', RATE_LIMITED: 'serviço bloqueado, aguardando' };
function event(fields) {
  if (!human) { process.stderr.write(JSON.stringify({ level: 'info', ...fields }) + '\n'); return; }
  const at = new Date().toTimeString().slice(0, 8);
  if (fields.event === 'job_started') process.stderr.write(`[${at}] Tradução iniciada (${fields.where === 'app' ? 'no aplicativo' : 'aqui'}), job ${fields.jobId}.\n`);
  else if (fields.event === 'progress') process.stderr.write(`[${at}] ${STAGES[fields.state] || String(fields.state).toLowerCase()}` +
    (fields.total ? `: ${fields.done ?? 0} de ${fields.total}` : '') + '\n');
  else if (fields.event === 'detached') process.stderr.write(fields.message + '\n');
}
// Log lines worth reading while it runs; the rest stays in data/openT.log.
const READABLE = /^\[(Revezamento|Pipeline)\] (Resumo|.*bloqueou|.*Tradução anterior desfeita|Status Final|Verificação em disco|Caixa de nome|Tabelas de idioma|Glossário automático|Cache Hit|Números ou pontuação|\d+ textos que todos os serviços devolveram iguais|Os outros serviços terminaram)|^\[Revezamento\] \d+\/\d+ textos traduzidos/;
// Progress of a handful of texts (the second pass retries them one by one)
// says nothing a person needs; only batches of 20 or more are shown.
function smallBatch(text) {
  const progress = /^\[Revezamento\] \d+\/(\d+) textos traduzidos/.exec(text);
  if (progress) return Number(progress[1]) < 20;
  if (/^\[Revezamento\] Resumo por serviço/.test(text)) {
    const sent = [...text.matchAll(/(\d+) enviados/g)].reduce((sum, match) => sum + Number(match[1]), 0);
    return sent < 20;
  }
  return false;
}
function humanLog(level, text) {
  if (smallBatch(text)) return;
  if (level === 'error' || level === 'warn' && !/^\[Revezamento\] \d+ textos aguardam/.test(text) || READABLE.test(text)) {
    process.stderr.write(`[${new Date().toTimeString().slice(0, 8)}] ${level === 'error' ? 'ERRO: ' : level === 'warn' ? 'aviso: ' : ''}${text}\n`);
  }
}
const number = value => Number(value || 0).toLocaleString('pt-BR');
const duration = ms => { const total = Math.round((ms || 0) / 1000); const m = Math.floor(total / 60); return m ? `${m} min ${total % 60} s` : `${total} s`; };
function verifySummary(result) {
  const lines = [], files = result.files?.length || 0, changed = result.changed || [];
  // Without a receipt, unchanged files in which every text was found then are
  // as written, even if an older check doubted some of them.
  const then = result.verification || {};
  const inPlace = result.ok || (!result.content && files > 0 && !changed.length && then.checked > 0 && then.present === then.checked);
  lines.push(inPlace ? 'Tradução no lugar: o jogo está como foi gravado.' : 'Confira os pontos abaixo.');
  if (result.error && !files) lines.push('Erro: ' + result.error);
  if (!files) lines.push('Arquivos: a tradução não registrou nenhum arquivo gravado.');
  else lines.push(changed.length
    ? `Arquivos: ${changed.length} de ${files} mudaram depois da tradução: ${changed.slice(0, 5).join(', ')}.`
    : `Arquivos: ${files} de ${files} iguais a quando a tradução foi gravada.`);
  if (result.adjusted?.length) lines.push(`  (${result.adjusted.length} também tem a velocidade com Ctrl, do OpenTranslator; a tradução dele não mudou.)`);
  const content = result.content;
  if (content?.error) lines.push('Textos: não foi possível reler o jogo: ' + content.error);
  else if (content) {
    lines.push(`Textos relidos agora: ${number(content.present)} de ${number(content.checked)} com a tradução no lugar.`);
    if (content.backToOriginal) lines.push(`  ${number(content.backToOriginal)} voltaram ao texto original`);
    if (content.different) lines.push(`  ${number(content.different)} com outro texto`);
  } else {
    lines.push(`Textos: na gravação, ${number(then.present)} de ${number(then.checked)} foram achados no jogo` +
      (files && !changed.length ? ', e os arquivos não mudaram desde então.' : '.'));
    lines.push('  (Tradução feita antes do recibo de conferência: os textos não são relidos um por um.)');
  }
  if (result.backupGone) lines.push('O backup desta tradução não existe mais: ela pode ter sido desfeita.');
  if (result.counts?.pendingCount) lines.push(`Pendentes desde a tradução: ${number(result.counts.pendingCount)}.`);
  lines.push('Nada foi alterado no jogo.');
  return lines.join('\n');
}
const IMAGE_STATES = { APPLIED: 'aplicadas no jogo', PREVIEW: 'com prévia esperando sua aprovação no aplicativo', REVIEW: 'para revisar no aplicativo',
  PENDING: 'ainda não lidas', NO_TEXT_DETECTED: 'sem texto', IGNORED: 'ignoradas', DUPLICATE: 'repetidas', RESTORED: 'com o original de volta',
  UNSUPPORTED: 'em formato não lido', BLOCKED: 'com erro de leitura' };
function imageSummary({ counts, phase }) {
  if (counts.warning) return ['Imagens: não foi possível ler: ' + counts.warning];
  const rows = Object.entries(counts).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
  if (!rows.length) return ['Imagens: nenhuma encontrada.'];
  return [`Imagens: ${number(rows.reduce((sum, [, n]) => sum + n, 0))} encontradas` +
    (phase === 'BLOCKED' ? ', mas o leitor de texto (OCR) não está disponível.' : phase === 'PAUSED' ? ', leitura interrompida.' : '.'),
  ...rows.map(([state, n]) => `    ${number(n)} ${IMAGE_STATES[state] || state}`)];
}
// Audit 2026-12-19: the saves were compared by hand around each command.
function savesLine(saves) {
  if (!saves?.count) return [];
  return [saves.changed.length ? `ATENÇÃO: ${saves.changed.length} de ${saves.count} arquivos de save mudaram: ${saves.changed.join(', ')}. O jogo estava aberto?`
    : `Saves: ${saves.count} de ${saves.count} arquivos iguais a antes.`];
}
async function keepingSaves(game, work) {
  const Saves = require('../core/backup/saveBackup');
  let before = null;
  try { before = Saves.snapshot(game); } catch { /* not readable: nothing is claimed */ }
  const result = await work();
  try { return before?.size && result ? { ...result, saves: Saves.compare(game, before) } : result; } catch { return result; }
}

function rollbackSummary(result) {
  if (result.status === 'GAME_RUNNING') return 'Nada foi desfeito: o jogo está aberto. Feche o jogo e rode de novo.';
  const lines = [], sessions = result.sessions?.length || 0, images = result.images?.restored || 0;
  if (result.ok !== true) {
    lines.push(result.status === 'NO_BACKUP_SESSION' ? 'Nada a desfazer: este jogo não tem backup de tradução.'
      : 'Não foi possível desfazer tudo: ' + (result.error || result.status || 'erro'));
    if (sessions) lines.push(`Desfeitas antes do erro: ${sessions} tradução(ões). Os outros backups continuam guardados.`);
    return lines.join('\n');
  }
  lines.push(result.oneSession ? 'Pronto: essa tradução foi desfeita.' : 'Pronto: o jogo voltou ao original.');
  if (sessions) lines.push(`Traduções desfeitas: ${sessions}.`);
  if (images) lines.push(`Imagens com o original de volta: ${images}.`);
  lines.push(...savesLine(result.saves));
  return lines.join('\n');
}
function dryRunSummary(result, game) {
  const lines = [], engine = result.engine || result.detection?.engine;
  if (engine) lines.push(`Motor: ${[engine, result.engineVersion || result.detection?.engineVersion].filter(Boolean).join(', ')}.`);
  const files = Object.entries(result.inventory?.formats || {}).sort((a, b) => b[1] - a[1]).slice(0, 8);
  if (files.length) lines.push('Arquivos de texto e imagem: ' + files.map(([type, n]) => `${number(n)} ${type}`).join(', ') + '.');
  if (result.success !== true) {
    lines.push('Não dá para traduzir assim: ' + (result.error || result.status || 'erro') + '.', 'Nada foi alterado no jogo.');
    return lines.join('\n');
  }
  lines.push(`Textos para traduzir: ${number(result.totalStrings)}.`);
  const places = Object.entries(result.textsByFile || {}).sort((a, b) => b[1] - a[1]);
  lines.push(...places.slice(0, 8).map(([place, n]) => `    ${number(n)}  ${place}`));
  if (places.length > 8) lines.push(`    ${number(places.slice(8).reduce((sum, [, n]) => sum + n, 0))}  em outros ${places.length - 8} lugares`);
  if (result.stringTables?.chosen) {
    lines.push(`Idiomas que o jogo já traz: ${Object.entries(result.stringTables.languages).map(([code, n]) => `${code} (${number(n)})`).join(', ')}. ` +
      `A tradução parte de ${result.stringTables.chosen} e fica no lugar dele.`);
  }
  const override = result.extractionDiagnostics?.overrideFolder;
  if (override) {
    lines.push(`O jogo já vem com uma tradução em ${override.folder}` + (override.language ? ` (${override.language})` : '') +
      ', que ele lê antes do pacote. A tradução parte dela e fica no lugar dela.' +
      (override.kept ? ` ${number(override.kept)} textos que o código do jogo também usa ficam como estão.` : ''));
  }
  const plugins = result.pluginInventory?.active || [];
  if (plugins.length) {
    const missing = plugins.filter(plugin => !plugin.scriptPresent).map(plugin => plugin.name);
    lines.push(`Plugins ativos: ${plugins.length}.` + (missing.length ? ` Sem arquivo: ${missing.slice(0, 5).join(', ')}.` : ''));
  }
  for (const warning of result.warnings || []) lines.push('Aviso: ' + warning);
  if (result.earlierTranslations) lines.push(`Já existe tradução (${result.earlierTranslations}): ela é desfeita sozinha antes de traduzir de novo.`);
  const { checked, running = [] } = result.processes || {};
  lines.push(running.length ? 'O jogo está ABERTO: feche antes de traduzir.' : checked ? 'O jogo está fechado.' : 'Não deu para ver se o jogo está aberto: confira antes de traduzir.');
  lines.push('Nada foi alterado no jogo. Para traduzir:', `  opentranslator.cmd translate --game "${game}" --allow-partial`);
  return lines.join('\n');
}
const describeSmoke = result => /^RENPY_/.test(result.status) ? require('../engines/renpy/engineCheck').describe(result)
  : require('../engines/rpgmaker/smokeTest').describe(result);
function humanSummary(result, command, game) {
  if (command === 'verify') return verifySummary(result);
  if (command === 'dry-run') return dryRunSummary(result, game);
  if (command === 'rollback') return rollbackSummary(result);
  if (command === 'smoke') return describeSmoke(result);
  const lines = [];
  if (result.ok === false && !result.jobId) {
    lines.push('Não traduzido: ' + (result.status === 'GAME_RUNNING' ? 'o jogo está aberto. Feche o jogo e rode de novo.'
      : result.status === 'GAME_FILES_CHANGED' ? `${result.changedCount} arquivo(s) do jogo mudaram depois da última tradução. Se uma versão nova foi instalada por cima, rode de novo com --game-updated.` : (result.error || result.status || 'erro')));
    return lines.join('\n');
  }
  if (command === 'translate') {
    const c = result.counts || {};
    const outcome = { COMPLETE: 'COMPLETO', PARTIAL: 'PARCIAL', FAILED: 'FALHOU', CANCELLED: 'CANCELADO' }[result.outcome] || result.outcome;
    lines.push(`Resultado: ${outcome}. ${number(c.appliedCount)} textos aplicados e conferidos, ${number(c.pendingCount)} pendentes.`);
    if (result.error && result.outcome !== 'PARTIAL') lines.push('Erro: ' + result.error);
    for (const [reason, n] of Object.entries(result.pendingByReason || {})) lines.push(`  pendentes: ${number(n)} ${reason}`);
    if (result.aiCost) {
      const usd = value => value < 0.01 ? 'menos de US$ 0,01' : 'US$ ' + value.toFixed(2).replace('.', ',');
      const { low, high } = result.aiCost;
      lines.push(`Se uma IA paga traduzisse estes textos (estimativa): ${usd(low.usd)} (${low.model}) a ${usd(high.usd)} (${high.model}).`);
    }
    if (result.restoredPreviousTranslations?.length) lines.push(`Tradução anterior desfeita antes: ${result.restoredPreviousTranslations.length} sessão(ões).`);
    const perf = result.performance;
    if (perf) {
      lines.push(`Tempo: ${duration(perf.totalMs)}` + (perf.stagesMs ? ' (' + Object.entries(perf.stagesMs).map(([name, ms]) => `${name} ${duration(ms)}`).join(', ') + ')' : '') + '.');
      const providers = Object.entries(perf.providers || {}).map(([name, p]) => `${name} ${number(p.sent)} textos em ${duration(p.ms)}`);
      if (providers.length) lines.push('Serviços: ' + providers.join(', ') + '.');
    }
  }
  const left = command === 'translate' ? result.leftovers : result;
  if (left && Number.isInteger(left.total)) {
    lines.push(`Sobras visíveis no idioma original: ${number(left.total)}.`);
    for (const [reason, n] of Object.entries(left.byReason || {})) lines.push(`  ${number(n)} ${reason}`);
    const top = (left.top || left.groups || []).slice(0, command === 'translate' ? 5 : 15);
    if (top.length) lines.push('  onde mais sobrou:', ...top.map(group => `    ${number(group.count)}  ${group.where}`));
    if (left.pluginCommandTotal) {
      lines.push(`À parte: ${number(left.pluginCommandTotal)} em comandos de plugin que o OpenTranslator não lê; se aparecem na tela depende do plugin:`);
      lines.push(...(left.pluginCommands || []).slice(0, command === 'translate' ? 5 : 10).map(group => `    ${number(group.count)}  ${group.where}`));
    }
    if (Number.isInteger(left.notShownInGame)) lines.push(`  (${number(left.notShownInGame)} em comentários, scripts, nomes de arquivo e nomes internos: o jogador não vê, ficam como estão.)`);
    if (left.note) lines.push('  ' + left.note);
  }
  if (command === 'translate' && result.images) lines.push(...imageSummary(result.images));
  if (command === 'translate' && result.stringTables?.chosen) {
    const { chosen, languages } = result.stringTables;
    let name = chosen;
    try { name = new Intl.DisplayNames(['pt-BR'], { type: 'language' }).of(chosen); } catch { /* the code says it */ }
    lines.push(`Idioma do jogo: a tradução está no lugar de ${name} (${chosen}). Escolha esse idioma nas opções do jogo.` +
      (Object.keys(languages).length > 1 ? ` Os outros (${Object.keys(languages).filter(code => code !== chosen).join(', ')}) continuam como eram.` : ''));
  }
  if (command === 'translate' && result.runtimePlugins?.length) {
    lines.push('Plugins do OpenTranslator no jogo: ' + result.runtimePlugins.map(plugin =>
      `${plugin.name} (${plugin.state === 'current' ? 'versão atual' : 'VERSÃO ANTIGA'})`).join(', ') + '.');
  }
  if (command === 'translate') lines.push(...savesLine(result.saves));
  if (command === 'translate' && result.check) {
    lines.push(require('./afterTranslate').describe(result.check, {
      verifyText: checked => verifySummary(checked).replace('\nNada foi alterado no jogo.', ''),
      smokeText: opened => describeSmoke(opened) }));
  }
  if (command === 'translate' && result.backups?.length && result.otherSessions) {
    const b = result.backups[0];
    lines.push(`Para desfazer: opentranslator.cmd rollback --game "${game}" --session ${b.sessionId} --store ${b.store}`);
  } else if (command === 'translate' && Number(result.counts?.appliedCount) > 0) {
    lines.push(`Para desfazer: opentranslator.cmd rollback --game "${game}"`);
  }
  return lines.join('\n');
}

// Audit 2026-12-06: where the job runs. With the app open it is the app's
// own job (`app`); `--standalone`, or no app answering, runs it in this process.
function localJobs() {
  const service = require('../core/gameService');
  return {
    where: 'cli',
    cfg: async () => require('../services/cache').loadCfg() || {},
    getJob: async jobId => service.getJob(jobId),
    start: (game, options) => service.startTranslationJob(game, options),
    resume: async jobId => service.resumeTranslationJob(jobId),
    newLogLines: async () => [],
    backups: game => service.listRecoveryBackups(game),
  };
}

async function appJobs(app) {
  const appClient = require('./appClient');
  const logs = await appClient.rpc(app, 'getLogs', { afterId: 0 });
  let lastLogId = Array.isArray(logs) ? logs.reduce((max, entry) => Math.max(max, entry.id || 0), 0) : 0;
  return {
    where: 'app',
    cfg: async () => (await appClient.rpc(app, 'loadCfg')) || {},
    getJob: jobId => appClient.rpc(app, 'getJobStatus', { jobId }),
    start: (game, options) => appClient.rpc(app, 'startTranslationJob', { gamePath: game, options }),
    resume: jobId => appClient.rpc(app, 'resumeTranslationJob', { jobId }),
    async newLogLines() {
      const entries = await appClient.rpc(app, 'getLogs', { afterId: lastLogId });
      if (!Array.isArray(entries) || !entries.length) return [];
      lastLogId = entries.reduce((max, entry) => Math.max(max, entry.id || 0), lastLogId);
      return appClient.interestingLines(entries);
    },
    backups: game => appClient.rpc(app, 'listRecoveryBackups', { gamePath: game }),
  };
}

async function jobRunner(args) {
  if (!args.standalone) {
    const port = Number(process.env.OPENT_APP_PORT || process.env.PORT) || 8080;
    const app = await require('./appClient').connect(port);
    // Only the app of this data folder: it writes its pid to server.pid
    // there. A CLI run on another data folder (tests, a portable copy) never
    // starts jobs in an unrelated app.
    let ownPid = null;
    try { ownPid = Number(fs.readFileSync(path.join(global.DATA_DIR, 'server.pid'), 'utf8').trim()); } catch { /* no app here */ }
    if (app && app.pid === ownPid) {
      event({ event: 'using_app', port, pid: app.pid,
        message: 'Translating inside the open OpenTranslator app: the job shows in its window and log.' });
      return appJobs(app);
    }
  }
  return localJobs();
}

async function waitForJob(jobs, jobId) {
  let last = '';
  for (;;) {
    const found = await jobs.getJob(jobId);
    if (!found || found.ok === false) throw new Error(found?.error || 'The job disappeared.');
    for (const line of await jobs.newLogLines()) if (!human || /Resumo|bloqueou|Status Final|Verificação em disco|ERRO|ERROR/.test(line)) process.stderr.write(line + '\n');
    const { job } = found;
    const pictures = job.imagePhase && job.active ? job.imageTranslation || {} : null;
    const all = pictures ? Object.values(pictures).reduce((sum, n) => sum + (Number(n) || 0), 0) : 0;
    const now = pictures ? { state: 'IMAGES', done: all - (pictures.PENDING || 0), total: all } : { state: job.state, done: job.current, total: job.total };
    const progress = `${now.state} ${now.done ?? 0}/${now.total ?? 0}`;
    if (progress !== last) { event({ event: 'progress', jobId, ...now }); last = progress; }
    if (!job.active) break;
    await delay(jobs.where === 'app' ? 2000 : 250);
  }
  for (const line of await jobs.newLogLines()) if (!human || /Resumo|bloqueou|Status Final|Verificação em disco|ERRO|ERROR/.test(line)) process.stderr.write(line + '\n');
  return reportFor(jobId, null, jobs.where === 'app' ? (await jobs.getJob(jobId)).job : undefined);
}

function stageSummary(report) {
  const perf = report.performance;
  if (!perf || !perf.stagesMs) return;
  const secs = ms => Math.round((ms || 0) / 100) / 10;
  const done = Object.values(perf.stagesMs).reduce((sum, ms) => sum + (ms || 0), 0);
  const rest = (perf.totalMs || 0) - done;
  // The stage that stopped the job early has no time of its own: it is the rest.
  const stages = [...Object.entries(perf.stagesMs).map(([name, ms]) => `${name} ${secs(ms)} s`),
    ...(rest >= 500 ? [`até o fim ${secs(rest)} s`] : [])].join(', ');
  const providers = Object.entries(perf.providers || {}).map(([name, p]) =>
    `${name} ${p.sent} textos/${p.calls} pedidos/${secs(p.ms)} s`).join(', ');
  event({ event: 'timing', message: `Total ${secs(perf.totalMs)} s. Etapas: ${stages || 'nenhuma concluída'}.` + (providers ? ` Serviços: ${providers}; revezamento ${secs(perf.rotationMs)} s.` : '') });
}

async function translate(game, args) {
  if (args.strict && args['allow-partial']) throw usage('--strict and --allow-partial are mutually exclusive.');
  const active = runningProcesses(game);
  if (active.running.length) return { ok: false, status: 'GAME_RUNNING', pids: active.running };
  if (!active.checked) global.log('warn', 'Game process inventory unavailable on this host.');
  const jobs = await jobRunner(args);
  let started;
  if (args.resume) {
    const extra = translationFlags.filter(flag => flag !== 'resume' && args[flag] !== undefined);
    if (extra.length) throw usage('Resume uses the options stored with the job.');
    if ((await jobs.getJob(args.resume)).job?.gameDir !== game) throw usage('Job does not match --game.');
    started = await jobs.resume(args.resume);
  } else {
    // The same options as the app's Translate button (ui/app/editGame.js jobOptions):
    // the saved configuration supplies what the command line leaves out.
    const cfg = await jobs.cfg();
    const Offline = require('../translation/offlineDisabled');
    const provider = args.provider || cfg.engine || Offline.DEFAULT_ENGINE;
    if (args.offline || args['local-config'] || Offline.isOfflineEngine(provider)) {
      return { ok: false, status: Offline.CODE, error: Offline.MESSAGE };
    }
    if (!['google', 'gtx', 'multi', 'deepl', 'llm', 'bing', 'papago'].includes(provider)) {
      throw usage('Unknown or unsupported CLI provider.');
    }
    started = await jobs.start(game, { sl: args.source || cfg.sl || 'auto', tl: args.target || cfg.tl || 'pt-BR', provider,
      allowPartial: args['allow-partial'] === true,
      allowGenericFallback: args['allow-generic'] === true,
      glossaryPath: args.glossary ? fs.realpathSync(args.glossary) : undefined,
      runtimeRequired: args['runtime-check'] === true,
      // Without it an earlier translation of the game is undone first.
      ...(args.imagens ? { translateImages: true } : {}),
      gameUpdated: args['game-updated'] === true,
      carryFrom: args['carry-from'] ? fs.realpathSync(args['carry-from']) : undefined,
      keepPreviousTranslation: args['keep-current'] === true });
  }
  if (!started || !started.ok) return started;
  event({ event: 'job_started', jobId: started.jobId, where: jobs.where });
  if (jobs.where === 'app') {
    // Ctrl+C stops following; the job keeps running in the app.
    process.removeAllListeners('SIGINT');
    process.once('SIGINT', () => {
      event({ event: 'detached', jobId: started.jobId,
        message: 'Stopped following. The job continues in the app; cancel it there.' });
      process.exit(130);
    });
  }
  const result = await waitForJob(jobs, started.jobId);
  stageSummary(result);
  const recovery = await jobs.backups(game);
  // What is still in the source language, by place and reason (counts only):
  // the next defect to fix in the OpenTranslator, without a separate scan.
  let leftovers = null;
  try {
    const found = await require('../core/quality/leftovers').find(game);
    if (found.ok) {
      leftovers = { total: found.total, byReason: found.byReason, top: found.groups.slice(0, 10),
        pluginCommandTotal: found.pluginCommandTotal, pluginCommands: (found.pluginCommands || []).slice(0, 10),
        ...(found.notShownInGame !== undefined ? { notShownInGame: found.notShownInGame } : {}) };
      event({ event: 'leftovers', total: found.total, byReason: found.byReason });
    }
  } catch (error) { global.log('warn', 'Leftovers not counted: ' + error.message); }
  let runtimePlugins = [];
  try { runtimePlugins = require('../core/running/runtimePlugins').status(game); } catch { /* reported as none */ }
  const otherSessions = (recovery?.backups || []).filter(backup => backup.sessionId !== started.jobId).length;
  return { ...result, ranIn: jobs.where, leftovers, runtimePlugins, otherSessions, backups: (recovery?.backups || []).filter(backup => backup.sessionId === started.jobId)
    .map(({ store, sessionId, files }) => ({ store, sessionId, files })) };
}

async function dispatch(command, args) {
  if (command === 'compatibility') {
    return { ...require('../../config/engineCompatibility.json'),
      testedFormats: require('../../config/automationCompatibilityEvidence.json').entries };
  }
  if (command === 'imagens-pasta') {
    if (!args.input) throw usage('imagens-pasta requires --input FOLDER.');
    // The translation service logs pieces of text; nothing of the pictures is shown or logged.
    global.log = () => {};
    let last = 0;
    return require('../core/images/imageFolderTranslation').translateFolder(args.input, {
      output: args['output-dir'], sl: args.source, tl: args.target,
      stopped: () => require('../core/jobs/shutdownCoordinator').isShuttingDown(),
      say: (stage, done, total) => {
        if (done !== total && Date.now() - last < 15000) return;
        last = Date.now();
        process.stderr.write(`${stage}: ${done}/${total}\n`);
      } });
  }
  const optional = ['doctor', 'report', 'verify'].includes(command);
  const game = gamePath(args.game, !optional);
  if (command === 'observe') {
    if (!['pid', 'executable', 'started-utc', 'evidence-dir'].every(flag => args[flag])) {
      throw usage('observe requires --pid, --executable, --started-utc and --evidence-dir.');
    }
    const executable = fs.realpathSync(path.resolve(game, args.executable));
    const relative = path.relative(game, executable);
    if (!relative || relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) {
      throw usage('The executable must be inside the selected game directory.');
    }
    const observation = require('../core/running/gameObservation');
    const report = observation.capture({ pid: Number(args.pid), executable,
      startedUtc: args['started-utc'], directory: args['evidence-dir'], clientOnly: Boolean(args.target) });
    return args.target ? observation.translateCapture(report, args.source || 'auto', args.target) : report;
  }
  if (command === 'detect') {
    const detected = await require('../core/detection/engineDetector').detect(game);
    return { ...detected, gameEngine: detected.engine, game };
  }
  if (command === 'doctor') {
    const Offline = require('../translation/offlineDisabled');
    const engine = require('../services/cache').loadCfg().engine || Offline.DEFAULT_ENGINE;
    const provider = { engine, offline: 'DISABLED', note: Offline.MESSAGE };
    return { ok: true, node: process.version, platform: process.platform, architecture: process.arch,
      provider, ...(game ? { game: await require('../core/gameService').analyzeGame(game),
        ...(args.diagnostics ? { inventory: inspect(game), processes: runningProcesses(game) } : {}) } : {}) };
  }
  if (command === 'translate') {
    const result = await keepingSaves(game, () => translate(game, args));
    if (!args.conferir) return result;
    return { ...result, check: await require('./afterTranslate').check(result, {
      verify: () => dispatch('verify', { game, job: result.jobId }),
      smoke: () => dispatch('smoke', { game, maps: args.maps, 'seconds-per-map': args['seconds-per-map'] }),
      say: text => human ? process.stderr.write(text + '\n') : event({ event: 'checking' }),
      stopped: () => require('../core/jobs/shutdownCoordinator').isShuttingDown() }) };
  }
  // Lists what is still in the source language, by place and reason (counts only).
  if (command === 'leftovers' || command === 'sobras') return require('../core/quality/leftovers').find(game);
  if (command === 'report' || command === 'verify') {
    const report = reportFor(args.job, game);
    if (command === 'report') return report;
    const manager = new (require('../core/backup/backupManager'))();
    const root = report.evidenceDirectory && fs.realpathSync(report.evidenceDirectory);
    const relativeRoot = root && path.relative(fs.realpathSync(report.game), root);
    if (relativeRoot && (path.isAbsolute(relativeRoot) || relativeRoot.split(path.sep)[0] === '..')) {
      return { ...report, ok: false, error: 'Recorded evidence directory is outside the game.' };
    }
    const adjusted = [];
    const changed = report.files.filter(entry => {
      try {
        const file = fs.realpathSync(path.resolve(root, entry.file));
        // The walking speed put there by `cheats` leaves the translation as it was.
        if (require('../engines/unity/installSpeed').explains(file, entry.sha256)) { adjusted.push(entry.file); return false; }
        const relative = path.relative(root, file);
        return !relative || path.isAbsolute(relative) || relative.split(path.sep)[0] === '..' ||
          manager.getFileHash(file) !== entry.sha256;
      } catch { return true; }
    }).map(entry => entry.file);
    // Audit 2026-12-19: the texts too, read from the game as it is now.
    let content = null;
    const Receipt = require('../core/backup/verificationReceipt');
    const receipt = root && Receipt.load(report.jobId);
    if (receipt) {
      const detection = await require('../core/detection/engineDetector').detect(report.game);
      const adapter = require('../core/detection/engineRegistry').resolveAdapter(detection);
      content = adapter ? await Receipt.check(adapter, root, receipt)
        : { verified: false, checked: receipt.rows.length, error: 'No adapter for this engine.' };
    }
    const kept = changed.length ? (await require('../core/gameService').listRecoveryBackups(report.game))?.backups || [] : null;
    return { ...report, ...(kept && !kept.some(backup => backup.sessionId === report.jobId) ? { backupGone: true } : {}), evidenceScope: content ? 'CURRENT_FILE_SHA256_AND_TEXTS' : 'CURRENT_FILE_SHA256', changed, adjusted, content,
      ok: (content ? content.verified === true : report.verification?.verified === true ||
        (report.verification?.checked > 0 && report.verification.present === report.verification.checked)) && report.files.length > 0 && changed.length === 0 };
  }
  const service = require('../core/gameService');
  if (command === 'analyze') {
    const analyzed = await service.analyzeGame(game);
    if (args.diagnostics) {
      const extracted = await service.dryRun(game);
      analyzed.extraction = { success: extracted.success, totalStrings: extracted.totalStrings,
        status: extracted.status, error: extracted.error };
    }
    return { ...analyzed, confidencePercent: analyzed.confidence,
      confidence: Number.isFinite(analyzed.confidence) ? analyzed.confidence / 100 : null,
      gameEngine: analyzed.engine, inventory: inspect(analyzed.targetDir || game) };
  }
  if (command === 'dry-run') {
    const { sampleTexts, sampleQA, ...summary } = await service.dryRun(game,
      { sl: args.source || 'auto', tl: args.target || 'pt-BR' });
    // Everything needed before translating, in one command.
    const root = summary.detection?.detectedSubdir || game;
    const earlier = (await service.listRecoveryBackups(game))?.backups?.length || 0;
    return { ...summary, inventory: inspect(root), processes: runningProcesses(game), earlierTranslations: earlier };
  }
  if (command === 'backups') return service.listRecoveryBackups(game);
  if (command === 'runtime') {
    // Godot games with an encrypted pack: the runtime layer records and
    // translates the text the game shows (see godotRuntimeLayer.js).
    const Runtime = require('../engines/godot/godotRuntimeLayer');
    const action = args.action || 'status';
    if (!['install', 'remove', 'status'].includes(action)) throw usage('--action must be install, remove or status.');
    if (action === 'status') return { ok: true, ...Runtime.status(game) };
    const active = runningProcesses(game);
    if (active.running.length) return { ok: false, status: 'GAME_RUNNING', pids: active.running };
    return { ok: true, ...(action === 'remove' ? Runtime.uninstall(game) : Runtime.install(game)) };
  }
  if (command === 'smoke') {
    const active = runningProcesses(game);
    if (active.running.length) return { ok: false, status: 'GAME_RUNNING', pids: active.running };
    const Renpy = require('../engines/renpy/engineCheck');
    if (Renpy.findEngine(game)) return Renpy.run(game);
    const Smoke = require('../engines/rpgmaker/smokeTest');
    const maps = Smoke.parseMaps(args.maps);
    const secondsPerMap = Number(args['seconds-per-map']) || 2;
    let last = 0;
    return Smoke.run(game, { maps, secondsPerMap, onProgress: event => {
      // Visible progress on stderr; the result goes to stdout.
      if (event.event === 'waiting' && event.seconds - last < 10) return;
      if (event.event === 'waiting') last = event.seconds;
      else last = 0;
      const line = human ? Smoke.describeProgress(event) : JSON.stringify({ smoke: event });
      if (line) process.stderr.write(line + '\n');
    } });
  }
  if (command === 'cheats') {
    const action = args.action || 'status';
    if (!['install', 'remove', 'status'].includes(action)) throw usage('--action must be install, remove or status.');
    return require('../services/cheatPanel').run(game, action, { key: args.key, speed: args.speed, running: dir => runningProcesses(dir).running });
  }
  if (args.store && !args.session) throw usage('--store needs --session.');
  const active = runningProcesses(game);
  if (active.running.length) return { ok: false, status: 'GAME_RUNNING', pids: active.running };
  // With the folder alone the whole game goes back to the original, also for
  // an engine that only adds files (Ren'Py: game/tl/pt_BR) and has no session.
  if (!args.session) return keepingSaves(game, () => service.rollback(game, { all: true, overwriteChanged: args['overwrite-changed'] === true }));
  const stores = args.store ? [args.store] : ((await service.listRecoveryBackups(game))?.backups || [])
    .filter(backup => backup.sessionId === args.session).map(backup => backup.store);
  if (stores.length !== 1) throw usage(stores.length ? '--store is required: this session is in more than one store.' : 'Session not found for this game (see backups).');
  return keepingSaves(game, async () => ({ ...await service.rollback(game, { sessionId: args.session, backupStore: stores[0], overwriteChanged: args['overwrite-changed'] === true }), oneSession: true }));
}

function print(result, args) {
  const json = JSON.stringify(result, null, 2);
  if (args.output) {
    const markdown = !args.json && path.extname(args.output).toLowerCase() === '.md';
    const summary = result.jobId ? [
      '- Job: ' + result.jobId,
      '- Game engine: ' + (result.gameEngine || 'Unknown'),
      '- Translation provider: ' + (result.translationProvider || 'Unknown'),
      '- Outcome: ' + result.outcome,
      '- Applied: ' + (result.counts?.appliedCount ?? 'Unknown'),
      '- Pending: ' + (result.counts?.pendingCount ?? 'Unknown'),
      ...Object.entries(result.pendingByReason || {}).map(([reason, count]) => '  - ' + count + ' ' + reason),
      '- Runtime: ' + result.runtime, ''
    ].join('\n') + '\n' : '';
    fs.writeFileSync(args.output, markdown ? '# OpenTranslator report\n\n' + summary + '```json\n' +
      json.replaceAll('```', '\\u0060\\u0060\\u0060') + '\n```\n' : json + '\n', { flag: 'wx' });
  }
  if (!args.quiet) process.stdout.write(json + '\n');
}

async function main() {
  const [command, ...raw] = process.argv.slice(2);
  if (!command || command === '--help' || command === 'help') {
    process.stdout.write(help() + '\n');
    return;
  }
  if (!Object.hasOwn(commands, command)) throw usage('Unknown command. Run opentranslator --help.');
  // Audit 2026-12-15: translate takes several --game, one after another.
  const available = Object.fromEntries([...commands[command], ...shared].map(flag =>
    [flag, { type: options[flag], ...(command === 'translate' && flag === 'game' ? { multiple: true } : {}) }]));
  let args;
  try { args = parseArgs({ args: raw, options: available }).values; }
  catch (error) { throw usage(error.message); }
  if (args.help) {
    process.stdout.write(help() + '\n');
    return;
  }
  if (args.output && fs.existsSync(args.output)) throw usage('--output already exists.');
  human = !args.json && ['translate', 'leftovers', 'sobras', 'verify', 'dry-run', 'smoke', 'rollback'].includes(command);
  global.ROOT = ROOT;
  global.DATA_DIR = process.env.OPENT_DATA_DIR ? path.resolve(process.env.OPENT_DATA_DIR) : path.join(ROOT, 'data');
  // Audit 2026-12-06: a CLI job also writes the app's log file, so a run is
  // read in one place whichever side started it.
  const logFile = path.join(global.DATA_DIR, 'openT.log');
  global.log = (level, message) => {
    const text = message instanceof Error ? message.message : String(message);
    if (human) humanLog(level, text);
    else process.stderr.write(JSON.stringify({ level, message: text }) + '\n');
    const stamp = new Date().toISOString().replace('T', ' ').slice(0, 23);
    try { fs.appendFileSync(logFile, `[${stamp}] [${String(level).toUpperCase().padEnd(7)}] [cli]                     ${text}\n`); }
    catch { /* the stderr line is enough */ }
  };
  const shutdown = require('../core/jobs/shutdownCoordinator');
  const cancel = () => shutdown.requestCancellation('CLI interrupted');
  process.once('SIGINT', cancel);
  process.once('SIGTERM', cancel);
  try {
    const games = Array.isArray(args.game) ? args.game : [args.game];
    if (games.length > 1 && args.output) throw usage('--output takes one game; run translate once per game to write reports.');
    const exitFor = result => {
      if (command === 'verify') return result.ok ? 0 : 3;
      if (command === 'report') return 0;
      if (['ZERO_TEXTS', 'UNSUPPORTED_ENGINE'].includes(result.outcome)) return 5;
      if (result.status === 'INCOMPLETE' || result.status === 'PARTIAL') return 3;
      if (result.ok === false || result.success === false || ['FAILED', 'CANCELLED'].includes(result.jobState)) return 4;
      if (result.check && !result.check.ok) return 3;
      return 0;
    };
    const results = [];
    const codes = [];
    for (const [index, game] of games.entries()) {
      if (games.length > 1 && human) process.stdout.write(`${index ? '\n' : ''}===== Jogo ${index + 1} de ${games.length}: ${path.basename(path.resolve(game))}\n`);
      const result = await dispatch(command, { ...args, game });
      results.push(result);
      codes.push(exitFor(result));
      if (human) {
        if (args.output) print(result, { ...args, quiet: true });
        process.stdout.write(humanSummary(result, command, game ? path.resolve(game) : '') + '\n');
      } else if (games.length === 1) print(result, args);
      if (shutdown.isShuttingDown()) break;
    }
    if (!human && games.length > 1) print(results, args);
    // The worst result decides: failure, then nothing to translate, then partial.
    if (shutdown.isShuttingDown()) process.exitCode = 130;
    else process.exitCode = [4, 5, 3].find(code => codes.includes(code)) || 0;
  } finally {
    process.removeListener('SIGINT', cancel);
    process.removeListener('SIGTERM', cancel);
  }
}

main().catch(error => {
  process.stdout.write(JSON.stringify({ ok: false, error: error.message, code: error.code }) + '\n');
  process.exitCode = error.usage ? 2 : 4;
});
