# Desempenho medido — etapas 15 e 17

Mesmo comando de benchmark e Node 24.18.0, cinco fixtures independentes por execução, 80 JSON e 2.000 textos por fixture, provedor determinístico em processo, aplicação verificada em disco e restauração dos 80 hashes por execução. Perfis CPU em diretórios temporários externos, ponteiros locais nas evidências das etapas 15 e 17. Não houve solicitações a tradutores reais.

| Métrica | Antes | Depois | Variação |
|---|---:|---:|---:|
| Pipeline p50 | 4.946,60 ms | 1.893,80 ms | −61,7% |
| Pipeline p95 / máximo (n=5) | 5.568,01 ms | 1.963,98 ms | −64,7% |
| Maior atraso do timer | 5.568,21 ms | 1.964,09 ms | −64,7% |
| Restauração p50 | 447,80 ms | 424,45 ms | −5,2% |

Mudança: `translationMemory.storeMany` usa uma transação por lote recebido e preserva atomicidade do espelho em RAM; o pipeline passa suas três entradas de persistência para esse método. Antes havia INSERT/autocommit para cada texto. Nenhuma alteração de schema ou índice foi necessária.

O tempo total caiu neste ensaio local; o bloqueio de quase dois segundos ainda merece trabalho. Cinco amostras não estimam um p95 estável de produção. Diferenças pequenas, como restauração, podem ser ruído. Esses resultados não medem inicialização do aplicativo, latência real de provedores, UI ou compatibilidade de jogos. A instrumentação CPU esteve ativa em ambas as execuções.
