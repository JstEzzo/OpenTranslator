'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Detector = require('../../../src/core/detection/engineDetector');
const RpgMakerAdapter = require('../../../src/engines/rpgmaker/rpgMakerAdapter');
const GodotAdapter = require('../../../src/engines/godot/godotAdapter');
const GDevelopAdapter = require('../../../src/engines/gdevelop/gdevelopAdapter');

const profiles = [
  {
    id: 'rpgmaker-mv-mz-event-profile-325', engine: 'rpgmaker', fixtureEngineVersion: 'MV 1.6.2 / MZ 1.8.1',
    platform: process.platform, resource: 'RPG Maker event command 325 actor profile',
    states: ['DETECTED', 'EXTRACTABLE', 'APPLICABLE', 'DISK_VERIFIED'],
    conditions: ['MV www/data map event', 'MZ data common event', 'Actor ID preserved'],
    scope: 'Synthetic extracted events, persisted translation and byte-exact recovery'
  },
  {
    id: 'godot-regional-flat-json-catalog', engine: 'godot', fixtureEngineVersion: '4.6.1 / 4.7.0',
    platform: process.platform, resource: 'Unencrypted PCK v3 and v4 regional flat JSON catalogs',
    states: ['DETECTED', 'EXTRACTABLE', 'APPLICABLE', 'DISK_VERIFIED'],
    conditions: ['Unique locale match, or exact locale', 'Flat dictionary', 'Preserves other catalogs'],
    scope: 'Synthetic PCKs, locale matching, persisted translation and byte-exact recovery'
  },
  {
    id: 'gdevelop-legacy-text-string', engine: 'gdevelop', fixtureEngineVersion: '5 through 5.3.188',
    platform: process.platform, resource: 'Legacy GDevelop TextObject::Text string field',
    states: ['DETECTED', 'EXTRACTABLE', 'APPLICABLE', 'DISK_VERIFIED'],
    conditions: ['Global or scene-level legacy object', 'TextObject::Text', 'Modern content.text takes precedence'],
    scope: 'Synthetic legacy TextObject shape based on upstream serializer, persisted translation and byte-exact recovery'
  },
  {
    id: 'godot-regional-csv-tsv-columns', engine: 'godot', fixtureEngineVersion: '4.6.1 / 4.7.0',
    platform: process.platform, resource: 'Unencrypted PCK v3 CSV and v4 TSV localized columns',
    states: ['DETECTED', 'EXTRACTABLE', 'APPLICABLE', 'DISK_VERIFIED'],
    conditions: ['Exact locale wins', 'Region may use a base-language column', 'Ambiguous base locale is rejected'],
    scope: 'Synthetic packed CSV and TSV resources, selection, persisted translation and byte-exact recovery'
  },
  {
    id: 'godot-loose-csv-column-application', engine: 'godot', fixtureEngineVersion: '4.7.2',
    platform: process.platform, resource: 'Loose CSV localization tables',
    states: ['DETECTED', 'EXTRACTABLE', 'APPLICABLE', 'DISK_VERIFIED'],
    conditions: ['Readable key and locale columns', 'Game selects the target locale'],
    scope: 'Two loose CSV layouts, target-column verification, preserved neighboring locales and byte-exact recovery'
  }
];

function makeRoot(parent, name) {
  return fs.mkdtempSync(path.join(parent, name + '-日本語-'));
}

function json(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value));
}

async function verifyCycle(adapter, root, file, original, translation, source, checkData, checkApplied) {
  const bytes = fs.readFileSync(file);
  const options = { sl: source, tl: 'pt-BR', wrapDialogue: false, sessionId: 'repair-fixture' };
  const extracted = await adapter.extract(root, options);
  assert.equal(extracted.success, true, extracted.error);
  const row = extracted.texts.find(text => text.original === original);
  assert.ok(row, 'Expected original display text: ' + original);
  const applied = await adapter.apply(root, [row], new Map([[row.id, translation]]), options);
  assert.equal(applied.success, true, applied.error);
  assert.equal(applied.count, 1);
  assert.notDeepEqual(fs.readFileSync(file), bytes);
  if (checkData) checkData(JSON.parse(fs.readFileSync(file, 'utf8')));
  const fresh = await adapter.extract(root, options);
  assert.equal(fresh.success, true, fresh.error);
  assert.ok(fresh.texts.some(text => text.id === row.id && text.original === translation));
  if (checkApplied) await checkApplied();
  const sessions = adapter.backupManager.listSessions(root);
  assert.equal(sessions.length, 1);
  const restored = adapter.backupManager.restoreSessionBackup(root, { sessionId: sessions[0].sessionId });
  assert.equal(restored.success, true, restored.error);
  assert.deepEqual(fs.readFileSync(file), bytes);
}

