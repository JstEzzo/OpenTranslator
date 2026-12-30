'use strict';
// GameMaker data.win, Unity IL2CPP metadata and Unreal .pak on synthetic files
// built here byte by byte, apart from the code under test.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { check, game, adapterOf, roundTrip, refusesStale, assertWritten, options, Pipeline, finish, snapshot } = require('../../formatFixture');
const LocRes = require('../../../src/engines/unreal/unrealLocResProvider');
const { Pak, priority } = require('../../../src/engines/unreal/pakFormat');
const Il2cpp = require('../../../src/engines/unity/il2cppFormat');
const UnityAdapter = require('../../../src/engines/unity/unityAdapter');
const u32 = value => { const out = Buffer.alloc(4); out.writeUInt32LE(value >>> 0); return out; };
const i32 = value => { const out = Buffer.alloc(4); out.writeInt32LE(value); return out; };
const u64 = value => { const out = Buffer.alloc(8); out.writeBigUInt64LE(BigInt(value)); return out; };
const sha1 = bytes => crypto.createHash('sha1').update(bytes).digest();

// ---- GameMaker: CODE names one string by address and uses the others by position.
function dataWin(strings, { named = [0], range = 0xff, code = true } = {}) {
  const chunk = (name, body) => Buffer.concat([Buffer.from(name), u32(body.length), body]);
  const pieces = strings.map(text => { const bytes = Buffer.from(text); return Buffer.concat([u32(bytes.length), bytes, Buffer.alloc(4 - (bytes.length % 4))]); });
  const codeBody = size => (code ? Buffer.concat([u32(named.length), ...size]) : Buffer.alloc(4));
  const codeSize = code ? 4 + named.length * 4 : 4;
  const fontAt = 8 + 8 + codeSize + 8, fontBody = Buffer.concat([u32(1), u32(fontAt + 8), Buffer.alloc(24), u32(range)]);
  const strgAt = fontAt + fontBody.length + 8, address = [];
  let at = strgAt + 4 + strings.length * 4;
  for (const piece of pieces) { address.push(at); at += piece.length; }
  const body = Buffer.concat([chunk('CODE', codeBody(named.map(index => u32(address[index] + 4)))), chunk('FONT', fontBody),
    chunk('STRG', Buffer.concat([u32(strings.length), ...address.map(u32), ...pieces])), chunk('TXTR', Buffer.alloc(16, 7)), chunk('AUDO', Buffer.alloc(12, 9))]);
  return Buffer.concat([Buffer.from('FORM'), u32(body.length), body]);
}
// Reads the table the way the game does: position -> address -> size + text.
function readWin(bytes) {
  assert.equal(bytes.readUInt32LE(4), bytes.length - 8);
  const chunks = {};
  for (let at = 8; at < bytes.length; at += 8 + bytes.readUInt32LE(at + 4)) chunks[bytes.toString('latin1', at, at + 4)] = at + 8;
  const count = bytes.readUInt32LE(chunks.STRG);
  return { chunks, strings: Array.from({ length: count }, (_, index) => { const at = bytes.readUInt32LE(chunks.STRG + 4 + index * 4); const size = bytes.readUInt32LE(at); assert.equal(bytes[at + 4 + size], 0); return bytes.toString('utf8', at + 4, at + 4 + size); }) };
}
const WIN = ['obj named like text', 'The door is locked.', 'confirm', 'You found %d coins!', 'snd_open door.wav', '12345'];
const WIN_TERMS = { 'The door is locked.': 'A porta está trancada e não abre de jeito nenhum.', 'You found %d coins!': 'Você achou %d moedas!' };

