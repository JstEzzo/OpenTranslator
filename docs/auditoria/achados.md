# Achados da auditoria (2026-12-05/06)

Classificação: **Defeito confirmado** (reproduzido ou demonstrado pelo código, com teste quando possível) · **Suspeita** (depende de condição não disponível aqui) · **Sugestão** (melhoria, sem defeito comprovado).

Prioridade: perda de dados, backup inválido, tradução no texto errado, arquivo corrompido, falso aviso de sucesso.

| ID | Classe | Arquivo e função | Estado |
|---|---|---|---|
| A-01 | Defeito confirmado | 6 adaptadores, `apply` | Corrigido (1ª etapa) |
| A-02 | Defeito confirmado | 6 adaptadores, `rollback` | Corrigido (1ª etapa) |
| A-03 | Defeito confirmado | `src/core/backup/gameMutationLock.js`, `acquire` | Corrigido |
| A-04 | Defeito confirmado | `src/core/backup/backupManager.js`, sessão mais recente | Corrigido |
| A-05 | Defeito confirmado | `translationPipeline` `run` × `dryRun`; CLI, job, UI, certificado | Corrigido |
| A-06 | Sugestão | 8 módulos sem chamador + `applyGate.js` | Registrado (reverificado) |
| A-07 | Defeito confirmado | `genericAdapter.apply`, `cocos2dxAdapter.apply` | Corrigido (1ª etapa) |
| A-08 | Defeito confirmado | `cocos2dxAdapter` (.plist/.strings) | Corrigido (1ª etapa) |
| A-09 | Defeito confirmado | `engineRegistry` → adaptador genérico | Corrigido |
| A-10 | Defeito confirmado | `engineDetector.detect` | Corrigido |
| A-11 | Defeito confirmado | `translator.fixTranslation` | Corrigido |
| A-12 | Defeito confirmado | `translator.translateLlm` (Anthropic) | Corrigido |
| A-13 | Defeito confirmado | `gameMakerAdapter.apply`, `unrealAdapter.apply` | Corrigido |
| A-14 | Defeito confirmado | `electronAdapter.extract` | Corrigido |
| A-15 | Defeito confirmado | `rpcHandlers.rollbackGame` → `restoreOriginalData` | Corrigido |
| A-16 | Sugestão | `resources/sidecar-manifest.json` | Registrado (decisão do dono) |
| A-17 | Defeito confirmado | `tests/index.js` | Corrigido |
| A-18 | Defeito confirmado | glossário em `translator.js` e no pipeline | Corrigido |
| A-19 | Defeito confirmado | `src/core/providers/providerHttp.js`, `request` | Corrigido (1ª etapa) |
| A-20 | Defeito confirmado | `providerErrorClassifier.classify` | Corrigido |
| A-21 | Defeito confirmado (teste) | `tests/unit/engines/renpyPercentEscaping.test.js` | Corrigido |
| A-22 | Defeito confirmado | `rpcHandlers.deleteGameCache` | Corrigido |
| A-23 | Sugestão | `rpcHandlers.importExcel` | Corrigido em 2026-12-23 |
| A-24 | Defeito confirmado | gravação temporária + `rename` (RPG Maker, Cocos) | Corrigido |
| A-25 | Defeito confirmado | `translationPipeline.providerStopStatus` | Corrigido |
| A-26 | Defeito confirmado | `providerRotation.translateRotating` | Corrigido |
| A-27 | Defeito confirmado | `codeProtector`, `qaEngine` (códigos idênticos) | Corrigido |
| A-28 | Defeito confirmado | `translationPipeline` (memória em disco) | Corrigido |
| A-29 | Suspeita (instabilidade) | `owned_process_security`, `cheatServerContract` | Corrigido (sem reprodução) |
| A-30 | Defeito confirmado | `applyTransaction.recoverInterrupted` não era chamado | Corrigido |
| A-31 | Suspeita | 7 suítes legadas que falham no HEAD | Registrado |

---

## A-01 — Gravação no jogo sem backup válido

