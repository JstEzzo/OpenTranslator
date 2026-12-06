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
| Testado com amostra | A-01 a A-05, A-07 a A-15, A-17 a A-22, A-24 a A-30: testes sintéticos; os novos desta etapa foram rodados também numa cópia do HEAD `7c78f88` e falham lá (contagens em achados.md) |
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
  5. A-31 (suítes legadas).

## Contagem por categoria e estado

| Categoria | Estado | Arquivos |
|---|---|---|
| binario | registrado (grupo) | 7 |
| binario-terceiro | registrado (grupo) | 51 |
| documentacao | pendente | 58 |
| documentacao | revisado | 13 |
| gerado | registrado (grupo) | 116 |
| proprio | em análise | 7 |
| proprio | pendente | 279 |
| proprio | revisado | 44 |
| proprio | trecho corrigido | 10 |
| terceiro | registrado (grupo) | 908 |
| teste | pendente | 220 |
| teste | revisado | 5 |

## Índice por caminho

Os arquivos de terceiros, binários e gerados são registrados por grupo nas fichas de pasta; não são lidos linha a linha.

### (raiz) (14)

| Arquivo | Categoria | Estado | Ficha | Nota |
|---|---|---|---|---|
| `.gitignore` | proprio | pendente |  |  |
| `AGENTS.md` | documentacao | pendente |  |  |
| `AUDITORIA_OPENTRANSLATOR.md` | documentacao | revisado |  | relatório desta auditoria |
| `CHANGELOG.md` | documentacao | pendente |  |  |
| `CLAUDE.md` | documentacao | pendente |  |  |
| `LICENSE` | proprio | pendente |  |  |
| `OpenTranslator.exe` | gerado | registrado (grupo) |  |  |
| `OpenTranslator.png` | binario | registrado (grupo) |  |  |
| `README.md` | documentacao | pendente |  |  |
| `opentranslator.cmd` | proprio | revisado | [ficha](docs/auditoria/01-entrada-cli.md) |  |
| `package-lock.json` | gerado | registrado (grupo) |  |  |
| `package.json` | proprio | revisado | [ficha](docs/auditoria/01-entrada-cli.md) |  |
| `server.js` | proprio | revisado | [ficha](docs/auditoria/01-entrada-cli.md) |  |
| `skills-lock.json` | proprio | pendente |  |  |

### .agents/skills (14)

| Arquivo | Categoria | Estado | Ficha | Nota |
|---|---|---|---|---|
| `.agents/skills/traduzir-jogo/SKILL.md` | documentacao | pendente |  |  |
| `.agents/skills/traduzir-jogo/agents/openai.yaml` | proprio | pendente |  |  |
| `.agents/skills/traduzir-jogo/references/engine-profiles.md` | documentacao | pendente |  |  |
| `.agents/skills/traduzir-jogo/references/game-observation.md` | documentacao | pendente |  |  |
| `.agents/skills/traduzir-jogo/references/learning-protocol.md` | documentacao | pendente |  |  |
| `.agents/skills/traduzir-jogo/references/runtime-verification.md` | documentacao | pendente |  |  |
| `.agents/skills/traduzir-jogo/references/translation-quality.md` | documentacao | pendente |  |  |
| `.agents/skills/traduzir-jogo/references/troubleshooting.md` | documentacao | pendente |  |  |
| `.agents/skills/traduzir-jogo/references/visual-localization.md` | documentacao | pendente |  |  |
| `.agents/skills/traduzir-jogo/scripts/compare-runtime-text.js` | proprio | pendente |  |  |
| `.agents/skills/traduzir-jogo/scripts/diagnose-untranslated-ui.js` | proprio | pendente |  |  |
| `.agents/skills/traduzir-jogo/scripts/inspect-rpgmaker-runtime.js` | proprio | pendente |  |  |
| `.agents/skills/traduzir-jogo/scripts/observe-game.js` | proprio | pendente |  |  |
| `.agents/skills/traduzir-jogo/scripts/update-compatibility.js` | proprio | pendente |  |  |

### .github/workflows (2)

| Arquivo | Categoria | Estado | Ficha | Nota |
|---|---|---|---|---|
| `.github/workflows/release.yml` | proprio | pendente |  |  |
| `.github/workflows/verify.yml` | proprio | pendente |  |  |

### config (4)

| Arquivo | Categoria | Estado | Ficha | Nota |
|---|---|---|---|---|
| `config/automationCompatibilityEvidence.json` | proprio | pendente |  |  |
| `config/engineCompatibility.json` | proprio | trecho corrigido | [ficha](docs/auditoria/achados.md) | krkr/tyrano: tradução recusada sem confirmação do genérico (A-09) |
| `config/restore_config.json` | proprio | pendente |  |  |
| `config/syntax_rules.json` | proprio | pendente |  |  |

### docs (12)

| Arquivo | Categoria | Estado | Ficha | Nota |
|---|---|---|---|---|
| `docs/CATALOGO-DO-CODIGO.md` | documentacao | pendente |  |  |
| `docs/GUIA-DETALHADO.md` | documentacao | pendente |  |  |
| `docs/INDEX.md` | documentacao | pendente |  |  |
| `docs/LOCAL_TRANSLATION.md` | documentacao | pendente |  |  |
| `docs/ORGANIZACAO-E-DISTRIBUICAO.md` | documentacao | pendente |  |  |
| `docs/PIXEL-GAME-MAKER.md` | documentacao | pendente |  |  |
| `docs/PRODUCTION_MANIFEST.md` | documentacao | pendente |  |  |
| `docs/PRODUCT_ROADMAP.md` | documentacao | pendente |  |  |
| `docs/PROJECT-STRUCTURE.md` | documentacao | pendente |  |  |
| `docs/PROJECT_STRUCTURE.md` | documentacao | pendente |  |  |
| `docs/REFERENCIA-RPC.md` | documentacao | pendente |  |  |
| `docs/RELATORIO_FINAL.md` | documentacao | pendente |  |  |

### docs/architecture (7)

| Arquivo | Categoria | Estado | Ficha | Nota |
|---|---|---|---|---|
| `docs/architecture/ARCHITECTURE.md` | documentacao | pendente |  |  |
| `docs/architecture/FONT_COMPATIBILITY.md` | documentacao | pendente |  |  |
| `docs/architecture/LAYOUT_VALIDATION.md` | documentacao | pendente |  |  |
| `docs/architecture/PATCH_SYSTEM.md` | documentacao | pendente |  |  |
| `docs/architecture/TRANSLATION_ARCHITECTURE.md` | documentacao | pendente |  |  |
| `docs/architecture/TRANSLATION_EDITOR.md` | documentacao | pendente |  |  |
| `docs/architecture/TRANSLATION_MEMORY.md` | documentacao | pendente |  |  |

### docs/audit (13)

13 arquivos (gerado), registrados em grupo.

### docs/auditoria (13)

| Arquivo | Categoria | Estado | Ficha | Nota |
|---|---|---|---|---|
| `docs/auditoria/01-entrada-cli.md` | documentacao | revisado |  | relatório desta auditoria |
| `docs/auditoria/02-nucleo-fluxo.md` | documentacao | revisado |  | relatório desta auditoria |
| `docs/auditoria/03-nucleo-qualidade.md` | documentacao | revisado |  | relatório desta auditoria |
| `docs/auditoria/04-deteccao-registro-cache.md` | documentacao | revisado |  | relatório desta auditoria |
| `docs/auditoria/05-traducao-lotes.md` | documentacao | revisado |  | relatório desta auditoria |
| `docs/auditoria/06-tradutor.md` | documentacao | revisado |  | relatório desta auditoria |
| `docs/auditoria/07-servicos.md` | documentacao | revisado |  | relatório desta auditoria |
| `docs/auditoria/08-rpc.md` | documentacao | pendente |  |  |
| `docs/auditoria/_cabecalho.md` | documentacao | revisado |  | relatório desta auditoria |
| `docs/auditoria/achados.md` | documentacao | revisado |  | relatório desta auditoria |
| `docs/auditoria/estado.tsv` | documentacao | revisado |  | relatório desta auditoria |
| `docs/auditoria/gerar-indice.js` | documentacao | revisado |  | relatório desta auditoria |
| `docs/auditoria/testes.md` | documentacao | revisado |  | relatório desta auditoria |

### docs/audits (3)

| Arquivo | Categoria | Estado | Ficha | Nota |
|---|---|---|---|---|
| `docs/audits/2026-11-02-INTEGRITY-CHECKPOINT.md` | gerado | registrado (grupo) |  |  |
| `docs/audits/AUDIT.md` | gerado | registrado (grupo) |  |  |
| `docs/audits/multi-ia-analysis.md` | gerado | registrado (grupo) |  |  |

### docs/development (3)

| Arquivo | Categoria | Estado | Ficha | Nota |
|---|---|---|---|---|
| `docs/development/PLUGIN_API.md` | documentacao | pendente |  |  |
| `docs/development/PLUGIN_SDK.md` | documentacao | pendente |  |  |
| `docs/development/RECOVERY.md` | documentacao | pendente |  |  |

### docs/engines (17)

| Arquivo | Categoria | Estado | Ficha | Nota |
|---|---|---|---|---|
| `docs/engines/COMPATIBILITY_REVIEW_2026-11-06.md` | documentacao | pendente |  |  |
| `docs/engines/ENGINE_EXPANSION_BASELINE.json` | documentacao | pendente |  |  |
| `docs/engines/ENGINE_PROVIDER_MATRIX.md` | documentacao | pendente |  |  |
| `docs/engines/ENGINE_SUPPORT_MATRIX.md` | documentacao | pendente |  |  |
| `docs/engines/GODOT_SUPPORT_MATRIX.json` | documentacao | pendente |  |  |
| `docs/engines/OPENTRANSLATOR_AUTOMATION_AUDIT.md` | documentacao | pendente |  |  |
| `docs/engines/OPENTRANSLATOR_CLI.md` | documentacao | pendente |  |  |
| `docs/engines/OPENTRANSLATOR_COVERAGE_EXCLUSIONS.md` | documentacao | pendente |  |  |
| `docs/engines/OPENTRANSLATOR_FOLLOWUP_AUDIT.md` | documentacao | pendente |  |  |
| `docs/engines/OPENTRANSLATOR_MZ_PENDING_EVIDENCE.json` | documentacao | pendente |  |  |
| `docs/engines/OPENTRANSLATOR_QUALITY_AUDIT.md` | documentacao | pendente |  |  |
| `docs/engines/OPENTRANSLATOR_RUNTIME_AUDIT.md` | documentacao | pendente |  |  |
| `docs/engines/REAL_ENGINE_COVERAGE.md` | documentacao | pendente |  |  |
| `docs/engines/RGSS_SUPPORT_MATRIX.json` | documentacao | pendente |  |  |
| `docs/engines/TRANSLATION_METHOD_MATRIX.md` | documentacao | pendente |  |  |
| `docs/engines/UNITY_SUPPORT_MATRIX.json` | documentacao | pendente |  |  |
| `docs/engines/WOLF_SUPPORT_MATRIX.json` | documentacao | pendente |  |  |

### docs/history (15)

15 arquivos (gerado), registrados em grupo.

### docs/reports (54)

54 arquivos (gerado), registrados em grupo.

### docs/runtime (4)

| Arquivo | Categoria | Estado | Ficha | Nota |
|---|---|---|---|---|
| `docs/runtime/OVERLAY_TRANSLATION.md` | documentacao | pendente |  |  |
| `docs/runtime/REAL_RUNTIME_COVERAGE.md` | documentacao | pendente |  |  |
| `docs/runtime/RUNTIME_PROVIDER_MATRIX.md` | documentacao | pendente |  |  |
| `docs/runtime/RUNTIME_TRANSLATION.md` | documentacao | pendente |  |  |

### docs/skill-audits (29)

29 arquivos (gerado), registrados em grupo.

### docs/user (2)

| Arquivo | Categoria | Estado | Ficha | Nota |
|---|---|---|---|---|
| `docs/user/TROUBLESHOOTING.md` | documentacao | pendente |  |  |
| `docs/user/USER_GUIDE.md` | documentacao | pendente |  |  |

### launcher (1)

| Arquivo | Categoria | Estado | Ficha | Nota |
|---|---|---|---|---|
| `launcher/OpenTranslatorLauncher.cs` | proprio | pendente |  |  |

### loaders (48)

48 arquivos (binario-terceiro, terceiro), registrados em grupo.

### loaders/editbin (2)

| Arquivo | Categoria | Estado | Ficha | Nota |
|---|---|---|---|---|
| `loaders/editbin/editbin.exe` | binario-terceiro | registrado (grupo) |  |  |
| `loaders/editbin/link.exe` | binario-terceiro | registrado (grupo) |  |  |

### loaders/loaderDLL (2)

| Arquivo | Categoria | Estado | Ficha | Nota |
|---|---|---|---|---|
| `loaders/loaderDLL/ver` | binario-terceiro | registrado (grupo) |  |  |
| `loaders/loaderDLL/wm` | binario-terceiro | registrado (grupo) |  |  |

### resources (11)

