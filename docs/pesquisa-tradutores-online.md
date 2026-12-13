# Pesquisa: como outros tradutores online fazem (velocidade e estabilidade)

Pesquisa feita em 2026-12-10 para deixar a tradução online do OpenTranslator rápida e constante.
Regra do dono: só tradução online; nada de tradução offline; nunca furar bloqueio (429/CAPTCHA).

Situação medida antes da pesquisa (jogo RPG Maker MZ, 14.909 textos inéditos):
- Google (gtx): ~6 textos/s; CAPTCHA depois de ~4.000 textos, pausa de 300 s, volta e bloqueia de novo.
- Papago: ~6–8 textos/s (2 pedidos por lote, porque ja→pt passa pelo inglês; 1 pedido/s no gateway).
- Bing: inutilizável (o modo gratuito raspa bing.com, 1 texto por pedido, responde REQUEST_REJECTED).
- Total ~13 textos/s no começo, ~7 depois do CAPTCHA → ~35 min para o jogo inteiro.
- Defeito achado: ao interromper o job, ~5.000 dos 13.855 textos já traduzidos não estavam no cache.

## Repositórios analisados (rodada 1)

| # | Repositório | O que faz de diferente | Vale? |
|---|---|---|---|
| 1 | Ultra Translator (robinpierr/Ultra-Renpy-Translator-Public) | "Bing (Ultra)": lote inteiro num pedido; Multi-Engine alterna Bing/Google pulando o que está limitando | Sim (é o Bing via Edge) |
| 2 | kiss-translator, chatbox, md-translator, pot-desktop, read-frog, PairTranslate | Bing via endpoint gratuito do Edge: `GET edge.microsoft.com/translate/auth` (JWT ~10 min) + `POST api-edge.cognitive.microsofttranslator.com/translate?api-version=3.0` com `[{Text}]`; até 100 textos / 50.000 caracteres por pedido; renovação do token única (single-flight) e repetição uma vez em 401/403 | Sim, prioridade 1 |
| 3 | Translator++ (BatchTranslate.js) | `saveOnEachBatch`; até 30 pedidos simultâneos (p-limit); `batchDelay` entre lotes; lote por `maxRequestLength` 5000 e `rowLimitPerBatch` | Sim: salvar a cada lote |
| 4 | GalTransl | `autoAdjustWorkers` (ajusta concorrência pela taxa de 429 e latência); `splitTailChunks` (no fim, quem está livre pega a metade não enviada dos lotes dos outros); problemas gravados no cache e `retranslKey` para retraduzir só um tipo de problema; `save_steps: 1` | Sim (ajuste automático); resto parcial |
| 5 | XUnity.AutoTranslator | 1 conexão TCP mantida aberta; nunca 2 pedidos iguais em voo; dicionário fixo de frases comuns; desliga após 5 falhas seguidas; cache em disco | Talvez (conferir keep-alive) |
| 6 | translators (UlionTse) | 39 serviços online (Alibaba, ModernMT, Yandex, Lingvanex, Reverso…); `preaccelerate` (aquece sessões); renova sessão a cada N pedidos | Talvez: mais serviços no revezamento, após testar qualidade ja→pt |
| 7 | RenLocalizer (Lord0fTurk) | Yandex Widget API com lote em GET (vários `&text=`, até 6000 caracteres), SID cacheado 12 h; backoff 2→4→8 s; troca de proxy e de User-Agent | Yandex talvez; proxy/User-Agent NÃO (fura bloqueio) |
| 8 | OctopusBridge | 100 linhas por lote, vários lotes em paralelo, diz ~28.600 linhas/min no Google gratuito | Não: Google em paralelo dá CAPTCHA |
| 9 | DeepLX (OwO-Network, xixu-me) | DeepL gratuito; limite anônimo de 1500 caracteres por pedido (soma do lote); lote tudo-ou-nada se a contagem não bater | Talvez, como serviço de qualidade, lento |
| 10 | AiNiee | Rodízio de várias chaves; limitador RPM/TPM; remove frases repetidas; lote que falha é dividido ao meio | Não (precisa de chave paga) |
| 11 | MTool-Translator (WWWee80) | Backoff exponencial separando limite/timeout/erro de chave; retomada; estimativa de custo | Já temos |
| 12 | renpy-translator (anonymousException) | RPS/RPM configuráveis por serviço; usa `translators` (Alibaba, ModernMT, Bing) | Já temos algo parecido |
| 13 | projz_renpy_translation | Separador `@##@`, lote até 4096 caracteres, 10 textos por lote, grava cache a cada 200 linhas | Já fazemos igual |
| 14 | LunaTranslator | Google por `translateHtml` (protobuf); DeepL por automação de navegador (CDP) | Não: trocar de endereço para fugir do CAPTCHA fura o bloqueio |
| 15 | freetrans | Imita a impressão TLS do Chrome (curl-cffi) para "eliminar 429" | NÃO (burla proteção) |
| 16 | transitext (Go) | Repete só o item que falhou; cadeia de serviços de reserva; limite por intervalo | Já temos |

