# Ficha — `src/translation/translator.js` (1546 linhas)

Legenda: **L** leitura completa; **G** grafo de `require`; **T** teste executado. IDs A-xx em [achados.md](achados.md).

- **Finalidade:** traduzir lotes de textos pelos serviços: Google (GTX e móvel), Bing, Papago, MyMemory, Yandex, LLM (OpenAI-compatível/Anthropic) e DeepL. O modo `multi` reveza Google, Bing e Papago (ver `providerRotation.js`). Depois da resposta, restaura os marcadores, normaliza e rejeita traduções reprovadas na checagem de qualidade.
- **Quem chama:** pipeline, `coverageGuarantor`, `gameService`, `rpcHandlers` (tradução avulsa), `runtimeTextManager`, CLI (G).
- **Entradas:** linhas `{id, clean, original, protectedText, tokens}`, idiomas `sl`/`tl`, serviço e glossário.
- **Saída:** `Map(id → tradução)` com metadados: `rateLimited`, `rateLimitError`, `cooldownUntil`, `pendingTranslations`, `rejectedTranslations`, `unchangedIds`, `attemptedIds`, `fallbackAttempted`.
- **Grava em disco:** nada diretamente. O retorno `onBatchTranslated` leva os pares ao cache e à memória.

| Linhas | O que o trecho faz | Como foi verificado | Problema encontrado |
|---|---|---|---|
| 1-37 | Comentário e imports (gateway, HTTP, classificador, deduplicador de log, fragmentador, cache, configuração). | L | — |
| 39-93 | Servidor local de retorno e abertura de janela para o usuário resolver CAPTCHA. | L | — |
| 96-134 | Banimento temporário por serviço, ordem de reserva, separadores e limites por serviço, troca automática e recuperação. | L | — |
| 136-143 | Protege e restaura nomes próprios. | L | — |
| 145-155 | `fixTranslation`: espaço após `.!?`, espaços de borda, `\dac`. | L | A-11. |
| 157-187 | Detecção simples de idioma pela escrita, User-Agent aleatório, `applyGlossaryPost`. | L, G | `applyGlossaryPost` sem chamador (A-18). |
| 189-204 | `limitConcurrency`: N tarefas em paralelo. | L | — |
| 206-361 | Bing: token, pedido único (texto longo cortado a cada 4500 caracteres), lote de textos distintos. | L | O corte a cada 4500 caracteres pode cair no meio de uma palavra ou de um marcador. O QA reprova o resultado se um marcador quebrar (sugestão: cortar em espaço). |
| 364-375 | `translateRotatingBatch` → `providerRotation`. | L, T `providerRotation` | — |
| 377-478 | LLM: monta o pedido para API compatível com OpenAI ou Anthropic. | L | A-12 (modelo padrão desatualizado, linha 386). |
| 480-571 | DeepL (um e lote) e lote LLM. | L | — |
| 573-594 | `translateMultiBatch`; leitura dos segmentos da resposta do Google. | L | — |
| 596-658 | `translateBatch`: chama a versão sem checagem; restaura marcadores, normaliza e rejeita traduções reprovadas, tanto no retorno quanto no que vai para o cache. | L, T `providerFalseSuccess`, `missingSentenceQuality` | — |
| 660-702 | Escolha do serviço; glossário aplicado antes do envio; textos repetidos enviados uma vez só. | L | A-18. Com glossário, a chave usada para o cache passa a ser o texto já trocado, ou o texto ainda com marcadores, e não o original. Isso polui o cache sem corromper o jogo. |
| 704-712 | Bing, LLM e DeepL. | L | — |
| 713-786 | Papago: lotes por idioma, até 2 em paralelo, separador `---`; se a contagem não bate, traduz um a um; o disjuntor marca `rateLimited`; os pendentes são listados. | L, T `providerRotation` | — |
| 787-800 | Google em cooldown: passa ao Papago, ou devolve "limitado" quando a reserva não é permitida. | L | — |
| 802-1024 | Google em lotes (`\n[|]\n`): POST para lotes grandes; 429/CAPTCHA classificados; resposta com contagem diferente, vazia ou que ecoa o original é recusada e os textos ficam pendentes. | L, T `googleAdaptiveBatch`, `providerRequestSize` | A-19 (corrigido em `providerHttp.js`). |
| 1026-1066 | Lote adaptativo: em 429 encolhe e espera (até 6 vezes seguidas e 120 s); em sucesso cresce. | L, T `googleAdaptiveBatch` | — |
| 1067-1114 | Ao parar por limite, envia o restante ao Papago e junta os resultados. | L | — |
| 1117-1207 | Google móvel (um e lote). | L | Usa `fixTranslation` (A-11). |
| 1209-1293 | Tradução de um texto: com checagem, sem checagem e com reserva. | L | — |
| 1295-1388 | Google GTX de um texto. | L | — |
| 1390-1524 | Papago, MyMemory e Yandex de um texto, com intervalo mínimo e marcação de cota esgotada. | L | Usam `fixTranslation` (A-11). |
| 1526-1546 | `clearEngineBans` e exports. | L | — |
