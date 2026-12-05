# Inventário inicial da auditoria sequencial

Data: 18/11/2026. Esta é a preparação para a sequência de 45 skills solicitada pelo proprietário, não a conclusão dessas etapas.

## Identidade e estado preservado

- Diretório: `C:\Users\Teste\Documents\ChatGPT\mtool\OpenTranslator`.
- Remote confirmado: `https://github.com/JstEzzo/OpenTranslator.git`.
- Branch: `main`.
- HEAD inicial: `cfd75963da8ffec39c6a5b3fdcd3f164a27b9eee`.
- A árvore já continha muitas modificações, exclusões e arquivos não rastreados. O status integral anterior está em `.audit/skill-audits/initial-git-status.txt`; não foi feito reset, clean, descarte ou staging geral.
- Não foi criada uma segunda cópia do OpenTranslator. Os downloads das skills ficam separados do código do produto.

## Comandos de preparação executados

| Comando | Resultado |
|---|---|
| `git status` | Executado; árvore não limpa, preservada |
| `git branch --show-current` | `main` |
| `git rev-parse HEAD` | SHA registrado acima |
| `git remote -v` | Origem corresponde ao repositório solicitado |
| `node --version` | `v24.18.0` |
| `npm --version` | `12.0.2` |
| `python --version` | `Python 3.14.5` |
| `npx skills --help` | CLI suporta instalação local por padrão, seleção individual e filtro de agente |
| `npx skills --version` | `1.9.0` |
| `npx skills list -a codex --json` | Registradas as skills existentes antes da instalação da etapa 1 |

O ambiente emite um aviso de configuração `allow-scripts` ao executar o CLI por npm. O comando terminou com sucesso; não foi alterada a configuração global para ocultar o aviso.

## Inventário por área

Contagem de arquivos físicos, incluindo dependências vendorizadas dentro das áreas indicadas; não é uma contagem de arquivos semanticamente revisados.

| Área | Arquivos | Bytes |
|---|---:|---:|
| `src/` | 259 | 2.102.933 |
| `tests/` | 167 | 1.077.684 |
| `tools/` | 23 | 186.560 |
| `ui/` | 10 | 11.002.324 |
| `launcher/` | 1 | 71.577 |
| `loaders/` | 53 | 235.899.346 |
| `resources/` | 1.044 | 79.833.352 |
| `config/` | 3 | 44.877 |
| `docs/` | 124 | 991.255 |
| `third-party/` | 63 | 23.847.662 |
| `package.json` | 1 | 973 |
| `server.js` | 1 | 3.557 |

O arquivo `00-inventory.json` preserva os dados dessa fotografia. O próprio controle da auditoria começou a ser criado antes dessa enumeração; nenhum código de produção foi alterado nessa preparação.

## Contexto confirmado

- Uma aplicação principal Node/CommonJS, sem workspace de vários pacotes de produto.
- Frontend em HTML/CSS/DOM, launcher C# e pontes Python/PowerShell nas engines.
- Manifesto npm e lockfile existentes; sem comando próprio de formatter ou typecheck.
- CI em Windows usa Node 24, `npm ci` e `npm run verify`.
- Testes são registrados explicitamente em `tests/index.js`; arquivos existentes fora do registro não entram automaticamente no gate.
- Dados pessoais, jogos de teste, caches, perfis de navegador, executáveis e dependências externas não serão tratados como código autoral para mineração de convenções.

## Controle de execução

O arquivo `progress.json` enumera as 45 etapas na ordem solicitada. Uma etapa permanece `NÃO INICIADA` até sua própria execução. Instalação, disponibilidade e aplicação são campos separados nas evidências; uma skill não é considerada utilizada apenas por ter sido copiada.

Nenhuma das dez skills personalizadas será criada antes de concluir a avaliação das 45 etapas. Não serão publicadas releases automaticamente.
