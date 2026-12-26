/**
 * coverageGuarantor.js — Camada Universal de Garantia de Cobertura e Segunda Passagem Automática
 *
 * Responsabilidades:
 * - Auditar a cobertura de tradução contra todos os textos extraídos de qualquer motor.
 * - Detectar textos potencialmente exibíveis que continuam sem tradução após o primeiro lote.
 * - Diferenciar contextualmente conteúdo exibível de identificadores técnicos e código-fonte.
 * - Executar a Segunda Passagem Automática de recuperação com fallback para Translation Memory,
 *   Common Translations, LocalDictionaryProvider e Provedores Secundários.
 * - Garantir que nenhuma string exibível seja descartada silenciosamente antes da injeção.
 * - Validar a integridade de variáveis ([var]) e tags ({tag}) nos textos recuperados.
 *
 * ---------------------------------------------------------------------------
 * FASE 4 / PASSO 28 — A COBERTURA AGORA É MEDIDA, NÃO DECLARADA
 *
 * O código anterior decidia "isto já está traduzido?" com UM regex:
 *
 *   const hasSource = /[\u3041-\u3096\u30a1-\u30fa\u4e00-\u9faf]/.test(clean)
 *
 * Ele só enxerga kana japonês e ideogramas CJK. Para hangul é sempre falso, e
 * o corpo fazia:
 *
 *   if (!hasSource) { translations.set(t.id, clean); initialCoveredCount++; }
 *
 * O texto de origem era copiado para o mapa de traduções e contado como
 * traduzido. Um jogo coreano reportava 100% de cobertura, `success: true` e
 * ZERO traduções — o mapa inteiro era coreano rotulado como português.
 *
 * Agora a decisão passa por `scriptDetector.isTranslated`, que conhece os
 * scripts que o projeto realmente suporta e exige que a tradução esteja no
 * idioma ALVO. E o relatório expõe o motivo de cada texto não coberto, para
 * que a cobertura possa ser auditada em vez de aceita.
 *
 * Localização Arquitetural:
 * src/core/quality/coverageGuarantor.js (Camada de Orquestração / QA de Cobertura)
 */

const QAEngine = require('./qaEngine');
const translationMemory = require('./translationMemory');
const { loadCommonTranslations, getCommonTranslation } = require('../../services/cache');
const CodeProtector = require('./codeProtector');
const {
  isTranslated, dominantScript, isIdentitySafe, looksLikeTargetLanguage, keepsWhenEchoed,
} = require('./scriptDetector');

// Audit 2026-12-15: interjections and sounds ("Hmm...", "Ha, ha, ha!",
// "Ugh!", "Mmm") read the same in Portuguese. Sent to the services they came
// back unchanged and waited for a second opinion (Summertime Saga: 3246 of
// 3651). Only sounds with no translation are listed; "wow", "ouch", "hey" or
// "oops" have one and still go to the services. Letters stretched or
// repeated are folded first: "Hmmmm" -> hm, "Hahaha" -> ha, "Aaah" -> ah.
const SOUNDS = new Set(['a', 'ah', 'aha', 'e', 'eh', 'o', 'oh', 'u', 'uh', 'um', 'uhm', 'hm', 'mh', 'm', 'mhm', 'hmph', 'n', 'ng', 'ngh',
  'hn', 'nh', 'ha', 'hah', 'he', 'heh', 'hi', 'ho', 'hu', 'ugh', 'agh', 'argh', 'gah', 'tsk', 'sh', 'pst', 'psst', 'z', 'zz', 'ahem', 'ehem']);
function foldSound(word) {
  let w = word.toLowerCase().replace(/(\p{L})\1+/gu, '$1');
  const repeated = /^(\p{L}{1,3}?)\1+$/u.exec(w);
  if (repeated) w = repeated[1];
  return w.replace(/(\p{L})\1+/gu, '$1');
}
function onlySounds(text) {
  const visible = String(text).replace(/\[[^\]]*\]|\{[^}]*\}|⟦[^⟧]*⟧/g, ' ');
  if (/\d/.test(visible) || /[^\x00-\u024f\s\u2018-\u201f\u2026]/u.test(visible)) return false;
  const words = visible.match(/\p{L}+/gu) || [];
  return words.length > 0 && words.every(word => SOUNDS.has(foldSound(word)));
}

