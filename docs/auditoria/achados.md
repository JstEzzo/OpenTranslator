# Achados da auditoria (2026-12-05/06)

Classificação: **Defeito confirmado** (reproduzido ou demonstrado pelo código, com teste quando possível) · **Suspeita** (depende de condição não disponível aqui) · **Sugestão** (melhoria, sem defeito comprovado).

Prioridade: perda de dados, backup inválido, tradução no texto errado, arquivo corrompido, falso aviso de sucesso.

| ID | Classe | Arquivo e função | Linhas (versão final) | Estado |
|---|---|---|---|---|
| A-01 | Defeito confirmado | 6 adaptadores, `apply` | ver abaixo | Corrigido |
| A-02 | Defeito confirmado | 6 adaptadores, `rollback` | ver abaixo | Corrigido |
| A-03 | Sugestão | `src/core/gameMutationLock.js`, `acquire` | 6-26 | Registrado |
| A-04 | Suspeita | `src/core/backupManager.js`, `restoreSessionBackup` | 404-414 | Registrado |
| A-05 | Suspeita (inconsistência) | `src/core/translationPipeline.js`, `run` × `dryRun` | 72-77, 193-205 | Registrado |
| A-06 | Sugestão | 8 módulos sem nenhum chamador + `applyGate.js` | — | Registrado |
| A-07 | Defeito confirmado | `genericAdapter.apply`, `cocos2dxAdapter.apply` | ver abaixo | Corrigido |
| A-08 | Defeito confirmado | `cocos2dxAdapter.extract/apply` (.plist/.strings) | ver abaixo | Corrigido |
| A-09 | Suspeita | `src/core/engineRegistry.js`, `resolveAdapter` | 29-55 | Registrado |
| A-10 | Suspeita | `src/core/engineDetector.js`, `detect` | 543-554, 597-600 | Registrado |
| A-11 | Suspeita | `src/translation/translator.js`, `fixTranslation` | 145-155 | Registrado |
| A-12 | Sugestão | `src/translation/translator.js`, modelo padrão Anthropic | 386 | Registrado |
| A-13 | Sugestão | `gameMakerAdapter.apply` (ramo .ini), `unrealAdapter.apply` | gm 218-221; unreal 186-199 | Registrado |
| A-14 | Suspeita | `src/engines/electron/electronAdapter.js`, `extract` | 75 | Registrado |
| A-15 | Suspeita | `src/services/rpcHandlers.js`, `rollback` → `restoreOriginalData` | 990-1016 | Registrado |
| A-16 | Sugestão | `resources/sidecar-manifest.json` | — | Registrado |
| A-17 | Sugestão | `tests/index.js` | — | Registrado |
| A-18 | Suspeita | `src/translation/translator.js`, `translateBatchUnchecked` (glossário) | 668-698 | Registrado |
| A-19 | Defeito confirmado | `src/core/providerHttp.js`, `request` | 98-103 | Corrigido |
| A-20 | Suspeita | `src/core/providerErrorClassifier.js`, `classify` | 69-96 | Registrado |
| A-21 | Defeito confirmado (teste) | `tests/unit/renpyPercentEscaping.test.js` | 104 | Registrado |

---

## A-01 — Gravação no jogo sem backup válido

- **Arquivos e função:** `apply` em `src/engines/cocos/cocos2dxAdapter.js`, `src/engines/cocos/cocosCreatorAdapter.js` (caminho JSON), `src/engines/defold/defoldAdapter.js`, `src/engines/gamemaker/gameMakerAdapter.js`, `src/engines/unreal/unrealAdapter.js`, `src/engines/electron/electronAdapter.js` (pasta `resources/app` sem `app.asar`).
- **Sintoma:** o resultado de `backupManager.createBackup(...)` era descartado; os arquivos do jogo eram regravados mesmo quando o backup falhava. No Electron desempacotado o backup **sempre** falhava, porque recebia a pasta inteira e o `BackupManager` só copia arquivos regulares — toda tradução Electron desempacotada era gravada sem backup, e o `rollback` procurava `app.asar.orig`, que não existe nesse caso.
- **Condição:** qualquer falha de backup (disco cheio, permissão, caminho com link, arquivo bloqueado) ou, no Electron, sempre.
- **Causa:** chamada de backup sem verificar `success`; no Electron, backup de diretório.
- **Impacto:** perda do original. "Restaurar" não tinha o que restaurar.
- **Correção:** cada `apply` verifica `backup.success` e, se falhar, devolve `success:false` sem escrever (`Backup failed; no files were modified: …`). No Electron desempacotado, faz backup de cada arquivo que vai mudar e o `rollback` restaura essa sessão.
- **Teste:** `tests/unit/adapterBackupGate.test.js` (registrado em `tests/index.js`). Antes da correção: 15 casos falhando. Depois: 18/18 passando.

