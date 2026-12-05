# 03 — awesome-architecture-audit

**Veredito: FIX no escopo examinado. Status da etapa: PARCIAL.** A análise percorreu os fluxos centrais e o grafo de imports literais de server/src, não a implementação inteira dos recursos nativos nem uma construção portátil limpa.

## Origem, instalação e método

- Repositório: https://github.com/khasky/awesome-agent-skills
- Commit: `58ea4e8915de64907d04cc909a1b8c6e5cf0fcb7`.
- Original lido: `skills/awesome-architecture-audit/SKILL.md`; referência `references/design-vocabulary.md` lida antes das conclusões de design.
- Instalação oficial: `install-skill-from-github.py --repo khasky/awesome-agent-skills --ref 58ea4e8915de64907d04cc909a1b8c6e5cf0fcb7 --path skills/awesome-architecture-audit --dest .agents/skills`.
- Resultado: instalada localmente uma única vez; `npx skills list -a codex --json` gravado em `.audit/skill-audits/03/recognition.json`.
- SHA256 do original e instalado, iguais: `ca411d1190be83aa43697aee9553205334935d1a0a801534a34d01db7036db8e`.
- O procedimento original é de leitura e recomenda entregar correções a um fluxo de desenvolvimento. A instrução explícita do proprietário nesta etapa autoriza mudanças arquiteturais pequenas e verificáveis; por isso a correção isolada abaixo foi aplicada com regressão, sem refatoração ampla.

## Mapa e arquivos examinados

```text
launcher → Node/server e navegador/UI
UI → HTTP/RPC → handlers → GameService → pipeline → adaptadores
handlers → gameEngine legado (execução e outras operações)
pipeline → translator → gateway/HTTP → provedores externos
core/translator → services/cache → SQLite/JSON
shutdownCoordinator → HTTP/hooks/gameEngine (imports tardios)
```

Foram examinados: fontes centrais descritas na etapa 2; imports de server/src; `README.md`, `docs/PROJECT_STRUCTURE.md`, `docs/PRODUCTION_MANIFEST.md`, `docs/architecture/ARCHITECTURE.md`; registro, matriz de capacidades, detector moderno e detector legado; regiões de configuração/saves/cheats/Excel/tarefas dos handlers; `tests/index.js` e teste legado de contrato de engines. As decisões locais descrevem explicitamente a coexistência de fluxos antigos e novos. Não foi proposta uma DLL universal nem remoção da recuperação de arquivos.

Comandos: `Get-Content`, `rg --files`, `rg -n`, `Get-FileHash`, instalador oficial e listagem; `python .audit/skill-audits/03/graph.py`; `npm run verify`; sondagem isolada do contrato legado; regressão de registro antes e depois da correção. Não foi executada instalação limpa nem construção sobre o executável do usuário.

O grafo anterior à correção contém 221 arquivos de entrada e 424 imports locais literais resolvidos. Uma componente fortemente conexa reúne 16 arquivos. O scanner exclui comentários de linha inteira, mas inclui imports condicionais/tardios: isso é um candidato de ciclo estático, não evidência de erro de inicialização. Dados e limitações: `.audit/skill-audits/03/graph.json`.

## Achados confirmados e direções

| ID | Trilhas | Impacto / confiança | Evidência | Resultado ou direção |
|---|---|---|---|---|
| ARCH-01 | A/C/D | Medium / High | Registro central em `src/core/engineRegistry.js:76`; pipeline anterior registrava novamente cinco instâncias em linhas 36–40; teste de identidade falhou | Corrigido: somente o registro central constrói os defaults. Importar o pipeline preserva configurações de instâncias existentes. |
| ARCH-02 | E/D | Medium / High | `tests/regression/engine_adapter_contract.test.js:9` exige 14; execução isolada encontrou 15; não registrado em `tests/index.js` | Não mudar o número cegamente. Rever a correspondência entre aliases, perfis e adaptadores e registrar um contrato de conjunto. |
| ARCH-03 | A/D | High / High | `src/core/gameEngine.js:89` retorna mz quando o diretório não existe; `src/core/engineDetector.js:49` retorna unknown com evidência | Duas interfaces de detecção com semânticas diferentes, usadas por handlers distintos. Migrar gradualmente com testes de equivalência de resultados, sem substituir em massa. |
| ARCH-04 | A/C | Medium / High | `rpcHandlers.js:345`, `:533`, `:794`, `:1154`, `:1728`, `:1939` | O módulo combina preferências/persistência, execução, saves, entrega de cheats, arquivos Excel e tarefas. A fusão é demonstrada por responsabilidades, não pelo tamanho. Separar módulos por operação preservando o envelope RPC. |
| ARCH-05 | A | High / High | `rpcHandlers.js:1154`, `server.js` estado global `activeCheatSocket` e `pendingCheatCommands` | Entrega de cheat usa socket/fila global, sem exigir identidade de jogo/sessão nessa interface. Migrar contrato com consumidores HTTP/WebSocket e confirmação de recebimento; não alegar correção por apenas enfileirar. Não alterado nesta etapa. |

