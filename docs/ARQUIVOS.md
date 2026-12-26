# Mapa de todos os arquivos

Este é o guia mais importante do projeto. Ele diz onde cada arquivo deve ficar, para que serve, como funciona e quem é o pai e o filho.

## Regra para criar ou editar um arquivo

1. Antes de criar, procure neste guia se já existe um arquivo para o mesmo assunto.
2. Se existir, não crie outro. Edite o que existe e teste.
3. Só crie um novo se não der para editar o que existe, e com um nome diferente.
4. Nenhum arquivo é criado sem entrar neste guia. O teste `docsMatchCode` falha se faltar algum.
5. Ao editar, mover ou apagar um arquivo, atualize a ficha dele aqui.

## Como organizar

- Cada arquivo fica na pasta do seu assunto, conforme as tabelas abaixo. Não crie pasta nova na raiz.
- Um assunto, um arquivo. Não faça cópias com data, número ou "final" no nome: o Git já guarda as versões antigas.
- Relatório de uma tarefa não vira arquivo. A lição que durar entra no guia do assunto.
- Rascunho vai em `scratch/` e é apagado no fim do trabalho.
- Dado de uso (log, banco, trabalho, backup) só em `data/`. Muitos registros iguais ficam em um banco só, nunca em um arquivo por item.
- Arquivo gerado por comando não vai para o Git; guarde o comando que o gera.
- Arquivo novo em `src/core/` ou `tests/unit/` vai na subpasta do assunto, nunca solto. Soltos em `src/core/` ficam só os três que comandam o resto.
- Teste novo é registrado em `tests/index.js` e nunca usa um jogo real: use um jogo inventado em pasta temporária.
- O que não está no Git é primeiro movido para fora do projeto e só depois apagado, com autorização do dono.

### Pastas do programa

| Pasta | O que fica nela |
|---|---|
| `src/cli/` | Linha de comando |
| `src/core/` | Os três que comandam: `translationPipeline.js` (etapas da tradução), `gameService.js` e `gameEngine.js` |
| `src/core/backup/` | Backup, gravação, conferência e restauração |
| `src/core/providers/` | Pedidos aos serviços de tradução: limites, pausas e filas |
| `src/core/quality/` | Conferência do texto, códigos do jogo, memória de tradução e revisão de linhas |
| `src/core/detection/` | Reconhecer o tipo de jogo e escolher o leitor |
| `src/core/jobs/` | Andamento, cancelamento, limpeza, registro e desligamento |
| `src/core/images/` | Tradução de imagens |
| `src/core/running/` | Jogo aberto: processos, sessões e observação |
| `src/engines/` | Um leitor por tipo de jogo, cada um na sua subpasta |
| `src/translation/` | Serviços de tradução |
| `src/services/` | Servidor local e operações chamadas pela tela |
| `src/security/` | Proteção do servidor local |
| `src/mediaExtractor/` | Busca de imagens nos jogos |
| `src/utils/` | Funções de apoio |
| `ui/` | Tela: `app.js`, `i18n.js` (português), `styles/` e fontes |
| `config/` | Configuração do programa, igual para todos |
| `launcher/` | Código do `OpenTranslator.exe` |
| `resources/` | Ferramentas e modelos usados em cada engine, e o ícone |
| `loaders/` | Programas que se ligam ao jogo aberto |
| `third-party/` | Bibliotecas de terceiros e licenças |
| `bin/` | Node.js que acompanha o programa (fora do Git) |
| `resources/gmic/` | Editor de imagens usado na tradução de imagens (fora do Git) |
| `node_modules/` | Dependências; `npm ci` recria (fora do Git). Não organize nem apague por dentro |

### Pastas de desenvolvimento

| Pasta | O que fica nela |
|---|---|
| `tests/unit/` | Testes de uma peça, por assunto: `backup`, `providers`, `quality`, `jobs`, `images`, `engines`, `screen` (tela) e `project` (pacote, guias e linha de comando) |
| `tests/regression/`, `tests/security/` | Defeitos antigos e fluxos inteiros; proteções |
| `tests/manual/` | Os que precisam de uma pessoa olhando |
| `tools/` | Comandos de manutenção e geração do pacote |
| `docs/` | Guias |
| `.agents/`, `.github/` | Skills e verificações do GitHub |
| `scratch/` | Rascunhos dos testes; pode ser apagada (fora do Git) |

### Os arquivos .json

| Arquivo | Para quê | Pode apagar? |
|---|---|---|
| `config/engineCompatibility.json` | Dados da aba Compatibilidade | Não |
| `config/automationCompatibilityEvidence.json` | Provas de compatibilidade obtidas por testes | Não |
| `config/syntax_rules.json` | Trechos do Ren'Py que não podem ser traduzidos | Não |
| `loaders/manifest.json` | Lista e códigos de conferência dos programas de `loaders/` | Não |
| `tests/fixtures/**/*.json` | Dados inventados para testes | Não |
| `resources/**/*.json` | Vêm com bibliotecas de terceiros | Não |
| `data/openT.json` | Configurações do usuário | Perde as configurações |
| `data/glossary.json`, `data/common_translations.json` | Glossário e traduções comuns | Perde o glossário |
| `data/capability-matrix.json` | Resumo do que cada engine consegue fazer | Não |
| `data/runtime_texts.json` | Textos vistos com o jogo aberto | Perde esses textos |
| `data/provider-cooldowns.json` | Até quando esperar cada serviço de tradução | Não: evita novo bloqueio |
| `data/owned_processes.json` | Programas abertos pelo OpenTranslator | Não com ele aberto |
| `data/update-check.json` | Última procura por versão nova | Sim |
| `data/jobs/*.json`, `data/transactions/*.json` | Um por tradução ou gravação | Perde retomada e recuperação |
| `data/image-translation/traces/*.json` | Onde o jogo carregou cada imagem, quando você importa um rastro | Teria que importar de novo |

## Como ler

- **Pai:** quem chama, abre ou cita o arquivo.
- **Filho:** o que o arquivo chama, abre ou cita.
- **Pai e filho:** faz as duas coisas.
- **Sozinho:** ninguém do projeto o chama. Pode ser um comando que uma pessoa roda, um texto ou uma sobra.

Pai e filho foram achados por busca automática no código. Uma ligação montada só com o programa aberto pode faltar.

## Números

Contagem de 2026-12-23. Os dados de uso mudam sozinhos.

| Grupo | Arquivos | Como está explicado |
|---|---|---|
| Do projeto | 667 | Um por um |
| Terceiros e dados de uso | 1471 | Por pacote ou pasta |
| **Total** | **2138** | |

## O caminho principal

```text
OpenTranslator.exe
└─ server.js
   └─ httpServer.js ── ui/index.html ── ui/app.js (a tela)
      └─ rpcHandlers.js (cada botão)
         └─ gameService.js
            └─ translationPipeline.js
               ├─ engineDetector.js e engineRegistry.js: que jogo é este?
               ├─ src/engines/...: tirar os textos
               ├─ codeProtector.js: proteger os códigos
               ├─ translator.js: traduzir
               ├─ qaEngine.js: conferir
               └─ applyTransaction.js: gravar com backup
```

## Arquivos sem pai no programa

Não quer dizer que são inúteis: vários são comandos que uma pessoa roda.

- `resources/javascript/ACORN-LICENSE`: licença da biblioteca acorn
- `resources/javascript/acorn-provenance.json`: origem da acorn
- `resources/renpy/LICENSE.txt`: licença das ferramentas de Ren'Py
- `resources/rpgMakerObservationProbe.js`: observa textos numa cópia de teste do MV/MZ
- `resources/unity/xunity_plugin/UltraBatchEndpoint.csproj`: receita para compilar o plugin
- `tools/clean-windows/run.ps1`: abre o Windows Sandbox e testa o pacote
- `tools/maintenance/cleanup_project.js`: atalho da limpeza do projeto
- `tools/pluginCorpusAudit.js`: mede as regras sobre muitos plugins de RPG Maker
- `tools/reprocessIdentity.js`: acha linhas de Ren'Py que ficaram iguais ao original

## 1. Raiz

### `OpenTranslator`: raiz do projeto

**`.gitignore`** (sozinho)  
Serve para: Lista o que o Git não deve guardar.  
Como funciona: O Git lê sozinho; deixa de fora dados de uso, ferramentas pesadas e rascunhos.  
Pai: nenhum.  
Filhos: nenhum.

**`AGENTS.md`** (pai e filho)  
Serve para: Regras para quem mexe no código (pessoas e IAs).  
Como funciona: É só texto: comandos, onde fica cada coisa e o que é proibido.  
Pai: `CLAUDE.md`.  
Filhos: `ARQUIVOS.md`, `GUIA-DETALHADO.md`, `INDEX.md`, `PRODUCTION_MANIFEST.md`, `pendencias-antigas.md`, `ENGINE_SUPPORT_MATRIX.md`, `OPENTRANSLATOR_CLI.md`.

**`CHANGELOG.md`** (sozinho)  
Serve para: Histórico das mudanças de cada versão.  
Como funciona: É só texto, atualizado à mão.  
Pai: nenhum.  
Filhos: nenhum.

**`CLAUDE.md`** (pai)  
Serve para: Instruções lidas pelo Claude ao abrir o projeto.  
Como funciona: Puxa o AGENTS.md e acrescenta as regras do dono.  
Pai: nenhum.  
Filhos: `AGENTS.md`.

**`LICENSE`** (filho)  
Serve para: Licença de uso do projeto.  
Como funciona: Texto jurídico; também vai no pacote.  
Pai: `README.md`.  
Filhos: nenhum.

**`OpenTranslator.exe`** (pai e filho)  
Serve para: O programa em que você clica.  
Como funciona: Liga o servidor, abre a janela e fica no ícone perto do relógio; é gerado a partir de `launcher/OpenTranslatorLauncher.cs`.  
Pai: `release.yml`, `OpenTranslatorLauncher.cs`, `package.json`, `inside.ps1`, `package_release.js`, `repoLint.js`.  
Filhos: `server.js`.

**`README.md`** (pai e filho)  
Serve para: Página de apresentação no GitHub.  
Como funciona: É só texto.  
Pai: `INDEX.md`.  
Filhos: `LICENSE`, `GUIA-DETALHADO.md`, `INDEX.md`, `PRODUCTION_MANIFEST.md`, `REFERENCIA-RPC.md`, `ENGINE_SUPPORT_MATRIX.md`, `OPENTRANSLATOR_CLI.md`, `TROUBLESHOOTING.md`, `USER_GUIDE.md`, `compatibility.png`, `games.png`, `translate.png`, `package.json`.

**`opentranslator.cmd`** (pai e filho)  
Serve para: Atalho da linha de comando.  
Como funciona: Abre o `src/cli/main.js` com o Node que vem em `bin/` ou, sem ele, com o do Windows.  
Pai: `main.js`, `package_release.js`, `repoLint.js`.  
Filhos: `main.js`.  
Testes que o conferem: `portablePackage.test.js`.

**`package-lock.json`** (sozinho)  
Serve para: Trava a versão exata de cada biblioteca.  
Como funciona: O `npm ci` lê para instalar sempre as mesmas versões.  
Pai: nenhum.  
Filhos: nenhum.

**`package.json`** (pai e filho)  
Serve para: Ficha do projeto: nome, versão, bibliotecas e comandos.  
Como funciona: O npm lê para instalar as bibliotecas e rodar comandos como `npm start` e `npm run verify`.  
Pai: `release.yml`, `verify.yml`, `README.md`.  
Filhos: `OpenTranslator.exe`, `server.js`, `tests/index.js`, `package_release.js`, `repoLint.js`, `successAudit.js`, `test_coverage.js`.

**`server.js`** (pai e filho)  
Serve para: Ponto de partida do servidor.  
Como funciona: Define as pastas, liga registros, cache, servidor da tela e servidor dos jogos, recupera gravações interrompidas e cuida do desligamento.  
Pai: `OpenTranslator.exe`, `OpenTranslatorLauncher.cs`, `package.json`.  
Filhos: `applyTransaction.js`, `dataHousekeeping.js`, `shutdownCoordinator.js`, `cache.js`, `cheatServer.js`, `httpServer.js`, `logger.js`, `loggerManager.js`.

**`skills-lock.json`** (filho)  
Serve para: Trava a origem das skills do Claude instaladas no projeto.  
Como funciona: Guarda nome, origem e código de conferência; o programa não usa.  
Pai: `project_cleanup.py`, `repoLint.js`.  
Filhos: nenhum.

## 2. Programa (`src`)

### `src/cli`: linha de comando

**`afterTranslate.js`** (filho)  
Serve para: Confere a tradução logo depois de traduzir.  
Como funciona: Junta `verify` e `smoke` na opção `translate --conferir`.  
Pai: `main.js`.  
Filhos: nenhum.  
Testes que o conferem: `endToEndFlows.test.js`.

**`appClient.js`** (filho)  
Serve para: Faz a linha de comando usar o aplicativo aberto.  
Como funciona: Procura o servidor na porta local e pede a tradução a ele; se não houver, a CLI faz sozinha.  
Pai: `main.js`.  
Filhos: nenhum.  
Testes que o conferem: `cliAppMode.test.js`.

**`inspection.js`** (filho)  
Serve para: Resumo rápido da pasta de um jogo.  
Como funciona: Conta arquivos por formato, acha idiomas e imagens candidatas, até 25 mil itens, sem alterar nada.  
Pai: `main.js`, `imageTranslationService.js`, `smokeTest.js`, `rpcHandlers.js`.  
Filhos: nenhum.

**`main.js`** (pai e filho)  
Serve para: A linha de comando inteira.  
Como funciona: Lê o comando (`detect`, `translate`, `verify`, `rollback`…), chama o serviço certo e devolve texto ou JSON com código de saída.  
Pai: `opentranslator.cmd`.  
Filhos: `automationCompatibilityEvidence.json`, `engineCompatibility.json`, `opentranslator.cmd`, `afterTranslate.js`, `appClient.js`, `inspection.js`, `backupManager.js`, `saveBackup.js`, `verificationReceipt.js`, `engineDetector.js`, `engineRegistry.js`, `gameService.js`, `imageFolderTranslation.js`, `jobSystem.js`, `shutdownCoordinator.js`, `leftovers.js`, `gameObservation.js`, `runtimePlugins.js`, `godotRuntimeLayer.js`, `engineCheck.js`, `smokeTest.js`, `installSpeed.js`, `cache.js`, `cheatPanel.js`, `offlineDisabled.js`.  
Testes que o conferem: `mzRuntimeFixture.js`, `writeCrash.test.js`, `cocosCompiledLocalization.test.js`, `electronWebBundle.test.js`, `renpyVerifyTargetLocale.test.js` e mais 10.

### `src/core`: centro do programa

**`gameEngine.js`** (pai e filho)  
Serve para: Funções gerais sobre jogos: achar pasta, executável e tipo, backup e scripts Python.  
Como funciona: Reúne rotinas usadas pelo servidor; é um dos arquivos mais antigos e maiores.  
Pai: `shutdownCoordinator.js`, `rpgMakerAdapter.js`, `rpcHandlers.js`.  
Filhos: `backupManager.js`, `legacyGameRestore.js`, `pluginSafePatcher.js`, `engineDetector.js`, `executableInfo.js`, `renpyCommon.js`, `extractor.js`, `cache.js`, `utils.js`.  
Testes que o conferem: `engineAndRollback.test.js`, `runtimeAuditRegression.test.js`, `shutdownLifecycle.test.js`, `dropGameLookup.test.js`.

**`gameService.js`** (pai e filho)  
Serve para: Porta única para traduzir, conferir e desfazer.  
Como funciona: Cria o trabalho, trava o jogo, chama o fluxo de tradução, guarda o progresso e faz a restauração.  
Pai: `main.js`, `httpServer.js`, `rpcHandlers.js`.  
Filhos: `applyTransaction.js`, `backupManager.js`, `gameMutationLock.js`, `transactionJournal.js`, `engineDetector.js`, `engineRegistry.js`, `strategyPlanner.js`, `imageTranslationService.js`, `diagnosticBundle.js`, `jobCancellation.js`, `jobSystem.js`, `selfTest.js`, `shutdownCoordinator.js`, `lineReview.js`, `translationMemory.js`, `ownedProcess.js`, `translationPipeline.js`.  
Testes que o conferem: `applyTransaction.test.js`, `recoveryEvidence.test.js`, `restorePreviousTranslations.test.js`, `rpcPartialRestore.test.js`, `startupRecovery.test.js` e mais 8.

**`translationPipeline.js`** (pai e filho)  
Serve para: O passo a passo da tradução.  
Como funciona: Extrai, separa o que já foi traduzido, protege códigos, traduz, confere, grava, relê o disco e dá o resultado final.  
Pai: `gameService.js`.  
Filhos: `applyTransaction.js`, `applyVerifier.js`, `backupManager.js`, `saveBackup.js`, `verificationReceipt.js`, `engineDetector.js`, `engineRegistry.js`, `jobCancellation.js`, `jobPersistence.js`, `globalCircuitBreaker.js`, `codeProtector.js`, `coverageGuarantor.js`, `lineReview.js`, `numberTemplate.js`, `qaEngine.js`, `scriptDetector.js`, `translationAccounting.js`, `translationCertificate.js`, `translationMemory.js`, `translationQuality.js`, `cache.js`, `buildUniverse.js`, `reviewExtraction.js`, `fixRules.js`, `glossaryTerms.js`, `nameBoxNames.js`, `nameGlossary.js`, `offlineDisabled.js`, `protectedTextRetry.js`, `translator.js`, `uiTerms.js`.  
Testes que o conferem: `formatFixture.js`, `applyVerification.test.js`, `partialApplicationPolicy.test.js`, `partialWriteReport.test.js`, `pipelineTransaction.test.js` e mais 23.

### `src/core/backup`: gravação segura, cópias e restauração

**`applyContract.js`** (pai e filho)  
Serve para: Contrato que todo leitor cumpre ao gravar.  
Como funciona: Lista antes os arquivos que serão alterados, impede sair da pasta do jogo e calcula o código de cada um.  
Pai: `applyTransaction.js`, `stagingPolicy.js`, `cocos2dxAdapter.js`, `cocosCreatorAdapter.js`, `pixelGameProject.js`, `pixelGameResources.js`, `constructAdapter.js`, `defoldAdapter.js`, `gameMakerAdapter.js`, `gdevelopAdapter.js`, `genericAdapter.js`, `documentAdapter.js`, `unrealAdapter.js`.  
Filhos: `applyTransaction.js`.  
Testes que o conferem: `applyContainmentAlias.test.js`, `applyContract.test.js`, `applyPathContainment.test.js`.

**`applyTransaction.js`** (pai e filho)  
Serve para: Gravação "tudo ou nada".  
Como funciona: Copia, grava, confere e confirma; se algo falhar ou o programa cair, devolve os arquivos originais.  
Pai: `server.js`, `applyContract.js`, `backupManager.js`, `gameService.js`, `translationPipeline.js`.  
Filhos: `applyContract.js`, `gameMutationLock.js`, `transactionJournal.js`.  
Testes que o conferem: `applyContract.test.js`, `applyTransaction.test.js`, `crashRecoveryRefusals.test.js`, `pipelineTransaction.test.js`, `startupRecovery.test.js` e mais 5.

**`applyVerifier.js`** (filho)  
Serve para: Confere no disco se a tradução foi mesmo gravada.  
Como funciona: Lê o jogo de novo e compara com o que deveria estar lá.  
Pai: `verificationReceipt.js`, `translationPipeline.js`.  
Filhos: nenhum.  
Testes que o conferem: `applyVerification.test.js`, `compatibilityRepair.test.js`, `electronWebBundle.test.js`, `godotDialogicLines.test.js`, `renpyVerifyTargetLocale.test.js` e mais 4.

**`backupManager.js`** (pai e filho)  
Serve para: Cria e restaura os backups.  
Como funciona: Cada sessão tem identidade, lista de arquivos e código SHA-256, conferidos antes de restaurar.  
Pai: `main.js`, `pluginSafePatcher.js`, `gameEngine.js`, `gameService.js`, `jobSystem.js`, `leftovers.js`, `translationPipeline.js`, `cocos2dxAdapter.js`, `cocosCreatorAdapter.js`, `constructAdapter.js`, `defoldAdapter.js`, `electronAdapter.js`, `gameMakerAdapter.js`, `gdevelopAdapter.js`, `genericAdapter.js`, `godotAdapter.js`, `renpyAdapter.js`, `rgssAdapter.js`, `rpgMakerAdapter.js`, `documentAdapter.js`, `unityAdapter.js`, `unrealAdapter.js`, `wolfAdapter.js`.  
Filhos: `applyTransaction.js`, `partialApply.js`.  
Testes que o conferem: `backupRefusals.test.js`, `backupSessionIntegrity.test.js`, `backupSessionOrder.test.js`, `recoveryEvidence.test.js`, `restorePreviousTranslations.test.js` e mais 4.

**`gameMutationLock.js`** (pai e filho)  
Serve para: Impede duas operações no mesmo jogo.  
Como funciona: Cria um arquivo-trava com o processo dono; só é liberado se for provado que o dono já fechou.  
Pai: `applyTransaction.js`, `gameService.js`, `imageTranslationService.js`.  
Filhos: `ownedProcessRegistry.js`.  
Testes que o conferem: `gameMutationLockRecovery.test.js`, `recoveryEvidence.test.js`, `startupRecovery.test.js`, `backgroundJobLifecycle.test.js`, `automationCli.test.js`.

**`legacyGameRestore.js`** (filho)  
Serve para: Backup e restauração no formato antigo.  
Como funciona: Monta a restauração numa pasta temporária, confere e só então troca.  
Pai: `gameEngine.js`.  
Filhos: nenhum.  
Testes que o conferem: `legacyGameRestore.test.js`, `shutdownHttp.test.js`.

**`partialApply.js`** (filho)  
Serve para: Relatório honesto de gravação parcial.  
Como funciona: Anota arquivos gravados, com falha e pulados, para nunca chamar parcial de completo.  
Pai: `backupManager.js`, `cocos2dxAdapter.js`, `cocosCreatorAdapter.js`, `constructAdapter.js`, `defoldAdapter.js`, `electronAdapter.js`, `gameMakerAdapter.js`, `gdevelopAdapter.js`, `genericAdapter.js`, `godotAdapter.js`, `renpyInjector.js`, `rpgMakerAdapter.js`, `unityAdapter.js`, `unrealAdapter.js`.  
Filhos: nenhum.

**`pluginSafePatcher.js`** (pai e filho)  
Serve para: Troca textos dentro de plugins JavaScript do RPG Maker.  
Como funciona: Separa o código em peças, muda só textos exibidos e confere se o plugin continua válido.  
Pai: `gameEngine.js`.  
Filhos: `backupManager.js`.  
Testes que o conferem: `plugin_rollback.test.js`, `plugin_safe_patch.test.js`, `plugin_string_extraction.test.js`, `plugin_syntax_validation.test.js`.

**`saveBackup.js`** (filho)  
Serve para: Copia os saves antes de traduzir.  
Como funciona: Guarda as últimas cópias em `data/save-backups`, fora da pasta do jogo.  
Pai: `main.js`, `translationPipeline.js`.  
Filhos: nenhum.  
Testes que o conferem: `saveBackup.test.js`.

**`stagingPolicy.js`** (pai e filho)  
Serve para: Garante que testes não toquem no jogo original.  
Como funciona: Trabalha numa cópia e compara os códigos do original antes e depois.  
Pai: `rpcHandlers.js`.  
Filhos: `applyContract.js`.  
Testes que o conferem: `stagingAuditSafety.test.js`.

**`transactionJournal.js`** (filho)  
Serve para: Diário das gravações.  
Como funciona: Escreve cada passo em `data/transactions`; é ele que permite desfazer depois de uma queda.  
Pai: `applyTransaction.js`, `gameService.js`.  
Filhos: nenhum.  
Testes que o conferem: `applyTransaction.test.js`, `recoveryEvidence.test.js`, `startupRecovery.test.js`, `txBackupRecovery.test.js`, `constructTransaction.test.js` e mais 1.

**`verificationReceipt.js`** (pai e filho)  
Serve para: Recibo da tradução para o comando `verify`.  
Como funciona: Guarda só códigos de conferência de cada texto, nunca o texto.  
Pai: `main.js`, `translationPipeline.js`.  
Filhos: `applyVerifier.js`.  
Testes que o conferem: `verificationReceipt.test.js`.

### `src/core/detection`: reconhecer o tipo de jogo

**`baseEngineAdapter.js`** (pai e filho)  
Serve para: Modelo que todo leitor de jogo segue.  
Como funciona: Define os métodos comuns: detectar, extrair, validar, gravar e desfazer.  
Pai: `cocos2dxAdapter.js`, `cocosCreatorAdapter.js`, `constructAdapter.js`, `defoldAdapter.js`, `electronAdapter.js`, `gameMakerAdapter.js`, `gdevelopAdapter.js`, `genericAdapter.js`, `godotAdapter.js`, `renpyAdapter.js`, `rgssAdapter.js`, `rpgMakerAdapter.js`, `documentAdapter.js`, `unityAdapter.js`, `unrealAdapter.js`, `wolfAdapter.js`.  
Filhos: `UberWolfCli.exe`, `engineDetector.js`.

**`capabilityEvidenceAggregator.js`** (filho)  
Serve para: Junta as provas do que funciona em cada tipo de jogo.  
Como funciona: Lê `data/evidence` e gera `data/capability-matrix.json`.  
Pai: `rpcHandlers.js`.  
Filhos: nenhum.

**`engineCapabilityMatrix.js`** (pai e filho)  
Serve para: Tabela do que cada leitor sabe fazer.  
Como funciona: Pergunta a cada leitor registrado e separa "existe no código" de "foi provado".  
Pai: `rpcHandlers.js`.  
Filhos: `engineCompatibility.json`.

**`engineDetector.js`** (pai e filho)  
Serve para: Descobre com qual programa o jogo foi feito.  
Como funciona: Procura sinais: pastas, DLLs, arquivos próprios e marcas dentro do executável.  
Pai: `main.js`, `baseEngineAdapter.js`, `gameEngine.js`, `gameService.js`, `leftovers.js`, `translationPipeline.js`, `src/mediaExtractor/index.js`, `rpcHandlers.js`.  
Filhos: `executableInfo.js`, `embeddedPck.js`, `flashFormat.js`, `choiceScriptFormat.js`, `jsonFormats.js`, `tyranoFormat.js`.  
Testes que o conferem: `formatFixture.js`, `engine_detection.test.js`, `engineAndRollback.test.js`, `recoveryEvidence.test.js`, `writeCrash.test.js` e mais 12.

**`engineRegistry.js`** (pai e filho)  
Serve para: Lista de todos os leitores de jogo.  
Como funciona: Registra cada leitor e entrega o certo para o jogo detectado.  
Pai: `main.js`, `gameService.js`, `selfTest.js`, `leftovers.js`, `translationPipeline.js`.  
Filhos: `cocos2dxAdapter.js`, `cocosCreatorAdapter.js`, `constructAdapter.js`, `defoldAdapter.js`, `electronAdapter.js`, `gameMakerAdapter.js`, `gdevelopAdapter.js`, `genericAdapter.js`, `godotAdapter.js`, `renpyAdapter.js`, `rgssAdapter.js`, `rpgMakerAdapter.js`, `flashFormat.js`, `choiceScriptFormat.js`, `documentAdapter.js`, `jsonFormats.js`, `kirikiriFormat.js`, `tyranoFormat.js`, `unityAdapter.js`, `unrealAdapter.js`, `wolfAdapter.js`.  
Testes que o conferem: `formatFixture.js`, `partialApplicationPolicy.test.js`, `recoveryEvidence.test.js`, `writeCrash.test.js`, `engineProof.test.js` e mais 4.

**`engineRoutingGuard.js`** (filho)  
Serve para: Impede usar diagnóstico de um tipo de jogo em outro.  
Como funciona: Compara o tipo do jogo com o do diagnóstico e bloqueia se não bater.  
Pai: `renpyAppDataResolver.js`, `rpcHandlers.js`.  
Filhos: nenhum.  
Testes que o conferem: `engine_diagnostic_routing.test.js`, `engine_launch_routing.test.js`, `engine_routing_all_engines.test.js`.

**`engineRuntimeTriad.js`** (filho)  
Serve para: Separa engine, modo de execução e sistema de texto.  
Como funciona: Combina os sinais encontrados, por exemplo Unity + Mono + TextMeshPro.  
Pai: `rpcHandlers.js`.  
Filhos: nenhum.

**`executableInfo.js`** (filho)  
Serve para: Lê dados de um `.exe`.  
Como funciona: Descobre 32, 64 bits ou ARM e a versão, sem executar o arquivo.  
Pai: `engineDetector.js`, `gameEngine.js`.  
Filhos: nenhum.  
Testes que o conferem: `executableCompatibility.test.js`.

**`strategyPlanner.js`** (filho)  
Serve para: Escolhe como traduzir cada jogo.  
Como funciona: Avalia capacidades e riscos e classifica cada caminho como pronto, experimental ou bloqueado.  
Pai: `gameService.js`.  
Filhos: nenhum.  
Testes que o conferem: `recoveryEvidence.test.js`, `backgroundJobLifecycle.test.js`.

**`translationRuntimeRouter.js`** (filho)  
Serve para: Escolhe a melhor estratégia e explica o motivo.  
Como funciona: Junta tipo de jogo, modo de execução e sistema de texto e devolve a escolha com os limites.  
Pai: `rpcHandlers.js`.  
Filhos: nenhum.

### `src/core/images`: tradução de imagens

**`imageFolderTranslation.js`** (pai e filho)  
Serve para: Traduz uma pasta de imagens soltas.  
Como funciona: Usa um processo Python para ler e redesenhar; o resultado vai para uma pasta nova.  
Pai: `main.js`.  
Filhos: `visual_pages.py`, `imageRecords.js`, `imageTranslationService.js`, `cache.js`, `offlineDisabled.js`, `translator.js`.  
Testes que o conferem: `imageFolderTranslation.test.js`.

**`imageRecords.js`** (filho)  
Serve para: Guarda o que se sabe de cada imagem.  
Como funciona: Um só arquivo, `data/image-translation/records.sqlite`, no lugar de uma ficha por imagem.  
Pai: `imageFolderTranslation.js`, `imageTranslationService.js`.  
Filhos: nenhum.  
Testes que o conferem: `imageFolderTranslation.test.js`, `imageRecords.test.js`, `imageTranslationEncrypted.test.js`, `dataHousekeeping.test.js`, `endToEndFlows.test.js`.

**`imageTranslationService.js`** (pai e filho)  
Serve para: Traduz imagens de um jogo.  
Como funciona: Lista as imagens, lê o texto, traduz, cria a prévia, espera a revisão e aplica com backup.  
Pai: `gameService.js`, `imageFolderTranslation.js`, `dataHousekeeping.js`, `gameObservation.js`, `rpcHandlers.js`.  
Filhos: `visual_localization.py`, `visual_ocr.py`, `inspection.js`, `gameMutationLock.js`, `imageRecords.js`, `shutdownCoordinator.js`, `nativeTextData.js`, `cache.js`, `offlineDisabled.js`, `translator.js`, `pythonResolver.js`.  
Testes que o conferem: `imageFolderTranslation.test.js`, `imageRecords.test.js`, `imageTranslation.test.js`, `imageTranslationEncrypted.test.js`, `dataHousekeeping.test.js` e mais 2.

