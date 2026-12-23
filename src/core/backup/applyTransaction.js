/**
 * applyTransaction.js — Transação de aplicação sobre o jogo
 *
 * FASE 6 / PASSO 31 — O FLUXO DE TRADUÇÃO NÃO ERA TRANSACIONAL
 *
 * ---------------------------------------------------------------------------
 * O QUE EXISTIA
 *
 * `patchInstaller.js` tinha o fluxo correto, bem documentado:
 *
 *     START -> BACKUP -> WRITE -> VERIFY -> COMMIT
 *
 * Mas `translationPipeline` — o caminho por onde TODA tradução passa — chamava
 * direto:
 *
 *     const applyResult = await adapter.apply(targetDir, texts, translations, options);
 *
 * Sem journal, sem backup verificado antes de escrever, sem verificação pós.
 * Havia dois lugares que "aplicam", com garantias diferentes, e o que o
 * usuário exercita é o mais fraco.
 *
 * ---------------------------------------------------------------------------
 * O QUE ISTO FAZ
 *
 * Envolve a aplicação do adapter numa transação com:
 *
 *  1. BACKUP verificado por hash ANTES de qualquer escrita. Um backup que não
 *     confere não é backup.
 *  2. JOURNAL de transação, para que uma queda no meio possa ser detectada na
 *     próxima execução.
 *  3. VERIFY pós-escrita: relê os arquivos e compara com o que foi aplicado.
 *  4. COMMIT apenas com as três etapas acima confirmadas.
 *
 * Qualquer falha no meio deixa o jogo no estado do último checkpoint COMPROVADO,
 * e o resultado diz exatamente em que ponto parou.
 *
 * O ponto central: `committed` significa "os bytes no disco são os que
 * queríamos". Não significa "o adapter devolveu success".
 */

'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { AsyncLocalStorage } = require('async_hooks');

const STATUS = Object.freeze({
  COMMITTED: 'COMMITTED',
  FAILED_ROLLED_BACK: 'FAILED_ROLLED_BACK',
  FAILED_ROLLBACK_UNCONFIRMED: 'FAILED_ROLLBACK_UNCONFIRMED',
  NOT_APPLIED: 'NOT_APPLIED',
});

/** Hash do conteúdo de um arquivo, ou null se não existir. */
function hashFile(filePath) {
  try {
    if (!fs.existsSync(filePath)) return null;
    const buf = fs.readFileSync(filePath);
    return crypto.createHash('sha256').update(buf).digest('hex');
  } catch (e) {
    return null;
  }
}

/** Hash de um texto. */
function hashText(text) {
  // Binary formats declare the Buffer they wrote.
  if (typeof text !== 'string' && !Buffer.isBuffer(text)) return null;
  return crypto.createHash('sha256').update(text).digest('hex');
}

/**
 * Verifica que um backup realmente contém os arquivos com o conteúdo certo.
 *
 * FASE 6 — um backup criado com `success: true` mas com conteúdo divergente
 * não protege nada: o rollback vai restaurar o arquivo errado e ninguém
 * percebe até o jogo estar quebrado.
 *
 * @param {string} backupDir
 * @param {string[]} relativePaths arquivos que deveriam estar no backup
 * @returns {{verified:boolean, checked:number, missing:string[], mismatched:string[]}}
 */
function verifyBackup(backupDir, relativePaths, expectedHashes = null) {
  const out = { verified: true, checked: 0, missing: [], mismatched: [] };
  if (!backupDir || !fs.existsSync(backupDir)) {
    out.verified = false;
    out.missing = [...(relativePaths || [])];
    return out;
  }
  for (const rel of relativePaths || []) {
    out.checked++;
    const backupFile = path.join(backupDir, rel);
    if (!fs.existsSync(backupFile)) {
      out.missing.push(rel);
      out.verified = false;
    } else if (expectedHashes && (!expectedHashes[rel] || hashFile(backupFile) !== expectedHashes[rel])) {
      out.mismatched.push(rel);
      out.verified = false;
    }
  }
  return out;
}