| Arquivo | Categoria | Estado | Ficha | Nota |
|---|---|---|---|---|
| `resources/OpenTranslator.ico` | binario | registrado (grupo) |  |  |
| `resources/OpenTranslator.png` | binario | registrado (grupo) |  |  |
| `resources/UberWolfCli.exe` | terceiro | registrado (grupo) |  |  |
| `resources/captureGameWindow.ps1` | proprio | pendente |  |  |
| `resources/rpgMakerObservationProbe.js` | proprio | pendente |  |  |
| `resources/sidecar-manifest.json` | proprio | pendente |  |  |
| `resources/stop-owned-process.ps1` | proprio | pendente |  |  |
| `resources/visual_geometry.py` | proprio | pendente |  |  |
| `resources/visual_localization.py` | proprio | pendente |  |  |
| `resources/visual_ocr.py` | proprio | pendente |  |  |
| `resources/visual_title_card.py` | proprio | pendente |  |  |

### resources/bakin (2)

| Arquivo | Categoria | Estado | Ficha | Nota |
|---|---|---|---|---|
| `resources/bakin/bakin-strings.exe` | terceiro | registrado (grupo) |  |  |
| `resources/bakin/bakin-strings.exe.config` | terceiro | registrado (grupo) |  |  |

### resources/cheats (13)

| Arquivo | Categoria | Estado | Ficha | Nota |
|---|---|---|---|---|
| `resources/cheats/rpgmaker/_footer.js` | proprio | pendente |  |  |
| `resources/cheats/rpgmaker/_header.js` | proprio | pendente |  |  |
| `resources/cheats/rpgmaker/rm.addGold.js` | proprio | pendente |  |  |
| `resources/cheats/rpgmaker/rm.giveAllItems.js` | proprio | pendente |  |  |
| `resources/cheats/rpgmaker/rm.godmode.js` | proprio | pendente |  |  |
| `resources/cheats/rpgmaker/rm.instantWin.js` | proprio | pendente |  |  |
| `resources/cheats/rpgmaker/rm.maxHpMp.js` | proprio | pendente |  |  |
| `resources/cheats/rpgmaker/rm.maxParams.js` | proprio | pendente |  |  |
| `resources/cheats/rpgmaker/rm.noEncounters.js` | proprio | pendente |  |  |
| `resources/cheats/rpgmaker/rm.oneHitKill.js` | proprio | pendente |  |  |
| `resources/cheats/rpgmaker/rm.switches.js` | proprio | pendente |  |  |
| `resources/cheats/rpgmaker/rm.variables.js` | proprio | pendente |  |  |
| `resources/cheats/rpgmaker/rm.walkThroughWalls.js` | proprio | pendente |  |  |

### resources/evb (11)

| Arquivo | Categoria | Estado | Ficha | Nota |
|---|---|---|---|---|
| `resources/evb/evb_unpack.py` | proprio | pendente |  |  |
| `resources/evb/site-packages/aplib.py` | terceiro | registrado (grupo) |  |  |
| `resources/evb/site-packages/evbunpack/__init__.py` | terceiro | registrado (grupo) |  |  |
| `resources/evb/site-packages/evbunpack/__main__.py` | terceiro | registrado (grupo) |  |  |
| `resources/evb/site-packages/evbunpack/const.py` | terceiro | registrado (grupo) |  |  |
| `resources/evb/site-packages/ordlookup/__init__.py` | terceiro | registrado (grupo) |  |  |
| `resources/evb/site-packages/ordlookup/oleaut32.py` | terceiro | registrado (grupo) |  |  |
| `resources/evb/site-packages/ordlookup/ws2_32.py` | terceiro | registrado (grupo) |  |  |
| `resources/evb/site-packages/ordlookup/wsock32.py` | terceiro | registrado (grupo) |  |  |
| `resources/evb/site-packages/pefile.py` | terceiro | registrado (grupo) |  |  |
| `resources/evb/site-packages/peutils.py` | terceiro | registrado (grupo) |  |  |

### resources/javascript (3)

| Arquivo | Categoria | Estado | Ficha | Nota |
|---|---|---|---|---|
| `resources/javascript/ACORN-LICENSE` | terceiro | registrado (grupo) |  |  |
| `resources/javascript/acorn-provenance.json` | terceiro | registrado (grupo) |  |  |
| `resources/javascript/acorn.cjs` | terceiro | registrado (grupo) |  |  |

### resources/renpy (273)

