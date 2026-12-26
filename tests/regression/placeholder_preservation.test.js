// Game codes survive protect and restore, with the same CodeProtector the translation uses.
const assert = require('assert');
const CodeProtector = require('../../src/core/quality/codeProtector');

const samples = [
  ['renpy', 'Hello [player_name], cash [cash], {i}italic{/i}', ['[player_name]', '[cash]', '{i}', '{/i}']],
  ['unity', '<color=#ff0000>Critical!</color> {0} took {1} damage', ['<color=#ff0000>', '</color>', '{0}', '{1}']],
  ['unreal', 'Player {0} acquired {ItemName}', ['{0}', '{ItemName}']],
  ['godot', 'Score: %d, Player: %s', ['%d', '%s']],
  ['rpgmaker', 'Hero \\N[1] received \\V[10] Gold \\C[2]', ['\\N[1]', '\\V[10]', '\\C[2]']]
];

for (const [engine, input, codes] of samples) {
  const protector = new CodeProtector(engine);
  const { protectedText, tokens } = protector.protect(input, engine);
  for (const code of codes) assert(!protectedText.includes(code), `${engine} sends the code ${code} to the translator`);
  const back = protector.restore(protectedText, tokens);
  assert.strictEqual(back.valid, true, engine);
  assert.strictEqual(back.restoredText, input, engine);
  assert.strictEqual(protector.restore(protectedText.replace(tokens[0].token, ''), tokens).valid, false, `${engine}: a lost code must be noticed`);
  console.log(`  ✓ ${engine}: ${codes.length} codes`);
}

// The self-test must look at that same protector: break it, and the self-test must fail.
const SelfTest = require('../../src/core/jobs/selfTest');
const check = name => SelfTest.runAll().checks.find(item => item.component === name);
assert.strictEqual(check('Game code protection').status, 'PASS');
const restore = CodeProtector.prototype.restore;
CodeProtector.prototype.restore = text => ({ restoredText: text, valid: true, missingTokens: [] });
try { assert.strictEqual(check('Game code protection').status, 'FAIL'); } finally { CodeProtector.prototype.restore = restore; }
console.log('  ✓ the self-test notices a broken protector');

const Breaker = require('../../src/core/providers/globalCircuitBreaker');
assert.strictEqual(check('Pause after rate limit').status, 'PASS');
const recordError = Breaker.prototype.recordError;
Breaker.prototype.recordError = () => {};
try { assert.strictEqual(check('Pause after rate limit').status, 'FAIL'); } finally { Breaker.prototype.recordError = recordError; }
assert(!Breaker.getInstance().providers.has('selftest'), 'the self-test must not touch the real pauses');
console.log('  ✓ the self-test notices a breaker that does not pause');
