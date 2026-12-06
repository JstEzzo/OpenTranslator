# Fichas — núcleo do fluxo de tradução, aplicação e backup

Legenda: **L** leitura completa; **G** grafo de `require`; **T** teste executado; **D** diff revisado. IDs de achado (A-xx) remetem a [achados.md](achados.md).

---

## `src/core/gameService.js` (450 linhas)

- **Finalidade:** fachada única de operações de jogo usada pela CLI e pelas RPCs: análise, simulação, job de tradução em segundo plano, restauração e lançamento do jogo.
- **Quem chama:** `src/cli/main.js`, `src/services/rpcHandlers.js` (G). **Chama:** `engineDetector`, `engineRegistry`, `translationPipeline`, `jobSystem`, `ownedProcess`, `backupManager`, `selfTest`, `diagnosticBundle`, `translationMemory`, `gameMutationLock`, `strategyPlanner`, `shutdownCoordinator`, `imageTranslationService`.
- **Estado/efeitos:** mapa `activeTranslationJobs` (pasta → job) e conjunto `restoringGames` impedem duas operações no mesmo jogo no mesmo processo; o arquivo de trava `.opentranslator-operation.lock` impede entre processos (CLI × app). Jobs gravados em `data/jobs/`.

| Linhas | O que o trecho faz | Como foi verificado | Problema encontrado |
|---|---|---|---|
| 1-23 | Imports. | L, G | `transactionJournal` (linha 2) é importado e não usado. |
| 24-30 | Construtor: pipeline, `BackupManager` padrão (`.opent_backup`), mapas de operação ativa. | L | — |
| 35-63 | `analyzeGame`: detecta engine, resolve adaptador, capacidades e plano de estratégias; não grava nada. | L | — |
| 68-70 | `dryRun`: delega ao pipeline. | L | — |
| 75-88 | `applyTranslation`: recusa traduções prontas (`PREPARED_TRANSLATIONS_UNSUPPORTED`), pega a trava e roda o pipeline. | L | — |
| 93-102 | `startTranslationJob`: recusa durante encerramento, pasta inexistente ou operação ativa no jogo; cria o job. | L | — |
| 104-121 | `canResume`/`resumeTranslationJob`: só retoma jobs que não começaram a aplicar (`applyStarted === false`) e não foram pulados por fonte já modificada. | L | — |
| 123-207 | `runTranslationJob`: em segundo plano detecta, pega a trava, roda o pipeline com `sessionId = job.id`, opcionalmente traduz imagens (só se o usuário pediu), grava checkpoint e mapeia o resultado para o estado do job: `completed` (sucesso ou `EXTRACTED_TEXTS_APPLIED` com todas as condições de verificação), `cancelled`, `skipped`, ou `failed` com contagem aplicada/pendente. Libera trava e mapa no `finally`. | L, T `automationCli`, `backgroundJobLifecycle` | — |
| 209-219 | `getJob`/`listJobs`: anexam `resumable`. | L | — |
| 220-262 | `rollback`: recusa jogo ocupado, pega a trava e chama `restoreGame`; libera no `finally`. | L | Sugestão A-03: trava órfã após queda do processo deixa o jogo em `GAME_BUSY` até remoção manual. |
| 264-381 | `restoreGame`: com `backupStore` explícito restaura exatamente aquela sessão (`restoreSessionBackup`); sem ele chama `adapter.rollback` e só declara sucesso se o adaptador afirmar `success/ok === true` e nenhum sinal de integridade for `false`; sem adaptador, usa o `BackupManager` padrão. | L, T `recoveryEvidence`, `wolfRecoveryIntegrity`, `adapterBackupGate` | — |
| 383-390 | `getBackupStores`: loja `default` e, se o adaptador tiver outra pasta de backup, a loja `engine`. | L | — |
| 392-408 | `listRecoveryBackups`: sessões das duas lojas, marcando as de jobs interrompidos após o início da aplicação. | L | — |
| 414-437 | `launchGame`: inicia o executável destacado e registra como processo próprio. | L | — |
| 439-449 | `selfTest`, `exportDiagnosticBundle`, instância única exportada. | L | — |

