# 10 — awesome-test-writing

Status: **PARCIAL para toda a lista da etapa 9; quatro cenários novos implementados e verificados**. Contrato global de engines segue na etapa 11; browser real nas etapas 30–33.

## Fonte e instalação

Fonte: https://github.com/khasky/awesome-agent-skills/tree/58ea4e8915de64907d04cc909a1b8c6e5cf0fcb7/skills/awesome-test-writing. Commit `58ea4e8915de64907d04cc909a1b8c6e5cf0fcb7`, original lido. Instalação individual oficial com `--path skills/awesome-test-writing --dest .agents/skills`; reconhecimento project/Codex em `.audit/skill-audits/10/recognition.json`. SHA256 `2c1e23d8ee628b282d632e26e4ee5ae5fdebc86b41ba34463c3447ebe838bb01`.

## Interfaces e casos definidos antes dos testes

Interfaces existentes e autorizadas pelo pedido: `GameService.startTranslationJob`, retomada do mesmo job salvo, `TranslationPipeline.run`, leitura de arquivos e chamada do provedor simulado. São os caminhos já utilizados pelo aplicativo; não foi criada interface pública somente para testar. O runner/assert do repositório foi mantido, sem dependência nova.

Casos: alias targetLang na primeira execução/retomada; precedência de tl no metadado e entrada do provedor; ausência de autorização parcial; rate limit sem chamada ao escritor nem alteração de bytes.

## Dois defeitos reproduzidos e corrigidos em ciclos separados

1. `targetLanguageContract.test.js` iniciou uma tarefa com `targetLang:'fr'`, provocou falha controlada antes da aplicação, apagou apenas o registro em memória, retomou do disco e observou os idiomas entregues ao provedor. Antes: **pt, fr**. Esperado: **fr, fr**. Correção mínima no pipeline: `options.tl || options.targetLang || 'pt'`.
2. Depois de esse caso passar, acrescentou-se o cenário `tl:'fr', targetLang:'de'`. O provedor recebia fr, mas o metadado persistido dizia de. Correção mínima em JobSystem: o metadado usa a mesma precedência de tl. Não se reescreveram tarefas históricas do usuário.

Esses testes executam o serviço, JobSystem, persistência e pipeline reais. Apenas a tradução externa é substituída por erro determinístico; as assertivas conferem argumentos reais enviados a essa fronteira, estado da tarefa e bytes preservados.

## Prova de sensibilidade

| Cenário novo | Falha observada antes / mutação | Depois |
|---|---|---|
| Alias consistente | primeira chamada recebe pt em vez de fr; exit 1 | passa |
| Metadado/precedência | job.targetLang de em vez de fr; exit 1 | passa |
| Default sem consentimento | mutação isolada muda guarda para `=== false`; chama apply; exit 1 | passa sem mutação |
| Rate limit sem write | mutação isolada chama adapter.apply antes do retorno de limitação; exit 1 | passa sem mutação |

As mutações são carregadas em módulo separado, somente no processo de teste. Nenhum arquivo de produto é regravado para a prova. As assertivas antigas dos testes de aplicação permanecem; os novos casos contam zero chamadas a apply e comparam bytes.

## Comandos e resultados

- `node tests/unit/targetLanguageContract.test.js`: RED alias **0/1**, GREEN **1/0**; RED precedência **1/1**, GREEN final **2/0**, exit 0.
- `node tests/unit/partialApplicationPolicy.test.js`: **4/0**, incluindo dois novos; exit 0.
- `OT_PARTIAL_POLICY_MUTATION=default-allows-partial`: **3/1**, exit 1 no caso novo de default.
- `OT_PARTIAL_POLICY_MUTATION=early-rate-write`: **3/1**, exit 1 no caso novo de rate limit.
- Variável removida; comando normal novamente **4/0**, exit 0.
- Regressões `backgroundJobLifecycle` **9/0**, `pipelineLanguageSelection` **11/0**; lint exit 0.
- Teste de idioma registrado em `tests/index.js`. Evidências: `.audit/skill-audits/10/`, arquivos red/green, mutations, jobs/language/lint.

Novos cenários: **4 aprovados, 0 falhos, 0 erros de setup, 0 pulados** no estado final. Isso é separado do total dos testes antigos. O gate amplo mais recente foi o da etapa 7; não foi reapresentado como execução após estas mudanças. Gate amplo volta na etapa 13.

## Não coberto

O contrato antigo de engines ainda requer substituição de expectativa frágil e ativação segura; será tratado na etapa 11. Comportamentos de DOM/navegador não foram testados por esta suite in-process. Compilação, jogos reais e todos os módulos não receberam testes nesta etapa. Esses itens impedem afirmar que toda a lista da etapa 9 foi encerrada.
