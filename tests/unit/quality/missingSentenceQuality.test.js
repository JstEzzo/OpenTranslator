'use strict';
const assert = require('node:assert');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { resolvePythonBinary } = require('../../../src/utils/pythonResolver');
const quality = require('../../../src/core/quality/translationQuality');
let pass = 0;

// An output that silently drops the second sentence must not be approved.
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
console.log('pass=' + pass + ' fail=0');
