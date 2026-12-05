# 14 — coverage-analysis

Status: **PARCIAL**. Cobertura JS e Python medida em recortes explícitos, testes adicionais e gate local verificados; cobertura integral/ratchet/CI permanecem pendentes.

## Fonte e instalação

Fonte: https://github.com/petrkindlmann/qa-skills/tree/5087a3461d49da76b1e794d9b0bfbd23f38dc75b/skills/coverage-analysis. Commit `5087a3461d49da76b1e794d9b0bfbd23f38dc75b`, versão 2.0, original lido e tool-config consultado. Instalação oficial individual com `--path skills/coverage-analysis --dest .agents/skills`; reconhecimento project/Codex em `.audit/skill-audits/14/recognition.json`. SHA256 `c3e1e60a893968bb49e4f0e66b9499d45827c7af1d3ebc32c9da4aeede2d9f7d`.

## Instrumentação utilizada

Node v24.18.0 confirmou os flags em `node --help`. Foi usado o suporte nativo `--test --experimental-test-coverage --test-concurrency=1`, com o bootstrap isolado e include `src/core/**`. Não foi instalado outro framework ou c8 só para produzir números. O runner principal do projeto foi preservado; o runner nativo aqui é uma ferramenta de instrumentação dos scripts existentes.

Primeira seleção: nove scripts de teste — placeholders, tipos, Unicode, política parcial, idioma, jobs, evidência de recuperação, backup e memória. Segunda seleção: os mesmos mais QA. Os caminhos exatos constam nos logs e abaixo. A contagem do runner nativo é de arquivos de teste, não das assertivas internas de cada script.

Comando-base:

```powershell
node --require ./tests/stateBootstrap.js --test --test-concurrency=1 --experimental-test-coverage '--test-coverage-include=src/core/**' tests/unit/placeholderMultiplicity.test.js tests/unit/placeholderInputTypes.test.js tests/unit/unspacedUnicodeText.test.js tests/unit/partialApplicationPolicy.test.js tests/unit/targetLanguageContract.test.js tests/unit/backgroundJobLifecycle.test.js tests/unit/recoveryEvidence.test.js tests/unit/backupSessionIntegrity.test.js tests/unit/translationMemoryLanguages.test.js
```

## JavaScript — medições reais

| Módulo | Linhas % antes | Branches % antes | Funções % antes | Depois |
|---|---:|---:|---:|---|
| placeholderIntegrityValidator | 100,00 | 100,00 | 100,00 | mantido |
| displayTextClassifier | 89,47 | 56,67 | 85,71 | sem alteração de fonte nesta etapa |
| backupManager | 66,54 | 58,54 | 73,68 | não é cobertura de todos os testes do projeto |
| gameService | 40,10 | 31,03 | 42,11 | VM de alguns testes não atribui execução ao arquivo original |
| jobSystem | 68,64 | 62,07 | 64,71 | primeiro baseline deste recorte |
| translationPipeline | 61,18 | 48,78 | 38,46 | primeiro baseline deste recorte |
| qaEngine | 54,37 | 19,05 | 40,00 | **98,75 / 79,69 / 100,00** após testes adicionais |
| Agregado dos core carregados | 45,15 | 49,37 | 37,66 | **45,74 / 52,78 / 38,40** |

Esses agregados **não são porcentagens do projeto inteiro**. Arquivos não carregados não entram no denominador do recorte. V8 pode apresentar 100% de branches entre funções observadas mesmo quando funções inteiras não foram chamadas; a coluna de funções e linhas impede interpretar isso como cobertura completa.

Lacunas prioritárias: branches de QA de erro/aviso, caminhos reais de recuperação no serviço, journaling/rollback da aplicação e recursos de workers. As primeiras foram tratadas: `tests/unit/qaDecisionBranches.test.js`, 17 casos, sem rede/banco. Dois mutantes isolados que forçam sempre pass ou sempre fail foram mortos, exit 1; módulo normal **17/0**, exit 0. Não foi calculada uma pontuação Stryker global com apenas dois mutantes.

## Gate local comprovado

Adicionados `tools/test_coverage.js` e `npm run test:coverage:validators`. O escopo é somente placeholderIntegrityValidator, com floors medidos de 100% de linhas, branches e funções, usando os dois testes reais desse módulo.

- Omitir o teste de tipos: **96,43% linhas / 85,71% branches**, exit 1 pelo threshold. Não basta o teste funcional passar para o gate ficar verde.
- Com ambos os testes: **100/100/100**, exit 0.
- Não se impôs um floor global arbitrário ao projeto. CI e ratchet persistente ficam para etapa 42; não foi publicado comentário em PR.

## Python — linhas medidas, não branches

`python -m coverage --version` confirmou que coverage.py não está instalado. Usou-se `python -m trace --count --summary --file ... --coverdir ...` nos testes existentes de Ruby, Godot e Unity; depois `--report --missing --summary` para incluir linhas executáveis não atingidas no denominador.

| Fonte Python | Linhas executáveis | Linhas cobertas % |
|---|---:|---:|
| resources/rpgmaker/ruby_marshal_codec.py | 224 | 62,5 |
| resources/unity/native_localization_worker.py | 66 | 18,2 |
| src/engines/godot/godot_binary_scene.py | 180 | 65,0 |
| src/engines/godot/godot_bridge.py | 462 | 67,7 |
| src/engines/rpgmaker/rgss3a_bridge.py | 169 | 82,8 |
| src/engines/unity/unity_i2.py | 161 | 40,4 |
| src/engines/unity/unity_text_asset.py | 113 | 51,3 |
| src/engines/unity/unity_utage.py | 78 | 59,0 |

Os três comandos terminaram exit 0. Ruby: 7/0; Godot: 16/0; Unity: resultado funcional no log. O teste de Unity simula a importação de UnityPy para testar formatos; não comprova escrita em assets Unity reais.

Os primeiros resumos sem `--missing` mostravam 100% por contarem somente linhas observadas: **não foram usados como resultado final**. A ausência inicial do arquivo acumulador gerou aviso esperado, registrado. `trace` mede linhas; branches/funções Python não foram medidos.

## Alterações, evidências e pendências

Mudanças: teste QA registrado, comando de cobertura e script de gate. Nenhum código funcional do produto foi alterado nesta etapa. Logs: `.audit/skill-audits/14/coverage-js.log`, `coverage-js-after.log`, `qa-green.log`, `qa-mutant-*.log`, `threshold-red.log`, `threshold-green.log`, `python-*.log` e relatórios `.cover`/dados V8 privados.

Não se mediram todas as suítes/arquivos nem se publicaram resultados em serviço externo. Gaps de workers com cobertura baixa exigem fixtures por formato e validação real, não testes que só executem linhas. CI automático, ratchet versionado, relatório HTML/JSON de todo o repositório e análise de diff por PR ainda não foram implementados. Portanto a skill não recebe conclusão integral.
