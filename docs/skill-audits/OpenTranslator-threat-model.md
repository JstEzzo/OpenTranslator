# OpenTranslator — threat model (DRAFT)

Draft da etapa 22, 2026-11-20/21. **Aguardando validação do contexto local versus uso em rede pelo usuário.** Riscos são hipóteses de abuso e prioridades, não uma lista de explorações comprovadas. As correções confirmadas têm evidência nos relatórios 20/21.

## Executive summary

Os ativos mais importantes são jogos/saves originais, backups restauráveis, credenciais de provedores e integridade do pacote distribuído. A fronteira mais perigosa é arquivo de jogo não confiável → parser/worker com permissões do usuário. O desktop usa servidor loopback, não um serviço público multiusuário. A desserialização e travessia RPA foram corrigidas nesta auditoria; staging integral, recuperação por sessão, limites de recursos e isolamento entre jogos merecem prioridade. Este modelo não presume execução administrativa ou exposição à internet.

## Scope and assumptions

Escopo: launcher, server.js, src/services, src/security, core de tradução/persistência/backup/processos, parsers de engines, UI, recursos Python envolvidos e pipelines de build. Arquitetura ancorada em `server.js`, `launcher/OpenTranslatorLauncher.cs`, `src/services/httpServer.js`, `src/services/cheatServer.js` e `tools/package_release.js`.

Fora do escopo: comportamento interno de cada jogo comercial, serviços Google/Papago/LLM, Windows/antivírus, plugins instalados fora do projeto e configuração de rede do usuário. Não houve inspeção de arquivos pessoais.

Premissas ainda condicionais:

- Execução por uma pessoa em sua sessão Windows, sem Run as Administrator como requisito.
- Portas acessíveis apenas localmente; o código faz bind em 127.0.0.1, mas não foi inspecionado eventual proxy/port-forward externo ao repositório.
- Usuário confia na ação explícita de abrir o executável de um jogo; **apenas analisar/traduzir arquivos não deve executar seu conteúdo**.
- Dados de jogos podem ser privados; envio de texto deve respeitar provedor escolhido e fallback autorizado. Não se supõe que todo texto possa ser publicado.
- Download portátil distribuído a outras pessoas é objetivo do produto; artefato não deve conter jogos, saves, configurações ou histórico do autor.

Pergunta enviada ao usuário: uso somente local ou também por outros computadores? Exposição em rede invalida a premissa de identidade local e aumenta prioridade de TM-004/TM-008; exige redesenho, não simplesmente mudar o bind para 0.0.0.0. Não houve resposta registrada ao preparar este draft.

## System model

### Primary components

- Launcher C# inicia/conecta o processo e a UI (`launcher/OpenTranslatorLauncher.cs`); não há sandbox de segurança para o conteúdo de jogo no launcher.
- Servidor Node inicializa diretórios, logger/cache e servidores HTTP/hook (`server.js`). RPC despacha para serviços e GameService (`src/services/httpServer.js`, `src/services/rpcHandlers.js`, `src/core/gameService.js`).
- Pipeline detecta/extrai, consulta cache, recebe respostas, valida e aplica (`src/core/translationPipeline.js`, `src/core/engineRegistry.js`). Engines invocam parsers próprios e workers externos.
- Memória/cache usam SQLite e estado JSON; recuperação usa sessões e hashes (`src/core/translationMemory.js`, `src/services/cache.js`, `src/core/jobSystem.js`, `src/core/backupManager.js`).
- Provedores saem por gateway HTTP com circuit breaker; há provedores externos e endpoint LLM configurável (`src/core/providerHttp.js`, `src/core/providerGateway.js`, `src/translation/translator.js`).
- Build/CI executa npm ci, testes, empacotamento, manifestos e smoke; job de tag prepara release draft (`.github/workflows/verify.yml`, `.github/workflows/release.yml`, `tools/package_release.js`). Isto é separado de runtime.

### Data flows and trust boundaries

