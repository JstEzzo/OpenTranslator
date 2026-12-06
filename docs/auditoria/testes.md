# Testes executados na auditoria

Todos os comandos rodaram na raiz do repositório com `bin/node.exe` (Windows). Nenhum teste usou jogo real nem serviço real de tradução.

## Base, sem as correções (`main` em `eeb4d0e`, cópia temporária)

`bin/node.exe tests/index.js` terminou com **código 1**: 94 suítes, 1131 casos passando e 2 suítes falhando.

| Suíte | Falha | Avaliação |
|---|---|---|
| `owned_process` | V5, V8b, X1, X2: `PROCESS_IDENTITY_CHANGED` ao encerrar processos reais criados pelo teste | Instável sob carga: já falhava antes das correções e passa quando rodada de novo. Usa processos reais do Windows. |
| `cheatServerContract` | H6: lote `/xbatch` com timeout | Instável. Passa na rodada da branch. |

## Branch `audit/full-review`, com as correções

| Comando | Resultado |
|---|---|
| `bin/node.exe tests/index.js` (1ª rodada, antes de ajustar a linha de resumo das suítes novas) | 96 suítes, 1178 passando; `adapterBackupGate` e `textReplacementSafety` marcadas como "crash" só porque não imprimiam `pass=N fail=M`, embora todos os casos tenham passado |
| `bin/node.exe tests/index.js` (final) | **código 0**: 97/97 suítes, **1204 passando, 0 falhando** |
| `npm run lint` | `LINT OK.` |
| `tests/unit/adapterBackupGate.test.js` | 18/18. Antes da correção A-01/A-02, 15 casos falhavam. |
| `tests/unit/textReplacementSafety.test.js` | 5/5. Antes da correção A-07/A-08, 3 casos falhavam. |
| `tests/unit/providerRequestSize.test.js` | 3/3. Antes da correção A-19, falhava com `0 !== 45`. |
| `tests/unit/unrealApplyHonesty.test.js` | 5/5. O stub de backup foi alinhado ao contrato real `{ success: true }`. |

## Testes fora do runner (A-17)

Rodados um a um com `bin/node.exe --require ./tests/stateBootstrap.js <arquivo>`. Formato: código de saída, arquivo, última linha `pass/fail`.

| Código | Arquivo | Resultado |
|---|---|---|
| 0 | `adapterReview.test.js` | pass=12 fail=0 |
| 0 | `applyContainmentAlias.test.js` | pass=4 fail=0 |
| 0 | `auditTranslationContracts.test.js` | pass=9 fail=0 |
| 0 | `cheatRoundTrip.test.js` | pass=5 fail=0 |
| 0 | `cocosCompiledLocalization.test.js` | pass=9 fail=0 |
| 0 | `cocosSerializedLabels.test.js` | pass=9 fail=0 |
| 0 | `executableCompatibility.test.js` | pass=14 fail=0 |
| 0 | `googleProviderFailureModes.test.js` | pass=6 fail=0 |
| 0 | `partialApplicationPolicy.test.js` | pass=4 fail=0 |
| 0 | `pixelGameProject.test.js` | pass=11 fail=0 |
| 0 | `placeholderInputTypes.test.js` | pass=14 fail=0 |
| 0 | `placeholderMultiplicity.test.js` | pass=6 fail=0 |
| 0 | `pluginLabelsAndBatching.test.js` | pass=4 fail=0 |
| 0 | `projectCleanup.test.js` | pass=3 fail=0 |
| 0 | `qaDecisionBranches.test.js` | pass=17 fail=0 |
| 0 | `recoveryEvidence.test.js` | pass=6 fail=0 |
| 0 | `registryInitialization.test.js` | pass=3 fail=0 |
| 1 | `renpyPercentEscaping.test.js` | erro `ENOENT`: depende de um jogo real num caminho absoluto do usuário (A-21) |
| 0 | `runnerStateIsolation.test.js` | pass=2 fail=0 |
| 0 | `runtimeAuditRegression.test.js` | pass=8 fail=0 |
| 0 | `runtimeCapabilityEvidence.test.js` | pass=4 fail=0 |
| 0 | `stagingAuditSafety.test.js` | pass=6 fail=0 |
| 0 | `structuredWebLocalization.test.js` | pass=7 fail=0 |
| 0 | `targetLanguageContract.test.js` | pass=2 fail=0 |
| 0 | `translationCancellation.test.js` | pass=3 fail=0 |
| 0 | `uiControlContracts.test.js` | pass=8 fail=0 |
| 0 | `unityAutoTranslatorVerify.test.js` | pass=4 fail=0 |
| 0 | `unityLocalizationEncoding.test.js` | pass=17 fail=0 |
| 0 | `unityManagedTextFlow.test.js` | pass=2 fail=0 |
| 0 | `unspacedUnicodeText.test.js` | pass=14 fail=0 |
| 0 | `wolfRecoveryIntegrity.test.js` | pass=3 fail=0 |

30 dos 31 passam. `googleProviderFailureModes` (sem rede: `https.request` é substituído no teste) ficou mais lento depois da correção A-19, porque agora os lotes POST simulados também são espaçados pelo tamanho do texto, como o gateway prevê. Passa 6/6.
