# 04 — awesome-code-review

Status: **PARCIAL para o repositório inteiro; procedimento aplicado e uma correção verificada no fluxo de retomada**. Não representa aprovação de todas as alterações locais.

## Fonte e instalação

- Fonte original: https://github.com/khasky/awesome-agent-skills/tree/58ea4e8915de64907d04cc909a1b8c6e5cf0fcb7/skills/awesome-code-review
- Commit: `58ea4e8915de64907d04cc909a1b8c6e5cf0fcb7`; MIT.
- `SKILL.md`, `references/hazard-shapes.md` e `references/smell-baseline.md` lidos antes da revisão.
- Comando: `python C:/Users/Teste/.codex/skills/.system/skill-installer/scripts/install-skill-from-github.py --repo khasky/awesome-agent-skills --ref 58ea4e8915de64907d04cc909a1b8c6e5cf0fcb7 --path skills/awesome-code-review --dest .agents/skills`.
- Instalada uma única vez em `.agents/skills/awesome-code-review`. SHA256: `4a873b82b1270e3ddd825a5cd24b8ee466b6e037237599b560c9be09f820022f`.
- Reconhecimento: `npx skills list -a codex --json` contém nome, escopo project e agente Codex; arquivo local `.audit/skill-audits/04/recognition.json`. A skill foi aplicada explicitamente por leitura; a instalação é descoberta no próximo turno sem reinstalar as anteriores.

## Escopo fixado e aplicação

HEAD local `cfd75963da8ffec39c6a5b3fdcd3f164a27b9eee`, com grande árvore previamente modificada. Estado inicial preservado em `before-status.txt`. Não houve reset, commit global ou publicação. Diffs de JobSystem e GameService armazenados antes da correção; a história consultada identifica a reorganização `0bb6df6`, mas não estabelece autoria de cada alteração não commitada.

Recorte desta revisão: tarefa criada na UI → RPC `startTranslationJob` → GameService → persistência JobSystem → falha antes de aplicar → listagem/retomada → pipeline com opções recuperadas. Foram lidos JobSystem e testes de ciclo de vida integralmente, GameService em todos os métodos relevantes e regiões de UI, pipeline, adaptador RPG Maker e applyVerifier que recebem esses dados. Contratos de criação/retomada e aplicação/restauração foram examinados como operações pareadas.

A finalidade original desta skill é revisar um diff. O grande diff global não foi apresentado como integralmente revisado; a aplicação se concentrou no recorte de persistência/retomada, sem fan-out para outras skills ou instalação antecipada. Não houve análise de dependências externas nem novos endpoints; triagem de segurança de caminhos permanece para as etapas 20–23.

## Achado CR-04-01 — opções perdidas na retomada

**Impacto:** comportamento diferente após reiniciar uma tarefa. **Confiança:** 10/10, reproduzido.

- Contrato: o início recebe opções da tradução; retomar a mesma tarefa deve preservar decisões explícitas, especialmente consentimento para aplicação parcial e desativação de plugin de quebra de linhas.
- Linha motivadora anterior: `allowNetworkFallback: options.allowNetworkFallback !== false` encerrava o objeto `translationOptions` em `src/core/jobSystem.js`; `allowPartial` e `wrapDialogue` não eram persistidas.
- Caminho real: `GameService.resumeTranslationJob` envia `job.translationOptions` a `runTranslationJob`. O pipeline consulta `options.allowPartial` antes de aplicar quando o provedor está limitado; `RpgMakerAdapter.apply` consulta `options.wrapDialogue` e instala wrapping por padrão quando a opção está ausente.
- Correção determinística: persistir somente essas duas opções conhecidas, sem copiar funções, credenciais ou opções de ignorar backup. Aplicação parcial continua opt-in; ausência de wrapDialogue continua ausente.

Arquivos alterados: `src/core/jobSystem.js`, `tests/unit/backgroundJobLifecycle.test.js`.

## Evidências e testes

- Linha de base: `node tests/unit/backgroundJobLifecycle.test.js` → **8 pass, 0 fail**.
- Regressão nova antes da correção: **8 pass, 1 fail**, exit 1; esperado `allowPartial===true`, recebido undefined após apagar apenas a entrada em memória e recarregar a tarefa do disco.
- Depois: **9 pass, 0 fail**, exit 0; assert adicional confirma `wrapDialogue===false`, defaults seguros e persistência.
- Os testes usam diretório temporário e pipeline simulado para observar opções através da interface real de GameService; não chamam provedores e não alteram jogos.
- Logs: `.audit/skill-audits/04/baseline-jobs.log`, `red-jobs.log`, `green-jobs.log`, `verify.log`.
- Gate completo após correção: resultado no adendo abaixo, após o processo terminar.

## Sugestão a reproduzir na próxima etapa

`src/core/gameService.js`, retorno de `restoreGame` após rollback de adapter: a linha `clean: true` não considera um resultado afirmativo com `verified:false` ou `isPerfectRestore:false`. Isso é candidato de classificação incorreta de integridade; ainda não foi classificado como defeito confirmado nesta etapa. É necessário atravessar o método com tal resposta, verificar a semântica dos adapters e somente então corrigir.

## Adendo do gate completo

`npm run verify` terminou com exit 0: **899 pass, 0 fail, 68 suítes**. Não houve alteração adicional entre a regressão aprovada e esse gate.

## Não verificado

Não foram lidos todos os hunks dos mais de 400 caminhos modificados, todos os plugins, componentes nativos ou todas as engines. Revisão de segurança aprofundada, CI remoto, compilação portátil e execução visual não foram realizadas. Por isso não há veredito de aprovação global, e o status permanece PARCIAL. O achado corrigido e seus testes não são evidência de compatibilidade universal.
