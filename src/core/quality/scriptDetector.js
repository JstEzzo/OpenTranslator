/**
 * scriptDetector.js — Detecção real de script e de "isto foi traduzido?"
 *
 * FASE 4 / PASSO 28 — CORREÇÃO DA COBERTURA IRREAL
 *
 * ---------------------------------------------------------------------------
 * O BUG
 *
 * `coverageGuarantor` decidia se um texto estava traduzido com:
 *
 *   const hasSource = /[\u3041-\u3096\u30a1-\u30fa\u4e00-\u9faf]/.test(clean)
 *
 * Esse regex enxerga apenas kana japonês e ideogramas CJK. Para hangul
 * (coreano) ele é SEMPRE falso, e o código fazia:
 *
 *   if (!hasSource) { translations.set(t.id, clean); initialCoveredCount++; }
 *
 * Copiava o texto de origem para o mapa de traduções e contava como
 * traduzido. Um jogo coreano inteiro reportava **100% de cobertura,
 * `success: true` e zero traduções**. O mesmo valia para russo, árabe, grego,
 * tailandês e qualquer fonte não CJK.
 *
 * O projeto suporta ja, ko, zh-CN e en (`detectLang` em translator.js). A
 * cobertura sabia ler UM desses quatro, e errava justamente nos outros.
 *
 * ---------------------------------------------------------------------------
 * A REGRA
 *
 * 1. Detectar o SCRIPT DOMINANTE do texto, não apenas "tem japonês?".
 * 2. Cobertura exige que a tradução exista E que ela esteja no idioma alvo.
 * 3. Texto idêntico ao original só conta como traduzido quando o original já
 *    está no script alvo (nome próprio, sigla, código) — o que se decide por
 *    formato, não por suposição.
 */

'use strict';

/** Blocos Unicode de cada script. */
const SCRIPT_PATTERNS = Object.freeze({
  HIRAGANA: /[\u3040-\u309f]/,
  // Without the marks ゠ (double hyphen) and ・ (middle dot): "Bom dia・・・" is
  // Portuguese. Counting them refused 2,600 translated lines of one game.
  KATAKANA: /[\u30a1-\u30fa\u30fc-\u30ff]/,
  HANGUL: /[\uac00-\ud7af\u1100-\u11ff\u3130-\u318f]/,
  // CJK ideogramas. Exclui o subrange de compatibilidade, não usado em texto.
  HAN: /[\u4e00-\u9fff\u3400-\u4dbf]/,
  CYRILLIC: /[\u0400-\u04ff]/,
  GREEK: /[\u0370-\u03ff]/,
  ARABIC: /[\u0600-\u06ff\u0750-\u077f]/,
  HEBREW: /[\u0590-\u05ff]/,
  THAI: /[\u0e00-\u0e7f]/,
  DEVANAGARI: /[\u0900-\u097f]/,
  // Kana estendido (raro, mas existe em jogos antigos).
  KANA_EXT: /[\uff66-\uff9f]/,
});

/** Agrupa os blocos em scripts que o jogador perceives como idiomas. */
const SCRIPT_GROUPS = Object.freeze({
  JAPANESE: ['HIRAGANA', 'KATAKANA', 'KANA_EXT'],
  KOREAN: ['HANGUL'],
  CHINESE: ['HAN'],
  CYRILLIC: ['CYRILLIC'],
  GREEK: ['GREEK'],
  ARABIC: ['ARABIC'],
  HEBREW: ['HEBREW'],
  THAI: ['THAI'],
  DEVANAGARI: ['DEVANAGARI'],
  LATIN: [],
});

/** Scripts que exigem tradução quando o alvo é português (latin). */
const NON_LATIN_GROUPS = Object.freeze([
  'JAPANESE', 'KOREAN', 'CHINESE', 'CYRILLIC', 'GREEK',
  'ARABIC', 'HEBREW', 'THAI', 'DEVANAGARI',
]);

/** Remove o que não é letra, para não contar pontuação como sinal de script. */
function lettersOnly(text) {
  return String(text == null ? '' : text).replace(/[\s\p{P}\p{S}\p{N}]/gu, '');
}

