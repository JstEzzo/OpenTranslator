'use strict';
// 2026-12-20: one Dialogic line that could not be written made the whole
// translation of a game fail after every text was translated. Synthetic texts.
const assert = require('assert');
const fs = require('fs'), os = require('os'), path = require('path');
const { spawnSync } = require('child_process');
const { fits } = require('../../../src/engines/godot/dialogicLine');
const GodotAdapter = require('../../../src/engines/godot/godotAdapter');
const { resolvePythonBinary } = require('../../../src/utils/pythonResolver');

let pass = 0, fail = 0;
function test(name, run) {
  try { run(); pass++; console.log('  ok   ' + name); } catch (error) { fail++; console.log('  FAIL ' + name + ': ' + error.message); }
}
// What the bridge itself says of each [line, translation]: null when it refuses.
function bridge(cases) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ot-dtl-'));
  const code = `import sys, json, re
sys.path.insert(0, sys.argv[1])
import godot_bridge as B
out = []
for line, value in json.load(sys.stdin):
    span = B.dialogic_text_span(line)
    new = line[:span[0]] + value + line[span[1]:]
    out.append([line[slice(*span)], line[:span[0]].strip(), B.dialogic_text_span(new) == (span[0], span[0] + len(value))])
print(json.dumps(out))`;
  try {
    const done = spawnSync(resolvePythonBinary(), ['-c', code, path.resolve(__dirname, '../../../src/engines/godot')],
      { input: JSON.stringify(cases), encoding: 'utf8', cwd: dir, env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONDONTWRITEBYTECODE: '1' }, windowsHide: true });
    assert.strictEqual(done.status, 0, done.stderr);
    return JSON.parse(done.stdout);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

const CASES = [
  ['Guard: Who is there? #id:1a', 'Quem vem la?', 'Who is there?', 'Guard:'],
  ['Guard: Who is there? #id:1a', 'Aviso: quem vem la?', 'Who is there?', 'Guard:'],
  ['- Open the door #id:2b', 'Aviso: abrir a porta', 'Open the door', '-'],
  ['- Open the door | [if {Key}] #id:2c', 'Abrir | a porta', 'Open the door', '-'],
  ['The night is cold.#id:3', 'A noite esta fria.', 'The night is cold.', ''],
  ['The night is cold.', 'Nota: a noite esta fria.', 'The night is cold.', ''],
  ['Go now.', 'if agora', 'Go now.', ''],
  ['Go now.', 'Va agora. #id:9', 'Go now.', '']
];
test('the line id is not sent to the translator, and both sides agree on what can be written', () => {
  const found = bridge(CASES.map(([line, value]) => [line, value]));
  CASES.forEach(([line, value, text, prefix], i) => {
    assert.strictEqual(found[i][0], text, line);
    assert.strictEqual(found[i][1], prefix, line);
    assert.strictEqual(fits(text, value, prefix), found[i][2], `${line} <- ${value}`);
  });
  assert.deepStrictEqual(found.map(row => row[2]), [true, true, true, false, true, false, false, false]);
});

test('the options of <a/b/c> are text; their number and the real tags must stay', () => {
  const adapter = new GodotAdapter();
  const row = original => ({ format: 'godot_pck_dialogic', original, linePrefix: 'Guard:' });
  assert.deepStrictEqual(adapter.refusedTranslation(row('Bring <wood/raw stone>.'), 'Traga <madeira/pedra bruta>.'), []);
  assert.deepStrictEqual(adapter.refusedTranslation(row('Bring <wood/raw stone>.'), 'Traga <madeira>.'), ['MISSING_PLACEHOLDER']);
  assert.deepStrictEqual(adapter.refusedTranslation(row('Line<br/>two'), 'Linha dois'), ['MISSING_PLACEHOLDER']);
  assert.deepStrictEqual(adapter.refusedTranslation({ format: 'godot_runtime', original: 'a' }, 'b'), []);
});

// "Si" is the translation of one line and the original of another.
const ROWS = [['Yes', 'Si'], ['Si', 'Sim'], ['Yes', 'Si']].map(([original, translated], rowIndex) =>
  ({ id: 'r' + rowIndex, file: 'game.pck', subPath: 'a.dtl', rowIndex, original, clean: original, translated }));
const check = written => require('../../../src/core/backup/applyVerifier').verifyApplied({
  adapter: { extract: async () => ({ texts: ROWS.map((row, i) => ({ ...row, original: written[i], clean: written[i], translated: undefined })) }) },
  targetDir: '.', texts: ROWS.map(({ translated, ...row }) => row), translations: new Map(ROWS.map(row => [row.id, row.translated]))
});

test('the pipeline asks the adapter before applying, so one line never stops the others', () => {
  const source = fs.readFileSync(path.resolve(__dirname, '../../../src/core/translationPipeline.js'), 'utf8');
  assert.ok(source.indexOf('refusedTranslation') > 0 && source.indexOf('refusedTranslation') < source.indexOf('await adapter.apply('));
});

(async () => {
  const right = await check(['Si', 'Sim', 'Si']), wrong = await check(['Si', 'Si', 'Sim']);
  test('the check after applying compares each row with its own place', () => {
    assert.deepStrictEqual([right.verified, right.present, right.missing, right.stillOriginal], [true, 3, 0, 0]);
    assert.deepStrictEqual([wrong.verified, wrong.missing], [false, 2]);
  });
  console.log(`pass=${pass} fail=${fail}`);
  process.exitCode = fail ? 1 : 0;
})();