/**
 * Compara o estado do jogo com o esperado após a aplicação.
 *
 * @param {string} gameDir
 * @param {Array<{path:string, expectedHash:string}>} expectations
 * @returns {{verified:boolean, checked:number, matched:number, wrong:string[]}}
 */
function verifyApplied(gameDir, expectations) {
  const out = { verified: true, checked: 0, matched: 0, wrong: [] };
  for (const e of expectations || []) {
    out.checked++;
    const actual = hashFile(path.join(gameDir, e.path));
    if (actual && actual === e.expectedHash) out.matched++;
    else {
      out.wrong.push({ path: e.path, expected: e.expectedHash, actual });
      out.verified = false;
    }
  }
  return out;
}

/**
 * Aplica traduções dentro de uma transação verificável.
 *
 * @param {object} args
 * @param {object} args.adapter        adapter com apply/rollback
 * @param {string} args.gameDir        diretório do jogo (para backup e journal)
 * @param {Array}  args.texts          textos originais
 * @param {Map}    args.translations   traduções
 * @param {object} args.options        opções do adapter
 * @param {object} [args.journal]      TransactionJournal (injetável para teste)
 * @param {object} [args.backupDir]    onde gravar o backup (injetável)
 * @param {boolean} [args.skipBackup]  pula o backup (só para testes)
 * @returns {Promise<object>} relatório da transação
 */
