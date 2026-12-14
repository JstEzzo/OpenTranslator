'use strict';
// Lines that differ only in a number reuse one translation; codes, singular
// "1", ambiguous or conflicting translations never make a template.
const assert = require('assert');
const N = require('../../src/core/numberTemplate');
let pass = 0;
const check = (name, fn) => { fn(); pass++; console.log('  ok  ', name); };

check('a learned line fills the same line with other numbers', () => {
  const m = new Map();
  assert.ok(N.learn(m, 'You got 5 coins.', 'Você ganhou 5 moedas.'));
  assert.strictEqual(N.fill(m, 'You got 12 coins.'), 'Você ganhou 12 moedas.');
  assert.ok(N.learn(m, 'Floor 3, room 7', 'Sala 7 do andar 3'));
  assert.strictEqual(N.fill(m, 'Floor 9, room 12'), 'Sala 12 do andar 9', 'numbers follow their slot, not their order');
  assert.strictEqual(N.fill(m, 'You got coins.'), null, 'a line with no number is not a template');
});
check('numbers inside game codes stay as they are', () => {
  const m = new Map();
  assert.ok(N.learn(m, '\\C[2]Day 3\\C[0] begins.', '\\C[2]Dia 3\\C[0] começa.'));
  assert.strictEqual(N.fill(m, '\\C[2]Day 14\\C[0] begins.'), '\\C[2]Dia 14\\C[0] começa.');
  assert.strictEqual(N.fill(m, '\\C[5]Day 14\\C[0] begins.'), null, 'another code is another template');
  assert.strictEqual(N.templateOf('⟦T0⟧ HP'), null, 'a protected token is not a number');
});
check('singular, repeated, missing or conflicting numbers make no template', () => {
  const m = new Map();
  assert.ok(!N.learn(m, 'You got 1 coins.', 'Você ganhou 1 moeda.'), 'singular source');
  assert.ok(N.learn(m, 'You got 5 coins.', 'Você ganhou 5 moedas.'));
  assert.strictEqual(N.fill(m, 'You got 1 coins.'), null, 'never filled with 1');
  assert.ok(!N.learn(new Map(), '5 of 5 done', '5 de 5 feitos'), 'repeated number');
  assert.ok(!N.learn(new Map(), 'Wait 5 sec', 'Espere um pouco'), 'number gone from the translation');
  const c = new Map();
  N.learn(c, 'Gold: 20', 'Ouro: 20');
  N.learn(c, 'Gold: 30', 'Dinheiro: 30');
  assert.strictEqual(N.fill(c, 'Gold: 40'), null, 'two different translations: neither is trusted');
});
console.log(`pass=${pass} fail=0`);
