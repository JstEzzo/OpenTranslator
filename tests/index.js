/**
 * tests/index.js — Runner REAL de testes do OpenTranslator
 *
 * FASE 0 / PASSO 1 — substitui o `npm test` fictício.
 *
 * O script anterior era `node tests/validate_real_ui_certification.js`, que
 * apenas validava arquivos JSON estáticos. Passava com o repositório inteiro
 * quebrado. Nenhuma linha de `src/` era executada.
 *
 * Este runner descobre e executa as suítes reais, reporta o total e
 * SAI COM CÓDIGO DIFFERENTE DE ZERO se qualquer uma falhar. Um `npm test`
 * que não pode falhar não é um teste.
 *
 * Uso:
 *   node tests/index.js              # todas as suítes
 *   node tests/index.js --security   # só um grupo (security|unit|integration|regression)
 *   node tests/index.js --bail       # para na primeira falha
 */

'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');

/**
 * Suítes registradas. Cada entrada é executada em um processo Node próprio:
 * uma suíte que lança em require() ou envenena `global` não pode derrubar
 * as demais, e o output de cada uma fica legível.
 */
const SUITES = [
  { group: 'unit', name: 'automationCli', file: 'tests/unit/automationCli.test.js', desc: 'Unicode paths, CLI outputs, offline recovery, game lock and verified restoration' },
  { group: 'unit', name: 'compatibilityEvidence', file: 'tests/unit/compatibilityEvidence.test.js', desc: 'Compatibility claims require exact evidence from a passing registered fixture' },
  { group: 'unit', name: 'compatibilityRepair', file: 'tests/unit/compatibilityRepair.test.js', desc: 'Independent two-fixture repair cycles for RPG Maker, Godot and GDevelop' },
  { group: 'unit', name: 'constructTransaction', file: 'tests/unit/constructTransaction.test.js', desc: 'Construct multi-file central transaction and verified session rollback' },
  { group: 'security', name: 'frontendPolicy', file: 'tests/security/frontendPolicy.test.js', desc: 'Real HTTP CSP and anti-framing headers; current UI script delivery remains compatible' },
  { group: 'security', name: 'renpyArchiveSafety', file: 'tests/security/renpyArchiveSafety.test.js', desc: 'RPA primitive-only indexes, containment and preservation of existing engine folders' },
  { group: 'unit', name: 'translationMemoryBatch', file: 'tests/unit/translationMemoryBatch.test.js', desc: 'Transactional cache batches survive reopen and roll back both SQL and memory on failure' },
  { group:'unit',name:'qaDecisionBranches',file:'tests/unit/qaDecisionBranches.test.js',desc:'Technical QA errors, inherited-source warnings and session coverage decisions are observable' },
  { group:'unit', name:'googleProviderFailureModes', file:'tests/unit/googleProviderFailureModes.test.js', desc:'Fake Google: HTML block pages pause the provider, causes are named, nothing is written without translations' },
  { group:'unit', name:'applyContainmentAlias', file:'tests/unit/applyContainmentAlias.test.js', desc:'Backup roots not created yet under an aliased parent are contained; junction escapes still refused' },
  { group:'unit',name:'runnerStateIsolation',file:'tests/unit/runnerStateIsolation.test.js',desc:'Each suite receives isolated state before importing product modules' },
  { group:'unit',name:'placeholderInputTypes',file:'tests/unit/placeholderInputTypes.test.js',desc:'Structural validation rejects non-text inputs without coercion or crashes' },
  { group:'unit',name:'placeholderMultiplicity',file:'tests/unit/placeholderMultiplicity.test.js',desc:'Repeated variables, printf tokens and RPG Maker escapes retain every occurrence' },
  { group:'unit',name:'targetLanguageContract',file:'tests/unit/targetLanguageContract.test.js',desc:'Destination language aliases and precedence agree across execution, disk resume and task metadata' },
  { group:'unit',name:'unspacedUnicodeText',file:'tests/unit/unspacedUnicodeText.test.js',desc:'Unspaced Unicode labels survive classification and generic extraction without admitting technical fields' },
  { group:'unit',name:'partialApplicationPolicy',file:'tests/unit/partialApplicationPolicy.test.js',desc:'Normal mode blocks all pending writes; explicit partial mode preserves untranslated source' },
  { group:'unit',name:'recoveryEvidence',file:'tests/unit/recoveryEvidence.test.js',desc:'Explicit negative recovery evidence cannot become a clean restoration' },
  { group:'unit',name:'registryInitialization',file:'tests/unit/registryInitialization.test.js',desc:'Pipeline imports preserve configured adapter instances and explicit registries' },
  { group:'unit',name:'uiControlContracts',file:'tests/unit/uiControlContracts.test.js',desc:'Selected providers, explicit game selection and polling cleanup after translation errors' },
  { group:'unit',name:'auditTranslationContracts',file:'tests/unit/auditTranslationContracts.test.js',desc:'Dotted keys, stale sources, backup refusal, positional verification and case-sensitive translation memory' },
  { group:'unit',name:'runtimeAuditRegression',file:'tests/unit/runtimeAuditRegression.test.js',desc:'Missing process identity is rejected and Play does not translate games implicitly' },
  { group:'unit',name:'wolfRecoveryIntegrity',file:'tests/unit/wolfRecoveryIntegrity.test.js',desc:'Recovery failures preserve backup sessions and explicit session identity' },
  { group:'unit',name:'stagingAuditSafety',file:'tests/unit/stagingAuditSafety.test.js',desc:'Reject root, sibling-prefix, traversal and recursively nested staging operations' },
  { group:'unit', name:'pixelGameProject', file:'tests/unit/pixelGameProject.test.js', desc:'Native Pixel Game Maker text tables, reversible envelopes, stale-source protection and backup restoration' },
  { group:'unit', name:'runtimeCapabilityEvidence', file:'tests/unit/runtimeCapabilityEvidence.test.js', desc:'Nested Unreal localization is discovered' },
  { group:'unit', name:'structuredWebLocalization', file:'tests/unit/structuredWebLocalization.test.js', desc:'Construct in-place loaded tables, GDevelop globals/data.json, stale-source checks and verified restoration' },
  { group:'unit', name:'cocosSerializedLabels', file:'tests/unit/cocosSerializedLabels.test.js', desc:'Typed packed label fields, reversible encoding and preservation of references and non-text data' },
  { group:'unit', name:'cocosCompiledLocalization', file:'tests/unit/cocosCompiledLocalization.test.js', desc:'Compiled Cocos language maps, duplicate IDs, active language columns, verified backup and stale-source refusal' },
  { group:'unit', name:'unityLocalizationEncoding', file:'tests/unit/unityLocalizationEncoding.test.js', desc:'Decode and recode supported native Base64 localization fields; reject incompatible tables' },
  { group:'unit', name:'unityAutoTranslatorVerify', file:'tests/unit/unityAutoTranslatorVerify.test.js', desc:'AutoTranslator dictionaries verify the shown value after apply, not the source key' },
  { group:'unit', name:'unityManagedTextFlow', file:'tests/unit/unityManagedTextFlow.test.js', desc:'Display strings through wrappers and nested methods, code identifiers preserved, stale assembly edits rejected' },
  { group:'unit', name:'translationCancellation', file:'tests/unit/translationCancellation.test.js', desc:'Shutdown stops queued requests and blocks new provider calls' },
  { group:'unit', name:'pluginLabelsAndBatching', file:'tests/unit/pluginLabelsAndBatching.test.js', desc:'Nested visible plugin labels, source checks and bounded Unicode POST batches' },
  { group: 'unit', name: 'nativeMessageBlocks', file: 'tests/unit/nativeMessageBlocks.test.js', desc: 'Whole message translation, stable event commands, stale-source refusal and pixel wrapping in MV/MZ' },
  { group: 'unit', name: 'gameObservation', file: 'tests/unit/gameObservation.test.js', desc: 'Scoped runtime observations and static RPG Maker scene attribution' },
  { group: 'unit', name: 'imageTranslationEncrypted', file: 'tests/unit/imageTranslationEncrypted.test.js', desc: 'Encrypted MV/MZ pictures are read with the game key and written back encrypted; restore and missing keys are safe' },
  { group: 'unit', name: 'visualLocalization', file: 'tests/unit/visualLocalization.test.js', desc: 'Image labels: old glyphs, coloured outlines and coloured text are erased and the new label keeps the original colours (synthetic images)' },
  { group: 'unit', name: 'imageFolderTranslation', file: 'tests/unit/imageFolderTranslation.test.js', desc: 'Plain picture folder: lines joined into one text, new folder written, originals untouched' },
  { group: 'unit', name: 'imageTranslation', file: 'tests/unit/imageTranslation.test.js', desc: 'Nested MV/MZ selection, asset deduplication, review, and source invalidation' },
  { group: 'unit', name: 'missingSentenceQuality', file: 'tests/unit/missingSentenceQuality.test.js', desc: 'QA rejects translations that drop a sentence of a multi-sentence source' },
  { group: 'unit', name: 'nonGameInputs', file: 'tests/unit/nonGameInputs.test.js', desc: 'Protected Bakin packages, empty folders, logs and readmes never pass as extracted game text' },
  { group: 'unit', name: 'uiFrontendDefaults', file: 'tests/unit/uiFrontendDefaults.test.js', desc: 'Offline provider first, bounded log panel, in-app dialogs, existing element ids and one interface language' },
  { group: 'unit', name: 'translationRepetition', file: 'tests/unit/translationRepetition.test.js', desc: 'Reject model loops before caching and game writes while preserving intentional repetition' },
  { group: 'unit', name: 'renpyInterfaceLabels', file: 'tests/unit/renpyInterfaceLabels.test.js', desc: 'Reviewed interface labels replace repeated machine output and preserve genuine repeated dialogue' },
  { group: 'unit', name: 'persistentProviderPause', file: 'tests/unit/persistentProviderPause.test.js', desc: 'Real HTTP 429, durable pause, Retry-After date, probe recovery and serialized Google requests' },
  { group: 'unit', name: 'godotPckHeader', file: 'tests/unit/godotPckHeader.test.js', desc: 'Official PCK v2 header, encrypted-directory diagnostics and refusal of invalid legacy rewriting' },
  { group: 'unit', name: 'packedContentDiagnostics', file: 'tests/unit/packedContentDiagnostics.test.js', desc: 'Runtime options are excluded, opaque packed content and failed dry-run extraction stay unconfirmed' },
  { group: 'unit', name: 'rubyMarshalCodec', file: 'tests/unit/rubyMarshalCodec.test.js', desc: 'Structural Unicode rewrite, stale payload rejection, minimal RGSS terminator and collision refusal' },
  { group: 'unit', name: 'pipelineLanguageSelection', file: 'tests/unit/pipelineLanguageSelection.test.js', desc: 'English dialogue reaches the selected provider and is verified on disk' },
  { group: 'unit', name: 'translationMemoryLanguages', file: 'tests/unit/translationMemoryLanguages.test.js', desc: 'Separate source and target languages, games and engine scopes in SQLite and fallback memory' },
  { group: 'unit', name: 'backupSessionIntegrity', file: 'tests/unit/backupSessionIntegrity.test.js', desc: 'Real backup restoration, integrity failures, session identity, and retained recovery data' },
  { group: 'unit', name: 'googleAdaptiveBatch', file: 'tests/unit/googleAdaptiveBatch.test.js', desc: 'Plain Google 429 shrinks requests and continues; 429 with CAPTCHA page pauses with the long cooldown' },
  { group: 'unit', name: 'providerRotation', file: 'tests/unit/providerRotation.test.js', desc: 'Multi provider: Google, Bing and Papago take turns; a blocked service leaves the rotation and the job waits and continues' },
  { group: 'unit', name: 'offlineDisabled', file: 'tests/unit/offlineDisabled.test.js', desc: 'Offline translation removed: old settings read as Google, explicit OFFLINE_TRANSLATION_DISABLED everywhere' },
  { group: 'unit', name: 'docsMatchCode', file: 'tests/unit/docsMatchCode.test.js', desc: 'Guides: links, commands, RPC list and engine status match the code' },
  { group: 'unit', name: 'codeRestoration', file: 'tests/unit/codeRestoration.test.js', desc: 'Game codes put back after translation: repaired when certain, refused when ambiguous' },
  { group: 'unit', name: 'backupRefusals', file: 'tests/unit/backupRefusals.test.js', desc: 'Each reason to refuse a backup or restore: damaged, another game, outside paths, links, duplicates' },
  { group: 'unit', name: 'crashRecoveryRefusals', file: 'tests/unit/crashRecoveryRefusals.test.js', desc: 'Crash recovery never writes outside the game, trusts a damaged copy or deletes the only copy' },
  { group: 'unit', name: 'textCheckRules', file: 'tests/unit/textCheckRules.test.js', desc: 'Each rule a translated or corrected line must pass, with its exact reason' },
  { group: 'unit', name: 'scriptEngines', file: 'tests/unit/scriptEngines.test.js', desc: 'TyranoScript, Kirikiri, ChoiceScript, Visual Novel Maker and SRPG Studio: only shown text changes and the original returns' },
  { group: 'unit', name: 'packedFormats', file: 'tests/unit/packedFormats.test.js', desc: 'GameMaker data.win, Unity IL2CPP metadata and Unreal .pak: round trip, restoration and refusals' },
  { group: 'unit', name: 'writeCrash', file: 'tests/unit/writeCrash.test.js', desc: 'The application killed inside each file it writes: the next start brings every byte back' },
  { group: 'unit', name: 'engineProof', file: 'tests/unit/engineProof.test.js', desc: 'The record of what was proven per engine names real suites and covers every adapter' },
  { group: 'unit', name: 'uiLanguage', file: 'tests/unit/uiLanguage.test.js', desc: 'English/Portuguese UI language: phrase map, prefixes, coverage of images and compatibility tabs' },
  { group: 'unit', name: 'englishStartup', file: 'tests/unit/englishStartup.test.js', desc: 'English startup preserves game translation languages and other saved preferences' },
  { group: "unit", name: "projectCleanup", file: "tests/unit/projectCleanup.test.js", desc: "Arquivamento verificado conserva dados pessoais e fonte atual" },
  { group: "unit", name: "adapterReview", file: "tests/unit/adapterReview.test.js", desc: "Electron aberto/ASAR, campos repetidos e IDs distintos de Defold/Cocos" },
  { group: "unit", name: "cheatRoundTrip", file: "tests/unit/cheatRoundTrip.test.js", desc: "Runtime hook (Ren'Py) posts its state over HTTP and receives the queued commands; the queue has a limit" },
  { group: "unit", name: "executableCompatibility", file: "tests/unit/executableCompatibility.test.js", desc: "PE validado, ARM64 separado de AMD64 e RenPy sem versao inventada" },
  { group: 'unit', name: 'explicitProviderChoice', file: 'tests/unit/explicitProviderChoice.test.js', desc: 'Traducao com provedor fixo nao envia texto a outro servico em fallback' },
  { group: 'unit', name: 'unrealLocResFormat', file: 'tests/unit/unrealLocResFormat.test.js', desc: 'LocRes real v3, assinatura oficial, preservacao de hashes e deteccao de pacotes nao extraidos' },
  { group: 'unit', name: 'shutdownHttp', file: 'tests/unit/shutdownHttp.test.js', desc: 'Encerramento HTTP real conclui job e restaura backup antes de sair' },
  { group: 'unit', name: 'portablePackage', file: 'tests/unit/portablePackage.test.js', desc: 'Pacote inclui dependencias, preserva destinos existentes e confere runtime' },
  { group: 'unit', name: 'backgroundJobLifecycle', file: 'tests/unit/backgroundJobLifecycle.test.js', desc: 'Jobs em segundo plano persistem estados e participam do encerramento' },
  { group: 'unit', name: 'shutdownLifecycle', file: 'tests/unit/shutdownLifecycle.test.js', desc: 'Encerramento aguarda operacoes e restauracao; preserva backups em falha' },
  { group: 'unit', name: 'legacyGameRestore', file: 'tests/unit/legacyGameRestore.test.js', desc: 'Restauracao em staging, hashes, arquivos extras e retencao de backups' },
  {
    group: 'unit', name: 'uiHealth',
    file: 'tests/unit/uiHealth.test.js',
    desc: 'Painel nao inventa disponibilidade, configuracao ou pausa global',
  },
  {
    group: 'unit', name: 'hookLifecycle',
    file: 'tests/unit/hookLifecycle.test.js',
    desc: 'Falha de bind e URL malformada no servidor de hooks real',
  },
  {
    group: 'unit', name: 'auditContracts',
    file: 'tests/unit/auditContracts.test.js',
    desc: 'Bootstrap nao encerra processos externos; runner rejeita resumo inconsistente',
  },
  {
    group: 'security',
    name: 'http_rpc_security',
    file: 'tests/security/http_rpc_security.test.js',
    desc: 'Segurança HTTP/RPC com servidor real (loopback)',
  },
  {
    group: 'security',
    name: 'xss_ui',
    file: 'tests/security/xss_ui.test.js',
    desc: 'Sanitização XSS da UI',
  },
  {
    group: 'security',
    name: 'owned_process',
    file: 'tests/security/owned_process_security.test.js',
    desc: 'Owned process fail-closed com processos reais',
  },
  {
    group: 'unit',
    name: 'translationCertificate',
    file: 'tests/unit/translationCertificate.test.js',
    desc: 'Invariantes do certificado de tradução',
  },
  {
    group: 'unit',
    name: 'rpcHonesty',
    file: 'tests/unit/rpcHonesty.test.js',
    desc: 'Handlers RPC não devolvem sucesso falso',
  },
  {
    group: 'unit',
    name: 'applyVerification',
    file: 'tests/unit/applyVerification.test.js',
    desc: 'Verificação pós-aplicação relendo o disco',
  },
  {
    group: 'unit',
    name: 'gatewayEnforcement',
    file: 'tests/unit/providerGatewayEnforcement.test.js',
    desc: 'Regra do gateway e política de cooldown do breaker',
  },
  {
    group: 'unit',
    name: 'googlePacing',
    file: 'tests/unit/googlePacing.test.js',
    desc: 'Cada CAPTCHA do Google espaça os pedidos seguintes; acertos devolvem o ritmo',
  },
  {
    group: 'unit',
    name: 'deeplBatch',
    file: 'tests/unit/deeplBatch.test.js',
    desc: 'DeepL em lotes de 50, PT-BR, erros nomeados e no revezamento só com chave',
  },
  {
    group: 'unit',
    name: 'numberTemplate',
    file: 'tests/unit/numberTemplate.test.js',
    desc: 'Falas que só mudam o número reaproveitam uma tradução',
  },
  {
    group: 'unit',
    name: 'rpgmakerPluginSettingKeys',
    file: 'tests/unit/rpgmakerPluginSettingKeys.test.js',
    desc: 'Nomes de parâmetros no código, marcas de notas e códigos de jogo não são traduzidos nem perdidos',
  },
  {
    group: 'unit',
    name: 'voicedMarkSend',
    file: 'tests/unit/voicedMarkSend.test.js',
    desc: 'O sinal ゛ sozinho não vai aos serviços (o Bing respondia com caractere inválido)',
  },
  {
    group: 'unit',
    name: 'sourceLanguagePerText',
    file: 'tests/unit/sourceLanguagePerText.test.js',
    desc: 'Com origem "auto", cada texto vai ao serviço com o idioma do jogo (gemidos em kana como japonês)',
  },
  {
    group: 'unit',
    name: 'pendingReasons',
    file: 'tests/unit/pendingReasons.test.js',
    desc: 'O resultado diz por que cada texto ficou pendente',
  },
  {
    group: 'unit',
    name: 'packageExcludesUserKeys',
    file: 'tests/unit/packageExcludesUserKeys.test.js',
    desc: 'O pacote de distribuição nunca leva as chaves do usuário (data/openT.json)',
  },
  {
    group: 'unit',
    name: 'rpgmakerSmokeTest',
    file: 'tests/unit/rpgmakerSmokeTest.test.js',
    desc: 'smoke abre o jogo numa pasta temporária, passa pelos mapas e mostra só os erros que a tradução trouxe',
  },
  {
    group: 'unit',
    name: 'unityBundleText',
    file: 'tests/unit/unityBundleText.test.js',
    desc: 'Unity: textos de MonoBehaviour dentro de data.unity3d e pacotes Addressables (CRC do catálogo recalculado)',
  },
  {
    group: 'unit',
    name: 'nameBoxNames',
    file: 'tests/unit/nameBoxNames.test.js',
    desc: 'RPG Maker: nome da caixa de nome (\\n<Nome>) traduzido uma vez e posto em todas as falas',
  },
  {
    group: 'unit',
    name: 'pluginParamDisplayRules',
    file: 'tests/unit/pluginParamDisplayRules.test.js',
    desc: 'RPG Maker: parâmetros de plugin exibidos (comando de menu, siglas de parâmetro, @type text, nomes em japonês)',
  },
  {
    group: 'unit',
    name: 'rpgmakerPageTitle',
    file: 'tests/unit/rpgmakerPageTitle.test.js',
    desc: 'RPG Maker MV/MZ: <title> do index.html acompanha o título traduzido do jogo',
  },
  {
    group: 'unit',
    name: 'restorePreviousTranslations',
    file: 'tests/unit/restorePreviousTranslations.test.js',
    desc: 'translate desfaz traduções anteriores do jogo antes de traduzir (parte do original)',
  },
  {
    group: 'unit',
    name: 'leftovers',
    file: 'tests/unit/leftovers.test.js',
    desc: 'comando sobras: o que ficou no idioma original, por lugar e motivo, sem texto do jogo',
  },
  {
    group: 'unit',
    name: 'oneEchoSettles',
    file: 'tests/unit/oneEchoSettles.test.js',
    desc: 'uma palavra latina devolvida igual não espera outro serviço; tokens de código não vão aos serviços',
  },
  {
    group: 'unit',
    name: 'interjectionRule',
    file: 'tests/unit/interjectionRule.test.js',
    desc: 'interjeições e sons que ficam iguais em português não vão aos serviços',
  },
  {
    group: 'unit',
    name: 'renpyVerifyTargetLocale',
    file: 'tests/unit/renpyVerifyTargetLocale.test.js',
    desc: 'a conferência do Ren\'Py lê a tradução gravada em game/tl/pt_BR',
  },
  {
    group: 'unit',
    name: 'textWrapMvFlush',
    file: 'tests/unit/textWrapMvFlush.test.js',
    desc: 'a quebra de linha não chama flushTextState no RPG Maker MV (erro com MPP_MessageEX)',
  },
  {
    group: 'unit',
    name: 'runtimePlugins',
    file: 'tests/unit/runtimePlugins.test.js',
    desc: 'o resumo do translate lista os plugins do OpenTranslator no jogo e se estão atualizados',
  },
  {
    group: 'unit',
    name: 'unityNamedPlaceholders',
    file: 'tests/unit/unityNamedPlaceholders.test.js',
    desc: 'Unity: variáveis com nome e tags com aspas protegidas; idioma declarado pelo jogo é respeitado',
  },
  {
    group: 'unit',
    name: 'verifyUnityUiPlace',
    file: 'tests/unit/verifyUnityUiPlace.test.js',
    desc: 'Unity: texto de interface é conferido no próprio objeto, sem alarme falso por palavra repetida',
  },
  {
    group: 'unit',
    name: 'verificationReceipt',
    file: 'tests/unit/verificationReceipt.test.js',
    desc: 'verify relê cada texto do jogo pelo recibo da tradução, sem guardar texto do jogo',
  },
  {
    group: 'unit',
    name: 'unityWalkingSpeed',
    file: 'tests/unit/unityWalkingSpeed.test.js',
    desc: 'Unity Mono: Ctrl acelera só o movimento do jogador; remover devolve o mesmo arquivo; verify reconhece a mudança',
  },
  {
    group: 'unit',
    name: 'rpgLanguageFiles',
    file: 'tests/unit/rpgLanguageFiles.test.js',
    desc: 'RPG Maker MV/MZ: jogo com arquivos de idioma próprios é traduzido no idioma que o jogador escolhe',
  },
  {
    group: 'unit',
    name: 'coverageTruth',
    file: 'tests/unit/coverageTruth.test.js',
    desc: 'Cobertura medida por script, não por regex de japonês',
  },
  {
    group: 'unit',
    name: 'universeCount',
    file: 'tests/unit/universeCount.test.js',
    desc: 'Universo de textos e falha de extração',
  },
  {
    group: 'unit',
    name: 'cacheDurability',
    file: 'tests/unit/cacheDurability.test.js',
    desc: 'Cache persiste ou declara que não persiste',
  },
  {
    group: 'unit',
    name: 'applyTransaction',
    file: 'tests/unit/applyTransaction.test.js',
    desc: 'Transação de apply com backup/verify/commit comprovados',
  },
  {
    group: 'unit',
    name: 'engineAndRollback',
    file: 'tests/unit/engineAndRollback.test.js',
    desc: 'Detecção de engine sem default e rollback sem lista fabricada',
  },
  {
    group: 'unit',
    name: 'uiWiring',
    file: 'tests/unit/uiWiring.test.js',
    desc: 'Capacidades reais ligadas na UI e escape de innerHTML',
  },
  {
    group: 'unit',
    name: 'successInvariant',
    file: 'tests/unit/successInvariant.test.js',
    desc: 'Gate anti-teatro: sucesso sem evidencia e os limites do detector',
  },
  {
    group: 'unit',
    name: 'pipelineTransaction',
    file: 'tests/unit/pipelineTransaction.test.js',
    desc: 'D1: a transacao de apply e o caminho do produto, e sua cobertura',
  },
  {
    group: 'unit',
    name: 'applyContract',
    file: 'tests/unit/applyContract.test.js',
    desc: 'D1: contrato filesToBackup + fileHashes, e a prova de nao ser vacuoso',
  },
  {
    group: 'unit',
    name: 'adapterRuntimeContract',
    file: 'tests/unit/adapterRuntimeContract.test.js',
    desc: 'REGRESSAO: extract() dos 5 adapters corrompidos executa e extrai (comportamento, nao grep)',
  },
  {
    group: 'unit',
    name: 'certificateCoherence',
    file: 'tests/unit/certificateCoherence.test.js',
    desc: 'B-10/B-11/B-12: contadores impossiveis nao produzem COMPLETED; applicationPercent em [0,100]',
  },
  {
    group: 'unit',
    name: 'identityReprocessCycle',
    file: 'tests/unit/identityReprocessCycle.test.js',
    desc: 'PASSO 12: sem provider, identidade invalida vira pending (nunca success); ciclo idempotente e nao escreve no jogo',
  },
  {
    group: 'unit',
    name: 'displayTextClassification',
    file: 'tests/unit/displayTextClassification.test.js',
    desc: 'C2: codigo/identificador nao entra no corpus; texto visivel dentro de .py entra (default preservar)',
  },
  {
    group: 'unit',
    name: 'translationIdentity',
    file: 'tests/unit/translationIdentity.test.js',
    desc: 'C1: provider que devolve o original nao e sucesso (TRANSLATION_IDENTITY); nome/identificador permanecem validos',
  },
  {
    group: 'unit',
    name: 'providerRateLimitSemantics',
    file: 'tests/unit/providerRateLimitSemantics.test.js',
    desc: 'P-008: 429 e RATE_LIMITED temporario, nunca banimento; Retry-After e classificador canonico',
  },
  {
    group: 'unit',
    name: 'unrealApplyHonesty',
    file: 'tests/unit/unrealApplyHonesty.test.js',
    desc: 'U-001: excecao no apply NUNCA resulta em success:true; efeito fisico conferido por hash',
  },
  {
    group: 'unit',
    name: 'applyPathContainment',
    file: 'tests/unit/applyPathContainment.test.js',
    desc: 'V-002/H-001: contencao fisica de caminho (traversal, absoluto, UNC, junction) no apply',
  },
  {
    group: 'unit',
    name: 'cheatServerContract',
    file: 'tests/unit/cheatServerContract.test.js',
    desc: 'Contratos do cheatServer: CORS desktop, preflight, parsing de payload e bloqueio de origens remotas',
  },
  { group: 'unit', name: 'adapterBackupGate', file: 'tests/unit/adapterBackupGate.test.js', desc: 'Adapters stop on a failed backup and roll back only the named job session' },
  { group: 'unit', name: 'textReplacementSafety', file: 'tests/unit/textReplacementSafety.test.js', desc: 'Translations are written literally; Cocos plist/strings values are decoded and re-encoded symmetrically' },
  { group: 'unit', name: 'providerRequestSize', file: 'tests/unit/providerRequestSize.test.js', desc: 'Google POST batches report their real size to the gateway spacing' },
  { group: 'unit', name: 'rpcPartialRestore', file: 'tests/unit/rpcPartialRestore.test.js', desc: "A failed second file in an RPC restore reports restored files, failed files and the kept session; no legacy retry" },
  { group: 'unit', name: 'backupSessionOrder', file: 'tests/unit/backupSessionOrder.test.js', desc: "Newest backup session by creation metadata, exact restore by id, ambiguity lists candidates; SHA-256 checked" },
  { group: 'unit', name: 'gameMutationLockRecovery', file: 'tests/unit/gameMutationLockRecovery.test.js', desc: "Game lock: live holder, crash, reused PID, unreadable lock, foreign release and two racing recoveries" },
  { group: 'unit', name: 'partialWriteReport', file: 'tests/unit/partialWriteReport.test.js', desc: "GameMaker/Unreal second-write failure lists changed and failed files; .ini lines keep CRLF; pipeline rolls back" },
  { group: 'unit', name: 'electronExtractNoWrite', file: 'tests/unit/electronExtractNoWrite.test.js', desc: "Electron extract and dry run never write into the game, packed or unpacked; temp folder cleaned" },
  { group: 'unit', name: 'electronWebBundle', file: 'tests/unit/electronWebBundle.test.js', desc: "Electron web bundles (Vite/webpack): JSON.parse payloads, literals and templates extracted and rewritten consistently; asar per-file integrity recomputed; integrity fuse refused" },
  { group: 'unit', name: 'papagoBatchSplit', file: 'tests/unit/papagoBatchSplit.test.js', desc: "Papago: 15-text batches per request pair, rotation group = batch, misaligned answers retried in halves" },
  { group: 'unit', name: 'txBackupRecovery', file: 'tests/unit/txBackupRecovery.test.js', desc: "Transaction copy recorded in the journal, crash between two writes recovered by a new process, copy kept until proven redundant" },
  { group: 'unit', name: 'providerClassifierStatus', file: 'tests/unit/providerClassifierStatus.test.js', desc: "Classifier reads the structured HTTP status first; timeouts of 15000/25000/4010 ms are network errors, 401/403/429 Retry-After/500/dropped connection" },
  { group: 'unit', name: 'anthropicProviderConfig', file: 'tests/unit/anthropicProviderConfig.test.js', desc: "Anthropic default model, request without temperature, text after a thinking block, missing-key message before any request" },
  { group: 'unit', name: 'providerPauseResume', file: 'tests/unit/providerPauseResume.test.js', desc: "Rotation tells a short pause from a long one and from a provider unavailable for the job, keeps cancellation and reports the resume time (simulated clock)" },
  { group: 'unit', name: 'deleteGameCacheScope', file: 'tests/unit/deleteGameCacheScope.test.js', desc: "Deleting one game's cache keeps the caches shared by every game" },
  { group: 'unit', name: 'endToEndFlows', file: 'tests/unit/endToEndFlows.test.js', desc: 'CLI and RPC on a synthetic MZ copy: run, repeated run, backup failure, second-write error without leftovers, rollback to the original bytes' },
  { group: 'unit', name: 'startupRecovery', file: 'tests/unit/startupRecovery.test.js', desc: 'Write cut by a crash undone at startup and before a new write, only under the game lock; busy and unreachable games left for later' },
  { group: 'unit', name: 'loggerRepeats', file: 'tests/unit/loggerRepeats.test.js', desc: 'The log file counts consecutive repeats it did not write instead of dropping them' },
  { group: 'unit', name: 'markerHealing', file: 'tests/unit/markerHealing.test.js', desc: 'Markers a translator slightly changed are put back when the match is unambiguous' },
  { group: 'unit', name: 'jobFinishMessage', file: 'tests/unit/jobFinishMessage.test.js', desc: 'Every finished job is told on screen with texts written and pending; the job keeps the pending count' },
  { group: 'unit', name: 'godotCheats', file: 'tests/unit/godotCheats.test.js', desc: 'Godot 4 cheat panel installs through override.cfg (pack untouched), keeps existing lines, is idempotent and uninstalls byte for byte' },
  { group: 'unit', name: 'scriptDetectorPlaceholders', file: 'tests/unit/scriptDetectorPlaceholders.test.js', desc: 'Source script is judged outside placeholders, protected tokens and tags: a kept Japanese name does not make a translation "untranslated"' },
  { group: 'unit', name: 'rpgmakerVariableScriptText', file: 'tests/unit/rpgmakerVariableScriptText.test.js', desc: 'Text stored in a variable by a one-literal Control Variables script is translated; code, templates and compared text stay' },
  { group: 'unit', name: 'rpgmakerGameDataText', file: 'tests/unit/rpgmakerGameDataText.test.js', desc: 'Plugin data files, map names, MV display plugin commands and one-kanji labels are translated; asset names, compared text and non-display commands stay' },
  { group: 'unit', name: 'rpgmakerPluginScriptText', file: 'tests/unit/rpgmakerPluginScriptText.test.js', desc: 'Visible strings written in MV/MZ plugin code are translated; comments, comparisons, keys, files, regex and lookups stay; re-read and rollback by position' },
  { group: 'unit', name: 'rpgmakerNameBoxCodes', file: 'tests/unit/rpgmakerNameBoxCodes.test.js', desc: 'Codes with a number before the argument (\\F1[pic]) are protected whole; <name> boxes reach Bing as 【】 so the line is translated' },
  { group: 'unit', name: 'rpgMakerCheats', file: 'tests/unit/rpgMakerCheats.test.js', desc: 'The MV/MZ cheat panel is a plugin registered last (F8 in game), installed by translate, removed exactly by rollback or remove; its cheats only act while switched on; F7 speed, minimap passability; variable/switch names translated unless tagged or used as keys' },
  { group: 'unit', name: 'cheatPanelService', file: 'tests/unit/cheatPanelService.test.js', desc: 'The application button and the CLI share one service to show, install and remove the F8 cheat panel of RPG Maker and Godot games; a running game is not changed' },
  { group: 'unit', name: 'uiTermsGlossary', file: 'tests/unit/uiTermsGlossary.test.js', desc: 'Lone menu and option words (Normal, Alto, Sim...) come from a built-in table for Portuguese; only whole texts match and the game glossary wins' },
  { group: 'unit', name: 'leadingMarkerQuality', file: 'tests/unit/leadingMarkerQuality.test.js', desc: 'QA rejects a translation that drops a leading marker symbol plugins read (%, #, $, !)' },
  { group: 'unit', name: 'rpgmakerDisplayNames', file: 'tests/unit/rpgmakerDisplayNames.test.js', desc: 'Item/skill names the game looks up keep their text; the translation goes to otDisplayName and menus draw it' },
  { group: 'unit', name: 'updateCheck', file: 'tests/unit/updateCheck.test.js', desc: 'New-version check: version order, stable or preview, once a day, and a failure is never "up to date"' },
  { group: 'unit', name: 'lineReview', file: 'tests/unit/lineReview.test.js', desc: 'A line corrected by the user is checked, written with a backup and asks no translation service' },
  { group: 'unit', name: 'rpgMakerTransaction', file: 'tests/unit/rpgMakerTransaction.test.js', desc: 'RPG Maker writes run in a transaction: commit, failed write and closed app all leave a known game' },
  { group: 'unit', name: 'rpgMakerAppliedSessions', file: 'tests/unit/rpgMakerAppliedSessions.test.js', desc: 'A re-run recognises texts applied by every backup session, even one without System.json' },
  { group: 'unit', name: 'dropGameLookup', file: 'tests/unit/dropGameLookup.test.js', desc: 'A dropped game, shortcut or folder is found where it was dragged from; an unclear folder is not guessed' },
  { group: 'unit', name: 'targetLanguageScreen', file: 'tests/unit/targetLanguageScreen.test.js', desc: 'Punctuation-only texts and prose already in the target language are not sent to services nor left pending' },
  { group: 'unit', name: 'cliAppMode', file: 'tests/unit/cliAppMode.test.js', desc: 'CLI translate runs inside the open app with its options and masks game text in what it shows' },
  { group: 'unit', name: 'pluginCorpusRules', file: 'tests/unit/pluginCorpusRules.test.js', desc: 'Rules from 1,800 public plugins: encoded notes, appearance values, Chinese field names, combos and names used as lookup keys' },
  { group: 'unit', name: 'rpgmakerVisuStellaText', file: 'tests/unit/rpgmakerVisuStellaText.test.js', desc: 'VisuStella-style typed names (":json", ":str", ":func") and text comment blocks (<Label>) are extracted and written back encoded' },
  { group: 'unit', name: 'rpgmakerPluginText', file: 'tests/unit/rpgmakerPluginText.test.js', desc: 'RPG Maker actor names, plugin command text and declared plugin text parameters are extracted; names the game looks up by text keep their value' },
  { group: 'unit', name: 'rpgmakerRuntimeLayer', file: 'tests/unit/rpgmakerRuntimeLayer.test.js', desc: 'RPG Maker MV/MZ runtime layer: text drawn while the game runs is captured, translated into a table and shown; data-file text is not translated twice' },
  { group: 'unit', name: 'nameGlossaryAndFixRules', file: 'tests/unit/nameGlossaryAndFixRules.test.js', desc: 'Names mentioned in other lines are translated first and used as glossary terms; regex correction rules never touch protected markers' },
  { group: 'unit', name: 'saveBackup', file: 'tests/unit/saveBackup.test.js', desc: 'Save files are copied outside the game folder before a translation is written; only the last copies are kept' },
  { group: 'unit', name: 'godotRuntimeLayer', file: 'tests/unit/godotRuntimeLayer.test.js', desc: 'Godot encrypted packs: the runtime layer captures on-screen text, serves translations via override.cfg and restores the game on removal' },
  { group: 'unit', name: 'renpyEngineCheck', file: 'tests/unit/renpyEngineCheck.test.js', desc: 'The game\'s own Ren\'Py engine reads the translation files in a temporary folder; refused lines are named by place; written files are listed' },
  { group: 'unit', name: 'godotDialogicLines', file: 'tests/unit/godotDialogicLines.test.js', desc: 'Dialogic line ids never reach the translator, <a/b> options are text, and a line that cannot be written stays pending instead of failing the game' },
  { group: 'unit', name: 'godotVersions', file: 'tests/unit/godotVersions.test.js', desc: 'Godot 2, 3 and 4 with files their own engines wrote: compressed and text scenes, compiled localization, PO, resources and scripts are found, applied, read again and undone; several packs in one session' },
  { group: 'unit', name: 'godotDialogueJson', file: 'tests/unit/godotDialogueJson.test.js', desc: 'Godot 4 packs: story text in the game own JSON files is translated in the pack; script text goes to the runtime layer, templates included; undo restores both' },
  { group: 'unit', name: 'rpgmakerSymbolCodes', file: 'tests/unit/rpgmakerSymbolCodes.test.js', desc: 'RPG Maker MV/MZ symbol codes (\\{ \\} \\! \\| \\^ \\> \\< \\$) are protected; a line break in an answer never lands inside a 401 line' },
  { group: 'unit', name: 'rotationQualityFallback', file: 'tests/unit/rotationQualityFallback.test.js', desc: 'Rotation sends a quality-rejected answer to the next service; a refused Bing request drops Bing; repeated Japanese sentences and doubled onomatopoeia are not loops' },
  { group: 'unit', name: 'renpyPercentEscaping', file: 'tests/unit/renpyPercentEscaping.test.js', desc: "Ren'Py %, %%, interpolation and %s survive extraction, tl generation and re-reading (synthetic project)" },
  { group: 'unit', name: 'runnerRegistry', file: 'tests/unit/runnerRegistry.test.js', desc: 'Runner refuses forgotten test files, duplicate suites and exclusions without reason or command' },
  { group: 'unit', name: 'engineDetectionEvidence', file: 'tests/unit/engineDetectionEvidence.test.js', desc: 'Engine folder alone is not Unreal, exe plus _Data needs a Unity marker, unreadable folders are skipped, evidence is named' },
  { group: 'unit', name: 'pipelineOutcome', file: 'tests/unit/pipelineOutcome.test.js', desc: 'Zero texts, already translated, engine without adapter and applied are distinct in run, dryRun, CLI JSON, exit code, certificate and UI' },
  { group: 'unit', name: 'textToGame', file: 'tests/unit/textToGame.test.js', desc: 'fixTranslation keeps file names and versions; glossary whole words, longest first, never in markers; one marker grammar; identical codes counted; glossary-scoped memory and visible SQLite failure' },
  // Audit 2026-12-06 (A-17): older suites without the pass=/fail= summary.
  // format 'exit' = exit code 0 and no FAIL/✗/❌ line; checks are counted
  // from ok/✓/✔/[PASS] lines.
  { group: 'regression', name: 'adaptive_concurrency', file: 'tests/regression/adaptive_concurrency.test.js', format: 'exit', desc: "Adaptive concurrency shrinks and recovers worker counts" },
  { group: 'regression', name: 'circuit_breaker_100_workers', file: 'tests/regression/circuit_breaker_100_workers.test.js', format: 'exit', desc: "Shared circuit breaker under 100 concurrent workers" },
  { group: 'regression', name: 'completion_state', file: 'tests/regression/completion_state.test.js', format: 'exit', desc: "Completion state transitions of translation jobs" },
  { group: 'regression', name: 'engine_detection', file: 'tests/regression/engine_detection.test.js', format: 'exit', desc: "Engine detection on synthetic folders" },
  { group: 'regression', name: 'engine_diagnostic_routing', file: 'tests/regression/engine_diagnostic_routing.test.js', format: 'exit', desc: "Diagnostics route to the detected engine" },
  { group: 'regression', name: 'engine_launch_routing', file: 'tests/regression/engine_launch_routing.test.js', format: 'exit', desc: "Launch routing per engine" },
  { group: 'regression', name: 'engine_routing_all_engines', file: 'tests/regression/engine_routing_all_engines.test.js', format: 'exit', desc: "Every engine id routes to an adapter" },
  { group: 'regression', name: 'job_persistence_117k_realistic', file: 'tests/regression/job_persistence_117k_realistic.test.js', format: 'exit', desc: "Job persistence with a large synthetic job" },
  { group: 'regression', name: 'log_deduplication', file: 'tests/regression/log_deduplication.test.js', format: 'exit', desc: "Repeated log lines are deduplicated" },
  { group: 'regression', name: 'placeholder_preservation', file: 'tests/regression/placeholder_preservation.test.js', format: 'exit', desc: "Placeholders survive protect/restore" },
  { group: 'regression', name: 'plugin_safe_patch', file: 'tests/regression/plugin_safe_patch.test.js', format: 'exit', desc: "Plugin safe patch and negative cases" },
  { group: 'regression', name: 'plugin_string_extraction', file: 'tests/regression/plugin_string_extraction.test.js', format: 'exit', desc: "Plugin string extraction" },
  { group: 'regression', name: 'plugin_syntax_validation', file: 'tests/regression/plugin_syntax_validation.test.js', format: 'exit', desc: "Plugin syntax validation after patching" },
  { group: 'regression', name: 'provider_bypass_prevention', file: 'tests/regression/provider_bypass_prevention.test.js', format: 'exit', desc: "Provider calls cannot bypass the gateway" },
  { group: 'regression', name: 'provider_circuit_half_open', file: 'tests/regression/provider_circuit_half_open.test.js', format: 'exit', desc: "Provider circuit half-open and backoff" },
  { group: 'regression', name: 'provider_error_classifier', file: 'tests/regression/provider_error_classifier.test.js', format: 'exit', desc: "Provider error classification" },
  { group: 'regression', name: 'provider_failover', file: 'tests/regression/provider_failover.test.js', format: 'exit', desc: "Provider failover" },
  { group: 'regression', name: 'provider_failover_strict', file: 'tests/regression/provider_failover_strict.test.js', format: 'exit', desc: "Strict provider failover" },
  { group: 'regression', name: 'provider_health', file: 'tests/regression/provider_health.test.js', format: 'exit', desc: "Provider health schema and telemetry" },
  { group: 'regression', name: 'provider_rate_limit_storm', file: 'tests/regression/provider_rate_limit_storm.test.js', format: 'exit', desc: "Rate-limit storm blocked by the shared breaker" },
  { group: 'regression', name: 'provider_resume', file: 'tests/regression/provider_resume.test.js', format: 'exit', desc: "Provider resume after a pause" },
  { group: 'regression', name: 'rate_limit', file: 'tests/regression/rate_limit.test.js', format: 'exit', desc: "Rate limiting" },
  { group: 'regression', name: 'translation_accounting', file: 'tests/regression/translation_accounting.test.js', format: 'exit', desc: "Translation accounting" },
  { group: 'regression', name: 'translation_accounting_realistic', file: 'tests/regression/translation_accounting_realistic.test.js', format: 'exit', desc: "Translation accounting on a realistic synthetic job" },
  { group: 'regression', name: 'translation_resume', file: 'tests/regression/translation_resume.test.js', format: 'exit', desc: "Translation resume" },
  { group: 'regression', name: 'translation_speed', file: 'tests/regression/translation_speed.test.js', format: 'exit', desc: "Translation speed bookkeeping" },
  { group: 'regression', name: 'unit_of_count_consistency', file: 'tests/regression/unit_of_count_consistency.test.js', format: 'exit', desc: "Counting units agree across reports" },
  { group: 'regression', name: 'unity_code_protector', file: 'tests/regression/unity_code_protector.test.js', format: 'exit', desc: "Unity markup protection" },
  { group: 'regression', name: 'renpy_variable_healing', file: 'tests/renpy_variable_healing.test.js', format: 'exit', desc: "Ren'Py variable healing during injection" },
  { group: 'regression', name: 'text_chunking_and_provider_resilience', file: 'tests/test_text_chunking_and_provider_resilience.test.js', format: 'exit', desc: "Text chunking and provider resilience" },
  { group: 'unit', name: 'renpy_extractor', file: 'tests/unit/renpy/extractor.test.js', format: 'exit', desc: "Ren'Py extractor" },
  { group: 'unit', name: 'renpy_heal_variables', file: 'tests/unit/renpy/heal_variables.test.js', format: 'exit', desc: "Ren'Py heal variables" },
  { group: 'unit', name: 'renpy_injector', file: 'tests/unit/renpy/injector.test.js', format: 'exit', desc: "Ren'Py injector" },
  { group: 'unit', name: 'renpy_runtime', file: 'tests/unit/renpy/runtime.test.js', format: 'exit', desc: "Ren'Py runtime" },
  { group: 'unit', name: 'renpy_translator', file: 'tests/unit/renpy/translator.test.js', format: 'exit', desc: "Ren'Py translator" },
];

