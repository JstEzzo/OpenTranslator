# 21 — security-best-practices

Status: **PARCIAL**. Melhoria de política de segurança HTTP implementada e testada; revisão integral da interface em navegador e de todos os componentes Python ainda pendente.

## Origem e aplicabilidade

Fonte oficial: https://github.com/openai/skills/tree/49f948faa9258a0c61caceaf225e179651397431/skills/.curated/security-best-practices. HEAD foi resolvido antes da instalação; original relido na referência fixada. Helper oficial: `install-skill-from-github.py --repo openai/skills --ref 49f948faa9258a0c61caceaf225e179651397431 --path skills/.curated/security-best-practices --dest .agents/skills`. Reconhecimento project/Codex em `21/recognition.json`.

Tecnologias confirmadas: frontend JavaScript vanilla, servidor Node HTTP nativo, utilitários Python CLI, launcher/plugin C#. Lido integralmente `references/javascript-general-web-frontend-security.md`; não foram fingidos Express/React/jQuery/Flask/FastAPI/Django, ausentes nos componentes próprios analisados. A skill não oferece referência geral de Python CLI/Node HTTP e não cobre C#; C# é NÃO APLICÁVEL para suas regras específicas, sem afirmar que foi auditado por ela. Princípios gerais de desserialização, processos e arquivos foram confrontados com o resultado da etapa 20.

O pedido vigente já autoriza corrigir falhas reproduzidas. Não foi criada uma nova espera por aprovação antes do ajuste; não foram desativados controles existentes ou instalados frameworks.

## Achado e correção

**SBP21-01 — JS-CSP-001 / JS-CSP-002, defesa em profundidade, severidade média.** `src/services/httpServer.js:111` e entrega estática, `ui/index.html`: a aplicação renderiza textos/logs de jogos e provedores, mas não emitia CSP nem proteção contra framing. Isso não prova sozinho exploração XSS; os escapers atuais continuam necessários.

Reprodução em servidor real isolado, porta efêmera: GET `/` e `/index.html` confirmaram ausência dos headers. Novo teste falhou em duas verificações e passou nos dois controles de funcionamento antes da correção.

Mudança mínima no início do handler HTTP:

```text
Content-Security-Policy: script-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'
X-Frame-Options: DENY
```

Sem unsafe-inline ou unsafe-eval para scripts. A política não restringe os estilos inline existentes nem muda os hooks locais. Não foram adicionados HSTS, TLS obrigatório ou cookies Secure que quebrariam o produto loopback. Não se ativou Trusted Types indiscriminadamente sobre as muitas montagens atuais de DOM.

Busca em ui e leitura de index/app: scripts de entrada locais, sem blocos inline/event handlers de atributo identificados no código examinado; estilos são folhas locais e propriedades/atributos inline. Navegação de reabertura usa o pathname atual. Links da matriz de compatibilidade filtram https, escapam atributo e usam noopener/noreferrer. Guard de HTML lido; a presença de um sanitizador não demonstra correção de todos os sinks.

## Testes e evidência

- Novo `tests/security/frontendPolicy.test.js`, registrado no runner. Antes **2 pass / 2 fail**; depois **4 pass / 0 fail**, exit 0. Exige CSP no HTML real, ausência de exceções inline/eval, framing/base/object bloqueados, entrypoint sem scripts inline/remotos e respostas normais de health/app.js.
- Teste de cabeçalho é evidência HTTP, **não teste de execução em navegador**. Comportamento de todos os botões e controles sob CSP precisa ser observado nas etapas 30–33; não se declara UI visualmente validada.
- Seis métodos da regressão RPA também executados diretamente com `resources/renpy/python/python.exe`: **Python 3.12.7**, exit 0, `Ran 6 tests / OK`. O Python embarcado real difere da versão anunciada no guia antigo de licenças; registrar essa divergência no trabalho documental/distribuição.
- `npm run verify`: **exit 0, 979 pass / 0 fail, 79 suítes**, em `21/verify.log`/`.exit`. Gate anterior: 975/0, 78 suítes.

## Escopo examinado e lacunas

Arquivos: ui/index.html, partes de ui/app.js, ui/xssGuard.js, src/services/httpServer.js, src/utils/pythonResolver.js, leitores RPA e testes da etapa 20. Token de sessão fica em closure JS, sem persistência localStorage no bootstrap lido; não foi extraído ou gravado token real. A helper makeEl permite atributos amplos, mas a busca encontrou apenas a definição, sem consumidor atual: não classificada como XSS explorável.

Continuam pendentes: prova visual da política em Chromium, revisão source→sink de todas as montagens de DOM, limites de descompressão e processamento de arquivos Python, save tool/decompiladores, revisão nativa C# e migração da extração Ren'Py para staging sem mutação de originais. Nenhuma alteração de jogo, save, executável, dependência ou configuração privada nesta etapa.