/**
 * Lista os scripts presentes no texto.
 * @returns {string[]} nomes dos grupos encontrados, em ordem de aparecimento
 */
function detectScripts(text) {
  const s = String(text == null ? '' : text);
  if (!s) return [];
  const found = [];
  for (const [group, blocks] of Object.entries(SCRIPT_GROUPS)) {
    if (blocks.length === 0) continue;
    if (blocks.some((b) => SCRIPT_PATTERNS[b].test(s))) found.push(group);
  }
  // Só há latin se houver letra latina. Pisar no resto não basta.
  if (!found.length && /[A-Za-zÀ-ɏ]/.test(s)) found.push('LATIN');
  return found;
}

/**
 * Script dominante de um texto, por contagem de letras.
 * Kana vence han em japonês (um ideograma pode ser kanji; o kana é o sinal).
 *
 * @returns {string|null} nome do grupo dominante, ou null se não há letras
 */
function dominantScript(text) {
  const s = String(text == null ? '' : text);
  if (!s) return null;
  const counts = {};
  for (const [group, blocks] of Object.entries(SCRIPT_GROUPS)) {
    if (blocks.length === 0) continue;
    let n = 0;
    for (const b of blocks) {
      const m = s.match(new RegExp(SCRIPT_PATTERNS[b].source, 'g'));
      if (m) n += m.length;
    }
    if (n > 0) counts[group] = n;
  }
  // Japonês: kana é mais informativo que han. `counts` é indexado por GRUPO
  // (JAPANESE, CHINESE...), não pelo nome do bloco Unicode — consultar
  // `counts.KATAKANA` nunca encontra nada e o japonês era classificado como
  // chinês sempre que o texto tinha kanji.
  const isJapanese = Boolean(
    SCRIPT_PATTERNS.HIRAGANA.test(s)
    || SCRIPT_PATTERNS.KATAKANA.test(s)
    || SCRIPT_PATTERNS.KANA_EXT.test(s),
  );
  if (isJapanese) return 'JAPANESE';
  if (!Object.keys(counts).length) {
    return /[A-Za-zÀ-ɏ]/.test(s) ? 'LATIN' : null;
  }
  return Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0];
}

/** O texto contém letra de algum script que NÃO é latin? */
function hasNonLatinScript(text) {
  return detectScripts(text).some((g) => NON_LATIN_GROUPS.includes(g));
}

/** O texto está (pelo menos em parte) em script latino? */
function hasLatinScript(text) {
  return detectScripts(text).includes('LATIN') || /[A-Za-zÀ-ɏ]/.test(String(text || ''));
}

/** Mapa de script para código de idioma, espelhando `detectLang` do translator. */
const SCRIPT_TO_LANG = Object.freeze({
  JAPANESE: 'ja',
  KOREAN: 'ko',
  CHINESE: 'zh-CN',
  CYRILLIC: 'ru',
  GREEK: 'el',
  ARABIC: 'ar',
  HEBREW: 'he',
  THAI: 'th',
  DEVANAGARI: 'hi',
  LATIN: 'en',
});

/**
 * Formatos que são legitimamente idênticos ao original mesmo quando o jogo é
 * em japonês/coreano/etc: número, símbolo, nome próprio de uma palavra,
 * placeholder puro, código.
 *
 * Estes NÃO contam como pendência porque traduzi-los não muda nada.
 */
