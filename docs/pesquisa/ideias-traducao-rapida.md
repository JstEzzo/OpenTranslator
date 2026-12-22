# Ideias para traduzir mais rápido (para implementar)

> **Atualização (2026-12-22):** os tempos abaixo são de 2026-12-15. Hoje o Bing sem chave responde `REQUEST_REJECTED` e sai do revezamento, e a espera pelo Papago no fim tem limite. A ideia 3 continua sem implementação.

Escrito em 2026-12-15, depois da tradução do Summertime Saga (Ren'Py, 48.860 textos).
Situação em 2026-12-15:
- **Feito:** pontuação final no modelo (ver "Feito" abaixo).
- **Já existia:** variáveis (ideia 1) e nomes iguais (ideia 2), ver abaixo.
- **A fazer:** ideias 3, 4 e 5.

## Onde está o tempo hoje

Medido no Summertime Saga, segunda rodada (3 min 21 s no total):

| Serviço | Textos | Tempo |
|---|---|---|
| Bing | 2.205 | 5 s |
| Google | 105 | 1 s (bloqueado por excesso de pedidos na maior parte do tempo) |
| Papago | 142 | 2 min 56 s |

O gargalo **não é a quantidade de textos**: são uns 140 textos difíceis, que o Bing
devolve iguais e o Google não pega porque está bloqueado, e que ficam só para o Papago.

Repetição de textos no mesmo jogo:

| Medida | Quantos |
|---|---|
| Textos no jogo | 48.860 |
| Textos diferentes | 33.536 |
| Trocando `[variáveis]`, `{tags}` e números por um modelo | 32.435 |
| Frases diferentes (quebrando os textos em frases) | 35.162 |

## O que o OpenTranslator já faz (não refazer)

- **Cada texto repetido vai uma vez só** aos serviços (`translateBingUnique` e o revezamento
  trabalham com textos únicos).
- **Memória de tradução** em `data/` (fora do git): na segunda rodada, 42.297 textos vieram dela.
- **Números trocados** (`src/core/quality/numberTemplate.js`, usado em `src/core/translationPipeline.js`
  por volta da linha 493): "ganhou 5 moedas" e "ganhou 12 moedas" viram uma tradução só.
- **Lote do Google com separador** (`translateGoogleMobileBatch` em `src/translation/translator.js`):
  vários textos num pedido só.
- **Interjeições e textos técnicos** não vão aos serviços (`exclusionReason` em
  `src/core/quality/coverageGuarantor.js`: `INTERJECTION`, `TECHNICAL_TOKEN`).

## Feito: pontuação final no modelo

`src/core/quality/numberTemplate.js`: a pontuação do fim (`.`, `!`, `…`, `~`) virou uma lacuna do
modelo, como os números. "Wait for me." traduzido uma vez preenche "Wait for me!",
"Wait for me..." e "Wait for me". O ponto de interrogação fica junto das palavras, então uma
pergunta nunca é preenchida a partir de uma afirmação, e uma tradução que transforma afirmação
em pergunta não vira modelo. Teste: `tests/unit/quality/numberTemplate.test.js`.
Simulado no Summertime Saga: cerca de 700 textos a menos enviados aos serviços.

## Ideias, em ordem de prioridade

### 1. Modelo com variáveis — JÁ EXISTE

Conferido em 2026-12-15: o lote agrupa os repetidos pelo texto com marcadores
(`protectedText`), então "Hi [mc]!" e "Hi [sis]!" já viram `Hi ⟦OT_RENPY_VAR_0⟧!` e vão
uma vez só. No Summertime Saga: 33.536 textos diferentes viram 33.094 pedidos. O que falta é
pouco: juntar texto que muda a variável **e** a pontuação ao mesmo tempo (o modelo compara o
texto puro, não o texto com marcadores). Plano original, para referência:

"Hi [mc]!" e "Hi [sis]!" viram um modelo só: `Hi ⟦V⟧!`. Traduz uma vez e preenche as outras.

- Onde: `src/core/quality/numberTemplate.js`. Hoje o modelo troca só números; incluir também:
  - Ren'Py: `[nome]`, `{tag}`;
  - RPG Maker: `\N[1]`, `\V[3]`, `\C[2]`.
- Cuidado: a ordem das variáveis na tradução pode mudar ("[mc]'s room" → "quarto de [mc]").
  Preencher **por nome do marcador**, não por posição.
- Cuidado: não juntar textos em que a variável muda o sentido (gênero, plural). Só aceitar o
  preenchimento se `TranslationQuality.inspect` aprovar, como os números já fazem.
- Ganho medido: cerca de 1.100 textos (3%) no Summertime Saga, mais em jogos com muitos nomes.
- Teste: jogo sintético com `Hi [mc]!`, `Hi [sis]!` e `[mc]'s room`; conferir que só um vai ao
  serviço e que os outros recebem a variável certa.

### 2. Nomes iguais no jogo inteiro — JÁ EXISTE

Conferido em 2026-12-15: o pipeline já tem o "Glossário automático" (`src/translation/nameGlossary.js`):
os nomes são traduzidos primeiro e usados no resto do jogo. Plano original, para referência:

Um nome de personagem repetido deve sair igual em todas as falas.

- Técnica conhecida: trocar o nome próprio por um marcador **antes** de traduzir e devolver
  depois (ver a patente da referência 5). Assim o serviço não traduz nem "corrige" o nome.
- De onde tirar os nomes, sem ler o texto à mão:
  - Ren'Py: `define x = Character("Nome")`;
  - RPG Maker: nomes de atores (`Actors.json`) e caixas de nome (`\n<Nome>`, já lidas em
    `src/translation/nameBoxNames.js`).
- Não acelera muito, mas evita retradução e melhora a qualidade.
- Teste: jogo sintético com um personagem citado em 3 falas; conferir que o nome sai igual nas 3.

### 3. Pedido em paralelo para os textos lentos (request hedging) — vale a pena, é o gargalo real

Técnica de sistemas distribuídos: manda o pedido a um serviço; se não responder no tempo
esperado (por exemplo, o tempo de 95% dos pedidos), manda o **mesmo** pedido a outro serviço e
fica com a primeira resposta válida.

- Onde: `src/translation/providerRotation.js`, na segunda passagem.
- Hoje os textos difíceis esperam o Papago (lento) um por vez. Com o hedging, depois de X
  segundos sem resposta do Papago, o texto vai também ao serviço livre seguinte.
- **Não** fazer hedging para o Google quando ele estiver bloqueado: isso seria insistir no
  bloqueio. Só usar serviços que não estão em pausa.
- Limitar a 1 pedido extra por texto, para não multiplicar a carga.

### 4. Memória aproximada (fuzzy match) — talvez, com cuidado

Reaproveitar a tradução de um texto **quase igual** (por exemplo, 95% parecido).

- As ferramentas profissionais (Trados, memoQ) usam isso, mas **sempre com revisão humana**.
  Sem revisão, o risco é aplicar uma tradução que não serve no contexto.
- Se fizer: só para diferenças de pontuação ou espaços, nunca para palavras diferentes.

### 5. DeepL API Free — vale a pena, mas depende da chave do dono

A API aceita até 50 textos por pedido, em ordem, sem separador. É a solução mais rápida para
os textos difíceis. O código já aceita a chave; falta criar a conta.

## O que NÃO fazer

- **Quebrar os textos em frases:** dá mais frases diferentes (35.162) do que textos (33.536),
  então não economiza, e o serviço perde o contexto da fala.
- **Espelhos do Google ou do DeepL** (Lingva, DeepLX): seria contornar o limite dos serviços.

## Referências

1. Request hedging (gRPC): https://grpc.io/docs/guides/request-hedging
2. Request hedging explicado: https://dev.to/gabrielanhaia/request-hedging-the-tail-at-scale-technique-most-teams-skip-2j37
3. Fuzzy matching em memória de tradução: https://en.wikipedia.org/wiki/Fuzzy_matching_(computer-assisted_translation)
4. Memória de tradução para jogos: https://bugnet.io/blog/how-to-build-a-translation-memory-for-game-localization
5. Troca de nomes próprios por marcador antes de traduzir (patente): https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/11288460
6. Glossário de nomes consistente: https://noveltranslator.com/posts/translation-glossaries-consistent-character-names
7. Lote com separador e bloqueio do Google: https://www.mrexcel.com/board/excel-articles/power-query-vs-google-translation-api-part-2.34/
8. DeepL, até 50 textos por pedido: https://developers.deepl.com/docs/translate/translating-large-volumes
9. Atualizar jogo sem quebrar a tradução (placeholders): https://alconost.com/en/blog/game-localization-updates
