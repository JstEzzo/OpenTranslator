# Continuação da auditoria do OpenTranslator

> **Registro histórico.** A tradução offline (Marian) citada aqui foi removida em 2026-12-05; esses testes não podem ser repetidos com a versão atual.

## Encerramento de processos

No Windows deste ambiente, `taskkill` retornou código 1 e “Acesso negado” contra um filho Node criado no próprio teste, com e sem `/T`. O handle que o criador já possuía continuava válido. Além da falha do utilitário, havia uma janela de reuso entre a verificação do PID e o encerramento pelo comando posterior. O caminho antigo também incluía descendentes que não tinham sido verificados individualmente.

O helper PowerShell abre um handle Win32 com direitos limitados de consulta, encerramento e espera. O executável e o horário de criação são comparados no mesmo handle usado por `TerminateProcess`. O resultado só é confirmado após a sinalização desse handle. Divergência impede o encerramento. Um erro de execução permanece no relatório e no registro, com detalhes. A suíte usa processos reais para confirmar sessões distintas, processo externo vivo, PID reidratado, identidade divergente no segundo teste e erro do backend.

## Reprodução e correção das engines

Execute `node tests/unit/compatibilityRepair.test.js`. Há modos individuais `rpg`, `godot` e `gdevelop`. O teste foi executado antes das respectivas alterações e falhou na extração ou escolha de idioma. As fixtures finais exercitam detecção, aplicação, leitura independente do arquivo, reextração e restauração byte a byte.

| Engine | Falha | Correção | Fixtures |
| --- | --- | --- | --- |
| RPG Maker | Comando 325 omitido da extração | Traduz o argumento de perfil e preserva ID do ator | Mapa MV 1.6.2 e evento comum MZ 1.8.1 |
| Godot | JP, etiquetas regionais e catálogo único precisavam de escolha consistente | Prioriza localidade exata, permite correspondência regional inequívoca e deixa ambiguidades para seleção explícita | PCK v3 de 4.6.1 e PCK v4 de 4.7.0, com casos adicionais dos quatro prefixos |
| GDevelop | Texto de objetos legados em `string` ausente | Lê a representação legada sem sobrepor `content.text` moderno | Objeto global de projeto e objeto de cena no export |

Os três perfis foram registrados pelo script da skill depois do teste. Uma segunda sessão de Codex com contexto independente encontrou o perfil Godot no repositório e criou sua própria fixture PCK v4 com `pt_BR`, `pt_PT` e `en`. Aplicou a tradução preservando `{0}` e os catálogos vizinhos. Origem `pt` ficou ambígua e `pt-BR` selecionou somente `pt_BR`. O SHA-256 restaurado foi `aa75f1d2cf3331fd03ca924505d59ee011e7886525ac0814e332340adfa813bb`.

## Escrita, recuperação e CLI

- GDevelop agora fornece ao pipeline os arquivos do plano estruturado. A CLI exercitou o caminho comum em testes, e uma aplicação GDevelop confirmou a transação central, a verificação de disco e a recuperação da sessão.
- O BackupManager verifica o plano antes de criar a sessão, rejeita links e junções em caminhos de backup e publica metadados por renomeação. A recuperação valida um temporário ao lado do destino antes de substituir o arquivo. Injeções de erro na cópia e na substituição comprovaram preservação do conteúdo em uso e retenção do backup. A atomicidade é por arquivo.
- Outros adaptadores ainda usam o backup específico ou o opt-in que depende de um plano fornecido. A inspeção encontrou Defold, GameMaker, Wolf, Unreal, Cocos e Electron entre os ramos legados a revisar. A verificação pós-aplicação não elimina o risco de um escritor que ignora um erro de backup.
- Todos os dez comandos foram exercitados em testes ou na avaliação independente. A suíte de automação testa JSON, códigos de saída, caminhos Unicode, glossário, retomada, SHA-256, junções, arquivos faltantes e recuperação. O teste de cancelamento injeta o evento SIGINT na fronteira do Node e comprova código 130, estado retomável e origem intacta.
- Para as 455 dispensas, consulte [o relatório de exclusões](OPENTRANSLATOR_COVERAGE_EXCLUSIONS.md). O relatório de jobs inclui motivos por entrada, sem copiar o texto original. A suíte cobre rótulos curtos exibíveis que antes eram dispensados.
- Para execução gráfica, siga a referência `runtime-verification.md` da skill. A fixture MZ recebeu três entradas verificadas em disco. O NW.js chegou a iniciar o processo após corrigir o caminho dos recursos de idioma da fixture, mas excedeu o prazo sem registrar o texto exibido. O Chromium headless terminou com erro. O teste Godot também ficou bloqueado pela ausência do executável conhecido. Texto visível, fontes e saves em partida permanecem sem validação. Nenhuma tradução dos jogos originais foi aplicada durante esta auditoria.

## Pacote portátil e verificação final

O perfil `cli` foi construído em uma pasta temporária nova com espaços e caracteres japoneses. O Node embarcado executou os dez comandos desde um diretório de trabalho diferente, com estado separado. O perfil preserva o empacotamento padrão e omite o conjunto Python opcional de terceiros. A tradução offline requer Python e modelos fornecidos separadamente. Os caminhos relativos são resolvidos a partir do arquivo de configuração.

A execução real encontrou uma sondagem lenta de Python e a incapacidade do SentencePiece de abrir seu arquivo por caminho Unicode no Windows. A sondagem ganhou limites de threads e prazo finito. O tokenizador usa os bytes de SentencePiece na rota Unicode e restaura o método original ao fim. O teste portátil aplicou uma tradução Marian de japonês para português, verificou o SHA-256 e restaurou o arquivo original. A tradução retornou código 3 pela cobertura global desconhecida. Os outros comandos retornaram código 0.

`npm run verify` terminou com **1.049 verificações aprovadas, 0 falhas e 83 suítes**. O lint e a auditoria de declarações de sucesso também passaram. `owned_process` rodou com processos reais e passou em 16 verificações. O validador oficial da skill retornou `Skill is valid!`.
