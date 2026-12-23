'use strict';
// The spreadsheet that the Export and Import buttons use: invented texts, a
// temporary Desktop and no window opened.
const assert = require('assert');
const childProcess = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'opent-sheet-'));
fs.mkdirSync(path.join(temp, 'Desktop'));
process.env.USERPROFILE = temp;
const opened = [];
childProcess.spawn = (...args) => { opened.push(args); return { on() {}, unref() {} }; };
global.log = global.log || (() => {});
const { readSheet, writeSheet, zip } = require('../../../src/services/translationSheet');
const { handlers } = require('../../../src/services/rpcHandlers');

const columns = [{ header: 'Chave', width: 50 }, { header: 'Original', width: 60 }, { header: 'Tradução', width: 60 }];
const file = path.join(temp, 'sheet.xlsx');
const cases = [];
const test = (name, run) => cases.push([name, run]);
const workbook = (sheets, links, parts) => fs.writeFileSync(file, zip([
  ['_rels/.rels', '<Relationships><Relationship Id="a" Type="http://purl.oclc.org/ooxml/officeDocument/relationships/officeDocument" Target="/xl/workbook.xml"/></Relationships>'],
  ['xl/workbook.xml', `<workbook><sheets>${sheets}</sheets></workbook>`],
  ['xl/_rels/workbook.xml.rels', `<Relationships>${links}</Relationships>`], ...parts]));