// ---- Unity: header, literal table, literal data, and another table after them.
function metadata(literals, { version = 29, signature = 0xfab11baf } = {}) {
  const texts = literals.map(text => Buffer.from(text)), table = 256;
  let at = 0;
  const rows = texts.map(text => { const row = Buffer.concat([u32(text.length), u32(at)]); at += text.length; return row; });
  const data = Buffer.concat(texts), start = table + rows.length * 8, header = Buffer.alloc(256);
  [signature, version, table, rows.length * 8, start, data.length].forEach((value, index) => header.writeUInt32LE(value >>> 0, index * 4));
  return Buffer.concat([header, ...rows, data, Buffer.from('OTHER TABLES STAY')]);
}
function readMetadata(bytes) {
  const [table, size, data, dataSize] = [8, 12, 16, 20].map(at => bytes.readUInt32LE(at));
  assert.ok(data + dataSize <= bytes.length);
  return Array.from({ length: size / 8 }, (_, index) => { const at = table + index * 8, start = data + bytes.readUInt32LE(at + 4); return bytes.toString('utf8', start, start + bytes.readUInt32LE(at)); });
}
const META = 'Game_Data/il2cpp_data/Metadata/global-metadata.dat';

// ---- Unreal
const text = value => Buffer.concat([i32(value.length + 1), Buffer.from(value + '\0')]);
function locres(values) {
  const keys = Object.fromEntries(Object.entries(values).map(([key, value], index) => [key, { value, sourceHash: 100 + index, keyHash: 200 + index, namespaceHash: 7 }]));
  return LocRes.buildLocRes({ UI: keys }, { version: 3 });
}
function footer(version, indexAt, index, { encrypted = 0, names = ['Zlib'] } = {}) {
  return Buffer.concat([Buffer.alloc(16), Buffer.from([encrypted]), u32(0x5a6f12e1), u32(version), u64(indexAt), u64(index.length), sha1(index),
    ...(version === 9 ? [Buffer.from([0])] : []), ...(version >= 8 ? Array.from({ length: 5 }, (_, n) => { const out = Buffer.alloc(32); out.write(names[n] || ''); return out; }) : [])]);
}
// Versions up to 9: every record is whole. Data is split in blocks when packed.
function oldPak(version, files, options = {}) {
  const parts = [], index = [text('../../../'), i32(Object.keys(files).length)];
  let at = 0;
  for (const [name, bytes] of Object.entries(files)) {
    const halves = [bytes.subarray(0, 40), bytes.subarray(40)].map(part => zlib.deflateSync(part)), base = 53 + 4 + 32 + (version >= 5 ? 0 : at);
    const record = offset => Buffer.concat([u64(offset), u64(halves[0].length + halves[1].length), u64(bytes.length), u32(1), sha1(bytes), u32(2),
      u64(base), u64(base + halves[0].length), u64(base + halves[0].length), u64(base + halves[0].length + halves[1].length), Buffer.from([0]), u32(65536)]);
    index.push(text(name), record(at));
    parts.push(record(0), ...halves);
    at += 89 + halves[0].length + halves[1].length;
  }
  const list = Buffer.concat(index);
  return Buffer.concat([...parts, list, footer(version, at, list, options)]);
}
// Version 11: packed records, names in a folder index of its own.
function newPak(files, { compressed = true, ...options } = {}) {
  const parts = [], records = [], folders = [];
  let at = 0, place = 0;
  for (const [name, bytes] of Object.entries(files)) {
    const stored = compressed ? zlib.deflateSync(bytes) : bytes;
    const flags = ((7 * 2 ** 29) + (compressed ? 2 ** 23 + 2 ** 6 : 0) + 1) >>> 0;
    const record = Buffer.concat([u32(flags), u32(at), u32(bytes.length), ...(compressed ? [u32(stored.length)] : [])]);
    folders.push([name.slice(0, name.lastIndexOf('/') + 1), name.slice(name.lastIndexOf('/') + 1), place]);
    records.push(record); place += record.length;
    parts.push(Buffer.alloc(compressed ? 73 : 53, 0xee), stored);
    at += (compressed ? 73 : 53) + stored.length;
  }
  const names = Buffer.concat([i32(folders.length), ...folders.flatMap(([folder, file, where]) => [text(folder), i32(1), text(file), i32(where)])]);
  const packed = Buffer.concat(records);
  const list = Buffer.concat([text('../../../'), i32(folders.length), u64(5), u32(1), u64(0), u64(0), Buffer.alloc(20), u32(1), u64(at), u64(names.length), sha1(names), i32(packed.length), packed, i32(0)]);
  return Buffer.concat([...parts, names, list, footer(11, at + names.length, list, options)]);
}
const PLACE = 'Demo/Content/Localization/Game/en/Game.locres', PAKS = 'Demo/Content/Paks/', ENGINE = { 'Engine/Binaries/ThirdParty/x.txt': '' };
const LOC = { start: 'Start the long journey', hp: 'Health is at {0} points', num: '100' };
const LOC_TERMS = { 'Start the long journey': 'Começar a longa jornada', 'Health is at {0} points': 'A vida está em {0} pontos' };

