---
name: traduzir-jogo
description: Traduz jogos para PT-BR usando o OpenTranslator (CLI opentranslator.cmd) e corrige o OpenTranslator quando ele falha. Use quando o usuário pedir "traduza esse jogo", mandar a pasta de um jogo, disser que um jogo "não traduziu", "ainda tem texto em japonês/inglês/chinês", "faltou traduzir", ou pedir para o OpenTranslator suportar uma engine, plugin ou formato.
---

# Traduzir jogo com OpenTranslator

Projeto: `Desktop\Arquivos Switch\OpenTranslator` (raiz oficial). `Documents\ChatGPT\mtool\OpenTranslator` é cópia antiga: não use nem edite. Leia `AGENTS.md` antes de mudar código.

## Regras do dono do projeto

Aprendidas em muitas sessões anteriores; siga sem perguntar de novo.

1. **Quem traduz é o OpenTranslator.** Nunca traduza textos à mão, no chat ou editando arquivos do jogo diretamente. Se o OpenTranslator não consegue, conserte o OpenTranslator e rode de novo.
2. **Correções gerais, nunca para um jogo só.** Corrija o adapter, parser ou classificador para a classe de jogos (engine, versão, plugin, formato). Nada de casos especiais com nome de jogo ou caminho fixo.
3. **Traduza na pasta original do jogo.** Não crie cópias "- PT-BR" nem pastas de saída. O backup automático do OpenTranslator fica (é o que permite `rollback`); não crie backups extras por conta própria.
4. **Aplique o que passou na validação.** Use `--allow-partial` por padrão: textos validados vão para o jogo e os pendentes ficam no idioma original e são listados no relatório. Só use o modo estrito (padrão da CLI) se o usuário pedir.
5. **Seja rápido e direto.** Rode o diagnóstico de uma vez, decida sozinho o que for técnico e responda com resultado, não com perguntas. Pergunte só o que for decisão do usuário (ex.: enviar textos a um serviço online).
6. **Não diga "traduzido" sem conferir.** Gravar no disco não prova que aparece no jogo. Diga exatamente o que foi verificado.

## Fluxo

Execute na raiz do projeto, **em PowerShell**. `$game` é a pasta onde está o executável do jogo. No Git Bash o `opentranslator.cmd` quebra porque o caminho do projeto tem espaço ("Arquivos Switch"); lá use `./bin/node.exe src/cli/main.js <comando> ...` com os mesmos argumentos.

### 1. Pré-checagem
- O jogo está fechado? (`GAME_RUNNING` bloqueia a tradução.)
- Se o usuário usa o aplicativo: um servidor antigo na porta 8080 pode continuar rodando código velho depois de uma correção. Feche pelo **Exit OpenTranslator** do tray e reabra antes de pedir novo teste.

### 2. Diagnóstico (um comando só)
```powershell
.\opentranslator.cmd dry-run --game $game
```
O resumo sai em português: motor e versão, arquivos, quantos textos e onde estão, idiomas que o jogo já traz, plugins, tradução anterior e se o jogo está aberto. Não altera nada. Compare com os [perfis de engine](references/engine-profiles.md); se um perfil conhecido coincidir, reaproveite a solução.

**Use só os comandos simples do programa, sem pipe, filtro nem script próprio** (nada de `ls`/`find` na pasta do jogo ou `--json | node -e`). Se faltar informação na saída, acrescente-a ao comando do OpenTranslator, com teste. `detect`, `analyze`, `doctor` e `--json` só para investigar um defeito.

**Provedor: Google.** Em 2026-12-05 o dono desativou a tradução offline (modelos Marian e `data/local-translation.json` removidos) e escolheu traduzir mandando os textos ao Google. Isso já está autorizado: não pergunte de novo, e não reinstale nem sugira o offline a menos que o dono peça. O Google bloqueia (429/CAPTCHA) em jogos grandes; o OpenTranslator pausa sozinho. Espere o bloqueio passar e retome com `--resume`; nunca tente contornar o bloqueio.