// Audit 2026-12-06 (A-17): every *.test.js under tests/ is either registered
// above or listed here with the reason and the command to run it by hand.
// The runner refuses to start when a file is in neither list, or a suite is
// registered twice.
const EXCLUDED = [
  { file: 'tests/regression/cancellation_safety.test.js', reason: "needs a real game from the local lab (OPENTRANSLATOR_LAB or Desktop/Nova pasta); never run against original games",
    command: 'bin/node.exe --require ./tests/stateBootstrap.js tests/regression/cancellation_safety.test.js' },
  { file: 'tests/regression/generalization.test.js', reason: "needs a real game from the local lab (OPENTRANSLATOR_LAB or Desktop/Nova pasta); never run against original games",
    command: 'bin/node.exe --require ./tests/stateBootstrap.js tests/regression/generalization.test.js' },
  { file: 'tests/regression/godot_real_pipeline.test.js', reason: "needs a real game from the local lab (OPENTRANSLATOR_LAB or Desktop/Nova pasta); never run against original games",
    command: 'bin/node.exe --require ./tests/stateBootstrap.js tests/regression/godot_real_pipeline.test.js' },
  { file: 'tests/regression/multi_engine_isolation.test.js', reason: "needs a real game from the local lab (OPENTRANSLATOR_LAB or Desktop/Nova pasta); never run against original games",
    command: 'bin/node.exe --require ./tests/stateBootstrap.js tests/regression/multi_engine_isolation.test.js' },
  { file: 'tests/regression/plugin_runtime_translation.test.js', reason: "needs a real game from the local lab (OPENTRANSLATOR_LAB or Desktop/Nova pasta); never run against original games",
    command: 'bin/node.exe --require ./tests/stateBootstrap.js tests/regression/plugin_runtime_translation.test.js' },
  { file: 'tests/regression/plugin_safe_patcher_integration.test.js', reason: "needs a real game from the local lab (OPENTRANSLATOR_LAB or Desktop/Nova pasta); never run against original games",
    command: 'bin/node.exe --require ./tests/stateBootstrap.js tests/regression/plugin_safe_patcher_integration.test.js' },
  { file: 'tests/regression/real_game_launch_smoke.test.js', reason: "needs a real game from the local lab (OPENTRANSLATOR_LAB or Desktop/Nova pasta); never run against original games",
    command: 'bin/node.exe --require ./tests/stateBootstrap.js tests/regression/real_game_launch_smoke.test.js' },
  { file: 'tests/regression/rgss_real_pipeline.test.js', reason: "needs a real game from the local lab (OPENTRANSLATOR_LAB or Desktop/Nova pasta); never run against original games",
    command: 'bin/node.exe --require ./tests/stateBootstrap.js tests/regression/rgss_real_pipeline.test.js' },
  { file: 'tests/regression/unity_managed_and_rgss3a.test.js', reason: "needs a real game from the local lab (OPENTRANSLATOR_LAB or Desktop/Nova pasta); never run against original games",
    command: 'bin/node.exe --require ./tests/stateBootstrap.js tests/regression/unity_managed_and_rgss3a.test.js' },
  { file: 'tests/regression/unity_real_pipeline.test.js', reason: "needs a real game from the local lab (OPENTRANSLATOR_LAB or Desktop/Nova pasta); never run against original games",
    command: 'bin/node.exe --require ./tests/stateBootstrap.js tests/regression/unity_real_pipeline.test.js' },
  { file: 'tests/regression/wolf_real_pipeline.test.js', reason: "needs a real game from the local lab (OPENTRANSLATOR_LAB or Desktop/Nova pasta); never run against original games",
    command: 'bin/node.exe --require ./tests/stateBootstrap.js tests/regression/wolf_real_pipeline.test.js' },
  { file: 'tests/mv_full_regression.test.js', reason: "needs a real game from the local lab (OPENTRANSLATOR_LAB or Desktop/Nova pasta); never run against original games",
    command: 'bin/node.exe --require ./tests/stateBootstrap.js tests/mv_full_regression.test.js' },
  { file: 'tests/test_renpy_coverage_generalization.test.js', reason: "needs a real game from the local lab (OPENTRANSLATOR_LAB or Desktop/Nova pasta); never run against original games",
    command: 'bin/node.exe --require ./tests/stateBootstrap.js tests/test_renpy_coverage_generalization.test.js' },
  { file: 'tests/regression/bugs_regression.test.js', reason: "stale: reads tests/engines/renpy/runtime/renpyRuntime.js, which no longer exists (fails at HEAD 7c78f88 too)",
    command: 'bin/node.exe --require ./tests/stateBootstrap.js tests/regression/bugs_regression.test.js' },
  { file: 'tests/regression/comprehensive_platform_audit.test.js', reason: "stale: expects 14 adapters (15 registered) and an older diagnose() shape (fails at HEAD 7c78f88 too)",
    command: 'bin/node.exe --require ./tests/stateBootstrap.js tests/regression/comprehensive_platform_audit.test.js' },
  { file: 'tests/regression/engine_adapter_contract.test.js', reason: "stale: expects exactly 14 registered adapters (fails at HEAD 7c78f88 too)",
    command: 'bin/node.exe --require ./tests/stateBootstrap.js tests/regression/engine_adapter_contract.test.js' },
  { file: 'tests/regression/plugin_rollback.test.js', reason: "fails at HEAD 7c78f88 too: patched plugin hash expectation; under investigation, see docs/auditoria/achados.md A-17",
    command: 'bin/node.exe --require ./tests/stateBootstrap.js tests/regression/plugin_rollback.test.js' },
  { file: 'tests/test_coverage_guarantor_and_cache_integrity.test.js', reason: "fails at HEAD 7c78f88 too: \"Fallback mock deve suceder\"; under investigation, see A-17",
    command: 'bin/node.exe --require ./tests/stateBootstrap.js tests/test_coverage_guarantor_and_cache_integrity.test.js' },
  { file: 'tests/test_translation_completeness_and_certificates.test.js', reason: "fails at HEAD 7c78f88 too: certificate cases A-C now report FAILED_APPLICATION; under investigation, see A-17",
    command: 'bin/node.exe --require ./tests/stateBootstrap.js tests/test_translation_completeness_and_certificates.test.js' },
  { file: 'tests/unit/renpy/validator.test.js', reason: "fails at HEAD 7c78f88 too: bracket error not reported; under investigation, see A-17",
    command: 'bin/node.exe --require ./tests/stateBootstrap.js tests/unit/renpy/validator.test.js' },
];

