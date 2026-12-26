# Catálogo: uma ficha para cada arquivo

O guia principal é o [ARQUIVOS.md](ARQUIVOS.md): regras, pastas e onde mexer. Aqui fica o detalhe de cada arquivo.

## Como manter

1. Uma pessoa escreve só `Serve para`, `Como funciona`, `Situação` e `Observação`.
2. O comando `node tools/fileCatalog.js` cria a ficha de um arquivo novo, tira a de um apagado e escreve pai, filhos, testes, avisos e números. Não escreva essas linhas à mão.
3. O teste `docsMatchCode` falha se faltar ficha, se uma linha de tabela se repetir ou se pai, filho ou contagem estiver velho.

## Como ler

- **Pai:** quem chama, abre ou cita o arquivo. **Filho:** o que o arquivo chama, abre ou cita.
- **Situação:** sem esta linha, o arquivo está ativo. Hoje nenhum está marcado para sair.
- **Cuidado:** muitos arquivos dependem dele; uma mudança pequena atinge vários jogos.
- Os títulos trazem o caminho completo. Nas listas aparece só o nome quando ele é único no projeto.

As ligações vêm de uma busca no código. Uma ligação montada só com o programa aberto pode faltar.

## Números

<!-- numeros -->
| Grupo | Arquivos |
|---|---|
| Programa (`src`) | 202 |
| Tela (`ui`) | 25 |
| Testes (`tests`) | 244 |
| Ferramentas e modelos | 44 |
| Guias e skills | 41 |
| Outros | 19 |
| **Total do projeto** | **575** |

São 233 testes. Dos arquivos de `src/`, 43 não são citados por nenhum teste; alguns são testados por meio de outro arquivo.
<!-- fim numeros -->

As bibliotecas de terceiros (seção 7) e os dados de uso (seção 8) não entram na conta: são explicados por pacote ou pasta.

## Arquivos sem pai no programa

Não quer dizer que são inúteis: vários são comandos que uma pessoa roda.

<!-- sem-pai -->
- `resources/javascript/ACORN-LICENSE`: Licença da biblioteca acorn.
- `resources/javascript/acorn-provenance.json`: Origem da acorn.
- `resources/renpy/LICENSE.txt`: Licença das ferramentas de Ren'Py.
- `resources/rpgMakerObservationProbe.js`: Observa textos numa cópia de teste do MV/MZ.
- `resources/unity/xunity_plugin/UltraBatchEndpoint.csproj`: Receita para compilar o plugin.
- `tools/clean-windows/run.ps1`: Abre o Windows Sandbox e testa o pacote.
- `tools/fileCatalog.js`: Mantém o catálogo de arquivos certo.
- `tools/maintenance/project_cleanup.py`: Arquiva sobras do projeto.
- `tools/pluginCorpusAudit.js`: Mede as regras sobre muitos plugins de RPG Maker.
- `tools/reprocessIdentity.js`: Acha linhas de Ren'Py que ficaram iguais ao original.
<!-- fim sem-pai -->

## Arquivos do programa sem teste que os cite

Alguns são testados por meio de outro arquivo. Ao mudar um destes, crie um teste.

<!-- sem-teste -->
- `src/cli/inspection.js`
- `src/core/backup/partialApply.js`
- `src/core/detection/baseEngineAdapter.js`
- `src/core/detection/engineCapabilityMatrix.js`
- `src/core/detection/engineRuntimeTriad.js`
- `src/core/detection/translationRuntimeRouter.js`
- `src/core/images/screenCapture.js`
- `src/core/quality/hierarchicalGlossary.js`
- `src/core/quality/structuredJsonTranslation.js`
- `src/core/quality/untranslatedDetector.js`
- `src/core/quality/visualQAEngine.js`
- `src/core/running/runtimeLogCollector.js`
- `src/core/running/runtimeProbe.js`
- `src/core/running/runtimeSessionManager.js`
- `src/core/running/runtimeTextManager.js`
- `src/core/running/runtimeWatchdog.js`
- `src/engines/electron/overrideFolder.js`
- `src/engines/flash/flashFormat.js`
- `src/engines/gamemaker/dataWinFormat.js`
- `src/engines/godot/embeddedPck.js`
- `src/engines/godot/godotLocalizationProvider.js`
- `src/engines/godot/godot_dialogue_json.py`
- `src/engines/godot/godot_text_scene.py`
- `src/engines/godot/godot_translation.py`
- `src/engines/rpgmaker/languageFiles.js`
- `src/engines/rpgmaker/rgssAdapter.js`
- `src/engines/rpgmaker/rpgMakerRubyHandler.js`
- `src/engines/rpgmaker/translationRegistry.js`
- `src/engines/script/choiceScriptFormat.js`
- `src/engines/script/jsonFormats.js`
- `src/engines/script/kagText.js`
- `src/engines/script/kirikiriFormat.js`
- `src/engines/script/tyranoFormat.js`
- `src/engines/unity/unity_ui.py`
- `src/engines/unreal/unrealHandler.js`
- `src/engines/wolf/wolf_data_bridge.py`
- `src/mediaExtractor/GenericMediaExtractor.js`
- `src/mediaExtractor/RPGMakerMediaExtractor.js`
- `src/mediaExtractor/RenPyMediaExtractor.js`
- `src/mediaExtractor/UnityMediaExtractor.js`
- `src/mediaExtractor/WolfRPGMediaExtractor.js`
- `src/mediaExtractor/extract_rpa_helper.py`
- `src/mediaExtractor/extract_unity_helper.py`
<!-- fim sem-teste -->

## 1. Raiz

### `OpenTranslator`: raiz do projeto

**`.gitignore`**  
Serve para: Lista o que o Git não deve guardar.  
Como funciona: O Git lê sozinho; deixa de fora dados de uso, ferramentas pesadas e rascunhos.  
Pai: nenhum.  
Filhos: nenhum.

**`AGENTS.md`**  
Serve para: Regras para quem mexe no código (pessoas e IAs).  
Como funciona: É só texto: comandos, onde fica cada coisa e o que é proibido.  
Pai: `CLAUDE.md`.  
Filhos: `ARQUIVOS-CATALOGO.md`, `ARQUIVOS.md`, `GUIA-DETALHADO.md`, `INDEX.md`, `PRODUCTION_MANIFEST.md`, `pendencias-antigas.md`, `ENGINE_SUPPORT_MATRIX.md`, `OPENTRANSLATOR_CLI.md`.

**`CHANGELOG.md`**  
Serve para: Histórico das mudanças de cada versão.  
Como funciona: É só texto, atualizado à mão.  
Pai: `package_release.js`, `repoLint.js`.  
Filhos: nenhum.

**`CLAUDE.md`**  
Serve para: Instruções lidas pelo Claude ao abrir o projeto.  
Como funciona: Puxa o AGENTS.md e acrescenta as regras do dono.  
Pai: nenhum.  
Filhos: `AGENTS.md`.

**`LICENSE`**  
Serve para: Licença de uso do projeto.  
Como funciona: Texto jurídico; também vai no pacote.  
Pai: `README.md`.  
Filhos: nenhum.

**`OpenTranslator.exe`**  
Serve para: O programa em que você clica.  
Como funciona: Liga o servidor, abre a janela e fica no ícone perto do relógio; é gerado a partir de `launcher/OpenTranslatorLauncher.cs`.  
Pai: `release.yml`, `OpenTranslatorLauncher.cs`, `package.json`, `inside.ps1`, `package_release.js`, `repoLint.js`.  
Filhos: `server.js`.

**`README.md`**  
Serve para: Página de apresentação no GitHub.  
Como funciona: É só texto.  
Pai: `engineCompatibility.json`, `INDEX.md`.  
Filhos: `LICENSE`, `GUIA-DETALHADO.md`, `INDEX.md`, `PRODUCTION_MANIFEST.md`, `REFERENCIA-RPC.md`, `ENGINE_SUPPORT_MATRIX.md`, `OPENTRANSLATOR_CLI.md`, `TROUBLESHOOTING.md`, `USER_GUIDE.md`, `compatibility.png`, `games.png`, `translate.png`, `package.json`.  
Testes que o conferem: `pipelineLanguageSelection.test.js`.

**`opentranslator.cmd`**  
Serve para: Atalho da linha de comando.  
Como funciona: Abre o `src/cli/main.js` com o Node que vem em `bin/` ou, sem ele, com o do Windows.  
Pai: `main.js`, `package_release.js`, `repoLint.js`.  
Filhos: `main.js`.  
Testes que o conferem: `portablePackage.test.js`.

**`package-lock.json`**  
Serve para: Trava a versão exata de cada biblioteca.  
Como funciona: O `npm ci` lê para instalar sempre as mesmas versões.  
Pai: nenhum.  
Filhos: nenhum.

**`package.json`**  
Serve para: Ficha do projeto: nome, versão, bibliotecas e comandos.  
Como funciona: O npm lê para instalar as bibliotecas e rodar comandos como `npm start` e `npm run verify`.  
Pai: `release.yml`, `verify.yml`, `README.md`, `package_release.js`.  
Filhos: `OpenTranslator.exe`, `server.js`, `tests/index.js`, `package_release.js`, `repoLint.js`, `successAudit.js`, `test_coverage.js`.  
Testes que o conferem: `writeCrash.test.js`, `electronWebBundle.test.js`, `portablePackage.test.js`.

**`server.js`**  
Serve para: Ponto de partida do servidor.  
Como funciona: Define as pastas, liga registros, cache, servidor da tela e servidor dos jogos, recupera gravações interrompidas e cuida do desligamento.  
Pai: `OpenTranslator.exe`, `OpenTranslatorLauncher.cs`, `package.json`, `package_release.js`, `repoLint.js`.  
Filhos: `applyTransaction.js`, `dataHousekeeping.js`, `shutdownCoordinator.js`, `cache.js`, `cheatServer.js`, `httpServer.js`, `loggerManager.js`.  
Testes que o conferem: `http_rpc_security.test.js`, `startupRecovery.test.js`, `auditContracts.test.js`, `fileCatalog.test.js`, `portablePackage.test.js`.

**`skills-lock.json`**  
Serve para: Trava a origem das skills do Claude instaladas no projeto.  
Como funciona: Guarda nome, origem e código de conferência; o programa não usa.  
Pai: `fileCatalog.js`, `project_cleanup.py`, `repoLint.js`.  
Filhos: nenhum.

## 2. Programa (`src`)

### `src/cli`: linha de comando

**`src/cli/afterTranslate.js`**  
Serve para: Confere a tradução logo depois de traduzir.  
Como funciona: Junta `verify` e `smoke` na opção `translate --conferir`.  
Pai: `main.js`.  
Filhos: nenhum.  
Testes que o conferem: `endToEndFlows.test.js`.

**`src/cli/appClient.js`**  
Serve para: Faz a linha de comando usar o aplicativo aberto.  
Como funciona: Procura o servidor na porta local e pede a tradução a ele; se não houver, a CLI faz sozinha.  
Pai: `main.js`.  
Filhos: nenhum.  
Testes que o conferem: `cliAppMode.test.js`.

**`src/cli/inspection.js`**  
Serve para: Resumo rápido da pasta de um jogo.  
Como funciona: Conta arquivos por formato, acha idiomas e imagens candidatas, até 25 mil itens, sem alterar nada.  
Pai: `main.js`, `imageTranslationService.js`, `smokeTest.js`, `rpcHandlers.js`.  
Filhos: nenhum.  
Testes que o conferem: nenhum cita este arquivo.

**`src/cli/main.js`**  
Serve para: A linha de comando inteira.  
Como funciona: Lê o comando (`detect`, `translate`, `verify`, `rollback`…), chama o serviço certo e devolve texto ou JSON com código de saída.  
Pai: `opentranslator.cmd`, `probe.js`, `package_release.js`.  
Filhos: `automationCompatibilityEvidence.json`, `engineCompatibility.json`, `opentranslator.cmd`, `afterTranslate.js`, `appClient.js`, `inspection.js`, `backupManager.js`, `saveBackup.js`, `verificationReceipt.js`, `engineDetector.js`, `engineRegistry.js`, `gameService.js`, `imageFolderTranslation.js`, `jobSystem.js`, `shutdownCoordinator.js`, `leftovers.js`, `gameObservation.js`, `runtimePlugins.js`, `godotRuntimeLayer.js`, `engineCheck.js`, `smokeTest.js`, `installSpeed.js`, `cache.js`, `cheatPanel.js`, `offlineDisabled.js`.  
Testes que o conferem: `mzRuntimeFixture.js`, `renpyVerifyTargetLocale.test.js`, `unityWalkingSpeed.test.js`, `endToEndFlows.test.js`, `pipelineOutcome.test.js` e mais 5.

### `src/core`: centro do programa

**`src/core/gameEngine.js`**  
Serve para: Funções gerais sobre jogos: achar pasta, executável e tipo, backup e scripts Python.  
Como funciona: Reúne rotinas usadas pelo servidor; é um dos arquivos mais antigos e maiores.  
Situação: antigo, mas em uso. Função nova vai no arquivo do assunto, não aqui.  
Pai: `shutdownCoordinator.js`, `rpgMakerAdapter.js`, `rpcHandlers.js`.  
Filhos: `backupManager.js`, `legacyGameRestore.js`, `pluginSafePatcher.js`, `engineDetector.js`, `executableInfo.js`, `renpyCommon.js`, `extractor.js`, `cache.js`, `utils.js`.  
Testes que o conferem: `engineAndRollback.test.js`, `runtimeAuditRegression.test.js`, `dropGameLookup.test.js`.

**`src/core/gameService.js`**  
Serve para: Porta única para traduzir, conferir e desfazer.  
Como funciona: Cria o trabalho, trava o jogo, chama o fluxo de tradução, guarda o progresso e faz a restauração.  
Pai: `main.js`, `httpServer.js`, `rpcHandlers.js`, `probe.js`.  
Filhos: `applyTransaction.js`, `backupManager.js`, `gameMutationLock.js`, `transactionJournal.js`, `engineDetector.js`, `engineRegistry.js`, `strategyPlanner.js`, `imageTranslationService.js`, `diagnosticBundle.js`, `jobCancellation.js`, `jobSystem.js`, `selfTest.js`, `shutdownCoordinator.js`, `lineReview.js`, `translationMemory.js`, `ownedProcessRegistry.js`, `translationPipeline.js`.  
Testes que o conferem: `applyTransaction.test.js`, `recoveryEvidence.test.js`, `restorePreviousTranslations.test.js`, `rpcPartialRestore.test.js`, `startupRecovery.test.js` e mais 8.

**`src/core/translationPipeline.js`**  
Serve para: O passo a passo da tradução.  
Como funciona: Extrai, separa o que já foi traduzido, protege códigos, traduz, confere, grava, relê o disco e dá o resultado final.  
Pai: `gameService.js`.  
Filhos: `applyTransaction.js`, `applyVerifier.js`, `backupManager.js`, `saveBackup.js`, `verificationReceipt.js`, `engineDetector.js`, `engineRegistry.js`, `jobCancellation.js`, `jobPersistence.js`, `globalCircuitBreaker.js`, `codeProtector.js`, `coverageGuarantor.js`, `lineReview.js`, `numberTemplate.js`, `qaEngine.js`, `scriptDetector.js`, `translationAccounting.js`, `translationCertificate.js`, `translationMemory.js`, `translationQuality.js`, `cache.js`, `buildUniverse.js`, `reviewExtraction.js`, `fixRules.js`, `glossaryTerms.js`, `nameBoxNames.js`, `nameGlossary.js`, `offlineDisabled.js`, `protectedTextRetry.js`, `translator.js`, `uiTerms.js`.  
Testes que o conferem: `formatFixture.js`, `applyVerification.test.js`, `partialApplicationPolicy.test.js`, `partialWriteReport.test.js`, `pipelineTransaction.test.js` e mais 21.

### `src/core/backup`: gravação segura, cópias e restauração

**`src/core/backup/applyContract.js`**  
Serve para: Contrato que todo leitor cumpre ao gravar.  
Como funciona: Lista antes os arquivos que serão alterados, impede sair da pasta do jogo e calcula o código de cada um.  
Pai: `applyTransaction.js`, `stagingPolicy.js`, `cocos2dxAdapter.js`, `cocosCreatorAdapter.js`, `pixelGameProject.js`, `pixelGameResources.js`, `constructAdapter.js`, `defoldAdapter.js`, `gameMakerAdapter.js`, `gdevelopAdapter.js`, `genericAdapter.js`, `documentAdapter.js`, `unrealAdapter.js`.  
Filhos: `applyTransaction.js`.  
Testes que o conferem: `applyContainmentAlias.test.js`, `applyContract.test.js`, `applyPathContainment.test.js`.

**`src/core/backup/applyTransaction.js`**  
Serve para: Gravação "tudo ou nada".  
Como funciona: Copia, grava, confere e confirma; se algo falhar ou o programa cair, devolve os arquivos originais.  
Pai: `server.js`, `applyContract.js`, `backupManager.js`, `gameService.js`, `translationPipeline.js`.  
Filhos: `applyContract.js`, `gameMutationLock.js`, `transactionJournal.js`.  
Testes que o conferem: `applyContract.test.js`, `applyTransaction.test.js`, `crashRecoveryRefusals.test.js`, `pipelineTransaction.test.js`, `startupRecovery.test.js` e mais 5.

**`src/core/backup/applyVerifier.js`**  
Serve para: Confere no disco se a tradução foi mesmo gravada.  
Como funciona: Lê o jogo de novo e compara com o que deveria estar lá.  
Pai: `verificationReceipt.js`, `translationPipeline.js`.  
Filhos: nenhum.  
Testes que o conferem: `applyVerification.test.js`, `compatibilityRepair.test.js`, `electronOverrideFolder.test.js`, `electronWebBundle.test.js`, `godotDialogicLines.test.js` e mais 5.

**`src/core/backup/backupManager.js`**  
Serve para: Cria e restaura os backups.  
Como funciona: Cada sessão tem identidade, lista de arquivos e código SHA-256, conferidos antes de restaurar.  
Cuidado: 23 arquivos dependem dele. Rode os testes de todos antes de enviar.  
Pai: `main.js`, `pluginSafePatcher.js`, `gameEngine.js`, `gameService.js`, `jobSystem.js`, `leftovers.js`, `translationPipeline.js`, `cocos2dxAdapter.js`, `cocosCreatorAdapter.js`, `constructAdapter.js`, `defoldAdapter.js`, `electronAdapter.js`, `gameMakerAdapter.js`, `gdevelopAdapter.js`, `genericAdapter.js`, `godotAdapter.js`, `renpyAdapter.js`, `rgssAdapter.js`, `rpgMakerAdapter.js`, `documentAdapter.js`, `unityAdapter.js`, `unrealAdapter.js`, `wolfAdapter.js`.  
Filhos: `applyTransaction.js`, `partialApply.js`.  
Testes que o conferem: `backupRefusals.test.js`, `backupSessionIntegrity.test.js`, `backupSessionOrder.test.js`, `recoveryEvidence.test.js`, `restorePreviousTranslations.test.js` e mais 4.

**`src/core/backup/gameMutationLock.js`**  
Serve para: Impede duas operações no mesmo jogo.  
Como funciona: Cria um arquivo-trava com o processo dono; só é liberado se for provado que o dono já fechou.  
Pai: `applyTransaction.js`, `gameService.js`, `imageTranslationService.js`.  
Filhos: `ownedProcessRegistry.js`.  
Testes que o conferem: `gameMutationLockRecovery.test.js`, `recoveryEvidence.test.js`, `startupRecovery.test.js`, `backgroundJobLifecycle.test.js`, `automationCli.test.js`.

**`src/core/backup/legacyGameRestore.js`**  
Serve para: Backup e restauração no formato antigo.  
Como funciona: Monta a restauração numa pasta temporária, confere e só então troca.  
Situação: antigo, mas em uso: restaura backups de versões velhas. Não apague.  
Pai: `gameEngine.js`.  
Filhos: nenhum.  
Testes que o conferem: `legacyGameRestore.test.js`, `shutdownHttp.test.js`.

**`src/core/backup/partialApply.js`**  
Serve para: Relatório honesto de gravação parcial.  
Como funciona: Anota arquivos gravados, com falha e pulados, para nunca chamar parcial de completo.  
Pai: `backupManager.js`, `cocos2dxAdapter.js`, `cocosCreatorAdapter.js`, `constructAdapter.js`, `defoldAdapter.js`, `electronAdapter.js`, `gameMakerAdapter.js`, `gdevelopAdapter.js`, `genericAdapter.js`, `godotAdapter.js`, `renpyInjector.js`, `rpgMakerAdapter.js`, `unityAdapter.js`, `unrealAdapter.js`.  
Filhos: nenhum.  
Testes que o conferem: nenhum cita este arquivo.

**`src/core/backup/pluginSafePatcher.js`**  
Serve para: Troca textos dentro de plugins JavaScript do RPG Maker.  
Como funciona: Separa o código em peças, muda só textos exibidos e confere se o plugin continua válido.  
Pai: `gameEngine.js`.  
Filhos: `backupManager.js`.  
Testes que o conferem: `plugin_rollback.test.js`, `plugin_safe_patch.test.js`, `plugin_string_extraction.test.js`, `plugin_syntax_validation.test.js`.

**`src/core/backup/saveBackup.js`**  
Serve para: Copia os saves antes de traduzir.  
Como funciona: Guarda as últimas cópias em `data/save-backups`, fora da pasta do jogo.  
Pai: `main.js`, `translationPipeline.js`.  
Filhos: nenhum.  
Testes que o conferem: `saveBackup.test.js`.

**`src/core/backup/stagingPolicy.js`**  
Serve para: Garante que testes não toquem no jogo original.  
Como funciona: Trabalha numa cópia e compara os códigos do original antes e depois.  
Pai: `rpcHandlers.js`.  
Filhos: `applyContract.js`.  
Testes que o conferem: `stagingAuditSafety.test.js`.

**`src/core/backup/transactionJournal.js`**  
Serve para: Diário das gravações.  
Como funciona: Escreve cada passo em `data/transactions`; é ele que permite desfazer depois de uma queda.  
Pai: `applyTransaction.js`, `gameService.js`.  
Filhos: nenhum.  
Testes que o conferem: `applyTransaction.test.js`, `recoveryEvidence.test.js`, `startupRecovery.test.js`, `txBackupRecovery.test.js`, `constructTransaction.test.js` e mais 1.

**`src/core/backup/verificationReceipt.js`**  
Serve para: Recibo da tradução para o comando `verify`.  
Como funciona: Guarda só códigos de conferência de cada texto, nunca o texto.  
Pai: `main.js`, `translationPipeline.js`.  
Filhos: `applyVerifier.js`.  
Testes que o conferem: `verificationReceipt.test.js`.

### `src/core/detection`: reconhecer o tipo de jogo

**`src/core/detection/baseEngineAdapter.js`**  
Serve para: Modelo que todo leitor de jogo segue.  
Como funciona: Define os métodos comuns: detectar, extrair, validar, gravar e desfazer.  
Cuidado: 16 arquivos dependem dele. Rode os testes de todos antes de enviar.  
Pai: `cocos2dxAdapter.js`, `cocosCreatorAdapter.js`, `constructAdapter.js`, `defoldAdapter.js`, `electronAdapter.js`, `gameMakerAdapter.js`, `gdevelopAdapter.js`, `genericAdapter.js`, `godotAdapter.js`, `renpyAdapter.js`, `rgssAdapter.js`, `rpgMakerAdapter.js`, `documentAdapter.js`, `unityAdapter.js`, `unrealAdapter.js`, `wolfAdapter.js`.  
Filhos: `UberWolfCli.exe`, `engineDetector.js`.  
Testes que o conferem: nenhum cita este arquivo.

**`src/core/detection/engineCapabilityMatrix.js`**  
Serve para: Tabela do que cada leitor sabe fazer.  
Como funciona: Pergunta a cada leitor registrado e separa "existe no código" de "foi provado".  
Pai: `rpcHandlers.js`.  
Filhos: `engineCompatibility.json`.  
Testes que o conferem: nenhum cita este arquivo.

**`src/core/detection/engineDetector.js`**  
Serve para: Descobre com qual programa o jogo foi feito.  
Como funciona: Procura sinais: pastas, DLLs, arquivos próprios e marcas dentro do executável.  
Pai: `main.js`, `baseEngineAdapter.js`, `gameEngine.js`, `gameService.js`, `leftovers.js`, `translationPipeline.js`, `src/mediaExtractor/index.js`, `rpcHandlers.js`.  
Filhos: `executableInfo.js`, `flashFormat.js`, `embeddedPck.js`, `choiceScriptFormat.js`, `jsonFormats.js`, `tyranoFormat.js`.  
Testes que o conferem: `formatFixture.js`, `engine_detection.test.js`, `engineAndRollback.test.js`, `recoveryEvidence.test.js`, `writeCrash.test.js` e mais 12.

**`src/core/detection/engineRegistry.js`**  
Serve para: Lista de todos os leitores de jogo.  
Como funciona: Registra cada leitor e entrega o certo para o jogo detectado.  
Pai: `main.js`, `gameService.js`, `selfTest.js`, `leftovers.js`, `translationPipeline.js`.  
Filhos: `cocos2dxAdapter.js`, `cocosCreatorAdapter.js`, `constructAdapter.js`, `defoldAdapter.js`, `electronAdapter.js`, `flashFormat.js`, `gameMakerAdapter.js`, `gdevelopAdapter.js`, `genericAdapter.js`, `godotAdapter.js`, `renpyAdapter.js`, `rgssAdapter.js`, `rpgMakerAdapter.js`, `choiceScriptFormat.js`, `documentAdapter.js`, `jsonFormats.js`, `kirikiriFormat.js`, `tyranoFormat.js`, `unityAdapter.js`, `unrealAdapter.js`, `wolfAdapter.js`.  
Testes que o conferem: `formatFixture.js`, `partialApplicationPolicy.test.js`, `recoveryEvidence.test.js`, `writeCrash.test.js`, `engineProof.test.js` e mais 4.

**`src/core/detection/engineRoutingGuard.js`**  
Serve para: Impede usar diagnóstico de um tipo de jogo em outro.  
Como funciona: Compara o tipo do jogo com o do diagnóstico e bloqueia se não bater.  
Pai: `renpyAppDataResolver.js`, `rpcHandlers.js`.  
Filhos: nenhum.  
Testes que o conferem: `engine_diagnostic_routing.test.js`, `engine_launch_routing.test.js`, `engine_routing_all_engines.test.js`.

**`src/core/detection/engineRuntimeTriad.js`**  
Serve para: Separa engine, modo de execução e sistema de texto.  
Como funciona: Combina os sinais encontrados, por exemplo Unity + Mono + TextMeshPro.  
Pai: `rpcHandlers.js`.  
Filhos: nenhum.  
Testes que o conferem: nenhum cita este arquivo.

**`src/core/detection/executableInfo.js`**  
Serve para: Lê dados de um `.exe`.  
Como funciona: Descobre 32, 64 bits ou ARM e a versão, sem executar o arquivo.  
Pai: `engineDetector.js`, `gameEngine.js`.  
Filhos: nenhum.  
Testes que o conferem: `executableCompatibility.test.js`.

**`src/core/detection/strategyPlanner.js`**  
Serve para: Escolhe como traduzir cada jogo.  
Como funciona: Avalia capacidades e riscos e classifica cada caminho como pronto, experimental ou bloqueado.  
Pai: `gameService.js`.  
Filhos: nenhum.  
Testes que o conferem: `recoveryEvidence.test.js`, `backgroundJobLifecycle.test.js`.

**`src/core/detection/translationRuntimeRouter.js`**  
Serve para: Escolhe a melhor estratégia e explica o motivo.  
Como funciona: Junta tipo de jogo, modo de execução e sistema de texto e devolve a escolha com os limites.  
Pai: `rpcHandlers.js`.  
Filhos: nenhum.  
Testes que o conferem: nenhum cita este arquivo.

### `src/core/images`: tradução de imagens

**`src/core/images/imageFolderTranslation.js`**  
Serve para: Traduz uma pasta de imagens soltas.  
Como funciona: Usa um processo Python para ler e redesenhar; o resultado vai para uma pasta nova.  
Pai: `main.js`.  
Filhos: `visual_pages.py`, `imageRecords.js`, `imageTranslationService.js`, `cache.js`, `offlineDisabled.js`, `translator.js`.  
Testes que o conferem: `imageFolderTranslation.test.js`.

