# Análise do MTool × OpenTranslator

Data: 2026-12-14. Versão analisada: a instalação em `Desktop\Nova pasta\MTool` (loader 0.67.2).

## Como foi feita

O MTool tem proteção própria: o app é bytecode V8 compilado (`loader.bin`), e ele confere a integridade dos próprios arquivos. A análise **não** descompilou esse código nem contornou a proteção ou o limite de membro. Foi feita só pelo que dá para ver de fora:

- os arquivos da instalação e o `package.json`;
- os textos da interface (`www/rawres/LangTL.json`, seção em português, 1.810 entradas);
- os nomes de funções que aparecem como texto dentro das DLLs de hook;
- o MTool aberto por 20 s: processos, portas e conexões;
- o que ele deixou nas pastas de jogos já abertos com ele;
- as anotações anteriores em `Desktop\Arquivos Switch\_MTool_Docs`.

## Como o MTool funciona

| Parte | O que é |
|---|---|
| App | NW.js (Chromium + Node). Interface e lógica no `loader.bin` compilado. |
| Servidor local | WebSocket em `127.0.0.1:36922`, com token (`AppData\Local\MTool\wsConnectToken-*`). O jogo se conecta a ele. |
| Hooks | `Tool\loaders\` tem uma DLL injetada por engine (lista abaixo). A DLL roda dentro do processo do jogo, pega o texto e pede a tradução ao app. |
| Tradução | Por um servidor do MTool (Cloudflare). Usuário grátis tem limite de 10 MB de texto por jogo. DeepL, ChatGPT, DeepSeek e outros só para membros. |
| Tabela salva | `TrsData.bin` na pasta do jogo, num formato cifrado ou comprimido, mais cópias datadas por serviço (`TrsData_Bing_<data>.bin`). |
| Arquivos do jogo | **Não são alterados.** A tradução existe só na memória, enquanto o jogo roda pelo MTool. |
| Coleção (MCenter) | Traduções compartilhadas por outros usuários, baixadas do servidor; envio público com limite. |

Engines com hook: RPG Maker XP/VX/VX Ace (`RGSSHook`), MV/MZ (`mzHook`), Wolf RPG (`wolfHook`, 3 versões), KiriKiri 2/Z (`krkr2Hook`, `krkrzHook`), Godot 3 e 4 (`GodotHook_3_0_0`, `GodotHook_4_1_0`), Unity Mono e IL2CPP (`MonoJunkie`, `0Harmony`, `UnityHook`), Unreal 64 bits (`UE4SS` + `mtoolbridge`, em teste), Ren'Py/Python (`PythonHook`), SRPG Studio, Bakin, AGTK, Pixel Game Maker MV, jogos em WebView2 (Tyrano). RPG Maker 2000/2003 é suportado só pela superfície, via EasyRPG.

### O hook de Godot

Pelos nomes dentro da DLL, o hook de Godot 4 (versões 4.1 a 4.7) intercepta dois pontos nativos:

- `Font.draw_string`, `draw_string_outline` e `draw_multiline_string`: todo texto **desenhado com fonte**, inclusive o que o jogo desenha por código;
- `RichTextLabel.add_text`.

Ele também troca a fonte (SystemFont/FontFile) e ajusta o tamanho dela. **Ele não mexe com texturas:** texto que já vem desenhado numa imagem continua no original, igual ao OpenTranslator.

## Recurso a recurso

| # | O que o MTool faz | OpenTranslator hoje | Vale implementar? |
|---|---|---|---|
| 1 | Tradução na memória por DLL injetada, para muitas engines | Grava a tradução nos arquivos. Modo em tempo real só no Godot com pacote criptografado, e só nos controles com tradução automática. | **Não, de forma geral.** Injeção nativa é muito trabalho, quebra a cada versão da engine e costuma ser marcada por antivírus. A nossa tradução fica no jogo e funciona sem ferramenta. **Sim, para o Godot:** ampliar a camada que já existe (item 2). |
| 2 | Godot: pega o texto desenhado por código (`draw_string`) | Não pega. Só pega `Label`, `Button`, `RichTextLabel` etc. com tradução automática. | **Sim, em partes.** Por script não dá para interceptar `draw_string`. Dá para cobrir controles com a tradução automática desligada, trocando o texto direto. Cobrir o desenho por código exigiria um GDExtension (um TextServer próprio): pesquisar antes. |
| 3 | Troca de fonte para caracteres ausentes (Unifont) e escala de fonte por engine | MV/MZ tem quebra de linha automática (`installTextWrap`). Não troca fonte. | **Sim.** Acentos do português somem em fontes japonesas de alguns jogos. Uma fonte reserva com acentos mais um ajuste de tamanho resolve muito. |
| 4 | Unificação automática de nomes e termos (nível 3, o dobro de tráfego) | Glossário manual (`--glossary`) | **Sim.** Traduzir primeiro nomes de personagem, itens e lugares e usar como glossário automático no resto. Deixa os nomes iguais no jogo todo. |
| 5 | Regras de correção por expressão regular depois da tradução | Não tem | **Sim.** É barato e resolve erros que se repetem no mesmo jogo. |
| 6 | Backup de saves e salvamento automático | Não tem. O backup cobre só os arquivos traduzidos. | **Sim, o backup simples.** Copiar os saves antes de aplicar a tradução. O salvamento automático do MTool trava jogos (avisos `CrashOnAutoSave`); não vale. |
| 7 | Cheats e editor de dados: invencível, teleporte, minimapa de eventos, itens, interruptores e variáveis, velocidade, pular animação, Ctrl para acelerar, em MV/MZ, RGSS, Wolf e SRPG | Painel de cheats MV/MZ (F8), teleporte com minimapa, F7 para acelerar | **Parcial.** MV/MZ já está coberto. Para RGSS e Wolf, só se você usar muito esses jogos. |
| 8 | Coleção compartilhada entre usuários (MCenter) | Cache local por computador | **Não.** Precisa de servidor, e mandaria textos de jogos para outras pessoas. |
| 9 | Exportar o texto para tradução externa e importar de volta | Tem o JSON do trabalho, mas não há um par exportar/importar documentado | **Talvez.** Útil para revisar à mão num editor; pouco esforço. |
| 10 | Emulação de idioma (LocaleEmulator no KiriKiri, code page no Wolf), checagem do RTP do RPG Maker, EasyRPG para 2000/2003 | Não tem | **Não agora.** Só ajuda a abrir jogos antigos, não a traduzir. |
| 11 | Winlator/Android, mapeador de JoyCon, teclas, captura de janela, relatório de erro com envio de save | Não tem | **Não.** Fora do objetivo. |
| 12 | Serviços pelo servidor do MTool, com limite de 10 MB grátis e os melhores só para membros | Google, Bing (Edge) e Papago direto, em revezamento, sem limite e sem conta | Ponto a nosso favor. |

## O que o OpenTranslator faz e o MTool não

- A tradução fica gravada no jogo: ele funciona sem nenhuma ferramenta aberta e pode ser copiado para outro computador.
- Traduz texto em imagens (OCR + G'MIC, com prévia e aprovação).
- Faz backup e `rollback` por sessão, e confere no disco o que foi aplicado.
- Controle de qualidade: protege códigos, placeholders e chaves que o jogo usa.
- Sem servidor intermediário, sem limite de tamanho e sem conta.
- Suporta engines que o MTool não cita: Electron, Construct, GDevelop, Cocos, GameMaker e Defold.
- Tem CLI e código aberto que dá para corrigir.

## O que fazer, em ordem

1. Godot: traduzir os controles com a tradução automática desligada, e pesquisar o TextServer via GDExtension para o texto desenhado por código (item 2).
2. Fonte reserva e escala de fonte (item 3).
3. Glossário automático de nomes (item 4).
4. Regras de correção por regex (item 5).
5. Backup dos saves antes de aplicar a tradução (item 6).

## Segunda rodada (2026-12-14): partes abertas, servidor local e ArtCraft

### Até onde dá para abrir

| Parte | Estado | O que tem |
|---|---|---|
| `www/loader.js` | Texto puro (minificado) | Só o atualizador: confere CRC32 dos arquivos, baixa a atualização em partes paralelas com retomada, extrai o zip, grava um `.bat` que aplica a atualização e reinicia o app. |
| `www/loader.bin.0.67.2` (8,5 MB) | Bytecode V8 compilado e protegido | O núcleo do MTool (interface, servidor, tradução). **Não foi aberto**: descompilar e contornar a checagem de integridade é burlar a proteção. |
| `mtool-runtime`, `vfs-runtime` | Binários próprios (assinatura `1D 1F 6C 6B`) | Não abertos. |
| `plugins/unity`, `plugins/unreal` | DLLs nativas + `rawdata/*.bin` cifrados | `UnityHook`, `UE4SS`, `mtoolbridge`. Os `.bin` não foram abertos. |
| `TrsData.bin` nos jogos | Cifrado ou comprimido (bytes uniformes) | Não aberto. |
| `errorReportNewTMP/logs/*.ring` | **Texto puro** | Logs do servidor, das conexões e da interface. Foi daqui que saiu o protocolo abaixo. |

### O servidor local (como o jogo fala com o MTool)

Pelos logs `.ring` e pelos textos dentro dos hooks:

1. Ao abrir, o MTool sobe um servidor HTTP em `127.0.0.1:36922` (porta gravada em `Tool/loaders/listenPort`) e um pipe nomeado `\\.\pipe\mtool-36922`.
2. Ele grava um token em `%LOCALAPPDATA%\MTool\wsConnectToken-36922`.
3. O hook injetado no jogo lê a porta e o token e se conecta de dois jeitos:
   - **WebSocket** `ws://127.0.0.1:36922/mtoolsocket2`, para as mensagens normais;
   - **pipe nomeado** (`mtoolsocketsync`), para as chamadas em que o jogo precisa esperar a resposta, como "me dá a tradução desta linha agora".
4. A primeira mensagem é a autenticação (`"cmd":"auth"` com o token). Depois o cliente se apresenta (`whoareyou`) como `server`, `mtoolui`, `latencyProbe` ou um cliente de jogo (`isGameClient: true`).
5. Todas as mensagens são JSON no formato RPC `{"id", "type", "target", "cmd", "args"}`. O servidor executa com `doTask`.

**O que o jogo manda**, pelo que a interface descreve (o tráfego real não foi capturado):

- o motor detectado e os dados do jogo;
- **o texto extraído**: o Wolf, por exemplo, mostra "extraindo o texto do jogo (já extraído X)". O app junta esse texto, manda ao servidor do MTool para traduzir e devolve a tradução ao hook, que troca o texto na memória;
- pedidos de tradução linha a linha, pelo pipe, enquanto o jogo roda;
- comandos de cheat e de dados (`remoteOps.dll`): itens, interruptores, variáveis, teleporte, velocidade;
- backup de saves.

No MV/MZ, o `mzHook` usa a API do V8 (`Script::Compile`, `Run`, `Function::Call`): **ele injeta e roda JavaScript dentro do jogo**. É o mesmo efeito de um plugin, só que sem gravar nada no disco.

Para ver o tráfego de verdade seria preciso abrir um jogo pelo MTool e capturar o loopback com uma ferramenta de captura. Isso não foi feito: o conteúdo seria o texto do jogo, e o formato já está claro pelos logs.

### Erros vistos no log desta rodada

O MTool tentou rodar 11 arquivos `.bat` temporários, e o `cmd` respondeu que eles não existem. Depois apareceu o aviso "o sistema do seu computador parece ter uma falha, verifique se o cmd funciona". O `cmd` da máquina está normal (sem AutoRun, extensões ligadas). Esta rodada foi aberta de dentro do ambiente isolado do assistente, que pode esconder arquivos temporários de outros programas, então o erro **pode ser só deste teste**. Se aparecer também quando você abre o MTool normalmente, é uma causa provável de tarefas que não terminam.

### Por que o MTool não terminou com o ArtCraft

O ArtCraft (0.41.0, `AppData\Local\ArtCraft\artcraft.exe`) **não é um jogo**: é um aplicativo de criação feito em Tauri, com a interface em WebView2 (`tauri` e `wry` no executável; nenhuma engine de jogo).

- O MTool tem um hook de WebView2 (`WebView2Hook.dll`) e se conecta ao processo.
- Ele fica esperando detectar uma engine de jogo, com a mensagem "conectado ao jogo, mas ainda não foi detectado um motor de jogo compatível; a ferramenta continuará detectando".
- Como o ArtCraft não tem engine de jogo, essa detecção **nunca termina**.

O OpenTranslator também não traduz o ArtCraft hoje: Tauri guarda a interface dentro do próprio `.exe`.

## Terceira rodada (2026-12-14): como o MTool extrai o texto

### Os hooks são pontes finas

Nos hooks nativos, os únicos comandos JSON que aparecem são os de autenticação (`auth`, `getAuthToken`). A lógica de **qual texto extrair e como trocar** não fica nos hooks: o app manda o código ao hook pelo servidor local, e o hook o executa no motor de script da própria engine. Essa lógica mora no núcleo protegido (`loader.bin`) e não foi lida. Capturar o tráfego do socket para ver esse código seria outra forma de extrair o código protegido, então também não foi feito.

| Engine | Como o hook roda código dentro do jogo (nomes vistos na DLL) |
|---|---|
| RPG Maker XP/VX/Ace | `rb_eval_string` com uma fila `RGSSEval`: executa Ruby no jogo |
| RPG Maker MV/MZ | `v8::Script::Compile` e `Run`: executa JavaScript no NW.js do jogo |
| Ren'Py / Python | `PyRun_SimpleString`, `PyImport_ImportModule`: executa Python |
| KiriKiri Z | `hookTjsFunc`, gancho no leitor de tags KAG (`mtool_kag`, `KAGGetNextTag`), `getTJS2100ByteCodeStrings`: lê as strings do bytecode TJS2 |
| Tyrano (WebView2) | `ICoreWebView2::ExecuteScript` e `AddScriptToExecuteOnDocumentCreated`: injeta JavaScript na página |
| Wolf RPG | `loadMap`, `mapScan`: pré-lê todos os mapas na inicialização (por isso a tela preta) e intercepta `CreateFontW` |
| SRPG Studio | intercepta `drawText` e as fontes do GDI/GDI+ |
| Godot 4 | GDScript embutido (ver abaixo) mais MinHook nas funções nativas |

### O hook de Godot em detalhe

1. Ele percorre a árvore de nós a partir da raiz, como a nossa camada.
2. Ele pergunta à `ClassDB` a assinatura de `Font.draw_string`, `draw_string_outline`, `draw_multiline_string(_outline)`, `get_string_size`, `get_multiline_string_size` e `RichTextLabel.add_text`. Com essa assinatura ele confere o hash do método e acha a função nativa, que intercepta com MinHook.
3. Ele intercepta também as funções que **medem** o texto (`get_string_size`), então o layout já é calculado com a tradução.
4. Ele cria uma `SystemFont` como fonte reserva para caracteres que a fonte do jogo não tem.
5. Ele compila GDScript que o app envia (`GDScript.new()` + `reload()`) e devolve os erros de compilação ao app.

### O que dá para trazer ao OpenTranslator

Sem copiar código do MTool e sem injeção nativa, usando só o que cada engine já aceita (plugin, script ou arquivo de configuração):

| Ideia | Como no OpenTranslator | Valor |
|---|---|---|
| **Camada em tempo real para MV/MZ** | Plugin que intercepta `Bitmap.prototype.drawText` e `Window_Base.prototype.convertEscapeCharacters`, anota o texto que não estava nos arquivos (texto montado por plugins e scripts) e serve as traduções de uma tabela. Mesmo desenho da camada do Godot. | **Alto.** Pega o texto que a extração por arquivo perde, a reclamação mais comum. |
| **Camada em tempo real para RGSS** (XP/VX/Ace) | Script Ruby adicionado aos Scripts do jogo que faz `alias` de `Bitmap#draw_text`, com captura e tabela. | Médio. |
| **Ren'Py: texto montado em Python** | Arquivo `.rpy` próprio com `config.say_menu_text_filter` e `config.replace_text` para capturar e trocar o texto dinâmico. Não precisa de injeção. | Médio. |
| **Godot: fonte reserva** | Na camada atual, acrescentar uma `SystemFont` aos fallbacks das fontes do jogo, para acentos que faltam. | Médio, pouco esforço. |
| **Godot: texto desenhado por código** | Só com código nativo: um GDExtension com TextServer próprio. | Pesquisar antes. |
| **Pré-leitura de todos os mapas** (Wolf) | Já é o que a extração por arquivo faz. | Já temos. |

### Para ir além sem quebrar regras

O log `server.ring` registra os nomes das tarefas (`doTask ...`) quando um jogo se conecta. Se você abrir um jogo pelo MTool e não fechar o MTool antes da leitura (o log é reescrito a cada vez que ele abre), dá para ler a lista de tarefas que o app pede ao jogo sem tocar no código protegido.

## Quarta rodada (2026-12-14): como o MTool entra no jogo

### O `inject.exe` não foi tirado pelo antivírus

- O histórico do Windows Defender não tem nenhuma detecção de arquivo do MTool.
- A versão atual do MTool não traz `inject.exe`: o `crcData` dele lista só `loaders\inject.bin`.
- O `Iniciar com a Ferramenta.bat` que ficou nos jogos é de uma versão antiga e chama um arquivo que não existe mais.
- O `inject.bin` é um executável Windows com os dois primeiros bytes (`MZ`) zerados, o que costuma servir para o antivírus não reconhecer o arquivo. O MTool repõe esses bytes quando vai usar. Esses bytes **não foram repostos** nem o arquivo foi executado nesta análise.
- Os arquivos de `loaders` foram regravados às 17:50, quando o MTool abriu. Ele confere e restaura os próprios arquivos a cada abertura.

### Os três jeitos de injetar (pelos textos dos executáveis)

| Jeito | Arquivo | Como funciona |
|---|---|---|
| **Injeção ativa** (padrão) | `inject.bin` + `remoteOps.dll` | Abre o jogo pausado (`CreateProcessW`), carrega a DLL de hook no ponto de entrada original do executável (`injectOnOEP`) e só então solta o jogo (`ResumeThread`). Trata executáveis cifrados e Wine. Grava um `.inject.log`. |
| **Injetar no jogo já aberto** | `PIDDLLInject64.exe` | Pelo número do processo, aloca memória no jogo (`VirtualAllocEx`, `WriteProcessMemory`) e carrega a DLL por `CreateRemoteThread` ou `QueueUserAPC`. Só para MV/MZ, XP/VX/Ace, Tyrano e Ren'Py. |
| **Injeção passiva** | `winmm.dll` / `version.dll` na pasta do jogo | DLL "falsa" com o nome de uma DLL do Windows que o jogo carrega sozinho ao abrir. Usada quando o executável foi empacotado com Enigma Virtual Box, em que a injeção ativa derruba o jogo. |
| Como administrador | `ele64.exe` | Roda um programa como administrador mantendo a pasta e as variáveis de ambiente. |

O `.bat` de remoção que o MTool deixa nos jogos lista tudo o que ele pode pôr numa pasta de jogo: `winmm.dll`, `version.dll`, `injectPath`, `LocaleEmulator.dll`, `LELoaderDll.dll`, os `.bat` de inicialização, os wrappers do Bakin, `MTool_Game.exe` e `.sig`, `MTool_Config.exe`, a troca de `GuruGuruSMF4.dll` (com cópia `_mtoolbak`) e `lastLoadedTrsFile`.

### Para o OpenTranslator

Nada disso precisa ser copiado. Injeção de DLL é o que faz o antivírus marcar a ferramenta, e é o motivo de o MTool esconder o próprio executável. O OpenTranslator chega no mesmo lugar por caminhos que a engine aceita (plugin MV/MZ, script RGSS, `.rpy`, `override.cfg` do Godot), sem injeção e sem esconder nada do antivírus.