- Usuário → UI → HTTP/RPC: nomes/caminhos/opções por HTTP loopback, token por processo, Host/Origin e tamanho de corpo validados. Não há identidade de contas remotas (`sessionGuard.guardRequest`, `httpServer`).
- Jogo/plugin → Hook: estado, comandos e textos por HTTP/WebSocket local; política própria de Origin aceita clientes nativos sem Origin. Isso não equivale a autenticação por jogo/sessão (`cheatServer.startHookServer`).
- Pasta de jogo → Parser/worker: bytes, nomes e metadados pelo sistema de arquivos e argumentos de subprocesso. Índices RPA agora recusam objetos executáveis e caminhos externos; outros formatos requerem validação independente (`resources/renpy/safe_archive.py`, adaptadores).
- Core → Provedor → Core: textos e língua via HTTP/HTTPS e resposta não confiável; gateway/cooldown/QA não eliminam todos os erros linguísticos nem validam automaticamente a política de privacidade do endpoint (`translator.translateBatch`, `providerHttp`).
- Core → Arquivos/SQLite/backups: traduções e checkpoints por escrita local; hashes/sessões/contrato de apply verificam parte do fluxo. Persistência por lote foi testada com rollback, mas não toda aplicação é transacional (`translationMemory.storeMany`, `applyContract`, `backupManager.restoreSessionBackup`).
- Core → SO/jogo: executáveis e PIDs via subprocessos; parar processo exige identidade registrada, não só nome/porta (`ownedProcessRegistry`, `shutdownCoordinator`). Isso não isola um jogo já iniciado do resto da conta.
- Código/dependências → CI → Pacote → Usuário: actions e npm com permissões de CI; manifesto com hashes, exclusões de dados e smoke local; assinatura/atestação completa ainda não verificada (`release.yml`, `package_release.js`).

#### Diagram

```mermaid
flowchart LR
  subgraph Inputs["Untrusted inputs"]
    Files["Game files"]
    Game["Running game"]
    Provider["Translation provider"]
  end
  subgraph Desktop["Desktop user session"]
    UI["Browser UI"]
    RPC["Local RPC"]
    Hook["Local game hook"]
    Core["Translation core"]
    Parser["Parsers and workers"]
    State["State and backups"]
    OS["Owned processes"]
  end
  subgraph Build["Build environment"]
    Source["Source and dependencies"]
    CI["CI and packaging"]
    Package["Portable artifact"]
  end
  UI -->|session token| RPC
  RPC --> Core
  Game --> Hook
  Hook --> Core
  Files --> Parser
  Core --> Parser
  Parser --> State
  Core --> State
  Core --> Provider
  Provider --> Core
  Core --> OS
  Source --> CI
  CI --> Package
  Package --> UI
```

## Assets and security objectives

| Asset | Why it matters | Security objective (C/I/A) |
|---|---|---|
| Jogos e saves originais | Corrupção/exclusão pode não ser recuperável | I/A; C para conteúdo privado |
| Backups, manifests e sessões | Restauração errada pode destruir versão válida | I/A |
| Credenciais e token RPC | Possibilitam chamadas com privilégios da conta/provedor | C/I |
| Configuração/cache/checkpoints | Controlam destino, idioma e retomada; não devem vazar no pacote | C/I/A |
| Recursos CPU/RAM/disco/rede | Parser ou fila sem limite pode travar desktop ou gastar quota | A |
| Pacote distribuído e código de build | Comprometimento alcança outras instalações | I/C |
| Logs/evidência | Precisam diagnosticar falhas sem expor dados/segredos | I/C |

## Attacker model

### Capabilities

Fornecedor malicioso controla bytes/nome/conteúdo de um jogo ou pacote escolhido pelo usuário; provedor pode retornar texto malformado; página web remota pode tentar alcançar loopback com as restrições do navegador; processo/plugin local pode conectar ao hook; fornecedor/action comprometido pode alterar código de instalação/build. Contribuidor de fork controla seu PR, mas não se presume acesso a secrets do repositório.

### Non-capabilities

Não se presume administrador, alteração da proteção do Windows, quebra criptográfica, leitura de token de outra origem sem um caminho demonstrado ou livre acesso remoto a uma porta que faz bind em loopback. Processo já executado sob a mesma conta possui capacidades amplas do SO: isso limita alegações de escalada de privilégio por simplesmente aceitar cliente nativo local. Multi-tenancy/autorização entre contas não existe neste desenho.

## Entry points and attack surfaces

| Surface | How reached | Trust boundary | Notes | Evidence |
|---|---|---|---|---|
| health/ping/heartbeat | GET loopback | Browser/native → servidor | Bootstrap de sessão; não confundir exposição intencional local com endpoint público | httpServer, sessionGuard |
| /api/rpc | POST autenticado | UI → handlers | Paths e objetos precisam de validação nos handlers além do envelope | httpServer:handler dispatch; rpcHandlers |
| close_app/shutdown | POST autenticado | UI/launcher → lifecycle | Última página e shutdown compartilham teardown | httpServer; shutdownCoordinator |
| Assets UI | GET | Disco → browser | Allowlist e tipos; CSP/anti-framing adicionados | staticAssetPolicy; httpServer |
| translate/xbatch/batch/cheat_poll + WS | HTTP/upgrade local | Jogo → core | Identidade de jogo e ACK requerem revisão | cheatServer |
| Parsers de arquivo/pacote | Seleção/extração/RPC de ferramenta | Dados → processo Python/Node | RPA corrigido; saves, AST e outros formatos não automaticamente cobertos | safe_archive; renpyExtractor; rpcHandlers.extractRpa |
| Aplicar/restaurar/lançar | Jobs e RPC | Core → arquivos/SO | Contratos de backup, sessão e ownership | translationPipeline; backupManager; ownedProcessRegistry |
| Configuração de provedor | Config e chamadas de tradução | Texto/credencial → internet | Endpoint configurável não é por si só SSRF remoto | translator; cache.saveCfg |
| CI/artefatos | Push/PR/tag | Contribuição/dependência → build/release | Tag release tem write; build usa read | workflows; package_release |