**`src/core/images/imageRecords.js`**  
Serve para: Guarda o que se sabe de cada imagem.  
Como funciona: Um só arquivo, `data/image-translation/records.sqlite`, no lugar de uma ficha por imagem.  
Pai: `imageFolderTranslation.js`, `imageTranslationService.js`.  
Filhos: nenhum.  
Testes que o conferem: `imageFolderTranslation.test.js`, `imageRecords.test.js`, `imageTranslationEncrypted.test.js`, `dataHousekeeping.test.js`, `endToEndFlows.test.js`.

**`src/core/images/imageTranslationService.js`**  
Serve para: Traduz imagens de um jogo.  
Como funciona: Lista as imagens, lê o texto, traduz, cria a prévia, espera a revisão e aplica com backup.  
Pai: `gameService.js`, `imageFolderTranslation.js`, `dataHousekeeping.js`, `gameObservation.js`, `rpcHandlers.js`.  
Filhos: `visual_localization.py`, `visual_ocr.py`, `inspection.js`, `gameMutationLock.js`, `imageRecords.js`, `shutdownCoordinator.js`, `nativeTextData.js`, `cache.js`, `offlineDisabled.js`, `translator.js`, `pythonResolver.js`.  
Testes que o conferem: `imageFolderTranslation.test.js`, `imageRecords.test.js`, `imageTranslation.test.js`, `imageTranslationEncrypted.test.js`, `dataHousekeeping.test.js` e mais 2.

**`src/core/images/screenCapture.js`**  
Serve para: Tira uma foto da tela ou janela.  
Como funciona: Usa o Windows; se não der, diz que não conseguiu em vez de inventar.  
Pai: `rpcHandlers.js`.  
Filhos: nenhum.  
Testes que o conferem: nenhum cita este arquivo.

### `src/core/jobs`: andamento dos trabalhos

**`src/core/jobs/dataHousekeeping.js`**  
Serve para: Faxina automática da pasta `data`.  
Como funciona: Ao ligar, tira trabalhos, recibos e cópias antigas, guardando o que ainda serve para desfazer.  
Pai: `server.js`.  
Filhos: `imageTranslationService.js`.  
Testes que o conferem: `dataHousekeeping.test.js`.

**`src/core/jobs/diagnosticBundle.js`**  
Serve para: Monta um relatório de diagnóstico.  
Como funciona: Junta dados do sistema e esconde senhas e chaves.  
Pai: `gameService.js`.  
Filhos: `selfTest.js`.  
Testes que o conferem: `recoveryEvidence.test.js`, `backgroundJobLifecycle.test.js`.

**`src/core/jobs/jobCancellation.js`**  
Serve para: Cancela uma tradução sem parar as outras.  
Como funciona: Cada trabalho tem um sinal próprio, consultado em pontos seguros.  
Pai: `gameService.js`, `providerGateway.js`, `translationPipeline.js`, `translator.js`.  
Filhos: `shutdownCoordinator.js`.  
Testes que o conferem: `backgroundJobLifecycle.test.js`.

**`src/core/jobs/jobPersistence.js`**  
Serve para: Salva o ponto em que a tradução parou.  
Como funciona: Grava e lê arquivos de trabalho para poder continuar depois.  
Pai: `translationPipeline.js`.  
Filhos: nenhum.  
Testes que o conferem: `job_persistence_117k_realistic.test.js`, `provider_resume.test.js`, `translation_resume.test.js`.

**`src/core/jobs/jobSystem.js`**  
Serve para: Controla o estado de cada trabalho.  
Como funciona: Criado, traduzindo, gravando, pronto, pausado ou com falha, tudo salvo em `data/jobs`.  
Pai: `main.js`, `gameService.js`, `rpcHandlers.js`.  
Filhos: `backupManager.js`.  
Testes que o conferem: `recoveryEvidence.test.js`, `backgroundJobLifecycle.test.js`, `jobFinishMessage.test.js`, `automationCli.test.js`, `targetLanguageContract.test.js`.

**`src/core/jobs/logDeduplicator.js`**  
Serve para: Evita milhares de avisos iguais.  
Como funciona: Conta as repetições e mostra um resumo.  
Pai: `translator.js`.  
Filhos: nenhum.  
Testes que o conferem: `log_deduplication.test.js`.

**`src/core/jobs/selfTest.js`**  
Serve para: Autoteste do programa.  
Como funciona: Confere Node, Python, SQLite, leitores, a proteção dos códigos do jogo e a pausa quando o serviço recusa pedidos. Usa as mesmas peças da tradução.  
Pai: `gameService.js`, `diagnosticBundle.js`.  
Filhos: `engineRegistry.js`, `globalCircuitBreaker.js`, `codeProtector.js`, `qaEngine.js`, `translationMemory.js`.  
Testes que o conferem: `placeholder_preservation.test.js`, `recoveryEvidence.test.js`, `backgroundJobLifecycle.test.js`.

**`src/core/jobs/shutdownCoordinator.js`**  
Serve para: Desliga tudo na ordem certa.  
Como funciona: Cancela pedidos, espera gravações, restaura o que falta e fecha os servidores.  
Pai: `server.js`, `main.js`, `gameService.js`, `imageTranslationService.js`, `jobCancellation.js`, `cheatServer.js`, `httpServer.js`, `rpcHandlers.js`, `package_release.js`.  
Filhos: `gameEngine.js`, `translationMemory.js`, `ownedProcessRegistry.js`, `cache.js`, `cheatServer.js`, `httpServer.js`.  
Testes que o conferem: `backgroundJobLifecycle.test.js`, `runtimeAuditRegression.test.js`, `shutdownHttp.test.js`, `shutdownLifecycle.test.js`, `portablePackage.test.js` e mais 1.

### `src/core/providers`: controle dos serviços de tradução

**`src/core/providers/globalCircuitBreaker.js`**  
Serve para: Para de insistir num serviço que bloqueou.  
Como funciona: Marca o serviço como em pausa e, no fim, libera um só pedido de teste.  
Pai: `selfTest.js`, `providerGateway.js`, `translationPipeline.js`, `rpcHandlers.js`, `translator.js`.  
Filhos: nenhum.  
Testes que o conferem: `circuit_breaker_100_workers.test.js`, `placeholder_preservation.test.js`, `provider_bypass_prevention.test.js`, `provider_circuit_half_open.test.js`, `provider_failover_strict.test.js` e mais 12.

**`src/core/providers/providerErrorClassifier.js`**  
Serve para: Entende o erro de um serviço.  
Como funciona: Separa bloqueio, chave errada, queda de rede e erro do servidor pelo código HTTP.  
Pai: `providerGateway.js`, `translator.js`.  
Filhos: nenhum.  
Testes que o conferem: `provider_error_classifier.test.js`, `test_text_chunking_and_provider_resilience.test.js`, `googleAdaptiveBatch.test.js`, `persistentProviderPause.test.js`, `providerClassifierStatus.test.js` e mais 1.

**`src/core/providers/providerGateway.js`**  
Serve para: Porta única para os serviços de tradução.  
Como funciona: Confere a pausa e o intervalo entre pedidos antes de deixar sair.  
Pai: `providerHttp.js`, `translator.js`.  
Filhos: `jobCancellation.js`, `globalCircuitBreaker.js`, `providerErrorClassifier.js`.  
Testes que o conferem: `provider_bypass_prevention.test.js`, `provider_failover_strict.test.js`, `googleAdaptiveBatch.test.js`, `googlePacing.test.js`, `googleProviderFailureModes.test.js` e mais 7.

**`src/core/providers/providerHttp.js`**  
Serve para: Faz os pedidos pela internet.  
Como funciona: Toda chamada passa por aqui e pela porta única, com limite de tempo e cancelamento.  
Pai: `translator.js`.  
Filhos: `providerGateway.js`.  
Testes que o conferem: `anthropicProviderConfig.test.js`, `explicitProviderChoice.test.js`, `papagoBatchSplit.test.js`, `persistentProviderPause.test.js`, `providerGatewayEnforcement.test.js` e mais 4.

### `src/core/quality`: qualidade dos textos

**`src/core/quality/codeProtector.js`**  
Serve para: Protege os códigos do jogo dentro do texto.  
Como funciona: Troca `\V[1]` e parecidos por marcadores antes de traduzir e devolve depois.  
Cuidado: 28 arquivos dependem dele. Rode os testes de todos antes de enviar.  
Pai: `selfTest.js`, `coverageGuarantor.js`, `qaEngine.js`, `textChunker.js`, `runtimeTextManager.js`, `translationPipeline.js`, `cocos2dxAdapter.js`, `cocosCreatorAdapter.js`, `constructAdapter.js`, `defoldAdapter.js`, `electronAdapter.js`, `gameMakerAdapter.js`, `gdevelopAdapter.js`, `genericAdapter.js`, `godotAdapter.js`, `renpyAdapter.js`, `renpyExtractor.js`, `renpyTranslator.js`, `renpyValidator.js`, `rgssAdapter.js`, `rpgMakerAdapter.js`, `documentAdapter.js`, `unityAdapter.js`, `unrealAdapter.js`, `wolfAdapter.js`, `papagoBatchPlan.js`, `protectedTextRetry.js`, `translator.js`.  
Filhos: `qaEngine.js`.  
Testes que o conferem: `placeholder_preservation.test.js`, `unity_code_protector.test.js`, `nameBoxNames.test.js`, `rpgmakerNameBoxCodes.test.js`, `rpgmakerSymbolCodes.test.js` e mais 7.

**`src/core/quality/coverageGuarantor.js`**  
Serve para: Procura textos que ficaram sem traduzir.  
Como funciona: Compara com tudo que foi extraído e tenta uma segunda vez.  
Pai: `translationPipeline.js`.  
Filhos: `codeProtector.js`, `qaEngine.js`, `scriptDetector.js`, `translationMemory.js`, `cache.js`, `translator.js`.  
Testes que o conferem: `test_coverage_guarantor_and_cache_integrity.test.js`, `automationCli.test.js`, `coverageTruth.test.js`, `interjectionRule.test.js`, `oneEchoSettles.test.js` e mais 1.

**`src/core/quality/displayTextClassifier.js`**  
Serve para: Separa texto visível de nome interno ou código.  
Como funciona: Analisa a forma do texto e o lugar de onde veio.  
Pai: `textClassifier.js`, `dataWinFormat.js`, `renpyExtractor.js`, `il2cppFormat.js`.  
Filhos: nenhum.  
Testes que o conferem: `displayTextClassification.test.js`, `unspacedUnicodeText.test.js`.

**`src/core/quality/hierarchicalGlossary.js`**  
Serve para: Glossários por nível.  
Como funciona: O termo do projeto vale mais que o do plugin, do jogo, da engine e o geral.  
Pai: `rpcHandlers.js`.  
Filhos: nenhum.  
Testes que o conferem: nenhum cita este arquivo.

**`src/core/quality/leftovers.js`**  
Serve para: Comando `sobras`: o que ficou no idioma original.  
Como funciona: Conta por lugar e por motivo, sem mostrar o texto.  
Pai: `main.js`.  
Filhos: `backupManager.js`, `engineDetector.js`, `engineRegistry.js`, `languageFiles.js`, `nativeTextData.js`, `pluginAnnotations.js`, `pluginTextData.js`.  
Testes que o conferem: `rpgLanguageFiles.test.js`, `rpgTranslationRegistry.test.js`, `leftovers.test.js`.

**`src/core/quality/lineReview.js`**  
Serve para: Corrigir uma linha pelo aplicativo.  
Como funciona: Guarda as linhas de cada tradução; a correção do usuário vale mais que qualquer serviço.  
Pai: `gameService.js`, `translationPipeline.js`.  
Filhos: `qaEngine.js`, `scriptDetector.js`, `translationQuality.js`.  
Testes que o conferem: `textCheckRules.test.js`.

**`src/core/quality/nonGameDocuments.js`**  
Serve para: Reconhece manuais, licenças e registros.  
Como funciona: Olha o nome do arquivo para não traduzir o que o jogo não mostra.  
Pai: `genericAdapter.js`.  
Filhos: nenhum.  
Testes que o conferem: `nonGameInputs.test.js`.

**`src/core/quality/numberTemplate.js`**  
Serve para: Aproveita traduções que só mudam o número.  
Como funciona: Troca números por espaços, aprende um modelo e preenche as outras linhas.  
Pai: `translationPipeline.js`.  
Filhos: nenhum.  
Testes que o conferem: `numberTemplate.test.js`.

**`src/core/quality/placeholderIntegrityValidator.js`**  
Serve para: Confere se nenhuma variável sumiu.  
Como funciona: Compara `{0}`, `%s`, tags e códigos do original com os da tradução.  
Pai: `structuredJsonTranslation.js`, `compiledLocalization.js`, `serializedLabels.js`, `godotAdapter.js`, `rgssAdapter.js`, `documentAdapter.js`, `protectedTextRetry.js`, `test_coverage.js`.  
Filhos: nenhum.  
Testes que o conferem: `placeholderInputTypes.test.js`, `placeholderMultiplicity.test.js`.

**`src/core/quality/qaEngine.js`**  
Serve para: Reprova traduções com defeito técnico.  
Como funciona: Checa texto vazio, marcador perdido e códigos a mais ou a menos.  
Pai: `selfTest.js`, `codeProtector.js`, `coverageGuarantor.js`, `lineReview.js`, `translationPipeline.js`, `pixelGameProject.js`, `protectedTextRetry.js`.  
Filhos: `codeProtector.js`, `translationQuality.js`.  
Testes que o conferem: `nativeMessageBlocks.test.js`, `qaDecisionBranches.test.js`, `textCheckRules.test.js`, `textToGame.test.js`, `translationRepetition.test.js`.

**`src/core/quality/scriptDetector.js`**  
Serve para: Descobre o idioma pela escrita.  
Como funciona: Conta letras de cada alfabeto e decide se o texto foi mesmo traduzido.  
Pai: `coverageGuarantor.js`, `lineReview.js`, `translationPipeline.js`, `overrideFolder.js`, `rpgMakerAdapter.js`, `runtimeLayer.js`, `cache.js`, `providerRotation.js`, `translator.js`, `reprocessIdentity.js`.  
Filhos: nenhum.  
Testes que o conferem: `rpgLanguageFiles.test.js`, `unityNamedPlaceholders.test.js`, `providerRotation.test.js`, `coverageTruth.test.js`, `identityReprocessCycle.test.js` e mais 5.

**`src/core/quality/structuredJsonTranslation.js`**  
Serve para: Grava traduções em arquivos JSON.  
Como funciona: Prepara todos antes de escrever qualquer um e recusa se o original mudou.  
Pai: `constructAdapter.js`, `gdevelopAdapter.js`.  
Filhos: `placeholderIntegrityValidator.js`, `translationQuality.js`.  
Testes que o conferem: nenhum cita este arquivo.

**`src/core/quality/textChunker.js`**  
Serve para: Divide textos longos.  
Como funciona: Corta em parágrafos e frases sem quebrar códigos e depois junta.  
Pai: `translator.js`.  
Filhos: `codeProtector.js`.  
Testes que o conferem: `test_text_chunking_and_provider_resilience.test.js`, `textToGame.test.js`.

**`src/core/quality/textClassifier.js`**  
Serve para: Diz o que não deve ser traduzido.  
Como funciona: Marca caminho, endereço, código e identificador.  
Pai: `runtimeTextManager.js`, `genericAdapter.js`.  
Filhos: `displayTextClassifier.js`.  
Testes que o conferem: `unspacedUnicodeText.test.js`.

**`src/core/quality/translationAccounting.js`**  
Serve para: Conta de textos que tem de fechar.  
Como funciona: Traduzidos, do cache, com falha e pendentes precisam somar o total.  
Pai: `translationPipeline.js`.  
Filhos: nenhum.  
Testes que o conferem: `completion_state.test.js`, `job_persistence_117k_realistic.test.js`, `translation_accounting.test.js`, `translation_accounting_realistic.test.js`, `unit_of_count_consistency.test.js`.

**`src/core/quality/translationCertificate.js`**  
Serve para: Resultado final da tradução.  
Como funciona: Só diz "concluída" se os números e a conferência no disco permitirem.  
Pai: `translationPipeline.js`.  
Filhos: nenhum.  
Testes que o conferem: `applyVerification.test.js`, `pipelineOutcome.test.js`, `providerPauseResume.test.js`, `certificateCoherence.test.js`, `translationCertificate.test.js` e mais 1.

**`src/core/quality/translationMemory.js`**  
Serve para: Lembra traduções já feitas.  
Como funciona: Guarda em `data/translation_memory.sqlite`, separadas por jogo, engine e idioma.  
Pai: `gameService.js`, `selfTest.js`, `shutdownCoordinator.js`, `coverageGuarantor.js`, `runtimeTextManager.js`, `translationPipeline.js`, `rpgMakerAdapter.js`.  
Filhos: `translationQuality.js`.  
Testes que o conferem: `test_coverage_guarantor_and_cache_integrity.test.js`, `frontendPolicy.test.js`, `partialApplicationPolicy.test.js`, `recoveryEvidence.test.js`, `constructTransaction.test.js` e mais 17.

**`src/core/quality/translationQuality.js`**  
Serve para: Conserta e reprova erros comuns dos tradutores.  
Como funciona: Devolve símbolos perdidos e detecta repetição e frase faltando.  
Pai: `lineReview.js`, `qaEngine.js`, `structuredJsonTranslation.js`, `translationMemory.js`, `translationPipeline.js`, `compiledLocalization.js`, `serializedLabels.js`, `godotAdapter.js`, `renpyInjector.js`, `cache.js`, `translator.js`.  
Filhos: nenhum.  
Testes que o conferem: `rpgmakerPluginSettingKeys.test.js`, `rotationQualityFallback.test.js`, `leadingMarkerQuality.test.js`, `missingSentenceQuality.test.js`, `textCheckRules.test.js` e mais 1.

**`src/core/quality/untranslatedDetector.js`**  
Serve para: Detecta texto provavelmente não traduzido.  
Como funciona: Usa alfabeto e palavras comuns e gera um resumo.  
Pai: `visualQAEngine.js`, `rpcHandlers.js`.  
Filhos: nenhum.  
Testes que o conferem: nenhum cita este arquivo.

**`src/core/quality/visualQAEngine.js`**  
Serve para: Checagem visual automática.  
Como funciona: Procura tela preta, travamento, erro e texto cortado.  
Pai: `rpcHandlers.js`.  
Filhos: `untranslatedDetector.js`.  
Testes que o conferem: nenhum cita este arquivo.

### `src/core/running`: jogo aberto

**`src/core/running/gameObservation.js`**  
Serve para: Compara o que aparece no jogo com o esperado.  
Como funciona: Captura a janela, lê o texto e diz se está traduzido, igual ao original ou não visto.  
Pai: `compare-runtime-text.js`, `diagnose-untranslated-ui.js`, `observe-game.js`, `main.js`.  
Filhos: `captureGameWindow.ps1`, `imageTranslationService.js`, `cache.js`, `offlineDisabled.js`, `translator.js`.  
Testes que o conferem: `gameObservation.test.js`, `offlineDisabled.test.js`.

**`src/core/running/ownedProcessRegistry.js`**  
Serve para: Prova que um processo é do OpenTranslator.  
Como funciona: Guarda número, hora de início e caminho; na dúvida, não encerra.  
Pai: `gameMutationLock.js`, `gameService.js`, `shutdownCoordinator.js`, `runtimeSessionManager.js`, `rpcHandlers.js`.  
Filhos: `stop-owned-process.ps1`.  
Testes que o conferem: `owned_process_security.test.js`, `recoveryEvidence.test.js`, `backgroundJobLifecycle.test.js`, `runtimeAuditRegression.test.js`, `shutdownLifecycle.test.js`.

**`src/core/running/runtimeLogCollector.js`**  
Serve para: Junta os registros de um jogo aberto.  
Como funciona: Organiza as mensagens por sessão e tipo.  
Pai: `runtimeSessionManager.js`.  
Filhos: nenhum.  
Testes que o conferem: nenhum cita este arquivo.

**`src/core/running/runtimePlugins.js`**  
Serve para: Diz quais plugins nossos estão no jogo.  
Como funciona: Compara com os modelos e marca como atual ou antigo.  
Pai: `main.js`.  
Filhos: nenhum.  
Testes que o conferem: `runtimePlugins.test.js`.

**`src/core/running/runtimeProbe.js`**  
Serve para: Examina um processo em execução.  
Como funciona: Lê módulos, janela e tipo e dá um grau de certeza.  
Pai: `rpcHandlers.js`.  
Filhos: nenhum.  
Testes que o conferem: nenhum cita este arquivo.

**`src/core/running/runtimeSessionManager.js`**  
Serve para: Controla uma sessão de jogo aberto.  
Como funciona: Passa por estados definidos, do preparo à limpeza.  
Pai: `rpcHandlers.js`.  
Filhos: `ownedProcessRegistry.js`, `runtimeLogCollector.js`, `runtimeWatchdog.js`.  
Testes que o conferem: nenhum cita este arquivo.

**`src/core/running/runtimeTextManager.js`**  
Serve para: Textos captados com o jogo aberto.  
Como funciona: Classifica, traduz, guarda e evita traduzir em círculo.  
Pai: `cheatServer.js`, `rpcHandlers.js`.  
Filhos: `codeProtector.js`, `textClassifier.js`, `translationMemory.js`.  
Testes que o conferem: nenhum cita este arquivo.

**`src/core/running/runtimeWatchdog.js`**  
Serve para: Vigia se o jogo travou.  
Como funciona: Espera sinais de vida e avisa quando eles param.  
Pai: `runtimeSessionManager.js`.  
Filhos: nenhum.  
Testes que o conferem: nenhum cita este arquivo.

### `src/engines`: leitores de jogos

**`src/engines/rollbackResult.js`**  
Serve para: Relatório honesto ao desfazer.  
Como funciona: Só lista arquivos que o backup confirmou ter restaurado.  
Cuidado: 16 arquivos dependem dele. Rode os testes de todos antes de enviar.  
Pai: `cocos2dxAdapter.js`, `cocosCreatorAdapter.js`, `constructAdapter.js`, `defoldAdapter.js`, `electronAdapter.js`, `gameMakerAdapter.js`, `gdevelopAdapter.js`, `genericAdapter.js`, `godotAdapter.js`, `renpyAdapter.js`, `rgssAdapter.js`, `rpgMakerAdapter.js`, `documentAdapter.js`, `unityAdapter.js`, `unrealAdapter.js`, `wolfAdapter.js`.  
Filhos: nenhum.  
Testes que o conferem: `engineAndRollback.test.js`.

### `src/engines/cocos`

**`src/engines/cocos/cocos2dxAdapter.js`**  
Serve para: Lê e grava jogos Cocos2d-x.  
Como funciona: Trata `plist`, `strings` e JSON, decodificando na leitura e codificando na gravação.  
Pai: `engineRegistry.js`.  
Filhos: `applyContract.js`, `backupManager.js`, `partialApply.js`, `baseEngineAdapter.js`, `codeProtector.js`, `pixelGameProject.js`, `pixelGameResources.js`, `rollbackResult.js`.  
Testes que o conferem: `adapterBackupGate.test.js`, `pipelineTransaction.test.js`, `adapterRuntimeContract.test.js`, `pixelGameProject.test.js`, `textReplacementSafety.test.js`.

**`src/engines/cocos/cocosCreatorAdapter.js`**  
Serve para: Lê e grava jogos Cocos Creator.  
Como funciona: Usa os arquivos de idioma do jogo e chama os módulos abaixo.  
Pai: `engineRegistry.js`.  
Filhos: `applyContract.js`, `backupManager.js`, `partialApply.js`, `baseEngineAdapter.js`, `codeProtector.js`, `compiledLocalization.js`, `serializedLabels.js`, `rollbackResult.js`.  
Testes que o conferem: `adapterBackupGate.test.js`, `pipelineTransaction.test.js`, `adapterReview.test.js`, `adapterRuntimeContract.test.js`, `cocosCompiledLocalization.test.js`.

**`src/engines/cocos/compiledLocalization.js`**  
Serve para: Textos de idioma dentro do código compilado do Cocos.  
Como funciona: Lê o JavaScript com o `acorn` e troca só os campos de idioma.  
Pai: `cocosCreatorAdapter.js`.  
Filhos: `acorn.cjs`, `placeholderIntegrityValidator.js`, `translationQuality.js`, `replaceFile.js`.  
Testes que o conferem: `cocosCompiledLocalization.test.js`.

**`src/engines/cocos/pixelGameProject.js`**  
Serve para: Textos do Pixel Game Maker.  
Como funciona: Abre o `project.json`, muda as tabelas de texto e grava no mesmo formato.  
Pai: `cocos2dxAdapter.js`, `pixelGameResources.js`.  
Filhos: `applyContract.js`, `qaEngine.js`.  
Testes que o conferem: `pixelGameProject.test.js`.

**`src/engines/cocos/pixelGameResources.js`**  
Serve para: Imagens do Pixel Game Maker.  
Como funciona: Lista, lê e troca imagens declaradas no projeto.  
Pai: `cocos2dxAdapter.js`.  
Filhos: `applyContract.js`, `pixelGameProject.js`.  
Testes que o conferem: `pixelGameProject.test.js`.

**`src/engines/cocos/serializedLabels.js`**  
Serve para: Rótulos de telas do Cocos Creator.  
Como funciona: Acha os componentes de texto nos arquivos de cena e regrava sem mexer nas referências.  
Pai: `cocosCreatorAdapter.js`.  
Filhos: `acorn.cjs`, `placeholderIntegrityValidator.js`, `translationQuality.js`, `replaceFile.js`.  
Testes que o conferem: `cocosSerializedLabels.test.js`.

### `src/engines/construct`

**`src/engines/construct/constructAdapter.js`**  
Serve para: Lê e grava jogos Construct.  
Como funciona: Usa os arquivos de tradução que o jogo carrega.  
Pai: `engineRegistry.js`.  
Filhos: `applyContract.js`, `backupManager.js`, `partialApply.js`, `baseEngineAdapter.js`, `codeProtector.js`, `structuredJsonTranslation.js`, `rollbackResult.js`.  
Testes que o conferem: `pipelineTransaction.test.js`, `constructTransaction.test.js`, `structuredWebLocalization.test.js`, `uiTermsGlossary.test.js`.

### `src/engines/defold`

**`src/engines/defold/defoldAdapter.js`**  
Serve para: Lê e grava jogos Defold.  
Como funciona: Usa tabelas de idioma em JSON e Lua.  
Pai: `engineRegistry.js`.  
Filhos: `applyContract.js`, `backupManager.js`, `partialApply.js`, `baseEngineAdapter.js`, `codeProtector.js`, `rollbackResult.js`.  
Testes que o conferem: `adapterBackupGate.test.js`, `pipelineTransaction.test.js`, `adapterReview.test.js`, `adapterRuntimeContract.test.js`.

### `src/engines/electron`

**`src/engines/electron/asarRepacker.js`**  
Serve para: Monta de novo o pacote `.asar`.  
Como funciona: Junta os arquivos e recalcula os códigos de integridade.  
Pai: `electronAdapter.js`.  
Filhos: nenhum.  
Testes que o conferem: `writeCrash.test.js`, `adapterReview.test.js`, `electronExtractNoWrite.test.js`, `electronOverrideFolder.test.js`, `electronWebBundle.test.js` e mais 1.

**`src/engines/electron/asarUtil.js`**  
Serve para: Lê o pacote `.asar`.  
Como funciona: Confere o cabeçalho, lista e extrai arquivos.  
Pai: `electronAdapter.js`, `overrideFolder.js`, `tyranoFormat.js`.  
Filhos: nenhum.  
Testes que o conferem: `adapterReview.test.js`, `electronExtractNoWrite.test.js`, `electronWebBundle.test.js`, `scriptEngines.test.js`.

