# Mapa de todos os arquivos

Este é o guia mais importante do projeto. Ele diz onde cada arquivo deve ficar e onde mexer para mudar cada coisa.

A ficha de cada arquivo (para que serve, como funciona, pai, filhos e testes) está no [catálogo](ARQUIVOS-CATALOGO.md).

## Regra para criar ou editar um arquivo

1. Antes de criar, procure neste guia e no [catálogo](ARQUIVOS-CATALOGO.md) se já existe um arquivo para o mesmo assunto.
2. Se existir, não crie outro. Edite o que existe e teste.
3. Só crie um novo se não der para editar o que existe, e com um nome diferente.
4. Ao criar, editar, mover ou apagar um arquivo, rode `node tools/fileCatalog.js`. Ele atualiza pais, filhos, testes e números do catálogo.
5. Em arquivo novo, escreva na ficha para que ele serve. O teste `docsMatchCode` falha se faltar ficha ou se algo estiver velho.

## Como organizar

- Cada arquivo fica na pasta do seu assunto, conforme as tabelas abaixo. Não crie pasta nova na raiz.
- Um assunto, um arquivo. Não faça cópias com data, número ou "final" no nome: o Git já guarda as versões antigas.
- Relatório de uma tarefa não vira arquivo. A lição que durar entra no guia do assunto.
- Rascunho vai em `scratch/` e é apagado no fim do trabalho.
- Dado de uso (log, banco, trabalho, backup) só em `data/`. A única exceção é `gameLib/`, a sua biblioteca de jogos: mudá-la de lugar quebraria instalações antigas. Muitos registros iguais ficam em um banco só, nunca em um arquivo por item.
- Arquivo gerado por comando não vai para o Git; guarde o comando que o gera.
- Arquivo novo em `src/core/` ou `tests/unit/` vai na subpasta do assunto, nunca solto. Soltos em `src/core/` ficam só os três que comandam o resto.
- Teste novo é registrado em `tests/index.js` e nunca usa um jogo real: use um jogo inventado em pasta temporária.
- O que não está no Git é primeiro movido para fora do projeto e só depois apagado, com autorização do dono.

### Pastas do programa

| Pasta | O que fica nela |
|---|---|
| `src/cli/` | Linha de comando |
| `src/core/` | Os três que comandam: `translationPipeline.js` (etapas da tradução), `gameService.js` e `gameEngine.js` |
| `src/core/backup/` | Backup, gravação, conferência e restauração |
| `src/core/providers/` | Pedidos aos serviços de tradução: limites e pausas |
| `src/core/quality/` | Conferência do texto, códigos do jogo, memória de tradução e revisão de linhas |
| `src/core/detection/` | Reconhecer o tipo de jogo e escolher o leitor |
| `src/core/jobs/` | Andamento, cancelamento, limpeza, registro e desligamento |
| `src/core/images/` | Tradução de imagens |
| `src/core/running/` | Jogo aberto: processos, sessões e observação |
| `src/engines/` | Um leitor por tipo de jogo, cada um na sua subpasta |
| `src/translation/` | Serviços de tradução |
| `src/services/` | Servidor local e operações chamadas pela tela |
| `src/security/` | Proteção do servidor local |
| `src/mediaExtractor/` | Busca de imagens nos jogos |
| `src/utils/` | Funções de apoio |
| `ui/` | Tela: `app.js`, `i18n.js` (português), `ui/styles/` e fontes |
| `config/` | Configuração do programa, igual para todos |
| `launcher/` | Código do `OpenTranslator.exe` |
| `resources/` | Ferramentas e modelos usados em cada engine, e o ícone |
| `loaders/` | Fonte usada na tela e em jogos; os programas que se ligam ao jogo ficam só neste computador |
| `third-party/` | Bibliotecas de terceiros e licenças |
| `bin/` | Node.js que acompanha o programa (fora do Git) |
| `resources/gmic/` | Editor de imagens usado na tradução de imagens (fora do Git) |
| `node_modules/` | Dependências; `npm ci` recria (fora do Git). Não organize nem apague por dentro |

### Pastas de dados de uso

O programa cria sozinho. Ficam fora do Git e do pacote.

| Pasta | O que fica nela |
|---|---|
| `data/` | Configurações, log, traduções já feitas, trabalhos, backups e sessões |
| `gameLib/` | A sua biblioteca de jogos |

### Pastas de desenvolvimento

