# OpenTranslator no PowerShell

Execute na raiz do repositório ou da instalação portátil. O launcher usa bin/node.exe quando disponível e aceita Node.js compatível no PATH.

```powershell
$game = 'D:\Jogos\Projeto 日本語'
.\opentranslator.cmd detect --game $game
.\opentranslator.cmd analyze --game $game --diagnostics
.\opentranslator.cmd doctor --game $game --source ja
.\opentranslator.cmd compatibility
.\opentranslator.cmd dry-run --game $game --source ja --target pt-BR
.\opentranslator.cmd translate --game $game --source ja --target pt-BR --provider google --strict
.\opentranslator.cmd verify --game $game
.\opentranslator.cmd report --game $game --output relatorio.md
.\opentranslator.cmd backups --game $game
```

- Com o aplicativo OpenTranslator aberto, `translate` roda **dentro dele**: o trabalho é o mesmo do botão Traduzir (mesmas opções salvas, mesmo processo, mesmo log `data/openT.log`) e aparece na janela do app. O CLI acompanha o progresso e mostra os avisos do log com o texto do jogo mascarado. Ctrl+C só para de acompanhar; o trabalho continua no app e é cancelado por lá. A porta vem de OPENT_APP_PORT ou PORT (padrão 8080). Sem o app aberto, ou com --standalone, o trabalho roda no próprio CLI, com as mesmas opções, e escreve no mesmo log. O mesmo jogo nunca é traduzido pelos dois ao mesmo tempo: a trava de operação recusa o segundo.
- Sem --provider, --source e --target, valem os do aplicativo (Configurações); sem configuração, google, auto e pt-BR.
- No fim, o evento `timing` no stderr mostra o tempo total, o de cada etapa (`até o fim` é a etapa em que o trabalho parou) e, no revezamento, textos, pedidos e segundos de cada serviço. O mesmo fica em `performance` no JSON do resultado e do report. Use isso para achar o gargalo.
- A tradução grava na pasta indicada. O modo padrão recusa pendências bloqueantes. Use --allow-partial somente quando quiser aceitar aplicação parcial.
- O provedor padrão é o Google. A tradução offline (modelos Marian locais) foi desativada em 2026-12-05: --offline, --local-config e --provider local_marian respondem OFFLINE_TRANSLATION_DISABLED. Se o Google bloquear, o trabalho pausa; retome depois com --resume.
- `--provider multi` reveza Google, Bing e Papago (Revezamento na tela de Configurações): os três traduzem partes do jogo ao mesmo tempo; um serviço que bloqueia sai da roda até a pausa dele acabar e os textos dele vão para os outros. Se todos bloquearem, o trabalho espera e continua sozinho; só para depois de 60 minutos com todos bloqueados, e então pode ser retomado com --resume. Bloqueios nunca são contornados.
- --glossary aceita um JSON de regras do jogo, como `[{"term":"New Game","translation":"Novo jogo"}]`. O glossário específico tem precedência sobre o glossário do projeto e a memória para correspondências exatas. As regras de integridade continuam ativas.
- Ctrl+C solicita cancelamento. Para retomar antes da aplicação, passe --resume ID_DO_JOB com a mesma pasta. As opções salvas são reutilizadas. Após começar a escrever, examine backups e o relatório antes de qualquer nova tentativa.
- `rollback --game PASTA` volta o jogo ao original: desfaz todas as traduções (da mais nova para a mais antiga) e as imagens aplicadas. Para desfazer só uma, acrescente `--session SESSION_ID`, mostrado em `backups` (`--store` só se ela estiver em dois lugares).
- `verify` e `report` sem `--job` usam a última tradução do jogo.
- `translate --conferir` faz em seguida o `verify` e o `smoke` (RPG Maker MV/MZ e Ren'Py) e dá um resumo só; problema na conferência sai com código 3.
- `translate --imagens` também lê os PNGs do jogo. Prévia nova espera sua aprovação na aba Traduzir imagens; só as já aprovadas são aplicadas.
- Verify relembra a verificação original por reextração ou hashes e compara os hashes atuais dos arquivos registrados. A visualização dentro do jogo exige evidência de execução. --runtime-check registra essa exigência e mantém o estado sem verificação visual.
- O terminal usa stdout para JSON e stderr para logs. No Windows PowerShell 5.1, captura com ErrorActionPreference Stop pode interpretar stderr como erro do PowerShell. Mantenha os fluxos separados. O código 3 indica resultado incompleto ou não verificado, mesmo quando houve escrita comprovada.
- Analyze lista os formatos encontráveis, localidade configurada e candidatos a imagens de interface. Recursos empacotados e idiomas ativos sem observação permanecem desconhecidos quando não há evidência.

## Traduzir um jogo (um comando só)

```powershell
.\opentranslator.cmd translate --game "C:\caminho\do\jogo" --allow-partial
```

Sem `--json`, o comando mostra o andamento em português enquanto roda e, no fim, um resumo: resultado, textos aplicados e pendentes (com o motivo), tempo por etapa e por serviço, as sobras no idioma original e o comando para desfazer. Com `--json` a saída é a mesma de antes, para scripts. O próprio comando recusa traduzir com o jogo aberto.

Vários jogos, um depois do outro: repita o `--game`. Cada jogo tem o seu resumo, e o código de saída é o do pior resultado.

```powershell
.\opentranslator.cmd translate --game "C:\jogos\Jogo A" --game "C:\jogos\Jogo B" --allow-partial
```

`dry-run` mostra tudo o que é preciso saber antes de traduzir: motor, arquivos, quantos textos e onde estão, idiomas que o jogo já traz, plugins, tradução anterior e se o jogo está aberto. Não altera nada; `--json` dá os detalhes.

`verify` confere depois, só lendo e mesmo com o jogo aberto: compara os arquivos com os gravados e relê cada texto (pelo recibo em `data/receipts`, que guarda só códigos, nunca o texto do jogo).

Jogos Unity (Mono): `cheats --action install` faz o personagem andar mais rápido enquanto Ctrl está apertado. Ctrl e + ou - mudam a velocidade dentro do jogo; `--speed 1` a `4` define pelo comando. Só o movimento do jogador muda (nem o relógio do jogo, nem os NPCs) e `--action remove` devolve o arquivo exato de antes, com a tradução.

O resumo também lista os plugins do OpenTranslator que estão no jogo (quebra de linha, cheats) e diz se cada um está na versão atual.

## Traduzir de novo um jogo já traduzido

`translate` e `rollback` comparam os arquivos de save antes e depois e mostram o resultado (`saves` no JSON).

O `translate` desfaz sozinho todas as traduções anteriores do jogo (da mais nova para a mais antiga, pelos backups do OpenTranslator) e traduz a partir do original. Não é preciso rodar `rollback` antes. Para traduzir por cima do que está no jogo, use `--keep-current`. Se os arquivos do jogo mudaram depois da tradução, o comando para com `GAME_FILES_CHANGED` em vez de devolver os arquivos antigos: use `--game-updated` se você instalou uma versão nova por cima. No `rollback`, `--overwrite-changed` devolve os arquivos antigos mesmo assim. Para uma versão nova em outra pasta, `--carry-from "C:\jogos\Versao antiga"` aproveita as linhas já traduzidas. O resultado traz `restoredPreviousTranslations` com as sessões desfeitas.

## Sobras: o que ficou no idioma original

```powershell
.\opentranslator.cmd sobras --game $game --json
```

(`leftovers` é o mesmo comando.) Lista, só com contagens e sem nenhum texto do jogo, o que continua no idioma original, agrupado pelo lugar (arquivo, campo, código do comando de evento ou parâmetro de plugin) e pelo motivo: extraído mas não traduzido, não extraído (o OpenTranslator não lê esse campo), preservado porque o jogo procura por esse texto, ou nome técnico. Comentários, scripts, nomes de arquivo e nomes internos do editor vão à parte em `notShownInGame`. O `translate` já mostra esse resumo no fim (`leftovers`).

RPG Maker MV/MZ: varre os dados e os parâmetros de plugin; jogos com original em inglês são comparados com o backup. Outras engines: textos extraídos que ainda estão em escrita CJK/Hangul.

## Teste do jogo depois de traduzir (RPG Maker MV/MZ)

```powershell
.\opentranslator.cmd smoke --game $game
.\opentranslator.cmd smoke --game $game --maps 1-20,35 --seconds-per-map 2
```

- Abre o jogo numa pasta temporária, começa um jogo novo, joga a abertura sozinho (passa as falas, escolhe a primeira opção, preenche o nome; até 60 s), passa alguns segundos em cada mapa e anota os erros de script. A pasta do jogo não é alterada: o executável roda da pasta temporária (arquivos como links físicos, pastas como junções), o save fica desligado e o som também.
- Em seguida roda de novo com os arquivos originais da última tradução (`.opent_backup`) e mostra só os erros que a tradução trouxe (`newErrors`). Erros que o jogo original também tem aparecem só como contagem (`errorsAlsoInOriginal`).
- Sem `--json`, mostra o andamento e um resumo em português: mapas visitados, erros novos (mapa e tipo) e mapas que não abriram. A mensagem completa dos erros só sai com `--json`.
- `status`: `SMOKE_PASSED` (nenhum erro novo), `SMOKE_NEW_ERRORS` (a tradução quebrou algo), `GAME_RUNNING` (feche o jogo antes).
- Pega erros ao carregar plugins e mapas e em eventos automáticos. Erros que só aparecem mais adiante na história (um dia específico, uma batalha) continuam dependendo de jogar.

## Pendentes com motivo

O resultado de `translate` e o `report` trazem `pendingByReason`: quantos textos ficaram pendentes por cada motivo (ex.: `recusado pela checagem: MISSING_GAME_CODE`, `tradução ainda em idioma de origem`, `os serviços devolveram igual ao original`). A lista completa, texto por texto (id, arquivo e motivo), fica em `pendingReasons.items`.

## Godot com pacote criptografado (camada em tempo real)

Quando o pacote do jogo Godot (2, 3 ou 4) é criptografado, o OpenTranslator não lê nem altera o pacote. Ele usa uma camada que o próprio Godot carrega pelo `override.cfg` (o mesmo mecanismo dos mods):

```powershell
.\opentranslator.cmd runtime --game $game --action install
# abra o jogo e passe pelas telas: a camada anota em opentranslator/captured.json o texto que aparece
.\opentranslator.cmd translate --game $game --allow-partial
.\opentranslator.cmd runtime --game $game --action status
.\opentranslator.cmd runtime --game $game --action remove
```

- Sem captura, `translate` responde `RUNTIME_CAPTURE_REQUIRED` e não muda nada.
- A tradução vai para `opentranslator/translations.json`; o jogo aberto relê o arquivo em até 1 segundo. Telas novas que você abrir entram na captura; rode `translate` de novo para traduzi-las (o cache reaproveita o resto).
- Os controles do Godot mostram a tradução; texto desenhado de outro jeito continua no original.
- `remove` tira a camada e devolve o `override.cfg` que o jogo já tinha.


## Melhorias de 2026-12-14 (vindas da análise do MTool)

### RPG Maker MV/MZ: camada em tempo real
Toda tradução de MV/MZ instala o plugin `OpenTranslatorRuntime` (último da lista de plugins). Ele:
- anota em `opentranslator/captured.json` o texto que o jogo desenha e que não está nos arquivos de dados (texto montado por plugins e scripts);
- mostra a tradução desse texto a partir de `opentranslator/runtime.json`, relida a cada 5 s com o jogo aberto.

Para cobrir um texto novo: jogue até ele aparecer, feche o jogo e rode o `translate` de novo. Textos com números e letras soltas não são anotados (contadores). `rollback` remove o plugin e a pasta `opentranslator`. Opção `runtime:false` desliga.

### Godot com pacote criptografado
- Controles com tradução automática desligada também são traduzidos (o texto é trocado direto no controle).
- Uma fonte do sistema entra como reserva para acentos que faltam na fonte do jogo.
- Texto com números que fica parado 3 s no mesmo controle é capturado (ex.: "Versão 1.2"); contadores continuam de fora.
- `status.json` mostra em `visible_untranslated` por que um texto visível continua no original.

### Glossário automático de nomes
Nomes de personagem, item, arma, armadura, inimigo e mapa que aparecem dentro de outros textos são traduzidos primeiro e viram termos de glossário para o resto do jogo: o mesmo nome sai igual em todas as falas. Habilidades e estados ficam de fora (costumam ser palavras comuns). Opção `autoNameGlossary:false` desliga.

### Regras de correção (regex)
Depois da tradução e antes de gravar o jogo:
- `data/fix-rules.json` vale para todos os jogos;
- `data/fix-rules/<sha256 do caminho do jogo>.json` vale para um jogo (roda depois das globais).

Formato: `[{"pattern": "\\bSenhorita\\b", "replacement": "Dona", "flags": "gu"}]`. Os marcadores de código protegidos nunca são alterados; uma regra inválida é ignorada com aviso.

### Backup dos saves
Antes de gravar a tradução, os saves do jogo (`save/`, `www/save/`, `saves/`, `game/saves/`, `Save*.rvdata2`…) são copiados para `data/save-backups/<sha256 do caminho do jogo>/<data>/`, fora da pasta do jogo. Ficam as 5 últimas cópias. Opção `saveBackup:false` desliga.

## Pasta de imagens

`imagens-pasta --input PASTA [--output-dir NOVA] [--source en] [--target pt-BR]` traduz uma pasta solta de imagens (JPG, PNG, WebP, BMP). O resultado sai em pastas `traduzido` dentro de PASTA, ou em NOVA. Os originais só são lidos. A saída mostra apenas contagens. Rodar de novo reaproveita a leitura e a memória de tradução.

Autoverificação do `imagens-pasta`: depois de apagar o texto antigo de cada página, o próprio programa relê a região. Se o inglês ainda é legível, apaga com mais força; se ainda sobra, deixa aquele trecho como o original. Textos desenhados um sobre o outro viram um bloco só. O resultado traz só contagens (`selfFixed`, `selfLeft`, `merged`) e a lista `review` com as páginas que merecem uma olhada.

Comando único do `imagens-pasta`: `imagens-pasta --input PASTA`. Cada subpasta (`cap1`) ganha uma irmã `cap1 traduzido` dentro de PASTA (com `--output-dir` tudo vai para lá). As pastas `traduzido` nunca são lidas como entrada. Uma página já traduzida antes é mantida se a nova tentativa voltar ao original (`kept` no resultado), então repetir o comando nunca piora. O resultado traz `seconds` com o tempo total. Não monte scripts em volta: o comando já faz tudo.