---

## `src/core/gameMutationLock.js` (29 linhas)

- **Finalidade:** trava em disco por jogo, compartilhada entre CLI e aplicativo.
- **Quem chama:** `gameService.js`, `imageTranslationService.js` (G).

| Linhas | O que o trecho faz | Como foi verificado | Problema encontrado |
|---|---|---|---|
| 1-5 | Imports. | L | — |
| 6-26 | `acquire`: cria `<jogo>/.opentranslator-operation.lock` com `wx` (falha `GAME_BUSY` se existir), grava PID e data, devolve função que apaga o arquivo. | L, T `automationCli` | A-03 (sugestão): não há detecção de trava órfã (PID morto). A mensagem orienta remover manualmente. |
| 28 | Exporta `acquire`. | L | — |

---

## `src/core/translationPipeline.js` (1100 linhas)

- **Finalidade:** orquestra uma tradução completa: detectar → extrair → revisar extração → cache/memória/glossário → provedor → QA → validação do adaptador → aplicação (transacional quando suportado) → releitura do disco → certificado.
- **Quem chama:** `gameService.js` (G) e várias suítes de teste. **Chama:** `engineDetector`, `engineRegistry`, `codeProtector`, `backupManager`, `qaEngine`, `translationQuality`, `translationMemory`, `translationAccounting`, `jobPersistence`, `globalCircuitBreaker`, `coverageGuarantor`, `applyTransaction`, `applyVerifier`, `translationCertificate`, `services/cache` (glossário e traduções comuns), `translation/translator`, `translation/protectedTextRetry`, `extraction/buildUniverse`, `extraction/reviewExtraction`.
- **Entradas:** pasta do jogo e opções (`sl`, `tl`, `provider/engine`, `allowPartial`, `glossaryPath`, `runtimeRequired`, `sessionId`, `onProgress`). **Saídas:** objeto de resultado com `success`, `status`, `certificate`, `appliedCount`, `pending`, `fileEvidence`. **Efeitos:** grava nos arquivos do jogo via adaptador; grava memória de tradução (SQLite) e jobs de retomada em `data/`.