| Arquivo | Categoria | Estado | Ficha | Nota |
|---|---|---|---|---|
| `resources/renpy/LICENSE.txt` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/python/LICENSE.txt` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/python/_asyncio.pyd` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/python/_bz2.pyd` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/python/_ctypes.pyd` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/python/_decimal.pyd` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/python/_elementtree.pyd` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/python/_hashlib.pyd` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/python/_lzma.pyd` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/python/_msi.pyd` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/python/_multiprocessing.pyd` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/python/_overlapped.pyd` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/python/_queue.pyd` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/python/_socket.pyd` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/python/_sqlite3.pyd` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/python/_ssl.pyd` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/python/_uuid.pyd` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/python/_wmi.pyd` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/python/_zoneinfo.pyd` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/python/libcrypto-3.dll` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/python/libffi-8.dll` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/python/libssl-3.dll` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/python/pyexpat.pyd` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/python/python.cat` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/python/python.exe` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/python/python3.dll` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/python/python312._pth` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/python/python312.dll` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/python/python312.zip` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/python/pythonw.exe` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/python/select.pyd` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/python/sqlite3.dll` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/python/unicodedata.pyd` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/python/vcruntime140.dll` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/python/vcruntime140_1.dll` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/python/winsound.pyd` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/rpatool/rpatool.py` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/safe_archive.py` | proprio | pendente |  |  |
| `resources/renpy/savetool/renpy_save.py` | proprio | pendente |  |  |
| `resources/renpy/unpack_renpy_all.py` | proprio | pendente |  |  |
| `resources/renpy/unren_tools/decompiler/__init__.py` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unren_tools/decompiler/astdump.py` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unren_tools/decompiler/codegen.py` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unren_tools/decompiler/magic.py` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unren_tools/decompiler/screendecompiler.py` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unren_tools/decompiler/sl2decompiler.py` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unren_tools/decompiler/testcasedecompiler.py` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unren_tools/decompiler/translate.py` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unren_tools/decompiler/util.py` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unren_tools/deobfuscate.py` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unren_tools/rpatool.py` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unren_tools/rpatool.pyo` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unren_tools/unrpyc.py` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/.github/workflows/python-app.yaml` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/.gitignore` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/LICENSE` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/README.md` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/decompiler/__init__.py` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/decompiler/astdump.py` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/decompiler/atldecompiler.py` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/decompiler/magic.py` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/decompiler/renpycompat.py` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/decompiler/sl2decompiler.py` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/decompiler/testcasedecompiler.py` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/decompiler/translate.py` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/decompiler/util.py` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/deobfuscate.py` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/setup.py` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/README.md` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/compiled/the_question-8.2/gui.rpyc` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/compiled/the_question-8.2/options.rpyc` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/compiled/the_question-8.2/screens.rpyc` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/compiled/the_question-8.2/script.rpyc` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/compiled/tutorial-8.2/01director_support.rpyc` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/compiled/tutorial-8.2/01example.rpyc` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/compiled/tutorial-8.2/examples.rpyc` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/compiled/tutorial-8.2/gui.rpyc` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/compiled/tutorial-8.2/indepth_character.rpyc` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/compiled/tutorial-8.2/indepth_displayables.rpyc` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/compiled/tutorial-8.2/indepth_minigame.rpyc` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/compiled/tutorial-8.2/indepth_style.rpyc` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/compiled/tutorial-8.2/indepth_text.rpyc` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/compiled/tutorial-8.2/indepth_transitions.rpyc` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/compiled/tutorial-8.2/indepth_translations.rpyc` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/compiled/tutorial-8.2/options.rpyc` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/compiled/tutorial-8.2/screens.rpyc` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/compiled/tutorial-8.2/script.rpyc` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/compiled/tutorial-8.2/testcases.rpyc` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/compiled/tutorial-8.2/tutorial_atl.rpyc` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/compiled/tutorial-8.2/tutorial_director.rpyc` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/compiled/tutorial-8.2/tutorial_distribute.rpyc` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/compiled/tutorial-8.2/tutorial_nvlmode.rpyc` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/compiled/tutorial-8.2/tutorial_playing.rpyc` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/compiled/tutorial-8.2/tutorial_quickstart.rpyc` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/compiled/tutorial-8.2/tutorial_screen_displayables.rpyc` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/compiled/tutorial-8.2/tutorial_screens.rpyc` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/compiled/tutorial-8.2/tutorial_video.rpyc` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/expected/the_question-8.2/gui.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/expected/the_question-8.2/options.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/expected/the_question-8.2/screens.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/expected/the_question-8.2/script.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/expected/tutorial-8.2/01director_support.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/expected/tutorial-8.2/01example.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/expected/tutorial-8.2/examples.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/expected/tutorial-8.2/gui.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/expected/tutorial-8.2/indepth_character.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/expected/tutorial-8.2/indepth_displayables.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/expected/tutorial-8.2/indepth_minigame.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/expected/tutorial-8.2/indepth_style.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/expected/tutorial-8.2/indepth_text.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/expected/tutorial-8.2/indepth_transitions.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/expected/tutorial-8.2/indepth_translations.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/expected/tutorial-8.2/options.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/expected/tutorial-8.2/screens.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/expected/tutorial-8.2/script.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/expected/tutorial-8.2/testcases.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/expected/tutorial-8.2/tutorial_atl.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/expected/tutorial-8.2/tutorial_director.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/expected/tutorial-8.2/tutorial_distribute.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/expected/tutorial-8.2/tutorial_nvlmode.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/expected/tutorial-8.2/tutorial_playing.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/expected/tutorial-8.2/tutorial_quickstart.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/expected/tutorial-8.2/tutorial_screen_displayables.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/expected/tutorial-8.2/tutorial_screens.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/expected/tutorial-8.2/tutorial_video.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/originals/the_question-8.2/LICENSE` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/originals/the_question-8.2/gui.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/originals/the_question-8.2/options.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/originals/the_question-8.2/screens.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/originals/the_question-8.2/script.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/originals/tutorial-8.2/01director_support.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/originals/tutorial-8.2/01example.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/originals/tutorial-8.2/LICENSE` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/originals/tutorial-8.2/examples.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/originals/tutorial-8.2/gui.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/originals/tutorial-8.2/indepth_character.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/originals/tutorial-8.2/indepth_displayables.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/originals/tutorial-8.2/indepth_minigame.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/originals/tutorial-8.2/indepth_style.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/originals/tutorial-8.2/indepth_text.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/originals/tutorial-8.2/indepth_transitions.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/originals/tutorial-8.2/indepth_translations.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/originals/tutorial-8.2/options.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/originals/tutorial-8.2/screens.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/originals/tutorial-8.2/script.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/originals/tutorial-8.2/testcases.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/originals/tutorial-8.2/tutorial_atl.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/originals/tutorial-8.2/tutorial_director.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/originals/tutorial-8.2/tutorial_distribute.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/originals/tutorial-8.2/tutorial_nvlmode.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/originals/tutorial-8.2/tutorial_playing.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/originals/tutorial-8.2/tutorial_quickstart.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/originals/tutorial-8.2/tutorial_screen_displayables.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/originals/tutorial-8.2/tutorial_screens.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/originals/tutorial-8.2/tutorial_video.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/test_un_rpyc.py` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/testcases/validate_expected.py` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/un.rpyc/.gitignore` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/un.rpyc/README.md` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/un.rpyc/compile.py` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/un.rpyc/makefile` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/un.rpyc/unrpyc-compile.py` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_legacy/unrpyc.py` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/.github/workflows/python-app.yaml` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/.gitignore` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/LICENSE` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/README.md` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/decompiler/__init__.py` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/decompiler/astdump.py` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/decompiler/atldecompiler.py` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/decompiler/magic.py` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/decompiler/renpycompat.py` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/decompiler/sl2decompiler.py` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/decompiler/testcasedecompiler.py` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/decompiler/translate.py` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/decompiler/util.py` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/deobfuscate.py` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/setup.py` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/README.md` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/compiled/the_question-8.2/gui.rpyc` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/compiled/the_question-8.2/options.rpyc` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/compiled/the_question-8.2/screens.rpyc` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/compiled/the_question-8.2/script.rpyc` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/compiled/tutorial-8.2/01director_support.rpyc` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/compiled/tutorial-8.2/01example.rpyc` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/compiled/tutorial-8.2/examples.rpyc` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/compiled/tutorial-8.2/gui.rpyc` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/compiled/tutorial-8.2/indepth_character.rpyc` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/compiled/tutorial-8.2/indepth_displayables.rpyc` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/compiled/tutorial-8.2/indepth_minigame.rpyc` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/compiled/tutorial-8.2/indepth_style.rpyc` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/compiled/tutorial-8.2/indepth_text.rpyc` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/compiled/tutorial-8.2/indepth_transitions.rpyc` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/compiled/tutorial-8.2/indepth_translations.rpyc` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/compiled/tutorial-8.2/options.rpyc` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/compiled/tutorial-8.2/screens.rpyc` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/compiled/tutorial-8.2/script.rpyc` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/compiled/tutorial-8.2/testcases.rpyc` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/compiled/tutorial-8.2/tutorial_atl.rpyc` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/compiled/tutorial-8.2/tutorial_director.rpyc` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/compiled/tutorial-8.2/tutorial_distribute.rpyc` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/compiled/tutorial-8.2/tutorial_nvlmode.rpyc` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/compiled/tutorial-8.2/tutorial_playing.rpyc` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/compiled/tutorial-8.2/tutorial_quickstart.rpyc` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/compiled/tutorial-8.2/tutorial_screen_displayables.rpyc` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/compiled/tutorial-8.2/tutorial_screens.rpyc` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/compiled/tutorial-8.2/tutorial_video.rpyc` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/expected/the_question-8.2/gui.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/expected/the_question-8.2/options.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/expected/the_question-8.2/screens.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/expected/the_question-8.2/script.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/expected/tutorial-8.2/01director_support.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/expected/tutorial-8.2/01example.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/expected/tutorial-8.2/examples.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/expected/tutorial-8.2/gui.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/expected/tutorial-8.2/indepth_character.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/expected/tutorial-8.2/indepth_displayables.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/expected/tutorial-8.2/indepth_minigame.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/expected/tutorial-8.2/indepth_style.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/expected/tutorial-8.2/indepth_text.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/expected/tutorial-8.2/indepth_transitions.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/expected/tutorial-8.2/indepth_translations.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/expected/tutorial-8.2/options.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/expected/tutorial-8.2/screens.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/expected/tutorial-8.2/script.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/expected/tutorial-8.2/testcases.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/expected/tutorial-8.2/tutorial_atl.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/expected/tutorial-8.2/tutorial_director.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/expected/tutorial-8.2/tutorial_distribute.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/expected/tutorial-8.2/tutorial_nvlmode.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/expected/tutorial-8.2/tutorial_playing.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/expected/tutorial-8.2/tutorial_quickstart.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/expected/tutorial-8.2/tutorial_screen_displayables.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/expected/tutorial-8.2/tutorial_screens.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/expected/tutorial-8.2/tutorial_video.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/originals/the_question-8.2/LICENSE` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/originals/the_question-8.2/gui.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/originals/the_question-8.2/options.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/originals/the_question-8.2/screens.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/originals/the_question-8.2/script.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/originals/tutorial-8.2/01director_support.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/originals/tutorial-8.2/01example.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/originals/tutorial-8.2/LICENSE` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/originals/tutorial-8.2/examples.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/originals/tutorial-8.2/gui.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/originals/tutorial-8.2/indepth_character.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/originals/tutorial-8.2/indepth_displayables.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/originals/tutorial-8.2/indepth_minigame.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/originals/tutorial-8.2/indepth_style.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/originals/tutorial-8.2/indepth_text.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/originals/tutorial-8.2/indepth_transitions.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/originals/tutorial-8.2/indepth_translations.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/originals/tutorial-8.2/options.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/originals/tutorial-8.2/screens.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/originals/tutorial-8.2/script.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/originals/tutorial-8.2/testcases.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/originals/tutorial-8.2/tutorial_atl.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/originals/tutorial-8.2/tutorial_director.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/originals/tutorial-8.2/tutorial_distribute.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/originals/tutorial-8.2/tutorial_nvlmode.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/originals/tutorial-8.2/tutorial_playing.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/originals/tutorial-8.2/tutorial_quickstart.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/originals/tutorial-8.2/tutorial_screen_displayables.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/originals/tutorial-8.2/tutorial_screens.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/originals/tutorial-8.2/tutorial_video.rpy` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/test_un_rpyc.py` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/testcases/validate_expected.py` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/un.rpyc/.gitignore` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/un.rpyc/README.md` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/un.rpyc/compile.py` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/un.rpyc/makefile` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/un.rpyc/unrpyc-compile.py` | terceiro | registrado (grupo) |  |  |
| `resources/renpy/unrpyc_v2/unrpyc.py` | terceiro | registrado (grupo) |  |  |

### resources/rpgmaker (3)

| Arquivo | Categoria | Estado | Ficha | Nota |
|---|---|---|---|---|
| `resources/rpgmaker/LatinNameInput.js` | proprio | pendente |  |  |
| `resources/rpgmaker/marshal_bridge.py` | proprio | pendente |  |  |
| `resources/rpgmaker/ruby_marshal_codec.py` | proprio | pendente |  |  |

### resources/srpgstudio (2)

| Arquivo | Categoria | Estado | Ficha | Nota |
|---|---|---|---|---|
| `resources/srpgstudio/LICENSE` | terceiro | registrado (grupo) |  |  |
| `resources/srpgstudio/srpg-unpacker.exe` | terceiro | registrado (grupo) |  |  |

### resources/templates (3)

| Arquivo | Categoria | Estado | Ficha | Nota |
|---|---|---|---|---|
| `resources/templates/000_anti_crash.rpy` | proprio | pendente |  |  |
| `resources/templates/CheatOverlayTemplate.js` | proprio | pendente |  |  |
| `resources/templates/OpenTranslatorTextWrap.js` | proprio | pendente |  |  |

### resources/unity (561)

| Arquivo | Categoria | Estado | Ficha | Nota |
|---|---|---|---|---|
| `resources/unity/Mono.Cecil.Rocks.dll` | terceiro | registrado (grupo) |  |  |
| `resources/unity/Mono.Cecil.dll` | terceiro | registrado (grupo) |  |  |
| `resources/unity/native_localization_worker.py` | proprio | pendente |  |  |
| `resources/unity/site-packages/PIL/AvifImagePlugin.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/BdfFontFile.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/BlpImagePlugin.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/BmpImagePlugin.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/BufrStubImagePlugin.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/ContainerIO.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/CurImagePlugin.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/DcxImagePlugin.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/DdsImagePlugin.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/EpsImagePlugin.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/ExifTags.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/FitsImagePlugin.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/FliImagePlugin.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/FontFile.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/FpxImagePlugin.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/FtexImagePlugin.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/GbrImagePlugin.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/GdImageFile.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/GifImagePlugin.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/GimpGradientFile.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/GimpPaletteFile.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/GribStubImagePlugin.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/Hdf5StubImagePlugin.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/IcnsImagePlugin.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/IcoImagePlugin.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/ImImagePlugin.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/Image.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/ImageChops.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/ImageCms.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/ImageColor.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/ImageDraw.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/ImageDraw2.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/ImageEnhance.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/ImageFile.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/ImageFilter.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/ImageFont.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/ImageGrab.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/ImageMath.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/ImageMode.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/ImageMorph.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/ImageOps.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/ImagePalette.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/ImagePath.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/ImageQt.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/ImageSequence.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/ImageShow.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/ImageStat.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/ImageText.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/ImageTk.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/ImageTransform.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/ImageWin.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/ImtImagePlugin.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/IptcImagePlugin.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/Jpeg2KImagePlugin.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/JpegImagePlugin.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/JpegPresets.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/McIdasImagePlugin.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/MicImagePlugin.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/MpegImagePlugin.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/MpoImagePlugin.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/MspImagePlugin.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/PSDraw.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/PaletteFile.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/PalmImagePlugin.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/PcdImagePlugin.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/PcfFontFile.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/PcxImagePlugin.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/PdfImagePlugin.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/PdfParser.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/PixarImagePlugin.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/PngImagePlugin.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/PpmImagePlugin.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/PsdImagePlugin.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/QoiImagePlugin.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/SgiImagePlugin.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/SpiderImagePlugin.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/SunImagePlugin.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/TarIO.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/TgaImagePlugin.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/TiffImagePlugin.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/TiffTags.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/WalImageFile.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/WebPImagePlugin.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/WmfImagePlugin.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/XVThumbImagePlugin.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/XbmImagePlugin.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/XpmImagePlugin.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/__init__.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/__main__.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/_avif.cp312-win_amd64.pyd` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/_avif.pyi` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/_binary.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/_deprecate.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/_imaging.cp312-win_amd64.pyd` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/_imaging.pyi` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/_imagingcms.cp312-win_amd64.pyd` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/_imagingcms.pyi` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/_imagingft.cp312-win_amd64.pyd` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/_imagingft.pyi` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/_imagingmath.cp312-win_amd64.pyd` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/_imagingmath.pyi` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/_imagingmorph.cp312-win_amd64.pyd` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/_imagingmorph.pyi` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/_imagingtk.cp312-win_amd64.pyd` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/_imagingtk.pyi` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/_tkinter_finder.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/_typing.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/_util.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/_version.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/_webp.cp312-win_amd64.pyd` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/_webp.pyi` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/features.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/py.typed` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/PIL/report.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/UnityPyBoost.cp312-win_amd64.pyd` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/UnityPyBoost.pyi` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/__init__.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/__main__.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/classes/ClassIDTypeToClassMap.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/classes/Object.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/classes/PPtr.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/classes/UnknownObject.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/classes/__init__.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/classes/generated.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/classes/legacy_patch/AudioClip.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/classes/legacy_patch/AudioClip.pyi` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/classes/legacy_patch/GameObject.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/classes/legacy_patch/GameObject.pyi` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/classes/legacy_patch/Mesh.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/classes/legacy_patch/Mesh.pyi` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/classes/legacy_patch/Renderer.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/classes/legacy_patch/Renderer.pyi` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/classes/legacy_patch/Shader.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/classes/legacy_patch/Shader.pyi` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/classes/legacy_patch/Sprite.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/classes/legacy_patch/Sprite.pyi` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/classes/legacy_patch/Texture2D.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/classes/legacy_patch/Texture2D.pyi` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/classes/legacy_patch/Texture2DArray.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/classes/legacy_patch/Texture2DArray.pyi` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/classes/legacy_patch/__init__.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/classes/math.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/cli/__init__.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/cli/update_tpk.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/config.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/enums/Audio.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/enums/BuildTarget.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/enums/BundleFile.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/enums/ClassIDType.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/enums/CommonString.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/enums/ExtendableEnum.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/enums/FileType.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/enums/GfxPrimitiveType.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/enums/GraphicsFormat.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/enums/MeshTopology.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/enums/PassType.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/enums/SerializedPropertyType.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/enums/ShaderCompilerPlatform.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/enums/ShaderGpuProgramType.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/enums/SpriteMeshType.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/enums/SpritePackingMode.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/enums/SpritePackingRotation.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/enums/TextureDimension.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/enums/TextureFormat.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/enums/VertexFormat.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/enums/__init__.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/environment.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/exceptions.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/export/AudioClipConverter.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/export/MeshExporter.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/export/MeshRendererExporter.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/export/ShaderConverter.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/export/SpriteHelper.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/export/Texture2DConverter.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/export/__init__.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/files/BundleFile.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/files/File.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/files/ObjectReader.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/files/SerializedFile.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/files/WebFile.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/files/__init__.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/helpers/ArchiveStorageManager.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/helpers/CompressionHelper.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/helpers/ContainerHelper.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/helpers/ImportHelper.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/helpers/MeshHelper.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/helpers/PackedBitVector.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/helpers/ResourceReader.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/helpers/TextureSwizzler.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/helpers/Tpk.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/helpers/TypeTreeGenerator.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/helpers/TypeTreeHelper.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/helpers/TypeTreeNode.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/helpers/UnityVersion.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/helpers/__init__.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/py.typed` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/resources/__init__.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/resources/lzma.tpk` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/streams/EndianBinaryReader.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/streams/EndianBinaryWriter.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/streams/__init__.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/tools/TpkClassGenerator.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/tools/__init__.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/UnityPy/tools/extractor.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/_brotli.cp312-win_amd64.pyd` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/archspec-0.2.6.dist-info/INSTALLER` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/archspec-0.2.6.dist-info/LICENSE-APACHE` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/archspec-0.2.6.dist-info/LICENSE-MIT` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/archspec-0.2.6.dist-info/METADATA` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/archspec-0.2.6.dist-info/NOTICE` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/archspec-0.2.6.dist-info/RECORD` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/archspec-0.2.6.dist-info/WHEEL` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/archspec-0.2.6.dist-info/entry_points.txt` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/archspec/__init__.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/archspec/__main__.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/archspec/cli.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/archspec/cpu/__init__.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/archspec/cpu/alias.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/archspec/cpu/detect.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/archspec/cpu/microarchitecture.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/archspec/cpu/schema.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/archspec/json/COPYRIGHT` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/archspec/json/LICENSE-APACHE` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/archspec/json/LICENSE-MIT` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/archspec/json/NOTICE` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/archspec/json/README.md` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/archspec/json/cpu/cpuid.json` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/archspec/json/cpu/cpuid_schema.json` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/archspec/json/cpu/microarchitectures.json` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/archspec/json/cpu/microarchitectures_schema.json` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/archspec/json/tests/targets/bgq-rhel6-power7` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/archspec/json/tests/targets/darwin-bigsur-m1` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/archspec/json/tests/targets/darwin-mojave-haswell` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/archspec/json/tests/targets/darwin-mojave-ivybridge` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/archspec/json/tests/targets/darwin-mojave-skylake` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/archspec/json/tests/targets/darwin-monterey-m1` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/archspec/json/tests/targets/darwin-monterey-m2` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/archspec/json/tests/targets/darwin-sequoia-m3` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/archspec/json/tests/targets/darwin-sequoia-m4` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/archspec/json/tests/targets/linux-amazon-cortex_a72` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/archspec/json/tests/targets/linux-amazon-neoverse_n1` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/archspec/json/tests/targets/linux-amazon-neoverse_v1` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/archspec/json/tests/targets/linux-asahi-m1` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/archspec/json/tests/targets/linux-asahi-m2` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/archspec/json/tests/targets/linux-centos7-cascadelake` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/archspec/json/tests/targets/linux-centos7-power8le` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/archspec/json/tests/targets/linux-centos7-thunderx2` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/archspec/json/tests/targets/linux-debian13-x60` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/archspec/json/tests/targets/linux-rhel6-piledriver` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/archspec/json/tests/targets/linux-rhel7-broadwell` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/archspec/json/tests/targets/linux-rhel7-haswell` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/archspec/json/tests/targets/linux-rhel7-ivybridge` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/archspec/json/tests/targets/linux-rhel7-skylake_avx512` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/archspec/json/tests/targets/linux-rhel7-x86_64_v3` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/archspec/json/tests/targets/linux-rhel7-zen` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/archspec/json/tests/targets/linux-rhel8-neoverse_v1` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/archspec/json/tests/targets/linux-rhel8-power9` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/archspec/json/tests/targets/linux-rhel9-neoverse_n2` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/archspec/json/tests/targets/linux-rhel9-neoverse_v2` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/archspec/json/tests/targets/linux-rocky8-a64fx` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/archspec/json/tests/targets/linux-rocky8.5-zen4` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/archspec/json/tests/targets/linux-rocky9-zen5` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/archspec/json/tests/targets/linux-scientific7-k10` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/archspec/json/tests/targets/linux-scientific7-piledriver` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/archspec/json/tests/targets/linux-scientificfermi6-bulldozer` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/archspec/json/tests/targets/linux-scientificfermi6-piledriver` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/archspec/json/tests/targets/linux-sifive-u74mc` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/archspec/json/tests/targets/linux-spacemit-x60` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/archspec/json/tests/targets/linux-ubuntu18.04-broadwell` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/archspec/json/tests/targets/linux-ubuntu20.04-zen3` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/archspec/json/tests/targets/linux-ubuntu22.04-ampere1` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/archspec/json/tests/targets/linux-ubuntu22.04-ampere1a` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/archspec/json/tests/targets/linux-ubuntu22.04-neoverse_n2` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/archspec/json/tests/targets/linux-ubuntu22.04-neoverse_v2` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/archspec/json/tests/targets/linux-unknown-neoverse_v2` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/archspec/json/tests/targets/linux-unknown-power10` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/archspec/json/tests/targets/linux-unknown-sapphirerapids` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/archspec/json/tests/targets/windows-cpuid-broadwell` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/archspec/json/tests/targets/windows-cpuid-icelake` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/archspec/vendor/cpuid/LICENSE` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/archspec/vendor/cpuid/README.md` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/archspec/vendor/cpuid/cpuid.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/archspec/vendor/cpuid/example.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/astc_encoder/__init__.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/astc_encoder/_encoder_avx2.iobj` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/astc_encoder/_encoder_avx2.ipdb` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/astc_encoder/_encoder_avx2.pyd` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/astc_encoder/_encoder_none.iobj` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/astc_encoder/_encoder_none.ipdb` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/astc_encoder/_encoder_none.pyd` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/astc_encoder/_encoder_sse2.iobj` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/astc_encoder/_encoder_sse2.ipdb` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/astc_encoder/_encoder_sse2.pyd` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/astc_encoder/_encoder_sse41.iobj` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/astc_encoder/_encoder_sse41.ipdb` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/astc_encoder/_encoder_sse41.pyd` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/astc_encoder/encoder.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/astc_encoder/encoder.pyi` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/astc_encoder/enum.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/astc_encoder/pil_codec.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/astc_encoder/py.typed` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/astc_encoder_py-0.1.12.dist-info/INSTALLER` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/astc_encoder_py-0.1.12.dist-info/LICENSE` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/astc_encoder_py-0.1.12.dist-info/METADATA` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/astc_encoder_py-0.1.12.dist-info/RECORD` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/astc_encoder_py-0.1.12.dist-info/WHEEL` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/astc_encoder_py-0.1.12.dist-info/top_level.txt` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/attr/__init__.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/attr/__init__.pyi` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/attr/_cmp.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/attr/_cmp.pyi` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/attr/_compat.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/attr/_config.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/attr/_funcs.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/attr/_make.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/attr/_next_gen.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/attr/_typing_compat.pyi` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/attr/_version_info.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/attr/_version_info.pyi` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/attr/converters.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/attr/converters.pyi` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/attr/exceptions.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/attr/exceptions.pyi` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/attr/filters.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/attr/filters.pyi` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/attr/py.typed` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/attr/setters.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/attr/setters.pyi` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/attr/validators.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/attr/validators.pyi` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/attrs-26.1.0.dist-info/INSTALLER` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/attrs-26.1.0.dist-info/METADATA` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/attrs-26.1.0.dist-info/RECORD` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/attrs-26.1.0.dist-info/WHEEL` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/attrs-26.1.0.dist-info/licenses/LICENSE` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/attrs/__init__.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/attrs/__init__.pyi` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/attrs/converters.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/attrs/exceptions.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/attrs/filters.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/attrs/py.typed` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/attrs/setters.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/attrs/validators.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/brotli-1.2.0.dist-info/INSTALLER` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/brotli-1.2.0.dist-info/METADATA` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/brotli-1.2.0.dist-info/RECORD` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/brotli-1.2.0.dist-info/WHEEL` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/brotli-1.2.0.dist-info/licenses/LICENSE` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/brotli-1.2.0.dist-info/top_level.txt` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/brotli.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/dnfile-0.18.0.dist-info/INSTALLER` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/dnfile-0.18.0.dist-info/METADATA` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/dnfile-0.18.0.dist-info/RECORD` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/dnfile-0.18.0.dist-info/REQUESTED` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/dnfile-0.18.0.dist-info/WHEEL` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/dnfile-0.18.0.dist-info/licenses/LICENSE` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/dnfile-0.18.0.dist-info/top_level.txt` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/dnfile/__init__.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/dnfile/base.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/dnfile/codedindex.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/dnfile/enums.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/dnfile/errors.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/dnfile/mdtable.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/dnfile/py.typed` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/dnfile/resource.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/dnfile/stream.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/dnfile/utils.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/etcpak-0.9.15.dist-info/INSTALLER` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/etcpak-0.9.15.dist-info/LICENSE` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/etcpak-0.9.15.dist-info/METADATA` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/etcpak-0.9.15.dist-info/RECORD` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/etcpak-0.9.15.dist-info/WHEEL` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/etcpak-0.9.15.dist-info/top_level.txt` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/etcpak/__init__.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/etcpak/__init__.pyi` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/etcpak/_etcpak_avx2.cp37-win_amd64.iobj` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/etcpak/_etcpak_avx2.cp37-win_amd64.ipdb` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/etcpak/_etcpak_avx2.cp37-win_amd64.pyd` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/etcpak/_etcpak_avx512.cp37-win_amd64.iobj` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/etcpak/_etcpak_avx512.cp37-win_amd64.ipdb` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/etcpak/_etcpak_avx512.cp37-win_amd64.pyd` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/etcpak/_etcpak_none.iobj` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/etcpak/_etcpak_none.ipdb` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/etcpak/_etcpak_none.pyd` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/etcpak/_etcpak_sse41.cp37-win_amd64.iobj` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/etcpak/_etcpak_sse41.cp37-win_amd64.ipdb` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/etcpak/_etcpak_sse41.cp37-win_amd64.pyd` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/etcpak/py.typed` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/fmod_toolkit-0.1.3.dist-info/INSTALLER` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/fmod_toolkit-0.1.3.dist-info/LICENSE` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/fmod_toolkit-0.1.3.dist-info/METADATA` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/fmod_toolkit-0.1.3.dist-info/RECORD` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/fmod_toolkit-0.1.3.dist-info/WHEEL` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/fmod_toolkit-0.1.3.dist-info/top_level.txt` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/fmod_toolkit/__init__.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/fmod_toolkit/fmod.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/fmod_toolkit/importer.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/fmod_toolkit/libfmod/Windows/x64/fmod.dll` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/fsspec-2026.9.0.dist-info/INSTALLER` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/fsspec-2026.9.0.dist-info/METADATA` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/fsspec-2026.9.0.dist-info/RECORD` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/fsspec-2026.9.0.dist-info/WHEEL` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/fsspec-2026.9.0.dist-info/licenses/LICENSE` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/fsspec/__init__.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/fsspec/_version.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/fsspec/archive.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/fsspec/asyn.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/fsspec/caching.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/fsspec/callbacks.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/fsspec/compression.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/fsspec/config.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/fsspec/conftest.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/fsspec/core.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/fsspec/dircache.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/fsspec/exceptions.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/fsspec/fuse.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/fsspec/generic.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/fsspec/gui.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/fsspec/implementations/__init__.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/fsspec/implementations/arrow.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/fsspec/implementations/asyn_wrapper.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/fsspec/implementations/cache_mapper.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/fsspec/implementations/cache_metadata.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/fsspec/implementations/cached.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/fsspec/implementations/chained.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/fsspec/implementations/dask.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/fsspec/implementations/data.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/fsspec/implementations/dbfs.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/fsspec/implementations/dirfs.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/fsspec/implementations/ftp.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/fsspec/implementations/gist.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/fsspec/implementations/git.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/fsspec/implementations/github.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/fsspec/implementations/http.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/fsspec/implementations/http_sync.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/fsspec/implementations/jupyter.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/fsspec/implementations/libarchive.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/fsspec/implementations/local.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/fsspec/implementations/memory.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/fsspec/implementations/reference.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/fsspec/implementations/sftp.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/fsspec/implementations/smb.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/fsspec/implementations/tar.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/fsspec/implementations/webhdfs.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/fsspec/implementations/zip.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/fsspec/json.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/fsspec/mapping.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/fsspec/parquet.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/fsspec/prefetcher.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/fsspec/registry.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/fsspec/spec.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/fsspec/tests/abstract/__init__.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/fsspec/tests/abstract/common.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/fsspec/tests/abstract/copy.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/fsspec/tests/abstract/get.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/fsspec/tests/abstract/mv.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/fsspec/tests/abstract/open.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/fsspec/tests/abstract/pipe.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/fsspec/tests/abstract/put.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/fsspec/transaction.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/fsspec/utils.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/lz4-4.4.5.dist-info/INSTALLER` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/lz4-4.4.5.dist-info/METADATA` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/lz4-4.4.5.dist-info/RECORD` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/lz4-4.4.5.dist-info/WHEEL` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/lz4-4.4.5.dist-info/licenses/LICENSE` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/lz4-4.4.5.dist-info/top_level.txt` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/lz4/__init__.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/lz4/_version.cp312-win_amd64.pyd` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/lz4/block/__init__.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/lz4/block/_block.cp312-win_amd64.pyd` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/lz4/frame/__init__.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/lz4/frame/_frame.cp312-win_amd64.pyd` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/lz4/version.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/ordlookup/__init__.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/ordlookup/oleaut32.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/ordlookup/ws2_32.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/ordlookup/wsock32.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/pefile-2024.8.26.dist-info/INSTALLER` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/pefile-2024.8.26.dist-info/LICENSE` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/pefile-2024.8.26.dist-info/METADATA` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/pefile-2024.8.26.dist-info/RECORD` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/pefile-2024.8.26.dist-info/WHEEL` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/pefile-2024.8.26.dist-info/top_level.txt` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/pefile.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/peutils.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/pillow-12.3.0.dist-info/INSTALLER` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/pillow-12.3.0.dist-info/METADATA` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/pillow-12.3.0.dist-info/RECORD` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/pillow-12.3.0.dist-info/WHEEL` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/pillow-12.3.0.dist-info/licenses/LICENSE` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/pillow-12.3.0.dist-info/sboms/pillow-12.3.0.cdx.json` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/pillow-12.3.0.dist-info/top_level.txt` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/pillow-12.3.0.dist-info/zip-safe` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/pyfmodex-0.7.2.dist-info/INSTALLER` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/pyfmodex-0.7.2.dist-info/LICENSE` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/pyfmodex-0.7.2.dist-info/METADATA` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/pyfmodex-0.7.2.dist-info/RECORD` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/pyfmodex-0.7.2.dist-info/WHEEL` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/pyfmodex/__init__.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/pyfmodex/callback_prototypes.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/pyfmodex/channel.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/pyfmodex/channel_control.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/pyfmodex/channel_group.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/pyfmodex/cone_settings.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/pyfmodex/constants.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/pyfmodex/dsp.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/pyfmodex/dsp_connection.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/pyfmodex/enums.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/pyfmodex/exceptions.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/pyfmodex/flags.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/pyfmodex/fmodex.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/pyfmodex/fmodobject.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/pyfmodex/function_prototypes.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/pyfmodex/geometry.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/pyfmodex/globalvars.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/pyfmodex/reverb.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/pyfmodex/reverb_presets.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/pyfmodex/roomproperties.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/pyfmodex/sound.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/pyfmodex/sound_group.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/pyfmodex/structobject.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/pyfmodex/structure_declarations.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/pyfmodex/structures.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/pyfmodex/studio/__init__.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/pyfmodex/studio/bank.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/pyfmodex/studio/enums.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/pyfmodex/studio/event_description.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/pyfmodex/studio/event_instance.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/pyfmodex/studio/flags.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/pyfmodex/studio/library.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/pyfmodex/studio/structures.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/pyfmodex/studio/studio_object.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/pyfmodex/studio/system.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/pyfmodex/studio/utils.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/pyfmodex/system.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/pyfmodex/utils.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/texture2ddecoder-1.0.6.dist-info/INSTALLER` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/texture2ddecoder-1.0.6.dist-info/LICENSE` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/texture2ddecoder-1.0.6.dist-info/METADATA` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/texture2ddecoder-1.0.6.dist-info/RECORD` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/texture2ddecoder-1.0.6.dist-info/WHEEL` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/texture2ddecoder-1.0.6.dist-info/top_level.txt` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/texture2ddecoder/__init__.py` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/texture2ddecoder/_texture2ddecoder.pyd` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/texture2ddecoder/_texture2ddecoder.pyi` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/texture2ddecoder/py.typed` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/unitypy-1.25.2.dist-info/INSTALLER` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/unitypy-1.25.2.dist-info/METADATA` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/unitypy-1.25.2.dist-info/RECORD` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/unitypy-1.25.2.dist-info/REQUESTED` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/unitypy-1.25.2.dist-info/WHEEL` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/unitypy-1.25.2.dist-info/entry_points.txt` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/unitypy-1.25.2.dist-info/licenses/LICENSE` | terceiro | registrado (grupo) |  |  |
| `resources/unity/site-packages/unitypy-1.25.2.dist-info/top_level.txt` | terceiro | registrado (grupo) |  |  |
| `resources/unity/xunity_plugin/UltraBatchEndpoint.cs` | proprio | pendente |  |  |
| `resources/unity/xunity_plugin/UltraBatchEndpoint.csproj` | proprio | pendente |  |  |
| `resources/unity/xunity_plugin/UltraBatchEndpoint.dll` | binario | registrado (grupo) |  |  |