async function applyTransaction(args) {
  const {
    adapter, gameDir, texts, translations, options = {},
    journal = require('./transactionJournal'),
    skipBackup = false,
  } = args;

  const startedAt = Date.now();
  const tx = { id: null, backupDir: null, files: [], originalHashes: Object.create(null) };

  // ------------------------------------------------------------------
  // 1. BACKUP verificado ANTES de escrever.
  // ------------------------------------------------------------------
  if (!skipBackup) {
    const backupRoot = args.backupDir
      || path.join(gameDir, '.ot_tx_backup', crypto.randomUUID());
    try {
      // Backup dos arquivos que o adapter vai tocar.
      // Sem lista explícita de arquivos, não há como saber o que copiar:
      // nesse caso o backup é declarado INCOMPLETO, não "feito".
      const filesToBackup = Array.isArray(options.filesToBackup) && options.filesToBackup.length
        ? options.filesToBackup
        : null;

      if (!filesToBackup) {
        return {
          status: STATUS.NOT_APPLIED,
          committed: false,
          clean: true,
          applied: false,
          error: 'Não foi possível fazer backup: a lista de arquivos a alterar '
            + 'não foi informada. Nada foi escrito no jogo.',
          stage: 'BACKUP',
          journalId: null,
          files: 0,
          durationMs: Date.now() - startedAt,
        };
      }

      const { resolveInsideRoot } = require('./applyContract');
      if (!args.backupDir && !resolveInsideRoot(gameDir, path.relative(gameDir, backupRoot))) {
        throw new Error('Backup directory escapes the game.');
      }
      tx.files = filesToBackup.map(file => {
        if (typeof file !== 'string' || !file || path.posix.isAbsolute(file) ||
            /^[A-Za-z]:/.test(file) || file.split(/[\\/]/).includes('..') ||
            !resolveInsideRoot(gameDir, file) || !resolveInsideRoot(backupRoot, file)) {
          throw new Error('Invalid path in the transaction backup plan.');
        }
        return file.replace(/\\/g, '/');
      });
      if (!fs.existsSync(backupRoot)) fs.mkdirSync(backupRoot, { recursive: true });
      const originalHashes = tx.originalHashes;
      for (const rel of tx.files) {
        const src = path.join(gameDir, rel);
        const dst = path.join(backupRoot, rel);
        if (!fs.existsSync(src)) continue;
        originalHashes[rel] = hashFile(src);
        if (!originalHashes[rel]) throw new Error(`Nao foi possivel conferir o original: ${rel}`);
        fs.mkdirSync(path.dirname(dst), { recursive: true });
        fs.copyFileSync(src, dst);
      }
      tx.backupDir = backupRoot;

      const bver = verifyBackup(backupRoot, Object.keys(originalHashes), originalHashes);
      if (!bver.verified) {
        return {
          status: STATUS.NOT_APPLIED,
          committed: false,
          clean: true,
          applied: false,
          error: `Backup invalido: ${bver.missing.length} arquivo(s) ausentes, ${bver.mismatched.length} divergentes. `
            + 'Nada foi escrito no jogo.',
          backupDetail: bver,
          stage: 'BACKUP_VERIFY',
          journalId: null,
          files: tx.files.length,
          durationMs: Date.now() - startedAt,
        };
      }
    } catch (e) {
      return {
        status: STATUS.NOT_APPLIED,
        committed: false,
        clean: true,
        applied: false,
        error: `Falha ao preparar backup: ${e.message}. Nada foi escrito no jogo.`,
        stage: 'BACKUP',
        journalId: null,
        files: 0,
        durationMs: Date.now() - startedAt,
      };
    }
  }

  // ------------------------------------------------------------------
  // 2. JOURNAL: registra a transação antes da primeira escrita.
  // ------------------------------------------------------------------
  try {
    const record = journal.createTransaction(gameDir, options.engine || 'generic', { backupDir: tx.backupDir });
    tx.id = record.id;
    journal.setCommitting(record.id);
    for (const rel of tx.files) {
      journal.recordFile(
        record.id, rel,
        hashFile(path.join(gameDir, rel)),
        null,
        { absentBefore: !tx.originalHashes[rel] && !fs.existsSync(path.join(gameDir, rel)) },
      );
    }
  } catch (e) {
    // Sem journal não dá para recuperar de uma queda. Melhor não começar.
    return {
      status: STATUS.NOT_APPLIED,
      committed: false,
      clean: true,
      applied: false,
      error: `Não foi possível iniciar a transação no diário: ${e.message}. `
        + 'Nada foi escrito no jogo.',
      stage: 'JOURNAL',
      journalId: null,
      files: tx.files.length,
      durationMs: Date.now() - startedAt,
    };
  }

  // ------------------------------------------------------------------
  // 3. APPLY.
  // ------------------------------------------------------------------
  let applyResult;
  try {
    applyResult = await adapter.apply(gameDir, texts, translations, options);
  } catch (e) {
    const rb = await recoverTransaction(gameDir, options, tx, adapter, journal);
    return {
      status: rb.clean ? STATUS.FAILED_ROLLED_BACK : STATUS.FAILED_ROLLBACK_UNCONFIRMED,
      committed: false,
      applied: false,
      clean: rb.clean,
      error: `O adapter lançou durante a aplicação: ${e.message}`,
      rollback: rb,
      stage: 'APPLY',
      journalId: tx.id,
      files: tx.files.length,
      durationMs: Date.now() - startedAt,
    };
  }

  if (!applyResult || applyResult.success !== true) {
    const detail = (applyResult && (applyResult.error || applyResult.reason))
      || 'adapter não confirmou sucesso';
    const rb = await recoverTransaction(gameDir, options, tx, adapter, journal);
    return {
      status: rb.clean ? STATUS.FAILED_ROLLED_BACK : STATUS.FAILED_ROLLBACK_UNCONFIRMED,
      committed: false,
      applied: false,
      clean: rb.clean,
      error: `Aplicação falhou: ${detail}`,
      adapterResult: applyResult || null,
      rollback: rb,
      stage: 'APPLY',
      journalId: tx.id,
      files: tx.files.length,
      durationMs: Date.now() - startedAt,
    };
  }

  // ------------------------------------------------------------------
  // 4. VERIFY: relê o disco e compara com o que foi aplicado.
  // ------------------------------------------------------------------
  const expectations = (applyResult.fileHashes || []).map((h) => ({
    path: h.path, expectedHash: h.hash,
  }));
  let vres;
  if (expectations.length === 0) {
    // O adapter não declarou hashes. Não podemos confirmar os bytes.
    vres = {
      verified: false,
      checked: 0,
      matched: 0,
      wrong: [],
      reason: 'adapter não forneceu hashes dos arquivos escritos; a aplicação '
        + 'não pode ser verificada independentemente',
    };
  } else {
    vres = verifyApplied(gameDir, expectations);
  }

  if (!vres.verified) {
    const rb = await recoverTransaction(gameDir, options, tx, adapter, journal);
    return {
      status: rb.clean ? STATUS.FAILED_ROLLED_BACK : STATUS.FAILED_ROLLBACK_UNCONFIRMED,
      committed: false,
      // Aplicou alguma coisa, mas não no estado esperado.
      applied: true,
      clean: rb.clean,
      error: `A aplicação não foi confirmada em disco: ${vres.reason
        || `${vres.wrong.length} arquivo(s) divergem do esperado`}.`,
      verify: vres,
      rollback: rb,
      stage: 'VERIFY',
      journalId: tx.id,
      files: tx.files.length,
      durationMs: Date.now() - startedAt,
    };
  }

  // ------------------------------------------------------------------
  // 5. COMMIT: só agora, com backup verificado + escrita feita + disco conferido.
  // ------------------------------------------------------------------
  try {
    journal.setCommitted(tx.id);
  } catch (e) {
    // O jogo está correto, mas o diário não registrou. Declarar o commit
    // mesmo assim seria mentir sobre a recuperabilidade; declarar falha
    // seria exagerado, porque os dados estão lá.
    return {
      status: STATUS.COMMITTED,
      committed: true,
      applied: true,
      clean: true,
      error: null,
      warning: `A aplicação foi confirmada em disco, mas o diário não pôde `
        + `registrar o commit: ${e.message}. Uma recuperação automática após `
        + 'queda pode não reconhecer esta transação.',
      journalId: tx.id,
      verify: vres,
      files: tx.files.length,
      durationMs: Date.now() - startedAt,
    };
  }

  // Audit 2026-12-06 (.ot_tx_backup retention): the transaction copy is only
  // dropped when the adapter's own session backup holds every original with
  // the same SHA-256. Otherwise it is the only copy a restore can use.
  const txBackup = settleTxBackup(gameDir, tx, journal, () => sessionCopyProof(gameDir, adapter, options, tx.originalHashes));
  return {
    status: STATUS.COMMITTED,
    committed: true,
    applied: true,
    clean: true,
    error: null,
    warning: null,
    journalId: tx.id,
    backupDir: txBackup.retained ? tx.backupDir : null,
    txBackup,
    verify: vres,
    adapterResult: applyResult,
    files: tx.files.length,
    durationMs: Date.now() - startedAt,
  };
}