- **Arquivos e função:** `apply` em `src/engines/cocos/cocos2dxAdapter.js`, `src/engines/cocos/cocosCreatorAdapter.js` (caminho JSON), `src/engines/defold/defoldAdapter.js`, `src/engines/gamemaker/gameMakerAdapter.js`, `src/engines/unreal/unrealAdapter.js`, `src/engines/electron/electronAdapter.js` (pasta `resources/app` sem `app.asar`).
- **Sintoma:** o resultado de `backupManager.createBackup(...)` era descartado; os arquivos do jogo eram regravados mesmo quando o backup falhava. No Electron desempacotado o backup **sempre** falhava, porque recebia a pasta inteira e o `BackupManager` só copia arquivos regulares — toda tradução Electron desempacotada era gravada sem backup, e o `rollback` procurava `app.asar.orig`, que não existe nesse caso.
- **Condição:** qualquer falha de backup (disco cheio, permissão, caminho com link, arquivo bloqueado) ou, no Electron, sempre.
- **Causa:** chamada de backup sem verificar `success`; no Electron, backup de diretório.
- **Impacto:** perda do original. "Restaurar" não tinha o que restaurar.
- **Correção:** cada `apply` verifica `backup.success` e, se falhar, devolve `success:false` sem escrever (`Backup failed; no files were modified: …`). No Electron desempacotado, faz backup de cada arquivo que vai mudar e o `rollback` restaura essa sessão.
- **Teste:** `tests/unit/backup/adapterBackupGate.test.js` (registrado em `tests/index.js`). Antes da correção: 15 casos falhando. Depois: 18/18 passando.

## A-02 — Rollback restaurava a sessão de outra tradução

- **Arquivos e função:** `rollback` em `cocos2dxAdapter.js`, `cocosCreatorAdapter.js`, `defoldAdapter.js`, `gameMakerAdapter.js`, `unrealAdapter.js`, `genericAdapter.js` (e o caminho desempacotado do Electron, que não tinha rollback).
- **Sintoma:** o pipeline chama `adapter.rollback(pasta, { sessionId: job.id })` quando a aplicação falha. Esses adaptadores ignoravam o `sessionId` e chamavam `restoreOldestBackup(pasta)`, que — apesar do nome — restaura a sessão **mais recente** do jogo. Os backups também eram criados com id aleatório (`session_…`), não com o id do job.
- **Condição:** segunda tradução do mesmo jogo cuja aplicação falha antes de criar o próprio backup (por exemplo, por A-01 ou por erro de validação), ou qualquer falha quando o backup da rodada não existe.
- **Causa:** backup e rollback sem identidade de sessão.
- **Impacto:** a tradução anterior, que estava correta, era desfeita, e o backup dela era consumido; a resposta dizia "rollback concluído".
- **Correção:** backup criado com `sessionId: options.sessionId` (o id do job); rollback com `sessionId` restaura só aquela sessão; sem `sessionId` (botão "Restaurar" legado) continua restaurando a mais recente. A CLI já filtrava backups por `sessionId === jobId`, que agora também funciona para esses adaptadores.
- **Teste:** `adapterBackupGate.test.js`, casos "rollback for a named session does not restore another session" e "apply backs up under the job session and rollback restores it".

## A-03 — Trava órfã bloqueia o jogo

- **Arquivo:** `src/core/backup/gameMutationLock.js`, `acquire` (linhas 6-26).
- **Sintoma:** se o processo cair durante uma tradução, `.opentranslator-operation.lock` fica na pasta do jogo e toda operação seguinte responde `GAME_BUSY`.
- **Condição:** queda do processo (energia, kill) durante tradução ou restauração.
- **Impacto:** o usuário precisa apagar o arquivo à mão; a mensagem diz isso.
- **Proposta (não aplicada):** registrar o PID e aceitar a trava como órfã se o PID não existir mais, mantendo o aviso. Não alterado porque muda a política de segurança da trava, que é deliberadamente conservadora.
- **Resultado (2ª etapa, 2026-12-06):** a trava grava pid, horário de início do processo e um token; só é retomada quando o dono comprovadamente acabou (pid inexistente, ou pid reaproveitado por outro processo com outro início). Dono vivo, início ilegível ou arquivo ilegível continuam bloqueando; duas recuperações simultâneas são serializadas, e `release()` só remove a trava que ainda tem o próprio token. Teste `gameMutationLockRecovery`.

## A-04 — "Sessão mais recente" pela ordem alfabética