### 3. Tradução
```powershell
.\opentranslator.cmd translate --game $game --allow-partial --conferir
```

Para **refazer** uma tradução é o mesmo comando, sozinho: ele desfaz a anterior, traduz, relê os textos, compara os saves e abre o jogo. Não rode `rollback` antes, nem junte `verify`, `sha256sum`, `cut` ou `grep` (o `cut` ainda esconde o andamento).
- **`--conferir`** já faz o `verify` e o `smoke` no fim e dá um resumo só. O `smoke` abre o jogo traduzido e, só se ele tiver erro, também o original (sem tradução, no idioma dele: avise o dono) e demora conforme os mapas; `--maps 1-20` limita. Para não abrir o jogo, tire o `--conferir` e rode só o `verify`.
- **`--imagens`** também lê os PNGs (OCR). Prévias novas esperam a aprovação do dono na aba Traduzir imagens. Use quando ele pedir imagens.
- **Com o app aberto, o `translate` roda dentro dele** (mesmo job, opções salvas do app, log `data/openT.log`, aparece na janela); o stderr mostra `"event":"using_app"`. É o caminho preferido: o que funciona aqui funciona no programa. Sem app aberto ele roda sozinho (`"where":"cli"`) com as mesmas opções. Ctrl+C no modo app só para de acompanhar; cancele no app.
- Sem `--provider/--source/--target` valem os do app (o dono usa `multi`); passe-os só se o dono pedir outro.
- **Gargalo:** no fim, o evento `timing` do stderr (e `performance` no JSON) dá o tempo total, cada etapa (`até o fim` = etapa onde parou) e, no revezamento, textos/pedidos/segundos de cada serviço. Use isso para responder por que demorou.
- `--strict` e `--allow-partial` não podem ser usados juntos.
- Glossário de nomes e menus: `--glossary termos.json` com `[{"term":"New Game","translation":"Novo jogo"}]`.
- Ctrl+C cancela; retome com `--resume ID_DO_JOB` na mesma pasta. A memória de tradução reaproveita o que já foi traduzido, então repetir é barato.
- Guarde o **ID do job**.

### 4. Conferência
O `--conferir` já cobre isto. Avulsos, só com a pasta do jogo:
```powershell
.\opentranslator.cmd verify --game $game                    # relê os textos do jogo e diz se a tradução está no lugar
.\opentranslator.cmd sobras --game $game                    # o que ficou no idioma original, por lugar e motivo (só contagens)
.\opentranslator.cmd smoke  --game $game                    # RPG Maker MV/MZ: abre o jogo numa pasta temporária e mostra só os erros novos
.\opentranslator.cmd report --game $game --output relatorio.md
```
Códigos de saída: `0` ok, `2` comando errado, `3` parcial ou não verificado, `4` falhou, `5` nada traduzido, `130` cancelado.

| Código no resultado | O que fazer |
|---|---|
| `NO_DISPLAY_TEXT_FOUND` / `FAILED_EXTRACTION` | Formato não lido. Vá para **Texto faltando** abaixo. |
| `INCOMPLETE` | Leia `pendingByReason` no resultado; se forem muitos do mesmo tipo, é defeito do OpenTranslator: corrija. |
| `MISSING_SENTENCE` | O modelo descartou frases de um bloco. Fica pendente após uma nova tentativa; muitos casos indicam problema de segmentação. |
| `FAILED_QA` | Placeholders ou repetição rejeitados. Confira se a regra de QA tem falso positivo (ex.: `{ }` do original) antes de culpar o tradutor. |
| `TRANSLATION_SOURCE_ALREADY_MODIFIED` | O `translate` já desfaz sozinho a tradução anterior, sem `rollback` manual. Se mesmo assim aparecer, os arquivos foram mexidos por fora do OpenTranslator: avise o dono e não force. |
| `INCOMPLETE_RATE_LIMITED` | O Google bloqueou. Espere (minutos a horas) e retome com `--resume ID_DO_JOB`; o que já foi traduzido fica no cache. |
| `OFFLINE_TRANSLATION_DISABLED` | O comando usou o provedor offline, que está desativado. Rode de novo com `--provider google`. |

