# Auditoria do OpenTranslator

Branch `audit/full-review`, iniciada em 2026-12-05. Este arquivo é gerado por `bin/node.exe docs/auditoria/gerar-indice.js`: o cabeçalho vem de `docs/auditoria/_cabecalho.md`, o estado de cada arquivo vem de `docs/auditoria/estado.tsv`, e a lista de arquivos vem de `git ls-files`.

- **Achados:** [docs/auditoria/achados.md](docs/auditoria/achados.md), A-01 a A-31.
- **Fichas por pasta:**
  - [01 — entrada e linha de comando](docs/auditoria/01-entrada-cli.md)
  - [02 — fluxo central, backup e aplicação](docs/auditoria/02-nucleo-fluxo.md)
  - [03 — proteção de códigos, QA, cobertura e certificado](docs/auditoria/03-nucleo-qualidade.md)
  - [04 — detecção, registro, cache e provedores](docs/auditoria/04-deteccao-registro-cache.md)
  - [05 — lotes de tradução](docs/auditoria/05-traducao-lotes.md)
  - [06 — tradutor](docs/auditoria/06-tradutor.md)
  - [07 — serviços HTTP](docs/auditoria/07-servicos.md)
  - [08 — operações RPC da interface](docs/auditoria/08-rpc.md)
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
| Testado com amostra | A-01 a A-05, A-07 a A-15, A-17 a A-22, A-24 a A-29: testes sintéticos; os novos desta etapa foram rodados também numa cópia do HEAD `7c78f88` e falham lá (contagens em achados.md) |
| Ponta a ponta (CLI e RPC) | `endToEndFlows`: cópia sintética de RPG Maker MZ, Google simulado, falhas injetadas (backup, segunda gravação), execução repetida e restauração byte a byte; `automationCli` cobre cancelamento e retomada; `txBackupRecovery` cobre processo morto entre duas gravações |
| Testado com jogo real | nada nesta auditoria |

## Cobertura e ponto de retomada

- **Revisados com ficha:** 44 arquivos próprios (mais 13 documentos e 5 testes), entre eles o núcleo do fluxo de tradução, backup, aplicação, certificado, detecção, cache, provedores e `rpcHandlers.js` ([ficha 08](docs/auditoria/08-rpc.md)).
- **Trecho corrigido:** 10 arquivos em que só o trecho do achado foi revisado (estado `trecho corrigido`).
- **Em análise:** os 7 adaptadores corrigidos na 1ª etapa; lidos e corrigidos onde houve defeito, ficha linha a linha ainda falta.
- **Pendentes:** os demais arquivos próprios, testes e documentação, listados abaixo com estado `pendente`. `tools/`, `launcher/`, `.agents/` e `.github/` não foram revisados linha a linha nesta etapa.
- **Próximo passo sugerido:**
  1. fichas dos 7 adaptadores em `src/engines/*`;
  2. `src/services/cheatServer.js` e `rpcResponse.js`;
  3. `ui/app.js`;
  4. `tools/`, `launcher/`, `config/`, `.agents/`, `.github/`;
  5. A-30 (recuperação na abertura) e A-31 (suítes legadas).