const IDENTITY_SAFE = [
  // Só dígitos, pontuação e espaço.
  /^[\p{N}\p{P}\p{S}\s]+$/u,
  // Placeholder puro: [player_name], {hp}, %s, \n1
  /^[\[{<][^\]}>]*[\]}>]$/,
  /^\s*\\[nrt]\s*$/,
  // URL / caminho / identificador com ponto-e-underscore e sem espaços.
  /^\S*\.[a-z]{2,4}([/?#]\S*)?$/i,
];

/**
 * O texto é um caso em que "traduzido" == "igual ao original"?
 *
 * Só para: fonte não-latina, texto curto/não-frase, símbolo, número, caminho,
 * identificador de código ou nome próprio.
 *
 * FASE 5.5 / C1 — isto deixa de ser exclusivo de fonte NÃO-LATINA.
 *
 * A versão anterior aceitava qualquer identidade em fonte latina como coberta,
 * com o motivo "identidade em fonte latina (nome próprio ou API)". Isso é a
 * causa raiz de traduções que nunca acontecerem e mesmo assim serem gravadas
 * como sucesso: um ENCONTRO DE PROVA com 24.551 entradas tinha 34,1% delas com
 * `new == old`, e eram diálogos normais como "( Heh, she must be bored at work
 * again. )" — frases completas em inglês que o provider devolveu intactas.
 *
 * A distinção que faltava não é "latina vs não-latina", é "ISTO É TRADUZÍVEL":
 * - nome próprio, símbolo, número, caminho, identificador  -> identidade legítima
 * - frase/diálogo em prosa                                    -> identidade é FALHA
 */
function isIdentitySafe(text) {
  const clean = String(text == null ? '' : text).trim();
  if (!clean) return true;
  if (IDENTITY_SAFE.some((re) => re.test(clean))) return true;

  // Identificador de código (Python/Ren'Py): `open`, `_door`, `pillarbox`,
  // `foo.bar`, `self.clan`, `x_1`. Falsos positivos aqui são inofensivos: o
  // pior caso é um nome próprio com ponto ser tratado como código.
  if (/^[A-Za-z_][\w]*(?:\.[A-Za-z_][\w]*)*$/.test(clean)) return true;
  // Nome/arquivo com extensão: `cast.rpy`, `menu.py`
  if (/^[\w.-]+\.[A-Za-z0-9]{1,5}$/.test(clean) && !/\s/.test(clean)) return true;

  // Nome próprio: até 2 palavras, sem pontuação de frase, sem espaço duplo.
  if (!/\s/.test(clean)) return true;
  if (/^[\p{Lu}][\p{L}'’-]*( [\p{Lu}][\p{L}'’-]*)?$/u.test(clean)
      && clean.length <= 40) {
    return true;
  }
  return false;
}

/**
 * FASE 5.5 / C1 — a identidade NÃO é sempre erro, mas em fonte latina nunca
 * pode ser aceita sem justificativa.
 *
 * Identidade que continua válida:
 *   - texto vazio (não havia o que traduzir);
 *   - símbolo, número, caminho, identificador, nome próprio (isIdentitySafe);
 *   - texto que NÃO está em prosa (sem verbo, sem pontuação de frase);
 *
 * Identidade que passa a ser FALHA:
 *   - frase de diálogo/menu em prosa, em fonte latina -> antes coberta, agora não.
 *     É exatamente o caso que gravou inglês como tradução.
 */