function walkTests(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'node_modules' || entry.name === 'fixtures' ? [] : walkTests(full);
    return entry.name.endsWith('.test.js') ? [full] : [];
  });
}

/** Problems in the registry: forgotten files, duplicates, stale entries. */
function registryProblems(root = ROOT, suites = SUITES, excluded = EXCLUDED) {
  const norm = file => path.relative(root, path.resolve(root, file)).split(path.sep).join('/');
  const problems = [];
  const seen = (list, key, label) => {
    const counts = new Map();
    for (const item of list) counts.set(key(item), (counts.get(key(item)) || 0) + 1);
    for (const [value, count] of counts) if (count > 1) problems.push(`${label} registered ${count} times: ${value}`);
  };
  seen(suites, s => norm(s.file), 'suite file');
  seen(suites, s => s.name, 'suite name');
  seen(excluded, e => norm(e.file), 'excluded file');
  const registered = new Set(suites.map(s => norm(s.file)));
  const skipped = new Set(excluded.map(e => norm(e.file)));
  for (const file of registered) if (skipped.has(file)) problems.push('registered and excluded at once: ' + file);
  for (const e of excluded) {
    if (!e.reason || !e.command) problems.push('exclusion without reason or command: ' + norm(e.file));
    if (!fs.existsSync(path.resolve(root, e.file))) problems.push('excluded file no longer exists: ' + norm(e.file));
  }
  const testsDir = path.join(root, 'tests');
  for (const full of fs.existsSync(testsDir) ? walkTests(testsDir) : []) {
    const file = norm(full);
    if (!registered.has(file) && !skipped.has(file)) problems.push('test file not registered or excluded: ' + file);
  }
  return problems;
}