## A-02 — Rollback restaurava a sessão de outra tradução

- **Arquivos e função:** `rollback` em `cocos2dxAdapter.js`, `cocosCreatorAdapter.js`, `defoldAdapter.js`, `gameMakerAdapter.js`, `unrealAdapter.js`, `genericAdapter.js` (e o caminho desempacotado do Electron, que não tinha rollback).
- **Sintoma:** o pipeline chama `adapter.rollback(pasta, { sessionId: job.id })` quando a aplicação falha. Esses adaptadores ignoravam o `sessionId` e chamavam `restoreOldestBackup(pasta)`, que — apesar do nome — restaura a sessão **mais recente** do jogo. Os backups também eram criados com id aleatório (`session_…`), não com o id do job.
- **Condição:** segunda tradução do mesmo jogo cuja aplicação falha antes de criar o próprio backup (por exemplo, por A-01 ou por erro de validação), ou qualquer falha quando o backup da rodada não existe.
- **Causa:** backup e rollback sem identidade de sessão.
- **Impacto:** a tradução anterior, que estava correta, era desfeita, e o backup dela era consumido; a resposta dizia "rollback concluído".
- **Correção:** backup criado com `sessionId: options.sessionId` (o id do job); rollback com `sessionId` restaura só aquela sessão; sem `sessionId` (botão "Restaurar" legado) continua restaurando a mais recente. A CLI já filtrava backups por `sessionId === jobId`, que agora também funciona para esses adaptadores.
- **Teste:** `adapterBackupGate.test.js`, casos "rollback for a named session does not restore another session" e "apply backs up under the job session and rollback restores it".

## A-03 — Trava órfã bloqueia o jogo

- **Arquivo:** `src/core/gameMutationLock.js`, `acquire` (linhas 6-26).
- **Sintoma:** se o processo cair durante uma tradução, `.opentranslator-operation.lock` fica na pasta do jogo e toda operação seguinte responde `GAME_BUSY`.
- **Condição:** queda do processo (energia, kill) durante tradução ou restauração.
- **Impacto:** o usuário precisa apagar o arquivo à mão; a mensagem diz isso.
- **Proposta (não aplicada):** registrar o PID e aceitar a trava como órfã se o PID não existir mais, mantendo o aviso. Não alterado porque muda a política de segurança da trava, que é deliberadamente conservadora.

## A-04 — "Sessão mais recente" pela ordem alfabética

- **Arquivo:** `src/core/backupManager.js`, `restoreSessionBackup` (trecho que ordena `fs.readdirSync(sessionsDir).sort().reverse()`).
- **Sintoma:** sem identidade, a sessão escolhida é a última em ordem alfabética. `session_<ms>` vence qualquer `job_<ms>`.
- **Condição:** o mesmo jogo com sessões dos dois formatos (antes da correção A-02 os adaptadores acima usavam `session_…`; o RPG Maker usa o id do job) e restauração sem escolher a sessão (botão legado).
- **Impacto possível:** restaurar uma sessão mais antiga antes da mais nova.
- **O que falta:** confirmar com uma pasta real que tenha os dois formatos. A interface principal ("Restore this session") sempre passa a sessão escolhida e não é afetada.

## A-05 — Zero textos: sucesso em `run`, falha em `dryRun`

- **Arquivo:** `src/core/translationPipeline.js`.
- **Sintoma:** com extração bem-sucedida e vazia, `dryRun` devolve `success:false, NO_DISPLAY_TEXT_FOUND`, mas `run` devolve `success:true, NOTHING_TO_TRANSLATE`; o job fica `COMPLETED` com 0 textos e a CLI sai com código 0.
- **Por que não foi alterado:** o teste `tests/unit/universeCount.test.js` (U7/U8) fixa esse comportamento como decisão de projeto, e a interface mostra o status literal (`NOTHING_TO_TRANSLATE · 0 texts applied`), não uma mensagem de tradução concluída. Fica para decisão do dono.