### resources/unreal (2)

| Arquivo | Categoria | Estado | Ficha | Nota |
|---|---|---|---|---|
| `resources/unreal/oo2core_9_win64.dll` | terceiro | registrado (grupo) |  |  |
| `resources/unreal/retoc.exe` | terceiro | registrado (grupo) |  |  |

### src/cli (2)

| Arquivo | Categoria | Estado | Ficha | Nota |
|---|---|---|---|---|
| `src/cli/inspection.js` | proprio | revisado | [ficha](docs/auditoria/01-entrada-cli.md) |  |
| `src/cli/main.js` | proprio | revisado | [ficha](docs/auditoria/01-entrada-cli.md) |  |

### src/core (115)

| Arquivo | Categoria | Estado | Ficha | Nota |
|---|---|---|---|---|
| `src/core/adaptiveConcurrency.js` | proprio | pendente |  |  |
| `src/core/applyContract.js` | proprio | revisado | [ficha](docs/auditoria/03-nucleo-qualidade.md) |  |
| `src/core/applyGate.js` | proprio | revisado | [ficha](docs/auditoria/02-nucleo-fluxo.md) |  |
| `src/core/applyTransaction.js` | proprio | revisado | [ficha](docs/auditoria/02-nucleo-fluxo.md) |  |
| `src/core/applyVerifier.js` | proprio | revisado | [ficha](docs/auditoria/02-nucleo-fluxo.md) |  |
| `src/core/backupManager.js` | proprio | revisado | [ficha](docs/auditoria/02-nucleo-fluxo.md) |  |
| `src/core/baseEngineAdapter.js` | proprio | revisado | [ficha](docs/auditoria/04-deteccao-registro-cache.md) |  |
| `src/core/batchOptimizer.js` | proprio | pendente |  |  |
| `src/core/cachePolicy.js` | proprio | pendente |  |  |
| `src/core/capabilityEvidenceAggregator.js` | proprio | pendente |  |  |
| `src/core/claimAudit.js` | proprio | pendente |  |  |
| `src/core/codeProtector.js` | proprio | revisado | [ficha](docs/auditoria/03-nucleo-qualidade.md) |  |
| `src/core/contentLayerManager.js` | proprio | pendente |  |  |
| `src/core/coverageGuarantor.js` | proprio | revisado | [ficha](docs/auditoria/03-nucleo-qualidade.md) |  |
| `src/core/diagnosticBundle.js` | proprio | pendente |  |  |
| `src/core/displayTextClassifier.js` | proprio | pendente |  |  |
| `src/core/engineCapabilityMatrix.js` | proprio | pendente |  |  |
| `src/core/engineDetector.js` | proprio | revisado | [ficha](docs/auditoria/04-deteccao-registro-cache.md) |  |
| `src/core/engineRegistry.js` | proprio | revisado | [ficha](docs/auditoria/04-deteccao-registro-cache.md) |  |
| `src/core/engineRoutingGuard.js` | proprio | pendente |  |  |
| `src/core/engineRuntimeTriad.js` | proprio | pendente |  |  |
| `src/core/evidenceModel.js` | proprio | pendente |  |  |
| `src/core/executableInfo.js` | proprio | pendente |  |  |
| `src/core/fastTextPipeline.js` | proprio | pendente |  |  |
| `src/core/fontCompatibilityEngine.js` | proprio | pendente |  |  |
| `src/core/formatAdapterRegistry.js` | proprio | pendente |  |  |
| `src/core/formatAwareOutput.js` | proprio | pendente |  |  |
| `src/core/gameEngine.js` | proprio | pendente |  |  |
| `src/core/gameMutationLock.js` | proprio | revisado | [ficha](docs/auditoria/02-nucleo-fluxo.md) |  |
| `src/core/gameObservation.js` | proprio | pendente |  |  |
| `src/core/gameRules.js` | proprio | pendente |  |  |
| `src/core/gameService.js` | proprio | revisado | [ficha](docs/auditoria/02-nucleo-fluxo.md) |  |
| `src/core/globalCircuitBreaker.js` | proprio | revisado | [ficha](docs/auditoria/04-deteccao-registro-cache.md) |  |
| `src/core/glossaryEngine.js` | proprio | pendente |  |  |
| `src/core/healthMonitor.js` | proprio | pendente |  |  |
| `src/core/hierarchicalGlossary.js` | proprio | pendente |  |  |
| `src/core/imageTextLayer.js` | proprio | pendente |  |  |
| `src/core/imageTranslationService.js` | proprio | pendente |  |  |
| `src/core/jobPersistence.js` | proprio | pendente |  |  |
| `src/core/jobSystem.js` | proprio | revisado | [ficha](docs/auditoria/02-nucleo-fluxo.md) |  |
| `src/core/layoutAnalyzer.js` | proprio | pendente |  |  |
| `src/core/legacyGameRestore.js` | proprio | pendente |  |  |
| `src/core/libraryDiscovery.js` | proprio | pendente |  |  |
| `src/core/localDictionaryProvider.js` | proprio | pendente |  |  |
| `src/core/logDeduplicator.js` | proprio | pendente |  |  |
| `src/core/multiLevelCache.js` | proprio | pendente |  |  |
| `src/core/nonGameDocuments.js` | proprio | pendente |  |  |
| `src/core/outputProvider.js` | proprio | pendente |  |  |
| `src/core/ownedProcess.js` | proprio | pendente |  |  |
| `src/core/ownedProcessRegistry.js` | proprio | trecho corrigido | [ficha](docs/auditoria/achados.md) | leitura do início do processo usada pela trava e pelo teste de processos (A-03, A-29) |
| `src/core/partialApply.js` | proprio | revisado | [ficha](docs/auditoria/02-nucleo-fluxo.md) |  |
| `src/core/patchInstaller.js` | proprio | pendente |  |  |
| `src/core/performanceMonitor.js` | proprio | pendente |  |  |
| `src/core/performanceProfiler.js` | proprio | pendente |  |  |
| `src/core/placeholderIntegrityValidator.js` | proprio | pendente |  |  |
| `src/core/pluginSafePatcher.js` | proprio | pendente |  |  |
| `src/core/pluginSdk.js` | proprio | pendente |  |  |
| `src/core/priorityQueue.js` | proprio | pendente |  |  |
| `src/core/providerErrorClassifier.js` | proprio | revisado | [ficha](docs/auditoria/04-deteccao-registro-cache.md) | A-20 |
| `src/core/providerGateway.js` | proprio | revisado | [ficha](docs/auditoria/04-deteccao-registro-cache.md) |  |
| `src/core/providerHttp.js` | proprio | revisado | [ficha](docs/auditoria/04-deteccao-registro-cache.md) | A-19 corrigido |
| `src/core/providerProfiles.js` | proprio | pendente |  |  |
| `src/core/providerRateLimiter.js` | proprio | pendente |  |  |
| `src/core/qaEngine.js` | proprio | revisado | [ficha](docs/auditoria/03-nucleo-qualidade.md) |  |
| `src/core/queueStarvationManager.js` | proprio | pendente |  |  |
| `src/core/realGameWorkflow.js` | proprio | pendente |  |  |
| `src/core/realProviderBenchmark.js` | proprio | pendente |  |  |
| `src/core/realTranslationWorkflow.js` | proprio | pendente |  |  |
| `src/core/runtimeLogCollector.js` | proprio | pendente |  |  |
| `src/core/runtimeProbe.js` | proprio | pendente |  |  |
| `src/core/runtimeSessionManager.js` | proprio | pendente |  |  |
| `src/core/runtimeTextManager.js` | proprio | pendente |  |  |
| `src/core/runtimeWatchdog.js` | proprio | pendente |  |  |
| `src/core/screenCapture.js` | proprio | pendente |  |  |
| `src/core/screenDiff.js` | proprio | pendente |  |  |
| `src/core/scriptDetector.js` | proprio | pendente |  |  |
| `src/core/selfTest.js` | proprio | pendente |  |  |
| `src/core/shutdownCoordinator.js` | proprio | pendente |  |  |
| `src/core/speedBenchmark.js` | proprio | pendente |  |  |
| `src/core/stagingPolicy.js` | proprio | pendente |  |  |
| `src/core/strategyPlanner.js` | proprio | pendente |  |  |
| `src/core/structuredJsonTranslation.js` | proprio | pendente |  |  |
| `src/core/structuredLogger.js` | proprio | pendente |  |  |
| `src/core/subtitleSystem.js` | proprio | pendente |  |  |
| `src/core/syntheticBenchmark.js` | proprio | pendente |  |  |
| `src/core/textCaptureQuality.js` | proprio | pendente |  |  |
| `src/core/textChunker.js` | proprio | trecho corrigido | [ficha](docs/auditoria/achados.md) | gramática única de marcador (A-27) |
| `src/core/textClassifier.js` | proprio | pendente |  |  |
| `src/core/textObjectIdentity.js` | proprio | pendente |  |  |
| `src/core/textProvenance2.js` | proprio | pendente |  |  |
| `src/core/textStabilizer.js` | proprio | pendente |  |  |
| `src/core/transactionJournal.js` | proprio | trecho corrigido | [ficha](docs/auditoria/achados.md) | journal grava a pasta da cópia pré-gravação (A-30) |
| `src/core/translationAccounting.js` | proprio | revisado | [ficha](docs/auditoria/03-nucleo-qualidade.md) |  |
| `src/core/translationCertificate.js` | proprio | revisado | [ficha](docs/auditoria/03-nucleo-qualidade.md) |  |
| `src/core/translationContext.js` | proprio | pendente |  |  |
| `src/core/translationEditorCore.js` | proprio | pendente |  |  |
| `src/core/translationLayoutValidator.js` | proprio | pendente |  |  |
| `src/core/translationMemory.js` | proprio | revisado | [ficha](docs/auditoria/04-deteccao-registro-cache.md) |  |
| `src/core/translationMemory3.js` | proprio | pendente |  |  |
| `src/core/translationPatchFormat.js` | proprio | pendente |  |  |
| `src/core/translationPatchSchema.js` | proprio | pendente |  |  |
| `src/core/translationPipeline.js` | proprio | revisado | [ficha](docs/auditoria/02-nucleo-fluxo.md) |  |
| `src/core/translationProvider.js` | proprio | pendente |  |  |
| `src/core/translationQuality.js` | proprio | revisado | [ficha](docs/auditoria/03-nucleo-qualidade.md) |  |
| `src/core/translationQueue.js` | proprio | pendente |  |  |
| `src/core/translationResult.js` | proprio | pendente |  |  |
| `src/core/translationRouter.js` | proprio | pendente |  |  |
| `src/core/translationRuntimeRouter.js` | proprio | pendente |  |  |
| `src/core/translationSession.js` | proprio | pendente |  |  |
| `src/core/translationStateMachine.js` | proprio | pendente |  |  |
| `src/core/translationUnit.js` | proprio | pendente |  |  |
| `src/core/universalTokenEngine.js` | proprio | pendente |  |  |
| `src/core/untranslatedDetector.js` | proprio | pendente |  |  |
| `src/core/visibleTextVerifier.js` | proprio | pendente |  |  |
| `src/core/visualQAEngine.js` | proprio | pendente |  |  |