**`screenCapture.js`** (filho)  
Serve para: Tira uma foto da tela ou janela.  
Como funciona: Usa o Windows; se não der, diz que não conseguiu em vez de inventar.  
Pai: `rpcHandlers.js`.  
Filhos: nenhum.

### `src/core/jobs`: andamento dos trabalhos

**`dataHousekeeping.js`** (pai e filho)  
Serve para: Faxina automática da pasta `data`.  
Como funciona: Ao ligar, tira trabalhos, recibos e cópias antigas, guardando o que ainda serve para desfazer.  
Pai: `server.js`.  
Filhos: `imageTranslationService.js`.  
Testes que o conferem: `dataHousekeeping.test.js`.

**`diagnosticBundle.js`** (pai e filho)  
Serve para: Monta um relatório de diagnóstico.  
Como funciona: Junta dados do sistema e esconde senhas e chaves.  
Pai: `gameService.js`.  
Filhos: `selfTest.js`.  
Testes que o conferem: `recoveryEvidence.test.js`, `backgroundJobLifecycle.test.js`.

**`jobCancellation.js`** (pai e filho)  
Serve para: Cancela uma tradução sem parar as outras.  
Como funciona: Cada trabalho tem um sinal próprio, consultado em pontos seguros.  
Pai: `gameService.js`, `providerGateway.js`, `translationPipeline.js`, `translator.js`.  
Filhos: `shutdownCoordinator.js`.  
Testes que o conferem: `backgroundJobLifecycle.test.js`.

**`jobPersistence.js`** (filho)  
Serve para: Salva o ponto em que a tradução parou.  
Como funciona: Grava e lê arquivos de trabalho para poder continuar depois.  
Pai: `translationQueue.js`, `translationPipeline.js`.  
Filhos: nenhum.  
Testes que o conferem: `job_persistence_117k_realistic.test.js`, `provider_resume.test.js`, `translation_resume.test.js`.

**`jobSystem.js`** (pai e filho)  
Serve para: Controla o estado de cada trabalho.  
Como funciona: Criado, traduzindo, gravando, pronto, pausado ou com falha, tudo salvo em `data/jobs`.  
Pai: `main.js`, `gameService.js`, `rpcHandlers.js`.  
Filhos: `backupManager.js`.  
Testes que o conferem: `recoveryEvidence.test.js`, `backgroundJobLifecycle.test.js`, `jobFinishMessage.test.js`, `automationCli.test.js`, `targetLanguageContract.test.js`.

**`logDeduplicator.js`** (filho)  
Serve para: Evita milhares de avisos iguais.  
Como funciona: Conta as repetições e mostra um resumo.  
Pai: `translator.js`.  
Filhos: nenhum.  
Testes que o conferem: `log_deduplication.test.js`.

**`selfTest.js`** (pai e filho)  
Serve para: Autoteste do programa.  
Como funciona: Confere Node, Python, SQLite, leitores e fila de tradução.  
Pai: `gameService.js`, `diagnosticBundle.js`.  
Filhos: `engineRegistry.js`, `adaptiveConcurrency.js`, `providerRateLimiter.js`, `qaEngine.js`, `translationMemory.js`, `universalTokenEngine.js`.  
Testes que o conferem: `recoveryEvidence.test.js`, `backgroundJobLifecycle.test.js`, `rpcHonesty.test.js`.

**`shutdownCoordinator.js`** (pai e filho)  
Serve para: Desliga tudo na ordem certa.  
Como funciona: Cancela pedidos, espera gravações, restaura o que falta e fecha os servidores.  
Pai: `server.js`, `main.js`, `gameService.js`, `imageTranslationService.js`, `jobCancellation.js`, `cheatServer.js`, `httpServer.js`, `rpcHandlers.js`.  
Filhos: `gameEngine.js`, `translationMemory.js`, `ownedProcessRegistry.js`, `cache.js`, `cheatServer.js`, `httpServer.js`.  
Testes que o conferem: `auditContracts.test.js`, `backgroundJobLifecycle.test.js`, `runtimeAuditRegression.test.js`, `shutdownHttp.test.js`, `shutdownLifecycle.test.js` e mais 2.

**`structuredLogger.js`** (filho)  
Serve para: Registro detalhado em formato de dados.  
Como funciona: Grava uma linha JSON por evento; por padrão não guarda o texto inteiro.  
Pai: `realProviderBenchmark.js`, `syntheticBenchmark.js`, `translationQueue.js`.  
Filhos: nenhum.

### `src/core/providers`: controle dos serviços de tradução

**`adaptiveConcurrency.js`** (filho)  
Serve para: Decide quantos pedidos fazer ao mesmo tempo.  
Como funciona: Aumenta aos poucos quando vai bem e corta pela metade quando o serviço reclama.  
Pai: `selfTest.js`, `translationQueue.js`.  
Filhos: nenhum.  
Testes que o conferem: `adaptive_concurrency.test.js`.

**`batchOptimizer.js`** (filho)  
Serve para: Junta textos em lotes.  
Como funciona: Respeita quantidade, tamanho e limite de cada serviço.  
Pai: `translationQueue.js`.  
Filhos: nenhum.

**`globalCircuitBreaker.js`** (filho)  
Serve para: Para de insistir num serviço que bloqueou.  
Como funciona: Marca o serviço como em pausa e, no fim, libera um só pedido de teste.  
Pai: `providerGateway.js`, `translationPipeline.js`, `rpcHandlers.js`, `translator.js`.  
Filhos: nenhum.  
Testes que o conferem: `circuit_breaker_100_workers.test.js`, `provider_bypass_prevention.test.js`, `provider_circuit_half_open.test.js`, `provider_failover_strict.test.js`, `provider_health.test.js` e mais 11.

**`providerErrorClassifier.js`** (filho)  
Serve para: Entende o erro de um serviço.  
Como funciona: Separa bloqueio, chave errada, queda de rede e erro do servidor pelo código HTTP.  
Pai: `providerGateway.js`, `translator.js`.  
Filhos: nenhum.  
Testes que o conferem: `provider_error_classifier.test.js`, `test_text_chunking_and_provider_resilience.test.js`, `googleAdaptiveBatch.test.js`, `persistentProviderPause.test.js`, `providerClassifierStatus.test.js` e mais 1.

**`providerGateway.js`** (pai e filho)  
Serve para: Porta única para os serviços de tradução.  
Como funciona: Confere a pausa e o intervalo entre pedidos antes de deixar sair.  
Pai: `providerHttp.js`, `translator.js`.  
Filhos: `jobCancellation.js`, `globalCircuitBreaker.js`, `providerErrorClassifier.js`.  
Testes que o conferem: `provider_bypass_prevention.test.js`, `provider_failover_strict.test.js`, `googleAdaptiveBatch.test.js`, `googlePacing.test.js`, `googleProviderFailureModes.test.js` e mais 7.

**`providerHttp.js`** (pai e filho)  
Serve para: Faz os pedidos pela internet.  
Como funciona: Toda chamada passa por aqui e pela porta única, com limite de tempo e cancelamento.  
Pai: `translator.js`.  
Filhos: `providerGateway.js`.  
Testes que o conferem: `anthropicProviderConfig.test.js`, `explicitProviderChoice.test.js`, `papagoBatchSplit.test.js`, `persistentProviderPause.test.js`, `providerGatewayEnforcement.test.js` e mais 4.

**`providerProfiles.js`** (filho)  
Serve para: Limites conhecidos de cada serviço.  
Como funciona: Tabela com lote, ritmo e regra de repetição.  
Pai: `translationQueue.js`.  
Filhos: nenhum.

**`providerRateLimiter.js`** (filho)  
Serve para: Controla o ritmo dos pedidos.  
Como funciona: Cada pedido gasta uma ficha que volta com o tempo.  
Pai: `selfTest.js`, `translationQueue.js`.  
Filhos: nenhum.  
Testes que o conferem: `rate_limit.test.js`.

**`realProviderBenchmark.js`** (pai e filho)  
Serve para: Mede a velocidade real dos serviços.  
Como funciona: Faz pedidos de verdade e calcula tempo e erros; só roda quando pedido.  
Pai: `speedBenchmark.js`.  
Filhos: `structuredLogger.js`, `cache.js`.  
Testes que o conferem: `providerGatewayEnforcement.test.js`.

**`speedBenchmark.js`** (pai e filho)  
Serve para: Escolhe qual medição rodar.  
Como funciona: Encaminha para a medição real ou a simulada.  
Pai: `rpcHandlers.js`.  
Filhos: `realProviderBenchmark.js`, `syntheticBenchmark.js`.

**`syntheticBenchmark.js`** (pai e filho)  
Serve para: Mede a velocidade interna sem internet.  
Como funciona: Simula respostas para testar fila e lotes.  
Pai: `speedBenchmark.js`.  
Filhos: `structuredLogger.js`, `translationQueue.js`.

**`translationQueue.js`** (pai e filho)  
Serve para: Fila paralela de tradução.  
Como funciona: Distribui lotes, usa o cache, controla ritmo e troca de serviço se falhar.  
Pai: `syntheticBenchmark.js`.  
Filhos: `jobPersistence.js`, `structuredLogger.js`, `adaptiveConcurrency.js`, `batchOptimizer.js`, `providerProfiles.js`, `providerRateLimiter.js`.  
Testes que o conferem: `provider_failover.test.js`, `translation_speed.test.js`.

### `src/core/quality`: qualidade dos textos

**`codeProtector.js`** (pai e filho)  
Serve para: Protege os códigos do jogo dentro do texto.  
Como funciona: Troca `\V[1]` e parecidos por marcadores antes de traduzir e devolve depois.  
Pai: `coverageGuarantor.js`, `qaEngine.js`, `textChunker.js`, `runtimeTextManager.js`, `translationPipeline.js`, `cocos2dxAdapter.js`, `cocosCreatorAdapter.js`, `constructAdapter.js`, `defoldAdapter.js`, `electronAdapter.js`, `gameMakerAdapter.js`, `gdevelopAdapter.js`, `genericAdapter.js`, `godotAdapter.js`, `renpyAdapter.js`, `renpyExtractor.js`, `renpyTranslator.js`, `renpyValidator.js`, `rgssAdapter.js`, `rpgMakerAdapter.js`, `documentAdapter.js`, `unityAdapter.js`, `unrealAdapter.js`, `wolfAdapter.js`, `papagoBatchPlan.js`, `protectedTextRetry.js`, `translator.js`.  
Filhos: `qaEngine.js`.  
Testes que o conferem: `unity_code_protector.test.js`, `nameBoxNames.test.js`, `rpgmakerNameBoxCodes.test.js`, `rpgmakerSymbolCodes.test.js`, `unityNamedPlaceholders.test.js` e mais 6.

**`coverageGuarantor.js`** (pai e filho)  
Serve para: Procura textos que ficaram sem traduzir.  
Como funciona: Compara com tudo que foi extraído e tenta uma segunda vez.  
Pai: `translationPipeline.js`.  
Filhos: `codeProtector.js`, `qaEngine.js`, `scriptDetector.js`, `translationMemory.js`, `cache.js`, `translator.js`.  
Testes que o conferem: `test_coverage_guarantor_and_cache_integrity.test.js`, `automationCli.test.js`, `coverageTruth.test.js`, `interjectionRule.test.js`, `oneEchoSettles.test.js` e mais 1.

**`displayTextClassifier.js`** (filho)  
Serve para: Separa texto visível de nome interno ou código.  
Como funciona: Analisa a forma do texto e o lugar de onde veio.  
Pai: `textClassifier.js`, `dataWinFormat.js`, `renpyExtractor.js`, `il2cppFormat.js`.  
Filhos: nenhum.  
Testes que o conferem: `displayTextClassification.test.js`, `unspacedUnicodeText.test.js`.

**`hierarchicalGlossary.js`** (filho)  
Serve para: Glossários por nível.  
Como funciona: O termo do projeto vale mais que o do plugin, do jogo, da engine e o geral.  
Pai: `rpcHandlers.js`.  
Filhos: nenhum.

**`leftovers.js`** (pai e filho)  
Serve para: Comando `sobras`: o que ficou no idioma original.  
Como funciona: Conta por lugar e por motivo, sem mostrar o texto.  
Pai: `main.js`.  
Filhos: `backupManager.js`, `engineDetector.js`, `engineRegistry.js`, `languageFiles.js`, `nativeTextData.js`, `pluginAnnotations.js`, `pluginTextData.js`.  
Testes que o conferem: `rpgLanguageFiles.test.js`, `rpgTranslationRegistry.test.js`, `leftovers.test.js`.

**`lineReview.js`** (pai e filho)  
Serve para: Corrigir uma linha pelo aplicativo.  
Como funciona: Guarda as linhas de cada tradução; a correção do usuário vale mais que qualquer serviço.  
Pai: `gameService.js`, `translationPipeline.js`.  
Filhos: `qaEngine.js`, `scriptDetector.js`, `translationQuality.js`.  
Testes que o conferem: `textCheckRules.test.js`.

**`nonGameDocuments.js`** (filho)  
Serve para: Reconhece manuais, licenças e registros.  
Como funciona: Olha o nome do arquivo para não traduzir o que o jogo não mostra.  
Pai: `genericAdapter.js`.  
Filhos: nenhum.  
Testes que o conferem: `nonGameInputs.test.js`.

**`numberTemplate.js`** (filho)  
Serve para: Aproveita traduções que só mudam o número.  
Como funciona: Troca números por espaços, aprende um modelo e preenche as outras linhas.  
Pai: `translationPipeline.js`.  
Filhos: nenhum.  
Testes que o conferem: `numberTemplate.test.js`.

**`placeholderIntegrityValidator.js`** (filho)  
Serve para: Confere se nenhuma variável sumiu.  
Como funciona: Compara `{0}`, `%s`, tags e códigos do original com os da tradução.  
Pai: `structuredJsonTranslation.js`, `compiledLocalization.js`, `serializedLabels.js`, `godotAdapter.js`, `rgssAdapter.js`, `documentAdapter.js`, `protectedTextRetry.js`.  
Filhos: nenhum.  
Testes que o conferem: `placeholderInputTypes.test.js`, `placeholderMultiplicity.test.js`.

**`qaEngine.js`** (pai e filho)  
Serve para: Reprova traduções com defeito técnico.  
Como funciona: Checa texto vazio, marcador perdido e códigos a mais ou a menos.  
Pai: `selfTest.js`, `codeProtector.js`, `coverageGuarantor.js`, `lineReview.js`, `translationPipeline.js`, `pixelGameProject.js`, `protectedTextRetry.js`.  
Filhos: `codeProtector.js`, `translationQuality.js`.  
Testes que o conferem: `nativeMessageBlocks.test.js`, `qaDecisionBranches.test.js`, `textCheckRules.test.js`, `textToGame.test.js`, `translationRepetition.test.js`.

**`scriptDetector.js`** (filho)  
Serve para: Descobre o idioma pela escrita.  
Como funciona: Conta letras de cada alfabeto e decide se o texto foi mesmo traduzido.  
Pai: `coverageGuarantor.js`, `lineReview.js`, `translationPipeline.js`, `runtimeLayer.js`, `cache.js`, `providerRotation.js`, `translator.js`, `reprocessIdentity.js`.  
Filhos: nenhum.  
Testes que o conferem: `rpgLanguageFiles.test.js`, `unityNamedPlaceholders.test.js`, `providerRotation.test.js`, `coverageTruth.test.js`, `identityReprocessCycle.test.js` e mais 5.

**`structuredJsonTranslation.js`** (pai e filho)  
Serve para: Grava traduções em arquivos JSON.  
Como funciona: Prepara todos antes de escrever qualquer um e recusa se o original mudou.  
Pai: `constructAdapter.js`, `gdevelopAdapter.js`.  
Filhos: `placeholderIntegrityValidator.js`, `translationQuality.js`.

**`textChunker.js`** (pai e filho)  
Serve para: Divide textos longos.  
Como funciona: Corta em parágrafos e frases sem quebrar códigos e depois junta.  
Pai: `translator.js`.  
Filhos: `codeProtector.js`.  
Testes que o conferem: `test_text_chunking_and_provider_resilience.test.js`, `textToGame.test.js`.

**`textClassifier.js`** (pai e filho)  
Serve para: Diz o que não deve ser traduzido.  
Como funciona: Marca caminho, endereço, código e identificador.  
Pai: `runtimeTextManager.js`, `genericAdapter.js`.  
Filhos: `displayTextClassifier.js`.  
Testes que o conferem: `unspacedUnicodeText.test.js`.

**`translationAccounting.js`** (filho)  
Serve para: Conta de textos que tem de fechar.  
Como funciona: Traduzidos, do cache, com falha e pendentes precisam somar o total.  
Pai: `translationPipeline.js`.  
Filhos: nenhum.  
Testes que o conferem: `completion_state.test.js`, `job_persistence_117k_realistic.test.js`, `translation_accounting.test.js`, `translation_accounting_realistic.test.js`, `unit_of_count_consistency.test.js`.

**`translationCertificate.js`** (filho)  
Serve para: Resultado final da tradução.  
Como funciona: Só diz "concluída" se os números e a conferência no disco permitirem.  
Pai: `translationPipeline.js`.  
Filhos: nenhum.  
Testes que o conferem: `applyVerification.test.js`, `pipelineOutcome.test.js`, `providerPauseResume.test.js`, `certificateCoherence.test.js`, `translationCertificate.test.js` e mais 1.

**`translationMemory.js`** (pai e filho)  
Serve para: Lembra traduções já feitas.  
Como funciona: Guarda em `data/translation_memory.sqlite`, separadas por jogo, engine e idioma.  
Pai: `gameService.js`, `selfTest.js`, `shutdownCoordinator.js`, `coverageGuarantor.js`, `runtimeTextManager.js`, `translationPipeline.js`, `rpgMakerAdapter.js`.  
Filhos: `translationQuality.js`.  
Testes que o conferem: `test_coverage_guarantor_and_cache_integrity.test.js`, `frontendPolicy.test.js`, `partialApplicationPolicy.test.js`, `recoveryEvidence.test.js`, `constructTransaction.test.js` e mais 17.

**`translationQuality.js`** (filho)  
Serve para: Conserta e reprova erros comuns dos tradutores.  
Como funciona: Devolve símbolos perdidos e detecta repetição e frase faltando.  
Pai: `lineReview.js`, `qaEngine.js`, `structuredJsonTranslation.js`, `translationMemory.js`, `translationPipeline.js`, `compiledLocalization.js`, `serializedLabels.js`, `godotAdapter.js`, `renpyInjector.js`, `cache.js`, `translator.js`.  
Filhos: nenhum.  
Testes que o conferem: `rpgmakerPluginSettingKeys.test.js`, `rotationQualityFallback.test.js`, `leadingMarkerQuality.test.js`, `missingSentenceQuality.test.js`, `textCheckRules.test.js` e mais 1.

**`universalTokenEngine.js`** (filho)  
Serve para: Protege variáveis de vários tipos de jogo.  
Como funciona: Mesmo princípio do `codeProtector.js`, com regras de cada engine.  
Pai: `selfTest.js`.  
Filhos: nenhum.  
Testes que o conferem: `placeholder_preservation.test.js`.

**`untranslatedDetector.js`** (filho)  
Serve para: Detecta texto provavelmente não traduzido.  
Como funciona: Usa alfabeto e palavras comuns e gera um resumo.  
Pai: `visualQAEngine.js`, `rpcHandlers.js`.  
Filhos: nenhum.

**`visualQAEngine.js`** (pai e filho)  
Serve para: Checagem visual automática.  
Como funciona: Procura tela preta, travamento, erro e texto cortado.  
Pai: `rpcHandlers.js`.  
Filhos: `untranslatedDetector.js`.

### `src/core/running`: jogo aberto

**`gameObservation.js`** (pai e filho)  
Serve para: Compara o que aparece no jogo com o esperado.  
Como funciona: Captura a janela, lê o texto e diz se está traduzido, igual ao original ou não visto.  
Pai: `compare-runtime-text.js`, `diagnose-untranslated-ui.js`, `observe-game.js`, `main.js`.  
Filhos: `captureGameWindow.ps1`, `imageTranslationService.js`, `cache.js`, `offlineDisabled.js`, `translator.js`.  
Testes que o conferem: `gameObservation.test.js`, `offlineDisabled.test.js`.

**`ownedProcess.js`** (pai e filho)  
Serve para: Nome antigo mantido por compatibilidade.  
Como funciona: Só repassa para `ownedProcessRegistry.js`.  
Pai: `gameService.js`.  
Filhos: `ownedProcessRegistry.js`.  
Testes que o conferem: `recoveryEvidence.test.js`, `backgroundJobLifecycle.test.js`.

**`ownedProcessRegistry.js`** (pai e filho)  
Serve para: Prova que um processo é do OpenTranslator.  
Como funciona: Guarda número, hora de início e caminho; na dúvida, não encerra.  
Pai: `gameMutationLock.js`, `shutdownCoordinator.js`, `ownedProcess.js`, `runtimeSessionManager.js`, `rpcHandlers.js`.  
Filhos: `stop-owned-process.ps1`.  
Testes que o conferem: `owned_process_security.test.js`, `runtimeAuditRegression.test.js`, `shutdownLifecycle.test.js`.

**`runtimeLogCollector.js`** (filho)  
Serve para: Junta os registros de um jogo aberto.  
Como funciona: Organiza as mensagens por sessão e tipo.  
Pai: `runtimeSessionManager.js`.  
Filhos: nenhum.

**`runtimePlugins.js`** (filho)  
Serve para: Diz quais plugins nossos estão no jogo.  
Como funciona: Compara com os modelos e marca como atual ou antigo.  
Pai: `main.js`.  
Filhos: nenhum.  
Testes que o conferem: `runtimePlugins.test.js`.

**`runtimeProbe.js`** (filho)  
Serve para: Examina um processo em execução.  
Como funciona: Lê módulos, janela e tipo e dá um grau de certeza.  
Pai: `rpcHandlers.js`.  
Filhos: nenhum.  
Testes que o conferem: `uiWiring.test.js`.

**`runtimeSessionManager.js`** (pai e filho)  
Serve para: Controla uma sessão de jogo aberto.  
Como funciona: Passa por estados definidos, do preparo à limpeza.  
Pai: `rpcHandlers.js`.  
Filhos: `ownedProcessRegistry.js`, `runtimeLogCollector.js`, `runtimeWatchdog.js`.

**`runtimeTextManager.js`** (pai e filho)  
Serve para: Textos captados com o jogo aberto.  
Como funciona: Classifica, traduz, guarda e evita traduzir em círculo.  
Pai: `cheatServer.js`, `rpcHandlers.js`.  
Filhos: `codeProtector.js`, `textClassifier.js`, `translationMemory.js`.

**`runtimeWatchdog.js`** (filho)  
Serve para: Vigia se o jogo travou.  
Como funciona: Espera sinais de vida e avisa quando eles param.  
Pai: `runtimeSessionManager.js`.  
Filhos: nenhum.

### `src/engines`: leitores de jogos

**`baseEngineHandler.js`** (filho)  
Serve para: Modelo antigo de leitor de jogo.  
Como funciona: Define extrair, injetar, trocar fonte e limpar; hoje o modelo principal é `baseEngineAdapter.js`.  
Pai: `rpgMakerRubyHandler.js`, `unrealHandler.js`.  
Filhos: nenhum.

**`rollbackResult.js`** (filho)  
Serve para: Relatório honesto ao desfazer.  
Como funciona: Só lista arquivos que o backup confirmou ter restaurado.  
Pai: `cocos2dxAdapter.js`, `cocosCreatorAdapter.js`, `constructAdapter.js`, `defoldAdapter.js`, `electronAdapter.js`, `gameMakerAdapter.js`, `gdevelopAdapter.js`, `genericAdapter.js`, `godotAdapter.js`, `renpyAdapter.js`, `rgssAdapter.js`, `rpgMakerAdapter.js`, `documentAdapter.js`, `unityAdapter.js`, `unrealAdapter.js`, `wolfAdapter.js`.  
Filhos: nenhum.  
Testes que o conferem: `engineAndRollback.test.js`.

### `src/engines/cocos`

**`cocos2dxAdapter.js`** (pai e filho)  
Serve para: Lê e grava jogos Cocos2d-x.  
Como funciona: Trata `plist`, `strings` e JSON, decodificando na leitura e codificando na gravação.  
Pai: `engineRegistry.js`.  
Filhos: `applyContract.js`, `backupManager.js`, `partialApply.js`, `baseEngineAdapter.js`, `codeProtector.js`, `pixelGameProject.js`, `pixelGameResources.js`, `rollbackResult.js`.  
Testes que o conferem: `adapterBackupGate.test.js`, `pipelineTransaction.test.js`, `adapterRuntimeContract.test.js`, `pixelGameProject.test.js`, `textReplacementSafety.test.js`.

**`cocosCreatorAdapter.js`** (pai e filho)  
Serve para: Lê e grava jogos Cocos Creator.  
Como funciona: Usa os arquivos de idioma do jogo e chama os módulos abaixo.  
Pai: `engineRegistry.js`.  
Filhos: `applyContract.js`, `backupManager.js`, `partialApply.js`, `baseEngineAdapter.js`, `codeProtector.js`, `compiledLocalization.js`, `serializedLabels.js`, `rollbackResult.js`.  
Testes que o conferem: `adapterBackupGate.test.js`, `pipelineTransaction.test.js`, `adapterReview.test.js`, `adapterRuntimeContract.test.js`, `cocosCompiledLocalization.test.js`.

**`compiledLocalization.js`** (pai e filho)  
Serve para: Textos de idioma dentro do código compilado do Cocos.  
Como funciona: Lê o JavaScript com o `acorn` e troca só os campos de idioma.  
Pai: `cocosCreatorAdapter.js`.  
Filhos: `acorn.cjs`, `placeholderIntegrityValidator.js`, `translationQuality.js`, `replaceFile.js`.  
Testes que o conferem: `cocosCompiledLocalization.test.js`.

**`pixelGameProject.js`** (pai e filho)  
Serve para: Textos do Pixel Game Maker.  
Como funciona: Abre o `project.json`, muda as tabelas de texto e grava no mesmo formato.  
Pai: `cocos2dxAdapter.js`, `pixelGameResources.js`.  
Filhos: `applyContract.js`, `qaEngine.js`.  
Testes que o conferem: `pixelGameProject.test.js`.

**`pixelGameResources.js`** (pai e filho)  
Serve para: Imagens do Pixel Game Maker.  
Como funciona: Lista, lê e troca imagens declaradas no projeto.  
Pai: `cocos2dxAdapter.js`.  
Filhos: `applyContract.js`, `pixelGameProject.js`.  
Testes que o conferem: `pixelGameProject.test.js`.

**`serializedLabels.js`** (pai e filho)  
Serve para: Rótulos de telas do Cocos Creator.  
Como funciona: Acha os componentes de texto nos arquivos de cena e regrava sem mexer nas referências.  
Pai: `cocosCreatorAdapter.js`.  
Filhos: `acorn.cjs`, `placeholderIntegrityValidator.js`, `translationQuality.js`, `replaceFile.js`.  
Testes que o conferem: `cocosSerializedLabels.test.js`.

### `src/engines/construct`

**`constructAdapter.js`** (pai e filho)  
Serve para: Lê e grava jogos Construct.  
Como funciona: Usa os arquivos de tradução que o jogo carrega.  
Pai: `engineRegistry.js`.  
Filhos: `applyContract.js`, `backupManager.js`, `partialApply.js`, `baseEngineAdapter.js`, `codeProtector.js`, `structuredJsonTranslation.js`, `rollbackResult.js`.  
Testes que o conferem: `pipelineTransaction.test.js`, `constructTransaction.test.js`, `structuredWebLocalization.test.js`, `uiTermsGlossary.test.js`.

### `src/engines/defold`

**`defoldAdapter.js`** (pai e filho)  
Serve para: Lê e grava jogos Defold.  
Como funciona: Usa tabelas de idioma em JSON e Lua.  
Pai: `engineRegistry.js`.  
Filhos: `applyContract.js`, `backupManager.js`, `partialApply.js`, `baseEngineAdapter.js`, `codeProtector.js`, `rollbackResult.js`.  
Testes que o conferem: `adapterBackupGate.test.js`, `pipelineTransaction.test.js`, `adapterReview.test.js`, `adapterRuntimeContract.test.js`.

### `src/engines/electron`

**`asarRepacker.js`** (filho)  
Serve para: Monta de novo o pacote `.asar`.  
Como funciona: Junta os arquivos e recalcula os códigos de integridade.  
Pai: `electronAdapter.js`.  
Filhos: nenhum.  
Testes que o conferem: `writeCrash.test.js`, `adapterReview.test.js`, `electronExtractNoWrite.test.js`, `electronWebBundle.test.js`, `scriptEngines.test.js`.

**`asarUtil.js`** (filho)  
Serve para: Lê o pacote `.asar`.  
Como funciona: Confere o cabeçalho, lista e extrai arquivos.  
Pai: `electronAdapter.js`, `tyranoFormat.js`.  
Filhos: nenhum.  
Testes que o conferem: `adapterReview.test.js`, `electronExtractNoWrite.test.js`, `electronWebBundle.test.js`, `scriptEngines.test.js`.

**`electronAdapter.js`** (pai e filho)  
Serve para: Lê e grava jogos Electron e web.  
Como funciona: Trabalha com a pasta aberta ou o `.asar`, com backup.  
Pai: `engineRegistry.js`.  
Filhos: `backupManager.js`, `partialApply.js`, `baseEngineAdapter.js`, `codeProtector.js`, `asarRepacker.js`, `asarUtil.js`, `webBundleStrings.js`, `overrideFolder.js`, `rollbackResult.js`.  
Testes que o conferem: `adapterBackupGate.test.js`, `adapterReview.test.js`, `electronExtractNoWrite.test.js`, `electronOverrideFolder.test.js`, `electronWebBundle.test.js`.

**`overrideFolder.js`** (pai e filho)  
Serve para: Jogos Electron que já trazem uma tradução em uma pasta solta.  
Como funciona: Acha a pasta que o jogo lê antes do `.asar`, compara com o pacote para saber o que é texto e grava só nela.  
Pai: `electronAdapter.js`.  
Filhos: `asarUtil.js`, `webBundleStrings.js`, `scriptDetector.js`.  
Testes que o conferem: `electronOverrideFolder.test.js`.

**`webBundleStrings.js`** (pai e filho)  
Serve para: Textos dentro do JavaScript empacotado.  
Como funciona: Lê o código com o `acorn`, escolhe só o que é exibido e regrava, por texto ou por lugar.  
Pai: `electronAdapter.js`, `overrideFolder.js`.  
Filhos: `acorn.cjs`.  
Testes que o conferem: `electronWebBundle.test.js`.

### `src/engines/flash`

**`abcFile.js`** (filho)  
Serve para: Código ActionScript 3 de jogos Flash.  
Como funciona: Lê a lista de textos, descobre onde o código usa cada um e regrava só a lista.  
Pai: `flashFormat.js`.  
Filhos: nenhum.  
Testes que o conferem: `flashFormat.test.js`.

**`flashFormat.js`** (pai e filho)  
Serve para: Lê e grava jogos em Adobe Flash.  
Como funciona: Traduz frases do código e dos campos de texto; o que o código compara ou usa como comando fica.  
Pai: `engineDetector.js`, `engineRegistry.js`.  
Filhos: `abcFile.js`, `fontLetters.js`, `swfFile.js`.  
Testes que o conferem: `flashFormat.test.js`.