- **Arquivo:** `src/core/backup/backupManager.js`, `restoreSessionBackup` (trecho que ordena `fs.readdirSync(sessionsDir).sort().reverse()`).
- **Sintoma:** sem identidade, a sessão escolhida é a última em ordem alfabética. `session_<ms>` vence qualquer `job_<ms>`.
- **Condição:** o mesmo jogo com sessões dos dois formatos (antes da correção A-02 os adaptadores acima usavam `session_…`; o RPG Maker usa o id do job) e restauração sem escolher a sessão (botão legado).
- **Impacto possível:** restaurar uma sessão mais antiga antes da mais nova.
- **O que falta:** confirmar com uma pasta real que tenha os dois formatos. A interface principal ("Restore this session") sempre passa a sessão escolhida e não é afetada.
- **Resultado (2ª etapa, 2026-12-06):** sem identidade, a sessão mais recente vem da data gravada em `metadata.json` (ou, em backups antigos, do carimbo em milissegundos no nome), nunca da ordem alfabética; se a ordem não pode ser estabelecida, quem chama recebe os candidatos. Testes `backupSessionOrder` e `rpcPartialRestore`.

## A-05 — Zero textos: sucesso em `run`, falha em `dryRun`

- **Arquivo:** `src/core/translationPipeline.js`.
- **Sintoma:** com extração bem-sucedida e vazia, `dryRun` devolve `success:false, NO_DISPLAY_TEXT_FOUND`, mas `run` devolve `success:true, NOTHING_TO_TRANSLATE`; o job fica `COMPLETED` com 0 textos e a CLI sai com código 0.
- **Por que não foi alterado:** o teste `tests/unit/quality/universeCount.test.js` (U7/U8) fixa esse comportamento como decisão de projeto, e a interface mostra o status literal (`NOTHING_TO_TRANSLATE · 0 texts applied`), não uma mensagem de tradução concluída. Fica para decisão do dono.
- **Resultado (2ª etapa, 2026-12-06):** campo único `outcome` (ZERO_TEXTS, UNSUPPORTED_ENGINE, NO_CHANGE_NEEDED, APPLIED, DRY_RUN) em `run` e `dryRun`, gravado no certificado e no job, lido pela CLI (código de saída 5 para ZERO_TEXTS e UNSUPPORTED_ENGINE) e pela interface ("Nenhum texto traduzível…", "Já traduzido…"). Teste `pipelineOutcome`: 0/8 no HEAD, 8/8 depois; U7/U8 de `universeCount` continuam 11/11.

## A-06 — Código sem chamadores

- Nenhum arquivo do projeto carrega: `src/core/performanceProfiler.js`, `src/core/screenDiff.js`, `src/engines/electron/electronRuntimeBridge.js`, `src/engines/renpy/renpyV7Handler.js`, `src/engines/renpy/renpyV8Handler.js`, `src/engines/rpgmaker/rpgMakerMvMzHandler.js`, `src/runtime/providers/runtimeProviders.js`, `src/runtime/textFrameworkProvider.js`. `src/ocr/ocrProvider.js` só é citado por `tools/successAudit.js` e um teste; `src/core/applyGate.js` só por um teste de regressão.
- **Evidência:** grafo de `require` gerado por script sobre os 471 arquivos JS + busca textual do nome de cada módulo.
- **Proposta:** remover ou marcar como não usados em uma mudança separada; não removidos aqui.
- **Resultado (2ª etapa, 2026-12-06):** reverificado com `git grep` em 2026-12-06: os 8 módulos continuam sem chamador; `ocrProvider` só em `tools/successAudit.js` e um teste; `applyGate` só em `tests/regression/run-phase5-tests.js`. Não removidos: remoção em mudança separada, com decisão do dono.

## A-07 — Tradução interpretada como padrão de substituição

- **Arquivos:** `src/engines/generic/genericAdapter.js` (`apply`, ramo `.txt`) e `src/engines/cocos/cocos2dxAdapter.js` (`apply`, ramos `.plist` e `.strings`).
- **Sintoma:** `String.replace(x, traducao)` trata `$&`, `$$`, `$1`, `` $` `` dentro da tradução como comandos. Exemplo: "Preço: $$5" virava "Preço: $5"; no Cocos, "$1" inseria o trecho capturado.
- **Impacto:** texto errado gravado no jogo.
- **Correção:** substituição por função (`() => valor`), que grava o texto literal.
- **Teste:** `tests/unit/quality/textReplacementSafety.test.js`.

## A-08 — `.plist` e `.strings` do Cocos2d-x corrompidos

- **Arquivo:** `src/engines/cocos/cocos2dxAdapter.js` (`extract` e `apply`).
- **Sintoma:** a tradução era gravada sem escapar. Um `&` ou `<` no `.plist` produzia XML inválido; no teste, `<string>Iniciar & continuar <agora>…` destruiu o par chave/valor. Uma aspa no `.strings` encerrava o valor e a entrada seguinte deixava de ser lida. Além disso, a extração lia o valor ainda codificado (`&amp;`, `\"`) e a gravação procurava `[^"]*`, que não casa com valor que já tem `\"` — esse texto nunca era gravado.
- **Correção:** extração decodifica (entidades XML; escapes `\" \\ \n \r \t`), gravação codifica, e o padrão de gravação do `.strings` usa a mesma gramática da extração. Assim o texto enviado ao tradutor, o texto gravado e o texto relido pela verificação em disco são o mesmo.
- **Teste:** `tests/unit/quality/textReplacementSafety.test.js` (5 casos; falhavam 3 antes da correção).