**`src/engines/electron/electronAdapter.js`**  
Serve para: Lê e grava jogos Electron e web.  
Como funciona: Trabalha com a pasta aberta ou o `.asar`, com backup.  
Pai: `engineRegistry.js`.  
Filhos: `backupManager.js`, `partialApply.js`, `baseEngineAdapter.js`, `codeProtector.js`, `asarRepacker.js`, `asarUtil.js`, `overrideFolder.js`, `webBundleStrings.js`, `rollbackResult.js`.  
Testes que o conferem: `adapterBackupGate.test.js`, `adapterReview.test.js`, `electronExtractNoWrite.test.js`, `electronOverrideFolder.test.js`, `electronWebBundle.test.js`.

**`src/engines/electron/overrideFolder.js`**  
Serve para: Jogos Electron que já trazem uma tradução em uma pasta solta.  
Como funciona: Acha a pasta que o jogo lê antes do `.asar`, compara com o pacote para saber o que é texto e grava só nela.  
Pai: `electronAdapter.js`.  
Filhos: `scriptDetector.js`, `asarUtil.js`, `webBundleStrings.js`.  
Testes que o conferem: nenhum cita este arquivo.

**`src/engines/electron/webBundleStrings.js`**  
Serve para: Textos dentro do JavaScript empacotado.  
Como funciona: Lê o código com o `acorn`, escolhe só o que é exibido e regrava, por texto ou por lugar.  
Pai: `electronAdapter.js`, `overrideFolder.js`.  
Filhos: `acorn.cjs`.  
Testes que o conferem: `electronWebBundle.test.js`.

### `src/engines/flash`

**`src/engines/flash/abcFile.js`**  
Serve para: Código ActionScript 3 de jogos Flash.  
Como funciona: Lê a lista de textos, descobre onde o código usa cada um e regrava só a lista.  
Pai: `flashFormat.js`.  
Filhos: nenhum.  
Testes que o conferem: `flashFormat.test.js`.

**`src/engines/flash/flashFormat.js`**  
Serve para: Lê e grava jogos em Adobe Flash.  
Como funciona: Traduz frases do código e dos campos de texto; o que o código compara ou usa como comando fica.  
Pai: `engineDetector.js`, `engineRegistry.js`.  
Filhos: `abcFile.js`, `fontLetters.js`, `swfFile.js`.  
Testes que o conferem: nenhum cita este arquivo.

**`src/engines/flash/fontLetters.js`**  
Serve para: Letras que faltam nas fontes embutidas do Flash.  
Como funciona: Acrescenta a letra acentuada com o desenho da letra sem acento, para ela não sumir na tela.  
Pai: `flashFormat.js`.  
Filhos: nenhum.  
Testes que o conferem: `flashFormat.test.js`.

**`src/engines/flash/swfFile.js`**  
Serve para: Abre e monta o filme Flash.  
Como funciona: Acha o `.swf` solto ou dentro do executável e troca só as partes alteradas.  
Pai: `flashFormat.js`.  
Filhos: nenhum.  
Testes que o conferem: `flashFormat.test.js`.

### `src/engines/gamemaker`

**`src/engines/gamemaker/dataWinFormat.js`**  
Serve para: Textos do `data.win`.  
Como funciona: Acrescenta a tradução no fim do arquivo e muda só o endereço do texto.  
Pai: `gameMakerAdapter.js`.  
Filhos: `displayTextClassifier.js`.  
Testes que o conferem: nenhum cita este arquivo.

**`src/engines/gamemaker/gameMakerAdapter.js`**  
Serve para: Lê e grava jogos GameMaker.  
Como funciona: Usa arquivos de idioma externos e o `data.win`.  
Pai: `engineRegistry.js`.  
Filhos: `applyContract.js`, `backupManager.js`, `partialApply.js`, `baseEngineAdapter.js`, `codeProtector.js`, `dataWinFormat.js`, `rollbackResult.js`, `documentAdapter.js`.  
Testes que o conferem: `adapterBackupGate.test.js`, `partialWriteReport.test.js`, `pipelineTransaction.test.js`, `adapterRuntimeContract.test.js`, `packedContentDiagnostics.test.js` e mais 1.

### `src/engines/gdevelop`

**`src/engines/gdevelop/gdevelopAdapter.js`**  
Serve para: Lê e grava jogos GDevelop.  
Como funciona: Trata o projeto e os jogos exportados em JSON.  
Pai: `engineRegistry.js`.  
Filhos: `applyContract.js`, `backupManager.js`, `partialApply.js`, `baseEngineAdapter.js`, `codeProtector.js`, `structuredJsonTranslation.js`, `rollbackResult.js`.  
Testes que o conferem: `pipelineTransaction.test.js`, `compatibilityRepair.test.js`, `structuredWebLocalization.test.js`.

### `src/engines/generic`

**`src/engines/generic/genericAdapter.js`**  
Serve para: Leitor para jogos desconhecidos.  
Como funciona: Procura arquivos comuns de texto e só aceita o que parece fala ou menu.  
Pai: `engineRegistry.js`.  
Filhos: `applyContract.js`, `backupManager.js`, `partialApply.js`, `baseEngineAdapter.js`, `codeProtector.js`, `nonGameDocuments.js`, `textClassifier.js`, `rollbackResult.js`.  
Testes que o conferem: `adapterBackupGate.test.js`, `applyContract.test.js`, `pipelineTransaction.test.js`, `adapterReview.test.js`, `adapterRuntimeContract.test.js` e mais 4.

### `src/engines/godot`

**`src/engines/godot/dialogicLine.js`**  
Serve para: Confere falas do plugin Dialogic.  
Como funciona: Garante que a tradução cabe em uma linha e mantém as marcas.  
Pai: `godotAdapter.js`.  
Filhos: nenhum.  
Testes que o conferem: `godotDialogicLines.test.js`.

**`src/engines/godot/embeddedPck.js`**  
Serve para: Acha o pacote do jogo Godot.  
Como funciona: Lê o arquivo `.pck` separado ou o que vem dentro do `.exe`.  
Pai: `engineDetector.js`, `godotAdapter.js`, `godotRuntimeLayer.js`, `src/engines/godot/installCheats.js`, `cheatPanel.js`.  
Filhos: nenhum.  
Testes que o conferem: nenhum cita este arquivo.

**`src/engines/godot/godotAdapter.js`**  
Serve para: Lê e grava jogos Godot 2, 3 e 4.  
Como funciona: Coordena o Python, os arquivos de idioma, os scripts e a camada dentro do jogo.  
Pai: `engineRegistry.js`.  
Filhos: `backupManager.js`, `partialApply.js`, `baseEngineAdapter.js`, `codeProtector.js`, `placeholderIntegrityValidator.js`, `translationQuality.js`, `dialogicLine.js`, `embeddedPck.js`, `godotLocalizationProvider.js`, `godotRuntimeLayer.js`, `godotScriptStrings.js`, `godot_bridge.py`, `src/engines/godot/installCheats.js`, `ot_cheats.gd`, `ot_runtime.gd`, `rollbackResult.js`, `pythonResolver.js`.  
Testes que o conferem: `adapterRuntimeContract.test.js`, `compatibilityRepair.test.js`, `godotDialogicLines.test.js`, `godotDialogueJson.test.js`, `godotRuntimeLayer.test.js` e mais 2.

**`src/engines/godot/godotInflate.js`**  
Serve para: Descompacta recursos do Godot.  
Como funciona: O Python chama este arquivo porque o Node sabe abrir esse formato.  
Pai: `godot_bridge.py`.  
Filhos: nenhum.  
Testes que o conferem: `godotVersions.test.js`.

**`src/engines/godot/godotLocalizationProvider.js`**  
Serve para: Lê e escreve CSV e PO do Godot.  
Como funciona: Mantém aspas e quebras de linha.  
Pai: `godotAdapter.js`.  
Filhos: nenhum.  
Testes que o conferem: nenhum cita este arquivo.

**`src/engines/godot/godotRuntimeLayer.js`**  
Serve para: Traduz com o jogo aberto, sem mexer no pacote.  
Como funciona: Instala um script nosso pelo `override.cfg` e guarda a tabela de traduções.  
Pai: `main.js`, `godotAdapter.js`.  
Filhos: `embeddedPck.js`, `ot_runtime.gd`, `ot_runtime2.gd`, `ot_runtime3.gd`, `replaceFile.js`.  
Testes que o conferem: `godotDialogueJson.test.js`, `godotRuntimeLayer.test.js`.

**`src/engines/godot/godotScriptStrings.js`**  
Serve para: Acha textos nos scripts do Godot.  
Como funciona: Só lê; os textos vão para a camada dentro do jogo.  
Pai: `godotAdapter.js`.  
Filhos: nenhum.  
Testes que o conferem: `godotDialogueJson.test.js`, `godotVersions.test.js`.

**`src/engines/godot/godot_binary_scene.py`**  
Serve para: Textos de cenas binárias do Godot.  
Como funciona: Lê e regrava os campos exibidos em `.scn` e `.res`.  
Pai: `godot_bridge.py`, `godot_text_scene.py`, `godot_translation.py`.  
Filhos: nenhum.  
Testes que o conferem: `godotPckHeader.test.py`.

**`src/engines/godot/godot_bridge.py`**  
Serve para: Abre e grava o pacote `.pck`.  
Como funciona: Lê o índice, passa cada arquivo ao módulo certo e monta o pacote.  
Pai: `godotAdapter.js`.  
Filhos: `godotInflate.js`, `godot_binary_scene.py`, `godot_dialogue_json.py`, `godot_text_scene.py`, `godot_translation.py`.  
Testes que o conferem: `godotPckHeader.test.py`.

**`src/engines/godot/godot_dialogue_json.py`**  
Serve para: Diálogos em JSON próprio do jogo.  
Como funciona: Separa o que é fala do que é código.  
Pai: `godot_bridge.py`.  
Filhos: nenhum.  
Testes que o conferem: nenhum cita este arquivo.

**`src/engines/godot/godot_text_scene.py`**  
Serve para: Textos de cenas em formato de texto.  
Como funciona: Lê e regrava `.tscn` e `.tres`.  
Pai: `godot_bridge.py`.  
Filhos: `godot_binary_scene.py`.  
Testes que o conferem: nenhum cita este arquivo.

**`src/engines/godot/godot_translation.py`**  
Serve para: Idiomas já compilados do Godot.  
Como funciona: Lê e regrava `.translation` e `.po`.  
Pai: `godot_bridge.py`.  
Filhos: `godot_binary_scene.py`.  
Testes que o conferem: nenhum cita este arquivo.

**`src/engines/godot/installCheats.js`**  
Serve para: Põe o painel de trapaças no Godot 4.  
Como funciona: Acrescenta uma linha no `override.cfg`; tirar remove só essa linha e a pasta.  
Pai: `godotAdapter.js`, `cheatPanel.js`.  
Filhos: `embeddedPck.js`, `ot_cheats.gd`, `replaceFile.js`.  
Testes que o conferem: `godotCheats.test.js`, `godotRuntimeLayer.test.js`.

### `src/engines/godot/runtime`

**`src/engines/godot/runtime/ot_cheats.gd`**  
Serve para: O painel F8 dentro do jogo Godot 4.  
Como funciona: Mostra e trava valores dos gerenciadores do jogo, só na memória.  
Pai: `godotAdapter.js`, `src/engines/godot/installCheats.js`.  
Filhos: nenhum.  
Testes que o conferem: `godotCheats.test.js`.

**`src/engines/godot/runtime/ot_runtime.gd`**  
Serve para: Camada de tradução para Godot 4.  
Como funciona: Mostra as traduções e anota o que ainda falta.  
Pai: `godotAdapter.js`, `godotRuntimeLayer.js`.  
Filhos: nenhum.

**`src/engines/godot/runtime/ot_runtime2.gd`**  
Serve para: Camada de tradução para Godot 2.  
Como funciona: Faz o mesmo na linguagem antiga.  
Pai: `godotRuntimeLayer.js`.  
Filhos: nenhum.

**`src/engines/godot/runtime/ot_runtime3.gd`**  
Serve para: Camada de tradução para Godot 3.  
Como funciona: Faz o mesmo para a versão 3.  
Pai: `godotRuntimeLayer.js`.  
Filhos: nenhum.

### `src/engines/renpy`

**`src/engines/renpy/engineCheck.js`**  
Serve para: Testa a tradução com o próprio Ren'Py do jogo.  
Como funciona: Lê os arquivos numa pasta temporária e aponta as linhas recusadas.  
Pai: `main.js`.  
Filhos: nenhum.  
Testes que o conferem: `renpyEngineCheck.test.js`.

**`src/engines/renpy/renpyAdapter.js`**  
Serve para: Lê e grava jogos Ren'Py.  
Como funciona: Coordena extração, tradução, gravação, validação e desfazer.  
Pai: `engineRegistry.js`, `rpcHandlers.js`.  
Filhos: `unpack_renpy_all.py`, `backupManager.js`, `baseEngineAdapter.js`, `codeProtector.js`, `renpyCommon.js`, `renpyExtractor.js`, `renpyInjector.js`, `renpyRuntime.js`, `renpyTranslator.js`, `renpyValidator.js`, `rollbackResult.js`.  
Testes que o conferem: `renpy_variable_healing.test.js`, `renpyEngineCheck.test.js`, `renpyVerifyTargetLocale.test.js`.

**`src/engines/renpy/renpyAppDataResolver.js`**  
Serve para: Acha a pasta de saves do Ren'Py.  
Como funciona: Procura no Windows, Linux e macOS pelo nome configurado no jogo.  
Pai: `rpcHandlers.js`.  
Filhos: `engineRoutingGuard.js`, `loggerManager.js`.  
Testes que o conferem: `engine_diagnostic_routing.test.js`, `engine_launch_routing.test.js`, `engine_routing_all_engines.test.js`, `runtimeAuditRegression.test.js`.

**`src/engines/renpy/renpyCommon.js`**  
Serve para: Funções comuns do Ren'Py.  
Como funciona: Trata aspas, códigos, fonte e montagem dos arquivos de tradução.  
Pai: `gameEngine.js`, `renpyAdapter.js`, `renpyExtractor.js`, `renpyInjector.js`.  
Filhos: nenhum.  
Testes que o conferem: `renpy_variable_healing.test.js`, `heal_variables.test.js`, `renpyEngineCheck.test.js`, `renpyPercentEscaping.test.js`.

**`src/engines/renpy/renpyExtractor.js`**  
Serve para: Tira os textos dos scripts.  
Como funciona: Lê falas, escolhas e telas dos `.rpy`, abrindo `.rpyc` quando preciso.  
Pai: `renpyAdapter.js`.  
Filhos: `unpack_renpy_all.py`, `codeProtector.js`, `displayTextClassifier.js`, `renpyCommon.js`.  
Testes que o conferem: `extractor.test.js`, `displayTextClassification.test.js`.

**`src/engines/renpy/renpyInjector.js`**  
Serve para: Escreve a tradução do Ren'Py.  
Como funciona: Cria arquivos novos em `game/tl/pt_BR`, sem mudar os originais.  
Pai: `renpyAdapter.js`.  
Filhos: `partialApply.js`, `translationQuality.js`, `renpyCommon.js`.  
Testes que o conferem: `renpy_variable_healing.test.js`, `adapterRuntimeContract.test.js`, `injector.test.js`, `renpyInterfaceLabels.test.js`, `translationRepetition.test.js`.

**`src/engines/renpy/renpyRuntime.js`**  
Serve para: Controla o jogo Ren'Py aberto.  
Como funciona: Põe um controlador temporário para mandar comandos e tirar fotos da tela.  
Pai: `renpyAdapter.js`.  
Filhos: nenhum.  
Testes que o conferem: `runtime.test.js`.

**`src/engines/renpy/renpyTranslator.js`**  
Serve para: Prepara falas do Ren'Py para traduzir.  
Como funciona: Protege variáveis e tags e devolve depois.  
Pai: `renpyAdapter.js`.  
Filhos: `codeProtector.js`.  
Testes que o conferem: `translator.test.js`.

**`src/engines/renpy/renpyValidator.js`**  
Serve para: Confere os arquivos gerados.  
Como funciona: Checa aspas, recuo, variáveis e tags.  
Pai: `renpyAdapter.js`.  
Filhos: `codeProtector.js`.  
Testes que o conferem: `renpy_variable_healing.test.js`, `validator.test.js`.

### `src/engines/rpgmaker`

**`src/engines/rpgmaker/extractor.js`**  
Serve para: Extrai textos de RPG Maker e formatos parecidos.  
Como funciona: Percorre JSON, plugins, CSV e HTML e separa texto de código.  
Pai: `gameEngine.js`, `rpgMakerAdapter.js`, `rpcHandlers.js`.  
Filhos: `utils.js`.  
Testes que o conferem: `runtimeAuditRegression.test.js`.

**`src/engines/rpgmaker/gameKeys.js`**  
Serve para: Acha textos que o jogo usa como chave.  
Como funciona: Se um script compara aquele texto, ele não pode mudar.  
Pai: `nativeTextData.js`, `pluginCorpusAudit.js`.  
Filhos: `pluginAnnotations.js`.  
Testes que o conferem: `pluginCorpusRules.test.js`.

**`src/engines/rpgmaker/installCheats.js`**  
Serve para: Põe o painel de trapaças no MV/MZ.  
Como funciona: Copia o plugin e registra por último em `plugins.js`; é reversível.  
Pai: `rpgMakerAdapter.js`, `cheatPanel.js`.  
Filhos: `OpenTranslatorCheats.js`.  
Testes que o conferem: `rpgMakerCheats.test.js`.

**`src/engines/rpgmaker/installTextWrap.js`**  
Serve para: Instala a quebra de linha automática.  
Como funciona: Copia o plugin `OpenTranslatorTextWrap.js` e registra.  
Pai: `rpgMakerAdapter.js`.  
Filhos: `OpenTranslatorTextWrap.js`.  
Testes que o conferem: `nativeMessageBlocks.test.js`, `rpgMakerCheats.test.js`.

**`src/engines/rpgmaker/languageFiles.js`**  
Serve para: Jogos com arquivos de idioma próprios.  
Como funciona: Traduz o arquivo do idioma que o jogador escolhe.  
Pai: `leftovers.js`, `rpgMakerAdapter.js`.  
Filhos: `nativeTextData.js`, `pluginTextData.js`, `translationRegistry.js`, `replaceFile.js`.  
Testes que o conferem: nenhum cita este arquivo.

**`src/engines/rpgmaker/nativeTextData.js`**  
Serve para: Textos dos dados do MV/MZ.  
Como funciona: Lê mensagens, itens, comandos de evento e as frases dos arquivos próprios de plugins, e grava no mesmo lugar.  
Pai: `imageTranslationService.js`, `leftovers.js`, `languageFiles.js`, `rpgMakerAdapter.js`, `pluginCorpusAudit.js`.  
Filhos: `gameKeys.js`, `pluginAnnotations.js`, `pluginScriptText.js`, `pluginTextData.js`, `translationRegistry.js`, `replaceFile.js`.  
Testes que o conferem: `nativeMessageBlocks.test.js`, `rpgMakerAppliedSessions.test.js`, `rpgMakerCheats.test.js`, `rpgMakerTransaction.test.js`, `rpgmakerDisplayNames.test.js` e mais 7.

**`src/engines/rpgmaker/pageTitle.js`**  
Serve para: Título da janela enquanto o jogo carrega.  
Como funciona: Atualiza o `<title>` do `index.html` com o título traduzido.  
Pai: `rpgMakerAdapter.js`.  
Filhos: nenhum.  
Testes que o conferem: `rpgmakerPageTitle.test.js`.

**`src/engines/rpgmaker/pluginAnnotations.js`**  
Serve para: Entende as declarações dos plugins.  
Como funciona: Lê `@param` e `@type` para saber quais campos são texto.  
Pai: `leftovers.js`, `gameKeys.js`, `nativeTextData.js`, `pluginTextData.js`, `pluginCorpusAudit.js`.  
Filhos: nenhum.  
Testes que o conferem: `pluginCorpusRules.test.js`, `pluginParamDisplayRules.test.js`, `rpgmakerVariableScriptText.test.js`, `rpgmakerVisuStellaText.test.js`.

**`src/engines/rpgmaker/pluginScriptText.js`**  
Serve para: Textos escritos no código dos plugins.  
Como funciona: Acha os que o jogador vê e troca pela posição exata. Em jogos escritos em inglês, só entrega os rótulos do código e dos arquivos próprios de plugins à camada em tempo real, sem mexer neles.  
Pai: `nativeTextData.js`, `rpgMakerAdapter.js`.  
Filhos: nenhum.  
Testes que o conferem: `rpgmakerGameDataText.test.js`, `rpgmakerPluginScriptText.test.js`, `rpgmakerPluginSettingKeys.test.js`.

**`src/engines/rpgmaker/pluginTextData.js`**  
Serve para: Textos nos parâmetros dos plugins.  
Como funciona: Usa os esquemas conhecidos e regrava o `plugins.js`.  
Pai: `leftovers.js`, `languageFiles.js`, `nativeTextData.js`, `rpgMakerAdapter.js`, `pluginCorpusAudit.js`.  
Filhos: `pluginAnnotations.js`, `replaceFile.js`.  
Testes que o conferem: `pluginCorpusRules.test.js`, `pluginLabelsAndBatching.test.js`, `rpgmakerGameDataText.test.js`, `rpgmakerPluginSettingKeys.test.js`, `rpgmakerPluginText.test.js` e mais 1.

**`src/engines/rpgmaker/rgss3a_bridge.py`**  
Serve para: Abre e fecha pacotes `.rgss3a`.  
Como funciona: Lê e monta o pacote do RPG Maker VX Ace.  
Pai: `rpgMakerRubyHandler.js`.  
Filhos: nenhum.  
Testes que o conferem: `rubyMarshalCodec.test.py`.

**`src/engines/rpgmaker/rgssAdapter.js`**  
Serve para: Lê e grava RPG Maker XP, VX e VX Ace.  
Como funciona: Chama as pontes em Python que entendem os dados do Ruby.  
Pai: `engineRegistry.js`.  
Filhos: `backupManager.js`, `baseEngineAdapter.js`, `codeProtector.js`, `placeholderIntegrityValidator.js`, `rollbackResult.js`, `rpgMakerRubyHandler.js`.  
Testes que o conferem: nenhum cita este arquivo.

**`src/engines/rpgmaker/rpgMakerAdapter.js`**  
Serve para: Lê e grava RPG Maker MV e MZ.  
Como funciona: Junta todos os módulos desta pasta e grava dentro da transação.  
Pai: `engineRegistry.js`.  
Filhos: `backupManager.js`, `partialApply.js`, `baseEngineAdapter.js`, `gameEngine.js`, `codeProtector.js`, `scriptDetector.js`, `translationMemory.js`, `rollbackResult.js`, `extractor.js`, `src/engines/rpgmaker/installCheats.js`, `installTextWrap.js`, `languageFiles.js`, `nativeTextData.js`, `pageTitle.js`, `pluginScriptText.js`, `pluginTextData.js`, `rpgMakerRubyHandler.js`, `runtimeLayer.js`, `uiTerms.js`.  
Testes que o conferem: `pipelineTransaction.test.js`, `adapterRuntimeContract.test.js`, `compatibilityRepair.test.js`, `rpgLanguageFiles.test.js`, `rpgMakerAppliedSessions.test.js` e mais 8.

**`src/engines/rpgmaker/rpgMakerPluginsFile.js`**  
Serve para: Lê e escreve o `plugins.js`.  
Como funciona: Registra, tira e confere plugins sem estragar o arquivo.  
Pai: `rpcHandlers.js`.  
Filhos: nenhum.  
Testes que o conferem: `rpcHonesty.test.js`.

**`src/engines/rpgmaker/rpgMakerRubyHandler.js`**  
Serve para: Caminho antigo para dados do Ruby.  
Como funciona: Chama a ponte Python para ler e gravar `.rxdata` e `.rvdata`.  
Situação: antigo, mas em uso pelos leitores de RPG Maker. Não apague.  
Pai: `rgssAdapter.js`, `rpgMakerAdapter.js`.  
Filhos: `marshal_bridge.py`, `rgss3a_bridge.py`, `pythonResolver.js`.  
Testes que o conferem: nenhum cita este arquivo.

**`src/engines/rpgmaker/runtimeLayer.js`**  
Serve para: Texto que só nasce com o jogo aberto (MV/MZ).  
Como funciona: Instala um plugin nosso que anota e mostra traduções de uma tabela. Sem `js/plugins.js`, entra por uma linha no `index.html`.  
Pai: `rpgMakerAdapter.js`, `smokeTest.js`.  
Filhos: `OpenTranslatorRuntime.js`, `scriptDetector.js`, `uiTerms.js`.  
Testes que o conferem: `rpgmakerRuntimeLayer.test.js`.

**`src/engines/rpgmaker/smokeTest.js`**  
Serve para: Comando `smoke`: abre o jogo e procura erros.  
Como funciona: Usa uma pasta temporária com perfil próprio do NW.js, passa pelos mapas e compara com o original.  
Pai: `main.js`.  
Filhos: `OpenTranslatorSmoke.js`, `inspection.js`, `runtimeLayer.js`.  
Testes que o conferem: `rpgmakerSmokeTest.test.js`.

**`src/engines/rpgmaker/translationRegistry.js`**  
Serve para: Jogos com registro próprio de traduções.  
Como funciona: Muda só o texto de um idioma e mantém as chaves de busca.  
Pai: `languageFiles.js`, `nativeTextData.js`.  
Filhos: nenhum.  
Testes que o conferem: nenhum cita este arquivo.

### `src/engines/script`

**`src/engines/script/choiceScriptFormat.js`**  
Serve para: Lê e grava ChoiceScript.  
Como funciona: Traduz texto e opções das cenas; comandos e recuo ficam.  
Pai: `engineDetector.js`, `engineRegistry.js`.  
Filhos: `documentAdapter.js`.  
Testes que o conferem: nenhum cita este arquivo.

**`src/engines/script/documentAdapter.js`**  
Serve para: Base para formatos lidos como lista de textos.  
Como funciona: Cuida de extrair, conferir, fazer backup, gravar e desfazer; o formato só lê e monta.  
Pai: `engineRegistry.js`, `gameMakerAdapter.js`, `choiceScriptFormat.js`, `kirikiriFormat.js`, `tyranoFormat.js`, `unrealAdapter.js`.  
Filhos: `applyContract.js`, `backupManager.js`, `baseEngineAdapter.js`, `codeProtector.js`, `placeholderIntegrityValidator.js`, `rollbackResult.js`.  
Testes que o conferem: `pipelineTransaction.test.js`.

**`src/engines/script/jsonFormats.js`**  
Serve para: Lê e grava Visual Novel Maker e SRPG Studio.  
Como funciona: Diz quais campos do JSON são texto.  
Pai: `engineDetector.js`, `engineRegistry.js`.  
Filhos: nenhum.  
Testes que o conferem: nenhum cita este arquivo.

**`src/engines/script/kagText.js`**  
Serve para: Entende roteiros `.ks`.  
Como funciona: Separa fala, comando, rótulo e nome de quem fala.  
Pai: `kirikiriFormat.js`, `tyranoFormat.js`.  
Filhos: nenhum.  
Testes que o conferem: nenhum cita este arquivo.

**`src/engines/script/kirikiriFormat.js`**  
Serve para: Lê e grava jogos Kirikiri.  
Como funciona: Lê os pacotes e grava a tradução num `patch.xp3` novo.  
Pai: `engineRegistry.js`.  
Filhos: `documentAdapter.js`, `kagText.js`, `xp3.js`.  
Testes que o conferem: nenhum cita este arquivo.

**`src/engines/script/tyranoFormat.js`**  
Serve para: Lê e grava jogos TyranoScript.  
Como funciona: Trata os `.ks` soltos ou dentro do `.asar`.  
Pai: `engineDetector.js`, `engineRegistry.js`.  
Filhos: `asarUtil.js`, `documentAdapter.js`, `kagText.js`.  
Testes que o conferem: nenhum cita este arquivo.

**`src/engines/script/xp3.js`**  
Serve para: Abre e cria pacotes `.xp3`.  
Como funciona: Lê o índice e monta um pacote pequeno; recusa os protegidos.  
Pai: `kirikiriFormat.js`.  
Filhos: nenhum.  
Testes que o conferem: `writeCrash.test.js`, `scriptEngines.test.js`.

### `src/engines/unity`