## Top abuse paths

1. Entregar pacote adulterado → usuário solicita tradução → parser interpreta objeto executável → código roda como usuário. RPA bloqueado na etapa 20; outros decoders continuam no foco.
2. Entregar nome de arquivo externo/alias → extrair → sobrescrever arquivo fora do destino. RPA tem nova validação; formatos, symlinks e aliases Windows precisam de testes específicos.
3. Criar estado de recuperação ambíguo → pedir restauração de sessão A → adapter omite identidade → restaurar B. Fluxo candidato exige reprodução por contrato antes de afirmar defeito confirmado.
4. Introduzir marcação em log/resposta → UI monta DOM → ação privilegiada via RPC. Escaping/sanitização/CSP reduzem alcance; todos os sinks não foram validados visualmente.
5. Conectar cliente de hook errado enquanto outro jogo está ativo → estado/fila global recebe mensagens → comando vai ao jogo errado. Modelo exige dois clientes reais para prova.
6. Entregar arquivo muito expandível ou grande volume de texto → parser síncrono/SQLite consome recursos → UI perde resposta. Bloqueio de event loop foi medido; bomba de descompressão não foi executada.
7. Alterar dependência/action ou conteúdo incluído pelo empacotador → build gera artefato malicioso ou com dados privados → usuário distribui. Lock e manifestos mitigam parte, mas não substituem proveniência e build limpo.
8. Desviar destino de provedor/configuração → texto/credencial sai para serviço não pretendido. Requer fonte de configuração controlável pelo atacante; não presumida em toda instalação.

## Threat model table

| Threat ID | Threat source | Prerequisites | Threat action | Impact | Impacted assets | Existing controls (evidence) | Gaps | Recommended mitigations | Detection ideas | Likelihood | Impact severity | Priority |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| TM-001 | Pacote de jogo | Usuário analisa pacote não confiável | Abusar desserialização/AST | Execução como usuário | Arquivos/credenciais | RPA RestrictedUnpickler e testes SEC20-01 | Save/AST/outros parsers incompletos | Workers isolados; permitir apenas objetos necessários; limites de bytes/tempo | Registrar reader/formato e rejeição sem conteúdo sensível | medium: arquivos externos são parte normal do uso | high: permissões da conta | high |
| TM-002 | Pacote/metadado de patch | Arquivo e destino escolhidos para extração | Travessia, alias ou sobrescrita sem backup | Perda de dados | Jogos/saves/backups | archive_output, stagingPolicy, backupManager | Extração in-place ainda existe; races não testadas | Staging separado e manifesto; backup/restauração por hash antes de escrever | Manifesto de arquivos planejados versus escritos | medium: múltiplos writers | high: originais | high |
| TM-003 | Log/provedor/jogo | Valor chega a sink DOM inseguro | Injetar script/ação na UI | Ações RPC indevidas | Token/arquivos | xssGuard, CSP, guardRequest | Revisão de todos os sinks/UI real pendente | Texto por DOM APIs; testar payloads no navegador sem afrouxar CSP | Testes de DOM e rejeições CSP | low: controles presentes, sink não provado | high: RPC da sessão | medium |
| TM-004 | Cliente local de hook | Acesso loopback; dois jogos/clientes | Trocar socket ativo ou consumir fila de outro jogo | Alteração de jogo errado | Saves/estado em RAM | isAllowedWsOrigin, bind loopback | Fila/socket globais sem prova de isolamento | Vínculo explícito jogo/sessão e ACK; expiração de comandos | Correlação comando/jogo/socket, sem payload privado | medium: protocolo local compartilhado | medium: dados do jogo ativo | medium |
| TM-005 | Arquivo ou lote excessivo | Usuário pede processar dados grandes | Expandir/ocupar RAM, disco ou event loop | Indisponibilidade | Recursos/retomada | Timeout HTTP, corpo RPC 8 MB, cooldown; ws atualizado | Limites de expansão incompletos; pipeline ainda bloqueia ~2 s no ensaio | Limite de bytes descomprimidos e worker; orçamento por fase e cancelamento | Tempo/RSS por fase, fila, disco | medium: formatos grandes comuns | medium: desktop e trabalho em curso | medium |
| TM-006 | Config/provedor adulterado | Atacante consegue influenciar config ou resposta | Desviar egress ou poluir cache/aplicação | Vazamento/erro persistente | Texto/credenciais/cache | Seleção explícita, gateway, QA, batch atômico | Confiança em endpoint customizado e retenção externa | Mostrar destino e fallback; separar credencial de texto; nunca logar chaves | Provider key/status/requestId sem tokens/texto integral | low: requer influência ainda não demonstrada | high: conteúdo e chaves | medium |
| TM-007 | Supply chain/CI | Dependência/action comprometida ou erro de pacote | Executar build contaminado/distribuir dados | Compromisso de instalações | Pacote/dados privados | npm ci, SHA512, packageDecision, hashes e smoke | 10 integrities ausentes; actions por tag; licenças/proveniência incompletas | Fixar actions por SHA, completar lock, validar pacote limpo e SBOM | Diff de dependências e manifesto final revisados | low: depende de cadeia/erro de build | high: distribuição | high |
| TM-008 | Página/origem local ou acesso à rede | Outro cliente alcança protocolo local; exposição externa agravaria | Obter token/canal com confiança indevida | Ação de sessão/consumo de provedor | Arquivos/quota | Host/Origin/token RPC, bind 127.0.0.1 | Origem loopback ampla; hook nativo sem identidade por jogo | Não expor portas; modelar origem exata e identidade sem quebrar loaders | Registrar origem recusada e código, sem token | low sob uso estritamente local | high se sessão operacional for obtida | medium |

