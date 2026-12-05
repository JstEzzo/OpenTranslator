# 18 — awesome-dependency-audit

Verdict: **FIX** no grafo examinado. Status: **PARCIAL**; análise npm efetiva, inventário Python/extensões, sem certificação de todos os binários e licenças.

## Origem e instalação

https://github.com/khasky/awesome-agent-skills/tree/58ea4e8915de64907d04cc909a1b8c6e5cf0fcb7/skills/awesome-dependency-audit. Original lido antes da instalação individual pelo helper oficial, com `--repo khasky/awesome-agent-skills --ref 58ea4e8915de64907d04cc909a1b8c6e5cf0fcb7 --path skills/awesome-dependency-audit --dest .agents/skills`. Reconhecimento project/Codex salvo em `18/recognition.json`.

A skill distingue leitura passiva de scanner ativo. O pedido explícito vigente já autoriza consultar registros e vulnerabilidades na etapa 18; foram executadas apenas consultas, sem instalar pacote de aplicação, executar tarball ou enviar jogos/dados privados. Nenhuma atualização foi feita nesta etapa; implementação pertence à 19. Não houve delegação ou execução simultânea de outra skill.

## Escopo e comandos executados

- Node: package.json, package-lock.json v3, 121 entradas instaladas, três dependências diretas (`better-sqlite3 12.11.1`, `exceljs 4.4.0`, `ws 8.21.1`). `npm ls --all --json`: exit 0, sem divergência de versões na comparação própria.
- `npm 12.0.2`, `npm audit --omit=dev --json`: exit **1**, relatório válido com dois registros moderados relacionados ao mesmo aviso, não dois defeitos independentes. `npm audit signatures --json`: exit 0, invalid/missing vazios; não informa contagem suficiente para certificar todos os artefatos.
- `npm outdated --json`: exit 1 com atualizações disponíveis; consultas `npm view <pacote@versão> version repository license time dist --json` para cada dependência direta. Uma tentativa inicial com vários argumentos produziu arquivo vazio e foi substituída pelas três consultas individuais válidas; não usada como evidência.
- Python: 15 METADATA embarcados em resources/third-party inventariados com nome/versão/requisitos/licença em `18/inventory.json`. Requirements dos dois unrpyc contêm `corrupy>=0.1.1`; requirements do deploy terceirizado está vazio. Não há lock Python unificado com hashes.
- .NET: `resources/unity/xunity_plugin/UltraBatchEndpoint.csproj` net46 referencia DLLs locais por HintPath, sem PackageReference/NuGet versionado nesse projeto. Launcher não declara grafo NuGet próprio.
- Extensões: 22 SKILL.md locais inventariados por hash, comparáveis ao ledger das instalações. Único script encontrado nesses diretórios: `systematic-debugging/find-polluter.sh`, lido sem execução; sua invocação genérica de `npm test <arquivo>` não seleciona suíte neste runner e não deve ser tomada como prova de bisseção. Não instala serviço nem busca credenciais. Revisão semântica integral de cada referência das 22 skills não realizada.

## Achados e confirmação

1. **A — Média:** dez entradas do package-lock não contêm resolved/integrity: balanced-match, concat-map, fs.realpath, glob, graceful-fs, inflight, inherits, once, path-is-absolute, wrappy. Inventário inclui controle positivo de integrity nas outras entradas, não é busca vazia. Exemplo: glob 7.2.3, package-lock linha 507. Versões instaladas coincidem, mas falta vincular os bytes ao registro. Confirmar metadados oficiais da mesma versão e repor somente esses campos, sem resolver versões novas indiscriminadamente.
2. **D — Baixa para o caminho lido, confiança alta:** `exceljs 4.4.0 -> uuid 8.3.2`, [GHSA-w5hq-g745-h8pq](https://github.com/advisories/GHSA-w5hq-g745-h8pq). O aviso trata de v3/v5/v6 com buffer fornecido. Busca em src/tools e lib do ExcelJS identificou `cf-rule-ext-xform.js:1,43,77`, que chama **v4 sem argumentos**; não foi encontrado caminho para as funções afetadas nessas fontes. Não é evidência de RCE alcançável. O scanner sugere downgrade major do ExcelJS, que não foi aplicado. Distribuição ainda contém versão abrangida pelo aviso; eventual override exige teste de compatibilidade e política explícita.
3. **E — Média, pendente:** buffers 0.1.1 não tem licença no manifesto instalado, arquivo LICENSE ou declaração no README lido. É transitivo, não há conclusão jurídica de permissão de redistribuição. Verificar origem/licença primária antes de substituir ou distribuir sem atribuição.
4. **A/C — Média:** bibliotecas Python embarcadas não têm um lock reproduzível com hashes do conjunto inteiro; DLLs locais também carecem de cadeia verificável no csproj. Inventário não equivale a auditoria CVE Python/binária.
5. **E — Média:** `third-party/licenses/THIRD_PARTY_LICENSES.md` anuncia Node 20.18.3 e caminhos Tool antigos, enquanto o build exige Node 24. Há rótulos vagos como “MIT / Freeware”. Não usar esse documento como autorização conclusiva de redistribuição; conciliar com o manifesto real de pacote e licenças originais.
6. **C — Informação / exceção necessária:** better-sqlite3 executa `prebuild-install || node-gyp rebuild --release`; script e origem WiseLibs foram lidos, assim como download.sh que busca sqlite.org. package.json contém allowScripts para 12.11.1. Nenhum script foi executado pela auditoria. Atualização major requer validar ABI/build Windows e essa allowlist.

## Trilhas e limites

A: lock/CI/config examinados; workflows usam npm ci. Não foi lida configuração npm pessoal, para preservar credenciais; aviso do npm informa configuração allow-scripts ignorada em favor do manifesto, não foi exposta sua origem/conteúdo.

B: nomes das três dependências diretas confrontados com metadados e repositórios oficiais. Histórico/autenticidade de todos os 118 transitivos e comparação byte a byte tarball/tag não avaliados; ausência de sinal não prova ausência de código malicioso.

C: inventário de versões/scripts/extensões e consulta de assinaturas realizados; atestação de todos os binários e ferramentas nativas não avaliada. Não foi detectado compromisso confirmado que justificasse declarar incidente ou rotacionar credenciais.

D: scanner npm realmente executado e caminho do aviso rastreado. pip-audit/OSV de todos os arquivos embarcados não executados; nenhum “zero vulnerabilidade global”.

E: licenças do lock quantificadas (91 MIT, 16 ISC, demais no JSON; uma desconhecida). Licenças diretas/Acorn e guia existente lidos; análise completa de obrigações de DLLs, FMOD e ferramentas terceiras permanece aberta.

Sem correção de produção ou teste de regressão novo nesta etapa somente leitura. Último gate válido antes dela: etapa 17, 969/0/77. Evidências: `.audit/skill-audits/18/{inventory,npm-audit,npm-tree,signatures,outdated,metadata-*}.json`, logs e exit codes. Próxima etapa: atualização isolada, com testes antes/depois e inspeção do pacote.
