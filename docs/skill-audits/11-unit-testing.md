# 11 — unit-testing

Status: **PARCIAL**. Procedimentos unitários aplicados ao validador de placeholders; configuração de thresholds e revisão individual de todos os módulos não concluídas.

Fonte: https://github.com/petrkindlmann/qa-skills/tree/5087a3461d49da76b1e794d9b0bfbd23f38dc75b/skills/unit-testing. Commit `5087a3461d49da76b1e794d9b0bfbd23f38dc75b`, versão 2.0, MIT. Original lido integralmente e referência de test doubles consultada. Instalação oficial individual com `--path skills/unit-testing --dest .agents/skills`; descoberta project/Codex em `.audit/skill-audits/11/recognition.json`. SHA256 `6ae2bf6de212f3d2e1202f8964c56063cc22331d7b484e687a0b8c58992f9f21`.

## Aplicabilidade

O projeto usa Node/assert e um runner próprio; não possui Jest/Vitest/pytest como runner principal. As chaves de configuração e snapshots desses frameworks não foram copiadas nem foram instaladas bibliotecas adicionais apenas para satisfazer um exemplo da skill. AAA, casos independentes, testes por interface pública e prova de sensibilidade foram aplicados ao framework existente. Cobertura instrumentada será avaliada na etapa 14.

## Defeito reproduzido

`PlaceholderIntegrityValidator.validate` utilizava `transTokens.includes(tok)` para cada token original. Uma variável que aparecesse duas vezes na origem e uma na tradução era considerada íntegra. A comparação verificava presença, mas não multiplicidade.

Novo teste puro `tests/unit/placeholderMultiplicity.test.js`: seis casos, sem rede, filesystem, banco, relógio ou aleatoriedade. A chamada ao validador é real; nenhum colaborador é simulado. Casos: variável nomeada repetida, printf repetido, escape RPG Maker repetido, tokens mistos válidos, reordenação nomeada válida e texto sem placeholders.

Antes: **3 pass / 3 fail**, exit 1. Correção única: multiconjunto dos tokens traduzidos, consumindo uma ocorrência por token original. Mantidos formato do retorno, ordem permitida de placeholders nomeados e filtros existentes. Depois: **6/0**, exit 0.

Arquivos alterados: `src/core/placeholderIntegrityValidator.js`, teste novo e registro em `tests/index.js`.

## Verificação

- `node tests/unit/placeholderMultiplicity.test.js`: 6/0.
- `node .audit/skill-audits/11/baseline-proof.cjs`: carrega a fonte anterior isoladamente e executa o mesmo teste, exit 1 com as três falhas; não altera o working tree.
- Teste normal novamente: exit 0.
- `translationMemoryLanguages.test.js`: **12/0**; SQLite temporário e fallback são integrações, não classificados como testes puros.
- `auditTranslationContracts.test.js`: **9/0**; integração com arquivos temporários.
- Uma tentativa de executar `linguisticQuality.test.js` falhou por arquivo inexistente. Não foi contada como falha do produto nem aprovação de testes. Os testes reais foram localizados pelo runner e diretório.

Evidências: `.audit/skill-audits/11/` com red, green, baseline-proof, final, memory e contracts. Não foi gerada porcentagem de cobertura nem executado teste contra provedor externo. Nenhum jogo ou save foi alterado.

## Pendências

Thresholds instrumentados não existem no runner próprio; impor “80%” sem medição não seria evidência. As configurações específicas de Jest/Vitest/pytest são não aplicáveis ao setup atual. A verificação individual de parsers, cache, glossários, tarefas e todos os adapters não foi encerrada por estes seis casos. O contrato de registro legado permanece na lista de trabalho. O gate amplo ocorrerá na etapa 13.
