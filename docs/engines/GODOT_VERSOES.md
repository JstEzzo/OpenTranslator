# Godot: todas as versões e como cada uma é traduzida

Levantado em 2026-12-20 no código-fonte oficial (github.com/godotengine/godot), nas 75 versões estáveis de 1.0 a 4.8.
Arquivos que definem os formatos: `core/io/file_access_pack.*`, `core/io/resource_format_binary.cpp`, o tokenizador do
GDScript e `core/string/optimized_translation.*`.

| Versão | Pacote (PCK) | Recurso binário | Script compilado | Cenas no pacote | Situação |
|---|---|---|---|---|---|
| 1.0, 1.1 | 0 | 0 | 3, 4 | binárias | Aceito pelo leitor do 2.x, sem nenhum teste; scripts não lidos |
| 2.0 a 2.1.6 | 0 | 1 | 10 | binárias ou texto | Testado no motor 2.1.6 |
| 3.0.x | 1 | 3 | 12 | texto (padrão) ou binárias | Mesmo leitor do 3.6; script 12 conferido só pelo código-fonte |
| 3.1 a 3.6.3 | 1 | 3 | 13 | texto (padrão) ou binárias | Testado no motor 3.6.2 |
| 4.0 a 4.2.2 | 2 | 5 | não há (vai o `.gd`) | binárias, às vezes compactadas | Testado no motor 4.0.4 |
| 4.3 a 4.4.1 | 2 | 6 | 100 | idem | Testado no motor 4.4.1; script compilado 100 só por teste sintético |
| 4.5.x, 4.6.x | 2 e 3 | 6 | 101 | idem | Leitura por testes sintéticos |
| 4.7.x, 4.8 | 2, 3 e 4 | 6 | 101 | idem | Leitura conferida em jogos 4.7.1; motor 4.7.2 com pacote sintético |

## Método de cada tipo de texto

| Onde está o texto | Versões | Como é traduzido |
|---|---|---|
| Cena `.scn`, inclusive compactada (`RSCC`: FastLZ, Deflate, Zstandard, Gzip) | 2, 3, 4 | No pacote. A compactada volta sem compactação, que toda versão lê |
| Cena em texto `.tscn` | 2, 3, 4 | No pacote |
| Localização compilada `.translation` (`.xl` no Godot 2) | 2, 3, 4 | No pacote, texto por texto; as chaves ficam iguais |
| `.po` | 2, 3, 4 | No pacote |
| CSV/TSV | 3, 4 | No pacote. Se existe a tabela compilada dele, o jogo lê a compilada: o CSV é ignorado |
| JSON de história, Dialogic (`.dtl`) | 3, 4 | No pacote |
| Scripts (`.gd`, `.gdc`), recursos do jogo (`.res`, `.tres`), variáveis de nós | 2, 3, 4 | Camada em tempo real: o arquivo nunca muda, só o que aparece na tela |
| Pacote com índice criptografado | 2 a 4 | Não é lido. Só a camada, com o que o jogo mostrou na tela |

A camada é carregada pelo `override.cfg`, que o próprio motor procura. Cada geração tem o seu script, escolhido pelo
cabeçalho do pacote: `ot_runtime2.gd`, `ot_runtime3.gd` e `ot_runtime.gd` (Godot 4). No Godot 2 o `override.cfg` é
procurado na pasta em que o jogo foi iniciado; abrir por duplo clique funciona.

## Limites

- Índice criptografado e scripts `.gde`: não são lidos.
- `PCK_SPARSE_BUNDLE` (4.5+): arquivos fora do pacote; recusado com esse código.
- Arquivos delta de patches (4.6+) e `.mo`: não são lidos.
- Godot com C#: textos dentro das `.dll` não são lidos; a camada traduz o que tiver sido capturado na tela.
- O painel de trapaças (F8) só existe para Godot 4.
- Texto desenhado em imagem: aba Traduzir imagens.

## Defeitos corrigidos nesta revisão

- A camada chamava `can_auto_translate()`, que só existe a partir do 4.5: de 4.0 a 4.4 dava erro e deixava texto sem traduzir.
- O painel F8 usava `Vector2.max()`, que não existe no 4.0: ele não abria.
- Godot 2 e 3 só tinham leitura parcial, sem aplicação.
- Jogos com mais de um pacote, ou pacote mais arquivos soltos, eram recusados.

## Como repetir o teste nos motores

`tests/unit/engines/godotVersions.test.js` usa arquivos que os motores oficiais gravaram. Com
`OT_GODOT_DIR=<pasta com 2.1.6, 3.6.2, 4.0.4 e 4.4.1>` ele abre cada motor e confere o texto mostrado;
`OT_GODOT_WRITE=1` grava os arquivos de novo.