/**
 * Executa o rollback e classifica se ele foi confirmado.
 *
 * FASE 6 — o relatorio expoe `clean` E `ok` com o mesmo valor. A primeira
 * versao devolvia so `ok`, e o chamador lia `rb.clean` — que vinha
 * `undefined`, portanto falso por coerção. Um rollback que TINHA funcionado
 * era reportado como "nao confirmado", e o usuario recebia aviso de estado
 * possivelmente parcial com o jogo intacto. Divergencia de nome de campo
 * entre escritor e leitor e um falso negativo silencioso.
 */
async function recoverTransaction(gameDir, options, tx, adapter, journal) {
  const result = await rollback(gameDir, options, tx, adapter);
  if (!result.clean) return result;
  const { resolveInsideRoot } = require('./applyContract');
  const mismatches = tx.files.filter(relative => {
    const target = path.join(gameDir, relative);
    if (!resolveInsideRoot(gameDir, relative)) return true;
    const expected = tx.originalHashes[relative];
    if (expected) return hashFile(target) !== expected;
    return fs.existsSync(target);
  });
  if (mismatches.length) return { ...result, ok: false, clean: false,
    detail: 'Restored files do not match the transaction snapshot.', mismatches };
  let journalWarning = null;
  try {
    journal.setRolledBack(tx.id);
  } catch (error) {
    journalWarning = error.message;
  }
  // Every file now matches its original hash, so the copy is no longer needed.
  const txBackup = settleTxBackup(gameDir, tx, journal, () => ({ proven: true,
    reason: 'game files match the original hashes after rollback' }));
  return journalWarning ? { ...result, journalWarning, txBackup } : { ...result, txBackup };
}

