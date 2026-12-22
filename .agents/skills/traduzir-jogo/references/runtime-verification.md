# Verificação em execução

Comece pelo `smoke --game PASTA`, que já abre o jogo numa pasta temporária e resume em português. O restante deste roteiro é só para investigar um defeito que o `smoke` não explica.

Quando o adaptador indicar um pacote protegido sem dados editáveis, confirme se existe uma interface de localização documentada pelo próprio jogo. Plugins de projeto dependem de um ponto de instalação suportado e dicionários externos dependem de um carregador ativo. Se a interface não estiver disponível, use `observe --source en --target pt-BR` com a identidade da janela e um diretório novo. O relatório `CAPTURE_ONLY` separa regiões observadas, frases únicas enviadas ao tradutor e resultados produzidos. Revise a qualidade e conte as telas efetivamente observadas. Esse relatório não comprova texto instalado.

Na comparação estruturada, associe `sourceKind` (JSON, SCRIPT, IMAGE, DYNAMIC ou UNKNOWN), arquivo e `diskEvidence` ao esperado. No registro observado, informe `capture`, `region`, `loadEvidence`, texto, método e confiança. Um OCR que coincide com a tradução ainda requer revisão. Para botões sem rótulo interno, confira a posição na arte e a ação associada ao índice do menu.

| Estado | Evidência mínima |
| --- | --- |
| `FILE_EXTRACTED` | Ocorrência e localização no recurso de origem |
| `FILE_TRANSLATED` | Candidato associado à ocorrência original |
| `DISK_VERIFIED` | Releitura da posição ou coluna esperada e integridade |
| `RUNTIME_LOADED` | Registro da leitura do recurso e do valor na sessão identificada |
| `VISUALLY_OBSERVED` | Captura revisada com o texto esperado na cena correta |
| `PARTIAL` | Escopo observado menor que o relatado ou nível incompleto |
| `BLOCKED` | Impedimento técnico reproduzido |
| `FAILED` | Erro confirmado, com estágio e evidência |

Use [observação de jogos](game-observation.md) para registrar mudanças de tela após teclado ou mouse. Visite título, opções, novo jogo, diálogo, inventário, habilidades e menus secundários conforme disponibilidade. Teste salvar e carregar somente em slots descartáveis. Marque telas inacessíveis com motivo. Compare original, resultado esperado, hash, recurso carregado e texto visível para cada amostra.

Para testar o OpenTranslator com um runtime MZ local, use a fixture executável em `tests/manual/mzRuntimeFixture.js`. Passe `--runtime` com uma pasta MZ autorizada e `--output` com uma pasta nova fora dela. A fixture copia somente o motor e o runtime necessários e cria dados sintéticos. Ela roda a CLI, captura a janela do NW.js antes e depois da tradução, verifica em disco e restaura por sessão e hash. Os registros mostram os recursos carregados e separam as entradas aplicadas das linhas visíveis.

Em NW.js antigo, confirme `process.versions` e use `require('fs')` no código da fixture, inclusive no manipulador de erros. Reproduza falhas de Chromium headless em uma página vazia para separar problemas do ambiente gráfico de erros do jogo. Prefira uma janela normal da engine quando ela puder renderizar e capturar evidências com suas proteções em funcionamento.

1. Registre ID do job, pasta real, executável, engine, idioma, diretório de trabalho e SHA-256 dos arquivos verificados. Confira o catálogo da engine para identificar quais recursos são usados pelo executável. Verifique o estado do jogo e salve o manifesto de recuperação antes de abrir a fixture.
2. Prefira uma fixture redistribuível, perfil de saves separado ou instalação de teste já autorizada. Inspecione a configuração para que saves reais e sincronização em nuvem não participem do teste. Preserve saves existentes e pare antes de confirmar ações irreversíveis no jogo.
3. Execute com a estratégia compatível e observe inicialização e idioma ativo. Compare ao menos três valores conhecidos com a fonte aplicada, incluindo um no menu, outro em opções e um em diálogo. Confira diacríticos, quebra de linhas, caixa de texto e símbolos com as fontes do jogo.
4. Quando houver captura visual autorizada, registre caminho do artefato, título demonstrado e momento da observação. Sem captura, informe quais sinais foram obtidos, como log do carregamento ou processo ativo. Um log ou processo aberto comprova inicialização, e um hash comprova integridade em disco.
5. Feche apenas a sessão autorizada. Confira o manifesto dos saves e indique diferenças esperadas da fixture. Se precisar restaurar, selecione loja e sessão usando `backups`, execute `rollback` e compare os hashes restaurados. Guarde separadamente os resultados de inicialização, texto visível, fontes e saves. Marque como pendente qualquer etapa sem evidência.
