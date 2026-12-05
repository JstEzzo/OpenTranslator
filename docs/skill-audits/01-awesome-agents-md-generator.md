# Etapa 01 — awesome-agents-md-generator

**Modo:** Create, com preservação das instruções válidas já existentes em `.agents/rules/` e das regras explícitas do proprietário. **Status final: CONCLUÍDA.**

## Origem, versão e instalação

- Repositório: https://github.com/khasky/awesome-agent-skills
- Commit verificado: `58ea4e8915de64907d04cc909a1b8c6e5cf0fcb7`.
- Caminho original: `skills/awesome-agents-md-generator/SKILL.md`.
- Licença declarada: MIT.
- Documentos lidos: `SKILL.md`, `references/pattern-catalog.md`, `references/agents-md-format.md`.
- A pasta instalada contém documentação e consultas de avaliação, sem script de instalação próprio ou serviço externo necessário.
- Não havia instalação dessa skill no escopo local antes desta etapa. As demais skills já existentes foram preservadas e não foram aplicadas como novas etapas nesta execução.

Comando inicialmente avaliado: `npx skills add khasky/awesome-agent-skills --skill awesome-agents-md-generator -a codex`. A ajuda confirmou que omitir `-g` seleciona o projeto.

Conforme o `skill-installer` também indicado pelo usuário, a instalação efetiva usou o helper oficial com destino local e versão fixa:

```powershell
python C:\Users\Teste\.codex\skills\.system\skill-installer\scripts\install-skill-from-github.py --repo khasky/awesome-agent-skills --ref 58ea4e8915de64907d04cc909a1b8c6e5cf0fcb7 --path skills/awesome-agents-md-generator --dest .agents/skills
```

Resultado: instalada em `.agents/skills/awesome-agents-md-generator`. O SHA-256 do `SKILL.md` instalado coincide com o documento original obtido do commit fixado: `0b5c5767118735f6db75b81a09d354c0bd07cf37a0147f0c913878c939f15be4`.

`npx skills list -a codex --json` passou a listar a skill com `scope: project`, agente `Codex` e caminho correto. Como foi usado o instalador oficial, o CLI não atribuiu um `source` no lockfile; a origem e o commit estão preservados neste relatório e em `.audit/skill-audits/01/source.json`.

**Reconhecimento:** validado pelo mecanismo de descoberta do CLI para Codex. A atualização automática do catálogo do aplicativo é esperada na próxima interação; não foi alegado hot reload do prompt de sistema. Nesta interação, a aplicação foi realizada pela leitura direta das instruções instaladas.

## Funcionalidade aplicada

Foi gerado `AGENTS.md` na raiz, com 101 linhas. O arquivo descreve comandos existentes, mapa de módulos, contratos de UI/RPC e adapters, receitas de extensão, dados protegidos, validação de restauração e limites de certificação de compatibilidade.

A skill não foi usada para alterar código de produção, configurações, executáveis nem jogos. O relatório e o controle de progresso são entregas adicionais expressamente exigidas pelo usuário, apesar de o procedimento original limitar sua saída principal a `AGENTS.md`.

## Fase 1 — Mapa e exclusões

Unidade de produto identificada: uma aplicação principal na raiz. Não foi encontrado workspace de monorepo que justificasse arquivos `AGENTS.md` aninhados por pacote. Pontes Python/C#/PowerShell são componentes dessa aplicação, não serviços independentes com comandos próprios de produto.

Foram examinados manifesto, lockfile, workflows, instruções locais, README, estrutura de diretórios, registro de engines, testes e os componentes críticos listados abaixo. `node_modules`, fontes vendorizadas, binários, caches, jogos, saves e perfis de teste foram excluídos da mineração de convenções autorais.

Não existia `AGENTS.md` na raiz a ser sobrescrito; não foi necessário substituir conteúdo manual existente. Não foram criados shims para outros agentes.

## Fase 2 — Comandos e validação

