'use strict';
// Audit 2026-12-19: an MV/MZ game with its own language files is translated in
// the file of one language, which the player chooses; what it leaves out still
// comes from the data files and the plugins' own screens.
const assert = require('assert');
const fs = require('fs'), os = require('os'), path = require('path');
const Adapter = require('../../../src/engines/rpgmaker/rpgMakerAdapter');
const { rpgMaker } = require('../../../src/core/quality/leftovers');
const { verifyApplied } = require('../../../src/core/backup/applyVerifier');
const { assignSourceLanguages } = require('../../../src/core/quality/scriptDetector');

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'ot-lang-files-'));
const write = (dir, file, value) => {
  const target = path.join(dir, file);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, typeof value === 'string' ? value : JSON.stringify(value));
};
const ITEM = (id, name, description) => ({ id, name, description, note: '' });
function game(name, english) {
  const dir = path.join(temp, name);
  write(dir, 'data/System.json', { gameTitle: '測試', terms: { basic: ['等級'], commands: [], params: [], messages: {} }, switches: [], variables: [] });
  write(dir, 'data/Items.json', [null, ITEM(1, '藥水', '恢復體力'), ITEM(2, '鑰匙', '打開大門')]);
  write(dir, 'data/Map001.json', { displayName: '', events: [null, { id: 1, name: 'EV1', pages: [{ list: [
    { code: 101, parameters: ['', 0, 0, 2, '村長'] }, { code: 401, parameters: ['歡迎來到村子'] }, { code: 401, parameters: ['請小心'] },
    { code: 101, parameters: ['', 0, 0, 2, ''] }, { code: 401, parameters: ['沒有譯文的句子'] }, { code: 0, parameters: [] }] }] }] });
  write(dir, 'js/plugins.js', 'var $plugins =\n' + JSON.stringify([
    { name: 'Lang', status: true, description: '', parameters: { folder: 'i18n/', base: 'zh-TW' } },
    { name: 'Screen', status: true, description: '', parameters: {} }]) + ';\n');
  write(dir, 'js/plugins/Lang.js', 'const LABEL = { "zh-TW": "語言", ja: "言語", en: "Language" };\n');
  write(dir, 'js/plugins/Screen.js', 'const T = { "zh-TW": { title: "紀錄", hint: "關閉" }, en: { title: "Backlog", hint: "Close it" } };\nconst only = { en: { code: "Alone" } };\n');
  write(dir, 'index.html', '<title>x</title>');
  write(dir, 'i18n/en.json', JSON.stringify(english, null, 2) + '\n');
  write(dir, 'i18n/ja.json', { strings: { '村長': '村長さん', '歡迎來到村子': 'ようこそ', '請小心': '気をつけて' }, db: { 'Items:1:name': 'ポーション', 'Items:1:description': '回復' }, system: { 'terms.basic.0': 'レベル' } });
  write(dir, 'i18n/_protected.json', { tokens: ['村X'] });
  return dir;
}
const ENGLISH = { meta: { lang: 'en', name: 'English' }, system: { 'terms.basic.0': 'Level' },
  db: { 'Items:1:name': 'Potion', 'Items:1:description': 'Restores your\nhealth' },
  strings: { '村長': 'Mayor', '歡迎來到村子': 'Welcome to our\nvillage of 村X', '請小心': '\\C[2]Be careful' } };