**`fontLetters.js`** (filho)  
Serve para: Letras que faltam nas fontes embutidas do Flash.  
Como funciona: Acrescenta a letra acentuada com o desenho da letra sem acento, para ela não sumir na tela.  
Pai: `flashFormat.js`.  
Filhos: nenhum.  
Testes que o conferem: `flashFormat.test.js`.

**`swfFile.js`** (filho)  
Serve para: Abre e monta o filme Flash.  
Como funciona: Acha o `.swf` solto ou dentro do executável e troca só as partes alteradas.  
Pai: `flashFormat.js`.  
Filhos: nenhum.  
Testes que o conferem: `flashFormat.test.js`.

### `src/engines/gamemaker`

**`dataWinFormat.js`** (pai e filho)  
Serve para: Textos do `data.win`.  
Como funciona: Acrescenta a tradução no fim do arquivo e muda só o endereço do texto.  
Pai: `gameMakerAdapter.js`.  
Filhos: `displayTextClassifier.js`.

**`gameMakerAdapter.js`** (pai e filho)  
Serve para: Lê e grava jogos GameMaker.  
Como funciona: Usa arquivos de idioma externos e o `data.win`.  
Pai: `engineRegistry.js`.  
Filhos: `applyContract.js`, `backupManager.js`, `partialApply.js`, `baseEngineAdapter.js`, `codeProtector.js`, `dataWinFormat.js`, `rollbackResult.js`, `documentAdapter.js`.  
Testes que o conferem: `adapterBackupGate.test.js`, `partialWriteReport.test.js`, `pipelineTransaction.test.js`, `adapterRuntimeContract.test.js`, `packedContentDiagnostics.test.js` e mais 1.

### `src/engines/gdevelop`

**`gdevelopAdapter.js`** (pai e filho)  
Serve para: Lê e grava jogos GDevelop.  
Como funciona: Trata o projeto e os jogos exportados em JSON.  
Pai: `engineRegistry.js`.  
Filhos: `applyContract.js`, `backupManager.js`, `partialApply.js`, `baseEngineAdapter.js`, `codeProtector.js`, `structuredJsonTranslation.js`, `rollbackResult.js`.  
Testes que o conferem: `pipelineTransaction.test.js`, `compatibilityRepair.test.js`, `structuredWebLocalization.test.js`.

### `src/engines/generic`

**`genericAdapter.js`** (pai e filho)  
Serve para: Leitor para jogos desconhecidos.  
Como funciona: Procura arquivos comuns de texto e só aceita o que parece fala ou menu.  
Pai: `engineRegistry.js`.  
Filhos: `applyContract.js`, `backupManager.js`, `partialApply.js`, `baseEngineAdapter.js`, `codeProtector.js`, `nonGameDocuments.js`, `textClassifier.js`, `rollbackResult.js`.  
Testes que o conferem: `adapterBackupGate.test.js`, `applyContract.test.js`, `pipelineTransaction.test.js`, `adapterReview.test.js`, `adapterRuntimeContract.test.js` e mais 4.

### `src/engines/godot`

**`dialogicLine.js`** (filho)  
Serve para: Confere falas do plugin Dialogic.  
Como funciona: Garante que a tradução cabe em uma linha e mantém as marcas.  
Pai: `godotAdapter.js`.  
Filhos: nenhum.  
Testes que o conferem: `godotDialogicLines.test.js`.

**`embeddedPck.js`** (filho)  
Serve para: Acha o pacote do jogo Godot.  
Como funciona: Lê o arquivo `.pck` separado ou o que vem dentro do `.exe`.  
Pai: `engineDetector.js`, `godotAdapter.js`, `godotRuntimeLayer.js`, `src/engines/godot/installCheats.js`, `cheatPanel.js`.  
Filhos: nenhum.

**`godotAdapter.js`** (pai e filho)  
Serve para: Lê e grava jogos Godot 2, 3 e 4.  
Como funciona: Coordena o Python, os arquivos de idioma, os scripts e a camada dentro do jogo.  
Pai: `engineRegistry.js`.  
Filhos: `backupManager.js`, `partialApply.js`, `baseEngineAdapter.js`, `codeProtector.js`, `placeholderIntegrityValidator.js`, `translationQuality.js`, `dialogicLine.js`, `embeddedPck.js`, `godotLocalizationProvider.js`, `godotRuntimeLayer.js`, `godotScriptStrings.js`, `godot_bridge.py`, `src/engines/godot/installCheats.js`, `ot_cheats.gd`, `ot_runtime.gd`, `rollbackResult.js`, `pythonResolver.js`.  
Testes que o conferem: `adapterRuntimeContract.test.js`, `compatibilityRepair.test.js`, `godotDialogicLines.test.js`, `godotDialogueJson.test.js`, `godotRuntimeLayer.test.js` e mais 2.

**`godotInflate.js`** (filho)  
Serve para: Descompacta recursos do Godot.  
Como funciona: O Python chama este arquivo porque o Node sabe abrir esse formato.  
Pai: `godot_bridge.py`.  
Filhos: nenhum.  
Testes que o conferem: `godotVersions.test.js`.

**`godotLocalizationProvider.js`** (filho)  
Serve para: Lê e escreve CSV e PO do Godot.  
Como funciona: Mantém aspas e quebras de linha.  
Pai: `godotAdapter.js`.  
Filhos: nenhum.

**`godotRuntimeLayer.js`** (pai e filho)  
Serve para: Traduz com o jogo aberto, sem mexer no pacote.  
Como funciona: Instala um script nosso pelo `override.cfg` e guarda a tabela de traduções.  
Pai: `main.js`, `godotAdapter.js`.  
Filhos: `embeddedPck.js`, `ot_runtime.gd`, `ot_runtime2.gd`, `ot_runtime3.gd`, `replaceFile.js`.  
Testes que o conferem: `godotDialogueJson.test.js`, `godotRuntimeLayer.test.js`.

**`godotScriptStrings.js`** (filho)  
Serve para: Acha textos nos scripts do Godot.  
Como funciona: Só lê; os textos vão para a camada dentro do jogo.  
Pai: `godotAdapter.js`.  
Filhos: nenhum.  
Testes que o conferem: `godotDialogueJson.test.js`, `godotVersions.test.js`.

**`godot_binary_scene.py`** (filho)  
Serve para: Textos de cenas binárias do Godot.  
Como funciona: Lê e regrava os campos exibidos em `.scn` e `.res`.  
Pai: `godot_bridge.py`, `godot_text_scene.py`, `godot_translation.py`.  
Filhos: nenhum.  
Testes que o conferem: `godotPckHeader.test.py`.

**`godot_bridge.py`** (pai e filho)  
Serve para: Abre e grava o pacote `.pck`.  
Como funciona: Lê o índice, passa cada arquivo ao módulo certo e monta o pacote.  
Pai: `godotAdapter.js`.  
Filhos: `godotInflate.js`, `godot_binary_scene.py`, `godot_dialogue_json.py`, `godot_text_scene.py`, `godot_translation.py`.  
Testes que o conferem: `godotPckHeader.test.py`.

**`godot_dialogue_json.py`** (filho)  
Serve para: Diálogos em JSON próprio do jogo.  
Como funciona: Separa o que é fala do que é código.  
Pai: `godot_bridge.py`.  
Filhos: nenhum.

**`godot_text_scene.py`** (pai e filho)  
Serve para: Textos de cenas em formato de texto.  
Como funciona: Lê e regrava `.tscn` e `.tres`.  
Pai: `godot_bridge.py`.  
Filhos: `godot_binary_scene.py`.

**`godot_translation.py`** (pai e filho)  
Serve para: Idiomas já compilados do Godot.  
Como funciona: Lê e regrava `.translation` e `.po`.  
Pai: `godot_bridge.py`.  
Filhos: `godot_binary_scene.py`.

**`installCheats.js`** (pai e filho)  
Serve para: Põe o painel de trapaças no Godot 4.  
Como funciona: Acrescenta uma linha no `override.cfg`; tirar remove só essa linha e a pasta.  
Pai: `godotAdapter.js`, `cheatPanel.js`.  
Filhos: `embeddedPck.js`, `ot_cheats.gd`, `replaceFile.js`.  
Testes que o conferem: `godotCheats.test.js`, `godotRuntimeLayer.test.js`.

### `src/engines/godot/runtime`

**`ot_cheats.gd`** (filho)  
Serve para: O painel F8 dentro do jogo Godot 4.  
Como funciona: Mostra e trava valores dos gerenciadores do jogo, só na memória.  
Pai: `godotAdapter.js`, `src/engines/godot/installCheats.js`.  
Filhos: nenhum.  
Testes que o conferem: `godotCheats.test.js`.

**`ot_runtime.gd`** (filho)  
Serve para: Camada de tradução para Godot 4.  
Como funciona: Mostra as traduções e anota o que ainda falta.  
Pai: `godotAdapter.js`, `godotRuntimeLayer.js`.  
Filhos: nenhum.

**`ot_runtime2.gd`** (filho)  
Serve para: Camada de tradução para Godot 2.  
Como funciona: Faz o mesmo na linguagem antiga.  
Pai: `godotRuntimeLayer.js`.  
Filhos: nenhum.

**`ot_runtime3.gd`** (filho)  
Serve para: Camada de tradução para Godot 3.  
Como funciona: Faz o mesmo para a versão 3.  
Pai: `godotRuntimeLayer.js`.  
Filhos: nenhum.

### `src/engines/renpy`

**`engineCheck.js`** (filho)  
Serve para: Testa a tradução com o próprio Ren'Py do jogo.  
Como funciona: Lê os arquivos numa pasta temporária e aponta as linhas recusadas.  
Pai: `main.js`.  
Filhos: nenhum.  
Testes que o conferem: `renpyEngineCheck.test.js`.

**`renpyAdapter.js`** (pai e filho)  
Serve para: Lê e grava jogos Ren'Py.  
Como funciona: Coordena extração, tradução, gravação, validação e desfazer.  
Pai: `engineRegistry.js`, `rpcHandlers.js`.  
Filhos: `unpack_renpy_all.py`, `backupManager.js`, `baseEngineAdapter.js`, `codeProtector.js`, `renpyCommon.js`, `renpyExtractor.js`, `renpyInjector.js`, `renpyRuntime.js`, `renpyTranslator.js`, `renpyValidator.js`, `rollbackResult.js`.  
Testes que o conferem: `renpy_variable_healing.test.js`, `renpyEngineCheck.test.js`, `renpyVerifyTargetLocale.test.js`.

**`renpyAppDataResolver.js`** (pai e filho)  
Serve para: Acha a pasta de saves do Ren'Py.  
Como funciona: Procura no Windows, Linux e macOS pelo nome configurado no jogo.  
Pai: `rpcHandlers.js`.  
Filhos: `engineRoutingGuard.js`, `loggerManager.js`.  
Testes que o conferem: `engine_diagnostic_routing.test.js`, `engine_launch_routing.test.js`, `engine_routing_all_engines.test.js`, `runtimeAuditRegression.test.js`.

**`renpyCommon.js`** (filho)  
Serve para: Funções comuns do Ren'Py.  
Como funciona: Trata aspas, códigos, fonte e montagem dos arquivos de tradução.  
Pai: `gameEngine.js`, `renpyAdapter.js`, `renpyExtractor.js`, `renpyInjector.js`.  
Filhos: nenhum.  
Testes que o conferem: `renpy_variable_healing.test.js`, `heal_variables.test.js`, `renpyEngineCheck.test.js`, `renpyPercentEscaping.test.js`.

**`renpyExtractor.js`** (pai e filho)  
Serve para: Tira os textos dos scripts.  
Como funciona: Lê falas, escolhas e telas dos `.rpy`, abrindo `.rpyc` quando preciso.  
Pai: `renpyAdapter.js`.  
Filhos: `unpack_renpy_all.py`, `codeProtector.js`, `displayTextClassifier.js`, `renpyCommon.js`.  
Testes que o conferem: `extractor.test.js`, `displayTextClassification.test.js`.

**`renpyInjector.js`** (pai e filho)  
Serve para: Escreve a tradução do Ren'Py.  
Como funciona: Cria arquivos novos em `game/tl/pt_BR`, sem mudar os originais.  
Pai: `renpyAdapter.js`.  
Filhos: `partialApply.js`, `translationQuality.js`, `renpyCommon.js`.  
Testes que o conferem: `renpy_variable_healing.test.js`, `adapterRuntimeContract.test.js`, `injector.test.js`, `renpyInterfaceLabels.test.js`, `translationRepetition.test.js`.

**`renpyRuntime.js`** (filho)  
Serve para: Controla o jogo Ren'Py aberto.  
Como funciona: Põe um controlador temporário para mandar comandos e tirar fotos da tela.  
Pai: `renpyAdapter.js`.  
Filhos: nenhum.  
Testes que o conferem: `runtime.test.js`.

**`renpyTranslator.js`** (pai e filho)  
Serve para: Prepara falas do Ren'Py para traduzir.  
Como funciona: Protege variáveis e tags e devolve depois.  
Pai: `renpyAdapter.js`.  
Filhos: `codeProtector.js`.  
Testes que o conferem: `translator.test.js`.

**`renpyValidator.js`** (pai e filho)  
Serve para: Confere os arquivos gerados.  
Como funciona: Checa aspas, recuo, variáveis e tags.  
Pai: `renpyAdapter.js`.  
Filhos: `codeProtector.js`.  
Testes que o conferem: `renpy_variable_healing.test.js`, `validator.test.js`.

### `src/engines/rpgmaker`

**`extractor.js`** (pai e filho)  
Serve para: Extrai textos de RPG Maker e formatos parecidos.  
Como funciona: Percorre JSON, plugins, CSV e HTML e separa texto de código.  
Pai: `gameEngine.js`, `rpgMakerAdapter.js`, `rpcHandlers.js`.  
Filhos: `utils.js`.  
Testes que o conferem: `runtimeAuditRegression.test.js`.

**`gameKeys.js`** (pai e filho)  
Serve para: Acha textos que o jogo usa como chave.  
Como funciona: Se um script compara aquele texto, ele não pode mudar.  
Pai: `nativeTextData.js`, `pluginCorpusAudit.js`.  
Filhos: `pluginAnnotations.js`.  
Testes que o conferem: `pluginCorpusRules.test.js`.

**`installCheats.js`** (pai e filho)  
Serve para: Põe o painel de trapaças no MV/MZ.  
Como funciona: Copia o plugin e registra por último em `plugins.js`; é reversível.  
Pai: `rpgMakerAdapter.js`, `cheatPanel.js`.  
Filhos: `OpenTranslatorCheats.js`.  
Testes que o conferem: `rpgMakerCheats.test.js`.

**`installTextWrap.js`** (pai e filho)  
Serve para: Instala a quebra de linha automática.  
Como funciona: Copia o plugin `OpenTranslatorTextWrap.js` e registra.  
Pai: `rpgMakerAdapter.js`.  
Filhos: `OpenTranslatorTextWrap.js`.  
Testes que o conferem: `nativeMessageBlocks.test.js`, `rpgMakerCheats.test.js`.

**`languageFiles.js`** (pai e filho)  
Serve para: Jogos com arquivos de idioma próprios.  
Como funciona: Traduz o arquivo do idioma que o jogador escolhe.  
Pai: `leftovers.js`, `rpgMakerAdapter.js`.  
Filhos: `nativeTextData.js`, `pluginTextData.js`, `translationRegistry.js`, `replaceFile.js`.

**`nativeTextData.js`** (pai e filho)  
Serve para: Textos dos dados do MV/MZ.  
Como funciona: Lê mensagens, itens, comandos de evento e as frases dos arquivos próprios de plugins, e grava no mesmo lugar.  
Pai: `imageTranslationService.js`, `leftovers.js`, `languageFiles.js`, `rpgMakerAdapter.js`, `pluginCorpusAudit.js`.  
Filhos: `gameKeys.js`, `pluginAnnotations.js`, `pluginScriptText.js`, `pluginTextData.js`, `translationRegistry.js`, `replaceFile.js`.  
Testes que o conferem: `nativeMessageBlocks.test.js`, `rpgMakerAppliedSessions.test.js`, `rpgMakerCheats.test.js`, `rpgMakerTransaction.test.js`, `rpgmakerDisplayNames.test.js` e mais 7.

**`pageTitle.js`** (filho)  
Serve para: Título da janela enquanto o jogo carrega.  
Como funciona: Atualiza o `<title>` do `index.html` com o título traduzido.  
Pai: `rpgMakerAdapter.js`.  
Filhos: nenhum.  
Testes que o conferem: `rpgmakerPageTitle.test.js`.

**`pluginAnnotations.js`** (filho)  
Serve para: Entende as declarações dos plugins.  
Como funciona: Lê `@param` e `@type` para saber quais campos são texto.  
Pai: `leftovers.js`, `gameKeys.js`, `nativeTextData.js`, `pluginTextData.js`, `pluginCorpusAudit.js`.  
Filhos: nenhum.  
Testes que o conferem: `pluginCorpusRules.test.js`, `pluginParamDisplayRules.test.js`, `rpgmakerVariableScriptText.test.js`, `rpgmakerVisuStellaText.test.js`.

**`pluginScriptText.js`** (filho)  
Serve para: Textos escritos no código dos plugins.  
Como funciona: Acha os que o jogador vê e troca pela posição exata. Em jogos escritos em inglês, só entrega os rótulos do código e dos arquivos próprios de plugins à camada em tempo real, sem mexer neles.  
Pai: `nativeTextData.js`, `rpgMakerAdapter.js`.  
Filhos: nenhum.  
Testes que o conferem: `rpgmakerGameDataText.test.js`, `rpgmakerPluginScriptText.test.js`, `rpgmakerPluginSettingKeys.test.js`, `rpgmakerRuntimeLayer.test.js`.

**`pluginTextData.js`** (pai e filho)  
Serve para: Textos nos parâmetros dos plugins.  
Como funciona: Usa os esquemas conhecidos e regrava o `plugins.js`.  
Pai: `leftovers.js`, `languageFiles.js`, `nativeTextData.js`, `rpgMakerAdapter.js`, `pluginCorpusAudit.js`.  
Filhos: `pluginAnnotations.js`, `replaceFile.js`.  
Testes que o conferem: `pluginCorpusRules.test.js`, `pluginLabelsAndBatching.test.js`, `rpgmakerGameDataText.test.js`, `rpgmakerPluginSettingKeys.test.js`, `rpgmakerPluginText.test.js` e mais 1.

**`rgss3a_bridge.py`** (filho)  
Serve para: Abre e fecha pacotes `.rgss3a`.  
Como funciona: Lê e monta o pacote do RPG Maker VX Ace.  
Pai: `rpgMakerRubyHandler.js`.  
Filhos: nenhum.  
Testes que o conferem: `rubyMarshalCodec.test.py`.

**`rgssAdapter.js`** (pai e filho)  
Serve para: Lê e grava RPG Maker XP, VX e VX Ace.  
Como funciona: Chama as pontes em Python que entendem os dados do Ruby.  
Pai: `engineRegistry.js`.  
Filhos: `backupManager.js`, `baseEngineAdapter.js`, `codeProtector.js`, `placeholderIntegrityValidator.js`, `rollbackResult.js`, `rpgMakerRubyHandler.js`.

**`rpgMakerAdapter.js`** (pai e filho)  
Serve para: Lê e grava RPG Maker MV e MZ.  
Como funciona: Junta todos os módulos desta pasta e grava dentro da transação.  
Pai: `engineRegistry.js`.  
Filhos: `backupManager.js`, `partialApply.js`, `baseEngineAdapter.js`, `gameEngine.js`, `codeProtector.js`, `translationMemory.js`, `rollbackResult.js`, `extractor.js`, `src/engines/rpgmaker/installCheats.js`, `installTextWrap.js`, `languageFiles.js`, `nativeTextData.js`, `pageTitle.js`, `pluginScriptText.js`, `pluginTextData.js`, `rpgMakerRubyHandler.js`, `runtimeLayer.js`.  
Testes que o conferem: `pipelineTransaction.test.js`, `adapterRuntimeContract.test.js`, `compatibilityRepair.test.js`, `rpgLanguageFiles.test.js`, `rpgMakerAppliedSessions.test.js` e mais 8.

**`rpgMakerPluginsFile.js`** (filho)  
Serve para: Lê e escreve o `plugins.js`.  
Como funciona: Registra, tira e confere plugins sem estragar o arquivo.  
Pai: `rpcHandlers.js`.  
Filhos: nenhum.  
Testes que o conferem: `rpcHonesty.test.js`.

**`rpgMakerRubyHandler.js`** (pai e filho)  
Serve para: Caminho antigo para dados do Ruby.  
Como funciona: Chama a ponte Python para ler e gravar `.rxdata` e `.rvdata`.  
Pai: `rgssAdapter.js`, `rpgMakerAdapter.js`.  
Filhos: `marshal_bridge.py`, `baseEngineHandler.js`, `rgss3a_bridge.py`, `pythonResolver.js`.

**`runtimeLayer.js`** (pai e filho)  
Serve para: Texto que só nasce com o jogo aberto (MV/MZ).  
Como funciona: Instala um plugin nosso que anota e mostra traduções de uma tabela. Sem `js/plugins.js`, entra por uma linha no `index.html`.  
Pai: `rpgMakerAdapter.js`, `smokeTest.js`.  
Filhos: `OpenTranslatorRuntime.js`, `scriptDetector.js`, `uiTerms.js`.  
Testes que o conferem: `rpgmakerRuntimeLayer.test.js`.

**`smokeTest.js`** (pai e filho)  
Serve para: Comando `smoke`: abre o jogo e procura erros.  
Como funciona: Usa uma pasta temporária com perfil próprio do NW.js, passa pelos mapas e compara com o original.  
Pai: `main.js`.  
Filhos: `OpenTranslatorSmoke.js`, `inspection.js`, `runtimeLayer.js`.  
Testes que o conferem: `rpgmakerSmokeTest.test.js`.

**`translationRegistry.js`** (filho)  
Serve para: Jogos com registro próprio de traduções.  
Como funciona: Muda só o texto de um idioma e mantém as chaves de busca.  
Pai: `languageFiles.js`, `nativeTextData.js`.  
Filhos: nenhum.

### `src/engines/script`

**`choiceScriptFormat.js`** (pai e filho)  
Serve para: Lê e grava ChoiceScript.  
Como funciona: Traduz texto e opções das cenas; comandos e recuo ficam.  
Pai: `engineDetector.js`, `engineRegistry.js`.  
Filhos: `documentAdapter.js`.

**`documentAdapter.js`** (pai e filho)  
Serve para: Base para formatos lidos como lista de textos.  
Como funciona: Cuida de extrair, conferir, fazer backup, gravar e desfazer; o formato só lê e monta.  
Pai: `engineRegistry.js`, `gameMakerAdapter.js`, `choiceScriptFormat.js`, `kirikiriFormat.js`, `tyranoFormat.js`, `unrealAdapter.js`.  
Filhos: `applyContract.js`, `backupManager.js`, `baseEngineAdapter.js`, `codeProtector.js`, `placeholderIntegrityValidator.js`, `rollbackResult.js`.  
Testes que o conferem: `pipelineTransaction.test.js`.

**`jsonFormats.js`** (filho)  
Serve para: Lê e grava Visual Novel Maker e SRPG Studio.  
Como funciona: Diz quais campos do JSON são texto.  
Pai: `engineDetector.js`, `engineRegistry.js`.  
Filhos: nenhum.

**`kagText.js`** (filho)  
Serve para: Entende roteiros `.ks`.  
Como funciona: Separa fala, comando, rótulo e nome de quem fala.  
Pai: `kirikiriFormat.js`, `tyranoFormat.js`.  
Filhos: nenhum.

**`kirikiriFormat.js`** (pai e filho)  
Serve para: Lê e grava jogos Kirikiri.  
Como funciona: Lê os pacotes e grava a tradução num `patch.xp3` novo.  
Pai: `engineRegistry.js`.  
Filhos: `documentAdapter.js`, `kagText.js`, `xp3.js`.

**`tyranoFormat.js`** (pai e filho)  
Serve para: Lê e grava jogos TyranoScript.  
Como funciona: Trata os `.ks` soltos ou dentro do `.asar`.  
Pai: `engineDetector.js`, `engineRegistry.js`.  
Filhos: `asarUtil.js`, `documentAdapter.js`, `kagText.js`.

**`xp3.js`** (filho)  
Serve para: Abre e cria pacotes `.xp3`.  
Como funciona: Lê o índice e monta um pacote pequeno; recusa os protegidos.  
Pai: `kirikiriFormat.js`.  
Filhos: nenhum.  
Testes que o conferem: `writeCrash.test.js`, `scriptEngines.test.js`.

### `src/engines/unity`

**`ManagedTextFlow.cs`** (filho)  
Serve para: Segue o caminho de um texto no código.  
Como funciona: Só aceita textos que acabam num campo mostrado na tela.  
Pai: `cecil_bridge.ps1`, `unity_fields.py`.  
Filhos: nenhum.

**`cecil_bridge.ps1`** (pai e filho)  
Serve para: Textos no código dos jogos Unity Mono.  
Como funciona: Usa o Mono.Cecil para extrair e trocar textos exibidos na DLL do jogo.  
Pai: `unityAdapter.js`.  
Filhos: `Mono.Cecil.Rocks.dll`, `Mono.Cecil.dll`, `ManagedTextFlow.cs`.  
Testes que o conferem: `unityDisplayFields.test.js`, `unityManagedTextFlow.test.js`.

**`il2cppFormat.js`** (pai e filho)  
Serve para: Textos no código dos jogos Unity IL2CPP.  
Como funciona: Lê o `global-metadata.dat` e escreve o bloco novo no fim; recusa o criptografado.  
Pai: `unityAdapter.js`.  
Filhos: `displayTextClassifier.js`.  
Testes que o conferem: `packedFormats.test.js`.

**`installSpeed.js`** (pai e filho)  
Serve para: Andar mais rápido com Ctrl.  
Como funciona: Muda só a chamada de movimento e guarda a DLL original para voltar igual.  
Pai: `main.js`, `unityAdapter.js`, `cheatPanel.js`.  
Filhos: `speed_patch.ps1`.  
Testes que o conferem: `unityWalkingSpeed.test.js`.

**`speed_patch.ps1`** (pai e filho)  
Serve para: Faz a mudança da velocidade.  
Como funciona: Compila a peça em C# e prepara a DLL numa pasta de saída.  
Pai: `installSpeed.js`.  
Filhos: `Mono.Cecil.dll`, `OpenTranslatorSpeed.cs`.

**`unityAdapter.js`** (pai e filho)  
Serve para: Lê e grava jogos Unity.  
Como funciona: Escolhe entre recursos, interface, código e dicionário do AutoTranslator.  
Pai: `engineRegistry.js`.  
Filhos: `backupManager.js`, `partialApply.js`, `baseEngineAdapter.js`, `codeProtector.js`, `rollbackResult.js`, `cecil_bridge.ps1`, `il2cppFormat.js`, `installSpeed.js`, `unity_asset_bridge.py`, `pythonResolver.js`.  
Testes que o conferem: `adapterRuntimeContract.test.js`, `packedContentDiagnostics.test.js`, `packedFormats.test.js`, `unityAutoTranslatorVerify.test.js`.

**`unity_asset_bridge.py`** (pai e filho)  
Serve para: Abre e grava arquivos de recursos do Unity.  
Como funciona: Usa a biblioteca UnityPy e chama os módulos abaixo.  
Pai: `unityAdapter.js`.  
Filhos: `unity_bundle_text.py`, `unity_i2.py`, `unity_text_asset.py`, `unity_ui.py`, `unity_utage.py`.  
Testes que o conferem: `nonGameInputs.test.js`, `unityLocalizationEncoding.test.py`.

**`unity_bundle_text.py`** (filho)  
Serve para: Textos dentro de pacotes Unity.  
Como funciona: Lê e reconstrói os objetos e recalcula o código do catálogo.  
Pai: `unity_asset_bridge.py`.  
Filhos: nenhum.  
Testes que o conferem: `unityBundleText.test.py`.

**`unity_fields.py`** (pai e filho)  
Serve para: Decide quais campos o jogador vê.  
Como funciona: Usa o que o código mostra e os idiomas de cada campo.  
Pai: `unity_ui.py`.  
Filhos: `ManagedTextFlow.cs`.  
Testes que o conferem: `unityShownFields.test.py`.

**`unity_i2.py`** (pai e filho)  
Serve para: Tabelas do plugin I2 Localization.  
Como funciona: Lê a tabela, escolhe o idioma e regrava.  
Pai: `unity_asset_bridge.py`, `unity_utage.py`.  
Filhos: `unity_utage.py`.  
Testes que o conferem: `unityLocalizationEncoding.test.py`.

**`unity_text_asset.py`** (filho)  
Serve para: Edita arquivos de texto do Unity.  
Como funciona: Muda só os campos escolhidos e recusa se o original mudou.  
Pai: `unity_asset_bridge.py`.  
Filhos: nenhum.  
Testes que o conferem: `unityLocalizationEncoding.test.py`.

**`unity_ui.py`** (pai e filho)  
Serve para: Textos de botões e telas do Unity.  
Como funciona: Lê os componentes de texto e regrava.  
Pai: `unity_asset_bridge.py`.  
Filhos: `unity_fields.py`.

**`unity_utage.py`** (pai e filho)  
Serve para: Textos do plugin Utage.  
Como funciona: Lê as planilhas de cenário e a coluna do idioma.  
Pai: `unity_asset_bridge.py`, `unity_i2.py`.  
Filhos: `unity_i2.py`.  
Testes que o conferem: `unityLocalizationEncoding.test.py`.

### `src/engines/unreal`

**`pakFormat.js`** (pai e filho)  
Serve para: Idiomas dentro dos `.pak`.  
Como funciona: Lê o `.locres` e cria um pacote pequeno de tradução ao lado; o original não muda.  
Pai: `unrealAdapter.js`.  
Filhos: `unrealLocResProvider.js`.  
Testes que o conferem: `writeCrash.test.js`, `packedFormats.test.js`.

**`unrealAdapter.js`** (pai e filho)  
Serve para: Lê e grava jogos Unreal.  
Como funciona: Usa arquivos de idioma soltos ou os pacotes `.pak`.  
Pai: `engineRegistry.js`.  
Filhos: `applyContract.js`, `backupManager.js`, `partialApply.js`, `baseEngineAdapter.js`, `codeProtector.js`, `rollbackResult.js`, `documentAdapter.js`, `pakFormat.js`, `unrealHandler.js`, `unrealLocResProvider.js`.  
Testes que o conferem: `adapterBackupGate.test.js`, `partialWriteReport.test.js`, `pipelineTransaction.test.js`, `adapterRuntimeContract.test.js`, `runtimeCapabilityEvidence.test.js` e mais 2.

**`unrealHandler.js`** (pai e filho)  
Serve para: Caminho antigo do Unreal.  
Como funciona: Acha as pastas de pacotes pela estrutura e guarda funções ainda usadas.  
Pai: `unrealAdapter.js`.  
Filhos: `baseEngineHandler.js`.

**`unrealLocResProvider.js`** (filho)  
Serve para: Lê e escreve `.locres`.  
Como funciona: Entende as versões do formato e mantém os códigos de cada texto.  
Pai: `pakFormat.js`, `unrealAdapter.js`.  
Filhos: nenhum.  
Testes que o conferem: `partialWriteReport.test.js`, `writeCrash.test.js`, `packedFormats.test.js`, `unrealApplyHonesty.test.js`, `unrealLocResFormat.test.js`.

### `src/engines/wolf`