## Recomendações (rodada 1)

1. Bing via endpoint gratuito do Edge: até 100 textos por pedido, ja→pt direto, sem chave. Não oficial (mesma categoria do Google gtx já autorizado); limite desconhecido — medir antes de prometer velocidade.
2. Salvar o cache a cada lote (corrige a perda de ~5.000 traduções ao interromper).
3. Concorrência adaptativa por serviço (como GalTransl): sobe enquanto não há 429, cai no primeiro 429.
4. Mais serviços no revezamento (Yandex, ModernMT, Alibaba), só depois de testar a qualidade ja→pt.

Nunca: proxy, troca de User-Agent, imitar navegador/TLS, vários pedidos simultâneos no Google, endereço alternativo para escapar de CAPTCHA.

---

# Rodada 2 (2026-12-10): serviços, limites medidos e técnicas de fila

## Serviços online: o que cada um aceita

| Serviço | Endereço / como chama | Textos ou caracteres por pedido | Limite conhecido | ja→pt | Fonte |
|---|---|---|---|---|---|
| **Microsoft (Edge, sem token)** | `POST edge.microsoft.com/translate/translatetext?to=pt&isEnterpriseClient=false`, corpo = lista JSON de textos | Medido em 2026-11-02: 1.000 textos e 40.000 caracteres num pedido funcionaram; o autor usa 50 textos / 10.000 caracteres por segurança | Não documentado; 429 tratado com pausa | Direto | zereight/bilingual-translator PR #4 |
| Microsoft (Edge, com token) | `GET edge.microsoft.com/translate/auth` + `POST api-edge.cognitive.microsofttranslator.com/translate` | até 100 textos / 50.000 caracteres | Não documentado; um projeto (kiritan) disse que o `auth` não respondeu na máquina dele | Direto | rodada 1 |
| **Azure Translator F0 (chave gratuita oficial)** | `api.cognitive.microsofttranslator.com` com chave (o OpenTranslator já suporta) | 50.000 caracteres por pedido | 2 milhões de caracteres por mês grátis; 2 milhões por hora | Direto | learn.microsoft.com (service limits) |
| DeepL API Free (chave gratuita oficial) | `api-free.deepl.com` | lista de textos (`text[]`), 128 KiB por pedido | 500.000 caracteres por mês | Direto | developers.deepl.com |
| Google gtx (o nosso) | `translate.googleapis.com/translate_a/single?client=gtx` | ~5.000 caracteres; acima de ~5 KB devolve 413 | Medição de terceiros: ~4.500 bytes a cada 6,5–7 s; CAPTCHA (429) depois de algumas dezenas a milhares de pedidos, por reputação do IP | Direto | translate-shell #370, kafSIEM, artemave #74 |
| Google `translate_a/t` (client=dict-chrome-ex) | GET com vários `q=` | até 20 textos / 4.000 caracteres (kiritan) | Igual ao gtx (mesmo bloqueio por IP) | Direto | translate-tools/core, kiritan |
| Google `translate-pa.googleapis.com` (widget de páginas) | usado por md-translator como padrão | blocos de ~5.000 caracteres | Bloqueio separado do gtx | Direto | docs.newzone.top |
| Papago web (o nosso) | `papago.naver.com/apis/n2mt/translate` com assinatura HMAC | XUnity usa 10 textos juntados por `\n` | ~1 pedido/s na nossa medição | **Português só passa pelo inglês** (XUnity: pt é SMT e só traduz de/para en) | XUnity PapagoTranslateEndpoint.cs |
| DeepLX (DeepL gratuito não oficial) | `www2.deepl.com/jsonrpc` | ~1.500 caracteres | 429 bloqueia o IP; o próprio projeto avisa que é instável | Direto | OwO-Network/DeepLX |
| Yandex | chaves gratuitas acabaram em 27/05/2020; o widget é não oficial | ~1.000–6.000 caracteres | Desconhecido | Direto | tech.yandex.com |
| MyMemory | API oficial grátis | 500 bytes por pedido | ~5.000 caracteres por dia (50.000 com e-mail) | Sim | kiritan |
| Lingva, LibreTranslate público | — | — | Lingva atrás do Cloudflare; LibreTranslate público exige chave paga | — | kiritan |

