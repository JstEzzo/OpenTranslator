'use strict';
// The screen says what a paid AI would have charged for the same translation.
const assert = require('assert');
const { estimate, tokens } = require('../../../src/core/quality/aiCostEstimate');
let pass = 0, fail = 0;
function check(name, fn) {
  try { fn(); pass++; console.log('ok ' + name); } catch (error) { fail++; console.log('FAIL ' + name + ' ' + error.stack); }
}
check('letters and wide characters are counted apart', () => {
  assert.equal(tokens('abcdef'), 2);
  assert.equal(tokens('日本語'), 3);
  assert.equal(tokens('日本 abc'), 4);
});
check('the price is tokens times the table, for the cheapest and the best model', () => {
  const cost = estimate([{ source: 'abcdef', translated: 'abcdefghi' }]);
  assert.equal(cost.inputTokens, 400 + 2 + 8);
  assert.equal(cost.outputTokens, 3 + 8);
  assert.equal(cost.low.usd, Number(((410 * 0.10 + 11 * 0.50) / 1e6).toFixed(6)));
  assert.equal(cost.high.usd, Number(((410 * 4 + 11 * 20) / 1e6).toFixed(6)));
  assert.match(cost.pricesDate, /^\d{4}-\d\d-\d\d$/);
});
check('a repeated line is paid once, and nothing translated gives no estimate', () => {
  const row = { source: 'abcdef', translated: 'abcdefghi' };
  assert.deepEqual(estimate([row, row, { ...row }]), estimate([row]));
  assert.equal(estimate([]), null);
});
console.log(`pass=${pass} fail=${fail}`);
process.exitCode = fail ? 1 : 0;