## A-06 — Código sem chamadores

- Nenhum arquivo do projeto carrega: `src/core/performanceProfiler.js`, `src/core/screenDiff.js`, `src/engines/electron/electronRuntimeBridge.js`, `src/engines/renpy/renpyV7Handler.js`, `src/engines/renpy/renpyV8Handler.js`, `src/engines/rpgmaker/rpgMakerMvMzHandler.js`, `src/runtime/providers/runtimeProviders.js`, `src/runtime/textFrameworkProvider.js`. `src/ocr/ocrProvider.js` só é citado por `tools/successAudit.js` e um teste; `src/core/applyGate.js` só por um teste de regressão.
- **Evidência:** grafo de `require` gerado por script sobre os 471 arquivos JS + busca textual do nome de cada módulo.
- **Proposta:** remover ou marcar como não usados em uma mudança separada; não removidos aqui.

## A-07 — Tradução interpretada como padrão de substituição

- **Arquivos:** `src/engines/generic/genericAdapter.js` (`apply`, ramo `.txt`) e `src/engines/cocos/cocos2dxAdapter.js` (`apply`, ramos `.plist` e `.strings`).
- **Sintoma:** `String.replace(x, traducao)` trata `$&`, `$$`, `$1`, `` $` `` dentro da tradução como comandos. Exemplo: "Preço: $$5" virava "Preço: $5"; no Cocos, "$1" inseria o trecho capturado.
- **Impacto:** texto errado gravado no jogo.
- **Correção:** substituição por função (`() => valor`), que grava o texto literal.
- **Teste:** `tests/unit/textReplacementSafety.test.js`.

## A-08 — `.plist` e `.strings` do Cocos2d-x corrompidos

- **Arquivo:** `src/engines/cocos/cocos2dxAdapter.js` (`extract` e `apply`).
- **Sintoma:** a tradução era gravada sem escapar. Um `&` ou `<` no `.plist` produzia XML inválido; no teste, `<string>Iniciar & continuar <agora>…` destruiu o par chave/valor. Uma aspa no `.strings` encerrava o valor e a entrada seguinte deixava de ser lida. Além disso, a extração lia o valor ainda codificado (`&amp;`, `\"`) e a gravação procurava `[^"]*`, que não casa com valor que já tem `\"` — esse texto nunca era gravado.
- **Correção:** extração decodifica (entidades XML; escapes `\" \\ \n \r \t`), gravação codifica, e o padrão de gravação do `.strings` usa a mesma gramática da extração. Assim o texto enviado ao tradutor, o texto gravado e o texto relido pela verificação em disco são o mesmo.
- **Teste:** `tests/unit/textReplacementSafety.test.js` (5 casos; falhavam 3 antes da correção).

## A-09 — Engines sem adaptador caem no adaptador genérico em silêncio

- **Arquivo:** `src/core/engineRegistry.js`, `resolveAdapter` (29-55).
- **Sintoma:** `tyrano`, `krkr` e `krkrz` são detectados, mas não há adaptador com esses ids (o alias `krkrz → krkr` aponta para um id não registrado). A função devolve o adaptador genérico, e a tradução segue com o varredor genérico de `.txt/.json/.csv`.
- **Condição:** jogo TyranoScript ou Kirikiri.
- **Impacto possível:** arquivos de cenário `.ks` não são lidos (tradução incompleta) ou um `.txt`/`.json` qualquer da pasta é traduzido sem saber se é texto exibido. O certificado não declara `UNSUPPORTED`. O `config/engineCompatibility.json` marca as duas engines como `INCOMPLETE`, e o AGENTS.md pede formatos sem suporte "explícitos".
- **O que falta:** decidir entre recusar (`UNSUPPORTED`) ou manter o genérico com aviso. Não alterado porque muda o comportamento do produto.

## A-10 — Detecção: falso positivo Unreal e erro em subpasta ilegível

- **Arquivo:** `src/core/engineDetector.js`.
- **Sintoma 1 (597-600):** qualquer arquivo ou pasta chamada `engine` na raiz faz o jogo ser tratado como Unreal, antes das checagens de GameMaker, Construct, Defold, Cocos e GDevelop.
- **Sintoma 2 (543-554):** `fs.readdirSync(sub)` sem `try`: uma subpasta sem permissão de leitura lança erro e a detecção inteira falha.
- **Impacto possível:** adaptador errado (a extração Unreal não acha `.locres` e falha) ou erro de detecção em vez de resultado.
- **O que falta:** amostra real com esse layout. Não alterado.

