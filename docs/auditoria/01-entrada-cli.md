# Fichas — pontos de entrada e CLI

Legenda da coluna "Como foi verificado": **L** = leitura completa do trecho; **G** = grafo de `require` gerado por script (quem chama quem); **T** = teste executado (nome da suíte); **D** = diff revisado após correção.

---

## `server.js` (90 linhas)

- **Finalidade:** ponto de entrada do servidor local. O launcher C# (`launcher/OpenTranslatorLauncher.cs`) e `npm start` executam este arquivo; ele prepara as pastas globais, o log, o servidor HTTP da interface e o servidor de hooks dos jogos.
- **Contém:** definição de globais (`ROOT`, `WWW_DIR`, `GL_DIR`, `DATA_DIR`, `CFG_PATH`, `LOG_PATH`, `PORT`), estado global de jogo lançado, tratadores de exceção, ligação com `shutdownCoordinator`, inicialização de `cache` (SQLite), `httpServer.tryListen` e `cheatServer.startHookServer`.
- **Quem chama / o que chama:** chamado pelo launcher e por `package.json` (`start`). Chama `src/utils/loggerManager.js`, `src/utils/logger.js`, `src/core/shutdownCoordinator.js`, `src/services/cache.js`, `src/services/httpServer.js`, `src/services/cheatServer.js` (G).
- **Entradas/saídas/efeitos:** lê `OPENT_GAME_LIB_DIR`, `OPENT_DATA_DIR`, `PORT`. Cria `DATA_DIR` se não existir. Redireciona `process.stdout/stderr` para `data/server_stdout.log`. Abre portas HTTP (8080 por padrão) e 16005 (hooks).

| Linhas | O que o trecho faz | Como foi verificado | Problema encontrado |
|---|---|---|---|
| 1-22 | Comentário de cabeçalho e imports `fs`, `path`. | L | Cabeçalho cita `src/httpServer.js` e `src/cheatServer.js`; os caminhos reais são `src/services/...` (só comentário). |
| 23-29 | Define `ROOT`, `WWW_DIR` (usa `ui/` se existir, senão `www/`), `GL_DIR`, `DATA_DIR`, cria `DATA_DIR`, define `CFG_PATH`/`LOG_PATH`. | L | — |
| 30-36 | Troca `process.stdout`/`stderr` por um stream de arquivo; erro ignorado. | L | Sugestão S-01: falha ao abrir o log é silenciosa. |
| 37-45 | Agente HTTPS com keep-alive (32 sockets); `PORT` do ambiente ou 8080; segunda criação de `DATA_DIR` (redundante). | L | Redundância inofensiva. |
| 46-55 | Estado global do jogo lançado e da ponte de trapaças, usado por `rpcHandlers.js` e `cheatServer.js`. | L, G | — |
| 56-61 | Liga o logger antes de qualquer módulo que use `global.log`. | L | — |
| 62-70 | `uncaughtException`/`unhandledRejection` só registram no log; o processo continua. | L | — |
| 71-75 | `global.shutdownAll` e sinais passam pelo `shutdownCoordinator`. | L, G | — |
| 76-89 | Inicializa cache SQLite, servidor HTTP e servidor de hooks (erro do hook só vai para o log). | L, G | — |

---

## `opentranslator.cmd` (8 linhas)

- **Finalidade:** atalho da CLI no Windows; é o comando citado no `CLAUDE.md` e na skill `traduzir-jogo`.
- **Contém:** usa `bin\node.exe` se existir, senão o `node` do PATH, e executa `src\cli\main.js` com os argumentos; devolve o código de saída.

| Linhas | O que o trecho faz | Como foi verificado | Problema encontrado |
|---|---|---|---|
| 1-8 | `@echo off`, escolha do Node, execução de `src\cli\main.js %*`, `exit /b %errorlevel%`. | L | — |

---

## `package.json` (30 linhas)

- **Finalidade:** metadados npm, scripts e dependências de execução.
- **Contém:** scripts `start`, `test`, `test:security`, `test:unit`, `test:bail`, `lint`, `audit:success`, `verify`, `package:portable`, `smoke`, `legacy:*`; dependências `better-sqlite3`, `exceljs`, `ws`.

