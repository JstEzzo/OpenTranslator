# 13 — awesome-regression-sweep

Status: **CONCLUÍDA para o sweep local definido**, com aspectos opcionais não executados explicitamente abaixo. Veredito: **FIX para distribuição**, pelas lacunas permanentes de pacote/ambiente/CI; nenhum teste registrado falhou no estado final.

## Proveniência e método

Fonte: https://github.com/khasky/awesome-agent-skills/tree/58ea4e8915de64907d04cc909a1b8c6e5cf0fcb7/skills/awesome-regression-sweep. Commit `58ea4e8915de64907d04cc909a1b8c6e5cf0fcb7`, original e `references/live-contract-checks.md` lidos. Helper oficial individual com `--path skills/awesome-regression-sweep --dest .agents/skills`. Reconhecimento project/Codex em `.audit/skill-audits/13/recognition.json`. SHA256 `23cd257a1bed15aa3a3c0b96faf545f4dd051810065247246b95cad0397182c9`.

Escopo: working tree local, testes definidos pelo projeto, compilação do launcher para saída de auditoria. Nenhum deploy, release, alteração de jogo ou banco de usuário planejada. Leituras do manifesto, builder, runner e registro de processos definiram os comandos. As suítes foram executadas serialmente, com limite de 300 s por processo no runner. Sem monitor agendado ou processos novos mantidos ao terminar.

## Deltas de referência

Baseline antes desta continuação: etapa 3, **898/0 em 68 suítes**. Baseline intermediário etapa 7: **907/0 em 70**. Passagem inicial desta etapa: **945/0 em 74**. Após corrigir o isolamento do harness: **947/0 em 75** — **49 verificações e sete suítes a mais que a referência da etapa 3**, sem reduzir o conjunto anterior.

| Aspecto | Resultado / delta / limite |
|---|---|
| Typecheck/compile | C# compilado para `.audit/skill-audits/13/OpenTranslator.audit.exe`, exit 0; aviso CS0169 já conhecido. Não há typecheck TypeScript declarado. |
| Lint/formato | `npm run verify` executou lint em modo check e audit:success; exit 0. O número de arquivos cresceu com os testes; zero defeitos mecânicos. Não há formatter configurado. |
| Drift de artefatos gerados | SKIP: pacote/manifesto portátil novo não montado; não comparar hash de um EXE antigo com fonte atual como prova de equivalência. Etapa 44. |
| Unit suite | Todas as suítes registradas executadas no gate completo; o runner reúne grupos unit/integration/security. Total consolidado 947/0, não apresentado como contagem de casos unitários puros. |
| Integração/selftests | Incluídos os testes registrados de aplicação, backup, processos, HTTP e workers; não há certificação de ferramentas opcionais ausentes. |
| Contrato wire vivo do aplicativo pessoal | SKIP: nenhuma instância pessoal alvo foi escolhida; testes HTTP controlados do gate são evidência separada. Etapas 26–28. |
| Paridade entre implementações externas | SKIP: não foram gerados vetores contra executáveis externos de todas as engines. Round-trips das suites não são apresentados como paridade universal. |
| E2E/visual | SKIP: ferramenta de janelas falhou na tarefa anterior; não se abriu jogo nem se declarou tradução exibida. Etapas 30–33/44. |
| Build do consumidor distribuído | SKIP: sem pacote isolado construído nesta etapa; compilar launcher não comprova todas as dependências do portátil. |

Ângulos aplicados: contagem por outro caminho (runner versus arquivos), comportamento de persistência e comparação da árvore incluindo ignorados. Não se inventou flag de shuffle inexistente nem se baixou baseline para ocultar falha.

## Falha do harness descoberta e corrigida

O primeiro gate verde não garantia isolamento de dados. A comparação de `git status --porcelain --ignored` mostrou criação de WAL/SHM de SQLite e `data/owned_processes.json`. O runner iniciava cada arquivo sem definir DATA_DIR; módulos importados podiam usar o fallback normal do aplicativo. Não há hash anterior suficiente para afirmar que todo banco preexistente ficou intacto nessa passagem. Esses arquivos não foram apagados, revertidos ou sobrescritos para maquiar o resultado.

Reprodução mínima sem tocar dados reais: uma suíte de prova consultou os globais recebidos antes de importar o produto; a asserção de estado isolado falhou, exit 1. `tests/unit/runnerStateIsolation.test.js` também exige dois diretórios distintos em duas execuções.

Correção autorizada pelo pedido de reparos seguros: runner carrega `tests/stateBootstrap.js` antes de cada suíte. O bootstrap mantém ROOT no código e direciona DATA_DIR, GL_DIR, CFG_PATH e LOG_PATH para temporário único. Não carrega banco ou configuração pessoal. O teste foi registrado.

Depois: **2/0**, exit 0. Gate `npm run verify` repetido com isolamento: **947/0 em 75 suítes**, exit 0. Logs `isolation-red.log`, `isolation-green.log`, `verify-isolated.log`.

O hash de 384 arquivos de data foi capturado durante a parte final monitorada da execução isolada e após seu término: **zero diferenças nesse intervalo**. Isso não foi apresentado como captura anterior ao início de todo o processo. Artefatos: `data-before-isolated-tail.json` e `data-after-isolated.json`, mantidos privados em `.audit`.

## Compilação e sintaxe

Comando de compilação usa as mesmas referências WinForms/Drawing do builder e caminho absoluto do fonte. A tentativa inicial com argumentos relativos foi interpretada incorretamente pelo compilador e deu CS1504; falha de invocação do harness, corrigida sem modificar fonte. `compile-final.log`: exit 0, CS0169 em `btnCloseError` linha 1011. O executável principal não foi substituído.

`python .audit/skill-audits/13/python_syntax.py`: **17 arquivos de src/tools passaram AST Python**; não executa workers nem mede cobertura. O inventário anterior incluía recursos adicionais, portanto 17 e 26 não são denominadores comparáveis.

## Evidências, estado e pendências

Todos os logs/snapshots/scripts desta etapa ficam em `.audit/skill-audits/13/`; o relatório não publica conteúdo dos bancos. Mudanças desta etapa: bootstrap de testes, ajuste do runner e regressão de isolamento. O original read-only da skill não autorizaria refatoração ampla; a correção do harness foi feita pela autorização explícita do proprietário e validada antes/depois.

Os 56 testes fora do runner e o contrato antigo de 14 adapters continuam lacunas conhecidas, não falhas novas ocultadas. Um gate verde não certifica todas as versões de engines. Compilação portátil limpa, evidência visual e correspondência entre fontes atuais e pacote distribuído permanecem para as etapas previstas. Essa limitação mantém o veredito de distribuição em FIX.