## A-11 — `fixTranslation` insere espaço depois de ponto

- **Arquivo:** `src/translation/translator.js`, `fixTranslation` (145-155), usado nos caminhos Papago, MyMemory, Yandex e Google móvel.
- **Sintoma:** `/([.!?])([A-Za-z…])/` vira "ponto + espaço + letra" em todo o texto: `index.html` → `index. html`, `e.g.` → `e. g.`.
- **Atenuante:** URLs e caminhos com barra são protegidos pelo `codeProtector` antes de ir ao tradutor; nomes de arquivo sem barra não são.
- **Impacto possível:** nome de arquivo ou abreviação alterada no texto do jogo. Não alterado (sem amostra real).

## A-12 — Modelo Anthropic padrão desatualizado

- **Arquivo:** `src/translation/translator.js`, linha 386: `claude-3-5-sonnet-20241022` quando a configuração não informa modelo. Sugestão: tornar o modelo obrigatório na configuração ou atualizar o padrão.

## A-13 — Falha parcial de gravação tratada como sucesso pelo adaptador

- **GameMaker (.ini, 218-221):** `catch (e) {}` engole erro de leitura/gravação; o arquivo some do resultado sem aviso. O ramo também regrava o arquivo quando nada mudou.
- **Unreal (186-199):** devolve `success:true` quando só parte dos `.locres` falha (a mensagem lista as falhas).
- **Atenuante:** a verificação em disco do pipeline reextrai e deixa pendentes os textos não gravados, e o certificado não sai como `COMPLETED`. Sugestão: devolver falha parcial explícita.

## A-14 — Extração Electron grava na pasta do jogo

- **Arquivo:** `src/engines/electron/electronAdapter.js`, `extract` (linha 75): o `app.asar` é desempacotado em `<jogo>/.opent_asar_staging`.
- **Impacto possível:** a etapa de leitura escreve na pasta do jogo (inclusive em `dryRun`), e a pasta fica lá. Sugestão: usar uma pasta de trabalho fora do jogo.

## A-15 — Restauração pode ser tentada duas vezes

- **Arquivo:** `src/services/rpcHandlers.js`, `rollback` (990-999) e `restoreOriginalData` (1001-1016).
- **Sintoma:** se `gameService.rollback` não devolve `ok`, o handler chama `restoreOriginalData`, que chama `gameService.rollback` de novo e espera `restoredFiles` no topo do resultado, campo que o caminho dos adaptadores não devolve. Depois cai no caminho legado (pasta `*_original`).
- **Impacto possível:** segunda tentativa de restauração sobre um estado já parcialmente restaurado; mensagem de origem diferente da que falhou.
- **O que falta:** reproduzir com uma restauração que falha no meio. Não alterado.

## A-16 — Manifesto de ferramentas externas com caminhos antigos

- **Arquivo:** `resources/sidecar-manifest.json`: lista hashes SHA-256 de ferramentas externas, mas nenhum código do projeto lê esse arquivo (busca em todo o repositório, fora `node_modules` e `third-party`). Ele cita `wolf/UberWolfCli.exe`, enquanto o arquivo versionado e usado pelo código é `resources/UberWolfCli.exe`. Sugestão: ligar o manifesto a uma verificação de hash antes de executar a ferramenta, ou removê-lo.

## A-17 — 31 arquivos de teste fora do runner

- **Arquivo:** `tests/index.js`. `npm test` executa só as suítes registradas; 31 arquivos `tests/unit/*.test.js` não estão registrados. Entre eles: `wolfRecoveryIntegrity`, `auditTranslationContracts` e `uiControlContracts`, que o AGENTS.md cita como referência, e `cocosCompiledLocalization`/`cocosSerializedLabels`.
- **Impacto:** uma regressão nesses fluxos passa pelo `npm run verify` sem aviso.
- **Resultado avulso nesta auditoria:** ver "Testes fora do runner" abaixo. Sugestão: registrá-los, ou documentar por que ficam fora.

## A-18 — Glossário troca só a primeira ocorrência e casa dentro de palavras e marcadores