| Linhas | O que o trecho faz | Como foi verificado | Problema encontrado |
|---|---|---|---|
| 1-5 | Nome, versão, descrição, `main: server.js`. | L | — |
| 6-21 | Scripts. Conferidos contra os arquivos: `tests/index.js`, `tools/repoLint.js`, `tools/successAudit.js`, `tools/test_coverage.js`, `tools/package_release.js` existem. | L, comando `npm run lint` | `smoke` chama `OpenTranslator.exe --smoke-test` sem `.\`; no PowerShell isso não acha o executável da pasta atual (sugestão S-02). |
| 22-29 | Dependências e `allowScripts` (só `better-sqlite3` pode rodar script de instalação). | L | — |

---

## `src/cli/main.js` (281 linhas)

- **Finalidade:** CLI `opentranslator` usada pela skill e por automação: detectar, analisar, simular, traduzir, verificar, listar backups e restaurar.
- **Contém:** tabela de opções (`options`), comandos e flags aceitas (`commands`), mapa de diagnóstico por status (`diagnosis`), `help`, `usage`, `gamePath`, `reportFor`, `waitForJob`, `translate`, `dispatch`, `print`, `main`.
- **Quem chama / o que chama:** chamado por `opentranslator.cmd`; não é importado por nenhum módulo (G). Chama `src/cli/inspection.js`, `src/core/gameService.js`, `src/core/jobSystem.js`, `src/core/backupManager.js`, `src/core/engineDetector.js`, `src/core/gameObservation.js`, `src/core/shutdownCoordinator.js`, `src/services/cache.js`, `src/translation/offlineDisabled.js`, `config/engineCompatibility.json`, `config/automationCompatibilityEvidence.json`.
- **Entradas/saídas/efeitos:** argumentos da linha de comando; imprime JSON no stdout e logs JSON no stderr; `--output` grava um arquivo novo (`flag: 'wx'`, nunca sobrescreve). Códigos de saída: 0 sucesso, 2 uso, 3 parcial/não verificado, 4 falha, 130 cancelado.

| Linhas | O que o trecho faz | Como foi verificado | Problema encontrado |
|---|---|---|---|
| 1-10 | Shebang, imports, `ROOT` = raiz do repositório. | L | — |
| 11-29 | Opções e comandos. `translate` aceita `source, target, provider, offline, strict, allow-partial, runtime-check, local-config, glossary, resume`. | L | — |
| 30-40 | `diagnosis`: estágio e o que inspecionar para cada status de falha. | L | — |
| 42-57 | `help()` gera a ajuda a partir da tabela; `usage()` marca erro de uso (código 2). | L | — |
| 59-65 | `gamePath`: `realpath` e exige diretório. | L | — |
| 67-99 | `reportFor`: carrega job e checkpoint; `outcome` = `COMPLETED_VERIFIED`/`COMPLETED_DISK_ONLY` só com `certificate.verification.verified`; `PARTIAL` com pendências ou universo desconhecido; senão `FAILED`/`UNVERIFIED`. | L | — |
| 101-105 | `waitForJob`: espera o job sair de `activeTranslationJobs` (sondagem de 100 ms). | L | — |
| 107-141 | `translate`: recusa `--strict` + `--allow-partial`; recusa jogo em execução; `--resume` só com o mesmo `--game`; recusa `--offline`/`--local-config`/`local_marian` com `OFFLINE_TRANSLATION_DISABLED`; aceita `google, gtx, multi, deepl, llm, bing, papago`; inicia o job sem fallback de provedor e devolve as sessões de backup do job. | L, G | — |
| 143-219 | `dispatch`: `compatibility`, `observe` (exige executável dentro do jogo), `detect`, `doctor`, `translate`, `report`/`verify` (recalcula SHA-256 dos arquivos registrados e recusa diretório de evidência fora do jogo), `analyze`, `dry-run`, `backups`, `rollback` (exige `--session` e `--store`; recusa jogo em execução). | L | — |
| 221-238 | `print`: JSON no stdout; com `--output`, Markdown para `.md` e JSON nos demais. | L | — |
| 240-275 | `main`: valida comando e flags com `parseArgs`, recusa `--output` existente, define `global.DATA_DIR` e `global.log`, liga SIGINT/SIGTERM ao cancelamento e define o código de saída. | L | Sugestão S-03: um job que termina `NOTHING_TO_TRANSLATE` sai com código 0 (sucesso com zero textos). O status é explícito no JSON, então não é falso sucesso; ver A-05. |
| 277-280 | Erro não tratado vira JSON `{ok:false}` com código 2 (uso) ou 4. | L | — |

---

## `src/cli/inspection.js` (75 linhas)

- **Finalidade:** inventário rápido de formatos de arquivo e verificação de processos do jogo em execução.
- **Quem chama:** `src/cli/main.js` (G).

| Linhas | O que o trecho faz | Como foi verificado | Problema encontrado |
|---|---|---|---|
| 1-9 | Imports e conjunto de extensões contadas. | L | — |
| 11-55 | `inspect`: percorre no máximo 25.000 entradas, ignora pastas ocultas, `node_modules` e saves; conta extensões, detecta pastas de idioma e candidatos de imagem; lê `locale` do `System.json` do RPG Maker (até 4 MB). Não lê textos de diálogo. | L | — |
| 57-72 | `runningProcesses`: PowerShell lista processos cujo executável está dentro da pasta do jogo (prefixo passado por variável de ambiente, sem interpolação). Fora do Windows devolve `checked:false`. | L | — |
| 74 | Exporta `inspect`, `runningProcesses`. | L | — |

---

## `src/translation/offlineDisabled.js` (24 linhas)

- **Finalidade:** resposta explícita para quem ainda pedir o provedor offline removido em 2026-12-05.
- **Quem chama:** `src/cli/main.js`, `src/core/translationPipeline.js`, `src/translation/translator.js`, `src/services/cache.js` (migração de configuração) (G).

| Linhas | O que o trecho faz | Como foi verificado | Problema encontrado |
|---|---|---|---|
| 1-10 | Constantes `CODE`, `ENGINE` (`local_marian`), `DEFAULT_ENGINE` (`google`), `MESSAGE`. | L | — |
| 12-21 | `error()`, `isOfflineEngine()`, `migrateConfig()` (troca `local_marian` salvo por `google`). | L | — |
| 23 | Exporta. | L | — |
