'use strict';
// Loose .po files and undoing in Godot, on invented games. Found on 2026-12-26: a .po without
// msgctxt lost every entry but the last, and a failed undo erased the only copies.
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
global.log = () => {};
const Adapter = require('../../../src/engines/godot/godotAdapter');
const Provider = require('../../../src/engines/godot/godotLocalizationProvider');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ot-godot-loose-'));
const PO = ['# Made by a person', 'msgid ""', 'msgstr ""', '"Language: en\\n"', '"X-Tool: invented\\n"', '',
  '#: menu.tscn', 'msgid "Start the game"', 'msgstr ""', '',
  'msgctxt "door"', 'msgid "Open it now"', 'msgstr "old"', '',
  'msgid ""', '"A long "', '"sentence here"', 'msgstr ""', '',
  'msgid "Path C:\\\\new and \\"quotes\\""', 'msgstr ""', '',
  'msgid "One apple"', 'msgid_plural "%d apples"', 'msgstr[0] "x"', 'msgstr[1] "y"', '',
  '#~ msgid "Gone"', '#~ msgstr "Gone too"', ''].join('\r\n');
let pass = 0, fail = 0, n = 0;
const test = async (name, run) => { try { await run(); pass++; console.log('ok ' + name); } catch (e) { fail++; console.error('FAIL ' + name, e); } };
function game() {
  const dir = path.join(root, 'game' + ++n);
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, 'texts.po'), PO);
  return dir;
}
const read = dir => fs.readFileSync(path.join(dir, 'texts.po'), 'utf8');

