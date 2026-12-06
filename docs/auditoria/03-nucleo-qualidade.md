# Fichas — proteção de códigos, QA, cobertura e certificado

Legenda: **L** leitura completa; **G** grafo de `require`; **T** teste executado. IDs A-xx em [achados.md](achados.md).

---

## `src/core/codeProtector.js` (171 linhas)

- **Finalidade:** troca códigos do jogo (variáveis, tags, escapes, placeholders) por marcadores `⟦OT_<TIPO>_<n>⟧` antes de enviar ao tradutor e devolve os originais depois.
- **Quem chama:** pipeline, `coverageGuarantor`, `runtimeTextManager`, `translator`, `protectedTextRetry` e 16 arquivos de adaptadores (G).
- **Formatos protegidos (exemplos):** genéricos — URL, caminho, `%s`/`%(nome)s`, escapes `\n \t \\`, `{nome}`/`{0}`/`${x}`/`$(x)`, tags HTML; RPG Maker — `\C[2]`, `\V[1]`, `\N<3>`, `\.`; Ren'Py — `{b}`, `{/b}`, `[nome]`, `%(x)s`; Unity — `<color=red>`, `{0:N2}`, `<sprite=1>`; Wolf — `\self[1]`, `\v[2]`, `\c[3]`, `@1`; Godot — BBCode `[b]`, `<<var>>`, `%d`; Dialogic — `[...]`, `{...}`, `\x`; Electron — `${x}`, `&amp;`, ICU `{n, plural, ...}`; Pixel Game Maker — `\X[...]`.

| Linhas | O que o trecho faz | Como foi verificado | Problema encontrado |
|---|---|---|---|
| 1-17 | Construtor: engine padrão, prefixo `⟦OT_` e sufixo `⟧`. | L | — |
| 19-69 | `getPatterns`: padrões da engine antes dos genéricos. | L | O padrão genérico `PATH` (`a/b/c`) também protege frases como "e/ou/talvez"; o trecho fica sem tradução (sugestão). |
| 71-94 | `protect`: aplica cada padrão em sequência, numerando os marcadores. Os marcadores usam `⟦⟧`, que nenhum padrão posterior casa. | L, T `tests/unit/placeholderMultiplicity.test.js` (avulso) | — |
| 96-158 | `restore`: troca marcadores pelos originais; se o tradutor removeu um marcador, tenta "curar" colchetes/chaves pela posição; senão marca `valid:false` com `missingTokens`. | L, T `placeholderInputTypes.test.js`, `placeholderMultiplicity.test.js` (avulsos) | Se o mesmo código aparece duas vezes (ex.: `\n` duas vezes) e o tradutor apaga um marcador, a presença do outro faz o teste `restored.includes(rawVal)` passar (sugestão: contar ocorrências). |
| 160-167 | `validateTokens`: delega ao QA. | L | — |
| 170 | Exporta. | L | — |

---

## `src/core/qaEngine.js` (161 linhas)

- **Finalidade:** validação estrutural de uma tradução contra o original.
- **Quem chama:** pipeline, `coverageGuarantor`, `codeProtector`, `selfTest`, `pixelGameProject`, `protectedTextRetry`, `tools/audit_pixel_project.js` (G).

| Linhas | O que o trecho faz | Como foi verificado | Problema encontrado |
|---|---|---|---|
| 1-8 | Import de `translationQuality`. | L | — |
| 9-124 | `validate`: tradução vazia; contagem de marcadores `⟦OT_…⟧`; marcadores/códigos esperados presentes; chaves balanceadas (erro) e colchetes (aviso); URLs e números (aviso); `�` (erro, salvo se já no original); tamanho 3,5× (aviso); idêntico ao original (aviso); erros de `TranslationQuality.inspect`. | L, T `tests/unit/qaDecisionBranches.test.js` (avulso) | A regex de contagem `⟦OT_[A-Z]+_\d+⟧` não casa tipos com sublinhado (`HTML_TAG`, `RPGM_ESC`…); para esses a conferência fica só no laço `expectedTokens`, que cobre o caso (sugestão). |
| 130-157 | `validateSession`: cobertura crítica (<50%) e "0 aplicados com textos disponíveis". | L | — |
| 160 | Exporta. | L | — |

---

## `src/core/translationQuality.js` (135 linhas)

- **Finalidade:** checagens linguísticas (repetições, frase perdida, quebra de linha escapada perdida, tokens de modelo) e pequenas normalizações para PT-BR.
- **Quem chama:** pipeline, `qaEngine`, `translator`, `translationMemory`, `cache`, `gameEngine`, `structuredJsonTranslation`, adaptadores Cocos/Godot/Ren'Py (G).

| Linhas | O que o trecho faz | Como foi verificado | Problema encontrado |
|---|---|---|---|
| 1-31 | Rótulos fixos ("owned" → "Em posse") e `normalize` (só para destino `pt`): "o-tudo bem" → "T-tudo bem", "huh" → "Hã"/"né", "Nn…" → "Hum". | L, T `translationRepetition` | — |
| 33-68 | Auxiliares: palavras sem marcadores, repetições, eco próximo (distância de edição), chaves de frase. | L | — |
| 71-90 | Contagem de frases CJK e detecção de frase perdida. | L | — |
| 92-133 | `inspect`: lista de problemas (`EMPTY_TRANSLATION`, `INVALID_OUTPUT_CHARACTER`, `UNKNOWN_MODEL_TOKEN`, `MODEL_CONTROL_TOKEN`, `MISSING_ESCAPED_LINE_BREAK`, `REPEATED_*`, `MISSING_SENTENCE`). | L, T `translationRepetition`, `unspacedUnicodeText.test.js` (avulso) | — |
| 134 | Exporta. | L | — |