**`src/engines/unity/ManagedTextFlow.cs`**  
Serve para: Segue o caminho de um texto no código.  
Como funciona: Só aceita textos que acabam num campo mostrado na tela.  
Pai: `cecil_bridge.ps1`, `unity_fields.py`.  
Filhos: nenhum.

**`src/engines/unity/cecil_bridge.ps1`**  
Serve para: Textos no código dos jogos Unity Mono.  
Como funciona: Usa o Mono.Cecil para extrair e trocar textos exibidos na DLL do jogo.  
Pai: `unityAdapter.js`.  
Filhos: `Mono.Cecil.Rocks.dll`, `Mono.Cecil.dll`, `ManagedTextFlow.cs`.  
Testes que o conferem: `unityDisplayFields.test.js`, `unityManagedTextFlow.test.js`.

**`src/engines/unity/il2cppFormat.js`**  
Serve para: Textos no código dos jogos Unity IL2CPP.  
Como funciona: Lê o `global-metadata.dat` e escreve o bloco novo no fim; recusa o criptografado.  
Pai: `unityAdapter.js`.  
Filhos: `displayTextClassifier.js`.  
Testes que o conferem: `packedFormats.test.js`.

**`src/engines/unity/installSpeed.js`**  
Serve para: Andar mais rápido com Ctrl.  
Como funciona: Muda só a chamada de movimento e guarda a DLL original para voltar igual.  
Pai: `main.js`, `unityAdapter.js`, `cheatPanel.js`.  
Filhos: `speed_patch.ps1`.  
Testes que o conferem: `unityWalkingSpeed.test.js`.

**`src/engines/unity/speed_patch.ps1`**  
Serve para: Faz a mudança da velocidade.  
Como funciona: Compila a peça em C# e prepara a DLL numa pasta de saída.  
Pai: `installSpeed.js`.  
Filhos: `Mono.Cecil.dll`, `OpenTranslatorSpeed.cs`.

**`src/engines/unity/unityAdapter.js`**  
Serve para: Lê e grava jogos Unity.  
Como funciona: Escolhe entre recursos, interface, código e dicionário do AutoTranslator.  
Pai: `engineRegistry.js`.  
Filhos: `backupManager.js`, `partialApply.js`, `baseEngineAdapter.js`, `codeProtector.js`, `rollbackResult.js`, `cecil_bridge.ps1`, `il2cppFormat.js`, `installSpeed.js`, `unity_asset_bridge.py`, `pythonResolver.js`.  
Testes que o conferem: `adapterRuntimeContract.test.js`, `packedContentDiagnostics.test.js`, `packedFormats.test.js`, `unityAutoTranslatorVerify.test.js`.

**`src/engines/unity/unity_asset_bridge.py`**  
Serve para: Abre e grava arquivos de recursos do Unity.  
Como funciona: Usa a biblioteca UnityPy e chama os módulos abaixo.  
Pai: `unityAdapter.js`.  
Filhos: `unity_bundle_text.py`, `unity_i2.py`, `unity_text_asset.py`, `unity_ui.py`, `unity_utage.py`.  
Testes que o conferem: `nonGameInputs.test.js`, `unityLocalizationEncoding.test.py`.

**`src/engines/unity/unity_bundle_text.py`**  
Serve para: Textos dentro de pacotes Unity.  
Como funciona: Lê e reconstrói os objetos e recalcula o código do catálogo.  
Pai: `unity_asset_bridge.py`.  
Filhos: nenhum.  
Testes que o conferem: `unityBundleText.test.py`.

**`src/engines/unity/unity_fields.py`**  
Serve para: Decide quais campos o jogador vê.  
Como funciona: Usa o que o código mostra e os idiomas de cada campo.  
Pai: `unity_ui.py`.  
Filhos: `ManagedTextFlow.cs`.  
Testes que o conferem: `unityShownFields.test.py`.

**`src/engines/unity/unity_i2.py`**  
Serve para: Tabelas do plugin I2 Localization.  
Como funciona: Lê a tabela, escolhe o idioma e regrava.  
Pai: `unity_asset_bridge.py`, `unity_utage.py`.  
Filhos: `unity_utage.py`.  
Testes que o conferem: `unityLocalizationEncoding.test.py`.

**`src/engines/unity/unity_text_asset.py`**  
Serve para: Edita arquivos de texto do Unity.  
Como funciona: Muda só os campos escolhidos e recusa se o original mudou.  
Pai: `unity_asset_bridge.py`.  
Filhos: nenhum.  
Testes que o conferem: `unityLocalizationEncoding.test.py`.

**`src/engines/unity/unity_ui.py`**  
Serve para: Textos de botões e telas do Unity.  
Como funciona: Lê os componentes de texto e regrava.  
Pai: `unity_asset_bridge.py`.  
Filhos: `unity_fields.py`.  
Testes que o conferem: nenhum cita este arquivo.

**`src/engines/unity/unity_utage.py`**  
Serve para: Textos do plugin Utage.  
Como funciona: Lê as planilhas de cenário e a coluna do idioma.  
Pai: `unity_asset_bridge.py`, `unity_i2.py`.  
Filhos: `unity_i2.py`.  
Testes que o conferem: `unityLocalizationEncoding.test.py`.

### `src/engines/unreal`

**`src/engines/unreal/pakFormat.js`**  
Serve para: Idiomas dentro dos `.pak`.  
Como funciona: Lê o `.locres` e cria um pacote pequeno de tradução ao lado; o original não muda.  
Pai: `unrealAdapter.js`.  
Filhos: `unrealLocResProvider.js`.  
Testes que o conferem: `writeCrash.test.js`, `packedFormats.test.js`.

**`src/engines/unreal/unrealAdapter.js`**  
Serve para: Lê e grava jogos Unreal.  
Como funciona: Usa arquivos de idioma soltos ou os pacotes `.pak`.  
Pai: `engineRegistry.js`.  
Filhos: `applyContract.js`, `backupManager.js`, `partialApply.js`, `baseEngineAdapter.js`, `codeProtector.js`, `rollbackResult.js`, `documentAdapter.js`, `pakFormat.js`, `unrealHandler.js`, `unrealLocResProvider.js`.  
Testes que o conferem: `adapterBackupGate.test.js`, `partialWriteReport.test.js`, `pipelineTransaction.test.js`, `adapterRuntimeContract.test.js`, `runtimeCapabilityEvidence.test.js` e mais 2.

**`src/engines/unreal/unrealHandler.js`**  
Serve para: Caminho antigo do Unreal.  
Como funciona: Acha as pastas de pacotes pela estrutura e guarda funções ainda usadas.  
Situação: antigo, mas em uso pelo `unrealAdapter.js`. Não apague.  
Pai: `unrealAdapter.js`.  
Filhos: nenhum.  
Testes que o conferem: nenhum cita este arquivo.

**`src/engines/unreal/unrealLocResProvider.js`**  
Serve para: Lê e escreve `.locres`.  
Como funciona: Entende as versões do formato e mantém os códigos de cada texto.  
Pai: `pakFormat.js`, `unrealAdapter.js`.  
Filhos: nenhum.  
Testes que o conferem: `partialWriteReport.test.js`, `writeCrash.test.js`, `packedFormats.test.js`, `unrealApplyHonesty.test.js`, `unrealLocResFormat.test.js`.

### `src/engines/wolf`

**`src/engines/wolf/wolfAdapter.js`**  
Serve para: Lê e grava jogos Wolf RPG.  
Como funciona: Chama o Python e abre pacotes com o UberWolf quando preciso.  
Pai: `engineRegistry.js`.  
Filhos: `UberWolfCli.exe`, `backupManager.js`, `baseEngineAdapter.js`, `codeProtector.js`, `rollbackResult.js`, `wolf_data_bridge.py`, `pythonResolver.js`.  
Testes que o conferem: `wolfRecoveryIntegrity.test.js`.

**`src/engines/wolf/wolf_data_bridge.py`**  
Serve para: Textos dos dados do Wolf RPG.  
Como funciona: Acha textos pelo tamanho gravado antes deles e regrava.  
Pai: `wolfAdapter.js`.  
Filhos: nenhum.  
Testes que o conferem: nenhum cita este arquivo.

### `src/mediaExtractor`: tirar imagens e sons dos jogos

**`src/mediaExtractor/BaseMediaExtractor.js`**  
Serve para: Modelo dos extratores de imagem e som.  
Como funciona: Copia arquivos sem sobrescrever e monta o relatório.  
Pai: `GenericMediaExtractor.js`, `RPGMakerMediaExtractor.js`, `RenPyMediaExtractor.js`, `UnityMediaExtractor.js`, `UnrealMediaExtractor.js`, `WolfRPGMediaExtractor.js`.  
Filhos: nenhum.  
Testes que o conferem: `mediaExtractor.test.js`.

**`src/mediaExtractor/GenericMediaExtractor.js`**  
Serve para: Mídia de jogos desconhecidos.  
Como funciona: Copia imagens e sons soltos.  
Pai: `src/mediaExtractor/index.js`.  
Filhos: `BaseMediaExtractor.js`.  
Testes que o conferem: nenhum cita este arquivo.

**`src/mediaExtractor/RPGMakerMediaExtractor.js`**  
Serve para: Mídia do RPG Maker.  
Como funciona: Lê a chave que o jogo guarda e salva cópias que dá para abrir.  
Pai: `src/mediaExtractor/index.js`.  
Filhos: `BaseMediaExtractor.js`.  
Testes que o conferem: nenhum cita este arquivo.

**`src/mediaExtractor/RenPyMediaExtractor.js`**  
Serve para: Mídia de jogos Ren'Py.  
Como funciona: Junta arquivos soltos e os dos pacotes.  
Pai: `src/mediaExtractor/index.js`.  
Filhos: `BaseMediaExtractor.js`, `extract_rpa_helper.py`.  
Testes que o conferem: nenhum cita este arquivo.

**`src/mediaExtractor/UnityMediaExtractor.js`**  
Serve para: Mídia do Unity.  
Como funciona: Prepara o Python e chama o ajudante.  
Pai: `src/mediaExtractor/index.js`.  
Filhos: `BaseMediaExtractor.js`, `extract_unity_helper.py`.  
Testes que o conferem: nenhum cita este arquivo.

**`src/mediaExtractor/UnrealMediaExtractor.js`**  
Serve para: Mídia do Unreal.  
Como funciona: Copia arquivos soltos e usa o `retoc` nos pacotes.  
Pai: `src/mediaExtractor/index.js`.  
Filhos: `retoc.exe`, `BaseMediaExtractor.js`.  
Testes que o conferem: `unrealApplyHonesty.test.js`.

**`src/mediaExtractor/WolfRPGMediaExtractor.js`**  
Serve para: Mídia do Wolf RPG.  
Como funciona: Copia arquivos soltos e usa o UberWolf nos `.wolf`.  
Pai: `src/mediaExtractor/index.js`.  
Filhos: `UberWolfCli.exe`, `BaseMediaExtractor.js`.  
Testes que o conferem: nenhum cita este arquivo.

**`src/mediaExtractor/extract_rpa_helper.py`**  
Serve para: Tira mídia dos pacotes Ren'Py.  
Como funciona: Abre o `.rpa` com o `rpatool` e filtra por tipo.  
Pai: `RenPyMediaExtractor.js`.  
Filhos: `rpatool.py`.  
Testes que o conferem: nenhum cita este arquivo.

**`src/mediaExtractor/extract_unity_helper.py`**  
Serve para: Tira mídia dos jogos Unity.  
Como funciona: Usa a UnityPy para salvar imagens e sons.  
Pai: `UnityMediaExtractor.js`.  
Filhos: nenhum.  
Testes que o conferem: nenhum cita este arquivo.

**`src/mediaExtractor/index.js`**  
Serve para: Escolhe o extrator certo.  
Como funciona: Detecta o tipo do jogo e chama a classe dele.  
Pai: `rpcHandlers.js`.  
Filhos: `engineDetector.js`, `GenericMediaExtractor.js`, `RPGMakerMediaExtractor.js`, `RenPyMediaExtractor.js`, `UnityMediaExtractor.js`, `UnrealMediaExtractor.js`, `WolfRPGMediaExtractor.js`.  
Testes que o conferem: `mediaExtractor.test.js`.

### `src/security`: proteção do servidor

**`src/security/sessionGuard.js`**  
Serve para: Protege o servidor contra páginas da internet.  
Como funciona: Exige senha da sessão e confere a origem de cada pedido.  
Pai: `httpServer.js`.  
Filhos: nenhum.  
Testes que o conferem: `localAccessRules.test.js`.

**`src/security/staticAssetPolicy.js`**  
Serve para: Decide quais arquivos o servidor pode entregar.  
Como funciona: Lista do que é permitido; programas e DLLs nunca saem.  
Pai: `httpServer.js`.  
Filhos: `opent_PGMMV_font.ttf`, `OpenTranslator.png`.  
Testes que o conferem: `localAccessRules.test.js`.

### `src/services`: servidor e operações da tela

**`src/services/cache.js`**  
Serve para: Guarda traduções, configurações e glossário.  
Como funciona: Banco `data/global_cache.db` e arquivos JSON gravados com segurança.  
Pai: `server.js`, `main.js`, `gameEngine.js`, `imageFolderTranslation.js`, `imageTranslationService.js`, `shutdownCoordinator.js`, `coverageGuarantor.js`, `gameObservation.js`, `translationPipeline.js`, `cheatServer.js`, `rpcHandlers.js`, `translator.js`.  
Filhos: `scriptDetector.js`, `translationQuality.js`, `offlineDisabled.js`, `utils.js`.  
Testes que o conferem: `frontendPolicy.test.js`, `partialApplicationPolicy.test.js`, `startupRecovery.test.js`, `constructTransaction.test.js`, `packedContentDiagnostics.test.js` e mais 20.

**`src/services/cheatPanel.js`**  
Serve para: Instala, mostra e tira o painel de trapaças (F8).  
Como funciona: Escolhe o instalador do RPG Maker ou do Godot e recusa com o jogo aberto.  
Pai: `main.js`, `rpcHandlers.js`.  
Filhos: `embeddedPck.js`, `src/engines/godot/installCheats.js`, `src/engines/rpgmaker/installCheats.js`, `installSpeed.js`.  
Testes que o conferem: `unityWalkingSpeed.test.js`, `cheatPanelService.test.js`.

**`src/services/cheatServer.js`**  
Serve para: Conversa com o jogo aberto.  
Como funciona: Recebe textos e estado do jogo na porta local e devolve traduções e comandos.  
Pai: `server.js`, `shutdownCoordinator.js`.  
Filhos: `shutdownCoordinator.js`, `runtimeTextManager.js`, `cache.js`, `translator.js`.  
Testes que o conferem: `shutdownLifecycle.test.js`, `cheatRoundTrip.test.js`, `cheatServerContract.test.js`, `hookLifecycle.test.js`.

**`src/services/httpServer.js`**  
Serve para: Servidor da tela.  
Como funciona: Entrega os arquivos da `ui`, confere a segurança e repassa os pedidos.  
Pai: `OpenTranslatorLauncher.cs`, `server.js`, `shutdownCoordinator.js`, `package_release.js`.  
Filhos: `gameService.js`, `shutdownCoordinator.js`, `sessionGuard.js`, `staticAssetPolicy.js`, `rpcHandlers.js`, `favicon.ico`, `index.html`.  
Testes que o conferem: `frontendPolicy.test.js`, `auditContracts.test.js`, `shutdownHttp.test.js`, `shutdownLifecycle.test.js`, `portablePackage.test.js`.

**`src/services/rpcHandlers.js`**  
Serve para: Todas as operações que a tela pode pedir.  
Como funciona: Cada botão chama uma função daqui, que confere os dados e aciona o serviço certo.  
Pai: `OpenTranslatorLauncher.cs`, `httpServer.js`.  
Filhos: `engineCompatibility.json`, `opent_PGMMV_font.ttf`, `UberWolfCli.exe`, `evb_unpack.py`, `rpatool.py`, `UltraBatchEndpoint.dll`, `inspection.js`, `stagingPolicy.js`, `engineCapabilityMatrix.js`, `engineDetector.js`, `engineRoutingGuard.js`, `engineRuntimeTriad.js`, `translationRuntimeRouter.js`, `gameEngine.js`, `gameService.js`, `imageTranslationService.js`, `screenCapture.js`, `jobSystem.js`, `shutdownCoordinator.js`, `globalCircuitBreaker.js`, `hierarchicalGlossary.js`, `untranslatedDetector.js`, `visualQAEngine.js`, `ownedProcessRegistry.js`, `runtimeProbe.js`, `runtimeSessionManager.js`, `runtimeTextManager.js`, `renpyAdapter.js`, `renpyAppDataResolver.js`, `extractor.js`, `rpgMakerPluginsFile.js`, `src/mediaExtractor/index.js`, `cache.js`, `cheatPanel.js`, `rpcResponse.js`, `translationSheet.js`, `updateCheck.js`, `translator.js`, `replaceFile.js`, `UltraTranslateOverlay.js`.  
Testes que o conferem: `rpcPartialRestore.test.js`, `startupRecovery.test.js`, `renpyArchiveTools.test.js`, `deleteGameCacheScope.test.js`, `endToEndFlows.test.js` e mais 6.

**`src/services/rpcResponse.js`**  
Serve para: Respostas honestas para a tela.  
Como funciona: Modelos de "deu certo", "não encontrado", "bloqueado" e "não existe ainda".  
Pai: `rpcHandlers.js`.  
Filhos: nenhum.  
Testes que o conferem: `runtimeAuditRegression.test.js`, `rpcHonesty.test.js`.

**`src/services/translationSheet.js`**  
Serve para: Grava e lê a planilha de traduções (.xlsx).  
Como funciona: Um .xlsx é um ZIP com XML dentro: grava três colunas de texto e lê o que o Excel e outros programas salvam; recusa arquivo com senha ou danificado.  
Pai: `rpcHandlers.js`, `package_release.js`.  
Filhos: nenhum.  
Testes que o conferem: `portablePackage.test.js`, `translationSheet.test.js`.

**`src/services/updateCheck.js`**  
Serve para: Avisa se há versão nova.  
Como funciona: Pergunta ao GitHub no máximo uma vez por dia; não baixa nada.  
Pai: `rpcHandlers.js`.  
Filhos: nenhum.  
Testes que o conferem: `updateCheck.test.js`.

### `src/translation`: tradutores

**`src/translation/fixRules.js`**  
Serve para: Regras de correção criadas pelo usuário.  
Como funciona: Aplica trocas em todas as traduções antes de gravar.  
Pai: `translationPipeline.js`.  
Filhos: nenhum.  
Testes que o conferem: `nameGlossaryAndFixRules.test.js`.

**`src/translation/glossaryTerms.js`**  
Serve para: Aplica o glossário.  
Como funciona: Troca cada termo inteiro, o maior primeiro, numa passada só.  
Pai: `translationPipeline.js`, `nameGlossary.js`, `translator.js`.  
Filhos: nenhum.  
Testes que o conferem: `textToGame.test.js`.

**`src/translation/googleAdaptiveBatch.js`**  
Serve para: Ajusta o tamanho dos pedidos ao Google.  
Como funciona: Diminui quando o Google recusa e cresce devagar depois.  
Pai: `translator.js`.  
Filhos: nenhum.  
Testes que o conferem: `googleAdaptiveBatch.test.js`, `googleProviderFailureModes.test.js`.

**`src/translation/googleBatchPlanner.js`**  
Serve para: Calcula quantos textos cabem num pedido.  
Como funciona: Soma o tamanho até o limite; sempre manda ao menos um.  
Pai: `translator.js`.  
Filhos: nenhum.  
Testes que o conferem: `pluginLabelsAndBatching.test.js`, `googleAdaptiveBatch.test.js`, `googleProviderFailureModes.test.js`.

**`src/translation/nameBoxNames.js`**  
Serve para: Traduz o nome na caixa de fala.  
Como funciona: Acha `\n<Nome>`, traduz uma vez e usa em todas as falas.  
Pai: `translationPipeline.js`.  
Filhos: nenhum.  
Testes que o conferem: `nameBoxNames.test.js`.

**`src/translation/nameGlossary.js`**  
Serve para: Mantém nomes iguais no jogo todo.  
Como funciona: Traduz nomes primeiro e usa como glossário.  
Pai: `translationPipeline.js`.  
Filhos: `glossaryTerms.js`.  
Testes que o conferem: `nameGlossaryAndFixRules.test.js`.

**`src/translation/offlineDisabled.js`**  
Serve para: Responde que a tradução offline foi removida.  
Como funciona: Converte a configuração antiga para Google e devolve um erro claro.  
Pai: `main.js`, `imageFolderTranslation.js`, `imageTranslationService.js`, `gameObservation.js`, `translationPipeline.js`, `cache.js`, `translator.js`.  
Filhos: nenhum.  
Testes que o conferem: `offlineDisabled.test.js`.

**`src/translation/papagoBatchPlan.js`**  
Serve para: Monta os lotes do Papago.  
Como funciona: Agrupa por idioma de origem quando a escrita não deixa dúvida.  
Pai: `providerRotation.js`, `translator.js`.  
Filhos: `codeProtector.js`.  
Testes que o conferem: `papagoBatchSplit.test.js`, `rotationQualityFallback.test.js`, `translationRepetition.test.js`.

**`src/translation/protectedTextRetry.js`**  
Serve para: Tenta de novo quando o tradutor apagou um código.  
Como funciona: Traduz só os pedaços entre os códigos e remonta a frase.  
Pai: `translationPipeline.js`.  
Filhos: `codeProtector.js`, `placeholderIntegrityValidator.js`, `qaEngine.js`.  
Testes que o conferem: `translationRepetition.test.js`.

**`src/translation/providerRotation.js`**  
Serve para: Reveza Google, Bing e Papago.  
Como funciona: Cada serviço pega textos da mesma fila; quem bloqueia sai por um tempo.  
Pai: `translator.js`.  
Filhos: `scriptDetector.js`, `papagoBatchPlan.js`.  
Testes que o conferem: `papagoBatchSplit.test.js`, `providerPauseResume.test.js`, `providerRotation.test.js`, `oneEchoSettles.test.js`.

**`src/translation/translator.js`**  
Serve para: Conversa com cada serviço de tradução.  
Como funciona: Prepara os textos, chama Google, Bing, Papago, DeepL ou IA, corrige e devolve.  
Pai: `imageFolderTranslation.js`, `imageTranslationService.js`, `coverageGuarantor.js`, `gameObservation.js`, `translationPipeline.js`, `cheatServer.js`, `rpcHandlers.js`.  
Filhos: `jobCancellation.js`, `logDeduplicator.js`, `globalCircuitBreaker.js`, `providerErrorClassifier.js`, `providerGateway.js`, `providerHttp.js`, `codeProtector.js`, `scriptDetector.js`, `textChunker.js`, `translationQuality.js`, `cache.js`, `glossaryTerms.js`, `googleAdaptiveBatch.js`, `googleBatchPlanner.js`, `offlineDisabled.js`, `papagoBatchPlan.js`, `providerRotation.js`.  
Testes que o conferem: `test_coverage_guarantor_and_cache_integrity.test.js`, `partialApplicationPolicy.test.js`, `nameBoxNames.test.js`, `rpgmakerNameBoxCodes.test.js`, `voicedMarkSend.test.js` e mais 24.

**`src/translation/uiTerms.js`**  
Serve para: Palavras soltas de menu já traduzidas.  
Como funciona: Tabela pronta para termos como "Normal" e "Sim".  
Pai: `translationPipeline.js`, `rpgMakerAdapter.js`, `runtimeLayer.js`.  
Filhos: nenhum.  
Testes que o conferem: `rpgmakerRuntimeLayer.test.js`, `uiTermsGlossary.test.js`.

### `src/translation/extraction`: revisão do que foi extraído

**`src/translation/extraction/buildUniverse.js`**  
Serve para: Calcula quantos textos o jogo tem.  
Como funciona: Usa o que o leitor declara; se ele não souber, diz "desconhecido".  
Pai: `translationPipeline.js`.  
Filhos: nenhum.  
Testes que o conferem: `universeCount.test.js`.

**`src/translation/extraction/reviewExtraction.js`**  
Serve para: Revisa a lista extraída.  
Como funciona: Tira código, endereços e documentação e anota o motivo.  
Pai: `translationPipeline.js`.  
Filhos: nenhum.  
Testes que o conferem: `pipelineLanguageSelection.test.js`.

### `src/utils`: funções de apoio

**`src/utils/loggerManager.js`**  
Serve para: Escreve o log do programa.  
Como funciona: Põe hora, arquivo e linha e grava em `data/openT.log`.  
Pai: `server.js`, `renpyAppDataResolver.js`, `utils.js`.  
Filhos: nenhum.  
Testes que o conferem: `loggerRepeats.test.js`.

**`src/utils/pythonResolver.js`**  
Serve para: Acha o Python a usar.  
Como funciona: Prefere o que vem no programa e depois os instalados.  
Pai: `imageTranslationService.js`, `godotAdapter.js`, `rpgMakerRubyHandler.js`, `unityAdapter.js`, `wolfAdapter.js`.  
Filhos: nenhum.  
Testes que o conferem: `tests/index.js`, `renpyArchiveSafety.test.js`, `godotDialogicLines.test.js`, `nonGameInputs.test.js`, `visualLocalization.test.js` e mais 2.

**`src/utils/replaceFile.js`**  
Serve para: Grava um arquivo sem risco de ficar pela metade.  
Como funciona: Escreve ao lado e troca o nome no fim.  
Pai: `compiledLocalization.js`, `serializedLabels.js`, `godotRuntimeLayer.js`, `src/engines/godot/installCheats.js`, `languageFiles.js`, `nativeTextData.js`, `pluginTextData.js`, `rpcHandlers.js`.  
Filhos: nenhum.  
Testes que o conferem: `replaceFile.test.js`.

**`src/utils/utils.js`**  
Serve para: Funções pequenas usadas em todo lugar.  
Como funciona: Acha a pasta de dados, lê valores e reconhece mídia e código.  
Pai: `gameEngine.js`, `extractor.js`, `cache.js`.  
Filhos: `syntax_rules.json`, `loggerManager.js`.  
Testes que o conferem: `auditContracts.test.js`.

## 3. Tela, iniciador e configuração

### `ui`: tela do aplicativo

**`ui/UltraTranslateOverlay.js`**  
Serve para: Plugin antigo que traduz textos com o jogo aberto.  
Como funciona: É copiado para o jogo RPG Maker e lê uma tabela pronta.  
Situação: antigo, mas em uso pelo `rpcHandlers.js`. Não apague.  
Pai: `rpcHandlers.js`.  
Filhos: nenhum.  
Testes que o conferem: `rpcHonesty.test.js`.

**`ui/app.js`**  
Serve para: Partida da tela.  
Como funciona: Monta a página e liga cada parte de `ui/app/` na ordem certa.  
Pai: `OpenTranslatorLauncher.cs`, `fileCatalog.js`, `package_release.js`, `repoLint.js`, `index.html`.  
Filhos: `cheats.js`, `compatibility.js`, `core.js`, `games.js`, `jobs.js`, `library.js`, `logPanel.js`, `page.js`, `saves.js`, `settings.js`, `tools.js`.  
Testes que o conferem: `portablePackage.test.js`.

**`ui/favicon.ico`**  
Serve para: Ícone da janela e da aba.  
Como funciona: O servidor entrega ao navegador.  
Pai: `httpServer.js`, `index.html`.  
Filhos: nenhum.  
Testes que o conferem: `uiControlContracts.test.js`.

**`ui/i18n.js`**  
Serve para: Português e inglês da tela.  
Como funciona: Troca as frases em inglês pelas da lista em português.  
Pai: `package_release.js`, `index.html`.  
Filhos: nenhum.  
Testes que o conferem: `pipelineOutcome.test.js`, `portablePackage.test.js`, `englishStartup.test.js`, `uiControlContracts.test.js`, `uiLanguage.test.js`.

**`ui/imageTranslation.js`**  
Serve para: Aba Traduzir imagens.  
Como funciona: Mostra a lista, a prévia e a revisão.  
Pai: `index.html`.  
Filhos: nenhum.  
Testes que o conferem: `uiControlContracts.test.js`, `uiLanguage.test.js`.

