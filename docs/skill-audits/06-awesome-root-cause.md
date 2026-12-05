# 06 — awesome-root-cause

Status: **PARCIAL**. A análise de incidente foi executada; a causa do bloqueio externo do Google permanece desconhecida. Não foi inventada uma quota ou um diagnóstico de rede.

## Proveniência e execução

Fonte: https://github.com/khasky/awesome-agent-skills/tree/58ea4e8915de64907d04cc909a1b8c6e5cf0fcb7/skills/awesome-root-cause. Commit `58ea4e8915de64907d04cc909a1b8c6e5cf0fcb7`; original lido. Instalação individual pelo helper oficial com `--repo khasky/awesome-agent-skills --ref 58ea4e8915de64907d04cc909a1b8c6e5cf0fcb7 --path skills/awesome-root-cause --dest .agents/skills`. Reconhecimento project/Codex por `npx --offline skills list -a codex --json` em `.audit/skill-audits/06/recognition.json`. SHA256 instalado: `820f09b9f58a8e6e3c0a2f4d2b0adfd80c9132523ffc3e2d5072f7150e3eea43`.

## A3 — tradução incompleta e bloqueio do provedor

**Data e responsável proposto:** 20/11/2026, manutenção do pipeline/provedores do OpenTranslator.

**Contexto / impacto:** a execução local anterior revisou 5.265 entradas. O primeiro resultado teve 50 pendências; a retomada encontrou 67. Isso não prova que novas entradas foram adicionadas: o primeiro resultado também passou por recuperação de cobertura, enquanto a retomada refez a seleção de cache. Não houve reexecução de tradução real nesta etapa.

**Linha do tempo, UTC, dos registros locais anteriores:**

| Momento | Evidência |
|---|---|
| 2026-11-20 03:30:08.916 | 59 entradas em cache e 5.206 inéditas |
| 03:33:49.924 | provedor retornou resultados para 5.206 entradas em 220,9 s |
| 03:34:12.054 | QA rejeitou 48 respostas por repetição ou marcador ausente |
| 03:34:19.927 | 5.184 traduções verificadas em disco na cópia |
| 03:37:46.400 | primeira evidência registrada de HTTP 302 / CAPTCHA nesta retomada |
| 03:37:46.415 | aplicação dessa retomada cancelada por limitação e pendências |

Fonte: `.audit/yui-20261120/run.log`, consultado agora, mas produzido na tarefa anterior. O início exato do bloqueio nos sistemas do Google e a sua duração não são conhecidos. A mitigação posterior aplicou somente cache aprovado, com backup e teste de restauração; não constitui remoção do bloqueio.

**Alvo mensurável:** separar falha de qualidade de bloqueio externo; nenhuma requisição nova enquanto cooldown estiver ativo; nenhuma afirmação de tradução completa com pendências; verificar a semântica da opção allowPartial com um provedor simulado na etapa 7.

### Fishbone — seis categorias

| Categoria | Candidato e evidência |
|---|---|
| Pessoas | Não há evidência que atribua o bloqueio a uma ação ou pessoa específica. |
| Processo | Registros históricos misturam “resultados recebidos”, “aplicados” e “cobertura”; faltam correlações por tentativa do provedor para reconstruir quota externa. |
| Tecnologia | `providerErrorClassifier` distingue CAPTCHA de QA; gateway serializa Google e consulta circuit breaker. A guarda allowPartial está no branch de rate limit. |
| Ambiente | Endereço de saída, regras externas, tráfego de outros aplicativos e quota do provedor não foram medidos. Candidatos não confirmados. |
| Método | Retries de QA acrescentam solicitações depois do lote inicial. Contagem exata de caracteres/intervalos não consta integralmente no registro selecionado. |
| Material | Entradas com marcadores ou repetição receberam respostas rejeitadas. Isso explica pendências de QA, não demonstra a causa do CAPTCHA. |

### Cadeias causais

1. Por que uma resposta não virou tradução aplicável? QA encontrou repetição ou perda de token. Por que isso deixou pendência? O pipeline remove respostas inválidas e não as conta como aprovadas. A causa externa de cada saída ruim não é conhecida; não remover o QA.
2. Por que a retomada não escreveu? Ela recebeu CAPTCHA e entrou na guarda de rate limit com allowPartial desativada. Por que houve CAPTCHA? O provedor rejeitou a chamada; o registro não contém a decisão interna do Google. A cadeia termina em causa externa desconhecida, não em “muitas palavras” como certeza.
3. Por que a primeira passagem pôde escrever apesar de pendências? A guarda de aplicação parcial está dentro do branch de rate limit. Isso é evidência estática de um tratamento distinto; a reprodução controlada será feita na etapa 7 antes de decidir uma correção.

### Contramedidas e PDCA

| Contramedida | Responsável proposto | Critério / estado |
|---|---|---|
| Preservar cooldown e classificações distintas | manutenção de provedores | testes simulados existentes aprovados nesta etapa |
| Reproduzir pendência sem rate limit com allowPartial false/true | manutenção do pipeline | etapa 7; medir quantidade de chamadas a apply e estado do arquivo |
| Correlacionar solicitações e volume sem registrar textos/segredos | manutenção de logs/provedores | avaliar nas etapas 15/25; não implementado sem medição |
| Medir recorrência externa depois de cooldown real | operador autorizado | pendente; não provocar bloqueios adicionais nesta auditoria |

**Check executado agora:** `node tests/unit/providerRateLimitSemantics.test.js` → **17/0**, exit 0; `node tests/unit/providerGatewayEnforcement.test.js` → **14/0**, exit 0. Logs em `.audit/skill-audits/06/`. Esses testes validam classificações e guardas com respostas controladas, não disponibilidade real do Google.

## Arquivos, alterações e pendências

Lidos: original da skill, sinais do log local, `providerErrorClassifier.js`, `providerGateway.js`, regiões de `globalCircuitBreaker.js` e branches de pendência/limitação do pipeline. Nenhum código do produto alterado; sem teste antes/depois de alteração inexistente. Sem acesso a jogos, configurações privadas ou rede de provedores.

Permanece aberto: origem externa do CAPTCHA, frequência do incidente fora dos registros disponíveis e observação longitudinal. A etapa não recebe CONCLUÍDA porque essas lacunas impedem fechar a causa do incidente recorrente.
