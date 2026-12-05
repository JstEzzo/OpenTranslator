# 05 — awesome-bug-fix

Status: **CONCLUÍDA no defeito de classificação da restauração**. Evidência: executada agora, com entradas sintéticas.

## Identificação, instalação e reconhecimento

- Skill original: https://github.com/khasky/awesome-agent-skills/tree/58ea4e8915de64907d04cc909a1b8c6e5cf0fcb7/skills/awesome-bug-fix
- Commit `58ea4e8915de64907d04cc909a1b8c6e5cf0fcb7`; original lido integralmente.
- Instalação individual pelo helper oficial: `install-skill-from-github.py --repo khasky/awesome-agent-skills --ref 58ea4e8915de64907d04cc909a1b8c6e5cf0fcb7 --path skills/awesome-bug-fix --dest .agents/skills`.
- Resultado: instalada localmente sem duplicar anteriores. SHA256 `f9926f49b2e6d743997eebd0fec060872a26dcee5f9e1ed26d79e4afe504fa90`.
- `npx --offline skills list -a codex --json`: descoberta project/Codex em `.audit/skill-audits/05/recognition.json`. O modo offline usa o instalador de listagem já armazenado; não simulou instalação.

## Sintoma e aceitação

GameService retornava restauração completa mesmo quando o adaptador retornava `success:true` acompanhado de `verified:false`, `isPerfectRestore:false`, `clean:false` ou `restored:false`. Aceitação: uma evidência explicitamente negativa deve alcançar o consumidor, mantendo backup e diagnóstico; restauração verificada deve continuar funcionando.

Ambiente: Windows, Node v24.18.0, Python 3.14.5 (não usado para executar o produto neste teste). Nenhum provedor, jogo ou banco pessoal envolvido.

## Investigação, hipóteses e causa

1. Normalização no serviço perde indicadores de integridade: confirmada.
2. Adaptador produz dado errado: não é necessário para reproduzir; os campos são entregues intactos ao serviço.
3. Estado velho de tarefa/cache: refutada pelo teste de serviço novo a cada caso, sem JobSystem nem banco.

O teste mínimo atravessa `GameService.rollback` → `restoreGame` com um diretório temporário e adaptador simulado. Não há inicialização da UI; a superfície testada é o contrato de retorno do serviço. A reprodução é determinística: 4 falhas em 4 casos negativos, dois controles aprovados.

Diferença em relação ao fallback funcional: o fallback de BackupManager usa `clean: restored && restoreRes.isPerfectRestore !== false`; o branch de adaptador usava literalmente `clean: true` depois de verificar somente success/ok. O efeito não depende de latência, credenciais ou ordem de execução. A resposta negativa existe, o caminho é alcançado e o consumidor recebe o resultado incorreto — as três verificações da hipótese foram satisfeitas.

**Causa raiz:** a projeção do resultado do adaptador descartava evidências negativas de integridade ao construir um retorno positivo fixo. Causa de teste: casos anteriores cobriam falha explícita e ausência de retorno, mas não o sucesso da operação acompanhado de verificação negativa.

## Correção

`src/core/gameService.js`: recusar afirmação de restauração completa quando qualquer um dos quatro indicadores conhecidos for explicitamente false. Retorna `ROLLBACK_UNCONFIRMED`, `ok:false`, `clean:false`, preservando `adapterResult`. Não restaura arquivos adicionais nem apaga backups.

Não se alterou a compatibilidade de retornos legados que não possuem esses indicadores. Essa compatibilidade continua sendo uma limitação de evidência: ausência de indicador não é verificação independente por hash.

## Testes e evidências

- Novo `tests/unit/recoveryEvidence.test.js`, registrado no runner.
- Antes: **2 pass, 4 fail**, exit 1; `.audit/skill-audits/05/red.log`.
- Depois: **6 pass, 0 fail**, exit 0; `green.log`.
- Regressão: `node tests/unit/backgroundJobLifecycle.test.js` → **9/0**; `node tests/unit/engineAndRollback.test.js` → **15/0**.
- `npm run lint` → exit 0; `lint.log`.
- A alteração foi feita uma vez após a causa ser isolada; sem instrumentação de debug residual. O gate completo mais recente antes desta alteração era 899/0; não foi contado como gate após a correção. Regressão ampla volta na etapa 13.

## Pendências e prevenção da classe

Não foi exercitado rollback visual em jogo real. Os testes usam o serviço real e respostas de adaptador controladas; não certificam o conteúdo de arquivos restaurados por todos os adapters.

Por que não foi detectado: as assertivas anteriores não combinavam sucesso operacional e evidência negativa. Prevenção: testar estados contraditórios na interface que resume resultados e preservar o resultado original para diagnóstico. O retorno usa um status já existente; não introduz formato persistido nem serviço externo.
