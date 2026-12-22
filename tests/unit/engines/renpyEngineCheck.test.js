'use strict';
// 2026-12-20: a Ren'Py translation listed no written file, and nothing tested
// whether the engine could read it. Synthetic game; OT_RENPY_GAME=<folder of a
// Ren'Py game> also runs that game's engine, with synthetic scripts only.
const assert = require('assert');
const fs = require('fs'), os = require('os'), path = require('path');
const Check = require('../../../src/engines/renpy/engineCheck');
const Adapter = require('../../../src/engines/renpy/renpyAdapter');

let pass = 0, fail = 0;
async function test(name, run) {
  try { await run(); pass++; console.log('  ok   ' + name); } catch (error) { fail++; console.log('  FAIL ' + name + ': ' + error.stack); }
}
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'ot-rpcheck-test-'));
function game(name, body) {
  const dir = path.join(temp, name);
  for (const folder of ['lib', 'renpy', 'game/tl/pt_BR']) fs.mkdirSync(path.join(dir, folder), { recursive: true });
  for (const file of ['Demo.exe', 'Demo.py', 'Other.exe']) fs.writeFileSync(path.join(dir, file), '');
  fs.writeFileSync(path.join(dir, 'game/script.rpy'), 'label start:\n    "Hello there."\n');
  if (body) fs.writeFileSync(path.join(dir, 'game/tl/pt_BR/strings.rpy'), body);
  return dir;
}
const GOOD = 'translate pt_BR strings:\n\n    old "Hello there."\n    new "Ola."\n';
let problems = [];
const accept = async (exe, dir) => {
  const folder = path.join(dir, 'game/tl/pt_BR');
  for (const name of fs.readdirSync(folder)) fs.writeFileSync(path.join(folder, name + 'c'), '');
  fs.writeFileSync(path.join(dir, 'ot-lines.json'), JSON.stringify({ checked: 1, problems }));
  return { code: 0 };
};