**`wolfAdapter.js`** (pai e filho)  
Serve para: Lê e grava jogos Wolf RPG.  
Como funciona: Chama o Python e abre pacotes com o UberWolf quando preciso.  
Pai: `engineRegistry.js`.  
Filhos: `UberWolfCli.exe`, `backupManager.js`, `baseEngineAdapter.js`, `codeProtector.js`, `rollbackResult.js`, `wolf_data_bridge.py`, `pythonResolver.js`.  
Testes que o conferem: `wolfRecoveryIntegrity.test.js`.

**`wolf_data_bridge.py`** (filho)  
Serve para: Textos dos dados do Wolf RPG.  
Como funciona: Acha textos pelo tamanho gravado antes deles e regrava.  
Pai: `wolfAdapter.js`.  
Filhos: nenhum.

### `src/mediaExtractor`: tirar imagens e sons dos jogos

**`BaseMediaExtractor.js`** (filho)  
Serve para: Modelo dos extratores de imagem e som.  
Como funciona: Copia arquivos sem sobrescrever e monta o relatório.  
Pai: `GenericMediaExtractor.js`, `RPGMakerMediaExtractor.js`, `RenPyMediaExtractor.js`, `UnityMediaExtractor.js`, `UnrealMediaExtractor.js`, `WolfRPGMediaExtractor.js`.  
Filhos: nenhum.

**`GenericMediaExtractor.js`** (pai e filho)  
Serve para: Mídia de jogos desconhecidos.  
Como funciona: Copia imagens e sons soltos.  
Pai: `src/mediaExtractor/index.js`.  
Filhos: `BaseMediaExtractor.js`.

**`RPGMakerMediaExtractor.js`** (pai e filho)  
Serve para: Mídia do RPG Maker.  
Como funciona: Lê a chave que o jogo guarda e salva cópias que dá para abrir.  
Pai: `src/mediaExtractor/index.js`.  
Filhos: `BaseMediaExtractor.js`.

**`RenPyMediaExtractor.js`** (pai e filho)  
Serve para: Mídia de jogos Ren'Py.  
Como funciona: Junta arquivos soltos e os dos pacotes.  
Pai: `src/mediaExtractor/index.js`.  
Filhos: `BaseMediaExtractor.js`, `extract_rpa_helper.py`.

**`UnityMediaExtractor.js`** (pai e filho)  
Serve para: Mídia do Unity.  
Como funciona: Prepara o Python e chama o ajudante.  
Pai: `src/mediaExtractor/index.js`.  
Filhos: `BaseMediaExtractor.js`, `extract_unity_helper.py`.

**`UnrealMediaExtractor.js`** (pai e filho)  
Serve para: Mídia do Unreal.  
Como funciona: Copia arquivos soltos e usa o `retoc` nos pacotes.  
Pai: `src/mediaExtractor/index.js`.  
Filhos: `retoc.exe`, `BaseMediaExtractor.js`.

**`WolfRPGMediaExtractor.js`** (pai e filho)  
Serve para: Mídia do Wolf RPG.  
Como funciona: Copia arquivos soltos e usa o UberWolf nos `.wolf`.  
Pai: `src/mediaExtractor/index.js`.  
Filhos: `UberWolfCli.exe`, `BaseMediaExtractor.js`.

**`extract_rpa_helper.py`** (pai e filho)  
Serve para: Tira mídia dos pacotes Ren'Py.  
Como funciona: Abre o `.rpa` com o `rpatool` e filtra por tipo.  
Pai: `RenPyMediaExtractor.js`.  
Filhos: `rpatool.py`.

**`extract_unity_helper.py`** (filho)  
Serve para: Tira mídia dos jogos Unity.  
Como funciona: Usa a UnityPy para salvar imagens e sons.  
Pai: `UnityMediaExtractor.js`.  
Filhos: nenhum.

**`index.js`** (pai e filho)  
Serve para: Escolhe o extrator certo.  
Como funciona: Detecta o tipo do jogo e chama a classe dele.  
Pai: `rpcHandlers.js`.  
Filhos: `engineDetector.js`, `GenericMediaExtractor.js`, `RPGMakerMediaExtractor.js`, `RenPyMediaExtractor.js`, `UnityMediaExtractor.js`, `UnrealMediaExtractor.js`, `WolfRPGMediaExtractor.js`.

### `src/security`: proteção do servidor

**`sessionGuard.js`** (filho)  
Serve para: Protege o servidor contra páginas da internet.  
Como funciona: Exige senha da sessão e confere a origem de cada pedido.  
Pai: `httpServer.js`.  
Filhos: nenhum.

**`staticAssetPolicy.js`** (pai e filho)  
Serve para: Decide quais arquivos o servidor pode entregar.  
Como funciona: Lista do que é permitido; programas e DLLs nunca saem.  
Pai: `httpServer.js`.  
Filhos: `OpenTranslator.png`.

### `src/services`: servidor e operações da tela

**`cache.js`** (pai e filho)  
Serve para: Guarda traduções, configurações e glossário.  
Como funciona: Banco `data/global_cache.db` e arquivos JSON gravados com segurança.  
Pai: `server.js`, `main.js`, `gameEngine.js`, `imageFolderTranslation.js`, `imageTranslationService.js`, `shutdownCoordinator.js`, `realProviderBenchmark.js`, `coverageGuarantor.js`, `gameObservation.js`, `translationPipeline.js`, `cheatServer.js`, `rpcHandlers.js`, `translator.js`.  
Filhos: `scriptDetector.js`, `translationQuality.js`, `offlineDisabled.js`, `utils.js`.  
Testes que o conferem: `frontendPolicy.test.js`, `partialApplicationPolicy.test.js`, `startupRecovery.test.js`, `constructTransaction.test.js`, `packedContentDiagnostics.test.js` e mais 23.

**`cheatPanel.js`** (pai e filho)  
Serve para: Instala, mostra e tira o painel de trapaças (F8).  
Como funciona: Escolhe o instalador do RPG Maker ou do Godot e recusa com o jogo aberto.  
Pai: `main.js`, `rpcHandlers.js`.  
Filhos: `embeddedPck.js`, `src/engines/godot/installCheats.js`, `src/engines/rpgmaker/installCheats.js`, `installSpeed.js`.  
Testes que o conferem: `unityWalkingSpeed.test.js`, `cheatPanelService.test.js`.

**`cheatServer.js`** (pai e filho)  
Serve para: Conversa com o jogo aberto.  
Como funciona: Recebe textos e estado do jogo na porta local e devolve traduções e comandos.  
Pai: `server.js`, `shutdownCoordinator.js`.  
Filhos: `shutdownCoordinator.js`, `runtimeTextManager.js`, `cache.js`, `translator.js`.  
Testes que o conferem: `auditContracts.test.js`, `shutdownLifecycle.test.js`, `cheatRoundTrip.test.js`, `cheatServerContract.test.js`, `hookLifecycle.test.js`.

**`httpServer.js`** (pai e filho)  
Serve para: Servidor da tela.  
Como funciona: Entrega os arquivos da `ui`, confere a segurança e repassa os pedidos.  
Pai: `OpenTranslatorLauncher.cs`, `server.js`, `shutdownCoordinator.js`.  
Filhos: `gameService.js`, `shutdownCoordinator.js`, `sessionGuard.js`, `staticAssetPolicy.js`, `rpcHandlers.js`, `favicon.ico`, `index.html`.  
Testes que o conferem: `frontendPolicy.test.js`, `http_rpc_security.test.js`, `auditContracts.test.js`, `shutdownHttp.test.js`, `shutdownLifecycle.test.js` e mais 1.

**`rpcHandlers.js`** (pai e filho)  
Serve para: Todas as operações que a tela pode pedir.  
Como funciona: Cada botão chama uma função daqui, que confere os dados e aciona o serviço certo.  
Pai: `OpenTranslatorLauncher.cs`, `httpServer.js`.  
Filhos: `engineCompatibility.json`, `UberWolfCli.exe`, `evb_unpack.py`, `rpatool.py`, `UltraBatchEndpoint.dll`, `inspection.js`, `stagingPolicy.js`, `capabilityEvidenceAggregator.js`, `engineCapabilityMatrix.js`, `engineDetector.js`, `engineRoutingGuard.js`, `engineRuntimeTriad.js`, `translationRuntimeRouter.js`, `gameEngine.js`, `gameService.js`, `imageTranslationService.js`, `screenCapture.js`, `jobSystem.js`, `shutdownCoordinator.js`, `globalCircuitBreaker.js`, `speedBenchmark.js`, `hierarchicalGlossary.js`, `untranslatedDetector.js`, `visualQAEngine.js`, `ownedProcessRegistry.js`, `runtimeProbe.js`, `runtimeSessionManager.js`, `runtimeTextManager.js`, `renpyAdapter.js`, `renpyAppDataResolver.js`, `extractor.js`, `rpgMakerPluginsFile.js`, `src/mediaExtractor/index.js`, `cache.js`, `cheatPanel.js`, `rpcResponse.js`, `translationSheet.js`, `updateCheck.js`, `translator.js`, `replaceFile.js`, `UltraTranslateOverlay.js`.  
Testes que o conferem: `rpcPartialRestore.test.js`, `startupRecovery.test.js`, `renpyArchiveTools.test.js`, `deleteGameCacheScope.test.js`, `endToEndFlows.test.js` e mais 6.

**`rpcResponse.js`** (filho)  
Serve para: Respostas honestas para a tela.  
Como funciona: Modelos de "deu certo", "não encontrado", "bloqueado" e "não existe ainda".  
Pai: `rpcHandlers.js`.  
Filhos: nenhum.  
Testes que o conferem: `runtimeAuditRegression.test.js`, `rpcHonesty.test.js`.

**`translationSheet.js`** (filho)  
Serve para: Grava e lê a planilha de traduções (.xlsx).  
Como funciona: Um .xlsx é um ZIP com XML dentro: grava três colunas de texto e lê o que o Excel e outros programas salvam; recusa arquivo com senha ou danificado.  
Pai: `rpcHandlers.js`.  
Filhos: nenhum.  
Testes que o conferem: `portablePackage.test.js`, `translationSheet.test.js`.

**`updateCheck.js`** (filho)  
Serve para: Avisa se há versão nova.  
Como funciona: Pergunta ao GitHub no máximo uma vez por dia; não baixa nada.  
Pai: `rpcHandlers.js`.  
Filhos: nenhum.  
Testes que o conferem: `updateCheck.test.js`.

### `src/translation`: tradutores

**`fixRules.js`** (filho)  
Serve para: Regras de correção criadas pelo usuário.  
Como funciona: Aplica trocas em todas as traduções antes de gravar.  
Pai: `translationPipeline.js`.  
Filhos: nenhum.  
Testes que o conferem: `nameGlossaryAndFixRules.test.js`.

**`glossaryTerms.js`** (filho)  
Serve para: Aplica o glossário.  
Como funciona: Troca cada termo inteiro, o maior primeiro, numa passada só.  
Pai: `translationPipeline.js`, `nameGlossary.js`, `translator.js`.  
Filhos: nenhum.  
Testes que o conferem: `textToGame.test.js`.

**`googleAdaptiveBatch.js`** (filho)  
Serve para: Ajusta o tamanho dos pedidos ao Google.  
Como funciona: Diminui quando o Google recusa e cresce devagar depois.  
Pai: `translator.js`.  
Filhos: nenhum.  
Testes que o conferem: `googleAdaptiveBatch.test.js`, `googleProviderFailureModes.test.js`.

**`googleBatchPlanner.js`** (filho)  
Serve para: Calcula quantos textos cabem num pedido.  
Como funciona: Soma o tamanho até o limite; sempre manda ao menos um.  
Pai: `translator.js`.  
Filhos: nenhum.  
Testes que o conferem: `pluginLabelsAndBatching.test.js`, `googleAdaptiveBatch.test.js`, `googleProviderFailureModes.test.js`.

**`nameBoxNames.js`** (filho)  
Serve para: Traduz o nome na caixa de fala.  
Como funciona: Acha `\n<Nome>`, traduz uma vez e usa em todas as falas.  
Pai: `translationPipeline.js`.  
Filhos: nenhum.  
Testes que o conferem: `nameBoxNames.test.js`.

**`nameGlossary.js`** (pai e filho)  
Serve para: Mantém nomes iguais no jogo todo.  
Como funciona: Traduz nomes primeiro e usa como glossário.  
Pai: `translationPipeline.js`.  
Filhos: `glossaryTerms.js`.  
Testes que o conferem: `nameGlossaryAndFixRules.test.js`.

**`offlineDisabled.js`** (filho)  
Serve para: Responde que a tradução offline foi removida.  
Como funciona: Converte a configuração antiga para Google e devolve um erro claro.  
Pai: `main.js`, `imageFolderTranslation.js`, `imageTranslationService.js`, `gameObservation.js`, `translationPipeline.js`, `cache.js`, `translator.js`.  
Filhos: nenhum.  
Testes que o conferem: `offlineDisabled.test.js`.

**`papagoBatchPlan.js`** (pai e filho)  
Serve para: Monta os lotes do Papago.  
Como funciona: Agrupa por idioma de origem quando a escrita não deixa dúvida.  
Pai: `providerRotation.js`, `translator.js`.  
Filhos: `codeProtector.js`.  
Testes que o conferem: `papagoBatchSplit.test.js`, `rotationQualityFallback.test.js`, `translationRepetition.test.js`.

**`protectedTextRetry.js`** (pai e filho)  
Serve para: Tenta de novo quando o tradutor apagou um código.  
Como funciona: Traduz só os pedaços entre os códigos e remonta a frase.  
Pai: `translationPipeline.js`.  
Filhos: `codeProtector.js`, `placeholderIntegrityValidator.js`, `qaEngine.js`.  
Testes que o conferem: `translationRepetition.test.js`.

**`providerRotation.js`** (pai e filho)  
Serve para: Reveza Google, Bing e Papago.  
Como funciona: Cada serviço pega textos da mesma fila; quem bloqueia sai por um tempo.  
Pai: `translator.js`.  
Filhos: `scriptDetector.js`, `papagoBatchPlan.js`.  
Testes que o conferem: `papagoBatchSplit.test.js`, `providerPauseResume.test.js`, `providerRotation.test.js`, `oneEchoSettles.test.js`.

**`translator.js`** (pai e filho)  
Serve para: Conversa com cada serviço de tradução.  
Como funciona: Prepara os textos, chama Google, Bing, Papago, DeepL ou IA, corrige e devolve.  
Pai: `imageFolderTranslation.js`, `imageTranslationService.js`, `coverageGuarantor.js`, `gameObservation.js`, `translationPipeline.js`, `cheatServer.js`, `rpcHandlers.js`.  
Filhos: `jobCancellation.js`, `logDeduplicator.js`, `globalCircuitBreaker.js`, `providerErrorClassifier.js`, `providerGateway.js`, `providerHttp.js`, `codeProtector.js`, `scriptDetector.js`, `textChunker.js`, `translationQuality.js`, `cache.js`, `glossaryTerms.js`, `googleAdaptiveBatch.js`, `googleBatchPlanner.js`, `offlineDisabled.js`, `papagoBatchPlan.js`, `providerRotation.js`.  
Testes que o conferem: `test_coverage_guarantor_and_cache_integrity.test.js`, `partialApplicationPolicy.test.js`, `nameBoxNames.test.js`, `rpgmakerNameBoxCodes.test.js`, `voicedMarkSend.test.js` e mais 24.

**`uiTerms.js`** (filho)  
Serve para: Palavras soltas de menu já traduzidas.  
Como funciona: Tabela pronta para termos como "Normal" e "Sim".  
Pai: `translationPipeline.js`, `runtimeLayer.js`, `rpgMakerAdapter.js`.  
Filhos: nenhum.  
Testes que o conferem: `uiTermsGlossary.test.js`.

### `src/translation/extraction`: revisão do que foi extraído

**`buildUniverse.js`** (filho)  
Serve para: Calcula quantos textos o jogo tem.  
Como funciona: Usa o que o leitor declara; se ele não souber, diz "desconhecido".  
Pai: `translationPipeline.js`.  
Filhos: nenhum.  
Testes que o conferem: `universeCount.test.js`.

**`reviewExtraction.js`** (filho)  
Serve para: Revisa a lista extraída.  
Como funciona: Tira código, endereços e documentação e anota o motivo.  
Pai: `translationPipeline.js`.  
Filhos: nenhum.  
Testes que o conferem: `pipelineLanguageSelection.test.js`.

### `src/utils`: funções de apoio

**`logger.js`** (pai e filho)  
Serve para: Nome antigo do registro de mensagens.  
Como funciona: Só repassa para `loggerManager.js`.  
Pai: `server.js`.  
Filhos: `loggerManager.js`.  
Testes que o conferem: `auditContracts.test.js`, `shutdownLifecycle.test.js`.

**`loggerManager.js`** (filho)  
Serve para: Escreve o log do programa.  
Como funciona: Põe hora, arquivo e linha e grava em `data/openT.log`.  
Pai: `server.js`, `renpyAppDataResolver.js`, `logger.js`, `utils.js`.  
Filhos: nenhum.  
Testes que o conferem: `auditContracts.test.js`, `loggerRepeats.test.js`.

**`pythonResolver.js`** (filho)  
Serve para: Acha o Python a usar.  
Como funciona: Prefere o que vem no programa e depois os instalados.  
Pai: `imageTranslationService.js`, `godotAdapter.js`, `rpgMakerRubyHandler.js`, `unityAdapter.js`, `wolfAdapter.js`, `cleanup_project.js`.  
Filhos: nenhum.  
Testes que o conferem: `renpyArchiveSafety.test.js`, `godotDialogicLines.test.js`, `nonGameInputs.test.js`, `visualLocalization.test.js`, `projectCleanup.test.js` e mais 1.

**`replaceFile.js`** (filho)  
Serve para: Grava um arquivo sem risco de ficar pela metade.  
Como funciona: Escreve ao lado e troca o nome no fim.  
Pai: `compiledLocalization.js`, `serializedLabels.js`, `godotRuntimeLayer.js`, `src/engines/godot/installCheats.js`, `languageFiles.js`, `nativeTextData.js`, `pluginTextData.js`, `rpcHandlers.js`.  
Filhos: nenhum.

**`utils.js`** (pai e filho)  
Serve para: Funções pequenas usadas em todo lugar.  
Como funciona: Acha a pasta de dados, lê valores e reconhece mídia e código.  
Pai: `gameEngine.js`, `extractor.js`, `cache.js`.  
Filhos: `syntax_rules.json`, `loggerManager.js`.  
Testes que o conferem: `auditContracts.test.js`.

## 3. Tela, iniciador e configuração

### `ui`: tela do aplicativo

**`UltraTranslateOverlay.js`** (filho)  
Serve para: Plugin antigo que traduz textos com o jogo aberto.  
Como funciona: É copiado para o jogo RPG Maker e lê uma tabela pronta.  
Pai: `rpcHandlers.js`.  
Filhos: nenhum.

**`app.js`** (pai e filho)  
Serve para: Partida da tela.  
Como funciona: Monta a página e liga cada parte de `ui/app/` na ordem certa.  
Pai: `OpenTranslatorLauncher.cs`, `index.html`.  
Filhos: `cheats.js`, `compatibility.js`, `core.js`, `games.js`, `jobs.js`, `library.js`, `logPanel.js`, `page.js`, `saves.js`, `settings.js`, `tools.js`.

**`favicon.ico`** (filho)  
Serve para: Ícone da janela e da aba.  
Como funciona: O servidor entrega ao navegador.  
Pai: `httpServer.js`.  
Filhos: nenhum.

**`i18n.js`** (filho)  
Serve para: Português e inglês da tela.  
Como funciona: Troca as frases em inglês pelas da lista em português.  
Pai: `index.html`.  
Filhos: nenhum.

**`imageTranslation.js`** (filho)  
Serve para: Aba Traduzir imagens.  
Como funciona: Mostra a lista, a prévia e a revisão.  
Pai: `index.html`.  
Filhos: nenhum.

**`index.html`** (pai e filho)  
Serve para: Página inicial do aplicativo.  
Como funciona: Carrega os estilos e os scripts.  
Pai: `httpServer.js`.  
Filhos: `OpenTranslator.png`, `app.js`, `i18n.js`, `imageTranslation.js`, `image-translation.css`, `xssGuard.js`.

**`xssGuard.js`** (filho)  
Serve para: Impede que um texto vire código na tela.  
Como funciona: Limpa tudo antes de mostrar.  
Pai: `index.html`.  
Filhos: nenhum.  
Testes que o conferem: `uiHealth.test.js`.

### `ui/app`: partes da tela, uma por assunto

**`cheats.js`** (pai e filho)  
Serve para: Aba Trapaças.  
Como funciona: Mostra e muda valores do jogo aberto e os atalhos de teclado.  
Pai: `app.js`.  
Filhos: `core.js`, `games.js`, `jobs.js`, `library.js`, `texts.js`.

**`compatibility.js`** (pai e filho)  
Serve para: Aba Compatibilidade.  
Como funciona: Mostra o que foi provado em cada tipo de jogo e mede a velocidade.  
Pai: `app.js`, `library.js`.  
Filhos: `core.js`, `texts.js`.

**`core.js`** (pai e filho)  
Serve para: Base que toda a tela usa.  
Como funciona: Fala com o servidor, guarda o estado, protege textos contra código e salva as configurações.  
Pai: `app.js`, `cheats.js`, `compatibility.js`, `editGame.js`, `games.js`, `jobs.js`, `library.js`, `logPanel.js`, `page.js`, `saves.js`, `settings.js`, `tools.js`.  
Filhos: `library.js`, `texts.js`.  
Testes que o conferem: `imageTranslationUi.py`, `mzRuntimeFixture.html`.

**`editGame.js`** (pai e filho)  
Serve para: Janela de um jogo.  
Como funciona: Traduzir, prévia, recuperação, detalhes e ferramentas do jogo.  
Pai: `library.js`, `settings.js`.  
Filhos: `core.js`, `games.js`, `jobs.js`, `library.js`, `logPanel.js`, `texts.js`.

**`games.js`** (pai e filho)  
Serve para: Jogos da biblioteca.  
Como funciona: Carrega, salva, remove, reconhece o tipo e abre o jogo.  
Pai: `app.js`, `cheats.js`, `editGame.js`, `library.js`, `settings.js`.  
Filhos: `core.js`, `library.js`, `logPanel.js`, `texts.js`.

**`jobs.js`** (pai e filho)  
Serve para: Fim das traduções.  
Como funciona: Avisa quando terminam, mostra os pendentes, abre a revisão de linhas e avisa de versão nova.  
Pai: `app.js`, `cheats.js`, `editGame.js`, `tools.js`.  
Filhos: `core.js`.

**`library.js`** (pai e filho)  
Serve para: Aba Jogos e janelas de aviso.  
Como funciona: Recebe o jogo arrastado, mostra a lista, faz perguntas e abre a escolha de arquivo.  
Pai: `app.js`, `cheats.js`, `core.js`, `editGame.js`, `games.js`, `saves.js`, `settings.js`, `tools.js`.  
Filhos: `compatibility.js`, `core.js`, `editGame.js`, `games.js`, `saves.js`, `texts.js`.

**`logPanel.js`** (pai e filho)  
Serve para: Aba Log.  
Como funciona: Busca as linhas novas enquanto a janela está visível.  
Pai: `app.js`, `editGame.js`, `games.js`.  
Filhos: `core.js`.

**`page.js`** (pai e filho)  
Serve para: Desenho da página.  
Como funciona: Escreve o menu e as abas no HTML.  
Pai: `app.js`.  
Filhos: `OpenTranslator.png`, `core.js`, `texts.js`, `base.css`, `layout.css`.

**`saves.js`** (pai e filho)  
Serve para: Aba Saves.  
Como funciona: Lista os saves, abre a pasta e apaga só depois de confirmar.  
Pai: `app.js`, `library.js`, `settings.js`.  
Filhos: `core.js`, `library.js`, `texts.js`, `tools.js`.

**`settings.js`** (pai e filho)  
Serve para: Aba Configurações e glossário.  
Como funciona: Salva cada campo quando ele muda.  
Pai: `app.js`.  
Filhos: `core.js`, `editGame.js`, `games.js`, `library.js`, `saves.js`, `texts.js`.

**`texts.js`** (filho)  
Serve para: Textos em inglês e listas de idiomas.  
Como funciona: Cada parte da tela pega daqui os nomes; o português fica em `ui/i18n.js`.  
Pai: `cheats.js`, `compatibility.js`, `core.js`, `editGame.js`, `games.js`, `library.js`, `page.js`, `saves.js`, `settings.js`, `tools.js`.  
Filhos: nenhum.  
Testes que o conferem: `godotPckHeader.test.py`.

**`tools.js`** (pai e filho)  
Serve para: Botões de ferramentas.  
Como funciona: Pacotes, planilha do Excel, autoteste, diagnóstico e limpeza do cache.  
Pai: `app.js`, `saves.js`.  
Filhos: `core.js`, `jobs.js`, `library.js`, `texts.js`.

### `ui/NotoSans/cjk`

**`NotoSansCJKsc-Regular.otf`** (filho)  
Serve para: Letra com japonês, chinês e coreano.  
Como funciona: Usada quando a letra comum não tem o símbolo.  
Pai: `base.css`.  
Filhos: nenhum.

### `ui/rawres`

**`notdef.ttf`** (filho)  
Serve para: Última letra reserva da tela.  
Como funciona: O `base.css` usa quando nenhuma outra letra tem o símbolo.  
Pai: `base.css`.  
Filhos: nenhum.

### `ui/styles`

**`base.css`** (pai e filho)  
Serve para: Cores, letras, botões e campos.  
Como funciona: O navegador aplica em todas as abas.  
Pai: `page.js`, `layout.css`.  
Filhos: `NotoSansCJKsc-Regular.otf`, `notdef.ttf`, `layout.css`.  
Testes que o conferem: `uiControlContracts.test.js`.

**`image-translation.css`** (filho)  
Serve para: Aparência da aba de imagens.  
Como funciona: Vale só para essa aba.  
Pai: `index.html`.  
Filhos: nenhum.

**`layout.css`** (pai e filho)  
Serve para: Posição de cada parte da tela.  
Como funciona: Define colunas, listas e janelas.  
Pai: `page.js`, `base.css`.  
Filhos: `base.css`.  
Testes que o conferem: `shutdownHttp.test.js`.

### `launcher`: código do opentranslator.exe

**`OpenTranslatorLauncher.cs`** (pai e filho)  
Serve para: Código-fonte do `OpenTranslator.exe`.  
Como funciona: Em C#: confere os arquivos, liga o Node, abre a janela, põe o ícone perto do relógio e desliga tudo na saída.  
Pai: `package_release.js`.  
Filhos: `OpenTranslator.exe`, `OpenTranslator.ico`, `server.js`, `httpServer.js`, `rpcHandlers.js`, `app.js`.  
Testes que o conferem: `uiControlContracts.test.js`.

### `config`: configuração igual para todos

**`automationCompatibilityEvidence.json`** (pai e filho)  
Serve para: Liga cada afirmação de compatibilidade ao teste que a prova.  
Como funciona: O script `update-compatibility.js` grava; um teste confere se as provas existem.  
Pai: `update-compatibility.js`, `ENGINE_SUPPORT_MATRIX.md`, `main.js`.  
Filhos: `compatibilityRepair.test.js`, `electronWebBundle.test.js`, `godotPckHeader.test.py`, `automationCli.test.js`.  
Testes que o conferem: `compatibilityEvidence.test.js`.

**`engineCompatibility.json`** (pai e filho)  
Serve para: Dados da aba Compatibilidade.  
Como funciona: O servidor lê e a tela mostra o que funciona e os limites de cada tipo de jogo.  
Pai: `GUIA-DETALHADO.md`, `ENGINE_SUPPORT_MATRIX.md`, `main.js`, `engineCapabilityMatrix.js`, `rpcHandlers.js`.  
Filhos: `adapterBackupGate.test.js`, `writeCrash.test.js`, `cocosCompiledLocalization.test.js`, `compatibilityRepair.test.js`, `constructTransaction.test.js`, `electronWebBundle.test.js`, `engineDetectionEvidence.test.js`, `executableCompatibility.test.js`, `godotVersions.test.js`, `nonGameInputs.test.js`, `packedFormats.test.js`, `pixelGameProject.test.js`, `renpyVerifyTargetLocale.test.js`, `rpgMakerTransaction.test.js`, `scriptEngines.test.js`, `structuredWebLocalization.test.js`, `wolfRecoveryIntegrity.test.js`.  
Testes que o conferem: `engineProof.test.js`, `docsMatchCode.test.js`, `packageExcludesUserKeys.test.js`, `englishStartup.test.js`, `uiLanguage.test.js`.

**`syntax_rules.json`** (filho)  
Serve para: Regras de código que não pode ser traduzido.  
Como funciona: Lista prefixos perigosos, pastas protegidas e chaves de interface; `src/utils/utils.js` lê.  
Pai: `utils.js`.  
Filhos: nenhum.

## 4. Ferramentas e modelos (`resources`, `tools`, `.github`)

### `resources`: ferramentas e modelos

**`OpenTranslator.ico`** (filho)  
Serve para: Ícone do programa.  
Como funciona: É colocado dentro do `OpenTranslator.exe`.  
Pai: `OpenTranslatorLauncher.cs`, `package_release.js`.  
Filhos: nenhum.  
Testes que o conferem: `uiControlContracts.test.js`.

**`OpenTranslator.png`** (filho)  
Serve para: Imagem do ícone: balão de fala com os botões de um controle.  
Como funciona: Aparece na tela do aplicativo.  
Pai: `staticAssetPolicy.js`, `page.js`, `index.html`.  
Filhos: nenhum.

**`UberWolfCli.exe`** (filho)  
Serve para: Programa de terceiros que abre pacotes do Wolf RPG.  
Como funciona: É chamado pela linha de comando.  
Pai: `baseEngineAdapter.js`, `wolfAdapter.js`, `WolfRPGMediaExtractor.js`, `rpcHandlers.js`.  
Filhos: nenhum.

**`captureGameWindow.ps1`** (filho)  
Serve para: Fotografa a janela do jogo.  
Como funciona: Confere se é o processo certo e usa o Windows.  
Pai: `gameObservation.js`.  
Filhos: nenhum.

**`rpgMakerObservationProbe.js`** (sozinho)  
Serve para: Observa textos numa cópia de teste do MV/MZ.  
Como funciona: Anota o que é desenhado; só para investigar defeitos.  
Pai: nenhum no programa; só os testes o usam.  
Filhos: nenhum.  
Testes que o conferem: `visualRpgUi.py`, `gameObservation.test.js`.

**`stop-owned-process.ps1`** (filho)  
Serve para: Encerra um processo nosso com segurança.  
Como funciona: Confere e encerra pelo mesmo objeto do Windows, sem trocar de alvo.  
Pai: `ownedProcessRegistry.js`, `package_release.js`.  
Filhos: nenhum.  
Testes que o conferem: `portablePackage.test.js`.

**`visual_check.py`** (filho)  
Serve para: Confere a imagem redesenhada.  
Como funciona: Procura resto de letra e sobreposição; devolve só contagens.  
Pai: `visual_pages.py`.  
Filhos: nenhum.

**`visual_geometry.py`** (filho)  
Serve para: Gira recortes sem perder qualidade.  
Como funciona: Funções usadas na leitura e no desenho.  
Pai: `visual_localization.py`, `visual_ocr.py`.  
Filhos: nenhum.  
Testes que o conferem: `visualLocalizationFixture.py`.

