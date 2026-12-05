# 07 — systematic-debugging

Status: **CONCLUÍDA no defeito reproduzido de aplicação parcial**, condicionado ao resultado do gate registrado no adendo. Sem evidência de compatibilidade universal.

## Fonte e reconhecimento

Fonte: https://github.com/obra/superpowers/tree/22f0b463e7a5e579904dd6211a520321035526f7/skills/systematic-debugging. Repositório confirmado por `git ls-remote`, HEAD `22f0b463e7a5e579904dd6211a520321035526f7`. Original e referência `root-cause-tracing.md` lidos.

A skill já estava instalada em `.agents/skills/systematic-debugging`: **não foi reinstalada**. Original remoto e arquivo local têm SHA256 idêntico `51c6435d98c83c42c96ba7c35725a0b2c376cd487fb1a4e6bd0ddbe7e33ef202`. Isso confirma correspondência de conteúdo, não a data histórica da instalação. `npx --offline skills list -a codex --json` confirma project/Codex em `.audit/skill-audits/07/recognition.json`.

As referências da skill a TDD e verificação final foram atendidas pelo ciclo de teste antes/depois; as skills 12 e 45 não foram instaladas antecipadamente, respeitando a ordem explícita do proprietário.

## Fase 1 — reprodução e evidência

Aceitação: se há texto exibível pendente e `allowPartial:false`, o arquivo do jogo não pode mudar. `allowPartial:true` deve permitir aplicar somente o aprovado e preservar o restante.

Novo teste `tests/unit/partialApplicationPolicy.test.js`: arquivo JSON temporário com duas falas; adaptador genérico, cache, QA, pipeline, escrita e releitura reais. Apenas o provedor é substituído por uma função determinística que retorna uma tradução e deixa a outra pendente. Zero chamadas externas.

A primeira tentativa com japonês encontrou outra falha antes do comportamento investigado: scanner genérico devolveu zero entradas. Esse resultado não foi contado como reprodução da aplicação parcial. Foi preservado em `probe.log`; a fixture foi reduzida a duas frases inglesas para isolar a política. O descarte de CJK ficou registrado para a etapa 8.

Reprodução correta antes da alteração: **1 pass / 1 fail**, exit 1; o modo normal gravava a primeira tradução apesar de a segunda continuar pendente. O controle com autorização parcial funcionava.

## Fases 2–3 — comparação e hipótese

Rastreio inverso: arquivo modificado ← adapter.apply ← branch comum de aplicação ← QA/cobertura com pendência ← resposta parcial sem rate limit. No caminho de rate limit, o mesmo parâmetro já impedia a gravação.

Hipótese única testada: a guarda está restrita ao erro HTTP/limitação, e o caminho de resposta incompleta normal não passa por ela. Evidência: consulta `options.allowPartial` no branch de rate limit, seguida de um caminho comum sem guarda equivalente. Nenhuma mudança em concorrência, provedor ou classificação de textos foi necessária para reproduzir.

Arquivos examinados: `translationPipeline.js` nos branches de provedor, recuperação, QA, aplicação e certificado; `coverageGuarantor.js` na contagem de pendências; adaptador genérico e applyVerifier nas fronteiras de leitura/escrita. Foram comparados os dois resultados pelo mesmo arquivo de teste, alterando somente allowPartial.

## Fase 4 — correção e verificação

`src/core/translationPipeline.js`: acrescentada guarda comum depois da validação de qualidade e antes de qualquer aplicação. Sem consentimento parcial, retorna `INCOMPLETE`, quantidade pendente, `appliedCount:0` e mensagem de que nenhum arquivo foi modificado. Traduções já aprovadas continuam no cache. Não foram enfraquecidos QA, backup ou rate limit.

- Antes: `node tests/unit/partialApplicationPolicy.test.js` → **1/1**, exit 1, `red.log`.
- Depois: mesmo comando → **2/0**, exit 0, `green.log`.
- A asserção confere bytes originais no modo normal e campos traduzido/original no modo parcial. A verificação pós-apply do controle confirma zero ausentes.
- Suíte registrada em `tests/index.js`.
- `npm run verify` executado após a mudança; resultado no adendo abaixo.

Evidências locais em `.audit/skill-audits/07/`. O teste preserva temporários para inspeção e não usa jogos pessoais. O diagnóstico opcional do teste é limitado à fixture sintética; nenhum debug foi acrescentado ao produto.

## Pendências e alcance

Uma engine sem extração não foi considerada jogo sem texto. Esse segundo defeito será reproduzido na etapa 8. O bloqueio externo do Google da etapa 6 permanece sem causa interna conhecida. UI, jogos reais e compilação portátil não foram executados nesta etapa; a correção atua no pipeline comum a engines, mas a evidência de escrita vem de uma fixture JSON.

## Verificação da área afetada

O primeiro gate completo terminou com **896 pass, 1 fail em 70 suítes** (`verify.log`): a suíte `pipelineLanguageSelection` tinha dois cenários de aplicação parcial implícita. As duas chamadas agora fornecem `allowPartial:true`; as assertivas de conteúdo, quarentena de resposta inválida e quantidade pendente foram preservadas. O teste novo continua exigindo nenhum write no modo normal. `node tests/unit/pipelineLanguageSelection.test.js` passou **11/0** após essa adaptação.

Uma execução ampla intermediária foi interrompida quando a segunda fixture antiga foi identificada; não é contabilizada como aprovação. O gate final está em `verify-final.log`. Nenhuma outra alteração de produção foi necessária.

Gate final: **907 pass, 0 fail, 70 suítes**, exit 0. O procedimento desta skill está encerrado no defeito delimitado.
