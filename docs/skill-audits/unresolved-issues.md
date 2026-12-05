# Pendências da auditoria em andamento

Este é um registro parcial até a etapa 17, não o resultado das 45 etapas.

| Identificador | Evidência / etapa | Pendência |
|---|---|---|
| ARCH-03 | Relatório 03 | Validar pacote portátil limpo, cobertura semântica nativa e comandos documentados; retomar após 45 |
| TEST-09 | Relatórios 09–11 | 56 arquivos de teste fora do runner no inventário; contrato antigo espera 14 adaptadores, registro tem 15; revisar semanticamente |
| UI-09 | Relatórios 09/13 | Verificação real de interface, fluxos e regressão visual ainda não realizada nesta sequência |
| PERF-15 | Relatórios 15–17 | Pipeline sintético ainda bloqueia timer por ~1,96 s após melhoria; investigar I/O sem suposições |
| PERF-16 | Relatório 16 | Carga durante tradução, saturação, soak, Web Vitals e gate CI pendentes |
| DB-17-02 | translationMemory.js | Persistência degradada silenciosa fora do batch; falta status durável explícito |
| DB-17-03 | cache.js:216 | Verificação de migração por contagem acumulada, sem igualdade de conteúdo por chave |
| DB-17-04 | cache.js:391 | Fallback pode substituir cache JSON ilegível; preservar os bytes originais |
| DB-17-05 | schemas SQLite | Constraints de nulidade ausentes; violações em dados existentes não medidas, migração não autorizada sobre dados pessoais |
| RESTORE-15 | genericAdapter.rollback | Identidade solicitada não é encaminhada a restoreOldestBackup; reproduzir com sessões distintas antes de corrigir |
| HOOK-PREV | Auditoria anterior | Fila global de cheats sem vínculo completo a jogo/sessão/ACK; revalidar antes de alteração |

Os demais relatórios individuais contêm suas limitações. Etapas posteriores ainda devem produzir evidências próprias.
