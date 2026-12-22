/**
 * OpenTranslator — CodeProtector 2.0
 * Sistema Híbrido: Tokenizer + Parser Específico de Engine + Validação Estrutural.
 */

class CodeProtector {
  constructor(defaultEngine = "generic") {
    let eng = "generic";
    if (typeof defaultEngine === "string") {
      eng = defaultEngine;
    } else if (defaultEngine && typeof defaultEngine === "object") {
      eng = defaultEngine.engine || "generic";
    }
    this.defaultEngine = eng.toLowerCase();
    this.tokenPrefix = "⟦OT_";
    this.tokenSuffix = "⟧";
  }

  getPatterns(engineName) {
    const eng = (engineName || this.defaultEngine || "generic").toLowerCase();
    const genericPatterns = [
      { type: "URL", regex: /https?:\/\/[^\s"'<>{}]+/gi },
      { type: "PATH", regex: /[a-zA-Z]:\\[^\s"'<>{}]+|[\w.-]+\/[\w.-]+\/[\w.-]+/gi },
      { type: "FORMAT", regex: /%[-+0-9]*[a-zA-Z]|%(?:\([a-zA-Z0-9_]+\))[-+0-9]*[a-zA-Z]/g },
      { type: "ESCAPE", regex: /\\[nrtbfav0\\'"\.]/g },
      { type: "PLACEHOLDER", regex: /\{[a-zA-Z0-9_]+\}|\{\d+\}|\$\([a-zA-Z0-9_]+\)|\$\{[a-zA-Z0-9_.]+\}/g },
      { type: "HTML_TAG", regex: /<\/?[a-zA-Z0-9_-]+(?:\s+[^>]*)?>/gi }
    ];

    const enginePatterns = {
      pixelgamemaker: [
        { type: "PGMMV_CONTROL", regex: /\\[A-Za-z]+(?:\[[^\]\r\n]*\])?/g }
      ],
      renpy: [
        { type: "RENPY_TAG", regex: /\{[a-zA-Z0-9_#=,.:;% -]+\}|\{\/[a-zA-Z0-9_#=,.:;% -]+\}/g },
        { type: "RENPY_VAR", regex: /\[[a-zA-Z0-9_.]+\]/g },
        { type: "PYTHON_FORMAT", regex: /%\([a-zA-Z0-9_]+\)[a-zA-Z]/g }
      ],
      rpgmaker: [
        // Audit 2026-12-14: "\n<Name>" opens a name box (YEP_MessageCore and
        // plugins like it). Kept whole: the name is translated once, apart
        // from the line (src/translation/nameBoxNames.js); left as text inside
        // "<...>", the services read it as an HTML tag and kept it.
        { type: "RPGM_NAMEBOX", regex: /\\n[lcr]?<[^<>\r\n]{1,40}>/g },
        // Audit 2026-12-13: plugin codes may put a number before the argument
        // (\F1[picture], \F2[picture] for standing pictures). Only "\F" was
        // protected and "1[picture_name]" reached the services as text; a line
        // starting with several of them came back untranslated from Bing.
        { type: "RPGM_ESC", regex: /\\[a-zA-Z]+(?:\d*\[[^\]]+\])?|\\\./g },
        { type: "RPGM_VAR", regex: /\\[VvNnPpGgCcIi]<\d+>|\\[VvNnPpGgCcIi]\[\d+\]/g },
        // Audit 2026-12-10: MV/MZ symbol codes (\{ bigger text, \} smaller,
        // \! wait for a key, \| wait 1 s, \^ no wait, \> \< instant text,
        // \$ gold window) went to the services unprotected. On eureca2 184 of
        // them were lost; the game would show "{" or "!" as text.
        { type: "RPGM_SYMBOL", regex: /\\[{}!|^<>$]/g }
      ],
      unity: [
        // Audit 2026-12-19: tags with quotes (<link="id">) and named variables
        // ({Name}, {count:plural:one|many}) of Unity Localization went to the
        // services unprotected; a translated name breaks the line in the game.
        { type: "RICH_TAG", regex: /<\/?(?:[a-zA-Z][^<>\n]*|[a-zA-Z0-9_#=,.:;%-][a-zA-Z0-9_#=,.:;% -]*)>/g },
        { type: "UNITY_FMT", regex: /\{(?:[^{}\n]|\{[^{}\n]*\})+\}/g },
        { type: "TMP_SPRITE", regex: /<sprite(?:=[^>]+)?>/gi }
      ],
      wolf: [
        { type: "WOLF_VAR", regex: /\\[cC]?[sS]elf\[\d+\]|\\[vVsS]\[\d+\]|\\[uUcCdD]+\[[^\]]+\]/g },
        { type: "WOLF_CMD", regex: /\\[cCfFiIwW]\[\d+\]|@\d+\n?/g }
      ],
      godot: [
        { type: "GODOT_BBCODE", regex: /\[\/?[a-zA-Z0-9_#=,.:;% -]+\]/g },
        { type: "GODOT_DIALOG_VAR", regex: /<<[^>]+>>/g },
        { type: "GODOT_FMT", regex: /%[-+0-9]*[sdefgoxX]|(?:\{[a-zA-Z0-9_.]+\})/g }
      ],
      godot_dialogic: [
        { type: "DIALOGIC_MARKUP", regex: /\[[^\]\r\n]*\]|\{[^}\r\n]*\}|\\./g }
      ],
      electron: [
        { type: "JS_TEMPLATE", regex: /\$\{[^}]+\}/g },
        { type: "HTML_ENTITY", regex: /&[a-zA-Z0-9#]+;/g },
        { type: "ICU_MSG", regex: /\{[a-zA-Z0-9_]+,\s*(?:plural|select|choice),[^}]+\}/gi }
      ]
    };

    const specific = enginePatterns[eng] || [];
    return [...specific, ...genericPatterns];
  }

  // `terms`: names that stay exactly as they are (marked so by the game).
  protect(text, engine, terms) {
    if (!text || typeof text !== "string") return { protectedText: text, tokens: [] };

    let protectedText = text;
    const tokens = [];
    let counter = 0;
    const patterns = this.getPatterns(engine);

    for (const term of [...(terms || [])].sort((a, b) => b.length - a.length)) {
      if (!protectedText.includes(term)) continue;
      const token = this.tokenPrefix + "VAR_" + counter + this.tokenSuffix;
      tokens.push({ id: counter++, token, type: "VAR", raw: term });
      protectedText = protectedText.split(term).join(token);
    }

    for (const pat of patterns) {
      protectedText = protectedText.replace(pat.regex, (match) => {
        const tokenId = this.tokenPrefix + pat.type + "_" + counter + this.tokenSuffix;
        tokens.push({
          id: counter,
          token: tokenId,
          type: pat.type,
          raw: match
        });
        counter++;
        return tokenId;
      });
    }

    return { protectedText, tokens };
  }

  restore(translatedText, tokens = []) {
    if (!translatedText || typeof translatedText !== "string" || !tokens || !tokens.length) {
      return { restoredText: translatedText || "", valid: true, missingTokens: [] };
    }

    let restored = healDistortedMarkers(translatedText, tokens);
    let valid = true;
    const missingTokens = [];

    for (const t of tokens) {
      const rawVal = t.raw || t.original || "";
      const tokVal = t.token || t.placeholder || "";
      if (tokVal && restored.includes(tokVal)) {
        restored = restored.split(tokVal).join(rawVal);
      } else if (rawVal && !restored.includes(rawVal)) {
        // Auto-cura genérica para variáveis traduzidas por MT/LLM dentro de delimitadores
        let healed = false;
        
        // Colchetes [variavel]
        if (rawVal.startsWith('[') && rawVal.endsWith(']')) {
          const varMatches = restored.match(/\[[^\]]+\]/g);
          const bracketTokens = tokens.filter(tok => (tok.raw || "").startsWith('[') && (tok.raw || "").endsWith(']'));
          if (varMatches && bracketTokens.length > 0) {
            const idx = bracketTokens.indexOf(t);
            if (idx >= 0 && idx < varMatches.length) {
              const candidate = varMatches[idx];
              if (!tokens.some(otherTok => (otherTok.raw || "") === candidate)) {
                restored = restored.replace(candidate, rawVal);
                healed = true;
              }
            }
          }
        }
        
        // Chaves {variavel}
        if (!healed && rawVal.startsWith('{') && rawVal.endsWith('}')) {
          const braceMatches = restored.match(/\{[^}]+\}/g);
          const braceTokens = tokens.filter(tok => (tok.raw || "").startsWith('{') && (tok.raw || "").endsWith('}'));
          if (braceMatches && braceTokens.length > 0) {
            const idx = braceTokens.indexOf(t);
            if (idx >= 0 && idx < braceMatches.length) {
              const candidate = braceMatches[idx];
              if (!tokens.some(otherTok => (otherTok.raw || "") === candidate)) {
                restored = restored.replace(candidate, rawVal);
                healed = true;
              }
            }
          }
        }

        if (!healed && !restored.includes(rawVal)) {
          valid = false;
          missingTokens.push(rawVal || tokVal);
        }
      }
    }

    // Audit 2026-12-06: two identical codes (\\V[1] twice) become two markers.
    // A translation that keeps one marker, or writes the raw code once, must
    // not pass because the other copy "is somewhere in the text".
    const expected = new Map();
    for (const t of tokens) {
      const rawVal = t.raw || t.original || "";
      if (rawVal) expected.set(rawVal, (expected.get(rawVal) || 0) + 1);
    }
    for (const [rawVal, count] of expected) {
      const found = countOccurrences(restored, rawVal);
      if (found < count) {
        valid = false;
        for (let i = found; i < count; i++) missingTokens.push(rawVal);
      }
    }
    if (CodeProtector.markerRegex('').test(restored)) {
      valid = false;
      missingTokens.push(...(restored.match(CodeProtector.markerRegex('g')) || []));
    }

    return {
      restoredText: restored,
      valid,
      missingTokens
    };
  }

  validateTokens(originalTokens, translatedText) {
    const QAEngine = require("./qaEngine");
    return QAEngine.validate(
      originalTokens.map(t => t.token).join(" "),
      translatedText,
      { expectedTokens: originalTokens }
    );
  }
}

// Audit 2026-12-06: machine translators return a marker slightly changed
// ("⟦ OT_COLOR_1 ⟧", "[OT_COLOR_1]", "ot_color_1", "OT COLOR 1"); XUnity
// AutoTranslator repairs its placeholders the same way. A distorted marker
// that matches exactly one place is put back; anything ambiguous stays as it
// is and fails the usual checks.
function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function healDistortedMarkers(text, tokens) {
  let healed = text;
  for (const t of tokens) {
    const marker = t.token || t.placeholder || '';
    const core = marker.startsWith('⟦') && marker.endsWith('⟧') ? marker.slice(1, -1) : '';
    if (!core || healed.includes(marker)) continue;
    const parts = core.split('_').map(part => [...part].map(escapeRegex).join('\\s*'));
    const pattern = new RegExp(
      '(?:[⟦\\[【〚(]\\s*)?(?<![\\p{L}\\p{N}])' + parts.join('[\\s_]*') + '(?![\\p{N}])(?:\\s*[⟧\\]】〛)])?', 'giu');
    const found = healed.match(pattern);
    if (found && found.length === 1) healed = healed.replace(pattern, () => marker);
  }
  return healed;
}

// Audit 2026-12-06: the one grammar of protection markers. Types may contain
// underscores (HTML_TAG, RPGM_ESC, RENPY_VAR), so every reader uses this.
CodeProtector.MARKER_SOURCE = '⟦OT_[A-Z][A-Z0-9_]*_\\d+⟧';
CodeProtector.markerRegex = (flags = 'g') => new RegExp(CodeProtector.MARKER_SOURCE, flags);

/** Non-overlapping occurrences of `needle` in `text`. */
function countOccurrences(text, needle) {
  if (!needle) return 0;
  let count = 0;
  for (let at = text.indexOf(needle); at !== -1; at = text.indexOf(needle, at + needle.length)) count++;
  return count;
}
CodeProtector.countOccurrences = countOccurrences;

module.exports = CodeProtector;
