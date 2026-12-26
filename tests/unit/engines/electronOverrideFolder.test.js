'use strict';
// A translation shipped in a loose folder the game reads before app.asar hid
// everything OpenTranslator wrote into app.asar. Invented game only.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Electron = require('../../../src/engines/electron/electronAdapter');
const AsarRepacker = require('../../../src/engines/electron/asarRepacker');
const { verifyApplied } = require('../../../src/core/backup/applyVerifier');

let passes = 0, failures = 0;
async function check(name, fn) {
  try { await fn(); passes++; console.log('  ok   ' + name); }
  catch (error) { failures++; console.log('  FAIL ' + name + '\n       ' + (error.stack || error.message)); }
}
const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'opent-override-'));
const write = (file, value) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value)); };
const sha = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const MAIN = "const p=require('path');const APP=p.join(__dirname,'app');const PATCH=p.join(process.resourcesPath,'patch');";
const BASE_JS = 'const lang="ja";menu("保存する");store.on("Save",f);if(n==="門番")go();draw("門番");a.b("k1");load(`data/ui.${l}.json`);a.c("k2");show(`残り${n}個`);console.x("内部");';
// The shipped version translates the strings and adds code of its own.
const PATCH_JS = 'const lang="ja";menu("Save");store.on("Save",f);if(n==="Gatekeeper")go();draw("Gatekeeper");a.b("k1");extra("wrap",{a:"b"});load(`data/ui.en.json`);a.c("k2");show(`${n} pieces are left`);console.x("内部");';
const story = (a, b, who) => ({ intro: [{ id: '門番', name: who, text: a, emoji: '🗝' }, { text: b, image: 'gate.png' }], vars: [{ name: '好感度' }] });

function makeGame(name, main = MAIN) {
  const game = path.join(root, name), source = path.join(root, name + '-src');
  write(path.join(source, 'package.json'), { name: 'g', main: 'main.cjs' });
  write(path.join(source, 'main.cjs'), main);
  write(path.join(source, 'title.json'), { title: '門の物語 そのいち' });
  write(path.join(source, 'app/index.html'), '<html></html>');
  write(path.join(source, 'app/assets/index-a.js'), BASE_JS);
  write(path.join(source, 'app/data/story.json'), story('ここは通れない。', '門が閉まっている。', '旅人'));
  write(path.join(source, 'app/data/ui.en.json'), { back: 'Back', quit: 'Leave the game', own: '言語 of the menu' });
  write(path.join(source, 'app/data/ui.zh-CN.json'), { back: '返回', quit: '离开游戏' });
  fs.mkdirSync(path.join(game, 'resources'), { recursive: true });
  const asar = path.join(game, 'resources', 'app.asar');
  AsarRepacker.pack(source, asar, { integrity: true });
  const patch = path.join(game, 'resources', 'patch');
  write(path.join(patch, 'assets/index-a.js'), PATCH_JS);
  write(path.join(patch, 'data/story.json'), story('You can not pass through here.', 'The gate is closed for the night.', 'Traveler'));
  return { game, asar, patch };
}
const PT = { 'Save': 'Salvar', 'Gatekeeper': 'Porteiro', 'You can not pass through here.': 'Você não pode passar por aqui.',
  'The gate is closed for the night.': 'O portão está fechado.', 'Traveler': 'Viajante', 'Back': 'Voltar', 'Leave the game': 'Sair do jogo', '言語 of the menu': 'Idioma do menu' };

(async () => {
  await check('the text comes from the folder the game reads first, and only what is shown', async () => {
    const { game } = makeGame('read');
    const result = await new Electron().extract(game);
    assert.equal(result.success, true, JSON.stringify(result.failures));
    const pieces = result.texts.find(t => t.tokens.length);
    assert.equal(pieces.protectedText, '⟦OT_JSEXPR_0⟧ pieces are left');
    assert.deepEqual(result.texts.filter(t => t !== pieces).map(t => t.clean).sort(), Object.keys(PT).sort());
    assert.ok(result.texts.every(t => t.sourceLanguage === 'en' && t.file.startsWith('resources/patch/')));
    assert.deepEqual(result.diagnostics.overrideFolder, { folder: 'resources/patch', language: 'en', kept: 0 });
  });

  await check('the translation goes into that folder, app.asar stays, and undoing gives the same bytes', async () => {
    const { game, asar, patch } = makeGame('write');
    const files = ['assets/index-a.js', 'data/story.json'].map(file => path.join(patch, file));
    const before = [asar, ...files].map(sha);
    const adapter = new Electron();
    const { texts } = await adapter.extract(game);
    const translations = new Map(texts.map(t => [t.id, PT[t.clean] || 'Faltam ⟦OT_JSEXPR_0⟧ peças']));
    const applied = await adapter.apply(game, texts, translations, { sessionId: 'one' });
    assert.equal(applied.success, true, JSON.stringify(applied));
    assert.equal(applied.count, texts.length);
    assert.equal(sha(asar), before[0], 'app.asar untouched');
    const js = fs.readFileSync(files[0], 'utf8');
    assert.ok(js.includes('menu("Salvar");store.on("Save",f)'), 'the same word used by the code stays: ' + js);
    assert.ok(js.includes('n==="Porteiro"') && js.includes('draw("Porteiro")'), 'a comparison follows the name');
    assert.ok(js.includes('extra("wrap",{a:"b"})') && js.includes('`Faltam ${n} peças`') && js.includes('"内部"'));
    const data = JSON.parse(fs.readFileSync(files[1], 'utf8'));
    assert.deepEqual(data.intro[0], { id: '門番', name: 'Viajante', text: 'Você não pode passar por aqui.', emoji: '🗝' });
    assert.equal(data.vars[0].name, '好感度', 'what the shipped translation left alone stays');
    const created = path.join(patch, 'data/ui.en.json');
    assert.deepEqual(JSON.parse(fs.readFileSync(created, 'utf8')), { back: 'Voltar', quit: 'Sair do jogo', own: 'Idioma do menu' });

    const expected = new Map(translations);
    const template = texts.find(t => t.tokens.length);
    expected.set(template.id, adapter.codeProtector.restore(translations.get(template.id), template.tokens).restoredText);
    const verification = await verifyApplied({ adapter, targetDir: game, texts, translations: expected });
    assert.equal(verification.verified, true, JSON.stringify(verification));
    assert.equal((await adapter.rollback(game, { sessionId: 'one' })).success, true);
    assert.deepEqual([asar, ...files].map(sha), before);
    assert.ok(!fs.existsSync(created), 'the file created by the translation is gone');
  });

  await check('a word the code compares but the shipped script changed only in part stays', async () => {
    const { game, patch } = makeGame('partial');
    write(path.join(patch, 'assets/index-a.js'), PATCH_JS.replace('draw("Gatekeeper")', 'draw("Guard")'));
    const result = await new Electron().extract(game);
    assert.ok(!result.texts.some(t => /Gatekeeper|Guard/.test(t.clean)));
    assert.equal(result.diagnostics.overrideFolder.kept, 1);
  });

  await check('a folder the game does not read is ignored', async () => {
    const { game } = makeGame('unused', "require('electron');");
    const result = await new Electron().extract(game);
    assert.ok(result.texts.length && !result.texts.some(t => t.overrideRow));
  });

  fs.rmSync(root, { recursive: true, force: true });
  console.log(`pass=${passes} fail=${failures}`);
  process.exitCode = failures ? 1 : 0;
})();