### Imersive Translate: limites por serviço (arquivo `default_config.json`)

| Serviço | Caracteres por pedido | Parágrafos por pedido | Pedidos por intervalo | Timeout |
|---|---|---|---|---|
| google | padrão | 50 | padrão | 15 s |
| bing | 1.800 | padrão | padrão | 10 s |
| deepl | 1.800 | 50 | 10 | 30 s |
| yandex | 1.000 | padrão | padrão | 10 s |

## Técnicas de fila e velocidade (projetos novos desta rodada)

| # | Projeto | O que faz de diferente | Vale implementar? |
|---|---|---|---|
| 17 | **read-frog** (mengxi-ream) | Balde de fichas (token bucket) por serviço: 8 pedidos/s, rajada de 20. **429 pausa a fila inteira respeitando `Retry-After` e repete no lugar**, em vez de falhar tudo. Enquanto não há vaga para enviar, o lote **continua enchendo** até o máximo (poucos lotes cheios em vez de muitos pequenos). **Grava cada tradução no cache assim que ela volta.** Remove duplicados em voo. Timeout cresce com o tamanho do lote (15 ms por caractere, até +100 s). Se a contagem de linhas não bater: 3 tentativas e depois um por um | **Sim**: cache imediato, lote que enche enquanto espera, timeout proporcional |
| 18 | **bilingual-translator** (zereight), PRs #3 e #4 | Trocou o Bing raspado pelo Edge `translatetext`: página de 30 parágrafos foi de **12 pedidos e ~9 s para 4 pedidos e 1,1 s**. Pedidos do mesmo serviço com no mínimo 250 ms entre o início de cada um. Depois de um 429: espera 2 s, 5 s e 15 s (todos juntos); `Retry-After` até 30 s; 429 simultâneos contam uma vez; ao desistir, o serviço fica 60 s sem ser chamado | **Sim**: é a prova mais recente de que o Edge serve para lotes grandes |
| 19 | Immersive Translate | Limite por serviço (tabela acima); erros mapeados: 429 → espera e repete; 503 → serviço reserva; cota esgotada → troca de serviço | Já temos quase tudo; a tabela serve de referência de tamanho |
| 20 | translate-tools/core | Google em lote: `client=te`, POST com vários `&q=`, envolve cada texto em marcação para separar; confere se voltaram tantos textos quanto foram | Não (o gtx já faz o mesmo e o bloqueio é por IP) |
| 21 | AidanWelch/google-translate-api | Usa o endpoint de lote do Google como padrão porque o "single" bloqueia mais rápido; o próprio README sugere proxy para fugir do limite | Proxy: NÃO |
| 22 | kiritan/free-translate | Tabela honesta de serviços grátis testados ao vivo; recusou Google gtx (CAPTCHA), Lingva (Cloudflare), Edge com token (não respondeu) | Serve de alerta: o Edge com token pode falhar em algumas redes; preferir `translatetext` |
| 23 | RuneTranslate, GameStringer, LinguaGacha, rpgmtranslate-qt | Ferramentas de jogo; GameStringer/LinguaGacha dependem de IA com chave; rpgmtranslate-qt não tem tradução online; nenhuma documenta fila ou limites | Não (nada técnico aproveitável; LinguaGacha proíbe reuso do código) |

