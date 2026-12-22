'use strict';
// Putting the game's codes back after translation: what is repaired, what is
// refused and what is reported. Planting defects in codeProtector.js showed
// that no other suite noticed when these repairs changed. Synthetic text only.
const assert = require('assert');
const CodeProtector = require('../../../src/core/quality/codeProtector');
const protector = new CodeProtector();
let pass = 0, fail = 0;
const check = (name, fn) => {
  try { fn(); pass++; console.log('ok ' + name); } catch (error) { fail++; console.log('FAIL ' + name + ': ' + error.message); }
};
// Tokens numbered as protect() makes them; M(n) is the marker of token n.
const M = n => `⟦OT_VAR_${n}⟧`;
const tokens = (...raws) => raws.map((raw, id) => ({ id, token: M(id), type: 'VAR', raw }));
const restore = (text, ...raws) => protector.restore(text, tokens(...raws));

check('nothing to protect or restore is returned as it came', () => {
  for (const empty of [null, undefined, '', 7]) assert.deepStrictEqual(protector.protect(empty, 'mz'), { protectedText: empty, tokens: [] });
  assert.deepStrictEqual(protector.restore(null, tokens('[a]')), { restoredText: '', valid: true, missingTokens: [] });
  assert.deepStrictEqual(protector.restore('Olá', []), { restoredText: 'Olá', valid: true, missingTokens: [] });
  assert.deepStrictEqual(protector.restore('Olá', null), { restoredText: 'Olá', valid: true, missingTokens: [] });
});

check('a name kept as it is gets one marker, and a name that is absent gets none', () => {
  const made = protector.protect('Mira waits', 'generic', ['Mira', 'Toren']);
  assert.deepStrictEqual(made.tokens.map(token => token.raw), ['Mira']);
  assert.ok(!made.protectedText.includes('Mira'));
  assert.strictEqual(protector.restore(made.protectedText, made.tokens).restoredText, 'Mira waits');
});

check('the longer of two names is protected first', () => {
  const made = protector.protect('Mira Vale', 'generic', ['Mira', 'Mira Vale']);
  assert.deepStrictEqual(made.tokens.map(token => token.raw), ['Mira Vale']);
});

for (const [open, close] of [['[', ']'], ['{', '}']]) {
  const code = name => open + name + close;
  check(`${code('x')}: one translated name goes back to the game's name`, () => {
    assert.deepStrictEqual(restore(`Olá, ${code('jogador')}!`, code('player')),
      { restoredText: `Olá, ${code('player')}!`, valid: true, missingTokens: [] });
  });
  check(`${code('x')}: the name that is missing is repaired and its neighbour is not touched`, () => {
    assert.strictEqual(restore(`${M(1)} de ${code('jogador')}`, code('player'), code('item')).restoredText, `${code('item')} de ${code('player')}`);
    assert.strictEqual(restore(`${code('player')} tem ${code('objeto')}`, code('player'), code('item')).restoredText, `${code('player')} tem ${code('item')}`);
  });
  check(`${code('x')}: two translated names are not guessed, because the order may have changed`, () => {
    const result = restore(`${code('objeto')} de ${code('jogador')}`, code('player'), code('item'));
    assert.strictEqual(result.valid, false, 'accepted as: ' + result.restoredText);
    assert.ok(result.missingTokens.includes(code('player')) && result.missingTokens.includes(code('item')));
  });
  check(`${code('x')}: a lost name is refused, and other brackets are not taken for it`, () => {
    const lost = restore('Olá!', code('player'));
    assert.strictEqual(lost.valid, false);
    assert.ok(lost.missingTokens.includes(code('player')));
    assert.strictEqual(restore(`Olá ${open === '[' ? '{a}' : '[a]'}`, code('player')).valid, false);
    assert.strictEqual(restore(`${code('player')}!`, code('player'), code('item')).valid, false);
  });
  check(`${code('x')}: a dollar sign in the code is copied as it is`, () => {
    assert.strictEqual(restore(`Custa ${code('preço')}`, code("$&$'")).restoredText, `Custa ${code("$&$'")}`);
  });
}

check('a code without brackets is never invented', () => {
  const result = restore('Restam [vida]', '\\V[1]');
  assert.strictEqual(result.valid, false);
  assert.strictEqual(result.restoredText, 'Restam [vida]');
});

check('a repeated code has to come back as many times as it left', () => {
  assert.strictEqual(restore(`${M(0)} e ${M(1)}`, '\\V[1]', '\\V[1]').valid, true);
  const once = restore(`só ${M(0)}`, '\\V[1]', '\\V[1]');
  assert.strictEqual(once.valid, false);
  assert.deepStrictEqual(once.missingTokens, ['\\V[1]']);
});

check('a marker the text never had is refused and named', () => {
  const result = restore(`${M(0)} ${M(9)}`, '\\V[1]');
  assert.strictEqual(result.valid, false);
  assert.deepStrictEqual(result.missingTokens, [M(9)]);
});

console.log(`pass=${pass} fail=${fail}`);
process.exitCode = fail ? 1 : 0;