async function rpg(parent) {
  for (const version of ['mv', 'mz']) {
    const root = makeRoot(parent, version);
    const game = version === 'mv' ? path.join(root, 'www') : root;
    const dir = path.join(game, 'data');
    const core = version === 'mv' ? 'rpg_core.js' : 'rmmz_core.js';
    const engineVersion = version === 'mv' ? '1.6.2' : '1.8.1';
    fs.mkdirSync(path.join(game, 'js'), { recursive: true });
    fs.writeFileSync(path.join(game, 'js', core), 'Utils.RPGMAKER_VERSION = "' + engineVersion + '";');
    json(path.join(dir, 'System.json'), { gameTitle: 'Fixture' });
    const events = [{ code: 325, indent: 0, parameters: [7, 'An experienced navigator'] }];
    const file = path.join(dir, version === 'mv' ? 'Map001.json' : 'CommonEvents.json');
    json(file, version === 'mv' ? { events: [null, { pages: [{ list: events }] }] } : [null, { list: events }]);
    const detected = await Detector.detect(root);
    assert.equal(detected.engine, version);
    assert.equal(detected.engineVersion, version.toUpperCase() + ' ' + engineVersion);
    await verifyCycle(new RpgMakerAdapter(), root, file, 'An experienced navigator', 'Um navegador experiente', 'en', data => {
      const command = version === 'mv' ? data.events[1].pages[0].list[0] : data[1].list[0];
      assert.deepEqual(command, { code: 325, indent: 0, parameters: [7, 'Um navegador experiente'] });
    });
  }
}

function pack(file, version, minor, dictionaries) {
  const blobs = [];
  const records = [];
  let offset = 0;
  for (const [name, value] of Object.entries(dictionaries)) {
    const raw = Buffer.isBuffer(value) ? value : Buffer.from(JSON.stringify(value));
    const filename = Buffer.from(name);
    const record = Buffer.alloc(4 + filename.length + 36);
    record.writeUInt32LE(filename.length);
    filename.copy(record, 4);
    record.writeBigUInt64LE(BigInt(offset), 4 + filename.length);
    record.writeBigUInt64LE(BigInt(raw.length), 12 + filename.length);
    crypto.createHash('md5').update(raw).digest().copy(record, 20 + filename.length);
    offset += raw.length;
    blobs.push(raw);
    records.push(record);
  }
  const header = Buffer.alloc(112);
  header.write('GDPC');
  header.writeUInt32LE(version, 4);
  header.writeUInt32LE(4, 8);
  header.writeUInt32LE(minor, 12);
  header.writeUInt32LE(minor === 6 ? 1 : 0, 16);
  header.writeUInt32LE(2, 20);
  header.writeBigUInt64LE(BigInt(header.length), 24);
  header.writeBigUInt64LE(BigInt(header.length + offset), 32);
  const count = Buffer.alloc(4);
  count.writeUInt32LE(records.length);
  fs.writeFileSync(file, Buffer.concat([header, ...blobs, count, ...records]));
}

