# OpenTranslator: guia para quem mexe no código

O OpenTranslator é um aplicativo de Windows que traduz jogos. Ele tem um iniciador em C#, um servidor local em Node.js, uma interface que abre no navegador e um leitor ("adapter") para cada tipo de jogo. Alguns leitores usam Python, PowerShell ou ferramentas nativas.

Rode os comandos na pasta raiz do projeto. O pedido atual do dono vale mais que este arquivo.

## 1. Regras que não podem ser quebradas

### Jogos e arquivos pessoais

- Não leia os textos dos jogos. Para saber se a tradução ficou boa, pergunte ao dono. Mostre só contagens, códigos e hashes.
- Não use jogos, saves nem arquivos pessoais originais como teste. Use jogos inventados ou uma cópia temporária.
- Antes de gravar em um jogo, confirme qual é a pasta, tenha um backup conferido e teste em uma cópia temporária.
- Não envie arquivos de jogos, saves, configurações, senhas ou chaves para fora, nem os coloque no repositório.

### Proteções do programa

- Não remova checagens de backup, restauração, caminho ou dono do processo para fazer uma operação "funcionar".
- Guarde as sessões de recuperação que falharam. Para restaurar, use a sessão escolhida; nunca troque por outra em silêncio.
- Só encerre um processo depois de provar que ele é do OpenTranslator, com `src/core/running/ownedProcessRegistry.js`. Nome parecido ou porta ocupada não é prova.
- Não troque programas de terceiros, não desligue proteções do Windows e não instale serviços ou dependências sem conferir a origem.

### Git

- Antes de começar e antes de cada commit, rode `git status`. Outra sessão pode estar trabalhando na mesma pasta.
- Faça commit só do que você mudou. Não coloque a pasta inteira no commit.
- Nunca use `git reset --hard`, `git clean -fd`, force-push ou exclusão em massa para limpar esta pasta: isso apaga trabalho que ainda não foi guardado, inclusive o de outras sessões.
- Não faça merge de PR nem publique versão sem o dono pedir.

### Pedidos de autorização

- Pergunte só o que falta decidir ou autorizar. Não peça de novo o que o dono já autorizou na conversa.

## 2. Comandos

Use o Node 24 no Windows x64, a mesma versão de `.github/workflows/verify.yml`.

| Para quê | Comando | Observação |
|---|---|---|
| Instalar dependências | `npm ci` | Apaga e recria `node_modules` |
| Abrir o servidor | `npm start` | Fica rodando e cria arquivos em `data/`; use `node server.js --no-browser` para não abrir o navegador |
| Um teste | `node --require ./tests/stateBootstrap.js tests/unit/quality/lineReview.test.js` | Troque o caminho; o `--require` mantém o teste longe dos dados reais |
| Um grupo de testes | `npm run test:unit` ou `npm run test:security` | |
| Erros de escrita no código | `npm run lint` | Não executa o programa |
| Sucesso declarado sem prova | `npm run audit:success` | |
| Bateria completa | `npm run verify` | Lint, auditoria e todos os testes; cerca de 1 min 10 s |
| Gerar o programa portátil | `node tools/package_release.js --output <pasta-nova>` | A pasta não pode existir |

- **Bateria completa:** só no final do trabalho, e depois de perguntar ao dono: "Posso fazer a bateria agora?". No meio do trabalho, rode só os testes ligados à mudança.
- `node tests/index.js --serial` roda um teste por vez e mostra toda a saída. `--bail` para na primeira falha.
- Teste o iniciador em uma cópia portátil separada, como em `.github/workflows/release.yml`.
- O projeto não tem formatador, checagem de tipos, migração nem filtro de teste por nome. Não invente esses comandos.

## 3. Onde fica cada coisa

| Parte | Arquivos |
|---|---|
| Iniciador do Windows | `launcher/OpenTranslatorLauncher.cs` |
| Partida do servidor | `server.js` |
| Tela | `ui/app.js` (partida) e `ui/app/`, um arquivo por assunto; `ui/styles/`; frases em português em `ui/i18n.js` |
| Comunicação entre tela e servidor | `src/services/httpServer.js` (acesso) e `src/services/rpcHandlers.js` (operações) |
| Linha de comando | `opentranslator.cmd`, `src/cli/main.js` |
| Etapas da tradução | `src/core/translationPipeline.js` |
| Reconhecer o tipo de jogo | `src/core/detection/engineDetector.js`, `src/core/detection/engineRegistry.js` |
| Leitores de cada tipo de jogo | `src/engines/` |
| Serviços de tradução | `src/translation/`, `src/core/providers/providerGateway.js`, `src/core/providers/providerHttp.js` |
| Códigos do jogo dentro do texto | `src/core/quality/codeProtector.js` |
| Qualidade do texto | `src/core/quality/qaEngine.js`, `src/core/quality/translationQuality.js` |
| Backup, gravação e conferência | `src/core/backup/backupManager.js`, `applyContract.js`, `applyTransaction.js`, `applyVerifier.js` |
| Traduções já feitas | `src/services/cache.js`, `src/core/quality/translationMemory.js` |
| Compatibilidade mostrada na tela | `config/engineCompatibility.json` |
| Componentes que acompanham o programa | `resources/`, `loaders/`, `third-party/`, `bin/` |