### src/diagnostics (7)

| Arquivo | Categoria | Estado | Ficha | Nota |
|---|---|---|---|---|
| `src/diagnostics/errorAnalyzer.js` | proprio | pendente |  |  |
| `src/diagnostics/errorRegistry.json` | proprio | pendente |  |  |
| `src/diagnostics/executableAnalyzer.js` | proprio | pendente |  |  |
| `src/diagnostics/logIntelligence.js` | proprio | pendente |  |  |
| `src/diagnostics/logParsers.js` | proprio | pendente |  |  |
| `src/diagnostics/processInspector.js` | proprio | pendente |  |  |
| `src/diagnostics/universalGameIntelligence.js` | proprio | pendente |  |  |

### src/discovery (6)

| Arquivo | Categoria | Estado | Ficha | Nota |
|---|---|---|---|---|
| `src/discovery/discoveryExperimentEngine.js` | proprio | pendente |  |  |
| `src/discovery/gameCompatibilityPassport.js` | proprio | pendente |  |  |
| `src/discovery/renpyAppDataResolver.js` | proprio | pendente |  |  |
| `src/discovery/textProvenanceGraph.js` | proprio | pendente |  |  |
| `src/discovery/universalDiscoveryEngine.js` | proprio | pendente |  |  |
| `src/discovery/unknownGameTriage.js` | proprio | pendente |  |  |

