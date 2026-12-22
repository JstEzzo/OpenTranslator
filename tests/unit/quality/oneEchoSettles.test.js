'use strict';
// Audit 2026-12-15 (Summertime Saga): Bing gave back 5650 texts unchanged;
// each waited for a second opinion, and with Google paused only Papago (about
// a text a second) answered. One Latin word given back unchanged is settled at
// once; code-like tokens are not sent at all. Synthetic texts only.
const assert = require('assert');
global.log = () => {};
const { translateRotating } = require('../../../src/translation/providerRotation');
const { settlesOnOneEcho } = require('../../../src/core/quality/scriptDetector');
const CoverageGuarantor = require('../../../src/core/quality/coverageGuarantor');

(async () => {
  let pass = 0;
  const check = async (name, fn) => { await fn(); pass++; console.log('  ok   ' + name); };

  await check('one Latin word given back unchanged waits for no other service', async () => {
    const rows = [{ id: 'name', clean: 'Hmm!' }, { id: 'var', clean: '⟦OT_RENPY_VAR_0⟧... Ah-' },
      { id: 'ja', clean: '\u3053\u3093\u306b\u3061\u306f' }, { id: 'line', clean: 'Good morning, everyone.' }];
    const askedPapago = [];
    const result = await translateRotating(rows, async (group, provider) => {
      const out = new Map(); out.unchangedIds = [];
      for (const row of group) {
        if (provider === 'bing') out.unchangedIds.push(row.id);
        else { askedPapago.push(row.id); out.set(row.id, 'PT ' + row.id); }
      }
      return out;
    }, { providers: ['bing', 'papago'], tailBudgetMs: Number.POSITIVE_INFINITY });
    assert.deepStrictEqual([...result.echoedIds].sort(), ['name', 'var']);
    assert.deepStrictEqual(askedPapago.sort(), ['ja', 'line'], 'Papago gets only what still needs it');
    assert.strictEqual(result.get('ja'), 'PT ja');
    assert.strictEqual(result.get('line'), 'PT line');
  });

  await check('only one word outside codes, in Latin letters, settles', async () => {
    for (const text of ['Ah!', 'Mia.', '[mc.name]?', '\\N[1]...!', '...']) assert.ok(settlesOnOneEcho(text), text);
    for (const text of ['Mmm... yeah...', 'Mia Smith']) assert.ok(settlesOnOneEcho(text), text);
    for (const text of ['I will wait for you at the station.', 'Where are you going now?', '\u3042\u3063!', '\u5c0f\u3055\u306a']) assert.ok(!settlesOnOneEcho(text), text);
  });

  await check('a code-like token is not sent to the services', async () => {
    const guarantor = new CoverageGuarantor();
    const reason = clean => guarantor.exclusionReason({ id: 'x', clean, original: clean, type: 'dialogue', tokens: [] });
    for (const text of ['kitchen_room.door', 'mod.attr_2', '__init__', '1.2.3-beta.4', 'v2.0.1', 'img2Bg', 'bg01night']) assert.strictEqual(reason(text), 'TECHNICAL_TOKEN', text);
    for (const text of ['Hello.', 'Mr. Smith', 'OK', 'e.g. this one', 'Loading...', 'Room 2', 'R2D2', 'mp3', 'Level5']) assert.notStrictEqual(reason(text), 'TECHNICAL_TOKEN', text);
  });

  console.log(`pass=${pass} fail=0`);
})().catch(error => { console.error(error); console.log('pass=0 fail=1'); process.exit(1); });