/**
 * Proof that the adapter's session backup holds every original byte-for-byte.
 * Reads the session metadata and hashes each stored copy.
 */
function sessionCopyProof(gameDir, adapter, options, originalHashes) {
  const manager = adapter && adapter.backupManager;
  const sessionId = options && options.sessionId;
  if (!manager || typeof manager.backupDirName !== 'string' || typeof sessionId !== 'string' || !sessionId) {
    return { proven: false, reason: 'the adapter has no session backup for this run' };
  }
  const { resolveInsideRoot } = require('./applyContract');
  const sessionDir = path.join(gameDir, manager.backupDirName, 'sessions', sessionId);
  if (!resolveInsideRoot(gameDir, path.relative(gameDir, sessionDir))) {
    return { proven: false, reason: 'the session backup path escapes the game' };
  }
  let metadata;
  try {
    metadata = JSON.parse(fs.readFileSync(path.join(sessionDir, 'metadata.json'), 'utf8'));
  } catch (error) {
    return { proven: false, reason: 'session backup metadata unreadable: ' + error.message };
  }
  const records = new Map((metadata.files || []).map(item => [item.relPath, item.sha256]));
  const missing = [];
  for (const [relative, expected] of Object.entries(originalHashes)) {
    const stored = path.join(sessionDir, 'original', relative);
    if (records.get(relative) !== expected || !resolveInsideRoot(sessionDir, path.join('original', relative))
        || hashFile(stored) !== expected) missing.push(relative);
  }
  return missing.length
    ? { proven: false, reason: 'the session backup lacks or alters: ' + missing.join(', '), missing }
    : { proven: true, reason: 'session ' + sessionId + ' holds every original with the same SHA-256', sessionId };
}

/** Removes the transaction copy only after `proof()` says another copy (or the game itself) holds the originals. */
function settleTxBackup(gameDir, tx, journal, proof) {
  if (!tx.backupDir) return { retained: false, reason: 'no transaction copy was made' };
  const evidence = proof();
  if (!evidence.proven) return { retained: true, path: tx.backupDir, reason: evidence.reason };
  const { resolveInsideRoot } = require('./applyContract');
  if (!resolveInsideRoot(gameDir, path.relative(gameDir, tx.backupDir))) {
    return { retained: true, path: tx.backupDir, reason: 'the copy is outside the game; left in place' };
  }
  try {
    fs.rmSync(tx.backupDir, { recursive: true, force: true });
  } catch (error) {
    return { retained: true, path: tx.backupDir, reason: 'removal failed: ' + error.message };
  }
  const parent = path.dirname(tx.backupDir);
  if (path.basename(parent) === '.ot_tx_backup') {
    try { fs.rmdirSync(parent); } catch (_) { /* other transactions still keep copies */ }
  } else if (path.basename(parent) === 'sessions') {
    try { fs.rmdirSync(parent); fs.rmdirSync(path.dirname(parent)); } catch (_) { /* other sessions remain */ }
  }
  try { if (tx.id) journal.setBackupRemoved(tx.id, evidence.reason); } catch (_) { /* the removal itself is reported below */ }
  return { retained: false, removed: tx.backupDir, reason: evidence.reason };
}

/**
 * Write guard for the adapters that make their own session backup instead of
 * planning a transaction (Ren'Py, Unity, Godot, Wolf, Electron, RGSS). While
 * `run` is active, every session backup of the game opens a journal record
 * before the adapter's first write. If the application dies, the next start
 * finds the record and brings the originals back from that session.
 * `extraFiles` are files the adapter may create outside its backup.
 */
