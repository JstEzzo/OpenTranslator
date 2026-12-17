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
.\opentranslator.cmd verify --game $game --job ID_DO_JOB
.\opentranslator.cmd report --job ID_DO_JOB --output relatorio.md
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
- Para restaurar explicitamente, use rollback --game PASTA --store STORE --session SESSION_ID, usando a sessão mostrada em backups.
- Verify relembra a verificação original por reextração ou hashes e compara os hashes atuais dos arquivos registrados. A visualização dentro do jogo exige evidência de execução. --runtime-check registra essa exigência e mantém o estado sem verificação visual.
- O terminal usa stdout para JSON e stderr para logs. No Windows PowerShell 5.1, captura com ErrorActionPreference Stop pode interpretar stderr como erro do PowerShell. Mantenha os fluxos separados. O código 3 indica resultado incompleto ou não verificado, mesmo quando houve escrita comprovada.
- Analyze lista os formatos encontráveis, localidade configurada e candidatos a imagens de interface. Recursos empacotados e idiomas ativos sem observação permanecem desconhecidos quando não há evidência.

## Teste do jogo depois de traduzir (RPG Maker MV/MZ)

```powershell
.\opentranslator.cmd smoke --game $game
.\opentranslator.cmd smoke --game $game --maps 1-20,35 --seconds-per-map 2
```

- Abre o jogo numa pasta temporária, começa um jogo novo, passa alguns segundos em cada mapa e anota os erros de script. A pasta do jogo não é alterada: o executável roda da pasta temporária (arquivos como links físicos, pastas como junções), o save fica desligado e o som também.
- Em seguida roda de novo com os arquivos originais da última tradução (`.opent_backup`) e mostra só os erros que a tradução trouxe (`newErrors`). Erros que o jogo original também tem aparecem só como contagem (`errorsAlsoInOriginal`).
- `status`: `SMOKE_PASSED` (nenhum erro novo), `SMOKE_NEW_ERRORS` (a tradução quebrou algo), `GAME_RUNNING` (feche o jogo antes).
- Pega erros ao carregar plugins e mapas e em eventos automáticos. Erros que só aparecem mais adiante na história (um dia específico, uma batalha) continuam dependendo de jogar.

## Pendentes com motivo

O resultado de `translate` e o `report` trazem `pendingByReason`: quantos textos ficaram pendentes por cada motivo (ex.: `recusado pela checagem: MISSING_GAME_CODE`, `tradução ainda em idioma de origem`, `os serviços devolveram igual ao original`). A lista completa, texto por texto (id, arquivo e motivo), fica em `pendingReasons.items`.

## Godot com pacote criptografado (camada em tempo real)

Quando o pacote do jogo Godot 4 é criptografado, o OpenTranslator não lê nem altera o pacote. Ele usa uma camada que o próprio Godot carrega pelo `override.cfg` (o mesmo mecanismo dos mods):

```powershell
.\opentranslator.cmd runtime --game $game --action install
# abra o jogo e passe pelas telas: a camada anota em opentranslator/captured.json o texto que aparece
.\opentranslator.cmd translate --game $game --allow-partial
.\opentranslator.cmd runtime --game $game --action status
.\opentranslator.cmd runtime --game $game --action remove
```

- Sem captura, `translate` responde `RUNTIME_CAPTURE_REQUIRED` e não muda nada.
- A tradução vai para `opentranslator/translations.json`; o jogo aberto relê o arquivo em até 1 segundo. Telas novas que você abrir entram na captura; rode `translate` de novo para traduzi-las (o cache reaproveita o resto).
- Só controles com tradução automática do Godot mostram a tradução; texto desenhado de outro jeito continua no original.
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