- **Arquivo:** `src/translation/translator.js`, `translateBatchUnchecked` (668-698).
- **Sintoma:** antes de enviar, cada termo do glossário é procurado com `indexOf`, sem diferenciar maiúsculas e sem limite de palavra, e só a **primeira** ocorrência é trocada. Um termo `cat` troca o meio de `category`; um termo `var` ou `ot` casa dentro de um marcador `⟦OT_VAR_0⟧`.
- **Impacto possível:** palavra errada na tradução, ou marcador quebrado. No segundo caso o QA reprova o texto, que fica sem tradução em vez de corrompido.
- **Efeito no cache:** com glossário, a chave enviada ao cache é o texto já trocado, ou o texto com marcadores sem restaurar, e não o original. A entrada fica inútil, mas não chega ao jogo.
- **Também:** `applyGlossaryPost` (173-181) e `TranslationMemory.applyGlossary` não têm chamador.
- **O que falta:** decidir a regra (limite de palavra, todas as ocorrências, nunca dentro de `⟦…⟧`). Não alterado.

## A-19 — Lote do Google por POST não informava o tamanho ao espaçamento

- **Arquivo:** `src/core/providerHttp.js`, `request` (linhas 98-103 na versão final).
- **Sintoma:** o `ProviderGateway` espaça os pedidos ao Google também pelo tamanho do texto (1 s a cada 200 caracteres). `post()` converte o corpo em `Buffer`, e `request()` só lia o tamanho de corpo do tipo `string`. Por isso todo lote por POST — justamente os maiores — chegava com `requestCharacters: 0` e ficava só no intervalo mínimo de 3 s.
- **Condição:** tradução pelo Google com lote grande o bastante para usar POST (`translator.js`, linhas 839-852).
- **Impacto:** pedidos grandes em sequência rápida e mais respostas HTTP 429 do que o projeto prevê. Não perde nem corrompe dados.
- **Correção:** `request()` também lê o corpo quando ele é `Buffer`.
- **Teste:** `tests/unit/providerRequestSize.test.js`, registrado no runner, sem rede. Antes da correção: falha (`0 !== 45`). Depois: 3/3 passam.

## A-20 — Erro de provedor classificado por pedaço de número na mensagem

- **Arquivo:** `src/core/providerErrorClassifier.js`, `classify` (69, 79, 89).
- **Sintoma:** os códigos HTTP também são procurados como substring da mensagem (`msg.includes("500")`, `"401"`, `"403"`…). O timeout do `providerHttp` gera "timeout de 15000ms ao contatar …", que contém "500" e vira `SERVER_ERROR` em vez de `NETWORK_ERROR`. O mesmo vale para 25000 ms. Demonstração sem rede: `classify(new Error('timeout de 15000ms ao contatar google:gtx')).type === 'SERVER_ERROR'`, e uma mensagem com "4010ms" vira `AUTH_ERROR`.
- **Impacto com os valores atuais** (10000, 12000, 15000 e 25000 ms): o timeout entra em cooldown de erro de servidor, e não de rede; nos dois casos o provedor pausa. Se alguma mensagem trouxer "401" ou "403" por acaso, o disjuntor põe o provedor em `AUTH_ERROR` e só o libera ao reiniciar.
- **Proposta (não aplicada):** comparar só o `statusCode`, ou casar números inteiros (`\b401\b`), e testar a rede antes. Não alterado porque muda a semântica do disjuntor, que tem testes próprios (`providerRateLimitSemantics`).

## A-21 — Teste depende de um jogo real do usuário

- **Arquivo:** `tests/unit/renpyPercentEscaping.test.js`, linha 104: lê `game/tl/pt_BR/*.rpy` de um jogo instalado em `C:/Users/Teste/Desktop/Nova pasta/…` e imprime linhas do jogo no console.
- **Efeito:** em outra máquina, ou com o jogo removido, falha com `ENOENT`. O teste só lê, não escreve no jogo. Está fora do runner (A-17), por isso não quebra o `npm test`.
- **Nesta auditoria:** o arquivo foi executado uma vez na varredura dos testes fora do runner. A leitura foi só de leitura, e a saída que ele gerou foi apagada sem ser analisada.
- **Proposta:** trocar por uma fixture sintética com as mesmas formas de `%%`, ou remover. Não alterado.
