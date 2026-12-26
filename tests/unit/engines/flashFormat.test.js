'use strict';
// Adobe Flash on an invented movie built here, byte by byte: sentences of the
// code and text fields change; commands, compared texts and names stay.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { check, game, adapterOf, roundTrip, refusesStale, finish } = require('../../formatFixture');
const Swf = require('../../../src/engines/flash/swfFile');
const Abc = require('../../../src/engines/flash/abcFile');
const { readFont } = require('../../../src/engines/flash/fontLetters');

const u16 = value => { const out = Buffer.alloc(2); out.writeUInt16LE(value); return out; };
const u32 = value => { const out = Buffer.alloc(4); out.writeUInt32LE(value); return out; };
const z = text => Buffer.from(text + '\0');
const tag = (type, content) => Buffer.concat([u16((type << 6) | 63), u32(content.length), content]);

// One script: names first, then the instructions that use the texts.
function code(steps) {
  const strings = [''], names = [];
  const string = text => { let at = strings.indexOf(text); if (at < 0) at = strings.push(text) - 1; return at; };
  const name = text => { const at = string(text); let found = names.indexOf(at); if (found < 0) found = names.push(at) - 1; return found + 1; };
  const n = value => Abc.u30(value), op = (byte, ...rest) => Buffer.concat([Buffer.from([byte]), ...rest.map(n)]);
  const push = text => op(0x2c, string(text));
  const body = [];
  for (const [kind, ...args] of steps) {
    if (kind === 'set') body.push(op(0xd0), push(args[1]), op(0x61, name(args[0])));
    if (kind === 'join') body.push(op(0xd0), push(args[1]), op(0xd1), op(0xa0), op(0x61, name(args[0])));
    if (kind === 'call') body.push(op(0xd0), push(args[1]), Buffer.concat([op(0x4f, name(args[0])), n(1)]));
    if (kind === 'compare') body.push(op(0xd0), op(0x66, name(args[0])), push(args[1]), op(0xab), op(0x29));
    if (kind === 'list') body.push(op(0xd0), ...args.slice(1).map(push), op(0x56, args.length - 1), op(0x61, name(args[0])));
  }
  body.push(op(0x47));
  const bytes = Buffer.concat(body);
  const pool = strings.slice(1).map(text => Buffer.concat([n(Buffer.byteLength(text)), Buffer.from(text)]));
  return Buffer.concat([u16(16), u16(46), n(0), n(0), n(0), n(strings.length), ...pool, n(2), Buffer.from([0x16]), n(0), n(0),
    n(names.length + 1), ...names.map(at => Buffer.concat([Buffer.from([0x07]), n(1), n(at)])),
    n(1), n(0), n(0), n(0), Buffer.from([0]), n(0), n(0), n(1), n(0), n(0),
    n(1), n(0), n(4), n(2), n(0), n(1), n(bytes.length), bytes, n(0), n(0)]);
}
const field = (id, text) => tag(37, Buffer.concat([u16(id), Buffer.from([0]), Buffer.from([0x81, 0x01]), u16(1), u16(240), z(''), z(text)]));
// Letters a, b and n; each drawing is one distinct byte.
const font = Buffer.concat([u16(1), Buffer.from([0x84, 0, 4]), Buffer.from('Demo'), u16(3), u16(8), u16(9), u16(10), u16(11), Buffer.from([0xa1, 0xb2, 0xc3]),
  u16(97), u16(98), u16(110), u16(1), u16(2), u16(3), u16(10), u16(20), u16(30), Buffer.from([0, 0, 0]), u16(0)]);
const zones = Buffer.concat([u16(1), Buffer.from([0]), ...[1, 2, 3].map(value => Buffer.alloc(10, value))]);
const STEPS = [
  ['set', 'line', 'The gate is open.'], ['join', 'line', 'You are carrying '], ['call', 'say', 'Who goes there?'], ['call', 'say', 'Come in, friend.'],
  ['call', 'say', 'Mind the wet step.'], ['call', 'say', 'Welcome!'], ['list', 'menu', 'Look around', '[Leave the room]'],
  ['call', 'gotoAndStop', 'Walk'], ['call', 'gotoAndPlay', 'Walk to door'], ['compare', 'state', 'Door is shut'], ['set', 'state', 'Door is shut'],
  ['set', 'pose', 'Standing'], ['call', 'trace', 'Debug line only'], ['set', 'file', 'music/theme.mp3'], ['set', 'line', 'Named Place']];
const TERMS = { 'The gate is open.': 'O portão está aberto.', 'You are carrying ': 'Você carrega ', 'Who goes there?': 'Quem está aí?', 'Come in, friend.': 'Entre, amigo.',
  'Mind the wet step.': 'Cuidado com o degrau.', 'Welcome!': 'Boas vindas!', 'Look around': 'Olhar em volta', '[Leave the room]': '[Sair da sala]', 'Start game': 'Começar jogo' };
function movie({ packed = true, steps = STEPS, extra = [] } = {}) {
  const body = Buffer.concat([Buffer.from([0]), u16(24 << 8), u16(1), tag(69, u32(8)), tag(75, font), tag(73, zones), field(2, 'Start game'),
    tag(43, z('Named Place')), tag(82, Buffer.concat([u32(1), z(''), code(steps)])), ...extra, tag(1, Buffer.alloc(0)), u16(0)]);
  return Buffer.concat([Buffer.from(packed ? 'CWS' : 'FWS'), Buffer.from([15]), u32(body.length + 8), packed ? zlib.deflateSync(body) : body]);
}
const PLAYER = Buffer.concat([Buffer.from('MZ'), Buffer.alloc(3000, 7)]);
const projector = swf => Buffer.concat([PLAYER, swf, u32(0xFA123456), u32(swf.length)]);
const pool = file => { const read = Swf.readMovie(fs.readFileSync(file)), at = read.tags.find(item => item.type === 82); return Abc.parse(read.body.subarray(at.at + 5, at.end)).strings; };