**Não leia os textos do jogo** (regra do CLAUDE.md): para saber se a tradução ficou boa, pergunte ao dono. O QA rejeita saídas com frases a menos (`MISSING_SENTENCE`) ou marcadores quebrados; muitos casos do mesmo tipo indicam defeito do OpenTranslator: corrija em `src/core/quality/translationQuality.js`.

Quando houver autorização para abrir o jogo, confira título, opções e um diálogo seguindo o [roteiro de execução](references/runtime-verification.md) e a [observação de jogos](references/game-observation.md).

### 5. Resposta ao usuário
Curta, em português: engine/versão, textos aplicados e pendentes (com os motivos), o que foi conferido no disco e o que foi visto no jogo, e como desfazer (`rollback --game PASTA`). Sem jargão desnecessário.

## Texto faltando (a reclamação mais comum)

Quando o usuário mostra frases que continuam no idioma original, procure **todas** as ocorrências daquele tipo, não só as frases enviadas:

1. Rode `sobras --game $game`: mostra onde ficou texto no idioma original e por quê, sem mostrar as frases. Se a frase que o dono mandou não estiver nas contagens, o defeito é do `sobras`: corrija-o também. Com o lugar, descubra o **mecanismo**: plugin, comando de evento, comentário usado como texto, CSV carregado por plugin (`\M[...]`), script, rótulo no código (Godot), tabela I2/managed (Unity), imagem.
2. RPG Maker MV/MZ: confira o inventário de plugins do `dry-run`. Casos já vistos: comandos de plugin com texto (`LL_GalgeChoiceWindow`), comentários de evento exibidos como ajuda (`MPP_ChoiceEX`), diálogos em CSV, painéis desenhados por script.
3. Corrija o extrator para o mecanismo inteiro, preservando IDs e valores que controlam a lógica do jogo.
4. Crie uma fixture sintética mínima e um teste em `tests/unit/` que falha antes e passa depois; registre-o em `tests/index.js`.
5. Rode o teste, depois `npm run verify` (já roda as suítes em partes), e traduza o jogo de novo.
6. Registre a solução reutilizável seguindo o [protocolo de aprendizado](references/learning-protocol.md) e acrescente o caso aos [perfis de engine](references/engine-profiles.md).

Outros sintomas (jogo trava, texto só no disco, cortado, OCR vazio): [diagnóstico](references/troubleshooting.md). Qualidade linguística: [qualidade](references/translation-quality.md).

## Texto em imagens

Títulos e botões desenhados em PNG: aba **Traduzir imagens** do aplicativo (OCR + G'MIC, sem IA generativa). Gere prévia, revise e só então aplique. Detalhes em [localização gráfica](references/visual-localization.md).

## Bloqueios: pare cedo

**Não contorna proteções.** Jogos com pacote criptografado, como o Noel (`game.dcp` com `DCP_AssetProtection.bin`) e o Bakin (`data.rbpack`, assinatura `BKNPAK`), continuam bloqueados. Confirme uma vez que não há dados editáveis nem localização oficial, explique em poucas linhas e ofereça as alternativas reais: projeto editável, exportação de localização do desenvolvedor ou `observe` (captura + OCR, que não instala tradução). Não gaste horas testando extratores.

## Sempre

- Preserve saves, placeholders (`\V[1]`, `{name}`, tags) e comandos do jogo.
- Respeite DRM, anticheat e criptografia.
- Com o Google, os textos do jogo saem do computador (o dono autorizou em 2026-12-05).
- Fixtures de teste são sintéticas; nunca coloque arquivos de jogos reais no repositório.
- Referência completa da CLI: `docs/engines/OPENTRANSLATOR_CLI.md`.