| Linhas | O que o trecho faz | Como foi verificado | Problema encontrado |
|---|---|---|---|
| 1-27 | Imports. | L, G | — |
| 34-40 | `providerStopStatus`: classifica a parada do provedor (bloqueio/limite/indisponível) pelo estado do disjuntor. | L | Para `bing` e rotação `multi` consulta só `google:gtx` (ou `papago`); a causa exibida pode não ser a do provedor que parou (sugestão). |
| 43-46 | Construtor: registro de adaptadores e `BackupManager`. | L | — |
| 48-108 | `dryRun`: detecta, recusa pasta sem jogo e pacote protegido, extrai, revisa extração, falha com `NO_DISPLAY_TEXT_FOUND` se zero textos, e devolve amostras e contagens sem gravar nada. | L, T `nonGameInputs` | — |
| 110-131 | `run` início: medição de etapas, retorno de cancelamento, recusa do provedor offline, desvio para `dryRun`. | L, T `offlineDisabled` | — |
| 132-146 | Detecção e escolha do adaptador; sem adaptador → falha. | L | — |
| 147-188 | Extração com `reuseAppliedSource`; falha de extração vira `FAILED_EXTRACTION` (nunca "nada a traduzir"). | L, T `universeCount` | — |
| 189-205 | `checkTranslationSource` do adaptador (fonte já modificada → pula); extração bem-sucedida e vazia → `NOTHING_TO_TRANSLATE` com `success:true`. | L | A-05 (suspeita/inconsistência): `dryRun` trata o mesmo caso como falha `NO_DISPLAY_TEXT_FOUND`. O teste `universeCount` U7/U8 fixa o comportamento atual como decisão de projeto. |
| 206-231 | Monta textos por id, identidade do jogo, glossário global + glossário da pasta (`data/glossaries/<sha256>.json` ou `--glossary`); glossário que não é lista → `INVALID_GLOSSARY`. | L | Um JSON inválido no glossário lança exceção; o job termina `FAILED` com a mensagem do parser (aceitável). |
| 232-265 | Cache local `trans_cache.json` (só se `sl`/`tl` batem, ou formato legado com opção explícita) e `getSafeCacheEntry`. | L | — |
| 266-322 | Para cada texto: glossário → `appliedTranslation` → cache local → memória → traduções comuns; só aceita se diferente da fonte e aprovado em `TranslationQuality.inspect` e `QAEngine.validate`; senão fica pendente. | L | — |
| 323-333 | Contabilidade de textos em cache. | L | — |
| 335-347 | Provedor `mock` (testes) prefixa `[PT]`. | L | — |
| 348-378 | Chamada do tradutor em lote; o callback grava na memória só pares aprovados no QA. | L | — |
| 379-420 | Respostas rejeitadas: até 8 são retraduzidas isoladamente (ou por partes, se faltou token protegido); se sobrarem rejeições que não sejam só de repetição/token, ou nada foi traduzido → `FAILED_QA` sem gravar. | L, T `qaDecisionBranches` | — |
| 421-440 | Aceita traduções reais (diferentes da fonte) e grava na memória. | L | — |
| 442-497 | Limite de requisição: fallback para Papago se permitido. | L | O fallback Papago (linha ~466) é chamado sem `options` (sem flags da rodada); cancelamento ainda é observado dentro do tradutor via `shutdownCoordinator` (sugestão). |
| 498-512 | Grava job de retomada (`JobPersistence`). | L | Indentação irregular nas linhas 507-508 (só estilo). |
| 514-570 | Modo normal com pendências após limite → certificado de falha sem aplicar nada. | L, T `partialApplicationPolicy` | — |
| 572-584 | `CoverageGuarantor.auditAndRecover`: segunda passagem e auditoria de cobertura. | L | — |
| 585-627 | Restaura tokens protegidos, normaliza, roda QA linguístico e estrutural; remove as entradas reprovadas e reaudita a cobertura. | L | — |
| 629-670 | Sem traduções válidas → `FAILED_QA`/`INCOMPLETE`/`INCOMPLETE_RATE_LIMITED`; pendências no modo normal → `INCOMPLETE` sem gravar. | L, T `partialApplicationPolicy` | — |
| 672-685 | `adapter.validate` antes de aplicar. | L | O retorno de falha não tem `status` (vira `FAILED` no job). |
| 686-723 | Plano transacional (`planApply`) só para adaptadores que o declaram (Construct, GDevelop). | L, T `pipelineTransaction`, `constructTransaction` | — |
| 724-768 | Aplica via `applyTransaction` ou `adapter.apply` direto. | L | — |
| 770-821 | Falha de aplicação: tenta `adapter.rollback(targetDir, options)` e declara se o rollback foi confirmado. | L, T `adapterBackupGate` | A-02 (corrigido nos adaptadores): o rollback chamado aqui restaurava a sessão mais recente de outra tradução em 5 adaptadores. |
| 823-862 | Releitura do disco (`verifyApplied`); exceção vira relatório não verificado. | L | — |
| 863-903 | Diferenças não aplicadas, cobertura por recurso, `alreadyUpToDate` (zero diferenças), evidência SHA-256 dos arquivos modificados (só dentro do jogo). | L | — |
| 905-975 | Status de runtime (exigido → `UNVERIFIED`), universo declarado pelo adaptador e emissão do certificado. | L, T `certificateCoherence`, `coverageTruth` | — |
| 976-1003 | Certificado sem sucesso → falha com contagens e evidência. | L | — |
| 1004-1036 | Sucesso (integral ou parcial) com contagens. | L | — |
| 1037-1096 | Exceção durante a aplicação: rollback com resultado verificado e aviso `clean:false` quando não confirmado. | L | — |
| 1099 | Exporta a classe. | L | — |

---

## `src/core/backupManager.js` (575 linhas)

