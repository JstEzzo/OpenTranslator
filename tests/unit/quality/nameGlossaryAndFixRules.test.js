'use strict';
// Audit 2026-12-14: names are translated first and used as glossary terms for
// the rest of the job; regex correction rules run on every translation before
// the game is written, without touching protected markers. Synthetic texts only.
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const NameGlossary = require('../../../src/translation/nameGlossary');
const FixRules = require('../../../src/translation/fixRules');

let pass = 0, fail = 0;
function check(name, fn) {
  try { fn(); pass++; console.log('  ok  ', name); } catch (error) { fail++; console.error('FAIL', name, error); }
}

const rows = [
  { id: 'a1', category: 'actors.name', clean: 'Aria' },
  { id: 'a2', category: 'actors.name', clean: 'Bram' },            // never mentioned elsewhere
  { id: 'i1', category: 'items.name', clean: 'Moon Key' },
  { id: 's1', category: 'skills.name', clean: 'Heal' },            // skills are common words: left out
  { id: 'm1', category: 'map.name', clean: 'Old Harbor' },
  { id: 'd1', category: 'event.dialogue', clean: 'Aria found the Moon Key at Old Harbor.' },
  { id: 'd2', category: 'event.dialogue', clean: 'Heal me, please.' },
  { id: 'x1', category: 'actors.name', clean: 'A\\N[1]' },         // codes are not names
];

check('only names mentioned in other lines become candidates', () => {
  assert.deepStrictEqual(NameGlossary.candidates(rows).map(r => r.id).sort(), ['a1', 'i1', 'm1']);
});

check('a name already in the user glossary is not translated again', () => {
  assert.deepStrictEqual(NameGlossary.candidates(rows, [{ term: 'aria', translation: 'Ária' }]).map(r => r.id).sort(), ['i1', 'm1']);
});

check('translated names become glossary entries; unchanged or empty ones do not', () => {
  const names = NameGlossary.candidates(rows);
  const translated = new Map([['a1', 'Aria'], ['i1', 'Chave da Lua'], ['m1', '']]);
  assert.deepStrictEqual(NameGlossary.entries(names, translated), [{ term: 'Moon Key', translation: 'Chave da Lua' }]);
});

check('fix rules change plain text and never a protected marker', () => {
  const rules = FixRules.compile([{ pattern: 'Senhorita', replacement: 'Dona' }, { pattern: 'OT_VAR', replacement: 'BROKEN' }]);
  assert.strictEqual(FixRules.applyToText('Senhorita ⟦OT_VAR_0⟧, Senhorita!', rules), 'Dona ⟦OT_VAR_0⟧, Dona!');
});

check('an invalid rule is skipped; global and per-game files both load', () => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'ot-fixrules-'));
  try {
    const game = path.join(data, 'game');
    fs.writeFileSync(path.join(data, 'fix-rules.json'), JSON.stringify([{ pattern: '(', replacement: 'x' }, { pattern: '\\bvc\\b', replacement: 'você', flags: 'gi' }]));
    fs.mkdirSync(path.join(data, 'fix-rules'));
    const hash = require('crypto').createHash('sha256').update(path.resolve(game)).digest('hex');
    fs.writeFileSync(path.join(data, 'fix-rules', hash + '.json'), JSON.stringify([{ pattern: 'Yu\\b', replacement: 'Yuu' }]));
    const rules = FixRules.load(data, game);
    assert.strictEqual(rules.length, 2);
    const map = new Map([['1', 'VC viu o Yu?'], ['2', 'nada aqui']]);
    assert.strictEqual(FixRules.applyAll(map, rules), 1);
    assert.strictEqual(map.get('1'), 'você viu o Yuu?');
  } finally { fs.rmSync(data, { recursive: true, force: true }); }
});

console.log(`pass=${pass} fail=${fail}`);
if (fail) process.exitCode = 1;
