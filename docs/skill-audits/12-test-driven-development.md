# 12 — test-driven-development

Status: **CONCLUÍDA no ciclo de validação de tipos**, após o gate completo registrado abaixo. Evidência de execução local, não fornecida por relatório histórico.

## Fonte, instalação e reconhecimento

Fonte: https://github.com/obra/superpowers/tree/22f0b463e7a5e579904dd6211a520321035526f7/skills/test-driven-development. Commit `22f0b463e7a5e579904dd6211a520321035526f7`, original e `writing-good-tests.md` lidos. Instalação oficial individual: `install-skill-from-github.py --repo obra/superpowers --ref 22f0b463e7a5e579904dd6211a520321035526f7 --path skills/test-driven-development --dest .agents/skills`. SHA256 `64b03fce4aee5a97a93160cea8111f3ba13a17b7c001db4bd5836d67fd10705d`. Reconhecimento project/Codex: `.audit/skill-audits/12/recognition.json`.

## RED

Comportamento esperado definido antes da implementação: `PlaceholderIntegrityValidator.validate` rejeita valores que não sejam strings, mesmo quando não há placeholder na outra entrada. Não deve converter objetos, arrays, números ou valores ausentes em prova de integridade.

Teste novo `tests/unit/placeholderInputTypes.test.js`: seis valores inválidos em cada argumento, dois controles válidos. Usa o método público real, sem mocks, filesystem, banco, timers ou rede.

`node tests/unit/placeholderInputTypes.test.js` antes da correção: **2 pass / 12 fail**, exit 1. Falha por valid:true indevido, não por erro de importação. Evidência: `.audit/skill-audits/12/red.log`.

## GREEN

Correção mínima em `src/core/placeholderIntegrityValidator.js`: verificação dos dois tipos na entrada; retorna valid:false com código `INVALID_TEXT_TYPE` e arrays de diagnóstico vazios. Os valores não são expostos em logs ou convertidos implicitamente. O comportamento de strings vazias continua pertencendo ao contrato estrutural, não à qualidade linguística.

Mesmo teste: **14/0**, exit 0. `placeholderMultiplicity.test.js`: **6/0**, sem regressão da contagem corrigida na etapa 11. Teste registrado no runner.

## Revisão / regressão

A guarda é pequena e mantém o formato básico do retorno. A revisão depois de GREEN não justificou extrair nova abstração nem refatorar módulos não relacionados. Não foi executado código de produção antes de existir teste falhando para este comportamento.

`npm test` foi iniciado após os testes focados, sem argumentos que reduzam a seleção. Resultado completo no adendo ao terminar o processo; log `.audit/skill-audits/12/full-test.log`. O gate anterior não é apresentado como teste após esta alteração.

## Alcance e pendências

Esta etapa cumpre a exigência de ao menos uma correção orientada por testes. Não afirma que cada engine, campo ou recurso binário esteja testado. Nenhum dado de jogo ou save foi alterado; não houve dependência nova. O padrão teste-falhando → alteração mínima → teste aprovado segue para as próximas correções apropriadas.

## Adendo — suíte completa

`npm test` terminou com **945 pass, 0 fail, 74 suítes**, exit 0. Todas as falhas vistas anteriormente neste ciclo estão registradas no RED; não houve falha não relatada nesse gate final.