**`visual_localization.py`** (pai e filho)  
Serve para: Apaga o texto antigo e escreve o novo na imagem.  
Como funciona: Usa o G'MIC para refazer o fundo.  
Pai: `imageTranslationService.js`.  
Filhos: `visual_geometry.py`, `visual_title_card.py`.  
Testes que o conferem: `title_card_matrix.py`, `visualLocalizationFixture.py`.

**`visual_ocr.py`** (pai e filho)  
Serve para: Lê o texto das imagens.  
Como funciona: Usa o RapidOCR no próprio computador.  
Pai: `imageTranslationService.js`.  
Filhos: `visual_geometry.py`.

**`visual_pages.py`** (pai e filho)  
Serve para: Traduz páginas inteiras.  
Como funciona: Junta linhas em balões e redesenha com a tradução.  
Pai: `imageFolderTranslation.js`.  
Filhos: `visual_check.py`.

**`visual_title_card.py`** (filho)  
Serve para: Redesenha títulos de imagens.  
Como funciona: Usa as cores e a luz da própria arte.  
Pai: `visual_localization.py`.  
Filhos: nenhum.

### `resources/evb`

**`evb_unpack.py`** (filho)  
Serve para: Abre jogos empacotados com Enigma Virtual Box.  
Como funciona: Usa a biblioteca `evbunpack` para tirar os arquivos.  
Pai: `rpcHandlers.js`.  
Filhos: nenhum.

### `resources/javascript`

**`ACORN-LICENSE`** (sozinho)  
Serve para: Licença da biblioteca acorn.  
Como funciona: Texto obrigatório para distribuir.  
Pai: nenhum.  
Filhos: nenhum.

**`acorn-provenance.json`** (sozinho)  
Serve para: Origem da acorn.  
Como funciona: Guarda versão e código de conferência.  
Pai: nenhum.  
Filhos: nenhum.

**`acorn.cjs`** (filho)  
Serve para: Lê código JavaScript com precisão.  
Como funciona: Transforma o código em árvore, para trocar só os textos certos.  
Pai: `compiledLocalization.js`, `serializedLabels.js`, `webBundleStrings.js`, `repoLint.js`.  
Filhos: nenhum.  
Testes que o conferem: `electronWebBundle.test.js`, `uiWiring.test.js`.

### `resources/renpy`

**`LICENSE.txt`** (sozinho)  
Serve para: Licença das ferramentas de Ren'Py.  
Como funciona: Texto obrigatório para distribuir.  
Pai: nenhum.  
Filhos: nenhum.

**`safe_archive.py`** (filho)  
Serve para: Lê o índice dos `.rpa` com segurança.  
Como funciona: Aceita só dados simples, para um pacote malicioso não rodar código.  
Pai: `rpatool.py`, `unpack_renpy_all.py`.  
Filhos: nenhum.

**`unpack_renpy_all.py`** (pai e filho)  
Serve para: Abre pacotes e scripts de um jogo Ren'Py.  
Como funciona: Usa o `rpatool` e o `unrpyc` e gera os `.rpy`.  
Pai: `renpyAdapter.js`, `renpyExtractor.js`.  
Filhos: `safe_archive.py`.  
Testes que o conferem: `renpyArchiveSafety.test.py`.

### `resources/renpy/rpatool`

**`rpatool.py`** (pai e filho)  
Serve para: Abre e cria pacotes `.rpa`.  
Como funciona: Lê o índice, extrai ou monta o pacote.  
Pai: `extract_rpa_helper.py`, `rpcHandlers.js`.  
Filhos: `safe_archive.py`.  
Testes que o conferem: `renpyArchiveSafety.test.py`.

### `resources/rpgmaker`

**`marshal_bridge.py`** (pai e filho)  
Serve para: Ponte para os dados do RPG Maker antigo.  
Como funciona: Extrai e troca textos usando o módulo abaixo.  
Pai: `rpgMakerRubyHandler.js`.  
Filhos: `ruby_marshal_codec.py`.

**`ruby_marshal_codec.py`** (filho)  
Serve para: Entende o formato de dados do Ruby.  
Como funciona: Lê os limites de cada texto sem executar Ruby.  
Pai: `marshal_bridge.py`.  
Filhos: nenhum.  
Testes que o conferem: `rubyMarshalCodec.test.py`.

### `resources/templates`

**`OpenTranslatorCheats.js`** (filho)  
Serve para: Painel F8 do RPG Maker MV/MZ.  
Como funciona: Plugin copiado para o jogo.  
Pai: `src/engines/rpgmaker/installCheats.js`.  
Filhos: nenhum.  
Testes que o conferem: `rpgMakerCheats.test.js`, `runtimePlugins.test.js`.

**`OpenTranslatorRuntime.js`** (filho)  
Serve para: Mostra traduções de textos criados durante o jogo.  
Como funciona: Plugin que lê `opentranslator/runtime.json`.  
Pai: `runtimeLayer.js`.  
Filhos: nenhum.  
Testes que o conferem: `rpgmakerRuntimeLayer.test.js`.

**`OpenTranslatorSmoke.js`** (filho)  
Serve para: Percorre o jogo atrás de erros.  
Como funciona: Só entra na cópia temporária do comando `smoke`.  
Pai: `smokeTest.js`.  
Filhos: nenhum.  
Testes que o conferem: `rpgmakerSmokeTest.test.js`.

**`OpenTranslatorTextWrap.js`** (filho)  
Serve para: Quebra as falas na largura da janela.  
Como funciona: Mede cada palavra e pula linha.  
Pai: `installTextWrap.js`.  
Filhos: nenhum.  
Testes que o conferem: `nativeMessageBlocks.test.js`, `rpgmakerDisplayNames.test.js`, `runtimePlugins.test.js`, `textWrapMvFlush.test.js`.

### `resources/unity`

**`Mono.Cecil.Rocks.dll`** (filho)  
Serve para: Complemento da Mono.Cecil.  
Como funciona: Funções extras para editar métodos.  
Pai: `cecil_bridge.ps1`.  
Filhos: nenhum.

**`Mono.Cecil.dll`** (filho)  
Serve para: Biblioteca que lê e altera DLLs .NET.  
Como funciona: Usada pelo `cecil_bridge.ps1` e pelo `speed_patch.ps1`.  
Pai: `cecil_bridge.ps1`, `speed_patch.ps1`.  
Filhos: nenhum.

**`OpenTranslatorSpeed.cs`** (filho)  
Serve para: Peça da velocidade com Ctrl.  
Como funciona: É compilada e colocada no jogo Unity Mono.  
Pai: `speed_patch.ps1`.  
Filhos: nenhum.

### `resources/unity/xunity_plugin`

**`UltraBatchEndpoint.cs`** (filho)  
Serve para: Código-fonte do plugin para o XUnity AutoTranslator.  
Como funciona: Manda grupos de textos ao servidor local.  
Pai: `UltraBatchEndpoint.csproj`.  
Filhos: nenhum.

**`UltraBatchEndpoint.csproj`** (pai)  
Serve para: Receita para compilar o plugin.  
Como funciona: O compilador do .NET lê.  
Pai: nenhum.  
Filhos: `UltraBatchEndpoint.cs`, `UltraBatchEndpoint.dll`.

**`UltraBatchEndpoint.dll`** (filho)  
Serve para: O plugin já compilado.  
Como funciona: É copiado para jogos Unity que usam o AutoTranslator.  
Pai: `UltraBatchEndpoint.csproj`, `rpcHandlers.js`.  
Filhos: nenhum.

### `resources/unreal`

**`oo2core_9_win64.dll`** (filho)  
Serve para: Descompactador usado pelo `retoc`.  
Como funciona: O `retoc.exe` carrega sozinho; nenhum código nosso cita.  
Pai: `retoc.exe`.  
Filhos: nenhum.

**`retoc.exe`** (pai e filho)  
Serve para: Programa de terceiros que lê pacotes novos do Unreal.  
Como funciona: É chamado pela linha de comando.  
Pai: `UnrealMediaExtractor.js`.  
Filhos: `oo2core_9_win64.dll`.

### `tools`: manutenção

**`package_release.js`** (pai e filho)  
Serve para: Monta o pacote portátil.  
Como funciona: Copia o necessário, compila o iniciador, confere e gera a lista de códigos.  
Pai: `release.yml`, `package.json`.  
Filhos: `OpenTranslator.exe`, `OpenTranslatorLauncher.cs`, `opentranslator.cmd`, `OpenTranslator.ico`, `stop-owned-process.ps1`.  
Testes que o conferem: `packageExcludesUserKeys.test.js`, `portablePackage.test.js`, `uiControlContracts.test.js`.

**`pluginCorpusAudit.js`** (pai)  
Serve para: Mede as regras sobre muitos plugins de RPG Maker.  
Como funciona: Lê pastas de plugins e mostra como cada campo foi entendido; uso manual.  
Pai: nenhum.  
Filhos: `gameKeys.js`, `nativeTextData.js`, `pluginAnnotations.js`, `pluginTextData.js`.

**`repoLint.js`** (pai e filho)  
Serve para: Procura erros de escrita no código.  
Como funciona: Confere a sintaxe de todos os `.js` e as regras do projeto.  
Pai: `package.json`.  
Filhos: `OpenTranslator.exe`, `opentranslator.cmd`, `acorn.cjs`, `skills-lock.json`, `successAudit.js`.

**`reprocessIdentity.js`** (pai)  
Serve para: Acha linhas de Ren'Py que ficaram iguais ao original.  
Como funciona: Lê as traduções gravadas e lista as pendentes; uso manual.  
Pai: nenhum.  
Filhos: `scriptDetector.js`.

**`successAudit.js`** (filho)  
Serve para: Procura "sucesso" declarado sem prova.  
Como funciona: Lê o código e aponta trechos suspeitos.  
Pai: `package.json`, `repoLint.js`.  
Filhos: nenhum.  
Testes que o conferem: `successInvariant.test.js`.

**`test_coverage.js`** (filho)  
Serve para: Mede se um validador está todo testado.  
Como funciona: Roda dois testes e exige 100% dele.  
Pai: `package.json`.  
Filhos: nenhum.

### `tools/clean-windows`

**`inside.ps1`** (pai e filho)  
Serve para: Teste que roda dentro do Windows limpo.  
Como funciona: Abre o pacote e grava o resultado.  
Pai: `run.ps1`.  
Filhos: `OpenTranslator.exe`, `probe.js`.

**`probe.js`** (filho)  
Serve para: Traduz e desfaz um jogo inventado.  
Como funciona: Usa o programa empacotado, sem internet.  
Pai: `release.yml`, `inside.ps1`.  
Filhos: nenhum.  
Testes que o conferem: `visualRpgUi.py`.

**`run.ps1`** (pai)  
Serve para: Abre o Windows Sandbox e testa o pacote.  
Como funciona: Prepara a pasta e chama o `inside.ps1`.  
Pai: nenhum.  
Filhos: `inside.ps1`.

### `tools/maintenance`

**`cleanup_project.js`** (pai)  
Serve para: Atalho da limpeza do projeto.  
Como funciona: Só chama o arquivo Python abaixo.  
Pai: nenhum.  
Filhos: `pythonResolver.js`, `project_cleanup.py`.

**`project_cleanup.py`** (pai e filho)  
Serve para: Arquiva sobras do projeto.  
Como funciona: Move alvos definidos e confere os códigos; nunca pega dados do usuário.  
Pai: `cleanup_project.js`.  
Filhos: `skills-lock.json`.  
Testes que o conferem: `projectCleanup.test.js`.

### `.github/workflows`: tarefas que o github roda sozinho

**`release.yml`** (pai)  
Serve para: Monta o pacote portátil no GitHub.  
Como funciona: Instala, testa, gera o ZIP e testa o programa num Windows novo com um jogo inventado.  
Pai: nenhum.  
Filhos: `OpenTranslator.exe`, `package.json`, `probe.js`, `package_release.js`.

**`verify.yml`** (pai)  
Serve para: Testa cada envio ao GitHub.  
Como funciona: Roda `npm run verify` num Windows do GitHub e marca o PR como aprovado ou não.  
Pai: nenhum.  
Filhos: `package.json`.

## 5. Testes

Cada teste roda num processo separado, com dados temporários e jogos inventados. O pai de todos é o `tests/index.js`. Em "Filhos" está o arquivo do programa que o teste confere.

### `tests`: testes

**`fastClock.js`** (filho)  
Serve para: Faz o relógio correr mais rápido num teste.  
Como funciona: Acelera esperas e datas juntas, só em testes com serviço falso.  
Pai: `googleAdaptiveBatch.test.js`, `googleProviderFailureModes.test.js`.  
Filhos: nenhum.

**`formatFixture.js`** (pai e filho)  
Serve para: Peças comuns dos testes de formato.  
Como funciona: Leva um jogo inventado pelo caminho completo: detectar, traduzir, gravar e desfazer.  
Pai: `writeCrash.test.js`, `flashFormat.test.js`, `packedFormats.test.js`, `scriptEngines.test.js`.  
Filhos: `engineDetector.js`, `engineRegistry.js`, `translationPipeline.js`.

**`index.js`** (pai e filho)  
Serve para: Programa que roda todos os testes.  
Como funciona: Tem a lista de testes, abre cada um separado e falha se algum falhar ou faltar.  
Pai: `package.json`, `applyPathContainment.test.js`, `auditContracts.test.js`, `runnerRegistry.test.js`, `runnerStateIsolation.test.js`.  
Filhos: os 232 arquivos de teste e apoio.

**`screenSource.js`** (filho)  
Serve para: Código da tela para os testes.  
Como funciona: Junta `ui/app.js` e `ui/app/` em um texto só.  
Pai: `xss_ui.test.js`, `nonGameInputs.test.js`, `jobFinishMessage.test.js`, `pipelineOutcome.test.js`, `englishStartup.test.js`, `uiControlContracts.test.js`, `uiFrontendDefaults.test.js`, `uiHealth.test.js`, `uiLanguage.test.js`, `uiWiring.test.js`.  
Filhos: nenhum.

**`stateBootstrap.js`** (filho)  
Serve para: Protege seus dados durante os testes.  
Como funciona: Cria uma pasta de dados temporária antes de cada teste.  
Pai: `tests/index.js`.  
Filhos: nenhum.

### `tests/fixtures/godot`

**`versions.json`** (filho)  
Serve para: Pequenos arquivos de várias versões do Godot.  
Como funciona: Guardados em texto; o teste das versões monta os jogos com eles.  
Pai: `godotVersions.test.js`.  
Filhos: nenhum.

### `tests/fixtures/runtime-fixture`

**`fixture.js`** (sozinho)  
Serve para: Programa de mentira para testar "jogo aberto".  
Como funciona: Fica rodando e escreve mensagens até ser encerrado.  
Pai: nenhum.  
Filhos: nenhum.

### `tests/manual`

**`imageQueueUi.py`** (sozinho)  
Serve para: Teste manual da fila de imagens.  
Como funciona: Usa a tela de verdade para pausar e continuar.  
Pai: nenhum.  
Filhos: nenhum.

**`imageTranslationUi.py`** (pai)  
Serve para: Teste manual da aba de imagens.  
Como funciona: Abre a tela num servidor separado e percorre as etapas.  
Pai: nenhum.  
Filhos: `core.js`.

**`makeVisualOcrFixtures.py`** (sozinho)  
Serve para: Cria imagens inventadas com texto.  
Como funciona: Gera sempre as mesmas imagens e as respostas certas.  
Pai: nenhum.  
Filhos: nenhum.

**`mzRuntimeFixture.html`** (pai e filho)  
Serve para: Página de um jogo MZ inventado.  
Como funciona: Usada pelo arquivo `.js` de mesmo nome.  
Pai: `mzRuntimeFixture.js`.  
Filhos: `core.js`.

**`mzRuntimeFixture.js`** (pai)  
Serve para: Teste manual com jogo MZ inventado.  
Como funciona: Monta o jogo, traduz pela linha de comando e abre.  
Pai: nenhum.  
Filhos: `main.js`, `mzRuntimeFixture.html`.

**`title_card_matrix.py`** (pai)  
Serve para: Teste manual de títulos em imagem.  
Como funciona: Desenha várias combinações e compara.  
Pai: nenhum.  
Filhos: `visual_localization.py`.

**`visualLocalizationFixture.py`** (pai e filho)  
Serve para: Imagens inventadas para troca de texto.  
Como funciona: Cria a imagem, traduz e confere o resultado.  
Pai: `visualLocalization.test.js`.  
Filhos: `visual_geometry.py`, `visual_localization.py`.

**`visualMatrixUi.py`** (sozinho)  
Serve para: Compara leitura automática e revisão humana.  
Como funciona: Mede o acerto do texto e da posição.  
Pai: nenhum.  
Filhos: nenhum.

**`visualOrientationUi.py`** (sozinho)  
Serve para: Teste manual de texto girado.  
Como funciona: Passa recortes girados pela tela.  
Pai: nenhum.  
Filhos: nenhum.

**`visualRpgUi.py`** (pai)  
Serve para: Teste manual de imagem de RPG Maker.  
Como funciona: Revisa três versões e aplica uma pela tela.  
Pai: nenhum.  
Filhos: `rpgMakerObservationProbe.js`, `probe.js`.

### `tests/regression`

**`adaptive_concurrency.test.js`** (pai e filho)  
Serve para: Quantidade de pedidos diminui no erro e volta depois.  
Pai: `tests/index.js`.  
Filhos: `adaptiveConcurrency.js`.

**`circuit_breaker_100_workers.test.js`** (pai e filho)  
Serve para: Cem pedidos ao mesmo tempo respeitam a mesma pausa.  
Pai: `tests/index.js`.  
Filhos: `globalCircuitBreaker.js`.

**`completion_state.test.js`** (pai e filho)  
Serve para: Um trabalho passa pelos estados certos até terminar.  
Pai: `tests/index.js`.  
Filhos: `translationAccounting.js`.

**`engine_detection.test.js`** (pai e filho)  
Serve para: Cada tipo de jogo é reconhecido em pastas inventadas.  
Pai: `tests/index.js`.  
Filhos: `engineDetector.js`.

**`engine_diagnostic_routing.test.js`** (pai e filho)  
Serve para: O diagnóstico usado é o do tipo de jogo detectado.  
Pai: `tests/index.js`.  
Filhos: `engineRoutingGuard.js`, `renpyAppDataResolver.js`.

**`engine_launch_routing.test.js`** (pai e filho)  
Serve para: Cada tipo de jogo é aberto do jeito certo.  
Pai: `tests/index.js`.  
Filhos: `engineRoutingGuard.js`, `renpyAppDataResolver.js`.

**`engine_routing_all_engines.test.js`** (pai e filho)  
Serve para: Todo tipo de jogo tem um leitor.  
Pai: `tests/index.js`.  
Filhos: `engineRoutingGuard.js`, `renpyAppDataResolver.js`.

**`job_persistence_117k_realistic.test.js`** (pai e filho)  
Serve para: Um trabalho enorme é salvo e lido sem perda.  
Pai: `tests/index.js`.  
Filhos: `jobPersistence.js`, `translationAccounting.js`.

**`log_deduplication.test.js`** (pai e filho)  
Serve para: Avisos repetidos viram um resumo.  
Pai: `tests/index.js`.  
Filhos: `logDeduplicator.js`.

**`placeholder_preservation.test.js`** (pai e filho)  
Serve para: Variáveis sobrevivem ao proteger e devolver.  
Pai: `tests/index.js`.  
Filhos: `universalTokenEngine.js`.

**`plugin_rollback.test.js`** (pai e filho)  
Serve para: Um plugin alterado volta ao original.  
Pai: `tests/index.js`.  
Filhos: `pluginSafePatcher.js`.

**`plugin_safe_patch.test.js`** (pai e filho)  
Serve para: A troca em plugins muda só o texto e recusa casos perigosos.  
Pai: `tests/index.js`.  
Filhos: `pluginSafePatcher.js`.

**`plugin_string_extraction.test.js`** (pai e filho)  
Serve para: Textos de plugins são encontrados.  
Pai: `tests/index.js`.  
Filhos: `pluginSafePatcher.js`.

**`plugin_syntax_validation.test.js`** (pai e filho)  
Serve para: O plugin continua válido depois da troca.  
Pai: `tests/index.js`.  
Filhos: `pluginSafePatcher.js`.

**`provider_bypass_prevention.test.js`** (pai e filho)  
Serve para: Nenhuma chamada foge da porta única dos serviços.  
Pai: `tests/index.js`.  
Filhos: `globalCircuitBreaker.js`, `providerGateway.js`.

**`provider_circuit_half_open.test.js`** (pai e filho)  
Serve para: Depois da pausa sai só um pedido de teste.  
Pai: `tests/index.js`.  
Filhos: `globalCircuitBreaker.js`.

**`provider_error_classifier.test.js`** (pai e filho)  
Serve para: Cada erro de serviço recebe o nome certo.  
Pai: `tests/index.js`.  
Filhos: `providerErrorClassifier.js`.

**`provider_failover.test.js`** (pai e filho)  
Serve para: Se um serviço falha, outro assume.  
Pai: `tests/index.js`.  
Filhos: `translationQueue.js`.

**`provider_failover_strict.test.js`** (pai e filho)  
Serve para: A troca de serviço respeita as regras rígidas.  
Pai: `tests/index.js`.  
Filhos: `globalCircuitBreaker.js`, `providerGateway.js`.

**`provider_health.test.js`** (pai e filho)  
Serve para: O painel de saúde dos serviços mostra dados coerentes.  
Pai: `tests/index.js`.  
Filhos: `globalCircuitBreaker.js`.

**`provider_rate_limit_storm.test.js`** (pai e filho)  
Serve para: Muitos bloqueios juntos não viram uma enxurrada de pedidos.  
Pai: `tests/index.js`.  
Filhos: `globalCircuitBreaker.js`.

**`provider_resume.test.js`** (pai e filho)  
Serve para: O serviço volta a ser usado depois da pausa.  
Pai: `tests/index.js`.  
Filhos: `jobPersistence.js`.

**`rate_limit.test.js`** (pai e filho)  
Serve para: O ritmo dos pedidos é respeitado.  
Pai: `tests/index.js`.  
Filhos: `providerRateLimiter.js`.

**`renpy_variable_healing.test.js`** (pai e filho)  
Serve para: Variáveis do Ren'Py estragadas são consertadas ao gravar.  
Pai: `tests/index.js`.  
Filhos: `renpyAdapter.js`, `renpyCommon.js`, `renpyInjector.js`, `renpyValidator.js`.

**`test_coverage_guarantor_and_cache_integrity.test.js`** (pai e filho)  
Serve para: A segunda passagem acha o que faltou e o cache fica íntegro.  
Pai: `tests/index.js`.  
Filhos: `coverageGuarantor.js`, `translationMemory.js`, `translator.js`.

**`test_text_chunking_and_provider_resilience.test.js`** (pai e filho)  
Serve para: Textos longos são divididos e juntados sem perda.  
Pai: `tests/index.js`.  
Filhos: `globalCircuitBreaker.js`, `providerErrorClassifier.js`, `textChunker.js`.

**`translation_accounting.test.js`** (pai e filho)  
Serve para: A conta dos textos fecha.  
Pai: `tests/index.js`.  
Filhos: `translationAccounting.js`.

**`translation_accounting_realistic.test.js`** (pai e filho)  
Serve para: A conta fecha também num trabalho grande inventado.  
Pai: `tests/index.js`.  
Filhos: `translationAccounting.js`.

**`translation_resume.test.js`** (pai e filho)  
Serve para: A tradução continua de onde parou.  
Pai: `tests/index.js`.  
Filhos: `jobPersistence.js`.

**`translation_speed.test.js`** (pai e filho)  
Serve para: Os números de velocidade são calculados certo.  
Pai: `tests/index.js`.  
Filhos: `translationQueue.js`.

**`unit_of_count_consistency.test.js`** (pai e filho)  
Serve para: Todos os relatórios contam da mesma forma.  
Pai: `tests/index.js`.  
Filhos: `translationAccounting.js`.

**`unity_code_protector.test.js`** (pai e filho)  
Serve para: Tags do Unity são protegidas.  
Pai: `tests/index.js`.  
Filhos: `codeProtector.js`.

### `tests/security`

**`frontendPolicy.test.js`** (pai e filho)  
Serve para: A tela tem as proteções do navegador ligadas.  
Pai: `tests/index.js`.  
Filhos: `translationMemory.js`, `cache.js`, `httpServer.js`.

**`http_rpc_security.test.js`** (pai e filho)  
Serve para: O servidor recusa pedidos de fora ou sem senha da sessão.  
Pai: `tests/index.js`.  
Filhos: `httpServer.js`.

**`owned_process_security.test.js`** (pai e filho)  
Serve para: O programa só encerra processos que são dele.  
Pai: `tests/index.js`.  
Filhos: `ownedProcessRegistry.js`.

**`renpyArchiveSafety.test.js`** (pai e filho)  
Serve para: Chama o teste em Python de mesmo nome e confere quantos rodaram.  
Pai: `tests/index.js`.  
Filhos: `pythonResolver.js`, `renpyArchiveSafety.test.py`.

**`renpyArchiveSafety.test.py`** (pai e filho)  
Serve para: Pacotes Ren'Py maliciosos não rodam código nem gravam fora da pasta.  
Pai: `tests/index.js`, `renpyArchiveSafety.test.js`.  
Filhos: `rpatool.py`, `unpack_renpy_all.py`.

**`xss_ui.test.js`** (pai e filho)  
Serve para: Texto de jogo ou serviço não vira código na tela.  
Pai: `tests/index.js`.  
Filhos: `screenSource.js`.

### `tests/unit/backup`: testes de gravação e backup

**`adapterBackupGate.test.js`** (pai e filho)  
Serve para: Se o backup falha, nada é gravado; só a sessão certa é desfeita.  
Pai: `engineCompatibility.json`, `tests/index.js`.  
Filhos: `cocos2dxAdapter.js`, `cocosCreatorAdapter.js`, `defoldAdapter.js`, `electronAdapter.js`, `gameMakerAdapter.js`, `genericAdapter.js`, `unrealAdapter.js`.

**`applyContainmentAlias.test.js`** (pai e filho)  
Serve para: A pasta de backup por atalho é aceita, mas não a que foge do jogo.  
Pai: `tests/index.js`.  
Filhos: `applyContract.js`.

**`applyContract.test.js`** (pai e filho)  
Serve para: O leitor declara os arquivos e os códigos de cada um.  
Pai: `tests/index.js`.  
Filhos: `applyContract.js`, `applyTransaction.js`, `genericAdapter.js`.

**`applyPathContainment.test.js`** (pai e filho)  
Serve para: Nenhum caminho sai da pasta do jogo.  
Pai: `tests/index.js`.  
Filhos: `applyContract.js`, `tests/index.js`.

**`applyTransaction.test.js`** (pai e filho)  
Serve para: Gravação com backup, conferência e confirmação.  
Pai: `tests/index.js`.  
Filhos: `applyTransaction.js`, `transactionJournal.js`, `gameService.js`.

**`applyVerification.test.js`** (pai e filho)  
Serve para: A tradução é relida do disco depois de gravada.  
Pai: `tests/index.js`.  
Filhos: `applyVerifier.js`, `translationCertificate.js`, `translationPipeline.js`.

**`backupRefusals.test.js`** (pai e filho)  
Serve para: Backup estragado ou de outro jogo é recusado.  
Pai: `tests/index.js`.  
Filhos: `backupManager.js`.

**`backupSessionIntegrity.test.js`** (pai e filho)  
Serve para: Restauração real e detecção de cópia corrompida.  
Pai: `tests/index.js`.  
Filhos: `backupManager.js`.

**`backupSessionOrder.test.js`** (pai e filho)  
Serve para: A sessão mais nova é escolhida certo; a dúvida é mostrada.  
Pai: `tests/index.js`.  
Filhos: `backupManager.js`.

**`crashRecoveryRefusals.test.js`** (pai e filho)  
Serve para: A recuperação não usa cópia estragada nem apaga a única cópia.  
Pai: `tests/index.js`.  
Filhos: `applyTransaction.js`.

**`engineAndRollback.test.js`** (pai e filho)  
Serve para: Jogo desconhecido não é adivinhado e a lista restaurada é real.  
Pai: `tests/index.js`.  
Filhos: `engineDetector.js`, `gameEngine.js`, `rollbackResult.js`.

**`gameMutationLockRecovery.test.js`** (pai e filho)  
Serve para: A trava do jogo resiste a queda e a número de processo repetido.  
Pai: `tests/index.js`.  
Filhos: `gameMutationLock.js`.

**`legacyGameRestore.test.js`** (pai e filho)  
Serve para: O formato antigo de backup restaura certo.  
Pai: `tests/index.js`.  
Filhos: `legacyGameRestore.js`.

**`partialApplicationPolicy.test.js`** (pai e filho)  
Serve para: Só o modo parcial deixa textos sem traduzir.  
Pai: `tests/index.js`.  
Filhos: `engineRegistry.js`, `translationMemory.js`, `translationPipeline.js`, `cache.js`, `translator.js`.

**`partialWriteReport.test.js`** (pai e filho)  
Serve para: Falha no segundo arquivo é relatada e desfeita.  
Pai: `tests/index.js`.  
Filhos: `translationPipeline.js`, `gameMakerAdapter.js`, `unrealAdapter.js`, `unrealLocResProvider.js`.

**`pipelineTransaction.test.js`** (pai e filho)  
Serve para: O programa usa mesmo a gravação "tudo ou nada".  
Pai: `tests/index.js`.  
Filhos: `applyTransaction.js`, `translationPipeline.js`, `cocos2dxAdapter.js`, `cocosCreatorAdapter.js`, `constructAdapter.js`, `defoldAdapter.js`, `gameMakerAdapter.js`, `gdevelopAdapter.js`, `genericAdapter.js`, `rpgMakerAdapter.js`, `documentAdapter.js`, `unrealAdapter.js`.

**`recoveryEvidence.test.js`** (pai e filho)  
Serve para: Recuperação que falhou não é chamada de limpa.  
Pai: `tests/index.js`.  
Filhos: `backupManager.js`, `gameMutationLock.js`, `transactionJournal.js`, `engineDetector.js`, `engineRegistry.js`, `strategyPlanner.js`, `gameService.js`, `diagnosticBundle.js`, `jobSystem.js`, `selfTest.js`, `translationMemory.js`, `ownedProcess.js`, `translationPipeline.js`.

**`restorePreviousTranslations.test.js`** (pai e filho)  
Serve para: Traduzir de novo parte do jogo original.  
Pai: `tests/index.js`.  
Filhos: `backupManager.js`, `gameService.js`.

**`rpcPartialRestore.test.js`** (pai e filho)  
Serve para: Restauração incompleta mostra o que faltou.  
Pai: `tests/index.js`.  
Filhos: `backupManager.js`, `gameService.js`, `rpcHandlers.js`.

**`saveBackup.test.js`** (pai e filho)  
Serve para: Os saves são copiados antes e só as últimas cópias ficam.  
Pai: `tests/index.js`.  
Filhos: `saveBackup.js`.

**`stagingAuditSafety.test.js`** (pai e filho)  
Serve para: Áreas de teste perigosas são recusadas.  
Pai: `tests/index.js`.  
Filhos: `stagingPolicy.js`.

**`startupRecovery.test.js`** (pai e filho)  
Serve para: Gravação cortada é desfeita ao abrir o programa.  
Pai: `tests/index.js`.  
Filhos: `applyTransaction.js`, `gameMutationLock.js`, `transactionJournal.js`, `gameService.js`, `cache.js`, `rpcHandlers.js`.

