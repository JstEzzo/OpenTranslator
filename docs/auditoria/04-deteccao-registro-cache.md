# Fichas — detecção de engine, registro de adaptadores, cache e acesso a provedores

Legenda: **L** leitura completa; **G** grafo de `require`; **T** teste executado. IDs A-xx em [achados.md](achados.md).

---

## `src/core/engineDetector.js` (781 linhas)

- **Finalidade:** olhar a pasta (ou o `.exe`) e dizer qual engine é, com versão, confiança, evidências, avisos e capacidades. Não lê textos do jogo; lê só nomes de arquivos e cabeçalhos binários (até 512 KB do `.exe`, 256 bytes do `globalgamemanagers`, 6 bytes do `data.rbpack`).
- **Quem chama:** pipeline (`dryRun`/`run`), `baseEngineAdapter.detect`, `gameService`, `rpcHandlers`, CLI de inspeção (G).
- **Saída:** objeto `{engine, engineVersion, architecture, confidence, evidence, warnings, capabilities, detectedSubdir?, protectedArchive?, noGame?}`. Não grava em disco.
- **Ordem de decisão** (a primeira que casar vence): Ren'Py → RPG Maker MV/MZ (inclui `package.nw`) → Cocos Creator dentro de Electron → Electron → RGSS (XP/VX/VX Ace) → Unity (IL2CPP/Mono/genérico) → Wolf → Tyrano → Kirikiri → subpastas (recursivo) → Godot → Unreal → GameMaker → Construct → Defold → Cocos → GDevelop → Bakin (bloqueado) → genérico.

| Linhas | O que o trecho faz | Como foi verificado | Problema encontrado |
|---|---|---|---|
| 1-16 | Imports e arquitetura do `.exe`. | L | — |
| 21-42 | `checkBinarySignatures`: procura termos em UTF-8/UTF-16 nos primeiros 512 KB. | L | — |
| 49-77 | Caminho inexistente → `unknown`; pasta → primeiro `.exe` que não é desinstalador. | L | — |
| 79-112 | Arquitetura; lista a raiz; pasta sem arquivo até 3 níveis → `noGame`. | L | — |
| 117-199 | Ren'Py: `game/` (ou subpasta com `game`/`renpy`) + `.rpy/.rpyc/.rpa`, `renpy/`, `lib/` ou `tl/`; versão pelo runtime Python. | L | — |
| 204-255 | RPG Maker MV/MZ: `System.json` ou núcleo `rmmz_core.js`/`rpg_core.js`; versão pela constante `RPGMAKER_VERSION`; `game.dcp` sem `System.json` → `protectedArchive`. | L, T | — |
| 260-293 | Cocos Creator dentro de Electron; Electron por `app.asar` ou assinaturas Chromium. | L | — |
| 298-353 | RGSS por extensões de pacote/dados e DLLs. | L | — |
| 358-468 | Unity: `UnityPlayer.dll`/`*_Data`; IL2CPP ou Mono; versão pelo `ProductVersion` do `UnityPlayer.dll` (o campo serializado só vira evidência). | L | A condição `hasDataFolder && hasGameExe` aceita qualquer pasta terminada em `_data` com um `.exe` (suspeita de falso positivo, baixa). |
| 473-492 | Wolf: `data.wolf`, `Data/BasicData` ou DLL. | L | — |
| 497-515 | Tyrano. | L | Sem adaptador próprio: ver A-09. |
| 520-540 | Kirikiri 2/Z por `.xp3` e assinatura no `.exe`. | L | Sem adaptador próprio: ver A-09. |
| 543-554 | Subpastas: para cada subpasta com marcadores, detecta de novo e devolve se não for genérico. | L | `fs.readdirSync(sub)` sem `try`: uma subpasta sem permissão de leitura derruba a detecção inteira (suspeita, A-10). |
| 559-592 | Godot por PCK embutido/avulso, `project.godot` ou nome com "godot" (confiança 0,55). | L, T `godotPckHeader` | — |
| 597-621 | Unreal por pasta `Engine`, `.uproject`, `Content/Paks` ou `Content/Localization`. | L | Qualquer pasta ou arquivo chamado `engine` na raiz basta; vem antes de GameMaker, Construct, Defold, Cocos e GDevelop (suspeita, A-10). |
| 627-715 | GameMaker, Construct, Defold, Cocos (Creator/2d-x/Pixel Game Maker) e GDevelop por arquivos-marca. | L | — |
| 723-749 | Bakin: assinatura `BKNPAK` → bloqueado (`protectedArchive`). | L | — |
| 754-777 | Genérico, confiança 0,20; export. | L | — |

