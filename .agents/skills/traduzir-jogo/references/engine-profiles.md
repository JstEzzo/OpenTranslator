# Perfis de engine

Para panoramas de SceneCustomMenu, combine manifesto, índice do controle e `loadParallax` em execução. Rótulos vazios nos comandos podem indicar um menu desenhado no fundo. A edição do PNG mantém o layout e os handlers do jogo. Veja [localização gráfica](visual-localization.md).

Consulte config/engineCompatibility.json, config/automationCompatibilityEvidence.json e docs/engines/ENGINE_SUPPORT_MATRIX.md.

- MV/MZ: scripts principais, JSON data/www, NW.js, eventos, menus, plugins e teclado. O perfil `rpgmaker-mv-mz-event-profile-325` cobre o texto do comando de perfil de ator. Preserve o ID em mapas e eventos comuns.
- XP/VX/VX Ace: diferencie RGSS1/2/3, Ruby Marshal, codificação e arquivos empacotados.
- Godot 3/4: confira versão e flags de PCK solto ou embutido, dicionários, cenas, scripts compilados e fontes. O perfil `godot-regional-flat-json-catalog` exige correspondência exata ou regional única e preserva os demais idiomas. Consulte também a evidência de dicionários l10n.
- Unity: diferencie Managed e IL2CPP. Verifique fontes TextMeshPro e versão do loader, se aplicável.
  Poucos textos extraídos de um jogo grande = textos em objetos não lidos (2026-12-22): TextMeshPro usa `m_text`, `UI.Text` usa `m_Text`. Campos por idioma nos scripts do jogo (`EN_Text`/`JP_Text`, `bark`/`JP_Bark`) são lidos em um idioma só, então o jogador precisa deixar o jogo nele. Campos que o código compara com texto fixo ou grava no save são chaves e ficam no original (`unity_fields.py`, `ManagedTextFlow.cs`).
- Wolf 1/2/3: verifique versão, codificação, reconstrução e restauração.
- Ren'Py 6/7/8: diferencie Python 2 e 3, scripts, RPA e RPYC. Preserve tags e interpolação.
- Unreal: separe LocRes, Pak e IoStore. Confira prioridade e idioma carregado.
- Electron/HTML5: verifique package.json, ponto de entrada, ASAR e recursos usados.

## Incompatibilidades registradas

- MV/MZ, comando de evento 325 com perfil de ator ausente. Consulte `rpgmaker-mv-mz-event-profile-325`. Preserve o ID e traduza somente o argumento de perfil.
- Godot 4, escolha incorreta de dicionário regional em PCK. Consulte `godot-regional-flat-json-catalog`. Use a localidade completa quando houver mais de uma região.
- Godot 4, seleção regional em colunas CSV ou TSV empacotadas. Consulte `godot-regional-csv-tsv-columns`. Compare o cabeçalho de idioma e confirme que as colunas vizinhas permanecem intactas.
- Godot 4, CSV de localização solto. Consulte `godot-loose-csv-column-application`. Se a descoberta listar a tabela e a extração retornar zero, confira o contrato `{ header, entries }` do parser. Verifique a coluna exata do idioma de destino, as colunas vizinhas e o hash após restauração. Uma validação gráfica requer que o jogo selecione a coluna traduzida. A fixture gráfica 4.7.2 usa leitura direta do CSV pelo jogo; projetos que importam recursos `.translation` precisam de validação própria.
- Ren'Py: `smoke` (e o `--conferir`) faz o motor do próprio jogo ler os arquivos de `game/tl/pt_BR` numa pasta temporária, formata cada fala como na tela e diz arquivo e linha recusados. Sintoma `TypeError: %d format` ou erro de tag no meio do jogo: `%` solto (o motor faz `fala % variáveis`) ou `{/i} {i}` trocados na tradução; o reparo está em `healRenpyVariables`. Teste: `renpyEngineCheck`.
- Godot, qualquer versão: o formato e o método de cada uma (1.0 a 4.8) estão em `docs/engines/GODOT_VERSOES.md`. Sintomas e causas: menu em inglês com tabela `.translation` no pacote (o CSV não é o que o jogo lê); texto de script sem traduzir em jogos 4.0 a 4.4 (camada antiga: refaça a tradução); aviso "recursos não puderam ser lidos". Teste: `godotVersions`, que também roda os motores oficiais com `OT_GODOT_DIR`.
- Godot 4, história em JSON próprio do jogo (`dialogue/*.json`) e menus nos scripts (`.gdc`). Sintoma: `dry-run` com poucas dezenas de textos e pacote grande. `godot_dialogue_json.py` traduz no pacote só os campos de exibição (`text`, `desc`, `title`, `subject`...); valor que também é chave, condição ou constante de script fica no pacote e vai para a camada em tempo real, junto com as frases dos scripts (`godotScriptStrings.js`), inclusive modelos como `Day %d`. Scripts nunca são alterados. Teste no motor: `OT_GODOT_EXE=<exe Godot 4>` com `tests/unit/engines/godotDialogueJson.test.js`.
- GDevelop, objeto de texto legado ausente da extração. Consulte `gdevelop-legacy-text-string`. Use o campo legado `string` quando o campo moderno `content.text` estiver ausente.
- Electron com app web empacotado (Vite/webpack) em `app.asar`: o texto fica no bundle `dist/assets/index-*.js`, em `JSON.parse('…')`, literais `{who,text}` e templates. Sintoma: poucos textos extraídos, todos de `package.json`/`tsconfig.json`. Consulte `electron-asar-web-bundle-json-parse` (`src/engines/electron/webBundleStrings.js`): cada string é traduzida em todas as ocorrências ou em nenhuma (chaves de mapa e `===` acompanham; `id`/`bg`/nomes de assets/`includes` protegem). O repack recalcula o SHA-256 por arquivo; se o fuse `EnableEmbeddedAsarIntegrityValidation` estiver ligado, o apply recusa (`ASAR_INTEGRITY_FUSE`). Só strings com letra não-ASCII entram (bundles com texto em inglês ainda não são cobertos). Desde 2026-12-09 o backup do `app.asar` é uma sessão normal (`backups` lista, `rollback --session JOB --store engine` desfaz); `app.asar.orig` só existe de aplicações antigas e o `rollback` do adapter ainda o usa. Caso real: 4039 textos, 4001 aplicados e verificados em disco, ~50 s com cache.
- Electron com uma tradução pronta em pasta solta (`resources/patch`) que o jogo lê antes do `app.asar`: gravar no pacote não aparece na tela. O `dry-run` avisa e mostra o idioma; a tradução parte dela, fica no lugar dela, e o pacote não muda. Só vira texto o que essa tradução mudou em relação ao pacote. Um atualizador que venha com ela pode trazer o idioma dela de volta.
- GDevelop: confira objetos de texto, instâncias e a variante do esquema. O perfil `gdevelop-legacy-text-string` mantém a chave legada `string`, símbolos e identificadores durante aplicação e rollback.

