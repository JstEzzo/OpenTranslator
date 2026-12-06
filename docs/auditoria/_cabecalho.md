# Auditoria do OpenTranslator

Branch `audit/full-review`, iniciada em 2026-12-05. Este arquivo é gerado por `bin/node.exe docs/auditoria/gerar-indice.js`: o cabeçalho vem de `docs/auditoria/_cabecalho.md`, o estado de cada arquivo vem de `docs/auditoria/estado.tsv`, e a lista de arquivos vem de `git ls-files`.

- **Achados:** [docs/auditoria/achados.md](docs/auditoria/achados.md), A-01 a A-21.
- **Fichas por pasta:**
  - [01 — entrada e linha de comando](docs/auditoria/01-entrada-cli.md)
  - [02 — fluxo central, backup e aplicação](docs/auditoria/02-nucleo-fluxo.md)
  - [03 — proteção de códigos, QA, cobertura e certificado](docs/auditoria/03-nucleo-qualidade.md)
  - [04 — detecção, registro, cache e provedores](docs/auditoria/04-deteccao-registro-cache.md)
  - [05 — lotes de tradução](docs/auditoria/05-traducao-lotes.md)
  - [06 — tradutor](docs/auditoria/06-tradutor.md)
  - [07 — serviços HTTP](docs/auditoria/07-servicos.md)
- **Testes executados:** [docs/auditoria/testes.md](docs/auditoria/testes.md)

## Como o programa funciona

1. O `OpenTranslator.exe` (fonte em `launcher/OpenTranslatorLauncher.cs`) abre o servidor local `server.js` e a interface no navegador (`ui/`). A linha de comando `opentranslator.cmd` chama `src/cli/main.js`, que usa os mesmos serviços sem interface.
2. A interface chama operações por RPC (`src/services/httpServer.js` → `rpcHandlers.js`). A tradução de um jogo vira um job em `src/core/gameService.js`. O job trava a pasta do jogo com `.opentranslator-operation.lock`.
3. O `TranslationPipeline` executa as etapas em ordem:
   1. Detecta a engine (`engineDetector`).
   2. Escolhe o adaptador (`engineRegistry`).
   3. Extrai os textos e revisa a extração.
   4. Usa primeiro o cache, a memória de tradução e o glossário.
   5. Protege os códigos do jogo com marcadores `⟦OT_…⟧` e envia o resto ao tradutor (`translator.js`, passando por `providerGateway`).
   6. Confere cada resposta (`qaEngine`, `translationQuality`).
   7. Faz backup e grava (`adapter.apply`; para Construct e GDevelop, `applyTransaction`).
   8. Relê o jogo para confirmar o que ficou gravado (`verifyApplied`).
   9. Emite um certificado. Só o status `COMPLETED` conta como sucesso.
4. Backups ficam em `<jogo>/<pasta de backup>/sessions/<id do job>/`. "Restaurar" volta os arquivos dessa sessão e confere os hashes.

## Método

- **Legenda das fichas:** **L** leitura completa do arquivo; **G** quem chama e quem é chamado, pelo grafo de `require`; **T** teste executado.
- **Arquivos não lidos linha a linha:** os de terceiros, binários e gerados são registrados por grupo.
- **Textos de jogo:** nenhum foi lido. Os testes usam fixtures sintéticas em pastas temporárias.

### Nível de evidência

| Nível | Onde se aplica |
|---|---|
| Código revisado | todas as fichas |
| Testado com amostra | A-01, A-02, A-07, A-08 e A-19: testes sintéticos novos, que falhavam antes da correção e passam depois |
| Testado com jogo real | nada nesta auditoria |

## Cobertura e ponto de retomada

- **Revisados com ficha:** 41 arquivos próprios, entre eles o núcleo inteiro do fluxo de tradução, backup, aplicação, certificado, detecção e cache.
- **Em análise:** os 7 adaptadores corrigidos e `rpcHandlers.js` (só rollback e restauração). Todos foram lidos e corrigidos onde houve defeito; a ficha linha a linha ainda falta.
- **Pendentes:** os demais arquivos próprios, testes e documentação, listados abaixo com estado `pendente`.
- **Próximo arquivo:** `src/services/rpcHandlers.js` (2492 linhas), a partir da linha 1. Ordem sugerida a seguir:
  1. `src/services/cheatServer.js`, `rpcResponse.js`
  2. os adaptadores em `src/engines/*`, cada um com sua ficha
  3. `ui/app.js`
  4. `tools/`, `launcher/`, `config/`, `.agents/`, `.github/`
  5. testes e documentação
