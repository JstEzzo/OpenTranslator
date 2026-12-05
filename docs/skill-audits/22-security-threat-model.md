# 22 — security-threat-model

Status: **PARCIAL — modelo em draft, validação de contexto pendente**. Não é modelo final aprovado nem nova auditoria de exploração.

Fonte: https://github.com/openai/skills/tree/49f948faa9258a0c61caceaf225e179651397431/skills/.curated/security-threat-model. Original e referências prompt-template/security-controls-and-assets lidos. Instalação individual pelo helper oficial com `--repo openai/skills --ref 49f948faa9258a0c61caceaf225e179651397431 --path skills/.curated/security-threat-model --dest .agents/skills`; reconhecimento project/Codex em `.audit/skill-audits/22/recognition.json`.

## Aplicação efetiva

Produzido [OpenTranslator-threat-model.md](OpenTranslator-threat-model.md) como **DRAFT**, no formato de seções da skill: componentes, fluxos, ativos, capacidades/não capacidades, superfícies, oito caminhos de abuso, tabela de ameaças TM-001 a TM-008, prioridades fundamentadas, mitigação existente versus recomendada e 18 caminhos de revisão. Diagrama Mermaid único separa dados externos, runtime desktop e build. Não foi alegada renderização visual.

Fontes examinadas/revalidadas: server.js; httpServer/startHookServer e bind real; sessionGuard.guardRequest; pipeline/registry; providerHttp/gateway/translator; cache/memory/jobSystem; stagingPolicy/backupManager/ownedProcessRegistry; Ren'Py adapter/extractor/unpacker; workflows de verify/release e package_release. Buscas inicialmente usaram nomes inexistentes gameStaging e translation/providers; foram corrigidas com inventário de arquivos para stagingPolicy e translator reais, sem contar essas buscas como ausência de superfície.

Riscos prioritários: arquivos não confiáveis processados com permissão da conta, perda de originais/recuperação incorreta e cadeia de distribuição. HTTP loopback não foi tratado como servidor público multiusuário. Hipóteses de fila de cheats, save decoder e limites de expansão foram separadas dos defeitos RPA já comprovados na etapa 20.

## Validação e limites

`python .audit/skill-audits/22/check_model.py` confere seções obrigatórias, oito IDs únicos, 18 caminhos existentes e status draft; log em `22/model-check.log`. O primeiro checker ad hoc incluiu nomes de superfícies/ativos de outras tabelas como se fossem paths e falhou; o checker corrigido limita a seleção à seção Focus paths. Não foi erro do produto.

Nenhum código de produção foi modificado nesta etapa; não houve teste de jogo, scanner ou comando ativo contra serviço pessoal. Gate herdado da etapa 21: 979/0, 79 suítes, não reexecutado só por escrever documentação.

## Confirmação pendente

A skill exige: **“Pause and wait for user feedback before producing the final report.”** Foi enviada pelo canal de perguntas uma questão sobre uso estritamente local versus acesso por outros computadores, com opções claras. O contexto anterior do usuário informa aplicativo desktop distribuível e o código faz bind em 127.0.0.1; encaminhamento externo de portas não pode ser confirmado pelo repositório. Sem resposta registrada ao criar este relatório, o modelo permanece draft e a etapa não recebe CONCLUÍDA. A versão final deve recalibrar principalmente TM-004/TM-008 após resposta.

As verificações locais sintéticas das etapas seguintes independem dessa decisão de implantação. Este registro encerra apenas a aplicação parcial/documentada da etapa 22, sem fingir a validação exigida ou finalizar o modelo.
