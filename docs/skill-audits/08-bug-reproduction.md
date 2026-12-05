# 08 — bug-reproduction

Status: **PARCIAL quanto à integração Git/CI; reprodução e correção locais verificadas**. Não foi atribuído um commit introdutor sem um estado conhecido bom.

## Fonte e instalação

- Oficial: https://github.com/petrkindlmann/qa-skills/tree/5087a3461d49da76b1e794d9b0bfbd23f38dc75b/skills/bug-reproduction
- Commit confirmado por `git ls-remote`: `5087a3461d49da76b1e794d9b0bfbd23f38dc75b`; versão declarada 1.2, MIT. Caminho confirmado na árvore remota, original lido integralmente em partes.
- Instalação individual: helper oficial `install-skill-from-github.py --repo petrkindlmann/qa-skills --ref 5087a3461d49da76b1e794d9b0bfbd23f38dc75b --path skills/bug-reproduction --dest .agents/skills`.
- SHA256 instalado `2352d40a2266ddfe50d7f950af5971df06d5d238c35bd510ff8efaa4e2693cb8`. Reconhecimento project/Codex: `.audit/skill-audits/08/recognition.json`, via `npx --offline skills list -a codex --json`.
- `.agents/qa-project-context.md` ausente. O contexto real foi obtido de AGENTS, manifesto e runner, sem instalar antecipadamente a skill 38.

## Bloco de reprodução

**Relato observado:** na etapa 7, um JSON com duas falas japonesas sem espaços produziu zero entradas no scanner genérico. Esse resultado ocorreu antes do defeito de aplicação que estava sendo investigado.

**Ambiente/build:** Windows, Node v24.18.0; HEAD `cfd75963da8ffec39c6a5b3fdcd3f164a27b9eee` com alterações locais. Fonte da falha: execução nossa na etapa 7, não apenas relato antigo.

**Mínimo:** `node tests/unit/unspacedUnicodeText.test.js`. Para o caso puro, `classifyDisplayText('こんにちは').display` devia ser true, mas era false. Na integração, a lista esperada de oito rótulos era extraída como lista vazia. O campo `variable` com identificador não latino continua excluído por contexto.

**Minimização:** extração JSON → TextClassifier → função de formato do texto. A chamada pura preserva a falha sem filesystem, engine, provedor ou cache. Retirar os caracteres não ASCII muda o caminho e não reproduz a mesma causa; o script e a pontuação de escrita são partes essenciais da entrada.

**Introdução:** não estabelecida. O arquivo atual está na reorganização ainda não commitada; `git ls-files` não o inclui no HEAD atual. Não há revisão histórica conhecida como boa para esse módulo. Não se fez bisect ou checkout no working tree sujo. Ausência de atribuição não significa que a falha não exista.

**Causa:** no ramo de uma palavra, padrões de identificador baseados em ASCII não reconhecem letras de outros alfabetos; o fallback classificava o restante como código. O genérico utiliza essa classificação como filtro técnico.

## Alteração e prova da correção

`src/core/displayTextClassifier.js`: após os filtros técnicos existentes, o fallback de uma palavra preserva texto que contém letra fora de A–Z/a–z. Caminhos, nomes com formato técnico, palavras de código reconhecidas e contexto de campo técnico mantêm os filtros anteriores. Isso não é um parser universal de código Unicode.

Novo `tests/unit/unspacedUnicodeText.test.js`, registrado em `tests/index.js`, cobre oito entradas de idiomas/escritas, quatro controles técnicos, contexto de campo e extração JSON read-only.

| Execução | Resultado |
|---|---|
| Antes, dez processos independentes | 10/10 exit 1; cada um 5 pass / 9 fail |
| Depois, dez processos independentes | 10/10 exit 0; cada um 14 pass / 0 fail |
| Carregar baseline capturado sem modificar arquivos de trabalho | exit 1, mesma falha |
| Voltar ao módulo corrigido em processo novo | exit 0 |
| `auditTranslationContracts.test.js` | 9/0 |
| `displayTextClassification.test.js` | 16/0 |

Determinismo: dados constantes, sem rede, sem dependência do relógio, locale ou RNG. O nome aleatório do temporário não entra nas decisões do classificador. A prova inversa usa VM/cache de módulo num processo isolado com a fonte anterior, sem stash, reset ou sobrescrita do original.

O primeiro controle sintético usava `const` sozinho, que pode ser rótulo no contrato atual; foi trocado pelo controle documentado `return` antes de fixar a matriz RED. A primeira edição da correção atingiu o ramo errado e continuou falhando; foi reposicionada no fallback correto antes de qualquer resultado ser declarado aprovado. Logs iniciais não foram usados para afirmar sucesso.

SHA256 do teste congelado: `00e91f5ca4fff23e34426848152cb92a9bf182f365bcb8cf60801a3233a7bb58`; baseline: `c91c57f7bf74a408feffcaa821000d2256927b53e877b53dfeb465b17824f8cb`. Evidências locais em `.audit/skill-audits/08/`: `red-*.log`, `green-*.log`, `revert-proof.log`, `restored-proof.log`, `classifier-before.js`, `contracts.log`, `classification.log`.

## Alcance e pendências

O procedimento foi aplicado efetivamente e a falha é dependente de dados, não intermitente. O relatório local substitui write-back a ticket externo; nenhum comentário foi enviado ao GitHub. A skill exige teste commitado/staged em branch de correção e, para regressão histórica, bisect. A árvore atual contém uma reorganização extensa e arquivos envolvidos ainda não rastreados; não foi feito commit parcial que publicaria dependências incompletas. Por isso o status não é CONCLUÍDA de ponta a ponta.

As reproduções adicionais de arquivo corrompido, campo trocado e backup recusado já existem em suites anteriores; a criação de casos faltantes segue nas etapas 9–12. Esta etapa não declara que todos os oito tipos de falha solicitados foram cobertos por um único teste. Não houve alteração de jogo, save ou dados pessoais.