test('every kind of game text comes back equal', () => {
  const texts = ['\\V[1] <b>&"\'', '  edges  ', 'a\nb\n', 'a\r\nb', '\x1b\\C[3]\x07', '_x001B_', '=1+1', '007', '日本語 😀', '\ttab', '&amp; &#10;', 'x'.repeat(32767)];
  const rows = texts.map((text, i) => ['k' + i, text, i % 3 ? 'T' + text.slice(1) : '']);
  assert.deepStrictEqual(writeSheet(file, columns, rows), { written: rows.length, skipped: 0 });
  assert.deepStrictEqual(readSheet(file).map(row => [0, 1, 2].map(i => row[i] ?? '')), [['Chave', 'Original', 'Tradução'], ...rows]);
});
test('a text longer than a cell is left out and counted', () => {
  assert.deepStrictEqual(writeSheet(file, columns, [['a', 'x'.repeat(32768), ''], ['b', 'ok', '']]), { written: 1, skipped: 1 });
  assert.strictEqual(readSheet(file).length, 2);
});
test('reads what Excel and other programs save', () => {
  workbook('<x:sheet name="Notes" sheetId="2" r:id="n"/><x:sheet name="Tradu&#231;&#245;es" sheetId="1" r:id="t"/>',
    '<Relationship Id="n" Type="x/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="t" Type="x/worksheet" Target="/xl/worksheets/sheet1.xml"/><Relationship Id="s" Type="x/sharedStrings" Target="sharedStrings.xml"/>', [
      ['xl/worksheets/sheet2.xml', '<worksheet><sheetData><row><c t="inlineStr"><is><t>wrong tab</t></is></c></row></sheetData></worksheet>'],
      ['xl/sharedStrings.xml', '<sst><si><t>key</t></si><si><r><rPr><b/></rPr><t xml:space="preserve">two </t></r><r><t>parts</t></r></si><si><t>漢字</t><rPh sb="0" eb="2"><t>カンジ</t></rPh></si><si><t>a\r\nb_x000D_</t></si><si/></sst>'],
      ['xl/worksheets/sheet1.xml', '<x:worksheet><x:sheetData>' +
        '<x:row r="1"><x:c r="A1" t="s"><x:v>0</x:v></x:c><x:c r="B1" s="4"/><x:c r="C1" t="s"><x:v>1</x:v></x:c></x:row>' +
        '<x:row r="2"><x:c t="s"><x:v>2</x:v></x:c><x:c t="s"><x:v>3</x:v></x:c><x:c t="str"><x:f>"a"&amp;"b"</x:f><x:v>ab</x:v></x:c></x:row>' +
        '<x:row r="3"><x:c r="C3"><x:v>12.5</x:v></x:c></x:row><x:row r="4"><x:c r="A4" t="e"><x:v>#DIV/0!</x:v></x:c><x:c r="B4" t="b"><x:v>1</x:v></x:c><x:c r="C4" t="s"><x:v>4</x:v></x:c></x:row>' +
        '</x:sheetData></x:worksheet>']]);
  assert.deepStrictEqual(readSheet(file), [['key', '', 'two parts'], ['漢字', 'a\nb\r', 'ab'], ['', '', '12.5'], ['', 'TRUE', '']]);
});
test('refuses a file that is not a usable spreadsheet', () => {
  fs.writeFileSync(file, 'not a zip, only a text long enough to be read');
  assert.throws(() => readSheet(file), /não é uma planilha/);
  fs.writeFileSync(file, Buffer.concat([Buffer.from('D0CF11E0A1B11AE1', 'hex'), Buffer.alloc(600)]));
  assert.throws(() => readSheet(file), /protegida por senha/);
  writeSheet(file, columns, [['a', 'some text', 'b']]);
  const bytes = fs.readFileSync(file);
  bytes[bytes.indexOf('xl/worksheets/sheet1.xml') + 40] ^= 0xff;
  fs.writeFileSync(file, bytes);
  assert.throws(() => readSheet(file), /danificada/);
});
test('the Export and Import buttons keep the keys and save the edited translation', async () => {
  const game = path.join(temp, 'game'), cache = path.join(game, 'trans_cache.json');
  fs.mkdirSync(game);
  fs.writeFileSync(path.join(game, 'Game.exe'), 'invented');
  const keys = { 'Map001.json:events.1:Hello\nthere': 'Olá', 'Map001.json:events.2:\\V[1] coins': '\\V[1] moedas' };
  fs.writeFileSync(cache, JSON.stringify({ translations: keys }));
  handlers.loadGames = () => ({ games: { g: { constArgs: { gameExe: path.join(game, 'Game.exe') }, libConf: { title: 'Invented' } } } });
  handlers.loadCfg = () => ({ sl: 'en', tl: 'pt', engine: 'google' });
  const out = await handlers.exportExcel({ gameKey: 'g' });
  assert.strictEqual(out.ok, true, out.error);
  assert.strictEqual(out.path, path.join(temp, 'Desktop', 'Invented_traducoes.xlsx'));
  assert.strictEqual(opened.length, 1);
  const rows = readSheet(out.path);
  assert.deepStrictEqual(rows[1], ['Map001.json:events.1:Hello\nthere', 'Hello\nthere', 'Olá']);
  rows[1][2] = '  Oi  ';
  rows[2][2] = '';
  writeSheet(out.path, columns, rows.slice(1));
  assert.deepStrictEqual(await handlers.importExcel({ gameKey: 'g', excelPath: out.path }), { ok: true, count: 1 });
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(cache, 'utf8')).translations, { ...keys, 'Map001.json:events.1:Hello\nthere': 'Oi' });
  // The screen sends the bytes of the chosen file.
  const data = fs.readFileSync(out.path).toString('base64');
  assert.deepStrictEqual(await handlers.importExcel({ gameKey: 'g', data }), { ok: true, count: 1 });
  // A write that fails half-way keeps the saved translations and leaves nothing behind.
  const before = fs.readFileSync(cache), rename = fs.renameSync;
  fs.renameSync = () => { throw new Error('power cut'); };
  const cut = await handlers.importExcel({ gameKey: 'g', data });
  fs.renameSync = rename;
  assert.strictEqual(cut.ok, false);
  assert(before.equals(fs.readFileSync(cache)));
  assert.deepStrictEqual(fs.readdirSync(game).sort(), ['Game.exe', 'trans_cache.json']);
  // Saved translations that cannot be read are not replaced.
  fs.writeFileSync(cache, '{"translations":{"a":"b"');
  assert.strictEqual((await handlers.importExcel({ gameKey: 'g', data })).ok, false);
  assert.strictEqual(fs.readFileSync(cache, 'utf8'), '{"translations":{"a":"b"');
  fs.writeFileSync(cache, before);
  fs.writeFileSync(out.path, 'broken');
  assert.strictEqual((await handlers.importExcel({ gameKey: 'g', excelPath: out.path })).ok, false);
  assert(before.equals(fs.readFileSync(cache)), 'a refused spreadsheet must not touch the cache');
});

(async () => {
  let pass = 0, fail = 0;
  for (const [name, run] of cases) {
    try { await run(); pass++; console.log('ok ' + name); } catch (error) { fail++; console.error('FAIL ' + name, error); }
  }
  try { fs.rmSync(temp, { recursive: true, force: true }); } catch { /* Windows may still hold it. */ }
  console.log(`pass=${pass} fail=${fail}`);
  process.exit(fail ? 1 : 0);
})();
