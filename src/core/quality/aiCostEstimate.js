'use strict';
// What a paid AI would charge to translate the same lines once. It is only
// arithmetic for the screen: nothing is sent anywhere and no AI is used.
//
// Prices: US dollars per million tokens, standard rate, read on 2026-12-26 at
// https://platform.claude.com/docs/en/about-claude/pricing
const PRICES_DATE = '2026-12-26';
const CHEAPEST = { name: 'Claude Haiku 5.5', input: 0.10, output: 0.50 };
const BEST = { name: 'Claude Opus 5.6', input: 4, output: 20 };

// Assumptions of ours, not published numbers: a token holds about 3 letters
// of a spaced language, and a Chinese, Japanese or Korean character is about
// one token. Lines travel 50 at a time, with 400 tokens of instructions per
// request and 8 tokens around each line, on the way out and on the way back.
const LETTERS_PER_TOKEN = 3;
const LINES_PER_REQUEST = 50, INSTRUCTIONS = 400, PER_LINE = 8;
const WIDE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\u3000-\u303F\uFF00-\uFFEF]/gu;

function tokens(text) {
  const wide = (text.match(WIDE) || []).length;
  return wide + Math.ceil((text.length - wide) / LETTERS_PER_TOKEN);
}

// entries: [{ source, translated }] as written to the game. A repeated line
// is paid once.
function estimate(entries) {
  const lines = new Map();
  for (const { source, translated } of entries) if (source && translated && !lines.has(source)) lines.set(source, translated);
  if (!lines.size) return null;
  let input = Math.ceil(lines.size / LINES_PER_REQUEST) * INSTRUCTIONS, output = 0;
  for (const [source, translated] of lines) {
    input += tokens(source) + PER_LINE;
    output += tokens(translated) + PER_LINE;
  }
  const price = model => ({ model: model.name, usd: Number(((input * model.input + output * model.output) / 1e6).toFixed(6)) });
  return { lines: lines.size, inputTokens: input, outputTokens: output, low: price(CHEAPEST), high: price(BEST), pricesDate: PRICES_DATE };
}

module.exports = { estimate, tokens };