// Audit 2026-12-14: a text every service gave back unchanged stayed pending
// forever, even "Ah!" or "Hmm...", because an unchanged answer is dropped
// before this check. With that consensus (two or more services) and no prose,
// the original is kept as its translation. Codes are removed before judging.
function keepsWhenEchoed(text) {
  const visible = String(text == null ? '' : text).replace(/⟦[^⟧]*⟧/g, ' ').replace(/\\[A-Za-z]+\[[^\]]*\]|\\[^A-Za-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
  const words = visible.match(/\p{L}[\p{L}'’-]*/gu) || [];
  if (words.length > 2) return false;
  return classifyIdentity(visible).identitySafe;
}

// Audit 2026-12-15: on Summertime Saga Bing gave back 5650 texts unchanged
// (names, interjections, one-word labels) and each waited for a second
// opinion; with Google paused only Papago answered, at about a text a second,
// and the job would have taken two more hours. One word in Latin letters that
// a service gives back unchanged needs no second opinion: a word the service
// knows it translates. A text in another script still does (an unchanged
// Japanese line is a failure, not a name).
function settlesOnOneEcho(text) {
  const visible = String(text == null ? '' : text).replace(/⟦[^⟧]*⟧/g, ' ').replace(/\\[A-Za-z]+\[[^\]]*\]|\\[^A-Za-z0-9\s]/g, ' ')
    .replace(/\[[^\]]*\]|\{[^}]*\}/g, ' ').replace(/\s+/g, ' ').trim();
  if (hasNonLatinScript(visible)) return false;
  const words = visible.match(/\p{L}[\p{L}'’-]*/gu) || [];
  // Two words with no sign of a sentence (a name, "Mmm... yeah...") settle
  // too: Bing gave back the same text alone and with English as the source.
  return words.length <= 1 || keepsWhenEchoed(visible);
}

function classifyIdentity(text) {
  const clean = String(text == null ? '' : text).trim();
  if (!clean) return { identitySafe: true, reason: 'vazio' };
  if (isIdentitySafe(clean)) return { identitySafe: true, reason: 'símbolo/número/código/nome' };

  // Heurísticas de "isto é prosa": o que separa um diálogo de um identificador.
  const temVerbo = /\b(is|are|was|were|be|been|being|do|does|did|have|has|had|will|would|can|could|should|shall|may|might|must|you|your|we|they|he|she|it|not|no)\b/i.test(clean);
  const temPontuacaoFrase = /[.!?,;:]\s*$/.test(clean);
  const temVariasPalavras = (clean.match(/\S+/g) || []).length >= 4;
  const pareceFrase = temVariasPalavras && (temVerbo || temPontuacaoFrase);

  if (pareceFrase) {
    return { identitySafe: false, reason: 'frase em prosa (traduzível) devolvida intacta' };
  }
  // Nome/rótulo curto sem verbo e sem ponto final: treat as label.
  return { identitySafe: true, reason: 'rótulo curto sem verbo (nome próprio)' };
}

/**
 * Decide se um texto está realmente traduzido.
 *
 * @param {string} original    texto de origem
 * @param {string} translation tradução candidata (pode ser null/undefined/vazia)
 * @param {object} [opts]
 * @param {string} [opts.targetLang='pt'] idioma alvo
 * @returns {{covered:boolean, reason:string, originalScript:string|null,
 *            translationScript:string|null}}
 */
// Audit 2026-12-19: an English line with a face "(*ﾟーﾟ)" or one Chinese name
// was called Japanese or Chinese for those few characters, and its correct
// translation, which keeps them, was refused as "still in the source script".
// A line of three or more words that is mostly Latin letters is Latin text.
const FOREIGN_LETTERS = /[\u0370-\u05ff\u0600-\u077f\u0900-\u097f\u0e00-\u0e7f\u1100-\u11ff\u3040-\u309f\u30a1-\u30fa\u30fc-\u30ff\u3130-\u318f\u3400-\u9fff\uac00-\ud7af\uff66-\uff9f]/g;
function mostlyLatin(text) {
  const latin = (text.match(/\p{Script=Latin}/gu) || []).length, foreign = (text.match(FOREIGN_LETTERS) || []).length;
  return latin > foreign * 2 && (text.match(/\p{Script=Latin}{2,}/gu) || []).length >= 3;
}

function isTranslated(original, translation, opts = {}) {
  const targetLang = (opts.targetLang || 'pt').toLowerCase();
  const targetIsLatin = /^pt|^en|^es|^fr|^de|^it|^nl|^pl|^tr|^id|^vi|^sv|^da|^no|^fi/.test(targetLang);

  // Audit 2026-12-13: placeholders keep the source script on purpose
  // ("{<name>}'s Room", protected tokens, [tags], <tags>). A Godot game wrote
  // character names in Japanese inside English lines; 1395 correct
  // translations were refused as "still Japanese". Scripts are judged on the
  // text outside them, when any is left.
  const visible = value => {
    const rest = value.replace(/\{[^{}\n]*\}|\u27e6[^\u27e7]*\u27e7|\[[^\[\]\n]*\]|<[^<>\n]*>/g, ' ');
    return /\p{L}/u.test(rest) ? rest : value;
  };
  let orig = visible(String(original == null ? '' : original));
  let tr = typeof translation === 'string' ? visible(translation) : '';
  if (mostlyLatin(orig)) {
    // Only letters the original itself has are forgiven in the translation.
    const own = new Set(orig.match(FOREIGN_LETTERS) || []);
    const rest = tr.replace(FOREIGN_LETTERS, letter => own.has(letter) ? '' : letter);
    if (own.size && /\p{L}/u.test(rest) && rest.search(FOREIGN_LETTERS) < 0) { orig = orig.replace(FOREIGN_LETTERS, ''); tr = rest; }
  }

  const originalScript = dominantScript(orig);

  // Sem tradução: não coberto. Ponto.
  if (tr.trim() === '') {
    return {
      covered: false,
      reason: 'sem tradução',
      originalScript,
      translationScript: null,
    };
  }

  const translationScript = dominantScript(tr);

  // Se a origem é não-latina e o destino é latino, a tradução TEM que ser
  // latina. Uma tradução que continua em japonês/coreano/etc não é tradução.
  const originalNonLatin = NON_LATIN_GROUPS.includes(originalScript);
  if (originalNonLatin && targetIsLatin
      && NON_LATIN_GROUPS.includes(translationScript)) {
    return {
      covered: false,
      reason: `tradução ainda em ${translationScript} (origem ${originalScript})`,
      originalScript,
      translationScript,
    };
  }

  // Identidade: só é aceitável nos casos em que traduzir não muda nada.
  if (tr.trim() === orig.trim() || tr.trim() === orig.replace(/\s+/g, ' ').trim()) {
    if (originalNonLatin && targetIsLatin) {
      // Texto japonês idêntico em um jogo cujo destino é português: a não ser
      // que seja símbolo/número, é texto não traduzido.
      if (isIdentitySafe(orig)) {
        return {
          covered: true, reason: 'identidade segura (símbolo/número/nome próprio)',
          originalScript, translationScript,
        };
      }
      return {
        covered: false,
        reason: 'tradução idêntica ao original em script de origem',
        originalScript,
        translationScript,
      };
    }
    // FASE 5.5 / C1 — fonte latina (inglês→português): identidade deixa de ser
    // aceita incondicionalmente. Antes este ramo devolvia `covered: true` com o
    // motivo "identidade em fonte latina (nome próprio ou API)", sem consultar
    // NADA. Um diálogo em inglês devolvido intacto pelo provider entrava como
    // traduzido, e o aplicador gravava `new == old` no tl/<lang>/ — que é
    // aceito pelo Ren'Py como tradução válida. Era assim que o inglês
    // permanecia na tela com a cobertura reportada como se estivesse completa.
    //
    // Agora a identidade só é coberta quando `classifyIdentity` diz que ela é
    // legítima (símbolo, número, caminho, identificador, nome próprio, rótulo
    // curto). Frase em prosa devolvida intacta NÃO é mais coberta: ela volta
    // para a fila de pendentes e o segundo passe tenta traduzir de verdade.
    const cls = classifyIdentity(orig);
    // eslint-disable-next-line no-unneeded-ternary
    if (cls.identitySafe === true) {
      return {
        covered: true,
        reason: `identidade legítima (${cls.reason})`,
        originalScript,
        translationScript,
        identitySafe: true,
      };
    }
    return {
      covered: false,
      reason: `TRANSLATION_IDENTITY: ${cls.reason}`,
      originalScript,
      translationScript,
      identitySafe: false,
    };
  }

  // Diferente e no script certo: traduzido.
  return {
    covered: true,
    reason: 'tradução no idioma alvo',
    originalScript,
    translationScript,
  };
}

// Audit 2026-12-06: on Succubus Mansion 47 of 91 pending texts were already
// Portuguese prose (a translation made before the memory kept what was
// written). Every run sent them to Google, got them back unchanged and left
// them pending. Words that mark a language and are rare in its neighbours;
// words two of these languages share are left out.
const LANGUAGE_MARKERS = {
  pt: ['não', 'você', 'vocês', 'também', 'então', 'isso', 'isto', 'aquilo', 'muito', 'muita', 'agora', 'aqui', 'ainda', 'já', 'só',
    'meu', 'minha', 'seu', 'sua', 'nós', 'ele', 'ela', 'eles', 'elas', 'uma', 'um', 'com', 'mas', 'da', 'dos', 'das', 'ao', 'pelo',
    'pela', 'é', 'são', 'foi', 'tem', 'têm', 'estou', 'vou', 'vamos', 'obrigado', 'obrigada', 'onde', 'quando', 'nada', 'tudo', 'eu',
    // Common words shared with a neighbour count here too; the comparison
    // with that neighbour's own markers below keeps them from deciding alone.
    'o', 'os', 'do', 'de', 'que', 'e', 'em', 'na', 'nas', 'nos', 'te', 'lhe', 'esse', 'essa', 'este', 'esta', 'pra', 'quem', 'sim',
    'depois', 'sempre', 'nunca', 'coisa', 'porque', 'como', 'se', 'por', 'até', 'para', 'a', 'as', 'me'],
  es: ['el', 'los', 'las', 'es', 'y', 'una', 'con', 'pero', 'yo', 'mi', 'del', 'al', 'sí', 'muy', 'eso', 'esto', 'aquí', 'usted',
    'también', 'ahora', 'qué', 'cómo', 'porque', 'están', 'estoy', 'vamos', 'nosotros', 'ella', 'ellos', 'gracias', 'dónde', 'todo',
    'la', 'lo', 'le', 'en', 'un', 'tienes', 'tengo', 'voy', 'soy', 'eres', 'hay', 'nada', 'aquí',
    // shared with Portuguese, so that they cancel out
    'de', 'que', 'a', 'se', 'como', 'por', 'para', 'no'],
  en: ['the', 'you', 'and', 'is', 'to', 'of', 'it', 'this', 'that', 'are', 'was', 'what', 'my', 'your', 'i', 'have', 'not',
    'with', 'for', 'he', 'she', 'we', 'they', 'be', 'will', 'can', 'there', 'here', 'just', 'me', 'in', 'on', 'at', 'a', 'as', 'do'],
  fr: ['le', 'les', 'est', 'et', 'je', 'tu', 'vous', 'nous', 'une', 'avec', 'pour', 'mais', 'pas', 'ce', 'cette', 'qui', 'dans', 'sur',
    'de', 'la', 'a', 'que', 'en', 'se', 'un', 'par'],
  de: ['der', 'die', 'das', 'und', 'ist', 'ich', 'du', 'nicht', 'ein', 'eine', 'mit', 'für', 'aber', 'wir', 'sie', 'es', 'auf'],
  it: ['il', 'gli', 'è', 'non', 'che', 'una', 'con', 'per', 'ma', 'io', 'sono', 'questo', 'questa', 'anche', 'molto', 'perché',
    'di', 'e', 'la', 'a', 'se', 'come', 'da', 'in', 'un'],
};

/**
 * True only when `text` is clearly prose in the target language already: at
 * least three words, only Latin letters, two or more marker words of the
 * target language and at least twice as many as of any other listed one.
 * Unknown target languages and short labels return false (still translated).
 */
// Word shapes found in one of these languages only (Portuguese nasal endings
// and ã/õ); a word with one of them is an exclusive marker of that language.
const LANGUAGE_WORD_SHAPES = {
  pt: /[ãõ]|(?:ção|ções|ões|ão|ães)$/u,
  es: /ñ/u,
  de: /ß|[äöü]/u,
};
const MARKER_SETS = Object.fromEntries(Object.entries(LANGUAGE_MARKERS).map(([lang, list]) => [lang, new Set(list)]));

// For `targetLang`: marker words in `text` (`hits`), those no other listed
// language has (`exclusive`), and the most words exclusive to another
// language (`other`). Shared words such as "a", "de", "que" add to `hits`
// only, so they can support a verdict but never decide it.
function languageMarkerCounts(text, targetLang) {
  const base = String(targetLang || '').toLowerCase().split(/[-_]/)[0];
  const words = String(text == null ? '' : text).toLowerCase().match(/\p{L}+/gu) || [];
  if (!MARKER_SETS[base]) return { known: false, words: words.length, hits: 0, exclusive: 0, other: 0 };
  const isMarker = (lang, word) => MARKER_SETS[lang].has(word) || Boolean(LANGUAGE_WORD_SHAPES[lang]?.test(word));
  const langs = Object.keys(MARKER_SETS);
  let hits = 0, exclusive = 0;
  const others = Object.fromEntries(langs.filter(lang => lang !== base).map(lang => [lang, 0]));
  for (const word of words) {
    const own = isMarker(base, word);
    if (own) hits++;
    const elsewhere = langs.filter(lang => lang !== base && isMarker(lang, word));
    if (own && !elsewhere.length) exclusive++;
    if (!own) for (const lang of elsewhere) others[lang]++;
  }
  return { known: true, words: words.length, hits, exclusive, other: Math.max(0, ...Object.values(others)) };
}

function looksLikeTargetLanguage(text, targetLang) {
  const value = String(text == null ? '' : text);
  if (hasNonLatinScript(value)) return false;
  const { known, words, hits, exclusive, other } = languageMarkerCounts(value, targetLang);
  // A word only the target language has and none that only another one has.
  // Any word of another language sends the text on: a Portuguese text with an
  // English part left needs the service, which keeps the Portuguese and
  // translates the rest. Measured on 3 games' known sources and translations
  // (2026-12-06): no English source text taken as Portuguese.
  return known && words >= 3 && exclusive >= 1 && other === 0 && hits >= 1;
}

// Audit 2026-12-14: with source "auto" each service guessed the language of
// each line, and Bing took Japanese moans for Sanskrit, Arabic or Catalan.
// The game's language is decided once (kana in many lines with Han
// characters: Japanese; otherwise Chinese; Hangul: Korean) and a line that is
// mostly kana in a Chinese game goes as Japanese. Lines with none of these
// scripts keep "auto".
function assignSourceLanguages(texts) {
  const visible = text => String(text || '').replace(/\\[A-Za-z]+(?:\d*\[[^\]]*\]|<[^>]*>)?|\\./g, ' ');
  const count = (text, re) => (text.match(re) || []).length;
  const KANA = /[\u3041-\u30ff]/g, HAN = /[\u4e00-\u9fff]/g, HANGUL = /[\uac00-\ud7af]/g;
  let withHan = 0, withHanAndKana = 0;
  for (const t of texts || []) {
    const v = visible(t.clean || t.original);
    if (count(v, HAN)) { withHan++; if (count(v, KANA)) withHanAndKana++; }
  }
  const gameIsJapanese = withHan === 0 || withHanAndKana / withHan >= 0.3;
  const counts = {};
  for (const t of texts || []) {
    const v = visible(t.clean || t.original);
    const kana = count(v, KANA), han = count(v, HAN), hangul = count(v, HANGUL);
    let lang = null;
    // The adapter read the language from the game itself (a string table's
    // locale code): no guess is better than that.
    const declared = /^([a-z]{2,3})(?:[-_]([a-z0-9]{2,8}))?$/i.exec(String(t.sourceLanguage || ''));
    // (A line left in another script inside a Latin table is still guessed.)
    // One that is mostly Latin letters (a Japanese name in an English line) is not.
    const foreign = kana + han + hangul;
    if (declared && (!foreign || /^(ja|zh|ko)$/i.test(declared[1]) || count(v, /\p{Script=Latin}/gu) > foreign * 2)) {
      const base = declared[1].toLowerCase();
      lang = base !== 'zh' ? base : /^(tw|hk|hant)$/i.test(declared[2] || '') ? 'zh-TW' : 'zh-CN';
    } else if (hangul && hangul >= kana + han) lang = 'ko';
    else if (kana || han) lang = gameIsJapanese || kana > han ? 'ja' : 'zh-CN';
    if (lang) { t.sl = lang; counts[lang] = (counts[lang] || 0) + 1; }
  }
  return { game: gameIsJapanese ? 'ja' : 'zh-CN', counts };
}

module.exports = {
  assignSourceLanguages,
  keepsWhenEchoed,
  settlesOnOneEcho,
  looksLikeTargetLanguage,
  languageMarkerCounts,
  SCRIPT_PATTERNS,
  SCRIPT_GROUPS,
  NON_LATIN_GROUPS,
  SCRIPT_TO_LANG,
  detectScripts,
  dominantScript,
  hasNonLatinScript,
  hasLatinScript,
  isIdentitySafe,
  classifyIdentity,
  isTranslated,
  lettersOnly,
  TRANSLATION_IDENTITY_REASON: 'TRANSLATION_IDENTITY',
};
