'use strict';
// TyranoScript, Kirikiri, ChoiceScript, Visual Novel Maker and SRPG Studio on
// synthetic games: only shown text changes, codes stay, the original returns.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { check, game, adapterOf, roundTrip, refusesStale, assertWritten, finish, snapshot, options, Pipeline } = require('../../formatFixture');
const AsarRepacker = require('../../../src/engines/electron/asarRepacker');
const AsarUtil = require('../../../src/engines/electron/asarUtil');
const { Xp3 } = require('../../../src/engines/script/xp3');

const KS = [
  '; Hidden comment stays', '*start|Chapter label', '[title name="The Quiet Harbor"]', '#mira:happy',
  'The gate is open.[l][r]', '[font color="0xff]00"]Take the [b]silver[/b] key now.[p]', '[iscript]', 'var a = "Never touch this";', '[endscript]',
  '[glink text="Follow the river" target=*north storage="map one.ks"]', '@ptext text=Welcome x=10 layer=0', '[eval exp="f.name = \'Do not read me\'"]',
  '/*', 'Old draft line here', '*/', '\tShe said goodbye.', '[emb exp="f.gold"]', ''].join('\r\n');
const KS_TERMS = {
  'The Quiet Harbor': 'O Porto Calmo', 'The gate is open.': 'O portão está aberto.', 'Take the [b]silver[/b] key now.': 'Pegue a chave de [b]prata[/b] agora.',
  'Follow the river': 'Siga o "rio"', Welcome: 'Boas vindas', 'She said goodbye.': 'Ela disse adeus.' };
const KS_AFTER = KS.replace('The Quiet Harbor', 'O Porto Calmo').replace('The gate is open.', 'O portão está aberto.')
  .replace('Take the [b]silver[/b] key now.', 'Pegue a chave de [b]prata[/b] agora.').replace('"Follow the river"', '\'Siga o "rio"\'')
  .replace('text=Welcome', 'text="Boas vindas"').replace('She said goodbye.', 'Ela disse adeus.');

// An archive written by hand: plain index behind a pointer, Shift_JIS or UTF-8 data.
function xp3(files, { flags = 0, corrupt = false } = {}) {
  const u64 = value => { const out = Buffer.alloc(8); out.writeBigUInt64LE(BigInt(value)); return out; };
  const u32 = value => { const out = Buffer.alloc(4); out.writeUInt32LE(value >>> 0); return out; };
  const chunk = (name, body) => Buffer.concat([Buffer.from(name), u64(body.length), body]);
  const adler = data => { let a = 1, b = 0; for (const byte of data) { a = (a + byte) % 65521; b = (b + a) % 65521; } return ((b << 16) | a) >>> 0; };
  const head = Buffer.from('5850330d0a200a1a8b6701', 'hex');
  let at = 11 + 8 + 17, index = [], data = [];
  for (const [name, content] of Object.entries(files)) {
    const plain = Buffer.from(content), stored = corrupt ? Buffer.from(plain.map(byte => byte ^ 0x5a)) : plain;
    const size = Buffer.alloc(2); size.writeUInt16LE(name.length);
    index.push(chunk('File', Buffer.concat([
      chunk('info', Buffer.concat([u32(flags), u64(plain.length), u64(stored.length), size, Buffer.from(name + '\0', 'utf16le')])),
      chunk('segm', Buffer.concat([u32(0), u64(at), u64(plain.length), u64(stored.length)])), chunk('adlr', u32(adler(plain)))])));
    data.push(stored); at += stored.length;
  }
  const list = Buffer.concat(index);
  return Buffer.concat([head, u64(19), Buffer.from([0x80]), u64(0), u64(at), ...data, Buffer.from([0]), u64(list.length), list]);
}
const INITIALIZE = 'useArchiveIfExists("patch.xp3");';