## Inspeção técnica

| Engine | Identificação e caminho de execução | Verificação e proteção |
| --- | --- | --- |
| MV/MZ | Confirme versão em `rpg_core.js` ou `rmmz_core.js`. Rastreie `rmmz_managers.js`, `rmmz_objects.js`, `rmmz_scenes.js`, `rmmz_windows.js`, manifesto e plugins ativos. Compare `System.json`, mapas, eventos comuns, comandos 101/401 e escolhas. | No NW.js, confira a cena ativa, `Bitmap.drawText`, Window_Base, parâmetros e chamadas do plugin. Procure canvas, texturas, parallax e rótulos em imagens. Teste em cópia e proteja dados e manifesto. |
| Godot | Identifique versão do executável ou cabeçalho PCK. Diferencie projeto editável, cenas `.tscn`, cenas compiladas e exportação. Confira `.translation`, CSV, script e localidade ativa. | Em projeto editável inspecione Label, Button e RichTextLabel e compare os recursos importados. Use viewport ou janela da exportação. Restaure o CSV ou pacote integral e confirme o hash. |
| Unity | Confira versão, Managed, metadata IL2CPP e catálogos de localização. | Em projeto próprio use Inspector e console para confirmar localidade, TMP e fonte. Em exportação use captura autorizada. Preserve assets e bundles. |
| RGSS e Wolf | Distinga RGSS1/2/3 e versão Wolf por cabeçalhos, layout e runtime. Confira Marshal, arquivos de eventos, scripts e codificação. | Reextraia a reconstrução e teste menus e mensagens. Preserve arquivos empacotados originais e teste restauração. |
| Ren’Py | Confirme a versão em log ou runtime. Confira labels, `tl`, RPA, RPYC, tags e interpolação. | Use execução de projeto editável para conferir idioma, menus e diálogo. Preserve scripts e hashes e isole saves. |
| Unreal | Confirme versão pelo projeto ou metadados. Rastreie prioridade de LocRes, Pak e IoStore. | Em projeto próprio compare cultura e widgets UMG. Em exportações feche o escopo aos recursos acessíveis e preserve os contêineres. |
| Adobe Flash | Um `.exe` só, com o SWF no fim (assinatura `0xFA123456`), ou `.swf` solto. O leitor `src/engines/flash/` lê os textos do ActionScript 3 pelo lugar onde o código os usa. | Textos comparados, nomes de animação e buscas ficam no original. Fonte embutida sem acento recebe a letra com o desenho da letra base. ActionScript 1/2 e LZMA não são lidos. |
| GDevelop e Electron | Confira versão e estruturas do projeto, manifestos, ASAR, cenas e scripts. | Em builds autorizados inspecione DOM ou canvas. Confira o objeto realmente exibido e preserve o projeto ou pacote. |

Caso observado no MZ com SceneCustomMenu. A cena `taitoru2` vem de `Scene13` no manifesto ativo. Os quatro rótulos já estão rasterizados no parallax `タイトル画面.png`. Alterações em termos de `System.json` não mudam esses pixels. O nome da cena e o parâmetro ajudam a localizar o recurso em outras instalações com o mesmo esquema.

## Plugins MV/MZ: base de referência (2026-12-19)

38 coleções públicas do GitHub (1.806 plugins, 41.020 parâmetros) ficam em `Desktop\Arquivos Switch\Plugins-RPGMaker-referencia`, fora do projeto; são só para leitura, nunca execute. `base.json`, na mesma pasta, diz como cada parâmetro é classificado: `text`, `setting`, `key` ou `code`.

- Antes de mudar uma regra de plugin: `node tools/pluginCorpusAudit.js --games <pasta dos jogos> --out antes.json`; depois da mudança, o mesmo com `--compare antes.json`. Toda queda precisa de um motivo. Só mostra nomes e quantidades.
- `node tools/pluginCorpusAudit.js <pasta de plugins>` lista o que parece classificado errado (grupos A a E).
- Notas (`@type note`) são guardadas como texto JSON: o extrator abre, traduz só o conteúdo e guarda de novo.
- Campo `...Name`/`...Label` que o código compara com outro valor, ou usa como índice, é chave e não é traduzido.
- "Untitled" e "Subtitle" na VisuStella querem dizer "vazio"; traduzidos, aparecem no menu de título.