## A-09 — Engines sem adaptador caem no adaptador genérico em silêncio

- **Arquivo:** `src/core/detection/engineRegistry.js`, `resolveAdapter` (29-55).
- **Sintoma:** `tyrano`, `krkr` e `krkrz` são detectados, mas não há adaptador com esses ids (o alias `krkrz → krkr` aponta para um id não registrado). A função devolve o adaptador genérico, e a tradução segue com o varredor genérico de `.txt/.json/.csv`.
- **Condição:** jogo TyranoScript ou Kirikiri.
- **Impacto possível:** arquivos de cenário `.ks` não são lidos (tradução incompleta) ou um `.txt`/`.json` qualquer da pasta é traduzido sem saber se é texto exibido. O certificado não declara `UNSUPPORTED`. O `config/engineCompatibility.json` marca as duas engines como `INCOMPLETE`, e o AGENTS.md pede formatos sem suporte "explícitos".
- **O que falta:** decidir entre recusar (`UNSUPPORTED`) ou manter o genérico com aviso. Não alterado porque muda o comportamento do produto.
- **Resultado (2ª etapa, 2026-12-06):** a tradução recusa o adaptador genérico com `UNSUPPORTED_ENGINE` e nada é gravado, a menos que o usuário confirme (`--allow-generic` na CLI, opção na interface). `dryRun` mostra `adapterResolution` com aviso. Teste `pipelineOutcome` (jogo Tyrano sintético).

## A-10 — Detecção: falso positivo Unreal e erro em subpasta ilegível

- **Arquivo:** `src/core/detection/engineDetector.js`.
- **Sintoma 1 (597-600):** qualquer arquivo ou pasta chamada `engine` na raiz faz o jogo ser tratado como Unreal, antes das checagens de GameMaker, Construct, Defold, Cocos e GDevelop.
- **Sintoma 2 (543-554):** `fs.readdirSync(sub)` sem `try`: uma subpasta sem permissão de leitura lança erro e a detecção inteira falha.
- **Impacto possível:** adaptador errado (a extração Unreal não acha `.locres` e falha) ou erro de detecção em vez de resultado.
- **O que falta:** amostra real com esse layout. Não alterado.
- **Resultado (2ª etapa, 2026-12-06):** Unity sem `UnityPlayer.dll` exige um marcador na pasta `*_Data`; Unreal exige `.uproject`, `Content/Paks`, `Content/Localization` ou o layout `Engine/Binaries/ThirdParty`; pasta ilegível vira aviso. Teste `engineDetectionEvidence`: 0/7 no HEAD, 7/7 depois.

## A-11 — `fixTranslation` insere espaço depois de ponto

- **Arquivo:** `src/translation/translator.js`, `fixTranslation` (145-155), usado nos caminhos Papago, MyMemory, Yandex e Google móvel.
- **Sintoma:** `/([.!?])([A-Za-z…])/` vira "ponto + espaço + letra" em todo o texto: `index.html` → `index. html`, `e.g.` → `e. g.`.
- **Atenuante:** URLs e caminhos com barra são protegidos pelo `codeProtector` antes de ir ao tradutor; nomes de arquivo sem barra não são.
- **Impacto possível:** nome de arquivo ou abreviação alterada no texto do jogo. Não alterado (sem amostra real).
- **Resultado (2ª etapa, 2026-12-06):** o espaço só é inserido antes de letra maiúscula, nunca quando o mesmo trecho já existe no original, nem em URL, `www` ou e-mail. Teste `textToGame`.

## A-12 — Modelo Anthropic padrão desatualizado