(async () => {
  await check('a movie inside its player: only shown text changes, the player keeps its bytes', () => roundTrip({
    root: game({ 'game.exe': projector(movie()) }), engine: 'flash', terms: TERMS, inspect: root => {
      const file = path.join(root, 'game.exe'), bytes = fs.readFileSync(file), strings = pool(file);
      assert.ok(bytes.subarray(0, PLAYER.length).equals(PLAYER));
      assert.equal(bytes.readUInt32LE(bytes.length - 4), bytes.length - 8 - PLAYER.length);
      for (const [from, to] of Object.entries(TERMS)) if (from !== 'Start game') assert.ok(strings.includes(to) && !strings.includes(from), to);
      for (const kept of ['Walk', 'Walk to door', 'Door is shut', 'Standing', 'Debug line only', 'music/theme.mp3', 'Named Place']) assert.ok(strings.includes(kept), kept);
      const read = Swf.readMovie(bytes);
      assert.equal(Swf.editText(read.body, read.tags.find(item => item.type === 37)).value, 'Começar jogo');
    } }));

  await check('a loose movie without compression', () => roundTrip({
    root: game({ 'story.swf': movie({ packed: false }) }), engine: 'flash', terms: TERMS,
    inspect: root => assert.equal(fs.readFileSync(path.join(root, 'story.swf'), 'latin1').slice(0, 3), 'FWS') }));

  await check('a letter missing from the embedded font is drawn like the one without accent', async () => {
    const root = game({ 'game.exe': projector(movie()) }), adapter = await adapterOf(root), { texts } = await adapter.extract(root);
    await adapter.apply(root, texts, new Map(texts.map(text => [text.id, TERMS[text.original]])), { sessionId: 'font' });
    const read = Swf.readMovie(fs.readFileSync(path.join(root, 'game.exe'))), added = readFont(read.body, read.tags.find(item => item.type === 75));
    assert.deepEqual(added.codes, [...'abnáã'].map(letter => letter.charCodeAt(0)));
    assert.deepEqual(added.shapes.map(shape => shape[0]), [0xa1, 0xb2, 0xc3, 0xa1, 0xa1]);
    assert.deepEqual(added.advances.map(value => value.readUInt16LE()), [10, 20, 30, 10, 10]);
    const zone = read.tags.find(item => item.type === 73);
    assert.deepEqual([...read.body.subarray(zone.at + 3, zone.end)].filter((_, index) => index % 10 === 0), [1, 2, 3, 1, 1]);
    assert.ok((await adapter.extract(root, { verifyTargetLocale: true })).texts.some(text => text.original === 'Boas vindas!'));
  });

  await check('a font also used by fixed text keeps the order of its letters', async () => {
    const fixed = tag(11, Buffer.concat([u16(9), Buffer.from([0, 0, 8, 8, 0x88]), u16(1), u16(240), Buffer.from([1, 2, 10, 0])]));
    const root = game({ 'game.exe': projector(movie({ extra: [fixed] })) }), adapter = await adapterOf(root), { texts } = await adapter.extract(root);
    await adapter.apply(root, texts, new Map(texts.map(text => [text.id, TERMS[text.original]])), { sessionId: 'fixed' });
    const read = Swf.readMovie(fs.readFileSync(path.join(root, 'game.exe'))), at = read.tags.find(item => item.type === 75);
    assert.ok(read.body.subarray(at.at, at.end).equals(font));
  });

  await check('brackets are words here, but they must stay; other codes too', async () => {
    const adapter = await adapterOf(game({ 'story.swf': movie() }));
    assert.deepEqual(adapter.refusedTranslation({ original: '[Leave {n} rooms]' }, '[Sair de {n} salas]'), []);
    for (const bad of ['Sair de {n} salas', '[Sair das salas]']) assert.deepEqual(adapter.refusedTranslation({ original: '[Leave {n} rooms]' }, bad), ['GAME_CODES_CHANGED']);
  });

  await check('a movie changed after extraction is refused', () => refusesStale(game({ 'story.swf': movie() }),
    root => fs.writeFileSync(path.join(root, 'story.swf'), movie({ steps: [['set', 'line', 'Another line here.']] })), TERMS));

  await check('unknown code and LZMA are refused with a reason; an engine with a .swf of its own is not a Flash game', async () => {
    const broken = movie({ packed: false });
    broken.writeUInt16LE(99, broken.indexOf(Buffer.concat([u16(16), u16(46)])) + 2);
    const lzma = movie({ packed: false }); lzma.write('ZWS', 0, 'latin1');
    for (const [bytes, reason] of [[broken, /ABC_VERSION_99/], [lzma, /FLASH_LZMA_NOT_SUPPORTED/]]) {
      const root = game({ 'story.swf': bytes }), result = await (await adapterOf(root)).extract(root);
      assert.ok(result.warnings.some(text => reason.test(text)), JSON.stringify(result.warnings));
    }
    const other = await adapterOf(game({ 'game.exe': 'MZ', 'intro.swf': movie() }));
    assert.notEqual(other.id, 'flash');
  });
  finish();
})();
