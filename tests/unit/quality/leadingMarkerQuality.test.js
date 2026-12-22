'use strict';
// A leading marker symbol read by plugins ("%name", "#speed", "$self") must
// survive translation; a translation that drops it is rejected by QA.
const assert = require('node:assert/strict');
const Q = require('../../../src/core/quality/translationQuality');
const issues = (o, t) => { const r = Q.inspect(o, t, 'pt-BR'); return Array.isArray(r) ? r : r.issues; };

let pass = 0, fail = 0;
function check(name, fn) { try { fn(); pass++; console.log('  ok   ' + name); } catch (e) { fail++; console.log('  FAIL ' + name + '\n       ' + e.message); } }

check('a translation that drops the leading marker is rejected', () => {
  for (const [o, t] of [['%敵のイベントID', 'ID do evento inimigo'], ['#速度', 'Velocidade'], ['$自分用', 'Para mim'], ['!!隠し', 'Oculto']])
    assert.ok(issues(o, t).includes('LOST_LEADING_MARKER'), o);
});
check('a translation that keeps it, and texts without a marker, pass', () => {
  assert.deepEqual(issues('%敵のイベントID', '%ID do evento inimigo'), []);
  assert.deepEqual(issues('#速度', '#Velocidade'), []);
  assert.ok(!issues('こんにちは', 'Olá').includes('LOST_LEADING_MARKER'));
  assert.ok(!issues('! 注意', 'Atenção').includes('LOST_LEADING_MARKER'), 'a symbol followed by a space is punctuation');
});

check('a full-width leading symbol (※ ＃ ＊) that became its ASCII lookalike is put back', () => {
  assert.equal(Q.normalize('※デバッグ用', '*Para depuração', 'pt-BR'), '※Para depuração');
  assert.equal(Q.normalize('※デバッグ用', '* For debugging', 'en'), '※ For debugging');
  assert.equal(Q.normalize('＃メモ', '# Nota', 'pt-BR'), '＃ Nota');
  assert.equal(Q.normalize('普通の文', '*Normal', 'pt-BR'), '*Normal', 'no symbol in the original: left alone');
  assert.equal(Q.normalize('%共通', '%Comum', 'pt-BR'), '%Comum', 'ASCII markers are unchanged');
});

// Audit 2026-12-21: these answers were rejected whole and the text stayed
// in the original language (50 texts over 26 real jobs).
check('a lost marker whose place is certain is put back', () => {
  for (const [o, t, want] of [['%敵のID', 'ID do inimigo', '%ID do inimigo'], ['#速度', 'Velocidade', '#Velocidade'],
    ['!!隠し', ' Oculto', ' !!Oculto'], ['#速度', '＃Velocidade', '#Velocidade'],
    ['*sigh*', 'suspiro', '*suspiro*'], ['*sigh*', 'suspiro*', '*suspiro*']]) {
    assert.equal(Q.normalize(o, t, 'pt-BR'), want);
    assert.deepEqual(issues(o, want), []);
  }
});
check('a marker whose place is not certain is left alone and still rejected', () => {
  for (const [o, t] of [['*sigh* well', 'suspiro bem'], ['#速度', 'Velocidade #2']]) {
    assert.equal(Q.normalize(o, t, 'pt-BR'), t);
    assert.ok(issues(o, t).includes('LOST_LEADING_MARKER'), o);
  }
});
check('a value the game fills in (%1) or a number (+10) may move, but not vanish', () => {
  assert.deepEqual(issues('%1 took damage', 'Dano em %1'), []);
  assert.deepEqual(issues('+10 attack', 'Ataque +10'), []);
  assert.equal(Q.normalize('%1 took damage', 'Dano sofrido', 'pt-BR'), 'Dano sofrido');
  assert.ok(issues('%1 took damage', 'Dano sofrido').includes('LOST_LEADING_MARKER'));
  assert.ok(issues('%1 took damage', 'Dano em %12').includes('LOST_LEADING_MARKER'));
});

console.log(`pass=${pass} fail=${fail}`);
process.exitCode = fail ? 1 : 0;
