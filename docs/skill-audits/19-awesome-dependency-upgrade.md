# 19 — awesome-dependency-upgrade

Status: **PARCIAL**, lote ws aplicado e ensaios locais registrados; build portátil limpo e workflow remoto ainda pendentes. Esta etapa não certifica todas as dependências do aplicativo.

## Origem e procedimento

Original lido em https://github.com/khasky/awesome-agent-skills/tree/58ea4e8915de64907d04cc909a1b8c6e5cf0fcb7/skills/awesome-dependency-upgrade; instalado individualmente pelo helper oficial no projeto (`--repo khasky/awesome-agent-skills --ref 58ea4e8915de64907d04cc909a1b8c6e5cf0fcb7 --path skills/awesome-dependency-upgrade --dest .agents/skills`). `19/recognition.json`: project/Codex. Não reinstaladas skills anteriores.

Inventário veio da etapa 18, antes de qualquer mudança. Manifestos anteriores copiados para `.audit/skill-audits/19/package*.before.json`, preservando alterações preexistentes. Não houve commit ou staging em massa da árvore já modificada: este lote possui cópias exatas para reversão específica, mas ainda não um commit independente.

## Lote executado

**ws 8.21.1 → 8.23.0**, minor, dependência direta. `npm view` confirmou versão, Node >=10 e publicação em **2026-11-12 21:39 UTC**, mais de sete dias antes desta execução. [Notas oficiais de 8.22.0](https://github.com/websockets/ws/releases/tag/8.22.0) e [8.23.0](https://github.com/websockets/ws/releases/tag/8.23.0) lidas: correção de estado após close inválido e limite de pongs automáticos pendentes para mitigar esgotamento de memória por ping/backpressure. Nenhuma nova API precisou ser adotada pelo aplicativo: o limite padrão já protege o servidor.

Tarball oficial obtido com `npm pack ws@8.23.0 --ignore-scripts`, manifesto inspecionado antes da instalação: CommonJS preservado, licença MIT, sem scripts install/preinstall/postinstall, peers opcionais existentes. Instalação: `npm install ws@8.23.0 --save-exact --ignore-scripts --no-audit --no-fund`, exit 0, somente um pacote mudou. Manifesto e lock atualizados pelo npm, sem --force ou legacy-peer-deps.

Comparação estrutural entre locks: **somente raiz (declaração de ws) e node_modules/ws mudaram**, nenhum pacote adicionado/removido, nenhuma outra versão mudou. As dez entradas antigas sem integrity continuam pendentes; não foram preenchidas com valores inventados. `npm ls --all --json` após instalação: exit 0, sem conflitos, uma versão de ws no grafo instalado.

## Ensaios antes/depois

- `cheatServerContract.test.js` no estado temporário: **31/0 antes e 31/0 depois**, incluindo handshake, origem, mensagens inválidas e solicitação/resposta de tradução simulada.
- `19/ws-backpressure.cjs`: servidor e cliente reais em porta efêmera própria, somente quatro pings de um byte; escrita pong substituída por double que retém conclusão. Com pacote antigo extraído separadamente: **exit 1**, fila não é limitada. Com novo: **exit 0**, conexão encerrada no limite configurado de duas escritas. Sem inundação ilimitada, OOM ou uso de processo externo. É reprodução da proteção sob transporte controlado, não ataque real em larga escala.
- Instalação limpa a partir dos manifestos em novo diretório temporário: `npm ci --ignore-scripts --no-audit --no-fund` **exit 0**, 121 pacotes; `npm ls --all` exit 0; o mesmo probe usando o ws dessa cópia passou. Caminho e logs em `19/clean-install-location.txt`; nenhum executável de terceiros foi substituído. Como scripts foram ignorados, este ensaio não valida recompilação nativa do SQLite.
- `npm audit --omit=dev --json` repetido: continua exit 1 pelos registros ExcelJS/uuid já analisados na etapa 18. O scanner não mencionava o novo problema de ws; a correção foi motivada também pelo upstream e reprodução, não por supor que audit cobre tudo.
- `npm run verify`: **exit 0, 969 pass / 0 fail, 77 suítes** após atualização; `19/verify.log` e `.exit`. SHA512 do tarball baixado também confere com integrity do lock atualizado.

## Candidatas adiadas e motivo

| Candidata | Decisão |
|---|---|
| better-sqlite3 12.11.1 → 13.2.0 | Major nativa; sem falha de API reproduzida que exija a migração nesta etapa. Requer análise de mudanças, ABI, alteração da allowScripts exata e build Windows isolado; não misturada ao ws |
| uuid 8.3.2 transitivo | Aviso v3/v5/v6 não alcançado no uso v4 lido; downgrade automático do ExcelJS recusado. Sem override major não validado. Reavaliar quando ExcelJS incorporar versão corrigida ou aparecer chamada às funções afetadas |
| ExcelJS 4.4.0 | Não há versão latest superior no inventário npm. Avisos transitivos/depreciações continuam no backlog; não substituído sem testar importação/exportação XLSX |
| Python embarcado / DLLs | Falta lock e proveniência completos; atualização por copiar binários seria insegura. Resolver inventário/licenças e ferramentas antes de selecionar versões |
| Dez entradas sem integrity | Necessitam reconciliar com metadados das mesmas versões; não resolvidas por atualizar ws e não ocultadas no relatório |
| Node / actions CI | Não alterados neste lote; validação de workflows e pacote nas etapas 42–44 |

Avisos da instalação limpa: lodash.isequal, rimraf, prebuild-install, fstream e uuid depreciados. São transitivos; não foram removidos porque sua origem é conhecida e exclusão manual quebraria o lock. Manutenção do ExcelJS e do instalador nativo deve ser revista com testes específicos.

Pendências impedem status CONCLUÍDA: commit isolado não produzido na árvore preexistente, pacote nativo/portátil ainda não reconstruído nesta etapa, candidatas acima e alcance limitado do probe. Nenhuma release publicada.