async function godot(parent) {
  const adapter = new GodotAdapter();
  const regional = makeRoot(parent, 'pck3');
  const pck3 = path.join(regional, 'regional.pck');
  pack(pck3, 3, 6, {
    'locale/locales/fr_CA.json': { menu: 'Ouvrir la boutique' },
    'locale/i18n/ja.json': { menu: 'Japanese marker' }
  });
  const detectedRegional = await Detector.detect(regional);
  assert.equal(detectedRegional.engine, 'godot');
  assert.equal(detectedRegional.engineVersion, 'Godot 4.6.1');
  await verifyCycle(adapter, regional, pck3, 'Ouvrir la boutique', 'Abrir a loja', 'fr');
  assert.equal((await adapter.extract(regional, { sl: 'ja' })).texts[0].original, 'Japanese marker');

  const single = makeRoot(parent, 'pck4');
  const pck4 = path.join(single, 'sole.pck');
  pack(pck4, 4, 7, { 'locale/localization/es-MX.json': { menu: 'Cerrar la puerta' } });
  const detectedSingle = await Detector.detect(single);
  assert.equal(detectedSingle.engine, 'godot');
  assert.equal(detectedSingle.engineVersion, 'Godot 4.7.0');
  await verifyCycle(adapter, single, pck4, 'Cerrar la puerta', 'Fechar a porta', 'auto');

  const backward = makeRoot(parent, 'pck-prefixes');
  const pathFor = path.join(backward, 'prefixed.pck');
  pack(pathFor, 4, 7, {
    'locale/i18n/en.json': { menu: 'Open the gate' },
    'locale/l10n/ja.json': { menu: 'Japanese marker' },
    'locale/locales/fr.json': { menu: 'Ouvrir la boutique' },
    'locale/localization/es.json': { menu: 'Cerrar la puerta' }
  });
  for (const [locale, value] of [['auto', 'Open the gate'], ['ja', 'Japanese marker'], ['fr-CA', 'Ouvrir la boutique'], ['es', 'Cerrar la puerta']]) {
    assert.equal((await adapter.extract(backward, { sl: locale })).texts[0].original, value);
  }
  const ambiguous = makeRoot(parent, 'pck-ambiguous');
  pack(path.join(ambiguous, 'ambiguous.pck'), 4, 7, {
    'data/i18n/fr-FR.json': { menu: 'Ouvrir la boutique' },
    'data/i18n/fr-CA.json': { menu: 'Ouvrir le magasin' }
  });
  assert.equal((await adapter.extract(ambiguous, { sl: 'fr' })).texts.length, 0);
  assert.equal((await adapter.extract(ambiguous, { sl: 'fr-CA' })).texts[0].original, 'Ouvrir le magasin');
}

async function gdevelop(parent) {
  for (const [filename, nested] of [['game.json', false], ['data.json', true]]) {
    const root = makeRoot(parent, 'gd');
    const file = path.join(root, filename);
    if (nested) fs.writeFileSync(path.join(root, 'gd.js'), '');
    const objects = [
      { name: 'Label', type: 'TextObject::Text', string: 'Return to the station', font: 'default' },
      { name: 'Sprite', type: 'Sprite', string: 'Internal frame marker' },
      { name: 'Modern', type: 'TextObject::Text', string: 'Legacy shadow', content: { text: 'Actual modern text' } }
    ];
    json(file, nested ? { layouts: [{ name: 'Main', objects }] } : { objects });
    assert.equal((await Detector.detect(root)).engine, 'gdevelop');
    const adapter = new GDevelopAdapter();
    await verifyCycle(adapter, root, file, 'Return to the station', 'Voltar à estação', 'en', data => {
      const saved = nested ? data.layouts[0].objects : data.objects;
      assert.equal(saved[0].string, 'Voltar à estação');
      assert.equal(saved[0].font, 'default');
      assert.deepEqual(saved.slice(1), objects.slice(1));
    });
    const extracted = await adapter.extract(root);
    assert.equal(extracted.texts.find(row => row.objectName === 'Modern').original, 'Actual modern text');
  }
}