---

## `src/core/engineRegistry.js` (93 linhas)

- **Finalidade:** registro único dos 15 adaptadores e escolha do adaptador para uma detecção.
- **Quem chama:** pipeline, `gameService`, `rpcHandlers`, CLI e testes (G).

| Linhas | O que o trecho faz | Como foi verificado | Problema encontrado |
|---|---|---|---|
| 9-27 | `register`, `get`, `getAll`. | L | — |
| 29-55 | `resolveAdapter`: id exato; aliases mv/mz/rgss → rpgmaker, renpy, krkrz → krkr, cocos → cocos_creator; **qualquer outro id → genérico**. | L, T `engineAndRollback` | `tyrano`, `krkr`, `krkrz` (não há adaptador `krkr` registrado) e `unknown` vão em silêncio para o adaptador genérico (A-09). |
| 58-93 | Instancia e registra os adaptadores; exporta a instância e a classe. | L, G | — |

---

## `src/core/baseEngineAdapter.js` (297 linhas)

- **Finalidade:** contrato comum dos adaptadores (detectar, inspecionar, capacidades, extrair, preparar, restaurar marcadores, validar, aplicar, empacotar, abrir, desfazer, diagnosticar).
- **Quem chama:** herdado por todos os adaptadores em `src/engines/` (G).

| Linhas | O que o trecho faz | Como foi verificado | Problema encontrado |
|---|---|---|---|
| 9-62 | Construtor e `detect` (compara o id do adaptador com a detecção; o genérico sempre "casa"). | L | — |
| 69-117 | `inspect`, capacidades e declaração padrão (tudo falso, exceto OCR e backup). | L | — |
| 125-149 | `extract` obrigatório (lança erro); `extractResources` vazio com sucesso. | L | — |
| 158-194 | `prepareTranslation` e `restorePlaceholders` via `codeProtector`. | L | — |
| 203-240 | `validate` sempre válido; `apply` e `rollback` obrigatórios; `package`/`launch` respondem sucesso sem fazer nada. | L | `launch` devolve `success:true` sem abrir nada, mas o produto abre jogos pelo `GameLauncher`, não por aqui (sem efeito). |
| 245-293 | `getDiagnostics`: prontidão e estratégia recomendada. | L | — |
| 296-297 | Exports. | L | — |

---

## `src/core/providerGateway.js` (106 linhas)

- **Finalidade:** porta única para pedidos aos tradutores: fila por provedor (Papago 1 s, Bing 0,5 s, Google 3 s × pressão de 429 ou pelo tamanho do texto), disjuntor (circuit breaker) e cancelamento no desligamento.
- **Quem chama:** `translator.js`, `providerHttp.js` (G).

| Linhas | O que o trecho faz | Como foi verificado | Problema encontrado |
|---|---|---|---|
| 11-22 | Erro de bloqueio pelo disjuntor. | L | — |
| 25-43 | Fila serial de Papago/Bing com intervalo mínimo; um erro não trava a fila (`then(() => {}, () => {})`). | L, T `gatewayEnforcement` | — |
| 44-65 | Fila do Google com espaçamento adaptativo (até 5× após 429 seguidos, ou 1 s por 200 caracteres). | L, T `googleAdaptiveBatch` | — |
| 69-98 | Execução: cancela no desligamento; registra início, sucesso ou erro classificado (HTTP ≥ 400 ou 302 contam como erro). | L, T `providerFalseSuccess` | — |
| 100-106 | `canExecute` e exports. | L | — |

---

## `src/services/cache.js` (667 linhas)

