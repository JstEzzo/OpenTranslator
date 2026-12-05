# 20 — awesome-security-audit

Status: **PARCIAL**. Revisão branca do checkout local, correções confirmadas e regressão executadas; não é certificação da aplicação inteira ou de todos os binários.

| ID | Problema | Severidade | Confiança | Local | Estado |
|---|---|---|---|---|---|
| SEC20-01 | Índice RPA executa callable Python ao desserializar | Alta | Alta | unpack_renpy_all.py; dois rpatool.py | Corrigido nos três leitores examinados |
| SEC20-02 | Entrada RPA escreve fora do diretório selecionado | Alta | Alta | unpack_renpy_all.py; extração CLI rpatool | Corrigido nos caminhos examinados |
| SEC20-03 | Extração apaga diretórios originais pelo nome | Alta | Alta | unpack_renpy_all.py | Corrigido |

## Fonte, instalação e autorização

Original, checklists e verification lidos em https://github.com/khasky/awesome-agent-skills/tree/58ea4e8915de64907d04cc909a1b8c6e5cf0fcb7/skills/awesome-security-audit. Instalação individual pelo helper oficial, `--repo khasky/awesome-agent-skills --ref 58ea4e8915de64907d04cc909a1b8c6e5cf0fcb7 --path skills/awesome-security-audit --dest .agents/skills`; reconhecimento project/Codex em `20/recognition.json`.

A skill é somente leitura por padrão. O usuário autorizou explicitamente testes controlados e correção de erros reproduzidos nesta sequência. Por isso, após a análise e reprodução, foi executada uma fase corretiva separada, descrita abaixo. Não houve ataque a serviço existente, instalação de scanner, acesso a segredos ou uso de jogos reais. Semgrep/Gitleaks não estavam disponíveis pelo inventário de comandos; não se apresenta resultado SAST inexistente.

## Mapa de superfície e fronteiras

| Fronteira | Entrada / identidade | Operação de destino | Modelos relevantes |
|---|---|---|---|
| Browser → HTTP local | Host, Origin, header de sessão, JSON RPC | handlers e serviços | Página remota, página de outra origem local, requisição nativa |
| Jogo → hook local | HTTP translate/batch/cheat_poll e WebSocket | Provedor, fila de comandos, estado do jogo | Cliente local nativo, jogo/plugin adulterado, esgotamento de recursos |
| Pasta selecionada → extração | Pacotes, índices, scripts e nomes de arquivos | Python/parser, leitura e escrita | Fornecedor de pacote malicioso; usuário apenas seleciona/traduz, sem abrir exe |
| Core → restauração/processos | Identidade de sessão, caminhos e PID | BackupManager e processos possuídos | Sessão errada, metadados adulterados, processo reutilizado |
| Texto → provedor → aplicação | Texto do jogo e resposta externa | Cache, QA, writers e UI | Provedor malformado, conteúdo não confiável, dados enviados a terceiros |
| Repositório → build | actions, lock e scripts | Instalador e artefato portátil | Dependência/action comprometida, contribuição não confiável |

Leitura: httpServer, sessionGuard, staticAssetPolicy, partes de rpcHandlers/cheatServer, providerHttp, backupManager, adaptadores e fluxo Ren'Py; buscas de variantes em src/tools/resources. Controles de autenticação/Host/Origin foram rastreados antes de classificar os endpoints. Não existe conta ou tenant de servidor neste produto desktop; não foi inventado requisito de MFA ou login público.

## SEC20-01 — desserialização executável, CWE-502

- **Precondições:** autor entrega arquivo RPA adulterado; usuário manda extrair/traduzir esse arquivo com o programa sob sua própria conta. Não se alegou exploração anônima pela internet ou ganho de administrador.
- **Fluxo:** `renpyExtractor.extract` sem .rpy chama unpacker; adapter/unpackAndDecompile e handlers Ren'Py também invocam o script. `rpcHandlers.extractRpa` chama um dos rpatool; mediaExtractor importa o leitor. Bytes comprimidos do índice → pickle.loads sem restrição → callable escolhido no payload.
- **Prova:** teste sintético com reducer cujo único efeito é criar um marcador no diretório temporário. Antes, os dois `_unpickle` e o índice de RPA real criaram o marcador. O teste falhou antes da correção. Não se leu dado privado nem se executou comando do sistema.
- **Correção:** novo `resources/renpy/safe_archive.py`: Unpickler recusa importação de tipos globais; única adaptação é um encoder Latin1 restrito necessário aos bytes do protocolo 2. Rejeita referências persistentes e opcodes de extensão que poderiam usar cache global. Exige dicionário de índice. Os três leitores compartilham a implementação, inclusive os branches antigos das duas cópias de rpatool.
- **Adversarial/revisão:** não havia RestrictedUnpickler ou verificação anterior nesse caminho; fallback de pickle5 não mitigava o problema. Busca final não encontra pickle.loads nos três leitores alterados; controle positivo encontra load_archive_index. Testes de índice legítimo com prefixo bytes/nome japonês passaram nos protocolos **2, 3, 4 e 5**. Isso não prova compatibilidade com todos os formatos Ren'Py.

## SEC20-02 — saída de arquivo controlada pelo índice, CWE-22