- **Arquivo:** `src/translation/translator.js`, linha 386: `claude-3-5-sonnet-20241022` quando a configuração não informa modelo. Sugestão: tornar o modelo obrigatório na configuração ou atualizar o padrão.
- **Resultado (2ª etapa, 2026-12-06):** padrão `claude-opus-5-5`; o pedido não manda `temperature` (rejeitado com HTTP 400 nesse modelo) e manda `effort: low` só ao modelo padrão; o texto é lido do bloco `text` (o primeiro bloco pode ser `thinking`); `refusal` mantém o original; sem chave, erro `PROVIDER_NOT_CONFIGURED` antes de qualquer pedido, também no lote. Teste `anthropicProviderConfig`: 2/7 no HEAD, 7/7 depois.

## A-13 — Falha parcial de gravação tratada como sucesso pelo adaptador

- **GameMaker (.ini, 218-221):** `catch (e) {}` engole erro de leitura/gravação; o arquivo some do resultado sem aviso. O ramo também regrava o arquivo quando nada mudou.
- **Unreal (186-199):** devolve `success:true` quando só parte dos `.locres` falha (a mensagem lista as falhas).
- **Atenuante:** a verificação em disco do pipeline reextrai e deixa pendentes os textos não gravados, e o certificado não sai como `COMPLETED`. Sugestão: devolver falha parcial explícita.
- **Resultado (2ª etapa, 2026-12-06):** um arquivo que falha torna a aplicação parcial, com a lista do que já tinha sido gravado. Teste `partialWriteReport`.

## A-14 — Extração Electron grava na pasta do jogo

- **Arquivo:** `src/engines/electron/electronAdapter.js`, `extract` (linha 75): o `app.asar` é desempacotado em `<jogo>/.opent_asar_staging`.
- **Impacto possível:** a etapa de leitura escreve na pasta do jogo (inclusive em `dryRun`), e a pasta fica lá. Sugestão: usar uma pasta de trabalho fora do jogo.
- **Resultado (2ª etapa, 2026-12-06):** o `app.asar` é desempacotado numa pasta temporária fora do jogo, removida ao fim da leitura (com sucesso ou erro); `dryRun` não escreve na pasta do jogo. Teste `electronExtractNoWrite`.

## A-15 — Restauração pode ser tentada duas vezes

- **Arquivo:** `src/services/rpcHandlers.js`, `rollback` (990-999) e `restoreOriginalData` (1001-1016).
- **Sintoma:** se `gameService.rollback` não devolve `ok`, o handler chama `restoreOriginalData`, que chama `gameService.rollback` de novo e espera `restoredFiles` no topo do resultado, campo que o caminho dos adaptadores não devolve. Depois cai no caminho legado (pasta `*_original`).
- **Impacto possível:** segunda tentativa de restauração sobre um estado já parcialmente restaurado; mensagem de origem diferente da que falhou.
- **O que falta:** reproduzir com uma restauração que falha no meio. Não alterado.
- **Resultado (2ª etapa, 2026-12-06):** uma única tentativa moderna; a falha é a resposta, com o que foi restaurado, o que falhou e a sessão para tentar de novo; o caminho legado `*_bak_*` só quando não há sessão moderna. Teste `rpcPartialRestore`.

## A-16 — Manifesto de ferramentas externas com caminhos antigos

- **Arquivo:** `resources/sidecar-manifest.json`: lista hashes SHA-256 de ferramentas externas, mas nenhum código do projeto lê esse arquivo (busca em todo o repositório, fora `node_modules` e `third-party`). Ele cita `wolf/UberWolfCli.exe`, enquanto o arquivo versionado e usado pelo código é `resources/UberWolfCli.exe`. Sugestão: ligar o manifesto a uma verificação de hash antes de executar a ferramenta, ou removê-lo.
- **Resultado (2ª etapa, 2026-12-06):** conferido em 2026-12-06: das 27 entradas, 6 batem com o arquivo, 17 não existem em `resources/` e 4 têm hash diferente; `resources/UberWolfCli.exe` bate com a entrada `wolf/UberWolfCli.exe` (caminho antigo). Nenhum código lê o manifesto. Regenerar seria declarar confiáveis os binários de terceiros atuais, decisão do dono; não alterado.

## A-17 — 31 arquivos de teste fora do runner