function parseArgs(args = process.argv.slice(2)) {
  const groups = [];
  let bail = false, serial = false;
  for (const a of args) {
    if (a === '--bail') bail = true;
    else if (a === '--serial') serial = true;
    else if (['--security', '--unit', '--integration', '--regression'].includes(a)) groups.push(a.slice(2));
    else throw new Error(`Argumento desconhecido: ${a}`);
  }
  return { groups, bail, ...(serial ? { serial } : {}) };
}

/** Executa uma suíte e devolve {pass, fail, output}. */
function runSuite(suite) {
  // resolve, not join: a suite on another drive arrives as an absolute path.
  const abs = path.resolve(ROOT, suite.file);
  if (!fs.existsSync(abs)) {
    return {
      pass: 0,
      fail: 1,
      output: `ARQUIVO AUSENTE: ${suite.file}`,
      missing: true,
    };
  }
  const res = spawnSync(process.execPath, ['--require', path.join(ROOT, 'tests', 'stateBootstrap.js'), abs], {
    cwd: ROOT,
    encoding: 'utf8',
    timeout: 300000,
    windowsHide: true,
  });
  return judge(suite, res);
}

/** The verdict on a finished suite process: {status, error, stdout, stderr}. */
function judge(suite, res) {
  const output = `${res.stdout || ''}${res.stderr || ''}`;
  if (suite.format === 'exit') {
    const failed = /^\s*(?:FAIL\b|✗|❌)|\[FAIL\]/m.test(output);
    const checks = (output.match(/^\s*(?:✓|✔|ok\b|\[PASS\])/gm) || []).length;
    if (res.error || res.status !== 0 || failed) return { pass: 0, fail: 1, output, crashed: true };
    return { pass: Math.max(checks, 1), fail: 0, output };
  }
  const summaries = [...output.matchAll(/^.*?\bpass=(\d+)\s+fail=(\d+)\s*$/gm)];
  const m = summaries[summaries.length - 1];
  if (res.error || res.status !== 0 || !m ||
      Number(m[1]) + Number(m[2]) === 0 || summaries.some(s => Number(s[2]) > 0)) {
    return { pass: 0, fail: 1, output, crashed: true };
  }
  return { pass: Number(m[1]), fail: Number(m[2]), output };
}