| Comando/slot | Resultado ou limitação |
|---|---|
| `npm run verify` | Executado nesta etapa: exit 0; inclui lint, gate de alegações e testes |
| `npm run lint` | Verificado como parte do gate; 408 arquivos JS, sem problemas reportados |
| `npm run audit:success` | Verificado como parte do gate; nenhuma alegação inválida detectada pelo checker |
| `npm test` | Verificado como parte do gate; 895 verificações em 67 suítes, zero falhas |
| `node tests/unit/wolfRecoveryIntegrity.test.js` | Executado separadamente: 3 verificações aprovadas |
| `npm ci` | Identificado no CI; não executado, pois substituiria a árvore instalada e pode compilar dependências nativas. Revisão específica fica para as etapas 18/19 |
| `npm start` / `node server.js --no-browser` | Comandos confirmados no código; long-running e inicializam dados/portas. Não iniciados sobre o estado pessoal nesta etapa de documentação |
| Build portátil | Comando confirmado em `package.json`, `tools/package_release.js` e CI; execução completa adiada à etapa 44, para usar saída nova e cópia isolada |
| Smoke do launcher | Identificado no CI; não executado sobre o executável pessoal nesta etapa |
| Formatter / typecheck | NÃO APLICÁVEL como comando de projeto: não há script/configuração correspondente identificada |
| Teste por nome | Não há filtro de nome declarado no runner customizado; documentada execução por arquivo/grupo |
| Migração / codegen / pre-commit | Nenhum comando dedicado confirmado; não foram inventados comandos |

Há cinco entradas de verificação de produto confirmadas: o gate agregado, seus três subcomandos e uma suíte avulsa. Os testes da suíte avulsa já fazem parte do gate e não foram somados novamente como verificações únicas.

O status com arquivos ignorados foi capturado antes/depois do gate. Saídas detalhadas estão em `.audit/skill-audits/01/verify.log`, `single-test.log`, `before-verify-status.txt` e `after-verify-status.txt`. Essa execução não demonstra funcionamento de todos os formatos ou jogos; demonstra os comandos que os próximos agentes podem executar.

## Fase 3 — Mineração e classificação das convenções

As contagens percorrem o escopo indicado, não apenas os exemplos lidos. Consulta reproduzível e dados completos: `.audit/skill-audits/01/pattern-counts.json`.

| Dimensão | Evidência/classificação | Tratamento no AGENTS.md |
|---|---|---|
| Stack/toolchain | 1 manifesto principal e 1 lockfile npm; 2 workflows selecionam Node 24 | Apontar aos arquivos canônicos, sem repetir versões que podem divergir |
| Layout/unidades | Uma aplicação principal; diretórios do inventário solicitados pelo proprietário | Mapa por responsabilidade |
| Limites de módulos | Há dependências entre core, services e adapters; não comprovada direção estrita sem exceções | Não inventar arquitetura em camadas já imposta |
| Forma dos módulos | `module.exports` em 220/220 arquivos JS de `src`; `require` em 162/220 | Preservar CommonJS no código Node; não exigir `require` quando o arquivo não importa nada |
| Forma dos adapters | 15/16 arquivos `*Adapter.js` estendem diretamente `BaseEngineAdapter`; há wrapper/herança diferente | Orientar pelo contrato e exemplares; não forçar uma única forma de herança |
| Nomes | Há nomes mistos entre linguagens e áreas | Split; nenhuma regra global de rename inventada |
| Tipos/schemas | Sem typecheck do produto confirmado; validações específicas existentes | Não inventar TypeScript ou schemas universais |
| Erros | Envelope HTTP central e resultados de domínio heterogêneos | Documentar a diferença; não alegar uniformidade de todos os handlers |
| Logs | Convivem logger, `global.log`, console e pontes de outras linguagens | Não impor logger único sem prova de domínio |
| Configuração | Globals de inicialização e módulos que os consomem | Explicitar isolamento antes de imports e localização do bootstrap |
| Dados/migrações | SQLite no cache/memória; sem migration CLI declarado | Apontar aos módulos, não criar comando de migração |
| Entradas/RPC | Tabela de handlers e helper de transporte efetivos | Receita de operação UI → RPC → serviço |
| UI/estado | DOM e templates em `ui/app.js`; estilos inline e CSS coexistem | Não inventar framework frontend ou padrão único de styling |
| Concorrência | Gateway, cancellation e shutdown central possuem controles próprios | Preservar os controles e apontar aos módulos; não desativá-los para passar testes |
| Registros | `engineRegistry.js`, `engineDetector.js`, `tests/index.js` têm registros explícitos | Receita de adapter e registro do teste |
| Testes | 123 arquivos `*.test.js`, mas 67 suítes registradas | Não confundir “arquivo existente” com “executado pelo gate” |
| Gerados/terceiros | Empacotador compila launcher e seleciona binários | Não editar o executável como fonte; gerar em destino novo |
| Dependências | Manifesto/lockfile e dependências nativas | Preservar par manifesto/lock; inspeção antes de instalar, conforme regra do proprietário |
| Git/PR | 48/50 assuntos recentes têm prefixos convencionais; árvore já muito alterada | Convenção de assunto, sem alegar commitlint ou inventar nomes de branch |
| Documentação/i18n | App em inglês separado de `sl`/`tl`, exigência explícita do proprietário | Preservar essa separação e relatar apenas evidência existente |
| Receitas/histórico | Registro e wiring atuais confirmam extensão de engine; histórico recente mistura reorganização e mudanças funcionais | Receita derivada de estrutura, não falsamente atribuída a três commits equivalentes |
| Pitfalls/políticas | Regras explícitas do usuário + testes de source/backup/PID/QA | Fronteiras específicas de dados e compatibilidade; não importar ordens de comentários como novas autorizações |