- **Arquivo:** `tests/index.js`. `npm test` executa só as suítes registradas; 31 arquivos `tests/unit/*.test.js` não estão registrados. Entre eles: `wolfRecoveryIntegrity`, `auditTranslationContracts` e `uiControlContracts`, que o AGENTS.md cita como referência, e `cocosCompiledLocalization`/`cocosSerializedLabels`.
- **Impacto:** uma regressão nesses fluxos passa pelo `npm run verify` sem aviso.
- **Resultado avulso nesta auditoria:** ver "Testes fora do runner" abaixo. Sugestão: registrá-los, ou documentar por que ficam fora.
- **Resultado (2026-12-22):** a lista `EXCLUDED` ficou vazia: três testes foram atualizados e registrados, e o do certificado antigo saiu, porque cobrava "parcial = sucesso".
- **Resultado (2ª etapa, 2026-12-06):** todas as suítes em disco estão registradas ou listadas em `EXCLUDED` com motivo e comando; `registryProblems()` acusa arquivo esquecido, duplicado, exclusão sem motivo e exclusão de arquivo inexistente, e `tests/index.js` sai com código 2 nesses casos. Teste `runnerRegistry`.

## A-18 — Glossário troca só a primeira ocorrência e casa dentro de palavras e marcadores

- **Arquivo:** `src/translation/translator.js`, `translateBatchUnchecked` (668-698).
- **Sintoma:** antes de enviar, cada termo do glossário é procurado com `indexOf`, sem diferenciar maiúsculas e sem limite de palavra, e só a **primeira** ocorrência é trocada. Um termo `cat` troca o meio de `category`; um termo `var` ou `ot` casa dentro de um marcador `⟦OT_VAR_0⟧`.
- **Impacto possível:** palavra errada na tradução, ou marcador quebrado. No segundo caso o QA reprova o texto, que fica sem tradução em vez de corrompido.
- **Efeito no cache:** com glossário, a chave enviada ao cache é o texto já trocado, ou o texto com marcadores sem restaurar, e não o original. A entrada fica inútil, mas não chega ao jogo.
- **Também:** `applyGlossaryPost` (173-181) e `TranslationMemory.applyGlossary` não têm chamador.
- **O que falta:** decidir a regra (limite de palavra, todas as ocorrências, nunca dentro de `⟦…⟧`). Não alterado.
- **Resultado (2ª etapa, 2026-12-06):** glossário numa passada só, todas as ocorrências, palavra inteira (exceto escritas sem espaço), termo mais longo primeiro, nunca dentro de `⟦…⟧`; o glossário do jogo vence o global; chave do cache = texto original; memória com glossário fica no escopo do jogo (`#glossary:<impressão>`). Teste `textToGame`.

## A-19 — Lote do Google por POST não informava o tamanho ao espaçamento

- **Arquivo:** `src/core/providers/providerHttp.js`, `request` (linhas 98-103 na versão final).
- **Sintoma:** o `ProviderGateway` espaça os pedidos ao Google também pelo tamanho do texto (1 s a cada 200 caracteres). `post()` converte o corpo em `Buffer`, e `request()` só lia o tamanho de corpo do tipo `string`. Por isso todo lote por POST — justamente os maiores — chegava com `requestCharacters: 0` e ficava só no intervalo mínimo de 3 s.
- **Condição:** tradução pelo Google com lote grande o bastante para usar POST (`translator.js`, linhas 839-852).
- **Impacto:** pedidos grandes em sequência rápida e mais respostas HTTP 429 do que o projeto prevê. Não perde nem corrompe dados.
- **Correção:** `request()` também lê o corpo quando ele é `Buffer`.
- **Teste:** `tests/unit/providers/providerRequestSize.test.js`, registrado no runner, sem rede. Antes da correção: falha (`0 !== 45`). Depois: 3/3 passam.

## A-20 — Erro de provedor classificado por pedaço de número na mensagem

- **Arquivo:** `src/core/providers/providerErrorClassifier.js`, `classify` (69, 79, 89).
- **Sintoma:** os códigos HTTP também são procurados como substring da mensagem (`msg.includes("500")`, `"401"`, `"403"`…). O timeout do `providerHttp` gera "timeout de 15000ms ao contatar …", que contém "500" e vira `SERVER_ERROR` em vez de `NETWORK_ERROR`. O mesmo vale para 25000 ms. Demonstração sem rede: `classify(new Error('timeout de 15000ms ao contatar google:gtx')).type === 'SERVER_ERROR'`, e uma mensagem com "4010ms" vira `AUTH_ERROR`.
- **Impacto com os valores atuais** (10000, 12000, 15000 e 25000 ms): o timeout entra em cooldown de erro de servidor, e não de rede; nos dois casos o provedor pausa. Se alguma mensagem trouxer "401" ou "403" por acaso, o disjuntor põe o provedor em `AUTH_ERROR` e só o libera ao reiniciar.
- **Proposta (não aplicada):** comparar só o `statusCode`, ou casar números inteiros (`\b401\b`), e testar a rede antes. Não alterado porque muda a semântica do disjuntor, que tem testes próprios (`providerRateLimitSemantics`).
- **Resultado (2ª etapa, 2026-12-06):** status estruturado primeiro; número na mensagem só com contexto (`HTTP 503`, `status 401`); timeout e conexão derrubada sem status são rede. Teste `providerClassifierStatus`: 9/15 no HEAD (`timeout de 15000ms` virava 500, `4010ms` virava 401), 15/15 depois; `provider_error_classifier`, `providerRateLimitSemantics` e `persistentProviderPause` continuam passando.