(async () => {
  await test('every entry of a .po is read', () => {
    assert.deepStrictEqual(Provider.parsePo(PO).filter(e => e.msgid && !e.plural).map(e => [e.msgctxt || null, e.msgid]), [
      [null, 'Start the game'], ['door', 'Open it now'], [null, 'A long sentence here'], [null, 'Path C:\\new and "quotes"']]);
  });
  await test('translating one text keeps everything else of the file, and undoing gives it back', async () => {
    const dir = game(), adapter = new Adapter();
    const { texts } = await adapter.extract(dir);
    assert.strictEqual(texts.length, 4);
    const wanted = new Map([[texts.find(t => t.original === 'Start the game').id, 'Come\u00e7ar "j\u00e1"\\n'], [texts.find(t => t.original === 'Open it now').id, 'Abra agora']]);
    const res = await adapter.apply(dir, texts, wanted, { tl: 'pt-BR', sessionId: 's1' });
    assert.strictEqual(res.success, true); assert.strictEqual(res.count, 2);
    assert.strictEqual(read(dir), PO.replace('Language: en', 'Language: pt_BR')
      .replace('msgid "Start the game"\r\nmsgstr ""', 'msgid "Start the game"\r\nmsgstr "Come\u00e7ar \\"j\u00e1\\"\\\\n"')
      .replace('msgstr "old"', 'msgstr "Abra agora"'));
    const chosen = texts.filter(text => wanted.has(text.id));
    const seen = await require('../../../src/core/backup/applyVerifier').verifyApplied({ adapter, targetDir: dir, texts: chosen, translations: wanted, options: { tl: 'pt-BR' } });
    assert.strictEqual(seen.missing, 0, JSON.stringify(seen)); assert.strictEqual(seen.present, 2);
    const back = await adapter.rollback(dir);
    assert.strictEqual(back.success, true, JSON.stringify(back));
    assert.strictEqual(read(dir), PO);
  });
  await test('files of the same name and a file without a header', async () => {
    const dir = path.join(root, 'names'), adapter = new Adapter();
    for (const [folder, word] of [['a', 'First words'], ['b', 'Other words']]) {
      fs.mkdirSync(path.join(dir, folder), { recursive: true });
      fs.writeFileSync(path.join(dir, folder, 'game.po'), `msgid "${word}"\nmsgstr ""\n`);
    }
    const { texts } = await adapter.extract(dir), wanted = new Map(texts.map(t => [t.id, 'Pt ' + t.original]));
    assert.strictEqual(wanted.size, 2);
    assert.strictEqual((await adapter.apply(dir, texts, wanted, { sessionId: 's1' })).count, 2);
    const seen = await require('../../../src/core/backup/applyVerifier').verifyApplied({ adapter, targetDir: dir, texts, translations: wanted, options: {} });
    assert.strictEqual(seen.present, 2, JSON.stringify(seen));
  });
  await test('a failed undo is a failure and keeps the copies', async () => {
    const dir = game(), adapter = new Adapter();
    const { texts } = await adapter.extract(dir);
    await adapter.apply(dir, texts, new Map([[texts[0].id, 'Primeira']]), { sessionId: 's1' });
    const copies = path.join(dir, '.opent_godot_backup');
    const saved = fs.readdirSync(copies, { recursive: true }).map(String).find(f => f.endsWith('texts.po'));
    assert.ok(saved, 'no copy was made');
    fs.writeFileSync(path.join(copies, saved), 'damaged');
    const translated = read(dir), back = await adapter.rollback(dir);
    assert.strictEqual(back.success, false);
    assert.ok(fs.existsSync(path.join(copies, saved)), 'the copy was erased');
    assert.strictEqual(read(dir), translated);
  });
  await test('a .po that cannot be written is a failure', async () => {
    const dir = game(), adapter = new Adapter(), write = fs.writeFileSync;
    const { texts } = await adapter.extract(dir);
    let res;
    try {
      fs.writeFileSync = (file, ...rest) => { if (path.basename(String(file)) === 'texts.po') throw new Error('disk full'); return write(file, ...rest); };
      res = await adapter.apply(dir, texts, new Map([[texts[0].id, 'Um']]), { sessionId: 's1' });
    } finally { fs.writeFileSync = write; }
    assert.strictEqual(res.success, false); assert.match(res.error, /disk full/);
  });
  await test('the old copies of a package are used once, from the newest to the oldest', async () => {
    const dir = path.join(root, 'pack'), pack = path.join(dir, 'game.pck'), base = path.join(dir, '.opent_godot_backup');
    const original = Buffer.alloc(100, 1);
    fs.mkdirSync(dir); fs.writeFileSync(pack, Buffer.concat([original, Buffer.alloc(80, 2)]));
    // The names sort from the oldest to the newest translation.
    [[100, 0x0101010101010101n], [140, 7n]].forEach(([size, offset], i) => {
      fs.mkdirSync(path.join(base, 's' + i), { recursive: true });
      fs.writeFileSync(path.join(base, 's' + i, 'pck_meta_game.json'), `{"pckPath":${JSON.stringify(pack)},"origFileSize":${size},"origFileTableOffset":${offset}}`);
    });
    const adapter = new Adapter(), first = await adapter.rollback(dir);
    assert.strictEqual(first.success, true, JSON.stringify(first));
    assert.deepStrictEqual(fs.readFileSync(pack), original);
    const newer = Buffer.alloc(300, 9); fs.writeFileSync(pack, newer);
    assert.strictEqual((await adapter.rollback(dir)).success, false, 'nothing is left to undo');
    assert.deepStrictEqual(fs.readFileSync(pack), newer);
  });
  await test('undoing the newest translation keeps the copy of the older one', async () => {
    const dir = game(), adapter = new Adapter();
    for (const [i, word] of ['Um', 'Dois'].entries()) {
      const { texts } = await adapter.extract(dir);
      await adapter.apply(dir, texts, new Map([[texts[0].id, word]]), { sessionId: 's' + i });
      await new Promise(done => setTimeout(done, 20));
    }
    assert.strictEqual((await adapter.rollback(dir)).success, true);
    assert.match(read(dir), /msgstr "Um"/);
    assert.strictEqual((await adapter.rollback(dir)).success, true);
    assert.strictEqual(read(dir), PO);
  });
})().finally(() => { fs.rmSync(root, { recursive: true, force: true }); console.log(`pass=${pass} fail=${fail}`); process.exitCode = fail ? 1 : 0; });
