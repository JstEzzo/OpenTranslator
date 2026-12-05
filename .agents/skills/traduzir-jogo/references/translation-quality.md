# Qualidade e cobertura

Em imagens, confira recortes que separam rótulos vizinhos, confiança do OCR e legibilidade no estado de foco. Compare o alfa integral e os pixels fora das regiões. Dentro das regiões, revise vestígios de glifos, mudanças no fundo, contraste, estilo e centralização. Apresente o resultado como revisão pendente se houver arte danificada ou ação ambígua.

No OCR automático, confira a orientação sugerida por região. Leituras horizontais de baixa confiança podem ser reavaliadas com rotação de 180° ou espelhamento. Para regiões verticais, o OCR pode tentar 90° e 270°, preservando o fluxo próprio do japonês vertical. Símbolos isolados e caracteres únicos pouco confiáveis podem ficar fora da lista automática. Confira o original e use um recorte manual quando houver um rótulo curto legítimo. Para fundos texturizados, compare a prévia em Texto comum com a opção G’MIC e inspecione o Fundo limpo antes de aprovar.

| Categoria | Verificação |
| --- | --- |
| Menu, botão, configuração | Compare a função do controle, o estado alternado, os termos do glossário e a largura em pixels. |
| Diálogo e tutorial | Confira fala anterior e seguinte, personagem, ritmo, quebras, instruções e variáveis. |
| Item e habilidade | Confira nome consistente, quantidade, símbolos e descrição na janela real. |
| Sistema e texto dinâmico | Teste substituição de variáveis, plural, caracteres, escapes, placeholders e transições. |
| Imagem com texto | Confira posição, transparência, dimensões, sobreposição e legibilidade com o fundo. |

Associe cada amostra à cena, ao identificador, ao arquivo e à largura disponível. Compare antes e depois e registre texto cortado, fonte incompatível, glifos ausentes, quebra inadequada, espaçamento, sobreposição, duplicação ou identidade sem justificativa. Registre idioma provável, região e incerteza do OCR. Outra estratégia de recuperação requer motivo, perfil usado, saída e revisão.

Revise os textos por arquivo, papel, cena e personagem. Use glossário para nomes e termos recorrentes. Confira escapes, tags, espaços, quebras, truncamento e repetição. Separe problemas estruturais de revisão linguística.

Conte as ocorrências de origem, inclusive quando o provedor reutilizar uma tradução duplicada. Registre entradas dispensadas, pendentes e não avaliadas. Inclua imagens com texto, fontes, recursos criptografados e conteúdo dinâmico nas limitações. Uma conferência por hash mede a integridade dos arquivos.

No Marian local, o fluxo direto tenta uma segunda decodificação para até 48 entradas rejeitadas por repetição, saída idêntica ou saída do modelo que exige revisão. Confira o motivo de cada entrada e separe aprovação automática de aprovação linguística. Examine o diálogo com frases vizinhas antes de instalar resultados duvidosos num jogo real. Mantenha escapes e variáveis sujeitos à mesma validação nas duas passagens.

No RPG Maker MV/MZ, compare as linhas do evento e a caixa renderizada. Uma repartição dos comandos 401 pode manter a quantidade de linhas e preservar expressões como «por favor», enquanto a quebra por pixels depende da fonte e da largura real da janela.

Quando o NW.js abrir sem o diagnóstico encontrar `Scene_Title`, registre o nome da cena ativa e capture a janela antes de atribuir a falha à inicialização. Um plugin pode substituir a cena de título e desenhar botões que ficam fora de `System.json`. Verifique a origem dos rótulos e dos recursos gráficos antes de declarar a cobertura do menu. Registre também se a tela de opções foi alcançada por interação normal ou por instrumentação.
