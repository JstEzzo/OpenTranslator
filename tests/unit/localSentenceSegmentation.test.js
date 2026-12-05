'use strict';
const assert = require('node:assert');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { resolvePythonBinary } = require('../../src/utils/pythonResolver');
const quality = require('../../src/core/translationQuality');
let pass = 0;

// A Marian output that silently drops the second sentence must not be approved.
for (const [source, target] of [
  ['こんにちは、旅人さん。今日はいい天気ですね。', 'Olá, viajante.'],
  ['村へようこそ。ゆっくりしていってね。宿屋は北にあるよ。', 'Bem-vindo à aldeia. A pousada fica ao norte.'],
  ['你好，旅行者。今天天气很好。', 'Olá, viajante.']
]) {
  const result = quality.inspect(source, target, 'pt-BR');
  assert(result.issues.includes('MISSING_SENTENCE'), source + ' -> ' + target);
  pass++;
}
// Complete translations, single sentences and terse but complete output stay valid.
for (const [source, target] of [
  ['こんにちは、旅人さん。今日はいい天気ですね。', 'Olá, viajante. Hoje o tempo está bom.'],
  ['はい。いいえ。', 'Sim. Não.'],
  ['えっ!?本当に', 'O quê!? Sério'],
  ['こんにちは。', 'Olá.'],
  ['村人', 'Aldeão'],
  ['ありがとう。また来てね。', 'Obrigado por tudo e volte sempre que quiser'],
  ['Hello there. How are you?', 'Olá. Como vai?']
]) {
  const result = quality.inspect(source, target, 'pt-BR');
  assert(!result.issues.includes('MISSING_SENTENCE'), source + ' -> ' + target + ' ' + result.issues);
  pass++;
}
const retry = require('node:fs').readFileSync(path.join(__dirname, '../../src/translation/localTranslation.js'), 'utf8');
assert(/'MISSING_SENTENCE'/.test(retry), 'MISSING_SENTENCE must be retryable in the local Marian recovery pass');
pass++;
console.log('pass=' + pass + ' fail=0');

const result = spawnSync(resolvePythonBinary(), ['-B', path.join(__dirname, 'localSentenceSegmentation.test.py')],
  { encoding: 'utf8', windowsHide: true, timeout: 30000 });
process.stdout.write(result.stdout || '');
process.stderr.write(result.stderr || '');
if (result.error) console.error(result.error);
if (result.status !== 0) process.exitCode = 1;