### src/engines (75)

| Arquivo | Categoria | Estado | Ficha | Nota |
|---|---|---|---|---|
| `src/engines/baseEngineHandler.js` | proprio | pendente |  |  |
| `src/engines/cocos/cocos2dxAdapter.js` | proprio | em análise | [ficha](docs/auditoria/achados.md) | apply/rollback revisados e corrigidos (A-01, A-02, A-07, A-08, A-13, A-14); ficha completa pendente |
| `src/engines/cocos/cocosCreatorAdapter.js` | proprio | em análise | [ficha](docs/auditoria/achados.md) | apply/rollback revisados e corrigidos (A-01, A-02, A-07, A-08, A-13, A-14); ficha completa pendente |
| `src/engines/cocos/compiledLocalization.js` | proprio | trecho corrigido | [ficha](docs/auditoria/achados.md) | temporário removido em falha (A-24) |
| `src/engines/cocos/pixelGameProject.js` | proprio | pendente |  |  |
| `src/engines/cocos/pixelGameResources.js` | proprio | pendente |  |  |
| `src/engines/cocos/serializedLabels.js` | proprio | trecho corrigido | [ficha](docs/auditoria/achados.md) | temporário removido em falha (A-24) |
| `src/engines/construct/constructAdapter.js` | proprio | pendente |  |  |
| `src/engines/defold/defoldAdapter.js` | proprio | em análise | [ficha](docs/auditoria/achados.md) | apply/rollback revisados e corrigidos (A-01, A-02, A-07, A-08, A-13, A-14); ficha completa pendente |
| `src/engines/electron/asarRepacker.js` | proprio | pendente |  |  |
| `src/engines/electron/asarUtil.js` | proprio | pendente |  |  |
| `src/engines/electron/electronAdapter.js` | proprio | em análise | [ficha](docs/auditoria/achados.md) | apply/rollback revisados e corrigidos (A-01, A-02, A-07, A-08, A-13, A-14); ficha completa pendente |
| `src/engines/electron/electronArchiveProvider.js` | proprio | pendente |  |  |
| `src/engines/electron/electronBridge.js` | proprio | pendente |  |  |
| `src/engines/electron/electronDOMProvider.js` | proprio | pendente |  |  |
| `src/engines/electron/electronRuntimeBridge.js` | proprio | pendente |  |  |
| `src/engines/gamemaker/gameMakerAdapter.js` | proprio | em análise | [ficha](docs/auditoria/achados.md) | apply/rollback revisados e corrigidos (A-01, A-02, A-07, A-08, A-13, A-14); ficha completa pendente |
| `src/engines/gdevelop/gdevelopAdapter.js` | proprio | pendente |  |  |
| `src/engines/generic/genericAdapter.js` | proprio | em análise | [ficha](docs/auditoria/achados.md) | apply/rollback revisados e corrigidos (A-01, A-02, A-07, A-08, A-13, A-14); ficha completa pendente |
| `src/engines/generic/universalScanner.js` | proprio | pendente |  |  |
| `src/engines/godot/embeddedPck.js` | proprio | pendente |  |  |
| `src/engines/godot/godotAdapter.js` | proprio | pendente |  |  |
| `src/engines/godot/godotControlTextProvider.js` | proprio | pendente |  |  |
| `src/engines/godot/godotLocalizationProvider.js` | proprio | pendente |  |  |
| `src/engines/godot/godot_binary_scene.py` | proprio | pendente |  |  |
| `src/engines/godot/godot_bridge.py` | proprio | pendente |  |  |
| `src/engines/godot/godot_pck_parser.py` | proprio | pendente |  |  |
| `src/engines/renpy/adapter/renpyAdapter.js` | proprio | pendente |  |  |
| `src/engines/renpy/extractor/renpyExtractor.js` | proprio | pendente |  |  |
| `src/engines/renpy/injector/renpyInjector.js` | proprio | pendente |  |  |
| `src/engines/renpy/renpyAdapter.js` | proprio | pendente |  |  |
| `src/engines/renpy/renpyCommon.js` | proprio | pendente |  |  |
| `src/engines/renpy/renpyParser.js` | proprio | pendente |  |  |
| `src/engines/renpy/renpyProductionProvider.js` | proprio | pendente |  |  |
| `src/engines/renpy/renpyRuntimeBridge.js` | proprio | pendente |  |  |
| `src/engines/renpy/renpyV7Handler.js` | proprio | pendente |  |  |
| `src/engines/renpy/renpyV8Handler.js` | proprio | pendente |  |  |
| `src/engines/renpy/renpyWorkflow.js` | proprio | pendente |  |  |
| `src/engines/renpy/runtime/renpyRuntime.js` | proprio | pendente |  |  |
| `src/engines/renpy/translator/renpyTranslator.js` | proprio | pendente |  |  |
| `src/engines/renpy/validator/renpyValidator.js` | proprio | pendente |  |  |
| `src/engines/rollbackResult.js` | proprio | revisado | [ficha](docs/auditoria/02-nucleo-fluxo.md) |  |
| `src/engines/rpgmaker/installTextWrap.js` | proprio | pendente |  |  |
| `src/engines/rpgmaker/nativeTextData.js` | proprio | trecho corrigido | [ficha](docs/auditoria/achados.md) | temporário removido em falha (A-24) |
| `src/engines/rpgmaker/pluginTextData.js` | proprio | trecho corrigido | [ficha](docs/auditoria/achados.md) | temporário removido em falha (A-24) |
| `src/engines/rpgmaker/rgss3a_bridge.py` | proprio | pendente |  |  |
| `src/engines/rpgmaker/rgssAdapter.js` | proprio | pendente |  |  |
| `src/engines/rpgmaker/rpgMakerAdapter.js` | proprio | pendente |  |  |
| `src/engines/rpgmaker/rpgMakerMvMzHandler.js` | proprio | pendente |  |  |
| `src/engines/rpgmaker/rpgMakerPluginsFile.js` | proprio | pendente |  |  |
| `src/engines/rpgmaker/rpgMakerRubyHandler.js` | proprio | pendente |  |  |
| `src/engines/rpgmaker/rpgMakerRuntimeBridge.js` | proprio | pendente |  |  |
| `src/engines/unity/ManagedTextFlow.cs` | proprio | pendente |  |  |
| `src/engines/unity/cecil_bridge.ps1` | proprio | pendente |  |  |
| `src/engines/unity/test_asset_extract.py` | proprio | pendente |  |  |
| `src/engines/unity/unityAdapter.js` | proprio | pendente |  |  |
| `src/engines/unity/unityFrameworkMatrix.js` | proprio | pendente |  |  |
| `src/engines/unity/unityLocalizationPackageProvider.js` | proprio | pendente |  |  |
| `src/engines/unity/unityRuntimeCapabilityProbe.js` | proprio | pendente |  |  |
| `src/engines/unity/unityTextMeshProProvider.js` | proprio | pendente |  |  |
| `src/engines/unity/unityUGUIProvider.js` | proprio | pendente |  |  |
| `src/engines/unity/unity_asset_bridge.py` | proprio | pendente |  |  |
| `src/engines/unity/unity_i2.py` | proprio | pendente |  |  |
| `src/engines/unity/unity_inspector.py` | proprio | pendente |  |  |
| `src/engines/unity/unity_text_asset.py` | proprio | pendente |  |  |
| `src/engines/unity/unity_ui.py` | proprio | pendente |  |  |
| `src/engines/unity/unity_utage.py` | proprio | pendente |  |  |
| `src/engines/unreal/unrealAdapter.js` | proprio | em análise | [ficha](docs/auditoria/achados.md) | apply/rollback revisados e corrigidos (A-01, A-02, A-07, A-08, A-13, A-14); ficha completa pendente |
| `src/engines/unreal/unrealHandler.js` | proprio | pendente |  |  |
| `src/engines/unreal/unrealLocResProvider.js` | proprio | pendente |  |  |
| `src/engines/unreal/unrealLocalizationProvider.js` | proprio | pendente |  |  |
| `src/engines/unreal/unrealLocalizationWorkflow.js` | proprio | pendente |  |  |
| `src/engines/unreal/unrealStringTableProvider.js` | proprio | pendente |  |  |
| `src/engines/wolf/wolfAdapter.js` | proprio | pendente |  |  |
| `src/engines/wolf/wolf_data_bridge.py` | proprio | pendente |  |  |

### src/extractors (1)

| Arquivo | Categoria | Estado | Ficha | Nota |
|---|---|---|---|---|
| `src/extractors/extractor.js` | proprio | pendente |  |  |

### src/mediaExtractor (10)

| Arquivo | Categoria | Estado | Ficha | Nota |
|---|---|---|---|---|
| `src/mediaExtractor/BaseMediaExtractor.js` | proprio | pendente |  |  |
| `src/mediaExtractor/GenericMediaExtractor.js` | proprio | pendente |  |  |
| `src/mediaExtractor/RPGMakerMediaExtractor.js` | proprio | pendente |  |  |
| `src/mediaExtractor/RenPyMediaExtractor.js` | proprio | pendente |  |  |
| `src/mediaExtractor/UnityMediaExtractor.js` | proprio | pendente |  |  |
| `src/mediaExtractor/UnrealMediaExtractor.js` | proprio | pendente |  |  |
| `src/mediaExtractor/WolfRPGMediaExtractor.js` | proprio | pendente |  |  |
| `src/mediaExtractor/extract_rpa_helper.py` | proprio | pendente |  |  |
| `src/mediaExtractor/extract_unity_helper.py` | proprio | pendente |  |  |
| `src/mediaExtractor/index.js` | proprio | pendente |  |  |

### src/ocr (1)

| Arquivo | Categoria | Estado | Ficha | Nota |
|---|---|---|---|---|
| `src/ocr/ocrProvider.js` | proprio | pendente |  |  |

### src/providers (1)

| Arquivo | Categoria | Estado | Ficha | Nota |
|---|---|---|---|---|
| `src/providers/translationProviderRegistry.js` | proprio | pendente |  |  |

### src/runtime (6)

| Arquivo | Categoria | Estado | Ficha | Nota |
|---|---|---|---|---|
| `src/runtime/hookProvider.js` | proprio | pendente |  |  |
| `src/runtime/providers/runtimeProviders.js` | proprio | pendente |  |  |
| `src/runtime/runtimeEventBus.js` | proprio | pendente |  |  |
| `src/runtime/textFrameworkProvider.js` | proprio | pendente |  |  |
| `src/runtime/universalOverlay.js` | proprio | pendente |  |  |
| `src/runtime/universalRuntimeHost.js` | proprio | pendente |  |  |

### src/security (2)

| Arquivo | Categoria | Estado | Ficha | Nota |
|---|---|---|---|---|
| `src/security/sessionGuard.js` | proprio | pendente |  |  |
| `src/security/staticAssetPolicy.js` | proprio | pendente |  |  |

### src/services (5)

| Arquivo | Categoria | Estado | Ficha | Nota |
|---|---|---|---|---|
| `src/services/cache.js` | proprio | revisado | [ficha](docs/auditoria/04-deteccao-registro-cache.md) |  |
| `src/services/cheatServer.js` | proprio | pendente |  |  |
| `src/services/httpServer.js` | proprio | revisado | [ficha](docs/auditoria/07-servicos.md) |  |
| `src/services/rpcHandlers.js` | proprio | revisado | [ficha](docs/auditoria/08-rpc.md) | 70 handlers mapeados; escritas, remoções e processos lidos no contexto (A-15, A-22, A-23) |
| `src/services/rpcResponse.js` | proprio | pendente |  |  |

### src/signatures (6)