const guardScope = new AsyncLocalStorage();

function openWriteGuard({ gameDir, engine = 'generic', extraFiles = [], journal = require('./transactionJournal') }) {
  const scope = {
    gameDir: path.resolve(gameDir), engine, journal, ids: [], seen: new Set(),
    created: extraFiles.map(file => path.resolve(gameDir, file)).filter(file => !fs.existsSync(file)),
  };
  const settle = (method) => {
    for (const id of scope.ids) journal[method](id);
    return scope.ids.length > 0;
  };
  return {
    run: work => guardScope.run(scope, work),
    commit: () => settle('setCommitted'),
    undone: () => settle('setRolledBack'),
    info: () => ({ used: scope.ids.length > 0, journalId: scope.ids[0] || null, files: scope.seen.size }),
  };
}

/** Called by the backup manager when a session backup is complete and verified. */
function noteSessionBackup(gameDir, metadata, originalFilesDir) {
  const scope = guardScope.getStore();
  if (!scope) return;
  const root = path.resolve(gameDir);
  const fromScope = path.relative(scope.gameDir, root);
  if (fromScope.startsWith('..') || path.isAbsolute(fromScope)) return;
  // The first copy of a file is the original; a later session holds our own output.
  const fresh = (relative) => {
    const key = path.join(root, relative).toLowerCase();
    if (scope.seen.has(key)) return false;
    scope.seen.add(key);
    return true;
  };
  const originals = metadata.files.filter(file => fresh(file.relPath));
  const created = [...(metadata.createdFiles || []),
    ...scope.created.map(file => path.relative(root, file).replace(/\\/g, '/')).filter(file => !file.startsWith('..') && !path.isAbsolute(file))]
    .filter(fresh);
  if (!originals.length && !created.length) return;
  const record = scope.journal.createTransaction(root, scope.engine, { backupDir: originalFilesDir, sessionCopy: true });
  scope.ids.push(record.id);
  for (const file of originals) scope.journal.recordFile(record.id, file.relPath, file.sha256, null);
  for (const file of created) scope.journal.recordFile(record.id, file, null, null, { absentBefore: true });
  scope.journal.setCommitting(record.id);
}

/** Removes the temporary files our writers leave beside a file when they are killed. */
function removeHalfWritten(target) {
  const folder = path.dirname(target), base = path.basename(target);
  if (!fs.existsSync(folder)) return;
  for (const name of fs.readdirSync(folder)) {
    const ours = /^\.opent-(?:managed|i2|text|ui|pck|restore)-/.test(name)
      || (name.startsWith(base) && /^\.opent-(?:[0-9a-f-]+\.tmp|replaced-[0-9a-f]+)$/.test(name.slice(base.length)));
    const file = path.join(folder, name);
    if (ours && fs.lstatSync(file).isFile()) fs.rmSync(file, { force: true });
  }
}

/**
 * Audit 2026-12-06: recovery after a crash, in a NEW process. Reads the
 * journal, restores each recorded file from the recorded copy after checking
 * the copy against the original hash, and re-reads the game. The copy is
 * removed only when every file matches its original hash; otherwise the
 * transaction is marked failed and the copy stays for investigation.
 */