---

## `src/core/coverageGuarantor.js` (442 linhas)

- **Finalidade:** mede a cobertura (textos com tradução válida), dispensa entradas não exibíveis (números, símbolos, caminhos, identificadores) e faz uma segunda passagem por memória, dicionário comum e, se permitido, Papago.
- **Quem chama:** pipeline, `tools/audit-rpgmaker-pending.js` (G).

| Linhas | O que o trecho faz | Como foi verificado | Problema encontrado |
|---|---|---|---|
| 1-49 | Comentário, imports e tipos exibíveis. | L | — |
| 52-56 | Construtor: dicionário comum e protetor. | L | — |
| 58-92 | `exclusionReason`/`isDisplayableContent`: motivo de dispensa ou `null`. | L | — |
| 102-209 | `auditAndRecover`, passo 1: classifica cada texto com `scriptDetector.isTranslated`; dispensados contam como cobertos; com `auditOnly` ou sem pendências, devolve o relatório. | L, T `coverageTruth` | — |
| 212-254 | Passo 2: memória de tradução e dicionário comum, aceitos só se `isTranslated`. | L | — |
| 257-366 | Passo 3: provedor de rede (padrão Papago) só se a rede é permitida e o texto não foi tentado nesta rodada; `mock` vai para um mapa separado e não conta. | L, T `providerFalseSuccess` | — |
| 370-438 | Relatório final: cobertura, deficiência crítica (>50% pendente com ≥4 textos), amostra de pendentes. | L | — |
| 441 | Exporta. | L | — |

---

## `src/core/translationCertificate.js` (625 linhas)

- **Finalidade:** decide o status final (`COMPLETED`, `PARTIAL`, `INCOMPLETE`, `INCOMPLETE_RATE_LIMITED`, `FAILED_APPLICATION`, `FAILED_QA`, `UNSUPPORTED`, `UNKNOWN`) a partir de contagens e da prova de verificação, e garante por invariantes que só `COMPLETED` é sucesso.
- **Quem chama:** pipeline (G).

| Linhas | O que o trecho faz | Como foi verificado | Problema encontrado |
|---|---|---|---|
| 1-104 | Comentário, status, status que nunca são sucesso, rótulos de parada do provedor, auxiliares. | L | — |
| 129-217 | `issue`, entradas: normaliza contagens e flags; pendência = maior entre a informada e `translatable - covered`. | L | — |
| 218-262 | Detecta métricas incoerentes (coberto > traduzível, aplicado > coberto, negativos, não finitos) → `FAILED_QA`. | L, T `certificateCoherence` | — |
| 263-363 | Árvore de decisão em ordem: incoerência, sem suporte, engine/jogo desconhecido, universo vazio, limite do provedor, QA, aplicação zerada, verificação ausente, runtime exigido, universo desconhecido, textos não extraídos, pendências, falhas, sucesso. | L, T `translationCertificate` | `PARTIAL` também nunca é sucesso; por isso o ramo "Concluído Parcialmente" do pipeline (linhas 1004-1007) é inalcançável (só log). |
| 368-396 | Rebaixa `COMPLETED` para `INCOMPLETE` se faltar qualquer evidência. | L | — |
| 402-503 | Monta o certificado (resultado do patch, métricas, flags) e verifica invariantes. | L | — |
| 511-579 | `assertInvariants`: I1 (só `COMPLETED` é sucesso), I2 (COMPLETED exige engine, jogo, universo, zero pendentes, aplicação física), I10 (resultado do patch coerente). | L | — |
| 585-624 | `isCompleted`, `fromFailure`, classe de erro e exports. | L | — |

---

## `src/core/translationAccounting.js` (239 linhas)

- **Finalidade:** contadores por estado de texto (cache, provedor, falha, pendente).
- **Quem chama:** pipeline (G). O pipeline só chama `registerCached` e `registerTranslated`; o resumo não entra no resultado devolvido.

| Linhas | O que o trecho faz | Como foi verificado | Problema encontrado |
|---|---|---|---|
| 1-30 | Estados. | L | — |
| 33-156 | Construtor e registradores. | L | — |
| 158-234 | Integridade, status de conclusão e resumo. | L | Resumo não é usado pelo produto (sugestão). |
| 237-238 | Exports. | L | — |

---

## `src/core/applyContract.js` (317 linhas)

- **Finalidade:** contrato de aplicação: lista de arquivos planejados (a partir dos textos), registro do hash do que o adaptador escreveu e recusa de escrita fora do plano; `resolveInsideRoot` garante caminho dentro do jogo, resolvendo links reais.
- **Quem chama:** `applyTransaction`, `stagingPolicy` e 9 adaptadores (G).

| Linhas | O que o trecho faz | Como foi verificado | Problema encontrado |
|---|---|---|---|
| 1-61 | Comentário e imports. | L | — |
| 81-119 | `planFilesFromTexts`: caminhos relativos, sem `..`, sem absoluto, dentro do jogo; ordenados e únicos. | L, T `applyContract` | — |
| 135-261 | `startApplyContract`: `wrote()` grava hash do conteúdo em memória; `finish()` marca `transactional` só sem escrita fora do plano e com algum hash. | L, T `applyContract` | `hashText` devolve `null` para `Buffer` (Unreal grava `Buffer`): o hash declarado fica nulo. Hoje não tem efeito porque o Unreal não usa o caminho transacional (sugestão). |
| 276-313 | `realOrNearest` e `resolveInsideRoot`: compara caminhos reais (junções/links resolvidos), recusa a própria raiz. | L, T `applyContainmentAlias.test.js` (avulso), `applyPathContainment` | — |
| 315-316 | Exports. | L | — |
