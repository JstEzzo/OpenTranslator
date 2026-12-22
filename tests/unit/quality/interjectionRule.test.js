'use strict';
// Audit 2026-12-15: interjections and sounds read the same in Portuguese and
// came back unchanged from every service, waiting for a second opinion.
// They are recognised before sending; words with a translation still go.
const assert = require('assert');
global.log = () => {};
const CoverageGuarantor = require('../../../src/core/quality/coverageGuarantor');
const guarantor = new CoverageGuarantor();
const reason = text => guarantor.exclusionReason({ id: 'x', clean: text, original: text, type: 'dialogue', tokens: [] });

let pass = 0, fail = 0;
function check(name, fn) {
  try { fn(); pass++; console.log('  ok  ', name); }
  catch (error) { fail++; console.log('  FAIL', name, '\n       ', error.message); }
}

check('sounds with no translation are not sent', () => {
  for (const text of ['Hmm...', 'Ha, ha, ha!', 'Hahaha!', 'Ugh!', 'Mmm... mhm.', 'Aaah!', 'Zzz...', '[mc]: Hmm?', 'Oh, oh!', 'Nnngh...', 'Heh.'])
    assert.strictEqual(reason(text), 'INTERJECTION', text);
});
check('words that have a translation, and sentences, still go to the services', () => {
  for (const text of ['Wow!', 'Ouch!', 'Hey!', 'Oh no!', 'Um, okay.', 'Huh?', 'Hi there', 'Ho ho ho, Merry Christmas!', 'Ah, I see.', 'Who?', 'Hm, 5 coins.'])
    assert.notStrictEqual(reason(text), 'INTERJECTION', text);
});
check('a sound in another script is not taken for an interjection', () => {
  assert.notStrictEqual(reason('\u3042\u3042\u2026'), 'INTERJECTION');
});
console.log(`pass=${pass} fail=${fail}`);
process.exitCode = fail ? 1 : 0;