(async () => {
  await check('TyranoScript in a folder: only shown text changes', () => roundTrip({
    root: game({ 'tyrano/tyrano.js': '//', 'data/scenario/first.ks': KS, 'index.html': '<html>' }), engine: 'tyrano', terms: KS_TERMS,
    inspect: root => assert.equal(fs.readFileSync(path.join(root, 'data/scenario/first.ks'), 'utf8'), KS_AFTER) }));

  // A font by hand: "a" is drawn, "\u00e3" is listed with an empty drawing.
  const font = () => {
    const words = (...list) => { const out = Buffer.alloc(list.length * 2); list.forEach((value, i) => out.writeUInt16BE(value & 0xffff, i * 2)); return out; };
    const map = words(4, 40, 0, 6, 0, 0, 0, 0x61, 0xe3, 0xffff, 0, 0x61, 0xe3, 0xffff, 1 - 0x61, 2 - 0xe3, 1, 0, 0, 0);
    const parts = { cmap: Buffer.concat([words(0, 1, 3, 1, 0, 12), map]), glyf: Buffer.alloc(8, 1), head: Buffer.alloc(54), loca: words(0, 0, 4, 4) };
    let at = 12 + 16 * 4, index = [];
    for (const [name, data] of Object.entries(parts)) {
      const row = Buffer.alloc(16); row.write(name, 'latin1'); row.writeUInt32BE(at, 8); row.writeUInt32BE(data.length, 12); index.push(row); at += data.length;
    }
    return Buffer.concat([Buffer.from([0, 1, 0, 0, 0, 4, 0, 0, 0, 0, 0, 0]), ...index, ...Object.values(parts)]);
  };
  const FACE = "@font-face { font-family: 'Own'; src: url('../../data/others/own%20font.ttf') format('truetype'); font-weight:normal }";
  const FONT_GAME = { 'tyrano/tyrano.js': '//', 'tyrano/css/font.css': FACE, 'data/others/own font.ttf': font(), 'data/scenario/first.ks': 'The gate is open.' };
  const GATE = { 'The gate is open.': KS_TERMS['The gate is open.'] };
  const widened = css => { assert.ok(css.startsWith(FACE)); assert.match(css, /font-family: 'Own'; src: local\("Segoe UI"\).*unicode-range: [^;]*U\+E3[,;]/); };

  await check('TyranoScript: letters the font leaves blank come from another font, and the original returns', () => roundTrip({
    root: game(FONT_GAME), engine: 'tyrano', terms: GATE,
    inspect: root => widened(fs.readFileSync(path.join(root, 'tyrano/css/font.css'), 'utf8')) }));

  await check('TyranoScript in app.asar: the font declaration inside the archive is widened too', async () => {
    const root = game({ 'game.exe': 'MZ', 'resources/x.txt': '' });
    AsarRepacker.pack(game(FONT_GAME), path.join(root, 'resources/app.asar'), { integrity: true });
    await roundTrip({ root, engine: 'tyrano', terms: GATE, inspect: () => {
      const out = path.join(root, '..', 'unpacked-font');
      AsarUtil.extractAll(path.join(root, 'resources/app.asar'), out);
      widened(fs.readFileSync(path.join(out, 'tyrano/css/font.css'), 'utf8'));
    } });
  });

  await check('a text without missing letters leaves the font declaration alone', () => {
    const { withLetters, MARK } = require('../../../src/engines/script/webFontLetters');
    assert.equal(withLetters(FACE, 'tyrano/css/font.css', font, ['Ola']), null);
    assert.ok(withLetters(FACE, 'tyrano/css/font.css', font, ['p\u00e3o']).includes(MARK));
    assert.equal(withLetters(FACE, 'tyrano/css/font.css', () => Buffer.from('not a font'), ['p\u00e3o']), null);
  });

  await check('TyranoScript in app.asar: the other files keep their bytes and integrity', async () => {
    const source = game({ 'tyrano/tyrano.js': 'engine();', 'data/scenario/first.ks': KS, 'data/bgimage/room.png': Buffer.from([1, 2, 3, 255]), 'package.json': '{}' });
    const root = game({ 'game.exe': 'MZ', 'resources/x.txt': '' });
    AsarRepacker.pack(source, path.join(root, 'resources/app.asar'), { integrity: true });
    await roundTrip({ root, engine: 'tyrano', terms: KS_TERMS, inspect: () => {
      const out = path.join(root, '..', 'unpacked');
      AsarUtil.extractAll(path.join(root, 'resources/app.asar'), out);
      assert.equal(fs.readFileSync(path.join(out, 'data/scenario/first.ks'), 'utf8'), KS_AFTER);
      assert.deepEqual(fs.readFileSync(path.join(out, 'data/bgimage/room.png')), Buffer.from([1, 2, 3, 255]));
      const info = AsarUtil.readHeader(path.join(root, 'resources/app.asar')).filesTree.data.files.scenario.files['first.ks'];
      assert.equal(info.integrity.hash, AsarRepacker.fileIntegrity(path.join(out, 'data/scenario/first.ks')).hash);
    } });
  });

  await check('a scenario changed after extraction is refused', () => refusesStale(
    game({ 'tyrano/tyrano.js': '//', 'data/scenario/first.ks': 'The gate is open.' }),
    root => fs.writeFileSync(path.join(root, 'data/scenario/first.ks'), 'The gate is shut.'), KS_TERMS));

  await check('wide brackets that a service made ASCII go back wide, and an added tag stays pending', async () => {
    const adapter = await adapterOf(game({ 'tyrano/tyrano.js': '//', 'data/scenario/first.ks': KS }));
    const { normalize } = require('../../../src/core/quality/translationQuality');
    for (const [original, answer, expected] of [
      ['\uFF3BGuard\uFF3D', '[Guarda]', '\uFF3BGuarda\uFF3D'],
      ['Hey \uFF3BMira\uFF3D, take the [b]key[/b].', 'Ei [Mira], pegue a [b]chave[/b].', 'Ei \uFF3BMira\uFF3D, pegue a [b]chave[/b].'],
      ['The [b]key[/b].', 'A [b]chave[/b].', 'A [b]chave[/b].'],
    ]) {
      assert.equal(normalize(original, answer, 'pt'), expected);
      assert.deepEqual(adapter.refusedTranslation({ original }, expected), []);
      if (answer !== expected) assert.ok(adapter.refusedTranslation({ original }, answer).includes('TAG_ADDED'), answer);
    }
  });

  await check('a translation that would become a command or a tag stays pending', async () => {
    const adapter = await adapterOf(game({ 'tyrano/tyrano.js': '//', 'data/scenario/first.ks': KS }));
    const text = { original: 'The gate is open.' };
    assert.deepEqual(adapter.refusedTranslation(text, 'O portão abriu.'), []);
    for (const bad of ['*O portão', ' @portão', ';portão', '#portão', 'O [portão', 'O portão]', 'O portão\nabriu']) assert.equal(adapter.refusedTranslation(text, bad).length, 1, bad);
  });

  await check('Kirikiri: the translation goes to the next patch archive and the game archives stay', async () => {
    const root = game({ 'game.exe': 'MZ', 'data.xp3': xp3({ 'system/Initialize.tjs': INITIALIZE, 'scenario/first.ks': 'Old version of the line.', 'scenario/two.ks': KS }),
      'patch.xp3': xp3({ 'first.ks': 'Newest version of the line.' }) });
    await roundTrip({ root, engine: 'krkr', terms: { ...KS_TERMS, 'Newest version of the line.': 'Versão mais nova da linha.' }, inspect: (_, before) => {
      const archive = new Xp3(path.join(root, 'patch2.xp3'));
      assert.deepEqual(archive.entries.map(entry => entry.name).sort(), ['first.ks', 'two.ks']);
      const read = name => archive.read(archive.entries.find(entry => entry.name === name));
      assert.deepEqual([...read('two.ks').subarray(0, 2)], [0xff, 0xfe]);
      assert.equal(read('two.ks').toString('utf16le', 2), KS_AFTER);
      assert.equal(read('first.ks').toString('utf16le', 2), 'Versão mais nova da linha.');
      const after = snapshot(root);
      for (const name of ['data.xp3', 'patch.xp3']) assert.equal(after[name], before[name]);
    } });
  });

  await check('Kirikiri: Shift_JIS and compressed scripts are read', async () => {
    const hello = Buffer.concat([Buffer.from([0x82, 0xb1, 0x82, 0xf1, 0x82, 0xc9, 0x82, 0xbf, 0x82, 0xcd]), Buffer.from('[p]')]);
    const plain = Buffer.from('さようなら', 'utf16le'), packed = zlib.deflateSync(plain), sizes = Buffer.alloc(16);
    sizes.writeBigUInt64LE(BigInt(packed.length)); sizes.writeBigUInt64LE(BigInt(plain.length), 8);
    const root = game({ 'data.xp3': xp3({ 'Initialize.tjs': INITIALIZE, 'a.ks': hello, 'b.ks': Buffer.concat([Buffer.from([0xfe, 0xfe, 2, 0xff, 0xfe]), sizes, packed]) }) });
    const { texts } = await (await adapterOf(root)).extract(root);
    assert.deepEqual(texts.map(text => text.original), ['こんにちは', 'さようなら']);
  });

  await check('Kirikiri: protected, encrypted and scrambled scripts, and games without patch loading, are refused', async () => {
    const files = { 'Initialize.tjs': INITIALIZE, 'first.ks': 'The gate is open.' };
    for (const [archive, code] of [[xp3(files, { flags: 0x80000000 }), 'KIRIKIRI_PROTECTED'], [xp3(files, { corrupt: true }), 'KIRIKIRI_PROTECTED'],
      [xp3({ ...files, 'first.ks': Buffer.from([0xfe, 0xfe, 1, 0xff, 0xfe, 9, 9]) }), 'KIRIKIRI_PROTECTED'],
      [xp3({ ...files, 'Initialize.tjs': 'start();' }), 'KIRIKIRI_PATCH_NOT_LOADED'], [xp3({ 'a.txt': 'x' }), 'KIRIKIRI_NO_KAG_TEXT']]) {
      const root = game({ 'data.xp3': archive }), before = snapshot(root);
      const result = await new Pipeline().run(root, options({}));
      assert.equal(result.success, false);
      assert.equal((await (await adapterOf(root)).extract(root)).code, code);
      assert.deepEqual(snapshot(root), before);
    }
  });

  await check('ChoiceScript: text, options and titles change; commands, names and blocks stay', () => {
    const scene = ['*title The Long Road', '*create name "Never touch"', '*comment A note for me', 'You see ${name} at @{(day) dawn|dusk} in [i]the hall[/i].', '',
      '*choice', '  #Open the door', '    *set x "a"&"b"', '    It creaks loudly.', '    *goto end_scene', '  *if ((name#1) = "A") #Call them again',
      '    *page_break Keep walking', '  *hide_reuse *if (x > 2) #Run away', '*stat_chart', '  text name Player Name', '  percent luck', 'The end is near.', '*label end_scene', '*finish'].join('\n');
    const terms = { 'The Long Road': 'A Longa Estrada', 'You see ${name} at @{(day) dawn|dusk} in [i]the hall[/i].': 'Você vê ${name} em @{(day) dawn|dusk} no [i]salão[/i].',
      'Open the door': 'Abrir a porta', 'It creaks loudly.': 'Ela range alto.', 'Call them again': 'Chamar de novo', 'Keep walking': 'Continue andando', 'Run away': 'Fugir daqui', 'The end is near.': 'O fim está perto.' };
    return roundTrip({ root: game({ 'web/mygame/scenes/startup.txt': scene }), engine: 'choicescript', terms,
      inspect: root => assert.equal(fs.readFileSync(path.join(root, 'web/mygame/scenes/startup.txt'), 'utf8'), Object.entries(terms).reduce((text, [from, to]) => text.replace(from, to), scene)) });
  });

  await check('Visual Novel Maker: messages and phrases change; ids and other languages stay', () => {
    const id = letter => letter.repeat(36) + '.json';
    const scene = { uid: 'A'.repeat(36), items: { name: 'Scene one here', commands: [{ id: 'gs.ShowMessage', params: { message: { lcId: 'K1', defaultText: 'Hello {GT:3}, come in.' }, characterId: 'B' } }] } };
    const bundle = name => ({ uid: 'C'.repeat(36), items: { name, phrases: { K1: 'Hello {GT:3}, come in.', K2: 'Start a new game' } } });
    const files = { ['data/' + id('A')]: JSON.stringify(scene), ['data/' + id('C')]: JSON.stringify(bundle('System'), null, 2), ['data/' + id('D')]: JSON.stringify(bundle('System.de')), 'data/other.json': '{"defaultText":"Not mine"}' };
    const root = game(files);
    return (async () => {
      const adapter = await adapterOf(root), before = snapshot(root);
      assert.equal(adapter.id, 'vnmaker');
      const terms = { 'Hello {GT:3}, come in.': 'Olá {GT:3}, entre.', 'Start a new game': 'Começar um novo jogo' }, run = options(terms);
      const result = await new Pipeline().run(root, run);
      assertWritten(result);
      assert.equal(result.appliedCount, 3);
      const read = letter => JSON.parse(fs.readFileSync(path.join(root, 'data', id(letter)), 'utf8'));
      scene.items.commands[0].params.message.defaultText = 'Olá {GT:3}, entre.';
      assert.deepEqual(read('A'), scene);
      assert.deepEqual(read('C').items.phrases, { K1: 'Olá {GT:3}, entre.', K2: 'Começar um novo jogo' });
      assert.equal(snapshot(root)['data/' + id('D')], before['data/' + id('D')]);
      assert.equal((await adapter.rollback(root, { sessionId: run.sessionId })).success, true);
      assert.deepEqual(snapshot(root), before);
    })();
  });

  await check('SRPG Studio: the official Localization folder is translated; the packed game is refused', async () => {
    const base = 'Localization/portuguese/';
    await roundTrip({ root: game({ [base + 'players.json']: '[{"id": 0,"name": "Young Hero","desc": "Seeks the lost crown","command": [],"msg": ["Follow me now"]}]',
      [base + 'characters.json']: '[{"id":0,"name":"Young Hero"}]', [base + 'titles.json']: '{"id3":"voice","id1":"Hidden key"}', 'Localization/english/players.json': '[{"name":"Other"}]' }),
    engine: 'srpg', terms: { 'Young Hero': 'Jovem Herói', 'Seeks the lost crown': 'Procura a coroa perdida', 'Follow me now': 'Siga-me agora' },
    inspect: root => assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root, base + 'players.json'), 'utf8')),
      [{ id: 0, name: 'Jovem Herói', desc: 'Procura a coroa perdida', command: [], msg: ['Siga-me agora'] }]) });
    const packed = game({ 'game.exe': 'MZ', 'data.dts': 'SDTS' }), before = snapshot(packed);
    assert.equal((await new Pipeline().run(packed, options({}))).status, 'BLOCKED_PROTECTED_ARCHIVE');
    assert.deepEqual(snapshot(packed), before);
  });
  finish();
})();