- **Finalidade:** cache global de traduções (SQLite `data/global_cache.db` em WAL, com reserva JSON `global_trans_cache.json`), dicionário comum, glossário e configuração `data/openT.json`.
- **Grava em disco:** `data/global_cache.db`, `data/global_trans_cache.json(.bak)`, `data/glossary.json`, `data/openT.json` (gravação atômica: arquivo temporário + `fsync` + `rename` + releitura).
- **Quem chama:** pipeline, `translationMemory`, `coverageGuarantor`, `rpcHandlers`, `server.js`, `translator` (G).

| Linhas | O que o trecho faz | Como foi verificado | Problema encontrado |
|---|---|---|---|
| 1-67 | Comentário, imports, raiz e pasta de dados. | L | — |
| 70-112 | Garante a pasta gravável; abre o SQLite com índice único `(lang_key, original)`. | L | — |
| 119-146 | Status de armazenamento e fechamento com checkpoint. | L | — |
| 170-261 | Migração JSON → SQLite em transação, conferida por contagem; só renomeia o JSON depois de conferir. | L, T `cacheDurability` | — |
| 263-302 | Leitura por `origem|destino|engine`, descartando pares que falham na checagem de qualidade. | L | — |
| 304-416 | Gravação: filtra; grava em transação e relê cada linha; sem SQLite, usa o JSON com aviso de modo degradado. | L, T `cacheDurability` | — |
| 434-485 | `writeJsonAtomic`. | L | — |
| 498-507 | Migração só sob pedido explícito. | L | — |
| 509-582 | Dicionário comum: tenta o par informado, depois o idioma pela escrita, depois **qualquer** par com o mesmo destino. | L | O último recurso pode usar uma entrada de outro idioma de origem quando o mesmo texto existe nos dois (sugestão, baixo impacto). |
| 584-646 | Glossário e configuração com gravação atômica; a configuração passa pela migração que remove o modo offline. | L | — |
| 648-667 | Exports. | L | — |

---

## `src/core/translationMemory.js` (265 linhas)

- **Finalidade:** memória de tradução por escopo (jogo → engine → global) em SQLite `data/translation_memory.sqlite` (WAL), com espelho em memória.
- **Quem chama:** pipeline, `gameService`, `coverageGuarantor`, `runtimeTextManager`, `selfTest`, `shutdownCoordinator`, `rpgMakerAdapter` (G).
- **Grava em disco:** `data/translation_memory.sqlite`.

| Linhas | O que o trecho faz | Como foi verificado | Problema encontrado |
|---|---|---|---|
| 1-17 | Imports, normalização de idioma (`pt_BR` → `pt-br`), chave do espelho. | L | — |
| 19-62 | Abre o SQLite e cria a tabela e os índices; sem SQLite segue só em memória. | L | — |
| 67-77 | Identidade: engine, nome do arquivo, rótulo, falante, hash do texto. | L | — |
| 82-129 | `lookup`: o hash e o texto exato precisam bater, além do par de idiomas; prioridade jogo > engine > global; recusa tradução igual ao original ou reprovada na checagem de qualidade. | L, T `translationMemoryLanguages`, `translationMemoryBatch` | — |
| 131-172 | `store`: recusa pares iguais ou reprovados; faz upsert. | L | Fora de lote, um erro do SQLite é engolido e o par fica só em memória: perde-se ao fechar, sem aviso (sugestão). |
| 174-192 | `storeMany`: grava o lote numa transação e reverte o espelho se falhar. | L, T `translationMemoryBatch` | — |
| 194-211 | `setGlossary`/`applyGlossary`. | L, G | Nenhum chamador no projeto (código morto, ver A-06). |
| 213-254 | `computeDelta`: diferença entre duas listas de textos. | L | — |
| 256-265 | Taxa de acerto; instância única e exports. | L | — |

---

## `src/core/providerHttp.js` (253 linhas)

- **Finalidade:** cliente HTTP dos provedores (`request`, `get`, `post`, `fetchGuarded`). Todo pedido passa por `ProviderGateway.executeRequest`.
- **Quem chama:** `translator.js` e os provedores de `src/translation/` (G).

