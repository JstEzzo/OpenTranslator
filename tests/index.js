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
 *   node tests/index.js --security   # só um grupo (security|unit|integration)
 *   node tests/index.js --bail       # para na primeira falha
 */

'use strict';

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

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
  { group:'unit', name:'runtimeCapabilityEvidence', file:'tests/unit/runtimeCapabilityEvidence.test.js', desc:'Mono presence is unverified, IL2CPP stays distinct, nested Unreal localization is discovered' },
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
  { group: 'unit', name: 'uiLanguage', file: 'tests/unit/uiLanguage.test.js', desc: 'English/Portuguese UI language: phrase map, prefixes, coverage of images and compatibility tabs' },
  { group: 'unit', name: 'englishStartup', file: 'tests/unit/englishStartup.test.js', desc: 'English startup preserves game translation languages and other saved preferences' },
  { group: "unit", name: "projectCleanup", file: "tests/unit/projectCleanup.test.js", desc: "Arquivamento verificado conserva dados pessoais e fonte atual" },
  { group: "unit", name: "adapterReview", file: "tests/unit/adapterReview.test.js", desc: "Electron aberto/ASAR, campos repetidos e IDs distintos de Defold/Cocos" },
  { group: "unit", name: "cheatRoundTrip", file: "tests/unit/cheatRoundTrip.test.js", desc: "Overlay real, transporte HTTP e comandos de dinheiro/HP/MP/variaveis" },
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
    name: 'providerContract',
    file: 'tests/unit/providerContract.test.js',
    desc: 'Contrato de TranslationResult e cadeia de provedores',
  },
  {
    group: 'unit',
    name: 'providerFalseSuccess',
    file: 'tests/unit/providerFalseSuccess.test.js',
    desc: 'Returns falsos fora do registry (translationProvider, fastTextPipeline)',
  },
  {
    group: 'unit',
    name: 'gatewayEnforcement',
    file: 'tests/unit/providerGatewayEnforcement.test.js',
    desc: 'Regra do gateway e política de cooldown do breaker',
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
];

function parseArgs(args = process.argv.slice(2)) {
  const groups = [];
  let bail = false;
  for (const a of args) {
    if (a === '--bail') bail = true;
    else if (['--security', '--unit', '--integration'].includes(a)) groups.push(a.slice(2));
    else throw new Error(`Argumento desconhecido: ${a}`);
  }
  return { groups, bail };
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
  const output = `${res.stdout || ''}${res.stderr || ''}`;
  const summaries = [...output.matchAll(/^.*?\bpass=(\d+)\s+fail=(\d+)\s*$/gm)];
  const m = summaries[summaries.length - 1];
  if (res.error || res.status !== 0 || !m ||
      Number(m[1]) + Number(m[2]) === 0 || summaries.some(s => Number(s[2]) > 0)) {
    return { pass: 0, fail: 1, output, crashed: true };
  }
  return { pass: Number(m[1]), fail: Number(m[2]), output };
}

function main() {
  const { groups, bail } = parseArgs();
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
  for (const suite of selected) {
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
  try { main(); } catch (err) {
    console.error(err.message);
    process.exitCode = 2;
  }
}
module.exports = { parseArgs, runSuite, SUITES };