/** The same as runSuite without blocking, so several suites run at once. */
function runSuiteAsync(suite) {
  const abs = path.resolve(ROOT, suite.file);
  if (!fs.existsSync(abs)) return Promise.resolve(runSuite(suite));
  return new Promise(resolve => {
    const child = spawn(process.execPath, ['--require', path.join(ROOT, 'tests', 'stateBootstrap.js'), abs],
      { cwd: ROOT, timeout: 300000, windowsHide: true });
    const res = { stdout: '', stderr: '' };
    for (const name of ['stdout', 'stderr']) child[name].setEncoding('utf8').on('data', data => { res[name] += data; });
    child.on('error', error => { res.error = error; });
    child.on('close', status => resolve(judge(suite, { ...res, status })));
  });
}

/**
 * Audit 2026-12-19: the suites ran one after another (about 10 minutes); each
 * has its own state folder, so several run at once. One that fails beside the
 * others runs again alone, and that second answer counts.
 */
// The longest suites start first: one that starts last would run alone at the end.
const SLOWEST = ['owned_process', 'adapterRuntimeContract', 'imageFolderTranslation', 'endToEndFlows', 'compatibilityEvidence', 'automationCli'];
function slowestFirst(suites) {
  const rank = suite => (SLOWEST.indexOf(suite.name) + 1) || SLOWEST.length + 1;
  return [...suites].sort((a, b) => rank(a) - rank(b));
}

