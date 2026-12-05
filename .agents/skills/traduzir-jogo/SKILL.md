---
name: traduzir-jogo
description: Diagnosticar, traduzir e validar jogos com OpenTranslator; corrigir incompatibilidades de engines e adapters no projeto, criar testes de regressão e atualizar o conhecimento de compatibilidade da skill quando uma solução for comprovada.
---

# Traduzir jogos com OpenTranslator

1. Localize o projeto pelo remoto JstEzzo/OpenTranslator e pela presença de opentranslator.cmd e src/core/gameService.js. Confira primeiro o repositório atual e `Desktop\Arquivos Switch\OpenTranslator` (pasta raiz oficial; `Documents\ChatGPT\mtool\OpenTranslator` é a cópia antiga). Leia AGENTS.md e preserve alterações existentes.
2. Confirme a pasta e se o jogo está fechado. Execute detect, analyze --diagnostics, compatibility, doctor e dry-run. Compare engine, versão, formato e erro com os [perfis de engine](references/engine-profiles.md). Se as condições de um perfil conhecido coincidirem, reaproveite a correção e valide a nova pasta.
3. Execute translate na pasta indicada, com origem explícita quando conhecida, destino pt-BR e --offline --provider local_marian por padrão. Confirme os arquivos afetados e o backup do adaptador. Use --allow-partial somente se autorizado.
4. Retenha o ID do job. Use report, verify e backups. Siga o [roteiro de execução](references/runtime-verification.md) para validar a cena, idioma e arquivos ativos. Registre separadamente disco e execução. Leia [qualidade](references/translation-quality.md).
5. Em falhas, siga [diagnóstico](references/troubleshooting.md) e [aprendizado](references/learning-protocol.md). Reproduza o estágio com uma fixture, corrija o componente reutilizável e valide aplicação e recuperação. Se a hipótese não produzir novas evidências, investigue outra causa ou registre o bloqueio.
6. Quando houver janela autorizada, siga [observação de jogos](references/game-observation.md). Observe título, opções e uma amostra de jogo com saves isolados. Rastreie botões persistentes até o recurso carregado, o plugin, a chamada de desenho ou a imagem. Registre o que apareceu e o que ficou sem observação.
7. Reexecute a regressão, a verificação de disco e o teste em execução quando viável. Registre a correção no catálogo apenas no nível de evidência demonstrado. Entregue relatório por tela e recurso, com estado, limitações e recuperação.

Para palavras incorporadas a imagens, siga [localização gráfica](references/visual-localization.md). Mantenha OCR e renderização separados, revise regiões e traduções e teste o recurso localizado somente na cópia autorizada.

No aplicativo, use **Traduzir imagens** para revisar PNG avulso, pasta ou jogo da biblioteca. Confira os candidatos ao adicionar uma pasta com jogos aninhados e a fila gráfica depois de usar a opção de imagens em **Traduzir jogo**.

No RPG Maker MV/MZ, associe o rastro do probe ao jogo selecionado. Compare original, versão anterior e prévia. Registre a máscara e a comparação na escala do jogo, e diferencie os resultados automáticos dos corrigidos na revisão.

Preserve saves, placeholders e comandos. Respeite DRM, anticheat, criptografia e controles de acesso. Em modo offline, mantenha os textos no computador. Use fixtures redistribuíveis e mantenha recursos proprietários fora do repositório.

Exemplo: `./opentranslator.cmd translate --game 'D:\Jogos\Projeto 日本語' --source ja --target pt-BR --offline --strict`. Consulte docs/engines/OPENTRANSLATOR_CLI.md para ver os comandos completos.
