# Fichas — planejamento de lotes e nova tentativa de texto protegido

Legenda: **L** leitura completa; **G** grafo de `require`; **T** teste executado. IDs A-xx em [achados.md](achados.md).

---

## `src/translation/googleBatchPlanner.js` (30 linhas)

- **Finalidade:** dividir textos em lotes do Google por limite de caracteres, bytes e itens, contando o separador entre itens.
- **Quem chama:** `translator.js` (G).

| Linhas | O que o trecho faz | Como foi verificado | Problema encontrado |
|---|---|---|---|
| 1-13 | `plan`: lotes e lista de textos grandes demais para qualquer lote. | L, T `googleAdaptiveBatch` | — |
| 16-23 | `take`: quantos textos do início cabem no limite atual. | L | — |
| 25-30 | `measure`: tamanho real dos primeiros N (usado para aprender o limite após um 429); exports. | L | O separador `" [|] "` tem o mesmo tamanho (5) do separador realmente enviado, `"\n[|]\n"`, por isso a conta bate. |

---

## `src/translation/googleAdaptiveBatch.js` (79 linhas)

- **Finalidade:** tamanho de lote adaptativo do Google. Cai pela metade após um 429 e aprende 90% do pedido recusado. Cresce 1,5× a cada 4 sucessos, até o limite aprendido. Depois de 20 sucessos no limite, testa 10% a mais.
- **Quem chama:** `translator.js` (G).

| Linhas | O que o trecho faz | Como foi verificado | Problema encontrado |
|---|---|---|---|
| 1-18 | Teto (3000 caracteres / 12000 bytes / 32 itens), piso e constantes. | L | — |
| 20-36 | Estado, `reset`, `current`, `atFloor`. | L | — |
| 40-52 | `shrink`: aprende o limite e reduz; devolve `false` no piso. | L, T `googleAdaptiveBatch` | — |
| 55-74 | `success`: crescimento e sondagem. | L, T `googleAdaptiveBatch` | — |
| 78-79 | Instância compartilhada e exports. | L | — |

---

## `src/translation/papagoBatchPlan.js` (35 linhas)

- **Finalidade:** agrupar textos do Papago por idioma de origem: japonês, coreano ou `auto`. Os lotes são de até 5 textos e 1500 caracteres, e um texto por vez quando o idioma é `auto`.
- **Quem chama:** `translator.js` (G).

| Linhas | O que o trecho faz | Como foi verificado | Problema encontrado |
|---|---|---|---|
| 1-14 | `sourceFor`: retira marcadores e decide o idioma pelas letras visíveis. | L | A regex `⟦OT_[A-Z]+_\d+⟧` não retira marcadores com sublinhado no tipo (`HTML_TAG`, `RPGM_ESC`). As letras desses marcadores fazem um texto japonês virar `auto`, que vai um por pedido. Afeta só a velocidade (sugestão). |
| 16-35 | Monta os lotes. | L | — |

---

## `src/translation/protectedTextRetry.js` (39 linhas)

- **Finalidade:** quando o tradutor perde marcadores, traduzir só os pedaços de texto entre eles (até 8) e remontar com os códigos originais.
- **Quem chama:** `translator.js` (G).

| Linhas | O que o trecho faz | Como foi verificado | Problema encontrado |
|---|---|---|---|
| 1-12 | Só tenta se a proteção é reversível (restaurar dá exatamente o texto de origem). | L | — |
| 13-23 | Separa pedaços com letras, guardando os espaços de borda. | L | — |
| 24-31 | Traduz os pedaços; desiste em rejeição ou vazio; repassa o limite de taxa. | L | — |
| 32-39 | Remonta e valida com QA e com o validador de placeholders. | L | — |

---

## `src/translation/providerRotation.js` (180 linhas)

- **Finalidade:** modo `multi`, o que o usuário configurou. Um trabalhador por serviço (Google, Bing, Papago) consome uma fila comum de grupos de 30 textos distintos. Um serviço bloqueado devolve o grupo à fila e os outros seguem. Um texto que um serviço não traduziu vai para o próximo serviço que ainda não o tentou.
- **Quem chama:** `translator.js` (`translateRotatingBatch`) (G).

| Linhas | O que o trecho faz | Como foi verificado | Problema encontrado |
|---|---|---|---|
| 1-24 | Provedores padrão, chaves do disjuntor, tamanho do grupo, espera máxima de 60 min. | L | — |
| 28-43 | `groupRows`: agrupa linhas de mesma origem, para não traduzir duas vezes o mesmo texto. | L, T `providerRotation` | — |
| 56-90 | Estado da rodada; `pauseEnds` combina o bloqueio local com o disjuntor global. | L | — |
| 94-101 | `dropStuck`: tira da fila grupos que nenhum serviço disponível agora pode tentar. | L | Um serviço apenas *pausado* (ex.: Papago em cooldown de 60 s) conta como indisponível. O grupo sai como "inalterado", sem `rateLimited`, e os textos ficam pendentes com status `INCOMPLETE` em vez de `INCOMPLETE_RATE_LIMITED`. Não há falso sucesso: o certificado não fecha como `COMPLETED`. Sugestão: considerar o fim da pausa antes de descartar. |
| 104-109 | Progresso a cada 5 s no log. | L | — |
| 111-164 | Trabalhador: espera a pausa, pega um grupo, traduz, aceita só resposta diferente da origem; bloqueio devolve o grupo; falha passa ao próximo serviço; cancelamento devolve o grupo e propaga. | L, T `providerRotation` | — |
| 166-180 | Espera todos; cancelamento lança `TRANSLATION_CANCELLED`; pendentes marcam `rateLimited`. | L, T `providerRotation` | — |