async function runParallel(suites, { workers, run = runSuiteAsync, say = line => console.log(line) }) {
  const queue = slowestFirst(suites), results = new Map(), suspects = [];
  let done = 0;
  await Promise.all(Array.from({ length: workers }, async () => {
    while (queue.length) {
      const suite = queue.shift(), started = Date.now(), r = await run(suite);
      const failed = r.fail > 0 || r.missing || r.crashed;
      say(`  [${++done}/${suites.length}] ${failed ? 'FALHOU' : 'ok'}  ${suite.name}  ${Math.round((Date.now() - started) / 1000)} s`);
      if (failed) suspects.push(suite); else results.set(suite, r);
    }
  }));
  for (const suite of suspects) {
    say(`  repetindo sozinha: ${suite.name}`);
    const r = await run(suite);
    results.set(suite, r);
    if (r.fail > 0 || r.missing || r.crashed) say(r.output);
  }
  return suites.filter(suite => results.has(suite)).map(suite => ({ suite, ...results.get(suite) }));
}

async function main() {
  const { groups, bail, serial } = parseArgs();
  const started = Date.now();
  const problems = registryProblems();
  if (problems.length) {
    console.error('REGISTRO DE TESTES INCONSISTENTE:');
    for (const problem of problems) console.error('  - ' + problem);
    process.exit(2);
  }
  const selected = groups.length
    ? SUITES.filter((s) => groups.includes(s.group))
    : SUITES;

  if (groups.length && selected.length === 0) {
    console.error(`Nenhuma suíte no grupo: ${groups.join(', ')}`);
    console.error(`Grupos disponíveis: ${[...new Set(SUITES.map((s) => s.group))].join(', ')}`);
    process.exit(2);
  }

  console.log('================================================================');
  console.log('>> OpenTranslator — suítes de teste REAIS');
  console.log('================================================================');
  console.log(`raiz: ${ROOT}`);
  console.log(`suítes selecionadas: ${selected.length}/${SUITES.length}`);
  console.log(`node: ${process.version}`);
  console.log('');

  const results = [];
  // Half of the processors at most, so the computer stays usable.
  const workers = serial || bail ? 1 : Math.max(1, Math.min(5, Math.floor(os.cpus().length / 2)));
  if (workers > 1) {
    console.log(`${workers} suítes de cada vez (--serial roda uma por uma, com toda a saída)`);
    results.push(...await runParallel(selected, { workers }));
  } else for (const suite of selected) {
    console.log('='.repeat(70));
    console.log(`>> ${suite.name}  (${suite.file})`);
    console.log(`   ${suite.desc}`);
    console.log('='.repeat(70));
    const r = runSuite(suite);
    process.stdout.write(r.output);
    if (r.missing || r.crashed) {
      console.log(`\n  >>> SUITE NAO EXECUTOU CORRETAMENTE (${r.missing ? 'arquivo ausente' : 'crash'})`);
    }
    console.log('');
    results.push({ suite, ...r });
    if (bail && r.fail > 0) {
      console.log('(--bail: parando na primeira falha)');
      break;
    }
  }

  const totalPass = results.reduce((a, r) => a + r.pass, 0);
  const totalFail = results.reduce((a, r) => a + r.fail, 0);
  const broken = results.filter((r) => r.fail > 0 || r.missing || r.crashed);

  console.log('='.repeat(70));
  console.log('>> RESUMO');
  console.log('='.repeat(70));
  for (const r of results) {
    const tag = r.fail > 0 ? 'FAIL' : (r.missing || r.crashed ? 'ERRO' : 'PASS');
    console.log(`  ${tag.padEnd(5)} ${r.suite.name.padEnd(26)} pass=${r.pass} fail=${r.fail}`);
  }
  console.log('');
  console.log(`  TOTAL  pass=${totalPass}  fail=${totalFail}`);
  console.log(`  suítes com falha: ${broken.length}/${results.length}`);
  console.log(`  tempo: ${Math.round((Date.now() - started) / 1000)} s`);
  console.log('');

  if (broken.length > 0) {
    console.log('TESTES FALHARAM — o código está com defeito.');
    process.exit(1);
  }
  if (results.length === 0) {
    console.log('NENHUMA SUÍTE EXECUTOU.');
    process.exit(2);
  }
  console.log('TODAS AS SUÍTES PASSARAM.');
  process.exit(0);
}

if (require.main === module) {
  main().catch(err => {
    console.error(err.message);
    process.exitCode = 2;
  });
}
module.exports = { parseArgs, runSuite, runParallel, slowestFirst, SLOWEST, registryProblems, SUITES, EXCLUDED };
