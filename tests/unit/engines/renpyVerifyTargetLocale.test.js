'use strict';
// Audit 2026-12-15: a Ren'Py translation is written to game/tl/pt_BR and the
// game's scripts stay untouched. The check after applying re-read the
// scripts and reported almost every translation missing. Synthetic game.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
global.log = () => {};
const RenpyAdapter = require('../../../src/engines/renpy/renpyAdapter');
const { verifyApplied } = require('../../../src/core/backup/applyVerifier');

let pass = 0, fail = 0;
async function check(name, fn) {
  try { await fn(); pass++; console.log('  ok  ', name); }
  catch (error) { fail++; console.log('  FAIL', name, '\n       ', error.message); }
}

(async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ot-renpy-verify-'));
  const game = path.join(root, 'game');
  fs.mkdirSync(game, { recursive: true });
  fs.writeFileSync(path.join(root, 'Demo.exe'), '');
  fs.writeFileSync(path.join(game, 'script.rpy'), [
    'define e = Character("Eileen")',
    'label start:',
    '    "The station is closed tonight."',
    '    e "I will wait for you at the door."',
    '    e "She said \\"later\\" and left."',
    '    menu:',
    '        "Go home" if True:',
    '            "Monday"',
    '            "You walk home alone."',
    '    return',
    '',
  ].join('\n'));
  const adapter = new RenpyAdapter();
  const texts = (await adapter.extract(root, {})).texts;
  const translations = new Map();
  for (const t of texts) translations.set(t.id, 'PT ' + (t.original || t.clean));
  // As the pipeline does: compare with what the adapter says it wrote.
  const expectedFrom = (applied, map) => {
    const expected = new Map(map);
    for (const [id, value] of applied.writtenTranslations || []) expected.set(id, value);
    return expected;
  };
  let firstApply = null;

  await check('the texts of the synthetic game are read', async () => {
    assert.ok(texts.length >= 4, 'textos: ' + texts.length);
  });
  await check('after applying, the check finds every translation in game/tl/pt_BR', async () => {
    const applied = await adapter.apply(root, texts, translations, { includeCommonStrings: false });
    firstApply = applied;
    assert.strictEqual(applied.success, true, applied.error);
    const report = await verifyApplied({ adapter, targetDir: root, texts, translations: expectedFrom(applied, translations) });
    assert.strictEqual(report.missing, 0, JSON.stringify(report.missingSample));
    assert.strictEqual(report.present, translations.size);
  });
  await check('a text the injector writes as the common Ren\'Py translation counts as present', async () => {
    const monday = texts.find(t => (t.original || t.clean) === 'Monday');
    assert.ok(monday, 'Monday extraido');
    const written = new Map(translations);
    written.set(monday.id, 'Mondayzinho');
    const applied = await adapter.apply(root, texts, written, { includeCommonStrings: false });
    assert.strictEqual(applied.writtenTranslations.get(monday.id), 'Segunda-feira');
    const expected = expectedFrom(applied, written);
    const report = await verifyApplied({ adapter, targetDir: root, texts, translations: expected });
    assert.strictEqual(report.missing, 0, JSON.stringify(report.missingSample));
  });
  await check('the game script itself is left as it was', async () => {
    assert.ok(fs.readFileSync(path.join(game, 'script.rpy'), 'utf8').includes('"The station is closed tonight."'));
  });
  await check('a translation not written is still reported missing', async () => {
    await adapter.apply(root, texts, translations, { includeCommonStrings: false });
    const extra = expectedFrom(firstApply, translations);
    extra.set(texts[0].id, 'PT something else');
    const report = await verifyApplied({ adapter, targetDir: root, texts, translations: extra });
    assert.strictEqual(report.missing, 1);
  });
  await check('undo removes what the game compiled, keeps the language files of the game, and handles an older translation', async () => {
    const layer = path.join(game, 'tl', 'pt_BR'), own = path.join(layer, 'strings.rpy');
    const again = fs.mkdtempSync(path.join(os.tmpdir(), 'ot-renpy-own-'));
    fs.cpSync(root, again, { recursive: true });
    const here = file => path.join(again, path.relative(root, file));
    // No session: the scripts there were left by an older version and are ours.
    fs.rmSync(path.join(again, '.opent_renpy_backup'), { recursive: true, force: true });
    fs.writeFileSync(here(own), '# from the game\n');
    const { texts } = await adapter.extract(again, { sl: 'en' });
    const done = await adapter.apply(again, texts, new Map(texts.map(text => [text.id, 'Texto traduzido aqui.'])), { sessionId: 'own' });
    assert.strictEqual(done.success, true, done.error);
    fs.writeFileSync(here(path.join(layer, 'dialogues.rpyc')), 'compiled by the game');
    assert.strictEqual((await adapter.rollback(again, { sessionId: 'own' })).success, true);
    assert.deepStrictEqual(fs.readdirSync(here(layer)), ['strings.rpy']);
    assert.strictEqual(fs.readFileSync(here(own), 'utf8'), '# from the game\n');
    fs.rmSync(again, { recursive: true, force: true });
  });
  await check('rollback with no session undoes a Ren\'Py translation (removes game/tl/pt_BR)', async () => {
    assert.ok(fs.existsSync(path.join(game, 'tl', 'pt_BR')));
    const data = fs.mkdtempSync(path.join(os.tmpdir(), 'ot-renpy-data-'));
    const res = require('child_process').spawnSync(process.execPath, [path.join(__dirname, '../../../src/cli/main.js'), 'rollback', '--game', root, '--json'],
      { encoding: 'utf8', env: { ...process.env, OPENT_DATA_DIR: data }, timeout: 120000, windowsHide: true });
    assert.strictEqual(res.status, 0, res.stdout + res.stderr.slice(-400));
    assert.ok(!fs.existsSync(path.join(game, 'tl', 'pt_BR')), 'tl/pt_BR removida');
    assert.ok(fs.readFileSync(path.join(game, 'script.rpy'), 'utf8').includes('"The station is closed tonight."'));
    fs.rmSync(data, { recursive: true, force: true });
  });
  fs.rmSync(root, { recursive: true, force: true });
  console.log(`pass=${pass} fail=${fail}`);
  process.exitCode = fail ? 1 : 0;
})();