- **Precondições:** pacote entregue com nome como `../escaped.txt` no índice e usuário extrai para uma pasta gravável. O lstrip de barras existente não remove travessia.
- **Fluxo:** filename do índice → join(output_dir, filename) → open(..., wb). No unpacker foi reproduzida escrita no diretório pai usando somente arquivo temporário próprio.
- **Correção:** nome portátil validado antes de usar o índice (caminhos absolutos, drive/UNC, `..`, NUL e `:` recusados); saída é realpath e commonpath sob o diretório escolhido. CLI de ambos os rpatool também aplica a resolução antes de criar/escrever arquivo, abrangendo nomes mapeados.
- **Prova:** RPA válido com entrada de travessia falhava antes, passa depois; variantes Windows/POSIX cobertas em ambos os leitores. Nenhum arquivo pessoal foi sobrescrito. Corrida de troca de symlink e aliases reservados de Windows não foram exercitados: ainda requerem testes próprios; não se declara contenção infalível.

## SEC20-03 — exclusão de dados durante extração, CWE-459 / integridade

- **Precondições:** pasta de jogo contém common, renpy ou nested/renpy e extração usa o mesmo diretório de entrada/saída — isso era feito pelos chamadores lidos.
- **Fluxo:** output_dir recebido da extração → shutil.rmtree de diretórios escolhidos apenas pelo nome, inclusive recursivamente. Nenhum manifesto comprovava que os diretórios haviam sido criados pela operação atual.
- **Prova:** fixture com três arquivos existentes; teste confirmou exclusão antes da mudança. Depois exige presença e igualdade dos bytes de todos os arquivos.
- **Correção:** removida essa limpeza destrutiva e a função sem outros consumidores; não substituída por exclusão alternativa. Isso não resolve toda a mutação in-place do unpacker: geração de .txt/limpeza de comentários e sobrescrita de conteúdo ainda precisam migrar para staging com backup verificável.

## Worklist de candidatos e vereditos

| Candidato | Veredito | Evidência / pergunta aberta |
|---|---|---|
| SQL concatenado na memória/cache | TRACED-SAFE no conjunto lido | Valores passam por parâmetros SQL; db.exec cria schema estático |
| Chamadas RegExp.exec vistas pela busca | TRACED-SAFE | São parsers regex, não execução de comando |
| launchGame / explorer / injetor em rpcHandlers | TRACED-SAFE quanto a concatenação shell nos pontos lidos | spawn com array, shell:false; execução de exe escolhido é função do produto, não prova por si só de injeção |
| RPC sem sessão | TRACED-SAFE no transporte | guardRequest exige token e Host/Origin antes de invocar handler; não substitui análise de cada handler |
| Static assets como espelho de disco | TRACED-SAFE no contrato lido | Allowlist de recursos externos e tipos de UI; teste de contenção permanece no gate |
| RPA pickle / path | CONFIRMED | SEC20-01/02; variantes corrigidas nos três leitores |
| Limpeza por nome | CONFIRMED | SEC20-03 e bytes antes/depois |
| Save tool TolerantUnpickler | NEEDS-POC | find_class delega ao pickle padrão; sem consumidor src/tools encontrado. Validar CLI com save sintético e compatibilidade antes de modificar classes de saves |
| Descompiladores unrpyc / marshal | NEEDS-POC | Não confundir deserialização de AST com execução; classes e limites internos das versões vendorizadas não auditados integralmente |
| Hook e fila global | NEEDS-POC | Um activeCheatSocket/fila global, clientes locais permitidos; falta provar mistura de sessões/ACK com dois jogos. Não classificado como bypass remoto |
| Restauração por identidade | NEEDS-POC | Sete adaptadores omitem options na chamada legada; reproduzir sessão errada contra manager antes de alteração |
| Expansão zlib/arquivos grandes | NEEDS-POC | Sem limite explícito de descompressão no leitor; não foi gerado arquivo-bomba ou executado OOM |
| Texto para provedor/UI | NEEDS-POC para cobertura integral | QA/escaping e gateway rastreados parcialmente; não foi feita revisão de cada sink/endpoint de cada provedor |
| Actions mutáveis/checkout credentials | Hardening / etapa 42 | Tags v4 e checkout padrão lidos; sem trigger privilegiado identificado nos dois workflows examinados, não se alegou roubo de token ocorrido |

## Resultados e limitações

Comandos: `python tests/security/renpyArchiveSafety.test.py` e wrapper Node registrado em tests/index.js. Primeira reprodução: quatro testes, quatro falhas (dois subcasos de RCE, travessia e índice real; controle de índices legítimos passa). Depois da correção RPA, teste adicional de preservação falhou e motivou remoção da limpeza. Resultado final: **seis métodos de teste aprovados**, além dos subcasos de protocolos e caminhos; wrapper `pass=6 fail=0`.

`npm run verify` após as alterações: **exit 0, 975 pass / 0 fail, 78 suítes**. Logs/exit codes em `.audit/skill-audits/20/`. A regra do empacotador inclui o novo safe_archive.py como componente de runtime; o pacote completo ainda será validado na etapa 44. Não houve alteração de executáveis.

Dependências: resultados reais das etapas 18/19 continuam válidos no escopo e data registrados, sem dizer que o scanner detecta tudo. Criptografia de sessão analisada: randomBytes e timingSafeEqual; não auditadas todas as integrações criptográficas/binárias. Não foi feito scanner de segredos histórico, validação de credenciais, leitura de configurações privadas, pentest de aplicação em uso, análise de todos os 420+ JS nem revisão integral de C#/DLLs. As dez categorias orientaram o recorte, mas essas áreas ficam **NÃO AVALIADAS** para uma conclusão global.

Resumo: três classes de defeito confirmadas e corrigidas nos caminhos citados; demais candidatos acima explicitamente pendentes ou rastreados. Não declarar projeto inteiro seguro nem tradução/compatibilidade de jogos validada por estes testes sintéticos.
