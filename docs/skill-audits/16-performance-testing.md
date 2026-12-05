# 16 — performance-testing

Status: **PARCIAL**. Aplicada a metodologia de carga, métricas e limiares com Node nativo ao transporte real; não foram executados k6, Lighthouse, soak prolongado ou medição de Web Vitals.

## Origem e instalação

Fonte: https://github.com/petrkindlmann/qa-skills/tree/5087a3461d49da76b1e794d9b0bfbd23f38dc75b/skills/performance-testing. SKILL.md v2.0 e referências/recipes.md lidos. Instalação individual pelo helper oficial `install-skill-from-github.py --repo petrkindlmann/qa-skills --ref 5087a3461d49da76b1e794d9b0bfbd23f38dc75b --path skills/performance-testing --dest .agents/skills`. Reconhecimento project/Codex confirmado com `npx --offline skills list -a codex --json`; evidência local em `.audit/skill-audits/16/recognition.json`. Disponível ao catálogo em turnos seguintes; instruções lidas e aplicadas explicitamente nesta execução.

## Execução e evidência

Arquivos examinados: `src/services/httpServer.js`, `src/core/translationPipeline.js`, `src/core/translationMemory.js`, benchmark da etapa 15. Teste reproduzível local: `node --require ./tests/stateBootstrap.js .audit/skill-audits/16/load.cjs` (exit 0). Servidor real em loopback, porta efêmera própria, fechamento explícito, estado temporário; nenhum endpoint de alteração, processo externo ou provedor público recebeu carga.

5.500 requisições a `/api/health`, incluindo constante 4 conexões, rampa 8/16/32, pico 64, recuperação 4 e oito janelas curtas de 250 requisições. Limiares executáveis: p95 < 500 ms, p99 < 1000 ms, zero erro; recuperação tem asserção própria. `load.log` e `results.json` preservam duração, RPS, RSS, CPU e percentis por fase. Nenhum token retornado pelo endpoint foi gravado.

| Fase | Requisições | p95 ms | p99 ms | RPS | Erros |
|---|---:|---:|---:|---:|---:|
| Constante | 500 | 2,35 | 2,83 | 3399 | 0 |
| Rampa 32 | 500 | 7,61 | 9,84 | 7755 | 0 |
| Pico 64 | 1000 | 16,52 | 19,30 | 7107 | 0 |
| Recuperação | 500 | 0,85 | 1,32 | 8949 | 0 |

As oito janelas posteriores tiveram p95 de 1,18–2,38 ms e zero falha. Gerador e servidor compartilham processo/máquina: números não equivalem a capacidade independente do backend. RSS final ~81 MB não demonstra ausência de vazamento.

## Resultado e pendências

O transporte leve responde bem isoladamente, mas isso **não refuta** o bloqueio de ~5,6 s durante tradução encontrado na etapa 15. Não houve alteração de produção nem comparação artificial antes/depois. Não se encontrou defeito funcional no caminho testado que justificasse modificar o HTTP.

Pendências: carga durante tradução/extração pesada, concorrência de tarefas, arquivos grandes, falha/recuperação sob carga, limite de saturação, soak de horas, ferramenta k6 (não instalada), Web Vitals e gate CI. Os dez mil textos em cinco execuções da etapa 15 usam provedor simulado e restauração por hashes, não constituem soak. Resolver persistência síncrona será investigado na etapa 17 antes de atribuir lentidão a rede. Integração CI cabe também à etapa 42.