- **Finalidade:** backup por sessão com SHA-256 e restauração verificada.
- **Quem chama:** pipeline, `gameService`, `jobSystem`, `gameEngine`, `patchInstaller`, `pluginSafePatcher`, `realGameWorkflow`, `realTranslationWorkflow`, `cli/main` e 13 adaptadores (G).
- **Formato em disco:** `<jogo>/<backupDirName>/sessions/<sessionId>/metadata.json` + `original/<caminho relativo>`; `metadata.json` tem `backupId`, `sessionId`, `transactionId`, `gamePath`, `createdAt`, `engine`, `files[{relPath, sha256, size}]`, `createdFiles[]`.

| Linhas | O que o trecho faz | Como foi verificado | Problema encontrado |
|---|---|---|---|
| 1-16 | Cabeçalho e imports. | L | — |
| 17-34 | `unlinkedPath`: recusa caminho absoluto, com `:`, `..` ou link simbólico em qualquer segmento. | L, T `applyContainmentAlias` | — |
| 37-39 | Construtor: pasta de backup (padrão `.opent_backup`). | L | — |
| 41-76 | `listSessions`: só sessões cujo `metadata.json` é arquivo regular ≤ 4 MB, `sessionId` igual à pasta, `gamePath` igual ao jogo, caminhos relativos sem `..`, e com pelo menos um arquivo; ordena por data. | L, T `backupSessionIntegrity` | — |
| 81-101 | `getFileHash`: SHA-256 (em blocos de 4 MB acima de 64 MB); `null` se não existe. | L | — |
| 109-176 | `createDirectoryManifest`: manifesto de hashes de uma pasta, ignorando backups e logs. | L | Não ignora `.opentranslator-operation.lock` (o lock é arquivo, e o filtro `.opent_` vale só para pastas). Quem usa o manifesto (`realTranslationWorkflow`) compara antes e depois; sem impacto no fluxo do produto (sugestão). |
| 185-251 | `compareManifests`: adicionados, removidos, modificados e restauração perfeita. | L | — |
| 260-341 | `createSessionBackup`: valida identidade, recusa sessão existente, recusa arquivo novo planejado que já existe, copia com `COPYFILE_EXCL`, confere hash da cópia, grava `metadata.json` via arquivo temporário + rename. Falha → `{success:false}`. | L, T `backupSessionIntegrity`, `adapterBackupGate` | — |
| 349-558 | `restoreSessionBackup`: localiza a sessão por `sessionId`/`backupId`/`transactionId`; sem identidade, escolhe a mais recente pelo nome da pasta. Confere identidade, `gamePath`, caminhos contidos e sem links, hash de cada cópia; restaura cada arquivo por cópia temporária + rename e confere o hash final; remove arquivos criados; só então apaga a sessão. Qualquer falha devolve `success:false` com `backupRetained:true`. | L, T `wolfRecoveryIntegrity`, `recoveryEvidence` | A-04 (suspeita): "mais recente" é pela ordem alfabética do nome; `session_<ms>` sempre vence `job_<ms>`, mesmo que mais antiga. Só ocorre se o mesmo jogo tiver sessões dos dois formatos e o usuário restaurar sem escolher a sessão. |
| 561-571 | Aliases legados `createBackup`, `restore`, `restoreOldestBackup` (este, apesar do nome, restaura a **mais recente** quando chamado sem identidade). | L | O nome `restoreOldestBackup` engana; contribuiu para A-02. |
| 574 | Exporta a classe. | L | — |

---

## `src/core/applyTransaction.js` (481 linhas)

- **Finalidade:** aplicação transacional: backup verificado → diário → `adapter.apply` → conferência dos hashes declarados → commit, ou rollback conferido contra o retrato inicial.
- **Quem chama:** `translationPipeline.js`, `applyContract.js` (G).

