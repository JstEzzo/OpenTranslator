# Tradução executável e verificação visual

> **Registro histórico.** A tradução offline (Marian) citada aqui foi removida em 2026-12-05; esses testes não podem ser repetidos com a versão atual.

## Ciclo observado

A fixture usa NW.js 0.48.4 x64, Chromium 85.0.4183.121, Node 14.12.0 e o núcleo RPG Maker MZ 1.8.1 de um runtime local. O runner copia somente os componentes necessários para uma pasta temporária nova. Os dados desenhados são sintéticos. A janela executa o Bitmap do MZ e lê os três JSON da fixture com o diretório de trabalho isolado.

O fluxo dado pela skill consultou a compatibilidade, detectou o MZ, inventariou e extraiu os dados, traduziu para pt-BR com Marian offline, verificou a gravação, abriu o executável e restaurou a sessão. A execução gravou oito entradas e mostrou nove linhas, pois um bloco de diálogo ocupa duas. As três origens foram revalidadas por SHA-256 e a fixture exibiu o idioma inicial após reabrir. O runner confirmou que a fixture não criou seu diretório de saves.

| Recurso carregado | Cobertura observada |
| --- | --- |
| System.json | Título, três comandos e uma opção |
| Items.json | Nome e descrição de um item |
| Map001.json | Um bloco de diálogo do evento em duas linhas |

A captura da própria janela mostrou acentos, opções, textos dentro da largura disponível e o diálogo nas duas linhas. Os cabeçalhos ingleses identificam as superfícies no código da fixture e não fazem parte de seus recursos traduzíveis. A observação se limita a essa tela instrumentada, ao renderer e à fonte Arial. Telas originais, fontes personalizadas, plugins, outros eventos e carregamento de saves reais seguem fora do escopo.

Artefatos locais em `.audit/runtime/mz-window-2026-11-22` incluem as três capturas, o comparativo original e visual por superfície, hashes, verificação e restauração. O runner está em `tests/manual/mzRuntimeFixture.js`.

Uma sessão independente usou a skill a partir do pedido simples e repetiu o ciclo em outra pasta isolada. Ela encontrou oito entradas traduzidas, nove valores desenhados, nenhuma pendência, nenhuma entrada tomada do cache de textos do jogo e recuperação dos três hashes. A inspeção apontou uma quebra entre “por” e “favor” e pontuação editorial em alguns rótulos. Foram legíveis, com ajuste editorial ainda possível.

## Diagnóstico do ambiente gráfico

- A primeira tentativa NW.js encontrou recursos de idioma num nível incorreto da pasta. Com os recursos disponíveis, a fixture ainda falhava antes de registrar exceções porque usava `require('node:fs')` em Node 14.12, inclusive no manipulador de erro. A forma `require('fs')` restaurou a execução e produziu captura da janela.
- Chrome 157.0.8103.79 headless reproduziu o erro até com `about:blank`, um perfil novo e sem a fixture. O processo de GPU retornou repetidamente `0xc0000022` e o host terminou com `0x80000003`, registrando que o processo de GPU não podia ser usado. O log também registra falhas do cache de GPU e de criptografia do perfil. O ponto exato da política que negou acesso ficou desconhecido.
- Godot recebeu um novo teste de formato em disco. O ambiente estava sem o executável necessário e a conexão para obter a distribuição oficial falhou. Não há captura Godot neste ciclo.

## Compatibilidade, pendências e segurança

O problema novo de seleção regional de colunas CSV e TSV no Godot foi reproduzido antes da correção. O perfil `godot-regional-csv-tsv-columns` foi registrado após o teste em dois PCKs. Os testes cobriram o fallback inequívoco, a recusa de seleção ambígua e a reextração, preservação das colunas vizinhas e restauração.

O adaptador Construct passou a fornecer um plano e usar a transação central com sua sessão explícita. A falha injetada na segunda de duas escritas restaurou os dois arquivos, mesmo com uma sessão de backup mais antiga presente. O diário só considera reverter concluído depois de comparar os hashes. A retomada automática após queda abrupta permanece pendente. MV/MZ e Godot ainda usaram os caminhos próprios de aplicação e backup neste ciclo. Generic, Defold, GameMaker, Cocos e Unreal ainda dependem de plano explícito ou integração por ramo. Unity, Wolf, Electron, Ren’Py e RGSS também exigem auditoria específica antes de qualquer migração geral.

As 46 pendências históricas foram confrontadas com as mesmas chaves nativas do jogo anterior. Todas preservam a origem no disco. O registro contém 35 rejeições por repetição, três saídas do modelo que exigem revisão e oito registros sem saída ou rejeição explícita. A ausência de registro não identifica a causa entre resultado idêntico e outras rotas de omissão. Não há evidência nesses registros de falha de escrita ou carregamento para essas entradas. Consulte `OPENTRANSLATOR_MZ_PENDING_EVIDENCE.json` para âncoras e arquivo sem reprodução do texto do jogo.

## Desempenho

| Medição da rodada de referência | Tempo |
| --- | --- |
| Detecção pela CLI | 84 ms |
| Inventário e diagnóstico | 276 ms |
| Extração pela CLI | 203 ms |
| Doctor com sondagem local | 8.106 ms |
| Tradução e validação dentro do pipeline | 12.517 ms |
| Aplicação dentro do pipeline | 38 ms |
| Verificação pós-aplicação dentro do pipeline | 9 ms |
| Verificação independente pela CLI | 218 ms |
| Inicialização e leitura de recursos na execução traduzida | 924 ms |
| Rollback pela CLI | 614 ms |

A tradução completa via CLI levou 22.519 ms incluindo preflight. A maior amostra de RSS do processo Node do pipeline foi de 60,7 MiB. O renderer informou 69,4 MiB na execução traduzida. Essas medições representam processos específicos e não incluem o pico do Marian. A sondagem e a tradução concentram o tempo deste caso. Os arquivos originais do jogo utilizado como fonte de runtime não foram modificados.

Uma repetição depois do rollback reutilizou as oito traduções válidas. Tradução e validação dentro do pipeline caíram de 12.517 ms para 15 ms. A CLI levou 9.933 ms, ainda incluindo a sondagem do Python. O segundo rollback também foi verificado.

O pacote CLI atual foi reconstruído em caminho Unicode e testado de outro diretório com estado novo. O Node embarcado passou pelos testes de dependências. O comando de simulação encontrou as oito entradas, e o pacote contém o novo perfil regional. O teste real com Marian desta rodada usou a instalação de trabalho. A rodada anterior cobriu Marian com dependências locais e caminhos relativos num pacote real.

O comando `npm run verify` terminou com **1.054 verificações aprovadas, 0 falhas e 84 suítes**. Lint, auditoria de declarações de sucesso e validador da skill passaram.