## A-21 — Teste depende de um jogo real do usuário

- **Arquivo:** `tests/unit/engines/renpyPercentEscaping.test.js`, linha 104: lê `game/tl/pt_BR/*.rpy` de um jogo instalado em uma pasta fora do projeto e imprime linhas do jogo no console.
- **Efeito:** em outra máquina, ou com o jogo removido, falha com `ENOENT`. O teste só lê, não escreve no jogo. Está fora do runner (A-17), por isso não quebra o `npm test`.
- **Nesta auditoria:** o arquivo foi executado uma vez na varredura dos testes fora do runner. A leitura foi só de leitura, e a saída que ele gerou foi apagada sem ser analisada.
- **Proposta:** trocar por uma fixture sintética com as mesmas formas de `%%`, ou remover. Não alterado.
- **Resultado (2ª etapa, 2026-12-06):** o trecho do jogo real foi trocado por um projeto Ren'Py sintético em pasta temporária (PC.9–PC.12). 12/12.

## A-22 — "Apagar cache deste jogo" apagava o cache de todos os jogos

- **Arquivo:** `src/services/rpcHandlers.js`, `deleteGameCache`.
- **Sintoma:** além do `trans_cache.json` do jogo, apagava `global_trans_cache.json` (atual e legado), compartilhado por todos os jogos; a interface dizia "cache deste jogo".
- **Correção:** remove só o arquivo do jogo e devolve `sharedCacheKept: true` com uma nota; a mensagem da interface (EN/PT) diz que o cache compartilhado é mantido. Teste `deleteGameCacheScope`: 0/3 no HEAD, 3/3 depois.

## A-23 — Importação do Excel grava o cache sem arquivo temporário

- **Arquivo:** `src/services/rpcHandlers.js`, `importExcel`: `writeFileSync` direto no `trans_cache.json`. Uma interrupção deixa o JSON truncado; na leitura seguinte o `catch` descarta as traduções existentes. Corrigido em 2026-12-23: grava por `src/utils/replaceFile.js` e recusa a importação se o cache existente não puder ser lido. Teste `translationSheet`.

## A-24 — Falha de gravação deixava arquivo temporário na pasta do jogo

- **Arquivos:** `src/engines/rpgmaker/nativeTextData.js`, `pluginTextData.js`, `src/engines/cocos/compiledLocalization.js`, `serializedLabels.js`.
- **Sintoma:** gravam `<arquivo>.opent-<pid>.tmp` e renomeiam; se o `rename` falhava, o `.tmp` ficava no jogo (ex.: `data/System.json.opent-41672.tmp`), mesmo depois do rollback.
- **Correção:** `src/utils/replaceFile.js` remove o temporário antes de repassar o erro. Teste `endToEndFlows` (erro na segunda gravação pela CLI): 5/6 no HEAD, 6/6 depois.

## A-25 — Motivo da parada lia o Bing como Google e não dizia quando retomar

- **Arquivo:** `src/core/translationPipeline.js`, `providerStopStatus`.
- **Sintoma:** qualquer motor fora de `papago` era lido na chave `google:gtx` (Bing e "multi" incluídos); nenhum horário de retomada.
- **Correção:** `providerStopDetails(engine, now)` lê a chave de cada provedor, devolve `resumeAt` (pausa temporária) ou `needsConfiguration` (chave rejeitada); o certificado grava `providerResumeAt` e o motivo termina com "Retome a partir de …". Teste `providerPauseResume` (relógio simulado).

## A-26 — Revezamento não distinguia pausa curta de provedor indisponível