**`ui/index.html`**  
Serve para: Página inicial do aplicativo.  
Como funciona: Carrega os estilos e os scripts.  
Pai: `OpenTranslatorLauncher.cs`, `httpServer.js`, `package_release.js`.  
Filhos: `OpenTranslator.png`, `app.js`, `favicon.ico`, `i18n.js`, `imageTranslation.js`, `image-translation.css`, `xssGuard.js`.  
Testes que o conferem: `localAccessRules.test.js`, `xss_ui.test.js`, `portablePackage.test.js`, `englishStartup.test.js`.

**`ui/xssGuard.js`**  
Serve para: Impede que um texto vire código na tela.  
Como funciona: Limpa tudo antes de mostrar.  
Pai: `package_release.js`, `index.html`.  
Filhos: nenhum.  
Testes que o conferem: `xss_ui.test.js`, `portablePackage.test.js`, `uiHealth.test.js`.

### `ui/NotoSans/cjk`

**`ui/NotoSans/cjk/NotoSansCJKsc-Regular.otf`**  
Serve para: Letra com japonês, chinês e coreano.  
Como funciona: Usada quando a letra comum não tem o símbolo.  
Pai: `base.css`.  
Filhos: nenhum.

### `ui/app`: partes da tela, uma por assunto

**`ui/app/cheats.js`**  
Serve para: Aba Trapaças.  
Como funciona: Mostra e muda valores do jogo aberto e os atalhos de teclado.  
Pai: `app.js`.  
Filhos: `core.js`, `games.js`, `jobs.js`, `library.js`, `texts.js`.

**`ui/app/compatibility.js`**  
Serve para: Aba Compatibilidade.  
Como funciona: Mostra o que foi provado em cada tipo de jogo e mede a velocidade.  
Pai: `app.js`, `library.js`.  
Filhos: `core.js`, `texts.js`.

**`ui/app/core.js`**  
Serve para: Base que toda a tela usa.  
Como funciona: Fala com o servidor, guarda o estado, protege textos contra código e salva as configurações.  
Pai: `package_release.js`, `app.js`, `cheats.js`, `compatibility.js`, `editGame.js`, `games.js`, `jobs.js`, `library.js`, `logPanel.js`, `page.js`, `saves.js`, `settings.js`, `tools.js`.  
Filhos: `library.js`, `texts.js`.  
Testes que o conferem: `frontendPolicy.test.js`, `http_rpc_security.test.js`, `localAccessRules.test.js`, `portablePackage.test.js`.

**`ui/app/editGame.js`**  
Serve para: Janela de um jogo.  
Como funciona: Traduzir, prévia, recuperação, detalhes e ferramentas do jogo.  
Pai: `library.js`, `settings.js`.  
Filhos: `core.js`, `games.js`, `jobs.js`, `library.js`, `logPanel.js`, `texts.js`.

**`ui/app/games.js`**  
Serve para: Jogos da biblioteca.  
Como funciona: Carrega, salva, remove, reconhece o tipo e abre o jogo.  
Pai: `app.js`, `cheats.js`, `editGame.js`, `library.js`, `settings.js`.  
Filhos: `core.js`, `library.js`, `logPanel.js`, `texts.js`.

**`ui/app/jobs.js`**  
Serve para: Fim das traduções.  
Como funciona: Avisa quando terminam, mostra os pendentes, abre a revisão de linhas e avisa de versão nova.  
Pai: `app.js`, `cheats.js`, `editGame.js`, `tools.js`.  
Filhos: `core.js`.

**`ui/app/library.js`**  
Serve para: Aba Jogos e janelas de aviso.  
Como funciona: Recebe o jogo arrastado, mostra a lista, faz perguntas e abre a escolha de arquivo.  
Pai: `app.js`, `cheats.js`, `core.js`, `editGame.js`, `games.js`, `saves.js`, `settings.js`, `tools.js`.  
Filhos: `compatibility.js`, `core.js`, `editGame.js`, `games.js`, `saves.js`, `texts.js`.

**`ui/app/logPanel.js`**  
Serve para: Aba Log.  
Como funciona: Busca as linhas novas enquanto a janela está visível.  
Pai: `app.js`, `editGame.js`, `games.js`.  
Filhos: `core.js`.

**`ui/app/page.js`**  
Serve para: Desenho da página.  
Como funciona: Escreve o menu e as abas no HTML.  
Pai: `package_release.js`, `app.js`.  
Filhos: `OpenTranslator.png`, `core.js`, `texts.js`, `base.css`, `layout.css`.  
Testes que o conferem: `portablePackage.test.js`.

**`ui/app/saves.js`**  
Serve para: Aba Saves.  
Como funciona: Lista os saves, abre a pasta e apaga só depois de confirmar.  
Pai: `app.js`, `library.js`, `settings.js`.  
Filhos: `core.js`, `library.js`, `texts.js`, `tools.js`.

**`ui/app/settings.js`**  
Serve para: Aba Configurações e glossário.  
Como funciona: Salva cada campo quando ele muda.  
Pai: `app.js`.  
Filhos: `core.js`, `editGame.js`, `games.js`, `library.js`, `saves.js`, `texts.js`.

**`ui/app/texts.js`**  
Serve para: Textos em inglês e listas de idiomas.  
Como funciona: Cada parte da tela pega daqui os nomes; o português fica em `ui/i18n.js`.  
Pai: `cheats.js`, `compatibility.js`, `core.js`, `editGame.js`, `games.js`, `library.js`, `page.js`, `saves.js`, `settings.js`, `tools.js`.  
Filhos: nenhum.  
Testes que o conferem: `fileCatalog.test.js`.

**`ui/app/tools.js`**  
Serve para: Botões de ferramentas.  
Como funciona: Pacotes, planilha do Excel, autoteste, diagnóstico e limpeza do cache.  
Pai: `app.js`, `saves.js`.  
Filhos: `core.js`, `jobs.js`, `library.js`, `texts.js`.

### `ui/rawres`

**`ui/rawres/notdef.ttf`**  
Serve para: Última letra reserva da tela.  
Como funciona: O `base.css` usa quando nenhuma outra letra tem o símbolo.  
Pai: `base.css`.  
Filhos: nenhum.

### `ui/styles`

**`ui/styles/base.css`**  
Serve para: Cores, letras, botões e campos.  
Como funciona: O navegador aplica em todas as abas.  
Pai: `page.js`.  
Filhos: `opent_PGMMV_font.ttf`, `NotoSansCJKsc-Regular.otf`, `notdef.ttf`.  
Testes que o conferem: `uiControlContracts.test.js`.

**`ui/styles/image-translation.css`**  
Serve para: Aparência da aba de imagens.  
Como funciona: Vale só para essa aba.  
Pai: `index.html`.  
Filhos: nenhum.

**`ui/styles/layout.css`**  
Serve para: Posição de cada parte da tela.  
Como funciona: Define colunas, listas e janelas.  
Pai: `page.js`.  
Filhos: nenhum.  
Testes que o conferem: `shutdownHttp.test.js`.

### `launcher`: código do opentranslator.exe

**`launcher/OpenTranslatorLauncher.cs`**  
Serve para: Código-fonte do `OpenTranslator.exe`.  
Como funciona: Em C#: confere os arquivos, liga o Node, abre a janela, põe o ícone perto do relógio e desliga tudo na saída.  
Pai: `package_release.js`.  
Filhos: `OpenTranslator.exe`, `OpenTranslator.ico`, `server.js`, `httpServer.js`, `rpcHandlers.js`, `app.js`, `index.html`.  
Testes que o conferem: `uiControlContracts.test.js`.

### `config`: configuração igual para todos

**`config/automationCompatibilityEvidence.json`**  
Serve para: Liga cada afirmação de compatibilidade ao teste que a prova.  
Como funciona: O script `update-compatibility.js` grava; um teste confere se as provas existem.  
Pai: `update-compatibility.js`, `ENGINE_SUPPORT_MATRIX.md`, `main.js`.  
Filhos: `compatibilityRepair.test.js`, `electronWebBundle.test.js`, `godotPckHeader.test.py`, `automationCli.test.js`.  
Testes que o conferem: `compatibilityEvidence.test.js`.

**`config/engineCompatibility.json`**  
Serve para: Dados da aba Compatibilidade.  
Como funciona: O servidor lê e a tela mostra o que funciona e os limites de cada tipo de jogo.  
Pai: `GUIA-DETALHADO.md`, `ENGINE_SUPPORT_MATRIX.md`, `main.js`, `engineCapabilityMatrix.js`, `rpcHandlers.js`.  
Filhos: `README.md`, `adapterBackupGate.test.js`, `writeCrash.test.js`, `cocosCompiledLocalization.test.js`, `compatibilityRepair.test.js`, `constructTransaction.test.js`, `electronOverrideFolder.test.js`, `electronWebBundle.test.js`, `engineDetectionEvidence.test.js`, `executableCompatibility.test.js`, `flashFormat.test.js`, `godotVersions.test.js`, `nonGameInputs.test.js`, `packedFormats.test.js`, `pixelGameProject.test.js`, `renpyVerifyTargetLocale.test.js`, `rpgMakerTransaction.test.js`, `scriptEngines.test.js`, `structuredWebLocalization.test.js`, `wolfRecoveryIntegrity.test.js`.  
Testes que o conferem: `engineProof.test.js`, `docsMatchCode.test.js`, `packageExcludesUserKeys.test.js`, `englishStartup.test.js`, `uiLanguage.test.js`.

**`config/syntax_rules.json`**  
Serve para: Regras de código que não pode ser traduzido.  
Como funciona: Lista prefixos perigosos, pastas protegidas e chaves de interface; `src/utils/utils.js` lê.  
Pai: `utils.js`.  
Filhos: nenhum.

### `loaders`: fonte usada na tela e em jogos

**`loaders/opent_PGMMV_font.ttf`**  
Serve para: Letra usada na tela e em jogos.  
Como funciona: A tela a carrega, e o programa a copia para jogos que não têm as letras com acento.  
Pai: `staticAssetPolicy.js`, `rpcHandlers.js`, `package_release.js`, `base.css`.  
Filhos: nenhum.  
Testes que o conferem: `http_rpc_security.test.js`, `localAccessRules.test.js`, `portablePackage.test.js`.

## 4. Ferramentas e modelos (`resources`, `tools`, `.github`)

### `resources`: ferramentas e modelos

**`resources/OpenTranslator.ico`**  
Serve para: Ícone do programa.  
Como funciona: É colocado dentro do `OpenTranslator.exe`.  
Pai: `OpenTranslatorLauncher.cs`, `package_release.js`.  
Filhos: nenhum.  
Testes que o conferem: `uiControlContracts.test.js`.

**`resources/OpenTranslator.png`**  
Serve para: Imagem do ícone: balão de fala com os botões de um controle.  
Como funciona: Aparece na tela do aplicativo.  
Pai: `staticAssetPolicy.js`, `page.js`, `index.html`.  
Filhos: nenhum.  
Testes que o conferem: `localAccessRules.test.js`.

**`resources/UberWolfCli.exe`**  
Serve para: Programa de terceiros que abre pacotes do Wolf RPG.  
Como funciona: É chamado pela linha de comando.  
Pai: `baseEngineAdapter.js`, `wolfAdapter.js`, `WolfRPGMediaExtractor.js`, `rpcHandlers.js`.  
Filhos: nenhum.

**`resources/captureGameWindow.ps1`**  
Serve para: Fotografa a janela do jogo.  
Como funciona: Confere se é o processo certo e usa o Windows.  
Pai: `gameObservation.js`.  
Filhos: nenhum.

**`resources/rpgMakerObservationProbe.js`**  
Serve para: Observa textos numa cópia de teste do MV/MZ.  
Como funciona: Anota o que é desenhado; só para investigar defeitos.  
Situação: só para investigar defeitos.  
Pai: nenhum no programa; só os testes o usam.  
Filhos: nenhum.  
Testes que o conferem: `gameObservation.test.js`.

**`resources/stop-owned-process.ps1`**  
Serve para: Encerra um processo nosso com segurança.  
Como funciona: Confere e encerra pelo mesmo objeto do Windows, sem trocar de alvo.  
Pai: `ownedProcessRegistry.js`, `package_release.js`.  
Filhos: nenhum.  
Testes que o conferem: `portablePackage.test.js`.

**`resources/visual_check.py`**  
Serve para: Confere a imagem redesenhada.  
Como funciona: Procura resto de letra e sobreposição; devolve só contagens.  
Pai: `visual_pages.py`.  
Filhos: nenhum.

**`resources/visual_geometry.py`**  
Serve para: Gira recortes sem perder qualidade.  
Como funciona: Funções usadas na leitura e no desenho.  
Pai: `visual_localization.py`, `visual_ocr.py`.  
Filhos: nenhum.  
Testes que o conferem: `visualLocalizationFixture.py`.

**`resources/visual_localization.py`**  
Serve para: Apaga o texto antigo e escreve o novo na imagem.  
Como funciona: Usa o G'MIC para refazer o fundo.  
Pai: `imageTranslationService.js`.  
Filhos: `visual_geometry.py`, `visual_title_card.py`.  
Testes que o conferem: `visualLocalizationFixture.py`.

**`resources/visual_ocr.py`**  
Serve para: Lê o texto das imagens.  
Como funciona: Usa o RapidOCR no próprio computador.  
Pai: `imageTranslationService.js`.  
Filhos: `visual_geometry.py`.

**`resources/visual_pages.py`**  
Serve para: Traduz páginas inteiras.  
Como funciona: Junta linhas em balões e redesenha com a tradução.  
Pai: `imageFolderTranslation.js`.  
Filhos: `visual_check.py`.

**`resources/visual_title_card.py`**  
Serve para: Redesenha títulos de imagens.  
Como funciona: Usa as cores e a luz da própria arte.  
Pai: `visual_localization.py`.  
Filhos: nenhum.

### `resources/evb`

**`resources/evb/evb_unpack.py`**  
Serve para: Abre jogos empacotados com Enigma Virtual Box.  
Como funciona: Usa a biblioteca `evbunpack` para tirar os arquivos.  
Pai: `rpcHandlers.js`.  
Filhos: nenhum.

### `resources/javascript`

**`resources/javascript/ACORN-LICENSE`**  
Serve para: Licença da biblioteca acorn.  
Como funciona: Texto obrigatório para distribuir.  
Pai: nenhum.  
Filhos: nenhum.

**`resources/javascript/acorn-provenance.json`**  
Serve para: Origem da acorn.  
Como funciona: Guarda versão e código de conferência.  
Pai: nenhum.  
Filhos: nenhum.

**`resources/javascript/acorn.cjs`**  
Serve para: Lê código JavaScript com precisão.  
Como funciona: Transforma o código em árvore, para trocar só os textos certos.  
Pai: `compiledLocalization.js`, `serializedLabels.js`, `webBundleStrings.js`, `repoLint.js`.  
Filhos: nenhum.  
Testes que o conferem: `electronWebBundle.test.js`, `uiWiring.test.js`.

### `resources/renpy`

**`resources/renpy/LICENSE.txt`**  
Serve para: Licença das ferramentas de Ren'Py.  
Como funciona: Texto obrigatório para distribuir.  
Pai: nenhum.  
Filhos: nenhum.

**`resources/renpy/safe_archive.py`**  
Serve para: Lê o índice dos `.rpa` com segurança.  
Como funciona: Aceita só dados simples, para um pacote malicioso não rodar código.  
Pai: `rpatool.py`, `unpack_renpy_all.py`.  
Filhos: nenhum.

**`resources/renpy/unpack_renpy_all.py`**  
Serve para: Abre pacotes e scripts de um jogo Ren'Py.  
Como funciona: Usa o `rpatool` e o `unrpyc` e gera os `.rpy`.  
Pai: `renpyAdapter.js`, `renpyExtractor.js`.  
Filhos: `safe_archive.py`.  
Testes que o conferem: `renpyArchiveSafety.test.py`.

### `resources/renpy/rpatool`

**`resources/renpy/rpatool/rpatool.py`**  
Serve para: Abre e cria pacotes `.rpa`.  
Como funciona: Lê o índice, extrai ou monta o pacote.  
Pai: `extract_rpa_helper.py`, `rpcHandlers.js`.  
Filhos: `safe_archive.py`.  
Testes que o conferem: `renpyArchiveSafety.test.py`.

### `resources/rpgmaker`

**`resources/rpgmaker/marshal_bridge.py`**  
Serve para: Ponte para os dados do RPG Maker antigo.  
Como funciona: Extrai e troca textos usando o módulo abaixo.  
Pai: `rpgMakerRubyHandler.js`.  
Filhos: `ruby_marshal_codec.py`.

**`resources/rpgmaker/ruby_marshal_codec.py`**  
Serve para: Entende o formato de dados do Ruby.  
Como funciona: Lê os limites de cada texto sem executar Ruby.  
Pai: `marshal_bridge.py`.  
Filhos: nenhum.  
Testes que o conferem: `rubyMarshalCodec.test.py`.

### `resources/templates`

**`resources/templates/OpenTranslatorCheats.js`**  
Serve para: Painel F8 do RPG Maker MV/MZ.  
Como funciona: Plugin copiado para o jogo.  
Pai: `src/engines/rpgmaker/installCheats.js`.  
Filhos: nenhum.  
Testes que o conferem: `rpgMakerCheats.test.js`, `runtimePlugins.test.js`.

**`resources/templates/OpenTranslatorRuntime.js`**  
Serve para: Mostra traduções de textos criados durante o jogo.  
Como funciona: Plugin que lê `opentranslator/runtime.json`.  
Pai: `runtimeLayer.js`.  
Filhos: nenhum.  
Testes que o conferem: `rpgmakerRuntimeLayer.test.js`.

**`resources/templates/OpenTranslatorSmoke.js`**  
Serve para: Percorre o jogo atrás de erros.  
Como funciona: Só entra na cópia temporária do comando `smoke`.  
Pai: `smokeTest.js`.  
Filhos: nenhum.  
Testes que o conferem: `rpgmakerSmokeTest.test.js`.

**`resources/templates/OpenTranslatorTextWrap.js`**  
Serve para: Quebra as falas na largura da janela.  
Como funciona: Mede cada palavra e pula linha.  
Pai: `installTextWrap.js`.  
Filhos: nenhum.  
Testes que o conferem: `nativeMessageBlocks.test.js`, `rpgmakerDisplayNames.test.js`, `runtimePlugins.test.js`, `textWrapMvFlush.test.js`.

### `resources/unity`

**`resources/unity/Mono.Cecil.Rocks.dll`**  
Serve para: Complemento da Mono.Cecil.  
Como funciona: Funções extras para editar métodos.  
Pai: `cecil_bridge.ps1`.  
Filhos: nenhum.

**`resources/unity/Mono.Cecil.dll`**  
Serve para: Biblioteca que lê e altera DLLs .NET.  
Como funciona: Usada pelo `cecil_bridge.ps1` e pelo `speed_patch.ps1`.  
Pai: `cecil_bridge.ps1`, `speed_patch.ps1`.  
Filhos: nenhum.

**`resources/unity/OpenTranslatorSpeed.cs`**  
Serve para: Peça da velocidade com Ctrl.  
Como funciona: É compilada e colocada no jogo Unity Mono.  
Pai: `speed_patch.ps1`.  
Filhos: nenhum.

### `resources/unity/xunity_plugin`

**`resources/unity/xunity_plugin/UltraBatchEndpoint.cs`**  
Serve para: Código-fonte do plugin para o XUnity AutoTranslator.  
Como funciona: Manda grupos de textos ao servidor local.  
Pai: `UltraBatchEndpoint.csproj`.  
Filhos: nenhum.

**`resources/unity/xunity_plugin/UltraBatchEndpoint.csproj`**  
Serve para: Receita para compilar o plugin.  
Como funciona: O compilador do .NET lê.  
Pai: nenhum.  
Filhos: `UltraBatchEndpoint.cs`, `UltraBatchEndpoint.dll`.

**`resources/unity/xunity_plugin/UltraBatchEndpoint.dll`**  
Serve para: O plugin já compilado.  
Como funciona: É copiado para jogos Unity que usam o AutoTranslator.  
Pai: `UltraBatchEndpoint.csproj`, `rpcHandlers.js`.  
Filhos: nenhum.

### `resources/unreal`

**`resources/unreal/retoc.exe`**  
Serve para: Programa de terceiros que lê pacotes novos do Unreal.  
Como funciona: É chamado pela linha de comando.  
Pai: `UnrealMediaExtractor.js`.  
Filhos: nenhum.  
Testes que o conferem: `portablePackage.test.js`.

### `tools`: manutenção

**`tools/fileCatalog.js`**  
Serve para: Mantém o catálogo de arquivos certo.  
Como funciona: Procura as ligações no código e reescreve pai, filhos, testes, avisos e números; com `--check`, só avisa o que está velho.  
Pai: nenhum no programa; só os testes o usam.  
Filhos: `ARQUIVOS-CATALOGO.md`, `skills-lock.json`, `tests/index.js`, `app.js`.  
Testes que o conferem: `docsMatchCode.test.js`, `fileCatalog.test.js`.

**`tools/package_release.js`**  
Serve para: Monta o pacote portátil.  
Como funciona: Copia o necessário, compila o iniciador, confere e gera a lista de códigos.  
Pai: `release.yml`, `package.json`.  
Filhos: `CHANGELOG.md`, `OpenTranslator.exe`, `OpenTranslatorLauncher.cs`, `opent_PGMMV_font.ttf`, `opentranslator.cmd`, `package.json`, `OpenTranslator.ico`, `stop-owned-process.ps1`, `server.js`, `main.js`, `shutdownCoordinator.js`, `httpServer.js`, `translationSheet.js`, `app.js`, `core.js`, `page.js`, `i18n.js`, `index.html`, `xssGuard.js`.  
Testes que o conferem: `packageExcludesUserKeys.test.js`, `portablePackage.test.js`, `uiControlContracts.test.js`.

**`tools/pluginCorpusAudit.js`**  
Serve para: Mede as regras sobre muitos plugins de RPG Maker.  
Como funciona: Lê pastas de plugins e mostra como cada campo foi entendido; uso manual.  
Situação: comando manual.  
Pai: nenhum.  
Filhos: `gameKeys.js`, `nativeTextData.js`, `pluginAnnotations.js`, `pluginTextData.js`.

**`tools/repoLint.js`**  
Serve para: Procura erros de escrita no código.  
Como funciona: Confere a sintaxe de todos os `.js` e as regras do projeto.  
Pai: `package.json`.  
Filhos: `CHANGELOG.md`, `OpenTranslator.exe`, `opentranslator.cmd`, `acorn.cjs`, `server.js`, `skills-lock.json`, `tests/index.js`, `successAudit.js`, `app.js`.

**`tools/reprocessIdentity.js`**  
Serve para: Acha linhas de Ren'Py que ficaram iguais ao original.  
Como funciona: Lê as traduções gravadas e lista as pendentes; uso manual.  
Situação: comando manual.  
Pai: nenhum no programa; só os testes o usam.  
Filhos: `scriptDetector.js`.  
Testes que o conferem: `identityReprocessCycle.test.js`.

**`tools/successAudit.js`**  
Serve para: Procura "sucesso" declarado sem prova.  
Como funciona: Lê o código e aponta trechos suspeitos.  
Pai: `package.json`, `repoLint.js`.  
Filhos: nenhum.  
Testes que o conferem: `successInvariant.test.js`.

**`tools/test_coverage.js`**  
Serve para: Mede se um validador está todo testado.  
Como funciona: Roda dois testes e exige 100% dele.  
Pai: `package.json`.  
Filhos: `placeholderIntegrityValidator.js`, `stateBootstrap.js`, `placeholderInputTypes.test.js`, `placeholderMultiplicity.test.js`.

### `tools/clean-windows`

**`tools/clean-windows/inside.ps1`**  
Serve para: Teste que roda dentro do Windows limpo.  
Como funciona: Abre o pacote e grava o resultado.  
Pai: `run.ps1`.  
Filhos: `OpenTranslator.exe`, `probe.js`.

**`tools/clean-windows/probe.js`**  
Serve para: Traduz e desfaz um jogo inventado.  
Como funciona: Usa o programa empacotado, sem internet.  
Pai: `release.yml`, `inside.ps1`.  
Filhos: `main.js`, `gameService.js`.

**`tools/clean-windows/run.ps1`**  
Serve para: Abre o Windows Sandbox e testa o pacote.  
Como funciona: Prepara a pasta e chama o `inside.ps1`.  
Pai: nenhum.  
Filhos: `inside.ps1`.

### `tools/maintenance`

**`tools/maintenance/project_cleanup.py`**  
Serve para: Arquiva sobras do projeto.  
Como funciona: Move alvos definidos e confere os códigos; nunca pega dados do usuário.  
Pai: nenhum no programa; só os testes o usam.  
Filhos: `skills-lock.json`.  
Testes que o conferem: `projectCleanup.test.js`.

### `.github/workflows`: tarefas que o github roda sozinho

**`.github/workflows/release.yml`**  
Serve para: Monta o pacote portátil no GitHub.  
Como funciona: Instala, testa, gera o ZIP e testa o programa num Windows novo com um jogo inventado.  
Pai: nenhum.  
Filhos: `OpenTranslator.exe`, `package.json`, `probe.js`, `package_release.js`.

**`.github/workflows/verify.yml`**  
Serve para: Testa cada envio ao GitHub.  
Como funciona: Roda `npm run verify` num Windows do GitHub e marca o PR como aprovado ou não.  
Pai: nenhum.  
Filhos: `package.json`.

## 5. Testes

Cada teste roda num processo separado, com dados temporários e jogos inventados. O pai de todos é o `tests/index.js`. Em "Filhos" estão os arquivos que o teste usa.

### `tests`: testes

**`tests/fastClock.js`**  
Serve para: Faz o relógio correr mais rápido num teste.  
Como funciona: Acelera esperas e datas juntas, só em testes com serviço falso.  
Pai: `googleAdaptiveBatch.test.js`, `googleProviderFailureModes.test.js`.  
Filhos: nenhum.

**`tests/formatFixture.js`**  
Serve para: Peças comuns dos testes de formato.  
Como funciona: Leva um jogo inventado pelo caminho completo: detectar, traduzir, gravar e desfazer.  
Pai: `writeCrash.test.js`, `flashFormat.test.js`, `packedFormats.test.js`, `scriptEngines.test.js`.  
Filhos: `engineDetector.js`, `engineRegistry.js`, `translationPipeline.js`.

**`tests/index.js`**  
Serve para: Programa que roda todos os testes.  
Como funciona: Tem a lista de testes, abre cada um separado e falha se algum falhar ou faltar.  
Pai: `update-compatibility.js`, `package.json`, `engineProof.test.js`, `auditContracts.test.js`, `runnerRegistry.test.js`, `runnerStateIsolation.test.js`, `fileCatalog.js`, `repoLint.js`.  
Filhos: os 233 testes e o que mais ele abre.

**`tests/screenSource.js`**  
Serve para: Código da tela para os testes.  
Como funciona: Junta `ui/app.js` e `ui/app/` em um texto só.  
Pai: `xss_ui.test.js`, `nonGameInputs.test.js`, `jobFinishMessage.test.js`, `pipelineOutcome.test.js`, `englishStartup.test.js`, `uiControlContracts.test.js`, `uiFrontendDefaults.test.js`, `uiHealth.test.js`, `uiLanguage.test.js`, `uiWiring.test.js`.  
Filhos: nenhum.

**`tests/stateBootstrap.js`**  
Serve para: Protege seus dados durante os testes.  
Como funciona: Cria uma pasta de dados temporária antes de cada teste.  
Pai: `tests/index.js`, `startupRecovery.test.js`, `txBackupRecovery.test.js`, `test_coverage.js`.  
Filhos: nenhum.

### `tests/fixtures/godot`

**`tests/fixtures/godot/versions.json`**  
Serve para: Pequenos arquivos de várias versões do Godot.  
Como funciona: Guardados em texto; o teste das versões monta os jogos com eles.  
Pai: `godotVersions.test.js`.  
Filhos: nenhum.

### `tests/manual`

**`tests/manual/makeVisualOcrFixtures.py`**  
Serve para: Cria imagens inventadas com texto.  
Como funciona: Gera sempre as mesmas imagens e as respostas certas.  
Pai: nenhum.  
Filhos: nenhum.

**`tests/manual/mzRuntimeFixture.html`**  
Serve para: Página de um jogo MZ inventado.  
Como funciona: Usada pelo arquivo `.js` de mesmo nome.  
Pai: `mzRuntimeFixture.js`.  
Filhos: nenhum.