### Necessita verificação

O grupo cíclico do grafo inclui pipeline, adaptadores, handlers, HTTP, gameService, tradutor e encerramento. Imports tardios podem resolver as dependências sem falha de inicialização. Confiança Medium quanto ao custo estrutural; não foi classificado como crash. Verificar ordem de carga com instrumentação e preservar o tratamento compartilhado de encerramento.

### Complexidade a preservar

Backups por sessão, comparação de hashes, contenção física de caminhos e distinção de formatos respondem a riscos reais de modificação de jogos. Não foram considerados redundantes. As quinze implementações de adaptadores representam variação real de formato; a interface de adaptador é uma seam efetivamente utilizada.

## Correção isolada e testes

`tests/unit/registryInitialization.test.js` configura uma instância de Unity no registro, importa o pipeline e verifica identidade e configuração preservadas. Também verifica que um registro explicitamente fornecido ao construtor continua sendo usado. Toda persistência de importação é direcionada a um diretório temporário.

- Antes: assert `Loading the pipeline must preserve host-configured adapters` falhou; `.audit/skill-audits/03/registry-before.log`.
- Correção: retirados cinco imports e cinco registros duplicados de `src/core/translationPipeline.js`.
- Depois: `pass=3 fail=0`; `.audit/skill-audits/03/registry-after.log`.
- Nova suíte registrada em `tests/index.js`.
- Gate anterior: `npm run verify`, exit 0, **895 pass / 0 fail / 67 suítes**, `.audit/skill-audits/03/verify.log`.
- Gate após alteração: resultado registrado no ledger e adendo abaixo após conclusão da execução.
- Sondagem independente: contrato legado falha com `15 !== 14`; não é falha de rede ou ambiente. Estado isolado em temporário. `.audit/skill-audits/03/contract-probe.log`.

Os 56 testes fora do registro foram contados antes de acrescentar a nova suíte. Não foram executados indiscriminadamente, pois alguns dependem de jogos e ferramentas específicas. Não há alegação de cobertura instrumentada.

## Não avaliado / pendências

- Construção portátil limpa, ABI e executáveis: etapa 44; não se pode declarar build verificado nesta etapa.
- Leitura semântica integral dos 221 módulos e bibliotecas nativas: não realizada; grafo não substitui leitura.
- Cada comando de todos os documentos: somente comandos do gate foram executados. Guias históricos e exemplos restantes continuam pendentes.
- Consumidores dinâmicos, dependências Python/C#/DLL e callbacks dos jogos: fora do grafo CommonJS literal.
- Vulnerabilidades e desempenho são tratados pelas etapas específicas, sem inferência a partir do tamanho dos módulos.
- Comportamento visual e tradução exibida em jogos não foram testados nesta etapa.

Essas lacunas impedem status CONCLUÍDA da auditoria arquitetural completa. O relatório e a correção são reais; o restante mantém status PARCIAL para continuidade explícita.

## Adendo de verificação final desta execução

`npm run verify` após a correção: **exit 0, 898 pass / 0 fail / 68 suítes**. Evidência: `.audit/skill-audits/03/verify-after.log`. A nova suíte passou pelo mesmo runner de produção do gate. O teste legado de 14 adaptadores continua fora desse gate e sua falha foi registrada separadamente.