O mapa completo está em [Todos os arquivos](docs/ARQUIVOS.md), o guia mais importante do projeto. Antes de criar um arquivo, procure nele se já existe um para o mesmo assunto; se existir, edite esse. A ficha de cada arquivo fica no [catálogo](docs/ARQUIVOS-CATALOGO.md). Sempre que criar, editar, mover ou apagar um arquivo, rode `node tools/fileCatalog.js` e confira o texto da ficha. Um teste falha se algo estiver faltando ou velho.

`data/`, `gameLib/` e `scratch/` guardam dados de uso, dados pessoais e rascunhos. Não são código e não entram no pacote.

## 4. Como escrever o código

- Use CommonJS (`require` e `module.exports`), como o resto do projeto.
- Corrija a causa para todos os jogos do mesmo formato. Não crie exceção para o nome ou a pasta de um jogo.
- Leia JSON, CSV, XML e scripts respeitando a estrutura deles. Não troque linhas às cegas.
- Quando um formato não for suportado, recuse e diga o motivo.
- Mantenha intactos os códigos do jogo, como `\V[1]` e `{name}`.
- Toda chamada aos serviços de tradução passa por `providerHttp.js` e `providerGateway.js`, que cuidam de limite de pedidos e cancelamento.
- O idioma da tela é separado dos idiomas da tradução. Mudar um não pode alterar `sl` (origem) nem `tl` (destino).
- Uma resposta `{ok, data}` só diz que o pedido chegou. Confira também o resultado dentro de `data` antes de mostrar sucesso.

## 5. Adicionar suporte a um tipo de jogo

1. Ensine o `engineDetector.js` a reconhecer o formato por sinais próprios dele. Reconhecer não é o mesmo que traduzir.
2. Crie o leitor em `src/engines/`, seguindo `src/core/detection/baseEngineAdapter.js`. Para arquivos lidos como lista de textos e gravados inteiros, use `src/engines/script/documentAdapter.js`, que já cuida de backup, conferência e restauração.
3. Registre em `src/core/detection/engineRegistry.js`. Veja os nomes existentes antes de mudar um.
4. Informe por `applyContract.js` os arquivos que serão gravados, inclusive os novos, e o hash de cada um.
5. Teste com um jogo inventado: extrair, recusar arquivo que mudou, conferir o conteúdo gravado e restaurar byte a byte.
6. Atualize `config/engineCompatibility.json`, as frases em `ui/i18n.js` e o [guia de engines](docs/engines/ENGINE_SUPPORT_MATRIX.md), só com o que foi provado.

## 6. Mudar algo na tela

1. Siga o caminho do botão: o arquivo do assunto em `ui/app/`, depois `rpcHandlers.js`, depois o serviço ou leitor.
2. Confira se jogo, engine, pasta e serviço de tradução chegam certos ao fim. Nunca escolha outro em silêncio.
3. Se der erro, libere o botão, o aviso de espera e os temporizadores, como no caso de sucesso.
4. Escreva o texto da tela em inglês e coloque a versão em português em `ui/i18n.js`.
5. Acrescente um teste, como `tests/unit/screen/uiControlContracts.test.js`.

## 7. Testes e provas

- Todo arquivo `*.test.js` precisa estar registrado em `tests/index.js`. O programa de testes não começa se faltar um.
- Para corrigir um defeito, primeiro faça um teste que falhe por causa dele. Depois corrija e veja o teste passar.
- Confira o conteúdo e o hash dos arquivos depois de gravar e depois de restaurar, não só a resposta da função.
- Use textos inventados e bancos temporários. Não faça teste de carga em serviços reais de tradução.
- Escolha uma pasta de dados temporária antes de carregar módulos que abrem o SQLite.
- Diga separadamente o que foi provado: reconhecer, extrair, traduzir, gravar, abrir o jogo, aparecer na tela e restaurar.
- Um teste inventado, ou um jogo que funcionou, não prova que todos funcionam.

## 8. Commit e entrega

- Siga o formato dos commits existentes, como `fix(core): ...` ou `docs: ...`, com um assunto por commit.
- Revise o diff antes. Se mudar dependências, envie `package.json` e `package-lock.json` juntos.
- No final, diga o que mudou, o que foi testado, o que falhou e o que não foi conferido.

## 9. Para saber mais

- [Índice da documentação](docs/INDEX.md)
- [Guia detalhado do projeto](docs/GUIA-DETALHADO.md)
- [Linha de comando](docs/engines/OPENTRANSLATOR_CLI.md)
- [O que foi provado em cada engine](docs/engines/ENGINE_SUPPORT_MATRIX.md)
- [O que entra no pacote](docs/PRODUCTION_MANIFEST.md)
- [Pendências da auditoria antiga](docs/auditoria/pendencias-antigas.md), que parou antes do fim