| Linhas | O que o trecho faz | Como foi verificado | Problema encontrado |
|---|---|---|---|
| 1-53 | Comentário, imports e chave do provedor (texto ou host da URL). | L | — |
| 60-75 | Erro HTTP com status, cabeçalhos e corpo; o que conta como status de erro. | L | — |
| 92-145 | `request`: mede o texto enviado (só Google), passa o pedido pelo gateway, aplica o timeout e rejeita status de erro quando pedido. | L, T `providerRequestSize` | **A-19, corrigido:** corpo `Buffer` contava como 0 caracteres. |
| 158-202 | `get`/`post`; `post` converte o corpo em `Buffer` e define `Content-Length`. | L | — |
| 217-243 | `fetchGuarded`: `fetch` com timeout por `AbortSignal`, também pelo gateway. | L | — |
| 245-253 | Exports. | L | — |

---

## `src/core/providerErrorClassifier.js` (124 linhas)

- **Finalidade:** traduzir um erro ou resposta de provedor em um tipo: `RATE_LIMITED`, `CAPTCHA_OR_BLOCK`, `AUTH_ERROR`, `PAYLOAD_TOO_LARGE`, `SERVER_ERROR`, `NETWORK_ERROR`, `INVALID_PROVIDER_RESPONSE` ou `UNKNOWN_ERROR`.
- **Quem chama:** `providerGateway`, `translator`, `globalCircuitBreaker` (G).

| Linhas | O que o trecho faz | Como foi verificado | Problema encontrado |
|---|---|---|---|
| 1-49 | 429 com `Retry-After` (segundos ou data) e id de evento, para não contar a mesma resposta duas vezes. | L, T `providerRateLimitSemantics` | — |
| 52-66 | 302 ou página de bloqueio/CAPTCHA. | L | — |
| 69-96 | Autenticação, payload grande, erro de servidor: pelo status **ou** por substring da mensagem. | L, execução direta | A-20: "timeout de 15000ms" vira `SERVER_ERROR`; "4010ms" viraria `AUTH_ERROR`. |
| 99-124 | Rede/timeout, resposta inválida, desconhecido; export. | L | — |

---

## `src/core/globalCircuitBreaker.js` (362 linhas)

- **Finalidade:** estado por provedor (disponível, cooldown, meio-aberto, erro de autenticação etc.), com pausa exponencial e persistência dos cooldowns em `data/provider-cooldowns.json`.
- **Quem chama:** `providerGateway`, `translator`, `rpcHandlers` (saúde dos provedores) (G).
- **Grava em disco:** `data/provider-cooldowns.json`, por arquivo temporário seguido de `rename`.

| Linhas | O que o trecho faz | Como foi verificado | Problema encontrado |
|---|---|---|---|
| 1-50 | Estados e contadores por provedor. | L | — |
| 52-80 | Carrega cooldowns salvos (como `RATE_LIMITED`); limites: base de 15 s, teto de 5 min, pausa após 3 falhas seguidas. | L, T `persistentProviderPause` | — |
| 82-108 | Persistência e instância única. | L | — |
| 110-182 | `canExecute`: bloqueia durante o cooldown, libera uma sonda no meio-aberto, bloqueia `AUTH_ERROR`/`DISABLED`/`NOT_CONFIGURED`. | L, T `gatewayEnforcement` | `AUTH_ERROR` só sai por `reset()`, que nenhum código do produto chama: o provedor fica bloqueado até reiniciar o programa (junto com A-20). |
| 184-217 | Início, fim e sucesso de pedido (sucesso zera os contadores e volta a `AVAILABLE`). | L | — |
| 219-298 | `recordError`: bloqueio/CAPTCHA, 429 com pausa exponencial e piso de `Retry-After`, autenticação, 5xx e rede. | L, T `providerRateLimitSemantics` | O bloqueio por CAPTCHA calcula 15 min × multiplicador, mas o teto de 5 min sempre vence (sugestão: deixar o valor explícito). |
| 313-327 | Pausa por falhas seguidas (5 s × 2ⁿ, até 5 min). | L | — |
| 329-362 | Saúde, `reset` e exports. | L | — |