let pass = 0, fail = 0;
const check = async (name, fn) => { try { await fn(); pass++; console.log('  ok   ' + name); } catch (e) { fail++; console.log('  FAIL ' + name + '\n       ' + e.message); } };
(async () => {
  const dir = game('full', ENGLISH), adapter = new Adapter();
  const found = await adapter.extract(dir, {});
  const by = text => found.texts.find(row => row.clean === text);
  await check('the finished English file is the source, and the game says which language to choose', () => {
    assert.strictEqual(found.diagnostics.stringTables.chosen, 'en');
    for (const text of ['Level', 'Potion', 'Restores your health', 'Mayor', 'Welcome to our village of 村X']) assert(by(text), text);
    assert(!by('English') && !by('歡迎來到村子') && !by('藥水'), 'covered texts and the file\'s own data are not sent');
  });
  await check('what it leaves out is still translated: database, dialogue and plugin screens', () => {
    for (const text of ['打開大門', '沒有譯文的句子', 'Backlog', 'Close it', 'Language']) assert(by(text), text);
    assert(!by('紀錄') && !by('言語') && !by('Alone'), 'other languages and lone codes stay');
  });
  await check('a name marked to stay is protected, and the line is still English', () => {
    const row = by('Welcome to our village of 村X');
    assert(!row.protectedText.includes('村X'));
    assignSourceLanguages(found.texts);
    assert.strictEqual(row.sl, 'en');
    assert.strictEqual(by('沒有譯文的句子').sl.slice(0, 2), 'zh');
  });
  await check('text shown from the language file is not a leftover; the rest is', () => {
    const left = rpgMaker(game('left', { ...ENGLISH, strings: { ...ENGLISH.strings, '請小心': '請小心' } }));
    const count = part => [...left.groups.values()].filter(group => group.where.includes(part)).reduce((sum, group) => sum + group.count, 0);
    assert.strictEqual(count('en.json'), 1, 'one line of the English file is still Chinese');
    assert.strictEqual(count('Map*.json'), 1, 'only the line without a translation');
    assert.strictEqual(count('Items.json'), 2);
  });
  await check('only the values of that language change, and each one is found again', async () => {
    const before = fs.readFileSync(path.join(dir, 'i18n/ja.json'), 'utf8');
    const texts = found.texts.filter(row => ['language', 'pluginScript'].includes(row.nativeKind) || row.clean === '沒有譯文的句子');
    const translations = new Map(texts.map(row => [row.id, 'Texto ' + row.protectedText.toLowerCase().replace(/⟦ot_/g, '⟦OT_').replace(/⟦OT_[^⟧]+⟧/g, m => m.toUpperCase())]));
    const done = await adapter.apply(dir, texts, translations, { sessionId: 's1' });
    assert.strictEqual(done.success, true, done.error);
    const english = JSON.parse(fs.readFileSync(path.join(dir, 'i18n/en.json'), 'utf8'));
    assert.deepStrictEqual(Object.keys(english.strings), Object.keys(ENGLISH.strings));
    assert.deepStrictEqual(english.meta, ENGLISH.meta);
    assert.strictEqual(english.strings['歡迎來到村子'], 'Texto welcome to our village of 村X');
    assert.strictEqual(english.db['Items:1:description'].split('\n').length, 2);
    assert.strictEqual(fs.readFileSync(path.join(dir, 'i18n/ja.json'), 'utf8'), before);
    assert(fs.readFileSync(path.join(dir, 'js/plugins/Screen.js'), 'utf8').includes('en: { title: "Texto backlog"'));
    const written = new Map(texts.map(row => [row.id, adapter.codeProtector.restore(translations.get(row.id), row.tokens).restoredText]));
    const report = await verifyApplied({ adapter, targetDir: dir, texts, translations: written });
    assert.strictEqual(report.verified, true, report.reason);
  });
  await check('undoing brings every file back', async () => {
    const undone = await adapter.rollback(dir, { sessionId: 's1' });
    assert.strictEqual(undone.success, true, JSON.stringify(undone));
    assert.strictEqual(fs.readFileSync(path.join(dir, 'i18n/en.json'), 'utf8'), JSON.stringify(ENGLISH, null, 2) + '\n');
  });
  await check('an unfinished English file is not used', async () => {
    const other = await adapter.extract(game('partial', { strings: { '村長': 'Mayor' } }), {});
    assert.strictEqual(other.diagnostics.stringTables.chosen, 'ja');
  });
  fs.rmSync(temp, { recursive: true, force: true });
  console.log(`pass=${pass} fail=${fail}`); process.exitCode = fail ? 1 : 0;
})();
