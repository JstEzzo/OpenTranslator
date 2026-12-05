# Auditoria das 455 dispensas em RPG Maker MZ

Reclassificação local das 501 entradas da segunda passagem, preservadas no arquivo `data/local-jobs/3372db28-8ec0-45ba-ba81-94feb53dbe78/request.json`. A primeira passagem já havia resolvido 8.352 das 8.853 entradas da extração. Entre as 501 examinadas, 455 foram dispensadas e 46 ficaram pendentes.

| Categoria | Entradas | Evidência e amostras |
| --- | ---: | --- |
| Escape protegido | 286 | 281 contêm só o token registrado e cinco combinam o token com pontuação. As amostras incluem `\F[3]`, `\FF[12]――` e `……\N[1]。`. |
| Pontuação | 129 | Apenas pontos, reticências e travessões em amostras como `……` e `―`. |
| Números | 40 | Dígitos ASCII e de largura inteira, como `16`, `8` e `２`. |
| Outros elementos técnicos | 0 | Nenhum caminho de recurso, literal ou identificador independente encontrado neste conjunto. |
| Textos curtos potencialmente traduzíveis | 0 | As 110 entradas de um caractere são 72 ocorrências de pontuação e 38 números. |
| Outros | 0 | Nenhuma entrada residual entre as 455. |

Os escapes podem aparecer na tela por expansão do jogo. Por exemplo, `\N[1]` pode exibir um nome de personagem. Sua dispensa preserva a referência dinâmica e a pontuação. A tradução do valor apontado pelo escape depende da análise do recurso que o fornece.

O antigo limite de dois caracteres e o bloqueio indiscriminado de barras podiam dispensar rótulos de um ideograma e escolhas como `はい/いいえ`. A fixture do teste C14 reproduziu o problema com zero pendências onde se esperavam duas. A classificação atual preserva tanto os rótulos curtos quanto a parte literal ao lado de tokens conhecidos. A reexecução classifica as 501 entradas do registro histórico em 286 escapes protegidos, 129 pontuações, 40 números e 46 entradas para revisão.

O relatório do classificador inclui totais por motivo e referências de entrada por identificador e arquivo. Os textos originais ficam no registro local da extração. O teste C14 verifica causas, referências e ausência de texto literal na lista de dispensas.

Para reproduzir o agregado sem imprimir textos do jogo, execute na raiz do OpenTranslator.

```powershell
@'
const CoverageGuarantor = require('./src/core/coverageGuarantor');
const request = require('./data/local-jobs/3372db28-8ec0-45ba-ba81-94feb53dbe78/request.json');
new CoverageGuarantor().auditAndRecover(request.texts, new Map(), { auditOnly: true })
  .then(({ exclusions, remainingUncovered }) =>
    console.log({ excluded: exclusions.total, byReason: exclusions.byReason, remainingUncovered }))
  .catch(error => { console.error(error); process.exitCode = 1; });
'@ | node -
```

## Conferência das 46 pendências

| Situação registrada | Blocos de diálogo | Campos do sistema | Total |
| --- | ---: | ---: | ---: |
| O modelo emitiu saída e a validação detectou repetição | 35 | 0 | 35 |
| O modelo marcou a entrada para revisão | 3 | 0 | 3 |
| O histórico não contém saída nem motivo de rejeição | 3 | 5 | 8 |

A reextração dos arquivos atuais confirmou que as 46 entradas mantêm o valor de origem exatamente na mesma chave que o pedido histórico. A comparação foi somente leitura. O [registro por entrada](OPENTRANSLATOR_MZ_PENDING_EVIDENCE.json) preserva uma âncora derivada do identificador estrutural, o arquivo, o tipo, o motivo e o resultado da conferência. Os valores de origem e de tradução ficam fora do relatório.

O worker omite alguns resultados idênticos à origem da lista de traduções. Para as oito entradas sem registro, o histórico indica ausência de saída ou rejeição. Ele não identifica o ramo interno executado.

Para repetir a conferência, preencha `$game` com a pasta do jogo e rode na raiz do projeto.

```powershell
node tools/audit-rpgmaker-pending.js 'data/local-jobs/3372db28-8ec0-45ba-ba81-94feb53dbe78' $game
```
