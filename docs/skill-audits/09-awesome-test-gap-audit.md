# 09 — awesome-test-gap-audit

Status: **PARCIAL**. Escopo: superfícies autorais do repositório; **18 superfícies levantadas, 8 analisadas em profundidade**. Veredito do recorte: **FIX**, sem aprovação global de cobertura.

## Fonte, instalação e coleta

Fonte: https://github.com/khasky/awesome-agent-skills/tree/58ea4e8915de64907d04cc909a1b8c6e5cf0fcb7/skills/awesome-test-gap-audit. Commit `58ea4e8915de64907d04cc909a1b8c6e5cf0fcb7`, original lido integralmente. Instalação individual pelo helper oficial, `--path skills/awesome-test-gap-audit --dest .agents/skills`, sem reinstalar anteriores. SHA256 `3a6c117d8725360078e8df1aa054cf355c89321e487e2d8be1afe252a2511c0a`. Reconhecimento project/Codex em `.audit/skill-audits/09/recognition.json`.

Comandos de leitura: `Get-Content`, `rg -n`; inventário `python .audit/skill-audits/09/inventory.py`; snapshots `git status --porcelain --ignored` antes/depois. Nenhum teste foi executado e nenhum fonte, fixture ou snapshot de teste foi editado nesta etapa. Instalação da skill e relatórios são as escritas autorizadas; o inventário local foi gerado em `.audit`, não no produto.

## Inventário e matriz funcional

O runner possui **71 suítes registradas**. Há **127 arquivos *.test.js em tests**, dos quais **56 não estão no registro**. `npm test` usa lista explícita, sem descoberta automática. O workflow de verificação chama esse gate, não todos os arquivos do diretório. Inventário completo: `.audit/skill-audits/09/inventory.json`.

Busca direta no filesystem incluiu locais ocultos/ignorados autorais, tests/unit, integration, regression, security, testes colocados em src e testcases de recursos Ren'Py. Não se confundiram dependências, skills instaladas, jogos, dados, scratch e `.audit` com suítes do produto. Referências literais do inventário são pistas de alcance, não cobertura de execução.

| Superfície | Análise | Evidência / limite |
|---|---|---|
| Registro/matriz de engines | Profunda | contrato antigo exige 14, mas registro tem 15; teste fora do runner |
| Classificação de texto | Profunda | teste Unicode novo chama classificador e extração, não só regex |
| Pipeline/cobertura | Profunda | partialApplicationPolicy e pipelineLanguageSelection; arquivos e estados |
| Aplicação/releitura | Profunda | auditTranslationContracts verifica campo, fonte alterada e saída trocada |
| Backup/restauração | Profunda | backupSessionIntegrity verifica bytes, backup ausente/corrompido e sessão |
| Jobs/retomada | Profunda | backgroundJobLifecycle recarrega disco, mas só exercita tl na linguagem |
| Provedores | Profunda | testes simulados de erro/cooldown; não disponibilidade externa |
| UI/controles | Profunda no teste | uiControlContracts executa handlers em VM; uiWiring contém verificações de texto-fonte; não equivalem a navegador |
| Detecção | Levantada | testes identificados; equivalência dos detectores não inteiramente analisada |
| Adaptadores por formato | Levantada | existem testes de extração/aplicação; versões e recursos nativos não percorridos integralmente |
| Cache/SQLite | Levantada | suites encontradas; integridade/concorrência completa fica para etapa 17 |
| HTTP/autenticação | Levantada | suites security e shutdown identificadas; cada fronteira não analisada nesta etapa |
| RPC | Levantada | mapa handler/UI disponível; não cobre todas as respostas e parâmetros |
| Launcher | Levantada | verificações de fonte e smoke; não prova todos os ciclos de janela |
| Runtime/staging/processos | Levantada | testes de contenção e identidade; engines reais não exercitadas |
| Cheats | Levantada | protocolo global e testes de fila; ACK por sessão permanece aberto |
| Pacote/CI | Levantada | workflows e checks presentes; pacote limpo não construído |
| Mídia/OCR | Levantada | pistas de testes e templates; conteúdo exibido não comprovado |

## Lista priorizada para a etapa 10

1. **P1, lacuna suspeita — idioma de destino consistente na primeira execução e retomada.** JobSystem aceita `targetLang` e `tl`, mas pipeline escolhe `tl` ou pt. Teste próximo: `backgroundJobLifecycle.test.js`, cenário que usa somente tl; não verifica o alias targetLang nem precedência quando ambos são dados. Código: criação de `translationOptions` em `jobSystem.js` e inicialização de tl em `translationPipeline.js`. Confirmar com tarefa temporária que fornece só targetLang e observa idioma recebido pelo provedor simulado. Não alegar ausência global: ainda há testes externos/nativos não analisados.
2. **P1, lacuna confirmada no gate — contrato de todos os adaptadores não roda.** `tests/regression/engine_adapter_contract.test.js:9` diz `assert.strictEqual(adapters.length, 14, ...)`; o arquivo não está entre as 71 suítes. A etapa 3 já executou e confirmou 15 versus 14. Evitar corrigir apenas o número: conferir IDs, aliases, métodos e declarações separadamente da quantidade de perfis de família. Nível: integração in-process, com estado temporário.
3. **P2, lacuna confirmada no teste novo — default da política parcial.** `partialApplicationPolicy.test.js` prova false e true explícitos, mas não a ausência da opção. Trocar no produto `!== true` por `=== false` deixaria esses dois casos verdes, permitindo partial por default. Acrescentar caso sem opção e comparar bytes do arquivo.
4. **P2, teste fraco para segurança da escrita em rate limit.** O cenário limited em `pipelineLanguageSelection.test.js` afirma uma requisição e `INCOMPLETE_RATE_LIMITED`, mas o adapter desse cenário não escreve em disco e não há asserção de zero chamadas a apply. Um erro que chamasse apply antes de devolver o status poderia passar essas assertivas. Acrescentar arquivo real, contador de apply e comparação dos bytes.
5. **P1, evidência de UI incompleta, suspeita quanto a ausência global.** `uiWiring.test.js` procura tokens como `res.sessionId` no código. Isso não prova que o controle esteja acessível nem que o handler execute no DOM real. `uiControlContracts` melhora o alcance, mas extrai trechos em VM. Confirmar/fechar por execução de navegador nas etapas 30–33, sem declarar botões íntegros somente pelo nome presente.

## Não analisado e limites

As dez superfícies marcadas “levantada” não foram verificadas integralmente; riscos provisórios P1 para escrita, autenticação, processos e pacote, P2 para relatórios e mídia. Também não foi feita triagem semântica individual de todos os 56 arquivos fora do gate. Eles não foram ativados indiscriminadamente: alguns exigem fixtures ou ferramentas que não pertencem ao teste padrão.

Não se mediram porcentagens de linhas/branches. Isso pertence à etapa 14. As listas completas de caminhos e pistas ficam no inventário, e não são apresentadas como execução.

## Estado da árvore e passagem

Snapshots antes/depois não apresentaram diferença no estado Git resumido. Isso não significa ausência de novas escritas dentro de diretórios já ignorados: `inventory.json` e artefatos de auditoria foram criados ali explicitamente. Nenhum código/teste foi corrigido nesta etapa read-only. A lista acima é a entrada da skill 10; não é uma lista de testes já implementados.
