'use strict';
// Audit 2026-12-14: message plugins (YEP_MessageCore and the ones built on it)
// show a name box from "\n<Name>" at the start of a line ("\nc<", "\nr<",
// "\nl<" place it). The services got the name inside "<...>", read it as an
// HTML tag and kept it: on a Chinese MV game 1,305 lines kept the speaker's
// name in the source language. The code protector now keeps the whole
// "\n<Name>" as one marker (RPGM_NAMEBOX), so a line is translated without
// it, and each distinct name is translated once, on its own: the same
// speaker gets the same name in every line.
const TOKEN_TYPE = 'RPGM_NAMEBOX';
const NAME_IN = /<([^<>]*)>$/;

function nameOf(raw) {
  const match = NAME_IN.exec(String(raw || ''));
  return match ? match[1] : null;
}

// "\n<\N[1]>" shows an actor's name through a code: nothing to translate.
function translatable(name) {
  return typeof name === 'string' && name.trim().length > 0 && name.length <= 40 && /\p{L}/u.test(name) && !/\\/.test(name);
}

function nameTokens(text) {
  return (text?.tokens || []).filter(token => token && token.type === TOKEN_TYPE && translatable(nameOf(token.raw)));
}

// Distinct names with how many lines use them.
function collect(texts) {
  const names = new Map();
  for (const text of texts || []) {
    for (const token of nameTokens(text)) {
      const name = nameOf(token.raw);
      names.set(name, (names.get(name) || 0) + 1);
    }
  }
  return names;
}

// Translations already decided in this job: a glossary term, or a text whose
// whole source is the name (the actor's name in the database). Those keep the
// name box in step with menus and the auto name glossary.
function known(names, texts, translations, glossary = []) {
  const out = new Map();
  const terms = new Map();
  for (const entry of glossary || []) {
    const term = Array.isArray(entry) ? entry[0] : entry?.term;
    const value = Array.isArray(entry) ? entry[1] : entry?.translation;
    if (typeof term === 'string' && typeof value === 'string' && value.trim()) terms.set(term.trim(), value.trim());
  }
  const whole = new Map();
  for (const text of texts || []) {
    if (text?.tokens?.length) continue;
    const source = String(text?.original ?? text?.clean ?? '').trim();
    const value = translations.get(text?.id);
    if (!names.has(source) || typeof value !== 'string' || !value.trim() || value.trim() === source || whole.has(source)) continue;
    whole.set(source, value.trim());
  }
  for (const name of names.keys()) {
    const value = terms.get(name.trim()) || whole.get(name.trim());
    if (value) out.set(name, value);
  }
  return out;
}

// A name translation goes inside "<...>": it must stay one plain line.
function acceptable(name, value) {
  return typeof value === 'string' && value.trim().length > 0 && value.trim() !== name.trim() && value.length <= 60 &&
    !/[<>\\\r\n⟦⟧]/.test(value);
}

// The line's text holds either the protection markers or the raw codes,
// depending on the stage: both are taken out.
function onlyCodes(text) {
  if (typeof text?.clean !== 'string') return false;
  let visible = text.clean;
  for (const { raw, token } of text.tokens || []) {
    for (const piece of [token, raw]) if (typeof piece === 'string' && piece) visible = visible.split(piece).join('');
  }
  return !/\p{L}/u.test(visible.replace(/⟦OT_[^⟧]*⟧/g, ''));
}

// Puts each translated name into the lines' name boxes. Returns how many name
// boxes changed.
function substitute(texts, translations, nameMap) {
  let changed = 0;
  for (const text of texts || []) {
    const tokens = nameTokens(text);
    if (!tokens.length) continue;
    let value = translations.get(text.id);
    // A line holding only the name box ("\n<Name>", the speech on the next
    // line) never goes to the services: it gets its source with the name.
    // The source is the text the services would have got (`clean`, a message
    // block joined into one line), unless that holds protection markers.
    if (typeof value !== 'string' && onlyCodes(text)) {
      value = typeof text.clean === 'string' && !text.clean.includes('⟦OT_') ? text.clean : String(text.original ?? '');
    }
    if (typeof value !== 'string') continue;
    for (const token of tokens) {
      const name = nameOf(token.raw);
      const translated = nameMap.get(name);
      if (!translated || !value.includes(token.raw)) continue;
      const box = token.raw.slice(0, token.raw.length - name.length - 1) + translated.trim() + '>';
      value = value.split(token.raw).join(box);
      changed++;
    }
    if (value !== translations.get(text.id) && value !== String(text.original ?? '') && value !== text.clean) translations.set(text.id, value);
  }
  return changed;
}

module.exports = { TOKEN_TYPE, nameOf, translatable, collect, known, acceptable, substitute };