## Conclusões da rodada 2

1. **A causa da lentidão é o serviço, não o código.** Google gratuito bloqueia por IP depois de alguns milhares de textos, e o Papago só faz ja→pt passando pelo inglês (2 pedidos por lote, ~1 pedido/s). Nenhum ajuste de lote resolve isso.
2. **Melhor ganho sem chave: Microsoft pelo Edge `translatetext`.** Lotes de até 1.000 textos medidos, ja→pt direto, sem token. Um jogo de 16.000 textos caberia em poucas centenas de pedidos. Risco: não é oficial e o limite real é desconhecido; medir num jogo de teste antes de prometer tempo.
3. **Melhor ganho estável: chave gratuita oficial do Azure (F0).** 2 milhões de caracteres por mês grátis, 2 milhões por hora, 50.000 por pedido. O OpenTranslator já tem esse caminho (Bing com chave). Exige criar conta Azure (decisão do dono). DeepL Free (500.000 caracteres/mês) é a segunda opção.
4. **Corrigir a perda de cache:** gravar cada tradução no cache assim que ela volta (read-frog, Translator++ `saveOnEachBatch`).
5. **Fila melhor:** 429 pausa e repete no lugar respeitando `Retry-After`; lote continua enchendo enquanto espera; timeout proporcional ao tamanho; intervalo mínimo por serviço (250 ms no Microsoft).
6. **Continua proibido:** proxy, troca de User-Agent, imitar TLS de navegador, vários pedidos simultâneos no Google e trocar de endereço do Google depois de um CAPTCHA.

## Fontes da rodada 2

- read-frog: https://github.com/mengxi-ream/read-frog/blob/e35b2c00/src/entrypoints/background/translation-queues.ts , https://www.readfrog.app/en/docs/request-control , CHANGELOG.md
- bilingual-translator: https://github.com/zereight/bilingual-translator/pull/3 , https://github.com/zereight/bilingual-translator/pull/4
- Immersive Translate: https://deepwiki.com/immersive-translate/immersive-translate/6.3-traditional-translation-services
- translate-tools/core: https://github.com/translate-tools/core/blob/d38528ea/src/translators/GoogleTranslator/index.ts
- AidanWelch/google-translate-api: https://github.com/AidanWelch/google-translate-api
- kiritan free-translate: https://www.webkkk.net/otnc/kiritan/blob/main/packages/free-translate/README.md
- md-translator/newzone: https://docs.newzone.top/en/guide/translation/api
- Limite Google: https://github.com/soimort/translate-shell/issues/370 , https://github.com/artemave/translate_onhover/issues/74
- XUnity Papago: https://github.com/bbepis/XUnity.AutoTranslator/blob/29583ac8/src/Translators/PapagoTranslate/PapagoTranslateEndpoint.cs
- Azure limites: https://learn.microsoft.com/en-us/azure/ai-services/translator/service-limits , preços: https://azure.microsoft.com/pricing/details/translator/
- DeepL Free: https://support.deepl.com/hc/en-us/articles/360021200939-DeepL-API-Free , https://developers.deepl.com/docs/resources/usage-limits
- DeepLX: https://www.mintlify.com/OwO-Network/DeepLX/api-reference/error-handling
- Yandex: https://tech.yandex.com/translate/
- LinguaGacha: https://github.com/neavo/LinguaGacha ; rpgmtranslate-qt: https://github.com/rpg-maker-translation-tools/rpgmtranslate-qt ; GameStringer: https://github.com/rouges78/GameStringer