| Pasta | O que fica nela |
|---|---|
| `tests/unit/` | Testes de uma peça, por assunto: `backup`, `providers`, `quality`, `jobs`, `images`, `engines`, `screen` (tela) e `project` (pacote, guias e linha de comando) |
| `tests/regression/`, `tests/security/` | Defeitos antigos e fluxos inteiros; proteções |
| `tests/manual/` | Os que precisam de uma pessoa olhando |
| `tools/` | Comandos de manutenção e geração do pacote |
| `docs/` | Guias |
| `.agents/`, `.github/` | Skills e verificações do GitHub |
| `scratch/` | Rascunhos dos testes; pode ser apagada (fora do Git) |

### Os arquivos .json

| Arquivo | Para quê | Pode apagar? |
|---|---|---|
| `config/engineCompatibility.json` | Dados da aba Compatibilidade | Não |
| `config/automationCompatibilityEvidence.json` | Provas de compatibilidade obtidas por testes | Não |
| `config/syntax_rules.json` | Trechos do Ren'Py que não podem ser traduzidos | Não |
| `tests/fixtures/**/*.json` | Dados inventados para testes | Não |
| `resources/**/*.json` | Vêm com bibliotecas de terceiros | Não |
| `data/openT.json` | Configurações do usuário | Perde as configurações |
| `data/glossary.json`, `data/common_translations.json` | Glossário e traduções comuns | Perde o glossário |
| `data/capability-matrix.json` | Sobra de uma versão antiga; nada usa | Sim |
| `data/runtime_texts.json` | Textos vistos com o jogo aberto | Perde esses textos |
| `data/provider-cooldowns.json` | Até quando esperar cada serviço de tradução | Não: evita novo bloqueio |
| `data/owned_processes.json` | Programas abertos pelo OpenTranslator | Não com ele aberto |
| `data/update-check.json` | Última procura por versão nova | Sim |
| `data/jobs/*.json`, `data/transactions/*.json` | Um por tradução ou gravação | Perde retomada e recuperação |
| `data/image-translation/traces/*.json` | Onde o jogo carregou cada imagem, quando você importa um rastro | Teria que importar de novo |

## O caminho principal

```text
OpenTranslator.exe
└─ server.js
   └─ httpServer.js ── ui/index.html ── ui/app.js (a tela)
      └─ rpcHandlers.js (cada botão)
         └─ gameService.js
            └─ translationPipeline.js
               ├─ engineDetector.js e engineRegistry.js: que jogo é este?
               ├─ src/engines/...: tirar os textos
               ├─ codeProtector.js: proteger os códigos
               ├─ translator.js: traduzir
               ├─ qaEngine.js: conferir
               └─ applyTransaction.js: gravar com backup
```

## Quero mudar X: abro onde?

| Quero mudar | Abro primeiro | Se não for lá |
|---|---|---|
| Um botão ou uma aba | `ui/app/`, no arquivo do assunto | `src/services/rpcHandlers.js` |
| Uma frase em português da tela | `ui/i18n.js` | `ui/app/page.js` |
| Cores, letras e tamanhos | `ui/styles/base.css` | `ui/styles/layout.css` |
| O jogo não foi reconhecido | `src/core/detection/engineDetector.js` | `src/core/detection/engineRegistry.js` |
| Faltou texto de um tipo de jogo | `src/engines/`, na pasta do tipo de jogo | `src/core/quality/displayTextClassifier.js` |
| Um código do jogo sumiu ou quebrou | `src/core/quality/codeProtector.js` | `src/translation/protectedTextRetry.js` |
| Erro ou lentidão no Google | `src/translation/googleAdaptiveBatch.js` | `src/translation/translator.js` |
| Erro ou lentidão no Papago | `src/translation/papagoBatchPlan.js` | `src/translation/translator.js` |
| Revezamento dos serviços | `src/translation/providerRotation.js` | `src/core/providers/providerGateway.js` |
| Pausa quando o serviço bloqueia | `src/core/providers/globalCircuitBreaker.js` | `src/core/providers/providerErrorClassifier.js` |
| Tradução boa que foi recusada | `src/core/quality/translationQuality.js` | `src/core/quality/qaEngine.js` |
| Backup ou restauração | `src/core/backup/backupManager.js` | `src/core/backup/applyTransaction.js` |
| Tradução de imagens | `src/core/images/imageTranslationService.js` | `resources/visual_localization.py` |
| Exportar ou importar planilha | `src/services/translationSheet.js` | `src/services/rpcHandlers.js` |
| Abrir e fechar o programa | `launcher/OpenTranslatorLauncher.cs` | `src/core/jobs/shutdownCoordinator.js` |
| Linha de comando | `src/cli/main.js` | `opentranslator.cmd` |
| O que entra no pacote | `tools/package_release.js` | `docs/PRODUCTION_MANIFEST.md` |

Antes de mudar um arquivo, veja na ficha dele se há a linha **Cuidado**: muitos outros dependem dele.