- **Arquivo:** `src/translation/providerRotation.js`, `translateRotating`/`dropStuck`.
- **Sintoma:** um texto que só faltava tentar num serviço pausado ficava pendente na hora, mesmo para uma pausa de segundos; um serviço sem chave ou com chave rejeitada era tratado como erro comum e continuava recebendo trabalho; o resultado não dizia quando retomar.
- **Correção:** pausa de até 60 s (`shortPauseMs`) é aguardada; pausa maior deixa o texto pendente com `resumeAt`; `PROVIDER_NOT_CONFIGURED`, 401 e 403 tiram o serviço do trabalho (`unavailableProviders`); com todos indisponíveis o resultado é `providerUnavailable`, não limite de taxa. O cancelamento continua igual. Teste `providerPauseResume`: 4 casos falham no HEAD, 13/13 depois; `providerRotation` continua 7/7.

## A-27 — Tradução que perdia um de dois códigos idênticos era aceita

- **Arquivos:** `src/core/quality/codeProtector.js` (`restore`), `src/core/quality/qaEngine.js`.
- **Sintoma:** `\V[1]` duas vezes virava dois marcadores, mas a conferência só procurava cada código uma vez; uma tradução com um só passava.
- **Correção:** gramática única de marcador (`CodeProtector.MARKER_SOURCE`, usada também pelo chunker e pelo plano de lotes do Papago); a contagem de cada código tem de bater ("aparece X de Y vezes"). Teste `textToGame`.

## A-28 — Erro do SQLite da memória de tradução sumia em silêncio

- **Arquivo:** `src/core/translationPipeline.js` (`storeMany`).
- **Correção:** `memoryPersistence` (`DISK`, `MEMORY_ONLY`, `FAILED`, entradas gravadas e falhas, último erro) no resultado, com aviso no log. Teste `textToGame` (SQLite falhando simulado).

## A-29 — Suítes instáveis com processos reais e servidor local

- **Arquivos:** `tests/security/owned_process_security.test.js`, `tests/unit/screen/cheatServerContract.test.js`.
- **Sintoma registrado na 1ª etapa:** `PROCESS_IDENTITY_CHANGED` (V5, V8b, X1, X2) e timeout em H6. **Antes da correção:** 0/15 falhas em cada suíte sem carga e 0/10 com 6 processos ocupando a CPU (não reproduzido nesta máquina).
- **Correção:** espera de prontidão (`__readStartTime`) no lugar de `sleep(250)`, espera do evento `exit` depois de encerrar, porta efêmera, esperas por condição no lugar de 100 ms fixos e Z1 que confirma o servidor fechado; as conferências de identidade continuam. **Depois:** 0/10 falhas em cada suíte com a mesma carga.

## A-30 — Gravação interrompida não era desfeita ao abrir

- **Arquivos:** `src/core/backup/applyTransaction.js` (`recoverInterrupted`, `recoverAtStartup`), `server.js`, `src/core/gameService.js`, `src/services/rpcHandlers.js` (`getStartupRecovery`), `ui/app.js`.
- **Sintoma:** uma transação cortada por queda ou janela fechada ficava `staged`/`committing` no journal, com o jogo meio gravado; nada a desfazia.
- **Correção:**
  - Na abertura, `server.js` chama `recoverAtStartup` antes de escutar a porta. Cada jogo com transação aberta só é recuperado com a trava do jogo; trava de processo vivo (CLI, outra janela) faz pular (`SKIPPED_BUSY`); pasta inacessível mantém o journal para a próxima abertura (`GAME_MISSING`).
  - Antes de toda nova gravação (job, CLI e `applyTranslation`), com a trava já tomada, a transação aberta do mesmo jogo é desfeita; se não puder ser desfeita, a tradução não começa (`INTERRUPTED_WRITE_NOT_RECOVERED`) e a cópia fica.
  - A interface mostra um aviso (RPC `getStartupRecovery`) e o log registra cada jogo.
- **Teste:** `startupRecovery` (processo filho morto entre duas gravações, trava de outro processo vivo, pasta movida e devolvida, cópia alterada): 0/8 no HEAD, 8/8 depois. `backgroundJobLifecycle` recebeu o módulo novo no sandbox.

## A-31 — 7 suítes legadas falham também no HEAD

- `bugs_regression` (caminho antigo), `comprehensive_platform_audit` e `engine_adapter_contract` (esperam 14 adaptadores), `plugin_rollback`, `test_coverage_guarantor`, `test_translation_completeness`, `renpy/validator`. Falham igual em `7c78f88`; estão em `EXCLUDED` com motivo e comando. Precisam de investigação própria.