| Linhas | O que o trecho faz | Como foi verificado | Problema encontrado |
|---|---|---|---|
| 1-52 | Comentário de projeto e `STATUS` (`COMMITTED`, `FAILED_ROLLED_BACK`, `FAILED_ROLLBACK_UNCONFIRMED`, `NOT_APPLIED`). | L | — |
| 55-69 | `hashFile`, `hashText`. | L | — |
| 82-101 | `verifyBackup`: cópias existem e batem com os hashes. | L | — |
| 110-122 | `verifyApplied`: arquivos do jogo batem com os hashes declarados pelo adaptador. | L | — |
| 138-245 | Fase de backup: exige `filesToBackup`; recusa caminho fora do jogo; copia para `<jogo>/.ot_tx_backup/<uuid>`; confere. Qualquer falha → `NOT_APPLIED` sem escrever. | L, T `applyTransaction` | Sugestão S-04: a pasta `.ot_tx_backup/<uuid>` fica no jogo após cada commit e nunca é limpa. |
| 246-275 | Abre transação no diário (`transactionJournal`). | L | — |
| 276-317 | `adapter.apply`; exceção ou `success !== true` → rollback. | L | — |
| 318-357 | Sem hashes declarados → não verificado → rollback; com hashes, confere. | L, T `applyContract` | — |
| 358-383 | Commit no diário (aviso se o diário falhar após a escrita confirmada). | L | — |
| 395-414 | `recoverTransaction`: rollback + conferência contra os hashes originais; diário marcado como revertido. | L | — |
| 416-470 | `rollback`: prefere `adapter.rollback`; senão restaura da pasta de transação conferindo hash. | L | — |
| 472-480 | Exporta. | L | — |

---

## `src/core/applyVerifier.js` (252 linhas)

- **Finalidade:** prova pós-aplicação: reextrai o jogo e confere se cada tradução aparece no lugar certo.
- **Quem chama:** `translationPipeline.js` (G).

| Linhas | O que o trecho faz | Como foi verificado | Problema encontrado |
|---|---|---|---|
| 1-54 | Comentário; `normalizeForCompare` (CRLF→LF, espaços colapsados, trim) e `normKey` (minúsculas). | L | A comparação ignora maiúsculas/minúsculas (verificação um pouco mais fraca; sugestão). |
| 57-90 | `visibleText`, `extractTextList`, `locationKey` (arquivo + chaves/chave/linha). | L | — |
| 93-99 | `evidenceHash`: hash dos pares (esperado, resultado). | L | — |
| 112-242 | `verifyApplied`: reextrai com `verifyTargetLocale`; falha ou lista vazia → não verificado. Para textos com localização, exige exatamente a tradução naquela posição; sem localização, consome do corpus. Detecta "original ainda presente". Verificado só se zero ausentes e zero originais. | L, T `applyVerification`, `auditTranslationContracts` | — |
| 244-251 | Exporta. | L | — |

---

## `src/core/applyGate.js` (62 linhas)

- **Finalidade:** checagens pré e pós-aplicação baseadas em flags.
- **Quem chama:** só `tests/regression/run-phase5-tests.js` (G). Não está no caminho do produto.

| Linhas | O que o trecho faz | Como foi verificado | Problema encontrado |
|---|---|---|---|
| 1-3 | Imports. | L | — |
| 4-38 | `verifyPreApply`: lista de flags e validação de placeholders em amostras. | L | — |
| 39-58 | `verifyPostApply`: só checa existência da pasta e flags informadas. | L | Código sem uso no produto (A-06). |
| 61 | Exporta. | L | — |

---

## `src/core/jobSystem.js` (360 linhas)

- **Finalidade:** ciclo de vida e persistência de jobs em `data/jobs/<id>.json` e checkpoints `<id>_checkpoint.json`.
- **Quem chama:** `gameService.js`, `rpcHandlers.js`, `cli/main.js` (G).