(async () => {
  await check('GameMaker: sentences change, names and single words stay, the other chunks keep their place', () => {
    const original = dataWin(WIN);
    return roundTrip({ root: game({ 'data.win': original, 'game.exe': 'MZ' }), engine: 'gamemaker', terms: WIN_TERMS, inspect: root => {
      const bytes = fs.readFileSync(path.join(root, 'data.win')), before = readWin(original), after = readWin(bytes);
      assert.deepEqual(after.strings, WIN.map(value => WIN_TERMS[value] || value));
      assert.deepEqual(after.chunks, before.chunks);
      const named = bytes.readUInt32LE(after.chunks.CODE + 4);
      assert.equal(bytes.toString('utf8', named, named + WIN[0].length), WIN[0]);
      assert.deepEqual(bytes.subarray(after.chunks.TXTR, after.chunks.TXTR + 16), Buffer.alloc(16, 7));
      assert.deepEqual(bytes.subarray(after.chunks.AUDO, after.chunks.AUDO + 12), Buffer.alloc(12, 9));
    } });
  });
  await check('GameMaker: says when words were left out and when the fonts have no accents', async () => {
    const warnings = async bytes => { const root = game({ 'data.win': bytes }); return (await (await adapterOf(root)).extract(root)).warnings.join(' '); };
    assert.match(await warnings(dataWin(WIN, { range: 0x7f })), /^2 short strings.*accented letters/);
    assert.doesNotMatch(await warnings(dataWin(WIN)), /accented/);
  });
  await check('GameMaker: YYC and damaged files are refused without writing', async () => {
    for (const [bytes, code] of [[dataWin(WIN, { code: false }), 'GAMEMAKER_YYC'], [dataWin(WIN).subarray(0, 200), 'GAMEMAKER_DATA_UNREADABLE']]) {
      const root = game({ 'data.win': bytes }), before = snapshot(root), result = await (await adapterOf(root)).extract(root);
      assert.deepEqual([result.success, result.code], [false, code]);
      assert.deepEqual(snapshot(root), before);
    }
  });
  // Real game, 2026-12-23: 89 written lines were reported as pending.
  await check('a sentence that became one word is found again after writing', async () => {
    const line = 'Go back now', terms = { 'The door is locked.': 'A porta está trancada.', [line]: 'SAIR' };
    const win = game({ 'data.win': dataWin([WIN[0], 'The door is locked.', line]) });
    const meta = game({ [META]: metadata(['The door is locked.', line]), 'GameAssembly.dll': 'MZ', 'UnityPlayer.dll': 'MZ', 'Game.exe': 'MZ', 'Game_Data/globalgamemanagers': '' });
    const loose = game({ 'Game.exe': 'MZ', 'texts/lines.txt': 'The door is locked.\nGo back now\n' });
    for (const root of [win, meta, loose]) {
      const result = await new Pipeline().run(root, options(terms, { allowGenericScan: true }));
      const check = result.verification || result.certificate?.verification || {};
      assert.deepEqual([check.checked, check.missing], [2, 0], root + JSON.stringify([result.status, result.error, check]));
    }
  });
  // Real game, 2026-12-23: one such line made the whole translation fail.
  await check('one line that lost a game code stays pending and the others are written', async () => {
    const line = 'Press [key_use] to open.', terms = { 'The door is locked.': 'A porta está trancada.', [line]: 'Aperte o botão para abrir.' };
    const win = game({ 'data.win': dataWin([WIN[0], 'The door is locked.', line]) });
    const pak = game({ ...ENGINE, [PAKS + 'Demo.pak']: oldPak(7, { [PLACE]: locres({ a: 'The door is locked.', b: line }) }) });
    // RPG Maker VX Ace: Data/Actors.rvdata2 with two descriptions (Ruby Marshal 4.8).
    const symbol = s => Buffer.concat([Buffer.from([0x3a, s.length + 5]), Buffer.from(s)]);
    const ruby = (s, first) => Buffer.concat([Buffer.from([0x49, 0x22, s.length + 5]), Buffer.from(s), Buffer.from([6]), first ? symbol('E') : Buffer.from([0x3b, 7]), Buffer.from('T')]);
    const actors = Buffer.concat([Buffer.from([4, 8, 0x5b, 7, 0x6f]), symbol('RPG::Actor'), Buffer.from([6]), symbol('@description'), ruby('The door is locked.', true),
      Buffer.from([0x6f, 0x3b, 0, 6, 0x3b, 6]), ruby(line)]);
    const ace = game({ 'Game.exe': 'MZ', 'Game.rvproj2': '', 'Data/Actors.rvdata2': actors });
    for (const root of [win, pak, ace]) {
      const result = await new Pipeline().run(root, options(terms, { allowPartial: true }));
      assert.equal(result.appliedCount, 1, JSON.stringify([result.status, result.error]));
      assert.equal(result.transactionInfo?.committed, true);
    }
    assert.deepEqual(readWin(fs.readFileSync(path.join(win, 'data.win'))).strings, [WIN[0], 'A porta está trancada.', line]);
  });
  await check('GameMaker: a data file changed after extraction is refused', () => refusesStale(game({ 'data.win': dataWin(WIN) }),
    root => fs.writeFileSync(path.join(root, 'data.win'), dataWin(WIN.map(value => value.replace('locked', 'closed')))), WIN_TERMS));

  await check('Unity IL2CPP: sentences of the code change, the rest of the metadata stays, and it is restored', async () => {
    const literals = ['The bridge has fallen.', 'player_name', 'Error: value is null', 'Attack', 'Press any key to begin', '勇者'];
    const original = metadata(literals), root = game({ [META]: original, 'GameAssembly.dll': 'MZ' });
    const adapter = new UnityAdapter(), { texts } = await adapter.extract(root, { sl: 'en' });
    assert.deepEqual(texts.map(item => item.original), ['The bridge has fallen.', 'Press any key to begin', '勇者']);
    const wanted = ['A ponte caiu há muito tempo.', 'Aperte uma tecla', 'Herói'];
    const result = await adapter.apply(root, texts, new Map(texts.map((item, index) => [item.id, wanted[index]])), { sessionId: 'job' });
    assert.equal(result.success, true, result.error);
    assert.equal(result.count, 3);
    const bytes = fs.readFileSync(path.join(root, META));
    assert.deepEqual(readMetadata(bytes), ['A ponte caiu há muito tempo.', 'player_name', 'Error: value is null', 'Attack', 'Aperte uma tecla', 'Herói']);
    assert.ok(bytes.subarray(0, original.length).includes('OTHER TABLES STAY'));
    assert.equal((await adapter.rollback(root, { sessionId: 'job' })).success, true);
    assert.deepEqual(fs.readFileSync(path.join(root, META)), original);
  });
  await check('Unity IL2CPP: beside language tables, only sentences written next to another language count', () => {
    const literals = ['Left Stick Button', 'Buffer is too small', 'x', '門が開いた。', 'The gate is open.', 'y', 'z', 'Device was removed'];
    const root = game({ [META]: metadata(literals) });
    const all = Il2cpp.open(root, { verifyTargetLocale: true }).units;
    assert.deepEqual(Il2cpp.besideOtherLanguages(Il2cpp.open(root).units, all).map(unit => unit.value), ['The gate is open.']);
  });
  await check('Unity IL2CPP: encrypted, damaged and unknown versions are refused', () => {
    const code = bytes => Il2cpp.open(game({ [META]: bytes })).code;
    assert.equal(code(metadata(['The bridge has fallen.'], { signature: 1 })), 'IL2CPP_METADATA_PROTECTED');
    for (const version of [23, 32, 39]) assert.equal(code(metadata(['The bridge has fallen.'], { version })), 'IL2CPP_METADATA_VERSION');
    const damaged = metadata(['The bridge has fallen.']); damaged.writeUInt32LE(9999, 256);
    assert.equal(code(damaged), 'IL2CPP_METADATA_DAMAGED');
  });

  const packages = { 'version 4': oldPak(4, { [PLACE]: locres(LOC) }), 'version 7': oldPak(7, { [PLACE]: locres(LOC) }), 'version 9': oldPak(9, { [PLACE]: locres(LOC) }),
    'version 11': newPak({ [PLACE]: locres(LOC), 'Demo/Content/a.uasset': Buffer.from('asset') }), 'version 11, not compressed': newPak({ [PLACE]: locres(LOC) }, { compressed: false }) };
  for (const [name, bytes] of Object.entries(packages)) {
    await check('Unreal package ' + name + ': the translation goes to a "_P" package beside it', () => roundTrip({
      root: game({ ...ENGINE, [PAKS + 'Demo-Windows.pak']: bytes }), engine: 'unreal', terms: LOC_TERMS, inspect: (root, before) => {
        const pak = new Pak(path.join(root, PAKS, 'Demo-Windows_900_P.pak'));
        assert.deepEqual([pak.mount, ...pak.files.keys()], ['../../../', PLACE]);
        const entries = LocRes.parseLocRes(pak.read(pak.files.get(PLACE)));
        assert.equal(entries.version, 3);
        assert.deepEqual(Object.entries(entries.namespaces.UI).map(([key, item]) => [key, item.value, item.sourceHash, item.keyHash, item.namespaceHash]),
          [['start', 'Começar a longa jornada', 100, 200, 7], ['hp', 'A vida está em {0} pontos', 101, 201, 7], ['num', '100', 102, 202, 7]]);
        assert.equal(snapshot(root)[PAKS + 'Demo-Windows.pak'], before[PAKS + 'Demo-Windows.pak']);
      } }));
  }
  await check('Unreal: a patch package wins over the base one, and the language follows the source', async () => {
    assert.deepEqual(['a.pak', 'a_P.pak', 'a_2_P.pak', 'a_900_P.pak'].map(priority), [0, 2, 4, 902]);
    const root = game({ ...ENGINE, [PAKS + 'Demo.pak']: oldPak(7, { [PLACE]: locres({ a: 'Old words here' }), [PLACE.replace('/en/', '/ja/')]: locres({ a: '古い言葉' }) }), [PAKS + 'Demo_P.pak']: oldPak(7, { [PLACE]: locres({ a: 'New words here' }) }) });
    const adapter = await adapterOf(root), read = async sl => (await adapter.extract(root, { sl })).texts.map(item => item.original);
    assert.deepEqual([await read('auto'), await read('en'), await read('ja')], [['New words here'], ['New words here'], ['古い言葉']]);
  });
  await check('Unreal: signed, encrypted and unsupported packages are refused with their reason', async () => {
    const read = async files => { const root = game({ ...ENGINE, ...files }), before = snapshot(root), result = await (await adapterOf(root)).extract(root); assert.equal(result.success, false); assert.deepEqual(snapshot(root), before); return result.code + ' ' + result.error; };
    assert.match(await read({ [PAKS + 'Demo.pak']: packages['version 7'], [PAKS + 'Demo.sig']: 'x' }), /^UNREAL_PAK_SIGNED/);
    assert.match(await read({ [PAKS + 'Demo.pak']: oldPak(7, { [PLACE]: locres(LOC) }, { encrypted: 1 }) }), /UNREADABLE.*index is encrypted/);
    assert.match(await read({ [PAKS + 'Demo.pak']: newPak({ [PLACE]: locres(LOC) }, { names: ['Oodle'] }) }), /UNREADABLE.*compressed with Oodle/);
    const damaged = Buffer.from(packages['version 7']); damaged[damaged.length - 70] ^= 1;
    assert.match(await read({ [PAKS + 'Demo.pak']: damaged }), /UNREADABLE.*checksum/);
  });
  finish();
})();
