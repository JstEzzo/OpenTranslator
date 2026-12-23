'use strict';
// Audit 2026-12-22: registries that look a translation up by its source text
// and by the SHA-256 of the original map page. Only the shown texts of one
// language change; sources, hashes, other languages and the maps stay.
const assert = require('assert');
const crypto = require('crypto'), fs = require('fs'), os = require('os'), path = require('path');
const Adapter = require('../../../src/engines/rpgmaker/rpgMakerAdapter');
const { rpgMaker } = require('../../../src/core/quality/leftovers');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'ot-registry-'));
const sha = value => crypto.createHash('sha256').update(value).digest('hex');
const LINES = [['こんにちは', 'Hello there'], ['村へ\nようこそ', 'Welcome to\nthe village'], ['気をつけて', '\\C[2]Be careful'], ['またね', 'See you'], ['はい', '...']];
function game(name, { english = true } = {}) {
  const dir = path.join(temp, name), data = path.join(dir, 'www/data');
  fs.mkdirSync(data, { recursive: true });
  const write = (file, value) => fs.writeFileSync(path.join(data, file), JSON.stringify(value));
  const list = LINES.flatMap(([source]) => [{ code: 101, parameters: ['', 0, 0, 2] }, ...source.split('\n').map(line => ({ code: 401, parameters: [line] }))]);
  const page = { list: [...list, { code: 0, parameters: [] }] }, fingerprint = sha(JSON.stringify(page));
  write('System.json', { gameTitle: '島', terms: { basic: [], commands: [], params: [], messages: {} }, switches: [], variables: [] });
  write('Items.json', [null, { id: 1, name: '薬', description: '回復する', note: '' }]);
  write('Map001.json', { displayName: '', events: [null, { id: 1, name: 'EV1', pages: [page] }] });
  const entries = shown => Object.fromEntries(LINES.map(([source, text], i) => ['1/1/1/' + (i + 1), { id: 'x' + i, source, ...shown(source, text), fingerprint, sourceHash: sha(source) }]));
  if (english) {
    write('english-main.json', { scope: 'EN', entries: entries((_, text) => ({ translation: text })) });
    write('english-ui.json', { items: { 1: { sourceName: '薬', sourceDescription: '回復する', name: 'Potion', description: 'Heals you' } },
      labels: { 開始: 'Start', 終了: 'Quit', 設定: 'Settings', 保存: 'Save', 戻る: 'Back' } });
    write('quests.json', { entries: { a: { source: '島の謎', text: { en: 'Island mystery', ko: '섬의 비밀' } } } });
  }
  write('other-registry.json', { locales: { ko: { messages: entries(source => ({ text: '한국어 ' + source.length + '번 문장' })) } } });
  return { dir, data };
}
let pass = 0, fail = 0;
const check = async (name, fn) => { try { await fn(); pass++; console.log('  ok   ' + name); } catch (e) { fail++; console.log('  FAIL ' + name + '\n       ' + e.message); } };
(async () => {
  const adapter = new Adapter(), { dir, data } = game('full'), at = file => path.join(data, file);
  const files = fs.readdirSync(data), before = new Map(files.map(file => [file, fs.readFileSync(at(file))]));
  const found = await adapter.extract(dir, {});
  await check('only the shown English texts are read', () => {
    assert.strictEqual(found.diagnostics.stringTables.chosen, 'en');
    assert.deepStrictEqual(found.texts.map(text => text.clean).sort(), ['Back', 'Be careful', 'Heals you', 'Hello there', 'Island mystery', 'Potion',
      'Quit', 'Save', 'See you', 'Settings', 'Start', 'Welcome to the village'].map(text => text === 'Be careful' ? '\\C[2]Be careful' : text).sort());
  });
  await check('sources, hashes, maps and other languages stay; the rollback is exact', async () => {
    const result = await adapter.apply(dir, found.texts, new Map(found.texts.map(text => [text.id, 'Tradução ' + text.protectedText])), { sessionId: 's1' });
    assert(result.success && result.count === found.texts.length, JSON.stringify(result.count));
    for (const file of ['Map001.json', 'Items.json', 'System.json', 'other-registry.json']) assert(fs.readFileSync(at(file)).equals(before.get(file)), file);
    const main = JSON.parse(fs.readFileSync(at('english-main.json')));
    for (const entry of Object.values(main.entries)) assert.strictEqual(sha(entry.source), entry.sourceHash);
    assert.strictEqual(main.entries['1/1/1/1'].translation.replace(/\s+/g, ' '), 'Tradução Hello there');
    assert.strictEqual(main.entries['1/1/1/3'].translation.replace(/\s+/g, ' '), 'Tradução \\C[2]Be careful');
    const again = new Map((await adapter.extract(dir, { verifyTargetLocale: true })).texts.map(text => [text.id, text.clean]));
    for (const text of found.texts) assert.strictEqual(again.get(text.id), 'Tradução ' + text.clean);
    assert((await adapter.rollback(dir, { sessionId: 's1' })).success);
    for (const file of files) assert(fs.readFileSync(at(file)).equals(before.get(file)), file);
  });
  await check('an English label the game still draws from its own code goes to the runtime layer', async () => {
    const { dir: drawn } = game('drawn'), www = path.join(drawn, 'www');
    fs.mkdirSync(path.join(www, 'js')); fs.writeFileSync(path.join(www, 'js/rpg_core.js'), '');
    fs.writeFileSync(path.join(www, 'index.html'), '<script src="js/main.js"></script>');
    fs.mkdirSync(path.join(www, 'opentranslator'));
    fs.writeFileSync(path.join(www, 'opentranslator/captured.json'), JSON.stringify(['Quit', 'New Game']));
    const { texts } = await adapter.extract(drawn, {});
    assert.deepStrictEqual(texts.filter(text => text.nativeKind === 'runtime').map(text => text.clean), ['Quit', 'New Game']);
    assert(texts.every(text => text.nativeKind !== 'runtime' || text.sourceLanguage === 'en'), 'the language the game is read in');
    // Before a new translation: the data files of such a game are not our text.
    fs.writeFileSync(path.join(www, 'opentranslator/captured.json'), JSON.stringify(['薬', 'New Game']));
    await adapter.beforeRestore(drawn, { tl: 'pt-BR', sessions: 1 });
    assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(www, 'opentranslator/captured.json'), 'utf8')), ['薬', 'New Game']);
  });
  await check('text shown from the registry is not called a leftover', () => {
    const left = rpgMaker(path.join(dir, 'www'));
    assert.strictEqual(left.total, 1, 'only the window title has no translation');
    assert([...left.groups.values()][0].where.includes('System'));
  });
  await check('without a complete language, sources are still left alone', async () => {
    const partial = game('partial', { english: false }), file = path.join(partial.data, 'other-registry.json');
    const json = JSON.parse(fs.readFileSync(file)); for (const key of ['1/1/1/3', '1/1/1/4', '1/1/1/5']) delete json.locales.ko.messages[key];
    fs.writeFileSync(file, JSON.stringify(json));
    const { texts } = await adapter.extract(partial.dir, {});
    assert(texts.some(text => text.file === 'Map001.json'), 'the maps are translated');
    assert(!texts.some(text => text.keys?.at(-1) === 'source'));
  });
  fs.rmSync(temp, { recursive: true, force: true });
  console.log(`pass=${pass} fail=${fail}`);
  if (fail) process.exitCode = 1;
})();