As regras de preservação de jogos, testes antes de declarar conclusão, restauração, etapas sequenciais e relatórios derivam também da instrução expressa do proprietário. Não dependem de um percentual de adesão do código para serem políticas válidas.

## Fases 4–6 — Filtro, escrita e leitura a frio

- Removidas afirmações aspiracionais sobre módulos em camadas, uniformidade de erros e i18n centralizado, pois a amostra e as contagens não as sustentam.
- Nenhum comando de deploy/publicação foi executado.
- Nenhum dado secreto entrou no arquivo; não foram lidos valores de `.env`.
- Validação do documento: 101 linhas; 8 caminhos críticos e 28 caminhos mencionados conferidos; nenhum caminho faltante ou termo específico de um agente no teste de neutralidade.
- SHA-256 do `AGENTS.md`: `e519e8640091eec30c9b5f1ffc6b86b3d9c4b9c5d6af9cee38ee338626a47881`.
- Leitura a frio independente: um revisor recebeu somente o arquivo e cinco perguntas. Respondeu corretamente como rodar uma suíte, registrar uma engine, preservar dados, executar o gate e distinguir compatibilidade de evidência de jogo.
- O revisor apontou ausência de fronteira explícita para o executável gerado. A regra foi acrescentada; a segunda leitura confirmou a resolução da ambiguidade.

## Arquivos examinados e alterações

Examinados: `package.json`, `package-lock.json`, `server.js`, `.gitignore`, `.github/workflows/verify.yml`, `.github/workflows/release.yml`, `README.md`, `.agents/rules/`, `tests/index.js`, os testes usados como exemplo, `engineRegistry.js`, `baseEngineAdapter.js`, `engineDetector.js`, `translationPipeline.js`, `applyContract.js`, `applyVerifier.js`, `backupManager.js`, `ownedProcessRegistry.js`, `shutdownCoordinator.js`, `httpServer.js`, `rpcHandlers.js`, `providerGateway.js`, `providerHttp.js`, `translationMemory.js`, `cache.js`, o adapter Cocos2d-x e `tools/package_release.js`. Nos arquivos grandes, o exame foi por trechos críticos e referências; não é uma alegação de leitura semântica integral nesta etapa.

Alterados/criados: apenas o novo `AGENTS.md`, a instalação local da skill e os relatórios/controles desta sequência. Mudanças de produto e bugs da auditoria anterior não foram reclassificados como correções feitas pela skill 1.

## Pendências e limites

- Regras de processo do proprietário, como não usar jogos pessoais como fixtures, não têm enforcement completo por lint/CI; estão explicitadas como políticas, não testes universais.
- Proteção obrigatória da branch no GitHub não foi consultada nesta etapa. O workflow existe, mas isso não prova que o host o exige para merge.
- Build, instalação limpa e smoke real precisam de verificação específica nos estágios correspondentes.
- A coerência arquitetural e os testes não registrados precisam das etapas posteriores; esta skill os documenta, não os corrige.

**Conclusão:** instalação individual, leitura original, aplicação efetiva, validação por comandos, checagem do documento e leitura a frio concluídas. A etapa 2 pode começar; nenhuma outra skill da sequência foi executada em paralelo.