async function godotTables(parent) {
  const adapter = new GodotAdapter();
  for (const [version, minor, extension, separator] of [[3, 6, 'csv', ','], [4, 7, 'tsv', '\t']]) {
    const root = makeRoot(parent, extension);
    const file = path.join(root, 'fixture.pck');
    const table = rows => Buffer.from(rows.map(row => row.join(separator)).join('\r\n') + '\r\n');
    pack(file, version, minor, {
      ['locale/menu.' + extension]: table([
        ['key', 'en_GB', 'en_US', 'fr'],
        ['menu', 'Open the shop', 'Open the store', 'Ouvrir la boutique']
      ])
    });
    const detected = await Detector.detect(root);
    assert.equal(detected.engine, 'godot');
    assert.equal(detected.engineVersion, 'Godot 4.' + minor + (minor === 6 ? '.1' : '.0'));
    const ambiguous = await adapter.extract(root, { sl: 'en' });
    assert.equal(ambiguous.texts.length, 0, 'A bare language cannot choose between two regions');
    const exact = await adapter.extract(root, { sl: 'en-US' });
    assert.deepEqual(exact.texts.map(row => row.original), ['Open the store']);
    await verifyCycle(adapter, root, file, 'Ouvrir la boutique', 'Abrir a loja', 'fr_CA', undefined, async () => {
      for (const [locale, text] of [['en-GB', 'Open the shop'], ['en-US', 'Open the store']]) {
        const unchanged = await adapter.extract(root, { sl: locale });
        assert.deepEqual(unchanged.texts.map(row => row.original), [text]);
      }
    });
  }
}

async function godotLooseCsv(parent) {
  const adapter = new GodotAdapter();
  const { verifyApplied } = require('../../../src/core/backup/applyVerifier');
  for (const [header, row] of [
    ['key,en,pt_PT', 'INTRO,Open the door.,PT-PT'],
    ['key,en,pt-BR', 'INTRO,Open the door.,Current translation']
  ]) {
    const root = makeRoot(parent, 'loose-csv');
    fs.writeFileSync(path.join(root, 'project.godot'), 'config_version=5\n');
    const file = path.join(root, 'locale.csv');
    const original = Buffer.from(header + '\n' + row + '\n');
    fs.writeFileSync(file, original);
    assert.equal((await Detector.detect(root)).engine, 'godot');
    const options = { sl: 'en', tl: 'pt-BR', sessionId: 'loose-csv' };
    const { texts } = await adapter.extract(root, options);
    assert.deepEqual(texts.map(text => text.original), ['Open the door.']);
    const translations = new Map([[texts[0].id, 'Abra a porta.']]);
    assert.equal((await adapter.apply(root, texts, translations, options)).count, 1);
    assert.equal((await verifyApplied({ adapter, targetDir: root, texts, translations, options })).verified, true);
    const csv = fs.readFileSync(file, 'utf8');
    assert(csv.includes(row.split(',').slice(0, 2).join(',')));
    if (header.includes('pt_PT')) assert(csv.includes(',PT-PT,Abra a porta.'));
    assert.equal(adapter.backupManager.restoreSessionBackup(root, { sessionId: options.sessionId }).success, true);
    assert.deepEqual(fs.readFileSync(file), original);
  }
}

async function main() {
  const temp = fs.realpathSync(os.tmpdir());
  const parent = fs.mkdtempSync(path.join(temp, 'opent-compatibility-repair-'));
  const cases = { rpg, godot, gdevelop, godotTables, godotLooseCsv };
  const selected = process.argv[2];
  let failed = 0;
  const passed = [];
  try {
    assert.ok(!selected || Object.hasOwn(cases, selected), 'Unknown scenario');
    for (const [index, [name, run]] of Object.entries(cases).entries()) {
      if (selected && selected !== name) continue;
      try {
        await run(parent);
        passed.push(profiles[index]);
        console.log('PASS ' + name);
      } catch (error) {
        console.error('FAIL ' + name + ': ' + error.stack);
        failed++;
      }
    }
    if (!failed && !selected && process.env.OPENT_COMPATIBILITY_EVIDENCE === '1') {
      console.log('OPENT_COMPATIBILITY ' + JSON.stringify(passed));
    }
    console.log(`pass=${passed.length} fail=${failed}`);
    process.exitCode = failed ? 1 : 0;
  } finally {
    assert.equal(path.dirname(fs.realpathSync(parent)), temp);
    fs.rmSync(parent, { recursive: true, force: true });
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
