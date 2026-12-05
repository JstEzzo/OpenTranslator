# 15 — awesome-performance-audit

Status: **PARCIAL para todo o aplicativo; perfil e benchmark do pipeline concluídos**. Veredito do workload medido: **FIX**, por bloqueio mensurável do event loop. Nenhuma otimização foi aplicada por suposição.

## Proveniência e execução

Fonte: https://github.com/khasky/awesome-agent-skills/tree/58ea4e8915de64907d04cc909a1b8c6e5cf0fcb7/skills/awesome-performance-audit. Commit `58ea4e8915de64907d04cc909a1b8c6e5cf0fcb7`, original lido. Instalação oficial individual com `--path skills/awesome-performance-audit --dest .agents/skills`; reconhecimento project/Codex em `.audit/skill-audits/15/recognition.json`. SHA256 `fa8cca654052ab008f4ae3d5eb9b31597fbf0aba1e9b78d004dcf4515ccee6bd`.

A skill original é read-only e exige medição antes de refatorar. Pré-checagem Windows por CIM: 15.689.276 KiB livres de 33.388.792 KiB visíveis; CPU 40% naquele instante. Isso é contexto de laboratório, não saturação atribuída ao OpenTranslator. Não foram executadas ferramentas Linux inexistentes nem alteradas configurações do sistema.

## Workload reproduzível

`node --require ./tests/stateBootstrap.js --cpu-prof --cpu-prof-dir PASTA_TEMP .audit/skill-audits/15/bench.cjs PASTA_TEMP`.

Cinco fixtures independentes, cada uma com 80 JSONs e 2.000 textos sintéticos únicos por execução. Detector, adaptador genérico, pipeline, QA, SQLite temporário, backup, aplicação e releitura reais. Somente o provedor de tradução é simulado em memória. Cada aplicação foi restaurada pela identidade de sessão do BackupManager e conferida por SHA256 dos 80 arquivos.

Perfis brutos e benchmark fora do repositório:

`C:\Users\Teste\AppData\Local\Temp\OpenTranslator-performance-08310d01a9a84c67bb3bf1f54a848a35`

Arquivos: `benchmark.json`, CPU profile e `profile-summary.json`. Ponteiro local em `.audit/skill-audits/15/evidence-location.json`. Comando terminou exit 0; todas as aplicações tinham 2.000 traduções verificadas, zero pendentes/ausentes; restauração por hash aprovada.

## Medições

| Operação | p50 ms | p95/p99/max ms (n=5) |
|---|---:|---:|
| Detecção | conforme benchmark.json | 8,38 |
| Extração de 2.000 entradas | 67,97 | 84,31 |
| Provedor simulado, montagem do Map | 0,58 | 0,94 |
| Pipeline completo, incluindo cache/QA/backup/apply/releitura | 4.946,60 | 5.568,01 |
| Restauração verificada | 447,80 | 497,28 |

Importação fria dos módulos centrais: 161,66 ms; **não é tempo de abrir o aplicativo**. RSS final: 166.424.576 bytes, não uma medição de pico nem prova de vazamento. CPU user/system e deltas de RSS por operação estão no JSON.

Com apenas cinco amostras, p95/p99 coincidem com o máximo da amostra; não são estimativas estáveis de uma população de usuários. O benchmark não representa latência de Google/Papago, fontes de texto binárias, disco de todos os computadores ou todos os jogos.

## Achado PERF-15-01 — persistência síncrona prende a coordenação

Impacto High; confiança High para o workload medido. O timer de controle do mesmo processo atrasou **5.568,21 ms** durante a operação do pipeline. O provedor simulado levou menos de 1 ms, isolando o custo local.

CPU profile: **18.070 amostras**, das quais **9.980** atribuídas diretamente a `TranslationMemory2.store`, `src/core/translationMemory.js:131`. O método prepara/executa INSERT síncrono para cada item, e o pipeline o chama no processamento de cada resposta. O restante inclui realpath, open, copyFile e lookup; os números não foram chamados de “tempo exclusivo de SQLite” porque amostra de CPU não separa toda espera de disco.

Rastreio: `GameService.runTranslationJob` executa o pipeline no mesmo processo de coordenação HTTP; promises por si só não movem as operações síncronas a outra thread. Assim o atraso do timer é evidência direta de indisponibilidade temporária do event loop sob esse volume, embora a interação visual não tenha sido medida.

Direção: avaliar escrita em lote/transação e custo de statements na auditoria SQLite, preservando durabilidade, separação de idioma e recuperação em falha. Depois repetir o mesmo workload com verificação de conteúdo. Não foi feita uma reescrita ou redução de verificações de segurança para obter um número menor.

## Trilhas examinadas e não medidas

- Event loop/CPU: medidos com timer e CPU profile; achado acima.
- Buffer/backpressure: fonte de extração e limites de payload lidos; não executado teste de OOM ou arquivos comerciais grandes.
- Memória: deltas/RSS coletados; heap snapshots e steady state longitudinal não coletados, portanto vazamento não avaliado.
- Confiabilidade: limites RPC, timeouts de HTTP, shutdown, cache e restauração foram lidos; a restauração no workload foi realmente conferida. Tempo de encerramento sob carga será avaliado na etapa 16.
- Resiliência: gateway/circuit breaker já têm testes de limitação; retries externos não foram estimulados. Não se mediu quota real do Google.
- Frontend/launcher: CWV, CPU de renderização, janela, abertura real de jogos e tempo total de startup não medidos. Não há parecer de desempenho visual baseado em tamanho de arquivo.

## Antes/depois e pendências

Esta etapa estabelece baseline; não houve alteração de produção, logo **não existe ganho antes/depois a declarar ainda**. A escrita em lote será considerada após testar integridade/concorrência de SQLite. Foi observado separadamente que GenericAdapter.rollback recebe options mas não as encaminha; isso é candidato de integridade, não achado de desempenho, e exige reprodução própria.

Scripts de benchmark e perfis são locais; nenhum jogo, save ou dado pessoal foi usado. Não foram iniciados serviços nem processos de jogo. Pendentes: carga HTTP, filas, arquivos maiores, heap, UI e comparação depois de uma otimização validada.