| Linhas | O que o trecho faz | Como foi verificado | Problema encontrado |
|---|---|---|---|
| 1-36 | Imports e estados (`CREATED` … `CANCELLED`). | L | — |
| 39-47 | Construtor: pasta de jobs em `DATA_DIR/jobs`. | L | — |
| 52-97 | `createJob`: id `job_<ms>_<8 hex>`, opções de tradução normalizadas (provedor padrão `google`). | L, T `targetLanguageContract` | — |
| 99-111 | `getJob`: valida o formato do id (impede caminho arbitrário), memória → disco. | L | — |
| 116-147 | `updateJobState`: atualiza campos conhecidos e persiste. | L | — |
| 149-162 | `updateProgress`: mapeia estágio → estado; marca `applyStarted` em `applying`/`validating`. | L | — |
| 167-188 | `createSnapshot`: backup legado. | L | Sem chamadores no produto (G). |
| 193-218 | `saveCheckpoint`/`loadCheckpoint`. | L | — |
| 223-261 | `resumeJob`, `rollbackJob` (restaura a sessão mais recente do jogo, não a do job). | L | `rollbackJob` não tem chamador no produto (G); se for ligado, tem o mesmo risco de A-02. |
| 266-326 | `commitJob`, `calculateTranslationDiff`, `cancelJob`. | L | — |
| 328-337 | `persist`: grava via arquivo temporário + rename. | L | — |
| 339-353 | `listRecentJobs`: ignora arquivos ilegíveis. | L | — |
| 356-359 | Instância única e exports. | L | — |

---

## `src/core/partialApply.js` (159 linhas)

- **Finalidade:** semântica única de "deu certo só em parte": `PartialReport.report()` devolve `success:false` se houve qualquer falha.
- **Quem chama:** `backupManager` e 13 adaptadores (G).

| Linhas | O que o trecho faz | Como foi verificado | Problema encontrado |
|---|---|---|---|
| 1-59 | Comentário de projeto. | L | — |
| 62-108 | Classe: `ok`, `fail`, `skip`, getters `failed/partial/complete`. | L | — |
| 117-147 | `report`: `success`, `status` (`PARTIAL`/`COMPLETE`), contagens, até 20 falhas, aviso. | L | — |
| 154-158 | `complete()` e exports. | L | — |

---

## `src/engines/rollbackResult.js` (92 linhas)

- **Finalidade:** normaliza o retorno de rollback dos adaptadores sem inventar lista de arquivos.
- **Quem chama:** 14 adaptadores (G).

| Linhas | O que o trecho faz | Como foi verificado | Problema encontrado |
|---|---|---|---|
| 1-47 | Comentário de projeto. | L | — |
| 48-89 | `rollbackResult`: `success` só com `res.success === true`; `restoredFiles` real ou `null`; `verified` exige lista não vazia; avisos. | L, T `engineAndRollback` | — |
| 91 | Exporta. | L | — |

---

## `src/translation/extraction/reviewExtraction.js` (57 linhas)

- **Finalidade:** filtra entradas técnicas (código, URL, documentação) e garante ids únicos antes de traduzir.
- **Quem chama:** `translationPipeline.js` (G).

| Linhas | O que o trecho faz | Como foi verificado | Problema encontrado |
|---|---|---|---|
| 1-19 | Categorias técnicas e `technicalReason`. | L | — |
| 21-54 | `reviewExtraction`: id ausente ou duplicado → `INVALID_EXTRACTION_RECORDS` (impede tradução no texto errado); só entradas técnicas → `NO_DISPLAY_TEXT_FOUND`; devolve `extractionReview`. | L, T `pipelineLanguageSelection` | — |
| 56 | Exporta. | L | — |

---

## `src/translation/extraction/buildUniverse.js` (89 linhas)

- **Finalidade:** total de textos do jogo para o certificado: o declarado pelo adaptador, ou "desconhecido" (`EXTRACTED_ONLY`).
- **Quem chama:** `translationPipeline.js` (G).

| Linhas | O que o trecho faz | Como foi verificado | Problema encontrado |
|---|---|---|---|
| 1-23 | Comentário. | L | — |
| 24-87 | `buildUniverse`: campos declarados, `options.totalDetected`, ou universo desconhecido. | L, T `universeCount` | — |
| 89 | Exporta. | L | — |
