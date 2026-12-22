'use strict';
// The same rules dialogic_text_span and edit_dialogic_timeline apply in
// godot_bridge.py when writing a Dialogic timeline: the translation must still
// be read as text, in one line, with the same markup. `prefix` is what comes
// before the text in its line ("- " of a choice, "Name:", or nothing).
const COMMAND = /^(?:#|(?:join|leave|update|if|elif|else|set|label|jump|return|do|call)(?:\s|:|$))/;
const SPEAKER = /^[\p{L}\p{N}_./-]+(?:\s+\([^)\r\n]+\))?:\s+/u;
const MARKUP = /\[[^\]]*\]|\{[^}]*\}|\\./g;

function fits(original, translated, prefix = '') {
  if (/[\r\n\v\f\x1c-\x1e\x85\u2028\u2029\0]/.test(translated) || translated !== translated.trim() || translated.endsWith('\\')) return false;
  if (/#id:\w+$/.test(translated)) return false;
  if (!prefix && (COMMAND.test(translated) || SPEAKER.test(translated) || translated.startsWith('- '))) return false;
  if (prefix === '-' && /\s+\|\s*|\s+\[if\s/.test(translated)) return false;
  if (!/\p{L}/u.test(translated.replace(/\[[^\]]*\]|\{[^}]*\}/g, ''))) return false;
  return JSON.stringify(original.match(MARKUP)) === JSON.stringify(translated.match(MARKUP));
}

// "<one/two/three>" shows one of the options: they are text to translate, and
// only their number must stay. "<br/>", "</b>" and "<a href=...>" are tags.
const OPTIONS = /<([^<>=/]+(?:\/[^<>=/]+)+)>/g;
const maskOptions = text => String(text).replace(OPTIONS, (_, body) => `<options:${body.split('/').length}>`);

module.exports = { fits, maskOptions };