**`tests/manual/mzRuntimeFixture.js`**  
Serve para: Teste manual com jogo MZ inventado.  
Como funciona: Monta o jogo, traduz pela linha de comando e abre.  
Pai: nenhum.  
Filhos: `main.js`, `mzRuntimeFixture.html`.

**`tests/manual/visualLocalizationFixture.py`**  
Serve para: Imagens inventadas para troca de texto.  
Como funciona: Cria a imagem, traduz e confere o resultado.  
Pai: `visualLocalization.test.js`.  
Filhos: `visual_geometry.py`, `visual_localization.py`.

**`tests/manual/visualMatrixUi.py`**  
Serve para: Compara leitura automática e revisão humana.  
Como funciona: Mede o acerto do texto e da posição.  
Pai: nenhum.  
Filhos: nenhum.

### `tests/regression`

**`tests/regression/circuit_breaker_100_workers.test.js`**  
Serve para: Cem pedidos ao mesmo tempo respeitam a mesma pausa.  
Pai: `tests/index.js`.  
Filhos: `globalCircuitBreaker.js`.

**`tests/regression/completion_state.test.js`**  
Serve para: Um trabalho passa pelos estados certos até terminar.  
Pai: `tests/index.js`.  
Filhos: `translationAccounting.js`.

**`tests/regression/engine_detection.test.js`**  
Serve para: Cada tipo de jogo é reconhecido em pastas inventadas.  
Pai: `tests/index.js`.  
Filhos: `engineDetector.js`.

**`tests/regression/engine_diagnostic_routing.test.js`**  
Serve para: O diagnóstico usado é o do tipo de jogo detectado.  
Pai: `tests/index.js`.  
Filhos: `engineRoutingGuard.js`, `renpyAppDataResolver.js`.

**`tests/regression/engine_launch_routing.test.js`**  
Serve para: Cada tipo de jogo é aberto do jeito certo.  
Pai: `tests/index.js`.  
Filhos: `engineRoutingGuard.js`, `renpyAppDataResolver.js`.

**`tests/regression/engine_routing_all_engines.test.js`**  
Serve para: Todo tipo de jogo tem um leitor.  
Pai: `tests/index.js`.  
Filhos: `engineRoutingGuard.js`, `renpyAppDataResolver.js`.

**`tests/regression/job_persistence_117k_realistic.test.js`**  
Serve para: Um trabalho enorme é salvo e lido sem perda.  
Pai: `tests/index.js`.  
Filhos: `jobPersistence.js`, `translationAccounting.js`.

**`tests/regression/log_deduplication.test.js`**  
Serve para: Avisos repetidos viram um resumo.  
Pai: `tests/index.js`.  
Filhos: `logDeduplicator.js`.

**`tests/regression/placeholder_preservation.test.js`**  
Serve para: Códigos do jogo voltam iguais, e o autoteste percebe uma proteção quebrada.  
Pai: `tests/index.js`.  
Filhos: `selfTest.js`, `globalCircuitBreaker.js`, `codeProtector.js`.

**`tests/regression/plugin_rollback.test.js`**  
Serve para: Um plugin alterado volta ao original.  
Pai: `tests/index.js`.  
Filhos: `pluginSafePatcher.js`.

**`tests/regression/plugin_safe_patch.test.js`**  
Serve para: A troca em plugins muda só o texto e recusa casos perigosos.  
Pai: `tests/index.js`.  
Filhos: `pluginSafePatcher.js`.

**`tests/regression/plugin_string_extraction.test.js`**  
Serve para: Textos de plugins são encontrados.  
Pai: `tests/index.js`.  
Filhos: `pluginSafePatcher.js`.

**`tests/regression/plugin_syntax_validation.test.js`**  
Serve para: O plugin continua válido depois da troca.  
Pai: `tests/index.js`.  
Filhos: `pluginSafePatcher.js`.

**`tests/regression/provider_bypass_prevention.test.js`**  
Serve para: Nenhuma chamada foge da porta única dos serviços.  
Pai: `tests/index.js`.  
Filhos: `globalCircuitBreaker.js`, `providerGateway.js`.

**`tests/regression/provider_circuit_half_open.test.js`**  
Serve para: Depois da pausa sai só um pedido de teste.  
Pai: `tests/index.js`.  
Filhos: `globalCircuitBreaker.js`.

**`tests/regression/provider_error_classifier.test.js`**  
Serve para: Cada erro de serviço recebe o nome certo.  
Pai: `tests/index.js`.  
Filhos: `providerErrorClassifier.js`.

**`tests/regression/provider_failover_strict.test.js`**  
Serve para: A troca de serviço respeita as regras rígidas.  
Pai: `tests/index.js`.  
Filhos: `globalCircuitBreaker.js`, `providerGateway.js`.

**`tests/regression/provider_health.test.js`**  
Serve para: O painel de saúde dos serviços mostra dados coerentes.  
Pai: `tests/index.js`.  
Filhos: `globalCircuitBreaker.js`.

**`tests/regression/provider_rate_limit_storm.test.js`**  
Serve para: Muitos bloqueios juntos não viram uma enxurrada de pedidos.  
Pai: `tests/index.js`.  
Filhos: `globalCircuitBreaker.js`.

**`tests/regression/provider_resume.test.js`**  
Serve para: O serviço volta a ser usado depois da pausa.  
Pai: `tests/index.js`.  
Filhos: `jobPersistence.js`.

**`tests/regression/renpy_variable_healing.test.js`**  
Serve para: Variáveis do Ren'Py estragadas são consertadas ao gravar.  
Pai: `tests/index.js`.  
Filhos: `renpyAdapter.js`, `renpyCommon.js`, `renpyInjector.js`, `renpyValidator.js`.

**`tests/regression/test_coverage_guarantor_and_cache_integrity.test.js`**  
Serve para: A segunda passagem acha o que faltou e o cache fica íntegro.  
Pai: `tests/index.js`.  
Filhos: `coverageGuarantor.js`, `translationMemory.js`, `translator.js`.

**`tests/regression/test_text_chunking_and_provider_resilience.test.js`**  
Serve para: Textos longos são divididos e juntados sem perda.  
Pai: `tests/index.js`.  
Filhos: `globalCircuitBreaker.js`, `providerErrorClassifier.js`, `textChunker.js`.

**`tests/regression/translation_accounting.test.js`**  
Serve para: A conta dos textos fecha.  
Pai: `tests/index.js`.  
Filhos: `translationAccounting.js`.

**`tests/regression/translation_accounting_realistic.test.js`**  
Serve para: A conta fecha também num trabalho grande inventado.  
Pai: `tests/index.js`.  
Filhos: `translationAccounting.js`.

**`tests/regression/translation_resume.test.js`**  
Serve para: A tradução continua de onde parou.  
Pai: `tests/index.js`.  
Filhos: `jobPersistence.js`.

**`tests/regression/unit_of_count_consistency.test.js`**  
Serve para: Todos os relatórios contam da mesma forma.  
Pai: `tests/index.js`.  
Filhos: `translationAccounting.js`.

**`tests/regression/unity_code_protector.test.js`**  
Serve para: Tags do Unity são protegidas.  
Pai: `tests/index.js`.  
Filhos: `codeProtector.js`.

### `tests/security`

**`tests/security/frontendPolicy.test.js`**  
Serve para: A tela tem as proteções do navegador ligadas.  
Pai: `tests/index.js`.  
Filhos: `translationMemory.js`, `cache.js`, `httpServer.js`, `core.js`.

**`tests/security/http_rpc_security.test.js`**  
Serve para: O servidor recusa pedidos de fora ou sem senha da sessão.  
Pai: `tests/index.js`.  
Filhos: `opent_PGMMV_font.ttf`, `server.js`, `core.js`.

**`tests/security/localAccessRules.test.js`**  
Serve para: Só a própria tela fala com o servidor, e só os arquivos permitidos saem.  
Pai: `tests/index.js`.  
Filhos: `opent_PGMMV_font.ttf`, `OpenTranslator.png`, `sessionGuard.js`, `staticAssetPolicy.js`, `core.js`, `index.html`.

**`tests/security/owned_process_security.test.js`**  
Serve para: O programa só encerra processos que são dele.  
Pai: `tests/index.js`.  
Filhos: `ownedProcessRegistry.js`.

**`tests/security/renpyArchiveSafety.test.js`**  
Serve para: Chama o teste em Python de mesmo nome e confere quantos rodaram.  
Pai: `tests/index.js`.  
Filhos: `pythonResolver.js`, `renpyArchiveSafety.test.py`.

**`tests/security/renpyArchiveSafety.test.py`**  
Serve para: Pacotes Ren'Py maliciosos não rodam código nem gravam fora da pasta.  
Pai: `renpyArchiveSafety.test.js`.  
Filhos: `rpatool.py`, `unpack_renpy_all.py`.

**`tests/security/xss_ui.test.js`**  
Serve para: Texto de jogo ou serviço não vira código na tela.  
Pai: `tests/index.js`.  
Filhos: `screenSource.js`, `index.html`, `xssGuard.js`.

### `tests/unit/backup`: testes de gravação e backup

**`tests/unit/backup/adapterBackupGate.test.js`**  
Serve para: Se o backup falha, nada é gravado; só a sessão certa é desfeita.  
Pai: `engineCompatibility.json`, `tests/index.js`.  
Filhos: `cocos2dxAdapter.js`, `cocosCreatorAdapter.js`, `defoldAdapter.js`, `electronAdapter.js`, `gameMakerAdapter.js`, `genericAdapter.js`, `unrealAdapter.js`.

**`tests/unit/backup/applyContainmentAlias.test.js`**  
Serve para: A pasta de backup por atalho é aceita, mas não a que foge do jogo.  
Pai: `tests/index.js`.  
Filhos: `applyContract.js`.

**`tests/unit/backup/applyContract.test.js`**  
Serve para: O leitor declara os arquivos e os códigos de cada um.  
Pai: `tests/index.js`.  
Filhos: `applyContract.js`, `applyTransaction.js`, `genericAdapter.js`.

**`tests/unit/backup/applyPathContainment.test.js`**  
Serve para: Nenhum caminho sai da pasta do jogo.  
Pai: `tests/index.js`.  
Filhos: `applyContract.js`.

**`tests/unit/backup/applyTransaction.test.js`**  
Serve para: Gravação com backup, conferência e confirmação.  
Pai: `tests/index.js`.  
Filhos: `applyTransaction.js`, `transactionJournal.js`, `gameService.js`.

**`tests/unit/backup/applyVerification.test.js`**  
Serve para: A tradução é relida do disco depois de gravada.  
Pai: `tests/index.js`.  
Filhos: `applyVerifier.js`, `translationCertificate.js`, `translationPipeline.js`.

**`tests/unit/backup/backupRefusals.test.js`**  
Serve para: Backup estragado ou de outro jogo é recusado.  
Pai: `tests/index.js`.  
Filhos: `backupManager.js`.

**`tests/unit/backup/backupSessionIntegrity.test.js`**  
Serve para: Restauração real e detecção de cópia corrompida.  
Pai: `tests/index.js`.  
Filhos: `backupManager.js`.

**`tests/unit/backup/backupSessionOrder.test.js`**  
Serve para: A sessão mais nova é escolhida certo; a dúvida é mostrada.  
Pai: `tests/index.js`.  
Filhos: `backupManager.js`.

**`tests/unit/backup/crashRecoveryRefusals.test.js`**  
Serve para: A recuperação não usa cópia estragada nem apaga a única cópia.  
Pai: `tests/index.js`.  
Filhos: `applyTransaction.js`.

**`tests/unit/backup/engineAndRollback.test.js`**  
Serve para: Jogo desconhecido não é adivinhado e a lista restaurada é real.  
Pai: `tests/index.js`.  
Filhos: `engineDetector.js`, `gameEngine.js`, `rollbackResult.js`.

**`tests/unit/backup/gameMutationLockRecovery.test.js`**  
Serve para: A trava do jogo resiste a queda e a número de processo repetido.  
Pai: `tests/index.js`.  
Filhos: `gameMutationLock.js`.

**`tests/unit/backup/legacyGameRestore.test.js`**  
Serve para: O formato antigo de backup restaura certo.  
Pai: `tests/index.js`.  
Filhos: `legacyGameRestore.js`.

**`tests/unit/backup/partialApplicationPolicy.test.js`**  
Serve para: Só o modo parcial deixa textos sem traduzir.  
Pai: `tests/index.js`.  
Filhos: `engineRegistry.js`, `translationMemory.js`, `translationPipeline.js`, `cache.js`, `translator.js`.

**`tests/unit/backup/partialWriteReport.test.js`**  
Serve para: Falha no segundo arquivo é relatada e desfeita.  
Pai: `tests/index.js`.  
Filhos: `translationPipeline.js`, `gameMakerAdapter.js`, `unrealAdapter.js`, `unrealLocResProvider.js`.

**`tests/unit/backup/pipelineTransaction.test.js`**  
Serve para: O programa usa mesmo a gravação "tudo ou nada".  
Pai: `tests/index.js`.  
Filhos: `applyTransaction.js`, `translationPipeline.js`, `cocos2dxAdapter.js`, `cocosCreatorAdapter.js`, `constructAdapter.js`, `defoldAdapter.js`, `gameMakerAdapter.js`, `gdevelopAdapter.js`, `genericAdapter.js`, `rpgMakerAdapter.js`, `documentAdapter.js`, `unrealAdapter.js`.

**`tests/unit/backup/recoveryEvidence.test.js`**  
Serve para: Recuperação que falhou não é chamada de limpa.  
Pai: `tests/index.js`.  
Filhos: `backupManager.js`, `gameMutationLock.js`, `transactionJournal.js`, `engineDetector.js`, `engineRegistry.js`, `strategyPlanner.js`, `gameService.js`, `diagnosticBundle.js`, `jobSystem.js`, `selfTest.js`, `translationMemory.js`, `ownedProcessRegistry.js`.

**`tests/unit/backup/replaceFile.test.js`**  
Serve para: Um arquivo do jogo é trocado inteiro ou não é trocado.  
Pai: `tests/index.js`.  
Filhos: `replaceFile.js`.

**`tests/unit/backup/restorePreviousTranslations.test.js`**  
Serve para: Traduzir de novo parte do jogo original.  
Pai: `tests/index.js`.  
Filhos: `backupManager.js`, `gameService.js`.

**`tests/unit/backup/rpcPartialRestore.test.js`**  
Serve para: Restauração incompleta mostra o que faltou.  
Pai: `tests/index.js`.  
Filhos: `backupManager.js`, `gameService.js`, `rpcHandlers.js`.

**`tests/unit/backup/saveBackup.test.js`**  
Serve para: Os saves são copiados antes e só as últimas cópias ficam.  
Pai: `tests/index.js`.  
Filhos: `saveBackup.js`.

**`tests/unit/backup/stagingAuditSafety.test.js`**  
Serve para: Áreas de teste perigosas são recusadas.  
Pai: `tests/index.js`.  
Filhos: `stagingPolicy.js`.

**`tests/unit/backup/startupRecovery.test.js`**  
Serve para: Gravação cortada é desfeita ao abrir o programa.  
Pai: `tests/index.js`.  
Filhos: `server.js`, `applyTransaction.js`, `gameMutationLock.js`, `transactionJournal.js`, `gameService.js`, `cache.js`, `rpcHandlers.js`, `stateBootstrap.js`.

**`tests/unit/backup/txBackupRecovery.test.js`**  
Serve para: Um processo novo recupera a gravação interrompida.  
Pai: `tests/index.js`.  
Filhos: `applyTransaction.js`, `backupManager.js`, `transactionJournal.js`, `stateBootstrap.js`.

**`tests/unit/backup/verificationReceipt.test.js`**  
Serve para: O recibo confere cada texto sem guardar o texto.  
Pai: `tests/index.js`.  
Filhos: `verificationReceipt.js`.

**`tests/unit/backup/writeCrash.test.js`**  
Serve para: Queda em cada arquivo gravado: tudo volta igual.  
Pai: `engineCompatibility.json`, `ENGINE_SUPPORT_MATRIX.md`, `tests/index.js`.  
Filhos: `package.json`, `applyTransaction.js`, `engineDetector.js`, `engineRegistry.js`, `translationPipeline.js`, `asarRepacker.js`, `xp3.js`, `pakFormat.js`, `unrealLocResProvider.js`, `formatFixture.js`.

### `tests/unit/engines`: testes dos leitores de jogos

**`tests/unit/engines/adapterReview.test.js`**  
Serve para: Casos difíceis de Electron, Defold e Cocos.  
Pai: `tests/index.js`.  
Filhos: `cocosCreatorAdapter.js`, `defoldAdapter.js`, `asarRepacker.js`, `asarUtil.js`, `electronAdapter.js`, `genericAdapter.js`.

**`tests/unit/engines/adapterRuntimeContract.test.js`**  
Serve para: A extração de cinco leitores funciona de verdade.  
Pai: `tests/index.js`.  
Filhos: `cocos2dxAdapter.js`, `cocosCreatorAdapter.js`, `defoldAdapter.js`, `gameMakerAdapter.js`, `genericAdapter.js`, `godotAdapter.js`, `renpyInjector.js`, `rpgMakerAdapter.js`, `unityAdapter.js`, `unrealAdapter.js`.

**`tests/unit/engines/cocosCompiledLocalization.test.js`**  
Serve para: Idiomas compilados do Cocos.  
Pai: `engineCompatibility.json`, `tests/index.js`.  
Filhos: `cocosCreatorAdapter.js`, `compiledLocalization.js`.

**`tests/unit/engines/cocosSerializedLabels.test.js`**  
Serve para: Rótulos de telas do Cocos Creator.  
Pai: `tests/index.js`.  
Filhos: `serializedLabels.js`.

**`tests/unit/engines/compatibilityEvidence.test.js`**  
Serve para: Toda afirmação de compatibilidade tem um teste aprovado.  
Pai: `tests/index.js`.  
Filhos: `update-compatibility.js`, `automationCompatibilityEvidence.json`, `uiControlContracts.test.js`.

**`tests/unit/engines/compatibilityRepair.test.js`**  
Serve para: Consertos em RPG Maker, Godot e GDevelop.  
Pai: `automationCompatibilityEvidence.json`, `engineCompatibility.json`, `tests/index.js`.  
Filhos: `applyVerifier.js`, `engineDetector.js`, `gdevelopAdapter.js`, `godotAdapter.js`, `rpgMakerAdapter.js`.

**`tests/unit/engines/constructTransaction.test.js`**  
Serve para: Construct com vários arquivos e volta ao original.  
Pai: `engineCompatibility.json`, `tests/index.js`.  
Filhos: `applyTransaction.js`, `transactionJournal.js`, `translationMemory.js`, `translationPipeline.js`, `constructAdapter.js`, `cache.js`.

**`tests/unit/engines/electronExtractNoWrite.test.js`**  
Serve para: Extrair de Electron não escreve no jogo.  
Pai: `tests/index.js`.  
Filhos: `translationPipeline.js`, `asarRepacker.js`, `asarUtil.js`, `electronAdapter.js`.

**`tests/unit/engines/electronOverrideFolder.test.js`**  
Serve para: Tradução que vem em uma pasta lida antes do `.asar`.  
Pai: `engineCompatibility.json`, `tests/index.js`.  
Filhos: `applyVerifier.js`, `asarRepacker.js`, `electronAdapter.js`.

**`tests/unit/engines/electronWebBundle.test.js`**  
Serve para: Textos em JavaScript empacotado.  
Pai: `automationCompatibilityEvidence.json`, `engineCompatibility.json`, `tests/index.js`.  
Filhos: `package.json`, `acorn.cjs`, `applyVerifier.js`, `asarRepacker.js`, `asarUtil.js`, `electronAdapter.js`, `webBundleStrings.js`.

**`tests/unit/engines/engineDetectionEvidence.test.js`**  
Serve para: Sinais fracos não bastam para dizer o tipo do jogo.  
Pai: `engineCompatibility.json`, `tests/index.js`.  
Filhos: `engineDetector.js`.

**`tests/unit/engines/engineProof.test.js`**  
Serve para: O registro do que foi provado cobre todos os leitores.  
Pai: `tests/index.js`.  
Filhos: `engineCompatibility.json`, `engineRegistry.js`, `tests/index.js`.

**`tests/unit/engines/executableCompatibility.test.js`**  
Serve para: Executável de 32, 64 bits e ARM.  
Pai: `engineCompatibility.json`, `tests/index.js`.  
Filhos: `engineDetector.js`, `executableInfo.js`.

**`tests/unit/engines/flashFormat.test.js`**  
Serve para: Adobe Flash: frases mudam, comandos ficam, letras que faltam na fonte e restauração.  
Pai: `engineCompatibility.json`, `tests/index.js`.  
Filhos: `abcFile.js`, `fontLetters.js`, `swfFile.js`, `formatFixture.js`.

**`tests/unit/engines/godotCheats.test.js`**  
Serve para: Painel F8 no Godot 4: instalar e tirar sem deixar rastro.  
Pai: `tests/index.js`.  
Filhos: `src/engines/godot/installCheats.js`, `ot_cheats.gd`.

**`tests/unit/engines/godotDialogicLines.test.js`**  
Serve para: Falas do Dialogic.  
Pai: `tests/index.js`.  
Filhos: `applyVerifier.js`, `translationPipeline.js`, `dialogicLine.js`, `godotAdapter.js`, `pythonResolver.js`.

**`tests/unit/engines/godotDialogueJson.test.js`**  
Serve para: Diálogos em JSON do Godot 4.  
Pai: `tests/index.js`.  
Filhos: `godotAdapter.js`, `godotRuntimeLayer.js`, `godotScriptStrings.js`.

**`tests/unit/engines/godotPckHeader.test.py`**  
Serve para: Cabeçalho do pacote Godot, com recusa dos inválidos.  
Pai: `automationCompatibilityEvidence.json`, `tests/index.js`.  
Filhos: `godot_binary_scene.py`, `godot_bridge.py`.

**`tests/unit/engines/godotRuntimeLayer.test.js`**  
Serve para: Camada de tradução do Godot com o jogo aberto.  
Pai: `tests/index.js`.  
Filhos: `godotAdapter.js`, `godotRuntimeLayer.js`, `src/engines/godot/installCheats.js`.

**`tests/unit/engines/godotVersions.test.js`**  
Serve para: Godot 2, 3 e 4 com arquivos das próprias versões.  
Pai: `engineCompatibility.json`, `tests/index.js`.  
Filhos: `godotAdapter.js`, `godotInflate.js`, `godotScriptStrings.js`, `versions.json`.

**`tests/unit/engines/nameBoxNames.test.js`**  
Serve para: Nome da caixa de fala igual em todas as falas.  
Pai: `tests/index.js`.  
Filhos: `engineDetector.js`, `codeProtector.js`, `translationPipeline.js`, `nameBoxNames.js`, `translator.js`.

**`tests/unit/engines/nativeMessageBlocks.test.js`**  
Serve para: Mensagens inteiras do MV/MZ e quebra de linha.  
Pai: `tests/index.js`.  
Filhos: `OpenTranslatorTextWrap.js`, `qaEngine.js`, `installTextWrap.js`, `nativeTextData.js`.

**`tests/unit/engines/nonGameInputs.test.js`**  
Serve para: Leia-me, registros e pasta vazia não passam por texto de jogo.  
Pai: `engineCompatibility.json`, `tests/index.js`.  
Filhos: `engineDetector.js`, `nonGameDocuments.js`, `translationPipeline.js`, `genericAdapter.js`, `unity_asset_bridge.py`, `pythonResolver.js`, `screenSource.js`.

**`tests/unit/engines/packedContentDiagnostics.test.js`**  
Serve para: Pacote que não dá para ler é dito como não confirmado.  
Pai: `tests/index.js`.  
Filhos: `engineDetector.js`, `translationMemory.js`, `translationPipeline.js`, `gameMakerAdapter.js`, `godotAdapter.js`, `unityAdapter.js`, `cache.js`.

**`tests/unit/engines/packedFormats.test.js`**  
Serve para: `data.win`, IL2CPP e `.pak`: ida, volta e recusas; uma linha ruim não derruba o jogo inteiro.  
Pai: `engineCompatibility.json`, `tests/index.js`.  
Filhos: `il2cppFormat.js`, `unityAdapter.js`, `pakFormat.js`, `unrealLocResProvider.js`, `formatFixture.js`.

**`tests/unit/engines/pixelGameProject.test.js`**  
Serve para: Textos do Pixel Game Maker.  
Pai: `engineCompatibility.json`, `tests/index.js`.  
Filhos: `engineDetector.js`, `cocos2dxAdapter.js`, `pixelGameProject.js`, `pixelGameResources.js`.

**`tests/unit/engines/pluginCorpusRules.test.js`**  
Serve para: Regras tiradas de 1.800 plugins públicos.  
Pai: `tests/index.js`.  
Filhos: `gameKeys.js`, `pluginAnnotations.js`, `pluginTextData.js`.

**`tests/unit/engines/pluginLabelsAndBatching.test.js`**  
Serve para: Rótulos de plugins e lotes com acentos.  
Pai: `tests/index.js`.  
Filhos: `pluginTextData.js`, `googleBatchPlanner.js`.

**`tests/unit/engines/pluginParamDisplayRules.test.js`**  
Serve para: Quais parâmetros de plugin são texto.  
Pai: `tests/index.js`.  
Filhos: `pluginAnnotations.js`.

**`tests/unit/engines/renpyArchiveTools.test.js`**  
Serve para: Botões de empacotar, extrair e descompilar Ren'Py.  
Pai: `tests/index.js`.  
Filhos: `rpcHandlers.js`.

**`tests/unit/engines/renpyEngineCheck.test.js`**  
Serve para: O próprio Ren'Py confere a tradução.  
Pai: `tests/index.js`.  
Filhos: `engineCheck.js`, `renpyAdapter.js`, `renpyCommon.js`.

**`tests/unit/engines/renpyInterfaceLabels.test.js`**  
Serve para: Rótulos de menu do Ren'Py sem repetição da máquina.  
Pai: `tests/index.js`.  
Filhos: `renpyInjector.js`.

**`tests/unit/engines/renpyPercentEscaping.test.js`**  
Serve para: O sinal `%` do Ren'Py sobrevive.  
Pai: `tests/index.js`.  
Filhos: `renpyCommon.js`.

**`tests/unit/engines/renpyVerifyTargetLocale.test.js`**  
Serve para: A conferência lê a pasta certa da tradução.  
Pai: `engineCompatibility.json`, `tests/index.js`.  
Filhos: `main.js`, `applyVerifier.js`, `renpyAdapter.js`.

**`tests/unit/engines/rpgLanguageFiles.test.js`**  
Serve para: Jogos MV/MZ com arquivos de idioma.  
Pai: `tests/index.js`.  
Filhos: `applyVerifier.js`, `leftovers.js`, `scriptDetector.js`, `rpgMakerAdapter.js`.

**`tests/unit/engines/rpgMakerAppliedSessions.test.js`**  
Serve para: Traduções já gravadas são reconhecidas.  
Pai: `tests/index.js`.  
Filhos: `translationMemory.js`, `nativeTextData.js`, `rpgMakerAdapter.js`, `cache.js`.

**`tests/unit/engines/rpgMakerCheats.test.js`**  
Serve para: Painel F8 no RPG Maker.  
Pai: `tests/index.js`.  
Filhos: `OpenTranslatorCheats.js`, `src/engines/rpgmaker/installCheats.js`, `installTextWrap.js`, `nativeTextData.js`, `rpgMakerAdapter.js`.

**`tests/unit/engines/rpgMakerTransaction.test.js`**  
Serve para: RPG Maker grava "tudo ou nada".  
Pai: `engineCompatibility.json`, `tests/index.js`.  
Filhos: `applyTransaction.js`, `nativeTextData.js`, `rpgMakerAdapter.js`, `cache.js`.

**`tests/unit/engines/rpgTranslationRegistry.test.js`**  
Serve para: Jogos com registro próprio de traduções.  
Pai: `tests/index.js`.  
Filhos: `leftovers.js`, `rpgMakerAdapter.js`.