function recoverInterrupted({ journal = require('./transactionJournal'), gameDir = null } = {}) {
  const { resolveInsideRoot } = require('./applyContract');
  const unfinished = journal.listUnfinished();
  const results = [];
  for (const record of unfinished) {
    if (gameDir) {
      // The game folder or one of its subfolders (the lock may be taken on
      // the folder above the detected data folder).
      const inside = path.relative(path.resolve(gameDir), path.resolve(record.gamePath));
      if (inside.startsWith('..') || path.isAbsolute(inside)) continue;
    }
    const game = record.gamePath;
    const outcome = { txId: record.id, gamePath: game, restored: [], unchanged: [], failed: [] };
    const backupDir = record.backupDir;
    if (!backupDir || !resolveInsideRoot(game, path.relative(game, backupDir))) {
      outcome.status = 'NO_USABLE_COPY';
      outcome.reason = backupDir ? 'the recorded copy is outside the game' : 'the journal records no copy';
      results.push(outcome);
      continue;
    }
    for (const file of record.files || []) {
      const relative = file.relativePath;
      const target = path.join(game, relative);
      const source = path.join(backupDir, relative);
      if (!resolveInsideRoot(game, relative) || !resolveInsideRoot(backupDir, relative)) {
        outcome.failed.push({ file: relative, error: 'path escapes the game' });
        continue;
      }
      try { removeHalfWritten(target); } catch (error) {
        outcome.failed.push({ file: relative, error: 'a half-written copy could not be removed: ' + error.message });
        continue;
      }
      if (file.absentBefore === true && !file.originalHash) {
        try { fs.rmSync(target, { force: true }); } catch (error) {
          outcome.failed.push({ file: relative, error: error.message });
          continue;
        }
        // The folder made for the new file goes too, when nothing else is in it.
        if (path.dirname(target) !== path.resolve(game)) {
          try { fs.rmdirSync(path.dirname(target)); } catch (_) { /* the game keeps other files there */ }
        }
        outcome.restored.push(relative);
        continue;
      }
      if (!file.originalHash) {
        outcome.failed.push({ file: relative, error: 'no original hash recorded' });
        continue;
      }
      if (hashFile(target) === file.originalHash) { outcome.unchanged.push(relative); continue; }
      if (hashFile(source) !== file.originalHash) {
        outcome.failed.push({ file: relative, error: 'the copy does not match the original hash' });
        continue;
      }
      try {
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.copyFileSync(source, target);
      } catch (error) {
        outcome.failed.push({ file: relative, error: error.message });
        continue;
      }
      if (hashFile(target) === file.originalHash) outcome.restored.push(relative);
      else outcome.failed.push({ file: relative, error: 'restored bytes differ from the original' });
    }
    if (outcome.failed.length) {
      outcome.status = 'RECOVERY_FAILED';
      outcome.backupRetained = backupDir;
      try { journal.setFailed(record.id, 'crash recovery failed: ' + outcome.failed.map(item => item.file).join(', ')); } catch (_) { /* reported */ }
    } else {
      outcome.status = 'RECOVERED';
      try { journal.setRolledBack(record.id); } catch (error) { outcome.journalWarning = error.message; }
      outcome.txBackup = settleTxBackup(game, { id: record.id, backupDir: record.sessionCopy ? path.dirname(backupDir) : backupDir }, journal,
        () => ({ proven: true, reason: 'every recorded file matches its original hash' }));
    }
    results.push(outcome);
  }
  if (unfinished.corrupt) results.corrupt = unfinished.corrupt;
  return results;
}

/**
 * Audit 2026-12-06 (A-30): crash recovery when the application starts. Each
 * game with an unfinished transaction is recovered only while this process
 * holds its operation lock, so a transaction still running in another live
 * process (the CLI, a second window) is never touched: its lock is busy and
 * the game is skipped. A game folder that is not reachable now (removed
 * drive, renamed folder) is skipped and its journal kept for the next start.
 */
