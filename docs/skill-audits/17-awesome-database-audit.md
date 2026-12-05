# 17 — awesome-database-audit

Database Audit — memória de tradução e cache global — 2026-11-20

Engine: **SQLite 3.53.2**, better-sqlite3, WAL/NORMAL. Verdict: **FIX**. Status da etapa: **PARCIAL**; não houve inspeção de conteúdo dos bancos pessoais nem ensaio de queda de processo durante commit.

## Fonte, reconhecimento e método

Original lido: https://github.com/khasky/awesome-agent-skills/tree/58ea4e8915de64907d04cc909a1b8c6e5cf0fcb7/skills/awesome-database-audit. Instalação individual: `python <skill-installer>/scripts/install-skill-from-github.py --repo khasky/awesome-agent-skills --ref 58ea4e8915de64907d04cc909a1b8c6e5cf0fcb7 --path skills/awesome-database-audit --dest .agents/skills`. `npx --offline skills list -a codex --json` reconheceu project/Codex; arquivo local `17/recognition.json`.

A skill prescreve auditoria somente leitura. A análise seguiu seus quatro eixos; a alteração abaixo foi uma fase corretiva adicional autorizada explicitamente pelo pedido do usuário para corrigir falhas reproduzidas. Nenhum banco pessoal foi aberto ou migrado. Bancos descartáveis foram criados pelos testes com `tests/stateBootstrap.js`.

Fontes: schemas e todas as consultas SQL de `src/core/translationMemory.js` e `src/services/cache.js`; pontos de chamada no pipeline; persistência JSON de `src/core/jobSystem.js` (não é SQLite); teste de abertura no empacotador/selfTest. Busca também com ignores desativados em src/tools. Dependências externas não representam novas tabelas próprias da aplicação.

## Achados por impacto

- **B/C — Alta, confiança alta, corrigido no caminho do pipeline:** `translationMemory.js:131`, três pontos do pipeline, INSERT em autocommit por texto. Perfil da etapa 15 atribuiu 9.980 de 18.070 amostras ao store; cinco lotes de 2.000 textos produziram p95/máximo de 5.568 ms. Implementado `storeMany` em transação síncrona por lote; a cópia em RAM só permanece se o lote termina. Falha SQLite deixa SQL e RAM no estado anterior e é propagada. Chamadas individuais antigas mantêm API; não foi reescrita toda a persistência.
- **C — Média, confiança alta, pendente:** `translationMemory.js:59,116,163`: abertura/leitura/store individual podem degradar silenciosamente para memória. O novo batch propaga falha, mas os demais consumidores não têm resultado explícito de persistência. Necessário contrato de status com teste de indisponibilidade; não afirmar durabilidade universal.
- **D — Média, confiança alta, pendente:** `cache.js:216–236`: migração verifica contagem acumulada por idioma, não igualdade de cada conteúdo migrado. Linhas preexistentes podem mascarar divergência. Não foram executadas migrações reais; prescrever teste com trigger em cópia e verificação por chave/valor antes de renomear JSON.
- **D — Média, confiança alta, pendente:** `cache.js:391–397`: fallback substitui JSON anterior ilegível por novo dicionário, registrando aviso de perda. Preservar bytes corrompidos antes de qualquer substituição e testar falha de cópia é necessário; não exercitado contra dados pessoais.
- **A — Baixa, confiança alta, pendente:** colunas essenciais aceitam NULL no schema de ambas as tabelas; global_cache depende do UNIQUE composto, não de chave explícita não nula. Invariantes hoje ficam nos filtros da aplicação. Contagem em fixture: zero NULL em uma entrada; contagem nos bancos existentes não medida. Qualquer migração futura deve contar/limpar violações em cópia, preservar backup e validar restauração antes de impor constraints.

## Consulta, índice e autocrítica

`database-probe.json` guarda schema, versão, `integrity_check` e EXPLAIN QUERY PLAN de bancos temporários reais. Lookup da memória usa `idx_tm_hash (source_hash=?)` e B-tree temporária para prioridade de scope. Cache global usa `idx_lang_original (lang_key=?)`; consulta exata também dispõe da chave composta.

Inicialmente, funções lower/replace nas línguas pareciam tornar a consulta inteira não indexada. EXPLAIN refutou essa conclusão: o hash ainda usa índice. Não há evidência para criar outro índice agora, nem prova de índice redundante sem estatística de uso. Seleção hierárquica continua coberta por testes de idiomas/jogos/engines. Não existe multi-tenancy de servidor; separar idiomas e scopes é requisito do produto, não autorização multiusuário.

## Correção e verificação

- `tests/unit/translationMemoryBatch.test.js`: antes, **0 pass / 5 fail** (API de lote ausente); depois, **5 pass / 0 fail**. Usa SQLite real, conexão separada para reler commit, trigger ABORT no segundo INSERT, contagem SQL e lookup após rollback, dados inválidos, fallback e isolamento de língua. Registrado no runner.
- `partialApplicationPolicy`: 4/0; `translationMemoryLanguages`: 12/0; `pipelineLanguageSelection`: 11/0; `cacheDurability`: 20/0. Lint: 420 JS, zero problema.
- Probe temporário: integrity_check ok em ambos os bancos; conteúdos e EXPLAIN registrados. Não equivale a verificar bancos pessoais.
- Benchmark idêntico da etapa 15: cinco execuções de 2.000 textos, zero texto aplicado ausente e restauração de todos os hashes. Pipeline p50 **4.946,60 → 1.893,80 ms**, p95/máximo **5.568,01 → 1.963,98 ms**. [Comparação e limites](performance-before-after.md).
- Regressão completa: `npm run verify`, **exit 0, 969 pass / 0 fail, 77 suítes**; `17/verify-final.log` e `.exit`. Primeira execução foi interrompida antes do resumo, sem ser contada como aprovação. Depois foi ajustado somente o nome de um caso e removidas duas variáveis não usadas no novo teste; execução individual repetida: 5/0.

## Não avaliado

Dados e violadores nos bancos pessoais, carga histórica, estatística real de consultas, múltiplos processos escritores, corrupção física/queda elétrica, atualização de schema com dados antigos e restauração do banco inteiro. Nenhuma alteração de schema foi feita. Permanecem perfil de I/O/realpath e bloqueio do event loop de quase dois segundos; novo batch faz cópia do mapa em RAM, cujo custo em memórias muito maiores precisa ser medido. Sem heapsnapshot ou soak, não há afirmação sobre vazamentos.
