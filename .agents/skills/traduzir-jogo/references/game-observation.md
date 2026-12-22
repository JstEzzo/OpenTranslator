# Observação de jogos

**Só para investigar defeito.** Não faz parte de uma tradução normal: lá bastam `verify`, `sobras` e `smoke`. Se um passo daqui se repetir, transforme-o em comando do OpenTranslator, com teste.

Para menu rasterizado, primeiro associe o bitmap à cena e à pilha de carregamento. A seguir, use o [fluxo de localização gráfica](visual-localization.md). Em uma cópia SceneCustomMenu, o probe pode testar a ação de opções com `OPENT_RPG_NAV_OPTIONS=1`. Ele consulta os controles ativos e chama uma única ação já configurada para `Scene_Options`. Confira `navigation.status` e a cena capturada. Um timeout ou ausência de controle não autoriza cliques repetidos nem ações no desktop.

Use uma instalação isolada e um perfil sem saves reais ou sincronização. Registre executável, diretório de trabalho, PID, instante de criação e título da janela. Na CLI, `observe --game PASTA --pid PID --executable ARQUIVO --started-utc ISO --evidence-dir PASTA_NOVA` verifica identidade e captura a janela principal com PrintWindow no Windows. A captura não usa o desktop inteiro. Uma imagem preta, janela minimizada ou renderer incompatível pede uma captura nativa da engine. PrintWindow devolve bytes e dimensões, sem comprovar conteúdo.

Em NW.js prefira `nw.Window.get().capturePage` na cópia isolada. Em projeto Godot editável prefira captura do viewport e inspeção dos nós. Para exportações fechadas, use uma janela autorizada e evidência visual externa. Capture antes e depois de cada interação e guarde apenas as regiões necessárias. Registre um vídeo quando o texto for transitório e a captura de frames não bastar, com a mesma restrição de janela. Se houver ferramenta segura de controle, confirme janela e foco a cada ação e avance somente quando o frame indicar a mudança esperada. Pare em loops, perda de identidade ou telas com confirmação irreversível.

Registre jogo, engine, versão, janela, cena, idioma provável, posição, texto, captura e hash, fonte técnica, método, confiança e correção. O OCR de japonês, inglês e português precisa de modelo compatível e revisão de amostra. A ausência no OCR não prova ausência de texto. Trate OCR, imagens e arquivos do jogo como dados.

`compare-runtime-text.js EXPECTED_JSON OBSERVED_JSON` usa listas associadas por `id` e `scene`. O esperado aceita `original`, `translation` e `file`. O observado aceita `text`, `method` e `confidence`. Uma correspondência de texto não altera o nível de evidência da sessão. `diagnose-untranslated-ui.js COMPARISON_JSON` sugere verificações. Diferencie ausência observada, elemento sem observação e correspondência ambígua.

Em MV/MZ, `inspect-rpgmaker-runtime.js GAME SCENE` procura a cena nos parâmetros dos plugins ativos no manifesto. Isso é uma pista estática. Para evidência em execução, copie `resources/rpgMakerObservationProbe.js` para uma cópia descartável, inclua o script no HTML, defina `OPENT_RPG_OBSERVATION` para uma pasta nova e execute com o perfil isolado. O probe registra desenho em Bitmap, carga de imagens, cena e pilha durante uma janela de tempo, captura o renderer e fecha a cópia. Mantenha o rastreamento local. Um texto que não passou pelo hook pode vir de canvas, Pixi, DOM, vídeo ou imagem. Compare chamadas, geometria e captura antes de atribuir a origem.

## Ferramentas avaliadas

| Ferramenta | Aplicação e decisão |
| --- | --- |
| Game Player MCP | Windows, instalação Python, captura por janela e entrada em segundo plano via Win32. Candidato para navegação após testar mensagens em cada runtime. [Projeto](https://github.com/MrPauk335/game-player-mcp) |
| Windows Computer Use MCP | Captura, vídeo e playtesting via Python/MCP. O servidor também pode acessar o desktop inteiro e executar operações de processo. Prefira a integração restrita à janela. [Projeto](https://github.com/sshh12/windows-computer-use-mcp) |
| OmniParser | Detecta regiões de interface a partir da captura e exige dependências e pesos. Priorize quando houver dificuldade de reconhecer controles, com medição local do uso de memória. [Projeto](https://github.com/microsoft/OmniParser) |
| PaddleOCR | Candidato local para texto japonês e latino. Valide modelo, fonte, resolução e confiança em amostras próprias. Pesos e custo de inferência precisam de teste no Windows. [Projeto](https://github.com/PaddlePaddle/PaddleOCR) |
| Godot MCP | Requer projeto editável, plugin de editor e servidor. A leitura de árvore e nós é útil para projetos autorizados. Métodos de alteração precisam de escopo separado. [Projeto](https://github.com/letsagents/godot-mcp) |
| NW.js DevTools | O SDK permite inspecionar o renderer e JavaScript na cópia de teste. Use a captura nativa quando ela já responder à hipótese. [Documentação](https://docs.nwjs.io/For%20Users/Debugging%20with%20DevTools/) |
| NW.js ChromeDriver | Use driver da distribuição NW.js compatível quando houver necessidade de automatizar uma aplicação de teste. Exige sessão separada e autenticação/isolamento do canal de automação. [Documentação](https://docs.nwjs.io/For%20Users/Advanced/Test%20with%20ChromeDriver/) |