(async () => {
  await test('the translation goes through the game engine in a temporary folder, without the game scripts', async () => {
    const dir = game('Good', GOOD); let seen;
    const result = await Check.run(dir, { tempDir: temp, run: async (exe, folder) => {
      seen = { exe: path.basename(exe), folder, script: fs.readFileSync(path.join(folder, 'game/script.rpy'), 'utf8') };
      return accept(exe, folder);
    } });
    assert.deepStrictEqual([result.ok, result.status, result.files], [true, 'RENPY_SCRIPTS_ACCEPTED', 1]);
    assert.strictEqual(seen.exe, 'Demo.exe');
    assert.ok(!seen.script.includes('Hello'));
    assert.ok(!fs.existsSync(seen.folder), 'the temporary folder is gone');
    assert.deepStrictEqual(fs.readdirSync(path.join(dir, 'game/tl/pt_BR')), ['strings.rpy']);
  });

  await test('refused lines are named by place, never by their text', async () => {
    const result = await Check.run(game('Bad', GOOD), { tempDir: temp, run: async (exe, folder) => {
      fs.writeFileSync(path.join(folder, 'errors.txt'), 'File "game/tl/pt_BR/strings.rpy", line 4: expected string\n    new "secret words\n');
      return { code: 1 };
    } });
    assert.deepStrictEqual([result.ok, result.status, result.errors], [false, 'RENPY_SCRIPT_ERRORS', [{ file: 'strings.rpy', line: 4 }]]);
    assert.ok(!JSON.stringify(result).includes('secret') && /strings\.rpy, linha 4/.test(Check.describe(result)));
  });

  await test('an engine that stops early, or a game without translation, is never "all right"', async () => {
    assert.strictEqual((await Check.run(game('Early', GOOD), { tempDir: temp, run: async () => ({ code: 0 }) })).ok, false);
    assert.strictEqual((await Check.run(game('None'), { tempDir: temp, run: accept })).status, 'RENPY_NO_TRANSLATION');
    assert.strictEqual(Check.findEngine(temp), null);
  });

  await test('a line that only fails when shown is a problem too', async () => {
    problems = [['strings.rpy', 4, 'percent']];
    const result = await Check.run(game('Shown', GOOD), { tempDir: temp, run: accept });
    problems = [];
    assert.deepStrictEqual([result.ok, result.status], [false, 'RENPY_SCRIPT_ERRORS']);
    assert.match(Check.describe(result), /linha 4 \(sinal %\)/);
  });

  await test('"%" of a translation follows its original', async () => {
    const heal = require('../../../src/engines/renpy/renpyCommon').healRenpyVariables;
    for (const [original, translated, expected] of [
      ['97 percent of them fail.', '97% deles falham.', '97 por cento deles falham.'],
      ['97 percent of them fail.', '97%deles falham.', '97 por cento deles falham.'],
      ['A 50%% discount.', 'Um desconto de 50%.', 'Um desconto de 50%%.'],
      ['A 50%% discount.', '50% de desconto.', '50%% de desconto.'],
      ['A 50%% discount.', '50%% de desconto.', '50%% de desconto.'],
      ['50% off', '50% de desconto', '50% de desconto'],
      ['%(name)s has %d%%', '%(name)s tem %d%', '%(name)s tem %d%%'],
      ['%d percent', '%d %', '%d por cento'],
      ['%s wins', '%s vence', '%s vence'],
      ['Is it {i}you{/i} there?', 'E {/i} {i} voce ali?', 'E voce ali?'],
      ['Is it {i}you{/i} there?', 'E {i}voce{/i} ali?', 'E {i}voce{/i} ali?'],
      ['{b}A {i}b{/i}{/b}', '{b}A {i}b{/i}{/b}', '{b}A {i}b{/i}{/b}'],
      ['{color=#f00}Red{/color} {w}now', '{color=#f00}Vermelho{/color} {w}agora', '{color=#f00}Vermelho{/color} {w}agora']
    ]) assert.strictEqual(heal(original, translated), expected, original + ' <- ' + translated);
  });

  await test('the adapter says which files it wrote', async () => {
    const dir = game('Apply');
    const adapter = new Adapter(), { texts } = await adapter.extract(dir, {});
    assert.ok(texts.length);
    const result = await adapter.apply(dir, texts, new Map(texts.map(text => [text.id, 'Ola pessoal.'])), {});
    assert.ok(result.success, result.error);
    assert.ok(result.modifiedFiles.length >= 4 && result.modifiedFiles.every(file => fs.existsSync(file)));
  });

  if (process.env.OT_RENPY_GAME) {
    await test('the real engine accepts a good file and refuses a broken one', async () => {
      for (const [body, status] of [[GOOD, 'RENPY_SCRIPTS_ACCEPTED'], [GOOD.replace('"Ola."', '"Ola.'), 'RENPY_SCRIPT_ERRORS'],
        [GOOD.replace('Ola.', '97% deles.'), 'RENPY_SCRIPT_ERRORS'], [GOOD.replace('Ola.', '{i}Ola{/b}.'), 'RENPY_SCRIPT_ERRORS'],
        [GOOD.replace('Hello', '9% down').replace('Ola.', '9% deles.'), 'RENPY_SCRIPTS_ACCEPTED']]) {
        const dir = fs.mkdtempSync(path.join(temp, 'real-')), real = process.env.OT_RENPY_GAME, engine = Check.findEngine(real);
        fs.mkdirSync(path.join(dir, 'game/tl/pt_BR'), { recursive: true });
        for (const name of ['lib', 'renpy', engine.exe, engine.script]) fs.cpSync(path.join(real, name), path.join(dir, name), { recursive: true });
        fs.writeFileSync(path.join(dir, 'game/tl/pt_BR/strings.rpy'), body);
        const result = await Check.run(dir, { tempDir: temp });
        assert.strictEqual(result.status, status, JSON.stringify(result));
      }
    });
  }
  fs.rmSync(temp, { recursive: true, force: true, maxRetries: 5 });
  console.log(`pass=${pass} fail=${fail}`);
  process.exitCode = fail ? 1 : 0;
})();