**`txBackupRecovery.test.js`** (pai e filho)  
Serve para: Um processo novo recupera a gravação interrompida.  
Pai: `tests/index.js`.  
Filhos: `applyTransaction.js`, `backupManager.js`, `transactionJournal.js`.

**`verificationReceipt.test.js`** (pai e filho)  
Serve para: O recibo confere cada texto sem guardar o texto.  
Pai: `tests/index.js`.  
Filhos: `verificationReceipt.js`.

**`writeCrash.test.js`** (pai e filho)  
Serve para: Queda em cada arquivo gravado: tudo volta igual.  
Pai: `engineCompatibility.json`, `ENGINE_SUPPORT_MATRIX.md`, `tests/index.js`.  
Filhos: `main.js`, `applyTransaction.js`, `engineDetector.js`, `engineRegistry.js`, `translationPipeline.js`, `asarRepacker.js`, `xp3.js`, `pakFormat.js`, `unrealLocResProvider.js`, `formatFixture.js`.

### `tests/unit/engines`: testes dos leitores de jogos

**`adapterReview.test.js`** (pai e filho)  
Serve para: Casos difíceis de Electron, Defold e Cocos.  
Pai: `tests/index.js`.  
Filhos: `cocosCreatorAdapter.js`, `defoldAdapter.js`, `asarRepacker.js`, `asarUtil.js`, `electronAdapter.js`, `genericAdapter.js`.

**`adapterRuntimeContract.test.js`** (pai e filho)  
Serve para: A extração de cinco leitores funciona de verdade.  
Pai: `tests/index.js`.  
Filhos: `cocos2dxAdapter.js`, `cocosCreatorAdapter.js`, `defoldAdapter.js`, `gameMakerAdapter.js`, `genericAdapter.js`, `godotAdapter.js`, `renpyInjector.js`, `rpgMakerAdapter.js`, `unityAdapter.js`, `unrealAdapter.js`.

**`cocosCompiledLocalization.test.js`** (pai e filho)  
Serve para: Idiomas compilados do Cocos.  
Pai: `engineCompatibility.json`, `tests/index.js`.  
Filhos: `main.js`, `cocosCreatorAdapter.js`, `compiledLocalization.js`.

**`cocosSerializedLabels.test.js`** (pai e filho)  
Serve para: Rótulos de telas do Cocos Creator.  
Pai: `tests/index.js`.  
Filhos: `serializedLabels.js`.

**`compatibilityEvidence.test.js`** (pai e filho)  
Serve para: Toda afirmação de compatibilidade tem um teste aprovado.  
Pai: `tests/index.js`.  
Filhos: `automationCompatibilityEvidence.json`.

**`compatibilityRepair.test.js`** (pai e filho)  
Serve para: Consertos em RPG Maker, Godot e GDevelop.  
Pai: `automationCompatibilityEvidence.json`, `engineCompatibility.json`, `tests/index.js`.  
Filhos: `applyVerifier.js`, `engineDetector.js`, `gdevelopAdapter.js`, `godotAdapter.js`, `rpgMakerAdapter.js`.

**`constructTransaction.test.js`** (pai e filho)  
Serve para: Construct com vários arquivos e volta ao original.  
Pai: `engineCompatibility.json`, `tests/index.js`.  
Filhos: `applyTransaction.js`, `transactionJournal.js`, `translationMemory.js`, `translationPipeline.js`, `constructAdapter.js`, `cache.js`.

**`electronExtractNoWrite.test.js`** (pai e filho)  
Serve para: Extrair de Electron não escreve no jogo.  
Pai: `tests/index.js`.  
Filhos: `translationPipeline.js`, `asarRepacker.js`, `asarUtil.js`, `electronAdapter.js`.

**`electronOverrideFolder.test.js`** (pai e filho)  
Serve para: Tradução que vem em uma pasta lida antes do `.asar`.  
Pai: `index.js`.  
Filhos: `applyVerifier.js`, `asarRepacker.js`, `electronAdapter.js`.

**`electronWebBundle.test.js`** (pai e filho)  
Serve para: Textos em JavaScript empacotado.  
Pai: `automationCompatibilityEvidence.json`, `engineCompatibility.json`, `tests/index.js`.  
Filhos: `acorn.cjs`, `main.js`, `applyVerifier.js`, `asarRepacker.js`, `asarUtil.js`, `electronAdapter.js`, `webBundleStrings.js`.

**`engineDetectionEvidence.test.js`** (pai e filho)  
Serve para: Sinais fracos não bastam para dizer o tipo do jogo.  
Pai: `engineCompatibility.json`, `tests/index.js`.  
Filhos: `engineDetector.js`.

**`engineProof.test.js`** (pai e filho)  
Serve para: O registro do que foi provado cobre todos os leitores.  
Pai: `tests/index.js`.  
Filhos: `engineCompatibility.json`, `engineRegistry.js`.

**`executableCompatibility.test.js`** (pai e filho)  
Serve para: Executável de 32, 64 bits e ARM.  
Pai: `engineCompatibility.json`, `tests/index.js`.  
Filhos: `engineDetector.js`, `executableInfo.js`.

**`godotCheats.test.js`** (pai e filho)  
Serve para: Painel F8 no Godot 4: instalar e tirar sem deixar rastro.  
Pai: `tests/index.js`.  
Filhos: `src/engines/godot/installCheats.js`, `ot_cheats.gd`.

**`godotDialogicLines.test.js`** (pai e filho)  
Serve para: Falas do Dialogic.  
Pai: `tests/index.js`.  
Filhos: `applyVerifier.js`, `translationPipeline.js`, `dialogicLine.js`, `godotAdapter.js`, `pythonResolver.js`.

**`godotDialogueJson.test.js`** (pai e filho)  
Serve para: Diálogos em JSON do Godot 4.  
Pai: `tests/index.js`.  
Filhos: `godotAdapter.js`, `godotRuntimeLayer.js`, `godotScriptStrings.js`.

**`godotPckHeader.test.py`** (pai e filho)  
Serve para: Cabeçalho do pacote Godot, com recusa dos inválidos.  
Pai: `automationCompatibilityEvidence.json`, `tests/index.js`.  
Filhos: `godot_binary_scene.py`, `godot_bridge.py`, `texts.js`.

**`godotRuntimeLayer.test.js`** (pai e filho)  
Serve para: Camada de tradução do Godot com o jogo aberto.  
Pai: `tests/index.js`.  
Filhos: `godotAdapter.js`, `godotRuntimeLayer.js`, `src/engines/godot/installCheats.js`.

**`godotVersions.test.js`** (pai e filho)  
Serve para: Godot 2, 3 e 4 com arquivos das próprias versões.  
Pai: `engineCompatibility.json`, `tests/index.js`.  
Filhos: `godotAdapter.js`, `godotInflate.js`, `godotScriptStrings.js`, `versions.json`.

**`nameBoxNames.test.js`** (pai e filho)  
Serve para: Nome da caixa de fala igual em todas as falas.  
Pai: `tests/index.js`.  
Filhos: `engineDetector.js`, `codeProtector.js`, `translationPipeline.js`, `nameBoxNames.js`, `translator.js`.

**`nativeMessageBlocks.test.js`** (pai e filho)  
Serve para: Mensagens inteiras do MV/MZ e quebra de linha.  
Pai: `tests/index.js`.  
Filhos: `OpenTranslatorTextWrap.js`, `qaEngine.js`, `installTextWrap.js`, `nativeTextData.js`.

**`nonGameInputs.test.js`** (pai e filho)  
Serve para: Leia-me, registros e pasta vazia não passam por texto de jogo.  
Pai: `engineCompatibility.json`, `tests/index.js`.  
Filhos: `engineDetector.js`, `nonGameDocuments.js`, `translationPipeline.js`, `genericAdapter.js`, `unity_asset_bridge.py`, `pythonResolver.js`, `screenSource.js`.

**`packedContentDiagnostics.test.js`** (pai e filho)  
Serve para: Pacote que não dá para ler é dito como não confirmado.  
Pai: `tests/index.js`.  
Filhos: `engineDetector.js`, `translationMemory.js`, `translationPipeline.js`, `gameMakerAdapter.js`, `godotAdapter.js`, `unityAdapter.js`, `cache.js`.

**`flashFormat.test.js`** (pai e filho)  
Serve para: Adobe Flash: frases mudam, comandos ficam, letras que faltam na fonte e restauração.  
Pai: `engineCompatibility.json`, `tests/index.js`.  
Filhos: `abcFile.js`, `fontLetters.js`, `swfFile.js`, `formatFixture.js`.

**`packedFormats.test.js`** (pai e filho)  
Serve para: `data.win`, IL2CPP e `.pak`: ida, volta e recusas; uma linha ruim não derruba o jogo inteiro.  
Pai: `engineCompatibility.json`, `tests/index.js`.  
Filhos: `il2cppFormat.js`, `unityAdapter.js`, `pakFormat.js`, `unrealLocResProvider.js`, `formatFixture.js`.

**`pixelGameProject.test.js`** (pai e filho)  
Serve para: Textos do Pixel Game Maker.  
Pai: `engineCompatibility.json`, `tests/index.js`.  
Filhos: `engineDetector.js`, `cocos2dxAdapter.js`, `pixelGameProject.js`, `pixelGameResources.js`.

**`pluginCorpusRules.test.js`** (pai e filho)  
Serve para: Regras tiradas de 1.800 plugins públicos.  
Pai: `tests/index.js`.  
Filhos: `gameKeys.js`, `pluginAnnotations.js`, `pluginTextData.js`.

**`pluginLabelsAndBatching.test.js`** (pai e filho)  
Serve para: Rótulos de plugins e lotes com acentos.  
Pai: `tests/index.js`.  
Filhos: `pluginTextData.js`, `googleBatchPlanner.js`.

**`pluginParamDisplayRules.test.js`** (pai e filho)  
Serve para: Quais parâmetros de plugin são texto.  
Pai: `tests/index.js`.  
Filhos: `pluginAnnotations.js`.

**`renpyArchiveTools.test.js`** (pai e filho)  
Serve para: Botões de empacotar, extrair e descompilar Ren'Py.  
Pai: `tests/index.js`.  
Filhos: `rpcHandlers.js`.

**`renpyEngineCheck.test.js`** (pai e filho)  
Serve para: O próprio Ren'Py confere a tradução.  
Pai: `tests/index.js`.  
Filhos: `engineCheck.js`, `renpyAdapter.js`, `renpyCommon.js`.

**`renpyInterfaceLabels.test.js`** (pai e filho)  
Serve para: Rótulos de menu do Ren'Py sem repetição da máquina.  
Pai: `tests/index.js`.  
Filhos: `renpyInjector.js`.

**`renpyPercentEscaping.test.js`** (pai e filho)  
Serve para: O sinal `%` do Ren'Py sobrevive.  
Pai: `tests/index.js`.  
Filhos: `renpyCommon.js`.

**`renpyVerifyTargetLocale.test.js`** (pai e filho)  
Serve para: A conferência lê a pasta certa da tradução.  
Pai: `engineCompatibility.json`, `tests/index.js`.  
Filhos: `main.js`, `applyVerifier.js`, `renpyAdapter.js`.

**`rpgLanguageFiles.test.js`** (pai e filho)  
Serve para: Jogos MV/MZ com arquivos de idioma.  
Pai: `tests/index.js`.  
Filhos: `applyVerifier.js`, `leftovers.js`, `scriptDetector.js`, `rpgMakerAdapter.js`.

**`rpgMakerAppliedSessions.test.js`** (pai e filho)  
Serve para: Traduções já gravadas são reconhecidas.  
Pai: `tests/index.js`.  
Filhos: `translationMemory.js`, `nativeTextData.js`, `rpgMakerAdapter.js`, `cache.js`.

**`rpgMakerCheats.test.js`** (pai e filho)  
Serve para: Painel F8 no RPG Maker.  
Pai: `tests/index.js`.  
Filhos: `OpenTranslatorCheats.js`, `src/engines/rpgmaker/installCheats.js`, `installTextWrap.js`, `nativeTextData.js`, `rpgMakerAdapter.js`.

**`rpgMakerTransaction.test.js`** (pai e filho)  
Serve para: RPG Maker grava "tudo ou nada".  
Pai: `engineCompatibility.json`, `tests/index.js`.  
Filhos: `applyTransaction.js`, `nativeTextData.js`, `rpgMakerAdapter.js`, `cache.js`.

**`rpgTranslationRegistry.test.js`** (pai e filho)  
Serve para: Jogos com registro próprio de traduções.  
Pai: `tests/index.js`.  
Filhos: `leftovers.js`, `rpgMakerAdapter.js`.

**`rpgmakerDisplayNames.test.js`** (pai e filho)  
Serve para: Nomes usados como chave não mudam; só o que aparece.  
Pai: `tests/index.js`.  
Filhos: `OpenTranslatorTextWrap.js`, `nativeTextData.js`.

**`rpgmakerGameDataText.test.js`** (pai e filho)  
Serve para: Textos de dados de plugins e mapas.  
Pai: `tests/index.js`.  
Filhos: `nativeTextData.js`, `pluginScriptText.js`, `pluginTextData.js`, `rpgMakerAdapter.js`.

**`rpgmakerNameBoxCodes.test.js`** (pai e filho)  
Serve para: Códigos com número e caixas de nome.  
Pai: `tests/index.js`.  
Filhos: `codeProtector.js`, `translator.js`.

**`rpgmakerPageTitle.test.js`** (pai e filho)  
Serve para: Título da janela acompanha o do jogo.  
Pai: `tests/index.js`.  
Filhos: `pageTitle.js`.

**`rpgmakerPluginScriptText.test.js`** (pai e filho)  
Serve para: Textos escritos no código dos plugins.  
Pai: `tests/index.js`.  
Filhos: `pluginScriptText.js`, `rpgMakerAdapter.js`.

**`rpgmakerPluginSettingKeys.test.js`** (pai e filho)  
Serve para: Chaves de configuração não são traduzidas.  
Pai: `tests/index.js`.  
Filhos: `translationQuality.js`, `nativeTextData.js`, `pluginScriptText.js`, `pluginTextData.js`.

**`rpgmakerPluginText.test.js`** (pai e filho)  
Serve para: Nomes e comandos de plugin, também ao reler o que foi gravado.  
Pai: `tests/index.js`.  
Filhos: `nativeTextData.js`, `pluginTextData.js`.

**`rpgmakerRuntimeLayer.test.js`** (pai e filho)  
Serve para: Textos que nascem com o jogo aberto.  
Pai: `tests/index.js`.  
Filhos: `OpenTranslatorRuntime.js`, `gameService.js`, `rpgMakerAdapter.js`, `runtimeLayer.js`.

**`rpgmakerSmokeTest.test.js`** (pai e filho)  
Serve para: O comando `smoke` mostra só erros novos.  
Pai: `tests/index.js`.  
Filhos: `OpenTranslatorSmoke.js`, `main.js`, `smokeTest.js`.

**`rpgmakerSymbolCodes.test.js`** (pai e filho)  
Serve para: Códigos de símbolo como `\{` e `\!`.  
Pai: `tests/index.js`.  
Filhos: `codeProtector.js`, `nativeTextData.js`.

**`rpgmakerVariableScriptText.test.js`** (pai e filho)  
Serve para: Texto guardado em variável.  
Pai: `tests/index.js`.  
Filhos: `nativeTextData.js`, `pluginAnnotations.js`.

**`rpgmakerVisuStellaText.test.js`** (pai e filho)  
Serve para: Plugins no estilo VisuStella.  
Pai: `tests/index.js`.  
Filhos: `nativeTextData.js`, `pluginAnnotations.js`, `pluginTextData.js`.

**`rubyMarshalCodec.test.py`** (pai e filho)  
Serve para: Formato de dados do Ruby.  
Pai: `tests/index.js`.  
Filhos: `ruby_marshal_codec.py`, `rgss3a_bridge.py`.

**`runtimeCapabilityEvidence.test.js`** (pai e filho)  
Serve para: Idiomas do Unreal em subpastas são achados.  
Pai: `tests/index.js`.  
Filhos: `unrealAdapter.js`.

**`runtimePlugins.test.js`** (pai e filho)  
Serve para: Plugins nossos no jogo: atual ou antigo.  
Pai: `tests/index.js`.  
Filhos: `OpenTranslatorCheats.js`, `OpenTranslatorTextWrap.js`, `runtimePlugins.js`.

**`scriptEngines.test.js`** (pai e filho)  
Serve para: TyranoScript, Kirikiri, ChoiceScript, Visual Novel Maker e SRPG Studio.  
Pai: `engineCompatibility.json`, `tests/index.js`.  
Filhos: `asarRepacker.js`, `asarUtil.js`, `xp3.js`, `formatFixture.js`.

**`structuredWebLocalization.test.js`** (pai e filho)  
Serve para: Tabelas do Construct e do GDevelop.  
Pai: `engineCompatibility.json`, `tests/index.js`.  
Filhos: `constructAdapter.js`, `gdevelopAdapter.js`.

**`textWrapMvFlush.test.js`** (pai e filho)  
Serve para: A quebra de linha não dá erro no MV.  
Pai: `tests/index.js`.  
Filhos: `OpenTranslatorTextWrap.js`.

**`unityAutoTranslatorVerify.test.js`** (pai e filho)  
Serve para: Dicionário do AutoTranslator conferido pelo valor mostrado.  
Pai: `tests/index.js`.  
Filhos: `applyVerifier.js`, `unityAdapter.js`.

**`unityBundleText.test.py`** (pai e filho)  
Serve para: Textos em pacotes do Unity.  
Pai: `tests/index.js`.  
Filhos: `unity_bundle_text.py`.

**`unityDisplayFields.test.js`** (pai e filho)  
Serve para: Campo só é texto se o jogo o mostra.  
Pai: `tests/index.js`.  
Filhos: `cecil_bridge.ps1`.

**`unityLocalizationEncoding.test.py`** (pai e filho)  
Serve para: Campos de idioma codificados do Unity, resposta sem mensagens de bibliotecas e arquivo com dois tipos de texto.  
Pai: `tests/index.js`.  
Filhos: `unity_asset_bridge.py`, `unity_i2.py`, `unity_text_asset.py`, `unity_utage.py`.

**`unityManagedTextFlow.test.js`** (pai e filho)  
Serve para: Caminho do texto no código do Unity.  
Pai: `tests/index.js`.  
Filhos: `cecil_bridge.ps1`.

**`unityNamedPlaceholders.test.js`** (pai e filho)  
Serve para: Variáveis com nome no Unity.  
Pai: `tests/index.js`.  
Filhos: `codeProtector.js`, `scriptDetector.js`.

**`unityShownFields.test.py`** (pai e filho)  
Serve para: Campos separados por idioma no Unity.  
Pai: `tests/index.js`.  
Filhos: `unity_fields.py`.

**`unityWalkingSpeed.test.js`** (pai e filho)  
Serve para: Velocidade com Ctrl no Unity: põe e tira.  
Pai: `tests/index.js`.  
Filhos: `main.js`, `installSpeed.js`, `cheatPanel.js`.

**`unrealApplyHonesty.test.js`** (pai e filho)  
Serve para: Erro ao gravar Unreal nunca vira sucesso.  
Pai: `tests/index.js`.  
Filhos: `unrealAdapter.js`, `unrealLocResProvider.js`.

**`unrealLocResFormat.test.js`** (pai e filho)  
Serve para: Formato `.locres` do Unreal.  
Pai: `tests/index.js`.  
Filhos: `unrealAdapter.js`, `unrealLocResProvider.js`.

**`verifyUnityUiPlace.test.js`** (pai e filho)  
Serve para: Texto do Unity conferido no objeto certo.  
Pai: `tests/index.js`.  
Filhos: `applyVerifier.js`.

**`voicedMarkSend.test.js`** (pai e filho)  
Serve para: Sinal japonês sozinho não vai aos serviços.  
Pai: `tests/index.js`.  
Filhos: `codeProtector.js`, `translator.js`.

**`wolfRecoveryIntegrity.test.js`** (pai e filho)  
Serve para: Backups do Wolf RPG ficam após uma falha.  
Pai: `engineCompatibility.json`, `tests/index.js`.  
Filhos: `wolfAdapter.js`.

### `tests/unit/engines/renpy`

**`extractor.test.js`** (pai e filho)  
Serve para: Extração dos textos do Ren'Py.  
Pai: `tests/index.js`.  
Filhos: `renpyExtractor.js`.

**`heal_variables.test.js`** (pai e filho)  
Serve para: Conserto de variáveis do Ren'Py.  
Pai: `tests/index.js`.  
Filhos: `renpyCommon.js`.

**`injector.test.js`** (pai e filho)  
Serve para: Gravação dos arquivos de tradução do Ren'Py.  
Pai: `tests/index.js`.  
Filhos: `renpyInjector.js`.

**`runtime.test.js`** (pai e filho)  
Serve para: Controlador do Ren'Py aberto.  
Pai: `tests/index.js`.  
Filhos: `renpyRuntime.js`.

**`translator.test.js`** (pai e filho)  
Serve para: Proteção de variáveis e tags do Ren'Py.  
Pai: `tests/index.js`.  
Filhos: `renpyTranslator.js`.

**`validator.test.js`** (pai e filho)  
Serve para: Validação dos arquivos do Ren'Py.  
Pai: `tests/index.js`.  
Filhos: `renpyValidator.js`.

### `tests/unit/images`

**`imageFolderTranslation.test.js`** (pai e filho)  
Serve para: Pasta de imagens: original intacto e resultado em pasta nova.  
Pai: `tests/index.js`.  
Filhos: `imageFolderTranslation.js`, `imageRecords.js`, `imageTranslationService.js`.

**`imageRecords.test.js`** (pai e filho)  
Serve para: Fichas de imagens num arquivo só.  
Pai: `tests/index.js`.  
Filhos: `imageRecords.js`, `imageTranslationService.js`.

**`imageTranslation.test.js`** (pai e filho)  
Serve para: Escolha, revisão e aplicação de imagens.  
Pai: `tests/index.js`.  
Filhos: `imageTranslationService.js`, `cache.js`.

**`imageTranslationEncrypted.test.js`** (pai e filho)  
Serve para: Imagens protegidas do MV/MZ.  
Pai: `tests/index.js`.  
Filhos: `imageRecords.js`, `imageTranslationService.js`, `cache.js`.

**`visualLocalization.test.js`** (pai e filho)  
Serve para: Apagar o texto antigo e escrever o novo na imagem.  
Pai: `tests/index.js`.  
Filhos: `pythonResolver.js`, `visualLocalizationFixture.py`.

### `tests/unit/jobs`

**`auditContracts.test.js`** (pai e filho)  
Serve para: Ligar o programa não encerra processos dos outros.  
Pai: `tests/index.js`.  
Filhos: `shutdownCoordinator.js`, `cache.js`, `cheatServer.js`, `httpServer.js`, `translator.js`, `logger.js`, `loggerManager.js`, `utils.js`, `tests/index.js`.

**`backgroundJobLifecycle.test.js`** (pai e filho)  
Serve para: Trabalho em segundo plano salva o estado.  
Pai: `tests/index.js`.  
Filhos: `applyTransaction.js`, `backupManager.js`, `gameMutationLock.js`, `transactionJournal.js`, `engineDetector.js`, `engineRegistry.js`, `strategyPlanner.js`, `gameService.js`, `diagnosticBundle.js`, `jobCancellation.js`, `jobSystem.js`, `selfTest.js`, `shutdownCoordinator.js`, `translationMemory.js`, `ownedProcess.js`, `translationPipeline.js`.

**`cacheDurability.test.js`** (pai e filho)  
Serve para: O cache salva ou avisa que não salvou.  
Pai: `tests/index.js`.  
Filhos: `cache.js`.

**`dataHousekeeping.test.js`** (pai e filho)  
Serve para: A faxina tira o velho e guarda o que serve para desfazer.  
Pai: `tests/index.js`.  
Filhos: `imageRecords.js`, `imageTranslationService.js`, `dataHousekeeping.js`.

**`deleteGameCacheScope.test.js`** (pai e filho)  
Serve para: Apagar o cache de um jogo não mexe nos outros.  
Pai: `tests/index.js`.  
Filhos: `rpcHandlers.js`.

**`endToEndFlows.test.js`** (pai e filho)  
Serve para: Caminho completo num jogo MZ inventado.  
Pai: `tests/index.js`.  
Filhos: `afterTranslate.js`, `main.js`, `imageRecords.js`, `translationMemory.js`, `cache.js`, `rpcHandlers.js`.

**`gameObservation.test.js`** (pai e filho)  
Serve para: Observação do jogo aberto.  
Pai: `tests/index.js`.  
Filhos: `inspect-rpgmaker-runtime.js`, `rpgMakerObservationProbe.js`, `imageTranslationService.js`, `gameObservation.js`, `translator.js`.

**`jobFinishMessage.test.js`** (pai e filho)  
Serve para: Todo trabalho terminado aparece na tela.  
Pai: `tests/index.js`.  
Filhos: `gameService.js`, `jobSystem.js`, `screenSource.js`.

**`loggerRepeats.test.js`** (pai e filho)  
Serve para: O log conta as repetições.  
Pai: `tests/index.js`.  
Filhos: `loggerManager.js`.

**`pipelineOutcome.test.js`** (pai e filho)  
Serve para: Cada tipo de final é diferente dos outros.  
Pai: `tests/index.js`.  
Filhos: `main.js`, `engineRegistry.js`, `translationCertificate.js`, `translationPipeline.js`, `screenSource.js`.

**`registryInitialization.test.js`** (pai e filho)  
Serve para: A lista de leitores não é recriada por acidente.  
Pai: `tests/index.js`.  
Filhos: `engineRegistry.js`, `translationPipeline.js`.

**`runtimeAuditRegression.test.js`** (pai e filho)  
Serve para: Processo sem identidade é recusado; jogar não traduz sozinho.  
Pai: `tests/index.js`.  
Filhos: `engineDetector.js`, `gameEngine.js`, `gameService.js`, `shutdownCoordinator.js`, `ownedProcessRegistry.js`, `translationPipeline.js`, `renpyAppDataResolver.js`, `extractor.js`, `cache.js`, `rpcHandlers.js`, `rpcResponse.js`, `translator.js`.

**`shutdownHttp.test.js`** (pai e filho)  
Serve para: Desligar espera o trabalho e o backup.  
Pai: `tests/index.js`.  
Filhos: `legacyGameRestore.js`, `gameService.js`, `shutdownCoordinator.js`, `httpServer.js`, `layout.css`.

**`shutdownLifecycle.test.js`** (pai e filho)  
Serve para: Desligar espera as gravações.  
Pai: `tests/index.js`.  
Filhos: `gameEngine.js`, `shutdownCoordinator.js`, `translationMemory.js`, `ownedProcessRegistry.js`, `cache.js`, `cheatServer.js`, `httpServer.js`, `logger.js`.

**`successInvariant.test.js`** (pai e filho)  
Serve para: O detector de "sucesso sem prova" funciona.  
Pai: `tests/index.js`.  
Filhos: `successAudit.js`.

### `tests/unit/project`

**`automationCli.test.js`** (pai e filho)  
Serve para: Linha de comando com acentos, trava e restauração.  
Pai: `automationCompatibilityEvidence.json`, `tests/index.js`.  
Filhos: `main.js`, `backupManager.js`, `gameMutationLock.js`, `gameService.js`, `jobSystem.js`, `coverageGuarantor.js`, `translationMemory.js`, `translationPipeline.js`, `cache.js`, `translator.js`.

**`cliAppMode.test.js`** (pai e filho)  
Serve para: A linha de comando usa o aplicativo aberto.  
Pai: `tests/index.js`.  
Filhos: `appClient.js`, `main.js`.

**`docsMatchCode.test.js`** (pai e filho)  
Serve para: Os guias citam só o que existe.  
Pai: `tests/index.js`.  
Filhos: `engineCompatibility.json`, `ARQUIVOS.md`, `REFERENCIA-RPC.md`, `ENGINE_SUPPORT_MATRIX.md`, `GODOT_VERSOES.md`, `OPENTRANSLATOR_CLI.md`, `rpcHandlers.js`.

**`packageExcludesUserKeys.test.js`** (pai e filho)  
Serve para: O pacote nunca leva suas chaves.  
Pai: `tests/index.js`.  
Filhos: `engineCompatibility.json`, `translator.js`, `package_release.js`.

**`portablePackage.test.js`** (pai e filho)  
Serve para: O pacote portátil sai completo.  
Pai: `tests/index.js`.  
Filhos: `opentranslator.cmd`, `stop-owned-process.ps1`, `main.js`, `shutdownCoordinator.js`, `httpServer.js`, `translationSheet.js`, `package_release.js`.

**`projectCleanup.test.js`** (pai e filho)  
Serve para: A limpeza guarda seus dados.  
Pai: `tests/index.js`.  
Filhos: `main.js`, `pythonResolver.js`, `project_cleanup.py`.

**`runnerRegistry.test.js`** (pai e filho)  
Serve para: Nenhum teste fica esquecido.  
Pai: `tests/index.js`.  
Filhos: `tests/index.js`.

**`runnerStateIsolation.test.js`** (pai e filho)  
Serve para: Cada teste usa dados próprios.  
Pai: `tests/index.js`.  
Filhos: `tests/index.js`.

**`updateCheck.test.js`** (pai e filho)  
Serve para: Aviso de versão nova.  
Pai: `tests/index.js`.  
Filhos: `updateCheck.js`.

### `tests/unit/providers`

**`anthropicProviderConfig.test.js`** (pai e filho)  
Serve para: Configuração do serviço da Anthropic.  
Pai: `tests/index.js`.  
Filhos: `providerHttp.js`, `translator.js`.

**`deeplBatch.test.js`** (pai e filho)  
Serve para: Lotes e erros do DeepL.  
Pai: `tests/index.js`.  
Filhos: `translator.js`.

**`explicitProviderChoice.test.js`** (pai e filho)  
Serve para: Serviço escolhido não é trocado escondido.  
Pai: `tests/index.js`.  
Filhos: `globalCircuitBreaker.js`, `providerHttp.js`, `cache.js`, `translator.js`.

**`googleAdaptiveBatch.test.js`** (pai e filho)  
Serve para: Pedidos ao Google diminuem e crescem.  
Pai: `tests/index.js`.  
Filhos: `globalCircuitBreaker.js`, `providerErrorClassifier.js`, `providerGateway.js`, `googleAdaptiveBatch.js`, `googleBatchPlanner.js`, `translator.js`, `fastClock.js`.

**`googlePacing.test.js`** (pai e filho)  
Serve para: O ritmo cai depois de um CAPTCHA.  
Pai: `tests/index.js`.  
Filhos: `providerGateway.js`.

**`googleProviderFailureModes.test.js`** (pai e filho)  
Serve para: Falhas do Google têm nome e nada errado é gravado.  
Pai: `tests/index.js`.  
Filhos: `engineRegistry.js`, `globalCircuitBreaker.js`, `providerGateway.js`, `translationMemory.js`, `translationPipeline.js`, `cache.js`, `googleAdaptiveBatch.js`, `googleBatchPlanner.js`, `fastClock.js`.

**`offlineDisabled.test.js`** (pai e filho)  
Serve para: A tradução offline responde que foi removida.  
Pai: `tests/index.js`.  
Filhos: `main.js`, `imageTranslationService.js`, `gameObservation.js`, `translationPipeline.js`, `cache.js`, `offlineDisabled.js`, `translator.js`.