| Arquivo | Categoria | Estado | Ficha | Nota |
|---|---|---|---|---|
| `src/signatures/engines/signatures.json` | proprio | pendente |  |  |
| `src/signatures/packaging/signatures.json` | proprio | pendente |  |  |
| `src/signatures/renderers/signatures.json` | proprio | pendente |  |  |
| `src/signatures/runtimes/signatures.json` | proprio | pendente |  |  |
| `src/signatures/textSystems/signatures.json` | proprio | pendente |  |  |
| `src/signatures/uiFrameworks/signatures.json` | proprio | pendente |  |  |

### src/translation (10)

| Arquivo | Categoria | Estado | Ficha | Nota |
|---|---|---|---|---|
| `src/translation/extraction/buildUniverse.js` | proprio | revisado | [ficha](docs/auditoria/02-nucleo-fluxo.md) |  |
| `src/translation/extraction/reviewExtraction.js` | proprio | revisado | [ficha](docs/auditoria/02-nucleo-fluxo.md) |  |
| `src/translation/glossaryTerms.js` | proprio | revisado | [ficha](docs/auditoria/achados.md) | novo: regras do glossário (A-18) |
| `src/translation/googleAdaptiveBatch.js` | proprio | revisado | [ficha](docs/auditoria/05-traducao-lotes.md) |  |
| `src/translation/googleBatchPlanner.js` | proprio | revisado | [ficha](docs/auditoria/05-traducao-lotes.md) |  |
| `src/translation/offlineDisabled.js` | proprio | revisado | [ficha](docs/auditoria/01-entrada-cli.md) |  |
| `src/translation/papagoBatchPlan.js` | proprio | revisado | [ficha](docs/auditoria/05-traducao-lotes.md) |  |
| `src/translation/protectedTextRetry.js` | proprio | revisado | [ficha](docs/auditoria/05-traducao-lotes.md) |  |
| `src/translation/providerRotation.js` | proprio | revisado | [ficha](docs/auditoria/05-traducao-lotes.md) |  |
| `src/translation/translator.js` | proprio | revisado | [ficha](docs/auditoria/06-tradutor.md) | A-11, A-12, A-18 |

### src/utils (6)

| Arquivo | Categoria | Estado | Ficha | Nota |
|---|---|---|---|---|
| `src/utils/logger.js` | proprio | pendente |  |  |
| `src/utils/loggerManager.js` | proprio | pendente |  |  |
| `src/utils/pythonResolver.js` | proprio | pendente |  |  |
| `src/utils/replaceFile.js` | proprio | revisado | [ficha](docs/auditoria/achados.md) | novo: gravação temporária + rename (A-24) |
| `src/utils/resourceResolver.js` | proprio | pendente |  |  |
| `src/utils/utils.js` | proprio | pendente |  |  |

### tests (25)

| Arquivo | Categoria | Estado | Ficha | Nota |
|---|---|---|---|---|
| `tests/check_damage.js` | teste | pendente |  |  |
| `tests/check_e07.js` | teste | pendente |  |  |
| `tests/index.js` | teste | revisado |  | registro de suítes; 31 arquivos de teste existem fora do runner (A-17) |
| `tests/mv_full_regression.test.js` | teste | pendente |  |  |
| `tests/real_ui_certification_runner.js` | teste | pendente |  |  |
| `tests/renpy_variable_healing.test.js` | teste | pendente |  |  |
| `tests/run-lab-tests.js` | teste | pendente |  |  |
| `tests/stateBootstrap.js` | teste | pendente |  |  |
| `tests/test_adapters_live.js` | teste | pendente |  |  |
| `tests/test_core_detector.js` | teste | pendente |  |  |
| `tests/test_coverage_guarantor_and_cache_integrity.test.js` | teste | pendente |  |  |
| `tests/test_engine_detection.js` | teste | pendente |  |  |
| `tests/test_game_compatibility.js` | teste | pendente |  |  |
| `tests/test_kimochi_decrypt.js` | teste | pendente |  |  |
| `tests/test_multi_game_pipeline.js` | teste | pendente |  |  |
| `tests/test_one_game_gameplay.js` | teste | pendente |  |  |
| `tests/test_real_world_e2e_all_games.js` | teste | pendente |  |  |
| `tests/test_renpy_coverage_generalization.test.js` | teste | pendente |  |  |
| `tests/test_renpy_summertime_extraction.js` | teste | pendente |  |  |
| `tests/test_text_chunking_and_provider_resilience.test.js` | teste | pendente |  |  |
| `tests/test_toki_gameplay.js` | teste | pendente |  |  |
| `tests/test_translation_completeness_and_certificates.test.js` | teste | pendente |  |  |
| `tests/validate_mz_certification.js` | teste | pendente |  |  |
| `tests/validate_real_ui_certification.js` | teste | pendente |  |  |
| `tests/validate_renpy_certification.js` | teste | pendente |  |  |

### tests/fixtures (1)

| Arquivo | Categoria | Estado | Ficha | Nota |
|---|---|---|---|---|
| `tests/fixtures/runtime-fixture/fixture.js` | teste | pendente |  |  |

### tests/integration (1)

| Arquivo | Categoria | Estado | Ficha | Nota |
|---|---|---|---|---|
| `tests/integration/test_translation_providers.js` | teste | pendente |  |  |

### tests/manual (10)

| Arquivo | Categoria | Estado | Ficha | Nota |
|---|---|---|---|---|
| `tests/manual/imageQueueUi.py` | teste | pendente |  |  |
| `tests/manual/imageTranslationUi.py` | teste | pendente |  |  |
| `tests/manual/makeVisualOcrFixtures.py` | teste | pendente |  |  |
| `tests/manual/mzRuntimeFixture.html` | teste | pendente |  |  |
| `tests/manual/mzRuntimeFixture.js` | teste | pendente |  |  |
| `tests/manual/title_card_matrix.py` | teste | pendente |  |  |
| `tests/manual/visualLocalizationFixture.py` | teste | pendente |  |  |
| `tests/manual/visualMatrixUi.py` | teste | pendente |  |  |
| `tests/manual/visualOrientationUi.py` | teste | pendente |  |  |
| `tests/manual/visualRpgUi.py` | teste | pendente |  |  |

### tests/regression (62)

| Arquivo | Categoria | Estado | Ficha | Nota |
|---|---|---|---|---|
| `tests/regression/adaptive_concurrency.test.js` | teste | pendente |  |  |
| `tests/regression/bugs_regression.test.js` | teste | pendente |  |  |
| `tests/regression/cancellation_safety.test.js` | teste | pendente |  |  |
| `tests/regression/circuit_breaker_100_workers.test.js` | teste | pendente |  |  |
| `tests/regression/completion_state.test.js` | teste | pendente |  |  |
| `tests/regression/comprehensive_platform_audit.test.js` | teste | pendente |  |  |
| `tests/regression/engine_adapter_contract.test.js` | teste | pendente |  |  |
| `tests/regression/engine_detection.test.js` | teste | pendente |  |  |
| `tests/regression/engine_diagnostic_routing.test.js` | teste | pendente |  |  |
| `tests/regression/engine_launch_routing.test.js` | teste | pendente |  |  |
| `tests/regression/engine_routing_all_engines.test.js` | teste | pendente |  |  |
| `tests/regression/generalization.test.js` | teste | pendente |  |  |
| `tests/regression/godot_real_pipeline.test.js` | teste | pendente |  |  |
| `tests/regression/job_persistence_117k_realistic.test.js` | teste | pendente |  |  |
| `tests/regression/lab_phase3_real_apply.js` | teste | pendente |  |  |
| `tests/regression/log_deduplication.test.js` | teste | pendente |  |  |
| `tests/regression/multi_engine_isolation.test.js` | teste | pendente |  |  |
| `tests/regression/placeholder_preservation.test.js` | teste | pendente |  |  |
| `tests/regression/plugin_rollback.test.js` | teste | pendente |  |  |
| `tests/regression/plugin_runtime_translation.test.js` | teste | pendente |  |  |
| `tests/regression/plugin_safe_patch.test.js` | teste | pendente |  |  |
| `tests/regression/plugin_safe_patcher_integration.test.js` | teste | pendente |  |  |
| `tests/regression/plugin_string_extraction.test.js` | teste | pendente |  |  |
| `tests/regression/plugin_syntax_validation.test.js` | teste | pendente |  |  |
| `tests/regression/provider_bypass_prevention.test.js` | teste | pendente |  |  |
| `tests/regression/provider_circuit_half_open.test.js` | teste | pendente |  |  |
| `tests/regression/provider_error_classifier.test.js` | teste | pendente |  |  |
| `tests/regression/provider_failover.test.js` | teste | pendente |  |  |
| `tests/regression/provider_failover_strict.test.js` | teste | pendente |  |  |
| `tests/regression/provider_health.test.js` | teste | pendente |  |  |
| `tests/regression/provider_rate_limit_storm.test.js` | teste | pendente |  |  |
| `tests/regression/provider_resume.test.js` | teste | pendente |  |  |
| `tests/regression/rate_limit.test.js` | teste | pendente |  |  |
| `tests/regression/real_game_launch_smoke.test.js` | teste | pendente |  |  |
| `tests/regression/rgss_real_pipeline.test.js` | teste | pendente |  |  |
| `tests/regression/run-all-tests.js` | teste | pendente |  |  |
| `tests/regression/run-phase2-tests.js` | teste | pendente |  |  |
| `tests/regression/run-phase3-tests.js` | teste | pendente |  |  |
| `tests/regression/run-phase4a-tests.js` | teste | pendente |  |  |
| `tests/regression/run-phase5-tests.js` | teste | pendente |  |  |
| `tests/regression/run-phase5b-tests.js` | teste | pendente |  |  |
| `tests/regression/run-phase5c-tests.js` | teste | pendente |  |  |
| `tests/regression/run-phase6-tests.js` | teste | pendente |  |  |
| `tests/regression/run-phase7-tests.js` | teste | pendente |  |  |
| `tests/regression/run-phase8a-tests.js` | teste | pendente |  |  |
| `tests/regression/run-phase8b-tests.js` | teste | pendente |  |  |
| `tests/regression/run-phase9-tests.js` | teste | pendente |  |  |
| `tests/regression/run-product-runtime-test.js` | teste | pendente |  |  |
| `tests/regression/run-real-staged-game-test.js` | teste | pendente |  |  |
| `tests/regression/run_master_regression.js` | teste | pendente |  |  |
| `tests/regression/testPaths.js` | teste | pendente |  |  |
| `tests/regression/test_translation_qa_launch_bug.js` | teste | pendente |  |  |
| `tests/regression/translation_accounting.test.js` | teste | pendente |  |  |
| `tests/regression/translation_accounting_realistic.test.js` | teste | pendente |  |  |
| `tests/regression/translation_resume.test.js` | teste | pendente |  |  |
| `tests/regression/translation_speed.test.js` | teste | pendente |  |  |
| `tests/regression/unit_of_count_consistency.test.js` | teste | pendente |  |  |
| `tests/regression/unity_code_protector.test.js` | teste | pendente |  |  |
| `tests/regression/unity_comprehensive_suite.js` | teste | pendente |  |  |
| `tests/regression/unity_managed_and_rgss3a.test.js` | teste | pendente |  |  |
| `tests/regression/unity_real_pipeline.test.js` | teste | pendente |  |  |
| `tests/regression/wolf_real_pipeline.test.js` | teste | pendente |  |  |

### tests/security (7)

| Arquivo | Categoria | Estado | Ficha | Nota |
|---|---|---|---|---|
| `tests/security/frontendPolicy.test.js` | teste | pendente |  |  |
| `tests/security/http_rpc_security.test.js` | teste | pendente |  |  |
| `tests/security/index.js` | teste | pendente |  |  |
| `tests/security/owned_process_security.test.js` | teste | pendente |  |  |
| `tests/security/renpyArchiveSafety.test.js` | teste | pendente |  |  |
| `tests/security/renpyArchiveSafety.test.py` | teste | pendente |  |  |
| `tests/security/xss_ui.test.js` | teste | pendente |  |  |

### tests/unit (119)