function recoverAtStartup({ journal = require('./transactionJournal'), lock = require('./gameMutationLock'), log = () => {} } = {}) {
  const unfinished = journal.listUnfinished();
  const games = [...new Set(unfinished.map(record => path.resolve(record.gamePath)))];
  const results = [];
  for (const game of games) {
    if (!fs.existsSync(game)) {
      results.push({ gamePath: game, status: 'GAME_MISSING' });
      log('warn', `[Recuperação] Transação interrompida em ${game}, mas a pasta não está acessível agora; o registro foi mantido para a próxima abertura.`);
      continue;
    }
    let release;
    try {
      release = lock.acquire(game);
    } catch (error) {
      results.push({ gamePath: game, status: 'SKIPPED_BUSY', reason: error.message });
      log('info', `[Recuperação] ${game} está em uso por outra operação; a transação dela não foi tocada.`);
      continue;
    }
    try {
      for (const outcome of recoverInterrupted({ journal, gameDir: game })) {
        results.push(outcome);
        if (outcome.status === 'RECOVERED') {
          log('success', `[Recuperação] Gravação interrompida desfeita em ${game}: ${outcome.restored.length} arquivo(s) restaurado(s), ${outcome.unchanged.length} já original(is).`);
        } else {
          log('error', `[Recuperação] Gravação interrompida em ${game} NÃO foi desfeita (${outcome.status}): ${(outcome.failed || []).map(item => item.file + ': ' + item.error).join('; ') || outcome.reason || ''}. A cópia foi mantida em ${outcome.backupRetained || 'nenhum lugar registrado'}.`);
        }
      }
    } finally {
      if (release) release();
    }
  }
  if (unfinished.corrupt) {
    results.corrupt = unfinished.corrupt;
    log('error', `[Recuperação] ${unfinished.corrupt.length} registro(s) de transação ilegível(is): ${unfinished.corrupt.map(item => item.file).join(', ')}.`);
  }
  return results;
}

async function rollback(gameDir, options, tx, adapter) {
  const done = (extra) => ({ attempted: true, ok: true, clean: true, ...extra });
  const unconfirmed = (extra) => ({
    attempted: true, ok: false, clean: false, ...extra,
  });

  // 1. Tenta pelo adapter (que conhece o formato do jogo).
  if (adapter && typeof adapter.rollback === 'function') {
    try {
      const r = await adapter.rollback(gameDir, options);
      if (r === true || (r && typeof r === 'object' && (r.success === true || r.ok === true))) {
        return done({ adapterResult: r === true ? null : r });
      }
      return unconfirmed({
        adapterResult: r === undefined ? null : r,
        detail: (r && typeof r === 'object' && (r.error || r.reason))
          || 'adapter nao confirmou a restauracao',
      });
    } catch (e) {
      return unconfirmed({ detail: `adapter.rollback lancou: ${e.message}` });
    }
  }
  // 2. Sem adapter: restaura do backup que nos mesmos fizemos, por hash.
  if (tx.backupDir) {
    const { resolveInsideRoot } = require('./applyContract');
    const results = { restored: 0, failed: [] };
    for (const rel of tx.files) {
      const src = path.join(tx.backupDir, rel);
      const dst = path.join(gameDir, rel);
      try {
        if (!resolveInsideRoot(tx.backupDir, rel) || !resolveInsideRoot(gameDir, rel) ||
            !fs.existsSync(src)) { results.failed.push(rel); continue; }
        fs.mkdirSync(path.dirname(dst), { recursive: true });
        fs.copyFileSync(src, dst);
        // Confere por hash: restaurar nao e o mesmo que restaurar o certo.
        if (hashFile(src) !== hashFile(dst)) results.failed.push(rel);
        else results.restored++;
      } catch (e) {
        results.failed.push(rel);
      }
    }
    const allOk = results.failed.length === 0;
    const detail = allOk
      ? `${results.restored} arquivo(s) restaurados e verificados por hash`
      : `${results.failed.length} arquivo(s) nao puderam ser restaurados: `
        + results.failed.join(', ');
    return allOk
      ? done({ restored: results.restored, failed: [], detail })
      : unconfirmed({ restored: results.restored, failed: results.failed, detail });
  }
  return {
    attempted: false, ok: false, clean: false,
    detail: 'nenhum mecanismo de rollback disponivel',
  };
}

module.exports = {
  applyTransaction,
  openWriteGuard,
  noteSessionBackup,
  recoverInterrupted,
  recoverAtStartup,
  rollback,
  verifyBackup,
  verifyApplied,
  hashFile,
  hashText,
  STATUS,
};