**`papagoBatchSplit.test.js`** (pai e filho)  
Serve para: Lotes do Papago.  
Pai: `tests/index.js`.  
Filhos: `providerGateway.js`, `providerHttp.js`, `cache.js`, `papagoBatchPlan.js`, `providerRotation.js`, `translator.js`.

**`persistentProviderPause.test.js`** (pai e filho)  
Serve para: A pausa do serviço sobrevive ao fechar o programa.  
Pai: `tests/index.js`.  
Filhos: `globalCircuitBreaker.js`, `providerErrorClassifier.js`, `providerGateway.js`, `providerHttp.js`.

**`providerClassifierStatus.test.js`** (pai e filho)  
Serve para: O erro é lido pelo código HTTP.  
Pai: `tests/index.js`.  
Filhos: `providerErrorClassifier.js`.

**`providerGatewayEnforcement.test.js`** (pai e filho)  
Serve para: A porta única dos serviços é obrigatória.  
Pai: `tests/index.js`.  
Filhos: `globalCircuitBreaker.js`, `providerGateway.js`, `providerHttp.js`, `realProviderBenchmark.js`, `translator.js`.

**`providerPauseResume.test.js`** (pai e filho)  
Serve para: Pausa curta, longa e serviço indisponível.  
Pai: `tests/index.js`.  
Filhos: `globalCircuitBreaker.js`, `translationCertificate.js`, `translationPipeline.js`, `providerRotation.js`.

**`providerRateLimitSemantics.test.js`** (pai e filho)  
Serve para: Bloqueio é temporário, não banimento.  
Pai: `tests/index.js`.  
Filhos: `providerErrorClassifier.js`, `translator.js`.

**`providerRequestSize.test.js`** (pai e filho)  
Serve para: O tamanho do pedido conta no intervalo.  
Pai: `tests/index.js`.  
Filhos: `providerGateway.js`, `providerHttp.js`.

**`providerRotation.test.js`** (pai e filho)  
Serve para: Google, Bing e Papago se revezam.  
Pai: `tests/index.js`.  
Filhos: `globalCircuitBreaker.js`, `providerGateway.js`, `scriptDetector.js`, `providerRotation.js`, `translator.js`.

**`rotationQualityFallback.test.js`** (pai e filho)  
Serve para: Resposta ruim vai para o próximo serviço.  
Pai: `tests/index.js`.  
Filhos: `globalCircuitBreaker.js`, `providerHttp.js`, `codeProtector.js`, `translationQuality.js`, `cache.js`, `papagoBatchPlan.js`, `translator.js`.

**`translationCancellation.test.js`** (pai e filho)  
Serve para: Cancelar para os pedidos da fila.  
Pai: `tests/index.js`.  
Filhos: `shutdownCoordinator.js`, `providerGateway.js`, `providerHttp.js`, `cache.js`, `translator.js`.

### `tests/unit/quality`

**`auditTranslationContracts.test.js`** (pai e filho)  
Serve para: Chaves com ponto, original mudado e memória.  
Pai: `tests/index.js`.  
Filhos: `applyVerifier.js`, `translationMemory.js`, `gameMakerAdapter.js`, `genericAdapter.js`, `cache.js`.

**`certificateCoherence.test.js`** (pai e filho)  
Serve para: Números impossíveis não viram "concluído".  
Pai: `tests/index.js`.  
Filhos: `translationCertificate.js`.

**`codeRestoration.test.js`** (pai e filho)  
Serve para: Códigos do jogo voltam ao lugar ou são recusados.  
Pai: `tests/index.js`.  
Filhos: `codeProtector.js`.

**`coverageTruth.test.js`** (pai e filho)  
Serve para: A cobertura vale para todos os alfabetos.  
Pai: `tests/index.js`.  
Filhos: `coverageGuarantor.js`, `scriptDetector.js`.

**`displayTextClassification.test.js`** (pai e filho)  
Serve para: Código não entra como texto.  
Pai: `tests/index.js`.  
Filhos: `displayTextClassifier.js`, `renpyExtractor.js`.

**`identityReprocessCycle.test.js`** (pai e filho)  
Serve para: Texto igual ao original vira pendente.  
Pai: `tests/index.js`.  
Filhos: `scriptDetector.js`.

**`interjectionRule.test.js`** (pai e filho)  
Serve para: Sons e interjeições não vão aos serviços.  
Pai: `tests/index.js`.  
Filhos: `coverageGuarantor.js`.

**`leadingMarkerQuality.test.js`** (pai e filho)  
Serve para: Símbolo no começo do texto não some.  
Pai: `tests/index.js`.  
Filhos: `translationQuality.js`.

**`leftovers.test.js`** (pai e filho)  
Serve para: O comando `sobras`.  
Pai: `tests/index.js`.  
Filhos: `leftovers.js`.

**`lineReview.test.js`** (pai e filho)  
Serve para: Correção de uma linha pelo usuário.  
Pai: `tests/index.js`.  
Filhos: `main.js`, `gameService.js`, `rpgMakerAdapter.js`, `translator.js`.

**`markerHealing.test.js`** (pai e filho)  
Serve para: Marcadores mexidos pelo tradutor são consertados.  
Pai: `tests/index.js`.  
Filhos: `codeProtector.js`.

**`missingSentenceQuality.test.js`** (pai e filho)  
Serve para: Frase faltando é reprovada.  
Pai: `tests/index.js`.  
Filhos: `translationQuality.js`, `pythonResolver.js`.

**`nameGlossaryAndFixRules.test.js`** (pai e filho)  
Serve para: Nomes iguais e regras de correção.  
Pai: `tests/index.js`.  
Filhos: `fixRules.js`, `nameGlossary.js`.

**`numberTemplate.test.js`** (pai e filho)  
Serve para: Falas que só mudam o número.  
Pai: `tests/index.js`.  
Filhos: `numberTemplate.js`.

**`oneEchoSettles.test.js`** (pai e filho)  
Serve para: Palavra devolvida igual não fica rodando nos serviços.  
Pai: `tests/index.js`.  
Filhos: `coverageGuarantor.js`, `scriptDetector.js`, `providerRotation.js`.

**`pendingReasons.test.js`** (pai e filho)  
Serve para: O motivo de cada pendente aparece.  
Pai: `tests/index.js`.  
Filhos: `translationPipeline.js`.

**`pipelineLanguageSelection.test.js`** (pai e filho)  
Serve para: Idioma e serviço escolhidos são usados.  
Pai: `tests/index.js`.  
Filhos: `engineDetector.js`, `translationMemory.js`, `translationPipeline.js`, `nativeTextData.js`, `rpgMakerAdapter.js`, `cache.js`, `reviewExtraction.js`, `translator.js`.

**`placeholderInputTypes.test.js`** (pai e filho)  
Serve para: O validador aguenta dados estranhos.  
Pai: `tests/index.js`.  
Filhos: `placeholderIntegrityValidator.js`.

**`placeholderMultiplicity.test.js`** (pai e filho)  
Serve para: Variáveis repetidas são todas contadas.  
Pai: `tests/index.js`.  
Filhos: `placeholderIntegrityValidator.js`.

**`qaDecisionBranches.test.js`** (pai e filho)  
Serve para: Cada decisão da checagem de qualidade.  
Pai: `tests/index.js`.  
Filhos: `qaEngine.js`.

**`scriptDetectorPlaceholders.test.js`** (pai e filho)  
Serve para: Nome protegido e pontuação japonesa não atrapalham a detecção de idioma.  
Pai: `tests/index.js`.  
Filhos: `scriptDetector.js`.

**`sourceLanguagePerText.test.js`** (pai e filho)  
Serve para: Idioma de origem de cada texto.  
Pai: `tests/index.js`.  
Filhos: `scriptDetector.js`, `translator.js`.

**`targetLanguageContract.test.js`** (pai e filho)  
Serve para: O idioma de destino é igual em todo lugar.  
Pai: `tests/index.js`.  
Filhos: `gameService.js`, `jobSystem.js`, `translationMemory.js`, `cache.js`, `translator.js`.

**`textCheckRules.test.js`** (pai e filho)  
Serve para: Cada regra de reprovação e seu motivo.  
Pai: `tests/index.js`.  
Filhos: `lineReview.js`, `qaEngine.js`, `translationQuality.js`.

**`textReplacementSafety.test.js`** (pai e filho)  
Serve para: A tradução é gravada exatamente como é.  
Pai: `tests/index.js`.  
Filhos: `cocos2dxAdapter.js`, `genericAdapter.js`.

**`textToGame.test.js`** (pai e filho)  
Serve para: Glossário, marcadores e nomes de arquivo até o jogo.  
Pai: `tests/index.js`.  
Filhos: `providerGateway.js`, `codeProtector.js`, `qaEngine.js`, `textChunker.js`, `translationMemory.js`, `translationPipeline.js`, `glossaryTerms.js`, `translator.js`.

**`translationCertificate.test.js`** (pai e filho)  
Serve para: Regras do resultado final.  
Pai: `tests/index.js`.  
Filhos: `translationCertificate.js`.

**`translationIdentity.test.js`** (pai e filho)  
Serve para: Serviço que devolve o original não é sucesso.  
Pai: `tests/index.js`.  
Filhos: `scriptDetector.js`.

**`translationMemoryBatch.test.js`** (pai e filho)  
Serve para: A memória salva em lote ou desfaz tudo.  
Pai: `tests/index.js`.  
Filhos: `translationMemory.js`.

**`translationMemoryLanguages.test.js`** (pai e filho)  
Serve para: A memória separa idiomas, jogos e engines.  
Pai: `tests/index.js`.  
Filhos: `translationMemory.js`.

**`translationRepetition.test.js`** (pai e filho)  
Serve para: Repetição sem fim é reprovada.  
Pai: `tests/index.js`.  
Filhos: `engineDetector.js`, `globalCircuitBreaker.js`, `providerHttp.js`, `codeProtector.js`, `qaEngine.js`, `translationMemory.js`, `translationQuality.js`, `translationPipeline.js`, `renpyInjector.js`, `cache.js`, `papagoBatchPlan.js`, `protectedTextRetry.js`, `translator.js`.

**`uiTermsGlossary.test.js`** (pai e filho)  
Serve para: Palavras de menu prontas.  
Pai: `tests/index.js`.  
Filhos: `translationPipeline.js`, `constructAdapter.js`, `uiTerms.js`.

**`universeCount.test.js`** (pai e filho)  
Serve para: Contagem do total de textos do jogo.  
Pai: `tests/index.js`.  
Filhos: `translationCertificate.js`, `translationPipeline.js`, `buildUniverse.js`.

**`unspacedUnicodeText.test.js`** (pai e filho)  
Serve para: Textos sem espaço, como em japonês.  
Pai: `tests/index.js`.  
Filhos: `displayTextClassifier.js`, `textClassifier.js`, `genericAdapter.js`.

### `tests/unit/screen`

**`cheatPanelService.test.js`** (pai e filho)  
Serve para: O botão e a linha de comando usam o mesmo painel.  
Pai: `tests/index.js`.  
Filhos: `cheatPanel.js`.

**`cheatRoundTrip.test.js`** (pai e filho)  
Serve para: O jogo manda o estado e recebe comandos.  
Pai: `tests/index.js`.  
Filhos: `translationMemory.js`, `cache.js`, `cheatServer.js`, `rpcHandlers.js`.

**`cheatServerContract.test.js`** (pai e filho)  
Serve para: O servidor dos jogos recusa origens de fora.  
Pai: `tests/index.js`.  
Filhos: `cheatServer.js`, `translator.js`.

**`dropGameLookup.test.js`** (pai e filho)  
Serve para: Jogo arrastado para a tela é achado.  
Pai: `tests/index.js`.  
Filhos: `gameEngine.js`.

**`englishStartup.test.js`** (pai e filho)  
Serve para: Mudar o idioma da tela não muda o da tradução.  
Pai: `tests/index.js`.  
Filhos: `engineCompatibility.json`, `screenSource.js`.

**`hookLifecycle.test.js`** (pai e filho)  
Serve para: O servidor dos jogos aguenta porta ocupada.  
Pai: `tests/index.js`.  
Filhos: `translationMemory.js`, `cache.js`, `cheatServer.js`.

**`rpcHonesty.test.js`** (pai e filho)  
Serve para: As operações não dizem sucesso falso.  
Pai: `tests/index.js`.  
Filhos: `selfTest.js`, `rpgMakerPluginsFile.js`, `rpcHandlers.js`, `rpcResponse.js`.

**`targetLanguageScreen.test.js`** (pai e filho)  
Serve para: Texto já em português não é enviado.  
Pai: `tests/index.js`.  
Filhos: `engineDetector.js`, `coverageGuarantor.js`, `scriptDetector.js`, `translationMemory.js`, `translationPipeline.js`, `cache.js`, `translator.js`.

**`translationSheet.test.js`** (pai e filho)  
Serve para: A planilha volta igual, lê os formatos do Excel e recusa arquivo ruim.  
Pai: `tests/index.js`.  
Filhos: `rpcHandlers.js`, `translationSheet.js`.

**`uiControlContracts.test.js`** (pai e filho)  
Serve para: Botões mandam o jogo e o serviço certos.  
Pai: `tests/index.js`.  
Filhos: `OpenTranslatorLauncher.cs`, `OpenTranslator.ico`, `screenSource.js`, `package_release.js`, `base.css`.

**`uiFrontendDefaults.test.js`** (pai e filho)  
Serve para: Estado inicial da tela.  
Pai: `tests/index.js`.  
Filhos: `screenSource.js`.

**`uiHealth.test.js`** (pai e filho)  
Serve para: O painel dos serviços não inventa nada.  
Pai: `tests/index.js`.  
Filhos: `screenSource.js`, `xssGuard.js`.

**`uiLanguage.test.js`** (pai e filho)  
Serve para: Tela em português e inglês.  
Pai: `tests/index.js`.  
Filhos: `engineCompatibility.json`, `screenSource.js`.

**`uiWiring.test.js`** (pai e filho)  
Serve para: Botões ligados a funções que existem.  
Pai: `tests/index.js`.  
Filhos: `acorn.cjs`, `runtimeProbe.js`, `rpcHandlers.js`, `screenSource.js`.

## 6. Guias e skills

### `docs`: guias

**`ARQUIVOS.md`** (filho)  
Serve para: Este mapa: diz onde fica e para que serve cada arquivo.  
Como funciona: É texto; um teste falha se algum arquivo do projeto faltar aqui.  
Pai: `AGENTS.md`, `INDEX.md`.  
Filhos: nenhum.  
Testes que o conferem: `docsMatchCode.test.js`.

**`GUIA-DETALHADO.md`** (pai e filho)  
Serve para: Explica o projeto por dentro, em detalhes.  
Como funciona: Guia em inglês com o caminho de cada parte.  
Pai: `AGENTS.md`, `README.md`, `INDEX.md`, `ARCHITECTURE.md`.  
Filhos: `engineCompatibility.json`, `ENGINE_SUPPORT_MATRIX.md`.

**`INDEX.md`** (pai e filho)  
Serve para: Índice da documentação.  
Como funciona: Lista com atalhos para os outros guias.  
Pai: `AGENTS.md`, `README.md`.  
Filhos: `README.md`, `ARQUIVOS.md`, `GUIA-DETALHADO.md`, `LOCAL_TRANSLATION.md`, `PRODUCTION_MANIFEST.md`, `PRODUCT_ROADMAP.md`, `REFERENCIA-RPC.md`, `ADAPTER_API.md`, `ARCHITECTURE.md`, `GAME_TEXT_LAYOUT.md`, `RECOVERY.md`, `THREAT_MODEL.md`, `TRANSLATION_EDITOR.md`, `achados.md`, `pendencias-antigas.md`, `ENGINE_SUPPORT_MATRIX.md`, `OPENTRANSLATOR_CLI.md`, `analise-mtool.md`, `ideias-traducao-rapida.md`, `pesquisa-tradutores-online.md`, `TROUBLESHOOTING.md`, `USER_GUIDE.md`.

**`LOCAL_TRANSLATION.md`** (filho)  
Serve para: Diz que a tradução offline foi desativada.  
Como funciona: Aviso curto.  
Pai: `INDEX.md`.  
Filhos: nenhum.

**`PIXEL-GAME-MAKER.md`** (filho)  
Serve para: Suporte ao Pixel Game Maker.  
Como funciona: Explica o que é lido e os limites.  
Pai: `ENGINE_SUPPORT_MATRIX.md`.  
Filhos: nenhum.

**`PRODUCTION_MANIFEST.md`** (filho)  
Serve para: O que entra no pacote portátil.  
Como funciona: Lista e regras do pacote.  
Pai: `AGENTS.md`, `README.md`, `INDEX.md`.  
Filhos: nenhum.

**`PRODUCT_ROADMAP.md`** (filho)  
Serve para: Planos para o programa.  
Como funciona: Lista do que se quer fazer.  
Pai: `INDEX.md`.  
Filhos: nenhum.

**`REFERENCIA-RPC.md`** (filho)  
Serve para: Lista das operações entre tela e servidor.  
Como funciona: Um teste confere se bate com o código.  
Pai: `README.md`, `INDEX.md`.  
Filhos: nenhum.  
Testes que o conferem: `docsMatchCode.test.js`.

### `docs/architecture`

**`ADAPTER_API.md`** (filho)  
Serve para: Como fazer um leitor de jogo.  
Como funciona: Métodos obrigatórios e limites.  
Pai: `INDEX.md`.  
Filhos: nenhum.

**`ARCHITECTURE.md`** (pai e filho)  
Serve para: Visão geral do funcionamento.  
Como funciona: Fluxo, métodos, memória e provas.  
Pai: `INDEX.md`.  
Filhos: `GUIA-DETALHADO.md`, `ENGINE_SUPPORT_MATRIX.md`.

**`GAME_TEXT_LAYOUT.md`** (filho)  
Serve para: Letras e espaço dos textos no jogo.  
Como funciona: Limites de fonte e de tamanho.  
Pai: `INDEX.md`.  
Filhos: nenhum.

**`RECOVERY.md`** (filho)  
Serve para: Como o programa grava e desfaz.  
Como funciona: Backup, recuperação e conferência.  
Pai: `INDEX.md`.  
Filhos: nenhum.

**`THREAT_MODEL.md`** (filho)  
Serve para: Riscos de segurança e proteções.  
Como funciona: Rascunho com riscos e pontos do código.  
Pai: `INDEX.md`.  
Filhos: nenhum.

**`TRANSLATION_EDITOR.md`** (filho)  
Serve para: Revisão de linhas.  
Como funciona: O que dá para corrigir pelo aplicativo.  
Pai: `INDEX.md`.  
Filhos: nenhum.

### `docs/auditoria`

**`achados.md`** (filho)  
Serve para: Problemas achados na auditoria.  
Como funciona: Lista com código e situação.  
Pai: `INDEX.md`.  
Filhos: nenhum.

**`pendencias-antigas.md`** (filho)  
Serve para: O que a auditoria deixou por fazer.  
Como funciona: Lista.  
Pai: `AGENTS.md`, `INDEX.md`.  
Filhos: nenhum.

### `docs/engines`

**`ENGINE_SUPPORT_MATRIX.md`** (pai e filho)  
Serve para: O que funciona em cada tipo de jogo.  
Como funciona: Tabela com provas e limites.  
Pai: `AGENTS.md`, `README.md`, `GUIA-DETALHADO.md`, `INDEX.md`, `ARCHITECTURE.md`.  
Filhos: `automationCompatibilityEvidence.json`, `engineCompatibility.json`, `PIXEL-GAME-MAKER.md`, `GODOT_VERSOES.md`, `OPENTRANSLATOR_QUALITY_AUDIT.md`, `writeCrash.test.js`.  
Testes que o conferem: `docsMatchCode.test.js`.

**`GODOT_VERSOES.md`** (filho)  
Serve para: Como cada versão do Godot é traduzida.  
Como funciona: Guia por versão.  
Pai: `ENGINE_SUPPORT_MATRIX.md`.  
Filhos: nenhum.  
Testes que o conferem: `docsMatchCode.test.js`.

**`OPENTRANSLATOR_CLI.md`** (filho)  
Serve para: Manual da linha de comando.  
Como funciona: Comandos, opções e códigos de saída.  
Pai: `AGENTS.md`, `README.md`, `INDEX.md`.  
Filhos: nenhum.  
Testes que o conferem: `docsMatchCode.test.js`.

**`OPENTRANSLATOR_QUALITY_AUDIT.md`** (filho)  
Serve para: Qualidade da tradução e das imagens.  
Como funciona: Explica as checagens.  
Pai: `ENGINE_SUPPORT_MATRIX.md`.  
Filhos: nenhum.

### `docs/pesquisa`

**`analise-mtool.md`** (filho)  
Serve para: Comparação com o MTool.  
Como funciona: Estudo.  
Pai: `INDEX.md`.  
Filhos: nenhum.

**`ideias-traducao-rapida.md`** (filho)  
Serve para: Ideias para traduzir mais rápido.  
Como funciona: Estudo.  
Pai: `INDEX.md`.  
Filhos: nenhum.

**`pesquisa-tradutores-online.md`** (filho)  
Serve para: Como outros tradutores trabalham.  
Como funciona: Estudo.  
Pai: `INDEX.md`.  
Filhos: nenhum.

### `docs/user`

**`TROUBLESHOOTING.md`** (filho)  
Serve para: Solução de problemas.  
Como funciona: Problemas comuns e o que fazer.  
Pai: `README.md`, `INDEX.md`, `USER_GUIDE.md`.  
Filhos: nenhum.

**`USER_GUIDE.md`** (pai e filho)  
Serve para: Manual do usuário.  
Como funciona: Passo a passo do aplicativo.  
Pai: `README.md`, `INDEX.md`.  
Filhos: `TROUBLESHOOTING.md`.

### `docs/user/images`: fotos do readme

**`compatibility.png`** (filho)  
Serve para: Foto da aba Compatibilidade no README.  
Como funciona: Mesma cópia de teste.  
Pai: `README.md`.  
Filhos: nenhum.

**`games.png`** (filho)  
Serve para: Foto da biblioteca no README.  
Como funciona: Tirada de uma cópia de teste com jogos inventados.  
Pai: `README.md`.  
Filhos: nenhum.

**`translate.png`** (filho)  
Serve para: Foto da janela de tradução no README.  
Como funciona: Mesma cópia de teste.  
Pai: `README.md`.  
Filhos: nenhum.

### `.agents/rules`

**`architecture.md`** (sozinho)  
Serve para: Regras gerais de organização para IAs.  
Como funciona: Texto lido por assistentes.  
Pai: nenhum.  
Filhos: nenhum.

**`defensive.md`** (sozinho)  
Serve para: Regras gerais de segurança para IAs.  
Como funciona: Texto lido por assistentes.  
Pai: nenhum.  
Filhos: nenhum.

**`opentranslator.md`** (sozinho)  
Serve para: Regras deste projeto para IAs.  
Como funciona: Texto lido por assistentes.  
Pai: nenhum.  
Filhos: nenhum.

**`syntax.md`** (sozinho)  
Serve para: Regras de escrita de código para IAs.  
Como funciona: Texto lido por assistentes.  
Pai: nenhum.  
Filhos: nenhum.

### `.agents/skills/architecture-audit`

**`SKILL.md`** (pai)  
Serve para: Roteiro para revisar a organização do código.  
Como funciona: O Claude lê quando a skill é chamada.  
Pai: nenhum.  
Filhos: `deep-modules.md`, `html-report.md`, `improvement-template.md`.

### `.agents/skills/architecture-audit/references`

**`deep-modules.md`** (filho)  
Serve para: Explica módulos simples por fora.  
Como funciona: Apoio da skill.  
Pai: `.agents/skills/architecture-audit/SKILL.md`.  
Filhos: nenhum.

**`html-report.md`** (filho)  
Serve para: Modelo de relatório em página.  
Como funciona: Apoio da skill.  
Pai: `.agents/skills/architecture-audit/SKILL.md`.  
Filhos: nenhum.

**`improvement-template.md`** (filho)  
Serve para: Modelo de proposta de melhoria.  
Como funciona: Apoio da skill.  
Pai: `.agents/skills/architecture-audit/SKILL.md`.  
Filhos: nenhum.

### `.agents/skills/bug-reproduction`

**`SKILL.md`** (pai)  
Serve para: Roteiro para reproduzir um defeito.  
Como funciona: O Claude lê quando a skill é chamada.  
Pai: nenhum.  
Filhos: `bisect.md`, `determinism.md`, `intake.md`, `regression-evidence.md`, `ticket-writeback.md`, `regression-check.mjs`.

### `.agents/skills/bug-reproduction/references`

**`bisect.md`** (filho)  
Serve para: Achar a mudança que causou o defeito.  
Como funciona: Apoio da skill.  
Pai: `.agents/skills/bug-reproduction/SKILL.md`.  
Filhos: nenhum.

**`determinism.md`** (filho)  
Serve para: Fazer o defeito acontecer sempre.  
Como funciona: Apoio da skill.  
Pai: `.agents/skills/bug-reproduction/SKILL.md`.  
Filhos: nenhum.

**`intake.md`** (filho)  
Serve para: Tirar o passo a passo de um relato curto.  
Como funciona: Apoio da skill.  
Pai: `.agents/skills/bug-reproduction/SKILL.md`.  
Filhos: nenhum.

**`regression-evidence.md`** (pai e filho)  
Serve para: Provar com o mesmo teste antes e depois.  
Como funciona: Apoio da skill.  
Pai: `.agents/skills/bug-reproduction/SKILL.md`.  
Filhos: `regression-check.mjs`.

**`ticket-writeback.md`** (filho)  
Serve para: Como relatar o resultado.  
Como funciona: Apoio da skill.  
Pai: `.agents/skills/bug-reproduction/SKILL.md`.  
Filhos: nenhum.

### `.agents/skills/bug-reproduction/scripts`

**`regression-check.mjs`** (filho)  
Serve para: Roda um teste em duas versões do código.  
Como funciona: Compara falha antes e acerto depois.  
Pai: `.agents/skills/bug-reproduction/SKILL.md`, `regression-evidence.md`.  
Filhos: nenhum.

### `.agents/skills/code-audit`

**`README.md`** (pai)  
Serve para: Apresenta a skill de revisão de código.  
Como funciona: Texto.  
Pai: nenhum.  
Filhos: `phase-1-scout.md`, `lens-code-health.md`, `lens-correctness.md`, `lens-cross-module.md`, `lens-refactoring.md`, `lens-security-performance.md`, `refactoring-guide.md`.

**`SKILL.md`** (pai)  
Serve para: Roteiro de revisão de código.  
Como funciona: O Claude lê quando a skill é chamada.  
Pai: nenhum.  
Filhos: `phase-1-scout.md`, `lens-code-health.md`, `lens-correctness.md`, `lens-cross-module.md`, `lens-refactoring.md`, `lens-security-performance.md`, `refactoring-guide.md`.

### `.agents/skills/code-audit/phases`

**`phase-1-scout.md`** (filho)  
Serve para: Primeira fase: juntar contexto.  
Como funciona: Apoio da skill.  
Pai: `.agents/skills/code-audit/README.md`, `.agents/skills/code-audit/SKILL.md`.  
Filhos: nenhum.

### `.agents/skills/code-audit/references`

**`lens-code-health.md`** (filho)  
Serve para: O que olhar em limpeza do código.  
Como funciona: Apoio da skill.  
Pai: `.agents/skills/code-audit/README.md`, `.agents/skills/code-audit/SKILL.md`.  
Filhos: nenhum.

**`lens-correctness.md`** (filho)  
Serve para: O que olhar em erros de lógica.  
Como funciona: Apoio da skill.  
Pai: `.agents/skills/code-audit/README.md`, `.agents/skills/code-audit/SKILL.md`.  
Filhos: nenhum.

**`lens-cross-module.md`** (filho)  
Serve para: O que olhar entre partes do código.  
Como funciona: Apoio da skill.  
Pai: `.agents/skills/code-audit/README.md`, `.agents/skills/code-audit/SKILL.md`.  
Filhos: nenhum.

**`lens-refactoring.md`** (filho)  
Serve para: O que olhar para simplificar.  
Como funciona: Apoio da skill.  
Pai: `.agents/skills/code-audit/README.md`, `.agents/skills/code-audit/SKILL.md`.  
Filhos: nenhum.

**`lens-security-performance.md`** (filho)  
Serve para: O que olhar em segurança e velocidade.  
Como funciona: Apoio da skill.  
Pai: `.agents/skills/code-audit/README.md`, `.agents/skills/code-audit/SKILL.md`.  
Filhos: nenhum.

**`refactoring-guide.md`** (filho)  
Serve para: Guia para simplificar código.  
Como funciona: Apoio da skill.  
Pai: `.agents/skills/code-audit/README.md`, `.agents/skills/code-audit/SKILL.md`.  
Filhos: nenhum.

### `.agents/skills/coverage-analysis`

**`SKILL.md`** (pai)  
Serve para: Roteiro para medir o que os testes cobrem.  
Como funciona: O Claude lê quando a skill é chamada.  
Pai: nenhum.  
Filhos: `ci-gating.md`, `mutation-testing.md`, `tool-config.md`.

### `.agents/skills/coverage-analysis/references`

**`ci-gating.md`** (filho)  
Serve para: Usar cobertura como barreira.  
Como funciona: Apoio da skill.  
Pai: `.agents/skills/coverage-analysis/SKILL.md`.  
Filhos: nenhum.

**`mutation-testing.md`** (filho)  
Serve para: Testar os testes com defeitos plantados.  
Como funciona: Apoio da skill.  
Pai: `.agents/skills/coverage-analysis/SKILL.md`.  
Filhos: nenhum.

**`tool-config.md`** (filho)  
Serve para: Configurar ferramentas de cobertura.  
Como funciona: Apoio da skill.  
Pai: `.agents/skills/coverage-analysis/SKILL.md`.  
Filhos: nenhum.

### `.agents/skills/performance-testing`

**`SKILL.md`** (pai)  
Serve para: Roteiro para medir velocidade.  
Como funciona: O Claude lê quando a skill é chamada.  
Pai: nenhum.  
Filhos: `recipes.md`.

### `.agents/skills/performance-testing/references`

**`recipes.md`** (filho)  
Serve para: Exemplos de medição.  
Como funciona: Apoio da skill.  
Pai: `.agents/skills/performance-testing/SKILL.md`.  
Filhos: nenhum.

### `.agents/skills/security-audit`

**`AI-AND-LLM.md`** (pai e filho)  
Serve para: Riscos em programas com IA.  
Como funciona: Apoio da skill.  
Pai: `ATTACK-CLASSES.md`.  
Filhos: `ATTACK-CLASSES.md`, `CLIENT-SIDE.md`.

**`ATTACK-CLASSES.md`** (pai e filho)  
Serve para: Lista de tipos de falha.  
Como funciona: Apoio da skill.  
Pai: `AI-AND-LLM.md`, `CLIENT-SIDE.md`, `CLOUD-AND-DEPLOYMENT.md`, `DATA-ISOLATION-AND-LIFECYCLE.md`, `HUNTING.md`, `RECONNAISSANCE.md`, `.agents/skills/security-audit/SKILL.md`, `WEB-PROTOCOL-AND-AUTH.md`.  
Filhos: `AI-AND-LLM.md`, `CLIENT-SIDE.md`, `CLOUD-AND-DEPLOYMENT.md`, `DATA-ISOLATION-AND-LIFECYCLE.md`, `DESKTOP-MOBILE-AND-LOCAL-IPC.md`, `MEMORY-SAFETY-AND-BINARY.md`, `PROTOCOLS-RPC-AND-MESSAGING.md`, `RESOURCE-EXHAUSTION-AND-AVAILABILITY.md`, `SUPPLY-CHAIN-AND-RELEASE.md`, `WEB-PROTOCOL-AND-AUTH.md`.