| Arquivo | Categoria | Estado | Ficha | Nota |
|---|---|---|---|---|
| `tests/unit/adapterBackupGate.test.js` | teste | revisado | [ficha](docs/auditoria/achados.md) | novo (A-01, A-02) |
| `tests/unit/adapterReview.test.js` | teste | pendente |  |  |
| `tests/unit/adapterRuntimeContract.test.js` | teste | pendente |  |  |
| `tests/unit/anthropicProviderConfig.test.js` | teste | pendente |  |  |
| `tests/unit/applyContainmentAlias.test.js` | teste | pendente |  |  |
| `tests/unit/applyContract.test.js` | teste | pendente |  |  |
| `tests/unit/applyPathContainment.test.js` | teste | pendente |  |  |
| `tests/unit/applyTransaction.test.js` | teste | pendente |  |  |
| `tests/unit/applyVerification.test.js` | teste | pendente |  |  |
| `tests/unit/auditContracts.test.js` | teste | pendente |  |  |
| `tests/unit/auditTranslationContracts.test.js` | teste | pendente |  |  |
| `tests/unit/automationCli.test.js` | teste | pendente |  |  |
| `tests/unit/backgroundJobLifecycle.test.js` | teste | pendente |  |  |
| `tests/unit/backupSessionIntegrity.test.js` | teste | pendente |  |  |
| `tests/unit/backupSessionOrder.test.js` | teste | pendente |  |  |
| `tests/unit/cacheDurability.test.js` | teste | pendente |  |  |
| `tests/unit/certificateCoherence.test.js` | teste | pendente |  |  |
| `tests/unit/cheatRoundTrip.test.js` | teste | pendente |  |  |
| `tests/unit/cheatServerContract.test.js` | teste | pendente |  |  |
| `tests/unit/cocosCompiledLocalization.test.js` | teste | pendente |  |  |
| `tests/unit/cocosSerializedLabels.test.js` | teste | pendente |  |  |
| `tests/unit/compatibilityEvidence.test.js` | teste | pendente |  |  |
| `tests/unit/compatibilityRepair.test.js` | teste | pendente |  |  |
| `tests/unit/constructTransaction.test.js` | teste | pendente |  |  |
| `tests/unit/coverageTruth.test.js` | teste | pendente |  |  |
| `tests/unit/deleteGameCacheScope.test.js` | teste | pendente |  |  |
| `tests/unit/displayTextClassification.test.js` | teste | pendente |  |  |
| `tests/unit/electronExtractNoWrite.test.js` | teste | pendente |  |  |
| `tests/unit/endToEndFlows.test.js` | teste | pendente |  |  |
| `tests/unit/engineAndRollback.test.js` | teste | pendente |  |  |
| `tests/unit/engineDetectionEvidence.test.js` | teste | pendente |  |  |
| `tests/unit/englishStartup.test.js` | teste | pendente |  |  |
| `tests/unit/executableCompatibility.test.js` | teste | pendente |  |  |
| `tests/unit/explicitProviderChoice.test.js` | teste | pendente |  |  |
| `tests/unit/gameMutationLockRecovery.test.js` | teste | pendente |  |  |
| `tests/unit/gameObservation.test.js` | teste | pendente |  |  |
| `tests/unit/godotPckHeader.test.js` | teste | pendente |  |  |
| `tests/unit/godotPckHeader.test.py` | teste | pendente |  |  |
| `tests/unit/googleAdaptiveBatch.test.js` | teste | pendente |  |  |
| `tests/unit/googleProviderFailureModes.test.js` | teste | pendente |  |  |
| `tests/unit/hookLifecycle.test.js` | teste | pendente |  |  |
| `tests/unit/identityReprocessCycle.test.js` | teste | pendente |  |  |
| `tests/unit/imageTranslation.test.js` | teste | pendente |  |  |
| `tests/unit/legacyGameRestore.test.js` | teste | pendente |  |  |
| `tests/unit/missingSentenceQuality.test.js` | teste | pendente |  |  |
| `tests/unit/nativeMessageBlocks.test.js` | teste | pendente |  |  |
| `tests/unit/nonGameInputs.test.js` | teste | pendente |  |  |
| `tests/unit/offlineDisabled.test.js` | teste | pendente |  |  |
| `tests/unit/packedContentDiagnostics.test.js` | teste | pendente |  |  |
| `tests/unit/partialApplicationPolicy.test.js` | teste | pendente |  |  |
| `tests/unit/partialWriteReport.test.js` | teste | pendente |  |  |
| `tests/unit/persistentProviderPause.test.js` | teste | pendente |  |  |
| `tests/unit/pipelineLanguageSelection.test.js` | teste | pendente |  |  |
| `tests/unit/pipelineOutcome.test.js` | teste | pendente |  |  |
| `tests/unit/pipelineTransaction.test.js` | teste | pendente |  |  |
| `tests/unit/pixelGameProject.test.js` | teste | pendente |  |  |
| `tests/unit/placeholderInputTypes.test.js` | teste | pendente |  |  |
| `tests/unit/placeholderMultiplicity.test.js` | teste | pendente |  |  |
| `tests/unit/pluginLabelsAndBatching.test.js` | teste | pendente |  |  |
| `tests/unit/portablePackage.test.js` | teste | pendente |  |  |
| `tests/unit/projectCleanup.test.js` | teste | pendente |  |  |
| `tests/unit/providerClassifierStatus.test.js` | teste | pendente |  |  |
| `tests/unit/providerContract.test.js` | teste | pendente |  |  |
| `tests/unit/providerFalseSuccess.test.js` | teste | pendente |  |  |
| `tests/unit/providerGatewayEnforcement.test.js` | teste | pendente |  |  |
| `tests/unit/providerPauseResume.test.js` | teste | pendente |  |  |
| `tests/unit/providerRateLimitSemantics.test.js` | teste | pendente |  |  |
| `tests/unit/providerRequestSize.test.js` | teste | revisado | [ficha](docs/auditoria/achados.md) | novo (A-19) |
| `tests/unit/providerRotation.test.js` | teste | pendente |  |  |
| `tests/unit/qaDecisionBranches.test.js` | teste | pendente |  |  |
| `tests/unit/recoveryEvidence.test.js` | teste | pendente |  |  |
| `tests/unit/registryInitialization.test.js` | teste | pendente |  |  |
| `tests/unit/renpy/extractor.test.js` | teste | pendente |  |  |
| `tests/unit/renpy/heal_variables.test.js` | teste | pendente |  |  |
| `tests/unit/renpy/injector.test.js` | teste | pendente |  |  |
| `tests/unit/renpy/run_all.js` | teste | pendente |  |  |
| `tests/unit/renpy/runtime.test.js` | teste | pendente |  |  |
| `tests/unit/renpy/translator.test.js` | teste | pendente |  |  |
| `tests/unit/renpy/validator.test.js` | teste | pendente |  |  |
| `tests/unit/renpyInterfaceLabels.test.js` | teste | pendente |  |  |
| `tests/unit/renpyPercentEscaping.test.js` | teste | pendente |  |  |
| `tests/unit/rpcHonesty.test.js` | teste | pendente |  |  |
| `tests/unit/rpcPartialRestore.test.js` | teste | pendente |  |  |
| `tests/unit/rubyMarshalCodec.test.js` | teste | pendente |  |  |
| `tests/unit/rubyMarshalCodec.test.py` | teste | pendente |  |  |
| `tests/unit/runnerRegistry.test.js` | teste | pendente |  |  |
| `tests/unit/runnerStateIsolation.test.js` | teste | pendente |  |  |
| `tests/unit/runtimeAuditRegression.test.js` | teste | pendente |  |  |
| `tests/unit/runtimeCapabilityEvidence.test.js` | teste | pendente |  |  |
| `tests/unit/shutdownHttp.test.js` | teste | pendente |  |  |
| `tests/unit/shutdownLifecycle.test.js` | teste | pendente |  |  |
| `tests/unit/stagingAuditSafety.test.js` | teste | pendente |  |  |
| `tests/unit/startupRecovery.test.js` | teste | pendente |  |  |
| `tests/unit/structuredWebLocalization.test.js` | teste | pendente |  |  |
| `tests/unit/successInvariant.test.js` | teste | pendente |  |  |
| `tests/unit/targetLanguageContract.test.js` | teste | pendente |  |  |
| `tests/unit/textReplacementSafety.test.js` | teste | revisado | [ficha](docs/auditoria/achados.md) | novo (A-07, A-08) |
| `tests/unit/textToGame.test.js` | teste | pendente |  |  |
| `tests/unit/translationCancellation.test.js` | teste | pendente |  |  |
| `tests/unit/translationCertificate.test.js` | teste | pendente |  |  |
| `tests/unit/translationIdentity.test.js` | teste | pendente |  |  |
| `tests/unit/translationMemoryBatch.test.js` | teste | pendente |  |  |
| `tests/unit/translationMemoryLanguages.test.js` | teste | pendente |  |  |
| `tests/unit/translationRepetition.test.js` | teste | pendente |  |  |
| `tests/unit/txBackupRecovery.test.js` | teste | pendente |  |  |
| `tests/unit/uiControlContracts.test.js` | teste | pendente |  |  |
| `tests/unit/uiFrontendDefaults.test.js` | teste | pendente |  |  |
| `tests/unit/uiHealth.test.js` | teste | pendente |  |  |
| `tests/unit/uiLanguage.test.js` | teste | pendente |  |  |
| `tests/unit/uiWiring.test.js` | teste | pendente |  |  |
| `tests/unit/unityAutoTranslatorVerify.test.js` | teste | pendente |  |  |
| `tests/unit/unityLocalizationEncoding.test.js` | teste | pendente |  |  |
| `tests/unit/unityLocalizationEncoding.test.py` | teste | pendente |  |  |
| `tests/unit/unityManagedTextFlow.test.js` | teste | pendente |  |  |
| `tests/unit/universeCount.test.js` | teste | pendente |  |  |
| `tests/unit/unrealApplyHonesty.test.js` | teste | revisado | [ficha](docs/auditoria/achados.md) | stub de backup alinhado ao contrato real |
| `tests/unit/unrealLocResFormat.test.js` | teste | pendente |  |  |
| `tests/unit/unspacedUnicodeText.test.js` | teste | pendente |  |  |
| `tests/unit/wolfRecoveryIntegrity.test.js` | teste | pendente |  |  |

### third-party/RPG-Maker-MV-MZ-Cheat-UI-Plugin-1.0.3 (47)

47 arquivos (terceiro), registrados em grupo.

### third-party/licenses (1)

| Arquivo | Categoria | Estado | Ficha | Nota |
|---|---|---|---|---|
| `third-party/licenses/THIRD_PARTY_LICENSES.md` | terceiro | registrado (grupo) |  |  |

### third-party/python (11)

11 arquivos (terceiro), registrados em grupo.

### tools (23)

| Arquivo | Categoria | Estado | Ficha | Nota |
|---|---|---|---|---|
| `tools/audit-rpgmaker-pending.js` | proprio | pendente |  |  |
| `tools/audit_pixel_project.js` | proprio | pendente |  |  |
| `tools/capture_game.js` | proprio | pendente |  |  |
| `tools/check_loading.js` | proprio | pendente |  |  |
| `tools/check_map.js` | proprio | pendente |  |  |
| `tools/cleanup_project.js` | proprio | pendente |  |  |
| `tools/cli-compat.js` | proprio | pendente |  |  |
| `tools/document_project.py` | proprio | pendente |  |  |
| `tools/interact_game.js` | proprio | pendente |  |  |
| `tools/inventory.js` | proprio | pendente |  |  |
| `tools/package_release.js` | proprio | pendente |  |  |
| `tools/patchRollout.js` | proprio | pendente |  |  |
| `tools/patchStaging.js` | proprio | pendente |  |  |
| `tools/qa_browser_runner.js` | proprio | pendente |  |  |
| `tools/repoLint.js` | proprio | pendente |  |  |
| `tools/reprocessIdentity.js` | proprio | pendente |  |  |
| `tools/restore_rpgmaker.py` | proprio | pendente |  |  |
| `tools/run-phase7-real-lab.js` | proprio | pendente |  |  |
| `tools/run-pipeline-cli.js` | proprio | pendente |  |  |
| `tools/successAudit.js` | proprio | pendente |  |  |
| `tools/test_coverage.js` | proprio | pendente |  |  |
| `tools/translate-locres.js` | proprio | pendente |  |  |
| `tools/universal_rpgmaker_gameplay_runner.js` | proprio | pendente |  |  |

### tools/maintenance (2)

| Arquivo | Categoria | Estado | Ficha | Nota |
|---|---|---|---|---|
| `tools/maintenance/cleanup_project.js` | proprio | pendente |  |  |
| `tools/maintenance/project_cleanup.py` | proprio | pendente |  |  |

### ui (8)

| Arquivo | Categoria | Estado | Ficha | Nota |
|---|---|---|---|---|
| `ui/OpenTranslator.png` | binario | registrado (grupo) |  |  |
| `ui/UltraTranslateOverlay.js` | proprio | pendente |  |  |
| `ui/app.js` | proprio | trecho corrigido | [ficha](docs/auditoria/achados.md) | mensagens por outcome, opção do genérico, aviso do cache (A-05, A-09, A-22) |
| `ui/favicon.ico` | binario | registrado (grupo) |  |  |
| `ui/i18n.js` | proprio | trecho corrigido | [ficha](docs/auditoria/achados.md) | traduções PT das mensagens novas |
| `ui/imageTranslation.js` | proprio | pendente |  |  |
| `ui/index.html` | proprio | pendente |  |  |
| `ui/xssGuard.js` | proprio | pendente |  |  |

### ui/NotoSans (1)

| Arquivo | Categoria | Estado | Ficha | Nota |
|---|---|---|---|---|
| `ui/NotoSans/cjk/NotoSansCJKsc-Regular.otf` | terceiro | registrado (grupo) |  |  |

### ui/rawres (1)

| Arquivo | Categoria | Estado | Ficha | Nota |
|---|---|---|---|---|
| `ui/rawres/notdef.ttf` | binario | registrado (grupo) |  |  |

### ui/styles (3)

| Arquivo | Categoria | Estado | Ficha | Nota |
|---|---|---|---|---|
| `ui/styles/base.css` | proprio | pendente |  |  |
| `ui/styles/image-translation.css` | proprio | pendente |  |  |
| `ui/styles/layout.css` | proprio | pendente |  |  |
