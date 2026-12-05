# Diagnóstico

Se OCR fragmentar um botão, compare detecção automática com o modo de linha única após revisar o recorte. Se a máscara atingir arte fora do glifo, restrinja a região e preserve a fonte original para comparação. Em SceneCustomMenu, confira `_customWindowMap`, janela ativa, handler de confirmação, índice e decisão vinculada antes de atribuir a falha à coordenada do clique.

| Sintoma | Evidência e hipótese | Diagnóstico e correção | Regressão e conclusão |
| --- | --- | --- | --- |
| A. Jogo permanece em japonês | Janela, cena, idioma e plugin ativo | Compare recurso realmente carregado, catálogo, desenho e imagem | Fixture com locale e cena reais, texto observado na captura |
| B. Extração vazia | Inventário, assinatura, versão e erro do parser | Reproduza com formato mínimo e verifique empacotamento e filtros | Extração da ocorrência e motivo explícito nos recursos ilegíveis |
| C. Tradução só em disco | Hash e relatório com a chave ou coluna | Verifique importação, cache, locale e sobrescrita do plugin | Mesmo recurso em execução e nova captura |
| D. Botões rasterizados | Compare quadro com imagem original | Isole OCR e tradução gráfica. Preserve dimensões, alfa, assets originais e áreas de clique | Confira pixels, foco e rótulo em cópia isolada |
| E. Jogo trava | Logs e comparação com execução original | Confira encoding, estrutura, placeholders e plugins. Restaure o job quando necessário | Executável inicia e arquivos restaurados passam por hash |
| F. Janela sem controle | PID, horário, foco e permissões | Use captura nativa ou nomeie o bloqueio. Pare se o alvo mudar | Confirme cada ação por mudança na janela autorizada |
| G. OCR sem resultado | Região, contraste e quadro original | Confirme resolução, texto animado, modelo de idioma e fonte | Valide com leitura humana ou outro frame |
| H. Texto cortado | Janela, fonte, escala e largura | Compare medição real, quebras e tradução alternativa | Captura com limites e glifos preservados |

- Extração vazia ou falha: confirme assinatura, subpasta e parser. Marque recursos ilegíveis como desconhecidos.
- Provedor local: rode doctor com --source. Verifique Python, modelo e DLLs. Use --local-config para outro ambiente.
- Instalação portátil: gere o perfil `cli` em uma pasta nova fora do checkout. Ele leva Node, CLI e o helper Windows, com dependências opcionais de assets Unity documentadas no manifesto. Forneça o Python e os modelos locais separadamente. Declare os caminhos de modelo e cache relativos ao arquivo `--local-config`. Confirme a execução a partir de outro diretório de trabalho. No Windows, se os arquivos Unicode existem e Marian falha ao abrir o vocabulário, diferencie falha no carregamento de SentencePiece, corrupção do modelo e timeout na sondagem de dependências.
- Texto no disco que não aparece: rastreie o executável, diretório de trabalho, idioma e recurso realmente carregado.
- Operação interrompida: use report e backups. Retome com translate --game PASTA --resume ID quando o job se declarar retomável. Confirme PID e recuperação antes de remover um lock órfão.
- Recuperação: use rollback --game PASTA --store STORE --session ID com os valores de backups. Confira a restauração e preserve os diagnósticos.
