# Ficha — `src/services/rpcHandlers.js` (2.4 mil linhas)

Legenda: **L** leitura completa do trecho; **R** leitura dirigida (pontos que gravam, apagam, executam processos ou montam caminhos); **G** grafo de `require`; **T** teste executado. IDs A-xx em [achados.md](achados.md).

- **Finalidade:** objeto `handlers` com as operações que a interface chama por `/api/rpc` (`httpServer.js` só despacha para métodos próprios desse objeto).
- **Quem chama:** `src/services/httpServer.js` (G); testes de contrato da interface.
- **Grava em disco:** `.gljson` da biblioteca (`GL_DIR`), caches de tradução, saves (apagar), CSS/fonte do jogo, plugins de overlay, BepInEx, restauração legada `*_bak_*`.
- **Executa processos:** `explorer.exe`, `powershell` (atalho `.lnk`, janela do jogo), o jogo, injetor, `UberWolfCli.exe`.

Os 70 handlers foram mapeados. A tabela agrupa os trechos; nas linhas **R**, cada escrita, remoção e processo listado por `grep` (writeFileSync, copyFileSync, rmSync, unlinkSync, cpSync, spawn, spawnSync) foi lida no contexto.

| Linhas | O que o trecho faz | Como foi verificado | Problema encontrado |
|---|---|---|---|
| 26-70 | `resolveSaveDirectory`, `sanitizePath` (remove NUL, resolve), `sanitizeKey` (basename e troca de caracteres), `resolveGameDir` (caminho explícito ou o do jogo da biblioteca). | L | `listSaves` e `restoreOriginalData` usam `games[gameKey]` sem `sanitizeKey`; uma chave como `__proto__` devolve o protótipo, mas sem `constArgs` o handler para em "não encontrado". Sem efeito no disco. |
| 106-262 | ping, imagens (descriptografar/extrair), áudio, `patchGameFont` (copia fonte e reescreve o CSS, com `.bak` do CSS). | R | — |
| 263-344 | `clearGlobalCache`: apaga JSON global (atual e legado), `.bak`, `common_translations.json` e a tabela SQLite; confere que o arquivo sumiu e que a tabela ficou vazia. | L | — |
| 345-482 | Configuração, logs, biblioteca de jogos (`saveGame`, `addGameByPath`, `delGame` com contenção em `GL_DIR`), tradução de imagem. | R | — |
| 483-836 | Detecção, teste Ren'Py, `launchGame` (injetor, HTML do cheat, processo do jogo). | R | Fora do escopo de texto; processos lançados por caminhos da biblioteca. Sem alteração. |
| 837-911 | Saves: listar, abrir no Explorer, apagar, abrir pasta. Nome reduzido a `basename` e contenção na pasta de saves. | L | `deleteSave` apaga de forma permanente o save escolhido na interface, que pede confirmação antes. É a operação pedida; registrado sem alteração. |
| 912-985 | `deleteGameCache`. | L, T `deleteGameCacheScope` | **A-22 (corrigido):** apagava também `global_trans_cache.json` (atual e legado), que é compartilhado por todos os jogos, enquanto a interface dizia "cache deste jogo". Agora remove só o `trans_cache.json` do jogo e informa que o cache compartilhado foi mantido. Antes: 0/3; depois: 3/3. |
| 986-1165 | `listRecoveryBackups`, `rollbackGame`, `restoreOriginalData` (só pastas legadas `*_bak_*`; backups apagados só depois da restauração conferida). | L, T `rpcPartialRestore` | A-15 (corrigido): uma única tentativa moderna; o legado só quando não há sessão. |
| 1166-1360 | Exportar textos, comando de cheat, estado do jogo, tradução avulsa, log, `engineInfo`, `resolveShortcut` (PowerShell com aspas simples escapadas), glossário. | R | — |
| 1361-1580 | `translateWithEngine`, `installOverlay` (grava `OT_Overlay.js` em `js/plugins`), `installUnity` (BepInEx). | R | Gravam no jogo sem sessão de backup. São instalações de plugin pedidas pelo usuário, fora do fluxo de texto; registrado. |
| 1581-1774 | Ren'Py RPA/RPYC, `translateRpgMaker`, Wolf (`UberWolfCli.exe` de `resources/`), EVB. | R | Executáveis não conferidos por hash; ver A-16. |
| 1775-1977 | Excel: exportar e importar para `trans_cache.json`. | R | **A-23 (sugestão):** a importação grava o cache com `writeFileSync` direto; uma interrupção deixa o JSON truncado, e a leitura seguinte cai no `catch` e descarta as traduções existentes. |
| 1978-2411 | Jobs (`analyzeGame`, `dryRunGame`, `startTranslationJob`, status, retomada), diagnóstico, runtime, estágio, saúde de provedor, Ren'Py AppData, `unpackAll`, variáveis, benchmark, QA visual, glossário hierárquico; `verifyAndDiagnoseGame` (PowerShell com PID numérico). | R, T `backgroundJobLifecycle`, `rpcHonesty` | — |