**`CLIENT-SIDE.md`** (pai e filho)  
Serve para: Riscos no navegador.  
Como funciona: Apoio da skill.  
Pai: `AI-AND-LLM.md`, `ATTACK-CLASSES.md`, `DESKTOP-MOBILE-AND-LOCAL-IPC.md`.  
Filhos: `ATTACK-CLASSES.md`, `DESKTOP-MOBILE-AND-LOCAL-IPC.md`, `WEB-PROTOCOL-AND-AUTH.md`.

**`CLOUD-AND-DEPLOYMENT.md`** (pai e filho)  
Serve para: Riscos na nuvem.  
Como funciona: Apoio da skill.  
Pai: `ATTACK-CLASSES.md`, `DATA-ISOLATION-AND-LIFECYCLE.md`, `SUPPLY-CHAIN-AND-RELEASE.md`.  
Filhos: `ATTACK-CLASSES.md`, `DATA-ISOLATION-AND-LIFECYCLE.md`, `SUPPLY-CHAIN-AND-RELEASE.md`, `WEB-PROTOCOL-AND-AUTH.md`.

**`DATA-ISOLATION-AND-LIFECYCLE.md`** (pai e filho)  
Serve para: Riscos com dados de usuários.  
Como funciona: Apoio da skill.  
Pai: `ATTACK-CLASSES.md`, `CLOUD-AND-DEPLOYMENT.md`.  
Filhos: `ATTACK-CLASSES.md`, `CLOUD-AND-DEPLOYMENT.md`.

**`DESKTOP-MOBILE-AND-LOCAL-IPC.md`** (pai e filho)  
Serve para: Riscos em programas de computador e celular.  
Como funciona: Apoio da skill.  
Pai: `ATTACK-CLASSES.md`, `CLIENT-SIDE.md`.  
Filhos: `CLIENT-SIDE.md`, `MEMORY-SAFETY-AND-BINARY.md`, `SUPPLY-CHAIN-AND-RELEASE.md`.

**`HUNTING.md`** (pai e filho)  
Serve para: Como procurar falhas.  
Como funciona: Apoio da skill.  
Pai: `.agents/skills/security-audit/SKILL.md`.  
Filhos: `ATTACK-CLASSES.md`, `report-schema.json`, `validate-coverage-ledger.cjs`.

**`MEMORY-SAFETY-AND-BINARY.md`** (pai e filho)  
Serve para: Riscos de memória.  
Como funciona: Apoio da skill.  
Pai: `ATTACK-CLASSES.md`, `DESKTOP-MOBILE-AND-LOCAL-IPC.md`, `PROTOCOLS-RPC-AND-MESSAGING.md`, `RESOURCE-EXHAUSTION-AND-AVAILABILITY.md`, `SUPPLY-CHAIN-AND-RELEASE.md`.  
Filhos: `PROTOCOLS-RPC-AND-MESSAGING.md`, `SUPPLY-CHAIN-AND-RELEASE.md`.

**`PROTOCOLS-RPC-AND-MESSAGING.md`** (pai e filho)  
Serve para: Riscos na comunicação entre partes.  
Como funciona: Apoio da skill.  
Pai: `ATTACK-CLASSES.md`, `MEMORY-SAFETY-AND-BINARY.md`, `RESOURCE-EXHAUSTION-AND-AVAILABILITY.md`.  
Filhos: `MEMORY-SAFETY-AND-BINARY.md`, `RESOURCE-EXHAUSTION-AND-AVAILABILITY.md`, `WEB-PROTOCOL-AND-AUTH.md`.

**`RECONNAISSANCE.md`** (pai e filho)  
Serve para: Como conhecer o projeto antes.  
Como funciona: Apoio da skill.  
Pai: `.agents/skills/security-audit/SKILL.md`.  
Filhos: `ATTACK-CLASSES.md`, `validate-coverage-ledger.cjs`.

**`RESOURCE-EXHAUSTION-AND-AVAILABILITY.md`** (pai e filho)  
Serve para: Riscos de travar por excesso.  
Como funciona: Apoio da skill.  
Pai: `ATTACK-CLASSES.md`, `PROTOCOLS-RPC-AND-MESSAGING.md`.  
Filhos: `MEMORY-SAFETY-AND-BINARY.md`, `PROTOCOLS-RPC-AND-MESSAGING.md`.

**`SKILL.md`** (pai)  
Serve para: Roteiro de revisão de segurança.  
Como funciona: O Claude lê quando a skill é chamada.  
Pai: nenhum.  
Filhos: `ATTACK-CLASSES.md`, `HUNTING.md`, `RECONNAISSANCE.md`, `VALIDATION-AND-REPORTING.md`, `report-schema.json`, `validate-coverage-ledger.cjs`, `validate-findings.cjs`.

**`SUPPLY-CHAIN-AND-RELEASE.md`** (pai e filho)  
Serve para: Riscos em bibliotecas e publicação.  
Como funciona: Apoio da skill.  
Pai: `ATTACK-CLASSES.md`, `CLOUD-AND-DEPLOYMENT.md`, `DESKTOP-MOBILE-AND-LOCAL-IPC.md`, `MEMORY-SAFETY-AND-BINARY.md`.  
Filhos: `CLOUD-AND-DEPLOYMENT.md`, `MEMORY-SAFETY-AND-BINARY.md`.

**`VALIDATION-AND-REPORTING.md`** (pai e filho)  
Serve para: Como confirmar e relatar.  
Como funciona: Apoio da skill.  
Pai: `.agents/skills/security-audit/SKILL.md`.  
Filhos: `report-schema.json`, `validate-coverage-ledger.cjs`, `validate-findings.cjs`.

**`WEB-PROTOCOL-AND-AUTH.md`** (pai e filho)  
Serve para: Riscos em HTTP e login.  
Como funciona: Apoio da skill.  
Pai: `ATTACK-CLASSES.md`, `CLIENT-SIDE.md`, `CLOUD-AND-DEPLOYMENT.md`, `PROTOCOLS-RPC-AND-MESSAGING.md`.  
Filhos: `ATTACK-CLASSES.md`.

**`report-schema.json`** (filho)  
Serve para: Formato do relatório de segurança.  
Como funciona: Os validadores abaixo usam.  
Pai: `HUNTING.md`, `.agents/skills/security-audit/SKILL.md`, `VALIDATION-AND-REPORTING.md`, `validate-findings.test.cjs`.  
Filhos: nenhum.

**`validate-coverage-ledger.cjs`** (filho)  
Serve para: Confere a lista do que foi revisado.  
Como funciona: Lê o arquivo e aponta falhas.  
Pai: `HUNTING.md`, `RECONNAISSANCE.md`, `.agents/skills/security-audit/SKILL.md`, `VALIDATION-AND-REPORTING.md`, `validate-coverage-ledger.test.cjs`, `validate-findings.test.cjs`.  
Filhos: nenhum.

**`validate-coverage-ledger.test.cjs`** (pai)  
Serve para: Testa o validador da lista.  
Como funciona: Casos certos e errados.  
Pai: nenhum.  
Filhos: `validate-coverage-ledger.cjs`.

**`validate-findings.cjs`** (filho)  
Serve para: Confere o relatório de falhas.  
Como funciona: Compara com o formato.  
Pai: `.agents/skills/security-audit/SKILL.md`, `VALIDATION-AND-REPORTING.md`, `validate-findings.test.cjs`.  
Filhos: nenhum.

**`validate-findings.test.cjs`** (pai)  
Serve para: Testa o validador do relatório.  
Como funciona: Casos certos e errados.  
Pai: nenhum.  
Filhos: `report-schema.json`, `validate-coverage-ledger.cjs`, `validate-findings.cjs`.

### `.agents/skills/security-best-practices`

**`LICENSE.txt`** (sozinho)  
Serve para: Licença da skill.  
Como funciona: Texto.  
Pai: nenhum.  
Filhos: nenhum.

**`SKILL.md`** (pai)  
Serve para: Boas práticas de segurança por linguagem.  
Como funciona: O Claude lê quando a skill é chamada.  
Pai: nenhum.  
Filhos: `javascript-general-web-frontend-security.md`.

### `.agents/skills/security-best-practices/agents`

**`openai.yaml`** (sozinho)  
Serve para: Nome e descrição da skill para outra IA.  
Como funciona: Configuração curta.  
Pai: nenhum.  
Filhos: nenhum.

### `.agents/skills/security-best-practices/references`

**`golang-general-backend-security.md`** (sozinho)  
Serve para: Segurança em Go.  
Como funciona: Apoio da skill.  
Pai: nenhum.  
Filhos: nenhum.

**`javascript-express-web-server-security.md`** (sozinho)  
Serve para: Segurança em Express.  
Como funciona: Apoio da skill.  
Pai: nenhum.  
Filhos: nenhum.

**`javascript-general-web-frontend-security.md`** (filho)  
Serve para: Segurança em páginas web.  
Como funciona: Apoio da skill.  
Pai: `.agents/skills/security-best-practices/SKILL.md`.  
Filhos: nenhum.

**`javascript-jquery-web-frontend-security.md`** (sozinho)  
Serve para: Segurança em jQuery.  
Como funciona: Apoio da skill.  
Pai: nenhum.  
Filhos: nenhum.

**`javascript-typescript-nextjs-web-server-security.md`** (sozinho)  
Serve para: Segurança em Next.js.  
Como funciona: Apoio da skill.  
Pai: nenhum.  
Filhos: nenhum.

**`javascript-typescript-react-web-frontend-security.md`** (sozinho)  
Serve para: Segurança em React.  
Como funciona: Apoio da skill.  
Pai: nenhum.  
Filhos: nenhum.

**`javascript-typescript-vue-web-frontend-security.md`** (sozinho)  
Serve para: Segurança em Vue.  
Como funciona: Apoio da skill.  
Pai: nenhum.  
Filhos: nenhum.

**`python-django-web-server-security.md`** (sozinho)  
Serve para: Segurança em Django.  
Como funciona: Apoio da skill.  
Pai: nenhum.  
Filhos: nenhum.

**`python-fastapi-web-server-security.md`** (sozinho)  
Serve para: Segurança em FastAPI.  
Como funciona: Apoio da skill.  
Pai: nenhum.  
Filhos: nenhum.

**`python-flask-web-server-security.md`** (sozinho)  
Serve para: Segurança em Flask.  
Como funciona: Apoio da skill.  
Pai: nenhum.  
Filhos: nenhum.

### `.agents/skills/systematic-debugging`

**`CREATION-LOG.md`** (sozinho)  
Serve para: Como a skill foi criada.  
Como funciona: Registro.  
Pai: nenhum.  
Filhos: nenhum.

**`SKILL.md`** (pai)  
Serve para: Roteiro para achar a causa de um defeito.  
Como funciona: O Claude lê quando a skill é chamada.  
Pai: nenhum.  
Filhos: `condition-based-waiting.md`, `defense-in-depth.md`, `root-cause-tracing.md`.

**`condition-based-waiting-example.ts`** (filho)  
Serve para: Exemplo de esperar pela condição certa.  
Como funciona: Código de exemplo.  
Pai: `condition-based-waiting.md`.  
Filhos: nenhum.

**`condition-based-waiting.md`** (pai e filho)  
Serve para: Por que não esperar tempo fixo.  
Como funciona: Apoio da skill.  
Pai: `.agents/skills/systematic-debugging/SKILL.md`.  
Filhos: `condition-based-waiting-example.ts`.

**`defense-in-depth.md`** (filho)  
Serve para: Conferir em várias camadas.  
Como funciona: Apoio da skill.  
Pai: `.agents/skills/systematic-debugging/SKILL.md`.  
Filhos: nenhum.

**`find-polluter.sh`** (filho)  
Serve para: Acha o teste que atrapalha os outros.  
Como funciona: Roda um por um até achar.  
Pai: `root-cause-tracing.md`.  
Filhos: nenhum.

**`root-cause-tracing.md`** (pai e filho)  
Serve para: Seguir o defeito até a origem.  
Como funciona: Apoio da skill.  
Pai: `.agents/skills/systematic-debugging/SKILL.md`.  
Filhos: `find-polluter.sh`.

**`test-academic.md`** (sozinho)  
Serve para: Teste da própria skill: perguntas.  
Como funciona: Apoio.  
Pai: nenhum.  
Filhos: nenhum.

**`test-pressure-1.md`** (sozinho)  
Serve para: Teste da própria skill: urgência.  
Como funciona: Apoio.  
Pai: nenhum.  
Filhos: nenhum.

**`test-pressure-2.md`** (sozinho)  
Serve para: Teste da própria skill: cansaço.  
Como funciona: Apoio.  
Pai: nenhum.  
Filhos: nenhum.

**`test-pressure-3.md`** (sozinho)  
Serve para: Teste da própria skill: pressão de chefe.  
Como funciona: Apoio.  
Pai: nenhum.  
Filhos: nenhum.

### `.agents/skills/test-driven-development`

**`SKILL.md`** (pai)  
Serve para: Roteiro para escrever o teste antes do código.  
Como funciona: O Claude lê quando a skill é chamada.  
Pai: nenhum.  
Filhos: `writing-good-tests.md`.

**`writing-good-tests.md`** (filho)  
Serve para: Como escrever bons testes.  
Como funciona: Apoio da skill.  
Pai: `.agents/skills/test-driven-development/SKILL.md`.  
Filhos: nenhum.

### `.agents/skills/traduzir-jogo`

**`SKILL.md`** (pai)  
Serve para: Ensina o Claude a traduzir um jogo com o programa.  
Como funciona: Roteiro: checar, diagnosticar, traduzir e conferir.  
Pai: nenhum.  
Filhos: `engine-profiles.md`, `game-observation.md`, `learning-protocol.md`, `runtime-verification.md`, `translation-quality.md`, `troubleshooting.md`, `visual-localization.md`.

### `.agents/skills/traduzir-jogo/agents`

**`openai.yaml`** (sozinho)  
Serve para: Nome e descrição da skill para outra IA.  
Como funciona: Configuração curta.  
Pai: nenhum.  
Filhos: nenhum.

### `.agents/skills/traduzir-jogo/references`

**`engine-profiles.md`** (pai e filho)  
Serve para: O que já se aprendeu de cada tipo de jogo.  
Como funciona: Casos e soluções.  
Pai: `.agents/skills/traduzir-jogo/SKILL.md`.  
Filhos: `visual-localization.md`.

**`game-observation.md`** (pai e filho)  
Serve para: Como observar um jogo aberto.  
Como funciona: Só para investigar defeito.  
Pai: `.agents/skills/traduzir-jogo/SKILL.md`, `runtime-verification.md`.  
Filhos: `visual-localization.md`, `compare-runtime-text.js`, `diagnose-untranslated-ui.js`, `inspect-rpgmaker-runtime.js`.

**`learning-protocol.md`** (pai e filho)  
Serve para: Como registrar uma solução nova.  
Como funciona: Passos com prova.  
Pai: `.agents/skills/traduzir-jogo/SKILL.md`.  
Filhos: `update-compatibility.js`.

**`runtime-verification.md`** (pai e filho)  
Serve para: Como conferir dentro do jogo.  
Como funciona: Roteiro.  
Pai: `.agents/skills/traduzir-jogo/SKILL.md`.  
Filhos: `game-observation.md`.

**`translation-quality.md`** (filho)  
Serve para: Como julgar a qualidade.  
Como funciona: Regras.  
Pai: `.agents/skills/traduzir-jogo/SKILL.md`.  
Filhos: nenhum.

**`troubleshooting.md`** (filho)  
Serve para: O que fazer quando algo dá errado.  
Como funciona: Sintomas e causas.  
Pai: `.agents/skills/traduzir-jogo/SKILL.md`.  
Filhos: nenhum.

**`visual-localization.md`** (filho)  
Serve para: Como traduzir imagens.  
Como funciona: Passos e comandos de investigação.  
Pai: `.agents/skills/traduzir-jogo/SKILL.md`, `engine-profiles.md`, `game-observation.md`.  
Filhos: nenhum.

### `.agents/skills/traduzir-jogo/scripts`

**`compare-runtime-text.js`** (pai e filho)  
Serve para: Compara texto esperado e visto.  
Como funciona: Chama `gameObservation.js` com dois arquivos.  
Pai: `game-observation.md`.  
Filhos: `gameObservation.js`.

**`diagnose-untranslated-ui.js`** (pai e filho)  
Serve para: Diz por que um texto não apareceu traduzido.  
Como funciona: Chama `gameObservation.js` com a comparação.  
Pai: `game-observation.md`.  
Filhos: `gameObservation.js`.

**`inspect-rpgmaker-runtime.js`** (filho)  
Serve para: Acha qual plugin desenha uma tela.  
Como funciona: Lê o `plugins.js` e procura a cena.  
Pai: `game-observation.md`.  
Filhos: nenhum.  
Testes que o conferem: `gameObservation.test.js`.

**`observe-game.js`** (pai)  
Serve para: Captura a janela de um jogo.  
Como funciona: Confere o processo e chama `gameObservation.js`.  
Pai: nenhum.  
Filhos: `gameObservation.js`.

**`update-compatibility.js`** (pai e filho)  
Serve para: Registra uma compatibilidade provada.  
Como funciona: Roda o teste e só grava se passar.  
Pai: `learning-protocol.md`.  
Filhos: `automationCompatibilityEvidence.json`.

### `.agents/skills/unit-testing`

**`SKILL.md`** (pai)  
Serve para: Roteiro de testes pequenos.  
Como funciona: O Claude lê quando a skill é chamada.  
Pai: nenhum.  
Filhos: `patterns.md`.

### `.agents/skills/unit-testing/references`

**`patterns.md`** (filho)  
Serve para: Exemplos de testes.  
Como funciona: Apoio da skill.  
Pai: `.agents/skills/unit-testing/SKILL.md`.  
Filhos: nenhum.

## 7. Bibliotecas de terceiros

Estes arquivos não foram feitos pelo projeto. Por isso estão explicados por pacote, com a quantidade de arquivos, e não um por um. Não edite nem apague nada por dentro.

### `node_modules`: bibliotecas do Node

O `npm ci` recria esta pasta. O pai é quem pediu a biblioteca.

| Biblioteca | Arquivos | Serve para | Pai |
|---|---|---|---|
| `.bin` | 9 | Atalhos de comandos das bibliotecas | npm |
| `.package-lock.json` | 1 | Lista do que foi instalado | npm |
| `base64-js` | 6 | Converte dados em base64 | buffer |
| `better-sqlite3` | 50 | Banco de dados SQLite; guarda o cache e a memória de tradução | o próprio OpenTranslator |
| `bindings` | 4 | Acha a parte compilada de uma biblioteca | better-sqlite3 |
| `bl` | 10 | Junta pedaços de dados | tar-stream |
| `buffer` | 6 | Trabalha com bytes | bl |
| `chownr` | 4 | Muda o dono de arquivos | tar-fs |
| `decompress-response` | 5 | Descompacta respostas da internet | simple-get |
| `deep-extend` | 6 | Junta objetos | rc |
| `detect-libc` | 8 | Reconhece o sistema Linux | prebuild-install |
| `end-of-stream` | 4 | Avisa quando uma leitura termina | pump, tar-stream |
| `expand-template` | 6 | Preenche modelos de texto | prebuild-install |
| `file-uri-to-path` | 10 | Converte endereço em caminho | bindings |
| `fs-constants` | 5 | Constantes de arquivos | tar-stream |
| `github-from-package` | 13 | Acha o GitHub de um pacote | prebuild-install |
| `ieee754` | 5 | Números decimais em bytes | buffer |
| `inherits` | 5 | Herança entre classes | bl, readable-stream, tar-stream |
| `ini` | 4 | Lê arquivos INI | rc |
| `mimic-response` | 5 | Copia uma resposta da internet | decompress-response |
| `minimist` | 24 | Lê opções de comando | prebuild-install, rc |
| `mkdirp-classic` | 4 | Cria pastas | prebuild-install, tar-fs |
| `napi-build-utils` | 6 | Apoio para bibliotecas compiladas | prebuild-install |
| `node-abi` | 5 | Diz qual versão compilada serve | prebuild-install |
| `once` | 4 | Garante uma só execução | end-of-stream, pump, simple-get |
| `prebuild-install` | 15 | Baixa a parte compilada do SQLite na instalação | better-sqlite3 |
| `pump` | 10 | Liga leituras e escritas | prebuild-install, tar-fs |
| `rc` | 12 | Lê configurações | prebuild-install |
| `readable-stream` | 25 | Leitura de dados aos poucos | bl, tar-stream |
| `safe-buffer` | 5 | Bytes com segurança | string_decoder, tunnel-agent |
| `semver` | 53 | Compara versões | node-abi |
| `simple-concat` | 6 | Junta dados | simple-get |
| `simple-get` | 6 | Pedidos simples à internet | prebuild-install |
| `string_decoder` | 4 | Converte bytes em texto | readable-stream |
| `strip-json-comments` | 4 | Tira comentários de JSON | rc |
| `tar-fs` | 16 | Pastas em TAR | prebuild-install |
| `tar-stream` | 8 | Lê e cria TAR | tar-fs |
| `tunnel-agent` | 4 | Conexão por proxy | prebuild-install |
| `util-deprecate` | 6 | Avisa função antiga | readable-stream |
| `wrappy` | 4 | Apoio para funções | once |
| `ws` | 19 | Conexão contínua entre o programa e o jogo aberto | o próprio OpenTranslator |

### `loaders`: peças que se ligam ao jogo aberto

São programas prontos, sem código-fonte aqui. A função vem do `loaders/manifest.json` e do nome; não foi testada por mim. "Ninguém cita" quer dizer que nenhum código do projeto escreve o nome do arquivo; ele ainda pode ser aberto por outra peça desta pasta.

| Arquivo | Serve para | Pai (quem cita) |
|---|---|---|
| `AgtkHook.dll` | Liga ao Pixel Game Maker | `gameEngine.js` |
| `PIDDLLInject64.exe` | Põe uma DLL num processo de 64 bits | `rpcHandlers.js` |
| `PythonHook.dll` | Liga ao Ren'Py de 32 bits | `gameEngine.js` |
| `PythonHook64.dll` | Liga ao Ren'Py de 64 bits | `gameEngine.js` |
| `RGSSHook.dll` | Liga ao RPG Maker XP, VX e Ace de 32 bits | `gameEngine.js` |
| `RGSSHook64.dll` | Liga ao RPG Maker XP, VX e Ace de 64 bits | `gameEngine.js` |
| `SRPGHook.dll` | Liga ao SRPG Studio | `gameEngine.js` |
| `fixFontName` | Nome da letra trocada | ninguém cita |
| `fontSizeKRKR2` | Tamanho da letra no Kirikiri 2 | ninguém cita |
| `fontSizeSRPG` | Tamanho da letra no SRPG Studio | ninguém cita |
| `inject.bin` | Parte interna da ligação ao jogo | ninguém cita |
| `inject.exe` | Liga peças ao jogo aberto | `staticAssetPolicy.js`, `rpcHandlers.js`, `package_release.js` |
| `inject.ver` | Versão do `inject.exe` | ninguém cita |
| `krkr2Hook.dll` | Liga ao Kirikiri 2 | `gameEngine.js` |
| `krkrzHook32.dll` | Liga ao Kirikiri Z de 32 bits | `gameEngine.js` |
| `krkrzHook64.dll` | Liga ao Kirikiri Z de 64 bits | `gameEngine.js` |
| `listenPort` | Número da porta de conversa | ninguém cita |
| `loaderDLL/ver` | Arquivo interno; não consegui saber a função | ninguém cita |
| `loaderDLL/wm` | Arquivo interno; não consegui saber a função | ninguém cita |
| `manifest.json` | Lista e explica as peças desta pasta | `legacyGameRestore.js` |
| `opent_PGMMV_font.ttf` | Letra usada na tela e em jogos | `staticAssetPolicy.js`, `rpcHandlers.js`, `base.css` |
| `remoteOps.dll` | Lê e escreve na memória do jogo | ninguém cita |
| `rgssFixFontOff` | Liga ou desliga a troca de letra no RPG Maker antigo | ninguém cita |
| `tjsjson32.dll` | Lê dados do Kirikiri, 32 bits | ninguém cita |
| `tjsjson64.dll` | Lê dados do Kirikiri, 64 bits | ninguém cita |

### `resources/renpy/unrpyc_v2`: descompilador de Ren'Py

Pais: `rpcHandlers.js`, `unpack_renpy_all.py` e `RenPyMediaExtractor.js`. O arquivo que eles chamam é o `unrpyc.py`; os outros são filhos dele.

| Arquivo | Serve para |
|---|---|
| `github/workflows/python-app.yaml` | Teste do autor no GitHub |
| `gitignore` | O que o Git ignora |
| `ICENSE` | Licença |
| `EADME.md` | Explicação do projeto |
| `ecompiler/__init__.py` | Junta os módulos |
| `ecompiler/astdump.py` | Mostra a estrutura do script |
| `ecompiler/atldecompiler.py` | Refaz animações |
| `ecompiler/magic.py` | Lê dados do Ren'Py sem ter o Ren'Py |
| `ecompiler/renpycompat.py` | Imita partes do Ren'Py |
| `ecompiler/sl2decompiler.py` | Refaz telas |
| `ecompiler/testcasedecompiler.py` | Refaz casos de teste |
| `ecompiler/translate.py` | Trata blocos de tradução |
| `ecompiler/util.py` | Funções comuns |
| `eobfuscate.py` | Tenta abrir scripts com cabeçalho mudado |
| `etup.py` | Instalação |
| `n.rpyc/.gitignore` | O que o Git ignora |
| `n.rpyc/README.md` | Explicação do projeto |
| `n.rpyc/compile.py` | Monta a versão que roda dentro do jogo |
| `n.rpyc/makefile` | Receita de montagem |
| `n.rpyc/requirements.txt` | O que precisa para montar |
| `n.rpyc/unrpyc-compile.py` | Descompila de dentro do jogo |
| `nrpyc.py` | Transforma `.rpyc` em `.rpy` |

### Outros componentes

| Pasta ou arquivo | Arquivos | Serve para | Pai |
|---|---|---|---|
| `bin/node.exe` | 1 | Node.js que roda o servidor e a linha de comando | `OpenTranslator.exe`, `opentranslator.cmd` |
| `resources/renpy/python` | 35 | Python que acompanha o programa. `python.exe` roda os `.py`; os `.pyd` e as DLLs são partes dele; `python312.zip` é a biblioteca padrão | `pythonResolver.js`, `gameEngine.js` |
| `resources/gmic` | 34 | Editor de imagens G'MIC. `gmic.exe` é o programa; as DLLs leem PNG, JPEG, WebP e TIFF, fazem contas e conexão | `visual_localization.py`, `imageTranslationService.js` |
| `resources/evb/site-packages` | 10 | `evbunpack` abre o pacote; `pefile`, `peutils` e `ordlookup` leem executáveis; `aplib` descompacta | `evb_unpack.py` |
| `resources/unity/site-packages`: UnityPy | 98 | Lê e grava arquivos do Unity | `unity_asset_bridge.py`, `extract_unity_helper.py` |
| `resources/unity/site-packages`: PIL | 122 | Imagens | UnityPy |
| `resources/unity/site-packages`: archspec | 78 | Reconhece o processador | astc_encoder |
| `resources/unity/site-packages`: astc_encoder | 24 | Imagens no formato ASTC | UnityPy |
| `resources/unity/site-packages`: etcpak | 21 | Imagens comprimidas para placa de vídeo | UnityPy |
| `resources/unity/site-packages`: texture2ddecoder | 10 | Decodifica texturas | UnityPy |
| `resources/unity/site-packages`: fmod_toolkit | 10 | Converte sons | UnityPy |
| `resources/unity/site-packages`: pyfmodex | 43 | Biblioteca de som | fmod_toolkit |
| `resources/unity/site-packages`: fsspec | 63 | Acesso a arquivos | UnityPy |
| `resources/unity/site-packages`: attr | 36 | Classes de dados | UnityPy |
| `resources/unity/site-packages`: lz4 | 13 | Descompacta LZ4 | UnityPy |
| `resources/unity/site-packages`: brotli.py | 8 | Descompacta Brotli | UnityPy |
| `resources/unity/site-packages`: dnfile | 17 | Lê DLLs .NET | não confirmei |
| `resources/unity/site-packages`: pefile.py | 12 | Lê executáveis | dnfile |
| `resources/unity/site-packages`: bin | 2 | Comandos instalados junto | instalador do Python |
| `third-party/python/TypeTreeGeneratorAPI` | 4 | Descobre o formato dos objetos do Unity | `unity_bundle_text.py`, `unity_ui.py` |
| `third-party/python/typetreegeneratorapi-…dist-info` | 7 | Ficha e licença da biblioteca acima | instalador do Python |
| `third-party/licenses` | 1 | Licenças de tudo que é de terceiros | o pacote portátil |

## 8. Dados de uso e rascunhos

O programa cria estes arquivos sozinho enquanto você usa. Só contei e identifiquei pela pasta e pelo código que os cria; não abri o conteúdo, porque pode ter texto de jogo e dado pessoal.

| Lugar | Arquivos | Serve para | Pai (quem cria) |
|---|---|---|---|
| `data/update-check.json` | 1 | Última vez que procurou versão nova | `updateCheck.js` |
| `data/openT.json` | 1 | Suas configurações | `cache.js` |
| `data/openT.log` | 1 | Registro do que o programa fez | `loggerManager.js` |
| `data/global_cache.db` | 1 | Traduções já feitas | `cache.js` |
| `data/translation_memory.sqlite` | 1 | Memória de tradução por jogo e idioma | `translationMemory.js` |
| `data/glossary.json` | 1 | Seu glossário | `cache.js` |
| `data/common_translations.json` | 1 | Traduções comuns | `cache.js` |
| `data/capability-matrix.json` | 1 | O que foi provado em cada tipo de jogo | `capabilityEvidenceAggregator.js` |
| `data/owned_processes.json` | 1 | Processos abertos pelo programa | `ownedProcessRegistry.js` |
| `data/provider-cooldowns.json` | 1 | Serviços em pausa | `globalCircuitBreaker.js` |
| `data/runtime_texts.json` | 1 | Textos captados com o jogo aberto | `runtimeTextManager.js` |
| `data/update-check.json` | 1 | Última busca por versão nova | `updateCheck.js` |
| `data/jobs/` | 104 | Trabalhos de tradução e pontos de parada | `jobSystem.js` |
| `data/receipts/` | 8 | Recibos para o `verify` | `verificationReceipt.js` |
| `data/transactions/` | 4 | Diário das gravações | `transactionJournal.js` |
| `data/line-review/` | 2 | Linhas para revisar | `lineReview.js` |
| `data/save-backups/` | 29 | Cópias dos seus saves | `saveBackup.js` |
| `data/sessions/` | 3 | Sessões de jogo aberto | `runtimeSessionManager.js` |
| `data/image-translation/` | 199 | Prévias, cópias e fichas das imagens | `imageTranslationService.js`, `imageRecords.js` |
| `data/evidence/` | 7 | Provas antigas de testes | não achei quem cria hoje; `capabilityEvidenceAggregator.js` lê |
| `gameLib/` | 1 | Ficha de cada jogo da sua biblioteca | `rpcHandlers.js` |