**`tests/unit/engines/rpgmakerDisplayNames.test.js`**  
Serve para: Nomes usados como chave não mudam; só o que aparece.  
Pai: `tests/index.js`.  
Filhos: `OpenTranslatorTextWrap.js`, `nativeTextData.js`.

**`tests/unit/engines/rpgmakerGameDataText.test.js`**  
Serve para: Textos de dados de plugins e mapas.  
Pai: `tests/index.js`.  
Filhos: `nativeTextData.js`, `pluginScriptText.js`, `pluginTextData.js`, `rpgMakerAdapter.js`.

**`tests/unit/engines/rpgmakerNameBoxCodes.test.js`**  
Serve para: Códigos com número e caixas de nome.  
Pai: `tests/index.js`.  
Filhos: `codeProtector.js`, `translator.js`.

**`tests/unit/engines/rpgmakerPageTitle.test.js`**  
Serve para: Título da janela acompanha o do jogo.  
Pai: `tests/index.js`.  
Filhos: `pageTitle.js`.

**`tests/unit/engines/rpgmakerPluginScriptText.test.js`**  
Serve para: Textos escritos no código dos plugins.  
Pai: `tests/index.js`.  
Filhos: `pluginScriptText.js`, `rpgMakerAdapter.js`.

**`tests/unit/engines/rpgmakerPluginSettingKeys.test.js`**  
Serve para: Chaves de configuração não são traduzidas.  
Pai: `tests/index.js`.  
Filhos: `translationQuality.js`, `nativeTextData.js`, `pluginScriptText.js`, `pluginTextData.js`.

**`tests/unit/engines/rpgmakerPluginText.test.js`**  
Serve para: Nomes e comandos de plugin, também ao reler o que foi gravado.  
Pai: `tests/index.js`.  
Filhos: `nativeTextData.js`, `pluginTextData.js`.

**`tests/unit/engines/rpgmakerRuntimeLayer.test.js`**  
Serve para: Textos que nascem com o jogo aberto.  
Pai: `tests/index.js`.  
Filhos: `OpenTranslatorRuntime.js`, `gameService.js`, `rpgMakerAdapter.js`, `runtimeLayer.js`, `uiTerms.js`.

**`tests/unit/engines/rpgmakerSmokeTest.test.js`**  
Serve para: O comando `smoke` mostra só erros novos.  
Pai: `tests/index.js`.  
Filhos: `OpenTranslatorSmoke.js`, `smokeTest.js`.

**`tests/unit/engines/rpgmakerSymbolCodes.test.js`**  
Serve para: Códigos de símbolo como `\{` e `\!`.  
Pai: `tests/index.js`.  
Filhos: `codeProtector.js`, `nativeTextData.js`.

**`tests/unit/engines/rpgmakerVariableScriptText.test.js`**  
Serve para: Texto guardado em variável.  
Pai: `tests/index.js`.  
Filhos: `nativeTextData.js`, `pluginAnnotations.js`.

**`tests/unit/engines/rpgmakerVisuStellaText.test.js`**  
Serve para: Plugins no estilo VisuStella.  
Pai: `tests/index.js`.  
Filhos: `nativeTextData.js`, `pluginAnnotations.js`, `pluginTextData.js`.

**`tests/unit/engines/rubyMarshalCodec.test.py`**  
Serve para: Formato de dados do Ruby.  
Pai: `tests/index.js`.  
Filhos: `ruby_marshal_codec.py`, `rgss3a_bridge.py`.

**`tests/unit/engines/runtimeCapabilityEvidence.test.js`**  
Serve para: Idiomas do Unreal em subpastas são achados.  
Pai: `tests/index.js`.  
Filhos: `unrealAdapter.js`.

**`tests/unit/engines/runtimePlugins.test.js`**  
Serve para: Plugins nossos no jogo: atual ou antigo.  
Pai: `tests/index.js`.  
Filhos: `OpenTranslatorCheats.js`, `OpenTranslatorTextWrap.js`, `runtimePlugins.js`.

**`tests/unit/engines/scriptEngines.test.js`**  
Serve para: TyranoScript, Kirikiri, ChoiceScript, Visual Novel Maker e SRPG Studio.  
Pai: `engineCompatibility.json`, `tests/index.js`.  
Filhos: `asarRepacker.js`, `asarUtil.js`, `xp3.js`, `formatFixture.js`.

**`tests/unit/engines/structuredWebLocalization.test.js`**  
Serve para: Tabelas do Construct e do GDevelop.  
Pai: `engineCompatibility.json`, `tests/index.js`.  
Filhos: `constructAdapter.js`, `gdevelopAdapter.js`.

**`tests/unit/engines/textWrapMvFlush.test.js`**  
Serve para: A quebra de linha não dá erro no MV.  
Pai: `tests/index.js`.  
Filhos: `OpenTranslatorTextWrap.js`.

**`tests/unit/engines/unityAutoTranslatorVerify.test.js`**  
Serve para: Dicionário do AutoTranslator conferido pelo valor mostrado.  
Pai: `tests/index.js`.  
Filhos: `applyVerifier.js`, `unityAdapter.js`.

**`tests/unit/engines/unityBundleText.test.py`**  
Serve para: Textos em pacotes do Unity.  
Pai: `tests/index.js`.  
Filhos: `unity_bundle_text.py`.

**`tests/unit/engines/unityDisplayFields.test.js`**  
Serve para: Campo só é texto se o jogo o mostra.  
Pai: `tests/index.js`.  
Filhos: `cecil_bridge.ps1`.

**`tests/unit/engines/unityLocalizationEncoding.test.py`**  
Serve para: Campos de idioma codificados do Unity, resposta sem mensagens de bibliotecas e arquivo com dois tipos de texto.  
Pai: `tests/index.js`.  
Filhos: `unity_asset_bridge.py`, `unity_i2.py`, `unity_text_asset.py`, `unity_utage.py`.

**`tests/unit/engines/unityManagedTextFlow.test.js`**  
Serve para: Caminho do texto no código do Unity.  
Pai: `tests/index.js`.  
Filhos: `cecil_bridge.ps1`.

**`tests/unit/engines/unityNamedPlaceholders.test.js`**  
Serve para: Variáveis com nome no Unity.  
Pai: `tests/index.js`.  
Filhos: `codeProtector.js`, `scriptDetector.js`.

**`tests/unit/engines/unityShownFields.test.py`**  
Serve para: Campos separados por idioma no Unity.  
Pai: `tests/index.js`.  
Filhos: `unity_fields.py`.

**`tests/unit/engines/unityWalkingSpeed.test.js`**  
Serve para: Velocidade com Ctrl no Unity: põe e tira.  
Pai: `tests/index.js`.  
Filhos: `main.js`, `installSpeed.js`, `cheatPanel.js`.

**`tests/unit/engines/unrealApplyHonesty.test.js`**  
Serve para: Erro ao gravar Unreal nunca vira sucesso, e pacotes com Oodle são recusados sem baixar a biblioteca.  
Pai: `tests/index.js`.  
Filhos: `unrealAdapter.js`, `unrealLocResProvider.js`, `UnrealMediaExtractor.js`.

**`tests/unit/engines/unrealLocResFormat.test.js`**  
Serve para: Formato `.locres` do Unreal.  
Pai: `tests/index.js`.  
Filhos: `unrealAdapter.js`, `unrealLocResProvider.js`.

**`tests/unit/engines/verifyUnityUiPlace.test.js`**  
Serve para: Texto do Unity conferido no objeto certo.  
Pai: `tests/index.js`.  
Filhos: `applyVerifier.js`.

**`tests/unit/engines/voicedMarkSend.test.js`**  
Serve para: Sinal japonês sozinho não vai aos serviços.  
Pai: `tests/index.js`.  
Filhos: `codeProtector.js`, `translator.js`.

**`tests/unit/engines/wolfRecoveryIntegrity.test.js`**  
Serve para: Backups do Wolf RPG ficam após uma falha.  
Pai: `engineCompatibility.json`, `tests/index.js`.  
Filhos: `wolfAdapter.js`.

### `tests/unit/engines/renpy`

**`tests/unit/engines/renpy/extractor.test.js`**  
Serve para: Extração dos textos do Ren'Py.  
Pai: `tests/index.js`.  
Filhos: `renpyExtractor.js`.

**`tests/unit/engines/renpy/heal_variables.test.js`**  
Serve para: Conserto de variáveis do Ren'Py.  
Pai: `tests/index.js`.  
Filhos: `renpyCommon.js`.

**`tests/unit/engines/renpy/injector.test.js`**  
Serve para: Gravação dos arquivos de tradução do Ren'Py.  
Pai: `tests/index.js`.  
Filhos: `renpyInjector.js`.

**`tests/unit/engines/renpy/runtime.test.js`**  
Serve para: Controlador do Ren'Py aberto.  
Pai: `tests/index.js`.  
Filhos: `renpyRuntime.js`.

**`tests/unit/engines/renpy/translator.test.js`**  
Serve para: Proteção de variáveis e tags do Ren'Py.  
Pai: `tests/index.js`.  
Filhos: `renpyTranslator.js`.

**`tests/unit/engines/renpy/validator.test.js`**  
Serve para: Validação dos arquivos do Ren'Py.  
Pai: `tests/index.js`.  
Filhos: `renpyValidator.js`.

### `tests/unit/images`

**`tests/unit/images/imageFolderTranslation.test.js`**  
Serve para: Pasta de imagens: original intacto e resultado em pasta nova.  
Pai: `tests/index.js`.  
Filhos: `imageFolderTranslation.js`, `imageRecords.js`, `imageTranslationService.js`.

**`tests/unit/images/imageRecords.test.js`**  
Serve para: Fichas de imagens num arquivo só.  
Pai: `tests/index.js`.  
Filhos: `imageRecords.js`, `imageTranslationService.js`.

**`tests/unit/images/imageTranslation.test.js`**  
Serve para: Escolha, revisão e aplicação de imagens.  
Pai: `tests/index.js`.  
Filhos: `imageTranslationService.js`.

**`tests/unit/images/imageTranslationEncrypted.test.js`**  
Serve para: Imagens protegidas do MV/MZ.  
Pai: `tests/index.js`.  
Filhos: `imageRecords.js`, `imageTranslationService.js`.

**`tests/unit/images/mediaExtractor.test.js`**  
Serve para: Imagens e sons copiados de um jogo inventado, sem apagar versões.  
Pai: `tests/index.js`.  
Filhos: `BaseMediaExtractor.js`, `src/mediaExtractor/index.js`.

**`tests/unit/images/visualLocalization.test.js`**  
Serve para: Apagar o texto antigo e escrever o novo na imagem.  
Pai: `tests/index.js`.  
Filhos: `pythonResolver.js`, `visualLocalizationFixture.py`.

### `tests/unit/jobs`

**`tests/unit/jobs/auditContracts.test.js`**  
Serve para: Ligar o programa não encerra processos dos outros.  
Pai: `tests/index.js`.  
Filhos: `server.js`, `cache.js`, `httpServer.js`, `translator.js`, `utils.js`, `tests/index.js`.

**`tests/unit/jobs/backgroundJobLifecycle.test.js`**  
Serve para: Trabalho em segundo plano salva o estado.  
Pai: `tests/index.js`.  
Filhos: `applyTransaction.js`, `backupManager.js`, `gameMutationLock.js`, `transactionJournal.js`, `engineDetector.js`, `engineRegistry.js`, `strategyPlanner.js`, `gameService.js`, `diagnosticBundle.js`, `jobCancellation.js`, `jobSystem.js`, `selfTest.js`, `shutdownCoordinator.js`, `translationMemory.js`, `ownedProcessRegistry.js`.

**`tests/unit/jobs/cacheDurability.test.js`**  
Serve para: O cache salva ou avisa que não salvou.  
Pai: `tests/index.js`.  
Filhos: `cache.js`.

**`tests/unit/jobs/dataHousekeeping.test.js`**  
Serve para: A faxina tira o velho e guarda o que serve para desfazer.  
Pai: `tests/index.js`.  
Filhos: `imageRecords.js`, `imageTranslationService.js`, `dataHousekeeping.js`.

**`tests/unit/jobs/deleteGameCacheScope.test.js`**  
Serve para: Apagar o cache de um jogo não mexe nos outros.  
Pai: `tests/index.js`.  
Filhos: `rpcHandlers.js`.

**`tests/unit/jobs/endToEndFlows.test.js`**  
Serve para: Caminho completo num jogo MZ inventado.  
Pai: `tests/index.js`.  
Filhos: `afterTranslate.js`, `main.js`, `imageRecords.js`, `translationMemory.js`, `cache.js`, `rpcHandlers.js`.

**`tests/unit/jobs/gameObservation.test.js`**  
Serve para: Observação do jogo aberto.  
Pai: `tests/index.js`.  
Filhos: `inspect-rpgmaker-runtime.js`, `rpgMakerObservationProbe.js`, `imageTranslationService.js`, `gameObservation.js`, `translator.js`.

**`tests/unit/jobs/jobFinishMessage.test.js`**  
Serve para: Todo trabalho terminado aparece na tela.  
Pai: `tests/index.js`.  
Filhos: `gameService.js`, `jobSystem.js`, `screenSource.js`.

**`tests/unit/jobs/loggerRepeats.test.js`**  
Serve para: O log conta as repetições.  
Pai: `tests/index.js`.  
Filhos: `loggerManager.js`.

**`tests/unit/jobs/pipelineOutcome.test.js`**  
Serve para: Cada tipo de final é diferente dos outros.  
Pai: `tests/index.js`.  
Filhos: `main.js`, `engineRegistry.js`, `translationCertificate.js`, `translationPipeline.js`, `screenSource.js`, `i18n.js`.

**`tests/unit/jobs/registryInitialization.test.js`**  
Serve para: A lista de leitores não é recriada por acidente.  
Pai: `tests/index.js`.  
Filhos: `engineRegistry.js`, `translationPipeline.js`.

**`tests/unit/jobs/runtimeAuditRegression.test.js`**  
Serve para: Processo sem identidade é recusado; jogar não traduz sozinho.  
Pai: `tests/index.js`.  
Filhos: `engineDetector.js`, `gameEngine.js`, `gameService.js`, `shutdownCoordinator.js`, `ownedProcessRegistry.js`, `translationPipeline.js`, `renpyAppDataResolver.js`, `extractor.js`, `rpcHandlers.js`, `rpcResponse.js`, `translator.js`.

**`tests/unit/jobs/shutdownHttp.test.js`**  
Serve para: Desligar espera o trabalho e o backup.  
Pai: `tests/index.js`.  
Filhos: `legacyGameRestore.js`, `gameService.js`, `shutdownCoordinator.js`, `httpServer.js`, `layout.css`.

**`tests/unit/jobs/shutdownLifecycle.test.js`**  
Serve para: Desligar espera as gravações.  
Pai: `tests/index.js`.  
Filhos: `shutdownCoordinator.js`, `translationMemory.js`, `ownedProcessRegistry.js`, `cache.js`, `cheatServer.js`, `httpServer.js`.

**`tests/unit/jobs/successInvariant.test.js`**  
Serve para: O detector de "sucesso sem prova" funciona.  
Pai: `tests/index.js`.  
Filhos: `successAudit.js`.

### `tests/unit/project`

**`tests/unit/project/automationCli.test.js`**  
Serve para: Linha de comando com acentos, trava e restauração.  
Pai: `automationCompatibilityEvidence.json`, `tests/index.js`.  
Filhos: `main.js`, `backupManager.js`, `gameMutationLock.js`, `gameService.js`, `jobSystem.js`, `coverageGuarantor.js`, `translationMemory.js`, `translationPipeline.js`, `cache.js`, `translator.js`.

**`tests/unit/project/cliAppMode.test.js`**  
Serve para: A linha de comando usa o aplicativo aberto.  
Pai: `tests/index.js`.  
Filhos: `appClient.js`, `main.js`.

**`tests/unit/project/docsMatchCode.test.js`**  
Serve para: Os guias citam só o que existe.  
Pai: `tests/index.js`.  
Filhos: `engineCompatibility.json`, `ARQUIVOS.md`, `REFERENCIA-RPC.md`, `ENGINE_SUPPORT_MATRIX.md`, `GODOT_VERSOES.md`, `OPENTRANSLATOR_CLI.md`, `rpcHandlers.js`, `fileCatalog.js`.

**`tests/unit/project/fileCatalog.test.js`**  
Serve para: O catálogo percebe ficha faltando, repetida ou velha.  
Pai: `tests/index.js`.  
Filhos: `server.js`, `main.js`, `fileCatalog.js`, `texts.js`.

**`tests/unit/project/packageExcludesUserKeys.test.js`**  
Serve para: O pacote nunca leva suas chaves.  
Pai: `tests/index.js`.  
Filhos: `engineCompatibility.json`, `translator.js`, `package_release.js`.

**`tests/unit/project/portablePackage.test.js`**  
Serve para: O pacote portátil sai completo.  
Pai: `tests/index.js`.  
Filhos: `opent_PGMMV_font.ttf`, `opentranslator.cmd`, `package.json`, `stop-owned-process.ps1`, `retoc.exe`, `server.js`, `main.js`, `shutdownCoordinator.js`, `httpServer.js`, `translationSheet.js`, `package_release.js`, `app.js`, `core.js`, `page.js`, `i18n.js`, `index.html`, `xssGuard.js`.

**`tests/unit/project/projectCleanup.test.js`**  
Serve para: A limpeza guarda seus dados.  
Pai: `tests/index.js`.  
Filhos: `pythonResolver.js`, `project_cleanup.py`.

**`tests/unit/project/runnerRegistry.test.js`**  
Serve para: Nenhum teste fica esquecido.  
Pai: `tests/index.js`.  
Filhos: `tests/index.js`.

**`tests/unit/project/runnerStateIsolation.test.js`**  
Serve para: Cada teste usa dados próprios.  
Pai: `tests/index.js`.  
Filhos: `tests/index.js`.

**`tests/unit/project/updateCheck.test.js`**  
Serve para: Aviso de versão nova.  
Pai: `tests/index.js`.  
Filhos: `updateCheck.js`.

### `tests/unit/providers`

**`tests/unit/providers/anthropicProviderConfig.test.js`**  
Serve para: Configuração do serviço da Anthropic.  
Pai: `tests/index.js`.  
Filhos: `providerHttp.js`, `translator.js`.

**`tests/unit/providers/deeplBatch.test.js`**  
Serve para: Lotes e erros do DeepL.  
Pai: `tests/index.js`.  
Filhos: `translator.js`.

**`tests/unit/providers/explicitProviderChoice.test.js`**  
Serve para: Serviço escolhido não é trocado escondido.  
Pai: `tests/index.js`.  
Filhos: `globalCircuitBreaker.js`, `providerHttp.js`, `cache.js`, `translator.js`.

**`tests/unit/providers/googleAdaptiveBatch.test.js`**  
Serve para: Pedidos ao Google diminuem e crescem.  
Pai: `tests/index.js`.  
Filhos: `globalCircuitBreaker.js`, `providerErrorClassifier.js`, `providerGateway.js`, `googleAdaptiveBatch.js`, `googleBatchPlanner.js`, `translator.js`, `fastClock.js`.

**`tests/unit/providers/googlePacing.test.js`**  
Serve para: O ritmo cai depois de um CAPTCHA.  
Pai: `tests/index.js`.  
Filhos: `providerGateway.js`.

**`tests/unit/providers/googleProviderFailureModes.test.js`**  
Serve para: Falhas do Google têm nome e nada errado é gravado.  
Pai: `tests/index.js`.  
Filhos: `engineRegistry.js`, `globalCircuitBreaker.js`, `providerGateway.js`, `translationMemory.js`, `translationPipeline.js`, `cache.js`, `googleAdaptiveBatch.js`, `googleBatchPlanner.js`, `fastClock.js`.

**`tests/unit/providers/offlineDisabled.test.js`**  
Serve para: A tradução offline responde que foi removida.  
Pai: `tests/index.js`.  
Filhos: `main.js`, `imageTranslationService.js`, `gameObservation.js`, `translationPipeline.js`, `cache.js`, `offlineDisabled.js`, `translator.js`.

**`tests/unit/providers/papagoBatchSplit.test.js`**  
Serve para: Lotes do Papago.  
Pai: `tests/index.js`.  
Filhos: `providerGateway.js`, `providerHttp.js`, `cache.js`, `papagoBatchPlan.js`, `providerRotation.js`, `translator.js`.

**`tests/unit/providers/persistentProviderPause.test.js`**  
Serve para: A pausa do serviço sobrevive ao fechar o programa.  
Pai: `tests/index.js`.  
Filhos: `globalCircuitBreaker.js`, `providerErrorClassifier.js`, `providerGateway.js`, `providerHttp.js`.

**`tests/unit/providers/providerClassifierStatus.test.js`**  
Serve para: O erro é lido pelo código HTTP.  
Pai: `tests/index.js`.  
Filhos: `providerErrorClassifier.js`.

**`tests/unit/providers/providerGatewayEnforcement.test.js`**  
Serve para: A porta única dos serviços é obrigatória.  
Pai: `tests/index.js`.  
Filhos: `globalCircuitBreaker.js`, `providerGateway.js`, `providerHttp.js`, `translator.js`.

**`tests/unit/providers/providerPauseResume.test.js`**  
Serve para: Pausa curta, longa e serviço indisponível.  
Pai: `tests/index.js`.  
Filhos: `globalCircuitBreaker.js`, `translationCertificate.js`, `translationPipeline.js`, `providerRotation.js`.

**`tests/unit/providers/providerRateLimitSemantics.test.js`**  
Serve para: Bloqueio é temporário, não banimento.  
Pai: `tests/index.js`.  
Filhos: `providerErrorClassifier.js`, `translator.js`.

**`tests/unit/providers/providerRequestSize.test.js`**  
Serve para: O tamanho do pedido conta no intervalo.  
Pai: `tests/index.js`.  
Filhos: `providerGateway.js`, `providerHttp.js`.

**`tests/unit/providers/providerRotation.test.js`**  
Serve para: Google, Bing e Papago se revezam.  
Pai: `tests/index.js`.  
Filhos: `globalCircuitBreaker.js`, `providerGateway.js`, `scriptDetector.js`, `providerRotation.js`, `translator.js`.

**`tests/unit/providers/rotationQualityFallback.test.js`**  
Serve para: Resposta ruim vai para o próximo serviço.  
Pai: `tests/index.js`.  
Filhos: `globalCircuitBreaker.js`, `providerHttp.js`, `codeProtector.js`, `translationQuality.js`, `cache.js`, `papagoBatchPlan.js`, `translator.js`.

**`tests/unit/providers/translationCancellation.test.js`**  
Serve para: Cancelar para os pedidos da fila.  
Pai: `tests/index.js`.  
Filhos: `shutdownCoordinator.js`, `providerGateway.js`, `providerHttp.js`, `cache.js`, `translator.js`.

### `tests/unit/quality`

**`tests/unit/quality/auditTranslationContracts.test.js`**  
Serve para: Chaves com ponto, original mudado e memória.  
Pai: `tests/index.js`.  
Filhos: `applyVerifier.js`, `translationMemory.js`, `gameMakerAdapter.js`, `genericAdapter.js`, `cache.js`.

**`tests/unit/quality/certificateCoherence.test.js`**  
Serve para: Números impossíveis não viram "concluído".  
Pai: `tests/index.js`.  
Filhos: `translationCertificate.js`.

**`tests/unit/quality/codeRestoration.test.js`**  
Serve para: Códigos do jogo voltam ao lugar ou são recusados.  
Pai: `tests/index.js`.  
Filhos: `codeProtector.js`.

**`tests/unit/quality/coverageTruth.test.js`**  
Serve para: A cobertura vale para todos os alfabetos.  
Pai: `tests/index.js`.  
Filhos: `coverageGuarantor.js`, `scriptDetector.js`.

**`tests/unit/quality/displayTextClassification.test.js`**  
Serve para: Código não entra como texto.  
Pai: `tests/index.js`.  
Filhos: `displayTextClassifier.js`, `renpyExtractor.js`.

**`tests/unit/quality/identityReprocessCycle.test.js`**  
Serve para: Texto igual ao original vira pendente.  
Pai: `tests/index.js`.  
Filhos: `scriptDetector.js`, `reprocessIdentity.js`.

**`tests/unit/quality/interjectionRule.test.js`**  
Serve para: Sons e interjeições não vão aos serviços.  
Pai: `tests/index.js`.  
Filhos: `coverageGuarantor.js`.

**`tests/unit/quality/leadingMarkerQuality.test.js`**  
Serve para: Símbolo no começo do texto não some.  
Pai: `tests/index.js`.  
Filhos: `translationQuality.js`.

**`tests/unit/quality/leftovers.test.js`**  
Serve para: O comando `sobras`.  
Pai: `tests/index.js`.  
Filhos: `leftovers.js`.

**`tests/unit/quality/lineReview.test.js`**  
Serve para: Correção de uma linha pelo usuário.  
Pai: `tests/index.js`.  
Filhos: `gameService.js`, `rpgMakerAdapter.js`, `translator.js`.

**`tests/unit/quality/markerHealing.test.js`**  
Serve para: Marcadores mexidos pelo tradutor são consertados.  
Pai: `tests/index.js`.  
Filhos: `codeProtector.js`.

**`tests/unit/quality/missingSentenceQuality.test.js`**  
Serve para: Frase faltando é reprovada.  
Pai: `tests/index.js`.  
Filhos: `translationQuality.js`, `pythonResolver.js`.

**`tests/unit/quality/nameGlossaryAndFixRules.test.js`**  
Serve para: Nomes iguais e regras de correção.  
Pai: `tests/index.js`.  
Filhos: `fixRules.js`, `nameGlossary.js`.

**`tests/unit/quality/numberTemplate.test.js`**  
Serve para: Falas que só mudam o número.  
Pai: `tests/index.js`.  
Filhos: `numberTemplate.js`.

**`tests/unit/quality/oneEchoSettles.test.js`**  
Serve para: Palavra devolvida igual não fica rodando nos serviços.  
Pai: `tests/index.js`.  
Filhos: `coverageGuarantor.js`, `scriptDetector.js`, `providerRotation.js`.

**`tests/unit/quality/pendingReasons.test.js`**  
Serve para: O motivo de cada pendente aparece.  
Pai: `tests/index.js`.  
Filhos: `translationPipeline.js`.

**`tests/unit/quality/pipelineLanguageSelection.test.js`**  
Serve para: Idioma e serviço escolhidos são usados.  
Pai: `tests/index.js`.  
Filhos: `README.md`, `engineDetector.js`, `translationMemory.js`, `translationPipeline.js`, `nativeTextData.js`, `rpgMakerAdapter.js`, `cache.js`, `reviewExtraction.js`, `translator.js`.

**`tests/unit/quality/placeholderInputTypes.test.js`**  
Serve para: O validador aguenta dados estranhos.  
Pai: `tests/index.js`, `test_coverage.js`.  
Filhos: `placeholderIntegrityValidator.js`.

**`tests/unit/quality/placeholderMultiplicity.test.js`**  
Serve para: Variáveis repetidas são todas contadas.  
Pai: `tests/index.js`, `test_coverage.js`.  
Filhos: `placeholderIntegrityValidator.js`.

**`tests/unit/quality/qaDecisionBranches.test.js`**  
Serve para: Cada decisão da checagem de qualidade.  
Pai: `tests/index.js`.  
Filhos: `qaEngine.js`.

**`tests/unit/quality/scriptDetectorPlaceholders.test.js`**  
Serve para: Nome protegido e pontuação japonesa não atrapalham a detecção de idioma.  
Pai: `tests/index.js`.  
Filhos: `scriptDetector.js`.

**`tests/unit/quality/sourceLanguagePerText.test.js`**  
Serve para: Idioma de origem de cada texto.  
Pai: `tests/index.js`.  
Filhos: `scriptDetector.js`, `translator.js`.

**`tests/unit/quality/targetLanguageContract.test.js`**  
Serve para: O idioma de destino é igual em todo lugar.  
Pai: `tests/index.js`.  
Filhos: `gameService.js`, `jobSystem.js`, `translationMemory.js`, `cache.js`, `translator.js`.

**`tests/unit/quality/textCheckRules.test.js`**  
Serve para: Cada regra de reprovação e seu motivo.  
Pai: `tests/index.js`.  
Filhos: `lineReview.js`, `qaEngine.js`, `translationQuality.js`.