## Criticality calibration

- **critical:** execução arbitrária sem interação por uma superfície realmente acessível a terceiros; comprometimento confirmado do artefato distribuído com alcance amplo. Nenhum desses cenários foi demonstrado nesta modelagem.
- **high:** código executado ao analisar pacote escolhido, sem abrir jogo; restauração que destrói originais; artefato privado distribuído. Exemplos são contexto desktop e dados, não equivalência a servidor público.
- **medium:** hook encaminha comando ao jogo errado; parser trava uma tarefa recuperável; política insuficiente torna exploração dependente de outra falha.
- **low:** informação de versão não sensível; diagnóstico ruidoso sem ação indevida; risco que exige controle prévio completo da mesma conta sem ampliar capacidade.

## Focus paths for security review

| Path | Why it matters | Related Threat IDs |
|---|---|---|
| resources/renpy/safe_archive.py | Fronteira de índice externo e nome de arquivo | TM-001/002 |
| resources/renpy/unpack_renpy_all.py | Mutação in-place, descompressão e erros parciais | TM-001/002/005 |
| resources/renpy/savetool/renpy_save.py | Unpickler de saves exige avaliação própria | TM-001 |
| src/engines/renpy/extractor/renpyExtractor.js | Invocação automática antes de aplicar tradução | TM-001/002 |
| src/core/stagingPolicy.js | Separar original e workspace | TM-002 |
| src/core/backupManager.js | Sessão, manifestos e restauração verificável | TM-002 |
| src/engines/ | Writers e encaminhamento de identidade distintos | TM-002 |
| ui/app.js | Fontes dinâmicas para DOM e RPC | TM-003 |
| ui/xssGuard.js | Política de HTML/atributos | TM-003 |
| src/services/httpServer.js | Sessão, lifecycle e headers | TM-003/008 |
| src/security/sessionGuard.js | Host/Origin/token e confiança local | TM-008 |
| src/services/cheatServer.js | Fila, socket e endpoints de hook | TM-004/005/008 |
| src/core/translationPipeline.js | QA, custo, aplicação e retomada | TM-002/005/006 |
| src/core/providerHttp.js | Timeout, payload e egress | TM-005/006 |
| src/translation/translator.js | Credenciais/destinos e fallback | TM-006 |
| src/core/ownedProcessRegistry.js | Não parar processo de outra identidade | TM-002 |
| tools/package_release.js | Exclusões e integridade do pacote | TM-007 |
| .github/workflows/release.yml | Build, artefato e token de release | TM-007 |

## Notes on use

Checklist: endpoints descobertos constam da tabela; cada fronteira tem ao menos uma ameaça; runtime e CI estão separados; fontes de atacante e operador não foram confundidas; exposições fora do código permanecem condicionais. As referências de arquivo foram conferidas localmente. Diagrama usa subconjunto conservador Mermaid, mas não foi renderizado por ferramenta visual.

**Não finalizado:** resposta sobre implantação local/rede ainda pendente. Não transformar prioridade deste draft em aprovação para exposição em rede, remoção de proteções ou alegação de suporte universal. Depois da resposta, reavaliar TM-004/TM-008 e publicar versão final do modelo.