const displayableTypes = new Set([
  'dialogue', 'screen_text', 'menu_choice', 'interface_string', 'attribute_string',
  'character_name', 'module_constant', 'string_catalog', 'variable_string'
]);

class CoverageGuarantor {
  constructor(options = {}) {
    this.options = options;
    this.commonTranslations = loadCommonTranslations();
    this.codeProtector = new CodeProtector({ engine: options.engine || 'generic' });
  }

  // `targetLang`, when given, also dismisses prose already written in it.
  exclusionReason(textObj, targetLang) {
    const clean = (textObj?.clean || textObj?.original || '').trim();
    if (!clean) return 'EMPTY';
    if (textObj.keepOriginal) return 'KEPT_BY_USER';
    let visible = clean;
    let removedToken = false;
    // Audit 2026-12-14: `clean` holds the protection markers (⟦OT_...⟧), not
    // the raw codes; a line made only of codes ("\n<Name>", the speech on the
    // next line) was counted as text to translate and sent to the services.
    for (const { raw, token } of textObj.tokens || []) {
      for (const piece of [token, raw]) {
        if (typeof piece !== 'string' || !piece || !visible.includes(piece)) continue;
        visible = visible.split(piece).join('');
        removedToken = true;
      }
    }

    const literal = visible.trim();
    const normalized = literal.normalize('NFKC');
    if (removedToken && (!literal || /^[\p{P}\p{S}\s]+$/u.test(literal))) return 'PROTECTED_TOKENS';
    if (/^[+-]?\p{Nd}+(?:[.,]\p{Nd}+)*$/u.test(normalized)) return 'NUMBER';
    if (/^[\p{P}\s]+$/u.test(literal)) return 'PUNCTUATION';
    if (/^[\p{P}\p{S}\s]+$/u.test(literal)) return 'SYMBOL';
    if (/^#([0-9a-fA-F]{3,8})$/.test(clean)) return 'COLOR_CODE';
    if (/^\S+\.(?:png|jpg|jpeg|webp|gif|bmp|ogg|wav|mp3|flac|mp4|webm|ttf|otf|rpy|rpyc|py|pyc|json)$/i.test(clean) ||
        /^(?:res:\/\/|user:\/\/|https?:\/\/|[a-z]:[\\/]|\.\.?[\\/])\S+$/i.test(clean) ||
        /^(?:assets?|audio|img|images|fonts|sprites|textures|scripts)[\\/]\S+$/i.test(clean)) return 'RESOURCE_PATH';
    if (/^\[[a-zA-Z0-9._!]+\]$/.test(clean) ||
        /\b(?:renpy\.|register_shader|gl_FragColor|def\s+[a-zA-Z_])\b/.test(clean)) return 'SCRIPT_EXPRESSION';

    if (onlySounds(literal)) return 'INTERJECTION';
    // Audit 2026-12-15: one token with no space that is plainly code, of any
    // text type: a snake_case or dotted name (kitchen_door, mod.attr_2,
    // __init__) or a version (1.2.3-beta.4). Sent to the services they came
    // back unchanged and waited for other services (Summertime Saga).
    if (!/\s/.test(literal) && literal.length >= 2 && !/[^\x00-\x7f]/.test(literal) &&
        (/^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*$/.test(literal) && /_|\.[A-Za-z_$]/.test(literal) && /[a-z]/.test(literal) ||
         /^v?\d+(?:\.\d+)+(?:[-+.][0-9A-Za-z]+)*$/i.test(literal) ||
         // letters and digits mixed, starting in lowercase: img2Bg, bg01night
         /^[a-z][A-Za-z]*\d[A-Za-z\d]*$/.test(literal) && /\d[A-Za-z]|[a-z]\d.*[A-Z]/.test(literal))) return 'TECHNICAL_TOKEN';
    if (targetLang && looksLikeTargetLanguage(literal, targetLang)) return 'ALREADY_TARGET_LANGUAGE';
    if (displayableTypes.has(textObj.type)) return null;
    if (/^(True|False|None|null|undefined)$/i.test(clean)) return 'LITERAL_CONSTANT';
    if (/^[a-z][a-z0-9]*(_[a-z0-9]+)+$/i.test(clean) ||
        (clean.length > 2 && /^[A-Za-z]+\d+([A-Za-z]\d*)*$/.test(clean)) ||
        (/^[a-z]+[A-Z][a-zA-Z]*\d*$/.test(clean) && clean.length > 8)) return 'TECHNICAL_IDENTIFIER';
    return null;
  }

  isDisplayableContent(textObj) {
    return this.exclusionReason(textObj) === null;
  }

  /**
   * Executa auditoria forense de cobertura e a Segunda Passagem Automática de recuperação.
   *
   * @param {Array<object>} texts Lista de textos extraídos
   * @param {Map<string, string>} translations Mapa de traduções acumuladas
   * @param {object} options Opções de execução ({ engine, gameId, sl, tl, provider })
   * @returns {Promise<object>} Relatório completo de auditoria e recuperação
   */
  async auditAndRecover(texts, translations, options = {}) {
    const sl = options.sl || 'auto';
    const tl = options.tl || 'pt';
    const engine = options.engine || 'renpy';
    const gameId = options.gameId || 'game';

    const uncovered = [];
    const uncoveredReasons = new Map();
    const nonDisplayableIds = new Set();
    const exclusions = { total: 0, byReason: {}, entries: [] };
    let initialCoveredCount = 0;

    // FASE 4 — a contagem de "coberto" passa a ser uma PERGUNTA ao detector,
    // não uma suposição sobre regex. `identicalToSourceCount` deixou de
    // significar "no cache" e passou a significar "a tradução é o original",
    // que é exatamente o caso que precisa de justificativa.
    let identityCount = 0;
    let identityJustified = 0;

    for (const t of texts) {
      const currentTr = translations.get(t.id);
      const verdict = isTranslated(t.clean || t.original, currentTr, {
        targetLang: tl,
      });

      if (verdict.covered) {
        initialCoveredCount++;
        if (currentTr && String(currentTr).trim()
            === String(t.clean || t.original).trim()) {
          identityCount++;
          if (isIdentitySafe(t.clean || t.original)) identityJustified++;
        }
      } else {
        // FASE 4 — NÃO copia mais o original para o mapa contando como
        // tradução. Um texto não traduzido permanece não traduzido, e a
        // segunda passagem é quem tenta recuperá-lo de verdade.
        const exclusion = this.exclusionReason(t, tl);
        if (!exclusion) {
          uncoveredReasons.set(t.id, verdict.reason);
          uncovered.push(t);
        } else {
          // Não exibível: sair da contagem de pendências, mas registrar que
          // foi avaliado. Antes ele virava "coberto" sem traduzir.
          initialCoveredCount++;
          nonDisplayableIds.add(t.id);
          exclusions.total++;
          exclusions.byReason[exclusion] = (exclusions.byReason[exclusion] || 0) + 1;
          exclusions.entries.push({ id: t.id, file: t.file, reason: exclusion });
        }
      }
    }

    if (global.log) {
      global.log('info', `[CoverageGuarantor] Auditoria Inicial: ${initialCoveredCount}/${texts.length} cobertos, incluindo ${exclusions.total} dispensados`
        + (identityCount > 0
          ? ` (${identityCount} com tradução idêntica ao original, ${identityJustified} justificáveis)`
          : '')
        + `. Detectados ${uncovered.length} textos exibíveis pendentes.`);
    }

    if (uncovered.length === 0 || options.auditOnly === true) {
      // FASE 4 — o 100% aqui era HARDCODED e não incluía
      // isCriticallyDeficient, o que fazia o consumidor ler `undefined`
      // como "não há deficiência". O percentual é agora calculado sobre o
      // universo real.
      //
      // O formato de retorno é o MESMO do caminho completo: um consumidor não
      // pode descobrir o caminho tomado por um campo que existe num ramo e
      // falta no outro. A primeira versão deste código devolvia
      // `uncoveredCount: undefined` aqui, e o teste C10 pegou.
      const coveragePercent = texts.length > 0
        ? Math.round((initialCoveredCount / texts.length) * 100)
        : 100;
      const remainingUncovered = Math.max(0, texts.length - initialCoveredCount);
      return {
        success: remainingUncovered === 0,
        isCriticallyDeficient: texts.length >= 4 && remainingUncovered > texts.length * 0.5,
        totalTexts: texts.length,
        initialCovered: initialCoveredCount,
        recoveredCount: 0,
        finalCovered: initialCoveredCount,
        coveragePercent,
        remainingUncovered,
        notDisplayableCount: nonDisplayableIds.size,
        nonDisplayableIds,
        exclusions,
        uncoveredSample: [...uncoveredReasons.entries()]
          .slice(0, 25)
          .map(([id, reason]) => ({
            id,
            reason,
            text: (texts.find((t) => t.id === id) || {}).clean,
            script: dominantScript(
              (texts.find((t) => t.id === id) || {}).clean || '',
            ),
          })),
        uncoveredCount: uncoveredReasons.size,
      uncoveredIds: [...uncoveredReasons.keys()],
      uncoveredReasons: Object.fromEntries(uncoveredReasons),
        identityCount,
        identityJustified,
        fallbackAttempted: false,
        fallbackSucceeded: false,
        fallbackSkippedNoNetwork: false,
        allowNetworkFallback: options.allowNetworkFallback !== false,
        mockTranslationsInjected: 0,
        mockTranslations: this.mockTranslations || null,
        measuredBy: 'scriptDetector.isTranslated',
      };
    }

    // SEGUNDA PASSAGEM AUTOMÁTICA DE RECUPERAÇÃO
    let recoveredCount = 0;
    const stillPending = [];

    for (const t of uncovered) {
      const clean = t.clean || t.original;
      let recovered = null;

      // 1. Consulta Translation Memory
      recovered = translationMemory.lookup(clean, { engine, gameId, langSource: sl, langTarget: tl });

      // 2. Consulta Common Translations
      if (!recovered) {
        recovered = getCommonTranslation(clean, sl, tl, this.commonTranslations) ||
                    getCommonTranslation(t.original, sl, tl, this.commonTranslations);
      }

      // FASE 4 — a aceitação da recuperação passa pelo mesmo detector.
      // A condição antiga aceitava a recuperação quando `!hasSource`, ou
      // seja, aceitaria o próprio texto de origem como "recuperação" sempre
      // que o regex não reconhecesse o idioma. Recuperar não é copiar.
      const verdict = isTranslated(clean, recovered, { targetLang: tl });
      if (recovered && typeof recovered === 'string' && recovered.trim().length > 0
          && verdict.covered) {
        // Valida e cura tokens/variáveis
        let finalText = recovered;
        if (t.tokens && t.tokens.length > 0) {
          const restored = this.codeProtector.restore(finalText, t.tokens);
          finalText = restored.restoredText;
        }
        translations.set(t.id, finalText);
        recoveredCount++;
        // FASE 4 — o motivo da primeira passagem ficaria obsoleto: o texto foi
        // recuperado. Registrar a origem da recuperação para que o relatório
        // seja auditável de ponta a ponta.
        uncoveredReasons.delete(t.id);
      } else {
        stillPending.push(t);
        uncoveredReasons.set(
          t.id,
          recovered ? `recuperação rejeitada: ${verdict.reason}` : 'sem memória ou dicionário comum',
        );
      }
    }

    // 3. Fallback Batch para o restante se houver textos ainda pendentes
    let fallbackAttempted = false;
    let fallbackSucceeded = false;
    let mockTranslationsInjected = 0;
    let fallbackSkippedNoNetwork = false;

    // FASE 4 — o fallback de rede é OPCIONAL e desligável.
    // Uma execução dry-run, uma análise de cobertura ou um teste não podem
    // disparar chamadas a provedores externos só para medir cobertura: o
    // resultado passa a depender da rede, e um teste fica instável. Com
    // `allowNetworkFallback: false` a pendência é declarada como pendência.
    const allowNetworkFallback = options.offline !== true && options.provider !== 'local_marian' &&
      options.allowNetworkFallback !== false &&
      (options.allowProviderFallback === true || options.provider === 'multi');
    const networkPending = stillPending.filter(text => !options.skipProviderIds?.has(text.id));

    if (stillPending.length > 0) {
      fallbackAttempted = true;
      if (options.provider === 'mock' || options.fallbackProvider === 'mock'
          || options.mockTranslations === true) {
        // FASE 4 — este caminho escrevia `"[PT] " + clean` no mapa de
        // traduções e contava como recuperado. Texto fabricado entrava no
        // jogo como tradução. Agora o mock é injetado em um mapa SEPARADO e
        // sinalizado, para que nenhum consumidor o confunda com tradução real.
        // O pipeline só recebe traduções reais.
        if (global.log) {
          global.log('warn',
            `[CoverageGuarantor] provider=mock solicitado: as tradções MOCK serão `
            + 'injetadas em coverageReport.mockTranslations e NÃO contam para a '
            + 'cobertura real.');
        }
        const mockMap = new Map();
        for (const pt of stillPending) {
          mockMap.set(pt.id, `[PT] ${pt.clean}`);
          mockTranslationsInjected++;
        }
        this.mockTranslations = mockMap;
        // Nada é aplicado a `translations`: a cobertura real permanece baixa,
        // que é a verdade.
        fallbackSucceeded = false;
      } else if (!allowNetworkFallback || networkPending.length === 0) {
        // Sem rede: os textos seguem pendentes, e o relatório diz isso.
        // Nenhum fallback foi tentado, então o certificado deve dizer NONE.
        fallbackSkippedNoNetwork = true;
        fallbackAttempted = false;
        fallbackSucceeded = false;
        if (global.log) {
          global.log('info',
            `[CoverageGuarantor] ${stillPending.length} textos permanecem pendentes: `
            + (!allowNetworkFallback
              ? 'fallback de rede desabilitado (allowNetworkFallback=false).'
              : 'respostas sem tradução válida já recebidas nesta execução; novas tentativas duplicadas foram evitadas.'));
        }
      } else {
        try {
          const translator = require('../../translation/translator');
          // Audit 2026-12-06: with the rotation selected, the second pass uses
          // the rotation too. Papago alone took 676 s for 116 texts in a real
          // job while Google sat idle.
          const fallbackProvider = options.fallbackProvider || (options.provider === 'multi' ? 'multi' : 'papago');
          
          // Tenta traduzir via provedor secundário de fallback automático
          // Texts the first pass deferred skip the services that already tried
          // them, and this last pass has no tail cut.
          const fallbackResults = await translator.translateBatch(
            networkPending,
            sl,
            tl,
            fallbackProvider,
            [],
            null,
            fallbackProvider === 'multi'
              ? { rotationTriedBefore: options.deferredTried, rotationEchoesBefore: options.deferredEchoes, rotationTailBudgetMs: Number.POSITIVE_INFINITY }
              : {}
          );

          // Echoed by every service and not prose ("Ah!", "Hmm..."): kept as it is.
          for (const id of (fallbackResults && fallbackResults.echoedIds) || []) {
            const origItem = stillPending.find(x => x.id === id);
            if (origItem && !translations.has(id) && keepsWhenEchoed(origItem.clean || origItem.original)) {
              translations.set(id, origItem.clean || origItem.original);
              recoveredCount++;
              uncoveredReasons.delete(id);
            }
          }
          // Audit 2026-12-14: the report says why each text stayed pending.
          for (const item of (fallbackResults && fallbackResults.rejectedTranslations) || []) {
            if (item && uncoveredReasons.has(item.id) && (item.issues || []).length) {
              uncoveredReasons.set(item.id, `recusado pela checagem: ${item.issues.join(', ')}`);
            }
          }
          for (const id of (fallbackResults && fallbackResults.unchangedIds) || []) {
            if (uncoveredReasons.get(id) === 'sem tradução') uncoveredReasons.set(id, 'os serviços devolveram igual ao original');
          }
          for (const id of (fallbackResults && fallbackResults.deferredIds) || []) {
            if (uncoveredReasons.get(id) === 'sem tradução') uncoveredReasons.set(id, 'serviço em pausa (bloqueio)');
          }
          if (fallbackResults && fallbackResults.size > 0) {
            let fallbackAdded = 0;
            for (const [id, tr] of fallbackResults.entries()) {
              if (tr && typeof tr === 'string' && tr.trim().length > 0) {
                const origItem = stillPending.find(x => x.id === id);
                // FASE 4 — o filtro de "tradução igual ao original" usa o
                // detector, não o regex de japonês. Com o regex, uma resposta
                // do provedor que devolvesse o coreano original passava e era
                // gravada como tradução.
                const fv = isTranslated(
                  origItem ? (origItem.clean || origItem.original) : '',
                  tr,
                  { targetLang: tl },
                );
                if (origItem && !fv.covered) {
                  uncoveredReasons.set(id, `fallback rejeitou: ${fv.reason}`);
                  continue;
                }
                let finalText = tr;
                if (origItem && origItem.tokens && origItem.tokens.length > 0) {
                  const restored = this.codeProtector.restore(finalText, origItem.tokens);
                  finalText = restored.restoredText;
                }
                translations.set(id, finalText);
                recoveredCount++;
                fallbackAdded++;
                uncoveredReasons.delete(id);
                if (origItem && finalText.trim() !== origItem.clean.trim()) {
                  translationMemory.store(origItem.clean, finalText, { engine, gameId, langSource: sl, langTarget: tl, filePath: origItem.file });
                }
              }
            }
            if (fallbackAdded > 0) {
              fallbackSucceeded = true;
            }
          }
        } catch (fallbackErr) {
          if (global.log) {
            global.log('warn', `[CoverageGuarantor] Fallback provider ${options.fallbackProvider || 'papago'} não completou: ${fallbackErr.message}`);
          }
        }
      }
    }

    // FASE 4 — o texto NÃO exibível entra no universo como "avaliado e
    // dispensado", nunca como traduzido.
    const notDisplayableCount = nonDisplayableIds.size;
    const finalCovered = initialCoveredCount + recoveredCount;
    const coveragePercent = texts.length > 0
      ? Math.round((finalCovered / texts.length) * 100)
      : 100;
    const remainingUncovered = Math.max(0, texts.length - finalCovered);

    // FASE 4 — a deficiência crítica NÃO é mais isenta para jogos pequenos.
    // A condição antiga exigia `texts.length > 50`, de modo que um jogo de 20
    // textos com 19 sem tradução não era considerado déficit: 5% de cobertura
    // passava como resultado aceitável. A régua agora é a mesma para todo
    // tamanho, com um piso absoluto para não acusar déficit em jogos de 1-2
    // textos onde "metade" é 1 item.
    const DEFICIENCY_RATIO = 0.5;
    const MIN_TEXTS_FOR_DEFICIENCY = 4;
    const isCriticalDeficiency = texts.length >= MIN_TEXTS_FOR_DEFICIENCY
      && remainingUncovered > texts.length * DEFICIENCY_RATIO;

    if (global.log) {
      global.log('info', `[CoverageGuarantor] Segunda Passagem Concluída: ${recoveredCount} textos recuperados. `
        + `Cobertura final: ${finalCovered}/${texts.length} (${coveragePercent}%).`);
      if (isCriticalDeficiency) {
        global.log('warn', `[CoverageGuarantor] AVISO CRÍTICO: ${remainingUncovered} textos continuam sem tradução (${coveragePercent}% coberto).`);
      }
    }

    const uncoveredSample = [...uncoveredReasons.entries()]
      .slice(0, 25)
      .map(([id, reason]) => ({
        id,
        reason,
        text: (texts.find((t) => t.id === id) || {}).clean,
        script: dominantScript(
          (texts.find((t) => t.id === id) || {}).clean || '',
        ),
      }));

    return {
      // FASE 4 — `success` reflete a cobertura medida. Não é "não houve
      // deficiência crítica": um jogo com 90% de cobertura é sucesso, um com
      // 30% não é, e o consumidor consegue ver o número.
      success: remainingUncovered === 0,
      isCriticallyDeficient: isCriticalDeficiency,
      totalTexts: texts.length,
      initialCovered: initialCoveredCount,
      recoveredCount,
      finalCovered,
      coveragePercent,
      remainingUncovered,
      notDisplayableCount: Math.max(0, notDisplayableCount),
      nonDisplayableIds,
      exclusions,
      fallbackAttempted,
      fallbackSucceeded,
      fallbackSkippedNoNetwork,
      allowNetworkFallback,
      // FASE 4 — as traduções MOCK ficam em campo próprio e sinalizado.
      // Nenhum consumidor as toma como tradução real por acidente, e elas não
      // entram em `finalCovered`.
      mockTranslationsInjected,
      mockTranslations: this.mockTranslations || null,
      // Auditoria: o porquê de cada texto não coberto.
      uncoveredSample,
      uncoveredCount: uncoveredReasons.size,
      uncoveredIds: [...uncoveredReasons.keys()],
      uncoveredReasons: Object.fromEntries(uncoveredReasons),
      identityCount,
      identityJustified,
      measuredBy: 'scriptDetector.isTranslated',
    };
  }
}

module.exports = CoverageGuarantor;