---

# Implementação e medições (2026-12-10)

Medido com o próprio OpenTranslator (`translateBatch`, modo `multi`, rede real), 3.000 frases sintéticas em japonês → pt. O Google mostrou CAPTCHA no primeiro pedido em todas as medições.

| Versão | Tempo | Textos/s | Quem traduziu |
|---|---|---|---|
| Antes (Bing raspado recusado; Papago fazendo tudo) | 3.000 levariam ~4 min (1.162 em 89,5 s) | 13 | Papago 1.162 |
| Edge no lugar do Bing raspado | 51,2 s | 58,6 | Bing 2.345, Papago 655 |
| + revezamento juntando grupos para o Edge (200 por pedido) | **30,3 s** | **99** | Bing 2.400, Papago 600 |
| Edge sozinho (sem revezamento) | 61,4 s, 180 perdidos num ECONNRESET | 46 | — (pior: sem serviço reserva) |

O que entrou:
1. Bing sem chave usa `edge.microsoft.com/translate/translatetext` (lista JSON, 200 textos / 20.000 caracteres por pedido). Precisa de User-Agent (sem ele: HTTP 400 "Client Browser Version not supported"); vai o nome do programa, sem fingir navegador. Ignora `textType=html` (traduziu a tag `span`), então marcadores vão sem tag e voltam intactos. 400/401/403 tiram o Bing do trabalho; 429 pausa pelo `Retry-After` (ou 60 s).
2. Revezamento: quem aceita lotes maiores junta grupos seguidos que os mesmos serviços já tentaram, até o seu tamanho (Edge 200, Google 100). Edge: 81 pedidos → ~15.
3. Cache: textos com códigos do jogo reconstruídos a partir dos pedaços (Papago e segunda tentativa do Google) só iam para o cache no fim do trabalho; agora vão a cada lote. Era a perda de ~5.000 traduções do eureca2. O teste falha sem a correção e passa com ela.
4. Google: lote maior (100 textos) só acelera textos curtos; o gateway espaça o Google em max(3 s, 5 ms por caractere), então diálogos longos não ganham nada. Mantido porque nunca piora.
5. Fila: o revezamento já pausava cada serviço no 429 e respeitava `Retry-After`; não foi duplicado.

## Jogo real: eureca2 (RPG Maker MZ, 16.730 textos), 2026-12-10

| Rodada | Tempo total | Aplicados | Pendentes | Observação |
|---|---|---|---|---|
| Antes (Papago sozinho; Google em CAPTCHA) | ~25 min previstos, parado pelo dono | — | — | ~7 textos/s |
| 1ª com Edge (6.943 novos, 8.967 do cache) | 2 min 13 s | 15.744 | 165 | Google preso 68 s num HTTP 405 repetido; 1 texto reprovado na releitura |
| Final, com as correções abaixo | 1 min 31 s | 15.875 | 35 | Conferência em disco aprovada; todos os códigos preservados |

Defeitos encontrados no jogo real e corrigidos:
- Códigos de símbolo do MV/MZ (`\{ \} \! \| \^ \> \< \$`) iam desprotegidos: 184 perdidos (107 `\{`, 61 `\!`, 11 `\}`, 5 `\>`). Agora são protegidos; o cache recusou as 301 traduções salvas sem eles e as traduziu de novo.
- Quebra de linha numa resposta caía dentro de uma linha 401; agora o bloco é normalizado antes de ser repartido.
- HTTP 4xx do Google era repetido 3 vezes (68 s); agora vai direto para os outros serviços.
- Com `--allow-partial`, 1 texto ausente na releitura reprovava o trabalho inteiro com uma mensagem falsa ("nenhum relatório"); agora fica pendente, com o id.
