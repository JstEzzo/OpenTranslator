# Diagnóstico da automação de traduções

> **Registro histórico.** A tradução offline (Marian) citada aqui foi removida em 2026-12-05; esses testes não podem ser repetidos com a versão atual.

A instalação local tem a origem JstEzzo/OpenTranslator. A árvore já contém mudanças preparadas, mudanças locais e arquivos novos. As correções deste trabalho são incrementais.

| Componente | Comportamento observado |
| --- | --- |
| Detecção e seleção | EngineDetector inspeciona assinaturas, estrutura e subpastas. EngineRegistry resolve aliases. StrategyPlanner indica estratégias e bloqueios, sem comprovar que o jogo pode ser traduzido. |
| Extração e tradução | TranslationPipeline chama o adaptador, revisa a extração, resolve idioma e consulta memória, cache e glossário. Os provedores recebem blocos com tokens protegidos. CodeProtector, QAEngine e TranslationQuality controlam integridade estrutural e saídas inválidas. |
| Aplicação | gameService.applyTranslation resolvia o adaptador e chamava apply diretamente. O atalho pulava o fluxo completo. |
| Transação | Generic, GameMaker, GDevelop, Construct, Cocos Creator, Cocos2d-x, Defold e Unreal se declaram transacionais. O pipeline só usa o journal quando também recebe filesToBackup. A declaração do adaptador e o backup próprio não comprovam que a transação central foi usada. |
| Verificação | applyVerifier compara hashes ou reextrai os textos. O certificado distinguia disco e execução, mas aceitava runtimeVerified fornecido como booleano sem evidência. |
| Recuperação | listRecoveryBackups retorna ok, interruptedCount e backups. Cada sessão informa store e sessionId. A restauração explícita usa esses identificadores e verifica SHA-256. |
| Offline | A rota direta de local_marian usa o worker local. Retentativas do pipeline e CoverageGuarantor tinham permissões de fallback independentes. A retomada persistia a configuração de rede, mas não o modo offline. |
| Contagem histórica | 8.853 extraídos = 8.352 escritos e verificados + 455 dispensados pelas heurísticas + 46 pendentes. Dos escritos, 874 vieram do cache inicial e 7.478 da primeira geração. Os registros locais permitiram discriminar as dispensas em 286 sequências com escape protegido, 110 entradas curtas sem letras, 57 entradas sem letras e 2 numéricas. Entre as pendências, 35 tiveram alerta de repetição, 3 exigiram revisão de saída e 8 ficaram sem saída ou rejeição registrada. Duplicatas economizam chamadas e a cobertura ainda conta ocorrências. O universo completo do jogo é desconhecido. |

Referências locais: src/core/translationPipeline.js, gameService.js, engineDetector.js, engineRegistry.js, strategyPlanner.js, coverageGuarantor.js, backupManager.js, applyVerifier.js, translationCertificate.js, translationMemory.js, qaEngine.js, src/translation, src/engines e docs/engines/ENGINE_SUPPORT_MATRIX.md.

## Evidência de implementação

- A CLI usa os jobs existentes e a trava de arquivo é compartilhada entre tradução pelo GameService e restauração. O checkpoint preserva provedor, idiomas, modo offline e resultado. Um lock de processo morto precisa de investigação antes da remoção.
- O diagnóstico local confere os caminhos e pode sondar Python, CTranslate2, o tokenizador e os tipos de cálculo disponíveis em CPU e CUDA. Um teste real em CPU é a evidência de tradução nesta entrega. A disponibilidade reportada da GPU não foi usada como evidência de tradução.
- Em uma fixture PCK v4 de Godot 4.7.0, o Marian na CPU traduziu uma entrada japonesa. A reextração confirmou a entrada e o SHA-256 pós-aplicação foi conferido pela CLI. A restauração retornou os bytes originais e o comando verify detectou a divergência em relação à tradução anterior.
- A fixture PCK embutida em que o diretório se chamava l10n falhava na extração. Após a correção, a fixture embutida e uma fixture independente em PCK solto passaram por aplicação e reextração. A matriz registra a condição e a referência da skill encaminha a pesquisa para essa evidência.
- Uma avaliação independente no PowerShell verificou análise sem alteração em um caminho com caracteres japoneses, chineses e coreanos. O RPG Maker MZ 1.8.1 foi confirmado em fixture e em simulação somente leitura. Nenhuma sessão visual foi certificada por este trabalho.
- As métricas por recurso informam entradas extraídas, traduções aprovadas para escrita e entradas dispensadas pela classificação. A verificação em disco permanece agregada quando o verificador não expõe evidências por linha.
- O glossário específico do jogo prevalece sobre o projeto e a memória para correspondências exatas. O teste de retomada confirmou que a opção permanece no checkpoint e que o resultado passa na validação e no verificador de arquivos.

## Limites remanescentes

- O journal central ainda exige plano de arquivos dos adaptadores que optam pela transação. A trava do GameService não protege ferramentas externas ou chamadas de baixo nível que invoquem um adaptador diretamente.
- O modo estrito trata pendências e integridade. As garantias de backup e restauração variam por adaptador. O fluxo validado aqui inclui PCK v4 com dicionário JSON e recuperação da fixture MZ.
- O sinalizador de runtime na CLI registra a exigência. A verificação visual ainda requer observação adicional. OCR, inventário interno de todo pacote e integração por engine exigem testes próprios.
- A correção do sinalizador de runtime foi feita no pipeline. A agregação de evidências históricas e os consumidores diretos do modelo de certificado exigem auditoria separada.
- A interface antiga para injetar um mapa preparado foi recusada pelo GameService. O laboratório manual que utilizava esse atalho precisa ser migrado para um importador validado para voltar a exercitar esse cenário.

## Arquivos da entrega

- Novos pontos de entrada e suporte: opentranslator.cmd, src/cli/main.js, src/cli/inspection.js e src/core/gameMutationLock.js.
- Nova skill em .agents/skills/traduzir-jogo, com metadados, quatro referências e o registrador de compatibilidade.
- Novo catálogo config/automationCompatibilityEvidence.json e guia OPENTRANSLATOR_CLI.md. A matriz de engines e as regras do Git foram atualizadas.
- Fluxo alterado em src/core/engineDetector.js, strategyPlanner.js, gameService.js, jobSystem.js, translationPipeline.js, coverageGuarantor.js, shutdownCoordinator.js e applyTransaction.js, além de src/services/rpcHandlers.js.
- Integrações alteradas em src/engines/godot/embeddedPck.js, src/engines/godot/godot_bridge.py, src/translation/localTranslation.js e resources/local_translation_worker.py.
- O empacotamento e o lint reconhecem o launcher da CLI. O runner registra automationCli.test.js. As fixtures de Godot, transação, pacote portátil, execução, recuperação e jobs foram atualizadas.