**`tests/unit/quality/textReplacementSafety.test.js`**  
Serve para: A tradução é gravada exatamente como é.  
Pai: `tests/index.js`.  
Filhos: `cocos2dxAdapter.js`, `genericAdapter.js`.

**`tests/unit/quality/textToGame.test.js`**  
Serve para: Glossário, marcadores e nomes de arquivo até o jogo.  
Pai: `tests/index.js`.  
Filhos: `providerGateway.js`, `codeProtector.js`, `qaEngine.js`, `textChunker.js`, `translationMemory.js`, `translationPipeline.js`, `glossaryTerms.js`, `translator.js`.

**`tests/unit/quality/translationCertificate.test.js`**  
Serve para: Regras do resultado final.  
Pai: `tests/index.js`.  
Filhos: `translationCertificate.js`.

**`tests/unit/quality/translationIdentity.test.js`**  
Serve para: Serviço que devolve o original não é sucesso.  
Pai: `tests/index.js`.  
Filhos: `scriptDetector.js`.

**`tests/unit/quality/translationMemoryBatch.test.js`**  
Serve para: A memória salva em lote ou desfaz tudo.  
Pai: `tests/index.js`.  
Filhos: `translationMemory.js`.

**`tests/unit/quality/translationMemoryLanguages.test.js`**  
Serve para: A memória separa idiomas, jogos e engines.  
Pai: `tests/index.js`.  
Filhos: `translationMemory.js`.

**`tests/unit/quality/translationRepetition.test.js`**  
Serve para: Repetição sem fim é reprovada.  
Pai: `tests/index.js`.  
Filhos: `engineDetector.js`, `globalCircuitBreaker.js`, `providerHttp.js`, `codeProtector.js`, `qaEngine.js`, `translationMemory.js`, `translationQuality.js`, `translationPipeline.js`, `renpyInjector.js`, `cache.js`, `papagoBatchPlan.js`, `protectedTextRetry.js`, `translator.js`.

**`tests/unit/quality/uiTermsGlossary.test.js`**  
Serve para: Palavras de menu prontas.  
Pai: `tests/index.js`.  
Filhos: `translationPipeline.js`, `constructAdapter.js`, `uiTerms.js`.

**`tests/unit/quality/universeCount.test.js`**  
Serve para: Contagem do total de textos do jogo.  
Pai: `tests/index.js`.  
Filhos: `translationCertificate.js`, `translationPipeline.js`, `buildUniverse.js`.

**`tests/unit/quality/unspacedUnicodeText.test.js`**  
Serve para: Textos sem espaço, como em japonês.  
Pai: `tests/index.js`.  
Filhos: `displayTextClassifier.js`, `textClassifier.js`, `genericAdapter.js`.

### `tests/unit/screen`

**`tests/unit/screen/cheatPanelService.test.js`**  
Serve para: O botão e a linha de comando usam o mesmo painel.  
Pai: `tests/index.js`.  
Filhos: `cheatPanel.js`.

**`tests/unit/screen/cheatRoundTrip.test.js`**  
Serve para: O jogo manda o estado e recebe comandos.  
Pai: `tests/index.js`.  
Filhos: `translationMemory.js`, `cache.js`, `cheatServer.js`, `rpcHandlers.js`.

**`tests/unit/screen/cheatServerContract.test.js`**  
Serve para: O servidor dos jogos recusa origens de fora.  
Pai: `tests/index.js`.  
Filhos: `cheatServer.js`, `translator.js`.

**`tests/unit/screen/dropGameLookup.test.js`**  
Serve para: Jogo arrastado para a tela é achado.  
Pai: `tests/index.js`.  
Filhos: `gameEngine.js`.

**`tests/unit/screen/englishStartup.test.js`**  
Serve para: Mudar o idioma da tela não muda o da tradução.  
Pai: `tests/index.js`.  
Filhos: `engineCompatibility.json`, `screenSource.js`, `i18n.js`, `index.html`.

**`tests/unit/screen/hookLifecycle.test.js`**  
Serve para: O servidor dos jogos aguenta porta ocupada.  
Pai: `tests/index.js`.  
Filhos: `translationMemory.js`, `cache.js`, `cheatServer.js`.

**`tests/unit/screen/rpcHonesty.test.js`**  
Serve para: As operações não dizem sucesso falso.  
Pai: `tests/index.js`.  
Filhos: `rpgMakerPluginsFile.js`, `rpcHandlers.js`, `rpcResponse.js`, `UltraTranslateOverlay.js`.

**`tests/unit/screen/targetLanguageScreen.test.js`**  
Serve para: Texto já em português não é enviado.  
Pai: `tests/index.js`.  
Filhos: `engineDetector.js`, `coverageGuarantor.js`, `scriptDetector.js`, `translationMemory.js`, `translationPipeline.js`, `cache.js`, `translator.js`.

**`tests/unit/screen/translationSheet.test.js`**  
Serve para: A planilha volta igual, lê os formatos do Excel e recusa arquivo ruim.  
Pai: `tests/index.js`.  
Filhos: `rpcHandlers.js`, `translationSheet.js`.

**`tests/unit/screen/uiControlContracts.test.js`**  
Serve para: Botões mandam o jogo e o serviço certos.  
Pai: `tests/index.js`, `compatibilityEvidence.test.js`.  
Filhos: `OpenTranslatorLauncher.cs`, `OpenTranslator.ico`, `screenSource.js`, `package_release.js`, `favicon.ico`, `i18n.js`, `imageTranslation.js`, `base.css`.

**`tests/unit/screen/uiFrontendDefaults.test.js`**  
Serve para: Estado inicial da tela.  
Pai: `tests/index.js`.  
Filhos: `screenSource.js`.

**`tests/unit/screen/uiHealth.test.js`**  
Serve para: O painel dos serviços não inventa nada.  
Pai: `tests/index.js`.  
Filhos: `screenSource.js`, `xssGuard.js`.

**`tests/unit/screen/uiLanguage.test.js`**  
Serve para: Tela em português e inglês.  
Pai: `tests/index.js`.  
Filhos: `engineCompatibility.json`, `screenSource.js`, `i18n.js`, `imageTranslation.js`.

**`tests/unit/screen/uiWiring.test.js`**  
Serve para: Botões ligados a funções que existem.  
Pai: `tests/index.js`.  
Filhos: `acorn.cjs`, `rpcHandlers.js`, `screenSource.js`.

## 6. Guias e skills

### `docs`: guias

**`docs/ARQUIVOS-CATALOGO.md`**  
Serve para: Ficha de cada arquivo: para que serve, pai, filhos e testes.  
Como funciona: O `tools/fileCatalog.js` escreve as ligações e os números; uma pessoa escreve o resto.  
Pai: `AGENTS.md`, `ARQUIVOS.md`, `INDEX.md`, `fileCatalog.js`.  
Filhos: nenhum.

**`docs/ARQUIVOS.md`**  
Serve para: Este mapa: diz onde fica e para que serve cada arquivo.  
Como funciona: É texto; um teste falha se algum arquivo do projeto faltar aqui.  
Pai: `AGENTS.md`, `INDEX.md`.  
Filhos: `ARQUIVOS-CATALOGO.md`.  
Testes que o conferem: `docsMatchCode.test.js`.

**`docs/GUIA-DETALHADO.md`**  
Serve para: Explica o projeto por dentro, em detalhes.  
Como funciona: Guia em inglês com o caminho de cada parte.  
Pai: `AGENTS.md`, `README.md`, `INDEX.md`, `ARCHITECTURE.md`.  
Filhos: `engineCompatibility.json`, `ENGINE_SUPPORT_MATRIX.md`.

**`docs/INDEX.md`**  
Serve para: Índice da documentação.  
Como funciona: Lista com atalhos para os outros guias.  
Pai: `AGENTS.md`, `README.md`.  
Filhos: `README.md`, `ARQUIVOS-CATALOGO.md`, `ARQUIVOS.md`, `GUIA-DETALHADO.md`, `PRODUCTION_MANIFEST.md`, `PRODUCT_ROADMAP.md`, `REFERENCIA-RPC.md`, `ADAPTER_API.md`, `ARCHITECTURE.md`, `GAME_TEXT_LAYOUT.md`, `RECOVERY.md`, `THREAT_MODEL.md`, `TRANSLATION_EDITOR.md`, `achados.md`, `pendencias-antigas.md`, `ENGINE_SUPPORT_MATRIX.md`, `OPENTRANSLATOR_CLI.md`, `analise-mtool.md`, `ideias-traducao-rapida.md`, `pesquisa-tradutores-online.md`, `TROUBLESHOOTING.md`, `USER_GUIDE.md`.

**`docs/PIXEL-GAME-MAKER.md`**  
Serve para: Suporte ao Pixel Game Maker.  
Como funciona: Explica o que é lido e os limites.  
Pai: `ENGINE_SUPPORT_MATRIX.md`.  
Filhos: nenhum.

**`docs/PRODUCTION_MANIFEST.md`**  
Serve para: O que entra no pacote portátil.  
Como funciona: Lista e regras do pacote.  
Pai: `AGENTS.md`, `README.md`, `INDEX.md`.  
Filhos: nenhum.

**`docs/PRODUCT_ROADMAP.md`**  
Serve para: Planos para o programa.  
Como funciona: Lista do que se quer fazer.  
Pai: `INDEX.md`.  
Filhos: nenhum.

**`docs/REFERENCIA-RPC.md`**  
Serve para: Lista das operações entre tela e servidor.  
Como funciona: Um teste confere se bate com o código.  
Pai: `README.md`, `INDEX.md`.  
Filhos: nenhum.  
Testes que o conferem: `docsMatchCode.test.js`.

### `docs/architecture`

**`docs/architecture/ADAPTER_API.md`**  
Serve para: Como fazer um leitor de jogo.  
Como funciona: Métodos obrigatórios e limites.  
Pai: `INDEX.md`.  
Filhos: nenhum.

**`docs/architecture/ARCHITECTURE.md`**  
Serve para: Visão geral do funcionamento.  
Como funciona: Fluxo, métodos, memória e provas.  
Pai: `INDEX.md`.  
Filhos: `GUIA-DETALHADO.md`, `ENGINE_SUPPORT_MATRIX.md`.

**`docs/architecture/GAME_TEXT_LAYOUT.md`**  
Serve para: Letras e espaço dos textos no jogo.  
Como funciona: Limites de fonte e de tamanho.  
Pai: `INDEX.md`.  
Filhos: nenhum.

**`docs/architecture/RECOVERY.md`**  
Serve para: Como o programa grava e desfaz.  
Como funciona: Backup, recuperação e conferência.  
Pai: `INDEX.md`.  
Filhos: nenhum.

**`docs/architecture/THREAT_MODEL.md`**  
Serve para: Riscos de segurança e proteções.  
Como funciona: Rascunho com riscos e pontos do código.  
Pai: `INDEX.md`.  
Filhos: nenhum.

**`docs/architecture/TRANSLATION_EDITOR.md`**  
Serve para: Revisão de linhas.  
Como funciona: O que dá para corrigir pelo aplicativo.  
Pai: `INDEX.md`.  
Filhos: nenhum.

### `docs/auditoria`

**`docs/auditoria/achados.md`**  
Serve para: Problemas achados na auditoria.  
Como funciona: Lista com código e situação.  
Pai: `INDEX.md`.  
Filhos: nenhum.

**`docs/auditoria/pendencias-antigas.md`**  
Serve para: O que a auditoria deixou por fazer.  
Como funciona: Lista.  
Pai: `AGENTS.md`, `INDEX.md`.  
Filhos: nenhum.

### `docs/engines`

**`docs/engines/ENGINE_SUPPORT_MATRIX.md`**  
Serve para: O que funciona em cada tipo de jogo.  
Como funciona: Tabela com provas e limites.  
Pai: `AGENTS.md`, `README.md`, `GUIA-DETALHADO.md`, `INDEX.md`, `ARCHITECTURE.md`.  
Filhos: `automationCompatibilityEvidence.json`, `engineCompatibility.json`, `PIXEL-GAME-MAKER.md`, `GODOT_VERSOES.md`, `writeCrash.test.js`.  
Testes que o conferem: `docsMatchCode.test.js`.

**`docs/engines/GODOT_VERSOES.md`**  
Serve para: Como cada versão do Godot é traduzida.  
Como funciona: Guia por versão.  
Pai: `ENGINE_SUPPORT_MATRIX.md`.  
Filhos: nenhum.  
Testes que o conferem: `docsMatchCode.test.js`.

**`docs/engines/OPENTRANSLATOR_CLI.md`**  
Serve para: Manual da linha de comando.  
Como funciona: Comandos, opções e códigos de saída.  
Pai: `AGENTS.md`, `README.md`, `INDEX.md`.  
Filhos: nenhum.  
Testes que o conferem: `docsMatchCode.test.js`.

### `docs/pesquisa`

**`docs/pesquisa/analise-mtool.md`**  
Serve para: Comparação com o MTool.  
Como funciona: Estudo.  
Pai: `INDEX.md`.  
Filhos: nenhum.

**`docs/pesquisa/ideias-traducao-rapida.md`**  
Serve para: Ideias para traduzir mais rápido.  
Como funciona: Estudo.  
Pai: `INDEX.md`.  
Filhos: nenhum.

**`docs/pesquisa/pesquisa-tradutores-online.md`**  
Serve para: Como outros tradutores trabalham.  
Como funciona: Estudo.  
Pai: `INDEX.md`.  
Filhos: nenhum.

### `docs/user`

**`docs/user/TROUBLESHOOTING.md`**  
Serve para: Solução de problemas.  
Como funciona: Problemas comuns e o que fazer.  
Pai: `README.md`, `INDEX.md`, `USER_GUIDE.md`.  
Filhos: nenhum.

**`docs/user/USER_GUIDE.md`**  
Serve para: Manual do usuário.  
Como funciona: Passo a passo do aplicativo.  
Pai: `README.md`, `INDEX.md`.  
Filhos: `TROUBLESHOOTING.md`.

### `docs/user/images`: fotos do readme

**`docs/user/images/compatibility.png`**  
Serve para: Foto da aba Compatibilidade no README.  
Como funciona: Mesma cópia de teste.  
Pai: `README.md`.  
Filhos: nenhum.

**`docs/user/images/games.png`**  
Serve para: Foto da biblioteca no README.  
Como funciona: Tirada de uma cópia de teste com jogos inventados.  
Pai: `README.md`.  
Filhos: nenhum.

**`docs/user/images/translate.png`**  
Serve para: Foto da janela de tradução no README.  
Como funciona: Mesma cópia de teste.  
Pai: `README.md`.  
Filhos: nenhum.

### `.agents/skills/traduzir-jogo`

**`.agents/skills/traduzir-jogo/SKILL.md`**  
Serve para: Ensina o Claude a traduzir um jogo com o programa.  
Como funciona: Roteiro: checar, diagnosticar, traduzir e conferir.  
Pai: nenhum.  
Filhos: `engine-profiles.md`, `game-observation.md`, `learning-protocol.md`, `runtime-verification.md`, `translation-quality.md`, `troubleshooting.md`, `visual-localization.md`.

### `.agents/skills/traduzir-jogo/agents`

**`.agents/skills/traduzir-jogo/agents/openai.yaml`**  
Serve para: Nome e descrição da skill para outra IA.  
Como funciona: Configuração curta.  
Pai: nenhum.  
Filhos: nenhum.

### `.agents/skills/traduzir-jogo/references`

**`.agents/skills/traduzir-jogo/references/engine-profiles.md`**  
Serve para: O que já se aprendeu de cada tipo de jogo.  
Como funciona: Casos e soluções.  
Pai: `SKILL.md`.  
Filhos: `visual-localization.md`.

**`.agents/skills/traduzir-jogo/references/game-observation.md`**  
Serve para: Como observar um jogo aberto.  
Como funciona: Só para investigar defeito.  
Pai: `SKILL.md`, `runtime-verification.md`.  
Filhos: `visual-localization.md`.

**`.agents/skills/traduzir-jogo/references/learning-protocol.md`**  
Serve para: Como registrar uma solução nova.  
Como funciona: Passos com prova.  
Pai: `SKILL.md`.  
Filhos: nenhum.

**`.agents/skills/traduzir-jogo/references/runtime-verification.md`**  
Serve para: Como conferir dentro do jogo.  
Como funciona: Roteiro.  
Pai: `SKILL.md`.  
Filhos: `game-observation.md`.

**`.agents/skills/traduzir-jogo/references/translation-quality.md`**  
Serve para: Como julgar a qualidade.  
Como funciona: Regras.  
Pai: `SKILL.md`.  
Filhos: nenhum.

**`.agents/skills/traduzir-jogo/references/troubleshooting.md`**  
Serve para: O que fazer quando algo dá errado.  
Como funciona: Sintomas e causas.  
Pai: `SKILL.md`.  
Filhos: nenhum.

**`.agents/skills/traduzir-jogo/references/visual-localization.md`**  
Serve para: Como traduzir imagens.  
Como funciona: Passos e comandos de investigação.  
Pai: `SKILL.md`, `engine-profiles.md`, `game-observation.md`.  
Filhos: nenhum.

### `.agents/skills/traduzir-jogo/scripts`

**`.agents/skills/traduzir-jogo/scripts/compare-runtime-text.js`**  
Serve para: Compara texto esperado e visto.  
Como funciona: Chama `gameObservation.js` com dois arquivos.  
Pai: nenhum.  
Filhos: `gameObservation.js`.

**`.agents/skills/traduzir-jogo/scripts/diagnose-untranslated-ui.js`**  
Serve para: Diz por que um texto não apareceu traduzido.  
Como funciona: Chama `gameObservation.js` com a comparação.  
Pai: nenhum.  
Filhos: `gameObservation.js`.

**`.agents/skills/traduzir-jogo/scripts/inspect-rpgmaker-runtime.js`**  
Serve para: Acha qual plugin desenha uma tela.  
Como funciona: Lê o `plugins.js` e procura a cena.  
Pai: nenhum no programa; só os testes o usam.  
Filhos: nenhum.  
Testes que o conferem: `gameObservation.test.js`.

**`.agents/skills/traduzir-jogo/scripts/observe-game.js`**  
Serve para: Captura a janela de um jogo.  
Como funciona: Confere o processo e chama `gameObservation.js`.  
Pai: nenhum.  
Filhos: `gameObservation.js`.

**`.agents/skills/traduzir-jogo/scripts/update-compatibility.js`**  
Serve para: Registra uma compatibilidade provada.  
Como funciona: Roda o teste e só grava se passar.  
Pai: nenhum no programa; só os testes o usam.  
Filhos: `automationCompatibilityEvidence.json`, `tests/index.js`.  
Testes que o conferem: `compatibilityEvidence.test.js`.

## 7. Bibliotecas de terceiros

Estes arquivos não foram feitos pelo projeto. Por isso estão explicados por pacote, com a quantidade de arquivos, e não um por um. Não edite nem apague nada por dentro.

### Programas prontos: versão, origem e licença

Conferido em 2026-12-26 no próprio arquivo e na página do autor. "Não confirmei" quer dizer que o arquivo não traz a informação.

| Programa | Versão | Origem | Licença |
|---|---|---|---|
| `bin/node.exe` | 24.18.0 | nodejs.org; assinatura válida | MIT |
| `resources/renpy/python` | 3.12.7 | python.org; assinatura válida | PSF; `LICENSE.txt` na pasta |
| `resources/gmic/gmic.exe` | não confirmei | github.com/GreycLab/gmic | CeCILL, segundo o autor; não confirmei a do arquivo |
| `resources/unreal/retoc.exe` | 0.1.5 | github.com/trumank/retoc | MIT |
| `resources/UberWolfCli.exe` | não confirmei | github.com/Sinflower/UberWolf | MIT |
| `resources/unity/Mono.Cecil.dll`, `Mono.Cecil.Rocks.dll` | não confirmei | github.com/jbevain/cecil | MIT |
| `resources/unity/xunity_plugin/UltraBatchEndpoint.dll` | própria | feita aqui, a partir do `UltraBatchEndpoint.cs` | a do projeto |
| `TypeTreeGeneratorAPI.dll` | 0.0.10 | github.com/UnityPy-Org/TypeTreeGeneratorAPI | MIT |
| `capstone.dll` | não confirmei | veio com a TypeTreeGeneratorAPI | não confirmei |
| `NotoSansCJKsc-Regular.otf`, `notdef.ttf` | 2.004 e 1.001 | Adobe e Google | SIL Open Font 1.1 |
| `loaders/opent_PGMMV_font.ttf` | 10.0.06 | fonte Unifont, com letras suavizadas | não confirmei; o arquivo não diz |
| peças de `loaders/` e `oo2core_9_win64.dll` | não confirmei | outros autores | não encontrada; por isso saíram do GitHub |

### RapidOCR: não acompanha o programa

O `visual_ocr.py` e o `visual_pages.py` usam o RapidOCR (github.com/RapidAI/RapidOCR, licença Apache 2.0) para achar texto em imagens. Ele e o OpenCV precisam estar no Python instalado no Windows; sem o OpenCV, a tradução de imagens avisa que não pode rodar.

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

### Peças de `loaders/` que ficam só neste computador

Estas peças são de outros autores, sem licença para publicar: ficam apenas neste computador. Sem elas, o jogo abre sem a ligação em tempo real.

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
| `loaderDLL/ver` | Função desconhecida; nenhum código nosso abre | ninguém cita |
| `loaderDLL/wm` | Função desconhecida; nenhum código nosso abre | ninguém cita |
| `manifest.json` | Lista e explica as peças desta pasta | ninguém cita |
| `remoteOps.dll` | Lê e escreve na memória do jogo | ninguém cita |
| `rgssFixFontOff` | Liga ou desliga a troca de letra no RPG Maker antigo | ninguém cita |
| `tjsjson32.dll` | Lê dados do Kirikiri, 32 bits | ninguém cita |
| `tjsjson64.dll` | Lê dados do Kirikiri, 64 bits | ninguém cita |

### `resources/renpy/unrpyc_v2`: descompilador de Ren'Py

Pais: `rpcHandlers.js`, `unpack_renpy_all.py` e `RenPyMediaExtractor.js`. O arquivo que eles chamam é o `unrpyc.py`; os outros são filhos dele.

| Arquivo | Serve para |
|---|---|
| `.github/workflows/python-app.yaml` | Teste do autor no GitHub |
| `.gitignore` | O que o Git ignora |
| `LICENSE` | Licença |
| `README.md` | Explicação do projeto |
| `decompiler/__init__.py` | Junta os módulos |
| `decompiler/astdump.py` | Mostra a estrutura do script |
| `decompiler/atldecompiler.py` | Refaz animações |
| `decompiler/magic.py` | Lê dados do Ren'Py sem ter o Ren'Py |
| `decompiler/renpycompat.py` | Imita partes do Ren'Py |
| `decompiler/sl2decompiler.py` | Refaz telas |
| `decompiler/testcasedecompiler.py` | Refaz casos de teste |
| `decompiler/translate.py` | Trata blocos de tradução |
| `decompiler/util.py` | Funções comuns |
| `deobfuscate.py` | Tenta abrir scripts com cabeçalho mudado |
| `setup.py` | Instalação |
| `un.rpyc/.gitignore` | O que o Git ignora |
| `un.rpyc/README.md` | Explicação do projeto |
| `un.rpyc/compile.py` | Monta a versão que roda dentro do jogo |
| `un.rpyc/makefile` | Receita de montagem |
| `un.rpyc/requirements.txt` | O que precisa para montar |
| `un.rpyc/unrpyc-compile.py` | Descompila de dentro do jogo |
| `unrpyc.py` | Transforma `.rpyc` em `.rpy` |

### Outros componentes

| Pasta ou arquivo | Arquivos | Serve para | Pai |
|---|---|---|---|
| `bin/node.exe` | 1 | Node.js que roda o servidor e a linha de comando | `OpenTranslator.exe`, `opentranslator.cmd` |
| `resources/renpy/python` | 35 | Python que acompanha o programa. `python.exe` roda os `.py`; os `.pyd` e as DLLs são partes dele; `python312.zip` é a biblioteca padrão | `pythonResolver.js`, `gameEngine.js` |
| `resources/gmic` | 34 | Editor de imagens G'MIC. `gmic.exe` é o programa; as DLLs leem PNG, JPEG, WebP e TIFF, fazem contas e conexão | `visual_localization.py`, `imageTranslationService.js` |
| `resources/evb/site-packages` | 4 | `evbunpack` abre o pacote e `aplib` descompacta; o `pefile` vem da pasta do Unity | `evb_unpack.py` |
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
| `resources/unity/site-packages`: pefile.py | 12 | Lê executáveis | dnfile, `evb_unpack.py` |
| `resources/unity/site-packages`: bin | 2 | Comandos instalados junto | instalador do Python |
| `third-party/python/TypeTreeGeneratorAPI` | 4 | Descobre o formato dos objetos do Unity | `unity_bundle_text.py`, `unity_ui.py` |
| `third-party/python/typetreegeneratorapi-…dist-info` | 7 | Ficha e licença da biblioteca acima | instalador do Python |
| `third-party/licenses` | 1 | Licenças de tudo que é de terceiros | o pacote portátil |

### Regras e skills que ficam só neste computador

O Git não guarda estas pastas. São textos que as IAs leem; nenhum código do programa os usa.

| Pasta | Serve para |
|---|---|
| `.agents/rules/` | Regras gerais de organização, segurança e escrita de código |
| `.agents/skills/architecture-audit/` | Revisar a organização do código |
| `.agents/skills/bug-reproduction/` | Repetir um defeito antes de corrigir |
| `.agents/skills/code-audit/` | Revisar o código |
| `.agents/skills/coverage-analysis/` | Achar o que falta testar |
| `.agents/skills/performance-testing/` | Medir velocidade |
| `.agents/skills/security-audit/` | Procurar falhas de segurança |
| `.agents/skills/security-best-practices/` | Boas práticas de segurança por linguagem |
| `.agents/skills/systematic-debugging/` | Investigar um defeito por etapas |
| `.agents/skills/test-driven-development/` | Escrever o teste antes da correção |
| `.agents/skills/unit-testing/` | Escrever testes de uma peça |

## 8. Dados de uso e rascunhos

O programa cria estes arquivos sozinho enquanto você usa. Só identifiquei pela pasta e pelo código que os cria; não abri o conteúdo, porque pode ter texto de jogo e dado pessoal.

| Lugar | Serve para | Pai (quem cria) |
|---|---|---|
| `data/update-check.json` | Última vez que procurou versão nova | `updateCheck.js` |
| `data/openT.json` | Suas configurações | `cache.js` |
| `data/openT.log` | Registro do que o programa fez | `loggerManager.js` |
| `data/global_cache.db` | Traduções já feitas | `cache.js` |
| `data/translation_memory.sqlite` | Memória de tradução por jogo e idioma | `translationMemory.js` |
| `data/glossary.json` | Seu glossário | `cache.js` |
| `data/common_translations.json` | Traduções comuns | `cache.js` |
| `data/capability-matrix.json` | O que foi provado em cada tipo de jogo; não é mais atualizado | não achei quem usa |
| `data/owned_processes.json` | Processos abertos pelo programa | `ownedProcessRegistry.js` |
| `data/provider-cooldowns.json` | Serviços em pausa | `globalCircuitBreaker.js` |
| `data/runtime_texts.json` | Textos captados com o jogo aberto | `runtimeTextManager.js` |
| `data/jobs/` | Trabalhos de tradução e pontos de parada | `jobSystem.js` |
| `data/receipts/` | Recibos para o `verify` | `verificationReceipt.js` |
| `data/transactions/` | Diário das gravações | `transactionJournal.js` |
| `data/line-review/` | Linhas para revisar | `lineReview.js` |
| `data/save-backups/` | Cópias dos seus saves | `saveBackup.js` |
| `data/sessions/` | Sessões de jogo aberto | `runtimeSessionManager.js` |
| `data/image-translation/` | Prévias, cópias e fichas das imagens | `imageTranslationService.js`, `imageRecords.js` |
| `data/evidence/` | Provas antigas de testes | `screenCapture.js` guarda capturas em `screens`; o resto ninguém usa |
| `gameLib/` (fora de `data/`, por causa de instalações antigas) | Ficha de cada jogo da sua biblioteca | `rpcHandlers.js` |
